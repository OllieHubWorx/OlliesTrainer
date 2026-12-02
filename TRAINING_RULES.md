# Training rules

All of these are deterministic and covered by `tests/logic.test.mjs`.

## Rolling cycle
- The next session is the one after the most recent finished programme workout with at least 1 completed set.
- The user confirms the starting position once. Choosing "Make this my next session" later overrides history from that moment.
- Reset and comeback sessions never move the cycle.

## Today's recommendation, in order
1. Workout in progress: resume it.
2. Position not confirmed: ask.
3. Already lifted today: done.
4. 5 or more lifting days in a row: recovery day, with an override.
5. 5 or more days since the last lift: comeback session by default, with an override.
6. 3 or 4 days since the last lift: next session, with a reset offered.
7. Otherwise: next session.

## Progression
- No history: use the reference weight if one is set, otherwise start light.
- Discomfort reported last time: hold weight and reps.
- Tolerance is "Currently testing" or "Modified": repeat last time.
- Every set reached the top of the rep range: add the smallest configured step and drop the target to the rep estimate, kept inside the range.
- Otherwise: same weight, aim for 1 more rep.
- If the user changes the weight mid workout, the rep target is rescaled with the Epley estimate from last time's sets. Example: 60 kg for 10, then 70 kg, gives about 4. It is shown as an estimate and never as a measured maximum.

## Reset session
- Familiar exercises only (already logged, or bodyweight), 1 per muscle group, skipping anything paused or marked avoid.
- About 55% of the last working weight, 1 to 2 sets.

## Not built yet
Following day symptom feedback, deloads, readiness check ins and Train Around Me. See `BACKLOG.md`.
