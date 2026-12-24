// The AI part of the data chat. The answer, with every number in it, was already worked
// out on this device (utils/dataChat). Only the question, that answer, the facts behind it
// and the notes that it quotes are sent, for the AI to put into simple words.

import { getAuth } from 'firebase/auth';
import { answerProblem, plainAnswer } from '../utils/dataChat/answerCheck';
import { DATA_CHAT_PROMPT, dataChatMessage } from '../utils/dataChat/prompt';
import { sendMessageStream } from './groqApi';

const WORKER_BASE = import.meta.env.VITE_WORKER_URL || 'https://trade-os.tradeos.workers.dev';
/** A little more than the Worker gives itself. */
const TIMEOUT_MS = 25_000;
const CHAT_TIMEOUT_MS = 30_000;
/** The longest message that /ai-chat reads. */
const CHAT_MESSAGE = 2_400;

const DOWN = { answer: '', why: 'down' };

async function post(user, body, freshToken) {
  const token = await user.getIdToken(freshToken);
  return fetch(`${WORKER_BASE}/ai-data-chat`, {
    method: 'POST',
    headers: { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' },
    body,
    signal: AbortSignal.timeout(TIMEOUT_MS),
  });
}

/** The words that may be shown: nothing in them that is not in the data. */
function checked(words, data) {
  const answer = plainAnswer(words);
  return answer && !answerProblem(answer, data) ? { answer } : { answer: '', why: 'refused' };
}

/** Whole lines, in messages that are short enough. */
function inMessages(text) {
  const messages = [''];
  for (const line of text.split('\n')) {
    const last = messages.length - 1;
    if (messages[last] && messages[last].length + line.length >= CHAT_MESSAGE) messages.push(line);
    else messages[last] += `${messages[last] && '\n'}${line}`;
  }
  return messages;
}

// A preview of a branch talks to the Worker of the live site, which gets /ai-data-chat only
// with the release. Until then the question goes to the chat route that is already there,
// and the answer goes through the same check.
async function askChat(data) {
  let words = '';
  let timer;
  const messages = [DATA_CHAT_PROMPT, ...inMessages(dataChatMessage(data))].map((text) => ({ role: 'user', text }));
  await Promise.race([
    sendMessageStream(messages, (chunk) => { words += chunk; }, 0),
    new Promise((_, reject) => { timer = setTimeout(() => reject(new Error('The AI did not answer in time')), CHAT_TIMEOUT_MS); }),
  ]).finally(() => clearTimeout(timer));
  return checked(words, data);
}

/**
 * @param {{ question: string, previous?: string, pack: object }} asked `pack` is the answer
 *   from answerFromData(), and `previous` the question that this one goes on from
 * @returns {Promise<{ answer: string, why?: 'down' | 'refused', limit?: string }>} an empty
 *   `answer` means that the one from the code is shown. `why` says why, and `limit` is the
 *   message when the questions of today are used up.
 */
export async function explainAnswer({ question, previous = '', pack }) {
  const user = getAuth().currentUser;
  if (!user) return DOWN;
  const { answer, facts, excerpts, caveats, basis, entities, times } = pack;
  const data = { question, previous, answer, facts, excerpts, caveats, basis, entities, times };
  try {
    const body = JSON.stringify(data);
    let res = await post(user, body, false);
    if (res.status === 401) res = await post(user, body, true);
    if (res.ok && !/json/.test(res.headers.get('Content-Type') || '')) return await askChat(data);
    const reply = await res.json();
    if (res.ok) return checked(reply.answer, data);
    return reply.quotaExceeded ? { answer: '', limit: reply.error } : DOWN;
  } catch (error) {
    console.warn('The AI did not explain the answer:', error?.message);
    return DOWN;
  }
}
