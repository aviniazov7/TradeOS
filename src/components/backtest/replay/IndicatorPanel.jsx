import { Trash2 } from 'lucide-react';
import SelectDropdown from '../../shared/SelectDropdown';
import { INDICATORS, MAX_INDICATORS, cleanIndicator, indicatorType } from '../../../utils/replayPrefs';
import { REPLAY_TIMEFRAMES, TF_MS } from '../../../utils/replayMarket';
import { ColorField, NumberField, Segments, panelTitle } from './fields';

/**
 * Which indicators sit on which pane, with their numbers and colors.
 * @param index   the pane being worked in, which has the frame around it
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
  const options = INDICATORS.filter((x) => hasVolume || !x.volume).map((x) => ({ value: x.id, label: x.label }));

  return (
    <div className="space-y-3">
      {panes.length > 1 && (
        <div>
          <div className={`${panelTitle} mb-1.5`}>באיזה גרף</div>
          <Segments label="גרף" value={index} onChange={onIndex} options={panes.map((p, i) => ({ value: i, label: <span dir="ltr">{p.tf}</span> }))} />
        </div>
      )}
      <SelectDropdown
        ariaLabel="הוספת אינדיקטור" value="" placeholder={pane.indicators.length < MAX_INDICATORS ? '+ הוסף אינדיקטור' : `עד ${MAX_INDICATORS} אינדיקטורים לגרף`}
        onChange={(id) => pane.indicators.length < MAX_INDICATORS && add(id)} options={pane.indicators.length < MAX_INDICATORS ? options : []}
      />
      {pane.indicators.length === 0 && <p className="text-xs text-text-muted">אין אינדיקטורים על הגרף הזה.</p>}
      {pane.indicators.map((item) => {
        const type = indicatorType(item.id);
        return (
          <div key={item.key} data-testid="replay-indicator" className="rounded-xl border border-border-primary p-2.5 space-y-2">
            <div className="flex items-center gap-2">
              {item.color && <ColorField label={`צבע ${type.label}`} value={item.color} onChange={(color) => edit(item.key, { color })} />}
              <span className="flex-1 min-w-0 truncate text-sm font-semibold text-text-primary">{type.label}</span>
              <button type="button" onClick={() => change(pane.indicators.filter((x) => x.key !== item.key))} aria-label={`הסר ${type.label}`} className="p-1.5 rounded-lg text-text-muted hover:text-loss hover:bg-bg-tertiary transition-colors cursor-pointer">
                <Trash2 className="w-4 h-4" />
              </button>
            </div>
            {(type.params.length > 0 || type.tf) && (
              <div className="grid grid-cols-3 gap-2">
                {type.tf && (
                  <SelectDropdown compact label="טווח זמן" value={item.tf} onChange={(tf) => edit(item.key, { tf })} triggerClassName="h-8"
                    options={REPLAY_TIMEFRAMES.filter((tf) => TF_MS[tf] >= TF_MS[pane.tf]).map((tf) => ({ value: tf, label: tf, dir: 'ltr' }))} />
                )}
                {type.params.map((p, i) => (
                  <label key={p.label} className="block min-w-0">
                    <span className="block text-xs text-text-muted mb-1">{p.label}</span>
                    <NumberField label={`${type.label} ${p.label}`} value={item.params[i]} min={p.min} max={p.max} className="!h-8 !text-xs"
                      onCommit={(v) => edit(item.key, { params: item.params.map((x, j) => (j === i ? v : x)) })} />
                  </label>
                ))}
              </div>
            )}
          </div>
        );
      })}
    </div>
  );
}
