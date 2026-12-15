import { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { ChevronLeft, Plus } from 'lucide-react';
import Card from '../shared/Card';
import { TERMINAL_EXCHANGES, EXCHANGE_LABELS, fmtUsd } from '../../utils/terminal';
import { EXCHANGES, getExchangeIcon } from '../../utils/constants';

// Exchange connection lives in the journal's "בורסה" tab, which people did not
// find. This row puts it on the home page: when connected, one line with the
// live status; when not, an invitation and one line of venues, each an icon
// with its name, that opens the right place.

const EXCHANGE_TAB = '/journal?tab=exchange';
// Connected: open the tab with its connection panel, which lists the connected
// exchanges and the ones still to connect.
const EXCHANGE_MANAGE = '/journal?tab=exchange&manage=1';
// What can connect today by API.
const SUPPORTED = [...TERMINAL_EXCHANGES, 'interactivebrokers'];
// Israeli brokers have no API: their trades come in by CSV import, which
// lives in the journal settings.
const ISRAELI_BROKERS = ['colmexpro', 'meitav', 'ibi', 'psagot', 'excellence', 'interisrael'];
const CSV_SETTINGS = '/journal?settings=1';
const labelOf = (ex) => EXCHANGE_LABELS[ex] || EXCHANGES.find((e) => e.value === ex)?.label || ex;

// Square app icon; a letter when it has none or it fails to load.
function VenueIcon({ exchange }) {
  const src = getExchangeIcon(exchange);
  const [failed, setFailed] = useState(null);
  if (!src || failed === src) {
    return (
      <span className="w-[18px] h-[18px] rounded-[5px] bg-accent-primary/20 text-accent-hover text-[10px] font-extrabold inline-flex items-center justify-center shrink-0" aria-hidden="true">
        {Array.from(labelOf(exchange))[0]}
      </span>
    );
  }
  return (
    <img src={src} alt="" aria-hidden="true" onError={() => setFailed(src)}
      className="w-[18px] h-[18px] rounded-[5px] object-contain shrink-0" />
  );
}

// One venue: icon + name. A button when it leads somewhere.
function VenueChip({ exchange, onClick, hint }) {
  const Tag = onClick ? 'button' : 'span';
  return (
    <Tag
      {...(onClick ? { type: 'button', onClick } : {})}
      title={hint ? `${labelOf(exchange)} · ${hint}` : labelOf(exchange)}
      data-testid={`home-exchange-logo-${exchange}`}
      className={`h-8 ps-1.5 pe-2.5 gap-1.5 rounded-lg border border-border-primary bg-bg-tertiary inline-flex items-center shrink-0 whitespace-nowrap ${onClick ? 'cursor-pointer hover:border-accent-primary/50 hover:text-text-primary transition-colors' : ''}`}
    >
      <VenueIcon exchange={exchange} />
      <span className="text-xs font-semibold text-text-secondary">{labelOf(exchange)}</span>
    </Tag>
  );
}

function GroupLabel({ children }) {
  return <span className="text-[11px] font-semibold text-text-muted shrink-0 whitespace-nowrap">{children}</span>;
}

// One line: the venues that connect by API, then the Israeli brokers that
// come in by CSV. It scrolls sideways on a narrow screen instead of wrapping.
function VenueLine({ apiVenues, apiLabel, onOpen }) {
  const navigate = useNavigate();
  return (
    <div className="min-w-0 flex-1 flex items-center gap-1.5 overflow-x-auto no-scrollbar max-sm:[mask-image:linear-gradient(to_right,transparent,black_28px)]" aria-label="בורסות וברוקרים">
      {apiVenues.length > 0 && (
        <span data-testid="home-api-venues" className="contents">
          <GroupLabel>{apiLabel}</GroupLabel>
          {apiVenues.map((ex) => <VenueChip key={ex} exchange={ex} onClick={onOpen} hint="חיבור API לקריאה בלבד" />)}
          <span className="w-px h-5 bg-border-primary mx-1.5 shrink-0" aria-hidden="true" />
        </span>
      )}
      <span data-testid="home-israeli-brokers" className="contents">
        <GroupLabel>ייבוא CSV</GroupLabel>
        {ISRAELI_BROKERS.map((ex) => (
          <VenueChip key={ex} exchange={ex} onClick={() => navigate(CSV_SETTINGS)} hint="ייבוא דוח עסקאות מהגדרות היומן" />
        ))}
      </span>
    </div>
  );
}

// Connected: one line. The venue list (and the Israeli CSV brokers) only
// helps someone who has not connected yet; here "+ חבר עוד" opens the same
// exchange tab every venue chip used to open.
function ConnectedRow({ linked, venues, total, problem, hidden, onOpen }) {
  const shown = [...new Set([...venues, ...linked])];
  return (
    <Card data-testid="home-exchange-row" data-state="connected" className="rounded-2xl px-3 py-2.5 sm:px-4 sm:py-3 mb-4">
      <div className="flex items-center gap-2 sm:gap-3 min-w-0">
        <div className="flex items-center gap-1.5 shrink-0 min-w-0">
          {shown.length > 0
            ? shown.slice(0, 3).map((v) => <VenueChip key={v} exchange={v} />)
            : <span className="text-sm font-bold text-text-primary">בורסה מחוברת</span>}
        </div>
        {total != null && (
          <span data-testid="home-exchange-balance" className="num-mono tabular-nums text-base sm:text-lg font-bold text-profit leading-none shrink-0" dir="ltr">
            {hidden ? '••••' : fmtUsd(total)}
          </span>
        )}
        <span className="flex items-center gap-1.5 min-w-0">
          <span className={`w-1.5 h-1.5 rounded-full shrink-0 ${problem ? 'bg-breakeven' : 'bg-profit'}`} aria-hidden="true" />
          <span className={`text-[11px] font-semibold whitespace-nowrap ${problem ? 'text-breakeven' : 'text-profit'}`}>
            {problem ? 'דורש טיפול' : <>מחובר<span className="hidden sm:inline"> · מסונכרן לקריאה בלבד</span></>}
          </span>
        </span>
        <div className="ms-auto flex items-center gap-1.5 shrink-0">
          <button type="button" onClick={onOpen} data-testid="home-connect-more"
            aria-label="חבר עוד בורסה או ברוקר"
            className="h-9 px-2.5 sm:px-3 inline-flex items-center gap-1 rounded-xl border border-accent-primary/40 bg-accent-primary/10 text-xs font-bold text-accent-hover hover:bg-accent-primary/20 cursor-pointer">
            <Plus className="w-3.5 h-3.5" aria-hidden="true" />
            <span className="hidden sm:inline">חבר עוד</span>
          </button>
          <button type="button" onClick={onOpen}
            className="h-9 px-3 inline-flex items-center gap-1 rounded-xl border border-border-primary bg-bg-tertiary text-xs font-semibold text-text-secondary hover:text-text-primary cursor-pointer">
            <span className="sm:hidden">ניהול</span><span className="hidden sm:inline">ניהול חיבור</span>
            <ChevronLeft className="w-3.5 h-3.5" aria-hidden="true" />
          </button>
        </div>
      </div>
    </Card>
  );
}

function ConnectRow({ onOpen }) {
  return (
    <Card data-testid="home-exchange-row" data-state="disconnected" className="rounded-2xl p-3.5 md:px-4 md:py-3.5 mb-4">
      <div data-testid="home-connect-nudge" className="flex flex-col sm:flex-row sm:items-center gap-3">
        <div className="min-w-0 flex-1">
          <p className="text-sm font-bold text-text-primary">חבר בורסה או ברוקר, והעסקאות שלך ייובאו ליומן</p>
          <p className="text-xs text-text-secondary mt-0.5">חיבור לקריאה בלבד מוסיף יתרה חיה ופוזיציות פתוחות. אי אפשר לסחור או למשוך דרכו.</p>
        </div>
        <button type="button" onClick={onOpen}
          className="h-10 px-4 rounded-xl bg-accent-primary text-sm font-bold shrink-0 cursor-pointer">
          חבר בורסה או ברוקר
        </button>
      </div>
      <div className="mt-3 pt-2.5 border-t border-border-primary flex">
        <VenueLine apiVenues={SUPPORTED} apiLabel="חיבור API" onOpen={onOpen} />
      </div>
    </Card>
  );
}

// `venues` are exchange ids with a live balance, `total` their sum (null when
// none answered yet). `linked` are the ids of every connected exchange, with
// or without a balance.
export default function HomeExchangeRow({ connected, linked = [], venues = [], total = null, problem = false, hidden = false }) {
  const navigate = useNavigate();
  if (connected === null || connected === undefined) return null;
  return connected
    ? <ConnectedRow linked={linked} venues={venues} total={total} problem={problem} hidden={hidden} onOpen={() => navigate(EXCHANGE_MANAGE)} />
    : <ConnectRow onOpen={() => navigate(EXCHANGE_TAB)} />;
}
