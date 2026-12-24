import { useState } from 'react';
import toast from 'react-hot-toast';
import { BellRing, Loader2, Send, Smartphone } from 'lucide-react';
import SelectDropdown from '../shared/SelectDropdown';
import TimeSelect from '../shared/TimeSelect';
import { useNow } from '../terminal/terminalHooks';
import { useAuth } from '../../contexts/AuthContext';
import { useNotifySchedule } from '../../hooks/useNotifySchedule';
import { usePushDevice } from '../../hooks/usePushDevice';
import { pushProblem, sendWeeklyPush } from '../../services/pushService';
import { nextWeeklySend } from '../../utils/weeklySchedule';
import { WEEKDAY_NAMES, nextSendText, weeklyPushText } from '../../utils/weeklySummaryText';
import { card } from './weeklyStyles';

const DAY_OPTIONS = WEEKDAY_NAMES.map((label, i) => ({ value: String(i), label }));
const NOT_YET = 'השליחה לטלפון תיפתח כשהשרת יתעדכן לגרסה הזו.';
const SAY_YES = 'כדי לקבל את הסיכום כאן צריך לאשר התראות לאתר.';
// Why this device gets no notifications. A private window always blocks them.
const DEVICE_PROBLEMS = {
  unsupported: 'הדפדפן הזה לא תומך בהתראות. באייפון: הוסף את TradeOS למסך הבית ופתח משם.',
  blocked: 'ההתראות חסומות בדפדפן הזה. אם זה חלון פרטי, פתח חלון רגיל.',
};
const DEVICE_NOTES = {
  ...DEVICE_PROBLEMS,
  blocked: `${DEVICE_PROBLEMS.blocked} אם לא, אפשר אותן בהגדרות הדפדפן או הפעל אותן מהטלפון.`,
};
const linkButton = 'cursor-pointer font-semibold text-accent-primary hover:text-accent-hover disabled:opacity-50';

function Switch({ on, busy, ...rest }) {
  return (
    <button type="button" role="switch" aria-checked={on} className="-m-2 shrink-0 cursor-pointer p-2 disabled:cursor-default disabled:opacity-50" {...rest}>
      {busy ? <Loader2 aria-hidden className="h-5 w-10 animate-spin text-text-muted" /> : (
        <span aria-hidden className={`relative block h-5 w-10 rounded-full transition-colors ${on ? 'bg-accent-primary' : 'bg-border-hover'}`}>
          <span className={`absolute top-0.5 h-4 w-4 rounded-full bg-white transition-all ${on ? 'right-0.5' : 'left-0.5'}`} />
        </span>
      )}
    </button>
  );
}

/** The same summary as a notification: when it comes, how it looks, and one sent right now. */
export default function WeeklyPush({ summary, sample }) {
  const { status, schedule, weeklyReady, save, retry } = useNotifySchedule(useAuth().user?.uid);
  const device = usePushDevice();
  const now = useNow(60000);
  const [busy, setBusy] = useState('');
  const weekly = schedule?.weekly;
  const on = weekly?.enabled === true;
  const text = weeklyPushText(summary);
  const next = on ? nextWeeklySend(weekly, now) : null;

  const run = (name, job) => async () => {
    if (busy) return;
    setBusy(name);
    try {
      await job();
    } catch (e) {
      toast.error(e?.message || 'זה לא הצליח. נסה שוב.');
    } finally {
      setBusy('');
    }
  };
  const set = (patch) => save({ weekly: { ...weekly, ...patch } });
  // Only a device that was not asked yet, or was switched off, has something to do.
  const enableHere = async () => (device.state === 'off' ? device.enable() : device.state === 'on' || device.state === 'checking');

  const toggle = run('switch', async () => {
    if (on) {
      await set({ enabled: false });
      toast('הסיכום השבועי לטלפון כובה');
      return;
    }
    const here = await enableHere();
    await set({ enabled: true });
    if (here) toast.success('הסיכום יגיע אליך כל שבוע');
    else toast('נשמר. הסיכום יגיע רק למכשירים שבהם התראות מופעלות.');
  });

  const sendNow = run('send', async () => {
    const here = await enableHere();
    const result = await sendWeeklyPush(summary.week);
    if (!result.supported) throw new Error(NOT_YET);
    if (result.empty) throw new Error('אין עסקאות סגורות בשבועות האלה, אז אין מה לשלוח.');
    if (result.total === 0 && !here) throw new Error(DEVICE_PROBLEMS[device.state] || SAY_YES);
    const problem = pushProblem(result);
    if (problem) throw new Error(problem);
    toast.success(here ? 'הסיכום נשלח' : 'הסיכום נשלח למכשירים האחרים שלך');
  });

  return (
    <section aria-label="הסיכום לטלפון" className={`${card} flex flex-col gap-3`} data-testid="weekly-push">
      <div className="flex items-center justify-between gap-3">
        <h2 className="inline-flex items-center gap-1.5 text-sm font-semibold text-text-primary">
          <Smartphone aria-hidden className="h-4 w-4 text-accent-primary" /> הסיכום לטלפון
        </h2>
        {weeklyReady && <Switch on={on} busy={busy === 'switch'} disabled={!!busy} onClick={toggle} aria-label="לשלוח לי את הסיכום כל שבוע" />}
      </div>

      {status === 'failed' && (
        <p className="text-sm text-text-secondary">
          לא הצלחנו לטעון את ההגדרה. <button type="button" onClick={retry} className={linkButton}>נסה שוב</button>
        </p>
      )}
      {status === 'loading' && <div aria-hidden className="h-10 animate-pulse rounded-lg bg-bg-tertiary" />}
      {status === 'ready' && !weeklyReady && <p className="text-sm text-text-secondary">{NOT_YET}</p>}
      {weeklyReady && !on && <p className="text-sm text-text-secondary">פעם בשבוע, ביום ובשעה שתבחר.</p>}
      {weeklyReady && on && (
        <div>
          <div className="flex gap-2">
            <div className="min-w-0 flex-1">
              <SelectDropdown compact ariaLabel="באיזה יום" options={DAY_OPTIONS} value={String(weekly.day)}
                onChange={(day) => run('time', () => set({ day: Number(day) }))()} />
            </div>
            <TimeSelect ariaLabel="באיזו שעה" value={weekly.time} onChange={(time) => run('time', () => set({ time }))()} />
          </div>
          {next && <p className="mt-2 text-xs text-text-muted" data-testid="weekly-next">{nextSendText(next)}</p>}
        </div>
      )}

      {text && (
        <figure>
          <figcaption className="mb-1.5 text-[11px] text-text-muted">כך זה ייראה בטלפון</figcaption>
          <div className="flex items-start gap-2.5 rounded-xl border border-border-primary bg-bg-tertiary p-3" data-testid="weekly-push-preview">
            <img src="/icon-192.png" alt="" width="32" height="32" className="h-8 w-8 shrink-0 rounded-lg" />
            <div className="min-w-0">
              <p className="text-xs font-semibold text-text-primary">{text.title}</p>
              <p className="mt-0.5 whitespace-pre-line break-words text-xs leading-relaxed text-text-secondary">{text.body}</p>
            </div>
          </div>
        </figure>
      )}

      {weeklyReady && text && !sample && (
        <button type="button" onClick={sendNow} disabled={!!busy}
          className="inline-flex h-10 w-full cursor-pointer items-center justify-center gap-2 rounded-xl border border-border-primary bg-bg-tertiary text-sm font-semibold text-text-primary transition-colors hover:border-border-hover disabled:opacity-50">
          {busy === 'send' ? <Loader2 aria-hidden className="h-4 w-4 animate-spin" /> : <Send aria-hidden className="h-4 w-4 text-accent-primary" />}
          שלח לי עכשיו
        </button>
      )}

      {weeklyReady && DEVICE_NOTES[device.state] && (
        <p className="text-xs leading-relaxed text-text-muted" data-testid="weekly-device">{DEVICE_NOTES[device.state]}</p>
      )}
      {weeklyReady && on && device.state === 'off' && (
        <p className="inline-flex items-center gap-1.5 text-xs text-text-muted" data-testid="weekly-device">
          <BellRing aria-hidden className="h-3.5 w-3.5 shrink-0 text-breakeven" />
          <span>המכשיר הזה לא מקבל התראות. <button type="button" disabled={!!busy} onClick={run('device', async () => {
            if (!(await device.enable())) throw new Error(SAY_YES);
            toast.success('המכשיר הזה יקבל את הסיכום');
          })} className={linkButton}>הפעל כאן</button></span>
        </p>
      )}
    </section>
  );
}
