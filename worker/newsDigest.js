// The AI brief of the news: one for all users, prepared by the cron.
//
// The cron reads the RSS feeds, one Groq call puts stories about the same
// thing together and picks what matters, and the result sits in KV
// (news:digest:{market}). Reading it costs no AI.
//
// Groq's free plan has a daily quota for each model, and this brief was the
// biggest user of it: 48 calls a day. When the quota ran out the brief stayed
// as it was, for hours. So it is built about once an hour, only when there is
// enough that is new, and a model with a quota of its own is tried next.

import { sanitizeDigest } from '../src/utils/newsScript.js';
import { NEWS_FEEDS, parseRssItems, pickDigestHeadlines, storyAssets } from './newsFeed.js';

// Under an hour, because the cron comes every ten minutes and a build ends a
// little after its tick. With 60 it would be once in 70 minutes.
export const DIGEST_REFRESH_MS = 55 * 60_000;
// Fewer new headlines than this do not change the brief, for up to three hours.
export const DIGEST_MIN_NEW = 3;
export const DIGEST_MAX_AGE_MS = 3 * 60 * 60_000;
const NEWS_MAX_AGE_HOURS = 24;   // ignore older items
const KV_TTL = { expirationTtl: 60 * 60 * 24 * 2 };
const MODEL_TIMEOUT_MS = 40_000;

const NEWS_EDITOR_BASE = `אתה עורך חדשות בכיר בדסק שוקי הון. תקבל רשימת כותרות (JSON) שנאספו ממספר אתרי חדשות ב-24 השעות האחרונות.

המשימה: לזהות את 5-7 הסיפורים שבאמת חשובים לסוחר, ולדרג אותם.

כללים:
- קבץ כותרות שמסקרות את אותו סיפור (אותו אירוע = סיפור אחד). סיקור על ידי כמה מקורות הוא אות לחשיבות.
- דלג על ספאם, פרסומות, ניתוחי מחיר גנריים, וכתבות דעה שוליות.
- headline: כותרת חדה בעברית (עד 12 מילים). why: שורה אחת בעברית: למה זה חשוב לסוחר עכשיו.
- עברית בלבד. שמות חברות, טיקרים וראשי תיבות (JPMorgan, BlackRock, ETF, XRP) באותיות לטיניות או בתעתיק עברי. בלי גוג'ראטי, דוונאגרי, קירילית, סינית או ערבית.
- ids: מזהי הכותרות המקוריות ששייכות לסיפור (לפחות אחת).

החזר JSON בלבד, במבנה:
{"stories":[{"ids":[3,17],"headline":"...","why":"...","impact":"high","category":"רגולציה"}]}`;

const NEWS_EDITOR_PROMPTS = {
  crypto: `${NEWS_EDITOR_BASE}

ספציפית לשוק הקריפטו:
- impact: "high" רק לאירוע שבאמת מזיז שוק (רגולציה, ETF, פריצה גדולה, החלטת ריבית, קריסה/אימוץ מוסדי). אחרת "medium".
- category: אחת מ: "רגולציה", "מאקרו", "שוק", "טכנולוגיה", "אבטחה", "אימוץ".`,
  stocks: `${NEWS_EDITOR_BASE}

ספציפית לשוק המניות:
- impact: "high" רק לאירוע שבאמת מזיז שוק (החלטת ריבית/פד, דוח של ענקית טק, מיזוג גדול, נתון מאקרו מפתיע, קריסה). אחרת "medium".
- category: אחת מ: "מאקרו", "דוחות", "שוק", "טכנולוגיה", "רגולציה", "סחורות".`,
  all: `${NEWS_EDITOR_BASE}

ספציפית לשוק ההון כולו (מניות, קריפטו, זהב וסחורות, אג"ח וריבית, מט"ח):
- לכל כותרת יש שדה assets עם סוגי הנכסים שהיא נוגעת בהם.
- בחר 8-10 סיפורים. אם יש סיפור חשוב בסוג נכס שלא מיוצג, העדף אותו על פני סיפור חמישי מאותו סוג.
- impact: "high" רק לאירוע שבאמת מזיז שוק (החלטת ריבית, נתון מאקרו מפתיע, דוח של ענקית, רגולציה, ETF, פריצה גדולה, זינוק חד בנפט או בזהב). אחרת "medium".
- category: אחת מ: "מאקרו", "ריבית", "מניות", "דוחות", "קריפטו", "סחורות", "מט"ח", "רגולציה", "טכנולוגיה".`,
};

// The whole-market digest asks for more stories so each asset filter on the
// page still has something to show.
const NEWS_DIGEST_STORY_CAP = { all: 10 };
const NEWS_DIGEST_MAX_TOKENS = { all: 1800 };

/** What the last build saw, from news:digest:{market}:ts. It was a bare time before. */
export function readDigestState(raw) {
  try {
    const saved = JSON.parse(raw || '0');
    if (typeof saved === 'number') return { at: saved, seen: [] };
    return { at: Number(saved?.at) || 0, seen: Array.isArray(saved?.seen) ? saved.seen : [] };
  } catch {
    return { at: 0, seen: [] };
  }
}

/** A headline in a few characters (FNV-1a of its link), so the last build's can be kept. */
export function headlineId({ link, title }) {
  let h = 0x811c9dc5;
  for (const char of String(link || title)) {
    h ^= char.codePointAt(0);
    h = Math.imul(h, 0x01000193) >>> 0;
  }
  return h.toString(36);
}

/** Whether there is enough that the last build did not see. */
export function worthBuilding(ids, { at, seen }, now) {
  if (!at || now - at >= DIGEST_MAX_AGE_MS) return true;
  const known = new Set(seen);
  return [...new Set(ids)].filter((id) => !known.has(id)).length >= DIGEST_MIN_NEW;
}

async function readHeadlines(market, now, fetchImpl) {
  const results = await Promise.allSettled((NEWS_FEEDS[market] || []).map(async (source) => {
    const r = await fetchImpl(source.rss, { headers: { 'User-Agent': 'Mozilla/5.0 TradeOS' }, signal: AbortSignal.timeout(8000) });
    if (!r.ok) throw new Error(`${source.key} ${r.status}`);
    return parseRssItems(await r.text(), source);
  }));
  return pickDigestHeadlines(results.filter((r) => r.status === 'fulfilled').map((r) => r.value), { cutoff: now - NEWS_MAX_AGE_HOURS * 3600_000 });
}

/** The stories of the first model that answers. Each model is asked once: when the day's quota is out, waiting does not help. */
async function askModels(headlines, market, { apiKey, url, models, retryable, reasoningOpt, fetchImpl }) {
  const input = headlines.map((h, i) => ({
    id: i,
    title: h.title.slice(0, 200),
    source: h.sourceLabel,
    ...(market === 'all' ? { assets: h.assets || [] } : {}),
  }));
  for (const model of models) {
    try {
      const res = await fetchImpl(url, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${apiKey}` },
        body: JSON.stringify({
          model,
          ...reasoningOpt(model),
          messages: [
            { role: 'system', content: NEWS_EDITOR_PROMPTS[market] || NEWS_EDITOR_PROMPTS.crypto },
            { role: 'user', content: JSON.stringify(input) },
          ],
          temperature: 0.3,
          max_tokens: NEWS_DIGEST_MAX_TOKENS[market] || 1200,
          response_format: { type: 'json_object' },
        }),
        signal: AbortSignal.timeout(MODEL_TIMEOUT_MS),
      });
      if (!res.ok) {
        console.error('news digest groq error:', model, res.status);
        // A bad key or a bad request is the same for every model.
        if (!retryable.has(res.status)) return [];
        continue;
      }
      const data = await res.json();
      const stories = readStories(JSON.parse(data.choices?.[0]?.message?.content || ''), headlines, market);
      if (stories.length) return stories;
    } catch (err) {
      console.error('news digest groq failed:', model, err?.name || 'error');
    }
  }
  return [];
}

// Maps the model's ids back to real links. The model never sees an address, so
// it cannot make one up.
function readStories(parsed, headlines, market) {
  return (Array.isArray(parsed?.stories) ? parsed.stories : []).slice(0, NEWS_DIGEST_STORY_CAP[market] || 8).map((s) => {
    const ids = (Array.isArray(s?.ids) ? s.ids : [])
      .map(Number) // models write "3" at times
      .filter((i) => Number.isInteger(i) && i >= 0 && i < headlines.length);
    if (!ids.length) return null;
    return {
      headline: String(s.headline || '').slice(0, 160),
      why: String(s.why || '').slice(0, 240),
      impact: s.impact === 'high' ? 'high' : 'medium',
      category: String(s.category || 'שוק').slice(0, 20),
      assets: storyAssets(headlines, ids),
      sources: ids.slice(0, 4).map((i) => ({ label: headlines[i].sourceLabel, link: headlines[i].link, title: headlines[i].title.slice(0, 200) })),
    };
  }).filter((s) => s && s.headline);
}

/**
 * Builds the brief of a market when it is time for it and there is something
 * new. Returns the brief, or null when it stays as it is.
 *
 * `ai` is { apiKey, url, models, retryable, reasoningOpt }: the models in the
 * order to try, and the statuses that mean "try the next one".
 */
export async function refreshDigest({ kv, market, ai, now = Date.now(), fetchImpl = fetch }) {
  if (!ai.apiKey || !NEWS_FEEDS[market]?.length) return null;
  const state = readDigestState(await kv.get(`news:digest:${market}:ts`));
  if (state.at && now - state.at < DIGEST_REFRESH_MS) return null;

  const headlines = await readHeadlines(market, now, fetchImpl);
  if (headlines.length < 5) return null; // most feeds are down: keep the old brief
  const seen = [...new Set(headlines.map(headlineId))];
  if (!worthBuilding(seen, state, now)) return null;

  const stories = await askModels(headlines, market, { ...ai, fetchImpl });
  if (!stories.length) return null;
  // A headline that arrived in the wrong script is stored as the English
  // source instead, so the client translates it again under the stricter prompt.
  const { digest } = sanitizeDigest({ market, updatedAt: now, stories });
  await kv.put(`news:digest:${market}`, JSON.stringify(digest), KV_TTL);
  await kv.put(`news:digest:${market}:ts`, JSON.stringify({ at: now, seen }), KV_TTL);
  return digest;
}
