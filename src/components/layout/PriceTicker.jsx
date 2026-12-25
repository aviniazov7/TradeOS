import { formatPrice, formatPercent } from '../../utils/formatters';
import { TrendingUp, TrendingDown, RefreshCw } from 'lucide-react';
import TickerLogo from './TickerLogo';

/**
 * Quotes in one part of the moving strip. The strip is thousands of pixels wide, and
 * Safari on a phone draws a surface of that size in tiles that go blank while the page
 * scrolls. Each part is a small surface of its own (.ticker-part), and the strip only moves
 * them.
 */
const PART = 4;

/** @param ticker from useTicker */
export default function PriceTicker({ ticker }) {
  const { items, view, retryAll } = ticker;
  const retryButton = (label) => (
    <button
      type="button"
      onClick={retryAll}
      className="flex items-center gap-1 px-2 h-6 rounded-md text-xs text-text-secondary hover:text-text-primary hover:bg-white/5 transition-colors cursor-pointer shrink-0"
    >
      <RefreshCw className="w-3 h-3" aria-hidden />
      {label}
    </button>
  );

  if (view.state !== 'ready') {
    if (view.state === 'loading') {
      return (
        <div className="flex items-center gap-6" dir="ltr">
          {[1, 2, 3, 4].map((i) => (
            <div key={i} className="flex items-center gap-2">
              <div className="w-8 h-3 bg-bg-tertiary rounded animate-pulse" />
              <div className="w-14 h-3 bg-bg-tertiary rounded animate-pulse" />
            </div>
          ))}
        </div>
      );
    }
    // Every feed came back empty — say so and offer a retry instead of an
    // endless "loading" (the feeds keep polling on their own as well).
    return (
      <div className="flex items-center justify-center gap-2 h-full" role="status">
        <span className="text-xs text-text-muted">המחירים לא זמינים כרגע</span>
        {retryButton('נסה שוב')}
      </div>
    );
  }

  // Keep the scroll speed constant per item regardless of how many show — a
  // fixed CSS duration made an 8-item futures-only ticker crawl. ~4s/item
  // matches the original crypto speed.
  const scrollDuration = Math.max(30, items.length * 4);
  const parts = Array.from({ length: Math.ceil(items.length / PART) }, (_, p) => items.slice(p * PART, (p + 1) * PART));

  const renderItem = (item, index) => {
    const { data } = item;
    const isPositive = data.change24h >= 0;
    return (
      <div key={`${item.key}-${index}`} className="flex items-center gap-2 px-4 whitespace-nowrap">
        <TickerLogo kind={item.kind} symbol={item.symbol} className="w-6 h-6" />
        <span className="text-xs font-bold text-text-primary">{item.label}</span>
        <span className="text-xs text-text-secondary">${formatPrice(data.price)}</span>
        <span className={`flex items-center gap-0.5 text-xs font-medium ${isPositive ? 'text-profit' : 'text-loss'}`}>
          {isPositive ? <TrendingUp className="w-3 h-3" /> : <TrendingDown className="w-3 h-3" />}
          {formatPercent(data.change24h)}
        </span>
      </div>
    );
  };

  return (
    <div className="overflow-hidden h-full flex items-center gap-1" dir="ltr">
      {/* Some feed failed (e.g. crypto down, only gold in) — let the user retry
          it. Placed first so the marquee's max-content width can't push it out. */}
      {view.showRetry && retryButton('רענן')}
      {view.scroll ? (
        // shrink-0 is load-bearing: the animation moves the strip by 50% of ITS
        // OWN width (one copy of the list). As a flex child it could otherwise
        // shrink to the container width, and the strip would crawl half a
        // screen per cycle instead of half the list.
        <div className="ticker-scroll shrink-0" style={{ animationDuration: `${scrollDuration}s` }}>
          {[0, 1].map((copy) => parts.map((part, p) => (
            <div key={`${copy}-${p}`} className="ticker-part">
              {part.map((item, i) => renderItem(item, `${copy}-${i}`))}
            </div>
          )))}
        </div>
      ) : (
        // Too few quotes to loop — show them once, without the marquee.
        <div className="flex items-center min-w-0 overflow-hidden">
          {items.map((item, i) => renderItem(item, i))}
        </div>
      )}
    </div>
  );
}
