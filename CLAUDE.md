# Development instructions

- This repository is public. Never commit personal health details, photographs, real workout data, keys or the unredacted specification. Personal data reaches the app only through the in app import.
- Static site, no build step, no dependencies. Plain ES modules. Keep it that way unless asked.
- All paths must be relative. The site is served from a sub path on GitHub Pages.
- Scheduling and progression rules live in `js/logic.js` and must stay pure and tested. Update `TRAINING_RULES.md` when they change.
- Never break saved data. If the shape of stored state changes, extend `migrate()` in `js/store.js` and keep old backups importable.
- Never change workout history or the rolling position as a side effect of a release.
- For every change: make the smallest reliable change, update tests, run `npm test`, bump `VERSION` in `sw.js`, update `CHANGELOG.md` and `BACKLOG.md`, then commit and push.
- UK English. No placeholder buttons, no invented video links, no fabricated data. Test data must be clearly marked as test data.
- Rollback: `git revert` the release commit and push. Data on the phone is untouched by a rollback.
