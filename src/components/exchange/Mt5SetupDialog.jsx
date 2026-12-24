import { Fragment, useEffect, useState } from 'react';
import { AlertTriangle, Check, ChevronRight, Copy, Download, Laptop, ShieldCheck } from 'lucide-react';
import toast from 'react-hot-toast';
import {
  MT5_ADDRESS, MT5_FILE, connectMt5, copyText, loadMt5Program, mt5Program, renewMt5File, saveMt5File,
} from '../../services/mt5Service';
import { mt5Account, mt5Problem, mt5Started, mt5State, onMac } from '../../utils/mt5Connection';
import { useMedia, useNow } from '../terminal/terminalHooks';
import ConfirmDialog from '../shared/ConfirmDialog';
import Modal from '../shared/Modal';
import SelectDropdown from '../shared/SelectDropdown';

const FROM_OPTIONS = [
  { value: 'now', label: 'רק חדשות' },
  { value: '30d', label: '30 ימים אחורה' },
  { value: '365d', label: 'שנה אחורה' },
];
const SYSTEMS = [{ value: 'windows', label: 'Windows' }, { value: 'mac', label: 'Mac' }];
// On a Mac a file dragged into MetaTrader's folder often does not arrive, so
// there the program is pasted into MetaTrader's own editor instead.
const FIRST_STEP = {
  windows: {
    Icon: Download,
    title: 'בחר יומן והורד את הקובץ',
    action: 'הורדת הקובץ',
    again: 'הורדת קובץ חדש',
    personal: 'הקובץ אישי. אל תשלח אותו לאף אחד.',
    resume: 'כבר הורדת את הקובץ? המשך לשלב 2. קובץ חדש מבטל את הקודם.',
    installed: 'התוכנה כבר מותקנת. קובץ חדש מבטל אותה.',
  },
  mac: {
    Icon: Copy,
    title: 'בחר יומן והעתק את הקוד',
    action: 'העתקת הקוד',
    again: 'העתקת קוד חדש',
    personal: 'הקוד אישי. אל תשלח אותו לאף אחד.',
    resume: 'כבר הדבקת את הקוד? המשך לשלב 4. קוד חדש מבטל את הקודם.',
    installed: 'התוכנה כבר מותקנת. קוד חדש מבטל אותה.',
  },
};

function Choice({ value, onChange, options, label, dir, className = '' }) {
  return (
    <div role="radiogroup" aria-label={label} dir={dir}
      className={`flex gap-0.5 p-0.5 rounded-xl bg-bg-tertiary border border-border-primary ${className}`}>
      {options.map((option) => {
        const on = value === option.value;
        return (
          <button key={option.value} type="button" role="radio" aria-checked={on} onClick={() => onChange(option.value)}
            className={`flex-1 h-9 px-2.5 rounded-[10px] text-xs font-semibold whitespace-nowrap transition-colors cursor-pointer ${
              on ? 'bg-accent-primary/15 text-accent-primary' : 'text-text-muted hover:text-text-primary'
            }`}>
            {option.label}
          </button>
        );
      })}
    </div>
  );
}

/** English menu names in the order they are clicked, exactly as MetaTrader writes them. */
function Path({ items }) {
  return (
    <span dir="ltr" className="inline-flex flex-wrap items-center gap-1 align-middle">
      {items.map((item, i) => (
        <Fragment key={item}>
          {i > 0 && <ChevronRight className="w-3 h-3 shrink-0 text-text-muted" aria-hidden="true" />}
          <b className="rounded-md border border-border-primary bg-bg-tertiary px-1.5 py-px text-xs font-medium text-text-primary">{item}</b>
        </Fragment>
      ))}
    </span>
  );
}

/** English words inside a Hebrew line, in their own order. */
const En = ({ children }) => <bdi dir="ltr" className="whitespace-nowrap text-text-primary">{children}</bdi>;

function Step({ n, title, done = false, last = false, children }) {
  return (
    <li className={`relative flex gap-3 ${last ? '' : 'pb-5'}`}>
      {!last && <span className="absolute top-9 bottom-1 start-[13.5px] w-px bg-border-primary" aria-hidden="true" />}
      <span className={`w-7 h-7 shrink-0 rounded-full grid place-items-center text-xs font-bold ${
        done ? 'bg-profit/15 text-profit' : 'bg-accent-primary/15 text-accent-primary'
      }`}>
        {done ? <Check className="w-4 h-4" aria-label="בוצע" /> : n}
      </span>
      <div className="min-w-0 flex-1 pt-1">
        <h3 className="text-sm font-semibold text-text-primary">{title}</h3>
        <div className="mt-1.5 space-y-2 text-[13px] leading-6 text-text-secondary text-pretty">{children}</div>
      </div>
    </li>
  );
}

function CopyAddress() {
  const [copied, setCopied] = useState(false);
  const copy = async () => {
    try {
      await copyText(MT5_ADDRESS);
      setCopied(true);
    } catch {
      toast.error('ההעתקה נכשלה. סמן את הכתובת והעתק ידנית.');
    }
  };
  return (
    <div className="flex items-stretch gap-2" dir="ltr">
      <code className="flex-1 min-w-0 rounded-lg border border-border-primary bg-bg-primary px-3 py-2 text-left text-xs text-text-primary break-all select-all" data-testid="mt5-address">
        {MT5_ADDRESS}
      </code>
      <button type="button" onClick={copy}
        className="shrink-0 inline-flex items-center gap-1.5 rounded-lg border border-border-primary px-3 text-xs font-semibold text-text-secondary hover:text-text-primary cursor-pointer">
        {copied ? <Check className="w-3.5 h-3.5 text-profit" /> : <Copy className="w-3.5 h-3.5" />}
        {copied ? 'הועתק' : 'העתקה'}
      </button>
    </div>
  );
}

/** The last line of the window: it turns green by itself when MetaTrader answers. */
function LiveStatus({ connection, onClose }) {
  const now = useNow(30_000);
  const state = connection ? mt5State(connection, now) : 'waiting';
  const { broker, digits } = mt5Account(connection);
  if (state === 'problem') {
    return (
      <p className="flex items-start gap-2 text-sm text-loss" role="alert">
        <AlertTriangle className="w-4 h-4 mt-0.5 shrink-0" />{mt5Problem(connection)}
      </p>
    );
  }
  if (state === 'away') {
    return <p className="text-sm text-text-secondary" role="status">MetaTrader סגור כרגע. כשתפתח אותו, החיבור ימשיך לבד.</p>;
  }
  if (state === 'waiting') {
    return (
      <p className="flex items-center gap-2.5 text-sm text-text-secondary" role="status">
        <span className="relative flex w-2.5 h-2.5 shrink-0" aria-hidden="true">
          <span className="absolute inset-0 rounded-full bg-breakeven opacity-60 animate-ping motion-reduce:animate-none" />
          <span className="relative w-2.5 h-2.5 rounded-full bg-breakeven" />
        </span>
        מחכה ל-MetaTrader. כשהתוכנה תפעל על גרף, זה יתחלף כאן לבד.
      </p>
    );
  }
  return (
    <div className="flex items-center gap-3">
      <p className="min-w-0 flex-1 flex items-center gap-2 text-sm font-semibold text-profit" role="status">
        <Check className="w-4 h-4 shrink-0" />
        <span className="min-w-0">
          מחובר{broker && <>: <bdi>{broker}</bdi></>}{digits && <> <bdi>({digits})</bdi></>}
          {connection.added > 0 && (
            <span className="font-normal text-text-secondary"> · {connection.added === 1 ? 'נכנסה עסקה אחת' : `נכנסו ${connection.added} עסקאות`}</span>
          )}
        </span>
      </p>
      <button type="button" onClick={onClose}
        className="shrink-0 h-9 px-4 rounded-lg bg-accent-muted hover:bg-accent-primary text-white text-sm font-semibold cursor-pointer">
        סיום
      </button>
    </div>
  );
}

/**
 * Connects MetaTrader 5, step by step. The first step makes the connection and
 * gives the file; the rest happens inside MetaTrader.
 *
 * `connection`  the row of an existing connection, or null for a new one
 * `fileKey`     its key, while this visit still has it (the server shows it once)
 * `onCreated`   (id, key) after a new connection or a new key
 */
export default function Mt5SetupDialog({
  isOpen, onClose, connection = null, connectionId = '', fileKey = '', onCreated, journals = [], journalId = '', journalHasTrades = false,
}) {
  const [system, setSystem] = useState(() => (onMac() ? 'mac' : 'windows'));
  const [target, setTarget] = useState({ journalId, from: journalHasTrades ? 'now' : '30d' });
  const [busy, setBusy] = useState(false);
  const [given, setGiven] = useState(false);
  const [error, setError] = useState('');
  const [confirmNew, setConfirmNew] = useState(false);
  const phone = useMedia('(max-width: 767px)');
  const mac = system === 'mac';
  const isNew = !connectionId;

  // The program is ready before the click: Safari copies only inside one.
  useEffect(() => {
    if (isOpen) loadMt5Program().catch(() => {});
  }, [isOpen]);

  /** The program with its key: the one we have, or a new one from the server. */
  const obtainProgram = async () => {
    await loadMt5Program();
    if (fileKey) return mt5Program(fileKey);
    const made = isNew ? await connectMt5(target) : await renewMt5File(connectionId);
    onCreated(made.id, made.key);
    return mt5Program(made.key);
  };

  const give = async () => {
    setBusy(true);
    setError('');
    try {
      const program = obtainProgram();
      if (mac) {
        const copied = copyText(program).then(() => true, () => false);
        await program;
        if (!await copied) throw new Error('הדפדפן לא העתיק. לחץ שוב.');
        toast.success('הקוד הועתק');
      } else {
        saveMt5File(await program);
      }
      setGiven(true);
    } catch (err) {
      setError(err?.message || 'משהו השתבש. נסה שוב.');
    } finally {
      setBusy(false);
    }
  };

  const journalName = journals.find((j) => j.id === (connection?.journalId || target.journalId))?.name || '';
  const again = !isNew && !fileKey;
  // Heard from: every step was done, whatever this visit saw of them.
  const installed = mt5Started(connection);
  const first = FIRST_STEP[system];

  const compile = <p>לחץ <Path items={['Compile']} /> למעלה. בתחתית החלון צריך להופיע <En>0 errors</En>.</p>;

  return (
    <Modal isOpen={isOpen} onClose={onClose} title="חיבור MetaTrader 5" maxWidth="max-w-2xl"
      footer={isNew ? null : <LiveStatus connection={connection} onClose={onClose} />}>
      <div className="space-y-5" data-testid="mt5-setup">
        <div className="space-y-2">
          <p className="text-sm text-text-primary">מתקינים פעם אחת, ומאז כל עסקה שנסגרת נכנסת ליומן לבד.</p>
          <p className="flex items-start gap-1.5 text-xs leading-5 text-text-secondary text-pretty">
            <ShieldCheck className="w-4 h-4 shrink-0 mt-0.5 text-profit" />
            התוכנה רק קוראת עסקאות שנסגרו. היא לא פותחת ולא סוגרת עסקאות, ולא צריך סיסמה של הברוקר.
          </p>
          {phone && (
            <p className="flex items-start gap-1.5 rounded-lg border border-breakeven/30 bg-breakeven/10 px-3 py-2 text-xs leading-5 text-text-primary">
              <Laptop className="w-4 h-4 shrink-0 mt-0.5 text-breakeven" />
              ההתקנה נעשית במחשב שבו MetaTrader 5 מותקן. פתח שם את העמוד הזה.
            </p>
          )}
        </div>

        <div className="flex items-center justify-between gap-3">
          <span className="text-xs text-text-muted">איזה מחשב יש לך?</span>
          <Choice label="סוג המחשב" options={SYSTEMS} value={system} dir="ltr" className="w-44"
            onChange={(next) => { setSystem(next); setGiven(false); setError(''); }} />
        </div>

        <ol>
          <Step n={1} title={first.title} done={given || installed}>
            {isNew ? (
              <>
                <div className="grid gap-3 pt-1.5 sm:grid-cols-2">
                  <SelectDropdown label="לאיזה יומן?" value={target.journalId} options={journals.map((j) => ({ value: j.id, label: j.name }))}
                    onChange={(id) => setTarget((t) => ({ ...t, journalId: id }))} placeholder="בחר יומן" />
                  <div>
                    <span className="block text-xs text-text-muted mb-1">אילו עסקאות?</span>
                    <Choice label="אילו עסקאות" options={FROM_OPTIONS} value={target.from}
                      onChange={(from) => setTarget((t) => ({ ...t, from }))} />
                  </div>
                </div>
                {target.from !== 'now' && (target.journalId !== journalId || journalHasTrades) && (
                  <p className="text-xs text-breakeven" data-testid="mt5-twice">עסקאות שכבר רשמת ביד יופיעו פעמיים.</p>
                )}
              </>
            ) : (
              <>
                {journalName && <p>העסקאות נכנסות ליומן <bdi className="text-text-primary">{journalName}</bdi>.</p>}
                {again && <p>{installed ? first.installed : first.resume}</p>}
              </>
            )}
            <div className="flex flex-wrap items-center gap-x-3 gap-y-2">
              <button type="button" disabled={busy || (isNew && !target.journalId)} onClick={() => (again && installed ? setConfirmNew(true) : give())}
                data-testid="mt5-file"
                className={`h-10 px-4 inline-flex items-center gap-2 rounded-lg text-sm font-semibold cursor-pointer disabled:opacity-50 ${
                  again ? 'border border-border-primary text-text-secondary hover:text-text-primary' : 'bg-accent-muted hover:bg-accent-primary text-white'
                }`}>
                <first.Icon className="w-4 h-4" />{busy ? 'רגע…' : again ? first.again : first.action}
              </button>
              <span className="text-xs text-text-muted">{first.personal}</span>
            </div>
            {error && <p className="text-xs text-loss" role="alert">{error}</p>}
          </Step>

          {mac ? (
            <>
              <Step n={2} title="פתח קובץ חדש ב-MetaTrader" done={installed}>
                <p>ב-MetaTrader 5 לחץ <Path items={['Tools', 'MetaQuotes Language Editor']} /></p>
                <p>בחלון שנפתח לחץ <Path items={['File', 'New']} />, בחר <Path items={['Expert Advisor (template)']} /> ולחץ Next.</p>
                <p>בשורה Name, אחרי <En>Experts\</En>, כתוב <En>TradeOS</En>. לחץ Next עד הסוף ואז Finish.</p>
              </Step>
              <Step n={3} title="הדבק את הקוד" done={installed}>
                <p>במקום מה שכתוב בקובץ: <Path items={['Edit', 'Select All']} /> ואז <Path items={['Edit', 'Paste']} /></p>
                {compile}
              </Step>
            </>
          ) : (
            <>
              <Step n={2} title="העבר את הקובץ ל-MetaTrader" done={installed}>
                <p>ב-MetaTrader 5 לחץ <Path items={['File', 'Open Data Folder']} /></p>
                <p>בתיקייה שנפתחה היכנס ל-<Path items={['MQL5', 'Experts']} /> וגרור לשם את <En>{MT5_FILE}</En> מתיקיית ההורדות.</p>
              </Step>
              <Step n={3} title="הכן אותו להפעלה" done={installed}>
                <p>ב-MetaTrader 5 לחץ <Path items={['Tools', 'MetaQuotes Language Editor']} /></p>
                <p>בחלון שנפתח, ברשימה שבצד, פתח <Path items={['Experts', MT5_FILE]} /></p>
                {compile}
              </Step>
            </>
          )}

          <Step n={4} title="אשר את הכתובת של TradeOS" done={installed}>
            <p>ב-MetaTrader 5 לחץ <Path items={['Tools', 'Options', 'Expert Advisors']} /></p>
            <p>סמן <Path items={['Allow WebRequest for listed URL']} />, הוסף שורה (+) עם הכתובת הזאת ולחץ OK:</p>
            <CopyAddress />
          </Step>

          <Step n={5} title="הפעל על גרף" done={installed} last>
            <p>בחלון <Path items={['Navigator', 'Expert Advisors']} /> גרור את TradeOS לגרף כלשהו ולחץ OK. השאר את הגרף הזה פתוח.</p>
            <p className="text-xs text-text-muted">אין צורך להפעיל Algo Trading.</p>
          </Step>
        </ol>

        <details className="rounded-xl bg-bg-tertiary border border-border-primary px-4 py-3 text-xs leading-6 text-text-secondary">
          <summary className="cursor-pointer text-sm font-medium text-text-primary">שאלות ותקלות</summary>
          <dl className="mt-2 space-y-2.5 [&_dt]:font-semibold [&_dt]:text-text-primary">
            <div>
              <dt>TradeOS לא מופיע ב-Navigator</dt>
              <dd>קליק ימני על Expert Advisors ואז Refresh.</dd>
            </div>
            <div>
              <dt>על הגרף כתוב <En>One step left</En></dt>
              <dd>הכתובת משלב 4 חסרה או נכתבה אחרת. אחרי התיקון זה מתחבר לבד.</dd>
            </div>
            <div>
              <dt>על הגרף כתוב <En>No connection to TradeOS</En></dt>
              <dd>
                בדוק שיש אינטרנט. אם יש, עדכן את MetaTrader, כי בחלק מהגרסאות יש תקלה שחוסמת את החיבור:
                {' '}<Path items={['Help', 'Check Desktop Updates', 'Latest Release Version']} />
              </dd>
            </div>
            <div>
              <dt>מה קורה כשהמחשב כבוי?</dt>
              <dd>העסקאות מחכות אצל הברוקר ונכנסות כשפותחים את MetaTrader. גם עסקאות מהטלפון, אם הן באותו חשבון.</dd>
            </div>
            <div>
              <dt>יש לי MetaTrader 4</dt>
              <dd>החיבור עובד רק עם MetaTrader 5. מ-MetaTrader 4 מייבאים קובץ, דרך הגדרות היומן.</dd>
            </div>
          </dl>
        </details>
      </div>

      <ConfirmDialog isOpen={confirmNew} onClose={() => setConfirmNew(false)} confirmColor="amber"
        onConfirm={() => { setConfirmNew(false); give(); }}
        title={mac ? 'להכין קוד חדש?' : 'להכין קובץ חדש?'} confirmText={mac ? 'קוד חדש' : 'קובץ חדש'}
        message="התוכנה שמותקנת עכשיו תפסיק לשלוח עסקאות, ותצטרך להתקין את החדשה במקומה." />
    </Modal>
  );
}
