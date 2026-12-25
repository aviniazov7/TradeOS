import { Component, Suspense, useMemo } from 'react';
import { lazyWithChunkReload as lazy } from '../../utils/chunkReload';
import { isDemoTrade } from '../../utils/demoData';
import { tradeMarket, tradeTimes } from '../../utils/tradeChart';

const TradeChart = lazy(() => import('./TradeChart'));

/** The chart is an extra. When it breaks, the details of the trade stay. */
class Alone extends Component {
  state = { broken: false };

  static getDerivedStateFromError() { return { broken: true }; }

  render() { return this.state.broken ? <Line>הגרף לא זמין כרגע.</Line> : this.props.children; }
}

function Line({ children }) {
  return <p data-testid="trade-chart-none" className="mb-3 rounded-xl border border-border-primary/60 bg-bg-tertiary/60 px-4 py-2.5 text-xs text-text-muted">{children}</p>;
}

/**
 * The chart in the details of a trade, or a word on why there is none.
 * @param onPrice see TradeChart
 */
export default function TradeChartCard({ trade, onPrice }) {
  const market = useMemo(() => tradeMarket(trade), [trade]);
  const times = useMemo(() => tradeTimes(trade), [trade]);
  // The prices of the demo trades are made up.
  if (!times || isDemoTrade(trade)) return null;
  if (!market) return <Line>אין גרף ל-<bdi>{trade.pair || trade.symbol}</bdi>, כי אין לנו מקור מחירים לנכס הזה.</Line>;
  return (
    <Alone>
      <Suspense fallback={<div aria-hidden className="mb-3 -mx-2.5 sm:mx-0 h-[306px] sm:h-[366px] rounded-xl border border-border-primary/60 bg-bg-tertiary/60" />}>
        <TradeChart trade={trade} market={market} times={times} onPrice={onPrice} />
      </Suspense>
    </Alone>
  );
}
