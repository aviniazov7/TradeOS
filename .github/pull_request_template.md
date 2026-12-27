## What changes

<!-- In short: which feature, bug or improvement -->

## Why

<!-- What the user gets, or which problem it solves -->

## How to check

The GitHub Actions bot adds a comment with a preview link within 1-2 minutes.
Open it and check:

- [ ] It works as expected in the preview
- [ ] `npm run build` passes
- [ ] No new lint errors
- [ ] Checked on a phone (when the UI changes)
- [ ] The Firestore rules are still right (when the data model changes)
- [ ] It works with the staging Worker (when the Worker changes)

## Kind of change (optional)

- 🎁 New feature
- 🐛 Bug fix
- 🎨 Design
- ⚡ Performance
- 🔒 Security
- 📝 Docs, CLAUDE.md, README

---

> 💡 **Before a merge into `main`:** make sure the preview works from end to end.
> Production is deployed by itself the moment it is merged.
