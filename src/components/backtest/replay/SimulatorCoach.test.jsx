// @vitest-environment happy-dom
import { act } from 'react';
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { createRoot } from 'react-dom/client';

const usage = vi.hoisted(() => ({ now: {} }));
vi.mock('../../../hooks/useAiUsage', () => ({ useAiUsage: () => usage.now }));

import SimulatorCoach from './SimulatorCoach';

const TEXT = '**חוזקות**\n• המחיר **1.2%** מעל EMA50\n**חולשות**\n• הסטופ צמוד\n**המלצות לפעולה**\n• חכה';
const ALL = { market: true, setup: true, trade: true, run: true };
let root;
let props;
const buttons = () => [...document.querySelectorAll('button')];
const text = () => document.body.textContent;

function render(changes) {
  props = { answer: null, can: ALL, clock: 1000, onAsk: vi.fn(), onSaveNote: vi.fn(async () => {}), ...changes };
  root ||= createRoot(document.body.appendChild(document.createElement('div')));
  act(() => root.render(<SimulatorCoach {...props} />));
}

describe('the AI panel of the simulator', () => {
  beforeAll(() => { globalThis.IS_REACT_ACT_ENVIRONMENT = true; });
  beforeEach(() => { usage.now = { loading: false, used: 15, limit: 200, premium: true, unlimited: false, refresh: vi.fn() }; });
  afterEach(() => { act(() => root.unmount()); root = null; document.body.innerHTML = ''; });

  it('offers a question only when there is something to ask about', () => {
    render({ can: { market: true, setup: false, trade: false, run: false } });
    expect(buttons().map((b) => b.disabled)).toEqual([false, true, true, true]);
    // Every question says what its answer gives, and a closed one also says when it opens.
    expect(buttons()[0].textContent).toBe('מה מצב השוק עכשיו?מה המגמה, איפה הרמות ולמה לחכות');
    expect(buttons()[1].textContent).toBe('בדוק את העסקה שלילפני הכניסה: מה טוב, מה מסוכן ומה לשנותנפתח אחרי שבוחרים לונג או שורט');
    expect(text()).toContain('נשארו לך 185 שאלות היום');
    act(() => buttons()[0].click());
    expect(props.onAsk).toHaveBeenCalledWith('market');
  });

  it('asks nothing when the questions of the day are used up', () => {
    usage.now = { ...usage.now, used: 200 };
    render();
    expect(buttons().every((b) => b.disabled)).toBe(true);
    expect(document.querySelector('[role="alert"]')).not.toBeNull();
  });

  it('waits for one answer at a time, and then counts the questions again', () => {
    render({ answer: { question: 'market', at: 1000, loading: true } });
    expect(buttons().every((b) => b.disabled)).toBe(true);
    expect(usage.now.refresh).not.toHaveBeenCalled();
    render({ answer: { question: 'market', at: 1000, text: TEXT } });
    expect(usage.now.refresh).toHaveBeenCalledTimes(1);
  });

  it('shows the answer in three parts, and says when the chart has moved on', () => {
    render({ answer: { question: 'setup', at: 1000, text: TEXT } });
    for (const title of ['מה טוב בעסקה', 'מה מסוכן בה', 'מה לשנות']) expect(text()).toContain(title);
    expect(document.querySelector('[data-testid="simulator-answer"] b').textContent).toBe('1.2%');
    expect(text()).not.toContain('הגרף התקדם');
    render({ clock: 2000, answer: { question: 'setup', at: 1000, text: TEXT } });
    expect(text()).toContain('הגרף התקדם מאז התשובה');
  });

  it('keeps a review with its trade, once', async () => {
    render({ answer: { question: 'trade', at: 1000, tradeId: 't1', text: TEXT } });
    await act(async () => { buttons().at(-1).click(); });
    expect(props.onSaveNote).toHaveBeenCalledWith('t1', expect.stringContaining('תחקור AI\nמה עשית טוב:'));
    expect(text()).toContain('נשמר בהערות של העסקה');
    expect(buttons()).toHaveLength(4); // the save button is gone
  });

  it('lets the user try again when the note was not saved', async () => {
    render({ answer: { question: 'trade', at: 1000, tradeId: 't1', text: TEXT }, onSaveNote: vi.fn(async () => { throw new Error('offline'); }) });
    await act(async () => { buttons().at(-1).click(); });
    expect(buttons().at(-1).textContent).toContain('שמור בהערות');
    expect(buttons().at(-1).disabled).toBe(false);
  });
});
