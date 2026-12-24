import { useState } from 'react';
import { CartesianGrid, Line, LineChart, ReferenceLine, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts';
import { AlertTriangle, CheckCircle2, ChevronDown, XCircle } from 'lucide-react';
import { formatCurrency } from '../../utils/formatters';
import { chartTick, dayKeyLabel, zeroTicks } from '../../utils/chartTicks';
import { profitFactorText } from '../../utils/homeStats';
import { whatIfTrust } from '../../utils/whatIf';

const card = 'bg-bg-secondary border border-border-primary rounded-2xl p-4 sm:p-5 min-w-0';
const money = (v) => (v > 0 ? 'text-profit' : v < 0 ? 'text-loss' : 'text-text-primary');
const countTrades = (n) => (n === 1 ? 'עסקה אחת' : `${n} עסקאות`);
const LIST_STEP = 25;

const TRUST = {
  both: (d) => (d > 0 ? 'עזר גם בחצי הראשון של העסקאות וגם בשני' : 'פגע גם בחצי הראשון של העסקאות וגם בשני'),
  one: (d) => (d > 0 ? 'עזר רק בחצי אחד של התקופה. ייתכן שזה מקרי' : 'פגע רק בחצי אחד של התקופה. ייתכן שזה מקרי'),
  few: () => 'מעט עסקאות הושפעו. מוקדם להסיק מזה',
};

/** The one number: what the rules would have added or cost. */
export function WhatIfHeadline({ result, onClear, className = '' }) {
  const { active, delta, actual, after } = result;
  const trust = whatIfTrust(result);
  const many = active > 1;
  let title = many ? 'הכללים היו מוסיפים לך' : 'הכלל היה מוסיף לך';
  if (delta < 0) title = many ? 'הכללים היו עולים לך' : 'הכלל היה עולה לך';
  let Icon = AlertTriangle;
  let iconColor = '';
  if (trust === 'both') {
    Icon = delta > 0 ? CheckCircle2 : XCircle;
    iconColor = money(delta);
  }

  return (
    <div className={`rounded-2xl border border-border-primary p-4 shadow-lg lg:p-5 lg:shadow-none ${className}`}
      style={{ background: 'var(--modal-header-solid)' }} data-testid="what-if-headline" aria-live="polite">
      {!active ? (
        <p className="text-sm leading-relaxed text-text-secondary">
          בחר כלל, ותראה כאן כמה כסף הוא היה מוסיף או מוריד ב-{countTrades(actual.trades)} שכבר סגרת.
        </p>
      ) : (
        <>
          <div className="flex items-start justify-between gap-3">
            <p className="text-xs text-text-muted">{delta === 0 ? 'התוצאה לא הייתה משתנה' : title}</p>
            <button type="button" onClick={onClear} className="-m-2 cursor-pointer p-2 text-xs text-text-muted hover:text-text-primary">נקה הכל</button>
          </div>
          <div className="mt-0.5 flex flex-wrap items-baseline gap-x-4 gap-y-1">
            <span className={`text-2xl font-bold tabular-nums lg:text-3xl ${money(delta)}`} data-testid="what-if-delta">{formatCurrency(delta)}</span>
            <span className="text-xs text-text-secondary">
              במקום {formatCurrency(actual.net)} היית מסיים עם <span className="font-semibold text-text-primary">{formatCurrency(after.net)}</span>
            </span>
          </div>
          {TRUST[trust] && (
            <p className={`mt-1.5 flex items-center gap-1.5 text-xs ${trust === 'both' ? 'text-text-secondary' : 'text-breakeven'}`} data-testid="what-if-trust">
              <Icon aria-hidden className={`h-3.5 w-3.5 shrink-0 ${iconColor}`} />
              {TRUST[trust](delta)}
            </p>
          )}
        </>
      )}
    </div>
  );
}

const compactUsd = (v) => {
  const a = Math.abs(v);
  const sign = v < 0 ? '-' : '';
  if (a >= 1e6) return `${sign}$${Number((a / 1e6).toFixed(2))}M`;
  return a >= 1000 ? `${sign}$${Number((a / 1000).toFixed(1))}K` : `${sign}$${Number(a.toFixed(2))}`;
};
const tooltipStyle = { background: 'var(--color-bg-overlay)', border: '1px solid var(--color-border-primary)', borderRadius: '8px', fontSize: '12px', color: 'var(--color-text-primary)' };
const REAL = { name: 'בפועל', color: 'var(--color-text-muted)' };
const withRules = (active) => (active === 1 ? 'עם הכלל' : 'עם הכללים');

function Curve({ curve, active }) {
  if (curve.length < 2) return null;
  const years = new Set(curve.map((p) => p.day.slice(0, 4)));
  const data = curve.map((p) => ({ ...p, label: dayKeyLabel(p.day, years.size > 1) }));
  const rules = { name: withRules(active), color: 'var(--color-accent-primary)' };
  const series = active ? [REAL, rules] : [REAL];
  const { domain, ticks } = zeroTicks(curve.flatMap((p) => (active ? [p.actual, p.rules] : [p.actual])));
  return (
    <div>
      <div className="mb-2 flex flex-wrap items-center justify-between gap-2">
        <h3 className="text-sm font-semibold text-text-primary">הרווח המצטבר</h3>
        <div className="flex gap-4 text-xs text-text-secondary">
          {series.map((s) => (
            <span key={s.name} className="inline-flex items-center gap-1.5"><span aria-hidden className="h-0.5 w-4 rounded-full" style={{ background: s.color }} />{s.name}</span>
          ))}
        </div>
      </div>
      {/* A pixel height: desktop Safari reads 100% inside this box as 0. */}
      <div dir="ltr" className="h-[220px] w-full min-w-0" data-testid="what-if-chart">
        <ResponsiveContainer width="100%" height={220}>
          <LineChart data={data} margin={{ top: 6, right: 4, bottom: 0, left: 8 }}>
            <CartesianGrid vertical={false} stroke="var(--color-border-primary)" />
            <XAxis dataKey="key" tick={chartTick} axisLine={false} tickLine={false} tickMargin={8} minTickGap={32} tickFormatter={(key) => data.find((p) => p.key === key)?.label || ''} />
            <YAxis tick={chartTick} axisLine={false} tickLine={false} orientation="right" width={56} tickFormatter={compactUsd} domain={domain} ticks={ticks} />
            <ReferenceLine y={0} stroke="var(--color-border-hover)" />
            <Tooltip contentStyle={tooltipStyle} labelStyle={{ color: 'var(--color-text-secondary)' }} itemStyle={{ color: 'var(--color-text-primary)' }}
              cursor={{ stroke: 'var(--color-border-hover)', strokeWidth: 1 }}
              labelFormatter={(key) => data.find((p) => p.key === key)?.label || ''} formatter={(v, name) => [formatCurrency(v), name]} />
            <Line type="linear" dataKey="actual" name={REAL.name} stroke={REAL.color} strokeWidth={2} dot={false} isAnimationActive={false} />
            {active > 0 && <Line type="linear" dataKey="rules" name={rules.name} stroke={rules.color} strokeWidth={2} dot={false} isAnimationActive={false} />}
          </LineChart>
        </ResponsiveContainer>
      </div>
    </div>
  );
}

function Compare({ actual, after, active }) {
  // `better` compares the two sides, so the color says "this got better", not "this is positive".
  const rows = [
    { label: 'רווח נקי', show: (s) => formatCurrency(s.net), better: after.net - actual.net },
    { label: 'עסקאות', show: (s) => s.trades, better: 0 },
    { label: 'אחוז הצלחה', show: (s) => `${s.winRate.toFixed(1)}%`, better: after.winRate - actual.winRate },
    { label: 'מקדם רווח', show: (s) => profitFactorText(s.profitFactor, s.wins, s.losses), better: after.profitFactor === actual.profitFactor ? 0 : after.profitFactor - actual.profitFactor },
    { label: 'ממוצע לעסקה', show: (s) => formatCurrency(s.average), better: after.average - actual.average },
    { label: 'ירידה מהשיא', show: (s) => (s.maxDrawdown > 0 ? formatCurrency(-s.maxDrawdown) : '$0.00'), better: actual.maxDrawdown - after.maxDrawdown },
  ];
  return (
    <table className="w-full text-sm" data-testid="what-if-compare">
      <thead>
        <tr className="text-xs text-text-muted">
          <th scope="col" className="pb-2 text-right font-normal"><span className="sr-only">מדד</span></th>
          <th scope="col" className="pb-2 text-left font-normal">בפועל</th>
          {active > 0 && <th scope="col" className="pb-2 text-left font-normal">{withRules(active)}</th>}
        </tr>
      </thead>
      <tbody>
        {rows.map((row) => (
          <tr key={row.label} className="border-t border-border-primary">
            <th scope="row" className="py-2.5 text-right font-normal text-text-secondary">{row.label}</th>
            <td className="py-2.5 text-left tabular-nums text-text-primary"><bdi dir="ltr">{row.show(actual)}</bdi></td>
            {active > 0 && (
              <td className={`py-2.5 text-left font-semibold tabular-nums ${money(Math.abs(row.better) < 0.005 ? 0 : row.better)}`}><bdi dir="ltr">{row.show(after)}</bdi></td>
            )}
          </tr>
        ))}
      </tbody>
    </table>
  );
}

function TradeList({ title, rows, render }) {
  const [open, setOpen] = useState(false);
  const [shown, setShown] = useState(LIST_STEP);
  if (!rows.length) return null;
  // Newest first, like the journal.
  const list = [...rows].reverse();
  return (
    <div className="border-t border-border-primary">
      <button type="button" aria-expanded={open} onClick={() => setOpen((v) => !v)}
        className="flex w-full cursor-pointer items-center justify-between gap-3 py-3 text-right text-sm text-text-primary">
        {title}
        <ChevronDown aria-hidden className={`h-4 w-4 text-text-muted transition-transform ${open ? 'rotate-180' : ''}`} />
      </button>
      {open && (
        <ul className="pb-2">
          {list.slice(0, shown).map((item, i) => (
            <li key={item.trade.id || i} className="flex items-center justify-between gap-3 border-t border-border-primary/60 py-2 text-xs first:border-t-0">
              <span className="flex min-w-0 items-center gap-2 text-text-secondary">
                <span className="tabular-nums text-text-muted">{dayKeyLabel(item.day, true)}</span>
                <span dir="ltr" className="truncate font-medium text-text-primary">{item.trade.pair || item.trade.symbol}</span>
                <span className={item.trade.direction === 'short' ? 'text-short' : 'text-long'}>{item.trade.direction === 'short' ? 'שורט' : 'לונג'}</span>
              </span>
              <span className="shrink-0 tabular-nums">{render(item)}</span>
            </li>
          ))}
          {list.length > shown && (
            <li>
              <button type="button" onClick={() => setShown((n) => n + LIST_STEP)} className="w-full cursor-pointer py-2 text-xs text-accent-primary">
                עוד {Math.min(LIST_STEP, list.length - shown)}
              </button>
            </li>
          )}
        </ul>
      )}
    </div>
  );
}

/** The chart, the numbers side by side, and the trades behind the difference. */
export function WhatIfDetails({ result, className = '' }) {
  const { active, actual, after, skipped, changed, noClock, noStop, curve } = result;
  return (
    <div className={`${card} space-y-5 ${className}`}>
      <Curve curve={curve} active={active} />
      <Compare actual={actual} after={after} active={active} />
      {active > 0 && (
        <div>
          <TradeList title={`עסקאות שלא היו נפתחות (${skipped.length})`} rows={skipped}
            render={(item) => <span className={money(item.pnl)}>{formatCurrency(item.pnl)}</span>} />
          <TradeList title={`עסקאות שהתוצאה שלהן הייתה משתנה (${changed.length})`} rows={changed}
            render={(item) => (
              <span className="text-text-muted">במקום {formatCurrency(item.from)} <span className={`font-medium ${money(item.to)}`}>{formatCurrency(item.to)}</span></span>
            )} />
          <div className="space-y-1 border-t border-border-primary pt-3 text-[11px] leading-relaxed text-text-muted">
            {noClock > 0 && <p>עסקאות בלי שעת כניסה: {noClock}. כללים של שעות ורצף לא נבדקו עליהן.</p>}
            {noStop > 0 && <p>עסקאות בלי סטופ: {noStop}. הן נשארו כמו שהן.</p>}
            <p>החישוב הוא על עסקאות שכבר נסגרו. הוא לא מבטיח תוצאה בעתיד.</p>
          </div>
        </div>
      )}
    </div>
  );
}
