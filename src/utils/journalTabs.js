// A crypto journal gets the exchange hub. A futures journal (which is also the
// forex and gold one) gets the brokers that send trades by themselves. A stock
// journal has neither. `positions` is the old open-positions tab; it lands on
// the same hub.
const TABS = {
  crypto: ['trades', 'exchange', 'analytics', 'calendar'],
  futures_cme: ['trades', 'broker', 'analytics', 'calendar'],
  stocks: ['trades', 'analytics', 'calendar'],
};
const CONNECTION_TABS = ['positions', 'exchange', 'broker'];

export const journalTabs = (assetClass) => TABS[assetClass] || TABS.crypto;

/** The tab where this journal connects to whoever holds its trades, or ''. */
export const connectionTab = (assetClass) => journalTabs(assetClass).find((id) => CONNECTION_TABS.includes(id)) || '';

/** The tab to show for `?tab=`. A link to one kind of connection opens the journal's own kind. */
export function resolveJournalTab(param, assetClass) {
  const requested = CONNECTION_TABS.includes(param) ? connectionTab(assetClass) : param;
  return journalTabs(assetClass).includes(requested) ? requested : 'trades';
}
