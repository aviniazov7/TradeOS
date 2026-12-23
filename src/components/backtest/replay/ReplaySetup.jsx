import { useMemo, useState } from 'react';
import DatePicker from 'react-datepicker';
import { he } from 'date-fns/locale';
import { Play, Shuffle } from 'lucide-react';
import PairSearch from '../../journal/PairSearch';
import SelectDropdown from '../../shared/SelectDropdown';
import { formatDate } from '../../../utils/formatters';
import { resolveReplayMarket } from '../../../utils/replayMarket';
import { TIMEFRAME_OPTIONS, currentLayout, shownTimeframes } from '../../../utils/replayPrefs';
import { firstStart, randomStart } from '../../../utils/replayStart';
import { areaRects, defaultSizes, gridTemplate, gridTemplateAreas } from '../../../utils/terminalLayout';
import { useMedia } from '../../terminal/terminalHooks';
import { WindowCount, WindowLayouts } from './WindowFields';

const inputClass = 'w-full bg-bg-tertiary border border-border-primary rounded-lg px-3 py-2.5 text-sm text-text-primary outline-none focus:border-accent-primary transition-colors text-right';
const labelClass = 'block text-xs text-text-muted mb-1';

function historyText(market, timeframes) {
  if (!market) return 'אין היסטוריית מחירים לנכס הזה. נסה נכס אחר.';
  const start = firstStart(market, timeframes);
  if (!start) return `המחירים מגיעים מ-${market.sources[0].label}. אפשר לחזור כמה שנים אחורה.`;
  const more = market.sources.length > 1 ? ` לתאריך ישן יותר ננסה את ${market.sources[1].label}.` : ' לתאריך ישן יותר בחר טווחי זמן גבוהים יותר.';
  return `${market.sources[0].label}: לגרפים האלה יש מחירים מ-${formatDate(new Date(start))}.${more}`;
}

/** The timeframe of every chart, each in its place on the screen. On a phone, in a row. */
function TimeframesField({ prefs, onChange }) {
  const wide = useMedia('(min-width: 1024px)');
  const layout = currentLayout(prefs);
  const style = wide
    ? { gridTemplateAreas: gridTemplateAreas(layout), gridTemplateColumns: gridTemplate(defaultSizes(layout).cols) }
    : { gridTemplateColumns: `repeat(${prefs.layout}, minmax(0, 1fr))` };
  return (
    <div dir={wide ? 'ltr' : undefined} className="grid gap-1.5 auto-rows-[2.5rem]" style={style}>
      {areaRects(layout).map(({ index, area }) => (
        <div key={index} style={wide ? { gridArea: area } : undefined}>
          <SelectDropdown compact ariaLabel={`טווח הזמן של חלון ${index + 1}`} value={prefs.panes[index].tf} options={TIMEFRAME_OPTIONS} className="h-full" triggerClassName="h-full min-h-10"
            onChange={(tf) => onChange({ panes: prefs.panes.map((x, j) => (j === index ? { ...x, tf } : x)) })} />
        </div>
      ))}
    </div>
  );
}

/**
 * What to replay, on which charts, and from when.
 * @param error { message, start?, timeframe? } of the last try
 */
export default function ReplaySetup({ initial, prefs, setPrefs, savedPairs, busy, error, warning, onStart }) {
  const [symbol, setSymbol] = useState(initial.symbol);
  const [clock, setClock] = useState(initial.clock);
  const [source, setSource] = useState('auto');
  const market = useMemo(() => resolveReplayMarket(symbol), [symbol]);
  const timeframes = shownTimeframes(prefs);

  const start = (at = clock) => {
    const chosen = market.sources[Number(source)];
    setClock(at);
    onStart({ market, sources: chosen ? [chosen] : market.sources, clock: at });
  };

  return (
    <form data-testid="replay-setup" className="space-y-4" onSubmit={(e) => { e.preventDefault(); if (market && !busy) start(); }}>
      {warning && <p role="alert" className="rounded-lg bg-breakeven/10 px-3 py-2 text-sm text-breakeven">{warning}</p>}
      <div className="grid sm:grid-cols-2 gap-3">
        <PairSearch label="נכס" value={symbol} onChange={(next) => { setSymbol(next); setSource('auto'); }} includeMarkets savedPairs={savedPairs} />
        <div>
          <label className={labelClass} htmlFor="replay-start">מתחילים מ-</label>
          <div className="flex gap-2">
            <div className="flex-1 min-w-0">
              <DatePicker
                id="replay-start"
                selected={new Date(clock)}
                onChange={(date) => date && setClock(date.getTime())}
                maxDate={new Date()}
                locale={he}
                showTimeSelect
                timeCaption="שעה"
                timeFormat="HH:mm"
                timeIntervals={15}
                dateFormat="dd/MM/yyyy HH:mm"
                className={inputClass}
                popperPlacement="bottom-start"
                portalId="datepicker-portal"
              />
            </div>
            <button type="button" disabled={!market} onClick={() => setClock(randomStart({ market, timeframes, minutes: prefs.jump }))} title="תאריך אקראי, כדי שלא תבחר מהלך שאתה זוכר"
              className="shrink-0 h-[42px] px-3 inline-flex items-center gap-1.5 rounded-lg border border-border-primary bg-bg-tertiary text-xs font-semibold text-text-secondary hover:text-text-primary hover:border-border-hover transition-colors cursor-pointer disabled:opacity-40">
              <Shuffle className="w-4 h-4" /> אקראי
            </button>
          </div>
        </div>
      </div>
      <div className="space-y-2">
        <span className={`${labelClass} !mb-1`}>חלונות</span>
        <WindowCount prefs={prefs} onChange={setPrefs} />
        <WindowLayouts prefs={prefs} onChange={setPrefs} className="grid-cols-6" />
      </div>
      <div>
        <span className={labelClass}>טווחי זמן</span>
        <TimeframesField prefs={prefs} onChange={setPrefs} />
      </div>
      {market?.sources.length > 1 && (
        <SelectDropdown label="מקור המחירים" value={source} onChange={setSource}
          options={[{ value: 'auto', label: 'אוטומטי' }, ...market.sources.map((s, i) => ({ value: String(i), label: s.label }))]} />
      )}
      <p className="text-xs text-text-muted leading-relaxed">{historyText(market, timeframes)}</p>
      {error && (
        <div role="alert" className="flex flex-wrap items-center gap-2 rounded-lg bg-loss/10 px-3 py-2 text-sm text-loss">
          <span>{error.start ? `לנרות ${error.timeframe} יש מחירים רק מ-${formatDate(new Date(error.start))}.` : error.message}</span>
          {error.start && <button type="button" className="font-semibold underline cursor-pointer" onClick={() => start(error.start + 3 * 24 * 3600 * 1000)}>התחל משם</button>}
        </div>
      )}
      <button type="submit" disabled={!market || busy}
        className="w-full sm:w-auto h-11 px-6 inline-flex items-center justify-center gap-2 rounded-xl bg-accent-muted hover:bg-accent-primary text-white text-sm font-bold transition-colors cursor-pointer disabled:opacity-50">
        <Play className="w-4 h-4" fill="currentColor" /> {busy ? 'טוען מחירים...' : 'התחל סימולציה'}
      </button>
    </form>
  );
}
