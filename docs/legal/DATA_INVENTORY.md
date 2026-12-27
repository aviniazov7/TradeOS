# TradeOS: a fact sheet about collecting and handling data

**What it is for:** the facts from which a **privacy policy** and **terms of use** can be written, by a lawyer or by a document generator.
**This is not a legal document.** It says what the app does, as read from the code on 09/10/2026 (version 2.1.0) and corrected since. Section 9 has open questions that need a legal decision or a look in the consoles.

---

## 1. The service

- **What it is:** a trading journal in Hebrew (a web app, PWA) for traders of crypto, stocks and futures: trades, statistics, a mental journal, trading plans, a connection to exchanges, and an AI assistant.
- **Address:** [https://tradeoslive.web.app](https://tradeoslive.web.app) (the Hosting site `tradeoslive` in the same Firebase project). `tradeos`, `tradeosapp` and `tradeos-app` belong to other projects. The default site `tradeos-91a58` is not a deploy target and is turned off by hand (`firebase hosting:disable --project tradeos-91a58 --site tradeos-91a58`). There is no domain of its own.
- **Who runs it:** a private person. No company or registered business was found in the code.
- **Payments:** **not active** (`PAYMENTS_ENABLED = false`). Premium is given by an admin, or with a coupon. The app takes no credit cards.
- **Pages that exist:** a refund policy (`/refund-policy`) and an accessibility statement (`/accessibility`). There are **no** terms of use and no privacy policy, and no link to them in the sign-up form.
- **Age:** not checked at sign-up.
- **Languages:** Hebrew only.

## 2. Which data is collected

| Kind | What exactly | Where it is kept | Who can see it |
|---|---|---|---|
| **Account** | Email, display name, profile picture (from Google, or one the user uploads, kept inside the profile document), uid, sign-up date, last active, app version, settings, whether the email is verified | Firebase Auth (with a hashed password, handled by Google) + Firestore `users/{uid}` | The user; admins |
| **Trading data** | Trades (pair, prices, size, stop, exits, fees, swap, strategy, free notes), journals (name, opening balance, exchange), backtests, DCA plans, trading plans, strategies, notes, processes, Polymarket watch list | Firestore, subcollections under `users/{uid}` | The user; admins (see section 7) |
| **Pictures of trades (old)** | Pictures that were already kept as data URLs (up to 4 for a trade), with a caption. There is no new upload. A picture can show anything, personal data included | Firestore `tradeImages` | **The user only** (an admin cannot read them either) |
| **Chart links** | Up to 4 tradingview.com addresses for a trade. The preview loads from TradingView and is not kept by us | A field of the trade in Firestore | As trading data |
| **Mental journal** | Morning and evening: feelings, quality of sleep, intention for the day, gratitude, lessons, feelings after a trade, and a "development map" worked out from them | Firestore `morningJournals` / `eveningJournals` | **The user only** (the Firestore rules block admins) |
| **API keys of exchanges** | The key and the secret of an exchange (Bybit, Binance, MEXC and more) | **Encrypted on the server**: Cloudflare KV `pushexch:{uid}:{exchange}`, AES-GCM, with an encryption key that is a secret of the Worker. The browser keeps only a "connected" mark. They last 120 days, renewed by use | The system only. A manual scan (counts only, no identities) found no keys in plain text |
| **Data from the exchange** | Trades, positions, open orders, wallet balance (with the user's keys; Hyperliquid: a public wallet address only) | Trades are kept in Firestore as usual; balances and orders are shown and not kept in the database | As trading data |
| **Web Push** | The browser's subscription address and encryption keys, and the schedule of notifications | KV `push:{uid}:*`, `usettings:{uid}` | The system |
| **Use of the AI** | A daily counter (`aiq:{uid}`). For what is in the chats see section 3 | KV (deleted 48 hours after the last use) | The system |
| **Questions about the trades in TradeAI** | The last 40 questions with their answers: the question, the answer, the table and what the answer is based on. The user can delete one chat or all of them | Firestore `users/{uid}/settings/aiDataLog` | **The user only** (an admin cannot read them either) |
| **Chats with TradeAI** | The last 30 chats: questions and answers, without the pictures | On the device only (localStorage, separate for each user). Deleted with the account, on the device where it was deleted | Whoever uses the device |
| **Contact form** | Name, email and message | Sent by email to the operator through SMTP. The mailbox is a secret and is not in the repository. The app does not keep the message | The operator |
| **Coupons** | A mark that the user used coupon X (deleted with the account) | KV `coupon-redeemed:{code}:{uid}` | Admins |
| **Log of admin actions** | Admin actions, and "a user deleted their account". The entry about a deletion has **only an anonymous id (uid)**, no email or name. Older actions have a uid, and in one case (sending a receipt) an email address | KV `audit:*`, 365 days | Admins |
| **Admin notes about a user** | Private text and tags (deleted with the account) | Firestore `adminNotes/{uid}` | Admins only |
| **Record of payments** | uid, amount, currency, days, note (written by hand by an admin). **When the account is deleted the uid and the note are removed, and the amount, currency, days and date stay** | Firestore `payments` | Admins only |

**Not found in the code:** cookies set by the app, analytics or tracking libraries (Google Analytics, Sentry, Hotjar, Meta Pixel and so on), location, phone numbers, credit card details.

## 3. What is sent to AI services

- **Active provider:** Groq (`api.groq.com`). Google's Gemini is in the code but **off** (`GEMINI_ENABLED=false`).
- **What is sent:**
  - TradeAI chat, a general question: the user's messages (up to the last 7 of the chat), and sometimes one picture (a chart that was attached). The trader's book of trades is sent as context only when the question is about the trader.
  - AI coach (the analyst, backtests, the development map): **totals and averages**, not the raw trades.
  - TradeAI chat, a question about the trades: the question (and sometimes the one before it), and an answer with totals that were worked out in the browser (such as the result and the win rate for each asset or strategy). A question about notes or about certain trades also sends up to 12 notes that the user wrote, with the date, the asset and the result of each trade. No name, email or list of trades is sent.
- **Kept by us:** no place in the code keeps the text of the chats on the server (technical errors are logged), only the counter. Cloudflare's logs (section 4) were not checked. Questions about the data are kept in the user's own account (section 2) and deleted with it.
- **Kept by the provider:** by Groq's policy (not checked).

## 4. Third-party services

| Service | What for | What it gets | Notes |
|---|---|---|---|
| **Firebase / Google Cloud** (Auth, Firestore, Hosting) | Sign-in, database, hosting | All account and trading data | The Firestore location is **not in the code**: look in the Console. Functions run in `europe-west1` |
| **Google sign-in** (Google Identity) | Sign-in | Email, name and picture of the Google account | |
| **Cloudflare** (Workers + KV) | Middle server, queue of notifications, encrypted keys | Everything that goes through the Worker | Logs (observability) are **on**; how long they are kept was not checked |
| **Groq** | AI | See section 3 | |
| **Gmail (Google)** | Sending mail (SMTP) | Address, name and text of the mail | The sending mailbox is a secret of the Worker, not in the code |
| **Exchanges** (Bybit, Binance, MEXC, OKX, Bitget, Hyperliquid) | Sync of trades and balances | The user's keys, from the Worker | |
| **Market data** (Bybit, CoinGecko, CoinPaprika, Binance, alternative.me, Yahoo Finance, Polymarket, Alchemy, mempool.space) | Prices, news, wallets | **Some are read straight from the browser, and the provider sees the user's IP address.** Wallet addresses that the user enters go from the Worker to Alchemy (Bitcoin: to mempool.space), and to Polymarket | |
| **Economic calendar and altcoin season** (Forex Factory, Blockchain Center) | Events, and the altcoin season index | The IP address of GitHub or Cloudflare, not of the user | Downloaded by a GitHub Action and by the Worker. The browser does not read an open proxy |
| **TradingView** | Embedded charts, and an economic calendar that opens with a press when the usual source does not answer | The IP address and the chosen symbol. TradingView may set its own cookies | |
| **Google Fonts** | Fonts | The IP address | |
| **Logos** (CoinGecko, FMP, Parqet, llama.fi) | Pictures | The IP address | |
| **Web Push services** of Apple / Google / Mozilla | Delivering notifications | The subscription address + the text of the notification (encrypted) | |

## 5. What is kept in the browser

- **Cookies:** the app sets none. Third-party services (Google, TradingView) may.
- **localStorage:** preferences (theme, filters, sorting, hidden balances, the active journal), the chats with TradeAI, marks of a connected exchange, the layout of the trading desk, drafts of forms, and Firebase's sign-in.
- **IndexedDB:** Firestore's cache (recent data, so it shows quickly).
- **Service Worker:** a cache of the app's files.

## 6. Security

- HTTPS and HSTS, security headers, and an enforced CSP.
- **Users are separated in Firestore:** a user reads and saves only their own data, and cannot write permission fields (`role`, `plan` and more) to themselves. The rules are tested in the emulator.
- Exchange keys are encrypted (section 2), and the browser does not hold them.
- Password rule: 8 characters, a capital letter and a digit. A reminder to verify the email, which does not block.
- What the AI writes is cleaned before it is shown (DOMPurify).
- **Not found:** two-step sign-in, and a security review from outside.

## 7. What admins can reach

An admin (`role: admin`) **can read** every user's trades, trading journals, backtests, plans and account details. An admin **cannot** read the **mental journal**, the pictures of trades or the settings document, and no admin path in the code returns exchange keys. An admin can give and cancel Premium, record payments, and send **notifications** to one user or to a group, and also **marketing email**, which goes **only to those who agreed in advance** (see section 8).

## 8. Deleting, exporting and keeping

- **Deleting the account (in the profile), for good:** deletes all of the user's subcollections, the profile document, the sign-in account, the encrypted exchange keys, the notification subscriptions and schedule, the admin note and the coupon marks, and removes the link to the person from the record of payments, as in section 2. On the device it also deletes Firestore's cache, localStorage and sessionStorage.
- **What stays after that:**
  - Old documents of the Wyckoff engine, if there were any: `signals`, `watchlist`, `wyckoffSetups` (subcollections), and the document `settings/scanner`. The app does not read or write them any more and the rules that allowed it were removed, so deleting an account does not delete them. They are deleted by hand in the Firestore console.
  - The record of a payment without the link to the person (amount, currency, days, date)
  - The entry about the deletion in the admin log, with an anonymous id only, for 365 days
  - Mail that was already sent (contact form, Premium confirmations), in the operator's mailbox and in those of the recipients
  - Backups and logs of Firebase and Cloudflare (not controlled by the app)
- **Export:** an Excel file with a choice of what goes into it (trades, journals, backtests, notebook, income and expenses and more), CSV and PDF of trades, and a tax report.
- **Leaderboard:** the rules and the code that deletes from it exist, but **no code writes** to it today, and the switch in the profile is hidden. So no user data is public.
- **Messages the app starts:**
  - **Push** (journal reminder, summaries, impact of news, a reminder before Premium ends, coming back): needs the browser's permission.
  - **Service email** (Premium confirmation, a coupon that was used): follows an action of the user.
  - **Marketing email:** a one-time scan signed up existing accounts with no saved choice (opt-out); an explicit "off" is never overwritten. New users see an unchecked box ("אני מעוניין/ת לקבל עדכונים ותזכורות במייל", "I would like updates and reminders by email") and their choice is saved as true or false, so the scan does not include them. Mail is sent only when `marketingEmails` is true. The subject starts with "פרסומת:" ("advertisement"), every mail has an unsubscribe link and `List-Unsubscribe`, and there is a switch in the profile.

## 9. Open questions for the lawyer

1. **Mental journal:** it has data about feelings and sleep. Is that "sensitive information" under the Israeli Protection of Privacy Law, and which consents are needed? (Admins cannot read it any more.)
2. **Registering a database:** is there a duty to register or to report to the Privacy Protection Authority, given the number of users and the kind of data?
3. **Admin access to the other data** (trades, trading journals, plans, backtests): limit it in the code, or is telling users enough?
4. **Marketing email:** consent in advance, "פרסומת:" in the subject and an unsubscribe link are in place (section 8). Is that enough under the Israeli anti-spam law, and what has to be in the text (who the operator is, an address)?
5. **Data sent abroad:** Firebase, Cloudflare, Groq and Gmail (Google). What has to be disclosed, and which Firestore location was chosen?
6. **Keeping records of payments:** is there a duty to keep them (tax law), and how does it go with a request to delete?
7. **Terms of use in particular:**
   - The app is a tool for keeping records, not investment advice
   - Responsibility for losses
   - The use of exchange API keys (the user gives them at their own risk)
   - Cancelling and refunds (a refund policy exists)
   - Forbidden use
8. **Age:** is a statement of being 18 or older needed at sign-up?
9. **What users upload:** pictures and free notes can include data about somebody else.

## 10. What the code needs once the documents exist

- The pages `/terms` and `/privacy`, and a link to them in the sign-up form (with an "I have read and agree" box).
- If it is decided so: a "download all my data" button, and the details of the operator at the bottom of marketing email.

**Where to look in the code:** `firestore.rules`, `src/services/firestoreService.js`, `worker/index.js` (KV keys, encryption, deleting an account, AI, email), `worker/userData.js`, `src/contexts/AuthProvider.jsx`, `src/components/exchange/ExchangeSettings.jsx`, `src/components/profile/ProfilePage.jsx`.
