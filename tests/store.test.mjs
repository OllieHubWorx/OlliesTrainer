import test from 'node:test';
import assert from 'node:assert/strict';
import * as Store from '../js/store.js';

// Invented test data only.
const V01 = { schema: 1, profile: { name: 'TEST' }, goal: {}, equipment: { active: 'home', profiles: {} }, programme: { sessions: [], anchor: { index: 2, at: '2026-12-01T00:00:00Z' } },
  exercises: { bench: { tolerance: 'Currently testing' } }, workouts: [{ id: 'w1', kind: 'programme', sessionId: 's1', date: '2026-12-01', items: [] }], active: null,
  activities: [], weights: [{ date: '2026-12-01', kg: 78 }], body: [], guidance: [], settings: { restCompound: 150, restIsolation: 60, autoRest: false, increments: { barbell: 1.25 } }, audit: [], undo: null };

test('a version 0.1 save upgrades without losing anything', () => {
  const s = Store.migrate(structuredClone(V01));
  assert.equal(s.workouts.length, 1); assert.equal(s.weights[0].kg, 78); assert.equal(s.programme.anchor.index, 2);
  assert.equal(s.settings.restCompound, 150); assert.equal(s.settings.autoRest, false); assert.equal(s.settings.increments.barbell, 1.25); assert.equal(s.settings.increments.dumbbell, 1);
  assert.deepEqual(s.notes, []); assert.deepEqual(s.measurements, []); assert.deepEqual(s.rehab, []); assert.deepEqual(s.checkins.weekly, []);
  assert.equal(s.settings.prompts.weekly, true); assert.equal(s.settings.theme, 'dark');
});

test('hostile values in an imported file are cleaned', () => {
  const bad = structuredClone(V01);
  bad.settings.restCompound = '"><img src=x onerror=alert(1)>'; bad.settings.theme = '<script>'; bad.settings.increments.cable = -5;
  bad.exercises.bench.videoUrl = 'javascript:alert(1)'; bad.workouts = 'nope';
  bad.body = [{ area: 'Knee', status: '<img onerror=x>' }]; bad.priorities = { Chest: '<b>', Lats: 'high' }; bad.measurements = [{ date: '2026-12-01', waist: '<svg>', arm: 37 }];
  const s = Store.migrate(bad);
  assert.equal(s.settings.restCompound, 120); assert.equal(s.settings.theme, 'dark'); assert.equal(s.settings.increments.cable, 2.5);
  assert.equal(s.exercises.bench.videoUrl, ''); assert.deepEqual(s.workouts, []);
  assert.equal(s.body[0].status, 'historical'); assert.deepEqual(s.priorities, { Lats: 'high' }); assert.deepEqual(s.measurements, [{ date: '2026-12-01', arm: 37 }]);
  assert.equal(Store.safeUrl('https://www.youtube.com/watch?v=abc'), 'https://www.youtube.com/watch?v=abc');
  assert.equal(Store.safeUrl('http://example.com'), '');
});

test('trainer update: preview, apply and reverse, without touching workouts', () => {
  const s = Store.migrate(structuredClone(V01)); let n = 0; const id = () => 'id' + n++;
  const u = { type: 'ollies-trainer-update', label: 'TEST update', body: [{ area: 'Knee', side: 'Left' }], rehab: [{ name: 'TEST stretch' }], priorities: { Chest: 'very-high' }, exercises: { bench: { videoUrl: 'javascript:x', cues: 'TEST' } } };
  assert.equal(Store.validate(u), 'update');
  assert.deepEqual(Store.previewUpdate(s, u), ['My Body: 1 record added', 'Exercise notes: 1 exercise', 'Rehab: 1 exercise added, switched off until you choose them', 'Muscle priorities: 1 set']);
  Store.applyUpdate(s, u, id, '2026-12-02');
  assert.equal(s.body[0].status, 'historical'); assert.equal(s.rehab[0].active, false); assert.equal(s.priorities.Chest, 'very-high');
  assert.equal(s.exercises.bench.videoUrl, ''); assert.equal(s.exercises.bench.tolerance, 'Currently testing');
  Store.undoUpdate(s);
  assert.deepEqual(s.body, []); assert.deepEqual(s.rehab, []); assert.deepEqual(s.priorities, {}); assert.equal(s.exercises.bench.cues, undefined);
  assert.equal(s.workouts.length, 1);
});

test('backup files round trip', () => {
  const s = Store.migrate(structuredClone(V01)), f = JSON.parse(Store.exportFile(s));
  assert.equal(Store.validate(f), 'backup'); assert.deepEqual(Store.migrate(f.state).workouts, s.workouts);
  assert.throws(() => Store.validate({ hello: 1 }));
});

import { EXERCISES, VIDEOS } from '../js/data.js';

test('every built in exercise has a checked video on YouTube', () => {
  for (const e of EXERCISES) { const v = VIDEOS[e.id]; assert.ok(v, e.id); assert.match(v.url, /^https:\/\/www\.youtube\.com\/watch\?v=[\w-]{11}$/); assert.ok(v.source && v.title); }
});

test('pasted ChatGPT replies are read even with fences and chatter', () => {
  const txt = 'Sure, here you go:\n```json\n{"type": "ollies-trainer-update", "label": "TEST"}\n```\nLet me know.';
  assert.equal(Store.extractJson(txt).label, 'TEST');
  assert.equal(Store.extractJson('{"type":"x"}').type, 'x');
  assert.throws(() => Store.extractJson('no json here'), SyntaxError);
});

test('programme changes and new exercises: preview, apply, skip unknowns and reverse', () => {
  const s = Store.migrate(structuredClone(V01)); s.programme = Store.blank().programme; let n = 0;
  const u = { type: 'ollies-trainer-update', label: 'TEST programme', newExercises: [{ name: 'TEST cable fly', primary: ['Chest'], needs: ['cable'], load: 'cable' }, { name: 'No muscle' }],
    programme: [{ op: 'set', session: 1, exercise: 'bench', sets: [4, 4], reps: [6, 8] }, { op: 'add', session: 1, exercise: 'TEST cable fly', sets: [2, 3], reps: [12, 15] },
      { op: 'replace', session: 'Back, rear delts and biceps', exercise: 'hammer-curl', with: 'db-curl' }, { op: 'remove', session: 1, exercise: 'Not real' }, { op: 'rename', session: 6, name: 'TEST legs' }] };
  const lines = Store.previewUpdate(s, u, EXERCISES);
  assert.ok(lines.includes('New exercises: TEST cable fly'));
  assert.ok(lines.some(l => /^Skipped: 1 new exercise/.test(l)));
  assert.ok(lines.includes('Session 1: Flat barbell bench press to 4 sets of 6 to 8 reps'));
  assert.ok(lines.includes('Session 1: add TEST cable fly, 2 to 3 sets of 12 to 15'));
  assert.ok(lines.includes('Session 2: replace Standing hammer curl with Standing dumbbell curl'));
  assert.ok(lines.includes('Skipped: no exercise called "Not real"'));
  Store.applyUpdate(s, u, () => 'id' + n++, '2026-12-03', EXERCISES);
  const s1 = s.programme.sessions[0];
  assert.deepEqual(s1.items[0].sets, [4, 4]); assert.equal(s.customExercises.length, 1);
  assert.equal(s1.items[3].exId, s.customExercises[0].id); assert.equal(s.programme.sessions[5].name, 'TEST legs');
  assert.equal(s.programme.sessions[1].items[3].exId, 'db-curl');
  Store.undoUpdate(s);
  assert.deepEqual(s.programme.sessions[0].items[0].sets, [3, 3]); assert.equal(s.customExercises.length, 0);
});

test('guidance can supersede older advice, and My Body statuses can be updated', () => {
  const s = Store.migrate(structuredClone(V01)); let n = 0;
  s.guidance = [{ id: 'g1', text: 'TEST shrugs limited to about 6 kg', status: 'current' }];
  s.body = [{ id: 'b1', area: 'Knee', side: 'Left', status: 'active' }];
  const u = { type: 'ollies-trainer-update', guidance: [{ source: 'TEST physio', text: 'TEST shrugs up to 10 kg', supersedes: 'shrugs limited' }], bodyUpdates: [{ area: 'Knee', side: 'Left', status: 'improving' }] };
  assert.ok(Store.previewUpdate(s, u).includes('Professional guidance: 1 older item marked superseded'));
  Store.applyUpdate(s, u, () => 'id' + n++, '2026-12-03');
  assert.equal(s.guidance[0].status, 'superseded'); assert.equal(s.guidance[1].text, 'TEST shrugs up to 10 kg'); assert.equal(s.guidance[1].supersedes, undefined);
  assert.equal(s.body[0].status, 'improving');
});

test('custom exercises are cleaned', () => {
  assert.equal(Store.cleanCustom({ name: '<b>x</b>', primary: ['Nope'] }), null);
  const c = Store.cleanCustom({ name: 'TEST <row>', primary: ['Lats', 'Bad'], needs: ['cable', 'rocket'], load: 'laser', areas: ['Elbow'] });
  assert.equal(c.name, 'TEST row'); assert.deepEqual(c.primary, ['Lats']); assert.deepEqual(c.needs, ['cable']); assert.equal(c.load, 'dumbbell'); assert.match(c.id, /^c-/);
});
