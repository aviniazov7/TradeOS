import { Trash2 } from 'lucide-react';
import SelectDropdown from '../../shared/SelectDropdown';
import { INDICATORS, MAX_INDICATORS, cleanIndicator, indicatorType } from '../../../utils/replayPrefs';
import { REPLAY_TIMEFRAMES, TF_MS } from '../../../utils/replayMarket';
import { ColorField, Group, NumberField, Segments, panelTitle } from './fields';

/** A number or a choice of an indicator, with its name beside it. */
const Setting = ({ name, children }) => <div className="flex items-center gap-1.5 text-xs text-text-muted">{name}{children}</div>;

/**
 * Which indicators sit on which chart, with their numbers and colors.
 * @param index   the chart being worked in, which has the frame around it
 * @param onIndex work in another one
 */
export default function IndicatorPanel({ prefs, index, onIndex, onPanes, hasVolume }) {
  const panes = prefs.panes.slice(0, prefs.layout);
  const pane = panes[index];

  const change = (indicators) => onPanes(prefs.panes.map((p, i) => (i === index ? { ...p, indicators } : p)));
  const edit = (key, patch) => change(pane.indicators.map((x) => (x.key === key ? cleanIndicator({ ...x, ...patch }) : x)));
  const add = (id) => {
    const higher = REPLAY_TIMEFRAMES.find((tf) => TF_MS[tf] > TF_MS[pane.tf]) || pane.tf;
    change([...pane.indicators, cleanIndicator({ id, tf: TF_MS[pane.tf] < TF_MS['4H'] ? '4H' : higher })]);
  };
  const full = pane.indicators.length >= MAX_INDICATORS;

  return (
    <div className="space-y-5">
      {panes.length > 1 && (
        <section>
          <h4 className={`${panelTitle} mb-1.5`}>באיזה חלון</h4>
          <Segments label="חלון" value={index} onChange={onIndex} options={panes.map((p, i) => ({ value: i, label: <span dir="ltr">{p.tf}</span> }))} />
        </section>
      )}
      <Group title="אינדיקטורים" hint={full && `אפשר עד ${MAX_INDICATORS} אינדיקטורים בכל חלון.`}>
        {pane.indicators.map((item) => {
          const type = indicatorType(item.id);
          return (
            <div key={item.key} data-testid="replay-indicator" className="py-2 space-y-1.5">
              <div className="flex items-center gap-2.5 min-h-8">
                {item.color && <ColorField label={`צבע ${type.label}`} value={item.color} onChange={(color) => edit(item.key, { color })} />}
                <span className="flex-1 min-w-0 truncate text-sm text-text-primary">{type.label}</span>
                <button type="button" onClick={() => change(pane.indicators.filter((x) => x.key !== item.key))} title="הסרה" aria-label={`הסר ${type.label}`} className="w-7 h-7 shrink-0 grid place-items-center rounded-md text-text-muted hover:text-loss transition-colors cursor-pointer">
                  <Trash2 className="w-4 h-4" />
                </button>
              </div>
              {(type.params.length > 0 || type.tf) && (
                <div className="flex flex-wrap items-center gap-x-3 gap-y-1.5 pb-1">
                  {type.tf && (
                    <Setting name="טווח זמן">
                      <SelectDropdown compact ariaLabel={`טווח הזמן של ${type.label}`} value={item.tf} onChange={(tf) => edit(item.key, { tf })} className="w-[4.25rem]" triggerClassName="h-8"
                        options={REPLAY_TIMEFRAMES.filter((tf) => TF_MS[tf] >= TF_MS[pane.tf]).map((tf) => ({ value: tf, label: tf, dir: 'ltr' }))} />
                    </Setting>
                  )}
                  {type.params.map((p, i) => (
                    <Setting key={p.label} name={p.label}>
                      <NumberField label={`${type.label} ${p.label}`} value={item.params[i]} min={p.min} max={p.max} className="!w-11 !h-8 !px-1 !text-xs"
                        onCommit={(v) => edit(item.key, { params: item.params.map((x, j) => (j === i ? v : x)) })} />
                    </Setting>
                  ))}
                </div>
              )}
            </div>
          );
        })}
        {!full && (
          <SelectDropdown ariaLabel="הוספת אינדיקטור" value="" placeholder="+ הוספת אינדיקטור" onChange={add}
            options={INDICATORS.filter((x) => hasVolume || !x.volume).map((x) => ({ value: x.id, label: x.label }))}
            triggerClassName="h-11 !px-0 !border-0 !bg-transparent !shadow-none [&>span]:!text-accent-primary [&>span]:font-semibold" />
        )}
      </Group>
    </div>
  );
}
