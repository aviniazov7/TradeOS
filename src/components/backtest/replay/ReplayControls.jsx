import { useState } from 'react';
import DatePicker from 'react-datepicker';
import { he } from 'date-fns/locale';
import { CalendarDays, FastForward, HelpCircle, Loader2, Maximize2, Minimize2, Pause, Play, RotateCcw, StepBack, StepForward } from 'lucide-react';
import SelectDropdown from '../../shared/SelectDropdown';
import { clockText } from '../../../utils/clockTime';
import { formatDateTime } from '../../../utils/formatters';
import { SPEEDS } from '../../../utils/replayPrefs';

// Everything that moves the simulation's clock, as a card of buttons on a phone
// (ReplayControls) and as one flat line on a computer (SimulatorBar). The parts
// with `data-guide` are explained by ReplayGuide.

const off = 'disabled:opacity-40 disabled:cursor-default';
const iconBtn = `w-9 h-9 shrink-0 grid place-items-center rounded-lg border border-border-primary bg-bg-tertiary text-text-secondary hover:text-text-primary hover:border-border-hover transition-colors cursor-pointer ${off}`;
const wideBtn = `h-9 shrink-0 px-2 sm:px-3 inline-flex items-center gap-1.5 rounded-lg border border-border-primary bg-bg-tertiary text-text-secondary hover:text-text-primary hover:border-border-hover text-xs font-semibold whitespace-nowrap transition-colors cursor-pointer ${off}`;
const flatBtn = `h-8 shrink-0 px-2.5 inline-flex items-center gap-1.5 rounded-md text-[13px] font-medium text-text-secondary hover:text-text-primary hover:bg-bg-tertiary whitespace-nowrap transition-colors cursor-pointer ${off}`;
const flatIcon = `w-8 h-8 shrink-0 grid place-items-center rounded-md text-text-secondary hover:text-text-primary hover:bg-bg-tertiary transition-colors cursor-pointer ${off}`;

/** A calendar that moves the clock once, when it closes: a day and then an hour are one jump. */
function GoToDate({ clock, onGoTo, children }) {
  const [picked, setPicked] = useState(null);
  return (
    <DatePicker
      selected={new Date(picked ?? clock)}
      onChange={(date) => date && setPicked(date.getTime())}
      onKeyDown={(e) => { if (e.key === 'Escape') setPicked(null); }}
      onCalendarClose={() => {
        if (picked !== null) onGoTo(picked);
        setPicked(null);
      }}
      maxDate={new Date()}
      locale={he}
      showTimeSelect
      timeCaption="שעה"
      timeFormat="HH:mm"
      timeIntervals={15}
      portalId="datepicker-portal"
      popperPlacement="top-end"
      customInput={children}
    />
  );
}

const Clock = ({ at }) => <span dir="ltr" data-testid="replay-clock" className="num-mono text-sm font-semibold text-text-primary whitespace-nowrap">{formatDateTime(new Date(at))}</span>;
const Loading = () => <Loader2 className="w-4 h-4 shrink-0 animate-spin text-accent-primary" aria-label="טוען מחירים" />;

function PlayButtons({ player, className, playClass }) {
  const { view, playing } = player;
  return (
    <>
      <button type="button" className={className} onClick={player.back} disabled={!view.canGoBack} title="נר אחורה (חץ שמאלה)" aria-label="נר אחורה">
        <StepBack className="w-4 h-4" />
      </button>
      <button
        type="button"
        onClick={player.toggle}
        disabled={view.ended}
        title={playing ? 'עצירה (רווח)' : 'הפעלה (רווח)'}
        aria-label={playing ? 'עצירה' : 'הפעלה'}
        className={`${playClass} shrink-0 grid place-items-center rounded-lg bg-accent-muted hover:bg-accent-primary text-white transition-colors cursor-pointer ${off}`}
      >
        {playing ? <Pause className="w-4 h-4" fill="currentColor" /> : <Play className="w-4 h-4" fill="currentColor" />}
      </button>
      <button type="button" className={className} onClick={player.forward} disabled={view.ended} title="נר קדימה (חץ ימינה)" aria-label="נר קדימה">
        <StepForward className="w-4 h-4" />
      </button>
    </>
  );
}

/** A choice with its name beside it, where there is room for the name. */
const Choice = ({ name, nameClass, ...select }) => (
  <div className="flex items-center gap-1.5">
    <span aria-hidden className={`${nameClass} text-xs text-text-muted`}>{name}</span>
    <SelectDropdown compact dim={false} className="w-[4.75rem]" {...select} />
  </div>
);

function Pace({ timeframes, step, onStep, speed, onSpeed, ...choice }) {
  return (
    <>
      <Choice name="צעד" ariaLabel="גודל צעד" value={step} onChange={onStep} options={[...new Set(timeframes)].map((tf) => ({ value: tf, label: tf, dir: 'ltr' }))} {...choice} />
      <Choice name="מהירות" ariaLabel="מהירות" value={String(speed)} onChange={(v) => onSpeed(Number(v))} options={SPEEDS.map((n) => ({ value: String(n), label: `x${n}`, dir: 'ltr' }))} {...choice} />
    </>
  );
}

const NextDay = ({ jump, ...button }) => (
  <button type="button" title="קפיצה לשעה הזו ביום המסחר הבא" {...button}>
    <FastForward className="w-4 h-4" />
    <span dir="rtl">יום הבא <span dir="ltr" className="num-mono">{clockText(jump)}</span></span>
  </button>
);

/** @param trade the trade in one line (QuickTrade) */
export function SimulatorBar({ player, timeframes, step, onStep, prefs, setPrefs, onJump, onGoTo, onNew, trade }) {
  const { view, busy } = player;
  return (
    <div data-testid="replay-controls" className="h-12 px-2 flex items-center gap-1.5 xl:gap-3">
      <div data-guide="play" className="flex items-center gap-1"><PlayButtons player={player} className={flatIcon} playClass="w-10 h-8" /></div>
      <div data-guide="pace" dir="rtl" className="flex items-center gap-2">
        <Pace timeframes={timeframes} step={step} onStep={onStep} speed={prefs.speed} onSpeed={(speed) => setPrefs({ speed })} nameClass="hidden xl:inline" triggerClassName="h-8" />
      </div>
      <div data-guide="jump" className="flex items-center gap-0.5">
        <GoToDate clock={view.clock} onGoTo={onGoTo}>
          <button type="button" className={flatBtn} title="מעבר לתאריך" aria-label="מעבר לתאריך"><CalendarDays className="w-4 h-4" /> <Clock at={view.clock} /></button>
        </GoToDate>
        {view.ended
          ? <span dir="rtl" className="px-2.5 text-xs text-text-muted whitespace-nowrap">הגעת להווה</span>
          : <NextDay jump={prefs.jump} className={flatBtn} onClick={onJump} disabled={busy} />}
      </div>
      {busy && <Loading />}
      <div className="ms-auto flex items-center gap-2 xl:gap-3">
        {trade}
        <span aria-hidden className="w-px h-5 bg-border-primary" />
        <button type="button" data-guide="screen" className={flatBtn} onClick={onNew} title="נכס אחר או תאריך אחר"><RotateCcw className="w-4 h-4" /> סימולציה חדשה</button>
      </div>
    </div>
  );
}

export default function ReplayControls({ player, timeframes, step, onStep, prefs, setPrefs, onJump, onGoTo, full, onFull, onNew, onGuide }) {
  const { view, busy } = player;
  return (
    <div data-testid="replay-controls" className="flex flex-wrap items-center gap-2">
      <div dir="ltr" data-guide="play" className="flex items-center gap-1.5"><PlayButtons player={player} className={iconBtn} playClass="w-11 h-9" /></div>
      <div data-guide="pace" className="flex items-center gap-2 sm:gap-3 sm:px-1">
        <Pace timeframes={timeframes} step={step} onStep={onStep} speed={prefs.speed} onSpeed={(speed) => setPrefs({ speed })} nameClass="hidden sm:inline" triggerClassName="h-9" />
      </div>

      <div className="flex items-center gap-2 min-w-0 px-1" aria-live="off">
        <Clock at={view.clock} />
        {busy && <Loading />}
        {view.ended && <span className="text-xs text-text-muted whitespace-nowrap">הגעת להווה</span>}
      </div>

      <div className="contents sm:flex items-center gap-2 sm:ms-auto">
        <div className="order-1 sm:order-none flex items-center gap-1.5 sm:gap-2">
          <div data-guide="jump" className="flex items-center gap-1.5 sm:gap-2">
            <NextDay jump={prefs.jump} className={wideBtn} onClick={onJump} disabled={busy || view.ended} />
            <GoToDate clock={view.clock} onGoTo={onGoTo}>
              <button type="button" className={iconBtn} title="מעבר לתאריך" aria-label="מעבר לתאריך"><CalendarDays className="w-4 h-4" /></button>
            </GoToDate>
          </div>
          <div data-guide="screen" className="flex items-center gap-1.5 sm:gap-2">
            <button type="button" className={iconBtn} onClick={onFull} title={full ? 'יציאה ממסך מלא' : 'מסך מלא'} aria-label={full ? 'יציאה ממסך מלא' : 'מסך מלא'}>
              {full ? <Minimize2 className="w-4 h-4" /> : <Maximize2 className="w-4 h-4" />}
            </button>
            <button type="button" className={wideBtn} onClick={onNew} aria-label="סימולציה חדשה">
              <RotateCcw className="w-4 h-4" /> <span><span className="max-[380px]:hidden">סימולציה </span>חדשה</span>
            </button>
          </div>
        </div>
        {/* The last one. On a phone it is beside the clock, where there is room for it. */}
        <button type="button" className={`${iconBtn} !text-accent-primary ms-auto sm:ms-0`} onClick={onGuide} title="מדריך: מה עושה כל דבר כאן" aria-label="מדריך">
          <HelpCircle className="w-[18px] h-[18px]" />
        </button>
      </div>
    </div>
  );
}
