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
    for (const ex of ['bybit', 'okx', 'mexc', 'bitget', 'hyperliquid', 'interactivebrokers']) {
      expect(row.querySelector(`[data-testid="home-exchange-logo-${ex}"]`)).toBeTruthy();
    }
    await act(async () => { button('חבר בורסה או ברוקר').click(); });
    expect(el.querySelector('[data-testid="loc"]').textContent).toBe('/journal?tab=exchange');
  });

  it('sums one balance per exchange, in green, and hides it on request', async () => {
    await render({ connected: true, venues: ['bybit', 'okx'], total: 1448.16 });
    const balance = el.querySelector('[data-testid="home-exchange-balance"]');
    expect(balance.textContent).toContain('$1,448.16');
    expect(balance.className).toContain('text-profit');
    expect(el.textContent).toContain('Bybit · OKX');
    await act(async () => { root.unmount(); });
    el.remove();
    await render({ connected: true, venues: ['bybit'], total: 1448.16, hidden: true });
    expect(el.querySelector('[data-testid="home-exchange-balance"]').textContent).toBe('••••');
  });

  it('tells a connected account it can add more exchanges and brokers', async () => {
    await render({ connected: true, venues: ['bybit'], total: 100 });
    const more = el.querySelector('[data-testid="home-connect-more"]');
    expect(more).toBeTruthy();
    expect(more.textContent).toContain('אפשר לחבר עוד בורסות וברוקרים');
    expect(more.querySelector('[data-testid="home-exchange-logo-bybit"]')).toBeNull();
    for (const ex of ['okx', 'mexc', 'bitget', 'hyperliquid', 'interactivebrokers']) {
      expect(more.querySelector(`[data-testid="home-exchange-logo-${ex}"]`)).toBeTruthy();
    }
    await act(async () => { button('חבר בורסה או ברוקר').click(); });
    expect(el.querySelector('[data-testid="loc"]').textContent).toBe('/journal?tab=exchange');
  });

  it('leaves a linked exchange out of the offer even before its balance answers', async () => {
    await render({ connected: true, linked: ['bybit'], venues: [], total: null });
    const row = el.querySelector('[data-testid="home-exchange-row"]');
    const more = el.querySelector('[data-testid="home-connect-more"]');
    expect(more.querySelector('[data-testid="home-exchange-logo-bybit"]')).toBeNull();
    expect(row.querySelector('[data-testid="home-exchange-logo-bybit"]')).toBeTruthy();
    expect(row.textContent).toContain('Bybit');
  });

  it('lists the Israeli brokers with logos and sends them to the CSV import', async () => {
    await render({ connected: true, venues: ['bybit'], total: 100 });
    const il = el.querySelector('[data-testid="home-israeli-brokers"]');
    for (const [ex, name] of [['colmexpro', 'Colmex Pro'], ['meitav', 'מיטב טרייד'], ['ibi', 'IBI טרייד'], ['psagot', 'פסגות טרייד'], ['excellence', 'אקסלנס טרייד'], ['interisrael', 'אינטראקטיב ישראל']]) {
      const tile = il.querySelector(`[data-testid="home-exchange-logo-${ex}"]`);
      expect(tile).toBeTruthy();
      const img = tile.querySelector('img');
      expect(img).toBeTruthy();
      if (ex !== 'interisrael') expect(img.getAttribute('src')).toBe(`/logos/exchanges/${ex}.png`);
      expect(tile.textContent).toContain(name);
    }
    await act(async () => { button('לייבוא CSV').click(); });
    expect(el.querySelector('[data-testid="loc"]').textContent).toBe('/journal?settings=1');
  });

  it('gives a favicon logo a square box, not the wide wordmark box', async () => {
    await render({ connected: false });
    const ib = el.querySelector('[data-testid="home-exchange-logo-interactivebrokers"]');
    expect(ib.textContent).toContain('Interactive Brokers');
    expect(ib.querySelector('img').getAttribute('src')).toBe('/logos/exchanges/interactivebrokers.png');
    expect(ib.querySelector('span').className).toContain('h-5 w-5');
    expect(ib.querySelector('span').className).not.toContain('w-9');
    const okx = el.querySelector('[data-testid="home-exchange-logo-okx"]');
    expect(okx.querySelector('span').className).toContain('w-9');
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
