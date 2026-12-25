import SectionTitle from '../shared/SectionTitle';
import { useAuth } from '../../contexts/AuthContext';
import { useJournalContext } from '../../contexts/JournalContext';
import IbkrFlexCard from './IbkrFlexCard';
import Mt5Card from './Mt5Card';

/**
 * The brokers that connect without an exchange key. In a crypto journal this is
 * the end of the exchange tab; a futures journal has it as its own tab.
 * `trades` are the journal's real trades, never the demo ones.
 */
export default function BrokerConnections({ journalId, trades, onImportBulk, className = '' }) {
  const { user } = useAuth();
  const { journals } = useJournalContext();
  const uid = user?.uid;
  return (
    <section className={className} data-testid="broker-connections">
      <SectionTitle>ברוקרים</SectionTitle>
      <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-3 gap-3">
        <Mt5Card uid={uid} journals={journals} journalId={journalId} journalHasTrades={trades.length > 0} />
        <IbkrFlexCard uid={uid} journalId={journalId} existingTrades={trades} onImportBulk={onImportBulk} />
      </div>
    </section>
  );
}
