// All data stays on this device in localStorage. Nothing is sent anywhere.
import { DEFAULT_PROGRAMME, EQUIPMENT_PROFILES, MUSCLE_ORDER, EQUIPMENT, BODY_AREAS, LOADS, TOLERANCES } from './data.js';

const KEY = 'ot.state.v1';
const BACKUP = 'ot.backup.';
export const SCHEMA = 1;
const clone = o => JSON.parse(JSON.stringify(o));

export function blank() {
  return {
    schema: SCHEMA,
    profile: { name: '', units: 'kg, cm, km' },
    goal: { name: '', targetDate: '', targetWeight: '', notes: '', priorities: '' },
    equipment: { active: 'home', profiles: clone(EQUIPMENT_PROFILES) },
    programme: { sessions: clone(DEFAULT_PROGRAMME), anchor: null },
    exercises: {},   // per exercise personal settings: tolerance, cues, reference, videoUrl, videoSource, videoChecked
    workouts: [], active: null,
    activities: [], weights: [], notes: [], measurements: [],
    checkins: { weekly: [], monthlySkipped: [], eveningSkipped: null },
    rehab: [], rehabLog: [], priorities: {}, customExercises: [],
    body: [], guidance: [],
    settings: { restCompound: 120, restIsolation: 75, autoRest: true, checkin: true, restSound: true, theme: 'dark',
      prompts: { nextDay: true, weekly: true, monthly: true, lighter: true, evening: true, rehab: true }, increments: { barbell: 2.5, dumbbell: 1, machine: 2.5, cable: 2.5 } },
    audit: [], undo: null
  };
}

const num = (v, d, lo, hi) => { v = +v; return Number.isFinite(v) && v >= lo && v <= hi ? v : d; };
const safeUrl = u => /^https:\/\/[^\s"'<>]+$/i.test(String(u || '')) ? u : '';

// Fills in anything missing from older saves and cleans values that are put straight into the page.
export function migrate(s) {
  const b = blank(), st = s.settings || {};
  const out = { ...b, ...s, checkins: { ...b.checkins, ...(s.checkins || {}) },
    settings: { ...b.settings, ...st, increments: { ...b.settings.increments, ...(st.increments || {}) }, prompts: { ...b.settings.prompts, ...(st.prompts || {}) } } };
  const set = out.settings;
  set.restCompound = num(set.restCompound, 120, 0, 900); set.restIsolation = num(set.restIsolation, 75, 0, 900);
  for (const k of Object.keys(b.settings.increments)) set.increments[k] = num(set.increments[k], b.settings.increments[k], 0.1, 50);
  set.theme = set.theme === 'light' ? 'light' : 'dark';
  set.lengthUnit = set.lengthUnit === 'in' ? 'in' : 'cm';
  for (const k of ['workouts', 'activities', 'weights', 'notes', 'measurements', 'body', 'guidance', 'rehab', 'rehabLog', 'audit', 'customExercises']) if (!Array.isArray(out[k])) out[k] = [];
  out.customExercises = out.customExercises.map(x => cleanCustom(x, x?.id)).filter(Boolean);
  for (const e of Object.values(out.exercises || {})) if (e && 'videoUrl' in e) e.videoUrl = safeUrl(e.videoUrl);
  out.body = out.body.filter(b => b && typeof b === 'object').map(b => ({ ...b, status: STATUS.includes(b.status) ? b.status : 'historical' }));
  out.priorities = cleanPriorities(out.priorities);
  out.measurements = out.measurements.filter(m => m && /^\d{4}-\d{2}-\d{2}$/.test(m.date)).map(m => Object.fromEntries(Object.entries(m).map(([k, v]) => [k, k === 'date' ? v : num(v, null, 0, 400)]).filter(([, v]) => v != null)));
  out.schema = SCHEMA;
  return out;
}
const STATUS = ['active', 'improving', 'historical', 'resolved'], LEVELS = ['very-high', 'high', 'medium-high', 'medium', 'maintain'];
const cleanPriorities = p => Object.fromEntries(Object.entries(p && typeof p === 'object' ? p : {}).filter(([, v]) => LEVELS.includes(v)));
const pick = (v, list) => (Array.isArray(v) ? v : []).filter(x => list.includes(x));
// A user made exercise, cleaned so it is safe to render and use in the rules.
export function cleanCustom(x, id) {
  if (!x || typeof x !== 'object') return null;
  const name = String(x.name || '').replace(/[<>]/g, '').trim().slice(0, 60);
  const primary = pick(x.primary, MUSCLE_ORDER);
  if (!name || !primary.length) return null;
  return { id: /^c-[a-z0-9]+$/.test(id || '') ? id : 'c-' + Math.random().toString(36).slice(2, 10), name, custom: true,
    primary, secondary: pick(x.secondary, MUSCLE_ORDER).filter(m => !primary.includes(m)), needs: pick(x.needs, EQUIPMENT.map(e => e[0])),
    load: LOADS.map(l => l[0]).includes(x.load) ? x.load : 'dumbbell', kind: x.kind === 'compound' ? 'compound' : 'isolation',
    unilateral: !!x.unilateral, areas: pick(x.areas, BODY_AREAS), tempo: 'About 3 seconds down, controlled' };
}

// Pulls the JSON out of whatever was pasted, including ChatGPT's code fences and any text around them.
export function extractJson(text) {
  const t = String(text || ''), fence = t.match(/```(?:json)?\s*([\s\S]*?)```/i), body = fence ? fence[1] : t;
  const a = body.indexOf('{'), b = body.lastIndexOf('}');
  if (a < 0 || b <= a) throw new SyntaxError('No JSON found');
  return JSON.parse(body.slice(a, b + 1));
}

const lc = v => String(v ?? '').trim().toLowerCase();
const findSession = (state, ref) => { const ss = state.programme.sessions; if (/^\d+$/.test(String(ref))) return ss[+ref - 1] ? +ref - 1 : -1; return ss.findIndex(x => x.id === ref || lc(x.name) === lc(ref)); };
const findEx = (list, ref) => list.find(e => e.id === ref || lc(e.name) === lc(ref));
const range2 = v => Array.isArray(v) && v.length === 2 && v.every(n => Number.isInteger(+n) && +n > 0 && +n < 100) ? [Math.min(+v[0], +v[1]), Math.max(+v[0], +v[1])] : (Number.isInteger(+v) && +v > 0 && +v < 100 ? [+v, +v] : null);

// Turns programme changes into readable steps. Anything that cannot be matched is reported and skipped.
function planProgramme(state, ops, list) {
  return (Array.isArray(ops) ? ops : []).map(o => {
    const si = findSession(state, o.session), sess = state.programme.sessions[si];
    if (!sess) return { ok: false, text: `Skipped: no session called "${o.session}"` };
    const sn = `Session ${si + 1}`;
    if (o.op === 'rename') { const name = String(o.name || '').replace(/[<>]/g, '').trim().slice(0, 60); return name ? { ok: true, text: `${sn}: rename to "${name}"`, run: () => { sess.name = name; } } : { ok: false, text: `Skipped: ${sn} rename has no name` }; }
    const e = findEx(list, o.exercise);
    if (!e) return { ok: false, text: `Skipped: no exercise called "${o.exercise}"` };
    const at = sess.items.findIndex(i => i.exId === e.id), sets = range2(o.sets), reps = range2(o.reps);
    if (o.op === 'set') { if (at < 0) return { ok: false, text: `Skipped: ${e.name} is not in ${sn}` }; if (!sets && !reps && o.note == null) return { ok: false, text: `Skipped: no change given for ${e.name}` };
      return { ok: true, text: `${sn}: ${e.name}${sets ? ` to ${sets[0] === sets[1] ? sets[0] : sets.join(' to ')} sets` : ''}${reps ? ` of ${reps[0] === reps[1] ? reps[0] : reps.join(' to ')} reps` : ''}${o.note != null ? ', note updated' : ''}`,
        run: () => { const it = sess.items[sess.items.findIndex(i => i.exId === e.id)]; if (sets) it.sets = sets; if (reps) it.reps = reps; if (o.note != null) it.note = String(o.note).replace(/[<>]/g, '').slice(0, 200); } }; }
    if (o.op === 'add') { if (at >= 0) return { ok: false, text: `Skipped: ${e.name} is already in ${sn}` };
      return { ok: true, text: `${sn}: add ${e.name}, ${(sets || [2, 2]).join(' to ')} sets of ${(reps || [10, 12]).join(' to ')}`, run: () => sess.items.push({ exId: e.id, sets: sets || [2, 2], reps: reps || [10, 12] }) }; }
    if (o.op === 'remove') return at < 0 ? { ok: false, text: `Skipped: ${e.name} is not in ${sn}` } : { ok: true, text: `${sn}: remove ${e.name}`, run: () => { sess.items = sess.items.filter(i => i.exId !== e.id); } };
    if (o.op === 'replace') { const w = findEx(list, o.with); if (at < 0 || !w) return { ok: false, text: `Skipped: cannot replace ${e.name} in ${sn}` };
      return { ok: true, text: `${sn}: replace ${e.name} with ${w.name}`, run: () => { const it = sess.items.find(i => i.exId === e.id); it.exId = w.id; if (sets) it.sets = sets; if (reps) it.reps = reps; } }; }
    return { ok: false, text: `Skipped: unknown change "${o.op}"` };
  });
}
export { safeUrl };

export function load() {
  try { const raw = localStorage.getItem(KEY); if (raw) return migrate(JSON.parse(raw)); } catch (e) { console.error(e); }
  return blank();
}

export function save(state) {
  localStorage.setItem(KEY, JSON.stringify(state));
}

// One automatic snapshot per day, last 7 kept, so a bad change can be rolled back on the device.
export function dailyBackup(state, today) {
  try {
    if (!state.workouts.length && !state.activities.length && !state.body.length) return;
    if (!localStorage.getItem(BACKUP + today)) localStorage.setItem(BACKUP + today, JSON.stringify(state));
    listBackups().slice(7).forEach(d => localStorage.removeItem(BACKUP + d));
  } catch (e) { console.error(e); }
}
export function listBackups() {
  return Object.keys(localStorage).filter(k => k.startsWith(BACKUP)).map(k => k.slice(BACKUP.length)).sort().reverse();
}
export function readBackup(date) {
  return migrate(JSON.parse(localStorage.getItem(BACKUP + date)));
}

export function validate(obj) {
  if (!obj || typeof obj !== 'object') throw new Error('That is not an Ollie\'s Trainer file.');
  if (obj.type === 'ollies-trainer-backup' && obj.state && Array.isArray(obj.state.workouts)) return 'backup';
  if (obj.type === 'ollies-trainer-update') return 'update';
  throw new Error('That is not an Ollie\'s Trainer file.');
}

// Describe what an update would change, without applying it.
export function previewUpdate(state, u, list = []) {
  const lines = [], news = (u.newExercises || []).map(x => cleanCustom(x)).filter(Boolean);
  if (u.profile) lines.push(`Profile: ${Object.keys(u.profile).length} details`);
  if (u.goal) lines.push(`Goal: ${u.goal.name || 'updated'}`);
  if (u.body?.length) lines.push(`My Body: ${u.body.length} record${u.body.length > 1 ? 's' : ''} added`);
  if (u.guidance?.length) lines.push(`Professional guidance: ${u.guidance.length} item${u.guidance.length > 1 ? 's' : ''} added`);
  if (u.exercises) lines.push(`Exercise notes: ${Object.keys(u.exercises).length} exercise${Object.keys(u.exercises).length > 1 ? 's' : ''}`);
  if (u.rehab?.length) lines.push(`Rehab: ${u.rehab.length} exercise${u.rehab.length > 1 ? 's' : ''} added, switched off until you choose them`);
  if (u.priorities) lines.push(`Muscle priorities: ${Object.keys(u.priorities).length} set`);
  if (u.settings) lines.push('Settings updated');
  if (news.length) lines.push(`New exercises: ${news.map(x => x.name).join(', ')}`);
  if ((u.newExercises || []).length > news.length) lines.push(`Skipped: ${(u.newExercises.length - news.length)} new exercise${u.newExercises.length - news.length > 1 ? 's' : ''} without a name or a known muscle`);
  if (u.bodyUpdates?.length) lines.push(...u.bodyUpdates.map(b => { const n = state.body.filter(r => r.area === b.area && (!b.side || r.side === b.side)).length; return n ? `My Body: ${[b.side, b.area].filter(Boolean).join(' ')} marked ${STATUS.includes(b.status) ? b.status : 'historical'}` : `Skipped: no My Body record for ${[b.side, b.area].filter(Boolean).join(' ')}`; }));
  const sup = (u.guidance || []).filter(g => g.supersedes && state.guidance.some(x => lc(x.text).includes(lc(g.supersedes))));
  if (sup.length) lines.push(`Professional guidance: ${sup.length} older item${sup.length > 1 ? 's' : ''} marked superseded`);
  lines.push(...planProgramme(state, u.programme, [...list, ...news]).map(p => p.text));
  return lines;
}

export function applyUpdate(state, u, mkId, today, list = []) {
  const before = clone({ profile: state.profile, goal: state.goal, body: state.body, guidance: state.guidance, exercises: state.exercises, settings: state.settings, rehab: state.rehab, priorities: state.priorities, programme: state.programme, customExercises: state.customExercises });
  const news = (u.newExercises || []).map(x => cleanCustom(x)).filter(Boolean);
  state.customExercises.push(...news);
  for (const g of u.guidance || []) if (g.supersedes) state.guidance.forEach(x => { if (lc(x.text).includes(lc(g.supersedes))) x.status = 'superseded'; });
  for (const b of u.bodyUpdates || []) state.body.forEach(r => { if (r.area === b.area && (!b.side || r.side === b.side)) Object.assign(r, { status: STATUS.includes(b.status) ? b.status : r.status, updated: today, ...(b.notes ? { notes: [r.notes, String(b.notes)].filter(Boolean).join('\n') } : {}) }); });
  planProgramme(state, u.programme, [...list, ...news]).forEach(p => p.ok && p.run());
  if (u.profile) Object.assign(state.profile, u.profile);
  if (u.goal) Object.assign(state.goal, u.goal);
  for (const r of u.body || []) state.body.push({ id: mkId(), date: today, updated: today, status: 'historical', side: 'Not applicable', ...r });
  for (const g of u.guidance || []) { const { supersedes, ...rest } = g; if (rest.text) state.guidance.push({ id: mkId(), date: today, status: 'current', ...rest }); }
  for (const [id, v] of Object.entries(u.exercises || {})) state.exercises[id] = { ...(state.exercises[id] || {}), ...v, ...('videoUrl' in v ? { videoUrl: safeUrl(v.videoUrl) } : {}) };
  for (const r of u.rehab || []) state.rehab.push({ id: mkId(), frequency: 'Daily', ...r, active: r.active === true });
  if (u.priorities) state.priorities = { ...state.priorities, ...cleanPriorities(u.priorities) };
  state.body = state.body.map(b => ({ ...b, status: STATUS.includes(b.status) ? b.status : 'historical' }));
  if (u.settings) Object.assign(state.settings, u.settings);
  state.undo = { at: new Date().toISOString(), label: u.label || 'Imported update', before };
  state.audit.unshift({ at: new Date().toISOString(), what: `Applied: ${u.label || 'imported update'}` });
  state.audit = state.audit.slice(0, 100);
}

export function undoUpdate(state) {
  if (!state.undo) return false;
  Object.assign(state, clone(state.undo.before));
  state.audit.unshift({ at: new Date().toISOString(), what: `Reversed: ${state.undo.label}` });
  state.undo = null;
  return true;
}

export function exportFile(state) {
  return JSON.stringify({ type: 'ollies-trainer-backup', schema: SCHEMA, exportedAt: new Date().toISOString(), state }, null, 1);
}
