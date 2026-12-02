// Pure scheduling and progression rules. No DOM, no storage. Covered by tests/logic.test.mjs.

export const TZ = 'Europe/London';

export function localDate(d = new Date(), tz = TZ) {
  return new Intl.DateTimeFormat('en-CA', { timeZone: tz, year: 'numeric', month: '2-digit', day: '2-digit' }).format(d);
}
export function addDays(iso, n) {
  const [y, m, d] = iso.split('-').map(Number);
  return new Date(Date.UTC(y, m - 1, d + n)).toISOString().slice(0, 10);
}
export function diffDays(a, b) {
  const t = s => { const [y, m, d] = s.split('-').map(Number); return Date.UTC(y, m - 1, d); };
  return Math.round((t(b) - t(a)) / 86400000);
}

const doneSets = item => (item.sets || []).filter(s => s.done);
export const hasWork = w => (w.items || []).some(i => doneSets(i).length > 0);

export function liftDates(state) {
  return new Set(state.workouts.filter(hasWork).map(w => w.date));
}
// Consecutive lifting days ending today, or ending yesterday if nothing is logged today.
export function consecutiveLiftDays(state, today) {
  const dates = liftDates(state);
  let day = dates.has(today) ? today : addDays(today, -1), n = 0;
  while (dates.has(day)) { n++; day = addDays(day, -1); }
  return n;
}
export function daysSinceLastLift(state, today) {
  const dates = [...liftDates(state)].filter(d => d <= today).sort();
  return dates.length ? diffDays(dates[dates.length - 1], today) : null;
}

// Next rolling session comes from history. Reset and custom sessions never move it.
export function nextSessionIndex(state) {
  const n = state.programme.sessions.length;
  if (!n) return null;
  const last = [...state.workouts].filter(w => w.kind === 'programme' && hasWork(w))
    .sort((a, b) => (a.finishedAt || '').localeCompare(b.finishedAt || '')).pop();
  const anchor = state.programme.anchor; // set when the user confirms or changes position
  if (last && (!anchor || (last.finishedAt || '') > anchor.at)) {
    const i = state.programme.sessions.findIndex(s => s.id === last.sessionId);
    return i < 0 ? 0 : (i + 1) % n;
  }
  return anchor ? Math.min(anchor.index, n - 1) : null;
}

export function recommend(state, today) {
  if (state.active) return { type: 'resume', reason: 'You have a workout in progress.' };
  const idx = nextSessionIndex(state);
  if (idx === null) return { type: 'confirm', reason: 'Confirm where you are in the rolling programme to get started.' };
  const dates = liftDates(state);
  if (dates.has(today)) return { type: 'done', sessionIndex: idx, reason: 'You have already trained today. Rest up.' };
  const streak = consecutiveLiftDays(state, today);
  if (streak >= 5) return { type: 'recovery', sessionIndex: idx, reason: `You have lifted ${streak} days in a row, so a recovery day makes sense.` };
  const away = daysSinceLastLift(state, today);
  if (away !== null && away >= 5) return { type: 'comeback', sessionIndex: idx, reason: `It has been ${away} days since you last lifted, so ease back in.` };
  if (away !== null && away >= 3) return { type: 'session', sessionIndex: idx, offerReset: true, reason: `Next in your rolling cycle. ${away} days off, so a reset is there if you want it.` };
  return { type: 'session', sessionIndex: idx, reason: away === null ? 'First session in your rolling cycle.' : 'Next in your rolling cycle.' };
}

export function sessionStats(session, exIndex, settings) {
  let lo = 0, hi = 0, secs = 0;
  for (const i of session.items) {
    lo += i.sets[0]; hi += i.sets[1];
    const rest = exIndex[i.exId]?.kind === 'compound' ? settings.restCompound : settings.restIsolation;
    secs += 120 + i.sets[1] * (45 + rest); // warm up allowance plus work and rest per set
  }
  return { exercises: session.items.length, setsLow: lo, setsHigh: hi, minutes: Math.round(secs / 60 / 5) * 5 || 5 };
}

export function lastPerformance(state, exId, before) {
  const ws = state.workouts.filter(w => !before || (w.finishedAt || '') < before)
    .sort((a, b) => (b.finishedAt || '').localeCompare(a.finishedAt || ''));
  for (const w of ws) {
    const item = (w.items || []).find(i => i.exId === exId && doneSets(i).length);
    if (item) return { date: w.date, kind: w.kind, sets: doneSets(item), discomfort: item.discomfort || null };
  }
  return null;
}

export const roundTo = (v, inc) => Math.round(v / inc) * inc;

// Epley estimate, used only to scale a repetition target when the load changes.
// It is an estimate, never a measured maximum.
export function repsForWeight(prevW, prevReps, newW) {
  if (!(prevW > 0) || !(newW > 0) || !(prevReps > 0)) return prevReps;
  const est = prevW * (1 + prevReps / 30);
  return Math.max(1, Math.floor(30 * (est / newW - 1) + 1e-9));
}

export function suggest(state, exercise, plan, settings) {
  const [low, high] = plan.reps;
  const last = lastPerformance(state, exercise.id);
  const reset = l => l && l.kind === 'reset';
  if (!last || reset(last)) {
    const ref = state.exercises[exercise.id]?.reference;
    return { weight: ref ?? null, reps: low, why: ref != null ? 'Starting from your reference weight.' : 'No history yet. Start light and find a comfortable weight.' };
  }
  const w = Math.max(...last.sets.map(s => s.w || 0));
  const minReps = Math.min(...last.sets.map(s => s.reps || 0));
  const tol = state.exercises[exercise.id]?.tolerance;
  if (last.discomfort) return { weight: w || null, reps: Math.min(minReps || low, high), why: 'Discomfort was reported last time, so hold here.' };
  if (tol === 'Currently testing' || tol === 'Modified') return { weight: w || null, reps: Math.min(Math.max(minReps, low), high), why: 'Still testing tolerance, so repeat last time.' };
  if (minReps >= high) {
    if (exercise.load === 'bodyweight' || !w) return { weight: w || null, reps: high, why: 'Top of the range reached. Hold and keep it controlled.' };
    const inc = settings.increments[exercise.load] || 2.5;
    const nw = roundTo(w + inc, inc);
    const r = Math.min(high, Math.max(low, repsForWeight(w, minReps, nw)));
    return { weight: nw, reps: r, why: 'Top of the range on every set, so take the smallest step up.' };
  }
  return { weight: w || null, reps: Math.min(high, Math.max(low, minReps + 1)), why: 'Add a rep before adding weight.' };
}

export function buildWorkout(state, session, exIndex, settings, kind = 'programme') {
  return {
    id: uid(), kind, sessionId: session.id, name: session.name, startedAt: new Date().toISOString(), cursor: 0,
    items: session.items.filter(i => exIndex[i.exId]).map(i => {
      const s = suggest(state, exIndex[i.exId], i, settings);
      return { exId: i.exId, target: { sets: i.sets, reps: i.reps }, note: i.note || '', why: s.why, skipped: false, discomfort: null,
        sets: Array.from({ length: i.sets[0] }, () => ({ w: s.weight, reps: s.reps, done: false })) };
    })
  };
}

// Light full body session from familiar movements. Never advances the rolling cycle.
export function buildReset(state, order, exIndex, settings) {
  const items = [], seen = new Set();
  const paused = id => ['Temporarily paused', 'Avoid for now'].includes(state.exercises[id]?.tolerance);
  for (const id of order) {
    const e = exIndex[id]; if (!e || paused(id)) continue;
    const group = e.primary[0] === 'Lats' ? 'Back' : e.primary[0];
    if (seen.has(group)) continue;
    const last = lastPerformance(state, id);
    if (!last && e.load !== 'bodyweight') continue; // familiar exercises only
    seen.add(group);
    const w = last ? Math.max(...last.sets.map(s => s.w || 0)) : 0;
    const inc = settings.increments[e.load] || 2.5;
    const light = w ? Math.max(inc, roundTo(w * 0.55, inc)) : null;
    const reps = last ? Math.max(...last.sets.map(s => s.reps || 0)) : 12;
    items.push({ exId: id, target: { sets: [1, 2], reps: [reps, reps] }, note: '', why: light ? 'About 55% of your usual weight.' : 'Light and easy.', skipped: false, discomfort: null,
      sets: [{ w: light, reps, done: false }, { w: light, reps, done: false }] });
  }
  return { id: uid(), kind: 'reset', sessionId: 'reset', name: 'Reset session', startedAt: new Date().toISOString(), cursor: 0, items };
}

export function uid() {
  return Date.now().toString(36) + Math.random().toString(36).slice(2, 8);
}

export function monthGrid(year, month) { // month 1 to 12, weeks start on Monday
  const first = new Date(Date.UTC(year, month - 1, 1));
  const lead = (first.getUTCDay() + 6) % 7;
  const days = new Date(Date.UTC(year, month, 0)).getUTCDate();
  const cells = Array(lead).fill(null);
  for (let d = 1; d <= days; d++) cells.push(`${year}-${String(month).padStart(2, '0')}-${String(d).padStart(2, '0')}`);
  while (cells.length % 7) cells.push(null);
  return cells;
}
