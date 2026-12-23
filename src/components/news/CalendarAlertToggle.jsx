import { useState } from 'react';
import toast from 'react-hot-toast';
import { BellRing, Loader2 } from 'lucide-react';
import { useAuth } from '../../contexts/AuthContext';
import { useNotifySchedule } from '../../hooks/useNotifySchedule';
import { usePushDevice } from '../../hooks/usePushDevice';

// Switch for the "high-impact USD event in about an hour" push, right where the
// economic calendar is. It is the same preference as the profile's
// "אירועים כלכליים (שעה לפני)" row (schedule.calendar) — one setting, two
// places. Turning it on also registers this device for push, asking the
// browser's permission first, so one tap is enough.
export default function CalendarAlertToggle() {
  const uid = useAuth().user?.uid;
  const device = usePushDevice();
  const supported = device.state !== 'unsupported';
  const { status, schedule, save, retry } = useNotifySchedule(supported ? uid : '');
  const [busy, setBusy] = useState(false);

  if (!uid) return null;

  const on = schedule?.calendar?.enabled === true && (device.state === 'on' || device.state === 'checking');

  const turnOn = async () => {
    if (!(await device.enable())) {
      toast.error('כדי לקבל את ההתראה צריך לאשר התראות לאתר בהגדרות הדפדפן');
      return;
    }
    await save({ calendar: { enabled: true } });
    toast.success('תקבל התראה שעה לפני כל אירוע USD חשוב');
  };

  const turnOff = async () => {
    await save({ calendar: { enabled: false } });
    toast('ההתראה על אירועים כלכליים כובתה');
  };

  const toggle = async () => {
    if (busy || !schedule) return;
    setBusy(true);
    try {
      if (on) await turnOff(); else await turnOn();
    } catch (e) {
      toast.error(e?.message || 'העדכון נכשל. נסה שוב');
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="mb-4 flex items-center gap-3 rounded-2xl border border-border-primary bg-bg-secondary px-4 py-3">
      <span className={`w-9 h-9 rounded-xl grid place-items-center shrink-0 ${on ? 'bg-accent-primary/15 text-accent-primary' : 'bg-bg-tertiary text-text-muted'}`}>
        <BellRing className="w-[18px] h-[18px]" aria-hidden />
      </span>
      <div className="min-w-0 flex-1">
        <div className="text-sm font-semibold text-text-primary">התראה שעה לפני אירוע USD חשוב</div>
        <div className="text-xs text-text-muted leading-relaxed">
          {!supported
            ? 'הדפדפן הזה לא תומך בהתראות. באייפון: הוסף את TradeOS למסך הבית ופתח משם.'
            : device.state === 'blocked'
              ? 'ההתראות חסומות בדפדפן. אפשר אותן בהגדרות האתר כדי להפעיל.'
              : status === 'failed'
                ? 'לא הצלחנו לטעון את ההגדרה.'
                : 'מגיעה לטלפון בעברית: שם האירוע, השעה בישראל, התחזית והנתון הקודם, עם אזהרה מתנודתיות.'}
        </div>
      </div>
      {supported && device.state !== 'blocked' && status === 'failed' && (
        <button type="button" onClick={retry} className="shrink-0 cursor-pointer text-sm font-semibold text-accent-primary">נסה שוב</button>
      )}
      {supported && device.state !== 'blocked' && status !== 'failed' && (
        <button type="button" onClick={toggle} disabled={busy || !schedule} role="switch" aria-checked={on}
          aria-label="התראה שעה לפני אירוע USD חשוב"
          className="shrink-0 cursor-pointer disabled:opacity-60">
          {busy ? (
            <Loader2 className="w-5 h-5 animate-spin text-text-muted" />
          ) : (
            <span aria-hidden className={`block w-10 h-5 rounded-full transition-colors ${on ? 'bg-accent-primary' : 'bg-border-primary'} relative`}>
              <span className={`absolute top-0.5 w-4 h-4 rounded-full bg-white transition-all ${on ? 'right-0.5' : 'left-0.5'}`} />
            </span>
          )}
        </button>
      )}
    </div>
  );
}
