import { useEffect, useMemo, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import { m } from 'framer-motion';
import { pageVariants, pageTransition } from '../../utils/animations';
import { useAuth } from '../../contexts/AuthContext';
import { useJournalContext } from '../../contexts/JournalContext';
import { useTrades } from '../../hooks/useTrades';
import { useLinkedExchangeBalance } from '../../hooks/useLinkedExchangeBalance';
import { useDashboardStats } from '../../hooks/useDashboardStats';
import { useRoomBelow } from '../../hooks/useRoomBelow';
import { setAccessibilityPlace } from '../../utils/accessibilityPlace';
import { isClosedTrade } from '../../utils/calculations';
import { LRM } from '../../utils/formatters';
import PageHeader from '../shared/PageHeader';
import AgentAvatar from '../shared/AgentAvatar';
import AIChat from './AIChat';
import DataChat from './DataChat';
import ChartAnalyzer from './ChartAnalyzer';
import AnalystTab from './AnalystTab';

const TABS = [
  { id: 'chat', label: 'צ׳אט' },
  { id: 'data', label: 'הנתונים שלי' },
  { id: 'analyze', label: 'ניתוח גרפים' },
  { id: 'analyst', label: 'האנליסט שלך' },
];

const fmtK = (v) => {
  const a = Math.abs(v);
  const body = a >= 1000 ? `$${(a / 1000).toFixed(1)}K` : `$${a.toFixed(0)}`;
  return `${LRM}${v >= 0 ? '+' : '-'}${body}`;
};

// One clean page like the rest of the app: the shared header (with the tabs in
// it, as on the news and market pages) and the selected tool filling the rest
// of the screen. The trader's own numbers sit in one quiet line instead of a
// row of cards — they're on the home page already. A phone and a tablet have no
// room for that line. On a phone the header is as small as the journal's, and the
// tool gets the rest.
export default function TradeAIPage() {
  // The tab is in the address, as on the news page, so search can open one.
  const [params, setParams] = useSearchParams();
  const tab = TABS.find(({ id }) => id === params.get('tab'))?.id || 'chat';
  const setTab = (next) => setParams(next === 'chat' ? {} : { tab: next }, { replace: true });
  // The data chat stays mounted once it was opened: its answers are on screen,
  // and a question can still be on its way.
  const [dataOpened, setDataOpened] = useState(tab === 'data');
  if (tab === 'data' && !dataOpened) setDataOpened(true);
  const { user } = useAuth();
  const { activeJournalId, activeJournal, loading: journalsLoading } = useJournalContext();
  // One subscription for the whole page — the analyst tab and the chats read
  // the same book rather than each opening its own listener.
  const { trades, loading: tradesLoading } = useTrades(activeJournalId);
  const liveBalance = useLinkedExchangeBalance(activeJournal?.exchange);
  const stats = useDashboardStats(trades, liveBalance != null ? liveBalance : (Number(activeJournal?.initialBalance) || 0));
  const closedCount = useMemo(() => (trades || []).filter(isClosedTrade).length, [trades]);

  // Numbers sit in their own LTR spans so signs stay in front in Hebrew text.
  const pnl = Number(stats?.totalPnL) || 0;
  const pf = stats?.profitFactor;
  const contextLine = closedCount ? (
    <>
      הסוכן רואה את {closedCount} העסקאות הסגורות שלך
      {' · '}<span dir="ltr" className={pnl >= 0 ? 'text-profit' : 'text-loss'}>{fmtK(pnl)}</span>
      {' · '}<span dir="ltr">{(Number(stats?.winRate) || 0).toFixed(1)}%</span> הצלחה
      {Number.isFinite(pf) && <>{' · '}מקדם רווח <span dir="ltr">{pf.toFixed(2)}</span></>}
    </>
  ) : 'הוסף עסקאות ליומן כדי שהסוכן יוכל לנתח את המסחר שלך.';

  // Lock body scroll while the page is open on mobile (iOS needs
  // position:fixed) — each tab manages its own internal scrolling.
  useEffect(() => {
    const scrollY = window.scrollY;
    document.documentElement.style.overflow = 'hidden';
    document.body.style.position = 'fixed';
    document.body.style.top = `-${scrollY}px`;
    document.body.style.width = '100%';
    document.body.style.overflow = 'hidden';
    return () => {
      document.documentElement.style.overflow = '';
      document.body.style.position = '';
      document.body.style.top = '';
      document.body.style.width = '';
      document.body.style.overflow = '';
      window.scrollTo(0, scrollY);
    };
  }, []);

  // The tool fills the screen under the header, down to the bottom bar.
  const { ref: toolRef, room, slack } = useRoomBelow();
  const heightClass = 'h-[var(--tool-room,calc(100dvh-20rem))] min-h-72';

  return (
    <m.div variants={pageVariants} initial="initial" animate="animate" exit="exit" transition={pageTransition}
      className="max-w-5xl mx-auto" style={{ marginBottom: -slack }}>
      <PageHeader
        compactMobile
        avatar={<AgentAvatar size="w-full h-full" />}
        title="TradeAI"
        subtitle={<span className="hidden lg:inline">{contextLine}</span>}
        tabs={{ tabs: TABS, value: tab, onChange: setTab, layoutKey: 'tradeai-tab' }}
        actions={<span ref={setAccessibilityPlace} className="md:hidden" />}
      />

      <div ref={toolRef} style={room === null ? undefined : { '--tool-room': `${room}px` }}>
        {tab === 'chat' && (
          <AIChat
            heightClass={heightClass}
            trades={trades}
            journalId={activeJournalId}
            journalName={activeJournal?.name || ''}
          />
        )}
        {dataOpened && (
          <div hidden={tab !== 'data'}>
            <DataChat
              key={user?.uid}
              heightClass={heightClass}
              trades={trades}
              loading={tradesLoading || journalsLoading}
              journalId={activeJournalId}
              journalName={activeJournal?.name || ''}
              active={tab === 'data'}
            />
          </div>
        )}
        {tab === 'analyze' && <ChartAnalyzer heightClass={heightClass} />}
        {/* Mounted only while selected, so the two Firestore reads inside
            AnalystInsights cost nothing on the other tabs. */}
        {tab === 'analyst' && <AnalystTab heightClass={heightClass} trades={trades} />}
      </div>
    </m.div>
  );
}
