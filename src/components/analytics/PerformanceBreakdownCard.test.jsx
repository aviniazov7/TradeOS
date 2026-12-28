// @vitest-environment happy-dom
import { act } from 'react';
import { afterEach, beforeAll, describe, expect, it } from 'vitest';
import { createRoot } from 'react-dom/client';
import { backtestBreakdown, journalBreakdown } from '../../utils/performanceBreakdown';
import PerformanceBreakdownCard from './PerformanceBreakdownCard';

const plain = (text) => text.replace(/[\u200e\u200f\u2066-\u2069]/g, '').replace(/\s+/g, ' ').trim();
const day = (n) => new Date(Date.UTC(2026, 0, 1 + n, 9)).toISOString();
const resultOf = (value) => (value > 0 ? 'win' : value < 0 ? 'loss' : 'breakeven');
let next = 0;
const backtest = (count, r, fields = {}) => Array.from({ length: count }, () => {
  next += 1;
  return { id: `b${next}`, date: day(next), rResult: r, result: resultOf(r), pair: 'EURUSD', direction: 'long', ...fields };
});
const journal = (count, netPnl, fields = {}) => Array.from({ length: count }, () => {
  next += 1;
  return {
    id: `t${next}`, status: 'closed', entryDate: day(next), exitDate: day(next), netPnl, result: resultOf(netPnl), pair: 'BTCUSDT',
    direction: 'long', entryPrice: 100, stopLoss: 90, quantity: 10, riskAmount: 100, session: 'London', ...fields,
  };
});

let view;
function show(data) {
  const el = document.createElement('div');
  document.body.appendChild(el);
  const root = createRoot(el);
  act(() => { root.render(<PerformanceBreakdownCard data={data} />); });
  view = { el, root, unmount() { act(() => { root.unmount(); }); el.remove(); } };
  return el;
}
const press = (text) => act(() => { [...view.el.querySelectorAll('button')].find((b) => b.textContent.trim() === text).click(); });
const at = (id) => view.el.querySelector(`[data-testid="${id}"]`);
const rows = () => [...view.el.querySelectorAll('[data-testid="breakdown-row"]')];
const row = (name) => rows().find((r) => plain(r.querySelector('th').textContent) === name);
const cells = (name) => [...row(name).children].map((c) => plain(c.textContent));
const coloured = (node) => [...node.querySelectorAll('.text-profit, .text-loss')];

const MIXED = backtestBreakdown([
  ...backtest(12, 1.5, { marketRegime: 'Trending' }), ...backtest(11, -1, { marketRegime: 'Range' }), ...backtest(9, -2, { marketRegime: 'High Volatility' }), ...backtest(4, 1),
]);

beforeAll(() => { globalThis.IS_REACT_ACT_ENVIRONMENT = true; });
afterEach(() => { view?.unmount(); view = null; });

describe('the numbers', () => {
  it('shows all eight for every group, in the table and on a phone', () => {
    show(MIXED);
    expect(view.el.querySelector('h3').textContent).toBe('ניתוח ביצועים');
    const headers = [...view.el.querySelectorAll('thead th')].map((th) => th.textContent);
    expect(headers).toEqual(['Market Regime', 'סימון', 'עסקאות', 'אחוז הצלחה', 'מקדם רווח', 'תוחלת', 'סך R', 'ממוצע R', 'ירידה מקסימלית', 'רצף הפסדים מקסימלי']);
    expect(cells('Trending')).toEqual(['Trending', 'חיובי', '12', '100.0%', '∞', '+1.50R', '+18.00R', '+1.50R', '0.00R', '0']);
    expect(cells('Range')).toEqual(['Range', 'שלילי', '11', '0.0%', '0.00', '-1.00R', '-11.00R', '-1.00R', '-11.00R', '11']);
    const phone = [...view.el.querySelectorAll('[data-testid="breakdown-group"]')].map((li) => plain(li.textContent));
    expect(phone[1]).toContain('11 עסקאות · אחוז הצלחה 0.0%');
    for (const label of headers.slice(4)) expect(phone[1]).toContain(label);
  });

  it('shows money for the journal, with the R beside it', () => {
    show(journalBreakdown([...journal(10, 150, { strategy: 'Pullback' }), ...journal(10, -50, { strategy: 'Breakout' })]));
    press('אסטרטגיה');
    expect(cells('Pullback').slice(5, 8)).toEqual(['+$150.00', '+15.00R', '+1.50R']);
    expect(cells('Breakout').slice(5, 9)).toEqual(['-$50.00', '-5.00R', '-0.50R', '-$500.00']);
  });
});

describe('a small sample', () => {
  it('is named, and gets no colour and no conclusion', () => {
    show(MIXED);
    expect(cells('High Volatility')[1]).toBe('מדגם קטן');
    expect(coloured(row('High Volatility'))).toEqual([]);
    expect(coloured(row('Trending')).length).toBeGreaterThan(0);
    expect(coloured(row('Range')).length).toBeGreaterThan(0);
    expect(plain(at('breakdown-insight').textContent)).not.toContain('High Volatility');
  });

  it('waits with the insight until two groups have ten trades', () => {
    show(backtestBreakdown([...backtest(12, 1, { marketRegime: 'Trending' }), ...backtest(9, -1, { marketRegime: 'Range' })]));
    expect(at('breakdown-insight')).toBeNull();
    expect(plain(at('breakdown-waiting').textContent)).toBe('תובנה תופיע כאן כשיהיו לפחות 10 עסקאות בשתי קבוצות.');
  });
});

describe('the insight', () => {
  const line = () => plain(at('breakdown-insight').querySelector('p').textContent);
  const two = (a, b, names = ['Trending', 'Range']) => backtestBreakdown([...backtest(10, a, { marketRegime: names[0] }), ...backtest(10, b, { marketRegime: names[1] })]);

  it('names the best and the worst, with the numbers behind it', () => {
    show(MIXED);
    expect(line()).toBe('הביצועים הטובים ביותר שלך הם ב-Trending, והחלשים ביותר ב-Range.');
    expect(plain(at('breakdown-insight').textContent)).toContain('Trending +1.50R (12 עסקאות), Range -1.00R (11 עסקאות)');
    expect(at('breakdown-waiting')).toBeNull();
  });

  it('does not call a loss a good result', () => {
    show(two(-0.5, -1));
    expect(line()).toBe('בכל הקבוצות עם מספיק עסקאות אתה בהפסד. ההפסד הקטן ביותר לעסקה הוא ב-Trending, והגדול ביותר ב-Range.');
  });

  it('says it when the weakest one still earns', () => {
    show(two(2, 1));
    expect(line()).toContain('והחלשים ביותר ב-Range, וגם שם אתה ברווח.');
  });

  it('quotes a name the trader gave in Hebrew', () => {
    show(two(2, -1, ['פריצה עם נפח', 'Range']));
    expect(line()).toContain('ב"פריצה עם נפח"');
  });
});

describe('choosing a split', () => {
  it('has the context fields and the trade details of a backtest', () => {
    show(MIXED);
    const [context, details] = [...view.el.querySelectorAll('[role="group"]')].map((g) => [...g.querySelectorAll('button')].map((b) => b.textContent));
    expect(context).toEqual(['Market Regime', 'סשן']);
    expect(details).toEqual(['נכס', 'אסטרטגיה', 'טריגר', 'כיוון', 'טווח זמן']);
  });

  it('changes the groups', () => {
    show(MIXED);
    press('נכס');
    expect(rows().map((r) => plain(r.querySelector('th').textContent))).toEqual(['EURUSD']);
    press('כיוון');
    expect(rows().map((r) => plain(r.querySelector('th').textContent))).toEqual(['Long']);
  });

  it('keeps old trades in a row of their own, without a mark', () => {
    show(MIXED);
    expect(cells('לא צוין').slice(0, 3)).toEqual(['לא צוין', '—', '4']);
    expect(coloured(row('לא צוין'))).toEqual([]);
  });

  it('has one row of splits for a backtest with no market context', () => {
    show(backtestBreakdown(backtest(3, 1)));
    const parts = [...view.el.querySelectorAll('[role="group"]')];
    expect(parts.map((g) => g.getAttribute('aria-label'))).toEqual(['פרטי העסקה']);
    expect([...parts[0].querySelectorAll('button')].map((b) => b.textContent)).toEqual(['סשן', 'נכס', 'אסטרטגיה', 'טריגר', 'כיוון', 'טווח זמן']);
  });

  it('explains an empty split instead of showing one unnamed row', () => {
    show(MIXED);
    press('טריגר');
    expect(plain(at('breakdown-empty').textContent)).toBe('לאף עסקה בתקופה הזו אין טריגר.');
    expect(rows()).toHaveLength(0);
  });

  it('offers a setup type only in a period with trades that have one', () => {
    const trade = (id, more) => ({ id, pair: 'BTCUSDT', status: 'closed', direction: 'long', result: 'win', netPnl: 10, pnl: 10, entryDate: '2026-03-02T09:00:00.000Z', exitDate: '2026-03-02T10:00:00.000Z', ...more });
    const names = () => [...view.el.querySelectorAll('[role="group"]')].map((g) => [g.getAttribute('aria-label'), ...[...g.querySelectorAll('button')].map((b) => b.textContent)]);
    show(journalBreakdown([trade('a'), trade('b', { setupType: 'Breakout' })]));
    expect(names()).toEqual([['הקשר שוק', 'סשן', 'Setup Type'], ['פרטי העסקה', 'נכס', 'אסטרטגיה', 'כיוון', 'טווח זמן']]);
    press('Setup Type');
    expect(rows()).toHaveLength(2);
    // The split that was chosen is not there any more: the card opens with one that is.
    act(() => { view.root.render(<PerformanceBreakdownCard data={journalBreakdown([trade('a')])} />); });
    expect(names()).toEqual([['פרטי העסקה', 'סשן', 'נכס', 'אסטרטגיה', 'כיוון', 'טווח זמן']]);
    expect(view.el.querySelectorAll('[aria-pressed="true"]')).toHaveLength(1);
    expect(at('breakdown-empty')).toBeNull();
  });

  it('opens a long list on demand', () => {
    show(backtestBreakdown(Array.from({ length: 11 }, (_, i) => backtest(1, 1, { pair: `PAIR${i}` })).flat()));
    expect(rows()).toHaveLength(8);
    press('הצג את כל ה-11');
    expect(rows()).toHaveLength(11);
    press('הצג פחות');
    expect(rows()).toHaveLength(8);
  });
});

describe('what the numbers do not cover', () => {
  const notes = () => plain([...view.el.querySelectorAll('ul')].pop().textContent);

  it('is written under them', () => {
    show(journalBreakdown([
      ...journal(3, 50, { session: '' }), ...journal(1, 50, { stopLoss: 0, riskAmount: 0 }), ...journal(2, 9000, { contract: { currency: 'JPY' } }),
    ]));
    press('סשן');
    expect(notes()).toContain('3 עסקאות בלי סשן שמור, ולכן השיוך הוא לפי שעת הכניסה.');
    expect(notes()).toContain('2 עסקאות במטבע שאינו דולר, ולכן לא בסכומים ולא ב-R.');
    expect(notes()).toContain('עסקה אחת בלי סטופ, ולכן בלי R.');
    press('נכס');
    expect(notes()).not.toContain('שעת הכניסה');
  });

  it('is silent when everything is covered', () => {
    show(MIXED);
    expect(notes()).toBe('סימון חיובי או שלילי הוא לפי התוחלת, ורק מ-10 עסקאות ומעלה.');
  });
});

it('draws nothing without trades', () => {
  expect(show(backtestBreakdown([])).innerHTML).toBe('');
});
