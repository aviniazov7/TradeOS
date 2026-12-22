import SelectDropdown from '../../shared/SelectDropdown';
import LayoutIcon from '../../terminal/LayoutIcon';
import { useMedia } from '../../terminal/terminalHooks';
import { CANDLE_TYPES, LOOK_PRESETS, MAX_PANES, TIMEFRAME_OPTIONS, currentLayout, layoutsFor } from '../../../utils/replayPrefs';
import { areaRects, defaultSizes, gridTemplate, gridTemplateAreas } from '../../../utils/terminalLayout';
import { readChartColors } from './chartTheme';
import { ClockField, ColorField, Segments, Toggle, panelTitle } from './fields';

/** How many charts, where each one sits, and its timeframe. A phone shows one chart at a time, so there it is a plain list. */
export function PanesField({ prefs, onChange, hint }) {
  const wide = useMedia('(min-width: 1024px)');
  const count = prefs.layout;
  const layout = currentLayout(prefs);
  const map = { gridTemplateAreas: gridTemplateAreas(layout), gridTemplateColumns: gridTemplate(defaultSizes(layout).cols) };
  return (
    <div className="space-y-2">
      <Segments label="כמה גרפים" value={count} onChange={(next) => onChange({ layout: next })}
        options={Array.from({ length: MAX_PANES }, (_, i) => ({ value: i + 1, label: i ? `${i + 1} גרפים` : 'גרף אחד' }))} />
      {wide && count > 1 && (
        <div role="group" aria-label="סידור הגרפים" className="flex gap-1">
          {layoutsFor(count).map((l) => (
            <button key={l.id} type="button" aria-pressed={l.id === layout.id} aria-label={l.label} title={l.label} onClick={() => onChange({ arrange: { ...prefs.arrange, [count]: l.id } })}
              className={`w-9 h-8 grid place-items-center rounded-lg transition-colors cursor-pointer ${l.id === layout.id ? 'bg-accent-primary/15 text-accent-primary' : 'text-text-muted hover:text-text-primary hover:bg-bg-tertiary'}`}>
              <LayoutIcon layout={l} />
            </button>
          ))}
        </div>
      )}
      <div dir="ltr" className={`grid gap-1.5 ${wide ? 'max-w-80 auto-rows-[2.25rem]' : 'grid-cols-4'}`} style={wide ? map : undefined}>
        {areaRects(layout).map(({ index, area }) => (
          <div key={index} style={wide ? { gridArea: area } : undefined}>
            <SelectDropdown compact ariaLabel={`טווח זמן של גרף ${index + 1}`} value={prefs.panes[index].tf} options={TIMEFRAME_OPTIONS} className="h-full" triggerClassName="h-full min-h-9"
              onChange={(tf) => onChange({ panes: prefs.panes.map((x, j) => (j === index ? { ...x, tf } : x)) })} />
          </div>
        ))}
      </div>
      {wide && count > 1 && hint && <p className="text-[11px] text-text-muted">{hint}</p>}
    </div>
  );
}

const Credit = ({ href, children }) => <a href={href} target="_blank" rel="noopener noreferrer" className="hover:text-accent-primary hover:underline">{children}</a>;

/** Charts, colors, and the levels marked by themselves. */
export default function DisplayPanel({ prefs, setPrefs, onPanes }) {
  const { look, levels } = prefs;
  const setLook = (patch) => setPrefs({ look: { ...look, ...patch } });
  const setLevels = (patch) => setPrefs({ levels: { ...levels, ...patch } });
  const colors = readChartColors(look);
  return (
    <div className="space-y-4">
      <section className="space-y-2">
        <h4 className={panelTitle}>גרפים</h4>
        <PanesField prefs={prefs} onChange={onPanes} hint="אפשר גם לגרור גרף למקום אחר, מהנקודות שבפינה שלו." />
      </section>
      <section className="space-y-2">
        <h4 className={panelTitle}>צבעי הנרות</h4>
        <div className="grid grid-cols-2 gap-1.5">
          {LOOK_PRESETS.map((p) => {
            const on = p.up === look.up && p.down === look.down;
            const shown = readChartColors({ ...look, up: p.up, down: p.down });
            return (
              <button key={p.id} type="button" aria-pressed={on} onClick={() => setLook({ up: p.up, down: p.down })}
                className={`h-9 px-2.5 inline-flex items-center gap-1.5 rounded-lg border text-xs font-semibold transition-colors cursor-pointer ${on ? 'border-accent-primary text-text-primary' : 'border-border-primary text-text-secondary hover:text-text-primary'}`}>
                <span className="w-2 h-4 rounded-sm shrink-0" style={{ background: shown.up }} />
                <span className="w-2 h-4 rounded-sm shrink-0" style={{ background: shown.down }} />
                <span className="truncate">{p.label}</span>
              </button>
            );
          })}
        </div>
        <div className="flex items-center gap-4 text-xs text-text-muted">
          <span className="inline-flex items-center gap-1.5"><ColorField label="צבע נר עולה" value={colors.up} onChange={(up) => setLook({ up })} /> עולה</span>
          <span className="inline-flex items-center gap-1.5"><ColorField label="צבע נר יורד" value={colors.down} onChange={(down) => setLook({ down })} /> יורד</span>
          <span className="inline-flex items-center gap-1.5"><ColorField label="צבע רקע" value={colors.background} onChange={(background) => setLook({ background })} /> רקע</span>
        </div>
        {look.background && <button type="button" className="text-xs text-accent-primary hover:underline cursor-pointer" onClick={() => setLook({ background: null })}>חזרה לרקע של האתר</button>}
        <SelectDropdown ariaLabel="סוג הנרות" value={look.candles} onChange={(candles) => setLook({ candles })} options={CANDLE_TYPES} />
        <Toggle checked={look.grid} onChange={(grid) => setLook({ grid })}>קווי רשת</Toggle>
      </section>
      <section className="space-y-1.5">
        <h4 className={panelTitle}>רמות שמסומנות לבד</h4>
        <Toggle checked={levels.previous} onChange={(previous) => setLevels({ previous })}>גבוה ונמוך של אתמול</Toggle>
        <Toggle checked={levels.today} onChange={(today) => setLevels({ today })}>גבוה ונמוך של היום</Toggle>
        {levels.today && (
          <div className="flex items-center justify-between gap-3 text-sm text-text-secondary">
            עד השעה <ClockField label="עד איזו שעה למדוד את היום" value={levels.until} onCommit={(until) => setLevels({ until })} className="!w-20" />
          </div>
        )}
      </section>
      <section>
        <div className="flex items-center justify-between gap-3 text-sm text-text-secondary">
          השעה של כפתור "יום הבא" <ClockField label="שעת הקפיצה ליום הבא" value={prefs.jump} onCommit={(jump) => setPrefs({ jump })} className="!w-20" />
        </div>
      </section>
      {/* The licence of the chart library asks for this. The full text is in /third-party-notices.txt. */}
      <p className="text-[11px] text-text-muted">
        הגרפים מצוירים עם <Credit href="https://klinecharts.com">KLineChart</Credit>, על בסיס <Credit href="https://www.tradingview.com">TradingView Lightweight Charts</Credit>
      </p>
    </div>
  );
}
