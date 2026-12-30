// A number before a noun. In Hebrew one is written in words and after the noun, so
// "1 עסקאות" is a mistake and "עסקה אחת" is right. Every count on the screen goes here.

/** "עסקה אחת", "0 עסקאות", "1,250 עסקאות". `one` is the whole text for a single item. */
export const countText = (n, one, many) => (n === 1 ? one : `${(n ?? 0).toLocaleString('en-US')} ${many}`);

export const tradesText = (n) => countText(n, 'עסקה אחת', 'עסקאות');
export const inTrades = (n) => (n === 1 ? 'בעסקה אחת' : `ב-${tradesText(n)}`);
export const positionsText = (n) => countText(n, 'פוזיציה אחת', 'פוזיציות');
export const daysText = (n) => (n === 2 ? 'יומיים' : countText(n, 'יום אחד', 'ימים'));
