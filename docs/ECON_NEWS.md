# Economic news in the backtest

The simulator marks economic releases on its charts, and a backtest trade can keep the ones that go with it. All of them come from one file, `src/data/econNews.json` (126 KB, 20 KB gzip). It ships with the app, so no server is asked, and it is downloaded only by the simulator and the trade form.

## The file

```json
{
  "updated": "2026-12-22",
  "from": { "USD": "2010-05-01", "other": "2024-01-01" },
  "events": {
    "cpi": [["2026-12-10T13:30Z", -0.1, 3.7, 0.2, 2.9]]
  }
}
```

- `updated` is the last day whose results are in it. Rows after it have a time and no numbers.
- `from` is where it begins to be complete: US news, and the rate decisions of the other central banks. Before that day the app says it has no data. It does not say there was no news.
- A row is the minute of the release in UTC, and then what it printed, in the order of `fields` in `NEWS` (`src/utils/econNews.js`). Changes and rates are in percent. Jobs, claims, homes and job openings are in thousands.
- `null` is one missing number. A row of the past without numbers is a result we do not have, and the app says that too.
- The numbers are the ones first printed. "Previous" is what the release before printed, so it can differ from calendars that show a revised number.
- `fomcExtra` holds rate decisions that were on no calendar. The simulator keeps them a secret until they happen.
- There are no forecasts. We found no free source that lets past forecasts be republished.

A trade keeps its own copy (`news: [{ kind, at, values, previous }]`), so an old trade shows the same numbers after the file changes. A result that was still ahead when the trade closed is not saved.

## Sources

| What | Where it came from | Licence |
|---|---|---|
| US releases since 2010 | BLS, BEA, Census and Department of Labor releases, collected by [ZipLime](https://huggingface.co/datasets/ZipLime/us-economic-events). Gaps were filled from the releases themselves | Public domain. The dataset is Apache-2.0 |
| US release dates to come | [XOOMAR](https://huggingface.co/datasets/XOOMAR/us-economic-release-calendar) | Public domain |
| Fed decisions and minutes | [Meeting calendar](https://huggingface.co/datasets/pushbuildteam/fomc-meeting-calendar), the Fed's statements for the range, and [the Fed's own calendar](https://www.federalreserve.gov/monetarypolicy/fomccalendars.htm) for the dates to come | CC0, public domain |
| Other central banks, and PCE and GDP dates to come | The banks' own announcements and calendars, [TradingLookup](https://tradinglookup.com/economic-calendar/) and [Forexuro](https://forexuro.com) | CC BY 4.0 |

The Hebrew names and the importance (`high`, `top`) are ours. The credits are in the simulator's settings and in `public/third-party-notices.txt`. Do not copy from Forex Factory: its terms forbid it.

## Updating it

By hand for now.

1. Write the numbers of the releases that came out, and add new dates. The dates to come are also in `src/data/econDates.json`, for the economic calendar: change both. A test compares them.
2. Set `updated` to the last day that is complete.
3. Run `npx vitest run src/utils/econNews.test.js`. It checks the order, the format, and that every number is one that can be.
