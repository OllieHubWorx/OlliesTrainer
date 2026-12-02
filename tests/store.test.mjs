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
