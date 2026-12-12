import { createContext, useContext } from 'react';

// Backtest journals and the active one. The provider lives in BacktestProvider.jsx.
// Kept apart from the provider component, so neither module mixes
// components with other exports (React fast refresh).
export const BacktestContext = createContext(null);

export function useBacktestContext() {
  const ctx = useContext(BacktestContext);
  if (!ctx) throw new Error('useBacktestContext must be inside BacktestProvider');
  return ctx;
}
