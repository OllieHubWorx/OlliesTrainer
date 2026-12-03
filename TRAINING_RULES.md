# Training rules

All of these are deterministic and covered by `tests/logic.test.mjs`.

## Rolling cycle
- Done it already records a session with no sets and moves the cycle to the next session. Undo restores the previous position. Progression ignores it, because there are no sets.
- Moving a session keeps the same session as next.
- The next session is the one after the most recent finished programme workout with at least 1 completed set.
- The user confirms the starting position once. Choosing "Make this my next session" later overrides history from that moment.
- Reset and comeback sessions never move the cycle.

## Today's recommendation, in order
1. Workout in progress: resume it.
2. Position not confirmed: ask.
3. Already lifted today: done.
4. 5 or more lifting days in a row: recovery day, with an override.
5. 5 or more days since the last lift: comeback session by default, with an override.
6. 2 to 4 days since the last lift: next session, with a short full body session offered first.
7. Otherwise: next session.

## Progression
- No history: use the reference weight if one is set, otherwise start light.
- Discomfort reported last time: hold weight and reps.
- Tolerance is "Currently testing" or "Modified": repeat last time.
- Every set reached the top of the rep range: add the smallest configured step and drop the target to the rep estimate, kept inside the range.
- Otherwise: same weight, aim for 1 more rep.
- If the user changes the weight mid workout, the rep target is rescaled with the Epley estimate from last time's sets. Example: 60 kg for 10, then 70 kg, gives about 4. It is shown as an estimate and never as a measured maximum.

## Reset session
- Familiar exercises first: already logged, bodyweight, a reference weight set, or marked established. 1 per muscle group, skipping anything paused or marked avoid.
- With little history it fills up to 4 exercises from the basic list, unloaded, leaving out anything still being tested.
- About 55% of the last working weight, 1 to 2 sets.

## Check ins and feedback
- Pre workout check in is optional. Body score of 2 or lower, or poor sleep, holds every weight at last time's level. A mind score alone never changes the session.
- Sore areas picked at check in flag the exercises that load them. Nothing is removed without the user choosing to skip.
- Day after check in is asked once, for a session finished in the last 2 days. A flare holds the weight on exercises from that session that load the same area. It is treated as a possible link, never as a cause.
- Unanswered questions stay unknown. They are never treated as a good result.

## Lighter week
Offered only when logged data shows it: reps down by 2 or more on at least 2 exercises compared with the time before, or 2 or more flares in 14 days. A lighter session uses about 85% of the usual weight. It is a suggestion the user can ignore.

## Train Around Me
Changes today's session only. In order:
1. Flag exercises that load an area marked sore. The user chooses per exercise: leave out, go lighter (about 80% on remaining sets) or keep. Undecided ones ask again during the workout.
2. Swap exercises the chosen equipment profile cannot support for one that trains the same muscle, or leave them out.
3. Feeling rough: lowest set count and no weight increases. Feeling great: highest set count.
4. Fit the time: lowest set counts, then 2 sets each, then drop flagged exercises, then isolation work, from the end. The first compound lift is kept.

## Dictation
`js/voice.js` turns one sentence into one entry using fixed rules. If a weight, rep count or exercise is unclear it asks instead of guessing, and every entry is confirmed before saving.

## Progress
- Muscle volume: each completed set counts 1 for the exercise's main muscles and 0.5 for helpers, over a rolling 7, 14 or 28 days, scaled to a week. Histories shorter than the window use their real length, never less than 7 days.
- Coverage labels: under 4 sets a week is low, under 10 is moderate, 10 or more is good. A guide only.
- A muscle is flagged only when its priority is high or very high, coverage is low, and at least 1 exercise that trains it directly is not paused or marked avoid. The app never adds work just to fill a bar.
- Bests: a heavier top weight than ever before, or more reps at the same top weight. Reset and lighter sessions are ignored.
- Weekly review: last 7 days. Needs 1 session or 2 activities. Up to 3 observations, in order: bests, weekly average weight change (2 or more weigh ins in each week), flares, a priority gap, mind before and after. One action, in order: 2 or more flares, weight flat below target, a priority gap, no lifting, otherwise keep going.
- Insights need at least 3 sessions in each group being compared, and always say how many sessions they rest on. They describe patterns and never claim a cause.
- Prompts: weekly every 7 days, measurements every 28 days, evening walk question after 6pm on a day with nothing logged. Each can be switched off.

## Measurements
- Tape lengths are stored in cm and shown in cm or inches.
- Callipers are stored in mm. Body fat is estimated with the Jackson and Pollock 3 or 7 site formula for men and the Siri equation, only when every site that formula needs was measured that day. It is always labelled as an estimate. A figure you enter yourself is shown as your own.

## Left and right
When logged separately, the set's reps are the weaker side. Progression and bests use that number.

## Not built yet
A true microphone button with server side transcription, and the AI trainer. See `BACKLOG.md`.
