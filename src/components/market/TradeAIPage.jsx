import { useEffect } from 'react';
import { m } from 'framer-motion';
import { pageVariants, pageTransition } from '../../utils/animations';
import { useAuth } from '../../contexts/AuthContext';
import { useJournalContext } from '../../contexts/JournalContext';
import { useRoomBelow } from '../../hooks/useRoomBelow';
import { useTrades } from '../../hooks/useTrades';
import AIChat from './AIChat';

// One chat that does everything, and nothing else on the page. On a phone it takes the
// whole screen between the header of the app and the bottom bar, from side to side.
export default function TradeAIPage() {
  const { user } = useAuth();
  const { activeJournalId, activeJournal, loading: journalsLoading } = useJournalContext();
  const { trades, loading: tradesLoading } = useTrades(activeJournalId);
  const { ref, room, slack } = useRoomBelow();

  // Lock body scroll while the page is open on mobile (iOS needs
  // position:fixed): the chat manages its own scrolling.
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

  return (
    <m.div variants={pageVariants} initial="initial" animate="animate" exit="exit" transition={pageTransition}
      className="max-md:-mx-3 max-md:-mt-3 md:mx-auto md:max-w-5xl" style={{ marginBottom: -slack }}>
      <div ref={ref} style={room === null ? undefined : { '--chat-room': `${room}px` }}>
        <AIChat
          key={user?.uid}
          uid={user?.uid}
          heightClass="h-[var(--chat-room,calc(100dvh-12rem))] min-h-72"
          trades={trades}
          loading={tradesLoading || journalsLoading}
          journalId={activeJournalId}
          journalName={activeJournal?.name || ''}
        />
      </div>
    </m.div>
  );
}
