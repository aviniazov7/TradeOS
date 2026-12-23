import { GripVertical, RotateCcw } from 'lucide-react';
import SelectDropdown from '../../shared/SelectDropdown';
import { useMedia } from '../../terminal/terminalHooks';
import { CANDLE_TYPES, LOOK_PRESETS } from '../../../utils/replayPrefs';
import { WindowCount, WindowLayouts } from './WindowFields';
import { readChartColors } from './chartTheme';
import { ClockField, ColorField, Group, Row, Segments, Toggle } from './fields';

/** One candle that went up and one that went down, in the colors of a preset. */
const Candles = ({ up, down }) => (
  <svg viewBox="0 0 20 20" className="w-5 h-5" aria-hidden>
    <path d="M6 1v18" stroke={up} strokeWidth="1.5" /><rect x="3" y="5" width="6" height="10" rx="1" fill={up} />
    <path d="M14 1v18" stroke={down} strokeWidth="1.5" /><rect x="11" y="4" width="6" height="9" rx="1" fill={down} />
  </svg>
);

const Credit = ({ href, children }) => <a dir="ltr" href={href} target="_blank" rel="noopener noreferrer" className="whitespace-nowrap hover:text-accent-primary hover:underline">{children}</a>;

/** The windows, how the charts look, and what is marked on them by itself. */
export default function DisplayPanel({ prefs, setPrefs, onPanes }) {
  const many = useMedia('(min-width: 1024px)') && prefs.layout > 1;
  const { look, levels, news } = prefs;
  const setLook = (patch) => setPrefs({ look: { ...look, ...patch } });
  const setLevels = (patch) => setPrefs({ levels: { ...levels, ...patch } });
  const setNews = (patch) => setPrefs({ news: { ...news, ...patch } });
  const colors = readChartColors(look);
  return (
    <div className="space-y-5">
      <Group title="חלונות" hint={many && <>אפשר גם לגרור חלון לצד אחר מהנקודות <GripVertical aria-hidden className="inline w-3.5 h-3.5 -mx-0.5 align-[-3px]" /> שבפינה שלו.</>}>
        <Row label="כמה חלונות"><WindowCount short prefs={prefs} onChange={onPanes} className="w-40" /></Row>
        {many && <div className="py-3"><WindowLayouts prefs={prefs} onChange={onPanes} /></div>}
      </Group>
      <Group title="מראה הגרף">
        <Row label="סוג הנרות">
          <SelectDropdown compact ariaLabel="סוג הנרות" value={look.candles} onChange={(candles) => setLook({ candles })} options={CANDLE_TYPES} className="w-32" />
        </Row>
        <Row label="צבעים">
          <div role="group" aria-label="ערכת צבעים" className="flex gap-1.5">
            {LOOK_PRESETS.map((p) => {
              const on = p.up === look.up && p.down === look.down;
              return (
                <button key={p.id} type="button" aria-pressed={on} aria-label={p.label} title={p.label} onClick={() => setLook({ up: p.up, down: p.down })}
                  className={`w-9 h-8 grid place-items-center rounded-lg border transition-colors cursor-pointer ${on ? 'border-accent-primary bg-accent-primary/10' : 'border-border-primary hover:border-border-hover'}`}>
                  <Candles {...readChartColors({ ...look, up: p.up, down: p.down })} />
                </button>
              );
            })}
          </div>
        </Row>
        <Row label="נר עולה"><ColorField label="צבע נר עולה" value={colors.up} onChange={(up) => setLook({ up })} /></Row>
        <Row label="נר יורד"><ColorField label="צבע נר יורד" value={colors.down} onChange={(down) => setLook({ down })} /></Row>
        <Row label="רקע">
          {look.background && (
            <button type="button" onClick={() => setLook({ background: null })} title="חזרה לרקע של האתר" aria-label="חזרה לרקע של האתר" className="w-7 h-7 grid place-items-center rounded-md text-text-muted hover:text-text-primary transition-colors cursor-pointer">
              <RotateCcw className="w-3.5 h-3.5" />
            </button>
          )}
          <ColorField label="צבע רקע" value={colors.background} onChange={(background) => setLook({ background })} />
        </Row>
        <Toggle checked={look.grid} onChange={(grid) => setLook({ grid })}>קווי רשת</Toggle>
      </Group>
      <Group title="רמות שמסומנות לבד">
        <Toggle checked={levels.previous} onChange={(previous) => setLevels({ previous })}>גבוה ונמוך של אתמול</Toggle>
        <Toggle checked={levels.today} onChange={(today) => setLevels({ today })}>גבוה ונמוך של היום</Toggle>
        {levels.today && <Row label="היום נמדד עד"><ClockField label="עד איזו שעה למדוד את היום" value={levels.until} onCommit={(until) => setLevels({ until })} className="!w-20 !h-8" /></Row>}
      </Group>
      <Group title="חדשות כלכליות" hint={news.on && 'נתוני ארה״ב והחלטות ריבית, עד היום האחרון שבטבלה שלנו. מה שעוד לא יצא בסימולציה מוצג בלי התוצאה.'}>
        <Toggle checked={news.on} onChange={(on) => setNews({ on })}>לסמן על הגרף</Toggle>
        {news.on && (
          <Row label="אילו חדשות">
            <Segments label="אילו חדשות" value={news.all} onChange={(all) => setNews({ all })} options={[{ value: true, label: 'כולן' }, { value: false, label: 'רק החשובות' }]} className="[&>button]:flex-auto" />
          </Row>
        )}
        {news.on && <Toggle checked={news.attach} onChange={(attach) => setNews({ attach })}>להוסיף לבד לעסקה פתוחה</Toggle>}
      </Group>
      <Group title='הכפתור "יום הבא"'>
        <Row label="עוצר בשעה"><ClockField label="שעת הקפיצה ליום הבא" value={prefs.jump} onCommit={(jump) => setPrefs({ jump })} className="!w-20 !h-8" /></Row>
      </Group>
      {/* The licences of the chart library and of the news table ask for this. The full text is in /third-party-notices.txt. */}
      <div className="space-y-1 text-[11px] text-text-muted">
        <p>הגרפים מצוירים עם <Credit href="https://klinecharts.com">KLineChart</Credit>, על בסיס <Credit href="https://www.tradingview.com">TradingView Lightweight Charts</Credit></p>
        <p>
          נתוני החדשות: פרסומים רשמיים, דרך <Credit href="https://huggingface.co/datasets/ZipLime/us-economic-events">ZipLime (Apache-2.0)</Credit>, <Credit href="https://tradinglookup.com/economic-calendar/">TradingLookup (CC BY 4.0)</Credit> ו-<Credit href="https://forexuro.com">Forexuro (CC BY 4.0)</Credit>
        </p>
      </div>
    </div>
  );
}
