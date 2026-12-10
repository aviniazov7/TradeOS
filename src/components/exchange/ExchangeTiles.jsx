import { useState } from 'react';
import { m } from 'framer-motion';
import { Lock, Plus } from 'lucide-react';
import { getExchangeLogo } from '../../utils/constants';
import Card from '../shared/Card';
import { exchangeGlowStyle } from './exchangeConfig';

// Shared by the exchange list and the broker cards, so Interactive Brokers
// looks like every other venue before it is connected.

// ── Real logo with fallback ───────────────────────────────────────────────────
export function ExLogo({ id, size = 48, accent }) {
  const [err, setErr] = useState(false);
  const url = getExchangeLogo(id);
  if (!err && url) return (
    <div className="rounded-xl overflow-hidden flex items-center justify-center shrink-0"
      style={{ width: size, height: size, background: `${accent}22`, border: `1px solid ${accent}40` }}>
      <img src={url} alt={id} width={size * 0.65} height={size * 0.65}
        className="rounded object-contain" onError={() => setErr(true)} />
    </div>
  );
  return (
    <div className="rounded-xl flex items-center justify-center font-black text-white text-sm shrink-0"
      style={{ width: size, height: size, background: accent }}>
      {id[0].toUpperCase()}
    </div>
  );
}

// ── Available exchange tile ───────────────────────────────────────────────────
export function AvailableTile({ exchange, locked, onConnect, index, testId }) {
  const { id, name, tagline, accent, canSync } = exchange;
  return (
    <Card
      as={m.button}
      type="button"
      spotlight
      onClick={onConnect}
      data-testid={testId}
      initial={{ opacity: 0, y: 12 }}
      animate={{ opacity: 1, y: 0 }}
      transition={{ delay: 0.1 + index * 0.05 }}
      style={exchangeGlowStyle(exchange)}
      className="exchange-card group relative overflow-hidden w-full text-right p-4 flex items-center gap-3 cursor-pointer"
    >
      <div className="absolute inset-0 pointer-events-none opacity-0 group-hover:opacity-100 transition-opacity duration-300"
        style={{ background: `radial-gradient(90% 120% at 100% 50%, ${accent}17 0%, transparent 60%)` }} />
      <ExLogo id={id} size={40} accent={accent} />
      <div className="relative flex-1 min-w-0">
        <p className="text-sm font-semibold text-text-primary truncate">{name}</p>
        <p className="text-[11px] text-text-muted truncate" dir="ltr" style={{ textAlign: 'right' }}>{tagline}</p>
        {!canSync && <p className="text-[10px] text-text-muted mt-0.5">ללא סנכרון אוטומטי</p>}
      </div>
      <span className="relative inline-flex items-center gap-1 shrink-0 h-8 px-3 rounded-lg text-xs font-semibold text-accent-primary border border-accent-primary/40 group-hover:bg-accent-primary/10 transition-colors">
        {locked ? <><Lock className="w-3.5 h-3.5" />Premium</> : canSync === false ? 'ייבוא CSV' : <><Plus className="w-3.5 h-3.5" />חבר</>}
      </span>
    </Card>
  );
}
