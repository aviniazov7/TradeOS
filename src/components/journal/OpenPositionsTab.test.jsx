// @vitest-environment happy-dom
import { act } from 'react';
import { beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { createRoot } from 'react-dom/client';
import OpenPositionsTab from './OpenPositionsTab';
import { syncedBalanceFor } from '../../utils/terminal';
import { JOURNAL_POLL_MS } from '../../hooks/useTerminalData';

const terminal = {
  connected: null,
  snapshots: {},
  marks: {},
  openTrades: [],
  loading: false,
  refreshing: false,
  lastUpdated: 1_700_000_000_000,
  refresh: vi.fn(),
};

const calls = vi.hoisted(() => []);

vi.mock('../../hooks/useTerminalData', async () => {
  const actual = await vi.importActual('../../hooks/useTerminalData');
  return {
    ...actual,
    useTerminalData: (...args) => {
      calls.push(args);
      return terminal;
    },
  };
});

vi.mock('../../contexts/JournalContext', () => ({
  useJournalContext: () => ({ journals: [{ id: 'j1', exchange: 'mexc', name: 'MEXC' }], activeJournalId: 'j1' }),
}));

vi.mock('../terminal/terminalHooks', () => ({
  useNow: () => 1_700_000_060_000,
  useMedia: () => true,
}));

vi.mock('../terminal/TerminalPositions', () => ({
  default: ({ rows }) => <div data-testid="positions-list">{rows.length}</div>,
}));

vi.mock('../terminal/TerminalOrders', () => ({
  default: ({ rows }) => <div data-testid="orders-list">{rows.length}</div>,
}));

vi.mock('../exchange/ExchangeSettings', () => ({
  default: ({ bare, journalId }) => (
    <div data-testid="exchange-settings" data-bare={bare ? '1' : '0'} data-journal={journalId}>חיבור</div>
  ),
}));

vi.mock('../shared/ExchangeLogo', () => ({
  default: ({ exchange }) => <span data-testid="exchange-logo">{exchange}</span>,
}));

async function mount(props = {}) {
  const el = document.createElement('div');
  document.body.appendChild(el);
  const root = createRoot(el);
  await act(async () => { root.render(<OpenPositionsTab {...props} />); });
  return {
    html: () => el.innerHTML,
    click: async (label) => {
      const btn = [...el.querySelectorAll('button')].find((b) => b.textContent.includes(label) || b.getAttribute('aria-label') === label);
      await act(async () => { btn.click(); });
    },
    unmount: async () => {
      await act(async () => { root.unmount(); });
      el.remove();
    },
  };
}

describe('בורסה tab', () => {
  beforeAll(() => { globalThis.IS_REACT_ACT_ENVIRONMENT = true; });
  beforeEach(() => { calls.length = 0; terminal.refresh.mockClear(); });

  it('polls every 15s and shows the connect UI when nothing is linked', async () => {
    terminal.connected = [];
    terminal.snapshots = {};
    terminal.loading = false;
    const view = await mount();
    expect(JOURNAL_POLL_MS).toBe(15_000);
    expect(calls.at(-1)).toEqual([{ pollMs: 15_000 }]);
    expect(view.html()).toContain('data-testid="exchange-settings"');
    expect(view.html()).toContain('data-bare="0"');
    expect(view.html()).not.toContain('פוזיציות פתוחות');
    expect(view.html()).not.toContain('פקודות פתוחות');
    await view.unmount();
  });

  it('stacks connection, positions, then orders, and expands management inline', async () => {
    terminal.connected = ['mexc'];
    terminal.loading = false;
    terminal.lastUpdated = 1_700_000_000_000;
    terminal.snapshots = {
      mexc: {
        positions: [{ pair: 'BTCUSDT', direction: 'long', entryPrice: 100, quantity: 1, leverage: 1, stopLoss: 90, source: 'mexc', externalId: 'a', markPrice: 110, unrealizedPnl: 10, margin: 50 }],
        orders: [{ id: 'o1', exchange: 'mexc', pair: 'ETHUSDT', createdAt: 1 }],
      },
    };
    const view = await mount();
    const html = view.html();
    expect(html).toContain('data-testid="exchange-logo"');
    expect(html).toContain('MEXC');
    expect(html).toContain('ניהול חיבור');
    expect(html).toContain('aria-label="רענון"');
    const positionsAt = html.indexOf('data-testid="open-positions-section"');
    const ordersAt = html.indexOf('data-testid="open-orders-section"');
    const headerAt = html.indexOf('data-testid="exchange-connection"');
    expect(headerAt).toBeGreaterThan(-1);
    expect(positionsAt).toBeGreaterThan(headerAt);
    expect(ordersAt).toBeGreaterThan(positionsAt);
    expect(html).toContain('data-testid="positions-list"');
    expect(html).toContain('data-testid="orders-list"');
    expect(html).not.toContain('data-testid="exchange-settings"');
    await view.click('ניהול חיבור');
    expect(view.html()).toContain('data-testid="exchange-settings"');
    expect(view.html()).toContain('data-bare="1"');
    expect(view.html()).toContain('data-journal="j1"');
    expect(view.html()).toContain('aria-expanded="true"');
    await view.click('רענון');
    expect(terminal.refresh).toHaveBeenCalled();
    await view.unmount();
  });

  it('starts with the connection panel open when asked (home page link)', async () => {
    terminal.connected = ['mexc'];
    terminal.loading = false;
    terminal.snapshots = { mexc: { positions: [], orders: [] } };
    const view = await mount({ openManage: true });
    expect(view.html()).toContain('data-testid="exchange-settings"');
    expect(view.html()).toContain('data-bare="1"');
    expect(view.html()).toContain('aria-expanded="true"');
    await view.click('ניהול חיבור');
    expect(view.html()).not.toContain('data-testid="exchange-settings"');
    await view.unmount();
  });

  it('opens the connection panel when asked after the first draw', async () => {
    terminal.connected = ['mexc'];
    terminal.loading = false;
    terminal.snapshots = { mexc: { positions: [], orders: [] } };
    const el = document.createElement('div');
    document.body.appendChild(el);
    const root = createRoot(el);
    await act(async () => { root.render(<OpenPositionsTab openManage={false} />); });
    expect(el.innerHTML).not.toContain('data-testid="exchange-settings"');
    await act(async () => { root.render(<OpenPositionsTab openManage />); });
    expect(el.innerHTML).toContain('data-testid="exchange-settings"');
    await act(async () => { root.unmount(); });
    el.remove();
  });

  it('opens connection management from a key problem', async () => {
    terminal.connected = ['mexc'];
    terminal.loading = false;
    terminal.snapshots = { mexc: { positions: [], orders: [], error: 'מפתח לא תקין', reason: 'key_invalid' } };
    const view = await mount();
    expect(view.html()).toContain('עדכון מפתחות');
    expect(view.html()).not.toContain('data-testid="exchange-settings"');
    await view.click('עדכון מפתחות');
    expect(view.html()).toContain('data-bare="1"');
    await view.unmount();
  });

  it('shows the synced Bybit wallet balance next to Bybit in the status row', async () => {
    terminal.connected = ['bybit', 'mexc'];
    terminal.loading = false;
    terminal.snapshots = { bybit: { positions: [], orders: [] }, mexc: { positions: [], orders: [] } };
    const view = await mount({ syncedBalance: { exchange: 'bybit', balance: 1000.12, equity: 1250.12 } });
    const el = document.querySelector('[data-testid="synced-balance-bybit"]');
    expect(el).toBeTruthy();
    expect(el.textContent).toContain('$1,000.12');
    expect(el.querySelector('[title]').getAttribute('title')).toContain('$1,250.12');
    expect(document.querySelector('[data-testid="synced-balance-mexc"]')).toBeNull();
    const header = document.querySelector('[data-testid="exchange-connection"]').textContent;
    expect(header.indexOf('Bybit')).toBeLessThan(header.indexOf('$1,000.12'));
    expect(header).toContain('מחובר');
    await view.unmount();
  });

  it('puts logo, green balance, status and update time in one row', async () => {
    terminal.connected = ['bybit'];
    terminal.loading = false;
    terminal.snapshots = { bybit: { positions: [], orders: [] } };
    const view = await mount({ syncedBalance: { exchange: 'bybit', balance: 1448.16, equity: 1448.16 } });
    const header = document.querySelector('[data-testid="exchange-connection"]');
    const row = header.firstElementChild;
    expect(row.children.length).toBe(4);
    expect(row.querySelector('[data-testid="header-logo-bybit"]')).toBeTruthy();
    const balance = row.querySelector('[data-testid="synced-balance-bybit"] [title]');
    expect(balance.className).toContain('text-profit');
    expect(balance.className).toContain('font-bold');
    expect(row.textContent).toContain('$1,448.16');
    expect(row.textContent).toContain('מחובר');
    expect(row.textContent).toMatch(/עודכן|טוען/);
    expect(row.querySelector('[data-testid="manage-connection"]').textContent).toContain('ניהול חיבור');
    await view.unmount();
  });

  it('shows no balance before it is synced', async () => {
    terminal.connected = ['bybit'];
    terminal.loading = false;
    terminal.snapshots = { bybit: { positions: [], orders: [] } };
    const view = await mount();
    expect(document.querySelector('[data-testid="synced-balance-bybit"]')).toBeNull();
    await view.unmount();
  });
});

describe('syncedBalanceFor', () => {
  it('matches only the synced exchange and a finite balance', () => {
    expect(syncedBalanceFor('bybit', { exchange: 'bybit', balance: 10, equity: 12 })).toEqual({ balance: 10, equity: 12 });
    expect(syncedBalanceFor('bybit', { exchange: 'bybit', balance: 0 })).toEqual({ balance: 0, equity: null });
    expect(syncedBalanceFor('mexc', { exchange: 'bybit', balance: 10 })).toBeNull();
    expect(syncedBalanceFor('bybit', { exchange: 'bybit', balance: null })).toBeNull();
    expect(syncedBalanceFor('bybit', null)).toBeNull();
  });
});
