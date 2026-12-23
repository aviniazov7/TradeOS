import { memo, useEffect, useRef } from 'react';
import { createReplayChart } from './replayChart';

const isTouch = () => Boolean(window.matchMedia?.('(pointer: coarse)').matches);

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
 * @param on      a stable object: the callbacks of createReplayChart with hover(id, point), indicator(id, key, what)
 *                and news(id, mark, pressed), and activate(id), press(id), register(id, chart | null)
 */
function ReplayPane({ replay, id, tf, indicators, look, hasVolume, trade, trades, levels, news, openNews, drawings, tool, active, movable, on }) {
  const box = useRef(null);
  const chart = useRef(null);

  useEffect(() => {
    const made = createReplayChart(box.current, {
      replay, timeframe: tf, look, reach: isTouch() ? 16 : 7,
      on: {
        ...on,
        hover: (point) => on.hover(id, point),
        indicator: (key, what) => on.indicator(id, key, what),
        news: (mark, pressed) => on.news(id, mark, pressed),
      },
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
  useEffect(() => { chart.current.setMovable(movable); }, [movable]);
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
    const el = box.current;
    const keep = (e) => e.stopPropagation();
    el.addEventListener('touchstart', keep, { passive: true });
    return () => el.removeEventListener('touchstart', keep);
  }, []);

  return (
    <section
      dir="ltr"
      aria-label={`גרף ${tf}`}
      aria-current={active ? 'true' : undefined}
      onPointerDownCapture={() => on.activate(id)}
      onFocusCapture={() => on.activate(id)}
      className="relative h-full min-w-0 min-h-0 overflow-hidden"
    >
      <div
        ref={box}
        data-testid={`replay-chart-${id}`}
        onPointerDownCapture={() => on.press(id)}
        onPointerLeave={() => chart.current?.leave()}
        className={`h-full touch-none ${tool ? 'cursor-crosshair' : ''}`}
      />
      {/* Over the chart, which would hide a border of its own. */}
      {active && <div aria-hidden data-testid="replay-active" className="absolute inset-0 z-[5] ring-1 ring-inset ring-accent-primary pointer-events-none" />}
    </section>
  );
}

export default memo(ReplayPane);
