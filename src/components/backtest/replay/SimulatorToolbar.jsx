import { ArrowLeft, HelpCircle, LineChart, Maximize, Minimize, PanelRight, Search, Settings2, Sparkles } from 'lucide-react';
import SelectDropdown from '../../shared/SelectDropdown';
import { useMedia } from '../../terminal/terminalHooks';
import { REPLAY_TIMEFRAMES } from '../../../utils/replayMarket';
import { CANDLE_TYPES, TIMEFRAME_OPTIONS } from '../../../utils/replayPrefs';
import { WindowMenu } from './WindowFields';

const tone = (on) => (on ? 'bg-accent-primary/15 text-accent-primary' : 'text-text-secondary hover:text-text-primary hover:bg-bg-tertiary');
const item = (on) => `h-8 shrink-0 px-2 xl:px-2.5 inline-flex items-center gap-1.5 rounded-md text-[13px] font-medium whitespace-nowrap transition-colors cursor-pointer ${tone(on)}`;
const icon = 'w-4 h-4 shrink-0';
const flat = 'h-8 !border-transparent !bg-transparent !shadow-none hover:!bg-bg-tertiary !text-[13px] font-medium';
const Line = () => <span aria-hidden className="w-px h-5 mx-0.5 xl:mx-1 shrink-0 bg-border-primary" />;

/**
 * The bar above the charts, on a computer. What is about one chart is about the
 * one with the frame.
 * @param tf     timeframe of that chart
 * @param panel  'trade' | 'ai' | null, open at the side
 * @param tool   'indicators' | 'display' | null, open over the charts
 */
export default function SimulatorToolbar({ symbol, tf, onTimeframe, prefs, setPrefs, onPanes, panel, onPanel, tool, onTool, full, onFull, onGuide, onNew, onLeave }) {
  const roomy = useMedia('(min-width: 1280px)');
  return (
    <div role="toolbar" aria-label="סרגל הסימולטור" className="col-span-3 min-w-0 h-11 px-1.5 flex items-center gap-0.5 border-b border-border-primary">
      <button type="button" className={item(false)} onClick={onLeave} title="הסימולציה נשמרת, וחוזרים אליה מאותו נר"><ArrowLeft className={icon} /> חזרה ליומן</button>
      <Line />
      {/* The only part that may shrink: 1000000BABYDOGEUSDT is a name too, and all of it is on the charts. */}
      <button type="button" className={`${item(false)} !shrink min-w-0 !text-text-primary !font-bold`} onClick={onNew} title="נכס אחר: סימולציה חדשה"><Search className={`${icon} text-text-muted`} /> <span className="truncate">{symbol}</span></button>
      <Line />
      <div data-guide="timeframe" className="shrink-0">
        {roomy ? (
          <div role="group" aria-label="טווח הזמן של החלון" className="flex items-center">
            {REPLAY_TIMEFRAMES.map((value) => (
              <button key={value} type="button" aria-pressed={value === tf} onClick={() => onTimeframe(value)} className={`h-8 min-w-8 px-1.5 rounded-md text-[13px] font-medium transition-colors cursor-pointer ${tone(value === tf)}`}>{value}</button>
            ))}
          </div>
        ) : <SelectDropdown compact dim={false} ariaLabel="טווח הזמן של החלון" value={tf} onChange={onTimeframe} options={TIMEFRAME_OPTIONS} className="w-16" triggerClassName={flat} />}
      </div>
      <Line />
      <SelectDropdown compact dim={false} ariaLabel="סוג הנרות" value={prefs.look.candles} onChange={(candles) => setPrefs({ look: { ...prefs.look, candles } })} options={CANDLE_TYPES} className="w-28 shrink-0" triggerClassName={flat} />
      <Line />
      <button type="button" data-guide="indicators" className={item(tool === 'indicators')} aria-expanded={tool === 'indicators'} onClick={() => onTool('indicators')}><LineChart className={icon} /> אינדיקטורים</button>
      <WindowMenu prefs={prefs} onChange={onPanes} className={item} />

      <div className="ms-auto flex items-center gap-0.5">
        <button type="button" data-guide="display" className={item(tool === 'display')} aria-expanded={tool === 'display'} onClick={() => onTool('display')}><Settings2 className={icon} /> הגדרות</button>
        <button type="button" className={item(false)} onClick={onGuide} title="מדריך: מה עושה כל דבר כאן"><HelpCircle className={icon} /> מדריך</button>
        {onFull && (
          <button type="button" className={item(full)} onClick={onFull} title={full ? 'יציאה ממסך מלא' : 'מסך מלא'} aria-label={full ? 'יציאה ממסך מלא' : 'מסך מלא'}>
            {full ? <Minimize className={icon} /> : <Maximize className={icon} />}
          </button>
        )}
        <Line />
        <button type="button" data-guide="ai" className={item(panel === 'ai')} aria-expanded={panel === 'ai'} onClick={() => onPanel('ai')}><Sparkles className={icon} /> AI</button>
        <button type="button" className={item(panel === 'trade')} aria-expanded={panel === 'trade'} onClick={() => onPanel('trade')}><PanelRight className={icon} /> עסקה</button>
      </div>
    </div>
  );
}
