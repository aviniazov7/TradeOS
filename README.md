<div align="center">

<img src="https://readme-typing-svg.demolab.com/?lines=TradeOS+%E2%80%94+Trading+Operating+System;Journal+%E2%80%A2+Analytics+%E2%80%A2+Backtest+%E2%80%A2+Web+Push+Alerts&font=Fira+Code&size=22&duration=2800&pause=900&color=F7A600&center=true&vCenter=true&width=720&height=50" alt="TradeOS" />

<br/>

![React](https://img.shields.io/badge/React-19-61DAFB?logo=react&logoColor=000&style=for-the-badge)
![Vite](https://img.shields.io/badge/Vite-7-646CFF?logo=vite&logoColor=fff&style=for-the-badge)
![Firebase](https://img.shields.io/badge/Firebase-12-FFA000?logo=firebase&logoColor=000&style=for-the-badge)
![Cloudflare](https://img.shields.io/badge/Cloudflare%20Workers-F38020?logo=cloudflare&logoColor=fff&style=for-the-badge)
![Tailwind](https://img.shields.io/badge/Tailwind-4-06B6D4?logo=tailwindcss&logoColor=fff&style=for-the-badge)

<br/>

<img src="public/og-image.png" alt="TradeOS, trading performance analysis" width="720" />

</div>

# TradeOS — Trading Operating System

A trading journal and analytics platform for crypto, stocks and futures traders: trade journal with R-multiples, live exchange sync, a live trading desk, backtesting, a psychology journal, market data, an AI coach and Web Push alerts. The product UI is **Hebrew, right-to-left**. This repository's documentation is in English.

**Live:** [https://tradeoslive.web.app](https://tradeoslive.web.app) · **Working from another machine?** Read [`docs/NEXT.md`](docs/NEXT.md) first (what is open, what shipped) and [`CLAUDE.md`](CLAUDE.md) (the rules for any AI agent or developer). Site ids `tradeos`, `tradeosapp`, and `tradeos-app` are reserved by other Firebase projects, so production uses site `tradeoslive`. The default Hosting site `tradeos-91a58` is not deployed; disable it with `firebase hosting:disable --project tradeos-91a58 --site tradeos-91a58` (it cannot be deleted).

---

## Features

### Trading journal
- Three asset classes — crypto, stocks and CME futures — with their own forms, fees and risk maths. Several journals per user (free plan: 1).
- Single-screen **trade ticket**: entry, stop, targets, scale-in fills, exits with per-target percentages, commission and swap (or the net P&L the broker shows, and the commission is worked out from it), trade plan checklist and adherence, up to four TradingView chart links (snapshot preview when the link is a `tradingview.com/x/` share), notes, tags, strategy and timeframe memory. Older chart screenshots saved as Firestore data URLs still display, read-only.
- Automatic P&L, ROI, **R-multiple** (against the *original* stop), fees from per-journal **commission presets**, **MAE / MFE** excursion, partial exits and break-even moves.
- **A chart in the details of every trade** (`TradeChart.jsx`): candles with the entry, the stop, the targets and the exits, what came before and after, and a choice of timeframe. While a trade is open the chart moves with the price, and the window shows its floating P&L and R. Prices: coins and gold straight from Bybit (gold's future stands in for dates before Bybit listed it), forex, indices and stocks from Yahoo through `/candles`. A future or an index is moved onto the fills of the trade, because a broker's price is some points away from it. Yahoo keeps candles under an hour for 59 days, so an older trade there has hours.
- The **session** of a trade fills itself in from the entry time. The statistics page and the backtest dashboard split the results by session, asset, strategy, trigger (backtest), direction and timeframe, and conclude nothing from a group under 10 trades. A trade that has a market regime, a setup type or a direction bias from before keeps it, and those trades can be split by it too.
- Filters (pair, strategy, result, tag, dates) that persist across reloads; monthly calendar with daily P&L; CSV import/export; an Excel file of all the data or of a chosen part of it (profile); MetaTrader 4/5 HTML statement import (closed trades, saved as CFD/forex with the statement's P&L, commission and swap); duplicate detection; 5-second undo for deletes.
- **Prop-firm tracker** (profit target, daily/overall drawdown rules) per journal.
- **Stocks journal** with company logos and live quotes (via the Worker); an **exchange** tab only for crypto journals.
- Entry and exit times can't be set in the future, nor an exit before the entry.

### Exchange sync (read-only)
- Direct API sync from **Bybit, MEXC, OKX, Bitget** and **Hyperliquid** (wallet address only, public data); **Binance** is CSV-only (its API needs a static IP).
- **Interactive Brokers** syncs through the Flex Web Service with a report-only token and a saved Flex Query, or imports a Flex Query report file. Executions are grouped into round-trip trades.
- **Israeli brokers** (Colmex Pro, מיטב טרייד, IBI, פסגות, אקסלנס, אינטראקטיב ישראל and others) are in the broker picker, searchable in Hebrew and English. Their trades come in through the CSV import, which auto-maps common English and Hebrew column names.
- Keys are stored **encrypted on the server** and the app tells users to create **read-only** keys. See [Security](#security--privacy).
- Re-sync upserts existing trades; OKX/Bitget passphrases supported; accurate entry/exit timestamps.

### Open positions (journal tab)
- Live open positions and open orders from the connected exchanges (read-only), on the journal tab "פוזיציות פתוחות".
- `/terminal` redirects there. Chart screenshots are not uploaded; a trade can carry a TradingView link with a snapshot or embed preview.

### Dashboard
- Portfolio value and equity curve (week / month / all), an AI "agent" read of your trades with the TradeAI avatar, win rate, win/loss ratio, profit factor, streaks, performance score, recent trades, per-journal cards, market snapshot and news.
- An exchange row: the connected venues and their balance, plus one line of every exchange and broker that can still be added (API venues open the connection tab, Israeli brokers open the CSV import).
- Small samples are shown honestly: no score before 5 closed trades, no win/loss ratio until there is a loss.
- **Weekly summary** (`/weekly`, from a line on the home page): the week's net and days, what worked, what cost money, and one habit to change, found over eight weeks of closed trades. The page and the push notification run the same code (`src/utils/weeklySummary.js`).

### Analytics & backtesting
- **Risk analysis** ("ניתוח סיכון", on the backtest dashboard and in the journal's analytics tab): max drawdown in R and as a percent of the peak, Sharpe and Sortino per trade, the longest losing streak, the worst day and trade, and 1,000 Monte Carlo scenarios drawn from the trader's own R results. Trades without an R are left out and counted, and a small sample (under 20) is marked. The numbers come from `src/utils/riskAnalysis.js`.
- Equity, session (Israel time), day-of-week and duration analysis; Sharpe, Sortino, Calmar, drawdown and recovery.
- **Improvements** ("שיפורים", a view in the journal's analytics tab): replays the closed trades as if a rule had been on, and shows the difference in money, the two equity lines, and the trades behind it. The engine is `src/utils/whatIf.js`: it judges each trade only by what was known when it opened, and suggests a rule only when it paid in both halves of the period.
- Separate **backtest journals** with their own analytics and a shareable strategy view. A regular one asks for the result only; an advanced one (`advanced` on the journal) also for the entry, stop, target and one or more exits, and works out the R from them (`src/utils/backtestPrices.js`). The public API and MCP can read them, plus trading plans, morning/evening journals, and live-journal risk rules. Stats accept `groupBy=session|setup|weekday|hour`. Writes stay on live journals. Business ledger and notebook stay off the API. See [docs/API.md](docs/API.md) and [docs/MCP.md](docs/MCP.md).
- **Simulator** ("סימולטור", the third tab of `/backtest`, Premium): trade a chart of the past candle by candle. On a computer it fills the window like a trading platform, and the settings, the trade and the AI open only when they are needed. Up to four charts on one clock with one crosshair, that can be dragged to any side and resized, indicators, drawing tools, yesterday's and today's high and low, and entry, stop and targets that can be dragged on the chart. Nothing after the clock is shown. A trade that closes is saved to the backtest journal by itself with its prices, R, highest R, how far it went against, exits, session and a small chart. The place, the open trade and the look of the charts are saved in the account, so the simulator opens at the same candle on any device. A guide goes over the screen and explains it. The AI can read the chart, check a plan before the entry, and review a trade or the whole run; it gets percents and R only, never a date or a price.
  - Economic news (US releases, and rate decisions of the big central banks) are marked under the candle they came in, with no result before its time. The ones that come out during a trade are saved with it. A trade typed in by hand can take them from a list of its day. The data is a file in the app: [docs/ECON_NEWS.md](docs/ECON_NEWS.md).
  - Prices: crypto comes from Bybit or Binance straight to the browser. Gold, forex, indices and stocks come from Yahoo through the Worker's `/candles`, which has about 60 days of 5-minute candles; gold falls back to Bybit for older dates.

### Portfolio, plans and tax
- **Portfolio** (`/portfolio`): DCA plans and their performance, plus read-only on-chain wallet balances (EVM, Solana, Bitcoin).
- **Trading plans** with entry/exit rules, checklists and chart links.
- **Tax report**: realised gains in ILS using Bank of Israel exchange rates (linked from the profile).

### Mentality zone
- Morning and evening journals (emotions, sleep, lessons). The morning routine list and plan rules can be edited per account. **They are private to the user: admins cannot read them.**
- A **development map**: a stage assessment built from the user's own trades, plans and journals, with an animated journey path, strengths/blockers and an AI read.

### Market, news and AI
- **Market**: crypto and the capital market. An asset-class filter (`?asset=`) opens indices (S&P 500 sector map, large-cap movers), commodities, a US Treasury yield curve with the 10Y-2Y and 10Y-3M spreads, and forex. Crypto keeps global stats (including 24h volume change), Fear & Greed, altcoin season, gainers/losers, heatmap, funding / open interest / long-short ratios and a live liquidation stream. **"כסף גדול"** (`?tab=money`) shows SEC Form 4 insider buys and sells for stocks and whale tracking for crypto. Polymarket is Premium. Every panel shows an error state with retry when a source fails.
- **The TradeAI chat** (`/trade-ai`): one chat for everything. `src/utils/dataChat/route.js` decides who answers each question. A question about the trader's own trades ("where do I lose the most", "what changed this month") is answered from the journal that is chosen in the header of the chat, or from all of them together (`src/utils/journalBooks.js`; the choice is kept on the device and does not change the journal page): the browser reads the question, picks the trades of the signed-in user, and works out every number in code (`src/utils/dataChat/`). The model gets only that answer and the facts behind it, and puts them into simple words (`POST /ai-data-chat`, `worker/dataChat.js`). Its words are checked against the facts on the Worker and again in the browser. One wrong number, name or conclusion, and the answer that the code wrote is shown instead. Under every answer: how many trades, which period, which journal. A picture of a chart is analyzed by the vision model (Premium), the open risk and the trading plan are checked in place with no model, and the rest is a conversation with the model (`POST /ai-chat`). Conversations are kept on the device for each user, and the last 40 questions about the trades in the user's own account (`users/{uid}/settings/aiDataLog`).
- **News**: one feed for the whole market with an asset-class filter, and an **economic calendar** with a switch for the "high-impact USD event in an hour" push. Headlines are translated to Hebrew when a page opens. On Premium that comes out of the shared TradeAI quota, and on the free plan it has an allowance of its own (15 requests a day), so it does not use up the user's questions. When it is spent the feed stays in the original English, with no error.
- **TradeAI**: chat, a chart analyzer, the AI coach and the simulator's AI, plus news translation and the coin-page project description. Every one of those model calls draws from one daily quota (the `AI_QUOTA` Durable Object): 5/day on the free plan, 50/day on Premium, both by the day in Israel. News headlines, which a page translates by itself, are counted apart. The quota is checked before the provider is called, and a failed call is refunded. A spent quota hides the coin-page AI description. The separate free coach allowance of 5 runs/month is gone — coach uses this same quota. Numbers in AI answers stay left-to-right inside Hebrew text; all AI HTML is sanitized.

### Landing page and demo
- A logged-out visit to `/` opens the public landing page (`/welcome`). `/demo` is a sample-data journal built in the browser from a fixed seed, with no sign-in and no Firestore.

### Accounts, plans and accessibility
- Google or email sign-in; password policy (8+ chars, an uppercase letter and a digit); an unverified-email reminder; profile photo; complete **account deletion** (see Security).
- **Free / Premium** plans with coupons. Online payments are not live yet — Premium is granted manually or by coupon.
- Light/dark theme, an accessibility menu and statement, installable PWA with silent updates.

---

## Notifications

Everything is **Web Push** (VAPID, encrypted payloads) keyed by user id — no external bot. Users configure them in *Profile → Notifications*; the economic-calendar alert also has a switch on the *News → Economic calendar* tab. A trade that opens or closes is not announced: the exchange does it itself, at once.

| Alert | When |
|---|---|
| Journal reminder | daily, at a time the user picks |
| Weekly summary | once a week, on a day and hour the user picks (off by default): net, what worked, what cost money, and one thing to improve; opens that week |
| Daily summary | the P&L, trade count and win rate of the journal, at a time the user picks |
| Daily summary of an exchange | at 22:00, for a connected Bybit or MEXC with trades that closed that day |
| Economic calendar | about an hour before a **high-impact USD** event — Hebrew event name, Israel time, forecast and previous value (when the source has them) and a volatility warning; opens the calendar. When the source does not answer, this push and the calendar page use the official release dates ([docs/ECONOMIC_CALENDAR.md](docs/ECONOMIC_CALENDAR.md)) |
| Unusual price move | only when price **and** volume break out together and corroborating coverage explains it |
| Premium expiry | 3 days before and on the day |
| Admin messages | one-off or bulk, sent by an admin |

**Email** is limited to service emails (Premium receipts, coupon redemption) and an admin "come back" campaign. A one-time scan subscribes accounts that already exist and never stored a choice (explicit opt-outs are kept). New signups get an unchecked checkbox and the choice is saved either way, so they are not part of that scan; the Worker mails only profiles where `marketingEmails` is true. The subject starts with the Hebrew word for "advertisement", and every message has a one-click unsubscribe link plus `List-Unsubscribe`. The Worker re-checks each recipient server-side. Delivery is SMTP (worker-mailer on `cloudflare:sockets`). The mailbox and its password are Worker secrets, not files in this repo. Each recipient gets their own message. The consumer mailbox cap is about 500 messages a day; the Worker stops at 450 and reports per-recipient sent, failed, and not-sent counts.

---

## Architecture

```mermaid
flowchart TD
    user["User — browser / installed PWA"] --> spa["React + Vite SPA<br/>Tailwind · Framer Motion · RTL"]

    spa --> svc["Service layer (src/services)<br/>the only code that imports Firebase"]
    svc --> fb["Firebase<br/>Auth · Firestore · Hosting"]
    svc --> w["Cloudflare Worker — trade-os<br/>all HTTP routes"]

    cron{{"Cloudflare Worker — tradeos-alerts<br/>same code, cron every minute<br/>(main jobs every 10 min)"}} --> kv
    w --> kv[("Workers KV<br/>encrypted exchange keys · push subscriptions<br/>schedules · AI quotas · coupons · audit")]
    w --> fb
    cron --> push
    w --> push["Web Push (VAPID)"]

    w --> ex["Exchanges (read-only)<br/>Bybit · MEXC · OKX · Bitget · Hyperliquid"]
    w --> data["Market data<br/>Bybit · Yahoo · CoinGecko · Bank of Israel · ForexFactory"]
    w --> ai["AI — Groq<br/>(Gemini wired but off)"]
    w --> mail["SMTP — email"]

    classDef firebase fill:#FFA000,stroke:#E65100,color:#000
    classDef cloudflare fill:#F38020,stroke:#A04200,color:#000
    classDef react fill:#61DAFB,stroke:#0A6E89,color:#000
    class fb firebase
    class w,cron,kv,push cloudflare
    class spa,svc react
```

- **Hosting** serves the SPA with security headers (`firebase.json`); all dynamic work happens in the Worker or directly against Firestore under security rules.
- **Workers, one codebase** (`worker/`): `trade-os` serves HTTP and `tradeos-alerts` runs the cron. A push to `main` deploys both production Workers. A push to `dev` deploys only the staging Worker `trade-os-staging` and the Hosting channel `dev`.
- Firestore is **shared** by staging and production (there is no separate staging database).

---

## Security & privacy

- **Tenant isolation** — Firestore rules give each user their own data only. On their own profile document users may write only an allowlist of fields (`plan`, `role`, `planExpires` and any privilege-looking field are server-only). The rules have emulator tests (`npm run test:rules`).
- **Exchange API keys** are never stored in Firestore or the browser. They are sent once to the Worker and kept in KV encrypted with AES-GCM (`CREDS_ENCRYPTION_KEY`); Firestore holds only a "connected" marker. The Worker only calls **read** endpoints — it never places orders or withdraws. `.github/workflows/scan-exchange-keys.yml` re-runs a read-only check and prints counts only.
- **Admins** can read most user data (trades, trading journals, plans, backtests) but **not** the mental journals, trade screenshots or settings.
- **Account deletion is complete**: all data, the Auth account, encrypted keys, push subscriptions, the admin's private note, coupon markers, and the local browser cache; payment records are kept but anonymised and the audit entry keeps only an opaque id.
- **Content-Security-Policy** is enforced (see `firebase.json`). Blocked requests from real browsers are still logged by the Worker route `POST /csp-report` (search "CSP report" in Cloudflare → trade-os → Observability). The service worker leaves cross-origin images, fonts, styles and media to the browser, because its own fetches are checked against `connect-src`.
- Passwords: 8+ characters with an uppercase letter and a digit (also set in the Firebase console), email-enumeration protection on.
- Reference documents: [`docs/legal/DATA_INVENTORY.md`](docs/legal/DATA_INVENTORY.md) (what data is collected and where — input for the privacy policy and terms, which still need legal text) and [`docs/qa/TRADEOS_QA_REPORT.md`](docs/qa/TRADEOS_QA_REPORT.md) (the audit and what fixed each finding).

---

## Tech stack

| Layer | Technology |
|---|---|
| UI | React 19, Vite 7, Tailwind CSS 4, Framer Motion, Recharts, KLineChart (the simulator and the chart of a trade), Lucide icons, React Router 7 |
| Data | Cloud Firestore (security rules), Firebase Auth (Google + email), Firebase Hosting |
| Server | Cloudflare Workers + KV (HTTP and cron), Web Push (VAPID), Firebase Cloud Functions (admin notifications, `europe-west1`) |
| Integrations | Exchange REST APIs (HMAC signed server-side), TradingView embeds, Groq (AI), Gmail SMTP (email), Alchemy (wallets), Bank of Israel (FX rates) |
| Quality | Vitest (unit tests), `@firebase/rules-unit-testing` (rules, in the emulator), ESLint, GitHub Actions |
| Documents | jsPDF, a small formula-safe xlsx writer, html-to-image (exports and share cards) |

---

## Project structure

```
TradeOS/
├── src/
│   ├── components/        # one folder per area: admin, analytics, auth, backtest, calculator,
│   │                      #   dashboard, dca, exchange, journal, layout, legal, market, mentality,
│   │                      #   news, onboarding, plans, polymarket, portfolio, premium, profile,
│   │                      #   propfirm, shared, stocks, tax, terminal, wallets, whales
│   ├── contexts/          # Auth, Journal, Backtest
│   ├── hooks/             # data and behaviour hooks
│   ├── services/          # ALL Firebase access + Worker clients (firestoreService, authService, pushService…)
│   └── utils/             # calculations, formatters, constants, pure helpers (+ their tests)
├── worker/                # Cloudflare Worker: index.js (routes + cron) and pure, tested modules
│                          #   (aiQuota, calendarAlert, adminEmail, unsubscribe, accountPurge, cspReport, …)
├── functions/             # Firebase Cloud Functions (admin notifications)
├── tests/rules/           # Firestore security-rules tests (emulator)
├── scripts/               # version bump, key-scan, one-off tooling
├── docs/                  # NEXT.md, VERSIONING.md, legal/, qa/, specs/
├── public/                # static assets, service worker, robots.txt, sitemap.xml
├── firebase.json          # hosting headers (incl. CSP), emulators
├── firestore.rules
└── wrangler.jsonc         # the trade-os Worker (worker/wrangler.toml is the cron Worker)
```

---

## Secrets

Values are not in this repository. Set Worker secrets in the Cloudflare dashboard for the app account (Workers → the TradeOS Worker → Settings → Variables and Secrets) or as GitHub Actions secrets. CI uploads the ones it knows on deploy; secrets that CI does not know survive deploys. Do not commit values, and do not point a local Wrangler login at a Cloudflare account that does not own these Workers.

| Name | Used for |
|---|---|
| `CREDS_ENCRYPTION_KEY` | AES-GCM key for exchange credentials in KV |
| `FIREBASE_SERVICE_ACCOUNT` | Admin SDK on the Worker and in CI |
| `GROQ_API_KEY` | TradeAI |
| `GEMINI_API_KEY` | Optional Gemini route (off unless `GEMINI_ENABLED` is true) |
| `GMAIL_APP_PASSWORD` | Outbound SMTP |
| `ALCHEMY_API_KEY` | Wallet lookups (Ethereum and the networks like it, Solana). Without it only Bitcoin wallets are read |
| `SEC_CONTACT_EMAIL` | Contact address the Worker sends to SEC EDGAR in its User-Agent (`/insider/latest`). Without it the route answers 503 and the stocks view of "כסף גדול" shows the reason |
| `VAPID_JWK` | Web Push |
| `UNSUBSCRIBE_SECRET` | One-click email unsubscribe |
| `MAIL_TO_ADMIN_OVERRIDE` | Optional admin mailbox override |
| `CF_ACCOUNT_ID`, `CF_API_TOKEN` | Read-only Cloudflare analytics for the admin screen |
| `CLOUDFLARE_API_TOKEN` | GitHub Actions deploy token for the app account |

`RESEND_API_KEY` and `MAIL_FROM_*` are no longer read. Exchange API keys are described in [Security & privacy](#security--privacy).

---

## Getting started

**Prerequisites:** Node.js 22.12+ (wrangler requires it); for the rules tests also the Firebase CLI and Java (the Firestore emulator).

```bash
npm install
cp .env.example .env     # Firebase web config (public values)
npm run dev              # http://localhost:5173
```

### Environment variables

```env
VITE_FIREBASE_API_KEY=
VITE_FIREBASE_AUTH_DOMAIN=tradeoslive.web.app
VITE_FIREBASE_PROJECT_ID=
VITE_FIREBASE_STORAGE_BUCKET=
VITE_FIREBASE_MESSAGING_SENDER_ID=
VITE_FIREBASE_APP_ID=
VITE_WORKER_URL=https://trade-os.tradeos.workers.dev   # CI sets this per target
# optional
VITE_GOOGLE_CLIENT_ID=        # Google sign-in popup page (/auth-google)
VITE_RECAPTCHA_SITE_KEY=      # enables Firebase App Check
VITE_USE_EMULATORS=true       # dev server only: talk to the local Auth/Firestore emulators
```

The Firebase web config is public by design; the security boundary is Firestore rules (and optionally App Check).

### Testing

```bash
npm test             # Vitest unit tests (src/ and worker/)
npm run test:rules   # Firestore rules in the emulator (needs Java + Firebase CLI)
npm run lint         # must report 0 errors
npm run build        # must pass on every PR
```

**Local end-to-end without touching production data:**
`firebase emulators:start --only auth,firestore --project tradeos-91a58` in one terminal, then `VITE_USE_EMULATORS=true npm run dev` in another.

---

## Supported exchanges

| Exchange | API sync | CSV import | Notes |
|---|---|---|---|
| Bybit | ✅ | ✅ | closed-PnL endpoint |
| MEXC | ✅ | ✅ | dual-API exit-time matching |
| OKX | ✅ | ✅ | needs passphrase |
| Bitget | ✅ | ✅ | needs passphrase |
| Hyperliquid | ✅ | — | public wallet address, no keys |
| Binance | ❌ | ✅ | API requires a static IP |
| Interactive Brokers | ✅ Flex Web Service | Flex Query report | report-only token and a saved Flex Query; executions grouped into round trips |
| MetaTrader 4 / 5 | ❌ | HTML report | closed trades only; times in broker server time; unsupported symbols are skipped and listed |
| Israeli brokers (Colmex Pro, מיטב, IBI, פסגות, אקסלנס, אינטראקטיב ישראל) | ❌ | ✅ | generic CSV import with English and Hebrew column names; no broker-specific parser yet |

---

## Deployment & release workflow

```
feature/* or fix/*  →  PR  →  dev  →  PR  →  main
```

`main` is production — **never push to it directly**. Production and preview deploys are `.github/workflows/deploy.yml`. A push to `dev` is `.github/workflows/deploy-dev.yml`. Details: [`docs/WORKFLOW.md`](docs/WORKFLOW.md).

| Trigger | What happens |
|---|---|
| Push to `main` | auto-bumps the cache version, builds, deploys Hosting live to site `tradeoslive` (`https://tradeoslive.web.app`), plus both production Workers |
| Push to `dev` | `.github/workflows/deploy-dev.yml` builds against `https://trade-os-staging.tradeos.workers.dev`, deploys that Worker (`wrangler.jsonc` env `staging`), and deploys Hosting channel `dev` on site `tradeoslive` (30 days, renewed each push). Does not deploy `trade-os` or `tradeos-alerts`. |
| Push to `feature/*`, `fix/*`, `hotfix/*`, or a pull request to `dev` | builds and deploys a Hosting **preview channel** on site `tradeoslive` (7 days). URLs look like `https://tradeoslive--CHANNEL-HASH.web.app` |
| Pull request to `main` (branch in this repo) | `.github/workflows/preview-hosting.yml` builds with the same preview env and deploys Hosting only to a 7-day preview channel on target `app` (site `tradeoslive`, project `tradeos-91a58`). The action comments the URL on the PR. No Workers, rules, or functions |

The only manual deploy is **Firestore rules**: `firebase deploy --only firestore:rules --project tradeos-91a58` whenever `firestore.rules` changes (run it from the repository root — it needs `firebase.json`). Firebase Storage is not part of the project config. Hosting production is `firebase deploy --only hosting:app --project tradeos-91a58` (site `tradeoslive` only).

Notes from experience:
- Firebase caps the number of preview channels (~50). When it is reached, new previews fail with HTTP 429 **while CI still reports success** — delete old channels on the app site (`firebase hosting:channel:delete <id> --site tradeoslive`).
- Merging a feature to `dev` and then `dev` to `main` back-to-back is safe: staging and production deploy different Workers and different Hosting targets, and the two workflows do not cancel each other.
- `authDomain` is `tradeoslive.web.app`, same origin as the site, so the Google sign-in screen shows tradeoslive. Hosting serves `/__/auth/*` (reserved `/__/` paths). The app rewrite is `!/__/auth{,/**}` → `/index.html`, so it does not swallow the handler. The Google OAuth web client allows origin `https://tradeoslive.web.app` and redirect URI `https://tradeoslive.web.app/__/auth/handler`. CI adds `tradeoslive.web.app` and `tradeoslive.firebaseapp.com` to Firebase Auth authorized domains on every deploy. Password-reset and email-verification links continue on `tradeoslive.web.app`. If the log says authorized domains are pending, add them under [Authentication → Settings](https://console.firebase.google.com/project/tradeos-91a58/authentication/settings). Do not change `authDomain` away from `tradeoslive.web.app`. Do not remove `tradeos-91a58.firebaseapp.com` from that authorized-domain list, and do not remove `https://tradeos-91a58.firebaseapp.com/__/auth/handler` from the Google OAuth client: that host is the Firebase project's default Auth domain, not the Hosting site.
- Merging to `dev` updates the staging Worker `trade-os-staging` and the Hosting channel `dev`. It does not update `trade-os` or live Hosting. Promote to `main` once staging looks right. Full steps: [`docs/WORKFLOW.md`](docs/WORKFLOW.md).

### Versions

| What | Where | Who changes it |
|---|---|---|
| Marketing version `APP_VERSION` (currently `2.6.1`) | `src/utils/constants.js` | **by hand**, only for a user-visible milestone — see [`docs/VERSIONING.md`](docs/VERSIONING.md) |
| Cache version `CACHE_NAME` (`tradeos-vN`) | `public/sw.js` | **automatically** on every push to `main` (`scripts/bump-version.mjs`) — never edit it |

The profile page footer shows both, for example `TradeOS v2.6.1 · build 372`: the marketing version and the build number (the `N` of `CACHE_NAME`).

### Silent updates

There is no update banner. The service worker `skipWaiting()`s and `clients.claim()`s, so a new build takes over immediately and the fresh assets are served the next time the app is opened or reloaded; the page is never reloaded mid-session. If an open tab still asks for a chunk from the previous build, it hard-reloads once onto the new build (`src/utils/chunkReload.js`); the guard resets after a healthy reload, so this works on every deploy.

### Rollback

Firebase Hosting → *Release history* → pick the last good version → **Rollback** (seconds, no redeploy). For the Workers: `wrangler rollback` against the **app** Cloudflare account, or the dashboard's *Deployments* tab.

### Admin console (`/admin`)

Gated on the Firestore field `role: "admin"` on the user's own document (set the first admin by hand in the Firestore console — rules require `role` to read other users). It covers customer analytics (revenue/MRR, DAU/WAU/MAU, cohorts, funnel, AI usage), a per-user drill-down (counts, push devices, connected exchange ids, app version, private note), and controls: grant/revoke Premium, permanent user deletion, single/bulk push, opt-in email campaigns, coupons and an audit log. Admin actions run through admin-gated Worker endpoints backed by a Firebase service account; client-side the rules keep admins read-only on other users' data.

---

## Documentation map

| File | What it is |
|---|---|
| [`CLAUDE.md`](CLAUDE.md) | rules for any AI agent or developer: git flow, build/lint policy, environments |
| [`CHANGELOG.md`](CHANGELOG.md) | release notes, in English, grouped by `APP_VERSION` |
| [`docs/NEXT.md`](docs/NEXT.md) | hand-over note: current status and what is still open |
| [`docs/VERSIONING.md`](docs/VERSIONING.md) | when and how to bump the marketing version |
| [`docs/legal/DATA_INVENTORY.md`](docs/legal/DATA_INVENTORY.md) | data inventory for the privacy policy / terms (Hebrew, for a lawyer) |
| [`docs/qa/TRADEOS_QA_REPORT.md`](docs/qa/TRADEOS_QA_REPORT.md) | QA / security audit and how each finding was fixed |
| [`docs/specs/`](docs/specs) | design specs (futures contracts, TradingView Charting Library) |

---

## Contributing (humans and AI agents)

Follow [`CLAUDE.md`](CLAUDE.md): branch off `dev`, open a PR to `dev`, write commits and changelog entries in English with no third-party trailers, keep Firebase access inside `src/services/`, never bump versions by hand, make `npm run build` pass, add tests for logic you change, and deploy Firestore rules manually when they change. Promotion to `main` is a maintainer decision.

## License

Copyright (c) 2026 Avraham Niazov. All rights reserved.

Source is visible for portfolio purposes. No license is granted to use, copy, modify, or distribute this software. See [LICENSE](LICENSE).
