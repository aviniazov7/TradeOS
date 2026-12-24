// @vitest-environment happy-dom
import { act } from 'react';
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { createRoot } from 'react-dom/client';
import {
  CALENDAR_CACHE_TTL_MS,
  CALENDAR_FULL_NOTICE,
  CALENDAR_LOAD_ERROR,
  CALENDAR_OFFICIAL_NOTICE,
  calendarStaleNotice,
} from '../../utils/econCalendarLoad';

const auth = { user: { uid: 'user-a' }, loading: false };

vi.mock('../../contexts/AuthContext', () => ({
  useAuth: () => auth,
}));

vi.mock('../../services/newsService', async (importOriginal) => {
  const actual = await importOriginal();
  return { ...actual, translateNews: vi.fn(async () => null) };
});

vi.mock('../../services/pushService', () => ({
  pushSupported: () => false,
  subscribeToPush: vi.fn(),
  getNotifySchedule: vi.fn(async () => null),
  saveNotifySchedule: vi.fn(async (s) => s),
}));

vi.mock('../../services/firestoreService', () => ({
  setUserSetting: vi.fn(),
}));

import { EconomicCalendar } from './NewsPage';
import { refreshData } from '../../utils/pageRefresh';

const CACHE_KEY = 'tradeos_econ_calendar_v3';
const HOUR = 60 * 60 * 1000;
// Wednesday 23/12/2026, before the US releases of that day.
const NOW = Date.parse('2026-12-23T12:00:00Z');
const WEEK = [{ title: 'Core CPI m/m', country: 'USD', date: '2026-12-22T13:30:00Z', impact: 'High', forecast: '0.3%', previous: '0.2%' }];
const NOVEMBER = [{ title: 'Trade Balance', country: 'USD', date: '2026-11-10T08:30:00-05:00', impact: 'Medium', forecast: '-60B', previous: '-58B' }];

function jsonResponse(body, { status = 200, headers = {} } = {}) {
  return new Response(JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json', ...headers } });
}

describe('economic calendar load', () => {
  let el;
  let root;

  beforeAll(() => {
    globalThis.IS_REACT_ACT_ENVIRONMENT = true;
  });

  beforeEach(() => {
    vi.useFakeTimers({ now: NOW, toFake: ['Date'] });
    localStorage.clear();
    auth.user = { uid: 'user-a' };
    auth.loading = false;
    el = document.createElement('div');
    document.body.appendChild(el);
    root = createRoot(el);
  });

  afterEach(async () => {
    await act(async () => { root.unmount(); });
    el.remove();
    vi.unstubAllGlobals();
    vi.useRealTimers();
    localStorage.clear();
  });

  async function show() {
    await act(async () => { root.render(<EconomicCalendar />); });
  }
  const answers = (...args) => vi.stubGlobal('fetch', vi.fn(async () => jsonResponse(...args)));
  const save = (data, age) => localStorage.setItem(CACHE_KEY, JSON.stringify({ data, ts: NOW - age }));
  const button = (text) => [...el.querySelectorAll('button')].find((node) => node.textContent.includes(text));

  it('shows the week from the worker with no notice, and does not ask again within the hour', async () => {
    answers(WEEK, { headers: { 'X-Calendar-Updated': new Date(NOW - 2 * HOUR).toISOString() } });
    await show();
    expect(el.textContent).toContain('מדד המחירים לצרכן הליבה');
    expect(el.querySelector('[role="status"]')).toBeNull();
    expect(button('TradingView')).toBeUndefined();

    await act(async () => { root.render(null); });
    await show();
    expect(el.textContent).toContain('מדד המחירים לצרכן הליבה');
    expect(fetch).toHaveBeenCalledTimes(1);
  });

  it('asks again when the page is pulled down, but not within the hour', async () => {
    answers(WEEK);
    await show();
    await act(async () => { await refreshData(); });
    expect(fetch).toHaveBeenCalledTimes(1);
    vi.setSystemTime(NOW + CALENDAR_CACHE_TTL_MS + 1000);
    await act(async () => { await refreshData(); });
    expect(fetch).toHaveBeenCalledTimes(2);
    expect(el.textContent).toContain('מדד המחירים לצרכן הליבה');
  });

  it('keeps the minus on the left of a negative number', async () => {
    answers([{ ...WEEK[0], title: 'Current Account', forecast: '-280B', previous: '-251B' }]);
    await show();
    const numbers = [...el.querySelectorAll('span[dir="ltr"]')].map((node) => node.textContent);
    expect(numbers.filter(Boolean)).toEqual(['-280B', '-251B']);
  });

  it('never shows the November week: not from the worker and not from this device', async () => {
    save(NOVEMBER, 60_000);
    answers(NOVEMBER, { headers: { 'X-Calendar-Stale': '1' } });
    await show();
    expect(fetch).toHaveBeenCalledTimes(1);
    expect(el.textContent).not.toContain('מאזן הסחר');
    expect(el.textContent).not.toContain('בנובמבר');
    expect(el.textContent).toContain('בדצמבר');
    expect(el.textContent).toContain('מדד מחירי ההוצאה לצריכה פרטית הליבה');
    expect(el.textContent).toContain(CALENDAR_OFFICIAL_NOTICE);
  });

  it('shows the big releases of this week by the official dates when the worker has no list', async () => {
    answers({ error: 'upstream', status: 429 }, { status: 502 });
    await show();
    expect(el.textContent).toContain(CALENDAR_OFFICIAL_NOTICE);
    expect(el.textContent).toContain('התוצר המקומי הגולמי - אומדן סופי');
    expect(el.textContent).toContain('תביעות ראשוניות לדמי אבטלה');
    expect(el.textContent).not.toContain('undefined');
    expect(el.querySelector('[role="alert"]')).toBeNull();
    // Dates are not an answer of the source, so the next visit asks again.
    expect(localStorage.getItem(CACHE_KEY)).toBeNull();
  });

  it('opens the calendar of TradingView only when asked, and closes it', async () => {
    answers({ error: 'upstream' }, { status: 502 });
    await show();
    expect(el.querySelector('iframe')).toBeNull();
    await act(async () => { button('היומן המלא של TradingView').click(); });
    const frame = el.querySelector('iframe');
    expect(frame.getAttribute('src')).toContain('https://s.tradingview.com/embed-widget/events/');
    expect(frame.getAttribute('title')).toBeTruthy();
    expect(el.querySelector('a[href="https://www.tradingview.com/economic-calendar/"]').getAttribute('rel')).toContain('noopener');
    await act(async () => { button('חזרה לרשימה הקצרה').click(); });
    expect(el.querySelector('iframe')).toBeNull();
  });

  it('shows one calendar at a time', async () => {
    answers({ error: 'upstream' }, { status: 502 });
    await show();
    const ours = () => el.textContent.includes('התוצר המקומי הגולמי - אומדן סופי');
    const search = () => el.querySelector('input').closest('label');
    const chips = () => button('כל השבוע').parentElement;
    const pickers = () => button('חשיבות').parentElement.parentElement;
    expect(ours()).toBe(true);
    expect([search(), chips(), pickers()].map((node) => node.hidden)).toEqual([false, false, false]);

    await act(async () => { button('היומן המלא של TradingView').click(); });
    // Neither our list nor the filters that only work on it.
    expect(ours()).toBe(false);
    expect([search(), chips(), pickers()].map((node) => node.hidden)).toEqual([true, true, true]);
    expect(el.querySelector('[role="status"]').textContent).toBe(CALENDAR_FULL_NOTICE);
    expect(button('נסה שוב')).toBeUndefined();
    expect(el.textContent).not.toContain('אין אירועים');

    await act(async () => { button('חזרה לרשימה הקצרה').click(); });
    expect(ours()).toBe(true);
    expect([search(), chips(), pickers()].map((node) => node.hidden)).toEqual([false, false, false]);
    expect(el.querySelector('[role="status"]').textContent).toBe(CALENDAR_OFFICIAL_NOTICE);
  });

  it('goes to the full list when "נסה שוב" gets an answer', async () => {
    answers({ error: 'upstream' }, { status: 502 });
    await show();
    let answer;
    vi.stubGlobal('fetch', vi.fn(() => new Promise((resolve) => { answer = resolve; })));
    await act(async () => { button('נסה שוב').click(); });
    expect(button('בודק').disabled).toBe(true);
    expect(el.textContent).toContain('התוצר המקומי הגולמי - אומדן סופי');
    await act(async () => { answer(jsonResponse(WEEK)); });
    expect(el.textContent).toContain('מדד המחירים לצרכן הליבה');
    expect(el.textContent).not.toContain(CALENDAR_OFFICIAL_NOTICE);
    expect(button('TradingView')).toBeUndefined();
  });

  it('keeps the saved week on screen when the worker returns 502, and says when it is from', async () => {
    save(WEEK, CALENDAR_CACHE_TTL_MS + 60_000);
    answers({ error: 'upstream' }, { status: 502 });
    await show();
    expect(el.textContent).toContain('מדד המחירים לצרכן הליבה');
    expect(el.textContent).toContain(calendarStaleNotice(NOW - CALENDAR_CACHE_TTL_MS - 60_000));
    expect(el.textContent).not.toContain(CALENDAR_LOAD_ERROR);
    expect(fetch).toHaveBeenCalledTimes(1);
  });

  it('marks a worker stale week so retry does not treat it as fresh', async () => {
    const updated = NOW - 30 * HOUR;
    answers(WEEK, { headers: { 'X-Calendar-Stale': '1', 'X-Calendar-Updated': new Date(updated).toISOString() } });
    await show();
    expect(el.textContent).toContain('מדד המחירים לצרכן הליבה');
    expect(el.textContent).toContain(calendarStaleNotice(updated));
    const stored = JSON.parse(localStorage.getItem(CACHE_KEY));
    expect(NOW - stored.ts).toBeGreaterThan(CALENDAR_CACHE_TTL_MS);
  });

  it('shows an error only when there is no list and no official date either', async () => {
    vi.setSystemTime(Date.parse('2028-03-01T12:00:00Z'));
    answers({ error: 'timeout' }, { status: 502 });
    await show();
    expect(el.querySelector('[role="alert"]').textContent).toContain(CALENDAR_LOAD_ERROR);
    expect(el.querySelector('[role="status"]')).toBeNull();
  });
});
