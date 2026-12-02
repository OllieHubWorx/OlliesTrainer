import test from 'node:test';
import assert from 'node:assert/strict';
import { parse, numify, parseAdapt } from '../js/voice.js';

const W = { inWorkout: true };
const pick = (o, ...k) => Object.fromEntries(k.map(x => [x, o[x]]));

test('number words become digits', () => {
  assert.match(numify('sixty two and a half kilos'), /62\.5 kilos/);
  assert.match(numify('a hundred and five kilos'), /105 kilos/);
  assert.match(numify('seventy-eight point six'), /78\.6/);
  assert.match(numify('twenty minutes'), /20 minutes/);
  assert.match(numify('eight reps'), /8 reps/);
});

test('spec examples: sets', () => {
  assert.deepEqual(pick(parse('62 and a half kilos, eight reps, felt good', W), 'kind', 'w', 'reps', 'index'), { kind: 'set', w: 62.5, reps: 8, index: null });
  const same = parse('Same weight, ten reps', W); assert.equal(same.kind, 'set'); assert.equal(same.reps, 10); assert.equal(same.w, undefined);
  assert.deepEqual(pick(parse('Second set was eight reps', W), 'kind', 'index', 'reps'), { kind: 'set', index: 1, reps: 8 });
  assert.deepEqual(pick(parse('60 kg for 10 reps.', W), 'w', 'reps'), { w: 60, reps: 10 });
});

test('spec examples: workout commands', () => {
  assert.equal(parse('Add another set', W).kind, 'addSet');
  assert.equal(parse('Skip this exercise', W).kind, 'skip');
  assert.deepEqual(pick(parse('Start a two-minute rest timer', W), 'kind', 'seconds'), { kind: 'rest', seconds: 120 });
  assert.deepEqual(pick(parse('Left shoulder felt nervy on that set', W), 'kind', 'area', 'side', 'type'), { kind: 'discomfort', area: 'Shoulder', side: 'Left', type: 'Nerve like' });
});

test('spec examples: activity, weight and notes', () => {
  assert.deepEqual(pick(parse('Did a 45-minute walk this morning'), 'kind', 'type', 'duration', 'when'), { kind: 'activity', type: 'walk', duration: 45, when: 0 });
  assert.deepEqual(pick(parse('Indoor cycle, 30 minutes, moderate effort'), 'type', 'duration', 'intensity'), { type: 'cycle-in', duration: 30, intensity: 'Moderate' });
  assert.deepEqual(pick(parse('I did 15 minutes of Pilates yesterday'), 'type', 'duration', 'when'), { type: 'pilates', duration: 15, when: -1 });
  assert.deepEqual(pick(parse('Today was a complete rest day'), 'kind', 'type'), { kind: 'activity', type: 'rest' });
  assert.deepEqual(pick(parse('Weighed 78.6 kilos this morning'), 'kind', 'kg'), { kind: 'weight', kg: 78.6 });
  assert.equal(parse('Feeling mentally good but physically tired').kind, 'note');
  assert.equal(parse('My back feels much better today').kind, 'note');
  assert.equal(parse('Ran 5k in 28 minutes, hard').distance, 5);
});

test('never guesses when unclear', () => {
  assert.equal(parse('62 kilos 65 kilos 8 reps', W).kind, 'unknown');
  assert.equal(parse('70 kilos', W).kind, 'unknown');
  assert.equal(parse('60 kilos, 8 reps').kind, 'unknown', 'no workout in progress');
  assert.equal(parse('I want to cycle instead today').kind, 'unknown', 'a plan is not a logged activity');
  assert.equal(parse('hello there').kind, 'unknown');
  assert.equal(parse('weighed in this morning').kind, 'unknown');
});

test('Train Around Me requests', () => {
  assert.deepEqual(parseAdapt("I've only got 20 minutes today"), { minutes: 20 });
  assert.deepEqual(parseAdapt('My lower back is playing up'), { areas: ['Lower back'] });
  assert.equal(parseAdapt("I've slept terribly").feeling, 'rough');
  assert.equal(parseAdapt("I'm in a hotel gym").place, 'hotel');
  assert.deepEqual(parseAdapt("I'm feeling brilliant and have 45 minutes"), { minutes: 45, feeling: 'great' });
  assert.equal(parseAdapt("I've had three days off").daysOff, 3);
  assert.equal(parseAdapt('I want to cycle instead today').instead, 'cycle-out');
  assert.deepEqual(parseAdapt('My left shoulder and elbow hurt').areas, ['Shoulder', 'Elbow']);
});
