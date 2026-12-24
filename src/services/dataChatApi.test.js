import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { NOW, sampleTrades } from '../utils/dataChat/dataChatFixtures';
import { answerFromData } from '../utils/dataChat/facts';
import { knownNames } from '../utils/dataChat/names';
import { DATA_CHAT_PROMPT } from '../utils/dataChat/prompt';
import { planQuestion } from '../utils/dataChat/question';
import { readRows } from '../utils/dataChat/rows';

const session = { currentUser: null };
vi.mock('firebase/auth', () => ({ getAuth: () => session }));
vi.mock('./groqApi', () => ({ sendMessageStream: vi.fn() }));

const { sendMessageStream } = await import('./groqApi');
const { explainAnswer } = await import('./dataChatApi');

const trades = sampleTrades();
const known = knownNames(readRows(trades), []);
const packOf = (question) => answerFromData(trades, planQuestion(question, { now: NOW, known }), { now: NOW, journalName: 'ראשי' });
const question = 'איפה אני מפסיד הכי הרבה?';
const pack = packOf(question);
// What a model may write: the same numbers in other words.
const WORDS = 'הכי הרבה הפסדת ב-XAUUSD: שם הפסדת $860.65, ואחוז ההצלחה היה 25.9% בלבד.';

const reply = (status, body, type = 'application/json') => new Response(typeof body === 'string' ? body : JSON.stringify(body), { status, headers: { 'Content-Type': type } });
const answers = (...list) => vi.stubGlobal('fetch', vi.fn(async () => {
  const next = list.length > 1 ? list.shift() : list[0];
  if (next instanceof Error) throw next;
  return next.clone();
}));
const ask = (more) => explainAnswer({ question, pack, ...more });

beforeEach(() => {
  vi.clearAllMocks();
  vi.spyOn(console, 'warn').mockImplementation(() => {});
  session.currentUser = { getIdToken: vi.fn(async (fresh) => (fresh ? 'fresh' : 'saved')) };
});
afterEach(() => {
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

describe('explainAnswer', () => {
  it('sends the question with the answer and its facts, and no trades', async () => {
    answers(reply(200, { answer: WORDS }));
    expect(await ask({ previous: 'מה המצב?' })).toEqual({ answer: WORDS });
    const [url, { method, headers, body }] = fetch.mock.calls[0];
    expect(url).toMatch(/\/ai-data-chat$/);
    expect(method).toBe('POST');
    expect(headers.Authorization).toBe('Bearer saved');
    const sent = JSON.parse(body);
    expect(Object.keys(sent).sort()).toEqual(['answer', 'basis', 'caveats', 'entities', 'excerpts', 'facts', 'previous', 'question', 'times']);
    expect(sent).toMatchObject({ question, previous: 'מה המצב?', answer: pack.answer, facts: pack.facts });
    expect(sendMessageStream).not.toHaveBeenCalled();
  });

  it('refuses words with a number that is not in the data', async () => {
    answers(reply(200, { answer: WORDS.replace('860.65', '960.65') }));
    expect(await ask()).toEqual({ answer: '', why: 'refused' });
    answers(reply(200, { answer: WORDS.replace('XAUUSD', 'BTCUSDT') }));
    expect(await ask()).toEqual({ answer: '', why: 'refused' });
  });

  it('says that the words were refused when the server found none that are right', async () => {
    answers(reply(200, { answer: '' }));
    expect(await ask()).toEqual({ answer: '', why: 'refused' });
    answers(reply(200, {}));
    expect(await ask()).toEqual({ answer: '', why: 'refused' });
  });

  it('takes a fresh token once when the first one has expired', async () => {
    answers(reply(401, { error: 'expired' }), reply(200, { answer: WORDS }));
    expect(await ask()).toEqual({ answer: WORDS });
    expect(fetch.mock.calls.map(([, { headers }]) => headers.Authorization)).toEqual(['Bearer saved', 'Bearer fresh']);

    answers(reply(401, { error: 'expired' }));
    expect(await ask()).toEqual({ answer: '', why: 'down' });
    expect(fetch).toHaveBeenCalledTimes(2);
  });

  it('gives the message of the daily limit', async () => {
    answers(reply(429, { error: 'הגעת למכסה היומית', quotaExceeded: true }));
    expect(await ask()).toEqual({ answer: '', limit: 'הגעת למכסה היומית' });
  });

  it.each([
    ['too many questions in one minute', reply(429, { error: 'לאט יותר', code: 'burst' })],
    ['a provider that does not answer', reply(503, { error: 'busy' })],
    ['an error page', reply(502, '<html>bad gateway</html>', 'text/html')],
    ['no network', new TypeError('Load failed')],
  ])('leaves the answer of the code when there is %s', async (_, result) => {
    answers(result);
    expect(await ask()).toEqual({ answer: '', why: 'down' });
  });

  it('asks nothing when nobody is signed in', async () => {
    session.currentUser = null;
    answers(reply(200, { answer: WORDS }));
    expect(await ask()).toEqual({ answer: '', why: 'down' });
    expect(fetch).not.toHaveBeenCalled();
  });

  describe('with a server that does not have the route yet', () => {
    beforeEach(() => answers(reply(200, 'TradeOS Worker', 'text/plain')));

    it('asks the chat route, in messages that it reads whole', async () => {
      sendMessageStream.mockImplementation(async (messages, onChunk) => { for (const part of [WORDS.slice(0, 30), WORDS.slice(30)]) onChunk(part); });
      const long = { ...packOf('סכם לי את הכל'), facts: Array.from({ length: 60 }, (_, i) => `שורה ${i}: ${'נתון '.repeat(20)}`) };
      expect(await ask()).toEqual({ answer: WORDS });
      const [messages, , retries, context] = sendMessageStream.mock.calls[0];
      expect(retries).toBe(0);
      expect(context).toBeUndefined();
      expect(messages[0].text).toBe(DATA_CHAT_PROMPT);
      const data = messages.slice(1).map(({ text }) => text).join('\n');
      for (const line of [question, pack.answer, ...pack.facts]) expect(data).toContain(line);

      await explainAnswer({ question, pack: long });
      const parts = sendMessageStream.mock.calls[1][0];
      expect(parts.length).toBeGreaterThan(3);
      for (const { role, text } of parts) {
        expect(role).toBe('user');
        expect(text.length).toBeLessThanOrEqual(2400);
      }
      const whole = parts.map(({ text }) => text).join('\n');
      for (const line of long.facts) expect(whole).toContain(line);
    });

    it('checks that answer too', async () => {
      sendMessageStream.mockImplementation(async (messages, onChunk) => onChunk(WORDS.replace('25.9', '55.9')));
      expect(await ask()).toEqual({ answer: '', why: 'refused' });
    });

    it('leaves the answer of the code when the chat fails, or does not answer in time', async () => {
      sendMessageStream.mockRejectedValue(new Error('המערכת עמוסה'));
      expect(await ask()).toEqual({ answer: '', why: 'down' });

      vi.useFakeTimers();
      sendMessageStream.mockReturnValue(new Promise(() => {}));
      const waiting = ask();
      await vi.advanceTimersByTimeAsync(30_000);
      expect(await waiting).toEqual({ answer: '', why: 'down' });
      vi.useRealTimers();
    });
  });
});
