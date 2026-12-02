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

// Warm up allowance plus work and rest for every set at the top of the set range.
export function estSeconds(items, exIndex, settings) {
  return items.reduce((n, i) => n + 90 + i.sets[1] * (45 + (exIndex[i.exId]?.kind === 'compound' ? settings.restCompound : settings.restIsolation)), 0);
}

export function sessionStats(session, exIndex, settings) {
  let lo = 0, hi = 0;
  for (const i of session.items) { lo += i.sets[0]; hi += i.sets[1]; }
  return { exercises: session.items.length, setsLow: lo, setsHigh: hi, minutes: Math.round(estSeconds(session.items, exIndex, settings) / 60 / 5) * 5 || 5 };
}

export function lastPerformance(state, exId, before) {
  const ws = state.workouts.filter(w => !before || (w.finishedAt || '') < before)
    .sort((a, b) => (b.finishedAt || '').localeCompare(a.finishedAt || ''));
  for (const w of ws) {
    const item = (w.items || []).find(i => i.exId === exId && doneSets(i).length);
    if (item) return { date: w.date, kind: w.kind, finishedAt: w.finishedAt, sets: doneSets(item), discomfort: item.discomfort || null, followUp: w.followUp || null };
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

// A flare reported the day after only holds exercises that load the same area. It is a possible link, not a diagnosis.
export function flareApplies(followUp, exercise) {
  return !!followUp && followUp.status === 'flare' && (!followUp.area || followUp.area === 'Other' || (exercise.areas || []).includes(followUp.area));
}

export function suggest(state, exercise, plan, settings, opts = {}) {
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
  if (opts.deload && w) { const inc = settings.increments[exercise.load] || 2.5; return { weight: Math.max(inc, roundTo(w * 0.85, inc)), reps: Math.min(Math.max(minReps, low), high), why: 'Lighter week: about 85% of your usual weight.' }; }
  if (flareApplies(last.followUp, exercise)) return { weight: w || null, reps: Math.min(Math.max(minReps, low), high), why: 'Symptoms flared the day after last time, so hold here.' };
  if (last.discomfort) return { weight: w || null, reps: Math.min(minReps || low, high), why: 'Discomfort was reported last time, so hold here.' };
  if (tol === 'Currently testing' || tol === 'Modified') return { weight: w || null, reps: Math.min(Math.max(minReps, low), high), why: 'Still testing tolerance, so repeat last time.' };
  if (opts.hold) return { weight: w || null, reps: Math.min(Math.max(minReps, low), high), why: 'Holding steady today, based on how you feel.' };
  if (minReps >= high) {
    if (exercise.load === 'bodyweight' || !w) return { weight: w || null, reps: high, why: 'Top of the range reached. Hold and keep it controlled.' };
    const inc = settings.increments[exercise.load] || 2.5;
    const nw = roundTo(w + inc, inc);
    const r = Math.min(high, Math.max(low, repsForWeight(w, minReps, nw)));
    return { weight: nw, reps: r, why: 'Top of the range on every set, so take the smallest step up.' };
  }
  return { weight: w || null, reps: Math.min(high, Math.max(low, minReps + 1)), why: 'Add a rep before adding weight.' };
}

export function buildWorkout(state, session, exIndex, settings, kind = 'programme', opts = {}) {
  return {
    id: uid(), kind, sessionId: session.id, name: session.name, startedAt: new Date().toISOString(), cursor: 0,
    items: session.items.filter(i => exIndex[i.exId]).map(i => {
      const s = suggest(state, exIndex[i.exId], i, settings, opts);
      return { exId: i.exId, target: { sets: i.sets, reps: i.reps }, note: i.note || '', why: s.why, skipped: false, discomfort: null, ...(i.caution ? { caution: i.caution } : {}),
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

// Next day check in: the most recent finished workout from the last 2 days that has no feedback yet.
export function pendingFollowUp(state, today) {
  const w = state.workouts.filter(x => hasWork(x) && x.date < today && diffDays(x.date, today) <= 2).sort((a, b) => (a.finishedAt || '').localeCompare(b.finishedAt || '')).pop();
  return w && !w.followUp ? w : null;
}

// Signs that a lighter week may help. Uses only logged data and never invents a recovery score.
export function fatigueSignal(state, today, exIndex) {
  const recent = state.workouts.filter(w => hasWork(w) && diffDays(w.date, today) <= 14 && w.date <= today);
  if (recent.some(w => w.deload && diffDays(w.date, today) <= 7)) return null;
  const flares = recent.filter(w => w.followUp?.status === 'flare').length;
  if (flares >= 2) return { reason: `Symptoms flared after ${flares} of your sessions in the last 2 weeks.` };
  let dips = 0;
  for (const id of Object.keys(exIndex)) {
    const a = lastPerformance(state, id); if (!a || a.kind === 'reset' || diffDays(a.date, today) > 14) continue;
    const b = lastPerformance(state, id, a.finishedAt); if (!b || b.kind === 'reset') continue;
    const top = p => Math.max(...p.sets.map(s => s.w || 0)), total = p => p.sets.reduce((n, s) => n + (s.reps || 0), 0);
    if (top(a) <= top(b) && a.sets.length >= b.sets.length && total(a) <= total(b) - 2) dips++;
  }
  return dips >= 2 ? { reason: `Reps dropped on ${dips} exercises compared with the time before.` } : null;
}

// Train Around Me: adapt one session for today only. Returns a new session and a plain list of what changed.
export function adaptSession(state, session, exList, settings, o = {}) {
  const exIndex = Object.fromEntries(exList.map(e => [e.id, e]));
  const grp = m => m === 'Lats' ? 'Back' : m, areas = o.areas || [], changes = [];
  const hits = e => (e.areas || []).filter(a => areas.includes(a));
  const paused = id => ['Temporarily paused', 'Avoid for now'].includes(state.exercises[id]?.tolerance);
  const has = e => !o.equipment || e.needs.every(n => o.equipment.includes(n));
  let items = session.items.filter(i => exIndex[i.exId]).map(i => ({ ...i, sets: [...i.sets], reps: [...i.reps] }));
  // Sore areas are a warning, not a removal. The user decides per exercise: keep, go lighter or leave out.
  items.forEach(i => { const h = hits(exIndex[i.exId]); if (h.length) i.caution = h[0]; });
  items = items.flatMap(i => {
    const e = exIndex[i.exId]; if (has(e)) return [i];
    const alt = exList.find(x => x.id !== e.id && has(x) && !paused(x.id) && !hits(x).length && grp(x.primary[0]) === grp(e.primary[0]) && !items.some(j => j.exId === x.id));
    if (alt) { changes.push(`Swapped ${e.name} for ${alt.name}`); const n = { ...i, exId: alt.id, swappedFrom: e.id }; delete n.caution; return [n]; }
    changes.push(`Left out ${e.name}, no equipment for it here`); return [];
  });
  if (o.feeling === 'rough') { items.forEach(i => { i.sets = [i.sets[0], i.sets[0]]; }); changes.push('Fewer sets and no weight increases today'); }
  if (o.feeling === 'great') items.forEach(i => { i.sets = [i.sets[1], i.sets[1]]; });
  if (o.minutes) {
    const over = () => estSeconds(items, exIndex, settings) > o.minutes * 60;
    if (over() && items.some(i => i.sets[1] > i.sets[0])) { items.forEach(i => { i.sets = [i.sets[0], i.sets[0]]; }); }
    if (over() && items.some(i => i.sets[1] > 2)) { items.forEach(i => { const n = Math.min(i.sets[1], 2); i.sets = [n, n]; }); changes.push('Trimmed to 2 sets per exercise'); }
    while (over() && items.length > 1) {
      let k = -1; for (let j = items.length - 1; j > 0; j--) if (items[j].caution) { k = j; break; } // flagged work goes first
      if (k < 0) for (let j = items.length - 1; j >= 0; j--) if (exIndex[items[j].exId].kind === 'isolation') { k = j; break; }
      if (k < 0) k = items.length - 1;
      changes.push(`Left out ${exIndex[items[k].exId].name} to fit ${o.minutes} minutes`); items.splice(k, 1);
    }
  }
  return { session: { ...session, items }, changes, minutes: Math.round(estSeconds(items, exIndex, settings) / 60), hold: o.feeling === 'rough' };
}

// "Go lighter" on a flagged exercise: about 80% on every set not yet done.
export function lighten(item, inc) {
  item.sets.forEach(x => { if (!x.done && x.w > 0) x.w = Math.max(inc, roundTo(x.w * 0.8, inc)); });
  item.lightened = true;
  return item;
}
