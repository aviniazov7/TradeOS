import { Fragment, useMemo, useState } from 'react';
import { Lightbulb, TrendingDown, TrendingUp } from 'lucide-react';
import { DIMENSIONS, MIN_SAMPLE, breakdownBy, dimensionsOf, firstDimension } from '../../utils/performanceBreakdown';
import { formatCurrency, formatCurrencyShort } from '../../utils/formatters';
import { profitFactorText, winRateText } from '../../utils/homeStats';
import { formatRText } from '../../utils/signedNumbers';

// Groups on screen before "show all". An asset list can be long.
const SHOWN = 8;
const UNNAMED = 'לא צוין';

const fmtR = (value) => formatRText(value) ?? '—';
const fmtMoney = (value) => (value === null ? '—' : formatCurrency(value));
const fmtMoneyShort = (value) => (value === null ? '—' : formatCurrencyShort(value));
const tradesLabel = (n) => (n === 1 ? 'עסקה אחת' : `${n.toLocaleString('en-US')} עסקאות`);

const NEUTRAL = 'bg-bg-tertiary text-text-secondary border-border-primary';
const VERDICTS = {
  positive: { label: 'חיובי', look: 'bg-profit/10 text-profit border-profit/25', Icon: TrendingUp },
  negative: { label: 'שלילי', look: 'bg-loss/10 text-loss border-loss/25', Icon: TrendingDown },
  even: { label: 'מאוזן', look: NEUTRAL },
  small: { label: 'מדגם קטן', look: NEUTRAL },
};

function Verdict({ verdict }) {
  if (!verdict) return <span className="text-text-muted" aria-hidden="true">—</span>;
  const { label, look, Icon } = VERDICTS[verdict];
  return (
    <span className={`inline-flex shrink-0 items-center gap-1 whitespace-nowrap rounded-md border px-2 py-0.5 text-[11px] font-semibold ${look}`}>
      {Icon && <Icon className="h-3 w-3" aria-hidden="true" />}
      {label}
    </span>
  );
}

// Green and red are a conclusion, so a group without one keeps plain numbers.
function toneOf(group, value) {
  if (group.verdict === null || group.verdict === 'small' || !value) return 'text-text-primary';
  return value > 0 ? 'text-profit' : 'text-loss';
}

function metricsOf(group, inMoney, money = fmtMoney) {
  const amount = inMoney ? money : fmtR;
  const { profitFactor, expectancy, totalR, avgR, maxDrawdown } = group;
  let fall = amount(maxDrawdown && -maxDrawdown);
  if (maxDrawdown === 0) fall = inMoney ? '$0.00' : fmtR(0);
  return [
    { label: 'מקדם רווח', value: profitFactor === null ? '—' : profitFactorText(profitFactor, group.wins, group.losses) },
    { label: 'תוחלת', value: amount(expectancy), tone: toneOf(group, expectancy) },
    { label: 'סך R', value: fmtR(totalR), tone: toneOf(group, totalR) },
    { label: 'ממוצע R', value: fmtR(avgR), tone: toneOf(group, avgR) },
    { label: 'ירידה מקסימלית', value: fall },
    { label: 'רצף הפסדים מקסימלי', value: group.maxLossStreak },
  ];
}

const winRate = (group) => winRateText(group.winRate, group.wins, group.losses);

function GroupTable({ label, groups, inMoney }) {
  const headers = ['עסקאות', 'אחוז הצלחה', ...metricsOf(groups[0], inMoney).map((metric) => metric.label)];
  return (
    <table className="w-full text-sm">
      <thead>
        <tr className="border-b border-border-primary text-xs text-text-muted">
          <th className="pb-2 pe-3 text-right align-bottom font-medium">{label}</th>
          <th className="pb-2 pe-3 text-right align-bottom font-medium">סימון</th>
          {headers.map((header) => <th key={header} className="max-w-24 pb-2 pe-3 text-right align-bottom font-medium leading-tight">{header}</th>)}
        </tr>
      </thead>
      <tbody>
        {groups.map((group) => (
          <tr key={group.key} className="border-b border-border-primary/50 last:border-0" data-testid="breakdown-row">
            <th scope="row" className={`max-w-48 truncate py-2.5 pe-3 text-right font-medium ${group.key ? 'text-text-primary' : 'text-text-muted'}`}>
              <bdi>{group.key || UNNAMED}</bdi>
            </th>
            <td className="py-2.5 pe-3"><Verdict verdict={group.verdict} /></td>
            <td className="py-2.5 pe-3 tabular-nums text-text-primary">{group.count}</td>
            <td className="py-2.5 pe-3 tabular-nums text-text-primary"><bdi dir="ltr">{winRate(group)}</bdi></td>
            {metricsOf(group, inMoney).map((metric) => (
              <td key={metric.label} className={`whitespace-nowrap py-2.5 pe-3 tabular-nums ${metric.tone || 'text-text-primary'}`}>
                <bdi dir="ltr">{metric.value}</bdi>
              </td>
            ))}
          </tr>
        ))}
      </tbody>
    </table>
  );
}

function GroupCard({ group, inMoney }) {
  return (
    <li className="min-w-0 rounded-xl border border-border-primary bg-bg-tertiary/50 p-3" data-testid="breakdown-group">
      <div className="flex items-center justify-between gap-2">
        <bdi className={`truncate text-sm font-semibold ${group.key ? 'text-text-primary' : 'text-text-muted'}`}>{group.key || UNNAMED}</bdi>
        {group.verdict && <Verdict verdict={group.verdict} />}
      </div>
      <p className="mt-0.5 text-xs text-text-secondary">
        {tradesLabel(group.count)} · אחוז הצלחה <bdi dir="ltr">{winRate(group)}</bdi>
      </p>
      <dl className="mt-2.5 grid grid-cols-[1fr_1.1fr_1fr] gap-x-2 gap-y-2.5">
        {metricsOf(group, inMoney, fmtMoneyShort).map((metric) => (
          <div key={metric.label} className="flex min-w-0 flex-col justify-between">
            <dt className="text-[10px] leading-tight text-text-muted">{metric.label}</dt>
            <dd className={`mt-0.5 text-xs font-semibold tabular-nums ${metric.tone || 'text-text-primary'}`}><bdi dir="ltr">{metric.value}</bdi></dd>
          </div>
        ))}
      </dl>
    </li>
  );
}

// "In" a group: Hebrew takes a hyphen before a foreign name, and quotes a Hebrew one.
function In({ group }) {
  const quoted = /^[\u0590-\u05ff]/.test(group.key);
  return (
    <>
      {quoted ? 'ב"' : 'ב-'}
      <bdi className="font-semibold text-text-primary">{group.key}</bdi>
      {quoted && '"'}
    </>
  );
}

function Insight({ insight, inMoney }) {
  const { best, worst } = insight;
  const amount = inMoney ? fmtMoney : fmtR;
  let line = <>הביצועים הטובים ביותר שלך הם <In group={best} />, והחלשים ביותר <In group={worst} />.</>;
  if (best.verdict === 'negative') line = <>בכל הקבוצות עם מספיק עסקאות אתה בהפסד. ההפסד הקטן ביותר לעסקה הוא <In group={best} />, והגדול ביותר <In group={worst} />.</>;
  else if (worst.verdict === 'positive') line = <>הביצועים הטובים ביותר שלך הם <In group={best} />, והחלשים ביותר <In group={worst} />, וגם שם אתה ברווח.</>;
  return (
    <div className="mb-4 flex items-start gap-2.5 rounded-xl border border-accent-primary/25 bg-accent-primary/5 px-3 py-2.5" data-testid="breakdown-insight">
      <Lightbulb className="mt-0.5 h-4 w-4 shrink-0 text-accent-primary" aria-hidden="true" />
      <div className="min-w-0">
        <p className="text-sm leading-relaxed text-text-secondary">{line}</p>
        <p className="mt-0.5 text-[11px] leading-relaxed text-text-muted">
          תוחלת לעסקה:{' '}
          {[best, worst].map((group, i) => (
            <Fragment key={group.key}>
              {i > 0 && ' '}
              <span className="inline-block max-w-full">
                <bdi>{group.key}</bdi> <bdi dir="ltr">{amount(group.expectancy)}</bdi> ({tradesLabel(group.count)}){i === 0 && ','}
              </span>
            </Fragment>
          ))}
        </p>
      </div>
    </div>
  );
}

function notesOf({ unit, rows }, dimension) {
  const notes = [`סימון חיובי או שלילי הוא לפי התוחלת, ורק מ-${MIN_SAMPLE} עסקאות ומעלה.`];
  const byHour = dimension === 'session' ? rows.filter((row) => row.sessionByHour).length : 0;
  if (byHour) notes.push(`${tradesLabel(byHour)} בלי סשן שמור, ולכן השיוך הוא לפי שעת הכניסה.`);
  const foreign = unit === 'money' ? rows.filter((row) => row.amount === null).length : 0;
  if (foreign) notes.push(`${tradesLabel(foreign)} במטבע שאינו דולר, ולכן לא בסכומים ולא ב-R.`);
  const withoutR = rows.filter((row) => row.r === null).length - foreign;
  if (withoutR && unit === 'money') notes.push(`${tradesLabel(withoutR)} בלי סטופ, ולכן בלי R.`);
  if (withoutR && unit === 'r') notes.push(`${tradesLabel(withoutR)} בלי R Result, ולכן לא בחישובי ה-R.`);
  return notes;
}

function DimensionPicker({ dimensions, value, onChange }) {
  // The session alone is a detail of the trade like the rest. It is market context only
  // beside the answers that trades have from before.
  const split = dimensions.filter((dimension) => dimension.context).length > 1;
  const parts = split
    ? [{ title: 'הקשר שוק', list: dimensions.filter((d) => d.context) }, { title: 'פרטי העסקה', list: dimensions.filter((d) => !d.context) }]
    : [{ title: 'פרטי העסקה', list: dimensions }];
  return (
    <div className="mb-4 flex flex-wrap gap-x-5 gap-y-3">
      {parts.map(({ title, list }) => (
        <div key={title} role="group" aria-label={title} className="flex flex-wrap items-center gap-1.5">
          <span className="w-full text-[11px] text-text-muted sm:w-auto sm:me-1">{title}</span>
          {list.map(({ id, label }) => (
            <button key={id} type="button" aria-pressed={value === id} onClick={() => onChange(id)}
              className={`h-8 cursor-pointer whitespace-nowrap rounded-lg border px-3 text-xs font-medium transition-colors ${
                value === id
                  ? 'border-accent-primary/30 bg-accent-primary/15 text-accent-primary'
                  : 'border-border-primary bg-bg-tertiary text-text-muted hover:text-text-primary'
              }`}>
              {label}
            </button>
          ))}
        </div>
      ))}
    </div>
  );
}

/**
 * Results by market context, asset, strategy, direction or timeframe, with the same
 * numbers for every group and one short line about the best and the worst of them.
 * The journal's statistics and the backtest dashboard both show it. `data` comes
 * from performanceBreakdown.js.
 */
export default function PerformanceBreakdownCard({ data, className = 'rounded-2xl mb-4' }) {
  const [chosen, setChosen] = useState(null);
  const [showAll, setShowAll] = useState(false);
  const opening = useMemo(() => firstDimension(data), [data]);
  const dimensions = useMemo(() => dimensionsOf(data), [data]);
  // A split can be missing in another period, when none of its trades has that field.
  const dimension = dimensions.some(({ id }) => id === chosen) ? chosen : opening;
  const { groups, insight, rated } = useMemo(() => breakdownBy(data, dimension), [data, dimension]);
  if (!data.rows.length) return null;

  const { label, context } = DIMENSIONS.find((d) => d.id === dimension);
  const inMoney = data.unit === 'money';
  const named = groups.some((group) => group.key);
  const visible = showAll ? groups : groups.slice(0, SHOWN);

  return (
    <section className={`border border-border-primary bg-bg-secondary p-4 md:p-5 ${className}`} aria-labelledby="breakdown-title" data-testid="performance-breakdown">
      <h3 id="breakdown-title" className="text-sm font-semibold text-text-primary">ניתוח ביצועים</h3>
      <p className="mb-4 mt-0.5 text-[11px] text-text-muted">איפה אתה מרוויח ואיפה אתה מפסיד</p>

      <DimensionPicker dimensions={dimensions} value={dimension} onChange={(id) => { setChosen(id); setShowAll(false); }} />

      {!named ? (
        <p className="text-sm leading-relaxed text-text-muted" data-testid="breakdown-empty">
          לאף עסקה בתקופה הזו אין {label}.{context && ' בוחרים אותו בטופס העסקה, וזה לא חובה.'}
        </p>
      ) : (
        <>
          {insight && <Insight insight={insight} inMoney={inMoney} />}
          {rated < 2 && (
            <p className="mb-3 text-xs text-text-muted" data-testid="breakdown-waiting">
              תובנה תופיע כאן כשיהיו לפחות {MIN_SAMPLE} עסקאות בשתי קבוצות.
            </p>
          )}

          <div className="hidden overflow-x-auto xl:block"><GroupTable label={label} groups={visible} inMoney={inMoney} /></div>
          <ul className="grid gap-2 md:grid-cols-2 xl:hidden" aria-label={label}>
            {visible.map((group) => <GroupCard key={group.key} group={group} inMoney={inMoney} />)}
          </ul>

          {groups.length > SHOWN && (
            <button type="button" onClick={() => setShowAll(!showAll)} aria-expanded={showAll}
              className="mt-3 h-9 w-full cursor-pointer rounded-lg border border-border-primary text-xs font-medium text-text-secondary transition-colors hover:text-text-primary">
              {showAll ? 'הצג פחות' : `הצג את כל ה-${groups.length}`}
            </button>
          )}

          <ul className="mt-3 space-y-0.5 text-[11px] leading-relaxed text-text-muted">
            {notesOf(data, dimension).map((note) => <li key={note}>{note}</li>)}
          </ul>
        </>
      )}
    </section>
  );
}
