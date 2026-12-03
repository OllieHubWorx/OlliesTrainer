// Pure scheduling and progression rules. No DOM, no storage. Covered by tests/logic.test.mjs.

export const TZ = 'Europe/London';

// Lats and upper back are treated as one group when choosing swaps and reset exercises.
export const grp = m => (m === 'Lats' || m === 'Upper back') ? 'Back' : m;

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
// A session counts when it has a completed set, or when it was marked as done without logging the sets.
export const hasWork = w => !!w.quick || (w.items || []).some(i => doneSets(i).length > 0);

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
  if (away !== null && away >= 2) return { type: 'session', sessionIndex: idx, offerReset: true, away, reason: 'Next in your rolling cycle.' };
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
    const group = grp(e.primary[0]);
    if (seen.has(group)) continue;
    const last = lastPerformance(state, id), ref = state.exercises[id]?.reference;
    const familiar = last || e.load === 'bodyweight' || ref != null || state.exercises[id]?.tolerance === 'Established and comfortable';
    if (!familiar) continue; // familiar exercises first
    seen.add(group);
    const w = last ? Math.max(...last.sets.map(s => s.w || 0)) : (ref || 0);
    const inc = settings.increments[e.load] || 2.5;
    const light = w ? Math.max(inc, roundTo(w * 0.55, inc)) : null;
    const reps = last ? Math.max(...last.sets.map(s => s.reps || 0)) : 12;
    items.push({ exId: id, target: { sets: [1, 2], reps: [reps, reps] }, note: '', why: light ? 'About 55% of your usual weight.' : 'Light and easy.', skipped: false, discomfort: null,
      sets: [{ w: light, reps, done: false }, { w: light, reps, done: false }] });
  }
  // Too little history: fill with the remaining basic movements, unloaded until the user picks an easy weight.
  for (const id of order) {
    if (items.length >= 4) break;
    const e = exIndex[id]; if (!e || paused(id) || state.exercises[id]?.tolerance === 'Currently testing' || seen.has(grp(e.primary[0]))) continue;
    seen.add(grp(e.primary[0]));
    items.push({ exId: id, target: { sets: [1, 2], reps: [12, 12] }, note: '', why: 'No history yet. Pick a weight you know is easy.', skipped: false, discomfort: null, sets: [{ w: null, reps: 12, done: false }, { w: null, reps: 12, done: false }] });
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
  const areas = o.areas || [], changes = [];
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

/* ---------- Progress and analytics. Only real logged data is used. ---------- */

const inWindow = (d, today, days) => d <= today && diffDays(d, today) < days;
const avg = a => a.length ? a.reduce((x, y) => x + y, 0) / a.length : null;
const r1 = v => Math.round(v * 10) / 10;
const paused = (state, id) => ['Temporarily paused', 'Avoid for now'].includes(state.exercises[id]?.tolerance);
const working = w => hasWork(w) && w.kind !== 'reset';

// Completed sets per muscle: a primary muscle counts 1 per set, a secondary muscle counts half.
export function muscleVolume(state, exIndex, today, days) {
  const out = {};
  for (const w of state.workouts.filter(x => hasWork(x) && inWindow(x.date, today, days))) {
    for (const it of w.items) {
      const e = exIndex[it.exId], n = doneSets(it).length; if (!e || !n) continue;
      e.primary.forEach(m => { out[m] = (out[m] || 0) + n; });
      e.secondary.forEach(m => { out[m] = (out[m] || 0) + n / 2; });
    }
  }
  return out;
}

export const coverage = perWeek => perWeek < 4 ? 'Low' : perWeek < 10 ? 'Moderate' : 'Good';
const PRIORITY_RANK = { 'very-high': 5, 'high': 4, 'medium-high': 3, 'medium': 2, 'maintain': 1 };

// Coverage per muscle over a rolling window, scaled to a week. Short histories use the real span.
export function balance(state, exIndex, muscles, today, days, priorities = {}) {
  const dates = state.workouts.filter(hasWork).map(w => w.date).sort();
  if (!dates.length) return { rows: [], span: 0 };
  const span = Math.max(7, Math.min(days, diffDays(dates[0], today) + 1));
  const vol = muscleVolume(state, exIndex, today, span);
  const rows = muscles.map(m => {
    const perWeek = r1((vol[m] || 0) * 7 / span);
    const trainers = Object.values(exIndex).filter(e => e.primary.includes(m));
    const usable = trainers.filter(e => !paused(state, e.id));
    return { muscle: m, perWeek, level: coverage(perWeek), priority: priorities[m] || '', limited: trainers.length > 0 && !usable.length, trainers: usable.map(e => e.id) };
  });
  rows.forEach(r => { r.flag = (PRIORITY_RANK[r.priority] || 0) >= 4 && r.level === 'Low' && !r.limited; });
  return { rows, span };
}

// Best performances. A best is a heavier top weight than ever before, or more reps at a weight than ever before.
export function personalBests(state, exIndex) {
  const events = [], seen = {};
  const ws = state.workouts.filter(w => working(w) && !w.deload).sort((a, b) => (a.finishedAt || '').localeCompare(b.finishedAt || ''));
  for (const w of ws) for (const it of w.items) {
    const sets = doneSets(it); if (!sets.length || !exIndex[it.exId]) continue;
    const h = seen[it.exId];
    const top = Math.max(...sets.map(s => s.w || 0)), repsAtTop = Math.max(...sets.filter(s => (s.w || 0) === top).map(s => s.reps || 0));
    if (h) {
      if (top > h.top) events.push({ date: w.date, exId: it.exId, type: 'weight', w: top, reps: repsAtTop });
      else if (repsAtTop > (h.reps[top] || 0) && top === h.top) events.push({ date: w.date, exId: it.exId, type: 'reps', w: top, reps: repsAtTop });
    }
    const next = h || { top: 0, reps: {} };
    next.top = Math.max(next.top, top);
    for (const s of sets) next.reps[s.w || 0] = Math.max(next.reps[s.w || 0] || 0, s.reps || 0);
    seen[it.exId] = next;
  }
  return events;
}

// One point per session: top weight, most reps at that weight, and an estimate used only for the trend line.
export function trend(state, exId) {
  return state.workouts.filter(w => working(w) && w.items.some(i => i.exId === exId && doneSets(i).length))
    .sort((a, b) => (a.finishedAt || '').localeCompare(b.finishedAt || ''))
    .map(w => { const sets = doneSets(w.items.find(i => i.exId === exId)); const top = Math.max(...sets.map(s => s.w || 0));
      return { date: w.date, w: top, reps: Math.max(...sets.filter(s => (s.w || 0) === top).map(s => s.reps || 0)), total: sets.reduce((n, s) => n + (s.reps || 0), 0), sets: sets.length }; });
}

const weekAvg = (weights, today, from, to) => { const v = weights.filter(x => x.date <= addDays(today, -from) && x.date > addDays(today, -to)).map(x => x.kg); return v.length >= 2 ? avg(v) : null; };
const firstNum = t => { const m = String(t || '').match(/\d+(\.\d+)?/); return m ? +m[0] : null; };

// The weekly review. Returns null when there is not enough real data in the last 7 days.
export function weeklyReview(state, exIndex, muscles, today, priorities = {}) {
  const lifts = state.workouts.filter(w => hasWork(w) && inWindow(w.date, today, 7));
  const acts = state.activities.filter(a => inWindow(a.date, today, 7));
  if (!lifts.length && acts.length < 2) return null;
  const liftDays = new Set(lifts.map(w => w.date)).size;
  const prevDays = new Set(state.workouts.filter(w => hasWork(w) && w.date <= addDays(today, -7) && w.date > addDays(today, -14)).map(w => w.date)).size;
  const minutes = acts.filter(a => a.type !== 'rest').reduce((n, a) => n + (+a.duration || 0), 0);
  const rests = acts.filter(a => a.type === 'rest').length;
  const pbs = personalBests(state, exIndex).filter(p => inWindow(p.date, today, 7));
  const flares = lifts.filter(w => w.followUp?.status === 'flare');
  const pre = lifts.filter(w => w.checkin?.mental && w.post?.mental);
  const wNow = weekAvg(state.weights, today, 0, 7), wPrev = weekAvg(state.weights, today, 7, 14);
  const bal = balance(state, exIndex, muscles, today, 14, priorities);
  const gap = bal.rows.filter(r => r.flag).sort((a, b) => (PRIORITY_RANK[b.priority] || 0) - (PRIORITY_RANK[a.priority] || 0) || a.perWeek - b.perWeek)[0];

  const obs = [];
  if (pbs.length) { const names = [...new Set(pbs.map(p => exIndex[p.exId].name))]; obs.push(`New best on ${names.slice(0, 2).join(' and ')}${names.length > 2 ? ` and ${names.length - 2} more` : ''}.`); }
  if (wNow != null && wPrev != null) { const d = r1(wNow - wPrev); obs.push(`Average weight ${r1(wNow)} kg, ${d === 0 ? 'level with' : `${d > 0 ? 'up' : 'down'} ${Math.abs(d)} kg on`} the week before.`); }
  if (flares.length) obs.push(`Symptoms flared the day after ${flares.length} session${flares.length > 1 ? 's' : ''}.`);
  if (gap && obs.length < 3) obs.push(`${gap.muscle} is a ${gap.priority.replace('-', ' ')} priority but ${gap.perWeek ? `got about ${gap.perWeek} sets a week` : 'got no direct or helper sets'} recently.`);
  if (pre.length >= 2 && obs.length < 3) obs.push(`Mind score averaged ${r1(avg(pre.map(w => +w.checkin.mental)))} before training and ${r1(avg(pre.map(w => +w.post.mental)))} after.`);

  const target = firstNum(state.goal?.targetWeight);
  let action = 'Keep doing what you are doing.';
  if (flares.length >= 2) action = 'Review the exercises linked to those flares before progressing them.';
  else if (target && wNow != null && wPrev != null && wNow < target && wNow - wPrev <= 0.1) action = 'Weight is flat or down. A small surplus of around 200 to 300 kcal a day is the usual next step.';
  else if (gap) action = `${gap.muscle} got the least work of your top priorities. ${gap.trainers.length ? `In your library, ${gap.trainers.map(id => exIndex[id].name).join(' or ')} trains it most directly.` : ''}`.trim();
  else if (!liftDays) action = 'No lifting this week. A reset session is an easy way back in.';
  return { liftDays, prevDays, minutes, rests, pbs, flares: flares.length, observations: obs.slice(0, 3), action, weight: wNow != null ? r1(wNow) : null };
}

// Patterns that need several sessions of evidence. Each one says how many sessions it is based on.
export function insights(state, exIndex) {
  const ws = state.workouts.filter(working).sort((a, b) => (a.finishedAt || '').localeCompare(b.finishedAt || ''));
  const out = [], need = 3, pct = v => `${Math.round(v * 100)}%`;
  const both = ws.filter(w => w.checkin?.mental && w.post?.mental);
  if (both.length >= need) out.push({ title: 'Mind before and after', text: `Your mind score averaged ${r1(avg(both.map(w => +w.checkin.mental)))} before training and ${r1(avg(both.map(w => +w.post.mental)))} after.`, n: both.length });
  const progressed = w => { let ok = 0, n = 0; for (const it of w.items) { const sets = doneSets(it); if (!sets.length) continue; const prev = lastPerformance(state, it.exId, w.finishedAt); if (!prev || prev.kind === 'reset') continue; n++;
    const tw = Math.max(...sets.map(s => s.w || 0)), pw = Math.max(...prev.sets.map(s => s.w || 0)), tr = sets.reduce((a, s) => a + (s.reps || 0), 0), pr = prev.sets.reduce((a, s) => a + (s.reps || 0), 0);
    if (tw > pw || (tw === pw && tr >= pr)) ok++; } return n ? ok / n : null; };
  const poor = ws.filter(w => w.checkin?.sleep === 'Poor').map(progressed).filter(v => v != null), good = ws.filter(w => ['OK', 'Good'].includes(w.checkin?.sleep)).map(progressed).filter(v => v != null);
  if (poor.length >= need && good.length >= need) out.push({ title: 'Sleep and performance', text: `After poor sleep you matched or beat last time on ${pct(avg(poor))} of exercises, against ${pct(avg(good))} after OK or good sleep.`, n: poor.length + good.length });
  const fb = ws.filter(w => w.post?.difficulty && w.followUp && w.followUp.status !== 'skipped');
  const hard = fb.filter(w => +w.post.difficulty >= 8), easy = fb.filter(w => +w.post.difficulty <= 7), rate = a => a.filter(w => w.followUp.status === 'flare').length / a.length;
  if (hard.length >= need && easy.length >= need) out.push({ title: 'Effort and the day after', text: `Symptoms flared after ${pct(rate(hard))} of sessions you rated 8 or harder, and ${pct(rate(easy))} of easier ones.`, n: fb.length });
  const counts = {};
  for (const w of ws) for (const it of w.items) if (it.discomfort && doneSets(it).length + (it.skipped ? 1 : 0)) counts[it.exId] = (counts[it.exId] || 0) + 1;
  const flagged = Object.entries(counts).filter(([, n]) => n >= 2).sort((a, b) => b[1] - a[1]);
  if (flagged.length) out.push({ title: 'Exercises and discomfort', text: flagged.slice(0, 3).map(([id, n]) => `${exIndex[id]?.name || id}: discomfort noted in ${n} sessions`).join('. ') + '.', n: flagged.reduce((a, [, n]) => a + n, 0) });
  return out;
}

// Prompts. Each is optional and only appears when the app is open.
export function weeklyDue(state, today) {
  if (!state.workouts.some(hasWork) && state.activities.length < 3) return false;
  const last = [...(state.checkins?.weekly || [])].map(c => c.date).sort().pop();
  return !last || diffDays(last, today) >= 7;
}
export function monthlyDue(state, today) {
  const first = state.workouts.filter(hasWork).map(w => w.date).sort()[0];
  if (!first) return false;
  const last = [...(state.measurements || []).map(m => m.date), ...(state.checkins?.monthlySkipped || [])].sort().pop();
  return !last || diffDays(last, today) >= 28;
}
export function eveningPrompt(state, today, hour) {
  if (hour < 18 || state.checkins?.eveningSkipped === today) return false;
  return !state.workouts.some(w => w.date === today && hasWork(w)) && !state.activities.some(a => a.date === today);
}

// Rehab items done today and this week.
export function rehabStatus(state, today) {
  return (state.rehab || []).filter(r => r.active).map(r => ({ ...r, today: (state.rehabLog || []).some(l => l.id === r.id && l.date === today),
    week: (state.rehabLog || []).filter(l => l.id === r.id && inWindow(l.date, today, 7)).length }));
}

// Mark a programme session as done without logging sets, and move the rolling cycle on from it.
export function markDone(state, sessionIndex, date, nowIso = new Date().toISOString()) {
  const sess = state.programme.sessions[sessionIndex], n = state.programme.sessions.length;
  const w = { id: uid(), kind: 'programme', quick: true, sessionId: sess.id, name: sess.name, date, startedAt: nowIso, finishedAt: nowIso, items: [], prevAnchor: state.programme.anchor };
  state.workouts.push(w);
  state.programme.anchor = { index: (sessionIndex + 1) % n, at: nowIso };
  return w;
}

// Move a session within the rolling cycle, keeping the confirmed position on the same session.
export function moveSession(state, i, dir) {
  const ss = state.programme.sessions, j = i + dir;
  if (j < 0 || j >= ss.length) return false;
  const nextId = (() => { const k = nextSessionIndex(state); return k == null ? null : ss[k].id; })();
  [ss[i], ss[j]] = [ss[j], ss[i]];
  if (nextId) state.programme.anchor = { index: ss.findIndex(s => s.id === nextId), at: new Date().toISOString() };
  return true;
}

// Body fat estimate from callipers, using the Jackson and Pollock formulas for men and the Siri equation.
// Only when every site the formula needs was measured on the same day. Always shown as an estimate.
export function bodyFatEstimate(m, age) {
  if (!m || !(age > 0)) return null;
  const sf = k => +m['sf_' + k];
  const seven = ['chest', 'abdomen', 'thigh', 'subscapular', 'triceps', 'suprailiac', 'midaxillary'], three = ['chest', 'abdomen', 'thigh'];
  let bd, method;
  if (seven.every(k => sf(k) > 0)) { const S = seven.reduce((n, k) => n + sf(k), 0); bd = 1.112 - 0.00043499 * S + 0.00000055 * S * S - 0.00028826 * age; method = '7 site'; }
  else if (three.every(k => sf(k) > 0)) { const S = three.reduce((n, k) => n + sf(k), 0); bd = 1.10938 - 0.0008267 * S + 0.0000016 * S * S - 0.0002574 * age; method = '3 site'; }
  else return null;
  return { pct: Math.round((495 / bd - 450) * 10) / 10, method };
}
