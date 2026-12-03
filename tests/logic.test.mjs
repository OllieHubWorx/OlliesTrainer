import test from 'node:test';
import assert from 'node:assert/strict';
import * as L from '../js/logic.js';
import { EXERCISES, DEFAULT_PROGRAMME, RESET_ORDER, MUSCLE_ORDER } from '../js/data.js';

// All data in this file is invented test data, not real workouts.
const EX = Object.fromEntries(EXERCISES.map(e => [e.id, e]));
const settings = { restCompound: 120, restIsolation: 75, increments: { barbell: 2.5, dumbbell: 1, machine: 2.5, cable: 2.5 } };
const fresh = () => ({ goal: {}, activities: [], weights: [], measurements: [], checkins: { weekly: [] }, rehab: [], rehabLog: [], programme: { sessions: structuredClone(DEFAULT_PROGRAMME), anchor: null }, workouts: [], exercises: {}, active: null, settings });
const wk = (date, sessionId, items, kind = 'programme') => ({ id: date + sessionId, kind, sessionId, date, finishedAt: date + 'T18:00:00.000Z', items });
const sets = (w, ...reps) => reps.map(r => ({ w, reps: r, done: true }));

test('local date uses Europe/London across daylight saving', () => {
  assert.equal(L.localDate(new Date('2026-12-02T23:30:00Z')), '2026-12-02');
  assert.equal(L.localDate(new Date('2027-06-30T23:30:00Z')), '2027-07-01'); // BST is UTC+1
  assert.equal(L.localDate(new Date('2027-03-28T00:30:00Z')), '2027-03-28');
  assert.equal(L.addDays('2027-03-27', 2), '2027-03-29');
  assert.equal(L.diffDays('2027-10-30', '2027-11-01'), 2);
});

test('rolling position must be confirmed, then follows history', () => {
  const s = fresh();
  assert.equal(L.nextSessionIndex(s), null);
  assert.equal(L.recommend(s, '2026-12-02').type, 'confirm');
  s.programme.anchor = { index: 2, at: '2026-12-01T09:00:00.000Z' };
  assert.equal(L.nextSessionIndex(s), 2);
  s.workouts.push(wk('2026-12-02', 's3', [{ exId: 'ham-curl', sets: sets(20, 12, 12, 12) }]));
  assert.equal(L.nextSessionIndex(s), 3);
  s.workouts.push(wk('2026-12-03', 's6', [{ exId: 'ham-curl', sets: sets(20, 12) }]));
  assert.equal(L.nextSessionIndex(s), 0, 'wraps after session 6');
});

test('reset session never advances the rolling cycle', () => {
  const s = fresh();
  s.programme.anchor = { index: 1, at: '2026-12-01T09:00:00.000Z' };
  s.workouts.push(wk('2026-12-02', 'reset', [{ exId: 'bw-squat', sets: sets(null, 15) }], 'reset'));
  assert.equal(L.nextSessionIndex(s), 1);
});

test('changing position later overrides older history', () => {
  const s = fresh();
  s.workouts.push(wk('2026-12-02', 's1', [{ exId: 'bench', sets: sets(60, 10) }]));
  s.programme.anchor = { index: 4, at: '2026-12-03T09:00:00.000Z' };
  assert.equal(L.nextSessionIndex(s), 4);
});

test('recovery is recommended after five consecutive lifting days', () => {
  const s = fresh(); s.programme.anchor = { index: 0, at: '2026-11-01T00:00:00.000Z' };
  ['s1', 's2', 's3', 's4', 's5'].forEach((id, i) => s.workouts.push(wk(L.addDays('2026-12-01', i), id, [{ exId: 'bench', sets: sets(60, 8) }])));
  assert.equal(L.consecutiveLiftDays(s, '2026-12-06'), 5);
  assert.equal(L.recommend(s, '2026-12-06').type, 'recovery');
  assert.equal(L.recommend(s, '2026-12-05').type, 'done');
  s.workouts.pop();
  assert.equal(L.recommend(s, '2026-12-05').type, 'session');
});

test('time away offers a reset, then a comeback by default', () => {
  const s = fresh(); s.programme.anchor = { index: 0, at: '2026-11-01T00:00:00.000Z' };
  s.workouts.push(wk('2026-12-01', 's1', [{ exId: 'bench', sets: sets(60, 8) }]));
  assert.equal(L.recommend(s, '2026-12-02').offerReset, undefined);
  assert.equal(L.recommend(s, '2026-12-04').offerReset, true);
  assert.equal(L.recommend(s, '2026-12-06').type, 'comeback');
});

test('a workout with no completed sets does not count', () => {
  const s = fresh(); s.programme.anchor = { index: 0, at: '2026-11-01T00:00:00.000Z' };
  s.workouts.push(wk('2026-12-01', 's1', [{ exId: 'bench', sets: [{ w: 60, reps: 8, done: false }] }]));
  assert.equal(L.nextSessionIndex(s), 0);
  assert.equal(L.liftDates(s).size, 0);
});

test('spec example: 60 kg for 10, then 70 kg, does not keep 10 reps', () => {
  const r = L.repsForWeight(60, 10, 70);
  assert.ok(r < 10 && r >= 1);
  assert.equal(r, 4);
  assert.equal(L.repsForWeight(60, 10, 62.5), 8);
  assert.equal(L.repsForWeight(60, 10, 60), 10);
});

test('progression adds reps before weight, then the smallest step', () => {
  const s = fresh(), plan = { reps: [8, 10] };
  assert.equal(L.suggest(s, EX.bench, plan, settings).weight, null);
  s.workouts.push(wk('2026-12-01', 's1', [{ exId: 'bench', sets: sets(60, 9, 8, 8) }]));
  assert.deepEqual((({ weight, reps }) => ({ weight, reps }))(L.suggest(s, EX.bench, plan, settings)), { weight: 60, reps: 9 });
  s.workouts.push(wk('2026-12-07', 's1', [{ exId: 'bench', sets: sets(60, 10, 10, 10) }]));
  const up = L.suggest(s, EX.bench, plan, settings);
  assert.equal(up.weight, 62.5); assert.equal(up.reps, 8);
});

test('progression pauses after reported discomfort or while testing', () => {
  const s = fresh(), plan = { reps: [8, 10] };
  s.workouts.push(wk('2026-12-01', 's1', [{ exId: 'bench', sets: sets(60, 10, 10, 10), discomfort: { area: 'Shoulder' } }]));
  assert.equal(L.suggest(s, EX.bench, plan, settings).weight, 60);
  const t = fresh(); t.exercises.bench = { tolerance: 'Currently testing' };
  t.workouts.push(wk('2026-12-01', 's1', [{ exId: 'bench', sets: sets(60, 10, 10, 10) }]));
  assert.equal(L.suggest(t, EX.bench, plan, settings).weight, 60);
});

test('reference weight is used when there is no history', () => {
  const s = fresh(); s.exercises.bench = { reference: 60 };
  assert.equal(L.suggest(s, EX.bench, { reps: [8, 10] }, settings).weight, 60);
});

test('reset session is light, familiar and skips paused exercises', () => {
  const s = fresh();
  s.workouts.push(wk('2026-12-01', 's1', [{ exId: 'bench', sets: sets(60, 10) }, { exId: 'ham-curl', sets: sets(30, 12) }, { exId: 'sa-pulldown', sets: sets(20, 10) }]));
  s.exercises['sa-pulldown'] = { tolerance: 'Temporarily paused' };
  const w = L.buildReset(s, RESET_ORDER, EX, settings);
  assert.equal(w.kind, 'reset');
  assert.deepEqual(w.items.map(i => i.exId), ['bw-squat', 'bench', 'ham-curl', 'cs-row']);
  assert.equal(w.items[3].sets[0].w, null, 'unfamiliar fill-ins start unloaded');
  assert.equal(w.items[1].sets[0].w, 32.5);
});

test('build workout prefills sets and month grid starts on Monday', () => {
  const s = fresh();
  const w = L.buildWorkout(s, s.programme.sessions[0], EX, settings);
  assert.equal(w.items.length, 3); assert.equal(w.items[0].sets.length, 3); assert.equal(w.items[2].sets.length, 2);
  const g = L.monthGrid(2026, 12); // 1 December 2026 is a Tuesday
  assert.equal(g[0], null); assert.equal(g[1], '2026-12-01'); assert.equal(g.length % 7, 0);
  const st = L.sessionStats(s.programme.sessions[0], EX, settings);
  assert.ok(st.minutes >= 20 && st.minutes <= 45);
});

test('a flare the day after holds only exercises that load that area', () => {
  const s = fresh(), plan = { reps: [8, 10] };
  const w = wk('2026-12-01', 's1', [{ exId: 'bench', sets: sets(60, 10, 10, 10) }, { exId: 'tri-pushdown', sets: sets(20, 15, 15) }]);
  w.followUp = { status: 'flare', area: 'Shoulder' }; s.workouts.push(w);
  assert.equal(L.suggest(s, EX.bench, plan, settings).weight, 60);
  assert.equal(L.suggest(s, EX['tri-pushdown'], { reps: [12, 15] }, settings).weight, 22.5);
});

test('hold and lighter week options', () => {
  const s = fresh(), plan = { reps: [8, 10] };
  s.workouts.push(wk('2026-12-01', 's1', [{ exId: 'bench', sets: sets(60, 10, 10, 10) }]));
  assert.equal(L.suggest(s, EX.bench, plan, settings, { hold: true }).weight, 60);
  assert.equal(L.suggest(s, EX.bench, plan, settings, { deload: true }).weight, 50);
});

test('next day feedback is asked once, for recent sessions only', () => {
  const s = fresh();
  s.workouts.push(wk('2026-12-01', 's1', [{ exId: 'bench', sets: sets(60, 8) }]));
  assert.equal(L.pendingFollowUp(s, '2026-12-01'), null);
  assert.ok(L.pendingFollowUp(s, '2026-12-02'));
  assert.equal(L.pendingFollowUp(s, '2026-12-05'), null);
  s.workouts[0].followUp = { status: 'fine' };
  assert.equal(L.pendingFollowUp(s, '2026-12-02'), null);
});

test('lighter week is only suggested from real signals', () => {
  const s = fresh();
  assert.equal(L.fatigueSignal(s, '2026-12-10', EX), null);
  s.workouts.push(wk('2026-12-01', 's1', [{ exId: 'bench', sets: sets(60, 10, 10, 10) }, { exId: 'tri-pushdown', sets: sets(20, 15, 15) }]));
  s.workouts.push(wk('2026-12-07', 's1', [{ exId: 'bench', sets: sets(60, 9, 8, 8) }, { exId: 'tri-pushdown', sets: sets(20, 13, 12) }]));
  assert.match(L.fatigueSignal(s, '2026-12-08', EX).reason, /2 exercises/);
  s.workouts[1].deload = true;
  assert.equal(L.fatigueSignal(s, '2026-12-08', EX), null);
});

test('Train Around Me adapts for time, soreness, equipment and feeling', () => {
  const s = fresh(), s1 = s.programme.sessions[0];
  const quick = L.adaptSession(s, s1, EXERCISES, settings, { minutes: 15 });
  assert.ok(quick.minutes <= 15); assert.ok(quick.session.items.length >= 1);
  assert.equal(quick.session.items[0].exId, 'bench', 'keeps the main lift');
  assert.equal(s1.items.length, 3, 'the programme itself is untouched');
  const sore = L.adaptSession(s, s1, EXERCISES, settings, { areas: ['Shoulder'] });
  assert.equal(sore.session.items.length, 3, 'sore areas warn, they do not remove');
  assert.deepEqual(sore.session.items.map(i => i.caution), ['Shoulder', 'Shoulder', undefined]);
  assert.equal(L.buildWorkout(s, sore.session, EX, settings).items[0].caution, 'Shoulder');
  assert.deepEqual(L.lighten({ sets: [{ w: 60, done: true }, { w: 60 }, { w: null }] }, 2.5).sets.map(x => x.w), [60, 47.5, null]);
  const hotel = L.adaptSession(s, s.programme.sessions[0], EXERCISES, settings, { equipment: ['bench', 'dumbbells', 'cable'] });
  assert.deepEqual(hotel.session.items.map(i => i.exId), ['db-press', 'db-shoulder']);
  assert.ok(hotel.changes.some(c => /Swapped Flat barbell bench press/.test(c)));
  const rough = L.adaptSession(s, s.programme.sessions[1], EXERCISES, settings, { feeling: 'rough' });
  assert.equal(rough.hold, true); assert.deepEqual(rough.session.items[2].sets, [2, 2]);
  const legs = L.adaptSession(s, s.programme.sessions[2], EXERCISES, settings, { areas: ['Lower back'] });
  assert.equal(legs.session.items.find(i => i.exId === 'bw-squat').caution, 'Lower back');
  const tight = L.adaptSession(s, s.programme.sessions[1], EXERCISES, settings, { areas: ['Wrist'], minutes: 20 });
  assert.ok(!tight.session.items.some(i => i.exId === 'hammer-curl'), 'flagged work is trimmed first when time is short');
});

test('muscle volume counts primary sets fully and secondary sets by half', () => {
  const s = fresh();
  s.workouts.push(wk('2026-12-01', 's1', [{ exId: 'bench', sets: sets(60, 10, 10, 10) }, { exId: 'tri-pushdown', sets: sets(20, 12, 12) }]));
  const v = L.muscleVolume(s, EX, '2026-12-02', 7);
  assert.equal(v.Chest, 3); assert.equal(v.Triceps, 3.5); assert.equal(v['Front delts'], 1.5);
  assert.deepEqual(L.muscleVolume(s, EX, '2026-12-20', 7), {}, 'outside the window');
});

test('balance flags a high priority muscle with little work, unless restrictions block it', () => {
  const s = fresh();
  s.workouts.push(wk('2026-12-01', 's1', [{ exId: 'bench', sets: sets(60, 10, 10, 10) }]));
  const pr = { 'Chest': 'very-high', 'Side delts': 'very-high', 'Calves': 'medium' };
  const b = L.balance(s, EX, MUSCLE_ORDER, '2026-12-02', 14, pr);
  const row = m => b.rows.find(r => r.muscle === m);
  assert.equal(b.span, 7);
  assert.equal(row('Chest').perWeek, 3); assert.equal(row('Side delts').flag, true); assert.equal(row('Calves').flag, false, 'medium is not flagged');
  s.exercises['db-shoulder'] = { tolerance: 'Avoid for now' };
  const b2 = L.balance(s, EX, MUSCLE_ORDER, '2026-12-02', 14, pr);
  assert.equal(b2.rows.find(r => r.muscle === 'Side delts').limited, true);
  assert.equal(b2.rows.find(r => r.muscle === 'Side delts').flag, false);
});

test('personal bests: heavier weight, or more reps at the same top weight', () => {
  const s = fresh();
  s.workouts.push(wk('2026-11-01', 's1', [{ exId: 'bench', sets: sets(60, 8, 8) }]));
  s.workouts.push(wk('2026-11-08', 's1', [{ exId: 'bench', sets: sets(60, 10, 9) }]));
  s.workouts.push(wk('2026-11-15', 's1', [{ exId: 'bench', sets: sets(60, 9) }]));
  s.workouts.push(wk('2026-11-22', 's1', [{ exId: 'bench', sets: sets(62.5, 8) }]));
  s.workouts.push(wk('2026-11-29', 'reset', [{ exId: 'bench', sets: sets(80, 1) }], 'reset'));
  const pbs = L.personalBests(s, EX);
  assert.deepEqual(pbs.map(p => [p.date, p.type]), [['2026-11-08', 'reps'], ['2026-11-22', 'weight']]);
  assert.equal(L.trend(s, 'bench').length, 4, 'reset sessions are left out of trends');
});

test('weekly review uses only real data and gives one action', () => {
  const s = fresh();
  assert.equal(L.weeklyReview(s, EX, MUSCLE_ORDER, '2026-12-07'), null);
  s.goal.targetWeight = '80 to 81 kg';
  s.workouts.push(wk('2026-11-26', 's1', [{ exId: 'bench', sets: sets(60, 8) }]));
  const w = wk('2026-12-03', 's1', [{ exId: 'bench', sets: sets(62.5, 8) }]); w.checkin = { mental: '3' }; w.post = { mental: '4' }; s.workouts.push(w);
  s.weights.push({ date: '2026-11-25', kg: 78 }, { date: '2026-11-27', kg: 78.2 }, { date: '2026-12-02', kg: 78 }, { date: '2026-12-05', kg: 78 });
  const r = L.weeklyReview(s, EX, MUSCLE_ORDER, '2026-12-07');
  assert.equal(r.liftDays, 1); assert.equal(r.prevDays, 1);
  assert.match(r.observations[0], /New best on Flat barbell bench press/);
  assert.match(r.observations[1], /down 0.1 kg/);
  assert.ok(r.observations.length <= 3);
  assert.match(r.action, /200 to 300 kcal/);
});

test('insights need at least 3 sessions of evidence', () => {
  const s = fresh();
  for (let i = 0; i < 2; i++) { const w = wk(`2026-11-0${i + 1}`, 's1', [{ exId: 'bench', sets: sets(60, 8) }]); w.checkin = { mental: '2' }; w.post = { mental: '4' }; s.workouts.push(w); }
  assert.equal(L.insights(s, EX).length, 0);
  const w = wk('2026-11-05', 's1', [{ exId: 'bench', sets: sets(60, 8) }]); w.checkin = { mental: '3' }; w.post = { mental: '5' }; s.workouts.push(w);
  const ins = L.insights(s, EX);
  assert.equal(ins[0].title, 'Mind before and after'); assert.equal(ins[0].n, 3); assert.match(ins[0].text, /2.3 before training and 4.3 after/);
});

test('prompts: weekly, monthly and evening', () => {
  const s = fresh();
  assert.equal(L.weeklyDue(s, '2026-12-07'), false);
  s.workouts.push(wk('2026-12-01', 's1', [{ exId: 'bench', sets: sets(60, 8) }]));
  assert.equal(L.weeklyDue(s, '2026-12-07'), true);
  s.checkins.weekly.push({ date: '2026-12-05' });
  assert.equal(L.weeklyDue(s, '2026-12-07'), false); assert.equal(L.weeklyDue(s, '2026-12-12'), true);
  assert.equal(L.monthlyDue(s, '2026-12-02'), true);
  s.measurements.push({ date: '2026-12-02' });
  assert.equal(L.monthlyDue(s, '2026-12-20'), false); assert.equal(L.monthlyDue(s, '2026-12-30'), true);
  assert.equal(L.eveningPrompt(s, '2026-12-01', 19), false, 'trained that day');
  assert.equal(L.eveningPrompt(s, '2026-12-02', 19), true);
  assert.equal(L.eveningPrompt(s, '2026-12-02', 12), false);
});

test('rehab status counts today and the last 7 days', () => {
  const s = fresh();
  s.rehab = [{ id: 'a', name: 'Calf stretch', active: true }, { id: 'b', name: 'Off', active: false }];
  s.rehabLog = [{ id: 'a', date: '2026-12-02' }, { id: 'a', date: '2026-11-30' }, { id: 'a', date: '2026-11-20' }];
  const r = L.rehabStatus(s, '2026-12-02');
  assert.equal(r.length, 1); assert.equal(r[0].today, true); assert.equal(r[0].week, 2);
});

test('reset works with no history by using reference weights and basic movements', () => {
  const s = fresh(); s.exercises.bench = { reference: 60 };
  const w = L.buildReset(s, RESET_ORDER, EX, settings);
  assert.ok(w.items.length >= 3);
  assert.equal(w.items.find(i => i.exId === 'bench').sets[0].w, 32.5);
});

test('marking a session done moves the cycle on and counts as a lifting day', () => {
  const s = fresh(); s.programme.anchor = { index: 0, at: '2026-12-01T00:00:00.000Z' };
  const w = L.markDone(s, 0, '2026-12-02', '2026-12-02T20:00:00.000Z');
  assert.equal(L.nextSessionIndex(s), 1); assert.ok(L.liftDates(s).has('2026-12-02'));
  assert.equal(L.recommend(s, '2026-12-02').type, 'done');
  assert.equal(w.prevAnchor.index, 0);
  assert.equal(L.personalBests(s, EX).length, 0, 'no sets, so no bests');
});

test('2 days away offers the welcome back session', () => {
  const s = fresh(); s.programme.anchor = { index: 0, at: '2026-11-01T00:00:00.000Z' };
  s.workouts.push(wk('2026-12-01', 's1', [{ exId: 'bench', sets: sets(60, 8) }]));
  assert.equal(L.recommend(s, '2026-12-03').offerReset, true);
  assert.equal(L.recommend(s, '2026-12-03').away, 2);
});

test('moving a session keeps the next session the same', () => {
  const s = fresh(); s.programme.anchor = { index: 2, at: '2026-12-01T00:00:00.000Z' };
  L.moveSession(s, 2, -1);
  assert.equal(s.programme.sessions[1].id, 's3'); assert.equal(L.nextSessionIndex(s), 1);
  assert.equal(L.moveSession(s, 0, -1), false);
});

test('calliper body fat estimate needs the full set of sites for a formula', () => {
  assert.equal(L.bodyFatEstimate({ sf_subscapular: 12 }, 39), null, 'a single back reading is stored but not turned into a percentage');
  const three = L.bodyFatEstimate({ sf_chest: 15, sf_abdomen: 25, sf_thigh: 20 }, 39);
  assert.equal(three.method, '3 site'); assert.equal(three.pct, 19);
  const seven = L.bodyFatEstimate({ sf_chest: 10, sf_abdomen: 20, sf_thigh: 15, sf_subscapular: 12, sf_triceps: 10, sf_suprailiac: 14, sf_midaxillary: 11 }, 39);
  assert.equal(seven.method, '7 site'); assert.ok(seven.pct > 10 && seven.pct < 20);
  assert.equal(L.bodyFatEstimate({ sf_chest: 15, sf_abdomen: 25, sf_thigh: 20 }, null), null);
});
