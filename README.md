# Ollie's Trainer

A personal training log that runs as an installable web app. Static files only, hosted on GitHub Pages. No build step, no server, no account.

## Run it locally
```
python3 -m http.server 8000
```
Then open http://localhost:8000.

## Test
```
npm test
```
Unit tests cover scheduling, progression, dictation parsing, progress analytics and saved data upgrades.

## Deploy
Push to `main`. GitHub Pages serves the repository root (Settings, Pages, Deploy from a branch, `main`, `/root`).
Bump `VERSION` in `sw.js` on every release so installed phones fetch the new files.

## Install on iPhone
Open the site in Safari, tap Share, then Add to Home Screen.

## Trainer updates
See `TRAINER_UPDATES.md`.

## Data
Everything is stored on the device in `localStorage`. Use Profile, Data and backups to export a backup file or restore one. Personal details are never kept in this repository. See `ARCHITECTURE.md`.
