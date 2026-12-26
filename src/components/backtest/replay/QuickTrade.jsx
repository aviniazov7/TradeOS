import { X } from 'lucide-react';
import { totalR } from '../../../utils/replayEngine';
import { priceText } from './chartTheme';
import { R, Side } from './TradePanel';
import { tradeSide } from './tradeSide';

const small = 'h-8 px-3 rounded-md border border-border-primary text-xs font-semibold text-text-secondary hover:text-text-primary hover:border-border-hover whitespace-nowrap transition-colors cursor-pointer';

/** The trade in one line, for when the panel is closed: begin one, or see how it goes and close it. */
export default function QuickTrade({ view, draft, onStart, onCancelDraft, onCancelOrder, onClose, onShow }) {
  const { ticket, position, price, decimals } = view;
  if (position || ticket) {
    return (
      <div dir="rtl" data-testid="quick-trade" data-guide="trade" className="flex items-center gap-2">
        <button type="button" onClick={onShow} title="לפרטי העסקה" className="flex items-center gap-2 cursor-pointer">
          <Side direction={(position || ticket).direction} />
          {position
            ? <R value={totalR(position, price)} className="text-base font-extrabold num-mono" />
            : <span className="text-xs text-text-muted whitespace-nowrap">ממתין ב-<span dir="ltr" className="num-mono">{priceText(ticket.entry, decimals)}</span></span>}
        </button>
        {position
          ? <button type="button" className={small} onClick={() => onClose(1)}>סגור הכל</button>
          : <button type="button" className={small} onClick={onCancelOrder}>בטל</button>}
      </div>
    );
  }
  return (
    <div dir="rtl" role="group" aria-label="עסקה חדשה" data-testid="quick-trade" data-guide="trade" className="flex items-center gap-1.5">
      {['long', 'short'].map((direction) => {
        const { name, Icon, solid } = tradeSide(direction);
        const other = draft && draft.direction !== direction;
        return (
          <button key={direction} type="button" disabled={price == null} aria-pressed={draft?.direction === direction} onClick={() => onStart(direction)}
            className={`h-8 px-3.5 inline-flex items-center gap-1.5 rounded-md text-[13px] font-bold whitespace-nowrap transition-colors cursor-pointer disabled:opacity-40 disabled:cursor-default ${solid} ${other ? 'opacity-45 hover:opacity-100' : ''}`}>
            <Icon className="w-4 h-4" /> {name}
          </button>
        );
      })}
      {draft && <button type="button" className={`${small} !px-2`} onClick={onCancelDraft} title="ביטול (Esc)" aria-label="ביטול העסקה"><X className="w-4 h-4" /></button>}
    </div>
  );
}
