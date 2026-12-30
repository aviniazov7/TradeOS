# Economic calendar

How *News → Economic calendar* and its push get this week's events, and what
they do when the source does not answer.

## The source

The list is Forex Factory's public weekly export,
`https://nfs.faireconomy.media/ff_calendar_thisweek.json`: every event of the
week with its forecast and previous value, no key, updated about once an hour.

According to its users
([1](https://www.forexfactory.com/thread/post/15159093),
[2](https://www.forexfactory.com/thread/post/15166506)), an address may
download it twice in five minutes and gets an HTML "Request Denied" page after
that. Cloudflare sends all Workers' requests from shared addresses, so other
people's Workers use up the limit and most of our requests are refused. That
is why a GitHub Action downloads the list, from an address of its own.
The code still counts on one download that works being enough.

## Where the week is kept

| Step | Where |
|---|---|
| A GitHub Action downloads the list every three hours and puts it in KV under `calendar:week`. From `main` it fills production and staging, and from `dev`, when its own code changes, staging only. A run with no list changes nothing and shows a warning | `.github/workflows/calendar.yml`, `scripts/save-calendar.mjs` |
| When the saved list is five hours old, so the Action is late or got none, the cron Worker (`tradeos-alerts`) asks the source itself on its main tick, every 10 minutes | `checkEconomicCalendar` in `worker/index.js` |
| A list that arrives is saved as `{ at, events }` for 8 days: about 8 writes a day | `loadCalendarWeek` in `worker/calendarFeed.js` |
| `GET /calendar` answers from KV. It asks the source itself only when the saved list is missing or five hours old, and a location that was refused waits five minutes | same |
| The browser keeps its own copy and asks the Worker again after an hour | `src/utils/econCalendarLoad.js` |

`GET /calendar` sends `X-Calendar-Updated` (when the source gave the list) and,
when that is over a day ago, `X-Calendar-Stale: 1`.

A list of another week is never shown. The rule is `isThisWeek` in
`src/utils/thisWeek.js`, and the Action, the Worker and the page all apply it.

## When there is no list for this week

- `GET /calendar` answers 502 with a reason and the source's status, for
  example `{ "error": "upstream", "status": 429 }`. Reasons: `upstream` (an
  error status), `shape` (not the export, usually the "denied" page),
  `old-week`, `timeout`, `unavailable`.
- The page shows the big releases of the week from the official schedules,
  says so, and offers TradingView's free calendar in place of that list. It is
  an iframe that loads only when it is opened. While it is open the list and
  its filters are hidden, so there is one calendar at a time.
- The push an hour before a high-impact USD event uses the same official
  dates, so CPI, the jobs report and the Fed's decision are not missed. It has
  no forecast then.
- *Admin → System* shows a warning on "יומן כלכלי" when the list is over a day
  old or missing.

Staging has no cron. Its list comes from the Action, or from the source when
somebody opens the calendar.

GitHub stops the schedule of a public repository after 60 days without a
commit. Then *Admin → System* shows the warning, and the schedule is turned on
again in *Actions → Economic calendar*.

## The official dates

`src/data/econDates.json` has 22 series and 245 dates from 20/12/2026 to
31/12/2027, in UTC: US releases, and the rate decisions of eight central
banks. **Extend the file before the end of 2027.** After its last date the page
shows an error when the source is down. The simulator has the same dates in
`src/data/econNews.json`, so change both files together.

A calendar can change after it was announced. In November 2026 the
[Fed changed 2027](https://www.federalreserve.gov/newsevents/pressreleases/monetary20261112a.htm):
the meeting of 26-27 October has no decision, the last decision is on
17 November, and there is no meeting in December.

`econCalendarWeek.test.js` checks the format, the order, the New York hours and
that every title has a Hebrew name in `src/utils/econCalendarTerms.js`.

Sources:

- US release dates: [XOOMAR](https://huggingface.co/datasets/XOOMAR/us-economic-release-calendar), public domain.
- Fed meetings: [the Fed's calendar](https://www.federalreserve.gov/monetarypolicy/fomccalendars.htm). XOOMAR has them too.
- US unemployment claims: every Thursday at 8:30 in New York, and on Wednesday when Thursday is a federal holiday
  ([Department of Labor](https://oui.doleta.gov/unemploy/claims_arch.asp)). In 2027 that is 10 and 24 November.
- New Zealand: [the Reserve Bank's dates](https://www.rbnz.govt.nz/news-and-events/how-we-release-information/ocr-decision-dates-and-financial-stability-report-dates-to-feb-2028), at 14:00 there.
- The other central banks, PCE and GDP: the banks' own calendars,
  [TradingLookup](https://tradinglookup.com/economic-calendar/) and
  [Forexuro](https://forexuro.com), CC BY 4.0.

Do not copy dates from Forex Factory's site: its terms forbid it.
