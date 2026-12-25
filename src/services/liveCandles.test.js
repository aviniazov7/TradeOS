// @vitest-environment happy-dom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

vi.mock('./exchangeService', () => ({ fetchCandles: vi.fn() }));

import { followCandles } from './liveCandles';

let sockets;
class FakeSocket {
  static OPEN = 1;

  constructor(url) { this.url = url; this.readyState = 0; this.sent = []; sockets.push(this); }

  send(text) { this.sent.push(JSON.parse(text)); }

  close() { this.readyState = 3; this.closed = true; }

  opens() { this.readyState = 1; this.onopen(); }

  says(topic, ...rows) { this.onmessage({ data: JSON.stringify({ topic, data: rows }) }); }
}
const row = (over = {}) => ({ start: 1000, open: '10', high: '12', low: '9', close: '11', volume: '3', confirm: false, ...over });
const bitcoin = { id: 'bybit', category: 'linear', symbol: 'BTCUSDT' };
let hidden;
const look = (away) => { hidden = away; document.dispatchEvent(new Event('visibilitychange')); };

describe('the candle that is forming now', () => {
  let on;
  let stop;
  const follow = (source = bitcoin, tf = '15m') => { stop = followCandles({ source, tf, ...on }); return sockets.at(-1); };

  beforeEach(() => {
    sockets = [];
    hidden = false;
    vi.useFakeTimers({ now: 0 });
    vi.stubGlobal('WebSocket', FakeSocket);
    Object.defineProperty(document, 'hidden', { configurable: true, get: () => hidden });
    on = { onCandle: vi.fn(), onMissed: vi.fn(), onLive: vi.fn() };
  });
  afterEach(() => {
    stop();
    vi.unstubAllGlobals();
    vi.useRealTimers();
    delete document.hidden;
  });

  it('comes from the stream of the exchange', () => {
    const socket = follow();
    expect(socket.url).toBe('wss://stream.bybit.com/v5/public/linear');
    socket.opens();
    expect(socket.sent).toEqual([{ op: 'subscribe', args: ['kline.15.BTCUSDT'] }]);
    // What closed between the history and now.
    expect(on.onMissed).toHaveBeenCalledTimes(1);
    expect(on.onLive).not.toHaveBeenCalled();
    socket.says('kline.15.BTCUSDT', row());
    expect(on.onLive.mock.calls).toEqual([[true]]);
    expect(on.onCandle).toHaveBeenCalledWith({ t: 1000, o: 10, h: 12, l: 9, c: 11, v: 3 });
    socket.says('kline.60.BTCUSDT', row());
    socket.says('kline.15.BTCUSDT', row({ close: 'soon' }));
    socket.onmessage({ data: 'pong' });
    expect(on.onCandle).toHaveBeenCalledTimes(1);
    vi.advanceTimersByTime(20_000);
    expect(socket.sent.at(-1)).toEqual({ op: 'ping' });
  });

  it('is asked for while there is no stream, and the stream is tried again', () => {
    const first = follow();
    first.onerror();
    expect(first.closed).toBe(true);
    vi.advanceTimersByTime(1000);
    expect(sockets).toHaveLength(2);
    sockets[1].onclose();
    vi.advanceTimersByTime(1999);
    expect(sockets).toHaveLength(2);
    vi.advanceTimersByTime(1);
    expect(sockets).toHaveLength(3);
    vi.advanceTimersByTime(8000);
    expect(on.onMissed).toHaveBeenCalled();
    // Once it streams, nobody asks.
    sockets.at(-1).opens();
    sockets.at(-1).says('kline.15.BTCUSDT', row());
    on.onMissed.mockClear();
    vi.advanceTimersByTime(60_000);
    expect(on.onMissed).not.toHaveBeenCalled();
    // It broke: said at once, and what was missed is asked for when it is back.
    sockets.at(-1).onclose();
    expect(on.onLive.mock.calls.at(-1)).toEqual([false]);
    vi.advanceTimersByTime(1000);
    sockets.at(-1).opens();
    expect(on.onMissed).toHaveBeenCalledTimes(1);
  });

  it('rests while the page is hidden', () => {
    const socket = follow();
    socket.opens();
    socket.says('kline.15.BTCUSDT', row());
    look(true);
    expect(socket.closed).toBe(true);
    on.onMissed.mockClear();
    vi.advanceTimersByTime(10 * 60_000);
    expect(sockets).toHaveLength(1);
    expect(on.onMissed).not.toHaveBeenCalled();
    look(false);
    expect(on.onMissed).toHaveBeenCalledTimes(1);
    expect(sockets).toHaveLength(2);
  });

  it('is asked for once a minute anywhere else', () => {
    follow({ id: 'worker', asset: 'stocks', symbol: 'EURUSD=X' }, '1H');
    expect(sockets).toEqual([]);
    vi.advanceTimersByTime(3 * 60_000);
    expect(on.onMissed).toHaveBeenCalledTimes(3);
    look(true);
    vi.advanceTimersByTime(5 * 60_000);
    expect(on.onMissed).toHaveBeenCalledTimes(3);
    look(false);
    expect(on.onMissed).toHaveBeenCalledTimes(4);
    // A glance at another window is not a reason to ask again.
    look(true);
    look(false);
    expect(on.onMissed).toHaveBeenCalledTimes(4);
    expect(on.onLive).not.toHaveBeenCalled();
  });

  it('ends when it is told to', () => {
    const socket = follow();
    socket.opens();
    stop();
    expect(socket.closed).toBe(true);
    vi.advanceTimersByTime(5 * 60_000);
    look(true);
    look(false);
    expect(sockets).toHaveLength(1);
    expect(on.onMissed).toHaveBeenCalledTimes(1);
  });
});
