// @vitest-environment happy-dom
import { act } from 'react';
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { createRoot } from 'react-dom/client';
import { MemoryRouter, useLocation } from 'react-router-dom';
import { LazyMotion, MotionGlobalConfig, domAnimation } from 'framer-motion';
import { NOW, sampleTrades } from '../../utils/dataChat/dataChatFixtures';
import { journalBooks } from '../../utils/journalBooks';

const auth = { isPremium: true };
const page = { activeJournal: { id: 'j2', name: 'Bybit' }, setActiveJournalId: vi.fn() };
const usage = { loading: false, limit: 200, used: 3, premium: true, imageLimit: 10, imageUsed: 1, refresh: vi.fn() };
const log = { entries: [], add: vi.fn(), remove: vi.fn() };

vi.mock('../../contexts/AuthContext', () => ({ useAuth: () => auth }));
vi.mock('../../contexts/JournalContext', () => ({ useJournalContext: () => page }));
vi.mock('../../services/dataChatApi', () => ({ explainAnswer: vi.fn() }));
vi.mock('../../services/groqApi', () => ({ sendMessageStream: vi.fn() }));
vi.mock('../../services/coingeckoApi', () => ({ fetchCoinChart: vi.fn() }));
vi.mock('../../hooks/useAiUsage', () => ({ useAiUsage: () => usage }));
vi.mock('../../hooks/useDataChatLog', () => ({ useDataChatLog: () => log }));
vi.mock('../../hooks/useUserStrategies', () => ({ useUserStrategies: () => ({ allStrategies: ['Wyckoff', 'Order Block'] }) }));
vi.mock('../../utils/aiChatHelpers', async (original) => ({ ...await original(), fileToCompressedDataUrl: vi.fn(async () => 'data:image/jpeg;base64,AAAA') }));
vi.mock('./ChatChart', () => ({ default: ({ coinSymbol }) => <div data-testid="coin-chart">{coinSymbol}</div> }));
vi.mock('../journal/AnalystInsights', () => ({
  default: ({ trades, journals }) => <div data-testid="check">{trades.length} trades checked, {journals.map(({ name }) => name).join(' and ')}</div>,
}));

const { explainAnswer } = await import('../../services/dataChatApi');
const { sendMessageStream } = await import('../../services/groqApi');
const { fetchCoinChart } = await import('../../services/coingeckoApi');
const { default: AIChat } = await import('./AIChat');

const trades = sampleTrades().map((trade) => ({ ...trade, journalId: 'j1' }));
const [MAIN] = journalBooks(trades, [{ id: 'j1', name: 'היומן הראשי' }]);
// The same trades, split between two journals: gold in one, and the rest in the other.
const BOOKS = journalBooks(
  trades.map((trade) => ({ ...trade, journalId: trade.pair === 'XAUUSD' ? 'j1' : 'j2' })),
  [{ id: 'j1', name: 'היומן הראשי' }, { id: 'j2', name: 'Bybit' }],
);
const LOSING = 'איפה אני מפסיד הכי הרבה?';
const WORDS = 'הכי הרבה הפסדת ב-XAUUSD: נטו -$860.65 ב-27 עסקאות.';
const SPRING = 'מה זה Spring?';
const EXPLAINED = 'Spring הוא שבירה קצרה של התמיכה.';

/** Told by the test when the content changes its size. */
const watching = new Set();
globalThis.ResizeObserver = class {
  constructor(callback) { this.callback = callback; }
  observe() { watching.add(this.callback); }
  unobserve() {}
  disconnect() { watching.delete(this.callback); }
};

let root;
let el;
let path;
let props;
function Address({ onPath }) {
  const { pathname, search } = useLocation();
  onPath(pathname + search);
  return null;
}
const show = (over = {}) => act(async () => {
  props = { ...props, ...over };
  root.render(
    <MemoryRouter initialEntries={['/trade-ai']}>
      <Address onPath={(value) => { path = value; }} />
      <LazyMotion features={domAnimation} strict><AIChat {...props} /></LazyMotion>
    </MemoryRouter>,
  );
});
const start = async (over) => {
  el = document.createElement('div');
  document.body.appendChild(el);
  root = createRoot(el);
  await show(over);
};
const leave = async () => {
  await act(async () => { root.unmount(); });
  el.remove();
};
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
const pass = (ms) => act(async () => { await vi.advanceTimersByTimeAsync(ms); });
const ask = async (question) => {
  await type(question);
  await click(button('שליחה'));
};
const attach = (file = new File(['x'], 'chart.png', { type: 'image/png' })) => act(async () => {
  const input = el.querySelector('input[type="file"]');
  Object.defineProperty(input, 'files', { configurable: true, value: [file] });
  input.dispatchEvent(new Event('change', { bubbles: true }));
});
const questions = () => [...el.querySelectorAll('[data-question]')].map((node) => text(node));
const answers = () => [...el.querySelectorAll('[data-answer]')];
const alert = () => { const node = el.querySelector('[role="alert"]'); return node ? text(node) : ''; };
/** What was sent to the general AI: the messages and the trades beside them. */
const sent = (call = 0) => ({ messages: sendMessageStream.mock.calls[call][0], context: sendMessageStream.mock.calls[call][3] });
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
  localStorage.clear();
  auth.isPremium = true;
  Object.assign(usage, { loading: false, limit: 200, used: 3, premium: true, imageLimit: 10, imageUsed: 1 });
  log.entries = [];
  explainAnswer.mockResolvedValue({ answer: WORDS });
  sendMessageStream.mockImplementation(async (messages, onChunk) => { onChunk(EXPLAINED); });
  fetchCoinChart.mockResolvedValue(null);
  props = { heightClass: 'h-96', uid: 'user-a', books: [MAIN], bookId: null, onBook: vi.fn(), loading: false };
  await start();
});
afterEach(async () => {
  await leave();
  vi.useRealTimers();
});

describe('an empty chat', () => {
  it('says what one chat can do, with no tabs', () => {
    expect(el.querySelector('[role="tab"]')).toBeNull();
    expect(text(el)).toContain('שאל על המסחר שלך');
    expect(text(el)).toContain('היומן הראשי');
    for (const name of [LOSING, 'בדיקת הסיכון והתוכנית שלי', 'ניתוח של צילום גרף']) expect(button(name)).toBeTruthy();
    expect(text(el)).toContain('נשארו 197 מתוך 200 שאלות היום');
  });

  it('puts a ready question in the box, and does not send it', async () => {
    await click(button(LOSING));
    expect(box().value).toBe(LOSING);
    expect(explainAnswer).not.toHaveBeenCalled();
    expect(questions()).toHaveLength(0);
  });

  it('waits for the trades', async () => {
    await show({ loading: true, books: [{ ...MAIN, trades: [] }] });
    expect(box().placeholder).toBe('טוען את העסקאות שלך…');
    await ask(LOSING);
    expect(questions()).toHaveLength(0);
    expect(box().value).toBe(LOSING);
    await show({ loading: false, trades });
    await click(button('שליחה'));
    expect(questions()).toEqual([LOSING]);
  });

  it('sends with Enter, and not with Shift+Enter, in the middle of a word or with nothing written', async () => {
    await type('   ');
    await press();
    expect(button('שליחה').disabled).toBe(true);
    await type(LOSING);
    await press({ shiftKey: true });
    await press({ isComposing: true });
    expect(questions()).toHaveLength(0);
    await press();
    expect(questions()).toEqual([LOSING]);
  });
});

describe('a question about the trades', () => {
  it('shows the words of the AI, the numbers in a table and what they are based on', async () => {
    const answer = later();
    await ask(LOSING);
    expect(box().value).toBe('');
    expect(text(el)).toContain('בודק את העסקאות שלך');
    const [{ question, previous, pack }] = explainAnswer.mock.calls[0];
    expect({ question, previous }).toEqual({ question: LOSING, previous: '' });
    expect(pack.answer).toContain('XAUUSD');

    await answer({ answer: WORDS });
    const shown = text(answers()[0]);
    expect(shown).toContain(WORDS);
    expect(shown).toContain('מבוסס על: 96 עסקאות סגורות · 24/09/2026 - 23/12/2026 · היומן הראשי');
    const cells = [...el.querySelectorAll('tbody tr')].map((row) => [...row.cells].map((cell) => text(cell)));
    expect(cells[0].join(' ')).toContain('XAUUSD (נכס)');
    expect(cells[0]).toContain('-$860.65');
    expect(sendMessageStream).not.toHaveBeenCalled();
    expect(usage.refresh).toHaveBeenCalled();
  });

  it('keeps the minus on the left of its number inside the Hebrew words', async () => {
    await ask(LOSING);
    const isolated = [...answers()[0].querySelectorAll('p bdi')];
    expect(isolated.find((node) => node.textContent === '-$860.65').dir).toBe('ltr');
    expect(isolated.find((node) => node.textContent === 'XAUUSD')).toBeTruthy();
  });

  it('is written to the account of the user', async () => {
    await ask(LOSING);
    expect(log.add).toHaveBeenCalledTimes(1);
    expect(log.add.mock.calls[0][0]).toMatchObject({
      q: LOSING, a: WORDS, by: 'ai', at: NOW.getTime(), names: ['xauusd'], basis: ['96 עסקאות סגורות', '24/09/2026 - 23/12/2026', 'היומן הראשי'],
    });
  });

  it.each([
    [{ why: 'down' }, 'ה-AI לא זמין כרגע, ולכן זו התשובה שהמערכת חישבה.'],
    [{ why: 'refused' }, 'התשובה של ה-AI לא עברה את הבדיקה מול הנתונים, ולכן זו התשובה שהמערכת חישבה.'],
    [{ limit: 'הגעת למכסה היומית' }, 'שאלות ה-AI להיום נגמרו, ולכן זו התשובה שהמערכת חישבה.'],
  ])('is answered by the code when the AI is not there (%o), and says so', async (reply, line) => {
    explainAnswer.mockResolvedValue({ answer: '', ...reply });
    await ask(LOSING);
    const [{ pack }] = explainAnswer.mock.calls[0];
    expect(text(answers()[0])).toContain(pack.answer.split('\n')[0]);
    expect(text(answers()[0])).toContain(line);
  });

  it('is still answered when no questions are left, without asking the AI', async () => {
    usage.used = 200;
    await show();
    await ask(LOSING);
    expect(explainAnswer).not.toHaveBeenCalled();
    expect(text(answers()[0])).toContain('XAUUSD');
    expect(text(answers()[0])).toContain('שאלות ה-AI להיום נגמרו');
  });

  it('comes at once and costs nothing when there is nothing for the AI to explain', async () => {
    await show({ books: [{ ...MAIN, trades: [] }] });
    await ask(LOSING);
    expect(explainAnswer).not.toHaveBeenCalled();
    expect(text(answers()[0])).toContain('אין עדיין עסקאות סגורות');
  });

  it('can go on from the one before it, in the same journal only', async () => {
    await ask('מה אחוז ההצלחה שלי בזהב?');
    await ask('ומה עם ETH?');
    expect(explainAnswer).toHaveBeenCalledTimes(1);
    await pass(6_000);
    expect(explainAnswer.mock.calls[1][0].previous).toBe('מה אחוז ההצלחה שלי בזהב?');
    expect(explainAnswer.mock.calls[1][0].pack.answer).toContain('ETHUSDT');

    await show({ books: [{ ...MAIN, id: 'j2', name: 'יומן אחר' }] });
    await ask('ומה עם BTC?');
    await pass(6_000);
    expect(explainAnswer.mock.calls[2][0].previous).toBe('');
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
});

describe('a general question', () => {
  it('goes to the AI without the trades, and its answer has no "based on"', async () => {
    await ask(SPRING);
    expect(explainAnswer).not.toHaveBeenCalled();
    expect(sent()).toEqual({ messages: [{ role: 'user', text: SPRING }], context: null });
    expect(text(answers()[0])).toContain(EXPLAINED);
    expect(text(answers()[0])).not.toContain('מבוסס על');
    expect(log.add).not.toHaveBeenCalled();
  });

  it('takes the trades along when it speaks of the trader', async () => {
    await ask('מתי כדאי לי לצאת מעסקה?');
    expect(sent().context).toMatchObject({ closedTotal: expect.any(Number), journal: 'היומן הראשי' });
  });

  it('knows what was said before it, the numbers too, and not more than the server reads', async () => {
    await ask(LOSING);
    await ask(SPRING);
    await pass(6_000);
    const [first, second, third] = sent().messages;
    expect(first).toEqual({ role: 'user', text: LOSING });
    expect(second.role).toBe('model');
    expect(second.text).toContain(WORDS);
    expect(second.text).toContain('XAUUSD');
    expect(third).toEqual({ role: 'user', text: SPRING });
    for (let i = 0; i < 4; i += 1) {
      await ask('ומה זה LPS');
      await pass(6_000);
    }
    const { messages } = sent(4);
    expect(messages).toHaveLength(7);
    expect(messages[0].role).toBe('user');
  });

  it('shows the words while they are written', async () => {
    let finish;
    sendMessageStream.mockImplementation(async (messages, onChunk) => {
      onChunk('Spring הוא');
      await new Promise((resolve) => { finish = resolve; });
      onChunk(' שבירה');
    });
    await ask(SPRING);
    await pass(40);
    expect(text(el)).toContain('Spring הוא');
    expect(answers()).toHaveLength(0);
    await act(async () => { finish(); });
    expect(text(answers()[0])).toContain('Spring הוא שבירה');
  });

  it('gives the question back when nothing came, and tries again', async () => {
    sendMessageStream.mockRejectedValueOnce(new Error('שירות ה-AI עמוס כרגע'));
    await ask(SPRING);
    expect(alert()).toContain('שירות ה-AI עמוס כרגע');
    expect(questions()).toHaveLength(0);
    expect(box().value).toBe(SPRING);
    await click(button('נסה שוב'));
    await pass(6_000);
    expect(text(answers()[0])).toContain(EXPLAINED);
    expect(alert()).toBe('');
  });

  it('keeps the part that came before it broke', async () => {
    sendMessageStream.mockImplementation(async (messages, onChunk) => { onChunk('חצי תשובה'); throw new Error('נותק'); });
    await ask(SPRING);
    expect(text(answers()[0])).toContain('חצי תשובה');
    expect(alert()).toContain('נותק');
    expect(button('נסה שוב')).toBeUndefined();
  });

  it('adds the chart of a coin when it comes', async () => {
    fetchCoinChart.mockResolvedValue({ prices: [[1, 2], [2, 3]] });
    await ask('לאן הולך ביטקוין?');
    await pass(10);
    expect(text(el.querySelector('[data-testid="coin-chart"]'))).toBe('BTC');
  });

  it('is not sent when no questions are left, and points a free user to Premium', async () => {
    auth.isPremium = false;
    Object.assign(usage, { used: 20, limit: 20, premium: false });
    await show();
    await ask(SPRING);
    expect(sendMessageStream).not.toHaveBeenCalled();
    expect(box().value).toBe(SPRING);
    expect(alert()).toContain('הגעת למכסה היומית');
    await act(async () => { [...el.querySelectorAll('a')].find((node) => node.textContent === 'לשדרוג Premium').click(); });
    expect(path).toBe('/premium');
  });
});

describe('a picture of a chart', () => {
  it('goes alone, with the question that was written beside it', async () => {
    await ask(LOSING);
    await attach();
    expect(el.querySelector('img[alt="הגרף שיישלח"]')).toBeTruthy();
    expect(box().placeholder).toBe('מה תרצה לדעת על הגרף?');
    expect(text(el)).toContain('נשארו 9 ניתוחי גרף היום');
    await ask('האם זה Spring?');
    await pass(6_000);
    const { messages, context } = sent();
    expect(messages).toHaveLength(1);
    expect(messages[0]).toMatchObject({ role: 'user', image: 'data:image/jpeg;base64,AAAA' });
    expect(messages[0].text).toContain('האם זה Spring?');
    expect(messages[0].text).toContain('1. מבנה כללי');
    expect(context).toBeNull();
    expect(el.querySelector('img[alt="הגרף שצורף"]')).toBeTruthy();
    expect(text(answers()[1])).toContain('אינו ייעוץ השקעות');
  });

  it('can be sent with no words, and taken away before that', async () => {
    await attach();
    expect(button('שליחה').disabled).toBe(false);
    await click(button('הסרת הצילום'));
    expect(button('שליחה').disabled).toBe(true);
    await attach();
    await click(button('שליחה'));
    expect(sent().messages[0].image).toBeTruthy();
  });

  it('takes a picture and nothing else', async () => {
    await attach(new File(['x'], 'notes.pdf', { type: 'application/pdf' }));
    expect(alert()).toContain('יש לבחור קובץ תמונה');
    expect(el.querySelector('img[alt="הגרף שיישלח"]')).toBeNull();
  });

  it('is for Premium', async () => {
    auth.isPremium = false;
    await show();
    await click(button('צירוף צילום גרף'));
    expect(alert()).toContain('פתוח למנויי Premium');
    await attach();
    expect(el.querySelector('img[alt="הגרף שיישלח"]')).toBeNull();
  });

  it('stops at its own daily limit', async () => {
    usage.imageUsed = 10;
    await show();
    await attach();
    await click(button('שליחה'));
    expect(alert()).toContain('ניתוחי התמונות היומית');
    expect(sendMessageStream).not.toHaveBeenCalled();
  });
});

describe('the risk and the plan', () => {
  it.each([['the button', () => click(button('בדיקת הסיכון והתוכנית שלי'))], ['a question', () => ask('האם הסיכון שלי כרגע סביר?')]])('are checked in place, from %s, without the AI', async (from, go) => {
    await go();
    expect(text(answers()[0])).toContain('97 trades checked');
    expect(answers()[0].querySelector('a').getAttribute('href')).toBe('/journal?ai=1');
    expect(explainAnswer).not.toHaveBeenCalled();
    expect(sendMessageStream).not.toHaveBeenCalled();
  });

  it('say when there is nothing to check', async () => {
    await show({ books: [{ ...MAIN, trades: [] }] });
    await click(button('בדיקת הסיכון והתוכנית שלי'));
    expect(text(answers()[0])).toContain('אין עדיין עסקאות ביומן הזה');
  });
});

describe('the journals to ask about', () => {
  const picker = () => el.querySelector('header [aria-haspopup="listbox"]');
  const rows = () => [...document.body.querySelectorAll('[role="option"]')];
  const based = (node) => text(node).split('מבוסס על: ')[1];

  it('are a name and no menu when there is one', () => {
    expect(picker()).toBeNull();
    expect(text(el.querySelector('header'))).toContain('היומן הראשי');
  });

  it('are chosen from the chat itself, and start at all of them', async () => {
    await show({ books: BOOKS });
    expect(text(picker())).toBe('כל היומנים');
    await click(picker());
    expect(rows().map((row) => text(row))).toEqual(['כל היומנים', 'היומן הראשי', 'Bybit']);
    await click(rows()[2]);
    expect(props.onBook).toHaveBeenCalledWith('j2');
    await show({ bookId: 'j2' });
    expect(text(picker())).toBe('Bybit');
  });

  it('decide which trades an answer is from, and the answer says it', async () => {
    await show({ books: BOOKS });
    await ask('מה אחוז ההצלחה שלי?');
    expect(based(answers()[0])).toContain('96 עסקאות סגורות');
    expect(based(answers()[0])).toContain('כל היומנים');
    expect(based(answers()[0])).not.toContain('יומן כל');

    await show({ bookId: 'j1' });
    await ask('מה אחוז ההצלחה שלי?');
    await pass(6_000);
    const gold = BOOKS[1].trades.filter(({ status }) => status !== 'open').length;
    expect(gold).toBeLessThan(96);
    expect(based(answers()[1])).toContain(`${gold} עסקאות סגורות`);
    expect(based(answers()[1])).toContain('היומן הראשי');
    // What was already answered stays as it was.
    expect(based(answers()[0])).toContain('96 עסקאות סגורות');
  });

  it('are named under an answer of the general AI that read the trades', async () => {
    await show({ books: BOOKS });
    await ask('מתי כדאי לי לצאת מעסקה?');
    expect(sent().context).toMatchObject({ journal: 'כל היומנים' });
    expect(based(answers()[0])).toContain('כל היומנים');
    await pass(6_000);
    await ask(SPRING);
    await pass(6_000);
    expect(text(answers()[1])).not.toContain('מבוסס על');
  });

  it('stay with the risk check that was made for them', async () => {
    await show({ books: BOOKS });
    await click(button('בדיקת הסיכון והתוכנית שלי'));
    expect(text(answers()[0])).toContain(`${trades.length} trades checked, היומן הראשי and Bybit`);
    expect(based(answers()[0])).toContain('כל היומנים');
    // The full report is about one journal: the one that is open in the journal page.
    expect(text(answers()[0].querySelector('a')).trim()).toBe('דוח AI מלא על יומן Bybit');

    await show({ bookId: 'j1' });
    await ask('האם הסיכון שלי כרגע סביר?');
    expect(text(answers()[1])).toContain(`${BOOKS[1].trades.length} trades checked, היומן הראשי`);
    expect(text(answers()[0])).toContain(`${trades.length} trades checked`);
    const report = answers()[1].querySelector('a');
    expect(text(report).trim()).toBe('דוח AI מלא על היומן הראשי');
    expect(page.setActiveJournalId).not.toHaveBeenCalled();
    await click(report);
    expect(page.setActiveJournalId).toHaveBeenCalledWith('j1');
    expect(path).toBe('/journal?ai=1');
  });

  it('are not changed while an answer is on its way', async () => {
    await show({ books: BOOKS });
    const answer = later();
    await ask(LOSING);
    expect(picker().disabled).toBe(true);
    await answer({ answer: WORDS });
    expect(picker().disabled).toBe(false);
  });

  it('say that nothing is there in all of them', async () => {
    await show({ books: BOOKS.map((book) => ({ ...book, trades: [] })) });
    await ask(LOSING);
    expect(text(answers()[0])).toContain('אין עדיין עסקאות סגורות ביומנים שלך');
    await ask('אילו עסקאות פתוחות יש לי?');
    expect(text(answers()[1])).toContain('אין כרגע עסקאות פתוחות ביומנים שלך');
    await ask('האם הסיכון שלי כרגע סביר?');
    expect(text(answers()[2])).toContain('אין עדיין עסקאות ביומנים שלך');
  });
});

describe('the place on the screen', () => {
  const scrolls = vi.fn();
  const grow = () => act(async () => { watching.forEach((callback) => callback()); });
  beforeEach(() => {
    const node = el.querySelector('[aria-live="polite"]');
    node.scrollTo = scrolls;
    scrolls.mockClear();
  });

  it('keeps the newest question on top while its answer grows, until the reader moves', async () => {
    await ask('האם הסיכון שלי כרגע סביר?');
    expect(scrolls).toHaveBeenCalled();
    scrolls.mockClear();
    await grow();
    expect(scrolls).toHaveBeenCalledTimes(1);
    await act(async () => { el.querySelector('[aria-live="polite"]').dispatchEvent(new Event('wheel', { bubbles: true })); });
    scrolls.mockClear();
    await grow();
    expect(scrolls).not.toHaveBeenCalled();
    await ask(LOSING);
    expect(scrolls).toHaveBeenCalled();
  });
});

describe('the conversations', () => {
  const openHistory = () => click(button('שיחות קודמות'));
  const row = (title) => [...document.body.querySelectorAll('button')].find((node) => text(node).startsWith(title));

  it('are kept: a new one starts, and the old one opens as it was', async () => {
    await ask(LOSING);
    await click(button('שיחה חדשה'));
    expect(questions()).toHaveLength(0);
    await ask(SPRING);
    await pass(6_000);
    await openHistory();
    expect(text()).toContain('רק אתה רואה את השיחות שלך');
    await click(row(LOSING));
    expect(questions()).toEqual([LOSING]);
    expect(text(answers()[0])).toContain('מבוסס על: 96 עסקאות סגורות');
  });

  it('goes on after a short leave, and starts fresh after a long one', async () => {
    await ask(LOSING);
    await leave();
    await start();
    expect(questions()).toEqual([LOSING]);
    await leave();
    vi.setSystemTime(NOW.getTime() + 3_600_000);
    await start();
    expect(questions()).toHaveLength(0);
    await openHistory();
    expect(row(LOSING)).toBeTruthy();
  });

  it('does not show one user the conversations of another', async () => {
    await ask(LOSING);
    await leave();
    await start({ uid: 'user-b' });
    expect(questions()).toHaveLength(0);
    await openHistory();
    expect(text()).toContain('אין עדיין שיחות קודמות');
  });

  it('writes the date of an old answer under it', async () => {
    log.entries = [{ id: 'q1', at: new Date(2026, 11, 20, 9, 30).getTime(), q: 'שאלה ישנה', a: 'תשובה ישנה', by: 'code', why: '', names: [], table: null, basis: ['12 עסקאות סגורות'], caveats: [] }];
    await show();
    await openHistory();
    await click(row('שאלה ישנה'));
    expect(text(answers()[0])).toContain('תשובה ישנה');
    expect(text(answers()[0])).toContain('התשובה מ-20/12/2026');
  });

  it('leaves the screen and the account when one is deleted', async () => {
    await ask(LOSING);
    log.entries = [{ ...log.add.mock.calls[0][0] }];
    await show();
    await openHistory();
    await click(button('מחיקת השיחה'));
    expect(log.remove).toHaveBeenCalledWith([log.entries[0].id]);
    expect(questions()).toHaveLength(0);
  });

  it('are all deleted only after it asked', async () => {
    await ask(LOSING);
    await openHistory();
    await click(button('מחק הכל'));
    expect(text()).toContain('למחוק את כל השיחות?');
    expect(text()).toContain('העסקאות לא משתנות');
    expect(questions()).toHaveLength(1);
    await click([...document.body.querySelectorAll('button')].filter((node) => /מחק|אישור/.test(text(node))).pop());
    expect(questions()).toHaveLength(0);
    await openHistory();
    expect(text()).toContain('אין עדיין שיחות קודמות');
  });
});

it('copies an answer as plain text', async () => {
  const writeText = vi.spyOn(navigator.clipboard, 'writeText').mockResolvedValue();
  await ask(LOSING);
  await click(button('העתקת התשובה'));
  expect(writeText).toHaveBeenCalledWith(WORDS);
  expect(text(el)).toContain('הועתק');
  writeText.mockRestore();
});
