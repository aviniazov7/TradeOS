import { memo, useEffect, useRef } from 'react';
import { ArrowRightToLine, GripVertical } from 'lucide-react';
import SelectDropdown from '../../shared/SelectDropdown';
import { TIMEFRAME_OPTIONS } from '../../../utils/replayPrefs';
import { createReplayChart } from './replayChart';

const isTouch = () => Boolean(window.matchMedia?.('(pointer: coarse)').matches);
// Focus stays where it was, so the arrow keys go on moving the simulation after a drag.
const keepFocus = (e) => e.preventDefault();

/**
 * One chart. Everything React knows about it is handed to the chart object;
 * the candles themselves never pass through React, so playing 20 candles a
 * second does not render the page 20 times a pane.
 *
 * @param id      stays with the chart when it moves to another place
 * @param tool    { id, name, color, magnet } while a drawing is being placed here
 * @param active  the chart being worked in: it has a frame around it
 * @param news    economic news of the symbol, and `openNews` is the key of the mark whose card is open
 * @param movable it can be dragged to another place (see ResizableGrid)
 * @param on      a stable object: the callbacks of createReplayChart with hover(id, point) and news(id, mark, pressed),
 *                and activate(id), timeframe(id, tf), press(id), register(id, chart | null)
 */
function ReplayPane({ replay, id, tf, indicators, look, hasVolume, trade, trades, levels, news, openNews, drawings, tool, title, active, movable, on }) {
  const frame = useRef(null);
  const box = useRef(null);
  const chart = useRef(null);

  useEffect(() => {
    const made = createReplayChart(box.current, {
      replay, timeframe: tf, look, reach: isTouch() ? 16 : 7,
      on: { ...on, hover: (point) => on.hover(id, point), news: (mark, pressed) => on.news(id, mark, pressed) },
    });
    chart.current = made;
    on.register(id, made);
    const stop = replay.onChange(({ type }) => {
      if (type === 'tick') made.tick();
      else if (type === 'reset') made.reload();
    });
    return () => {
      stop();
      on.register(id, null);
      made.dispose();
      chart.current = null;
    };
    // The timeframe and the look have effects of their own below.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [replay, id, on]);

  useEffect(() => { chart.current.setLook(look); }, [look]);
  useEffect(() => {
    chart.current.setTimeframe(tf);
    chart.current.setIndicators(indicators, hasVolume);
  }, [tf, indicators, hasVolume]);
  useEffect(() => { chart.current.setTrade(trade); }, [trade]);
  useEffect(() => { chart.current.setTrades(trades); }, [trades]);
  useEffect(() => { chart.current.setLevels(levels); }, [levels]);
  useEffect(() => { chart.current.setNews(news, openNews); }, [news, openNews]);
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
    <section
      ref={frame}
      dir="ltr"
      aria-label={`גרף ${tf}`}
      aria-current={active ? 'true' : undefined}
      onPointerDownCapture={() => on.activate(id)}
      onFocusCapture={() => on.activate(id)}
      className={`h-full flex flex-col min-w-0 min-h-0 rounded-xl border overflow-hidden ${active ? 'border-accent-primary ring-1 ring-accent-primary' : 'border-border-primary'}`}
    >
      <div data-guide="window" className="flex items-center gap-1.5 h-9 px-1.5 shrink-0 border-b border-border-primary bg-bg-tertiary/40">
        {movable && (
          <button type="button" data-grip onMouseDown={keepFocus} title="גרירה מעבירה את החלון למקום אחר" aria-label="העברת החלון למקום אחר, בגרירה או בחצים"
            className="w-5 h-7 -mr-0.5 shrink-0 grid place-items-center rounded-md text-text-muted hover:text-text-primary transition-colors touch-none cursor-grab">
            <GripVertical className="w-4 h-4" />
          </button>
        )}
        <SelectDropdown compact ariaLabel="טווח הזמן של הגרף" value={tf} onChange={(next) => on.timeframe(id, next)} options={TIMEFRAME_OPTIONS} className="w-[4.25rem] shrink-0" />
        <span {...(movable ? { 'data-grip': '', onMouseDown: keepFocus } : {})} className={`flex-1 min-w-0 self-stretch flex items-center text-xs font-semibold text-text-secondary ${movable ? 'touch-none select-none cursor-grab' : ''}`}>
          <span className="truncate">{title}</span>
        </span>
        <button type="button" onClick={() => chart.current?.toEnd()} title="לנר האחרון" aria-label="לנר האחרון" className="w-7 h-7 shrink-0 grid place-items-center rounded-md text-text-muted hover:text-text-primary hover:bg-bg-tertiary transition-colors cursor-pointer">
          <ArrowRightToLine className="w-4 h-4" />
        </button>
      </div>
      <div
        ref={box}
        data-testid={`replay-chart-${id}`}
        onPointerDownCapture={() => on.press(id)}
        onPointerLeave={() => { chart.current?.leave(); on.hover(id, null); }}
        className={`relative flex-1 min-h-0 touch-none ${tool ? 'cursor-crosshair' : ''}`}
      />
    </section>
  );
}

export default memo(ReplayPane);
