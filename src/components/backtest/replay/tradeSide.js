import { TrendingDown, TrendingUp } from 'lucide-react';

/** How a direction is called and colored. */
export const tradeSide = (direction) => (direction === 'long'
  ? { name: 'לונג', Icon: TrendingUp, tint: 'bg-long/15 text-long', solid: 'bg-long text-white hover:bg-long/85' }
  : { name: 'שורט', Icon: TrendingDown, tint: 'bg-short/15 text-short', solid: 'bg-short text-white hover:bg-short/85' });
