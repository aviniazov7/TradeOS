# Versions and releases

> A decision guide: **when and how to raise the version.** It is written so that
> any AI agent or developer can decide alone. An agent that works in this
> repository **reads it before a release to production.**

---

## Two separate numbers

| | What it is | Who changes it | Where |
|--|-------|----------|------|
| **APP_VERSION** | The version of the product, which users see | ✋ **by hand only** | `src/utils/constants.js` |
| **CACHE_NAME** | The cache id of the Service Worker | 🤖 **by itself**, on every push to `main` | `public/sw.js` |

- **APP_VERSION** is not written in this document. Its source is `src/utils/constants.js`, with the last tag `vX.Y.Z` and its GitHub Release. It never goes up by itself, only when somebody decides.
- **CACHE_NAME** (`tradeos-v###`) goes up on every deploy to `main`, through
  `scripts/bump-version.mjs`. That is what makes the browser load the new code
  the next time the site is opened. There is no update message. **Never change
  it by hand.**

**So:** a normal release to production does **not** need a new APP_VERSION.
CACHE_NAME goes up by itself and users get the update. Raise APP_VERSION only to
announce a version that matters.

---

## When to raise APP_VERSION (Semantic Versioning: MAJOR.MINOR.PATCH)

The form is `X.Y.Z`:

### 🔴 MAJOR: `X.0.0` (for example 2.0.0 → 3.0.0)
A big change that feels like a new app, or that breaks compatibility:
- A full redesign, or a new structure of the navigation (for example four tabs)
- A big move of the infrastructure (for example Firebase → Supabase)
- A main feature is removed, or the way the app is used changes

### 🟡 MINOR: `X.Y.0` (for example 2.0.0 → 2.1.0)
A new feature that the user will **notice**, with nothing broken:
- A new screen or tool (an AI agent, a coach, a new performance card)
- A new integration (an exchange, an AI provider)
- A new ability that stands out

### 🟢 PATCH: `X.Y.Z` (for example 2.0.0 → 2.0.1)
Fixes and small improvements, with no big new feature:
- Bug fixes
- Small improvements of the design
- Performance
- Colors and wording

### ❌ When **not** to raise APP_VERSION
- An internal change only (refactor, cleaning, the Worker, the admin panel)
- A fix that no user will feel
- → Just release. CACHE_NAME goes up by itself.

**Rule of thumb for an agent:** if you are not sure, it is a PATCH or no change.
MINOR and MAJOR are for what the user will **surely** feel. **In doubt, do not
raise APP_VERSION, just release.** Raising it is the owner's decision, not a
default.

---

## How to raise APP_VERSION, once it was decided
1. Edit `src/utils/constants.js` → `export const APP_VERSION = 'X.Y.Z';`
2. Put the same number in `README.md`, `CLAUDE.md` and the newest heading of `CHANGELOG.md`. `releaseVersion.test.js` compares them.
3. Do not touch CACHE_NAME. It goes up by itself on `main`.
4. Release as usual (`dev` → `main`).

---

## A release to production, in short (see `docs/RELEASES.md` and CLAUDE.md)

```
feature/fix branch → PR → dev  →  (check on staging)  →  PR → main  →  🚀 production
```

- **Merge into `dev` first.** The owner approves before anything moves to `main`.
- A push to `main` builds, raises CACHE_NAME, and deploys Hosting (live) and the Workers (production).
- Way back: Firebase Hosting → Release history → Rollback (seconds).

---

## History
- **2.0.0** (July 2026): a big release. The bot was removed, notifications moved to Web Push, a bigger admin panel, better on phones, and the version fixed at 2.0.0 with an automatic CACHE_NAME.
- **2.1.0** (October 2026): a stocks journal with live prices and logos, a tax report in shekels, prop accounts, Hyperliquid sync and MAE/MFE, chart pictures on a trade, a personal development map, new morning and evening journals, the mental area, news and the Wyckoff engine, and fixed calculations (R from the original stop, one win rate everywhere).
- **2.2.0** (October 2026): the Vantage broker, gold, silver and Nasdaq as CFDs in lots, a quick trade form, the journal's numbers in its title, return by balance, risk from the stop and MAE/MFE for CFDs, and the Wyckoff engine removed.
- **2.2.1** (October 2026): return by balance everywhere, share cards included, and the journal's statistics in one line on a phone.

Later versions are in [`CHANGELOG.md`](../CHANGELOG.md) and in the GitHub Releases.
