# Releases

This document says when code may move forward, and how a release is written down. `docs/VERSIONING.md` explains the difference between `APP_VERSION` (the version of the product, by hand) and `CACHE_NAME` (the cache of the Service Worker, which goes up by itself on every push to `main`). When the two documents disagree about an approval, this one wins.

The source of the current version is `APP_VERSION` in `src/utils/constants.js`, with the last tag `vX.Y.Z` and its GitHub Release. `package.json` stays at `0.0.0` and is not the version of the product. Do not start a new `1.0.0`: the numbers go on from the version that is there.

## The flow

```
feature PR  →  dev  →  check on staging  →  PR dev→main (merge commit)  →  tag vX.Y.Z
```

1. A feature branch starts from `dev`. Its PR enters `dev` only after the owner writes in so many words **"מזגי"** ("merge").
2. After the merge into `dev`, check on staging. The `dev` channel and the Worker `trade-os-staging` share the production Firestore. Do not save real data in a check, and do not press save on a plan or on an exchange key.
3. A release is a PR from `dev` into `main` with a **merge commit**, not a squash. It runs only after the owner writes in so many words **"מזגי לפרוד"** ("merge to production"). The word "תקין" ("fine") is not an approval, not for `dev` and not for production.
4. No `force push`. Not to `dev`, not to `main`, and not to the branch of a release.

A push to `main` runs production: Hosting, the Worker `trade-os`, and `tradeos-alerts`. `scripts/bump-version.mjs` raises only `CACHE_NAME`. It does not touch `APP_VERSION`.

## Numbers

The form is `MAJOR.MINOR.PATCH`. The next number comes from the current `APP_VERSION`, not from a number in this document.

| | When | Example (not the current version) |
|--|--|--|
| **PATCH** | A bug fix only | `X.Y.Z` → `X.Y.(Z+1)`, for example `2.3.0` → `2.3.1` |
| **MINOR** | A new feature, or a change that stays compatible | `X.Y.Z` → `X.(Y+1).0`, for example `2.3.0` → `2.4.0` |
| **MAJOR** | A break: the contract of the API or of MCP, a data model that needs a migration, or a feature that is removed | `X.Y.Z` → `(X+1).0.0`, for example `2.3.0` → `3.0.0` |

The number goes up only inside a release that was approved. A normal PR into `dev` does not change `APP_VERSION` or `package.json`, and makes no tag.

## When to release

After a batch is in `dev` and was checked on staging. An urgent bug can go out alone, as a PATCH.

Suggest a release when three PRs that matter are waiting, or a feature that users see. Do not release close to Shabbat, to a holiday, or late at night in Israel, unless the problem is urgent and the owner approved the urgency separately.

## Before a release

- `npm test` passes.
- Staging was checked for what entered since the last release.
- No secrets in the diff.
- A change of the Firestore rules, a migration, or a write to production data is marked separately and needs a separate approval of the owner. The approval of the release does not cover them.
- Income and expenses: publish the rules of `users/{uid}/businessEntries` to production first, and only when that succeeded set `BUSINESS_LEDGER_FIRESTORE_ENABLED` in `src/services/businessLedgerStore.js` to `true`. While the flag is `false` the page stays a demo, and does not read or write Firestore. Never turn the flag on before the rules are published.
- Notebook: publish the rules of `users/{uid}/notebookEntries` to production first (a separate approval of the owner), and only when that succeeded set `NOTEBOOK_FIRESTORE_ENABLED` in `src/services/notebookStore.js` to `true`. While the flag is `false` the page stays a demo, and does not read or write Firestore. Never turn the flag on before the rules are published.
- The secrets of the Workers did not change, or the change is written down.
- The way back: `git revert` of the merge commit on `main` (no force push), and then a rollback to the previous release in Firebase Hosting. The Workers go back to the deploy of the previous commit on `main`. A `CACHE_NAME` that went up is not lowered by hand.

## After a release

1. The tag `vX.Y.Z` on the merge commit on `main`. No tag before the merge was approved.
2. A GitHub Release with short notes in English and the numbers of the PRs. A cloud session of Claude may not create a Release (403), so the owner publishes it, from a link that fills in the tag and the commit: `https://github.com/aviniazov7/TradeOS/releases/new?tag=vX.Y.Z&target=<sha>&title=vX.Y.Z`.
3. An entry in `CHANGELOG.md`. What was under `Unreleased` moves to the version, and `Unreleased` is empty.
4. A new row at the top of the table "Past releases" in this document, for every release.

## The form of release notes

```markdown
## New
- What the user can do now (#NNN)

## Better
- What works better (#NNN)

## Changed
- What the user has to know, such as limits of a plan (#NNN)

## Security
- What is safer (#NNN)
```

Only the headings that have something under them. The approval, the checks, changes of the Firestore rules and of secrets, and the way back are written in the release PR from `dev` into `main`.

## Past releases

The top row is the last release. `git` tags exist from `v2.3.0`. Before that the merges from `dev` into `main` had no tag, and `APP_VERSION` stayed `2.2.1` until #655.

| Date (Israel) | Merge | What entered, by the git history | Tag | APP_VERSION |
|--|--|--|--|--|
| 2026-12-30 | [#927](https://github.com/aviniazov7/TradeOS/pull/927) `4f33b0d` | #913 to #926, `6928a02` to `147a664` | none | 2.6.1 |
| 2026-12-28 | [#912](https://github.com/aviniazov7/TradeOS/pull/912) `51b1ddc` | #909 to #911, `a4206c5` to `4a4013b` | none | 2.6.1 |
| 2026-12-28 | [#908](https://github.com/aviniazov7/TradeOS/pull/908) `77f8792` | #904 to #907, `67b64e7` to `88c2442` | none | 2.6.1 |
| 2026-12-28 | [#903](https://github.com/aviniazov7/TradeOS/pull/903) `1351a6a` | #899 to #902, `1ddecb2` to `7a0fdc0` | none | 2.6.1 |
| 2026-12-27 | [#898](https://github.com/aviniazov7/TradeOS/pull/898) `6cfcfd1` | #896 and #897, `b427e0a` to `4abfcb0` | none | 2.6.1 |
| 2026-12-27 | [#895](https://github.com/aviniazov7/TradeOS/pull/895) `9c3ee73` | #893 and #894, `799e763` to `4083b0a` | none | 2.6.1 |
| 2026-12-27 | [#892](https://github.com/aviniazov7/TradeOS/pull/892) `2f31a74` | #888 to #891, `3cf1895` to `34b4043` | none | 2.6.1 |
| 2026-12-27 | [#887](https://github.com/aviniazov7/TradeOS/pull/887) `894016f` | #883 to #886, `d2eab8e` to `5d1ce92` | none | 2.6.1 |
| 2026-12-27 | [#882](https://github.com/aviniazov7/TradeOS/pull/882) `52f47a1` | #880 to #881, `94c830a` to `46f1390` | none | 2.6.1 |
| 2026-12-27 | [#879](https://github.com/aviniazov7/TradeOS/pull/879) `c55501f` | #878, `183140f` | [v2.6.1](https://github.com/aviniazov7/TradeOS/releases/tag/v2.6.1) | 2.6.1 |
| 2026-12-27 | [#877](https://github.com/aviniazov7/TradeOS/pull/877) `57f9ade` | #874 to #876, `b0ca798` to `72c6843` | none | 2.6.1 |
| 2026-12-26 | [#872](https://github.com/aviniazov7/TradeOS/pull/872) `6586822` | #834 to #871, `7bdfba5` to `2dc81d7` | [v2.6.0](https://github.com/aviniazov7/TradeOS/releases/tag/v2.6.0) | 2.6.0 |
| 2026-12-20 | [#833](https://github.com/aviniazov7/TradeOS/pull/833) `02615ef` | #831 to #832, `ae6c13c` to `d5a9cb9` | none | 2.5.0 |
| 2026-12-19 | [#830](https://github.com/aviniazov7/TradeOS/pull/830) `8f9c134` | #827 to #829, `15f1dc4` to `ed5fc86` | none | 2.5.0 |
| 2026-12-16 | [#826](https://github.com/aviniazov7/TradeOS/pull/826) `bbfa97a` | #821 to #825, `3fe81f5` to `9414394` | none | 2.5.0 |
| 2026-12-16 | [#820](https://github.com/aviniazov7/TradeOS/pull/820) `8ebf4d5` | #814 to #819, `e1791c8` to `5042fd6` | none | 2.5.0 |
| 2026-12-15 | [#813](https://github.com/aviniazov7/TradeOS/pull/813) `9975b3a` | #796 to #812, `87e2c71` to `0bcc078` | none | 2.5.0 |
| 2026-12-13 | [#795](https://github.com/aviniazov7/TradeOS/pull/795) `ffd28b4` | #781 to #794, `1014fad` to `c808d72` | none | 2.5.0 |
| 2026-12-12 | [#780](https://github.com/aviniazov7/TradeOS/pull/780) `f00850e` | #775 to #779, `e93bbcd` to `fafff6f` | none | 2.5.0 |
| 2026-12-11 | [#774](https://github.com/aviniazov7/TradeOS/pull/774) `201724b` | #769 to #773, `e0787e0` to `2e492a2` | none | 2.5.0 |
| 2026-12-11 | [#767](https://github.com/aviniazov7/TradeOS/pull/767) `d57b69d` | #762 to #766, `36b8ceb` to `c296e29` | none | 2.5.0 |
| 2026-12-10 | [#760](https://github.com/aviniazov7/TradeOS/pull/760) `6bbaa53` | #713 to #759 (without #719), `f3c639a` to `a639b33` | [v2.5.0](https://github.com/aviniazov7/TradeOS/releases/tag/v2.5.0) | 2.5.0 |
| 2026-11-19 | [#712](https://github.com/aviniazov7/TradeOS/pull/712) `535697c` | #710 `2725443` | [v2.4.1](https://github.com/aviniazov7/TradeOS/releases/tag/v2.4.1) | 2.4.1 |
| 2026-11-11 | [#709](https://github.com/aviniazov7/TradeOS/pull/709) `298570f` | #704 `9174dcd`, #705 `0360ec9`, #707 `4561f48` | [v2.4.0](https://github.com/aviniazov7/TradeOS/releases/tag/v2.4.0) | 2.4.0 |
| 2026-11-10 | [#703](https://github.com/aviniazov7/TradeOS/pull/703) `74f0a2e` | #701 `571e4e4` | [v2.3.1](https://github.com/aviniazov7/TradeOS/releases/tag/v2.3.1) | 2.3.1 |
| 2026-11-10 | [#698](https://github.com/aviniazov7/TradeOS/pull/698) `7f7cfba` | #657 to #697 | [v2.3.0](https://github.com/aviniazov7/TradeOS/releases/tag/v2.3.0) | 2.3.0 |
| 2026-11-09 | [#655](https://github.com/aviniazov7/TradeOS/pull/655) `be50d54` | #643 to #654 | none | 2.2.1 |
| 2026-11-01 | [#642](https://github.com/aviniazov7/TradeOS/pull/642) `a8fe995` | #641 | none | 2.2.1 |
