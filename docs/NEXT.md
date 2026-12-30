# What is still open

> An internal hand-over note. The product is described in [`README.md`](../README.md).
> Whoever starts on a new machine, a person or an AI agent, reads this file first, and then [`CLAUDE.md`](../CLAUDE.md).
> No email addresses, names of personal accounts or commands that upload secrets are written here.

**Last updated:** 28/12/2026.

---

## Where things stand

- **Live:** version 2.6.1 at [tradeoslive.web.app](https://tradeoslive.web.app). The last release is #912 (28/12/2026). The top row of the table in [`docs/RELEASES.md`](RELEASES.md) is always the last release.
- **On `dev`, waiting for the next release:** #914 and #915, the sign of an amount stays in front of it in Hebrew text, #917, dates of 2027 in the economic calendar, #918, small display fixes (the import window on a phone, "-0.00", one trade in Hebrew), #919, the same wording in the daily notification, #920, a choice of journal in TradeAI, #921 and #922, regular and advanced backtest journals with several exits in one trade, #923, no more notifications on every trade of an exchange, #924, Node 24 for the functions of the admin's notifications, and documents. Nothing in it is urgent.
- To see what waits at any moment: `git fetch origin && git log --oneline origin/main..origin/dev`.

## Shipped since November

The whole list is in [`CHANGELOG.md`](../CHANGELOG.md). The big ones:

- **Trading simulator** in the backtest page (Premium), with economic news on the charts, and **a chart for every trade** of the journal.
- **TradeAI:** one chat that also answers from the trader's own trades.
- **Statistics:** risk analysis, results split by market context, "שיפורים" (what a rule would have done to the closed trades), and a weekly summary by push.
- **Trades that do not pay in dollars** (USDJPY, crosses, DAX) are counted in dollars.
- **Economic calendar** from a GitHub Action, and **wallets** read from Alchemy.
- **Free and Premium:** the limits of the free plan, 50 AI questions a day in Premium, and export to Excel by choice.

## Open

| Subject | What is needed | Who |
|---|---|---|
| **Terms of use and privacy policy** | A legal text from a lawyer. Then `/terms`, `/privacy` and a link in the sign-up form. Until then these two addresses only open the app. The input is ready: [`docs/legal/DATA_INVENTORY.md`](legal/DATA_INVENTORY.md), with the open questions in section 9 | Owner |
| **Online payments** | Waits until there is a registered business. The plan is crypto payments first and cards (Grow) after them. Check the prices and the terms of a provider before choosing it. The one place to connect it: `src/services/paymentService.js` (`PAYMENTS_ENABLED = false`). Until then Premium is given by an admin or with a coupon | Owner |
| **Default Hosting site** | The live site works on `tradeoslive`. If it was not done yet, turn off the default one: `firebase hosting:disable --project tradeos-91a58 --site tradeos-91a58`. Do not remove `tradeos-91a58.firebaseapp.com` from the authorized domains | Owner |
| **Functions of the admin's notifications** | They are deployed by hand and only on the paid-by-use plan of Firebase (Blaze). Look at the name of the plan in the Firebase console first. On Spark they do not run, and a deploy would ask for a card: do not. On Blaze: `firebase deploy --only functions --project tradeos-91a58`, and when it asks how many days to keep container images, answer 1, so old images do not pile up past the free storage | Owner |
| **Cloudflare: a second admin** | Add a second admin to the app's Cloudflare account (*Manage account → Members*), so one lost login does not lock the site. Do not write a personal address in the repository | Owner |
| **Firestore location** | Firebase console → Firestore → Settings. Needed for the legal document | Owner |
| **Open positions against an exchange** | Compare the journal tab "פוזיציות פתוחות" with the exchange itself, positions and orders. Read-only | Owner |
| **Economic news in the simulator** | The results in `src/data/econNews.json` are written by hand, and they go up to 22/12/2026. Later releases show a time without a number. How to add them: [`docs/ECON_NEWS.md`](ECON_NEWS.md) | Developer |
| **Dates of 2028** | The official dates in `src/data/econDates.json` and `src/data/econNews.json` end on 31/12/2027. How to extend them: [`docs/ECONOMIC_CALENDAR.md`](ECONOMIC_CALENDAR.md) | Developer |
| **Binance sync** | Needs a fixed IP address. Until then: CSV import | - |

**Decided, do not start again without the owner:**

- TradingView's charting library ([the old plan](specs/tradingview-charting-library.md)): its terms do not allow it behind a payment. The simulator and the trade chart use KLineChart.
- The automatic connection to MetaTrader 5 was built and taken out (#867). Importing a report file of MT4 or MT5 stays.

Ideas that nobody promised are in [`FEATURES.md`](../FEATURES.md).

## If nobody works on the site for a while

The site stays up by itself. These stop:

- **After 30 days without a push to `dev`** the test site is deleted. The next push to `dev` brings it back at the same address.
- **After 60 days without a commit** GitHub stops the schedule that downloads the economic calendar. *Admin → System* shows a warning. Turn it on again in *Actions → Economic calendar*.

## Short rules

- Branch from `dev` → PR into `dev` → check on the test site → PR from `dev` into `main`. Never push to `main`. Details in [`CLAUDE.md`](../CLAUDE.md) and [`docs/WORKFLOW.md`](WORKFLOW.md).
- Nothing is merged before the owner writes "מזגי", and nothing goes live before "מזגי לפרוד". See [`docs/RELEASES.md`](RELEASES.md).
- `dev` and `main` are not protected on GitHub. Do not turn on "Automatically delete head branches": a release would delete `dev`.
- The test site and the live site share one Firestore. What is saved or deleted on the test site is saved or deleted for real.
- `APP_VERSION` changes only when the owner says so.
- Firestore rules are deployed by hand, from the root of the repository:
  `firebase deploy --only firestore:rules --project tradeos-91a58`.
- Worker secrets are set in the dashboard of the app's account or in CI. Values never enter Git. The names are in the README, under Secrets.
- Checks before every PR: `npm test`, `npm run lint`, `npm run build`, and `npm run test:rules` when `firestore.rules` changes.
- What is written in the repository is in English, and so are the entries of [`CHANGELOG.md`](../CHANGELOG.md). The site itself is in Hebrew.
