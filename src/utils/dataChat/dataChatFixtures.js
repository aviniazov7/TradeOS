import { getSessionFromDate } from '../sessions';

// For the tests of the data chat: a made-up trader, the same in every time zone, and the
// questions traders ask. These are not anyone's trades.

export const NOW = new Date(2026, 11, 24, 14, 0);

const ASSETS = ['BTCUSDT', 'BTCUSDT', 'BTCUSDT', 'ETHUSDT', 'ETHUSDT', 'XAUUSD', 'XAUUSD', 'NAS100', 'SOLUSDT'];
const HOURS = [9, 10, 11, 11, 15, 16, 16, 17, 20, 23];
const NOTES = [
  'נכנסתי מוקדם בלי אישור', 'חיכיתי לריטסט, עבד טוב', 'סבלנות השתלמה', 'נכנסתי מפומו אחרי תנועה חזקה',
  'סגרתי מוקדם מדי', 'עקבתי אחרי התוכנית', 'הזזתי סטופ והפסדתי יותר',
];
const cents = (value) => Math.round(value * 100) / 100;

/** `count` closed trades that end the day before NOW, and one that is still open. */
export function sampleTrades(count = 96) {
  let seed = 7;
  const random = () => { seed = (seed * 16807) % 2147483647; return seed / 2147483647; };
  const pick = (list) => list[Math.floor(random() * list.length)];
  const trades = [];
  for (let i = 0; i < count; i += 1) {
    const day = 24 - Math.ceil((count - i) * 0.95 - 14 / 24);
    const hour = pick(HOURS);
    const minute = Math.floor(random() * 60);
    const entryDate = new Date(2026, 11, day, hour, minute);
    const exitDate = new Date(entryDate.getTime() + (20 + random() * 400) * 60000);
    if (exitDate > NOW) continue;
    const pair = pick(ASSETS);
    const direction = random() < 0.62 ? 'long' : 'short';
    const strategy = pick(['Wyckoff', 'Wyckoff', 'Order Block', 'Order Block', 'פריצה', '']);
    let chance = 0.52;
    if (pair === 'XAUUSD') chance -= 0.2;
    if (pair === 'BTCUSDT') chance += 0.1;
    if (strategy === 'Wyckoff') chance += 0.1;
    if (hour >= 20) chance -= 0.18;
    if (direction === 'short') chance -= 0.08;
    const win = random() < chance;
    const netPnl = cents(win ? 30 + random() * 110 : -(30 + random() * 70));
    const fees = cents(1 + random() * 3);
    trades.push({
      id: `s${i}`, status: 'closed', pair, direction, strategy, timeframe: pick(['15m', '1H', '4H']), entryDate, exitDate,
      session: getSessionFromDate(new Date(Date.UTC(2026, 11, day, hour, minute))),
      result: win ? 'win' : 'loss', pnl: netPnl + fees, netPnl, fees, entryPrice: 100, quantity: 10, stopLoss: direction === 'long' ? 94 : 106,
      mistakes: !win && random() < 0.5 ? [pick(['fomo_entry', 'moved_sl', 'revenge_trade'])] : [],
      tags: random() < 0.3 ? [pick(['planned', 'news', 'scalp'])] : [],
      emotionBefore: pick(['confident', 'neutral', 'fomo', 'fearful', '']),
      notes: random() < 0.5 ? pick(NOTES) : '',
      entryReason: random() < 0.3 ? 'שבירה של רמה חשובה' : '',
    });
  }
  return [...trades, { id: 'open', status: 'open', pair: 'ETHUSDT', direction: 'long', entryDate: new Date(2026, 11, 24, 12, 30) }];
}
