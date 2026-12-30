import { useMemo } from 'react';
import { ShieldAlert } from 'lucide-react';
import StatTile from '../shared/StatTile';
import ScenarioSpread from './ScenarioSpread';
import { MIN_SIMULATION_TRADES, riskReport, SMALL_SAMPLE } from '../../utils/riskAnalysis';
import { formatRatioText, formatRText, shownSign } from '../../utils/signedNumbers';
import { tradesText } from '../../utils/hebrewCount';

const fmtR = (v, digits = 2) => formatRText(v, digits) ?? '—';
const fmtRatio = (v) => (v === null ? '—' : v === Infinity ? '∞' : formatRatioText(v));
const dateText = (day) => day.split('-').reverse().join('/');
const R = ({ value, digits = 1 }) => <bdi dir="ltr">{fmtR(value, digits)}</bdi>;

// The tile cuts a long line. These lines carry the meaning of the number, so
// they wrap instead.
const Note = ({ children }) => <span className="block whitespace-normal leading-snug">{children}</span>;

function fallNote({ r, peak, percent }) {
  if (r === 0) return 'בלי ירידה מהשיא';
  if (percent === null) return 'עוד לפני שנצבר רווח';
  const share = percent >= 1000 ? 'יותר מ-1,000%' : `${percent.toFixed(0)}%`;
  // More than 100% looks like a mistake, so the line says where the fall ended.
  const below = r - peak;
  return (
    <>
      {share} מהשיא (<R value={peak} />)
      {below >= 0.05 && <span className="block">כל הרווח נמחק, ועוד <bdi dir="ltr">{below.toFixed(1)}R</bdi></span>}
    </>
  );
}

function streakNote({ count, r }) {
  if (!count) return 'אין הפסדים';
  return r === null ? null : <>סה״כ <R value={r} /></>;
}

function RiskTiles({ risk }) {
  const { drawdown, sharpe, sortino, losingStreak, worstDay, worstTrade } = risk;
  return (
    <div className="grid grid-cols-2 md:grid-cols-3 xl:grid-cols-6 gap-2" data-testid="risk-tiles">
      <StatTile inset label="ירידה מקסימלית" value={fmtR(-drawdown.r)} tone={drawdown.r > 0 ? 'text-loss' : 'text-text-primary'}
        sub={<Note>{fallNote(drawdown)}</Note>}
        title="הירידה הגדולה ביותר של סך ה-R מהנקודה הגבוהה שלו. מעל 100% אומר שהיא מחקה את כל הרווח שנצבר ועוד" />
      <StatTile inset label="Sharpe Ratio" value={fmtRatio(sharpe)} tone={shownSign(sharpe) < 0 ? 'text-loss' : 'text-text-primary'}
        sub={<Note>תשואה מול תנודתיות</Note>}
        title="ממוצע ה-R חלקי סטיית התקן שלו, לעסקה אחת" />
      <StatTile inset label="Sortino Ratio" value={fmtRatio(sortino)} tone={shownSign(sortino) < 0 ? 'text-loss' : 'text-text-primary'}
        sub={<Note>{sortino === Infinity ? 'אין הפסדים' : 'תשואה מול הפסדים'}</Note>}
        title="כמו Sharpe, אבל רק ההפסדים נחשבים לסיכון" />
      <StatTile inset label="רצף הפסדים מקסימלי" value={losingStreak.count} tone={losingStreak.count ? 'text-loss' : 'text-text-primary'}
        sub={<Note>{streakNote(losingStreak)}</Note>}
        title="כמה עסקאות מפסידות היו ברצף. עסקה שיצאה באפס לא שוברת את הרצף ולא מאריכה אותו" />
      <StatTile inset label="היום הגרוע ביותר" value={worstDay ? fmtR(worstDay.r) : '—'} tone={worstDay ? 'text-loss' : 'text-text-muted'}
        sub={<Note>{worstDay ? <><bdi>{dateText(worstDay.day)}</bdi> · <span className="whitespace-nowrap">{tradesText(worstDay.trades)}</span></> : 'אין יום מפסיד'}</Note>}
        title="סך ה-R הנמוך ביותר ביום אחד" />
      <StatTile inset label="העסקה הגרועה ביותר" value={worstTrade ? fmtR(worstTrade.r) : '—'} tone={worstTrade ? 'text-loss' : 'text-text-muted'}
        sub={<Note>{worstTrade ? <><bdi dir="ltr">{worstTrade.pair}</bdi>{worstTrade.pair && worstTrade.day && ' · '}{worstTrade.day && <bdi>{dateText(worstTrade.day)}</bdi>}</> : 'אין עסקה מפסידה'}</Note>} />
    </div>
  );
}

function Simulation({ simulation }) {
  const { runs, trades, drawdown, profitable, profitPercent, total } = simulation;
  return (
    <div className="mt-5 border-t border-border-primary pt-4" data-testid="risk-simulation">
      <h4 className="text-sm font-semibold text-text-primary">סימולציית Monte Carlo</h4>
      <p className="mt-0.5 text-[11px] leading-relaxed text-text-muted">
        {runs.toLocaleString('en-US')} תרחישים. בכל תרחיש נבחרות באקראי {tradesText(trades)} מתוך התוצאות שלך.
        {' '}אותה עסקה יכולה לעלות יותר מפעם אחת, ולכן גם התוצאה הסופית משתנה.
      </p>
      <div className="mt-3 grid grid-cols-1 lg:grid-cols-5 gap-4">
        <div className="lg:col-span-2 grid grid-cols-2 gap-2 content-start">
          <StatTile inset label="ירידה צפויה" value={fmtR(-drawdown.typical, 1)} tone={drawdown.typical > 0 ? 'text-loss' : 'text-text-primary'}
            sub={<Note>בחצי מהתרחישים היא גדולה יותר</Note>} />
          <StatTile inset label="ירידה בתרחיש קשה" value={fmtR(-drawdown.bad, 1)} tone={drawdown.bad > 0 ? 'text-loss' : 'text-text-primary'}
            sub={<Note>רק ב-5% מהתרחישים היא גדולה יותר</Note>} />
          <StatTile inset label="מסתיימים ברווח" value={`${profitPercent.toFixed(1)}%`}
            sub={<Note>{profitable.toLocaleString('en-US')} מתוך {runs.toLocaleString('en-US')} תרחישים</Note>} />
          <StatTile inset label="תוצאה סופית צפויה" value={fmtR(total.middle, 1)} tone={['text-loss', 'text-text-primary', 'text-profit'][shownSign(total.middle, 1) + 1]}
            sub={<Note>ב-90% מהתרחישים בין <R value={total.low} /> ל-<R value={total.high} /></Note>} />
        </div>
        <ScenarioSpread className="lg:col-span-3" simulation={simulation} />
      </div>
    </div>
  );
}

/**
 * Risk analysis of a list of closed trades, in R. The journal's statistics and
 * the backtest dashboard both show it. `rows` come from riskAnalysis.js.
 * `noR` tells the trader where an R comes from on that screen.
 */
export default function RiskAnalysisCard({ rows, noR, className = 'rounded-2xl mb-4' }) {
  const risk = useMemo(() => riskReport(rows), [rows]);
  if (!risk.trades) return null;

  return (
    <section className={`bg-bg-secondary border border-border-primary p-4 md:p-5 ${className}`} aria-labelledby="risk-title" data-testid="risk-analysis">
      <div className="flex flex-wrap items-start justify-between gap-2 mb-4">
        <div>
          <h3 id="risk-title" className="text-sm font-semibold text-text-primary">ניתוח סיכון</h3>
          <p className="text-[11px] text-text-muted mt-0.5">כמה ירדת בדרך, ומה עוד יכול לקרות עם אותן תוצאות</p>
        </div>
        {risk.sample > 0 && (
          <span className="text-[11px] font-semibold px-2.5 py-1 rounded-full border border-border-primary bg-bg-tertiary text-text-secondary">
            {tradesText(risk.sample)} עם R
          </span>
        )}
      </div>

      {risk.sample === 0 ? (
        <p className="text-sm text-text-muted">לאף עסקה בתקופה הזו אין R, ולכן אין מה לחשב. {noR}</p>
      ) : (
        <>
          {risk.smallSample && (
            <div className="mb-3 flex items-start gap-2 rounded-xl border border-breakeven/25 bg-breakeven/5 px-3 py-2.5" data-testid="risk-small-sample">
              <ShieldAlert className="w-4 h-4 text-breakeven shrink-0 mt-0.5" />
              <p className="text-[12px] text-text-secondary leading-relaxed">
                <span className="font-semibold text-text-primary">מדגם קטן: {tradesText(risk.sample)} עם R.</span>
                {' '}מתחת ל-{SMALL_SAMPLE} עסקאות התוצאות לא יציבות, וכל עסקה חדשה יכולה לשנות אותן הרבה.
              </p>
            </div>
          )}

          <RiskTiles risk={risk} />

          <p className="mt-3 text-[11px] leading-relaxed text-text-muted">
            Sharpe ו-Sortino מחושבים לעסקה אחת ולא לשנה, ולכן הם נמוכים מהמספרים שקרנות מפרסמות.
            {risk.excluded > 0 && (
              <span className="block">
                {risk.excluded === 1 ? 'עסקה אחת בלי R לא נכללה' : `${tradesText(risk.excluded)} בלי R לא נכללו`}, חוץ מרצף ההפסדים. {noR}
              </span>
            )}
            {!risk.simulation && <span className="block">לסימולציית Monte Carlo צריך לפחות {MIN_SIMULATION_TRADES} עסקאות עם R.</span>}
          </p>

          {risk.simulation && <Simulation simulation={risk.simulation} />}
        </>
      )}
    </section>
  );
}
