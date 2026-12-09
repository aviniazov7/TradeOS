import { useState, useEffect, useCallback, useMemo, useRef } from 'react';
import { useSearchParams } from 'react-router-dom';
import { m, AnimatePresence } from 'framer-motion';
import { Newspaper, ExternalLink, Clock, Filter, CalendarDays, Volume2, Globe, BrainCircuit, RefreshCw, Search } from 'lucide-react';
import { fetchMarketDigest, fetchMarketNews, translateNews, unpackNewsTranslations } from '../../services/newsService';
import { LEGACY_NEWS_TABS, NEWS_ASSETS, newsAssetLabel, newsViewFromParams } from '../../utils/newsAssets';
import WhyItMoved from './WhyItMoved';
import { useAuth } from '../../contexts/AuthContext';
import { hebrewEventTitle } from '../../utils/econCalendarTerms';
import {
  CALENDAR_COUNTRIES,
  filterCalendarEvents,
  loadCalendarFilters,
  saveCalendarFilters,
} from '../../utils/econCalendarFilters';
import {
  CALENDAR_CACHE_TTL_MS,
  CALENDAR_LOAD_ERROR,
  CALENDAR_STALE_NOTICE,
  readCalendarCache,
} from '../../utils/econCalendarLoad';
import { headlineNeedsTranslation } from '../../utils/newsHeadline';
import { dropInvalidTranslations, isHebrewSafeText, isHebrewSafeTranslation, preferredHeadline, safeHebrew } from '../../utils/newsScript';
import { safeHttpUrl } from '../../utils/urls';
import { decodeHtmlEntities } from '../../utils/htmlEntities';
import SelectDropdown from '../shared/SelectDropdown';
import PageHeader from '../shared/PageHeader';
import CalendarAlertToggle from './CalendarAlertToggle';

// Feed text arrives with HTML entities (S&amp;P, Bitcoin&#8217;s) and in either
// language. plaintext bidi orders each line by its own first strong character,
// so an English headline keeps its "?" and "." at the end while still sitting
// right-aligned in the RTL page.
const bidiText = { unicodeBidi: 'plaintext', textAlign: 'right' };

// Topic dropdown — deterministic keyword classification on title+description,
// one list per asset filter. The feeds are English; the labels are Hebrew.
const MACRO_RE = /\bfed\b|inflation|interest rate|rate cut|rate hike|treasur|\bcpi\b|powell|tariff|recession|jobs report|payrolls|gdp|macro/i;
const REGULATION_RE = /\bsec\b|regulat|lawsuit|court|congress|senate|\bban\b|legislat|\betf\b|license/i;
const EARNINGS_RE = /earnings|revenue|profit|guidance|quarter|beats|misses|forecast/i;
const TECH_RE = /apple|nvidia|microsoft|google|alphabet|amazon|\bmeta\b|tesla|\bai\b|chip|semiconductor|intel|\bamd\b|palantir/i;
const ALL_TOPIC = { key: 'all', label: 'הכל', re: null };

const TOPICS = {
  all: [
    ALL_TOPIC,
    { key: 'macro', label: 'מאקרו', re: MACRO_RE },
    { key: 'regulation', label: 'רגולציה', re: REGULATION_RE },
    { key: 'earnings', label: 'דוחות', re: EARNINGS_RE },
    { key: 'tech', label: 'טק', re: TECH_RE },
  ],
  crypto: [
    ALL_TOPIC,
    { key: 'btc', label: 'ביטקוין', re: /bitcoin|\bbtc\b/i },
    { key: 'eth', label: 'אתריום', re: /ethereum|\beth\b|\bether\b/i },
    { key: 'alts', label: 'אלטים', re: /solana|\bsol\b|\bxrp\b|ripple|dogecoin|\bdoge\b|cardano|\bada\b|\bbnb\b|altcoin|avalanche|polygon|chainlink|\blink\b|memecoin/i },
    { key: 'macro', label: 'מאקרו', re: MACRO_RE },
    { key: 'regulation', label: 'רגולציה', re: REGULATION_RE },
    { key: 'security', label: 'אבטחה', re: /hack|exploit|breach|scam|stolen|phishing|drainer|rug pull/i },
  ],
  stocks: [
    ALL_TOPIC,
    { key: 'indices', label: 'מדדים', re: /s&p|nasdaq|dow\b|futures|wall street|stock market|index|indices/i },
    { key: 'tech', label: 'טק', re: TECH_RE },
    { key: 'earnings', label: 'דוחות', re: EARNINGS_RE },
    { key: 'macro', label: 'מאקרו', re: MACRO_RE },
  ],
  commodities: [
    ALL_TOPIC,
    { key: 'gold', label: 'זהב', re: /\bgold\b|bullion|precious metal/i },
    { key: 'oil', label: 'נפט', re: /\boil\b|crude|\bbrent\b|\bwti\b|\bopec\b/i },
    { key: 'gas', label: 'גז', re: /natural gas|\blng\b|\bgas prices?\b|european gas/i },
    { key: 'metals', label: 'מתכות', re: /\bsilver\b|\bcopper\b|platinum|palladium|alumin|nickel|lithium/i },
    { key: 'agri', label: 'חקלאות', re: /\bwheat\b|\bcorn\b|soybean|coffee|\bsugar\b|cocoa|grain/i },
  ],
  bonds: [
    ALL_TOPIC,
    { key: 'fed', label: 'הפד', re: /\bfed\b|federal reserve|\bfomc\b|powell|dot plot/i },
    { key: 'central-banks', label: 'בנקים מרכזיים', re: /\becb\b|bank of (england|japan|canada|israel)|\bboe\b|\bboj\b|\brba\b|\brbnz\b|\bsnb\b|central bank/i },
    { key: 'inflation', label: 'אינפלציה', re: /inflation|\bcpi\b|\bpce\b|price index/i },
    { key: 'yields', label: 'תשואות', re: /\byields?\b|treasur|\bbonds?\b|auction|\bgilts?\b|\bbunds?\b/i },
  ],
  forex: [
    ALL_TOPIC,
    { key: 'dollar', label: 'דולר', re: /\bdollar\b|\bdxy\b|greenback|\busd\b/i },
    { key: 'euro', label: 'אירו', re: /\beuro\b|\beur\b/i },
    { key: 'yen', label: 'ין', re: /\byen\b|\bjpy\b/i },
    { key: 'pound', label: 'פאונד', re: /sterling|\bpound\b|\bgbp\b/i },
    { key: 'emerging', label: 'שווקים מתעוררים', re: /\byuan\b|\brupee\b|\bpeso\b|\blira\b|\breal\b|\bshekel\b|\brand\b|emerging/i },
  ],
};

// The news feed shows a fixed, rolling 24h window of the freshest items — the
// user-selectable time-range chips (היום / אתמול / 48 שעות / השבוע) were removed
// in favour of "always show the latest". "Today" is always a subset of the last
// 24h (today's earliest item, at 00:00, is <24h old), so this single window
// already covers "last 24h + today's items".
const RECENT_WINDOW_MS = 24 * 60 * 60 * 1000;
// Quiet-time fallback: if nothing landed in the last 24h, show the newest N
// articles instead so the feed is never awkwardly empty.
const FEED_FALLBACK_COUNT = 20;

// Persist Hebrew translations (link -> {title,desc}) in localStorage so a
// component remount (market/tab toggle, reload) does NOT re-hit the worker's
// translate endpoint — that was a KV read/write amplifier. Shared across
// markets (keyed by unique article link); capped and TTL'd.
const HE_CACHE_KEY = 'tradeos_news_he_v1';      // feed: link -> {title, desc}
const CAL_HE_CACHE_KEY = 'tradeos_cal_he_v1';   // calendar: English title -> {title}
const HE_CACHE_TTL = 3 * 24 * 60 * 60 * 1000; // match the worker's KV TTL
const HE_CACHE_MAX = 500;

function loadHeCache(key = HE_CACHE_KEY) {
  try {
    const raw = JSON.parse(localStorage.getItem(key) || 'null');
    if (raw && typeof raw.savedAt === 'number' && Date.now() - raw.savedAt < HE_CACHE_TTL && raw.map) {
      const map = dropInvalidTranslations(raw.map);
      // A foreign script in a stored headline must not stick — drop it so the
      // next pass translates that article again.
      if (map !== raw.map) {
        localStorage.setItem(key, JSON.stringify({ savedAt: raw.savedAt, map }));
      }
      return map;
    }
  } catch { /* corrupt/absent — start fresh */ }
  return {};
}

function saveHeCache(map, key = HE_CACHE_KEY) {
  try {
    const entries = Object.entries(map);
    const trimmed = entries.length > HE_CACHE_MAX
      ? Object.fromEntries(entries.slice(-HE_CACHE_MAX)) // insertion order → keep newest
      : map;
    localStorage.setItem(key, JSON.stringify({ savedAt: Date.now(), map: trimmed }));
  } catch { /* quota/full/private mode — non-fatal */ }
}

// ─── Economic Calendar (Forex Factory, fetched by the Worker) ───
const WORKER_URL = import.meta.env.VITE_WORKER_URL || 'https://trade-os.tradeos.workers.dev';
const CALENDAR_CACHE_KEY = 'tradeos_econ_calendar_v3';
const CALENDAR_CACHE_TTL = CALENDAR_CACHE_TTL_MS;

const COUNTRIES = CALENDAR_COUNTRIES;
const COUNTRY_CODES = COUNTRIES.map((c) => c.code);
const COUNTRY_MAP = Object.fromEntries(COUNTRIES.map((c) => [c.code, c]));

const IMPACT_STYLES = {
  High: { bg: 'bg-red-500/20', text: 'text-red-400', border: 'border-red-500/30', label: '\u05D2\u05D1\u05D5\u05D4', dots: 3 },
  Medium: { bg: 'bg-yellow-500/20', text: 'text-yellow-400', border: 'border-yellow-500/30', label: '\u05D1\u05D9\u05E0\u05D5\u05E0\u05D9', dots: 2 },
  Low: { bg: 'bg-blue-500/20', text: 'text-blue-400', border: 'border-blue-500/30', label: '\u05E0\u05DE\u05D5\u05DA', dots: 1 },
};

// Impact filter options (dropdown). Colored dot mirrors the row impact bars.
const IMPACT_OPTIONS = [
  { key: 'all', label: '\u05D4\u05DB\u05DC', dot: '' },
  { key: 'High', label: '\u05D2\u05D1\u05D5\u05D4', dot: 'bg-red-400' },
  { key: 'Medium', label: '\u05D1\u05D9\u05E0\u05D5\u05E0\u05D9', dot: 'bg-yellow-400' },
  { key: 'Low', label: '\u05E0\u05DE\u05D5\u05DA', dot: 'bg-blue-400' },
];

const DAY_NAMES = ['\u05D9\u05D5\u05DD \u05E8\u05D0\u05E9\u05D5\u05DF', '\u05D9\u05D5\u05DD \u05E9\u05E0\u05D9', '\u05D9\u05D5\u05DD \u05E9\u05DC\u05D9\u05E9\u05D9', '\u05D9\u05D5\u05DD \u05E8\u05D1\u05D9\u05E2\u05D9', '\u05D9\u05D5\u05DD \u05D7\u05DE\u05D9\u05E9\u05D9', '\u05D9\u05D5\u05DD \u05E9\u05D9\u05E9\u05D9', '\u05E9\u05D1\u05EA'];
const MONTH_NAMES = ['\u05D9\u05E0\u05D5\u05D0\u05E8', '\u05E4\u05D1\u05E8\u05D5\u05D0\u05E8', '\u05DE\u05E8\u05E5', '\u05D0\u05E4\u05E8\u05D9\u05DC', '\u05DE\u05D0\u05D9', '\u05D9\u05D5\u05E0\u05D9', '\u05D9\u05D5\u05DC\u05D9', '\u05D0\u05D5\u05D2\u05D5\u05E1\u05D8', '\u05E1\u05E4\u05D8\u05DE\u05D1\u05E8', '\u05D0\u05D5\u05E7\u05D8\u05D5\u05D1\u05E8', '\u05E0\u05D5\u05D1\u05DE\u05D1\u05E8', '\u05D3\u05E6\u05DE\u05D1\u05E8'];

// ─── Helpers ───
function timeAgo(dateStr) {
  const now = new Date();
  const date = new Date(dateStr);
  const diffMs = now - date;
  const diffMins = Math.floor(diffMs / 60000);
  if (diffMins < 1) return '\u05E2\u05DB\u05E9\u05D9\u05D5';
  if (diffMins < 60) return `\u05DC\u05E4\u05E0\u05D9 ${diffMins} \u05D3\u05E7\u05D5\u05EA`;
  const diffHours = Math.floor(diffMins / 60);
  if (diffHours < 24) return `\u05DC\u05E4\u05E0\u05D9 ${diffHours} \u05E9\u05E2\u05D5\u05EA`;
  const diffDays = Math.floor(diffHours / 24);
  if (diffDays === 1) return '\u05D0\u05EA\u05DE\u05D5\u05DC';
  return `\u05DC\u05E4\u05E0\u05D9 ${diffDays} \u05D9\u05DE\u05D9\u05DD`;
}

function cleanHtml(html) {
  if (!html) return '';
  const text = decodeHtmlEntities(String(html).replace(/<[^>]*>/g, '')).replace(/\s+/g, ' ').trim();
  return text.length > 200 ? text.substring(0, 200) + '...' : text;
}

function formatDateHebrew(dateStr) {
  const d = new Date(dateStr);
  return `${DAY_NAMES[d.getDay()]}, ${d.getDate()} \u05D1${MONTH_NAMES[d.getMonth()]}`;
}

function formatTime(dateStr) {
  const d = new Date(dateStr);
  return d.toLocaleTimeString('he-IL', { hour: '2-digit', minute: '2-digit', hour12: false });
}

function isSpeech(title) {
  const speechWords = ['speaks', 'speech', 'conference', 'testimony', 'press conf', 'statement', 'hearings', 'address'];
  return speechWords.some((w) => title.toLowerCase().includes(w));
}

function getDateOnly(d) {
  return new Date(d.getFullYear(), d.getMonth(), d.getDate());
}

function sameDay(d1, d2) {
  return d1.getFullYear() === d2.getFullYear() && d1.getMonth() === d2.getMonth() && d1.getDate() === d2.getDate();
}

// Parse a calendar value like "7.594M", "98K", "-3.775M", "4.2%" to a number.
function parseCalNum(v) {
  if (v == null) return null;
  const m = String(v).replace(/,/g, '').trim().match(/^(-?\d*\.?\d+)\s*([kmbt]?)/i);
  if (!m) return null;
  let n = parseFloat(m[1]);
  const s = m[2].toLowerCase();
  if (s === 'k') n *= 1e3; else if (s === 'm') n *= 1e6; else if (s === 'b') n *= 1e9; else if (s === 't') n *= 1e12;
  return Number.isFinite(n) ? n : null;
}

// A higher-than-forecast actual is "good" (green) for most indicators; a small
// set inverts that (unemployment, jobless claims, inventories — lower/bigger
// draw is bullish). Best-effort, matches the common cases.
const CAL_LOWER_IS_BETTER = /unemploy|jobless|claimant|initial claims|inventories|crude oil|natural gas|oil stocks/i;
function actualTone(title, actual, forecast) {
  const a = parseCalNum(actual);
  const f = parseCalNum(forecast);
  if (a == null || f == null || a === f) return 'text-text-primary';
  const beat = CAL_LOWER_IS_BETTER.test(title) ? a < f : a > f;
  return beat ? 'text-profit' : 'text-loss';
}

// Forex-Factory-style impact strength: three rising bars, colour + fill by
// level. Holidays have no impact — show a "חופשה" label instead.
function ImpactBars({ impact }) {
  if (impact === 'Holiday') {
    return <span className="text-[10px] font-medium text-text-muted whitespace-nowrap">חופשה</span>;
  }
  const level = impact === 'High' ? 3 : impact === 'Medium' ? 2 : 1;
  const color = impact === 'High' ? 'bg-red-400' : impact === 'Medium' ? 'bg-yellow-400' : 'bg-blue-400';
  return (
    <span className="inline-flex items-end gap-0.5" dir="ltr" title={impact}>
      {[1, 2, 3].map((i) => (
        <span key={i} className={`w-1 rounded-sm ${i <= level ? color : 'bg-bg-tertiary'}`} style={{ height: `${3 + i * 3}px` }} />
      ))}
    </span>
  );
}


// ─── Economic Calendar Component ───
export function EconomicCalendar() {
  const { user, loading: authLoading } = useAuth();
  const uid = user?.uid || null;
  const [events, setEvents] = useState(() => {
    try {
      return readCalendarCache(localStorage.getItem(CALENDAR_CACHE_KEY), Date.now(), { ttl: CALENDAR_CACHE_TTL })?.events || [];
    } catch { return []; }
  });
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState(null);
  const [notice, setNotice] = useState(null);
  const [filters, setFilters] = useState(() => loadCalendarFilters(authLoading ? null : uid, COUNTRY_CODES));
  const [showCountryPicker, setShowCountryPicker] = useState(false);
  const [showImpactPicker, setShowImpactPicker] = useState(false);
  // Skip the save that would otherwise run on the same commit as a reload,
  // so account A's filters are never written under account B.
  const skipFilterSave = useRef(true);
  const eventsCount = useRef(0);
  eventsCount.current = events.length;
  // English event title -> Hebrew (same worker translate endpoint as the news
  // feed, KV-cached by title; event names are a small recurring set so this is
  // near-free after the first pass). Persisted so a remount doesn't re-call.
  const [heMap, setHeMap] = useState(() => loadHeCache(CAL_HE_CACHE_KEY));

  const fetchCalendar = useCallback(async () => {
    let stored = null;
    try {
      stored = readCalendarCache(localStorage.getItem(CALENDAR_CACHE_KEY), Date.now(), { ttl: CALENDAR_CACHE_TTL });
    } catch { /* ignore */ }
    // A copy from the last hour is enough. Older than that, ask the Worker,
    // and keep the saved week on screen if the source answers 502.
    if (stored?.fresh) {
      setEvents(stored.events);
      setNotice(null);
      setError(null);
      setLoading(false);
      return;
    }
    if (stored?.events?.length) setEvents(stored.events);
    if (stored?.events?.length || eventsCount.current > 0) setLoading(false);
    else setLoading(true);
    setError(null);

    // The Worker fetches Forex Factory. The browser does not call an open proxy.
    try {
      const controller = new AbortController();
      const timer = setTimeout(() => controller.abort(), 12000);
      const res = await fetch(`${WORKER_URL}/calendar`, { signal: controller.signal });
      clearTimeout(timer);
      if (res.ok) {
        const data = await res.json();
        if (Array.isArray(data) && data.length > 0) {
          const stale = res.headers.get('X-Calendar-Stale') === '1';
          setEvents(data);
          try {
            // A stale worker reply must not look fresh, or "נסה שוב" would
            // skip the network for an hour.
            const ts = stale ? (stored?.ts ?? Date.now() - CALENDAR_CACHE_TTL - 1) : Date.now();
            localStorage.setItem(CALENDAR_CACHE_KEY, JSON.stringify({ data, ts }));
          } catch { /* ignore */ }
          setNotice(stale ? CALENDAR_STALE_NOTICE : null);
          setError(null);
          setLoading(false);
          return;
        }
      }
    } catch { /* fall through to the saved week or the hard error */ }

    if (stored?.events?.length || eventsCount.current > 0) {
      setNotice(CALENDAR_STALE_NOTICE);
      setError(null);
    } else {
      setNotice(null);
      setError(CALENDAR_LOAD_ERROR);
    }
    setLoading(false);
  }, []);

  useEffect(() => {
    fetchCalendar();
  }, [fetchCalendar]);

  // Translate the unique English event titles to Hebrew, in small batches.
  useEffect(() => {
    if (!events.length) return undefined;
    let cancelled = false;
    (async () => {
      // Only AI-translate what the professional dictionary doesn't already cover.
      const titles = [...new Set(events.map((e) => e.title).filter(Boolean))]
        .filter((t) => !heMap[t] && !hebrewEventTitle(t));
      for (let i = 0; i < titles.length && !cancelled; i += 12) {
        const chunk = titles.slice(i, i + 12);
        const res = await translateNews(chunk.map((t) => ({ title: t, desc: '' })));
        if (cancelled) return;
        const { items, quotaExceeded } = unpackNewsTranslations(res);
        if (items) {
          setHeMap((m) => {
            const next = { ...m };
            chunk.forEach((t, j) => {
              const title = items[j]?.title;
              if (typeof title === 'string' && title.trim() && isHebrewSafeText(title)) next[t] = title;
            });
            return next;
          });
        }
        // Spent quota: leave the rest in English. Do not keep asking.
        if (quotaExceeded) return;
        if (i + 12 < titles.length) await new Promise((r) => setTimeout(r, 1500));
      }
    })();
    return () => { cancelled = true; };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [events]);

  useEffect(() => { saveHeCache(heMap, CAL_HE_CACHE_KEY); }, [heMap]);

  useEffect(() => {
    if (authLoading) return;
    skipFilterSave.current = true;
    setFilters(loadCalendarFilters(uid, COUNTRY_CODES));
  }, [authLoading, uid]);

  useEffect(() => {
    if (authLoading) return;
    if (skipFilterSave.current) {
      skipFilterSave.current = false;
      return;
    }
    saveCalendarFilters(uid, filters, COUNTRY_CODES);
  }, [authLoading, uid, filters]);

  const toggleCountry = (code) => {
    setFilters((prev) => {
      const has = prev.countries.includes(code);
      const countries = has ? prev.countries.filter((c) => c !== code) : [...prev.countries, code];
      return { ...prev, countries };
    });
  };

  const filtered = useMemo(() => filterCalendarEvents(events, filters, {
    labelOf: (event) => {
      const he = hebrewEventTitle(event.title) || safeHebrew(heMap[event.title]) || '';
      const country = COUNTRY_MAP[event.country];
      const impact = IMPACT_STYLES[event.impact]?.label || '';
      return `${he} ${country?.label || ''} ${impact}`;
    },
  }), [events, filters, heMap]);

  // Group by date
  const sortedDays = useMemo(() => {
    const grouped = filtered.reduce((acc, event) => {
      const dateKey = new Date(event.date).toDateString();
      if (!acc[dateKey]) acc[dateKey] = { date: event.date, events: [] };
      acc[dateKey].events.push(event);
      return acc;
    }, {});
    return Object.values(grouped).sort((a, b) => new Date(a.date) - new Date(b.date));
  }, [filtered]);

  const timePeriods = [
    { key: 'yesterday', label: '\u05D0\u05EA\u05DE\u05D5\u05DC' },
    { key: 'today', label: '\u05D4\u05D9\u05D5\u05DD' },
    { key: 'tomorrow', label: '\u05DE\u05D7\u05E8' },
    { key: 'thisWeek', label: '\u05DB\u05DC \u05D4\u05E9\u05D1\u05D5\u05E2' },
    { key: 'upcoming', label: '\u05D4\u05D1\u05D0\u05D9\u05DD' },
  ];

  const allCountries = filters.countries.length === COUNTRIES.length;

  return (
    <section dir="rtl" className="min-w-0" aria-label="יומן כלכלי">
      {/* Push alert an hour before each high-impact USD event (same setting as in the profile). */}
      <CalendarAlertToggle />

      <label className="relative block mb-3">
        <Search className="pointer-events-none absolute top-1/2 -translate-y-1/2 start-3 w-4 h-4 text-text-muted" aria-hidden />
        <input
          type="text"
          inputMode="search"
          value={filters.query}
          onChange={(e) => setFilters((prev) => ({ ...prev, query: e.target.value.slice(0, 80) }))}
          placeholder="חיפוש אירוע, מטבע או מדינה"
          aria-label="חיפוש ביומן הכלכלי"
          autoComplete="off"
          enterKeyHint="search"
          className="w-full h-11 rounded-xl border border-border-primary bg-bg-secondary ps-10 pe-10 text-sm text-text-primary placeholder:text-text-muted outline-none focus:border-accent-primary/50"
          style={bidiText}
        />
        {filters.query && (
          <button
            type="button"
            aria-label="נקה חיפוש"
            onClick={() => setFilters((prev) => ({ ...prev, query: '' }))}
            className="absolute top-1/2 -translate-y-1/2 end-1.5 w-8 h-8 grid place-items-center rounded-lg text-text-muted hover:text-text-primary hover:bg-bg-tertiary"
          >
            &times;
          </button>
        )}
      </label>

      {/* Day / week range. The feed is already this week, so these chips narrow it. */}
      <div className="flex items-center gap-1 mb-3 overflow-x-auto no-scrollbar pb-1 -mx-1 px-1">
        {timePeriods.map((tp) => (
          <button
            key={tp.key}
            type="button"
            aria-pressed={filters.period === tp.key}
            onClick={() => setFilters((prev) => ({ ...prev, period: tp.key }))}
            className={`min-h-11 px-3.5 py-2 rounded-lg text-sm font-medium whitespace-nowrap shrink-0 transition-all ${
              filters.period === tp.key
                ? 'bg-accent-primary text-white shadow-md shadow-accent-primary/20'
                : 'text-text-secondary hover:text-text-primary hover:bg-bg-tertiary'
            }`}
          >
            {tp.label}
          </button>
        ))}
      </div>

      {/* Filters Row */}
      <div className="flex items-center gap-2 mb-4 flex-wrap">
        {/* Country Picker */}
        <div className="relative">
          <button
            type="button"
            onClick={() => setShowCountryPicker(!showCountryPicker)}
            className="flex items-center gap-1.5 min-h-11 px-3 py-1.5 rounded-lg text-sm bg-bg-secondary border border-border-primary text-text-secondary hover:text-text-primary transition-colors"
          >
            <Globe className="w-4 h-4" />
            {'\u05DE\u05D3\u05D9\u05E0\u05D5\u05EA'} ({filters.countries.length})
          </button>

          <AnimatePresence>
            {showCountryPicker && (
              <>
                <m.div
                  initial={{ opacity: 0 }}
                  animate={{ opacity: 1 }}
                  exit={{ opacity: 0 }}
                  className="fixed inset-0 z-40"
                  onClick={() => setShowCountryPicker(false)}
                />
                <m.div
                  initial={{ opacity: 0, y: -5, scale: 0.95 }}
                  animate={{ opacity: 1, y: 0, scale: 1 }}
                  exit={{ opacity: 0, y: -5, scale: 0.95 }}
                  transition={{ duration: 0.15 }}
                  className="absolute top-full mt-1 right-0 z-50 bg-bg-overlay border border-border-primary rounded-xl shadow-2xl p-3 min-w-[200px]"
                >
                  <div className="flex items-center justify-between mb-2 pb-2 border-b border-border-primary">
                    <span className="text-xs font-semibold text-text-primary">{'\u05E1\u05D9\u05E0\u05D5\u05DF \u05DE\u05D3\u05D9\u05E0\u05D5\u05EA'}</span>
                    <button
                      type="button"
                      onClick={() => {
                        setFilters((prev) => ({
                          ...prev,
                          countries: allCountries ? [] : COUNTRY_CODES,
                        }));
                      }}
                      className="text-[10px] text-accent-primary hover:underline min-h-11 px-1"
                    >
                      {allCountries ? '\u05E0\u05E7\u05D4 \u05D4\u05DB\u05DC' : '\u05D1\u05D7\u05E8 \u05D4\u05DB\u05DC'}
                    </button>
                  </div>
                  <div className="space-y-1 max-h-[300px] overflow-y-auto">
                    {COUNTRIES.map((c) => (
                      <button
                        key={c.code}
                        type="button"
                        onClick={() => toggleCountry(c.code)}
                        className={`flex items-center gap-2 w-full min-h-11 px-2 py-1.5 rounded-lg text-sm transition-colors ${
                          filters.countries.includes(c.code)
                            ? 'bg-accent-primary/15 text-accent-primary'
                            : 'text-text-secondary hover:bg-bg-tertiary'
                        }`}
                      >
                        <div className={`w-4 h-4 rounded border-2 flex items-center justify-center transition-colors ${
                          filters.countries.includes(c.code)
                            ? 'border-accent-primary bg-accent-primary'
                            : 'border-border-primary'
                        }`}>
                          {filters.countries.includes(c.code) && (
                            <svg className="w-2.5 h-2.5 text-white" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={3}>
                              <path strokeLinecap="round" strokeLinejoin="round" d="M5 13l4 4L19 7" />
                            </svg>
                          )}
                        </div>
                        <span className="text-base">{c.flag}</span>
                        <span className="flex-1 text-right">{c.label}</span>
                        <span className="text-[10px] text-text-muted">{c.code}</span>
                      </button>
                    ))}
                  </div>
                </m.div>
              </>
            )}
          </AnimatePresence>
        </div>

        {/* Impact Filter \u2014 dropdown */}
        <div className="relative">
          <button
            type="button"
            onClick={() => setShowImpactPicker(!showImpactPicker)}
            className="flex items-center gap-1.5 min-h-11 px-3 py-1.5 rounded-lg text-sm bg-bg-secondary border border-border-primary text-text-secondary hover:text-text-primary transition-colors"
          >
            <Filter className="w-4 h-4" />
            {'חשיבות: '}{IMPACT_OPTIONS.find((o) => o.key === filters.impact)?.label || IMPACT_OPTIONS[0].label}
          </button>

          <AnimatePresence>
            {showImpactPicker && (
              <>
                <m.div
                  initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }}
                  className="fixed inset-0 z-40" onClick={() => setShowImpactPicker(false)}
                />
                <m.div
                  initial={{ opacity: 0, y: -5, scale: 0.95 }}
                  animate={{ opacity: 1, y: 0, scale: 1 }}
                  exit={{ opacity: 0, y: -5, scale: 0.95 }}
                  transition={{ duration: 0.15 }}
                  className="absolute top-full mt-1 right-0 z-50 bg-bg-overlay border border-border-primary rounded-xl shadow-2xl p-1.5 min-w-[150px]"
                >
                  {IMPACT_OPTIONS.map((o) => (
                    <button
                      key={o.key}
                      type="button"
                      onClick={() => { setFilters((prev) => ({ ...prev, impact: o.key })); setShowImpactPicker(false); }}
                      className={`flex items-center gap-2 w-full min-h-11 px-2.5 py-2 rounded-lg text-sm transition-colors ${
                        filters.impact === o.key ? 'bg-accent-primary/15 text-accent-primary' : 'text-text-secondary hover:bg-bg-tertiary'
                      }`}
                    >
                      {o.dot && <span className={`w-2 h-2 rounded-full ${o.dot}`} />}
                      <span className="flex-1 text-right">{o.label}</span>
                    </button>
                  ))}
                </m.div>
              </>
            )}
          </AnimatePresence>
        </div>
      </div>

      {/* Selected countries chips */}
      {filters.countries.length > 0 && filters.countries.length < COUNTRIES.length && (
        <div className="flex items-center gap-1.5 mb-4 overflow-x-auto no-scrollbar pb-1">
          {filters.countries.map((code) => {
            const c = COUNTRY_MAP[code];
            if (!c) return null;
            return (
              <span key={code} className="flex items-center gap-1 px-2 py-1 bg-bg-tertiary rounded-full text-xs text-text-primary shrink-0">
                {c.flag} {c.label}
                <button type="button" aria-label={`הסר ${c.label}`} onClick={() => toggleCountry(code)} className="text-text-muted hover:text-text-primary min-w-6 min-h-6">&times;</button>
              </span>
            );
          })}
        </div>
      )}

      {/* Loading */}
      {loading && (
        <div className="space-y-4">
          {[...Array(4)].map((_, i) => (
            <div key={i} className="bg-bg-secondary border border-border-primary rounded-xl p-4 animate-pulse">
              <div className="h-4 bg-bg-tertiary rounded w-1/3 mb-3" />
              <div className="space-y-2">
                <div className="h-3 bg-bg-tertiary rounded w-full" />
                <div className="h-3 bg-bg-tertiary rounded w-2/3" />
              </div>
            </div>
          ))}
        </div>
      )}

      {/* The source missed, but a saved week is still on screen. */}
      {notice && !loading && !error && (
        <div role="status" className="mb-4 rounded-xl border border-border-primary bg-bg-secondary px-4 py-3 text-sm text-text-secondary">
          <p>{notice}</p>
          <button
            type="button"
            onClick={fetchCalendar}
            className="mt-2 min-h-11 px-4 py-2 bg-accent-primary text-white rounded-lg hover:bg-accent-primary/90 transition-colors"
          >
            נסה שוב
          </button>
        </div>
      )}

      {/* Error */}
      {error && !loading && (
        <div role="alert" className="bg-bg-secondary border border-border-primary rounded-xl p-8 text-center">
          <p className="text-text-muted mb-4">{error}</p>
          <button
            type="button"
            onClick={fetchCalendar}
            className="min-h-11 px-4 py-2 bg-accent-primary text-white rounded-lg hover:bg-accent-primary/90 transition-colors"
          >
            נסה שוב
          </button>
        </div>
      )}

      {/* Calendar Events */}
      {!loading && !error && (
        <AnimatePresence mode="wait">
          <m.div
            key={`${filters.period}|${filters.impact}|${filters.countries.join(',')}`}
            initial={{ opacity: 0, y: 10 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, y: -10 }}
            transition={{ duration: 0.25 }}
            className="space-y-5"
          >
            {sortedDays.map((day, dayIdx) => {
              const dayDate = new Date(day.date);
              const today = getDateOnly(new Date());
              const isToday = sameDay(dayDate, today);

              return (
                <m.div
                  key={day.date}
                  initial={{ opacity: 0, y: 15 }}
                  animate={{ opacity: 1, y: 0 }}
                  transition={{ duration: 0.3, delay: dayIdx * 0.08 }}
                >
                  {/* Date Header */}
                  <div className={`rounded-lg px-4 py-2 mb-3 ${isToday ? 'bg-accent-primary/15 border border-accent-primary/30' : 'bg-bg-tertiary/50'}`}>
                    <h3 className={`text-sm font-semibold text-center ${isToday ? 'text-accent-primary' : 'text-text-primary'}`}>
                      {isToday ? `\u05D4\u05D9\u05D5\u05DD \u2014 ${formatDateHebrew(day.date)}` : formatDateHebrew(day.date)}
                    </h3>
                  </div>

                  {/* Events */}
                  <div className="space-y-2">
                    {day.events.map((event, i) => {
                      const impact = IMPACT_STYLES[event.impact] || IMPACT_STYLES.Low;
                      const country = COUNTRY_MAP[event.country];
                      const flag = country?.flag || '';
                      const speech = isSpeech(event.title);
                      const he = hebrewEventTitle(event.title) || safeHebrew(heMap[event.title]);
                      const hasA = event.actual != null && event.actual !== '';
                      const hasF = event.forecast != null && event.forecast !== '';
                      const hasP = event.previous != null && event.previous !== '';

                      return (
                        <m.div
                          key={`${event.date}-${event.title}-${i}`}
                          initial={{ opacity: 0, x: 10 }}
                          animate={{ opacity: 1, x: 0 }}
                          transition={{ duration: 0.2, delay: i * 0.03 }}
                          className={`bg-bg-secondary border rounded-lg px-3 py-2.5 border-r-2 ${impact.border} hover:bg-bg-tertiary/30 transition-colors`}
                        >
                          <div className="flex items-start sm:items-center gap-2 sm:gap-3">
                            {/* Right rail: time on top; currency + flag + impact on one row */}
                            <div className="flex flex-col items-center gap-1 shrink-0 w-[74px]">
                              <span className="text-sm font-bold text-text-primary num-mono leading-none">{formatTime(event.date)}</span>
                              <div className="flex items-center gap-1">
                                <span className="text-[10px] font-semibold text-text-muted">{event.country}</span>
                                <span className="text-sm leading-none">{flag}</span>
                                <ImpactBars impact={event.impact} />
                              </div>
                            </div>

                            {/* Divider */}
                            <div className="self-stretch w-px bg-border-primary/50 shrink-0" />

                            {/* Main: title + values */}
                            <div className="flex-1 min-w-0">
                              <div className="flex items-start gap-1.5">
                                {speech && <Volume2 className="w-3.5 h-3.5 text-text-muted flex-shrink-0 mt-0.5" />}
                                <h4 className="text-sm font-semibold text-text-primary leading-snug break-words" title={he ? event.title : undefined} style={bidiText}>
                                  {he || event.title}
                                </h4>
                              </div>

                              {(hasA || hasF || hasP) && (
                                <div className="flex items-center gap-x-3 gap-y-0.5 mt-1 text-[11px] flex-wrap">
                                  {hasA && (
                                    <span className="text-text-muted">
                                      {'\u05D1\u05E4\u05D5\u05E2\u05DC'} <span className={`font-bold ${actualTone(event.title, event.actual, event.forecast)}`}>{event.actual}</span>
                                    </span>
                                  )}
                                  {hasF && (
                                    <span className="text-text-muted">
                                      {'\u05E6\u05E4\u05D9'} <span className="text-text-secondary font-medium">{event.forecast}</span>
                                    </span>
                                  )}
                                  {hasP && (
                                    <span className="text-text-muted">
                                      {'\u05E7\u05D5\u05D3\u05DD'} <span className="text-text-secondary font-medium">{event.previous}</span>
                                    </span>
                                  )}
                                </div>
                              )}
                            </div>
                          </div>
                        </m.div>
                      );
                    })}
                  </div>
                </m.div>
              );
            })}
          </m.div>
        </AnimatePresence>
      )}

      {!loading && !error && filtered.length === 0 && (
        <m.div
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          className="bg-bg-secondary border border-border-primary rounded-xl p-8 text-center"
        >
          <CalendarDays className="w-10 h-10 text-text-muted mx-auto mb-3" />
          <p className="text-text-muted">{filters.query.trim() ? 'אין אירועים שתואמים לחיפוש' : 'אין אירועים להצגה'}</p>
        </m.div>
      )}
    </section>
  );
}

// ─── AI Brief — "מה חשוב עכשיו" ───
// Renders the cron-prepared AI digest (one build for all users, served from
// the worker's KV). Fails silent: no digest → the regular feed still works.
const BRIEF_IMPACT = {
  high: { label: 'השפעה גבוהה', cls: 'bg-red-500/15 text-red-400 border-red-500/30' },
  medium: { label: 'בינוני', cls: 'bg-yellow-500/15 text-yellow-400 border-yellow-500/30' },
};

// One digest for the whole market, read once. The asset filter only narrows
// which of its stories are shown, so switching filters costs no request.
function AiBrief({ asset }) {
  const [digest, setDigest] = useState(null);
  const [loading, setLoading] = useState(true);
  const [showAll, setShowAll] = useState(false);
  const [heHeadlines, setHeHeadlines] = useState({});

  useEffect(() => {
    let cancelled = false;
    fetchMarketDigest()
      .then((d) => { if (!cancelled) setDigest(d); })
      .catch(() => {})
      .finally(() => { if (!cancelled) setLoading(false); });
    return () => { cancelled = true; };
  }, []);

  // The digest prompt asks for Hebrew, but a model slip leaves the headline
  // in English. The feed already translates through /news/translate — run the
  // same call for any brief line that has no Hebrew letters. Returning the
  // previous state when nothing changed avoids a request loop.
  useEffect(() => {
    const stories = digest?.stories || [];
    const pending = stories.filter((s) => headlineNeedsTranslation(s.headline));
    if (!pending.length) return undefined;
    let cancelled = false;
    translateNews(pending.map((s) => ({ title: s.headline, desc: '' }))).then((res) => {
      if (cancelled) return;
      const { items } = unpackNewsTranslations(res);
      if (!items) return;
      setHeHeadlines((prev) => {
        let changed = false;
        const next = { ...prev };
        pending.forEach((s, i) => {
          const title = items[i]?.title;
          if (title && isHebrewSafeText(title) && !headlineNeedsTranslation(title) && next[s.headline] !== title) {
            next[s.headline] = title;
            changed = true;
          }
        });
        return changed ? next : prev;
      });
    });
    return () => { cancelled = true; };
  }, [digest]);

  if (loading) {
    return (
      <div className="bg-bg-secondary border border-border-primary rounded-2xl p-4 mb-5 animate-pulse">
        <div className="h-3 bg-bg-tertiary rounded w-28 mb-3" />
        {[0, 1, 2].map((i) => <div key={i} className="h-4 bg-bg-tertiary rounded w-full mb-2.5" />)}
      </div>
    );
  }
  const allStories = digest?.stories || [];
  const stories = asset === 'all'
    ? allStories
    : allStories.filter((story) => story.assets?.includes(asset));
  if (!allStories.length) return null;
  const shown = showAll ? stories : stories.slice(0, 3);

  // The ranked stories as a list — every headline readable at a glance,
  // instead of a carousel that shows one at a time.
  return (
    <section className="bg-bg-secondary border border-border-primary rounded-2xl mb-5 overflow-hidden">
      <div className="flex items-center gap-2 px-4 py-3 border-b border-border-primary">
        <BrainCircuit className="w-[18px] h-[18px]" style={{ stroke: 'url(#ai-grad)' }} />
        <h2 className="text-sm font-bold text-text-primary">מה חשוב עכשיו</h2>
        {digest.updatedAt > 0 && (
          <span className="flex items-center gap-1 text-[11px] text-text-muted ms-auto">
            <RefreshCw className="w-3 h-3" /> עודכן {timeAgo(digest.updatedAt)}
          </span>
        )}
      </div>
      {!stories.length && (
        <p className="px-4 py-3 text-xs text-text-muted">
          אין כרגע סיפור מרכזי ב{newsAssetLabel(asset)}. הכתבות למטה עדיין מסוננות לפי הבחירה.
        </p>
      )}
      <ol className="divide-y divide-border-primary">
        {shown.map((story, i) => {
          const impact = BRIEF_IMPACT[story.impact] || BRIEF_IMPACT.medium;
          const link = story.sources?.[0]?.link;
          const Row = link ? 'a' : 'div';
          return (
            <li key={`${story.headline}-${i}`}>
              <Row
                {...(link ? { href: link, target: '_blank', rel: 'noopener noreferrer' } : {})}
                className="group flex items-start gap-3 px-4 py-3 hover:bg-bg-tertiary/50 transition-colors"
              >
                <span className="num-mono w-6 h-6 shrink-0 grid place-items-center rounded-lg bg-bg-tertiary text-[11px] font-bold text-text-secondary mt-0.5">{i + 1}</span>
                <span className="min-w-0 flex-1">
                  <span className="block text-sm font-semibold text-text-primary group-hover:text-accent-hover transition-colors leading-snug" style={bidiText}>{decodeHtmlEntities(preferredHeadline(heHeadlines[story.headline], story.headline, story.sources?.[0]?.title))}</span>
                  {safeHebrew(story.why) && <span className="block text-xs text-text-muted mt-1 line-clamp-2">{decodeHtmlEntities(story.why)}</span>}
                  <span className="flex flex-wrap items-center gap-1.5 mt-1.5">
                    <span className={`px-1.5 py-px rounded-md text-[10px] font-bold border ${impact.cls}`}>{impact.label}</span>
                    {story.category && <span className="px-1.5 py-px rounded-md text-[10px] font-medium bg-bg-tertiary text-text-secondary">{story.category}</span>}
                    {(story.sources || []).slice(0, 3).map((src) => (
                      <span key={src.link} className="text-[10px] text-text-muted">· {src.label}</span>
                    ))}
                  </span>
                </span>
                {link && <ExternalLink className="w-3.5 h-3.5 text-text-muted opacity-0 group-hover:opacity-100 transition-opacity shrink-0 mt-1" />}
              </Row>
            </li>
          );
        })}
      </ol>
      {stories.length > 3 && (
        <button onClick={() => setShowAll((v) => !v)}
          className="w-full py-2.5 text-xs font-semibold text-accent-hover hover:bg-bg-tertiary/50 border-t border-border-primary transition-colors cursor-pointer">
          {showAll ? 'הצג פחות' : `עוד ${stories.length - 3} נושאים`}
        </button>
      )}
    </section>
  );
}

// ─── Feed filtering helpers ───
// A fixed 24h rolling window replaces the old user-selectable range. Items with
// an unparseable date are excluded here (they can still surface via the
// newest-N fallback, where they already sort last).
function isRecent(dateStr) {
  const t = new Date(dateStr).getTime();
  return Number.isFinite(t) && Date.now() - t <= RECENT_WINDOW_MS;
}

function dayLabel(dateStr) {
  const d = new Date(dateStr);
  if (Number.isNaN(d.getTime())) return 'לא ידוע';
  const now = new Date();
  if (sameDay(d, now)) return 'היום';
  const y = new Date(now); y.setDate(y.getDate() - 1);
  if (sameDay(d, y)) return 'אתמול';
  return `${d.getDate()} ב${MONTH_NAMES[d.getMonth()]}`;
}

// The fixed 24h window of one list; quiet-time fallback: the newest N when
// nothing landed in the last 24h, so a filter is never awkwardly blank.
function feedWindow(list) {
  const recent = list.filter((a) => isRecent(a.pubDate));
  return recent.length > 0 ? recent : list.slice(0, FEED_FALLBACK_COUNT);
}

function articlesForAsset(articles, asset) {
  return asset === 'all' ? articles : articles.filter((a) => a.assets?.includes(asset));
}

// Asset filter — the whole market in one feed, narrowed by asset class. Each
// chip shows how many articles it would list; a class with none is disabled.
function AssetFilter({ asset, onChange, counts }) {
  const options = [{ key: 'all', label: 'הכל' }, ...NEWS_ASSETS];
  return (
    <div
      role="radiogroup"
      aria-label="סוג נכס"
      data-testid="news-asset-filter"
      className="flex gap-2 overflow-x-auto pb-1 mb-4 -mx-1 px-1 scrollbar-none"
    >
      {options.map((option) => {
        const active = option.key === asset;
        const count = counts?.[option.key];
        const empty = counts && !count && option.key !== 'all';
        return (
          <button
            key={option.key}
            type="button"
            role="radio"
            aria-checked={active}
            disabled={empty && !active}
            data-asset={option.key}
            onClick={() => onChange(option.key)}
            className={`shrink-0 flex items-center gap-1.5 px-3 py-1.5 rounded-xl border text-xs font-semibold transition-colors cursor-pointer disabled:cursor-not-allowed disabled:opacity-40 ${
              active
                ? 'bg-accent-primary/15 border-accent-primary/40 text-accent-hover'
                : 'bg-bg-secondary border-border-primary text-text-secondary hover:border-border-hover hover:text-text-primary'
            }`}
          >
            <span>{option.label}</span>
            {count != null && <span className="num-mono text-[10px] opacity-70">{count}</span>}
          </button>
        );
      })}
    </div>
  );
}

// ─── News Feed Component ───
function NewsFeed({ asset, onAssetChange }) {
  const [articles, setArticles] = useState([]);
  const [loading, setLoading] = useState(true);
  const [topic, setTopic] = useState('all');
  const [error, setError] = useState(null);
  const [heMap, setHeMap] = useState(loadHeCache); // link -> { title, desc } (Hebrew)

  const fetchNews = useCallback(async () => {
    setLoading(true);
    setError(null);

    try {
      const items = await fetchMarketNews();
      // Sort newest-first; items with an unparseable date sort to the end
      // (as -Infinity) so they stay contiguous and don't split day-groups.
      const ts = (d) => { const t = new Date(d).getTime(); return Number.isFinite(t) ? t : -Infinity; };
      // De-dupe syndicated articles that share a URL (keep first); '#'
      // (scheme-rejected) links are never treated as duplicates of each other.
      const seenLinks = new Set();
      const allArticles = items
        .map((item) => ({
          title: decodeHtmlEntities(item.title),
          // Strip WordPress-feed boilerplate ("The post X appeared first on Y")
          description: cleanHtml(item.description || item.content).replace(/The post .*$/i, '').trim(),
          thumbnail: safeHttpUrl(item.thumbnail),
          link: safeHttpUrl(item.link) || '#',
          pubDate: item.pubDate,
          author: item.author || item.sourceLabel || '',
          sourceKey: item.sourceKey,
          sourceLabel: item.sourceLabel,
          assets: item.assets || [],
        }))
        .filter((a) => {
          if (a.link === '#') return true;
          if (seenLinks.has(a.link)) return false;
          seenLinks.add(a.link);
          return true;
        })
        .sort((a, b) => ts(b.pubDate) - ts(a.pubDate));

      if (allArticles.length === 0) {
        setError('\u05DC\u05D0 \u05D4\u05E6\u05DC\u05D7\u05E0\u05D5 \u05DC\u05D8\u05E2\u05D5\u05DF \u05D7\u05D3\u05E9\u05D5\u05EA. \u05E0\u05E1\u05D4 \u05E9\u05D5\u05D1 \u05DE\u05D0\u05D5\u05D7\u05E8 \u05D9\u05D5\u05EA\u05E8.');
      }
      setArticles(allArticles);
    } catch {
      setArticles([]);
      setError('\u05DC\u05D0 \u05D4\u05E6\u05DC\u05D7\u05E0\u05D5 \u05DC\u05D8\u05E2\u05D5\u05DF \u05D7\u05D3\u05E9\u05D5\u05EA. \u05E0\u05E1\u05D4 \u05E9\u05D5\u05D1 \u05DE\u05D0\u05D5\u05D7\u05E8 \u05D9\u05D5\u05EA\u05E8.');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    fetchNews();
    const interval = setInterval(fetchNews, 5 * 60 * 1000);
    return () => clearInterval(interval);
  }, [fetchNews]);

  // Translate the freshest articles to Hebrew in small batches. The worker
  // caches per-article in KV, so repeat loads (and other users) are free.
  // A failed batch (usually a provider per-minute token limit) skips ahead
  // instead of aborting — whatever was cached still lands, and the 5-minute
  // feed refresh naturally retries the rest. A spent TradeAI quota stops the
  // loop: the remaining headlines stay in English and nothing is shown as an error.
  const topics = TOPICS[asset] || TOPICS.all;

  // Base feed = the fixed 24h window of the chosen asset class, newest-first
  // (articles arrive pre-sorted).
  const baseFeed = useMemo(() => feedWindow(articlesForAsset(articles, asset)), [articles, asset]);

  // How many articles each asset chip would list.
  const assetCounts = useMemo(() => {
    if (loading || error) return null;
    const counts = { all: feedWindow(articles).length };
    for (const { key } of NEWS_ASSETS) counts[key] = feedWindow(articlesForAsset(articles, key)).length;
    return counts;
  }, [articles, loading, error]);

  // Category chips are derived from the feed itself: only categories with ≥1
  // matching article in the current feed are shown (each with a live count),
  // "הכל" always first. Hiding empty categories keeps the list professional.
  const visibleTopics = useMemo(() => (
    topics
      .map((t) => ({
        ...t,
        count: t.re
          ? baseFeed.filter((a) => t.re.test(`${a.title} ${a.description}`)).length
          : baseFeed.length,
      }))
      .filter((t) => !t.re || t.count > 0)
  ), [topics, baseFeed]);

  // Resolve the active topic against the *visible* set, so a topic that just
  // dropped out of the feed (or does not exist for this asset class) falls
  // back to "הכל" instead of leaving the feed empty with no active topic.
  const activeTopic = visibleTopics.find((t) => t.key === topic) || visibleTopics[0];
  const filtered = useMemo(() => (
    activeTopic.re
      ? baseFeed.filter((a) => activeTopic.re.test(`${a.title} ${a.description}`))
      : baseFeed
  ), [activeTopic, baseFeed]);

  // Translate the top of the list the user is looking at. Switching to an
  // asset whose articles sit below the overall top 48 still gets Hebrew.
  const translateQueue = useMemo(() => filtered.slice(0, 48), [filtered]);
  const translateKey = translateQueue.map((a) => a.link).join('\n');

  useEffect(() => {
    if (!translateQueue.length) return undefined;
    let cancelled = false;
    (async () => {
      const top = translateQueue;
      for (let i = 0; i < top.length && !cancelled; i += 12) {
        const chunk = top.slice(i, i + 12).filter((a) => !heMap[a.link]);
        if (!chunk.length) continue;
        const res = await translateNews(chunk.map((a) => ({
          title: a.title,
          desc: (a.description || '').slice(0, 200),
        })));
        if (cancelled) return;
        const { items, quotaExceeded } = unpackNewsTranslations(res);
        if (items) {
          setHeMap((m) => {
            const next = { ...m };
            chunk.forEach((a, j) => { if (isHebrewSafeTranslation(items[j])) next[a.link] = items[j]; });
            return next;
          });
        }
        // Spent quota: the rest of the feed stays in English, with no error.
        if (quotaExceeded) return;
        // Spread batches out so we stay under the provider's per-minute budget.
        if (i + 12 < top.length) await new Promise((r) => setTimeout(r, 1500));
      }
    })();
    return () => { cancelled = true; };
    // Keyed on the visible links: a re-render with the same list must not
    // start another round of batches.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [translateKey]);

  // Persist translations so a remount hydrates from localStorage instead of
  // re-calling the worker (KV read/write saver).
  useEffect(() => { saveHeCache(heMap); }, [heMap]);

  // Group by calendar day, newest first (articles arrive pre-sorted).
  const groups = [];
  for (const article of filtered) {
    const label = dayLabel(article.pubDate);
    const last = groups[groups.length - 1];
    if (last && last.label === label) last.items.push(article);
    else groups.push({ label, items: [article] });
  }

  return (
    <>
      <AssetFilter asset={asset} onChange={onAssetChange} counts={assetCounts} />

      {/* Deterministic, cron-prepared: costs no AI call and states no
          direction. Keyed on crypto tickers, so it shows for crypto and for
          the whole-market view only. */}
      {(asset === 'all' || asset === 'crypto') && <WhyItMoved />}

      {/* AI brief — what actually matters right now */}
      <AiBrief asset={asset} />

      {/* Category chips — dynamic: only categories actually present in the
          current feed, "הכל" first, each with a live count. The whole row is
          hidden when there's nothing to choose between (feed still loading, or
          only "הכל" would show). */}
      {/* Category filter — a professional dropdown (like the rest of the app)
          instead of a scrolling chip row. Only categories present in the
          current feed are listed, each with its live count. */}
      {!loading && !error && (
        <div className="flex items-center justify-between gap-3 mb-4">
          <div className="flex items-center gap-2 min-w-0">
            <Newspaper className="w-4 h-4 text-text-muted shrink-0" />
            <span className="text-sm font-bold text-text-primary whitespace-nowrap">כל הכתבות</span>
            <span className="text-xs text-text-muted truncate"><span className="num-mono">{filtered.length}</span><span className="hidden sm:inline"> ב-24 השעות האחרונות</span></span>
          </div>
          {visibleTopics.length > 1 && (
          <div className="flex items-center gap-2 shrink-0">
          <Filter className="w-3.5 h-3.5 text-text-muted flex-shrink-0" />
          <div className="w-40">
            <SelectDropdown
              compact
              value={topic}
              onChange={(v) => setTopic(v || 'all')}
              options={visibleTopics.map((t) => ({
                value: t.key,
                label: t.re ? `${t.label} · ${t.count}` : t.label,
              }))}
              placeholder="כל הקטגוריות"
            />
          </div>
          </div>
          )}
        </div>
      )}

      {/* Loading State */}
      {loading && (
        <div className="space-y-4">
          {[...Array(5)].map((_, i) => (
            <div key={i} className="bg-bg-secondary border border-border-primary rounded-xl p-4 animate-pulse">
              <div className="flex gap-4">
                <div className="w-24 h-24 bg-bg-tertiary rounded-lg flex-shrink-0" />
                <div className="flex-1 space-y-3">
                  <div className="h-4 bg-bg-tertiary rounded w-3/4" />
                  <div className="h-3 bg-bg-tertiary rounded w-full" />
                  <div className="h-3 bg-bg-tertiary rounded w-1/2" />
                </div>
              </div>
            </div>
          ))}
        </div>
      )}

      {/* Error State */}
      {error && !loading && (
        <div className="bg-bg-secondary border border-border-primary rounded-xl p-8 text-center">
          <p className="text-text-muted mb-4">{error}</p>
          <button
            onClick={() => fetchNews()}
            className="px-4 py-2 bg-accent-primary text-white rounded-lg hover:bg-accent-primary/90 transition-colors"
          >
            {'\u05E0\u05E1\u05D4 \u05E9\u05D5\u05D1'}
          </button>
        </div>
      )}

      {/* Articles */}
      {!loading && !error && (
        <AnimatePresence mode="popLayout">
          <div className="space-y-4">
            {groups.map((group, gi) => (
              <div key={`${group.label}-${gi}`}>
                {/* Day header */}
                <div className="flex items-center gap-3 mb-3 mt-2">
                  <h3 className="text-sm font-bold text-text-primary">{group.label}</h3>
                  <span className="text-[11px] text-text-muted">{group.items.length} כתבות</span>
                  <div className="flex-1 h-px bg-border-primary" />
                </div>
                <div className="space-y-2.5">
                  {group.items.map((article, i) => (
                    <m.a
                      key={`${article.link}-${i}`}
                      href={article.link}
                      target="_blank"
                      rel="noopener noreferrer"
                      initial={{ opacity: 0, y: 15 }}
                      animate={{ opacity: 1, y: 0 }}
                      exit={{ opacity: 0, y: -10 }}
                      transition={{ duration: 0.3, delay: i < 10 ? i * 0.05 : 0 }}
                      className="block bg-bg-secondary border border-border-primary rounded-2xl p-3.5 md:p-4 hover:border-border-hover hover:bg-bg-tertiary/40 transition-colors group"
                    >
                      <div className="flex gap-3.5 md:gap-4">
                        {article.thumbnail && (
                          <div className="w-20 h-20 md:w-28 md:h-[5.25rem] flex-shrink-0 rounded-xl overflow-hidden bg-bg-tertiary">
                            <img
                              src={article.thumbnail}
                              alt=""
                              className="w-full h-full object-cover"
                              onError={(e) => { e.target.style.display = 'none'; }}
                              loading="lazy"
                            />
                          </div>
                        )}
                        <div className="flex-1 min-w-0">
                          <h3 className="text-sm md:text-[15px] font-bold text-text-primary mb-1 line-clamp-2 leading-snug group-hover:text-accent-hover transition-colors" title={safeHebrew(heMap[article.link]?.title) ? decodeHtmlEntities(article.title) : undefined} style={bidiText}>
                            {decodeHtmlEntities(safeHebrew(heMap[article.link]?.title) || article.title)}
                          </h3>
                          <p className="text-xs md:text-sm text-text-muted line-clamp-2 mb-2 hidden sm:block" style={bidiText}>
                            {decodeHtmlEntities(safeHebrew(heMap[article.link]?.desc) || article.description)}
                          </p>
                          <div className="flex items-center gap-2.5 text-[11px] text-text-muted">
                            <span className="px-1.5 py-px bg-bg-tertiary border border-border-primary rounded-md font-semibold text-text-secondary">
                              {article.sourceLabel}
                            </span>
                            {/* Up to two classes: a forex-desk story about yields is both. */}
                            {asset === 'all' && (article.assets || []).slice(0, 2).map((key) => (
                              <span key={key} data-testid="article-asset" className="px-1.5 py-px rounded-md bg-accent-primary/10 text-accent-hover font-medium">
                                {newsAssetLabel(key)}
                              </span>
                            ))}
                            <span className="flex items-center gap-1">
                              <Clock className="w-3 h-3" />
                              {timeAgo(article.pubDate)}
                            </span>
                            <ExternalLink className="w-3 h-3 opacity-0 group-hover:opacity-100 transition-opacity" />
                          </div>
                        </div>
                      </div>
                    </m.a>
                  ))}
                </div>
              </div>
            ))}
          </div>
        </AnimatePresence>
      )}

      {/* An empty feed now only means genuinely no data (covered by the
          loading/error states above): dynamic chips never leave a category
          empty, and the newest-N fallback keeps quiet times from going blank. */}
    </>
  );
}

// ─── Main Page ───
// Two views in the header's tab strip: the whole-market news feed and the
// economic calendar, kept in the URL (?tab=) like every other page. The asset
// filter lives in ?asset=. Old links (?tab=crypto, ?tab=stocks) open the feed
// filtered to that asset.
const NEWS_TABS = [
  { id: 'news', label: 'חדשות שוק' },
  { id: 'calendar', label: 'יומן כלכלי' },
];
export default function NewsPage() {
  const [params, setParams] = useSearchParams();
  const { tab, asset } = newsViewFromParams(params);
  const update = (mutate) => setParams((prev) => {
    const p = new URLSearchParams(prev);
    mutate(p);
    return p;
  }, { replace: true });
  const setTab = (next) => update((p) => {
    if (next === 'calendar') p.set('tab', 'calendar'); else p.delete('tab');
  });
  const setAsset = (next) => update((p) => {
    if (LEGACY_NEWS_TABS.has(p.get('tab'))) p.delete('tab');
    if (next === 'all') p.delete('asset'); else p.set('asset', next);
  });
  const isCalendar = tab === 'calendar';

  return (
    <div className="max-w-5xl mx-auto pb-24 lg:pb-6">
      <PageHeader
        icon={Newspaper}
        title="חדשות"
        subtitle={isCalendar ? 'אירועים כלכליים שמזיזים את השוק' : 'מניות, קריפטו, זהב, אג"ח ומט"ח: מה זז ולמה'}
        tabs={{ tabs: NEWS_TABS, value: tab, onChange: setTab, layoutKey: 'news-tab' }}
      />

      <AnimatePresence mode="wait">
        <m.div
          key={tab}
          initial={{ opacity: 0, y: 8 }}
          animate={{ opacity: 1, y: 0 }}
          exit={{ opacity: 0, y: -6 }}
          transition={{ duration: 0.2 }}
        >
          {isCalendar ? <EconomicCalendar /> : <NewsFeed asset={asset} onAssetChange={setAsset} />}
        </m.div>
      </AnimatePresence>
    </div>
  );
}
