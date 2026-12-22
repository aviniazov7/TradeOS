import { useCallback, useEffect, useRef, useState } from 'react';

/**
 * Drives a replay from the screen: play, pause, one step, jumps. Actions run
 * one after the other, and a held arrow key does not pile up steps.
 *
 * @param speed    candles per second while playing
 * @param stepTf   the size of one step
 * @param onError  a failed price request; playing has already stopped
 * @param onPause  playing stopped, whatever the reason
 */
export function useReplayPlayer(replay, { speed, stepTf, onError, onPause }) {
  const [view, setView] = useState(() => replay.state());
  const [playing, setPlaying] = useState(false);
  const [busy, setBusy] = useState(false);
  const live = useRef({ playing: false, looping: false, jobs: 0, last: Promise.resolve() });
  useEffect(() => { Object.assign(live.current, { speed, stepTf, onError, onPause }); });

  useEffect(() => replay.onChange(setView), [replay]);
  useEffect(() => {
    const now = live.current;
    return () => { now.playing = false; };
  }, []);

  const pause = useCallback(() => {
    if (!live.current.playing) return;
    live.current.playing = false;
    setPlaying(false);
    live.current.onPause?.();
  }, []);

  // Resolves to the job's answer, or null when it failed.
  const run = useCallback((job) => {
    const now = live.current;
    now.jobs += 1;
    now.last = now.last.then(async () => {
      // Most steps are answered from memory. A spinner only for the ones that are not.
      const slow = setTimeout(() => setBusy(true), 200);
      try {
        return await job();
      } catch (err) {
        pause();
        now.onError?.(err);
        return null;
      } finally {
        clearTimeout(slow);
        setBusy(false);
        now.jobs -= 1;
      }
    });
    return now.last;
  }, [pause]);

  const play = useCallback(async () => {
    const now = live.current;
    if (now.playing) return;
    now.playing = true;
    setPlaying(true);
    // Paused and started again within one candle: the first loop carries on.
    if (now.looping) return;
    now.looping = true;
    while (now.playing) {
      const startedAt = performance.now();
      const result = await run(() => replay.step(now.stepTf));
      // Stop when an order fills, a trade closes, or the present is reached.
      if (!result || result.stopped) break;
      const left = 1000 / now.speed - (performance.now() - startedAt);
      await new Promise((done) => { setTimeout(done, Math.max(0, left)); });
    }
    now.looping = false;
    pause();
  }, [replay, run, pause]);

  const act = useCallback((job) => { pause(); return run(job); }, [pause, run]);
  const nudge = useCallback((job) => (live.current.jobs > 1 ? null : act(job)), [act]);

  return {
    view,
    playing,
    busy,
    pause,
    toggle: useCallback(() => (live.current.playing ? pause() : play()), [pause, play]),
    forward: useCallback(() => nudge(() => replay.step(live.current.stepTf)), [nudge, replay]),
    back: useCallback(() => nudge(async () => replay.stepBack(live.current.stepTf)), [nudge, replay]),
    run: act,
  };
}
