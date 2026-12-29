import { useEffect, useState } from 'react';
import { RefreshCw, Unplug, ShieldCheck, Clock, AlertTriangle } from 'lucide-react';
import toast from 'react-hot-toast';
import {
  IBKR_RECONNECT_CODES, connectIbkrFlex, disconnectIbkrFlex, getIbkrFlexStatus, syncIbkrFlexStatement,
  validFlexQueryId as validQueryId, validFlexToken as validToken,
} from '../../services/ibkrService';
import { buildIbkrImportTrades, describeIbkrSkipped, parseIbkrFlex } from '../../utils/ibkrFlex';
import { formatDateTime } from '../../utils/formatters';
import ConfirmDialog from '../shared/ConfirmDialog';
import { AvailableTile, ExLogo } from './ExchangeTiles';
import { countText } from '../../utils/hebrewCount';

// Interactive Brokers by Flex Web Service: the user pastes a Flex token and
// a Flex Query id once; "סנכרן" downloads the report through the Worker and
// imports new round trips with the same code as the file import, so trades
// already in the journal (same importKey) are skipped.

const IBKR_RED = '#D81222';
const IBKR_ID = 'interactivebrokers';
// Same shape as an exchange in exchangeConfig, for the shared tile.
const IBKR_TILE = { id: IBKR_ID, name: 'Interactive Brokers', tagline: 'Stocks & Futures · Flex Query', accent: IBKR_RED, canSync: true };
const lastSyncKey = (uid) => `tradeos_ibkr_sync_${uid || 'anon'}`;

function readLastSync(uid) {
  try {
    const n = Number(localStorage.getItem(lastSyncKey(uid)));
    return Number.isFinite(n) && n > 0 ? n : null;
  } catch {
    return null;
  }
}

function writeLastSync(uid, at) {
  try {
    localStorage.setItem(lastSyncKey(uid), String(at));
  } catch {
    // Storage blocked: the time shows for this visit only.
  }
}

// Hebrew between the English menu names keeps each line readable in RTL.
// \u200f after "ב-"/"ה-" keeps the prefix attached to the English word.
const STEPS = [
  'ב-\u200fClient Portal פותחים את Performance & Reports, ואז את Flex Queries.',
  'יוצרים Activity Flex Query חדש. בקטע Trades בוחרים Executions ומסמנים את כל השדות.',
  'פורמט XML, תקופה Last 365 Calendar Days. שומרים ומעתיקים את ה-\u200fQuery ID.',
  'באותו עמוד פותחים את Flex Web Service Configuration, מפעילים ולוחצים Generate New Token. בלי הגבלת IP. מעתיקים את ה-\u200fToken.',
];

const PROBLEM_TEXT = {
  token_invalid: 'ה-Token לא תקין',
  token_expired: 'תוקף ה-Token פג',
  query_invalid: 'ה-Query ID לא נמצא',
  ip_restricted: 'ל-Token יש הגבלת IP',
};

export default function IbkrFlexCard({ uid, journalId, existingTrades = [], onImportBulk }) {
  const [status, setStatus] = useState({ loading: true, connected: false, queryId: null });
  // Connect form; null while closed. The token is dropped as soon as it is sent.
  const [form, setForm] = useState(null);
  const [busy, setBusy] = useState(null); // 'connect' | 'sync' | 'disconnect'
  const [problem, setProblem] = useState(null);
  const [confirmOff, setConfirmOff] = useState(false);
  const [lastSync, setLastSync] = useState(() => readLastSync(uid));

  useEffect(() => {
    let alive = true;
    getIbkrFlexStatus()
      .then((s) => { if (alive) setStatus({ loading: false, connected: !!s.connected, queryId: s.queryId || null }); })
      .catch(() => { if (alive) setStatus((s) => ({ ...s, loading: false })); });
    return () => { alive = false; };
  }, []);

  const runSync = async () => {
    if (!journalId) {
      toast.error('בחר יומן לפני הסנכרון');
      return;
    }
    setBusy('sync');
    try {
      const statement = await syncIbkrFlexStatement();
      const { executions } = parseIbkrFlex(statement);
      const at = Date.now();
      writeLastSync(uid, at);
      setLastSync(at);
      setProblem(null);
      if (!executions.length) {
        toast('הדוח לא כולל ביצועים. ודא שב-Flex Query מסומן הקטע Trades עם Executions.', { icon: 'ℹ️', duration: 7000 });
        return;
      }
      const { trades, counts } = buildIbkrImportTrades(executions, { existingTrades });
      const skipped = describeIbkrSkipped(counts);
      if (!trades.length) {
        toast(skipped ? `אין עסקאות חדשות · דולגו: ${skipped}` : 'אין עסקאות חדשות', { icon: 'ℹ️', duration: 6000 });
        return;
      }
      const imported = (await onImportBulk(trades)) ?? trades.length;
      toast.success(skipped ? `${countText(imported, 'עסקה אחת יובאה', 'עסקאות יובאו')} מ-IBKR · דולגו: ${skipped}` : `${countText(imported, 'עסקה אחת יובאה', 'עסקאות יובאו')} מ-IBKR`,
        { duration: skipped ? 6000 : 4000 });
    } catch (err) {
      if (IBKR_RECONNECT_CODES.has(err?.code)) setProblem(err.code);
      if (err?.code === 'not_connected') setStatus({ loading: false, connected: false, queryId: null });
      toast.error(err?.message || 'הסנכרון נכשל');
    } finally {
      setBusy(null);
    }
  };

  const token = (form?.token || '').trim();
  const queryId = (form?.queryId || '').trim();
  const canConnect = validToken(token) && validQueryId(queryId) && !busy;

  const connect = async () => {
    if (!canConnect) return;
    setBusy('connect');
    let ok = false;
    try {
      const res = await connectIbkrFlex({ token, queryId });
      setForm(null);
      setStatus({ loading: false, connected: true, queryId: res.queryId || queryId });
      setProblem(null);
      toast.success('Interactive Brokers חובר ✓');
      ok = true;
    } catch (err) {
      toast.error(err?.message || 'החיבור נכשל');
    } finally {
      setBusy(null);
    }
    // Pull the trades right away, like a new exchange connection.
    if (ok) await runSync();
  };

  const disconnect = async () => {
    setBusy('disconnect');
    try {
      await disconnectIbkrFlex();
      setStatus({ loading: false, connected: false, queryId: null });
      setProblem(null);
      toast.success('Interactive Brokers נותק');
    } catch {
      toast.error('שגיאה בניתוק');
    } finally {
      setBusy(null);
    }
  };

  const header = (
    <div className="flex items-center gap-3">
      <ExLogo id={IBKR_ID} size={40} accent={IBKR_RED} />
      <div className="min-w-0">
        <p className="font-semibold text-text-primary" dir="ltr">Interactive Brokers</p>
        <p className="text-[11px] text-text-muted">סנכרון דרך Flex Query</p>
      </div>
      {status.connected && !problem && (
        <span className="ms-auto inline-flex items-center gap-1 text-[11px] text-profit"><ShieldCheck className="w-3.5 h-3.5" />מחובר</span>
      )}
    </div>
  );

  const idle = !status.loading && !status.connected && !form;
  if (idle) {
    return (
      <div data-testid="ibkr-card">
        <AvailableTile exchange={IBKR_TILE} index={0} testId="ibkr-connect"
          onConnect={() => setForm({ token: '', queryId: '' })} />
      </div>
    );
  }

  return (
    <div className="rounded-2xl border border-border-primary bg-bg-secondary p-5 flex flex-col gap-4" data-testid="ibkr-card">
      {header}

      {status.loading ? (
        <p className="text-xs text-text-muted">בודק חיבור…</p>
      ) : status.connected && !form ? (
        <>
          <div className="text-xs text-text-secondary space-y-1">
            <p><span dir="ltr">Query ID: <span className="tabular-nums">{status.queryId}</span></span></p>
            <p className="flex items-center gap-1 text-text-muted">
              <Clock className="w-3.5 h-3.5" />
              {lastSync ? `סונכרן לאחרונה: ${formatDateTime(new Date(lastSync))}` : 'עוד לא סונכרן'}
            </p>
          </div>
          {problem && (
            <div className="flex items-start gap-2 rounded-lg border border-loss/30 bg-loss/10 px-3 py-2 text-xs text-loss" role="alert" data-testid="ibkr-problem">
              <AlertTriangle className="w-4 h-4 shrink-0" />
              <span>{PROBLEM_TEXT[problem] || 'צריך לחבר מחדש'}. לחץ "חבר מחדש" והדבק Token ו-Query ID.</span>
            </div>
          )}
          <p className="text-[11px] text-text-muted">דוח Activity מתעדכן פעם ביום, אחרי סגירת המסחר. עסקה של היום תגיע בסנכרון של מחר.</p>
          <div className="flex flex-wrap gap-2">
            <button type="button" onClick={runSync} disabled={!!busy}
              className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg bg-accent-muted text-white text-sm font-medium disabled:opacity-50 cursor-pointer">
              <RefreshCw className={`w-4 h-4 ${busy === 'sync' ? 'animate-spin' : ''}`} />
              {busy === 'sync' ? 'מסנכרן…' : 'סנכרן'}
            </button>
            <button type="button" onClick={() => setForm({ token: '', queryId: status.queryId || '' })} disabled={!!busy}
              className="px-3 py-2 rounded-lg border border-border-primary text-sm text-text-secondary hover:text-text-primary disabled:opacity-50 cursor-pointer">
              חבר מחדש
            </button>
            <button type="button" onClick={() => setConfirmOff(true)} disabled={!!busy}
              className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg text-sm text-text-muted hover:text-loss disabled:opacity-50 cursor-pointer ms-auto">
              <Unplug className="w-4 h-4" />נתק
            </button>
          </div>
        </>
      ) : form ? (
        <form className="space-y-3" onSubmit={(e) => { e.preventDefault(); connect(); }} data-testid="ibkr-form">
          <p className="text-xs text-text-secondary">מחברים פעם אחת עם Flex Token לקריאה בלבד, ומסנכרנים עסקאות במניות ובחוזים עתידיים בלחיצה.</p>
          <ol className="text-xs text-text-secondary space-y-1.5 list-decimal pr-4">
            {STEPS.map((s) => <li key={s}>{s}</li>)}
          </ol>
          <p className="flex items-start gap-1.5 text-[11px] text-profit">
            <ShieldCheck className="w-3.5 h-3.5 shrink-0 mt-px" />
            ה-Token מאפשר רק להוריד דוחות. אי אפשר לסחור או להעביר כסף דרכו. הוא נשמר מוצפן בשרת.
          </p>
          <label className="block">
            <span className="block text-[11px] text-text-muted mb-1">Flex Token</span>
            <input type="password" autoComplete="off" spellCheck={false} dir="ltr" value={form.token}
              onChange={(e) => setForm((f) => ({ ...f, token: e.target.value }))}
              className="w-full rounded-lg border border-border-primary bg-bg-primary px-3 py-2 text-sm text-text-primary"
              aria-invalid={token.length > 0 && !validToken(token)} name="ibkr-token" />
            {token.length > 0 && !validToken(token) && <span className="block text-xs text-loss mt-1">Token הוא רצף של אותיות וספרות, בלי רווחים.</span>}
          </label>
          <label className="block">
            <span className="block text-[11px] text-text-muted mb-1">Query ID</span>
            <input inputMode="numeric" autoComplete="off" dir="ltr" value={form.queryId}
              onChange={(e) => setForm((f) => ({ ...f, queryId: e.target.value }))}
              className="w-full rounded-lg border border-border-primary bg-bg-primary px-3 py-2 text-sm text-text-primary tabular-nums"
              aria-invalid={queryId.length > 0 && !validQueryId(queryId)} name="ibkr-query" />
            {queryId.length > 0 && !validQueryId(queryId) && <span className="block text-xs text-loss mt-1">Query ID הוא מספר.</span>}
          </label>
          <div className="flex flex-wrap items-center gap-2">
            <button type="submit" disabled={!canConnect}
              className="px-4 py-2 rounded-lg bg-accent-muted text-white text-sm font-medium disabled:opacity-50 cursor-pointer">
              {busy === 'connect' ? 'מתחבר…' : 'חבר'}
            </button>
            <button type="button" onClick={() => setForm(null)} disabled={busy === 'connect'}
              className="px-3 py-2 rounded-lg text-sm text-text-muted hover:text-text-primary cursor-pointer">
              ביטול
            </button>
          </div>
        </form>
      ) : null}

      <ConfirmDialog
        isOpen={confirmOff}
        onClose={() => setConfirmOff(false)}
        onConfirm={() => { setConfirmOff(false); disconnect(); }}
        title="לנתק את Interactive Brokers?"
        message="ה-Token יימחק מהשרת. עסקאות שכבר יובאו נשארות ביומן."
        confirmText="נתק"
      />
    </div>
  );
}
