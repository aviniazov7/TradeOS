import { useEffect, useState } from 'react';
import { AlertTriangle, Plus, Unplug } from 'lucide-react';
import toast from 'react-hot-toast';
import { disconnectMt5, moveMt5, subscribeToMt5 } from '../../services/mt5Service';
import { MT5_CONNECTION_LIMIT, mt5Account, mt5Problem, mt5State } from '../../utils/mt5Connection';
import { formatRelativeTime } from '../../utils/formatters';
import { useNow } from '../terminal/terminalHooks';
import ConfirmDialog from '../shared/ConfirmDialog';
import Modal from '../shared/Modal';
import SelectDropdown from '../shared/SelectDropdown';
import Skeleton from '../shared/Skeleton';
import { AvailableTile, ExLogo } from './ExchangeTiles';
import Mt5SetupDialog from './Mt5SetupDialog';

// MetaTrader 5: closed trades come in by themselves, through a small program
// the user installs in their own MetaTrader (Mt5SetupDialog). One card for
// each connected trading account.

const BLUE = '#1d4ed8';
const MT5_ID = 'metatrader5';
const TILE = { id: MT5_ID, name: 'MetaTrader 5', tagline: 'Forex, Gold & Indices', accent: BLUE, canSync: true };

const STATES = {
  connected: { label: 'מחובר', tone: 'text-profit', dot: 'bg-profit' },
  away: { label: 'MetaTrader סגור', tone: 'text-text-muted', dot: 'bg-text-muted' },
  waiting: { label: 'מחכה להתקנה', tone: 'text-breakeven', dot: 'bg-breakeven' },
  problem: { label: 'דורש טיפול', tone: 'text-loss', dot: 'bg-loss' },
};

const secondary = 'h-9 px-3 rounded-lg border border-border-primary text-sm text-text-secondary hover:text-text-primary cursor-pointer';
const primary = 'h-9 px-4 rounded-lg bg-accent-muted hover:bg-accent-primary text-white text-sm font-semibold cursor-pointer disabled:opacity-50';

function ConnectionCard({ row, journalName, now, onSteps, onMove, onAnother, onLeave }) {
  const state = mt5State(row, now);
  const { label, tone, dot } = STATES[state];
  const { broker, digits, demo } = mt5Account(row);
  const problem = mt5Problem(row);
  const currency = row.account?.currency || '';
  return (
    <div className="rounded-2xl border border-border-primary bg-bg-secondary p-5 flex flex-col gap-4" data-testid="mt5-card" data-state={state}>
      <div className="flex items-center gap-3">
        <ExLogo id={MT5_ID} size={40} accent={BLUE} />
        <div className="min-w-0 flex-1">
          <p className="font-semibold text-text-primary">MetaTrader 5</p>
          {broker && (
            <p className="text-[11px] text-text-muted truncate">
              <bdi>{broker}</bdi>{digits && <> · <bdi>{digits}</bdi></>}{demo && ' · דמו'}
            </p>
          )}
        </div>
        <span className={`shrink-0 inline-flex items-center gap-1.5 text-[11px] font-semibold ${tone}`}>
          <span className={`w-1.5 h-1.5 rounded-full ${dot}`} aria-hidden="true" />{label}
        </span>
      </div>

      {problem && (
        <p className={`flex items-start gap-2 rounded-lg border px-3 py-2 text-xs leading-5 ${
          state === 'problem' ? 'border-loss/30 bg-loss/10 text-loss' : 'border-breakeven/30 bg-breakeven/10 text-text-primary'
        }`} role="alert">
          <AlertTriangle className="w-4 h-4 mt-0.5 shrink-0" />{problem}
        </p>
      )}

      <div className="space-y-1 text-xs leading-5 text-text-secondary">
        {state === 'waiting' && <p>התוכנה עוד לא הופעלה ב-MetaTrader. ממשיכים מהשלבים.</p>}
        {state === 'away' && <p>עסקאות שנסגרו ייכנסו כשתפתח את MetaTrader במחשב.</p>}
        {journalName && <p>יומן: <bdi className="text-text-primary">{journalName}</bdi></p>}
        {state !== 'waiting' && (
          <p>
            נכנסו לבד: <span className="text-text-primary">{row.added === 1 ? 'עסקה אחת' : `${Number(row.added) || 0} עסקאות`}</span>
            {row.lastTradeAt && <span className="text-text-muted"> · האחרונה {formatRelativeTime(row.lastTradeAt)}</span>}
          </p>
        )}
        {state === 'away' && <p className="text-text-muted">פעיל לאחרונה {formatRelativeTime(row.lastSeenAt)}</p>}
        {row.skipped > 0 && <p className="text-text-muted">לא נוספו: {row.skipped}. חסרים עליהן נתוני פתיחה אצל הברוקר.</p>}
        {currency && currency !== 'USD' && (
          <p className="text-text-muted">החשבון ב-<bdi>{currency}</bdi>. הסכומים נשמרים במטבע הזה, בלי המרה לדולר.</p>
        )}
      </div>

      <div className="flex flex-wrap items-center gap-2 mt-auto">
        {row.problem === 'journal' && <button type="button" onClick={onMove} className={primary}>בחירת יומן</button>}
        {row.problem === 'account' && <button type="button" onClick={onAnother} className={primary}>חיבור נוסף</button>}
        <button type="button" onClick={onSteps} className={state === 'waiting' ? primary : secondary}>שלבי ההתקנה</button>
        {row.problem !== 'journal' && <button type="button" onClick={onMove} className={secondary}>יומן אחר</button>}
        <button type="button" onClick={onLeave}
          className="ms-auto inline-flex items-center gap-1.5 h-9 px-2 rounded-lg text-sm text-text-muted hover:text-loss cursor-pointer">
          <Unplug className="w-4 h-4" />נתק
        </button>
      </div>
    </div>
  );
}

function MoveDialog({ row, journals, onClose }) {
  const [journalId, setJournalId] = useState(row.journalId);
  const [busy, setBusy] = useState(false);
  const known = journals.some((j) => j.id === journalId);
  const save = async () => {
    setBusy(true);
    try {
      await moveMt5(row.id, journalId);
      toast.success('היומן עודכן');
      onClose();
    } catch (err) {
      toast.error(err.message);
      setBusy(false);
    }
  };
  return (
    <Modal isOpen onClose={onClose} title="לאיזה יומן ייכנסו העסקאות?" maxWidth="max-w-sm">
      <div className="space-y-4">
        <SelectDropdown value={known ? journalId : ''} onChange={setJournalId} ariaLabel="יומן"
          options={journals.map((j) => ({ value: j.id, label: j.name }))} placeholder="בחר יומן" />
        <p className="text-xs text-text-muted">עסקאות שכבר נכנסו נשארות איפה שהן.</p>
        <button type="button" onClick={save} className={`${primary} w-full h-10`}
          disabled={busy || !known || (journalId === row.journalId && row.problem !== 'journal')}>
          {busy ? 'שומר…' : 'שמירה'}
        </button>
      </div>
    </Modal>
  );
}

export default function Mt5Card({ uid, journals = [], journalId, journalHasTrades = false }) {
  const now = useNow(60_000);
  const [rows, setRows] = useState(null);
  // Keys the server gave in this visit. It shows each one once.
  const [keys, setKeys] = useState({});
  // The setup window: which connection it is about ('' = a new one). `visit`
  // starts it clean each time and lets it fade out with what it showed.
  const [setup, setSetup] = useState({ open: false, id: '', visit: 0 });
  const [movingId, setMovingId] = useState('');
  const [leavingId, setLeavingId] = useState('');

  useEffect(() => {
    if (!uid) return undefined;
    return subscribeToMt5(uid, setRows, () => {
      setRows((known) => known || []);
      toast.error('לא הצלחנו לטעון את החיבור ל-MetaTrader');
    });
  }, [uid]);

  // A stock journal shows shares; what MetaTrader sends is sized in lots.
  const choices = journals.filter((j) => j.assetClass !== 'stocks');
  const openSetup = (id = '') => setSetup((s) => ({ open: true, id, visit: s.visit + 1 }));

  const leave = async () => {
    try {
      await disconnectMt5(leavingId);
      toast.success('MetaTrader 5 נותק');
    } catch (err) {
      toast.error(err.message);
    }
  };

  const moving = (rows || []).find((row) => row.id === movingId);
  return (
    <>
      {rows === null && <Skeleton variant="card" className="h-[74px]" />}
      {rows?.length === 0 && <AvailableTile exchange={TILE} index={0} testId="mt5-connect" onConnect={() => openSetup()} />}
      {rows?.map((row) => (
        <ConnectionCard key={row.id} row={row} now={now} journalName={journals.find((j) => j.id === row.journalId)?.name || ''}
          onSteps={() => openSetup(row.id)} onAnother={() => openSetup()} onMove={() => setMovingId(row.id)} onLeave={() => setLeavingId(row.id)} />
      ))}
      {rows?.length > 0 && rows.length < MT5_CONNECTION_LIMIT && (
        <button type="button" onClick={() => openSetup()} data-testid="mt5-another"
          className="self-start min-h-[74px] rounded-2xl border border-dashed border-border-primary inline-flex items-center justify-center gap-1.5 text-sm text-text-muted hover:text-text-primary hover:border-border-hover cursor-pointer">
          <Plus className="w-4 h-4" />חשבון MetaTrader נוסף
        </button>
      )}

      <Mt5SetupDialog key={setup.visit} isOpen={setup.open} onClose={() => setSetup((s) => ({ ...s, open: false }))}
        connectionId={setup.id} connection={rows?.find((row) => row.id === setup.id) || null} fileKey={keys[setup.id] || ''}
        onCreated={(id, key) => {
          setKeys((known) => ({ ...known, [id]: key }));
          setSetup((s) => ({ ...s, id }));
        }}
        journals={choices} journalId={choices.some((j) => j.id === journalId) ? journalId : ''} journalHasTrades={journalHasTrades} />
      {moving && <MoveDialog row={moving} journals={choices} onClose={() => setMovingId('')} />}
      <ConfirmDialog isOpen={!!leavingId} onClose={() => setLeavingId('')} onConfirm={leave}
        title="לנתק את MetaTrader 5?" confirmText="נתק"
        message="עסקאות חדשות יפסיקו להיכנס. מה שכבר נכנס נשאר ביומן." />
    </>
  );
}
