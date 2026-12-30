# Changelog

Entries are grouped by `APP_VERSION`. Releases are tagged `vX.Y.Z` on `main`. From now on, changelog entries are written in English.

## Unreleased

### Added

- #922 The button for a second exit in a backtest trade says what it does: "+ עוד יציאה", the same button before and after the trade has parts. After a press the next price is ready to be typed. On a tablet the four prices are in two rows, so the button has room. The links to a chart are called "גרף" in the table, the form and the window of a trade, as in the rest of the site.
- #921 A backtest journal is regular or advanced, chosen in its settings or when it is made. A regular one asks for the basics: the result in R, the stop in percent, links and notes. An advanced one also asks for the entry, the stop, the target and the exits. A trade can be closed in parts, each with its percent and price. The last part takes what is left, the R of each part is shown, and the R of the whole trade is worked out by their size. The parts are in the window of the trade and in the exported files. A journal that already has trades with prices starts as advanced, and a trade with prices shows them in every journal. The form no longer comments on a stop that was only rounded, such as 0.09% for 0.091%, and the time of a trade is not cut on a tablet.
- #920 TradeAI has its own choice of journal: one journal, or all of them together. It starts at all of them, remembers the last choice, and does not change the journal page. Every answer about the trades says which journals it is from, and the risk check measures against the money of those journals. Until now the chat read only the journal that was open in the journal page.
- #900 #901 #902 A backtest trade typed in by hand can have its entry, stop, target and exit. The stop distance and the R are measured from them, and a number that was already typed stays. Its window shows the time of the entry, whole names, and the news next to the charts. The form is short, in two full halves, the trade and how it went, and draws the trade as a line from the stop to the target. The market context (regime, setup type, direction bias) is out of this form: what was saved stays, and the statistics of a backtest are split by the trigger in its place.

### Changed

- #926 A clear word for what you add on a page, in place of "רשומה": "הערה" in the notebook, "תנועה" in income and expenses, "עסקאות" in the backtest. The morning and evening journals say it in plain words.
- #925 The admin page has no "התראות" tab and no bell. The list was filled by Cloud Functions, which need a paid plan and were never deployed, so nothing reached it. Who signed up, who stopped coming and whose Premium is about to end are on the overview. The `functions/` folder is gone, with the packages #889 and #924 updated.
- #923 No more notifications when a trade opens, hits its target or hits its stop on a connected exchange. The exchange sends its own at once, and these came minutes later. Their switch in the settings is gone too: it never turned them off. The daily summary of an exchange stays, and the exchange is now asked once a day instead of every 10 minutes.
- #906 #907 The trade form of the journal is shorter. The market regime, the setup type and the direction bias are out of it. What was saved on a trade stays, and the statistics offer a split by them only when some trades have them.

### Fixed

- #929 The goals on the development map say what there is and then the goal: "13% · יעד עד 10%". The two numbers changed places from row to row, and "≤ 10%" turned around in Hebrew and read "at least 10%". The same sign is a word in the card of a prop challenge.
- #925 The admin overview says one in words: "לקוח Premium אחד לא נכנס", "אחד פעיל היום". It read "1 לקוחות". On a tablet the tabs of the admin page have a row of their own, so the line under the title is not cut into four.
- #919 The daily summary on the phone says "עסקה אחת" when one trade closed, also in the summary of each exchange. It read "1 עסקאות".
- #918 On a phone, the window that imports a CSV file shows the whole name of each column. Two fields shared a row and left room for one letter.
- #918 A number that rounds to zero is "0.00" and not "-0.00", and it is not red in the risk card: Sharpe, Sortino, R and amounts.
- #918 One is said in words all over the site: "עסקה אחת", "ממצא אחד", "יום אחד". It read "1 עסקאות". The counts come from one place in the code.
- #917 The official dates of 2027 are right again. The Fed changed its calendar in November 2026: no decision in October or December, and the last one is on 17/11/2027. The jobless claims have a date for every week of 2027 and New Zealand has all its eight rate decisions. The economic calendar uses these dates when the weekly list is missing, and the simulator marks them on its charts.
- #915 In the Hebrew sentences of the trader's journey page and of the mood findings in the AI analyst, the sign of an amount stays in front of it: "+0.14R", "-$20.00". It moved to the other end of the number.
- #914 In the Polymarket pages a loss reads "-$9.0K". On the Hebrew page the minus was at the other end. The small pictures of the wallets in the smart money list stay beside the price and overlap evenly, and so do those of the users in the admin's message window.
- #910 The admin page shows a user with the picture of the profile: the uploaded one first, then the one of the account. It showed the picture that was saved at the signup, and that copy never changed. It is now updated when the user opens the site with another picture.
- #905 On a phone, the windows of dates and hours open as wide as their content and stay on the screen. The list of hours in the backtest form was a wide empty box that started outside it. The calendar is in Hebrew in every form, and the arrows of the month are not over the text.
- #911 When an admin deletes a user, the page says so only after Firestore confirmed it. A deletion that stopped in the middle was reported as done; now the user stays in the list and the admin can press again. When only the sign-in account stayed, the message says that.
- #897 The numbers beside the charts of income and expenses, of the DCA plans and of the backtest no longer cover the bars.
- #894 The numbers beside the charts by session and by day of the week no longer cover the last bar.
- #891 Premium is only what was paid for. A coupon gives its days once for each user, and no more users than it allows, also when they press at the same moment. The server keeps the free plan at one exchange, as the page does. Nothing that is connected is disconnected.
- #886 The site does not use up its daily lists of Cloudflare KV. Pending journal shares are looked up once a day for each user, and not on every request. When the lists do run out, the economic calendar, the news brief and the other background jobs that do not need them go on.
- #885 The AI brief of the news does not get stuck when the daily quota of Groq runs out: it goes on to another model, as the chat does. It is built about once an hour and only when at least three headlines are new, or after three hours. It was built every half hour and used most of the quota that users share.

### Changed

- #916 The hand-over note says what is live, what waits for a release, what is still open and what stops when nobody works on the site for a while. The README says that all the documents are in English.
- #891 The Premium page, the profile, the welcome email and the questions on the first page promise only what is different from the free plan. Trade alerts and advanced analytics were listed, and everybody has them.
- #890 Premium has 50 AI questions a day. It was 200. The day is the day in Israel, the same count the page shows, and starts again at midnight. News headlines that a page translates by itself do not use up the questions of Premium any more. The welcome email says the real number, where it promised no limit.
- #881 The economic calendar gets this week's list from a GitHub Action every three hours. The source limits each address and refused most requests of the Worker, so for days the page had only the big releases. The Worker asks the source itself only when the saved list is five hours old. In the admin panel the line of the background job says that its sign of life is written once an hour.
- #880 The RELEASES rows for v2.6.1 link its two merges.
- #884 The list of ideas and the fact sheet about user data are in English and up to date. Four documents about plans that are over were deleted: the first specification, the redesign plan with its map of screens, and the checklist of 2.3.0. They stay in the git history.
- #883 The documents used every day are in English: releases, versions, the hand-over note and the form of a pull request. Release notes are short and in English, and the RELEASES row for the calendar release links its merge.

### Security

- #889 The packages of `functions/` are up to date. `npm audit` there had 23 notices, 3 of them critical, and none that is critical or high is left. The site does not use this folder.

## 2.6.1 - 2026-12-27

PATCH. `APP_VERSION` moves to `2.6.1`. Wallets of Ethereum, the networks like it and Solana work again, and the market card of the home page says what to know before a trade.

### Changed

- #874 The market card of the home page is "היום בשוק" and says what to know before a trade: the next big economic release and when it is, which session is open and until when, fear and greed, and the dominance of BTC. The market cap and the 24h volume are on the market page only. A press on the release opens the economic calendar.
- #876 `APP_VERSION` moves to `2.6.1`, and the RELEASES row for v2.6.0 links its merge.
- #878 The last line of the profile shows the version and the build number, without the date of the update.

### Fixed

- #875 Wallets of Ethereum, the networks like it and Solana are read again. Moralis ended its free plan and refused every request, so the page showed an error in English. The balances and prices now come from Alchemy, seven networks and Solana, and a wallet that cannot be read says so in Hebrew. A token that nobody knows is not counted, because scam tokens come with a price of their own. The server needs the secret `ALCHEMY_API_KEY`, and `MORALIS_API_KEY` is not read any more. Bitcoin wallets did not change.

## 2.6.0 - 2026-12-26

MINOR. `APP_VERSION` moves to `2.6.0`. A trading simulator on charts of the past, a chart for every trade in the journal, a weekly summary, a risk analysis, the market context of a trade, one TradeAI chat that answers from the trader's own trades, and an Excel export with a choice. The free plan has tighter limits. Includes #834 to #871. No Firestore rules, secret or deploy changes.

### Added

- #840 Simulator ("סימולטור"), a third tab in the backtest page, for Premium. The user trades a chart of the past candle by candle instead of copying trades from another site. On a computer it fills the window like a trading platform: a toolbar on top, drawing tools at the left, the time controls and the long and short buttons in one line at the bottom, and the charts in all the rest. The settings and the indicators open in a small window over the charts, and the trade and the AI in a panel at the side, only when they are needed. There are one to four charts on one clock and with one crosshair, and a frame around the one the user works in. A chart can be dragged to any side with its size, and the borders between them move. Each one names its symbol, its last candle and its indicators in the corner, where an indicator can be changed or removed. There are colors, drawing tools, volume, yesterday's and today's high and low, and a jump to a set hour of the next day. A guide goes over the screen and says what each part does. Entry, stop and exits work like the journal's trade form and can also be dragged on the chart. A closed trade is saved to the backtest journal by itself, with its prices, R, highest R, how far it went against, exits, session and a small chart. The place, the open trade and the look of the charts are saved in the account. Four AI questions read the chart, check a plan before the entry, and review a trade or the whole run. The AI gets percents and R only, never a date or a price. The Premium page, the checkout and the profile list it. New dependency: KLineChart (Apache-2.0), loaded only in this tab.
- #840 Economic news in the backtest. The simulator marks US releases since 2010 and the rate decisions of seven more central banks since 2024 under the candle they came in, and a card says what each one printed. One that is still ahead shows its time and no result, and a decision that was on no calendar stays hidden until it happens. News that come out while a trade is open, or in the hour before it, are added to it by themselves, and the user can add or remove any of them. A trade typed in by hand can take them from a list of its day. A trade shows its news in its window, on its small chart, in the table and in the CSV export. The data is a file that ships with the app, without forecasts (see `docs/ECON_NEWS.md`).
- #868, #870 The export in the profile asks what to put in the Excel file: everything, or only some of the data, some of the journals of the trades and of the backtests, and one year. It shows only what the user has, with the number of rows, and fits a computer and a phone without scrolling. The file also has the notebook, the income and expenses, and the morning and evening journals, which it used to leave out, and says in which journal each trade and each backtest is. The newest rows come first, where they used to have no order, and dates look like the dates of the site.
- #862 A chart in the details of every trade in the journal. It opens on the whole trade, on candles that suit its length: the entry, the stop, the targets and every exit are lines with their prices, the risk and the reward are colored from the way in to the way out, and the market before and after is there to scroll to. The timeframe changes with a tap, and the chart opens over the whole screen. While a trade is open the chart moves with the price, and the top of the window shows the floating P&L, return and R, which used to be dashes. Crypto and gold come from Bybit, and forex, indices, futures and stocks from Yahoo. The DAX and the FTSE have prices too now, also for MAE / MFE. The chart says when the time of an entry cannot be right. It takes the place of the small price path in the MAE / MFE card.
- #842 Improvements ("שיפורים"), a second view in the journal's analytics tab. The user picks a rule and sees in money what it would have added to, or cost, the trades that are already closed: stop after losses in a row, after a daily loss or profit, or after a number of trades; trade only in some hours; honor the stop; risk the same amount every time; or leave out an asset, direction, weekday, session, strategy, trigger, timeframe, tag or mistake. Rules can be combined. The screen first offers the rules that would have helped this trader most, and only ones that paid in both halves of the period. A rule uses only what was known when each trade was opened. Daily loss, trades per day and trading hours can be carried into the journal's own risk rules, where they are stored only on save.
- #847 Risk analysis ("ניתוח סיכון") on the backtest dashboard and in the journal's analytics tab, for the chosen period: max drawdown in R and as a percent of the peak it fell from, Sharpe and Sortino per trade, the longest losing streak, the worst day, the worst trade, and a Monte Carlo simulation. The simulation draws 1,000 scenarios from the trader's own R results and shows the drawdown to expect, how many scenarios end in profit, and where they end. Below 20 trades with an R it says the sample is small. A trade with no R (an old backtest trade saved without one, a journal trade with no stop) is left out and counted, never given a value. No existing number changes.
- #843 Weekly summary ("הסיכום השבועי", `/weekly`): what worked, what cost money, and one thing to improve, for one week (Sunday to Saturday, Israel time) of all the journals. The one thing is a habit that kept coming back over eight weeks and lost money again this week, with the trades behind it, and the next summary says whether it happened again. The home page has a line that opens it.
- #849 Questions about your own trades, in the TradeAI chat. The trader asks in Hebrew ("where do I lose the most", "which strategy is my best", "what changed this month", "and what about ETH?") and gets an answer from the trades, notes, strategies and statistics of the open journal. The code decides which questions are about the trades, picks the trades and works out every number. The AI gets only the result and puts it into simple words, and its words are checked against the numbers before they are shown. When they do not match, or the AI does not answer, the answer that the code wrote is shown. Under every answer it says how many trades it is based on, from which dates and journal, and what is missing. A general question goes to the AI without the trades, unless it speaks of the trader.
- #849 The chat keeps the last 30 conversations on the device, for each user apart. They used to belong to the browser, so another user of the same browser saw them. The last 40 questions about the trades are also kept in the user's own account, where only that user can read or delete them. A question uses the same daily AI quota as before (20 on the free plan, 200 on Premium). One that needs no AI is free, and when no questions are left the code still answers about the trades.
- #843 The weekly summary as a notification, once a week on the day and hour the user picks (off by default). It is built on the server by the same code as the page, so the numbers agree. "Send me now" on the page sends it at once.
- #848 Market context on a trade: three optional fields in the trade form and in the backtest form, Market Regime, Setup Type (with types of your own) and Direction Bias, beside the session that was already there. Nothing is filled in for older trades, and an old trade that is opened and saved keeps the shape it had. The answers show in the details of the trade and in the Excel export.
- #848 Performance analysis ("ניתוח ביצועים") on the journal's statistics and on the backtest dashboard: the results by Market Regime, session, Setup Type, Direction Bias, asset, strategy, direction or timeframe. Every group has its number of trades, win rate, profit factor, expectancy, total and average R, max drawdown and longest losing streak. A group is marked positive or negative from 10 trades, a smaller one says that the sample is small, and one line names the best group and the weakest once two of them have 10.

### Changed

- #869 The free plan has one journal, one wallet, one entry in the notebook and one in the income and expenses, and five TradeAI questions a day. It had 2, 2, 20, 15 and 20. A user who has more from before keeps all of it, can change and delete it, and is told so. The news is translated when a page opens and no longer takes from these questions. The examples of the demo do not count as entries.
- #869 The premium page says what the AI of the journal reads on each plan (the last month, or every trade) instead of "fast and preferred", writes a limit of one as "one journal" and not "up to 1", and says the plan of a user with Premium for good in one short line.
- #849 TradeAI is one chat instead of tabs. The same box answers questions about the trader's own trades, analyzes a picture of a chart (picked, pasted or dropped), checks the open risk and the trading plan, and talks about anything else. On a phone it takes the whole screen between the header and the bottom bar. The last line of the chat used to be under that bar, and on a tablet the whole question box was. The accessibility button sat on the send button there. On a phone it is right above the box now (#856).
- #839 The preview of a shared TradeOS link (WhatsApp, Telegram, X) has a new title, description and image. The title and the image say "trading performance analysis" in Hebrew, where the image used to say "Smart Trading Journal". The share button in the profile sends the same title. The address of the image now carries the start of the file's hash, so messengers that kept the old picture fetch the new one.
- #867 The automatic connection to MetaTrader 5 (#844) was taken out before it was released: the program for the terminal, the "ברוקר" tab, the `/api/v1/mt5` routes and their keys. It was never tried in a real MetaTrader, and it worked only while the terminal was open. The import of MetaTrader 4 and 5 reports stays, with what #844 improved in it: the commission and the swap of a trade are kept apart, and the value of a point comes from what the broker paid.
- #834 The RELEASES row for the ninth 2.5.0 production update links its merge.
- #845 The test of the journal's exchange tab waits until the tab has loaded, so it no longer fails at random.
- #865 `npm audit` is clean. The high notices were about `@grpc/grpc-js`, which Firebase uses only in Node and never in the browser, and about `es-toolkit`, which comes with the charts. An override in `package.json` takes a fixed grpc without the move to Firebase 13, so of the whole site only the chart library's file changed. A test of the database rules that failed since the email rule was added passes again.
- #866 Direction Bias has its colors: Bullish is green, Bearish is red and Neutral is yellow, in the trade form, in the backtest form and in the details of a trade, by day and by night. The help under the quantity is short enough to be read whole.
- #838 Removed two old images from `public/` that nothing used: a previous logo and a picture of a trading screen. They were deployed with every release and stayed reachable on the live site. A test now fails when an image in `public/` is not used.
- #850 A trade has a commission and a swap, 0 by default, so its net P&L can match the broker's. The trade form shows gross, commission, swap and net in one row for every kind of asset. The net the broker shows can be typed instead, and the commission is then worked out from it. The balance and the statistics already read the net and keep doing so. The trade window shows the way from gross to net, the CSV import and export have a swap column, and the API and MCP accept `commission` and `swap`. Trades from before this change are not rewritten: their stored fee stays the whole cost, or 0.
- #871 `APP_VERSION` moves to `2.6.0`, and the entries of this release have one list for each kind of change.

### Fixed

- #861 The trading hours on the market page know the holidays of London, Frankfurt, New York, Tokyo and Sydney, and the days they close early. On Christmas the card said that London was open. It now says that everything is closed, why, and when each one opens again. The live session counts only markets that are really open: at 14:22 it no longer says that New York overlaps with London, because New York opens at 15:00. The hours follow summer time in each city, and Frankfurt was an hour off in winter. The stocks journal says that the American market is closed on a holiday, and at 13:00 New York time on a short day.
- #860 The size of a position is no longer cut in the details of a trade on a phone ("$26,446…"). A number there gets smaller until it fits, and a position of thousands is written without cents. The end of a page is no longer under the bottom bar on a tablet, where the last 40 to 50 pixels of the journal and the market page were hidden.
- #859 Trades that do not pay in dollars count in the journal. A trade in USDJPY, USDCAD, USDCHF, a forex cross, the DAX or the FTSE was kept in the currency of the pair, so it had 0R, its money was left out of the balance and of every total, and a journal with a loss could show an infinite profit factor. Its risk was read as if yen were dollars, also on a trade imported from MetaTrader, whose R came out near zero. A contract is now kept with the value of a point in dollars, at the rate of the day the trade closed: on USDJPY its own closing price, and for the others a new Worker route, `GET /fx/usd`, with daily rates from Yahoo. Old trades are turned when they are read, on every screen, in the weekly and the daily notifications, in the public API and on a shared journal, and nothing is rewritten in the database. The trade form works in dollars for these pairs, takes the broker's net, and says which rate it used. While a rate cannot be read the amounts stay in the currency of the pair, out of the dollar totals, and the R is right all the same.
- #862 A partial exit at a loss is red in the details of a trade. Every partial exit used to be green.
- #863 A trade that was entered with a limit order is no longer called "waiting" in the journal after it was filled. The journal judged by the price of this moment, so a filled order in profit looked as if it was never filled and had no floating P&L. The same went for a position that came from an exchange, and for every limit order in a market that has no live price in the table, like forex and gold. The journal now looks at the prices since the order was written, from the source of the trade's chart, and the details window says when an order still waits.
- #863 What the open trades make now is no longer cut at the top of the journal on a phone. The sign went first, so a loss could look like a profit.
- #840 The CSV export of a backtest keeps a note with a comma or several lines in one cell. It used to spill into extra columns and rows, and the simulator's AI reviews are saved as such notes.
- #835 Live crypto prices no longer go missing when a page asks for many coins at once. With Bybit blocked, `/cx/quotes` called Yahoo once per coin, passed Cloudflare's 50-subrequest limit at about 48 coins, and answered 502 with no prices. It now asks Yahoo for up to 20 coins per call.
- #864 The Excel file from the profile has the money of every trade in dollars, like the journal. An old trade in a pair that pays in yen, francs or pounds was written in that currency under a "$" heading. While the exchange rate of its day is not known, its money stays out of the file.
- #864 An open page asks for the prices of the moving strip once a minute. The header has a strip for a phone and one for a computer, and each asked for all the prices for itself, so every user cost the Worker twice the requests.
- #864 The chat of TradeAI finds the coin of a question when it is written with a Hebrew prefix ("הביטקוין", "בסולנה") or as a pair ("BTCUSDT"), and adds its chart.
- #864 A new backtest trade starts on the timeframe of the last one that was saved. It always went back to 4H.
- #864 The accessibility button is in the corner on the landing page, the demo and a shared journal. It hung above a bottom bar that these pages do not have. The whole-screen chart of a trade covers the bar that asks to allow notifications. A user can send ten test notifications an hour.
- #844 The edit form of a closed futures or forex trade shows its exit price, which was empty, as if the trade were still open. A trade that came from a broker keeps the point value and the profit it came with when it is edited.
- #836 The 24h change of crypto prices that come from Yahoo now covers 24 hours. It was measured from the last midnight UTC, against a close Yahoo rounds to 6 decimals, so a coin under a cent could be several points off (SHIB read +4% when it was up 1%). It is now measured from the 15-minute candle that ended 24 hours before the quote.
- #843 A notification setting that could not be loaded is no longer replaced by defaults. The switch in the economic calendar and the list in the profile used to show made-up values after a failed load, and the next tap saved them over all the user's scheduled notifications. They now say the load failed and offer another try.
- #850 A stock trade typed by hand has its P&L again. Since #634 it was saved with no P&L and no result, an open one showed no live P&L, and an imported one showed a dash in the table. A trade that was saved without a P&L gets it when it is opened and saved again.
- #851 Negative amounts read right in the charts of the journal's analytics tab. The heat map wrote a losing day as "96-$" and the bar charts wrote "200-" on their scale. They now say "-$96" and "-200", and so do the daily R chart of the backtest page and the business chart. A session chart with one losing session starts its bar from zero.
- #852 The bottom bar of a phone has no frame, by night and by day. Its tint and a soft shadow set it apart from the page.
- #858 "שלח התראת בדיקה" and the weekly summary that is sent now no longer end with an internal server error when the storage of the server refuses a cleanup or a list. When the push service has dropped the address of the browser, the browser gets a new one and the message is sent again.
- #857 Notifications go only to the push services of browsers: Apple, Google, Mozilla and Microsoft. The Worker keeps only what it needs for sending.
- #855 The title card of the journal no longer lies on top of itself between 768 and 1,370 pixels, on a tablet and in a narrow window. It has two rows there: the title, the journal and the actions, and under them the tabs with the numbers or the period. The tabs stay in the same place on every tab. On a wider screen a long name of a journal no longer covers the title.
- #854 The top of the home page is one short row on a phone: the greeting, the day and the eye that hides the amounts. A new trade is the + of the bottom bar, and the row below already says which exchange is connected. The room between the parts of the page is the same everywhere.
- #853 The prices at the top of the phone screen no longer flicker while the page scrolls. The moving strip was one surface thousands of pixels wide, inside the glass of the header that is drawn again with every scroll. It is made of small surfaces now, in front of the glass.
- #853 The mark beside "TradeOS" in the phone header is the line of the chart alone, with no tile behind it. When the page is pulled down to refresh, the line climbs from the bottom to its place with the finger, in place of the round arrow.
- #853 Pulling the page down on a phone brings the new prices, balances, positions and news in place. It used to load the whole site again, with a black screen and a spinner on the way. The page stays on the screen, also when an answer does not come, and what was typed and not saved is not lost. The site is loaded again only when a new version of it is out. The news list no longer turns into a placeholder every five minutes.
- #846 Weekly summary, after its first use on staging: "what cost money" and the notification start with the biggest loss. They used to start with a mistake the trader had marked, however small, and the notification then left the big loss out. A mistake is quoted in the trader's own words, the eight weeks stand beside this week only when the two differ, and a trade that closed on another day than it opened shows both days.
- #846 A browser that blocks notifications now gets the reason (a private window always does). The device that asks for a message gets it even when the server's list of devices does not have it yet, and the bar that offers notifications goes away once they were allowed or refused on another screen.
- #848 Adding a backtest trade on a phone: "הבא" opens the second step again. The save button took the place of the one that was tapped, so the same tap saved the trade, without its result, its R and its notes.
- #837 Staging no longer shares its edge cache with production. Every Worker on the account used the same `caches.default`, so production could serve prices, candles and a news brief that staging had saved, and shared its locks and rate counters. The staging Worker now keeps its entries in its own cache. Production and the alerts cron are unchanged.
- #841 The economic calendar shows the current week again. Its source refuses most of our requests (it limits downloads per address, and Workers share theirs), so everyone saw a week from November that was bundled with the Worker. A download that works is now kept in KV for every location, and a list of another week is never shown. When there is no list for this week, the page and the "in about an hour" push use the official release dates, and the page can open TradingView's calendar in place of that short list, one calendar at a time. The admin system tab warns when the list stops updating. A negative forecast has its minus on the left. See `docs/ECONOMIC_CALENDAR.md`.

## 2.5.0 production update 9 - 2026-12-20

`APP_VERSION` stays `2.5.0`, and this update has no tag. Includes #831 and #832. No Firestore rules or secret changes. `wrangler.jsonc` adds the Durable Object binding `EXCHANGE_RELAY` and the migration `v2-exchange-relay`, which runs on the deploy of `trade-os`. The alerts cron worker is unchanged.

### Fixed

- #831 A wallet read that fails where the Worker runs (Bybit blocks calls from the US, so an agent calling from there got `liveBalanceError: "exchange_error"`) is retried from a Durable Object placed in the Middle East. The API, MCP, and the app's balance call all use it. A key problem is not retried.

### Changed

- #832 This changelog entry and its RELEASES row. The RELEASES row for the eighth 2.5.0 production update now links its merge.

## 2.5.0 production update 8 - 2026-12-19

`APP_VERSION` stays `2.5.0`, and this update has no tag. Includes #827 to #829. No Firestore rules or secret changes. The Worker change (#828) reads the exchange wallet for the public API and MCP with the exchange keys already stored, on the same per-user limit as the app.

### Added

- #828 `GET /api/v1/stats` and the MCP `get_stats` tool read the wallet of a journal linked to a connected exchange (Bybit, MEXC, OKX, Bitget). `currentBalance` for the whole history then equals the wallet, as on the journal screen, and new fields `balanceSource`, `liveBalance`, `liveEquity`, and `liveBalanceError` say where the number came from. A journal with no connected exchange is unchanged.

### Changed

- #827 The RELEASES row for the seventh 2.5.0 production update links its merge.
- #829 This changelog entry and its RELEASES row.

## 2.5.0 production update 7 - 2026-12-16

`APP_VERSION` stays `2.5.0`, and this update has no tag. Includes #821 to #825. No Firestore rules or secret changes. The Worker changes: the coupon routes count attempts (#822, #823). The old `workers/` folder (#824) was never deployed by CI. If a Worker named `tradeos-google-auth` still exists in Cloudflare, the owner deletes it there.

### Security

- #822 Coupon codes can no longer be guessed in a loop. Looking up a code (`/coupons/info` and the `/r/:code` link preview) allows 30 tries an hour per IP. Redeeming allows 10 tries an hour per user and 20 per IP. Past that, the app shows "יותר מדי ניסיונות של קוד קופון. נסה שוב בעוד שעה." and the Worker answers before reading the coupon.
- #823 The per-IP coupon count is kept in one Durable Object per hashed IP, so a new connection no longer starts from zero. If that object is unavailable, the Worker falls back to its edge counter.
- #824 The unused Worker that minted Firebase custom tokens is removed, along with the iPhone home-screen sign-in fallback that called it. No build ever set its URL, so that fallback only failed with a config message. A network error there now shows the real error.

### Changed

- #821 The RELEASES row for the sixth 2.5.0 production update links its merge.
- #825 This changelog entry and its RELEASES row.

## 2.5.0 production update 6 - 2026-12-16

`APP_VERSION` stays `2.5.0`, and this update has no tag. Includes #814 to #819. No Firestore rules or secret changes. The Worker changes: `/market/altcoin-season` computes the index itself from Yahoo (#815), and `/cx/quotes` asks Yahoo for each coin's real ticker (#816, #817).

### Fixed

- #818 The site no longer signs you out in a new tab, a new window, a link opened from outside the app, or after a browser restart. These open signed in to the last account you used. Each tab still keeps its own account, and signing out clears the saved account. The iPhone home-screen app is unchanged.
- #815 The Alt Season card shows a real index again. The Worker computes it from 90 days of Yahoo daily closes over the top 51 coins (the share that beat Bitcoin), because its old source stopped answering and the route returned no value. The old source stays as a fallback.
- #816 Live prices for TON, ARB, JUP and MemeCore (M) are now those coins, not other coins that share the ticker on Yahoo. SUI, HYPE, UNI, APT, PEPE, TAO, POL, TRUMP, PENGU and a few more now get a Yahoo price instead of none.
- #817 TON is priced on Gram, Toncoin's new name, so its 24h change is right (it read -57%) and the Alt Season index counts it.

### Changed

- #814 The RELEASES row for the fifth 2.5.0 production update links its merge.
- #819 This changelog entry and its RELEASES row.

## 2.5.0 production update 5 - 2026-12-15

`APP_VERSION` stays `2.5.0`, and this update has no tag. Includes #796 to #812. No Firestore rules or secret changes. The Worker changes: candle data falls back to more sources (#799), and the TradeAI chat prompt asks for a plain minus and no internal field names (#803). The new preview cleanup workflow (#809, #810) only deletes preview channels; the production deploy steps are unchanged.

### Fixed

- #797 Live crypto prices (open-trade P&L in the journal, the DCA tracker, gold in the top ticker) fall back to the Worker's `/cx/quotes` when Binance is blocked, instead of coming back empty.
- #799 MAE/MFE for crypto trades and the coin chart in the market AI chat fall back to Yahoo and the Binance mirror when Bybit and CoinGecko refuse, instead of showing no price data.
- #800 The sign-in redirect rejects paths a browser reads as another site (for example `/\evil.com`), so a crafted link can no longer send you off the app after sign-in.
- #803 The TradeAI chat shows negative numbers the right way round in Hebrew text, renders `>` notes as a note box instead of raw markers, reads day-month-year dates in tables, and no longer shows internal field names.
- #804 The Alt Season score reads 84/100, not 100/84.
- #805 The home equity chart labels each day once, with the last day under the last point.
- #806 A market move that rounds to zero shows as flat (0.00% or 0.0 bp), not -0.0.

### Changed

- #798 The open menu no longer has a line between it and the header.
- #807 The trading hours card highlights only the markets of the live journal session (London, New York, both in the overlap, Tokyo and Sydney in Asia), lists them first, and says when each closes or opens.
- #808 On the home page, a connected account's connection card takes one line: the exchanges, the balance, the status, "+ חבר עוד" and "ניהול חיבור". Both buttons open the journal's בורסה tab with the connection panel already open, where more exchanges and brokers connect.
- #811 The news page hides the "למה המחיר זז" section when no asset moved and nothing is being talked about, instead of showing an empty box.
- #801 Vitest 3 to 5 (test tooling only; the app bundle is unchanged).
- #802 ESLint reports 0 warnings.
- #809, #810 When a pull request into `dev` or `main` closes, its preview channels are deleted right away, so the site's preview channel quota no longer fills up.
- #796 The RELEASES row for the fourth 2.5.0 production update links its merge.
- #812 This changelog entry and its RELEASES row.

## 2.5.0 production update 4 - 2026-12-13

`APP_VERSION` stays `2.5.0`, and this update has no tag. Includes #781 to #794. No Firestore rules or secret changes. The Worker code is unchanged, but it is now deployed with wrangler 4.171 on Node 22 (#792, #793).

### Fixed

- #789 A Polymarket market page no longer shows the previous market for a moment after you open another market. The admin customer timeline no longer shows the previous customer, and the Google sign-in popup shows its error from the first paint.
- #788 The archive animation no longer restarts its timers when the page re-renders. After an account switch, the theme is no longer briefly saved under the wrong account. With reduced motion on, the counters show their final value at once instead of flashing 0.
- #787 After a sign-out or an account switch, the previous user's trades and other lists no longer stay on screen for a frame. A late answer for a previous wallet, market or account can no longer overwrite the current one.
- #786 The trade journal resets its paging and selection in the same render when the filters, sort, journal or tab change.
- #783 The home route test stays inside its time limit under load.

### Changed

- #792 Dependencies get the non-breaking security fixes from `npm audit fix` (vite 7.3.8, wrangler 4.171, postcss, undici, ws and others). Advisories drop from 29 to 8. The 8 left need major upgrades of vitest and firebase. firebase stays at 12.10.0, so the app bundle is unchanged.
- #793 All deploy and preview workflows run on Node 22, which the new wrangler requires.
- #791 The "test" check runs `npm run lint` before the unit tests, and a lint error fails the check.
- #782, #784, #785, #790 ESLint reports 0 errors: JSX tags count as variable uses, unused variables are removed, and files that exported both components and helpers are split so fast refresh works.
- #781 The RELEASES row for the third 2.5.0 production update links its merge.
- #794 This changelog entry and its RELEASES row.

## 2.5.0 production update 3 - 2026-12-12

`APP_VERSION` stays `2.5.0`, and this update has no tag. Includes #775 to #778. No user-facing changes. No Firestore rules, Worker or secret changes. The workflow changes touch only pull-request checks and preview channels; the production deploy steps are unchanged.

### Changed

- #777 CI runs the unit tests (`npm test`, Node 22) on every pull request into `dev` and `main` and on every push to `dev`, as the new "test" check. A preview deploy that fails (for example "channel quota reached") now fails the "deploy" check instead of passing without a preview.
- #776 The README matches the app after the 2.5.0 releases: Interactive Brokers, the Israeli brokers, the capital-market views, the landing page and demo, and the version line in the profile.
- #775 The RELEASES row for the second 2.5.0 production update links its merge.

### Fixed

- #778 The notebook and income/expenses page tests wait for the page to finish loading and clean up after a failure, so they no longer fail at random on a cold run.

## 2.5.0 production update 2 - 2026-12-11

`APP_VERSION` stays `2.5.0`, and this update has no tag. Includes #769 to #772. No Firestore rules, Worker or secret changes.

### Changed

- #769 The top header has no bottom line. Its glass fill alone sets it off from the page.
- #770 On a phone, the home page period tabs (השבוע, החודש, הכל) sit beside the portfolio total instead of on their own row. Very narrow phones still stack them.
- #771 The home page "הסוכן שלך" card shows the TradeAI avatar next to its title instead of an "AI" chip.
- #772 The TradeAI page shows the agent avatar once, in the page header. The empty chat no longer repeats it.

## 2.5.0 production update - 2026-12-11

`APP_VERSION` stays `2.5.0`, and this update has no tag. Includes #762 to #765. No Firestore rules, Worker or secret changes.

### Changed

- #764 The home page exchange row shows, in one line, every exchange and broker that can be added, each as an icon with its name. Bybit, MEXC, OKX, Bitget, Hyperliquid and Interactive Brokers open the connection tab. Colmex Pro, מיטב, IBI, פסגות, אקסלנס and אינטראקטיב ישראל open the CSV import in the journal settings. A connected account still sees what it can add. The broker icons are bundled in the app.

### Fixed

- #762 Dropdown menus (broker, stock, coin, pair, date and other pickers) are nearly opaque, so text under them no longer shows through inside a modal in Safari.
- #763 The market page "שינוי נפח" tile shows the 24h volume change from CoinPaprika instead of always staying empty.
- #765 After a deploy, an open tab reloads onto the new build every time, not only the first time. Before, the second deploy showed "Importing a module script failed".

## 2.5.0 - 2026-12-10

MINOR. `APP_VERSION` moves to `2.5.0`. The market page covers the whole capital market, Interactive Brokers and MetaTrader trades come into the journal, and there is a public landing page with a demo. Includes #713 to #758. Worker secrets: the optional `SEC_CONTACT_EMAIL` is new (see README). No Firestore rules change.

### Added

- #729 The market overview covers stocks, bonds, commodities and forex next to crypto. An asset-class filter (`?asset=`) opens an index view with an S&P 500 sector map and large-cap movers, a commodities view, a US Treasury yield curve with the 10Y-2Y and 10Y-3M spreads, and a forex view. "הכל" adds a capital-market strip above the crypto overview. The Worker `/stk/quotes` accepts index symbols that start with `^`.
- #731 The whales tab becomes "כסף גדול" (`?tab=money`). Its stocks view lists open-market insider buys and sells from SEC Form 4 filings over the last 7 days, with totals, stocks bought by several insiders, and side and size filters. The crypto view is the existing whales view. New Worker route `GET /insider/latest`, which needs the `SEC_CONTACT_EMAIL` Worker secret. Old `?tab=whales` and `/whales` links still open the tab.
- #728 One news feed for the whole market, with an asset-class filter. Every article carries asset tags from a shared classifier. The cron builds one AI digest instead of two.
- #715 The morning journal routine list can be renamed, reordered, extended, and deleted per account. A new account starts from the existing six items. Daily checks keep their ids, and a removed item still has a label on older entries.
- #725 The morning journal plan rules can be edited per account (rename, add, reorder, delete), or reset to follow the trading plan again. The trading plan itself is never written.
- #727 MCP `add_trade` and `update_trade` accept `trigger` (the entry trigger), through the same validation as the REST API.
- #739 Public landing page at `/welcome` and a sample-data demo at `/demo`. A logged-out visit to `/` opens the landing page; deep links still go to `/login`. The demo journal is built in the browser from a fixed seed, with no sign-in and no Firestore. The sign-up buttons open `/login?mode=register` on the register form.
- #741 The landing page shows the real app: the statistics screen on a laptop with the login screen on a phone, a browser window with statistics, journal and calendar tabs, two phones, the supported exchanges and import formats, an FAQ, and a closing call to action. The screenshots are real screens rendered from the demo book by `scripts/capture-landing-shots.cjs`.
- #737 The journal import reads MetaTrader 4 and 5 HTML statements. Closed trades are saved as CFD/forex trades with the statement's profit, commission, taxes and swap, broker symbol suffixes and aliases are recognized, unsupported symbols are skipped and listed, and re-importing the same statement adds nothing. The CFD list adds the 21 forex crosses, GER40 and UK100.
- #743 The landing page adds a TradeAI section, a day mode with a switch, and a scroll animation. The phone frames are thinner, and the connections list includes Interactive Brokers.
- #742 Import Interactive Brokers Flex Query reports. Executions are grouped into round-trip trades.
- #744 Interactive Brokers syncs through the Flex Web Service with a report-only token and a saved Flex Query.
- #749 Israeli brokers in the broker picker (Colmex Pro, Meitav, IBI, and others), searchable in Hebrew and English.
- #750 The home page shows the exchange connection: the connected venue and its balance, or a connect card with venue logos.
- #752 TradeAI has a live agent avatar across the site. It stays still when reduced motion is on.

### Changed

- #740 The journal statistics tab follows the demo's layout: six headline tiles, the equity curve next to daily P&L, the result split and trade duration, performance by asset next to long versus short, and three grouped metric lists. Stats cards use the 20px card radius, and charts take their profit and loss colors from the theme.
- #738 Apple-style look. Light theme: parchment canvas, white cards, #1d1d1f text and Action Blue. Dark theme: black canvas with near-black glass cards, soft borders and Apple's system green and red. Accent buttons and gradient text are one solid blue. The font is the Apple system font on Apple devices (Heebo elsewhere). Corners use three sizes. Liquid Glass (blur, bright edge, top highlight) on the header, side menu, mobile tab bar, modals, search and menus. The decorative background symbols and the icons next to titles on Home and in the Journal are removed. Forex crosses get two-flag marks, and GER40 and UK100 get flags.
- #730 The "ניתוח מטבע" tab is removed from the market page, with the client helpers only it used. Old `?tab=analysis` links open the overview.
- #716 The new-trade form keeps Entry trigger and no longer asks for Setup. The trigger list includes the names that used to be only on Setup (LPS, breakout, UTAD, UTAD/LPSY short), and a custom trigger is still added from the same menu. Stored setup tags on older trades are left as they are and still show on the trade, in filters, in stats, and in the CSV. A trade with no stored setups is grouped and exported by its entry trigger. `POST` and `PATCH /api/v1/trades` still accept `setups` and `trigger`.
- #724 The backtest trade details open wide on desktop, with the charts beside the details.
- #722 The desktop journal filters open from one compact button as a popover with the same fields as mobile.
- #723 The home page uses the full desktop width, with four journal columns from 1680px.
- #713 The prop-firm challenge card shows the balance, P&L, profit target, and remaining amount in two compact rows.
- #714 The income and expenses page uses a compact monthly summary (income, expenses, net per currency) and a dense entry list. Calculations are unchanged.
- #734 The alerts cron (`tradeos-alerts`) runs every minute. The main jobs still run once per 10-minute block, and exchange-alert checks are spread over the other nine minutes in shards, so more connected exchanges fit in the Workers Free subrequest limit.
- #735 The Content-Security-Policy is enforced (it was report-only), still reporting to `/csp-report`. The service worker leaves cross-origin images, fonts, styles and media to the browser.
- #745 Hebrew copy no longer uses long dashes. A test keeps them out.
- #746 The landing page shows Interactive Brokers as a sync, not a file import.
- #747 The exchange strip in the journal's exchange tab sits on one row, with the venue logo and the balance in green.
- #748 Interactive Brokers uses the same tile as the exchanges on the exchange settings page.
- #751 The welcome page copy was rewritten in plain trader Hebrew.
- #753 One Hebrew name per metric across the app: מקדם רווח, ירידה מקסימלית, and אחוז הצלחה.
- #754 The floating "חיבור בורסה" chip above the phone tab bar was removed, since it covered content. Home, the next-step card, and the journal's exchange tab still lead to the connection.
- #756 Screen names: "ביצועים לפי נכס", "תשואה/ירידה מקסימלית", a "לוח שנה" calendar tab, and TradeAI on the Premium card. The exchange copy now says that connecting imports recent trades and new ones wait for approval.
- #757 Numeric dates read dd/mm/yyyy outside the admin panel, a Latin profile name is cut at its end, and the home return shows two decimals like the journal.

### Fixed

- #717 A trade whose mistakes field was stored as text (from the public API) no longer crashes the journal or the trade form. Readers treat a string, null, or other non-list as a list, and API and MCP adds and updates store a list.
- #718 Vantage and CFD journals can save an open trade. Exit price and close date are optional, clearing a typed exit price also clears the close date it filled in, and an open trade with no exits stores no result, so it is never counted as a closed 0 P&L trade.
- #720 Bybit shows the wallet balance (without unrealized P&L) instead of equity, and the journal exchange status shows the synced balance.
- #721 The iOS home-screen app keeps users signed in. Users already on the home screen sign in once more after this release.
- #726 The Polymarket tab uses Data API v2, with cursor paging for the leaderboard.
- #732 When the insider feed cannot load, the "כסף גדול" stocks view shows only the reason instead of $0 totals.
- #733 Updated production dependencies with known vulnerabilities (DOMPurify, React Router, protobufjs and others).
- #736 Coin logos come from a bundled map of the top ~960 coins instead of the rate-limited CoinGecko markets API, with corrected image ids, exchange ticker aliases (LUNA2, 1000PEPE, TON, ONE), and a one-time search for coins outside the map. Many coins that showed a letter badge now show their logo.
- #755 The home news card shows an error with a retry instead of loading forever.

## 2.4.1 - 2026-11-19

PATCH. `APP_VERSION` moves to `2.4.1`.

### Changed

- #710 Public-portfolio prep: removed personal and internal docs, added LICENSE, translated the changelog to English, and hardened CI secret handling.

## 2.4.0 - 2026-11-11

MINOR. `APP_VERSION` moves to `2.4.0`.

### Added

- #704 Read-only API and MCP: backtest journals and their trades, per-journal backtest statistics, and trading plans.
- #705 Read-only API and MCP: morning and evening journals, risk rules and breach status, and statistics grouped by session, setup, weekday, and hour.

### Changed

- #707 Design tokens and the design system, a home-page redesign, and Heebo 800.

## 2.3.1 - 2026-11-10

PATCH. `APP_VERSION` moves to `2.3.1`.

### Fixed

- #701 Removed the "professional guidance" heading that was left with no content on the analytics tab. The heading button and the guidance dialog are unchanged.

## 2.3.0 - 2026-11-10

MINOR after #655 (`be50d54`), through #696 (`8368220`). `APP_VERSION` moves to `2.3.0`.

### Added

- #657 Clearer rejection messages when connecting Bybit and MEXC. The read-only rule is unchanged.
- #658 A daily-loss banner on the journal. It does not block new entries.
- #659 #661 #662 #663 Sharing a live journal: field filtering, Worker endpoints, an owner dialog, and a read-only page.
- #665 #666 Tag and mistake statistics, and sub-tabs on the analytics screen.
- #667 #670 #676 Journal risk rules: calculated from closed trades, settings and a chip, and a banner that can be dismissed.
- #669 Economic-calendar filters, saved per user.
- #671 #675 Custom trade fields, including CSV and the API.
- #673 An onboarding tour on the app shell. It can be skipped.
- #679 #680 #682 An income and expenses page. `BUSINESS_LEDGER_FIRESTORE_ENABLED` is turned on after the `businessEntries` rules are published.
- #681 #683 #684 A notebook. `NOTEBOOK_FIRESTORE_ENABLED` is turned on after the `notebookEntries` rules are published.

### Changed

- #660 Documented how a release is approved and tagged (`docs/RELEASES.md`).
- #668 #692 Profile settings in a single column. #668 grouped the categories, #692 removed the side column.
- #677 The journal settings dialog is wider.
- #678 "Mentor mode" / "AI mentor" was renamed to "professional guidance". Routes, collections, and keys are unchanged.
- #690 Business-ledger labels are income and expenses.
- #694 Custom-field management moved to the trade form. Settings keeps a link to it.
- #696 Custom trade fields are available on every account, not only Premium. The limit stays 12 fields and a name of up to 40 characters. CSV, analytics, and the API were not gated.

### Fixed

- #664 The MEXC badge, and journal sharing moved to journal settings.
- #672 The economic calendar stays available when its source is missing.
- #674 Page content no longer sits under the notification banner.
- #685 Account deletion also removes KV keys for a shared journal.
- #686 Staging again serves the calendar, quotes, digest, and demo screens.
- #687 The sync line on the splash screen does not name exchanges.
- #688 Percent and R in the CSV export match the trades table.
- #689 In the notebook the selected tag is visible, and demo dates are in the past.
- #691 An unsaved trading plan is shown as a new plan.
- #693 A new notebook entry opens on the local day.
