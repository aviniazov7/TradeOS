import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { createDelayedSaver } from './delayedSaver';

describe('createDelayedSaver', () => {
  beforeEach(() => vi.useFakeTimers());
  afterEach(() => vi.useRealTimers());

  it('writes the last version once, however many changes there were', () => {
    const write = vi.fn();
    const saver = createDelayedSaver(write, { soon: 1000, later: 30000 });
    for (let i = 1; i <= 50; i += 1) saver.save(i);
    vi.advanceTimersByTime(29999);
    expect(write).not.toHaveBeenCalled();
    vi.advanceTimersByTime(1);
    expect(write.mock.calls).toEqual([[50]]);
  });

  it('is not pushed back by changes that keep coming', () => {
    const write = vi.fn();
    const saver = createDelayedSaver(write, { soon: 1000, later: 30000 });
    for (let i = 0; i < 40; i += 1) { saver.save(i); vi.advanceTimersByTime(1000); }
    expect(write.mock.calls).toEqual([[29]]);
  });

  it('writes an urgent change after a moment, and nothing twice', () => {
    const write = vi.fn();
    const saver = createDelayedSaver(write, { soon: 1000, later: 30000 });
    saver.save('step');
    saver.save('trade', true);
    vi.advanceTimersByTime(1000);
    expect(write.mock.calls).toEqual([['trade']]);
    vi.advanceTimersByTime(60000);
    saver.flush();
    expect(write).toHaveBeenCalledTimes(1);
  });

  it('writes what is waiting when asked to', () => {
    const write = vi.fn();
    const saver = createDelayedSaver(write);
    saver.save('place');
    saver.flush();
    expect(write.mock.calls).toEqual([['place']]);
  });
});
