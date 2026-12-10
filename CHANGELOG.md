# Changelog

Entries are grouped by `APP_VERSION`. Releases are tagged `vX.Y.Z` on `main`. From now on, changelog entries are written in English.

## Unreleased

### Added

- #715 The morning journal routine list can be renamed, reordered, extended, and deleted per account. A new account starts from the existing six items. Daily checks keep their ids, and a removed item still has a label on older entries.
- #725 The morning journal's trading rules can be edited per account: add, reword, reorder, and remove, up to 12 rules. Without a saved list the journal still shows the active plan's rules.
- #727 MCP `add_trade` and `update_trade` accept the entry `trigger`, the same field the REST API already validates.
- #737 Import closed trades from MetaTrader 4 and 5 HTML statements, including MT5 reports saved as UTF-16, with contract specs for more CFD crosses.
- #739 A public landing page at `/welcome` and a demo with sample data, for visitors who are not signed in.
- #741 #743 The landing page shows the real app in device frames and adds a TradeAI section, a day mode, a scroll animation, and an FAQ on pricing, safety, and supported brokers.
- #742 Import Interactive Brokers Flex Query reports. Executions are grouped into round-trip trades.
- #744 Interactive Brokers syncs through the Flex Web Service with a report-only token and a saved Flex Query.
- #749 Israeli brokers in the broker picker (Colmex Pro, Meitav, IBI, and others), searchable in Hebrew and English.
- #750 The home page shows the exchange connection: the connected venue and its balance, or a connect card with venue logos.
- #752 TradeAI has a live agent avatar across the site. It stays still when reduced motion is on.

### Changed

- #716 The new-trade form keeps Entry trigger and no longer asks for Setup. The trigger list includes the names that used to be only on Setup (LPS, breakout, UTAD, UTAD/LPSY short), and a custom trigger is still added from the same menu. Stored setup tags on older trades are left as they are and still show on the trade, in filters, in stats, and in the CSV. A trade with no stored setups is grouped and exported by its entry trigger. `POST` and `PATCH /api/v1/trades` still accept `setups` and `trigger`.
- #713 The prop-firm challenge card shows the balance, P&L, profit target, and remaining amount in two compact rows.
- #714 The income and expenses page uses a compact monthly summary (income, expenses, net per currency) and a dense entry list. Calculations are unchanged.
- #722 The desktop journal filters open as an inline row instead of taking a full row all the time.
- #723 The home page uses the full desktop width, like the other pages.
- #724 Backtest trade details open wider on desktop, with the charts beside the details.
- #728 News is one whole-market feed (crypto, stocks, commodities, rates, and forex) with an asset-class filter in place of the crypto and stocks tabs.
- #729 The market overview covers stocks, bonds and rates, commodities, and forex next to crypto. Index and Treasury yield quotes now load, and the daily change is measured against the previous session.
- #730 The coin analysis tab was removed from the market page.
- #731 The whales tab became a whole-market big money tab that keeps the crypto whale feed.
- #738 Apple-style palette, the system font, and Liquid Glass surfaces. Decorative title icons were removed.
- #740 The journal stats tab uses the demo's layout: six headline tiles, cleaner charts, and dd/mm labels.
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

- #717 A `mistakes` or `tags` value stored as text (through the API or MCP) no longer crashes the journal.
- #718 Vantage and CFD journals can save an open trade without an exit price.
- #720 Bybit journals use the wallet balance, without open P&L, and the exchange status shows it.
- #721 Users stay signed in in the iOS home-screen app.
- #726 The Polymarket tab and wallet pages use Data API v2, since v1 was retired.
- #732 The big money tab hides insider totals when the SEC feed is unavailable, instead of showing $0.
- #733 Updated vulnerable production dependencies (`npm audit fix`, no major bumps).
- #734 Exchange alert checks are spread over the minutes of each 10-minute cron block, so alerts keep working as connected accounts grow. This takes effect when `tradeos-alerts` is deployed, which a push to `main` does.
- #735 The Content-Security-Policy is enforced instead of report-only. Violations are logged at `/csp-report`.
- #736 Coin logos load without depending on the CoinGecko markets API.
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

MINOR after #655 (`be50d54`), through #696 (`8368220`). `APP_VERSION` moves to `2.3.0`. Checklist: `docs/RELEASE-CHECKLIST-next.md`.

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
