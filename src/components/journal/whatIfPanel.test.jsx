// @vitest-environment happy-dom
import { act } from 'react';
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { createRoot } from 'react-dom/client';
import JournalAnalyticsTab from './JournalAnalyticsTab';

const clean = (text) => (text || '').replace(/[\u200E\u2066-\u2069]/g, '');

// Twenty days of two trades: gold in the morning loses $80, bitcoin at noon
// makes $60. Everything the panel says can be worked out by hand.
const trades = Array.from({ length: 40 }, (_, i) => {
  const gold = i % 2 === 0;
  const day = String(1 + Math.floor(i / 2)).padStart(2, '0');
  return {
    id: `t${i}`, pair: gold ? 'XAUUSD' : 'BTCUSDT', direction: 'long', status: 'closed',
    entryDate: `2026-11-${day}T${gold ? '08' : '11'}:15:00Z`, exitDate: `2026-11-${day}T${gold ? '09' : '12'}:00:00Z`,
    netPnl: gold ? -80 : 60, result: gold ? 'loss' : 'win', fees: 0,
  };
});

const stats = {
  balanceChangePercent: 0, currentStreak: { count: 1, type: 'win' }, totalPnL: -400, partialRealizedPnL: 0,
  totalTrades: 40, winRate: 50, winCount: 20, lossCount: 20, expectancy: -10, avgRR: 0, profitFactor: 0.75,
  sharpeRatio: 0, calmarRatio: null, sortinoRatio: 0, recoveryFactor: 0, maxDrawdown: null, maxDrawdownAbsolute: 400,
  tradingDays: 20, tradesPerDay: 2, avgDurationHours: 1, totalFees: 0,
};

let root;
let el;

async function mount(props = {}) {
  el = document.createElement('div');
  document.body.appendChild(el);
  root = createRoot(el);
  await act(async () => {
    root.render(
      <JournalAnalyticsTab
        trades={trades} period="all" onPeriodChange={() => {}} stats={stats}
        activeJournal={{ id: 'j1', initialBalance: 1000 }} balanceIsLive={false} displayedCurrentBalance={600}
        onFilterJump={() => {}} onAddFirstTrade={() => {}} {...props}
      />,
    );
  });
  await vi.waitFor(async () => {
    await act(async () => { await new Promise((r) => { setTimeout(r, 10); }); });
    if (props.view === 'whatif' && !document.querySelector('[data-testid="what-if"]')) throw new Error('loading');
  }, { timeout: 5000 });
}

async function unmount() {
  await act(async () => { root.unmount(); });
  el.remove();
}

const byId = (id) => document.querySelector(`[data-testid="${id}"]`);
const byLabel = (label) => document.querySelector(`[aria-label="${label}"]`);
const button = (text) => [...document.querySelectorAll('button')].find((b) => clean(b.textContent).includes(text));
const click = (node) => act(async () => { node.click(); });
async function type(input, value) {
  const setter = Object.getOwnPropertyDescriptor(window.HTMLInputElement.prototype, 'value').set;
  await act(async () => { setter.call(input, value); input.dispatchEvent(new Event('input', { bubbles: true })); });
}
const rowOf = (label) => {
  const row = [...byId('what-if-compare').querySelectorAll('tbody tr')].find((tr) => tr.querySelector('th').textContent === label);
  return [...row.querySelectorAll('td')].map((td) => clean(td.textContent));
};

describe('what would have happened if', () => {
  beforeAll(() => { globalThis.IS_REACT_ACT_ENVIRONMENT = true; });
  beforeEach(() => { localStorage.clear(); });
  afterEach(unmount);

  it('sits next to the statistics, which stay the first view', async () => {
    const onViewChange = vi.fn();
    await mount({ view: 'stats', onViewChange });
    expect(byId('stats-headline')).toBeTruthy();
    expect(byId('what-if')).toBeNull();
    await click(button('שיפורים'));
    expect(onViewChange).toHaveBeenCalledWith('whatif');
  });

  it('starts with the real numbers and asks for a rule', async () => {
    await mount({ view: 'whatif' });
    expect(byId('stats-headline')).toBeNull();
    expect(clean(byId('what-if-headline').textContent)).toContain('ב-40 עסקאות שכבר סגרת');
    expect(rowOf('רווח נקי')).toEqual(['-$400.00']);
    expect(rowOf('עסקאות')).toEqual(['40']);
  });

  it('turns a suggestion on, says the money it adds, and turns it off again', async () => {
    await mount({ view: 'whatif' });
    const suggestion = byId('what-if-suggestions').querySelector('button');
    expect(clean(suggestion.textContent)).toContain('בלי XAUUSD');
    expect(clean(suggestion.textContent)).toContain('+$1,600.00');
    await click(suggestion);
    expect(suggestion.getAttribute('aria-pressed')).toBe('true');
    expect(clean(byId('what-if-delta').textContent)).toBe('+$1,600.00');
    expect(clean(byId('what-if-headline').textContent)).toContain('במקום -$400.00 היית מסיים עם +$1,200.00');
    expect(byId('what-if-trust').textContent).toContain('גם בחצי הראשון');
    expect(rowOf('רווח נקי')).toEqual(['-$400.00', '+$1,200.00']);
    expect(rowOf('עסקאות')).toEqual(['40', '20']);
    expect(rowOf('מקדם רווח')).toEqual(['0.75', '∞']);
    await click(suggestion);
    expect(byId('what-if-delta')).toBeNull();
  });

  it('counts a rule only once it has a value, and says when it costs money', async () => {
    await mount({ view: 'whatif' });
    await click(byLabel('לעצור אחרי הפסד יומי'));
    // The amount starts from this trader: twice the average loss of $80.
    const amount = byLabel('סכום ההפסד היומי');
    expect(amount.value).toBe('150');
    expect(clean(byId('what-if-delta').textContent)).toBe('+$0.00');
    // $80 is lost every morning, so at $50 the winning noon trade is never opened.
    await type(amount, '50');
    expect(clean(byId('what-if-delta').textContent)).toBe('-$1,200.00');
    expect(byId('what-if-headline').textContent).toContain('היה עולה לך');
    await type(amount, '');
    expect(byId('what-if-delta')).toBeNull();
  });

  it('opens the trades a rule would have kept away', async () => {
    await mount({ view: 'whatif' });
    await click(byLabel('לעצור אחרי הפסדים ברצף'));
    const stepper = document.querySelector('[data-testid="what-if-rules"] input[type="number"]');
    expect(byId('what-if-rules').textContent).toContain('הפסדים ברצף באותו יום');
    await type(stepper, '1');
    // One is not "in a row".
    expect(byId('what-if-rules').textContent).toContain('הפסד באותו יום');
    expect(byId('what-if-rules').textContent).not.toContain('הפסדים ברצף באותו יום');
    const list = button('עסקאות שלא היו נפתחות (20)');
    expect(list.getAttribute('aria-expanded')).toBe('false');
    await click(list);
    const items = [...document.querySelectorAll('[data-testid="what-if"] ul li')];
    expect(items).toHaveLength(20);
    expect(clean(items[0].textContent)).toBe('20/11/26BTCUSDTלונג+$60.00');
  });

  it('remembers the rules of each journal', async () => {
    await mount({ view: 'whatif' });
    await click(byLabel('לעצור אחרי הפסדים ברצף'));
    await unmount();
    await mount({ view: 'whatif' });
    expect(byLabel('לעצור אחרי הפסדים ברצף').getAttribute('aria-checked')).toBe('true');
    await unmount();
    await mount({ view: 'whatif', activeJournal: { id: 'j2', initialBalance: 1000 } });
    expect(byLabel('לעצור אחרי הפסדים ברצף').getAttribute('aria-checked')).toBe('false');
    await unmount();
    await mount({ view: 'whatif' });
    await click(button('נקה הכל'));
    expect(byLabel('לעצור אחרי הפסדים ברצף').getAttribute('aria-checked')).toBe('false');
  });

  it('hands a rule to the journal settings only when asked', async () => {
    const onUseRule = vi.fn();
    await mount({ view: 'whatif', onUseRule });
    await click(byLabel('להגביל את מספר העסקאות ביום'));
    expect(onUseRule).not.toHaveBeenCalled();
    await click(button('להפעיל את הכלל ביומן'));
    expect(onUseRule).toHaveBeenLastCalledWith({ maxTradesPerDay: 3 });
    await click(byLabel('להגביל את מספר העסקאות ביום'));
    await click(byLabel('לסחור רק בשעות מסוימות'));
    await click(button('להפעיל את הכלל ביומן'));
    expect(onUseRule).toHaveBeenLastCalledWith({ tradingHours: { start: '09:00', end: '18:00' } });
  });

  it('says why there is no suggestion when there are few trades', async () => {
    await mount({ view: 'whatif', trades: trades.slice(0, 6) });
    expect(byId('what-if-suggestions').textContent).toContain('לפחות 20 עסקאות');
    expect(byId('what-if-suggestions').querySelector('button')).toBeNull();
  });
});
