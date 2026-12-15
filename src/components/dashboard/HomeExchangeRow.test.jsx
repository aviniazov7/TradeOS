// @vitest-environment happy-dom
import { act } from 'react';
import { afterEach, beforeAll, describe, expect, it } from 'vitest';
import { createRoot } from 'react-dom/client';
import { MemoryRouter, Route, Routes, useLocation } from 'react-router-dom';
import HomeExchangeRow from './HomeExchangeRow';

function Location() {
  const loc = useLocation();
  return <div data-testid="loc">{loc.pathname}{loc.search}</div>;
}

let el;
let root;

async function render(props) {
  el = document.createElement('div');
  document.body.appendChild(el);
  root = createRoot(el);
  await act(async () => {
    root.render(
      <MemoryRouter initialEntries={['/']}>
        <Routes>
          <Route path="/" element={<HomeExchangeRow {...props} />} />
          <Route path="/journal" element={<Location />} />
        </Routes>
      </MemoryRouter>,
    );
  });
}

const button = (label) => [...el.querySelectorAll('button')].find((b) => b.textContent.includes(label));

describe('HomeExchangeRow', () => {
  beforeAll(() => { globalThis.IS_REACT_ACT_ENVIRONMENT = true; });
  afterEach(async () => {
    await act(async () => { root.unmount(); });
    el.remove();
  });

  it('renders nothing while the connection is still unknown', async () => {
    await render({ connected: null });
    expect(el.querySelector('[data-testid="home-exchange-row"]')).toBeNull();
  });

  it('invites a disconnected account to connect, with the venues it can pick', async () => {
    await render({ connected: false });
    const row = el.querySelector('[data-testid="home-exchange-row"]');
    expect(row.getAttribute('data-state')).toBe('disconnected');
    expect(row.textContent).toContain('חבר בורסה או ברוקר, והעסקאות שלך ייובאו ליומן');
    expect(row.querySelector('[data-testid="home-israeli-brokers"]')).toBeTruthy();
    expect(row.textContent).toContain('קריאה בלבד');
    const api = row.querySelector('[data-testid="home-api-venues"]');
    for (const [ex, name] of [['bybit', 'Bybit'], ['okx', 'OKX'], ['mexc', 'MEXC'], ['bitget', 'Bitget'], ['hyperliquid', 'Hyperliquid'], ['interactivebrokers', 'Interactive Brokers']]) {
      const chip = api.querySelector(`[data-testid="home-exchange-logo-${ex}"]`);
      expect(chip.textContent).toBe(name);
      expect(chip.querySelector('img')).toBeTruthy();
    }
    await act(async () => { button('חבר בורסה או ברוקר').click(); });
    expect(el.querySelector('[data-testid="loc"]').textContent).toBe('/journal?tab=exchange');
  });

  it('sums one balance per exchange, in green, and hides it on request', async () => {
    await render({ connected: true, venues: ['bybit', 'okx'], total: 1448.16 });
    const balance = el.querySelector('[data-testid="home-exchange-balance"]');
    expect(balance.textContent).toContain('$1,448.16');
    expect(balance.className).toContain('text-profit');
    expect(el.querySelector('[data-testid="home-exchange-logo-bybit"]').textContent).toBe('Bybit');
    expect(el.querySelector('[data-testid="home-exchange-logo-okx"]').textContent).toBe('OKX');
    await act(async () => { root.unmount(); });
    el.remove();
    await render({ connected: true, venues: ['bybit'], total: 1448.16, hidden: true });
    expect(el.querySelector('[data-testid="home-exchange-balance"]').textContent).toBe('••••');
  });

  it('keeps a connected account to one line, without the venue list', async () => {
    await render({ connected: true, venues: ['bybit'], total: 100 });
    const row = el.querySelector('[data-testid="home-exchange-row"]');
    expect(row.querySelector('[aria-label="בורסות וברוקרים"]')).toBeNull();
    expect(row.querySelector('[data-testid="home-israeli-brokers"]')).toBeNull();
    expect(row.querySelector('[data-testid="home-api-venues"]')).toBeNull();
    for (const ex of ['okx', 'mexc', 'bitget', 'hyperliquid', 'interactivebrokers', 'colmexpro']) {
      expect(row.querySelector(`[data-testid="home-exchange-logo-${ex}"]`)).toBeNull();
    }
    expect(row.querySelector('[data-testid="home-exchange-logo-bybit"]')).toBeTruthy();
    expect(row.textContent).not.toContain('חבר בורסה או ברוקר');
  });

  it('opens the exchange tab with its connection panel from "+ חבר עוד"', async () => {
    await render({ connected: true, venues: ['bybit'], total: 100 });
    const more = el.querySelector('[data-testid="home-connect-more"]');
    expect(more.textContent).toContain('חבר עוד');
    expect(more.getAttribute('aria-label')).toBe('חבר עוד בורסה או ברוקר');
    await act(async () => { more.click(); });
    expect(el.querySelector('[data-testid="loc"]').textContent).toBe('/journal?tab=exchange&manage=1');
  });

  it('opens the exchange tab with its connection panel from "ניהול חיבור"', async () => {
    await render({ connected: true, venues: ['bybit'], total: 100 });
    await act(async () => { button('ניהול חיבור').click(); });
    expect(el.querySelector('[data-testid="loc"]').textContent).toBe('/journal?tab=exchange&manage=1');
  });

  it('shows a linked exchange even before its balance answers', async () => {
    await render({ connected: true, linked: ['bybit'], venues: [], total: null });
    const row = el.querySelector('[data-testid="home-exchange-row"]');
    expect(row.querySelector('[data-testid="home-exchange-logo-bybit"]')).toBeTruthy();
    expect(row.textContent).toContain('Bybit');
  });

  it('lists the Israeli brokers with logos for a new account and sends them to the CSV import', async () => {
    await render({ connected: false });
    const il = el.querySelector('[data-testid="home-israeli-brokers"]');
    for (const [ex, name] of [['colmexpro', 'Colmex Pro'], ['meitav', 'מיטב טרייד'], ['ibi', 'IBI טרייד'], ['psagot', 'פסגות טרייד'], ['excellence', 'אקסלנס טרייד'], ['interisrael', 'אינטראקטיב ישראל']]) {
      const tile = il.querySelector(`[data-testid="home-exchange-logo-${ex}"]`);
      expect(tile).toBeTruthy();
      const img = tile.querySelector('img');
      expect(img).toBeTruthy();
      if (ex !== 'interisrael') expect(img.getAttribute('src')).toBe(`/logos/exchanges/${ex}.png`);
      expect(tile.textContent).toBe(name);
    }
    expect(il.textContent).toContain('ייבוא CSV');
    await act(async () => { il.querySelector('[data-testid="home-exchange-logo-meitav"]').click(); });
    expect(el.querySelector('[data-testid="loc"]').textContent).toBe('/journal?settings=1');
  });

  it('shows every venue as a square icon with its name, on one line', async () => {
    await render({ connected: false });
    for (const ex of ['bybit', 'okx', 'mexc', 'bitget', 'hyperliquid']) {
      const img = el.querySelector(`[data-testid="home-exchange-logo-${ex}"] img`);
      expect(img.getAttribute('src')).toBe(`/logos/exchanges/${ex}-icon.png`);
    }
    expect(el.querySelector('[data-testid="home-exchange-logo-interactivebrokers"] img').getAttribute('src')).toBe('/logos/exchanges/interactivebrokers.png');
    const line = el.querySelector('[aria-label="בורסות וברוקרים"]');
    expect(line.className).toContain('overflow-x-auto');
    expect(line.className).not.toContain('flex-wrap');
  });

  it('flags a connection that needs attention', async () => {
    await render({ connected: true, venues: ['bybit'], total: 10, problem: true });
    expect(el.textContent).toContain('דורש טיפול');
    expect(el.textContent).not.toContain('מסונכרן לקריאה בלבד');
  });

  it('still shows a connected row before any balance answers', async () => {
    await render({ connected: true, venues: [], total: null });
    expect(el.querySelector('[data-testid="home-exchange-balance"]')).toBeNull();
    expect(el.textContent).toContain('בורסה מחוברת');
    expect(button('ניהול חיבור')).toBeTruthy();
  });
});
