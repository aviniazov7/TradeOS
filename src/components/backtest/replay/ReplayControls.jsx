import { useState } from 'react';
import DatePicker from 'react-datepicker';
import { CalendarDays, FastForward, HelpCircle, Loader2, Maximize2, Minimize2, Pause, Play, RotateCcw, StepBack, StepForward } from 'lucide-react';
import SelectDropdown from '../../shared/SelectDropdown';
import { clockText } from '../../../utils/clockTime';
import { formatDateTime } from '../../../utils/formatters';
import { SPEEDS } from '../../../utils/replayPrefs';

const iconBtn = 'w-9 h-9 shrink-0 grid place-items-center rounded-lg border border-border-primary bg-bg-tertiary text-text-secondary hover:text-text-primary hover:border-border-hover transition-colors cursor-pointer disabled:opacity-40 disabled:cursor-default';
const wideBtn = 'h-9 shrink-0 px-2 sm:px-3 inline-flex items-center gap-1.5 rounded-lg border border-border-primary bg-bg-tertiary text-text-secondary hover:text-text-primary hover:border-border-hover text-xs font-semibold whitespace-nowrap transition-colors cursor-pointer disabled:opacity-40 disabled:cursor-default';

/** A calendar that moves the clock once, when it closes: a day and then an hour are one jump. */
function GoToDate({ clock, onGoTo }) {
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
      showTimeSelect
      timeFormat="HH:mm"
      timeIntervals={15}
      portalId="datepicker-portal"
      popperPlacement="top-end"
      customInput={<button type="button" className={iconBtn} title="מעבר לתאריך" aria-label="מעבר לתאריך"><CalendarDays className="w-4 h-4" /></button>}
    />
  );
}

/** A choice with its name beside it, where there is room for the name. */
const Choice = ({ name, ...select }) => (
  <div className="flex items-center gap-1.5">
    <span aria-hidden className="hidden sm:inline lg:hidden xl:inline text-xs text-text-muted">{name}</span>
    <SelectDropdown compact className="w-[4.75rem]" triggerClassName="h-9" {...select} />
  </div>
);

/** Play, step, jump: everything that moves the replay's clock. The parts with `data-guide` are explained by ReplayGuide. */
export default function ReplayControls({ player, timeframes, step, onStep, prefs, setPrefs, onJump, onGoTo, full, onFull, onNew, onGuide }) {
  const { view, playing, busy } = player;
  return (
    <div data-testid="replay-controls" className="flex flex-wrap items-center gap-2">
      <div dir="ltr" data-guide="play" className="flex items-center gap-1.5">
        <button type="button" className={iconBtn} onClick={player.back} disabled={!view.canGoBack} title="נר אחורה (חץ שמאלה)" aria-label="נר אחורה">
          <StepBack className="w-4 h-4" />
        </button>
        <button
          type="button"
          onClick={player.toggle}
          disabled={view.ended}
          title={playing ? 'עצירה (רווח)' : 'הפעלה (רווח)'}
          aria-label={playing ? 'עצירה' : 'הפעלה'}
          className="w-11 h-9 shrink-0 grid place-items-center rounded-lg bg-accent-muted hover:bg-accent-primary text-white transition-colors cursor-pointer disabled:opacity-40 disabled:cursor-default"
        >
          {playing ? <Pause className="w-4 h-4" fill="currentColor" /> : <Play className="w-4 h-4" fill="currentColor" />}
        </button>
        <button type="button" className={iconBtn} onClick={player.forward} disabled={view.ended} title="נר קדימה (חץ ימינה)" aria-label="נר קדימה">
          <StepForward className="w-4 h-4" />
        </button>
      </div>
      <div data-guide="pace" className="flex items-center gap-2 sm:gap-3 sm:px-1">
        <Choice name="צעד" ariaLabel="גודל צעד" value={step} onChange={onStep} options={[...new Set(timeframes)].map((tf) => ({ value: tf, label: tf, dir: 'ltr' }))} />
        <Choice name="מהירות" ariaLabel="מהירות" value={String(prefs.speed)} onChange={(v) => setPrefs({ speed: Number(v) })} options={SPEEDS.map((n) => ({ value: String(n), label: `x${n}`, dir: 'ltr' }))} />
      </div>

      <div className="flex items-center gap-2 min-w-0 px-1" aria-live="off">
        <span dir="ltr" data-testid="replay-clock" className="num-mono text-sm font-semibold text-text-primary whitespace-nowrap">{formatDateTime(new Date(view.clock))}</span>
        {busy && <Loader2 className="w-4 h-4 animate-spin text-accent-primary" aria-label="טוען מחירים" />}
        {view.ended && <span className="text-xs text-text-muted whitespace-nowrap">הגעת להווה</span>}
      </div>

      <div className="contents sm:flex items-center gap-2 sm:ms-auto">
        <div className="order-1 sm:order-none flex items-center gap-1.5 sm:gap-2">
          <div data-guide="jump" className="flex items-center gap-1.5 sm:gap-2">
            <button type="button" className={wideBtn} onClick={onJump} disabled={busy || view.ended} title="קפיצה לשעה הזו ביום המסחר הבא">
              <FastForward className="w-4 h-4" />
              <span>יום הבא <span dir="ltr" className="num-mono">{clockText(prefs.jump)}</span></span>
            </button>
            <GoToDate clock={view.clock} onGoTo={onGoTo} />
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
