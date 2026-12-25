# MetaTrader 5 connection

How the trades a user closes in MetaTrader 5 enter their journal by themselves.

Forex and gold brokers have no API that a site can read. MetaTrader itself can
send: a program (an "Expert Advisor") that runs on a chart in the user's own
terminal sees every deal the broker records. TradeOS gives the user such a
program. It reads closed positions and sends them, and does nothing else: it
never opens, changes or closes a trade, and no broker password is involved.

| Part | Where |
|---|---|
| The program | `src/assets/mt5/TradeOS.mq5`. The browser fills in the address and the key when the user takes the file |
| The server | `worker/mt5Sync.js`, on the key functions of `worker/publicApi.js` |
| Positions to trades | `src/utils/mt5Positions.js`, and the broker's clock in `src/utils/brokerClock.js` |
| The screen | `Mt5Card.jsx` and `Mt5SetupDialog.jsx` in `src/components/exchange/`, in the journal's "ברוקר" tab (futures and forex) and at the end of the "בורסה" tab (crypto) |

The routes are in [API.md](API.md#metatrader-5-connections).

## The way of a trade

1. The setup window makes a connection and a key, and puts the key into the
   program. Windows gets a file. Mac copies the text, because MetaTrader for Mac
   keeps its files in a folder where a copied file does not always arrive.
2. On every start the program asks from which moment to send. The answer is what
   the user chose (new trades, 30 days, a year), or two days before the last
   trade it sent, so nothing that arrived late is missed.
3. When a position closes, the program waits two seconds for the commission to
   be written and sends all the deals of that position. It also goes over the
   history every 15 seconds, for deals that reach the terminal late.
4. The Worker turns each position into one trade and writes the ones that are
   not in the journal yet. A partial close waits for the last one. A netting
   account can turn a position around in one deal, and then each direction is
   its own trade.
5. The card in the journal listens to the connection's row and shows what came.

With the terminal closed nothing is lost: the broker keeps the history and the
program sends it at the next start, including trades from the phone.

## The key

`tosmt5_` and 43 random characters. It can add trades to one journal and
nothing else: the other API routes and MCP refuse it, and it reads no data. The
server keeps only its SHA-256 (`apiKeyIndex/{hash}`), so the file cannot be
shown again. A new file means a new key, and the old one stops at once. The
connection is the key's own row, `users/{uid}/apiKeys/{id}` with `scope: "mt5"`,
which only the Worker writes. The account number is not kept, only a fingerprint
and the last four digits for the screen.

A file belongs to the first account it was used in. In another account it stops
and says so, because two accounts in one journal are two connections.

## Once, and not again

- A trade's document id is made of the account, the journal and the position
  (`mt5_{mark}_{position}`), so the same position sent twice, or from two
  computers, is one trade.
- The row remembers what was handled lately (`recent`). A trade the user deleted
  does not come back.
- A trade that came from an HTML report has an import key. The Worker builds the
  key the report would have given and skips the position. A report imported later
  skips what the program sent.
- When the database does not answer, the program gets "try later" and sends the
  same positions again.

## Money and times

- The profit, commission and swap are the broker's own, and the swap is kept
  apart from the commission. A swap that was paid to the trader is a negative
  cost (`src/utils/tradeCosts.js`). The value of a point is
  worked out in the account's currency from the tick value or from what was
  paid, so the risk of a yen pair is not in yen. Cent accounts are kept in whole
  money.
- The journal is in dollars. A trade from an account in another money is marked
  (`accountCurrency`), and every amount of it is turned into dollars at the rate
  of the day it closed (`src/utils/tradeCurrency.js`, `worker/usdRates.js`).
  There are rates for the euro, the pound, the yen, the Swiss franc and the
  Australian, Canadian and New Zealand dollars. In any other money the amounts
  stay as they are, the trade says so, and no total counts them.
- The stop is the first one that was set. MetaTrader does not record a stop that
  was added after the entry, so the program notes it while the position is open.
- MetaTrader stamps deals with the broker's clock. The program sends that clock
  with every message, the Worker compares it with its own and learns the offset,
  and a trade from last winter gets last winter's offset.

## Limits

| Limit | Value | Why |
|---|---|---|
| Connections per user | 5 | |
| Positions in a message | 25, or 120 KB | |
| New trades handled per message | 40, then `more=1` asks for the same message again | 10 ms of CPU per request on the free plan |
| New trades per connection per day | 2,000, the rest continues the next day | 20,000 Firestore writes a day for all users |
| Messages per user | 60 a minute | |
| "Still here", when nothing closed | once an hour, two reads and one write | |

A message about new trades costs three reads and a query, a write for each trade
and one for the row. Nothing here uses KV.

## When MetaTrader cannot reach the site

The program says on the chart what is wrong and what to do.

- `One step left`: the address is not in *Tools > Options > Expert Advisors >
  Allow WebRequest for listed URL*. It connects by itself once it is.
- `No connection to TradeOS right now`: it tries again after 20 seconds, then
  less and less often. After the third time it also says to update MetaTrader.
  According to the MQL5 forum ([1](https://www.mql5.com/en/forum/519801),
  [2](https://www.mql5.com/en/forum/520419)), builds from 6294 on left the
  server's name out of the secure connection (SNI). A site behind Cloudflare,
  ours included, cannot be reached without it, and the error is 5203. Users
  report that later builds fixed it, and disagree on which one was first.

## Checking a change

MetaTrader does not run in CI, so nothing there compiles or runs the program.
`TradeOS.mq5.test.js` checks its text (it never trades, and it writes the fields
and reads the names the server uses). `Mt5Card.test.jsx` goes the whole way from
the file to the journal through the real Worker code, with messages written by
the test.

After a change in `TradeOS.mq5`, try it on a demo account before a release:

1. Compile in MetaEditor, with 0 errors and 0 warnings.
2. Open and close a trade. It is in the journal within a few seconds.
3. Close half of a position, then the rest. One trade, with two exits.
4. Close MetaTrader, close a trade from the phone, open MetaTrader again.

Files that users already installed do not change with a release. The server has
to keep answering the messages of older programs (`program` in the message says
which one it is).
