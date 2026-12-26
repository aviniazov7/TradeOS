// The candle that is forming now, for the chart of an open trade. Bybit pushes
// it to the browser. Every other source is asked again, once a minute.

import { BYBIT_CODE } from './replayCandles';

const STREAM = { linear: 'wss://stream.bybit.com/v5/public/linear', spot: 'wss://stream.bybit.com/v5/public/spot' };
const ASK_MS = 60_000;
// While the stream is not there, the exchange is asked like the others, more often.
const ASK_WITHOUT_STREAM_MS = 10_000;
// Bybit closes a quiet connection after half a minute.
const PING_MS = 20_000;

function readCandle({ start, open, high, low, close, volume }) {
  const candle = { t: Number(start), o: Number(open), h: Number(high), l: Number(low), c: Number(close), v: Number(volume) };
  return [candle.t, candle.o, candle.h, candle.l, candle.c].every(Number.isFinite) ? candle : null;
}

/**
 * Follow the last candle of a symbol. Stops by itself while the page is hidden.
 * @param source   from tradeMarket
 * @param tf       timeframe of the candles
 * @param onCandle (candle) it changed, or the next one began
 * @param onMissed () candles may have been missed: ask for the last ones again
 * @param onLive   (boolean) the stream is there, or not
 * @returns stop()
 */
export function followCandles({ source, tf, onCandle, onMissed, onLive }) {
  const streamed = source.id === 'bybit' && Boolean(STREAM[source.category]) && Boolean(BYBIT_CODE[tf]);
  const topic = streamed ? `kline.${BYBIT_CODE[tf]}.${source.symbol}` : '';
  let stopped = false;
  let socket = null;
  let live = false;
  let tries = 0;
  let askedAt = Date.now();
  const timers = {};

  const setLive = (value) => {
    if (live === value) return;
    live = value;
    onLive?.(value);
  };
  const ask = () => { askedAt = Date.now(); onMissed(); };

  function drop() {
    clearInterval(timers.ping);
    clearTimeout(timers.again);
    const old = socket;
    socket = null;
    setLive(false);
    if (old) {
      old.onopen = old.onmessage = old.onclose = old.onerror = null;
      try { old.close(); } catch { /* it was closed already */ }
    }
  }
  function again() {
    drop();
    if (stopped || document.hidden) return;
    timers.again = setTimeout(connect, Math.min(30_000, 1000 * 2 ** tries));
    tries += 1;
  }
  function connect() {
    if (!streamed || stopped || socket || document.hidden) return;
    try {
      socket = new WebSocket(STREAM[source.category]);
    } catch {
      again();
      return;
    }
    const mine = socket;
    const send = (message) => { if (mine.readyState === WebSocket.OPEN) mine.send(JSON.stringify(message)); };
    mine.onopen = () => {
      send({ op: 'subscribe', args: [topic] });
      timers.ping = setInterval(() => send({ op: 'ping' }), PING_MS);
      // Between the history and the first message there is a gap.
      ask();
    };
    mine.onmessage = ({ data }) => {
      let message;
      try { message = JSON.parse(data); } catch { return; }
      if (message.topic !== topic) return;
      tries = 0;
      setLive(true);
      for (const row of message.data || []) {
        const candle = readCandle(row);
        if (candle) onCandle(candle);
      }
    };
    mine.onclose = again;
    mine.onerror = again;
  }

  function look() {
    if (document.hidden) { drop(); return; }
    if (Date.now() - askedAt >= (streamed ? ASK_WITHOUT_STREAM_MS : ASK_MS)) ask();
    connect();
  }
  timers.ask = setInterval(() => {
    if (!document.hidden && !live && Date.now() - askedAt >= (streamed ? ASK_WITHOUT_STREAM_MS : ASK_MS) - 500) ask();
  }, streamed ? ASK_WITHOUT_STREAM_MS : ASK_MS);
  document.addEventListener('visibilitychange', look);
  connect();

  return () => {
    stopped = true;
    clearInterval(timers.ask);
    document.removeEventListener('visibilitychange', look);
    drop();
  };
}
