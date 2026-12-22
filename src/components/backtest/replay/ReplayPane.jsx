import { memo, useEffect, useRef } from 'react';
import { ArrowRightToLine } from 'lucide-react';
import SelectDropdown from '../../shared/SelectDropdown';
import { TIMEFRAME_OPTIONS } from '../../../utils/replayPrefs';
import { createReplayChart } from './replayChart';

const isTouch = () => Boolean(window.matchMedia?.('(pointer: coarse)').matches);

/**
 * One chart. Everything React knows about it is handed to the chart object;
 * the candles themselves never pass through React, so playing 20 candles a
 * second does not render the page 20 times a pane.
 *
 * @param tool  { id, name, color, magnet } while a drawing is being placed here
 * @param on    a stable object: the callbacks of createReplayChart with hover(index, point),
 *              and timeframe(index, tf), press(index), register(index, chart | null)
 */
function ReplayPane({ replay, index, tf, indicators, look, hasVolume, trade, trades, levels, drawings, tool, title, on, className = '' }) {
  const frame = useRef(null);
  const box = useRef(null);
  const chart = useRef(null);

  useEffect(() => {
    const made = createReplayChart(box.current, {
      replay, timeframe: tf, look, reach: isTouch() ? 16 : 7, on: { ...on, hover: (point) => on.hover(index, point) },
    });
    chart.current = made;
    on.register(index, made);
    const stop = replay.onChange(({ type }) => {
      if (type === 'tick') made.tick();
      else if (type === 'reset') made.reload();
    });
    return () => {
      stop();
      on.register(index, null);
      made.dispose();
      chart.current = null;
    };
    // The timeframe and the look have effects of their own below.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [replay, index, on]);

  useEffect(() => { chart.current.setLook(look); }, [look]);
  useEffect(() => {
    chart.current.setTimeframe(tf);
    chart.current.setIndicators(indicators, hasVolume);
  }, [tf, indicators, hasVolume]);
  useEffect(() => { chart.current.setTrade(trade); }, [trade]);
  useEffect(() => { chart.current.setTrades(trades); }, [trades]);
  useEffect(() => { chart.current.setLevels(levels); }, [levels]);
  useEffect(() => { chart.current.setDrawings(drawings); }, [drawings]);
  useEffect(() => {
    if (tool) chart.current.startDrawing(tool);
    else chart.current.cancelDrawing();
  }, [tool]);

  // The app's pull-to-refresh listens on the document. A finger moving the
  // chart down must not reload the page.
  useEffect(() => {
    const el = frame.current;
    const keep = (e) => e.stopPropagation();
    el.addEventListener('touchstart', keep, { passive: true });
    return () => el.removeEventListener('touchstart', keep);
  }, []);

  return (
    <div ref={frame} dir="ltr" className={`flex flex-col min-w-0 min-h-0 rounded-xl border border-border-primary overflow-hidden ${className}`}>
      <div className="flex items-center gap-2 h-9 px-1.5 shrink-0 border-b border-border-primary bg-bg-tertiary/40">
        <SelectDropdown compact ariaLabel={`טווח זמן של גרף ${index + 1}`} value={tf} onChange={(next) => on.timeframe(index, next)} options={TIMEFRAME_OPTIONS} className="w-[4.25rem] shrink-0" />
        <span className="flex-1 min-w-0 truncate text-xs font-semibold text-text-secondary">{title}</span>
        <button type="button" onClick={() => chart.current?.toEnd()} title="לנר האחרון" aria-label="לנר האחרון" className="w-7 h-7 shrink-0 grid place-items-center rounded-md text-text-muted hover:text-text-primary hover:bg-bg-tertiary transition-colors cursor-pointer">
          <ArrowRightToLine className="w-4 h-4" />
        </button>
      </div>
      <div
        ref={box}
        data-testid={`replay-chart-${index}`}
        onPointerDownCapture={() => on.press(index)}
        onPointerLeave={() => on.hover(index, null)}
        className={`relative flex-1 min-h-0 touch-none ${tool ? 'cursor-crosshair' : ''}`}
      />
    </div>
  );
}

export default memo(ReplayPane);
