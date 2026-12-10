import { afterEach, describe, expect, it, vi } from 'vitest';
import worker from './index.js';
import {
  FILINGS_PER_REFRESH,
  KEEP_DAYS,
  filingXmlUrl,
  filingsFromSearch,
  handleInsiderLatest,
  mergeStore,
  searchUrl,
  secUserAgent,
  tradesFromForm4,
} from './insiderTrades';

const ENV = { SEC_CONTACT_EMAIL: 'ops@example.test' };
const NOW = Date.parse('2026-12-09T12:00:00Z');

// Synthetic Form 4. rows: [code, shares, price, date]
function form4({ ticker = 'ACME', owner = 'Doe Jane', director = 1, officer = 0, title = '', ten = 0, plan = 0, rows = [], derivative = '' } = {}) {
  const tx = rows.map(([code, shares, price, date]) => `
    <nonDerivativeTransaction>
      <transactionDate><value>${date}</value></transactionDate>
      <transactionCoding><transactionFormType>4</transactionFormType><transactionCode>${code}</transactionCode></transactionCoding>
      <transactionAmounts>
        <transactionShares><value>${shares}</value></transactionShares>
        <transactionPricePerShare><value>${price}</value><footnoteId id="F1"/></transactionPricePerShare>
        <transactionAcquiredDisposedCode><value>${code === 'S' ? 'D' : 'A'}</value></transactionAcquiredDisposedCode>
      </transactionAmounts>
    </nonDerivativeTransaction>`).join('');
  return `<?xml version="1.0"?><ownershipDocument>
    <issuer><issuerCik>0000123456</issuerCik><issuerName>Acme &amp; Sons Inc.</issuerName><issuerTradingSymbol>${ticker}</issuerTradingSymbol></issuer>
    <reportingOwner><reportingOwnerId><rptOwnerCik>0000999</rptOwnerCik><rptOwnerName>${owner}</rptOwnerName></reportingOwnerId>
      <reportingOwnerRelationship><isDirector>${director}</isDirector><isOfficer>${officer}</isOfficer><officerTitle>${title}</officerTitle><isTenPercentOwner>${ten}</isTenPercentOwner></reportingOwnerRelationship>
    </reportingOwner>
    <aff10b5One>${plan}</aff10b5One>
    <nonDerivativeTable>${tx}</nonDerivativeTable>
    <derivativeTable>${derivative}</derivativeTable>
  </ownershipDocument>`;
}

const FILING = { adsh: '0000999000-26-000001', file: 'form4.xml', cik: '999', filed: '2026-12-09' };

function hit(adsh, filed = '2026-12-09', file = 'form4.xml') {
  return { _id: `${adsh}:${file}`, _source: { ciks: ['0000999', '0000123456'], form: '4', file_date: filed } };
}

function memoryCache() {
  const store = new Map();
  return {
    store,
    async match(req) { const b = store.get(req.url); return b == null ? undefined : new Response(b); },
    async put(req, res) { store.set(req.url, await res.text()); },
  };
}

describe('secUserAgent', () => {
  it('declares the configured contact and refuses without one', () => {
    expect(secUserAgent(ENV)).toBe('TradeOS market data ops@example.test');
    expect(secUserAgent({})).toBeNull();
    expect(secUserAgent({ SEC_CONTACT_EMAIL: 'not-an-email' })).toBeNull();
  });
});

describe('search and filing URLs', () => {
  it('asks EDGAR for Form 4 filings of the last days, by page', () => {
    expect(searchUrl(NOW)).toBe('https://efts.sec.gov/LATEST/search-index?forms=4&dateRange=custom&startdt=2026-12-05&enddt=2026-12-09');
    expect(searchUrl(NOW, 1)).toContain('&from=100');
  });

  it('reads filings from search hits and skips malformed ones', () => {
    const list = filingsFromSearch({ hits: { hits: [
      hit('0000999000-26-000001'),
      { _id: 'bad-id:form4.xml', _source: { ciks: ['1'] } },
      { _id: '0000999000-26-000002:../../etc', _source: { ciks: ['1'] } },
      { _id: '0000999000-26-000003:x.xml', _source: { ciks: ['1'], form: '4/A' } },
    ] } });
    expect(list).toEqual([{ adsh: '0000999000-26-000001', file: 'form4.xml', cik: '999', filed: '2026-12-09' }]);
    expect(filingXmlUrl(list[0])).toBe('https://www.sec.gov/Archives/edgar/data/999/000099900026000001/form4.xml');
    expect(filingsFromSearch(null)).toEqual([]);
  });
});

describe('tradesFromForm4', () => {
  it('adds up open-market buy lines with a share-weighted price', () => {
    const [t] = tradesFromForm4(form4({ rows: [['P', 1000, 10, '2026-12-07'], ['P', 3000, 14, '2026-12-08']] }), FILING);
    expect(t).toMatchObject({
      id: '0000999000-26-000001:P', side: 'buy', ticker: 'ACME', company: 'Acme & Sons Inc.', insider: 'Doe Jane',
      director: true, officer: false, shares: 4000, price: 13, value: 52000, date: '2026-12-08', filed: '2026-12-09',
      url: 'https://www.sec.gov/Archives/edgar/data/123456/000099900026000001/0000999000-26-000001-index.htm',
    });
  });

  it('keeps buys and sells apart and ignores grants, exercises and derivatives', () => {
    const trades = tradesFromForm4(form4({
      officer: 1, director: 0, title: 'Chief Executive Officer', plan: 1,
      rows: [['S', 500, 20, '2026-12-08'], ['A', 9999, 0, '2026-12-08'], ['M', 100, 5, '2026-12-08'], ['P', 10, 21, '2026-12-08']],
      derivative: '<derivativeTransaction><transactionCoding><transactionCode>P</transactionCode></transactionCoding></derivativeTransaction>',
    }), FILING);
    expect(trades.map((t) => [t.side, t.shares, t.value])).toEqual([['sell', 500, 10000], ['buy', 10, 210]]);
    expect(trades[0]).toMatchObject({ officer: true, title: 'Chief Executive Officer', plan: true });
  });

  it('returns nothing for a filing without open-market trades or for junk', () => {
    expect(tradesFromForm4(form4({ rows: [['A', 100, 0, '2026-12-08']] }), FILING)).toEqual([]);
    expect(tradesFromForm4('<html>blocked</html>', FILING)).toEqual([]);
  });
});

describe('mergeStore', () => {
  const t = (id, filed, value = 1) => ({ id, filed, value });

  it('dedupes, drops trades older than the window and sorts newest first', () => {
    const old = { trades: [t('a', '2026-12-08', 5), t('gone', '2026-11-20')], seen: ['x1'] };
    const next = mergeStore(old, [t('b', '2026-12-09'), t('a', '2026-12-08', 99)], ['x2'], NOW);
    expect(next.trades.map((x) => x.id)).toEqual(['b', 'a']);
    expect(next.trades[1].value).toBe(99);
    expect(next.seen).toEqual(['x2', 'x1']);
    expect(KEEP_DAYS).toBe(7);
  });
});

describe('handleInsiderLatest', () => {
  it('refuses to call SEC without a declared contact', async () => {
    const fetchImpl = vi.fn();
    const res = await handleInsiderLatest({}, {}, { fetchImpl, cache: memoryCache(), now: NOW });
    expect(res.status).toBe(503);
    expect(await res.json()).toEqual({ error: 'sec_contact_missing' });
    expect(fetchImpl).not.toHaveBeenCalled();
  });

  it('reads new filings with the declared User-Agent, caches, and skips filings already read', async () => {
    const cache = memoryCache();
    const hits = Array.from({ length: 50 }, (_, n) => hit(`0000999000-26-${String(n).padStart(6, '0')}`));
    const fetchImpl = vi.fn(async (url, init) => {
      expect(init.headers['User-Agent']).toBe('TradeOS market data ops@example.test');
      const u = String(url);
      if (u.startsWith('https://efts.sec.gov/')) return new Response(JSON.stringify({ hits: { hits: u.includes('from=') ? [] : hits } }));
      return new Response(form4({ rows: [['P', 100, 10, '2026-12-08']] }));
    });
    const first = await handleInsiderLatest(ENV, {}, { fetchImpl, cache, now: NOW });
    expect(first.status).toBe(200);
    expect(first.headers.get('X-Cache')).toBe('MISS');
    expect((await first.json()).trades).toHaveLength(FILINGS_PER_REFRESH);
    // 2 search pages + one XML per new filing, inside the subrequest budget.
    expect(fetchImpl).toHaveBeenCalledTimes(2 + FILINGS_PER_REFRESH);

    const cached = await handleInsiderLatest(ENV, {}, { fetchImpl, cache, now: NOW });
    expect(cached.headers.get('X-Cache')).toBe('HIT');

    // After the fresh copy expires only the 15 unread filings are fetched.
    cache.store.delete('https://cache.tradeos.internal/insider-fresh-v1');
    fetchImpl.mockClear();
    const second = await handleInsiderLatest(ENV, {}, { fetchImpl, cache, now: NOW });
    expect((await second.json()).trades).toHaveLength(50);
    expect(fetchImpl).toHaveBeenCalledTimes(2 + 15);
  });

  it('serves the stored list when SEC is down, and 502 when there is none', async () => {
    const cache = memoryCache();
    const down = vi.fn(async () => new Response('no', { status: 503 }));
    expect((await handleInsiderLatest(ENV, {}, { fetchImpl: down, cache, now: NOW })).status).toBe(502);
    cache.store.set('https://cache.tradeos.internal/insider-store-v1', JSON.stringify({ trades: [{ id: 'k', filed: '2026-12-09', value: 1 }], seen: [] }));
    const res = await handleInsiderLatest(ENV, {}, { fetchImpl: down, cache, now: NOW });
    expect(res.status).toBe(200);
    expect((await res.json()).trades.map((t) => t.id)).toEqual(['k']);
  });
});

describe('GET /insider/latest', () => {
  afterEach(() => { vi.unstubAllGlobals(); });

  it('is routed and answers 503 until the contact is configured', async () => {
    vi.stubGlobal('caches', { default: memoryCache() });
    vi.stubGlobal('fetch', vi.fn(async () => { throw new Error('no network'); }));
    const res = await worker.fetch(new Request('https://trade-os-staging.tradeos.workers.dev/insider/latest'), {});
    expect(res.status).toBe(503);
    expect(await res.json()).toEqual({ error: 'sec_contact_missing' });
  });
});
