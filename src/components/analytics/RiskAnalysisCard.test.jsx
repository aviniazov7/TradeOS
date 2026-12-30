// @vitest-environment happy-dom
import { act } from 'react';
import { afterEach, beforeAll, describe, expect, it, vi } from 'vitest';
import { createRoot } from 'react-dom/client';
import RiskAnalysisCard from './RiskAnalysisCard';
import BacktestAnalytics from '../backtest/BacktestAnalytics';
import JournalAnalyticsTab from '../journal/JournalAnalyticsTab';
import { computeDashboardStats } from '../../utils/dashboardStats';
import { backtestRiskRows, riskReport } from '../../utils/riskAnalysis';

vi.mock('../journal/JournalCharts', () => ({ default: () => null }));
vi.mock('./SessionAnalysisChart', () => ({ default: () => null }));
vi.mock('./DayOfWeekChart', () => ({ default: () => null }));

const DAY = 86400000;
const now = Date.now();
const at = (daysAgo) => new Date(now - daysAgo * DAY).toISOString();
const resultOf = (r) => (r > 0 ? 'win' : r < 0 ? 'loss' : 'breakeven');
// Oldest first, one trade a day, the last one yesterday.
const backtests = (rs) => rs.map((r, i) => ({ id: `b${i}`, pair: 'EURUSD', strategy: 'Breakout', timeframe: '1h', session: 'London', rResult: r, result: resultOf(r), date: at(rs.length - i) }));
// 24 trades. The running total climbs to +7R and then falls 4R.
const LIST = [2, 2, -1, 2, 2, -1, -1, -1, 1, -1, -1, 2, -1, 2, 1, -1, 2, 1, -1, -1, 2, 2, -1, 2];

let view;
async function mount(node) {
  const el = document.createElement('div');
  document.body.appendChild(el);
  const root = createRoot(el);
  await act(async () => { root.render(node); });
  view = { el, root, render: (next) => act(async () => { root.render(next); }) };
  return view;
}
// Numbers sit in isolates, so the text is compared without the marks.
const clean = (node) => node.textContent.replace(/[\u200e\u200f\u2066-\u2069]/g, '').replace(/\s+/g, ' ');
const card = () => view.el.querySelector('[data-testid="risk-analysis"]');
const tile = (label) => [...view.el.querySelectorAll('[data-testid="risk-analysis"] .truncate')]
  .find((node) => node.textContent === label).closest('.rounded-xl');

beforeAll(() => { globalThis.IS_REACT_ACT_ENVIRONMENT = true; });
afterEach(async () => {
  await act(async () => { view.root.unmount(); });
  view.el.remove();
});

describe('risk analysis card', () => {
  it('shows the drawdown in R and as a percent of the peak it fell from', async () => {
    await mount(<RiskAnalysisCard rows={backtestRiskRows(backtests(LIST))} noR="" />);
    const { drawdown } = riskReport(backtestRiskRows(backtests(LIST)));
    expect(drawdown).toMatchObject({ r: 4, peak: 7 });
    expect(clean(tile('ירידה מקסימלית'))).toContain('-4.00R');
    expect(clean(tile('ירידה מקסימלית'))).toContain('57% מהשיא (+7.0R)');
    expect(clean(tile('ירידה מקסימלית'))).not.toContain('נמחק');
  });

  it('explains a fall of more than the whole profit', async () => {
    // Up to +3R, and then five losses down to -2R.
    await mount(<RiskAnalysisCard rows={backtestRiskRows(backtests([2, 1, -1, -1, -1, -1, -1]))} noR="" />);
    expect(clean(tile('ירידה מקסימלית'))).toContain('-5.00R');
    expect(clean(tile('ירידה מקסימלית'))).toContain('167% מהשיא (+3.0R)');
    expect(clean(tile('ירידה מקסימלית'))).toContain('כל הרווח נמחק, ועוד 2.0R');
  });

  it('shows Sharpe, Sortino, the losing streak, the worst day and the worst trade', async () => {
    const rows = backtestRiskRows([
      ...backtests(LIST),
      { pair: 'XAUUSD', rResult: -2.5, result: 'loss', date: '2026-03-04' },
      { pair: 'XAUUSD', rResult: -0.5, result: 'loss', date: '2026-03-04' },
    ]);
    await mount(<RiskAnalysisCard rows={rows} noR="" />);
    const risk = riskReport(rows);
    expect(clean(tile('Sharpe Ratio'))).toContain(risk.sharpe.toFixed(2));
    expect(clean(tile('Sortino Ratio'))).toContain(risk.sortino.toFixed(2));
    expect(clean(tile('רצף הפסדים מקסימלי'))).toContain(String(risk.losingStreak.count));
    expect(clean(tile('היום הגרוע ביותר'))).toContain('-3.00R');
    expect(clean(tile('היום הגרוע ביותר'))).toContain('04/03/2026 · 2 עסקאות');
    expect(clean(tile('העסקה הגרועה ביותר'))).toContain('-2.50R');
    expect(clean(tile('העסקה הגרועה ביותר'))).toContain('XAUUSD · 04/03/2026');
  });

  it('shows a ratio that rounds to zero as 0.00, with no minus and not in red', async () => {
    // As many wins as losses, and the losses are a hair bigger: a tiny negative Sharpe and Sortino.
    const rows = backtestRiskRows(backtests(Array.from({ length: 24 }, (_, i) => (i % 2 ? 1 : -1.0001))));
    const risk = riskReport(rows);
    expect(risk.sharpe).toBeLessThan(0);
    expect(risk.sharpe).toBeGreaterThan(-0.005);
    await mount(<RiskAnalysisCard rows={rows} noR="" />);
    for (const [label, zero] of [['Sharpe Ratio', '0.00'], ['Sortino Ratio', '0.00'], ['תוצאה סופית צפויה', '0.0R']]) {
      expect(clean(tile(label))).toContain(`${label}${zero}`);
      expect(tile(label).querySelector('.text-loss')).toBeNull();
    }
  });

  it('shows the 1,000 scenarios: the expected fall, how many end in profit and where they end', async () => {
    const rows = backtestRiskRows(backtests(LIST));
    await mount(<RiskAnalysisCard rows={rows} noR="" />);
    const { simulation } = riskReport(rows);
    const text = clean(view.el.querySelector('[data-testid="risk-simulation"]'));
    expect(text).toContain('1,000 תרחישים. בכל תרחיש נבחרות באקראי 24 עסקאות');
    expect(text).toContain(`-${simulation.drawdown.typical.toFixed(1)}R`);
    expect(text).toContain(`-${simulation.drawdown.bad.toFixed(1)}R`);
    expect(text).toContain(`${simulation.profitPercent.toFixed(1)}%`);
    expect(text).toContain(`הסתיימו ברווח: ${simulation.profitable}`);
    expect(text).toContain(`לא הסתיימו ברווח: ${1000 - simulation.profitable}`);
  });

  it('says how many scenarios ended in a range when its bar is pointed at or tapped', async () => {
    const rows = backtestRiskRows(backtests(LIST));
    await mount(<RiskAnalysisCard rows={rows} noR="" />);
    const { bars } = riskReport(rows).simulation;
    const chart = view.el.querySelector('[role="img"]');
    expect(chart.children).toHaveLength(bars.length);
    const highest = bars.findIndex((bar) => bar.count === Math.max(...bars.map((b) => b.count)));
    await act(async () => { chart.children[highest].click(); });
    const line = clean(view.el.querySelector('[data-testid="scenario-spread"] p'));
    expect(line).toContain(`${bars[highest].count} תרחישים`);
    expect(line).toMatch(/בין [+-]?\d+R ל-[+-]?\d+R/);
    // A new list of trades can have fewer bars than the one pointed at.
    await view.render(<RiskAnalysisCard rows={backtestRiskRows(backtests([1, 1]))} noR="" />);
    expect(clean(view.el.querySelector('[data-testid="scenario-spread"] p'))).toContain('התוצאה הסופית של כל התרחישים');
  });

  it('warns below 20 trades with an R, and only then', async () => {
    const warning = () => view.el.querySelector('[data-testid="risk-small-sample"]');
    await mount(<RiskAnalysisCard rows={backtestRiskRows(backtests(LIST.slice(0, 19)))} noR="" />);
    expect(clean(warning())).toBe('מדגם קטן: 19 עסקאות עם R. מתחת ל-20 עסקאות התוצאות לא יציבות, וכל עסקה חדשה יכולה לשנות אותן הרבה.');
    await view.render(<RiskAnalysisCard rows={backtestRiskRows(backtests(LIST.slice(0, 20)))} noR="" />);
    expect(warning()).toBeNull();
  });

  it('counts the trades without an R and says they are left out', async () => {
    const old = Array.from({ length: 3 }, (_, i) => ({ pair: 'EURUSD', rResult: 0, result: 'win', date: at(40 + i) }));
    await mount(<RiskAnalysisCard rows={backtestRiskRows([...backtests(LIST), ...old])} noR="אפשר להשלים." />);
    expect(clean(card())).toContain('24 עסקאות עם R');
    expect(clean(card())).toContain('3 עסקאות בלי R לא נכללו, חוץ מרצף ההפסדים. אפשר להשלים.');
  });

  it('shows no numbers when no trade has an R', async () => {
    await mount(<RiskAnalysisCard rows={backtestRiskRows([{ pair: 'EURUSD', rResult: 0, result: 'win', date: at(1) }])} noR="אפשר להשלים." />);
    expect(clean(card())).toContain('לאף עסקה בתקופה הזו אין R, ולכן אין מה לחשב. אפשר להשלים.');
    expect(view.el.querySelector('[data-testid="risk-tiles"]')).toBeNull();
    expect(view.el.querySelector('[data-testid="risk-simulation"]')).toBeNull();
  });

  it('explains what is missing for a simulation when there is one trade', async () => {
    await mount(<RiskAnalysisCard rows={backtestRiskRows(backtests([1.5]))} noR="" />);
    expect(clean(card())).toContain('לסימולציית Monte Carlo צריך לפחות 2 עסקאות עם R.');
    expect(clean(tile('Sharpe Ratio'))).toContain('—');
  });

  it('is not there at all without trades', async () => {
    await mount(<RiskAnalysisCard rows={[]} noR="" />);
    expect(card()).toBeNull();
  });
});

describe('where the risk analysis is shown', () => {
  it('is on the backtest dashboard, for the chosen period', async () => {
    const list = [...backtests(LIST), { id: 'old', pair: 'EURUSD', rResult: -9, result: 'loss', date: at(200) }];
    await mount(<BacktestAnalytics backtests={list} period="all" />);
    expect(clean(tile('העסקה הגרועה ביותר'))).toContain('-9.00R');
    expect(clean(card())).toContain('25 עסקאות עם R');
    await view.render(<BacktestAnalytics backtests={list} period="month" />);
    expect(clean(tile('העסקה הגרועה ביותר'))).toContain('-1.00R');
    expect(clean(card())).toContain('24 עסקאות עם R');
  });

  it('agrees with the losing streak the backtest dashboard already shows', async () => {
    await mount(<BacktestAnalytics backtests={backtests(LIST)} period="all" />);
    const old = [...view.el.querySelectorAll('span')].find((node) => node.textContent === 'רצף הפסדים');
    const shown = old.parentElement.nextElementSibling.textContent;
    expect(Number(shown)).toBeGreaterThan(1);
    expect(clean(tile('רצף הפסדים מקסימלי'))).toBe(`רצף הפסדים מקסימלי${shown}סה״כ -${shown}.0R`);
  });

  it('is on the statistics tab of the journal, from the trades that have a stop', async () => {
    const trade = (id, netPnl, over) => ({
      id, status: 'closed', result: resultOf(netPnl), direction: 'long', pair: 'XAUUSD', entryPrice: 100, exitPrice: 100 + netPnl,
      stopLoss: 90, quantity: 1, netPnl, pnl: netPnl, entryDate: at(Number(id) + 1), exitDate: at(Number(id)), ...over,
    });
    const trades = [trade('1', 20), trade('2', -10), trade('3', -15), trade('4', 30), trade('5', -40, { stopLoss: null })];
    await mount(
      <JournalAnalyticsTab trades={trades} period="all" onPeriodChange={() => {}} stats={computeDashboardStats(trades, 10000, 'all')}
        activeJournal={{ initialBalance: 10000, exchange: '' }} balanceIsLive={false} displayedCurrentBalance={9985}
        onFilterJump={() => {}} onAddFirstTrade={() => {}} />,
    );
    expect(clean(card())).toContain('4 עסקאות עם R');
    expect(clean(card())).toContain('עסקה אחת בלי R לא נכללה, חוץ מרצף ההפסדים. R מחושב לפי הסטופ של העסקה.');
    expect(clean(tile('ירידה מקסימלית'))).toContain('-2.50R');
    expect(clean(tile('העסקה הגרועה ביותר'))).toContain('-1.50R');
  });
});
