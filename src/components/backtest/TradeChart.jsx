import { useEffect, useMemo, useRef, useState } from 'react';
import { NEWS } from '../../utils/econNews';
import { formatDateShort, formatTime } from '../../utils/formatters';
import { TF_MS } from '../../utils/replayMarket';
import { tradeChartLayout } from '../../utils/tradeChartLayout';

const COLOR = { profit: 'var(--status-profit)', loss: 'var(--status-loss)', accent: 'var(--accent)', high: 'var(--status-loss)', medium: 'var(--news-medium)' };

/** The chart a replay trade was taken on, as it was saved with the trade. */
export default function TradeChart({ trade, className = '' }) {
  const box = useRef(null);
  // Drawn at its real size, so the text stays readable on a phone.
  const [size, setSize] = useState({ width: 640, height: 360 });
  useEffect(() => {
    const el = box.current;
    if (!el) return undefined;
    const measure = () => { if (el.clientWidth && el.clientHeight) setSize({ width: el.clientWidth, height: el.clientHeight }); };
    measure();
    const watch = new ResizeObserver(measure);
    watch.observe(el);
    return () => watch.disconnect();
  }, []);

  const chart = useMemo(() => tradeChartLayout(trade, size), [trade, size]);
  if (!chart) return null;
  const { plot, decimals, tf } = chart;
  const price = (n) => n.toLocaleString('en-US', { minimumFractionDigits: decimals, maximumFractionDigits: decimals });
  const daily = TF_MS[tf] >= TF_MS['1D'];

  return (
    <div ref={box} dir="ltr" data-testid="trade-chart" className={`relative rounded-xl border border-border-primary overflow-hidden ${className}`}>
      <svg role="img" aria-label={`הגרף של העסקה, נרות ${tf}`} width={size.width} height={size.height} className="absolute inset-0 text-text-muted" fontSize="11">
        {chart.ticks.map((t) => (
          <g key={t.price}>
            <line x1="0" x2={plot.width} y1={t.y} y2={t.y} stroke="currentColor" strokeOpacity="0.15" />
            <text x={plot.width + 6} y={t.y} dominantBaseline="middle" fill="currentColor">{price(t.price)}</text>
          </g>
        ))}
        {chart.times.map((t) => (
          <text key={t.t} x={t.x} y={plot.height + 15} textAnchor="middle" fill="currentColor">
            {formatDateShort(t.t)}{daily ? '' : ` ${formatTime(t.t)}`}
          </text>
        ))}
        {chart.news.map((n) => (
          <line key={n.key} x1={n.x} x2={n.x} y1="0" y2={n.top} stroke={n.high ? COLOR.high : COLOR.medium} strokeOpacity="0.5" strokeDasharray="2 3" />
        ))}
        {chart.risk && <rect {...chart.risk} fill={COLOR.loss} fillOpacity="0.12" />}
        {chart.reward && <rect {...chart.reward} fill={COLOR.profit} fillOpacity="0.12" />}
        {chart.candles.map((c) => {
          const color = c.up ? COLOR.profit : COLOR.loss;
          return (
            <g key={c.x} fill={color} stroke={color}>
              <line x1={c.x} x2={c.x} y1={c.high} y2={c.low} />
              <rect x={c.x - c.width / 2} y={c.top} width={c.width} height={c.height} stroke="none" />
            </g>
          );
        })}
        {chart.lines.map((l) => (
          <g key={l.id}>
            <line x1="0" x2={plot.width} y1={l.y} y2={l.y} stroke={COLOR[l.tone]} strokeDasharray={l.id === 'entry' ? '5 4' : undefined} />
            <rect x={plot.width + 1} y={l.labelY - 8} width={size.width - plot.width - 1} height="16" rx="2" fill={COLOR[l.tone]} />
            <text x={plot.width + 6} y={l.labelY} dominantBaseline="middle" fill="#fff" fontWeight="600">{price(l.price)}</text>
          </g>
        ))}
        <polyline points={[chart.entry, ...chart.exits].map((p) => `${p.x},${p.y}`).join(' ')} fill="none" stroke="currentColor" strokeDasharray="3 3" />
        <path d={chart.entry.up ? 'M0 4l6 9H-6z' : 'M0 -4l6 -9H-6z'} transform={`translate(${chart.entry.x} ${chart.entry.y})`} fill={COLOR.accent} />
        {chart.exits.map((e, i) => <circle key={i} cx={e.x} cy={e.y} r="4" fill="var(--color-bg-primary)" stroke={COLOR.accent} strokeWidth="2" />)}
        {chart.news.map((n) => (
          <g key={n.key} data-news={n.text}>
            <title>{n.events.map((e) => `${formatTime(e.at)} ${NEWS[e.kind].name}`).join('\n')}</title>
            <rect x={n.left} y={n.top} width={n.width} height={n.height} rx={n.height / 2} fill="var(--color-bg-primary)" stroke="currentColor" strokeOpacity="0.4" />
            <circle cx={n.left + 8.5} cy={n.top + n.height / 2} r="3" fill={n.high ? COLOR.high : COLOR.medium} />
            <text x={n.left + 14 + (n.width - 21) / 2} y={n.top + n.height / 2} textAnchor="middle" dominantBaseline="central" fontSize="10" fontWeight="600" fill="var(--color-text-primary)">{n.text}</text>
          </g>
        ))}
      </svg>
      <span className="absolute top-2 left-2 px-1.5 py-0.5 rounded bg-bg-tertiary/80 text-[11px] font-semibold text-text-secondary">{tf}</span>
    </div>
  );
}
