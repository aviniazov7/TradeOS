# What is still open

> An internal hand-over note. The product is described in [`README.md`](../README.md).
> Whoever starts on a new machine reads this file first, and then [`CLAUDE.md`](../CLAUDE.md).
> No email addresses, names of personal accounts or commands that upload secrets are written here.

**Last updated:** November 2026.

---

## Shipped

- **QA report:** security, bugs, performance and accessibility. Every finding with the PR that fixed it:
  [`docs/qa/TRADEOS_QA_REPORT.md`](qa/TRADEOS_QA_REPORT.md).
- **Privacy:** the mental journal is closed to admins, marketing email needs consent, and deleting an account deletes everything.
- **A push an hour before a big USD event:** a switch in News → the economic calendar.
- **Performance and accessibility:** the sign-in page got a better Lighthouse score.

## Open

| Subject | What is needed | Who |
|---|---|---|
| **Hosting address** | After a merge into `main`: make sure `https://tradeoslive.web.app` is live and Google sign-in works, then turn off the default site: `firebase hosting:disable --project tradeos-91a58 --site tradeos-91a58`. Do not remove `tradeos-91a58.firebaseapp.com` from the authorized domains. | Owner |
| **Terms of use and privacy policy** | A legal text. Then `/terms`, `/privacy` and a link in the sign-up form. The input is ready: [`docs/legal/DATA_INVENTORY.md`](legal/DATA_INVENTORY.md) | Owner |
| **Email to users** | The mail secret is set in the dashboard of the app's Cloudflare account, or as a GitHub Actions secret. Its value and the name of the mailbox are not kept in the repository. | Owner |
| **Online payments** | A payment provider. The one place to connect it: `src/services/paymentService.js` (`PAYMENTS_ENABLED = false`) | Owner |
| **Binance sync** | Needs a fixed IP address. Until then: CSV import | - |
| **Check of the trading desk** | Open positions and orders against an exchange, read-only | Owner |
| **Cloudflare: a second admin** | Add a second admin to the app's Cloudflare account (*Manage account → Members*). Do not write a personal address in the repository. | Owner |
| **Firestore location** | Console → Firestore → Settings. Needed for the legal document | Owner |
| **TradingView's charting library** | Send the application (`docs/specs/tradingview-charting-library.md`) | Owner |

## Short rules

- Branch → PR into `dev` → PR into `main`. Never push to `main`. Details in [`CLAUDE.md`](../CLAUDE.md).
- Firestore rules are deployed by hand, from the root of the repository:
  `firebase deploy --only firestore:rules --project tradeos-91a58`.
- Worker secrets are set in the dashboard of the app's account or in CI. Values never enter Git. The names are in the README, under Secrets.
- Checks: `npm test`, `npm run test:rules`, `npm run build`.
- What is written in the repository is in English, and so are the entries of [`CHANGELOG.md`](../CHANGELOG.md).
