# Trainer updates

Profile, Data and backups has a button that copies a ready made prompt for ChatGPT. It lists the current sessions, exercise ids and every allowed value, so ChatGPT replies in a format the app can read. Paste the whole reply into the import box. Code fences and extra text are ignored.

Nothing changes until the preview is approved, and every update can be reversed. Workout history is never touched.

## What an update can contain
- `programme`: a list of changes. `op` is `set`, `add`, `remove`, `replace` or `rename`. `session` is the session number, id or exact name. `exercise` and `with` are an exercise id or exact name. `sets` and `reps` are `[lowest, highest]`.
- `newExercises`: name, main muscles, helper muscles, equipment, load type, compound or isolation, one side at a time, and body areas it loads. They can be used in `programme` changes in the same update by name.
- `exercises`: per exercise tolerance, cues and reference weight.
- `body`: new My Body records. `bodyUpdates`: change the status of existing ones by area and side.
- `guidance`: new advice. `supersedes` marks older advice containing those words as superseded.
- `rehab`, `priorities`, `goal`, `profile`.

Anything that cannot be matched is shown as skipped in the preview and is not applied.
