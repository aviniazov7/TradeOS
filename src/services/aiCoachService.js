import { getAuth } from 'firebase/auth';

const WORKER_BASE = import.meta.env.VITE_WORKER_URL || 'https://trade-os.tradeos.workers.dev';

async function authHeader() {
  const user = getAuth().currentUser;
  if (!user) throw new Error('לא מחובר');
  const token = await user.getIdToken();
  return { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' };
}

async function askAi(path, body, failed) {
  let res;
  try {
    res = await fetch(`${WORKER_BASE}${path}`, {
      method: 'POST',
      headers: await authHeader(),
      body: JSON.stringify(body),
      // A report can take a while, but never forever: past this, say so.
      signal: AbortSignal.timeout(75000),
    });
  } catch (e) {
    if (e.name === 'TimeoutError' || e.name === 'AbortError') throw new Error('הניתוח לוקח יותר מדי זמן. נסה שוב בעוד רגע.');
    throw new Error('בעיית תקשורת עם השרת. בדוק את החיבור ונסה שוב.');
  }
  const data = await res.json().catch(() => ({}));
  if (!res.ok || !data.ok) {
    const err = new Error(data.error || failed);
    if (data.quotaExceeded) err.quotaExceeded = true;
    throw err;
  }
  return data.text || '';
}

// Ask the worker to produce a structured AI report on a stats summary.
// depth: 'short' (free) | 'deep' (premium).
// mode: 'journal' (default) | 'backtest' (swaps the worker's system prompt).
export async function generateCoachReport(stats, depth = 'short', mode = 'journal') {
  return askAi('/ai-coach', { stats, depth, mode }, 'הניתוח נכשל');
}

/**
 * The simulator's coach (Premium). It has its own path: a worker from before
 * the simulator would answer /ai-coach with a journal report.
 * @param facts from coachFacts(), with `focus`: market | setup | trade | run
 */
export async function askSimulatorCoach(facts) {
  const text = await askAi('/ai-simulator', { stats: facts }, 'ה-AI של הסימולטור לא זמין כרגע. נסה שוב מאוחר יותר.');
  if (!text.trim()) throw new Error('ה-AI לא החזיר תשובה. נסה שוב.');
  return text;
}
