// @vitest-environment happy-dom
import { act, useEffect } from 'react';
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { createRoot } from 'react-dom/client';
import { LazyMotion, domAnimation } from 'framer-motion';
import { MemoryRouter, Route, Routes, useLocation, useNavigate } from 'react-router-dom';
import WeeklySummaryPage from './WeeklySummaryPage';

const state = vi.hoisted(() => ({ trades: [], loading: false, demo: false }));

vi.mock('../../contexts/AuthContext', () => ({ useAuth: () => ({ user: { uid: 'u1' } }) }));
vi.mock('../../hooks/useTrades', () => ({ useTrades: () => ({ trades: state.trades, loading: state.loading }) }));
vi.mock('../../hooks/useDemoMode', () => ({ useDemoMode: () => ({ active: state.demo }) }));
vi.mock('../../hooks/useNotifySchedule', () => ({
  useNotifySchedule: () => ({
    status: 'ready', weeklyReady: true, saving: false, save: async () => {}, retry: () => {},
    schedule: { weekly: { enabled: false, day: 0, time: '08:00' } },
  }),
}));
vi.mock('../../hooks/usePushDevice', () => ({ usePushDevice: () => ({ state: 'on', enable: async () => true }) }));

// Winter clock: Israel is UTC+2. Today is a Wednesday, so the page is about 13/12 to 19/12.
const il = (day, time = '12:00') => new Date(`${day}T${time}:00+02:00`);
let seq = 0;
function trade(day, pnl, more = {}) {
  seq += 1;
  const { open = '12:00', close = '12:30', ...fields } = more;
  return {
    id: `t${seq}`, status: 'closed', pair: 'BTCUSDT', direction: 'long', session: 'London',
    strategy: 'Breakout', stopLoss: 90, entryPrice: 100, riskAmount: 100,
    result: pnl > 0 ? 'win' : pnl < 0 ? 'loss' : 'breakeven', netPnl: pnl,
    entryDate: il(day, open), exitDate: il(day, close), ...fields,
  };
}
const WEEK = () => [
  trade('2026-12-14', 200, { pair: 'BTCUSDT' }),
  trade('2026-12-14', 100, { pair: 'BTCUSDT', open: '15:00', close: '16:00' }),
  trade('2026-12-15', -60, { pair: 'XAUUSD', strategy: 'Reversal', mistakes: ['revenge_trade'] }),
  trade('2026-12-16', -50, { pair: 'XAUUSD', strategy: 'Reversal', open: '09:10', close: '09:40' }),
];

const clean = (text) => (text || '').replace(/[\u200E\u2066-\u2069]/g, '');
const byId = (id) => document.querySelector(`[data-testid="${id}"]`);
const textOf = (id) => clean(byId(id)?.textContent);
const byLabel = (label) => document.querySelector(`[aria-label="${label}"]`);
const button = (text) => [...document.querySelectorAll('button')].find((b) => clean(b.textContent).includes(text));
const click = (node) => act(async () => { node.click(); });

let root;
let el;
const nav = { current: null };
function Where() {
  const { pathname, search } = useLocation();
  const navigate = useNavigate();
  useEffect(() => { nav.current = navigate; });
  return <output data-testid="where">{pathname}{search}</output>;
}
async function mount(at = '/weekly') {
  el = document.createElement('div');
  document.body.appendChild(el);
  root = createRoot(el);
  await act(async () => {
    root.render(
      <MemoryRouter initialEntries={['/', at]} initialIndex={1}>
        <LazyMotion features={domAnimation} strict>
          <Where />
          <Routes>
            <Route path="/weekly" element={<WeeklySummaryPage />} />
            <Route path="*" element={null} />
          </Routes>
        </LazyMotion>
      </MemoryRouter>,
    );
  });
}

describe('the weekly summary page', () => {
  beforeAll(() => {
    globalThis.IS_REACT_ACT_ENVIRONMENT = true;
    const finished = Promise.resolve();
    window.HTMLElement.prototype.animate = () => ({
      cancel() {}, finish() {}, play() {}, pause() {},
      addEventListener() {}, removeEventListener() {},
      finished, ready: finished, currentTime: 0, playState: 'finished',
    });
  });
  beforeEach(() => {
    vi.useFakeTimers({ toFake: ['Date'] });
    vi.setSystemTime(il('2026-12-23', '10:00'));
    Object.assign(state, { trades: WEEK(), loading: false, demo: false });
  });
  afterEach(async () => {
    await act(async () => { root.unmount(); });
    el.remove();
    vi.useRealTimers();
  });

  it('opens on the week that has ended, with its numbers', async () => {
    await mount();
    expect(textOf('weekly-week')).toBe('13/12 עד 19/12השבוע שעבר');
    expect(textOf('weekly-net')).toBe('+$190.00');
    expect(textOf('weekly-hero')).toContain('עסקאות4');
    expect(textOf('weekly-hero')).toContain('הצלחה50%');
    expect(textOf('weekly-hero')).toContain('בשבוע שלפנילא סחרת');
    expect(byId('weekly-loading')).toBeNull();
  });

  it('draws the seven days from Sunday, and says each one in words', async () => {
    await mount();
    const days = [...byId('weekly-days').querySelectorAll('button')];
    expect(days.map((d) => clean(d.getAttribute('aria-label')))).toEqual([
      'יום ראשון 13/12: אין עסקאות',
      'יום שני 14/12: 2 עסקאות, +$300.00',
      'יום שלישי 15/12: עסקה אחת, -$60.00',
      'יום רביעי 16/12: עסקה אחת, -$50.00',
      'יום חמישי 17/12: אין עסקאות',
      'יום שישי 18/12: אין עסקאות',
      'שבת 19/12: אין עסקאות',
    ]);
    expect(days.map((d) => d.querySelector('[data-bar]')?.dataset.bar || '')).toEqual(['', 'profit', 'loss', 'loss', '', '', '']);
    // The bars share one scale: $300 up and $60 down.
    const height = (d) => Math.round(parseFloat(d.querySelector('[data-bar]').style.height));
    expect([height(days[1]), height(days[2]), height(days[3])]).toEqual([83, 17, 14]);
    await click(days[1]);
    expect(clean(days[1].textContent)).toContain('יום שני 14/12: 2 עסקאות, +$300.00');
  });

  it('says what worked, what cost money, and the one thing', async () => {
    await mount();
    expect(textOf('weekly-worked')).toContain('Breakoutאסטרטגיה · 2 עסקאות+$300.00');
    expect(textOf('weekly-worked')).toContain('העסקה הטובה ביותרBTCUSDTלונגיום ב׳ 12:00+$200.00');
    expect(textOf('weekly-cost')).toContain('עסקת נקמהטעות שסימנת · עסקה אחת-$60.00');
    expect(textOf('weekly-improve')).toContain('לא לפתוח עסקת נקמה');
    expect(byId('weekly-followup')).toBeNull();
  });

  it('puts this week beside the eight weeks only when they differ', async () => {
    const improve = async (...earlier) => {
      state.trades = [...WEEK(), ...earlier];
      await mount();
      const text = textOf('weekly-improve');
      await act(async () => { root.unmount(); });
      el.remove();
      return text;
    };
    // The first week of a new trader has nothing before it.
    const first = await improve();
    expect(first).toContain('בשבוע הזה-$60.00עסקה אחתהעסקאות בשבוע הזה');
    // The same mistake did not happen in the weeks before, and then it did.
    const once = await improve(trade('2026-12-01', 15));
    expect(once).toContain('בשבוע הזה-$60.00עסקה אחת. לא קרה ב-7 השבועות שלפני.');
    for (const text of [first, once]) expect(text).not.toContain('ב-8 שבועות');
    const again = await improve(trade('2026-12-01', -15, { mistakes: ['revenge_trade'] }));
    expect(again).toContain('בשבוע הזה-$60.00עסקה אחתב-8 שבועות-$75.002 עסקאות');
    for (const text of [first, again]) expect(text).not.toContain('לא קרה');
    await mount();
  });

  // Two losses, a big one and a small one with a mistake in the trader's own
  // words. The small one was opened on Tuesday and closed on Wednesday.
  it('reads well for a week with two losses', async () => {
    state.trades = [
      trade('2026-12-01', 15),
      trade('2026-12-14', -80, { pair: 'ADAUSDT', open: '10:15', close: '11:10' }),
      trade('2026-12-15', -6, { pair: 'SOLUSDT', mistakes: ['לא חיכיתי לסגירת נר'], open: '21:45', exitDate: il('2026-12-16', '09:00') }),
    ];
    await mount();
    expect(textOf('weekly-cost')).toBe('מה עלה כסףADAUSDTעסקה אחת · לונג · יום ב׳ 10:15-$80.00לא חיכיתי לסגירת נרטעות שסימנת · עסקה אחת-$6.00');
    expect(textOf('weekly-improve').trim()).toBe('דבר אחד לשפרלא לחזור על הטעות "לא חיכיתי לסגירת נר"עסקה שסימנת בה "לא חיכיתי לסגירת נר".'
      + 'בשבוע הזה-$6.00עסקה אחת. לא קרה ב-7 השבועות שלפני.העסקאות בשבוע הזהSOLUSDTלונגיום ג׳ 21:45 עד יום ד׳-$6.00');
    const wednesday = [...byId('weekly-days').querySelectorAll('button')][3];
    expect(clean(wednesday.getAttribute('aria-label'))).toBe('יום רביעי 16/12: עסקה אחת, -$6.00');
    // The two rows are two trades, so there is nothing to explain.
    expect(clean(el.textContent)).not.toContain('אותה עסקה יכולה להיספר');
  });

  it('writes about a row that is one trade when it was, once and not twice', async () => {
    state.trades = [trade('2026-12-14', 40), trade('2026-12-15', -500, { pair: 'XAUUSD', direction: 'short', strategy: '', session: 'New York', open: '17:05' })];
    await mount();
    expect(textOf('weekly-cost')).toContain('XAUUSDעסקה אחת · שורט · יום ג׳ 17:05-$500.00');
    expect(textOf('weekly-cost')).not.toContain('העסקה הגרועה ביותר');
    expect(textOf('weekly-cost').match(/XAUUSD/g)).toHaveLength(1);
  });

  // On its own "השבוע" is the week of today, and the page often shows an older one.
  it('speaks about the week on the screen, not about the week of today', async () => {
    state.trades = [trade('2026-12-08', -20, { mistakes: ['moved_sl'] }), ...WEEK()];
    await mount();
    expect(textOf('weekly-week')).toContain('השבוע שעבר');
    expect(textOf('weekly-improve')).toContain('בשבוע הזה-$60.00');
    expect(textOf('weekly-improve')).toContain('העסקאות בשבוע הזה');
    expect(textOf('weekly-followup')).toContain('המטרה מהשבוע שלפני');
    for (const id of ['weekly-hero', 'weekly-improve', 'weekly-worked', 'weekly-cost']) expect(textOf(id), id).not.toMatch(/(?<!\p{L})השבוע(?!\p{L})/u);
  });

  it('says that no trade won, or that none lost', async () => {
    state.trades = [trade('2026-12-14', 40), trade('2026-12-15', 30)];
    await mount();
    expect(textOf('weekly-cost')).toBe('מה עלה כסףלא נסגרה עסקה בהפסד בשבוע הזה.');
  });

  it('explains once that a trade can be in more than one row', async () => {
    await mount();
    expect(clean(el.textContent).match(/אותה עסקה יכולה להיספר/g)).toHaveLength(1);
  });

  it('opens the week a notification was about, from any day in it', async () => {
    state.trades = [...WEEK(), trade('2026-12-08', -25)];
    await mount('/weekly?w=2026-12-09');
    expect(textOf('weekly-week')).toBe('06/12 עד 12/12לפני שבועיים');
    expect(textOf('weekly-net')).toBe('-$25.00');
  });

  it.each(['2027-01-03', '2026-13-40', 'x'])('ignores a link to %s', async (w) => {
    await mount(`/weekly?w=${w}`);
    expect(textOf('weekly-week')).toBe('13/12 עד 19/12השבוע שעבר');
  });

  it('moves between the first week with a trade and this week, and "back" leaves the page', async () => {
    state.trades = [...WEEK(), trade('2026-12-08', -25), trade('2026-12-21', 70)];
    await mount();
    await click(byLabel('לשבוע הקודם'));
    expect(textOf('weekly-net')).toBe('-$25.00');
    expect(byLabel('לשבוע הקודם').disabled).toBe(true);
    await click(byLabel('לשבוע הבא'));
    await click(byLabel('לשבוע הבא'));
    expect(textOf('weekly-week')).toBe('20/12 עד 26/12השבוע');
    expect(textOf('weekly-hero')).toContain('רווח נקי בשבוע, עד היום+$70.00');
    expect(byLabel('לשבוע הבא').disabled).toBe(true);
    expect(textOf('where')).toBe('/weekly?w=2026-12-20');
    await act(async () => { nav.current(-1); });
    expect(textOf('where')).toBe('/');
  });

  it('offers the closest week with trades when one is empty', async () => {
    state.trades = [trade('2026-11-10', 15), ...WEEK()];
    await mount('/weekly?w=2026-11-29');
    expect(textOf('weekly-empty')).toContain('לא נסגרו עסקאות בשבוע הזה');
    await click(button('08/11 עד 14/11'));
    expect(textOf('weekly-net')).toBe('+$15.00');
  });

  it('does not open a week nobody has reached because of a typo in a date', async () => {
    state.trades = [...WEEK(), trade('2028-12-21', 70)];
    await mount();
    expect(textOf('weekly-week')).toBe('13/12 עד 19/12השבוע שעבר');
    state.trades = [trade('2028-12-21', 70)];
    await act(async () => { root.unmount(); });
    el.remove();
    await mount();
    expect(clean(el.textContent)).toContain('עוד אין עסקאות סגורות');
  });

  it('leads to the journal when nothing was ever closed', async () => {
    state.trades = [trade('2026-12-14', 0, { status: 'open' })];
    await mount();
    expect(clean(el.textContent)).toContain('עוד אין עסקאות סגורות');
    expect(byId('weekly-push')).toBeNull();
    expect(byId('weekly-week')).toBeNull();
    await click(button('ליומן המסחר'));
    expect(textOf('where')).toBe('/journal');
  });

  it('does not say there are no trades while they are loading', async () => {
    Object.assign(state, { trades: [], loading: true });
    await mount();
    expect(byId('weekly-loading')).toBeTruthy();
    expect(clean(el.textContent)).not.toContain('עוד אין עסקאות סגורות');
  });

  it('shows the sample trades in demo mode, with nothing to send from them', async () => {
    Object.assign(state, { trades: [], demo: true });
    await mount();
    expect(byId('weekly-hero')).toBeTruthy();
    expect(byId('weekly-push-preview')).toBeTruthy();
    expect(button('שלח לי עכשיו')).toBeUndefined();
    await act(async () => { root.unmount(); });
    el.remove();
    Object.assign(state, { trades: WEEK(), demo: true });
    await mount();
    expect(textOf('weekly-net')).toBe('+$190.00');
    expect(button('שלח לי עכשיו')).toBeTruthy();
  });

  it('tells whether last week\'s one thing came back', async () => {
    state.trades = [
      trade('2026-12-07', -30, { mistakes: ['moved_sl'] }), trade('2026-12-08', -20),
      trade('2026-12-14', 90), trade('2026-12-15', -40, { mistakes: ['moved_sl'] }),
    ];
    await mount();
    expect(textOf('weekly-followup')).toBe('המטרה מהשבוע שלפני: לא להזיז את הסטופ. זה קרה שוב: עסקה אחת, -$40.00.');
    state.trades = state.trades.slice(0, 3);
    await act(async () => { root.unmount(); });
    el.remove();
    await mount();
    expect(textOf('weekly-followup')).toBe('המטרה מהשבוע שלפני: לא להזיז את הסטופ. הפעם זה לא קרה.');
  });
});
