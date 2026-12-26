# Ideas for what comes next

What is here is an idea, not a promise. What the app does today is in [`README.md`](README.md).

## ⭐ Auto-Live: trades that write themselves

**The idea:** connect the exchange once, and from that moment every trade that
opens there is handled without a manual sync and without any setup:

1. **A push at once:** "🔵 BTCUSDT Long opened · entry 64,200 · 10x"
2. **The trade is created in the journal** (`status: open`) and shows up as a live one
3. **When it closes,** it closes in the journal with the P&L of the exchange, and a push says how it ended

**What is there:** a cron that finds new positions and sends a push, open
positions of the exchange in the journal tab "פוזיציות פתוחות", and a Worker
that can write to Firestore.

**What is missing:**
- A function in the Worker that creates a trade
- Creating and closing from the cron, with a fixed `externalId`, so a manual sync does not make a second copy
- A "LIVE" mark on the trade, and a switch in the settings

**Cost:** close to zero on the free tiers, as long as KV is written only when
something changes (an open or a close) and not on every tick. The first limit
is around 30 active users, and Workers Paid (5 dollars a month) solves it.

**In steps:** Bybit from end to end → MEXC → OKX and Bitget, which need a check
with real keys.

## Goals and challenges
- Monthly goals: win rate, a minimum of trades, a limit for a day's loss
- A progress bar, and a push when a goal is close
- "30 days challenge": days in a row with a mental score above 7

## Comparing periods
- This month against the last one, side by side
- Win rate, P&L, profit factor and expectancy in one table, with what got better and what got worse

## Before the entry
- A limit for a day's loss, with an alert (belongs to the goals)
- A risk score for a trade before it opens

## While a trade is open
- A running timer, the distance from the stop and the target, and the exposure of all open trades together
- A reminder to look at the trade every few minutes

## MetaTrader 5, live
- Report files of MT4 and MT5 can be imported. A live connection was built and removed in December 2026, because it needed a program that runs all the time on the trader's computer.
- Another way, for a later time: a service such as MetaApi

## A community feed
- Sharing trades in a public feed (opt-in), likes, comments, following traders
- **Careful:** it needs many Firestore reads and writes, and can go over the free quota

## Done since this list was written
- Position size by risk (the calculator)
- AI coach and one TradeAI chat that answers from the trader's own trades
- Sync with the exchanges
- A weekly summary, as a page and as a push (#843)
- Replay: a simulator on charts of the past (#840), and a chart for every trade (#862)
- What one rule would have changed in closed trades (#842)
- Charts on a trade, as TradingView links

## Suggested order
1. Auto-Live on Bybit
2. Goals, with the limit for a day's loss
3. Comparing periods
4. The rest, by what users ask for
