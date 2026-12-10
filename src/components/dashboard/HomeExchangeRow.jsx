import { useNavigate } from 'react-router-dom';
import { ChevronLeft, Plus } from 'lucide-react';
import Card from '../shared/Card';
import ExchangeLogo from '../shared/ExchangeLogo';
import { TERMINAL_EXCHANGES, EXCHANGE_LABELS, fmtUsd } from '../../utils/terminal';

// Exchange connection lives in the journal's "בורסה" tab, which people did not
// find. This row puts it on the home page: the live status when connected, and
// an invitation with the supported venues when not.

const EXCHANGE_TAB = '/journal?tab=exchange';
// What can connect today, shown as logos so the offer is concrete.
const SUPPORTED = [...TERMINAL_EXCHANGES, 'interactivebrokers'];
// Brokers without an API (Colmex Pro, Meitav and others) come in by CSV.
const CSV_NOTE = 'ברוקר ישראלי כמו Colmex Pro או מיטב? מוסיפים עסקאות בייבוא CSV מהגדרות היומן.';

function LogoTile({ exchange }) {
  return (
    <span className="h-8 px-1 sm:px-1.5 rounded-xl border border-border-primary bg-bg-tertiary inline-flex items-center justify-center shrink-0" data-testid={`home-exchange-logo-${exchange}`}>
      <ExchangeLogo exchange={exchange} size="h-4 w-9 sm:w-10" />
    </span>
  );
}

function ConnectedRow({ venues, total, problem, hidden, onOpen }) {
  const names = venues.map((v) => EXCHANGE_LABELS[v] || v);
  return (
    <Card data-testid="home-exchange-row" data-state="connected" className="rounded-2xl px-3 py-2.5 sm:px-4 sm:py-3 mb-4">
      <div className="flex items-center gap-2 sm:gap-3 min-w-0">
        {venues.length > 0 && (
          <div className="flex items-center gap-1.5 shrink-0">
            {venues.slice(0, 3).map((v) => <LogoTile key={v} exchange={v} />)}
          </div>
        )}
        <div className="min-w-0 flex-1">
          <div className="flex items-center gap-2 min-w-0">
            <span className="hidden sm:inline text-sm font-bold text-text-primary truncate">
              {names.length ? names.join(' · ') : 'בורסה מחוברת'}
            </span>
            {total != null && (
              <span data-testid="home-exchange-balance" className="num-mono tabular-nums text-base sm:text-lg font-bold text-profit leading-none shrink-0" dir="ltr">
                {hidden ? '••••' : fmtUsd(total)}
              </span>
            )}
          </div>
          <div className="flex items-center gap-1.5 mt-1">
            <span className={`w-1.5 h-1.5 rounded-full shrink-0 ${problem ? 'bg-breakeven' : 'bg-profit'}`} aria-hidden="true" />
            <span className={`text-[11px] font-semibold ${problem ? 'text-breakeven' : 'text-profit'}`}>
              {problem ? 'דורש טיפול' : <>מחובר<span className="hidden sm:inline"> · מסונכרן לקריאה בלבד</span></>}
            </span>
          </div>
        </div>
        <button type="button" onClick={onOpen}
          className="h-9 shrink-0 px-3 inline-flex items-center gap-1 rounded-xl border border-border-primary bg-bg-tertiary text-xs font-semibold text-text-secondary hover:text-text-primary cursor-pointer">
          ניהול חיבור
          <ChevronLeft className="w-3.5 h-3.5" aria-hidden="true" />
        </button>
      </div>
      <MoreVenues connected={venues} onOpen={onOpen} />
    </Card>
  );
}

// A connected account still sees that more exchanges and brokers can join,
// with the ones it has not connected yet.
function MoreVenues({ connected, onOpen }) {
  const rest = SUPPORTED.filter((ex) => !connected.includes(ex));
  return (
    <div data-testid="home-connect-more" className="mt-2.5 pt-2.5 border-t border-border-primary flex flex-col sm:flex-row sm:items-center gap-2.5">
      <div className="min-w-0 flex-1">
        <p className="text-xs font-semibold text-text-primary">אפשר לחבר עוד בורסות וברוקרים</p>
        {rest.length > 0 && (
          <div className="flex flex-wrap items-center gap-1 sm:gap-1.5 mt-1.5" aria-label="בורסות וברוקרים שאפשר לחבר">
            {rest.map((ex) => <LogoTile key={ex} exchange={ex} />)}
          </div>
        )}
        <p className="text-[11px] text-text-muted mt-1.5">{CSV_NOTE}</p>
      </div>
      <button type="button" onClick={onOpen}
        className="h-9 shrink-0 px-3 inline-flex items-center justify-center gap-1.5 rounded-xl border border-accent-primary/40 bg-accent-primary/10 text-xs font-bold text-accent-hover hover:bg-accent-primary/20 cursor-pointer">
        <Plus className="w-3.5 h-3.5" aria-hidden="true" />
        חבר בורסה או ברוקר
      </button>
    </div>
  );
}

function ConnectRow({ onOpen }) {
  return (
    <Card data-testid="home-exchange-row" data-state="disconnected" className="rounded-2xl p-3.5 md:px-4 md:py-3.5 mb-4">
      <div data-testid="home-connect-nudge" className="flex flex-col sm:flex-row sm:items-center gap-3">
        <div className="min-w-0 flex-1">
          <p className="text-sm font-bold text-text-primary">חבר בורסה או ברוקר, והעסקאות שלך ייובאו ליומן</p>
          <p className="text-xs text-text-secondary mt-0.5">חיבור לקריאה בלבד מוסיף יתרה חיה ופוזיציות פתוחות. אי אפשר לסחור או למשוך דרכו.</p>
          <div className="flex flex-wrap items-center gap-1 sm:gap-1.5 mt-2.5" aria-label="בורסות וברוקרים שאפשר לחבר">
            {SUPPORTED.map((ex) => <LogoTile key={ex} exchange={ex} />)}
          </div>
          <p className="text-[11px] text-text-muted mt-2">{CSV_NOTE}</p>
        </div>
        <button type="button" onClick={onOpen}
          className="h-10 px-4 rounded-xl bg-accent-primary text-sm font-bold shrink-0 cursor-pointer">
          חבר בורסה או ברוקר
        </button>
      </div>
    </Card>
  );
}

// `venues` are exchange ids with a live balance, `total` their sum (null when
// none answered yet).
export default function HomeExchangeRow({ connected, venues = [], total = null, problem = false, hidden = false }) {
  const navigate = useNavigate();
  const onOpen = () => navigate(EXCHANGE_TAB);
  if (connected === null || connected === undefined) return null;
  return connected
    ? <ConnectedRow venues={venues} total={total} problem={problem} hidden={hidden} onOpen={onOpen} />
    : <ConnectRow onOpen={onOpen} />;
}
