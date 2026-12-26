// The AI part of a question about the trader's own trades (TradeAI). The site reads the
// signed-in trader's trades, works out the numbers and writes a short answer in code. Only
// that comes here, with the question, for the AI to put into simple words. No trade, no
// journal and no user is looked up here, so there is nobody else's data to reach.

import { answerProblem, plainAnswer } from '../src/utils/dataChat/answerCheck.js';
import { DATA_CHAT_PROMPT, dataChatMessage, retryMessage } from '../src/utils/dataChat/prompt.js';

/** The longest request that is read. The site sends less than half of it. */
export const DATA_CHAT_MAX_BODY = 40_000;
/** The longest text that is sent to the AI in one question. */
const MAX_TEXT = 9_000;
/** Room for the few sentences of an answer, and for the thinking before them. */
export const DATA_CHAT_MAX_TOKENS = 1_000;

const isObject = (value) => typeof value === 'object' && value !== null && !Array.isArray(value);
const isText = (value, longest) => typeof value === 'string' && value.length <= longest;
const isList = (value, most, check) => Array.isArray(value) && value.length <= most && value.every(check);
const isTexts = (value, most, longest) => isList(value, most, (item) => isText(item, longest));
// An id is looked up in the check, so it cannot be a word that every object answers to.
const isId = (value) => isText(value, 20) && !(value in {});
const isNumber = (fact) => isObject(fact) && isId(fact.id) && isId(fact.unit) && Number.isFinite(fact.value);
const isEntity = (entity) => isObject(entity) && isTexts(entity.names, 40, 160) && isTexts(entity.highest, 20, 20)
  && isTexts(entity.lowest, 20, 20) && isList(entity.numbers, 60, isNumber);

/**
 * Reads the body of a request.
 * @param {string} raw
 * @returns {object|null} the question with what was found for it, or null when it is not
 *   what the site sends
 */
export function readDataChat(raw) {
  let body;
  try { body = JSON.parse(raw); } catch { return null; }
  if (!isObject(body)) return null;
  const { question, previous = '', answer, facts, excerpts = [], caveats = [], basis = [], entities, times = null } = body;
  const valid = isText(question, 500) && question.trim() && isText(previous, 500) && isText(answer, 3_000) && answer
    && isTexts(facts, 90, 800) && facts.length && isTexts(excerpts, 20, 600) && isTexts(caveats, 12, 400) && isTexts(basis, 12, 400)
    && isList(entities, 80, isEntity) && entities.length
    && (times === null || (isObject(times) && isTexts(times.now, 20, 60) && isTexts(times.past, 20, 60)));
  if (!valid) return null;
  const data = { question: question.trim(), previous, answer, facts, excerpts, caveats, basis, entities, times };
  return dataChatMessage(data).length > MAX_TEXT ? null : data;
}

/**
 * Asks the AI to explain what was found, and asks once more when the first answer says
 * something that is not in it.
 *
 * @param {object} data from readDataChat()
 * @param {(messages: { role: string, content: string }[]) => Promise<string|null>} ask
 *   gives the words of the AI, or null when there was no answer
 * @returns {Promise<{ answer: string, problem?: string }>} `answer` is empty when there is
 *   none that can be shown. `problem` says why, when the AI did answer.
 */
export async function explainData(data, ask) {
  const messages = [
    { role: 'system', content: DATA_CHAT_PROMPT },
    { role: 'user', content: dataChatMessage(data) },
  ];
  let problem = '';
  for (let attempt = 0; attempt < 2; attempt += 1) {
    const words = await ask(messages);
    if (words === null) break;
    const answer = plainAnswer(words);
    problem = answerProblem(answer, data);
    if (!problem) return { answer };
    messages.push({ role: 'assistant', content: answer.slice(0, 2_000) }, { role: 'user', content: retryMessage(problem) });
  }
  return { answer: '', problem };
}

/** The kind of mistake alone, for the log: no number, no name and no word of the trader. */
export const problemKind = (problem) => problem.replace(/"[^"]*"/g, '"..."').replace(/המספר \S+(?: \S+)? לא/, 'המספר ... לא');
