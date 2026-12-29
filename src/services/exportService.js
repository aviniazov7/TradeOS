// Build a proper multi-sheet Excel workbook out of the user's Firestore data.
// The writer emits inline strings and numbers only — a note that starts with
// "=" cannot become a formula. SheetJS is not in the client graph.

import { getUserCollectionDocs, getUserProfile } from './firestoreService';
import { getUsdRates, loadUsdRates } from './fxService';
import { buildXlsx } from './xlsxSafe';
import { BUSINESS_CATEGORY_LABELS, BUSINESS_KIND_LABELS } from '../utils/businessLedger';
import { isInDollars, localDayKey } from '../utils/calculations';
import { MENTALITY_EMOTIONS } from '../utils/constants';
import { chosenRows, isDay, JOURNAL_LISTS, journalOf, journalsWith, localDate } from '../utils/exportChoice';
import { formatDate, formatDateTime, safeDate } from '../utils/formatters';
import {
  ADHERENCE_OPTIONS, BIAS_OPTIONS, entryDayKey, eveningFormFromEntry, labelOf, SLEEP_OPTIONS,
} from '../utils/mentalityJournalForm';
import { CONTEXT_LABELS, readContext } from '../utils/tradeContext';
import { makeRateOn, rateYears, tradesInDollars } from '../utils/tradeCurrency';
import {
  ASSET_CLASS_LABELS, tradeAssetClass, tradeUnits, exitsSummary, exportedCosts, grossPnl, signedR, statusLabel,
} from '../utils/tradeExport';

// Like the dates of the site. A day that was saved with no hour is written with no hour.
const fmtDate = (v, format = isDay(v) ? formatDate : formatDateTime) => {
  const d = v ? safeDate(localDate(v)) : null;
  return d ? format(d) : '';
};
const fmtDay = (v) => fmtDate(v, formatDate);
const fmtNum = (v, decimals = 2) => {
  const n = parseFloat(v);
  return Number.isFinite(n) ? Number(n.toFixed(decimals)) : '';
};
const fmtBool = (v) => (v === true ? 'כן' : v === false ? 'לא' : '');
const join = (v) => (Array.isArray(v) ? v.filter(Boolean).join(', ') : '');
const mood = (key) => MENTALITY_EMOTIONS.find((emotion) => emotion.key === key)?.label || key;

// The market context of a trade, for the trades and the backtests sheets.
const CONTEXT_COLUMNS = Object.entries(CONTEXT_LABELS)
  .map(([key, header]) => ({ header, get: (t) => readContext(t)[key] }));

// The money of a trade. Empty while the trade waits for the exchange rate of
// its day: its amounts are in yen or pounds until then.
const inDollars = (get) => (t) => (isInDollars(t) ? fmtNum(get(t)) : '');

/** The trades as the journal shows them. An old one is stored in the currency of its pair. */
async function tradesOfJournal(stored) {
  await Promise.all(rateYears(stored).map(loadUsdRates)).catch(() => { /* its money stays out of the file */ });
  return tradesInDollars(stored, makeRateOn(getUsdRates()));
}

// Map each collection → ordered list of { header, get } columns. Anything not
// in this list is dropped from the workbook (no Firestore ids, no internal
// flags) so the file stays readable.
const SHEETS = {
  trades: {
    title: 'עסקאות',
    columns: [
      { header: 'מטבע', get: (t) => t.pair || t.symbol },
      { header: 'סוג נכס', get: (t) => ASSET_CLASS_LABELS[tradeAssetClass(t)] },
      { header: 'כיוון', get: (t) => t.direction === 'long' ? 'Long' : t.direction === 'short' ? 'Short' : '' },
      { header: 'סטטוס', get: (t) => statusLabel(t) },
      { header: 'תוצאה', get: (t) => t.result === 'win' ? 'רווח' : t.result === 'loss' ? 'הפסד' : t.result === 'breakeven' ? 'אפס' : '' },
      { header: 'תאריך כניסה', get: (t) => fmtDate(t.entryDate) },
      { header: 'תאריך יציאה', get: (t) => fmtDate(t.exitDate) },
      { header: 'מחיר כניסה', get: (t) => fmtNum(t.entryPrice, 6) },
      { header: 'מחיר יציאה', get: (t) => fmtNum(t.exitPrice, 6) },
      { header: 'סטופ לוס', get: (t) => fmtNum(t.stopLoss, 6) },
      { header: 'סטופ מקורי', get: (t) => fmtNum(t.originalStopLoss, 6) },
      { header: 'טייק פרופיט', get: (t) => fmtNum(Array.isArray(t.tps) ? t.tps[0] : t.takeProfit, 6) },
      // Coins / shares / contracts — the unit is in the next column.
      { header: 'כמות', get: (t) => fmtNum(tradeUnits(t).qty, 6) },
      { header: 'יחידת כמות', get: (t) => tradeUnits(t).unit },
      { header: 'מינוף', get: (t) => fmtNum(t.leverage, 0) },
      { header: 'גודל פוזיציה ($)', get: inDollars((t) => t.positionSize) },
      { header: 'יציאות', get: (t) => exitsSummary(t) },
      { header: 'P&L ברוטו ($)', get: inDollars(grossPnl) },
      { header: 'עמלות', get: inDollars((t) => exportedCosts(t).commission) },
      { header: 'סוואפ', get: inDollars((t) => exportedCosts(t).swap) },
      { header: 'P&L נטו ($)', get: inDollars((t) => t.netPnl ?? t.pnl) },
      { header: 'אחוז P&L', get: (t) => fmtNum(t.pnlPercent) },
      // The field is rrRatio (t.rr never existed — the column exported empty
      // forever). Stored unsigned; the sign comes from the net P&L. This
      // sheet keeps that price ratio. The journal CSV writes the table's
      // net R (signedTradeR) instead.
      { header: 'R:R', get: (t) => (signedR(t) ? fmtNum(signedR(t)) : '') },
      { header: 'אסטרטגיה', get: (t) => t.strategy },
      { header: 'סשן', get: (t) => t.session },
      ...CONTEXT_COLUMNS,
      { header: 'טווח זמן', get: (t) => t.timeframe },
      { header: 'תגיות', get: (t) => join(t.tags) },
      { header: 'רגש לפני', get: (t) => t.emotionBefore },
      { header: 'רגש אחרי', get: (t) => t.emotionAfter },
      { header: 'הערות', get: (t) => t.notes },
      { header: 'יומן', get: (t, journal) => journal(t) },
      { header: 'מקור', get: (t) => t.source || 'ידני' },
    ],
  },

  journals: {
    title: 'יומנים',
    columns: [
      { header: 'שם היומן', get: (j) => j.name },
      { header: 'בורסה', get: (j) => j.exchange },
      { header: 'יתרה התחלתית', get: (j) => fmtNum(j.initialBalance) },
      // The journal document stores `currency` (see JournalContext.addJournal);
      // `baseCurrency` never existed, so this column exported empty.
      { header: 'מטבע בסיס', get: (j) => j.currency },
      { header: 'מועדף', get: (j) => fmtBool(j.starred) },
      { header: 'בארכיון', get: (j) => fmtBool(j.archived) },
      { header: 'נוצר', get: (j) => fmtDate(j.createdAt) },
      { header: 'עודכן', get: (j) => fmtDate(j.updatedAt) },
    ],
  },

  backtests: {
    title: 'בקטסטים',
    columns: [
      { header: 'מטבע', get: (b) => b.pair },
      { header: 'אסטרטגיה', get: (b) => b.strategy },
      { header: 'כיוון', get: (b) => b.direction },
      { header: 'תאריך', get: (b) => fmtDate(b.date || b.createdAt) },
      { header: 'תוצאה', get: (b) => b.result === 'win' ? 'רווח' : b.result === 'loss' ? 'הפסד' : b.result },
      { header: 'מחיר כניסה', get: (b) => fmtNum(b.entryPrice, 6) },
      { header: 'סטופ', get: (b) => fmtNum(b.stopLoss, 6) },
      { header: 'יעד', get: (b) => fmtNum(b.takeProfit, 6) },
      { header: 'מחיר יציאה', get: (b) => fmtNum(b.exitPrice, 6) },
      { header: 'יציאות', get: (b) => exitsSummary(b) },
      { header: 'תוצאת R', get: (b) => fmtNum(b.rResult) },
      { header: 'סשן', get: (b) => b.session },
      ...CONTEXT_COLUMNS,
      { header: 'טווח זמן', get: (b) => b.timeframe },
      { header: 'הערות', get: (b) => b.notes },
      { header: 'יומן', get: (b, journal) => journal(b) },
    ],
  },

  dca: {
    title: 'תוכניות DCA',
    columns: [
      { header: 'מטבע', get: (d) => d.coin },
      { header: 'תדירות', get: (d) => d.frequency },
      { header: 'סטטוס', get: (d) => d.status === 'active' ? 'פעיל' : d.status === 'paused' ? 'מושהה' : 'הסתיים' },
      { header: 'סכום כניסה', get: (d) => fmtNum(d.entryAmount) },
      { header: 'סה"כ הושקע', get: (d) => fmtNum(d.totalInvested) },
      { header: 'סה"כ כניסות', get: (d) => (d.entries || []).length },
      { header: 'נוצר', get: (d) => fmtDate(d.createdAt) },
    ],
  },

  tradingPlans: {
    title: 'תוכניות מסחר',
    columns: [
      { header: 'כותרת', get: (p) => p.title || p.name },
      { header: 'מטבע', get: (p) => p.pair },
      { header: 'כיוון', get: (p) => p.direction },
      { header: 'מחיר כניסה', get: (p) => fmtNum(p.entryPrice, 6) },
      { header: 'סטופ', get: (p) => fmtNum(p.stopLoss, 6) },
      { header: 'טייק', get: (p) => fmtNum(p.takeProfit, 6) },
      { header: 'פעיל', get: (p) => fmtBool(p.isActive) },
      { header: 'תיאור', get: (p) => p.description || p.notes },
      { header: 'נוצר', get: (p) => fmtDate(p.createdAt) },
    ],
  },

  notes: {
    title: 'הערות',
    columns: [
      { header: 'כותרת', get: (n) => n.title },
      { header: 'תוכן', get: (n) => n.content || n.body },
      { header: 'תגיות', get: (n) => join(n.tags) },
      { header: 'נוצר', get: (n) => fmtDate(n.createdAt) },
    ],
  },

  strategies: {
    title: 'אסטרטגיות',
    columns: [
      { header: 'שם', get: (s) => s.name },
      { header: 'תיאור', get: (s) => s.description },
      { header: 'נוצר', get: (s) => fmtDate(s.createdAt) },
    ],
  },

  morningJournals: {
    title: 'יומן בוקר',
    columns: [
      { header: 'תאריך', get: (m) => fmtDay(entryDayKey(m)) },
      { header: 'מצב רגשי', get: (m) => mood(m.emotion) },
      { header: 'מוכנות (1-10)', get: (m) => m.readinessLevel },
      { header: 'שינה', get: (m) => labelOf(SLEEP_OPTIONS, m.sleepQuality) },
      { header: 'הטיית שוק', get: (m) => labelOf(BIAS_OPTIONS, m.marketBias) },
      { header: 'מה אני סוחר היום', get: (m) => m.focusToday },
      { header: 'רמות מפתח', get: (m) => m.keyLevels },
      { header: 'יעדים להיום', get: (m) => m.dailyGoals },
      { header: 'כללים', get: (m) => join(m.rulesChecked) },
      { header: 'הכוונה שלי להיום', get: (m) => m.mainGoal },
      { header: 'תזכורת לעצמי', get: (m) => m.motivation },
      { header: 'מה אני מעריך', get: (m) => join(m.thingsIAppreciate) },
    ],
  },

  eveningJournals: {
    title: 'יומן ערב',
    // An old entry has other fields, so it is read the way its page reads it.
    read: (entry) => ({ ...eveningFormFromEntry(entry), day: entryDayKey(entry) }),
    columns: [
      { header: 'תאריך', get: (e) => fmtDay(e.day) },
      { header: 'דירוג היום (1-10)', get: (e) => e.dayRating },
      { header: 'רגש', get: (e) => join(e.emotionsAfter.map(mood)) },
      { header: 'עמידה בתוכנית', get: (e) => labelOf(ADHERENCE_OPTIONS, e.planAdherence) },
      { header: 'הערה על התוכנית', get: (e) => e.planNote },
      { header: 'מה עבד', get: (e) => e.whatWentWell },
      { header: 'מה לשפר', get: (e) => e.whatDidntGoWell },
      { header: 'הלקח שלי למחר', get: (e) => e.lessonsLearned },
      { header: 'אסיר תודה על', get: (e) => e.gratitude },
    ],
  },

  notebookEntries: {
    title: 'מחברת',
    columns: [
      { header: 'תאריך', get: (n) => fmtDay(n.date || n.updatedAt) },
      { header: 'כותרת', get: (n) => n.title },
      { header: 'תוכן', get: (n) => n.body },
      { header: 'תגיות', get: (n) => join(n.tags) },
      { header: 'יומן', get: (n) => n.journalName },
    ],
  },

  businessEntries: {
    title: 'הכנסות והוצאות',
    columns: [
      { header: 'תאריך', get: (b) => fmtDay(b.date) },
      { header: 'סוג', get: (b) => BUSINESS_KIND_LABELS[b.kind] },
      { header: 'קטגוריה', get: (b) => BUSINESS_CATEGORY_LABELS[b.category] },
      { header: 'סכום', get: (b) => fmtNum(b.amount) },
      { header: 'מטבע', get: (b) => b.currency },
      { header: 'הערה', get: (b) => b.note },
    ],
  },
};

const ACCOUNT = 'account';

/** What the file can hold, in its order. The account is the name, the email and the plan. */
export const EXPORT_KINDS = [
  ...Object.entries(SHEETS).map(([id, { title }]) => ({ id, title })),
  { id: ACCOUNT, title: 'פרטי החשבון' },
];

function sheetRows(objects, { columns, read = (doc) => doc }, journal) {
  return [
    columns.map((col) => col.header),
    ...objects.map(read).map((doc) => columns.map((col) => col.get(doc, journal) ?? '')),
  ];
}

/** All the data of the user that can go into the file. `failed` has the kinds that did not load. */
export async function loadExportData(user) {
  const data = {};
  const failed = [];
  await Promise.all(Object.keys(SHEETS).map(async (kind) => {
    try {
      // The journals of the backtests have no sheet of their own.
      const list = SHEETS[JOURNAL_LISTS[kind]] ? null : JOURNAL_LISTS[kind];
      const [stored, journals] = await Promise.all([kind, list].map((name) => name && getUserCollectionDocs(user.uid, name)));
      if (list) data[list] = journals;
      data[kind] = kind === 'trades' ? await tradesOfJournal(stored) : stored;
    } catch (err) {
      console.error(`Export: ${kind} did not load`, err);
      failed.push(kind);
    }
  }));
  return { data, failed };
}

async function accountSheet(user) {
  const profile = await getUserProfile(user.uid).catch(() => null);
  return {
    name: 'סיכום',
    rows: [
      ['שדה', 'ערך'],
      ['שם המשתמש', user.displayName || profile?.data?.displayName || ''],
      ['אימייל', user.email || ''],
      ['תאריך הצטרפות', fmtDate(user.metadata?.creationTime)],
      ['תאריך הייצוא', fmtDate(new Date())],
      ['מסלול', profile?.data?.plan === 'premium' ? 'Premium' : 'חינמי'],
    ],
  };
}

/**
 * Makes the file and downloads it.
 * @param data from loadExportData
 * @param kinds ids of EXPORT_KINDS
 * @param journals, year see chosenRows
 */
export async function exportToExcel(user, { data, kinds, journals, year }) {
  const sheets = kinds.includes(ACCOUNT) ? [await accountSheet(user)] : [];
  let total = 0;
  for (const [kind, def] of Object.entries(SHEETS)) {
    const docs = kinds.includes(kind) ? chosenRows(data, kind, { journals, year }) : [];
    if (!docs.length) continue;
    const names = new Map(journalsWith(data, kind).map(({ id, name }) => [id, name]));
    sheets.push({ name: def.title, rows: sheetRows(docs, def, (row) => names.get(journalOf(data, kind, row))) });
    total += docs.length;
  }

  const filename = `TradeOS-Export-${localDayKey(new Date())}.xlsx`;
  const bytes = buildXlsx(sheets);
  const blob = new Blob([bytes], { type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  a.remove();
  URL.revokeObjectURL(url);
  return { filename, total };
}
