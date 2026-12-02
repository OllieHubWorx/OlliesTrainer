// All data stays on this device in localStorage. Nothing is sent anywhere.
import { DEFAULT_PROGRAMME, EQUIPMENT_PROFILES } from './data.js';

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
    rehab: [], rehabLog: [], priorities: {},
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
  for (const k of ['workouts', 'activities', 'weights', 'notes', 'measurements', 'body', 'guidance', 'rehab', 'rehabLog', 'audit']) if (!Array.isArray(out[k])) out[k] = [];
  for (const e of Object.values(out.exercises || {})) if (e && 'videoUrl' in e) e.videoUrl = safeUrl(e.videoUrl);
  out.body = out.body.filter(b => b && typeof b === 'object').map(b => ({ ...b, status: STATUS.includes(b.status) ? b.status : 'historical' }));
  out.priorities = cleanPriorities(out.priorities);
  out.measurements = out.measurements.filter(m => m && /^\d{4}-\d{2}-\d{2}$/.test(m.date)).map(m => Object.fromEntries(Object.entries(m).map(([k, v]) => [k, k === 'date' ? v : num(v, null, 0, 400)]).filter(([, v]) => v != null)));
  out.schema = SCHEMA;
  return out;
}
const STATUS = ['active', 'improving', 'historical', 'resolved'], LEVELS = ['very-high', 'high', 'medium-high', 'medium', 'maintain'];
const cleanPriorities = p => Object.fromEntries(Object.entries(p && typeof p === 'object' ? p : {}).filter(([, v]) => LEVELS.includes(v)));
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
export function previewUpdate(state, u) {
  const lines = [];
  if (u.profile) lines.push(`Profile: ${Object.keys(u.profile).length} details`);
  if (u.goal) lines.push(`Goal: ${u.goal.name || 'updated'}`);
  if (u.body?.length) lines.push(`My Body: ${u.body.length} record${u.body.length > 1 ? 's' : ''} added`);
  if (u.guidance?.length) lines.push(`Professional guidance: ${u.guidance.length} item${u.guidance.length > 1 ? 's' : ''} added`);
  if (u.exercises) lines.push(`Exercise notes: ${Object.keys(u.exercises).length} exercise${Object.keys(u.exercises).length > 1 ? 's' : ''}`);
  if (u.rehab?.length) lines.push(`Rehab: ${u.rehab.length} exercise${u.rehab.length > 1 ? 's' : ''} added, switched off until you choose them`);
  if (u.priorities) lines.push(`Muscle priorities: ${Object.keys(u.priorities).length} set`);
  if (u.settings) lines.push('Settings updated');
  return lines;
}

export function applyUpdate(state, u, mkId, today) {
  const before = clone({ profile: state.profile, goal: state.goal, body: state.body, guidance: state.guidance, exercises: state.exercises, settings: state.settings, rehab: state.rehab, priorities: state.priorities });
  if (u.profile) Object.assign(state.profile, u.profile);
  if (u.goal) Object.assign(state.goal, u.goal);
  for (const r of u.body || []) state.body.push({ id: mkId(), date: today, updated: today, status: 'historical', side: 'Not applicable', ...r });
  for (const g of u.guidance || []) state.guidance.push({ id: mkId(), date: today, status: 'current', ...g });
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
