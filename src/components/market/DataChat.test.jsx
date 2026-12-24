// @vitest-environment happy-dom
import { act } from 'react';
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { createRoot } from 'react-dom/client';
import { MemoryRouter, useLocation } from 'react-router-dom';
import { LazyMotion, MotionGlobalConfig, domAnimation } from 'framer-motion';
import { NOW, sampleTrades } from '../../utils/dataChat/dataChatFixtures';

const usage = { loading: false, limit: 20, used: 3, premium: false, refresh: vi.fn() };
const log = { entries: [], add: vi.fn(), remove: vi.fn() };

vi.mock('../../services/dataChatApi', () => ({ explainAnswer: vi.fn() }));
vi.mock('../../hooks/useAiUsage', () => ({ useAiUsage: () => usage }));
vi.mock('../../hooks/useDataChatLog', () => ({ useDataChatLog: () => log }));
vi.mock('../../hooks/useUserStrategies', () => ({ useUserStrategies: () => ({ allStrategies: ['Wyckoff', 'Order Block'] }) }));

const { explainAnswer } = await import('../../services/dataChatApi');
const { default: DataChat } = await import('./DataChat');

const trades = sampleTrades();
const LOSING = 'איפה אני מפסיד הכי הרבה?';
const WORDS = 'הכי הרבה הפסדת ב-XAUUSD: נטו -$860.65 ב-27 עסקאות.';

let root;
let el;
let path;
let props;
function Address({ onPath }) {
  const { pathname } = useLocation();
  onPath(pathname);
  return null;
}
const show = (over = {}) => act(async () => {
  props = { ...props, ...over };
  root.render(
    <MemoryRouter initialEntries={['/trade-ai']}>
      <Address onPath={(value) => { path = value; }} />
      <LazyMotion features={domAnimation} strict><DataChat {...props} /></LazyMotion>
    </MemoryRouter>,
  );
});
// Marks that only keep a number in its direction are not part of the text.
const text = (node = document.body) => node.textContent.replace(/[\u200E\u200F\u2066-\u2069]/g, '');
const box = () => el.querySelector('textarea');
const button = (name) => [...document.body.querySelectorAll('button')].find((node) => node.getAttribute('aria-label') === name || node.title === name || text(node).trim() === name);
const click = (node) => act(async () => { node.click(); });
const type = (value) => act(async () => {
  Object.getOwnPropertyDescriptor(HTMLTextAreaElement.prototype, 'value').set.call(box(), value);
  box().dispatchEvent(new Event('input', { bubbles: true }));
});
const press = (more = {}) => act(async () => { box().dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true, cancelable: true, ...more })); });
const ask = async (question) => {
  await type(question);
  await click(button('שליחה'));
};
const questions = () => [...el.querySelectorAll('[data-question]')];
/** An answer that comes only when the test says so. */
const later = () => {
  let answer;
  explainAnswer.mockReturnValueOnce(new Promise((resolve) => { answer = resolve; }));
  return (value) => act(async () => { answer(value); });
};

beforeAll(() => {
  globalThis.IS_REACT_ACT_ENVIRONMENT = true;
  MotionGlobalConfig.skipAnimations = true;
  window.HTMLElement.prototype.animate = () => ({
    cancel() {}, finish() {}, play() {}, pause() {}, addEventListener() {}, removeEventListener() {},
    finished: Promise.resolve(), ready: Promise.resolve(), currentTime: 0, playState: 'finished',
  });
});
beforeEach(async () => {
  vi.clearAllMocks();
  vi.useFakeTimers({ now: NOW, toFake: ['Date', 'setTimeout', 'clearTimeout'] });
  Object.assign(usage, { loading: false, limit: 20, used: 3, premium: false });
  log.entries = [];
  explainAnswer.mockResolvedValue({ answer: WORDS });
  props = { heightClass: 'h-96', trades, loading: false, journalId: 'j1', journalName: 'היומן הראשי', active: true };
  el = document.createElement('div');
  document.body.appendChild(el);
  root = createRoot(el);
  await show();
});
afterEach(async () => {
  await act(async () => { root.unmount(); });
  el.remove();
  vi.useRealTimers();
});

describe('before a question', () => {
  it('says whose trades the answers are from, and that the numbers are not the work of the AI', () => {
    expect(text(el)).toContain('התשובות מתוך היומן הראשי');
    expect(text(el)).toContain('כל מספר מחושב מהעסקאות שלך, וה-AI רק מסביר אותו במילים פשוטות');
    expect(text(el)).toContain('נשארו 17 מתוך 20 שאלות היום');
  });

  it('puts a ready question in the box, and does not send it', async () => {
    await click(button(LOSING));
    expect(box().value).toBe(LOSING);
    expect(explainAnswer).not.toHaveBeenCalled();
    expect(questions()).toHaveLength(0);
  });

  it('waits for the trades', async () => {
    await show({ loading: true, trades: [] });
    expect(box().placeholder).toBe('טוען את העסקאות שלך…');
    await ask(LOSING);
    expect(explainAnswer).not.toHaveBeenCalled();
    expect(questions()).toHaveLength(0);
    expect(box().value).toBe(LOSING);

    await show({ loading: false, trades });
    await click(button('שליחה'));
    expect(questions()).toHaveLength(1);
  });

  it('sends with Enter, and not with Shift+Enter or in the middle of a word', async () => {
    await type(LOSING);
    await press({ shiftKey: true });
    await press({ isComposing: true });
    expect(explainAnswer).not.toHaveBeenCalled();
    await press();
    expect(explainAnswer).toHaveBeenCalledTimes(1);
  });

  it('does not send an empty question', async () => {
    await type('   ');
    await press();
    expect(button('שליחה').disabled).toBe(true);
    expect(questions()).toHaveLength(0);
  });
});

describe('an answer', () => {
  it('shows the words of the AI, the numbers in a table and what they are based on', async () => {
    const answer = later();
    await ask(LOSING);
    expect(box().value).toBe('');
    expect(text(questions()[0])).toBe(LOSING);
    const [{ question, previous, pack }] = explainAnswer.mock.calls[0];
    expect({ question, previous }).toEqual({ question: LOSING, previous: '' });
    expect(pack.answer).toContain('XAUUSD');

    await answer({ answer: WORDS });
    const shown = text(questions()[0]);
    expect(shown).toContain(WORDS);
    expect(shown).toContain('מבוסס על: 96 עסקאות סגורות · 24/09/2026 - 23/12/2026 · היומן הראשי');
    expect(shown).not.toContain('ה-AI');
    const cells = [...el.querySelectorAll('tbody tr')].map((row) => [...row.cells].map((cell) => text(cell)));
    expect(cells[0].join(' ')).toContain('XAUUSD (נכס)');
    expect(cells[0]).toContain('-$860.65');
    expect(usage.refresh).toHaveBeenCalled();
  });

  it('keeps the minus on the left of its number inside the Hebrew words', async () => {
    await ask(LOSING);
    const isolated = [...questions()[0].querySelectorAll('p bdi')];
    expect(isolated.find((node) => node.textContent === '-$860.65').dir).toBe('ltr');
    expect(isolated.find((node) => node.textContent === 'XAUUSD')).toBeTruthy();
  });

  it('writes the question and its answer to the log of the user', async () => {
    await ask(LOSING);
    expect(log.add).toHaveBeenCalledTimes(1);
    expect(log.add.mock.calls[0][0]).toMatchObject({
      q: LOSING, a: WORDS, by: 'ai', at: NOW.getTime(), names: ['xauusd'], basis: ['96 עסקאות סגורות', '24/09/2026 - 23/12/2026', 'היומן הראשי'],
    });
  });

  it.each([
    ['down', 'ה-AI לא זמין כרגע, ולכן זו התשובה שהמערכת חישבה.'],
    ['refused', 'התשובה של ה-AI לא עברה את הבדיקה מול הנתונים, ולכן זו התשובה שהמערכת חישבה.'],
  ])('is the one from the code when the AI is %s, and says so', async (why, line) => {
    explainAnswer.mockResolvedValue({ answer: '', why });
    await ask(LOSING);
    const [{ pack }] = explainAnswer.mock.calls[0];
    expect(text(questions()[0])).toContain(pack.answer.split('\n')[0]);
    expect(text(questions()[0])).toContain(line);
    expect(log.add.mock.calls[0][0]).toMatchObject({ a: pack.answer, by: 'code', why });
  });

  it('comes at once and costs nothing when there is nothing for the AI to explain', async () => {
    await show({ trades: [] });
    await ask(LOSING);
    expect(explainAnswer).not.toHaveBeenCalled();
    expect(text(questions()[0])).toContain('אין עדיין עסקאות סגורות');
    expect(log.add).toHaveBeenCalledTimes(1);
  });

  it('is copied as plain text', async () => {
    const writeText = vi.spyOn(navigator.clipboard, 'writeText').mockResolvedValue();
    await ask(LOSING);
    await click(button('העתק תשובה'));
    expect(writeText).toHaveBeenCalledWith(WORDS);
    expect(text(el)).toContain('הועתק');
    writeText.mockRestore();
  });
});

describe('the next question', () => {
  it('waits 6 seconds after the last one, and shows that it is waiting', async () => {
    await ask(LOSING);
    await ask('איזו אסטרטגיה הכי טובה שלי?');
    expect(questions()).toHaveLength(2);
    expect(explainAnswer).toHaveBeenCalledTimes(1);
    await act(async () => { await vi.advanceTimersByTimeAsync(5_900); });
    expect(explainAnswer).toHaveBeenCalledTimes(1);
    await act(async () => { await vi.advanceTimersByTimeAsync(200); });
    expect(explainAnswer).toHaveBeenCalledTimes(2);
    expect(text(questions()[1])).toContain(WORDS);
  });

  it('is not taken while an answer is on its way', async () => {
    const answer = later();
    await ask(LOSING);
    await type('מה השתנה החודש?');
    expect(button('שליחה').disabled).toBe(true);
    await press();
    expect(questions()).toHaveLength(1);
    await answer({ answer: WORDS });
    expect(button('שליחה').disabled).toBe(false);
    expect(box().value).toBe('מה השתנה החודש?');
  });

  it('can go on from the one before it, in the same journal only', async () => {
    await ask('מה אחוז ההצלחה שלי בזהב?');
    await ask('ומה עם ETH?');
    await act(async () => { await vi.advanceTimersByTimeAsync(6_000); });
    const second = explainAnswer.mock.calls[1][0];
    expect(second.previous).toBe('מה אחוז ההצלחה שלי בזהב?');
    expect(second.pack.answer).toContain('ETHUSDT');

    await show({ journalId: 'j2', journalName: 'יומן אחר' });
    await ask('ומה עם BTC?');
    await act(async () => { await vi.advanceTimersByTimeAsync(6_000); });
    expect(explainAnswer.mock.calls[2][0].previous).toBe('');
  });

  it('starts from nothing after "שיחה חדשה"', async () => {
    await ask('מה אחוז ההצלחה שלי בזהב?');
    await click(button('שיחה חדשה'));
    expect(questions()).toHaveLength(0);
    expect(log.remove).not.toHaveBeenCalled();
    await ask('ומה עם ETH?');
    await act(async () => { await vi.advanceTimersByTimeAsync(6_000); });
    expect(explainAnswer.mock.calls[1][0].previous).toBe('');
  });
});

describe('the daily limit', () => {
  it('gives the question back when the server says that the day is over', async () => {
    explainAnswer.mockResolvedValue({ answer: '', limit: 'הגעת למכסה היומית' });
    await ask(LOSING);
    expect(questions()).toHaveLength(0);
    expect(box().value).toBe(LOSING);
    expect(text(el.querySelector('[role="alert"]'))).toContain('הגעת למכסה היומית');
    expect(log.add).not.toHaveBeenCalled();
    expect(usage.refresh).toHaveBeenCalled();
  });

  it('closes the box when no questions are left, and points a free user to Premium', async () => {
    usage.used = 20;
    await show();
    expect(box().disabled).toBe(true);
    expect(button(LOSING).disabled).toBe(true);
    expect(text(el)).toContain('נשארו 0 מתוך 20 שאלות היום');
    await click(button('לשדרוג Premium'));
    expect(path).toBe('/premium');
  });
});

describe('the question log', () => {
  const entry = (id, over = {}) => ({
    id, at: new Date(2026, 11, 20, 9, 30).getTime(), q: `שאלה ${id}`, a: `תשובה ${id}`, by: 'code', why: '', names: [], table: null, basis: ['12 עסקאות סגורות'], caveats: [], ...over,
  });
  const openHistory = () => click(button('השאלות ששאלת'));

  it('says when it is empty', async () => {
    await openHistory();
    expect(text()).toContain('עוד לא שאלת כאן שאלות');
    expect(button('מחק הכל')).toBeUndefined();
  });

  it('opens an old answer as it was, with its date, and asks nothing', async () => {
    log.entries = [entry('ב'), entry('א')];
    await show();
    await openHistory();
    expect(text()).toContain('40 השאלות האחרונות. רק אתה רואה אותן.');
    await click([...document.body.querySelectorAll('button')].find((node) => text(node).startsWith('שאלה א')));
    expect(questions()).toHaveLength(1);
    expect(text(questions()[0])).toContain('תשובה א');
    expect(text(questions()[0])).toContain('התשובה מ-20/12/2026');
    expect(text(questions()[0])).toContain('מבוסס על: 12 עסקאות סגורות');
    expect(text()).not.toContain('40 השאלות האחרונות');
    expect(explainAnswer).not.toHaveBeenCalled();
    expect(log.add).not.toHaveBeenCalled();
  });

  it('deletes one question, also from the screen', async () => {
    log.entries = [entry('א')];
    await show();
    await openHistory();
    await click([...document.body.querySelectorAll('button')].find((node) => text(node).startsWith('שאלה א')));
    await openHistory();
    await click(button('מחק שאלה'));
    expect(log.remove).toHaveBeenCalledWith(['א']);
    expect(questions()).toHaveLength(0);
  });

  it('deletes all of them only after it asked', async () => {
    log.entries = [entry('ב'), entry('א')];
    await show();
    await openHistory();
    await click(button('מחק הכל'));
    expect(text()).toContain('למחוק את כל השאלות?');
    expect(text()).toContain('העסקאות לא משתנות');
    expect(log.remove).not.toHaveBeenCalled();
    const confirm = [...document.body.querySelectorAll('button')].filter((node) => /מחק|אישור/.test(text(node))).pop();
    await click(confirm);
    expect(log.remove).toHaveBeenCalledWith(['ב', 'א']);
  });
});

it('reads the number of questions that are left again when its tab opens', async () => {
  await show({ active: false });
  expect(usage.refresh).not.toHaveBeenCalled();
  await show({ active: true });
  expect(usage.refresh).toHaveBeenCalledTimes(1);
});
