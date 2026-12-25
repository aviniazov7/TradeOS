// Renders real app screens with the public demo book, for the landing page
// screenshots. Dev only: `node scripts/capture-landing-shots.cjs`.
// No Firestore: every screen gets its data as props, login is logged out.
import '../../src/index.css';
import { createRoot } from 'react-dom/client';
import { LazyMotion, domAnimation } from 'framer-motion';
import { MemoryRouter } from 'react-router-dom';
import { LoggedOutAuth } from '../../src/contexts/AuthProvider';
import JournalAnalyticsTab from '../../src/components/journal/JournalAnalyticsTab';
import TradeTable from '../../src/components/journal/TradeTable';
import MonthlyCalendar from '../../src/components/journal/MonthlyCalendar';
import LoginPage from '../../src/components/auth/LoginPage';
import { buildPublicDemoTrades } from '../../src/utils/publicDemo';
import { computeDashboardStats } from '../../src/utils/dashboardStats';

const params = new URLSearchParams(location.search);
const view = params.get('view') || 'stats';
if (params.get('theme') === 'light') document.documentElement.setAttribute('data-theme', 'light');

const trades = buildPublicDemoTrades().map((t, i) => ({ ...t, tags: i % 3 ? ['breakout'] : ['news'] }));
const stats = computeDashboardStats(trades, 10000, 'all');
// The journal table prices CFDs from contract data the demo book doesn't
// carry, so that screen shows the crypto trades.
const newestFirst = trades
  .filter((t) => t.pair.endsWith('USDT'))
  .map((t) => ({ ...t, source: 'manual' }))
  .sort((a, b) => new Date(b.exitDate) - new Date(a.exitDate));
const noop = () => {};

const screens = {
  stats: (
    <JournalAnalyticsTab trades={trades} period="all" onPeriodChange={noop} stats={stats}
      activeJournal={{ initialBalance: 10000, exchange: '' }} balanceIsLive={false}
      displayedCurrentBalance={10000 + stats.totalPnL} onFilterJump={noop} onAddFirstTrade={noop} />
  ),
  journal: (
    <TradeTable trades={newestFirst.slice(0, 14)} allTrades={newestFirst} sort={{ key: 'date', dir: 'desc' }}
      onSortChange={noop} onEdit={noop} onDelete={noop} onShare={noop} accountBalance={10000 + stats.totalPnL} />
  ),
  calendar: <MonthlyCalendar trades={trades} journalName="יומן לדוגמה" />,
  login: <LoggedOutAuth><LoginPage /></LoggedOutAuth>,
};

createRoot(document.getElementById('root')).render(
  <LazyMotion features={domAnimation}>
    <MemoryRouter>
      <div className={view === 'login' ? '' : 'max-w-[1400px] mx-auto p-4 md:p-6 text-text-primary'}>
        {screens[view]}
      </div>
    </MemoryRouter>
  </LazyMotion>,
);
