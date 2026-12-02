# Architecture

## Shape
- `index.html`, `css/app.css`: shell and design system.
- `js/data.js`: exercise library, default programme, equipment and activity lists. No personal data.
- `js/logic.js`: pure rules for dates, the rolling cycle, recommendations, progression and reset sessions.
- `js/voice.js`: fixed rules that turn a dictated or typed sentence into one entry. No audio is recorded by the app.
- `js/store.js`: persistence, daily snapshots, import preview, apply and reverse, export.
- `js/app.js`: views and actions. Renders from state, saves on every change.
- `sw.js`, `manifest.webmanifest`, `icons/`: offline shell and install assets.

## Data model (one JSON document in `localStorage` key `ot.state.v1`)
- `profile`, `goal`: free text fields, all editable.
- `equipment`: `active` profile and the items in each profile.
- `programme`: `sessions[]` of `{id, name, items[{exId, sets[min,max], reps[min,max], note}]}` and `anchor {index, at}`, the position the user last confirmed.
- `exercises{}`: per exercise personal settings: tolerance, cues, reference weight, checked video link.
- `workouts[]`: finished sessions `{id, kind, sessionId, name, date, startedAt, finishedAt, note, items[{exId, sets[{w, reps, done, at}], discomfort, skipped}]}`. `kind` is `programme` or `reset`.
- `active`: the workout in progress, saved after every tap.
- Workouts may also carry `checkin`, `post`, `followUp`, `adapted` and `deload`.
- `notes[]`, `activities[]`, `weights[]`, `body[]`, `guidance[]`, `settings`, `audit[]`, `undo`.

## Decisions and limits
- Hosted on GitHub Pages, so there is no server. That means no accounts, no sync between devices and no secret keys. Voice transcription and the AI trainer would need a small server side function, which is a Phase 2 decision.
- Data lives on one device. Safety net: one automatic snapshot per day (last 7 kept) plus manual export and restore.
- Dates use Europe/London through `Intl`, so daylight saving is handled by the platform.
- Offline: the service worker caches the shell. Logging never needs a network.
