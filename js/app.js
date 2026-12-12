import * as L from './logic.js';
import * as Store from './store.js';
import { parse, parseAdapt } from './voice.js';
import { EXERCISES, EQUIPMENT, RESET_ORDER, ACTIVITY_TYPES, BODY_AREAS, SIDES, STATUSES, TOLERANCES, LOAD_LABEL, MUSCLES, MUSCLE_ORDER, PRIORITY_LEVELS, VIDEOS, VIDEO_CHECKED, LOADS, SKINFOLDS } from './data.js';
import { muscleFigure, injuryFigure } from './body.js';
import * as Photos from './photos.js';

let EX = {}, ALLEX = [];
// The built in library plus the user's own exercises. Hidden ones stay for history but leave the lists.
function refreshEx() { ALLEX = [...EXERCISES, ...(S.customExercises || [])]; EX = Object.fromEntries(ALLEX.map(e => [e.id, e])); }
const shown = () => ALLEX.filter(e => !e.hidden);
const ACT = Object.fromEntries(ACTIVITY_TYPES.map(a => [a[0], { name: a[1], cls: a[2] }]));
const $app = document.getElementById('app'), $sheet = document.getElementById('sheet'), $toast = document.getElementById('toast');

let S = Store.load();
refreshEx();
const ui = { tab: 'today', sub: null, tsub: null, exId: null, sessionId: null, inWorkout: !!S.active, cal: null, rest: null, sheet: null, hint: '', photos: [], urls: {}, pose: 'front', balDays: 14, bodyView: 'front', newPhotos: {} };
function loadPhotos() { return Photos.listPhotos().then(p => { ui.photos = p; ui.noPhotos = false; }).catch(() => { ui.photos = []; ui.noPhotos = true; }); }
loadPhotos().then(() => { if (ui.tab === 'progress' && !ui.sheet) { ui.keepScroll = true; render(); } });
const photoUrl = p => (ui.urls[p.id] ||= URL.createObjectURL(p.blob));
const today = () => L.localDate();
Store.dailyBackup(S, today());
if (navigator.storage?.persist) navigator.storage.persist().catch(() => {});

function applyTheme() { const light = S.settings.theme === 'light'; document.documentElement.dataset.theme = light ? 'light' : 'dark'; document.querySelector('meta[name=theme-color]')?.setAttribute('content', light ? '#F4F5F1' : '#101210'); }
applyTheme();

/* ---------- helpers ---------- */
const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const dt = iso => new Date(iso + 'T12:00:00Z');
const fmt = (iso, o = { weekday: 'long', day: 'numeric', month: 'long' }) => new Intl.DateTimeFormat('en-GB', { timeZone: 'UTC', ...o }).format(dt(iso));
const short = iso => fmt(iso, { day: 'numeric', month: 'short' });
const range = r => r[0] === r[1] ? `${r[0]}` : `${r[0]} to ${r[1]}`;
const info = id => ({ ...EX[id], ...(S.exercises[id] || {}) });
const kg = v => v == null || v === '' ? '' : `${+v} kg`;
const repText = s => s.l != null && s.r != null ? `L ${+s.l} R ${+s.r}` : `${+s.reps || 0}`;
const setText = (s, e) => e.load === 'bodyweight' || !s.w ? repText(s) : `${+s.w} kg × ${repText(s)}`;
const P = () => S.settings.prompts || {};
const PRIO = Object.fromEntries(PRIORITY_LEVELS);
const available = e => e.needs.every(n => S.equipment.profiles[S.equipment.active].items.includes(n));
function commit() { refreshEx(); try { Store.save(S); } catch (e) { toast('Could not save. Phone storage may be full, so export a backup now.'); } render(); }
function toast(msg) { $toast.textContent = msg; $toast.classList.add('on'); clearTimeout(toast.t); toast.t = setTimeout(() => $toast.classList.remove('on'), 2200); }
function buzz() { try { navigator.vibrate?.(15); } catch (e) { /* not supported on iPhone */ } }
const opt = (list, cur) => list.map(o => { const [v, l] = Array.isArray(o) ? o : [o, o]; return `<option value="${esc(v)}" ${v == cur ? 'selected' : ''}>${esc(l)}</option>`; }).join('');
const field = (label, name, value = '', type = 'text', extra = '') => `<label class="f"><span>${label}</span><input name="${name}" type="${type}" value="${esc(value)}" ${extra}></label>`;
const area = (label, name, value = '', ph = '') => `<label class="f"><span>${label}</span><textarea name="${name}" rows="3" placeholder="${esc(ph)}">${esc(value)}</textarea></label>`;
const select = (label, name, list, cur) => `<label class="f"><span>${label}</span><select name="${name}">${opt(list, cur)}</select></label>`;
const form = () => Object.fromEntries([...$sheet.querySelectorAll('[name]')].map(el => [el.name, el.type === 'checkbox' ? el.checked : el.value.trim()]));
const grp = m => m === 'Lats' ? 'Back' : m;
const picker = (label, g, opts, cur, multi) => `<div class="pk"><span>${label}</span><div class="pkr" data-g="${g}" ${multi ? 'data-multi="1"' : ''}>${opts.map(o => { const [v, l] = Array.isArray(o) ? o : [o, o]; const on = multi ? (cur || []).includes(v) : v == cur; return `<button type="button" data-a="pick" data-v="${esc(v)}" aria-pressed="${on}">${esc(l)}</button>`; }).join('')}</div></div>`;
const picked = g => { const box = $sheet.querySelector(`[data-g="${g}"]`); if (!box) return null; const v = [...box.querySelectorAll('[aria-pressed=true]')].map(b => b.dataset.v); return box.dataset.multi ? v : (v[0] ?? null); };
const ONE5 = ['1', '2', '3', '4', '5'];
const num = v => v === '' || v == null || isNaN(+v) ? null : +v;

function openSheet(title, body, buttons = []) {
  ui.sheet = true;
  $sheet.innerHTML = `<div class="scrim" data-a="closeSheet"></div><div class="panel" role="dialog" aria-label="${esc(title)}"><div class="grab"></div><h2>${esc(title)}</h2>${body}<div class="row gap">${buttons.map(b => `<button class="btn ${b.cls || ''}" data-a="${b.a}" ${b.d || ''}>${esc(b.label)}</button>`).join('')}<button class="btn ghost" data-a="closeSheet">Cancel</button></div></div>`;
  $sheet.classList.add('on');
}
function closeSheet() { ui.sheet = null; $sheet.classList.remove('on'); $sheet.innerHTML = ''; }
function ask(title, text, label, a, d = '') { openSheet(title, `<p class="muted">${esc(text)}</p>`, [{ label, a, d, cls: 'danger' }]); }

/* ---------- views ---------- */
function render() {
  $app.innerHTML = S.active && ui.inWorkout ? workoutView() : shell();
  if (!(S.active && ui.inWorkout)) window.scrollTo(0, ui.keepScroll ? window.scrollY : 0);
  ui.keepScroll = false;
  tickRest();
}

function shell() {
  const tabs = [['today', 'Today'], ['train', 'Train'], ['calendar', 'Calendar'], ['progress', 'Progress'], ['profile', 'Profile']];
  const view = { today: todayView, train: trainView, calendar: calendarView, progress: progressView, profile: profileView }[ui.tab]();
  return `<header class="top"><img src="icons/wordmark.png" alt="Ollie's Trainer" height="30"><span class="r"><span class="muted small">${fmt(today(), { weekday: 'short', day: 'numeric', month: 'short' })}</span><button class="themebtn" data-a="theme" aria-label="Switch to ${S.settings.theme === 'light' ? 'dark' : 'light'} mode">${S.settings.theme === 'light' ? '<svg viewBox="0 0 24 24" width="22" height="22" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M20 14.5A8 8 0 0 1 9.5 4a8 8 0 1 0 10.5 10.5z"/></svg>' : icon('today')}</button></span></header>
  <main>${view}</main>
  <nav class="tabs">${tabs.map(([k, l]) => `<button data-a="tab" data-k="${k}" class="${ui.tab === k ? 'on' : ''}" ${ui.tab === k ? 'aria-current="page"' : ''}>${icon(k)}<span>${l}</span></button>`).join('')}</nav>`;
}

function icon(k) {
  const p = {
    today: '<circle cx="12" cy="12" r="4"/><path d="M12 3v2M12 19v2M3 12h2M19 12h2M5.6 5.6l1.4 1.4M17 17l1.4 1.4M5.6 18.4L7 17M17 7l1.4-1.4"/>',
    train: '<path d="M4 9v6M7 6v12M17 6v12M20 9v6M7 12h10"/>',
    calendar: '<rect x="4" y="5" width="16" height="15" rx="2"/><path d="M4 10h16M9 3v4M15 3v4"/>',
    progress: '<path d="M4 19h16M6 16l4-5 3 3 5-7"/>',
    profile: '<circle cx="12" cy="8" r="4"/><path d="M4 20c1.5-4 4.5-5 8-5s6.5 1 8 5"/>',
    mic: '<rect x="9" y="3" width="6" height="11" rx="3"/><path d="M5 11a7 7 0 0 0 14 0M12 18v3"/>',
    adapt: '<path d="M4 7h9M17 7h3M4 17h3M11 17h9"/><circle cx="15" cy="7" r="2"/><circle cx="9" cy="17" r="2"/>',
    activity: '<path d="M3 12h4l2.5-6 4 12 2.5-6H21"/>',
    weight: '<rect x="4" y="4" width="16" height="16" rx="4"/><path d="M9 10a3 3 0 0 1 6 0M12 10l1.5-1.5"/>',
    reset: '<path d="M4 12a8 8 0 0 1 14-5.3M20 12a8 8 0 0 1-14 5.3"/><path d="M18 3v4h-4M6 21v-4h4"/>',
    rest: '<path d="M20 14.5A8 8 0 0 1 9.5 4a8 8 0 1 0 10.5 10.5z"/>'
  }[k];
  return `<svg viewBox="0 0 24 24" width="24" height="24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${p}</svg>`;
}

function mic() { return '<svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" aria-hidden="true"><rect x="9" y="3" width="6" height="11" rx="3"/><path d="M5 11a7 7 0 0 0 14 0M12 18v3"/></svg>'; }

// Today's exercises at a glance, with the last top set where there is one.
function planList(sess) {
  return `<ul class="plan">${sess.items.filter(i => EX[i.exId]).map(i => { const e = EX[i.exId], l = L.lastPerformance(S, i.exId), top = l && l.kind !== 'reset' ? [...l.sets].sort((a, b) => (b.w || 0) - (a.w || 0) || (b.reps || 0) - (a.reps || 0))[0] : null;
    return `<li><span>${esc(e.name)}</span><span class="muted">${range(i.sets)} × ${range(i.reps)}${top ? ` · last ${setText(top, e)}` : ''}</span></li>`; }).join('')}</ul>`;
}

// Where you are in the rolling cycle. Each segment is a session, in order.
function cycleTrack(idx) {
  const ss = S.programme.sessions;
  return `<div class="cycle" role="img" aria-label="Session ${idx + 1} of ${ss.length} in your rolling cycle"><span>Session ${idx + 1} of ${ss.length}</span><span class="segs">${ss.map((x, i) => `<i class="${i === idx ? 'cur' : ''}"></i>`).join('')}</span></div>`;
}
function heroStats(sess) {
  const st = L.sessionStats(sess, EX, S.settings);
  return `<div class="hstats"><div><b>${st.exercises}</b><span>exercises</span></div><div><b>${st.setsLow === st.setsHigh ? st.setsLow : `${st.setsLow} to ${st.setsHigh}`}</b><span>working sets</span></div><div><b>${st.minutes}</b><span>minutes</span></div></div>`;
}
// This week at a glance, Monday to Sunday.
function weekStrip() {
  const t = today(), mon = L.addDays(t, -((dt(t).getUTCDay() + 6) % 7)), lifts = L.liftDates(S), days = Array.from({ length: 7 }, (_, i) => L.addDays(mon, i));
  const n = days.filter(d => lifts.has(d)).length, mins = S.activities.filter(a => a.date >= mon && a.date <= t && a.type !== 'rest').reduce((x, a) => x + (+a.duration || 0), 0);
  return `<button class="week" data-a="weekCal" aria-label="This week: ${n} lifting days and ${mins} minutes of activity. Open the calendar">
    <span class="wkh"><b>This week</b><span>${n} lifting day${n === 1 ? '' : 's'}${mins ? `, ${mins} min activity` : ''}</span></span>
    <span class="wkd">${days.map((d, i) => { const lift = lifts.has(d), act = S.activities.some(a => a.date === d && a.type !== 'rest'), rest = S.activities.some(a => a.date === d && a.type === 'rest');
      return `<span class="${d === t ? 'tod' : ''}${d > t ? ' fut' : ''}"><em>${'MTWTFSS'[i]}</em><i class="${lift ? 'lift' : act ? 'act' : rest ? 'rest' : ''}"></i></span>`; }).join('')}</span></button>`;
}

function sessionSummary(sess) {
  const st = L.sessionStats(sess, EX, S.settings);
  return `${st.exercises} exercises · ${st.setsLow === st.setsHigh ? st.setsLow : `${st.setsLow} to ${st.setsHigh}`} working sets · about ${st.minutes} min`;
}

function todayView() {
  const r = L.recommend(S, today()), sessions = S.programme.sessions, sess = r.sessionIndex != null ? sessions[r.sessionIndex] : null;
  let hero = '';
  if (r.type === 'resume') hero = `<h1>${esc(S.active.name)}</h1><p class="muted">${r.reason}</p><button class="btn big" data-a="resume">Resume workout</button>`;
  else if (r.type === 'confirm') hero = `<h1>Welcome${S.profile.name ? ', ' + esc(S.profile.name) : ''}</h1><p class="muted">${r.reason}</p>
    <div class="list">${sessions.map((s, i) => `<button class="item" data-a="setAnchor" data-i="${i}"><b>Session ${i + 1}</b><span>${esc(s.name)}</span></button>`).join('')}</div><p class="small muted">Tap the session you should do next.</p>`;
  else if (r.type === 'recovery') hero = `<p class="eyebrow">Today</p><h1 class="title">Recovery day</h1><p class="muted">${r.reason}</p>
    <div class="chips">${[['rest', 'Complete rest'], ['walk', 'Gentle walk'], ['pilates', 'Pilates'], ['mobility', 'Mobility'], ['cycle-in', 'Easy cycle'], ['rehab', 'Rehab']].map(([k, l]) => `<button class="chip" data-a="logActivity" data-type="${k}">${l}</button>`).join('')}</div>
    <button class="btn ghost" data-a="start" data-i="${r.sessionIndex}">Train anyway: ${esc(sess.name)}</button>`;
  else if (r.type === 'comeback') hero = `<p class="eyebrow">Today</p><h1 class="title">Comeback session</h1><p class="muted">${r.reason}</p><p class="small muted">Light full body, 20 to 30 minutes. It does not move your rolling cycle.</p>
    <button class="btn big" data-a="startReset">Start comeback session</button><button class="btn ghost" data-a="start" data-i="${r.sessionIndex}">Go straight to ${esc(sess.name)}</button>
    <div class="row gap"><button class="btn ghost" data-a="doneAsk" data-i="${r.sessionIndex}">Done it already</button><button class="btn ghost" data-a="pickSession">Pick another</button></div>`;
  else if (r.type === 'done') { const q = S.workouts.find(w => w.date === today() && w.quick);
    hero = `<p class="eyebrow">Today</p><h1 class="title">Done for today</h1><p class="muted">${q ? `${esc(q.name)} marked as done.` : r.reason}</p><p class="small muted">Next up: ${esc(sess.name)}</p>
    <div class="row gap">${q ? `<button class="btn ghost" data-a="undoDone" data-id="${q.id}">Undo</button>` : ''}<button class="btn ghost" data-a="pickSession">Train again</button></div>`; }
  else hero = `${r.offerReset ? `<div class="welcome"><h2>Welcome back</h2><p>You've not trained for ${r.away} days. Ease back in with a short full body session, about 20 minutes. Your cycle stays where it is.</p><button class="btn" data-a="startReset">Start short session</button></div><p class="eyebrow">Or carry on with</p>` : ''}
    ${cycleTrack(r.sessionIndex)}<h1 class="title">${esc(sess.name)}</h1>${r.offerReset ? '' : `<p class="muted">${r.reason}</p>`}${heroStats(sess)}${planList(sess)}
    <button class="btn ${r.offerReset ? '' : 'big'}" data-a="start" data-i="${r.sessionIndex}">${r.offerReset ? 'Start this session' : 'Start workout'}</button>
    <div class="row gap"><button class="btn ghost" data-a="doneAsk" data-i="${r.sessionIndex}">Done it already</button><button class="btn ghost" data-a="pickSession">Pick another</button></div>`;
  const t = today(), fu = P().nextDay !== false ? L.pendingFollowUp(S, t) : null, tired = P().lighter !== false && ['session', 'comeback'].includes(r.type) ? L.fatigueSignal(S, t, EX) : null;
  const prompts = [
    fu && `<div class="card"><p class="eyebrow">Day after check in</p><p>How do you feel after ${esc(fu.name)} on ${short(fu.date)}?</p><div class="chips">${[['fine', 'Fine'], ['sore', 'Normal muscle soreness'], ['flare', 'Something flared up'], ['skipped', 'Skip']].map(([k, l]) => `<button class="chip" data-a="followUp" data-id="${fu.id}" data-s="${k}">${l}</button>`).join('')}</div></div>`,
    P().weekly !== false && L.weeklyDue(S, t) && `<div class="card"><p class="eyebrow">Weekly check in</p><p>A quick look back at your week, about 20 seconds.</p><div class="chips"><button class="chip on" data-a="weekly">Start</button><button class="chip" data-a="weeklySkip">Not now</button></div></div>`,
    P().monthly !== false && L.monthlyDue(S, t) && `<div class="card"><p class="eyebrow">Progress check in</p><p>${S.measurements.length ? 'It has been 4 weeks.' : 'Set a starting point.'} Measurements and photos, all optional and private to this phone.</p><div class="chips"><button class="chip on" data-a="monthly">Start</button><button class="chip" data-a="monthlySkip">Not now</button></div></div>`,
    P().evening !== false && L.eveningPrompt(S, t, +new Intl.DateTimeFormat('en-GB', { timeZone: L.TZ, hour: 'numeric', hourCycle: 'h23' }).format(new Date())) && `<div class="card"><p class="eyebrow">Today's activity</p><p>Did you get out for a walk today?</p><div class="chips">${[20, 30, 45, 60].map(m => `<button class="chip" data-a="evening" data-m="${m}">${m} min</button>`).join('')}<button class="chip" data-a="logActivity">Something else</button><button class="chip" data-a="evening" data-m="0">No</button></div></div>`
  ].filter(Boolean).slice(0, 2);
  const rehab = P().rehab !== false ? L.rehabStatus(S, t).filter(x => /Daily|Most days/.test(x.frequency || '')) : [];
  const active = S.body.filter(b => b.status === 'active');
  const upcoming = r.sessionIndex != null && r.type !== 'confirm' ? [1, 2, 3].map(n => sessions[(r.sessionIndex + (r.type === 'session' ? n : n - 1)) % sessions.length]) : [];
  return `<div class="cols"><div><section class="hero">${hero}</section>${r.type !== 'confirm' ? weekStrip() : ''}
  ${prompts.join('')}
  ${rehab.length ? `<div class="card"><p class="eyebrow">Rehab today · ${rehab.filter(x => x.today).length} of ${rehab.length}</p><div class="chips">${rehab.map(x => `<button class="chip ${x.today ? 'on' : ''}" data-a="rehabTick" data-id="${x.id}" aria-pressed="${x.today}">${x.today ? '✓ ' : ''}${esc(x.name)}</button>`).join('')}</div></div>` : ''}
  ${tired ? `<div class="alert">${esc(tired.reason)} A lighter session may help.<button class="link" data-a="startDeload">Start a lighter version</button></div>` : ''}
  ${active.length ? `<button class="alert" data-a="sub" data-k="body">${active.length} active symptom${active.length > 1 ? 's' : ''} recorded in My Body. Tap to review.</button>` : ''}
  </div><div><section><div class="quick">
    ${[['say', '', 'mic', 'Dictate'], ['adapt', '', 'adapt', 'Train Around Me'], ['logActivity', '', 'activity', 'Activity'], ['logWeight', '', 'weight', 'Weight'], ['startReset', '', 'reset', 'Short session'], ['logActivity', 'rest', 'rest', 'Rest day']]
      .map(([a, t, ic, l]) => `<button data-a="${a}"${t ? ` data-type="${t}"` : ''}>${icon(ic)}<span>${l}</span></button>`).join('')}
  </div></section>
  ${upcoming.length ? `<details><summary>Coming up</summary><div class="list">${upcoming.map(s => `<div class="item"><b>${esc(s.name)}</b><span>${sessionSummary(s)}</span></div>`).join('')}</div><p class="small muted">Rolling order, not fixed weekdays.</p></details>` : ''}</div></div>`;
}

function tolBadge(id) { const t = S.exercises[id]?.tolerance; return t && t !== 'Not set' ? `<span class="badge ${/paused|Avoid/.test(t) ? 'warn' : ''}">${esc(t)}</span>` : ''; }

function trainView() {
  if (ui.exId) return exerciseView(ui.exId);
  if (ui.tsub === 'muscles') return musclesView();
  if (ui.tsub === 'rehab') return rehabView();
  if (ui.sessionId) return sessionView(ui.sessionId);
  const next = L.nextSessionIndex(S);
  return `<h1>Train</h1><div class="cols"><div><p class="eyebrow">Rolling programme</p><div class="list">${S.programme.sessions.map((s, i) => `<button class="item ${i === next ? 'next' : ''}" data-a="openSession" data-id="${s.id}"><b>${i + 1}. ${esc(s.name)}</b><span>${i === next ? 'Next · ' : ''}${sessionSummary(s)}</span></button>`).join('')}</div>
  <div class="row gap"><button class="btn ghost" data-a="adapt">Train Around Me</button><button class="btn ghost" data-a="startReset">Reset session</button></div>
  <p class="eyebrow">Learn and look after</p><div class="list"><button class="item" data-a="tsub" data-k="muscles"><b>Muscle map</b><span>What each muscle does, what trains it and how much it is getting</span></button><button class="item" data-a="tsub" data-k="rehab"><b>Rehab</b><span>${S.rehab.filter(r => r.active).length} switched on · ${S.rehab.length} in total</span></button></div>
  </div><div><p class="eyebrow">Exercise library</p><div class="list">${shown().map(e => `<button class="item" data-a="openEx" data-id="${e.id}"><b>${esc(e.name)}${e.custom ? ' <span class="badge">Yours</span>' : ''}</b><span>${e.primary.join(', ')} ${tolBadge(e.id)}${available(e) ? '' : ' <span class="badge warn">Not in this gym</span>'}</span></button>`).join('')}</div><button class="btn ghost" data-a="editCustom">Add your own exercise</button></div></div>`;
}

function musclesView() {
  const b = L.balance(S, EX, MUSCLE_ORDER, today(), 14, S.priorities), rows = Object.fromEntries(b.rows.map(r => [r.muscle, r]));
  const heat = Object.fromEntries(b.rows.map(r => [r.muscle, Math.min(1, r.perWeek / 10)])), sel = ui.muscle, m = sel && MUSCLES[sel], row = sel && rows[sel];
  const exList = list => list.length ? `<div class="list">${list.map(e => `<button class="item" data-a="openEx" data-id="${e.id}"><b>${esc(e.name)}</b><span>${tolBadge(e.id)}${available(e) ? '' : ' <span class="badge warn">Not in this gym</span>'}</span></button>`).join('')}</div>` : '<p class="small muted">Nothing in your library yet.</p>';
  const panel = m ? `<div class="card" id="mpanel"><p class="eyebrow">${S.priorities[sel] ? `${PRIO[S.priorities[sel]]} priority` : 'Muscle'}</p><h2>${sel}</h2><p>${m.what}</p><p class="small muted">${m.look}</p>
    ${row ? `<p class="small"><b>Recent work:</b> about ${row.perWeek} sets a week${b.span ? ` over the last ${b.span} days` : ''}${row.perWeek ? `, ${row.level.toLowerCase()}` : ''}.</p>` : ''}${row?.limited ? '<p class="small warnt">Every exercise that trains this directly is paused or marked avoid for now.</p>' : ''}
    <p class="eyebrow">Trains it directly</p>${exList(shown().filter(e => e.primary.includes(sel)))}<p class="eyebrow">Also helps</p>${exList(shown().filter(e => e.secondary.includes(sel)))}</div>` : '<p class="muted">Tap any muscle on the figure to see what it does, how much work it is getting and what trains it.</p>';
  return `<button class="back" data-a="back">‹ Train</button><h1>Muscle map</h1><p class="small muted">Brighter green means more sets recently. Grey means none logged.</p>
  <div class="cols"><div><div class="figs">${muscleFigure('front', { heat, sel, tap: true })}${muscleFigure('back', { heat, sel, tap: true })}</div></div>
  <div>${panel}<details><summary>All muscles</summary><div class="list">${MUSCLE_ORDER.map(x => `<button class="item" data-a="muscle" data-m="${x}"><b>${x}${S.priorities[x] ? ` <span class="badge">${PRIO[S.priorities[x]]}</span>` : ''}</b><span>${rows[x] ? `${rows[x].perWeek} sets a week` : 'No sessions logged yet'}</span></button>`).join('')}</div></details></div></div>`;
}

function rehabView() {
  const st = Object.fromEntries(L.rehabStatus(S, today()).map(x => [x.id, x]));
  return `<button class="back" data-a="back">‹ Train</button><h1>Rehab</h1><p class="small muted">Switched on exercises can be ticked off here or on Today. This is your own checklist, not medical advice.</p>
  ${S.rehab.length && !S.rehab.some(r => r.active) ? '<p class="alert">These came from earlier guidance, which may be out of date. Switch on only the ones you still do.</p>' : ''}
  ${S.rehab.length ? `<div class="list g2">${S.rehab.map(r => { const x = st[r.id]; return `<div class="item"><b>${esc(r.name)}${r.active ? '' : ' <span class="badge">Off</span>'}</b>${r.detail ? `<span>${esc(r.detail)}</span>` : ''}<span class="small muted">${esc([r.frequency, r.source].filter(Boolean).join(' · '))}${x ? ` · done ${x.week} of the last 7 days` : ''}</span>
    <div class="row gap wrap">${r.active ? `<button class="chip ${x.today ? 'on' : ''}" data-a="rehabTick" data-id="${r.id}" aria-pressed="${x.today}">${x.today ? 'Done today ✓' : 'Mark done today'}</button>` : ''}<button class="chip" data-a="rehabToggle" data-id="${r.id}">${r.active ? 'Switch off' : 'Switch on'}</button><button class="link" data-a="editRehab" data-id="${r.id}">Edit</button></div></div>`; }).join('')}</div>` : '<p class="muted">No rehab exercises yet.</p>'}
  <button class="btn ghost" data-a="editRehab">Add rehab exercise</button>`;
}

// Single series line chart: thin line, 8px markers, a recessive grid, tap a point for its value, and a table view.
function niceStep(span) { const raw = span / 3, mag = 10 ** Math.floor(Math.log10(raw || 1)); return [1, 2, 2.5, 5, 10].map(k => k * mag).find(v => v >= raw); }
function lineChart(pts, val, fmtV, label) {
  const vs = pts.map(val), n = vs.length; if (n < 2) return '';
  let lo = Math.min(...vs), hi = Math.max(...vs); if (lo === hi) { lo -= 1; hi += 1; }
  const step = niceStep(hi - lo); lo = Math.floor(lo / step) * step; hi = Math.ceil(hi / step) * step;
  const W = 320, H = 150, l = 36, r = 10, t = 10, b = 22, x = i => l + i * (W - l - r) / (n - 1), y = v => t + (hi - v) / (hi - lo) * (H - t - b);
  const ticks = []; for (let v = lo; v <= hi + 1e-9; v += step) ticks.push(+v.toFixed(2));
  const tip = (p, i) => `${short(p.date)}: ${fmtV(p, i)}`;
  return `<div class="chart"><svg viewBox="0 0 ${W} ${H}" role="img" aria-label="${esc(label)}, from ${esc(fmtV(pts[0], 0))} to ${esc(fmtV(pts[n - 1], n - 1))}">
    ${ticks.map(v => `<line class="grid" x1="${l}" x2="${W - r}" y1="${y(v)}" y2="${y(v)}"/><text class="ax" x="${l - 6}" y="${y(v) + 4}" text-anchor="end">${v}</text>`).join('')}
    <path class="ln" d="${vs.map((v, i) => `${i ? 'L' : 'M'}${x(i).toFixed(1)} ${y(v).toFixed(1)}`).join(' ')}"/>
    ${vs.map((v, i) => `<circle class="pt" cx="${x(i)}" cy="${y(v)}" r="4"/><circle class="hitpt" cx="${x(i)}" cy="${y(v)}" r="14" data-a="pt" data-t="${esc(tip(pts[i], i))}"/>`).join('')}
    <text class="ax" x="${l}" y="${H - 4}">${short(pts[0].date)}</text><text class="ax" x="${W - r}" y="${H - 4}" text-anchor="end">${short(pts[n - 1].date)}</text></svg>
    <p class="small muted chartread" aria-live="polite">Latest, ${esc(tip(pts[n - 1], n - 1))}. Tap a point for its value.</p>
    <details><summary>Show as a table</summary><table class="tbl"><tbody>${pts.map((p, i) => `<tr><td>${short(p.date)}</td><td>${esc(fmtV(p, i))}</td></tr>`).join('')}</tbody></table></details></div>`;
}

function sessionView(id) {
  const i = S.programme.sessions.findIndex(s => s.id === id), s = S.programme.sessions[i];
  return `<button class="back" data-a="back">‹ Train</button><p class="eyebrow">Session ${i + 1} of ${S.programme.sessions.length}</p><h1>${esc(s.name)}</h1><p class="small muted">${sessionSummary(s)}. Warm up sets are extra.</p>
  <div class="row gap wrap"><button class="chip" data-a="renameSession" data-i="${i}">Rename</button><button class="chip" data-a="moveSession" data-i="${i}" data-d="-1" ${i === 0 ? 'disabled' : ''}>Move earlier</button><button class="chip" data-a="moveSession" data-i="${i}" data-d="1" ${i === S.programme.sessions.length - 1 ? 'disabled' : ''}>Move later</button></div>
  <div class="list">${s.items.map((it, n) => `<div class="item"><b>${esc(EX[it.exId]?.name || it.exId)}</b><span>${range(it.sets)} × ${range(it.reps)}${it.note ? ' · ' + esc(it.note) : ''} ${tolBadge(it.exId)}</span>
    <div class="row gap"><button class="link" data-a="editItem" data-s="${id}" data-n="${n}">Edit</button><button class="link" data-a="openEx" data-id="${it.exId}">Details</button></div></div>`).join('')}</div>
  <button class="btn big" data-a="start" data-i="${i}">Start this session</button>
  <button class="btn ghost" data-a="addItem" data-s="${id}">Add exercise</button>
  <button class="btn ghost" data-a="setAnchor" data-i="${i}">Make this my next session</button>`;
}

function videoLine(e) {
  const v = VIDEOS[e.id];
  if (e.videoUrl) return `<a class="btn ghost" href="${esc(e.videoUrl)}" target="_blank" rel="noopener noreferrer">Watch your saved video</a>`;
  if (v && !e.videoHidden) return `<a class="btn ghost vid" href="${esc(v.url)}" target="_blank" rel="noopener noreferrer">▶ ${esc(v.title)} <span>${esc(v.source)}</span></a>
    <p class="small muted">General demonstration, not your personal setup.${v.note ? ' ' + esc(v.note) : ''} Title and channel checked with YouTube on ${short(VIDEO_CHECKED)}, not watched frame by frame. <button class="link inl" data-a="videoWrong" data-id="${e.id}">Doesn't match?</button></p>`;
  return `<p class="small muted">Demonstration video: none checked yet.${v && e.videoHidden ? ' <button class="link inl" data-a="videoRestore" data-id="' + e.id + '">Show the suggested one again</button>' : ' Add a link you trust below.'}</p>`;
}

function exerciseView(id) {
  const e = info(id), last = L.lastPerformance(S, id);
  const hist = S.workouts.filter(w => w.items.some(i => i.exId === id && i.sets.some(s => s.done))).sort((a, b) => b.date.localeCompare(a.date)).slice(0, 6);
  const heat = Object.fromEntries([...e.secondary.map(m => [m, 0.35]), ...e.primary.map(m => [m, 1])]);
  const tr = L.trend(S, id), bw = tr.every(p => !p.w), pbs = L.personalBests(S, EX).filter(p => p.exId === id);
  return `<button class="back" data-a="back">‹ Back</button><h1>${esc(e.name)}</h1>${e.custom ? `<button class="chip" data-a="editCustom" data-id="${e.id}">Edit this exercise</button>` : ''}<div class="cols"><div>
  <p class="muted">${e.primary.join(', ')}${e.secondary.length ? ' · also ' + e.secondary.join(', ') : ''}</p>
  <div class="figs sm">${muscleFigure('front', { heat, tap: true })}${muscleFigure('back', { heat, tap: true })}</div>
  <p class="small muted">Bright green is the main target, faint green helps. Tap a muscle to learn more.</p>
  <p class="small muted">Needs: ${e.needs.length ? e.needs.map(n => EQUIPMENT.find(q => q[0] === n)[1]).join(', ') : 'nothing'} · Logged as ${LOAD_LABEL[e.load]}${e.unilateral ? ' · each side' : ''}</p>
  ${videoLine(e)}
  ${tr.length >= 2 ? `<div class="card"><p class="eyebrow">${bw ? 'Total reps per session' : 'Top weight per session'}</p>${lineChart(tr, p => bw ? p.total : p.w, p => bw ? `${p.total} reps over ${p.sets} sets` : `${p.w} kg × ${p.reps}`, e.name)}</div>` : ''}
  ${pbs.length ? `<div class="card"><p class="eyebrow">Bests</p>${pbs.slice(-3).reverse().map(p => `<p class="small"><b>${short(p.date)}</b>: ${p.type === 'weight' ? 'heaviest yet' : 'most reps at this weight'}, ${p.w ? `${p.w} kg × ` : ''}${p.reps}</p>`).join('')}</div>` : ''}
  </div><div>
  <div class="card"><p class="eyebrow">Your setup</p>
    <label class="f"><span>Tolerance</span><select data-c="exField" data-id="${id}" data-k="tolerance">${opt(TOLERANCES, e.tolerance || 'Not set')}</select></label>
    <label class="f"><span>Personal technique cues</span><textarea rows="3" data-c="exField" data-id="${id}" data-k="cues" placeholder="Bench angle, grip, cable height, range that feels good">${esc(e.cues || '')}</textarea></label>
    <label class="f"><span>Reference starting weight (kg)</span><input type="number" inputmode="decimal" data-c="exField" data-id="${id}" data-k="reference" value="${esc(e.reference ?? '')}"></label>
    <label class="f"><span>Video link you have checked</span><input type="url" data-c="exField" data-id="${id}" data-k="videoUrl" value="${esc(e.videoUrl || '')}" placeholder="https://"></label>
    <p class="small muted">General tempo: ${e.tempo}. Leave 2 or 3 reps in reserve.</p></div>
  <p class="eyebrow">Recent history</p>${hist.length ? `<div class="list">${hist.map(w => { const it = w.items.find(i => i.exId === id); return `<div class="item"><b>${short(w.date)}</b><span>${it.sets.filter(s => s.done).map(s => setText(s, e)).join(', ')}${it.discomfort ? ' · discomfort noted' : ''}</span></div>`; }).join('')}</div>` : `<p class="muted">${last ? '' : 'Nothing logged yet.'}</p>`}</div></div>`;
}

/* ---------- active workout ---------- */
function workoutView() {
  const w = S.active, n = w.items.length;
  if (!n) return `<main class="wk"><h1>${esc(w.name)}</h1><p class="muted">There are no familiar exercises to build this from yet. Log a normal session first.</p><button class="btn" data-a="discard">Close</button></main>`;
  w.cursor = Math.min(Math.max(w.cursor, 0), n - 1);
  const it = w.items[w.cursor], e = info(it.exId), last = L.lastPerformance(S, it.exId);
  const bw = e.load === 'bodyweight', inc = S.settings.increments[e.load] || 2.5;
  const doneCount = w.items.filter(i => i.skipped || (i.sets.length && i.sets.every(s => s.done))).length;
  const stepper = (k, f, v, lab) => `<div class="step ${f}"><button data-a="step" data-k="${k}" data-f="${f}" data-d="-1" aria-label="Fewer ${lab ? lab.toLowerCase() + ' ' : ''}reps">−</button><input aria-label="${lab ? lab + ' reps' : 'Reps'}, set ${k + 1}" type="number" inputmode="numeric" data-c="setVal" data-k="${k}" data-f="${f}" value="${v ?? ''}" placeholder="${lab ? lab[0] : 'reps'}"><button data-a="step" data-k="${k}" data-f="${f}" data-d="1" aria-label="More ${lab ? lab.toLowerCase() + ' ' : ''}reps">+</button></div>`;
  const popK = ui.pop; ui.pop = null;
  const rows = it.sets.map((s, k) => `<div class="set ${s.done ? 'done' : ''} ${it.sides ? 'sides' : ''} ${popK === k ? 'pop' : ''}">
      <span class="n">${k + 1}</span>
      ${bw && !e.optionalLoad ? '<span class="bwl">Bodyweight</span>' : `<div class="step"><button data-a="step" data-k="${k}" data-f="w" data-d="${-inc}" aria-label="Less weight">−</button><input aria-label="Weight in kg, set ${k + 1}" type="number" inputmode="decimal" step="any" data-c="setVal" data-k="${k}" data-f="w" value="${s.w ?? ''}" placeholder="kg"><button data-a="step" data-k="${k}" data-f="w" data-d="${inc}" aria-label="More weight">+</button></div>`}
      ${it.sides ? `${stepper(k, 'l', s.l, 'Left')}${stepper(k, 'r', s.r, 'Right')}` : stepper(k, 'reps', s.reps, '')}
      <button class="tick" data-a="tick" data-k="${k}" aria-label="${s.done ? 'Undo set' : 'Complete set'} ${k + 1}" aria-pressed="${s.done}">✓</button></div>`).join('');
  return `<main class="wk">
  <header class="wkh"><button class="link" data-a="minimise">‹ Close</button><span class="small muted">${doneCount} of ${n} done</span><button class="link strong" data-a="finishAsk">Finish</button></header>
  <div class="dots">${w.items.map((x, i) => `<button data-a="goto" data-i="${i}" class="${i === w.cursor ? 'cur' : ''} ${x.skipped ? 'skip' : x.sets.every(s => s.done) && x.sets.length ? 'ok' : ''}" aria-label="Exercise ${i + 1}"></button>`).join('')}</div>
  <div class="wkg"><div class="wa"><p class="eyebrow">Exercise ${w.cursor + 1} of ${n}${it.swappedFrom ? ' · swapped' : ''}</p>
  <h1>${esc(e.name)}</h1>
  <p class="small"><b>Target</b> ${range(it.target.sets)} sets × ${range(it.target.reps)} reps${e.unilateral ? ' each side' : ''}${bw && !e.optionalLoad ? '' : ' · ' + LOAD_LABEL[e.load === 'bodyweight' ? 'dumbbell' : e.load]}</p>
  <p class="small muted">${last ? `Last time (${short(last.date)}): ${last.sets.map(s => setText(s, e)).join(', ')}` : 'No previous sets logged.'}</p>
  <p class="why">${esc(ui.hint || it.why || '')}</p>
  ${it.caution && !it.skipped ? `<div class="alert"><b>Your ${esc(it.caution.toLowerCase())} is sore and this exercise loads it.</b> Best to stay off it today, but it is your call.<div class="row gap wrap opts"><button class="chip" data-a="skip">Leave it out</button>${it.sets.some(x => !x.done && x.w > 0) && !it.lightened ? '<button class="chip" data-a="lighter">Go lighter</button>' : ''}<button class="chip" data-a="keepAsIs">Keep as planned</button></div></div>` : ''}
  </div><div class="wb">${it.skipped ? '<p class="alert">Skipped. <button class="link" data-a="unskip">Undo</button></p>' : `<div class="sets">${rows}</div>
  <div class="row gap wrap"><button class="chip" data-a="say">${mic()} Dictate</button><button class="chip" data-a="addSet">Add set</button>${e.unilateral ? `<button class="chip ${it.sides ? 'on' : ''}" data-a="sides" aria-pressed="${!!it.sides}">Left and right</button>` : ''}${it.sets.length > 1 ? '<button class="chip" data-a="removeSet">Remove set</button>' : ''}<button class="chip" data-a="swap">Swap</button><button class="chip" data-a="skip">Skip</button><button class="chip ${it.discomfort ? 'warnc' : ''}" data-a="discomfort">${it.discomfort ? 'Discomfort noted' : 'Discomfort'}</button></div>`}
  </div><details class="wc"><summary>Technique and video</summary>
    ${e.cues ? `<p><b>Your cues:</b> ${esc(e.cues)}</p>` : '<p class="small muted">No personal cues saved yet. Add them in the exercise library.</p>'}
    ${it.note ? `<p class="small">${esc(it.note)}</p>` : ''}<p class="small muted">Warm up with light sets first. ${e.tempo}. Leave 2 or 3 reps in reserve. Stop if pain is sharp, worsening or nerve like.</p>${videoLine(e)}</details>
  <div class="wknav wd"><button class="btn ghost" data-a="goto" data-i="${w.cursor - 1}" ${w.cursor === 0 ? 'disabled' : ''}>Previous</button>${w.cursor === n - 1 ? '<button class="btn" data-a="finishAsk">Finish workout</button>' : `<button class="btn" data-a="goto" data-i="${w.cursor + 1}">Next exercise</button>`}</div></div>
  <div id="rest" class="restbar ${ui.rest ? 'on' : ''}" role="timer" aria-live="off"><i id="restP"></i><span class="rl">Rest</span><span id="restT"></span><button class="link" data-a="restAdd">+30s</button><button class="link" data-a="restStop">Skip</button></div>
  </main>`;
}

function tickRest() {
  const el = document.getElementById('restT'); if (!ui.rest) return;
  const left = Math.ceil((ui.rest - Date.now()) / 1000);
  if (left <= 0) { ui.rest = null; buzz(); beep(); document.getElementById('rest')?.classList.remove('on'); toast('Rest done'); return; }
  if (ui.restEnd !== ui.rest) { ui.restEnd = ui.rest; ui.restLen = Math.max(1000, ui.rest - Date.now()); }
  if (el) el.textContent = `${Math.floor(left / 60)}:${String(left % 60).padStart(2, '0')}`;
  const bar = document.getElementById('restP'); if (bar) bar.style.transform = `scaleX(${Math.max(0, Math.min(1, (ui.rest - Date.now()) / ui.restLen)).toFixed(3)})`;
}
setInterval(tickRest, 500);

let actx = null;
function audioOn() { if (!S.settings.restSound) return; try { actx ||= new (window.AudioContext || window.webkitAudioContext)(); if (actx.state === 'suspended') actx.resume(); } catch (e) { actx = null; } }
function beep() {
  if (!S.settings.restSound || !actx) return;
  try { [0, 0.22].forEach(t => { const o = actx.createOscillator(), g = actx.createGain(); o.frequency.value = 880; g.gain.setValueAtTime(0.0001, actx.currentTime + t); g.gain.exponentialRampToValueAtTime(0.25, actx.currentTime + t + 0.02); g.gain.exponentialRampToValueAtTime(0.0001, actx.currentTime + t + 0.16); o.connect(g).connect(actx.destination); o.start(actx.currentTime + t); o.stop(actx.currentTime + t + 0.18); }); } catch (e) { /* sound is optional */ }
}

// With sides logged separately, the set's reps are the weaker side, which is what progression uses.
function syncSides(s) { if (s.l != null && s.r != null) s.reps = Math.min(+s.l || 0, +s.r || 0); }

function curItem() { return S.active.items[S.active.cursor]; }

// When the load changes, rescale the rep target from last time's sets (Epley estimate).
function adjustReps(it, k) {
  const e = info(it.exId), last = L.lastPerformance(S, it.exId), s = it.sets[k];
  ui.hint = '';
  for (let j = k + 1; j < it.sets.length; j++) if (!it.sets[j].done) it.sets[j].w = s.w;
  if (!last || !(s.w > 0)) return;
  const lw = Math.max(...last.sets.map(x => x.w || 0)), lr = Math.min(...last.sets.map(x => x.reps || 0));
  if (!(lw > 0) || s.w === lw) return;
  const [low, high] = it.target.reps;
  const est = L.repsForWeight(lw, lr, s.w);
  const reps = s.w > lw ? Math.min(est, high) : Math.min(Math.max(est, low), high);
  for (let j = k; j < it.sets.length; j++) if (!it.sets[j].done) it.sets[j].reps = reps;
  const pct = Math.abs((s.w - lw) / lw * 100).toFixed(1);
  ui.hint = s.w > lw ? `${pct}% heavier than last time, so aim for about ${reps} reps. This is an estimate.${(s.w - lw) > (S.settings.increments[e.load] || 2.5) ? ' A smaller step up is kinder to the joints.' : ''}` : `${pct}% lighter than last time. Aim for ${reps} controlled reps.`;
}

/* ---------- calendar ---------- */
function dayEntries(d) {
  return { workouts: S.workouts.filter(w => w.date === d), acts: S.activities.filter(a => a.date === d), weight: S.weights.find(x => x.date === d) };
}
function wellLine(w) {
  const c = w.checkin || {}, p = w.post || {}, f = w.followUp, bits = [];
  if (c.mental || c.physical) bits.push(`Before: mind ${c.mental || 'n/a'}, body ${c.physical || 'n/a'}${c.sleep ? ', sleep ' + c.sleep.toLowerCase() : ''}`);
  if (p.mental || p.physical || p.difficulty) bits.push(`After: mind ${p.mental || 'n/a'}, body ${p.physical || 'n/a'}${p.difficulty ? ', effort ' + p.difficulty + '/10' : ''}`);
  if (p.symptoms) bits.push(`Symptoms: ${p.symptoms}`);
  if (f && f.status !== 'skipped') bits.push(`Day after: ${f.status === 'flare' ? `flare, ${[f.side, f.area, f.type].filter(x => x && !/Not app/.test(x)).join(' ').toLowerCase()}` : f.status === 'sore' ? 'normal soreness' : 'fine'}`);
  if (w.adapted?.length) bits.push(`Adapted: ${w.adapted.join('. ')}`);
  if (w.deload) bits.push('Lighter session');
  return bits.map(b => `<span>${esc(b)}</span>`).join('');
}
function calendarView() {
  const t = today();
  ui.cal ||= { y: +t.slice(0, 4), m: +t.slice(5, 7), sel: t, mode: 'month' };
  const { y, m, sel } = ui.cal, cells = L.monthGrid(y, m), week = ui.cal.mode === 'week';
  const mon = L.addDays(sel, -((dt(sel).getUTCDay() + 6) % 7)), days = Array.from({ length: 7 }, (_, i) => L.addDays(mon, i));
  const weekList = days.map(d => { const e = dayEntries(d), bits = [...e.workouts.map(w => esc(w.name)), ...e.acts.map(a => `${esc(ACT[a.type]?.name || a.type)}${a.duration ? ' ' + (+a.duration) + ' min' : ''}`), ...(e.weight ? [kg(e.weight.kg)] : [])];
    return `<button class="item wkday ${d === sel ? 'next' : ''}" data-a="calSel" data-d="${d}"><b>${fmt(d, { weekday: 'short', day: 'numeric', month: 'short' })}${d === t ? ' · today' : ''}</b><span>${bits.join(' · ') || (d > t ? '' : 'No data')}</span></button>`; }).join('');
  const grid = cells.map(d => { if (!d) return '<span></span>'; const e = dayEntries(d);
    const marks = (e.workouts.length ? '<i class="m lift"></i>' : '') + (e.acts.some(a => ACT[a.type]?.cls !== 'rest') ? '<i class="m act"></i>' : '') + (e.acts.some(a => a.type === 'rest') ? '<i class="m rest"></i>' : '');
    return `<button data-a="calSel" data-d="${d}" class="${d === sel ? 'sel' : ''} ${d === t ? 'tod' : ''}" aria-label="${fmt(d)}"><b>${+d.slice(8)}</b><span>${marks}</span></button>`; }).join('');
  const e = dayEntries(sel);
  const items = [
    ...e.workouts.map(w => `<div class="item"><b>${esc(w.name)}${w.kind === 'reset' ? ' (reset)' : ''}</b>${w.items.filter(i => i.sets.some(s => s.done)).map(i => `<span>${esc(EX[i.exId]?.name || i.exId)}: ${i.sets.filter(s => s.done).map(s => setText(s, EX[i.exId] || {})).join(', ')}${i.discomfort ? ` · ${esc(i.discomfort.type)} (${esc(i.discomfort.area)})` : ''}</span>`).join('')}${w.note ? `<span>${esc(w.note)}</span>` : ''}${wellLine(w)}
      ${w.quick ? '<span>Marked as done, no sets logged.</span>' : ''}<div class="row gap">${w.quick ? '' : `<button class="link" data-a="editWorkout" data-id="${w.id}">Edit sets</button>`}<button class="link" data-a="moveWorkout" data-id="${w.id}">Change date</button><button class="link" data-a="delWorkoutAsk" data-id="${w.id}">Delete</button></div></div>`),
    ...e.acts.map(a => `<button class="item" data-a="editActivity" data-id="${a.id}"><b>${esc(ACT[a.type]?.name || a.type)}</b><span>${[a.duration ? a.duration + ' min' : '', a.distance ? a.distance + ' km' : '', a.intensity, a.notes].filter(Boolean).map(esc).join(' · ') || 'Tap to edit'}</span></button>`),
    ...S.notes.filter(n => n.date === sel).map(n => `<div class="item"><b>Note</b><span>${esc(n.text)}</span><div class="row gap"><button class="link" data-a="delNote" data-id="${n.id}">Delete</button></div></div>`),
    ...(e.weight ? [`<div class="item"><b>Body weight</b><span>${kg(e.weight.kg)}</span></div>`] : [])
  ];
  return `<h1>Calendar</h1><div class="cols"><div><div class="seg" role="group" aria-label="Calendar view"><button data-a="calMode" data-k="month" aria-pressed="${!week}">Month</button><button data-a="calMode" data-k="week" aria-pressed="${week}">Week</button></div>
  <div class="calh"><button class="link" data-a="calNav" data-d="-1" aria-label="Previous ${week ? 'week' : 'month'}">‹</button><b>${week ? `${fmt(days[0], { day: 'numeric', month: 'short' })} to ${fmt(days[6], { day: 'numeric', month: 'short' })}` : fmt(`${y}-${String(m).padStart(2, '0')}-01`, { month: 'long', year: 'numeric' })}</b><button class="link" data-a="calNav" data-d="1" aria-label="Next ${week ? 'week' : 'month'}">›</button></div>
  ${week ? `<div class="list">${weekList}</div>` : `<div class="cal"><em>M</em><em>T</em><em>W</em><em>T</em><em>F</em><em>S</em><em>S</em>${grid}</div>
  <p class="small muted legend"><i class="m lift"></i> Strength <i class="m act"></i> Activity <i class="m rest"></i> Rest logged</p>`}
  </div><div><p class="eyebrow">${fmt(sel)}</p>${items.length ? `<div class="list">${items.join('')}</div>` : `<p class="muted">${sel > t ? 'Nothing planned.' : 'No data for this day.'}</p>`}
  <div class="row gap"><button class="btn ghost" data-a="logActivity" data-date="${sel}">Add activity</button><button class="btn ghost" data-a="logWeight" data-date="${sel}">Add weight</button></div></div></div>`;
}

/* ---------- progress ---------- */
function progressView() {
  const t = today(), ws = [...S.weights].sort((a, b) => a.date.localeCompare(b.date)), rv = L.weeklyReview(S, EX, MUSCLE_ORDER, t, S.priorities);
  const lifts = [...L.liftDates(S)];
  const weeks = [3, 2, 1, 0].map(k => { const end = L.addDays(t, -7 * k), start = L.addDays(end, -6); return lifts.filter(d => d >= start && d <= end).length; });
  const pbs = L.personalBests(S, EX), exRows = ALLEX.map(e => ({ e, last: L.lastPerformance(S, e.id), n: pbs.filter(p => p.exId === e.id).length })).filter(x => x.last);
  const avg7 = (() => { const v = ws.filter(x => L.diffDays(x.date, t) < 7 && x.date <= t).map(x => x.kg); return v.length >= 2 ? Math.round(v.reduce((a, b) => a + b, 0) / v.length * 10) / 10 : null; })();
  const ins = L.insights(S, EX);
  return `<h1>Progress</h1><div class="cols"><div>
  <div class="card"><p class="eyebrow">Last 7 days</p>${rv ? `<div class="stats"><div><b>${rv.liftDays}</b><span>lifting days</span></div><div><b>${rv.minutes}</b><span>activity min</span></div><div><b>${rv.rests}</b><span>rest days logged</span></div></div>
    ${rv.observations.length ? `<ul class="obs">${rv.observations.map(o => `<li>${esc(o)}</li>`).join('')}</ul>` : ''}<p class="act"><b>One thing:</b> ${esc(rv.action)}</p>` : '<p class="muted">Your weekly review appears once you have logged a session or some activity this week.</p>'}</div>
  <div class="card"><p class="eyebrow">Body weight</p>${ws.length ? `<p class="stat">${kg(ws[ws.length - 1].kg)} <span class="small muted">${short(ws[ws.length - 1].date)}${avg7 != null ? ` · 7 day average ${avg7} kg` : ''}${S.goal.targetWeight ? ' · target ' + esc(S.goal.targetWeight) : ''}</span></p>${lineChart(ws.slice(-60), p => p.kg, p => `${p.kg} kg`, 'Body weight')}` : '<p class="muted">No weigh ins yet.</p>'}<button class="btn ghost" data-a="logWeight">Log weight</button></div>
  ${measureCard()}${photoCard()}
  </div><div>
  ${balanceCard()}
  <div class="card"><p class="eyebrow">Strength</p>${exRows.length ? `<div class="list">${exRows.map(({ e, last, n }) => `<button class="item" data-a="openEx" data-id="${e.id}"><b>${esc(e.name)}${n ? ` <span class="badge">${n} best${n > 1 ? 's' : ''}</span>` : ''}</b><span>${short(last.date)}: ${last.sets.map(s => setText(s, e)).join(', ')}</span></button>`).join('')}</div>` : '<p class="muted">Appears once you have logged real sessions. Nothing is estimated or made up.</p>'}</div>
  <div class="card"><p class="eyebrow">Insights</p>${ins.length ? ins.map(i => `<p><b>${esc(i.title)}.</b> ${esc(i.text)} <span class="small muted">Based on ${i.n} sessions. A possible pattern, not proof of cause.</span></p>`).join('') : '<p class="muted">Insights need at least 3 sessions with the same kind of check in data. Nothing is guessed in the meantime.</p>'}</div>
  <div class="card"><p class="eyebrow">Strength sessions, last 4 weeks</p><div class="bars">${weeks.map((n, i) => `<div><i style="height:${8 + n * 12}px"></i><b>${n}</b><span>${i === 3 ? 'This wk' : `${3 - i} wk ago`}</span></div>`).join('')}</div><p class="small muted">Rest days are never counted against you.</p></div>
  </div></div>`;
}

const MEASURES = [['waist', 'Waist'], ['chest', 'Chest'], ['arm', 'Upper arm'], ['thigh', 'Thigh']];
// Lengths are always stored in cm. Inches are only for entry and display.
const LU = () => S.settings.lengthUnit === 'in' ? 'in' : 'cm';
const toUnit = cm => LU() === 'in' ? Math.round(cm / 2.54 * 10) / 10 : Math.round(cm * 10) / 10;
const fromUnit = v => LU() === 'in' ? Math.round(v * 2.54 * 10) / 10 : v;
const ageNum = () => { const m = String(S.profile.age || '').match(/\d+/); return m ? +m[0] : null; };
function measureCard() {
  const ms = [...S.measurements].sort((a, b) => a.date.localeCompare(b.date));
  const row = (k, l, conv, unit) => { const v = ms.filter(x => x[k] != null); if (!v.length) return ''; const last = v[v.length - 1], first = v[0], d = Math.round((conv(last[k]) - conv(first[k])) * 10) / 10;
    return `<div class="mrow"><span>${l}</span><b>${conv(+last[k])} ${unit}</b><span class="small muted">${v.length > 1 ? `${d > 0 ? '+' : ''}${d} since ${short(first.date)}` : short(last.date)}</span></div>`; };
  const sizes = MEASURES.map(([k, l]) => row(k, l, toUnit, LU())).join(''), folds = SKINFOLDS.map(([k, l]) => row('sf_' + k, l, v => +v, 'mm')).join('');
  const bfs = ms.map(m => ({ date: m.date, own: m.bf, est: L.bodyFatEstimate(m, ageNum()) })).filter(x => x.own != null || x.est), lastBf = bfs[bfs.length - 1];
  return `<div class="card"><p class="eyebrow">Measurements</p>${sizes || '<p class="muted">None yet. Waist, chest, upper arm and thigh, taken every 4 weeks or so.</p>'}
    ${folds ? `<p class="eyebrow">Skinfolds</p>${folds}` : ''}
    ${lastBf ? `<div class="mrow"><span>Body fat</span><b>${lastBf.own != null ? `${+lastBf.own}%` : `about ${lastBf.est.pct}%`}</b><span class="small muted">${lastBf.own != null ? 'your own figure' : `estimate, ${lastBf.est.method} calliper formula`}, ${short(lastBf.date)}</span></div>` : ''}
    <button class="btn ghost" data-a="monthly">Add measurements and photos</button></div>`;
}
function photoCard() {
  if (ui.noPhotos) return '<div class="card"><p class="eyebrow">Photos</p><p class="muted">Photo storage is not available in this browser.</p></div>';
  const ps = ui.photos.filter(p => p.pose === ui.pose);
  if (!ui.photos.length) return '<div class="card"><p class="eyebrow">Photos</p><p class="muted">No progress photos yet. They stay on this phone and are never uploaded.</p></div>';
  const cmp = ps.find(p => p.id === ui.cmp) || ps[0], latest = ps[ps.length - 1];
  const fig = p => `<figure><img src="${photoUrl(p)}" alt="${esc(ui.pose)} photo, ${fmt(p.date, { day: 'numeric', month: 'long', year: 'numeric' })}"><figcaption>${short(p.date)} <button class="link" data-a="delPhotoAsk" data-id="${p.id}" aria-label="Delete photo from ${short(p.date)}">Delete</button></figcaption></figure>`;
  return `<div class="card"><p class="eyebrow">Photos</p><div class="seg" role="group" aria-label="Pose">${[['front', 'Front'], ['side', 'Side'], ['back', 'Back']].map(([k, l]) => `<button data-a="pose" data-k="${k}" aria-pressed="${ui.pose === k}">${l}</button>`).join('')}</div>
    ${ps.length ? `<div class="pcmp">${fig(cmp)}${latest.id !== cmp.id ? fig(latest) : ''}</div>${ps.length > 2 ? `<label class="f"><span>Compare latest with</span><select data-c="cmp">${opt(ps.slice(0, -1).map(p => [p.id, fmt(p.date, { day: 'numeric', month: 'short', year: 'numeric' })]), cmp.id)}</select></label>` : ''}` : '<p class="muted">No photos for this pose yet.</p>'}
    <p class="small muted">Private to this phone. Not included in the normal backup. Body fat is never estimated from photos.</p></div>`;
}
function balanceCard() {
  const b = L.balance(S, EX, MUSCLE_ORDER, today(), ui.balDays, S.priorities);
  if (!b.rows.length) return '<div class="card"><p class="eyebrow">Muscle balance</p><p class="muted">Appears once you have logged sessions.</p></div>';
  const rank = { 'very-high': 5, 'high': 4, 'medium-high': 3, 'medium': 2, 'maintain': 1 };
  const sorted = [...b.rows].sort((x, y) => (rank[y.priority] || 0) - (rank[x.priority] || 0) || MUSCLE_ORDER.indexOf(x.muscle) - MUSCLE_ORDER.indexOf(y.muscle));
  const pr = sorted.filter(r => r.priority), rest = sorted.filter(r => !r.priority);
  const row = r => `<button class="brow ${r.flag ? 'flag' : ''}" data-a="muscle" data-m="${r.muscle}"><span>${r.muscle}${r.priority ? ` <span class="badge">${PRIO[r.priority]}</span>` : ''}${r.flag ? ' <span class="badge warn">Low for a priority</span>' : ''}${r.limited ? ' <span class="badge">Restricted</span>' : ''}</span><span class="bar" aria-hidden="true"><i style="width:${Math.min(100, r.perWeek * 7)}%"></i></span><b>${r.perWeek}</b></button>`;
  const heat = Object.fromEntries(b.rows.map(r => [r.muscle, Math.min(1, r.perWeek / 10)]));
  return `<div class="card"><p class="eyebrow">Muscle balance</p><div class="seg" role="group" aria-label="Period">${[7, 14, 28].map(n => `<button data-a="balDays" data-k="${n}" aria-pressed="${ui.balDays === n}">${n} days</button>`).join('')}</div>
    <div class="figs sm">${muscleFigure('front', { heat, tap: true })}${muscleFigure('back', { heat, tap: true })}</div>
    <p class="small muted">Sets per week over ${b.span} days. A main target counts 1 per set and a helper counts half. Around 10 hard sets a week is a common guide for growth, not a rule, and restrictions come first.</p>
    ${pr.length ? `<div class="blist">${pr.map(row).join('')}</div>` : '<p class="small muted">Set muscle priorities in Profile and goal to see them first here.</p>'}
    <details><summary>${pr.length ? 'Other muscles' : 'All muscles'}</summary><div class="blist">${rest.map(row).join('')}</div></details></div>`;
}

/* ---------- profile ---------- */
function profileView() {
  const sub = ui.sub;
  if (!sub) {
    const rows = [['me', 'Profile and goal', S.goal.name || 'Your details and current goal'], ['body', 'My Body', `${S.body.length} record${S.body.length === 1 ? '' : 's'}`], ['guidance', 'Professional guidance', `${S.guidance.filter(g => g.status === 'current').length} current`], ['equipment', 'Equipment', S.equipment.profiles[S.equipment.active].name], ['settings', 'Preferences', 'Rest timers and weight increments'], ['data', 'Data and backups', 'Import, export, restore']];
    return `<h1>Profile</h1><div class="list g2">${rows.map(([k, l, d]) => `<button class="item" data-a="sub" data-k="${k}"><b>${l}</b><span>${esc(d)}</span></button>`).join('')}</div>
    <p class="small muted">Everything is stored on this device only. Export a backup regularly.</p>`;
  }
  const back = '<button class="back" data-a="sub" data-k="">‹ Profile</button>';
  if (sub === 'me') { const p = S.profile, g = S.goal; return `${back}<h1>Profile and goal</h1><div class="card">
      ${['name:Name', 'age:Age', 'height:Height (cm)', 'startWeight:Starting weight (kg)', 'experience:Training experience', 'frequency:Preferred sessions per week', 'duration:Preferred session length'].map(x => { const [k, l] = x.split(':'); return `<label class="f"><span>${l}</span><input data-c="pField" data-o="profile" data-k="${k}" value="${esc(p[k] || '')}"></label>`; }).join('')}</div>
      <div class="card"><p class="eyebrow">Current goal</p>${['name:Goal name', 'targetDate:Target date', 'targetWeight:Target weight'].map(x => { const [k, l] = x.split(':'); return `<label class="f"><span>${l}</span><input data-c="pField" data-o="goal" data-k="${k}" value="${esc(g[k] || '')}"></label>`; }).join('')}
      <label class="f"><span>Priority notes</span><textarea rows="5" data-c="pField" data-o="goal" data-k="priorities">${esc(g.priorities || '')}</textarea></label>
      <label class="f"><span>Notes</span><textarea rows="3" data-c="pField" data-o="goal" data-k="notes">${esc(g.notes || '')}</textarea></label></div>
      <div class="card"><p class="eyebrow">Muscle priorities</p><p class="small muted">Used by muscle balance and the weekly review.</p><div class="g2f">${MUSCLE_ORDER.map(m => `<label class="f"><span>${m}</span><select data-c="prio" data-m="${m}">${opt(PRIORITY_LEVELS, S.priorities[m] || '')}</select></label>`).join('')}</div></div>`; }
  if (sub === 'body') { const order = { active: 0, improving: 1, historical: 2, resolved: 3 }; const recs = [...S.body].sort((a, b) => order[a.status] - order[b.status]);
    return `${back}<h1>My Body</h1><p class="small muted">Your own record of history and symptoms. It is not a diagnosis, and nothing here means an exercise is safe.</p><div class="cols"><div>
    <div class="seg" role="group" aria-label="Body view"><button data-a="bodyView" data-k="front" aria-pressed="${ui.bodyView === 'front'}">Front</button><button data-a="bodyView" data-k="back" aria-pressed="${ui.bodyView === 'back'}">Back</button></div>
    <div class="figs one">${injuryFigure(ui.bodyView, S.body)}</div><p class="small muted legend"><i class="m sact"></i> Active <i class="m simp"></i> Improving <i class="m shist"></i> Historical. Tap a spot to view or add.</p>
    </div><div><button class="btn" data-a="editBody">Add record</button>
    ${recs.length ? `<div class="list">${recs.map(b => `<button class="item" data-a="editBody" data-id="${b.id}"><b>${esc(b.side && !/Not|Both/.test(b.side) ? b.side + ' ' : '')}${esc(b.area)} <span class="badge ${b.status === 'active' ? 'warn' : ''}">${b.status}</span></b><span>${esc(b.title || '')}</span><span class="small muted">Updated ${short(b.updated || b.date)}</span></button>`).join('')}</div>` : '<p class="muted">No records yet.</p>'}</div></div>`; }
  if (sub === 'guidance') return `${back}<h1>Professional guidance</h1><p class="small muted">Advice from your physio or therapist, kept separate from anything the app suggests.</p><button class="btn" data-a="editGuide">Add guidance</button>
    ${S.guidance.length ? `<div class="list">${S.guidance.map(g => `<button class="item" data-a="editGuide" data-id="${g.id}"><b>${esc(g.source || 'Guidance')} <span class="badge">${esc(g.status)}</span></b><span>${esc(g.text)}</span><span class="small muted">${short(g.date)}</span></button>`).join('')}</div>` : '<p class="muted">Nothing recorded yet.</p>'}`;
  if (sub === 'equipment') { const pr = S.equipment.profiles[S.equipment.active]; return `${back}<h1>Equipment</h1><label class="f"><span>Where are you training?</span><select data-c="eqActive">${opt(Object.entries(S.equipment.profiles).map(([k, v]) => [k, v.name]), S.equipment.active)}</select></label>
    <div class="card">${EQUIPMENT.map(([k, l]) => `<label class="check"><input type="checkbox" data-c="eqItem" data-k="${k}" ${pr.items.includes(k) ? 'checked' : ''}><span>${l}</span></label>`).join('')}</div>`; }
  if (sub === 'settings') { const st = S.settings; return `${back}<h1>Preferences</h1><div class="card">
    <label class="check"><input type="checkbox" data-c="setting" data-k="autoRest" ${st.autoRest ? 'checked' : ''}><span>Start rest timer after each set</span></label>
    <label class="check"><input type="checkbox" data-c="setting" data-k="checkin" ${st.checkin !== false ? 'checked' : ''}><span>Offer a quick check in before workouts</span></label>
    <label class="check"><input type="checkbox" data-c="setting" data-k="restSound" ${st.restSound !== false ? 'checked' : ''}><span>Sound when rest ends</span></label>
    <label class="f"><span>Rest after compound sets (seconds)</span><input type="number" inputmode="numeric" data-c="setting" data-k="restCompound" value="${st.restCompound}"></label>
    <label class="f"><span>Rest after isolation sets (seconds)</span><input type="number" inputmode="numeric" data-c="setting" data-k="restIsolation" value="${st.restIsolation}"></label></div>
    <div class="card"><p class="eyebrow">Smallest weight step (kg)</p>${[['barbell', 'Barbell, total'], ['dumbbell', 'Dumbbell, each'], ['machine', 'Machines'], ['cable', 'Cables']].map(([k, l]) => `<label class="f"><span>${l}</span><input type="number" inputmode="decimal" step="any" data-c="incr" data-k="${k}" value="${st.increments[k]}"></label>`).join('')}</div>
    <div class="card"><p class="eyebrow">Reminders on Today</p>${[['nextDay', 'Day after check in'], ['weekly', 'Weekly check in'], ['monthly', 'Monthly measurements and photos'], ['lighter', 'Lighter session suggestions'], ['evening', 'Evening activity question'], ['rehab', 'Rehab checklist']].map(([k, l]) => `<label class="check"><input type="checkbox" data-c="prompt" data-k="${k}" ${P()[k] !== false ? 'checked' : ''}><span>${l}</span></label>`).join('')}
    <p class="small muted">These show when you open the app. Phone notifications need a server, so this app does not send them.</p></div>`; }
  const backs = Store.listBackups();
  return `${back}<h1>Data and backups</h1>
  <div class="card"><p class="eyebrow">Import trainer update</p><p class="small muted">Copy the prompt into ChatGPT with your notes, then paste its reply here. You will see a preview before anything changes.</p><button class="btn ghost" data-a="gptPrompt">Copy the ChatGPT prompt</button>
    <textarea id="importText" rows="4" placeholder="Paste update here"></textarea><div class="row gap"><button class="btn" data-a="importPaste">Preview update</button><label class="btn ghost filebtn">Choose file<input type="file" accept=".json,application/json,text/plain" data-c="importFile" hidden></label></div>
    ${S.undo ? `<button class="btn ghost" data-a="undoAsk">Reverse last update: ${esc(S.undo.label)}</button>` : ''}</div>
  <div class="card"><p class="eyebrow">Backup</p><button class="btn" data-a="export">Export all my data</button><p class="small muted">Saves one file with everything except photos. Keep it somewhere safe, such as iCloud Drive. To restore, choose that file above.</p>${ui.photos.length ? `<button class="btn ghost" data-a="exportPhotos">Save my ${ui.photos.length} photo${ui.photos.length > 1 ? 's' : ''}</button>` : ''}
    ${backs.length ? `<p class="small">Automatic daily snapshots on this device:</p><div class="list">${backs.map(d => `<button class="item" data-a="restoreAsk" data-d="${d}"><b>${fmt(d)}</b><span>Tap to restore</span></button>`).join('')}</div>` : ''}</div>
  ${S.audit.length ? `<details><summary>Change history</summary>${S.audit.slice(0, 20).map(a => `<p class="small muted">${new Date(a.at).toLocaleString('en-GB', { timeZone: L.TZ })}: ${esc(a.what)}</p>`).join('')}</details>` : ''}
  <div class="card"><button class="btn danger" data-a="wipeAsk">Delete all data on this device</button></div>
  <p class="small muted">Version 0.7 No account, no server, no AI. Nothing leaves this phone.</p>`;
}

/* ---------- actions ---------- */
function startWorkout(w) { S.active = w; ui.inWorkout = true; ui.hint = ''; closeSheet(); commit(); window.scrollTo(0, 0); }
function activityForm(a) {
  return `${select('Activity', 'type', ACTIVITY_TYPES.map(x => [x[0], x[1]]), a.type)}${field('Date', 'date', a.date, 'date')}
  <div class="row gap">${field('Minutes', 'duration', a.duration ?? '', 'number', 'inputmode="numeric"')}${field('Distance (km)', 'distance', a.distance ?? '', 'number', 'inputmode="decimal" step="any"')}</div>
  ${select('Intensity', 'intensity', ['', 'Easy', 'Moderate', 'Hard'], a.intensity || '')}${area('Notes (optional)', 'notes', a.notes || '')}<input type="hidden" name="id" value="${a.id || ''}">`;
}
function importObj(obj) {
  const kind = Store.validate(obj);
  ui.pending = obj;
  if (kind === 'backup') return openSheet('Restore this backup?', `<p class="muted">Exported ${esc(new Date(obj.exportedAt).toLocaleString('en-GB'))}. It holds ${obj.state.workouts.length} workouts and ${obj.state.activities.length} activities. This replaces everything currently on this device.</p>`, [{ label: 'Replace my data', a: 'applyBackup', cls: 'danger' }]);
  const lines = Store.previewUpdate(S, obj, ALLEX);
  if (!lines.length) throw new Error('That update has nothing in it.');
  openSheet(obj.label || 'Trainer update', `<p class="muted">This will change:</p><ul>${lines.map(l => `<li>${esc(l)}</li>`).join('')}</ul><p class="small muted">Workout history is never touched. You can reverse this afterwards.</p>`, [{ label: 'Apply update', a: 'applyUpdate' }]);
}

function beginSession(session, opts) {
  ui.pendingStart = { session, opts };
  if (S.settings.checkin === false) return launch(null);
  openSheet('Quick check in', `<p class="small muted">Optional. Tap what applies, or skip.</p>${picker('Mind', 'mental', ONE5, null)}${picker('Body', 'physical', ONE5, null)}<p class="small muted scale">1 is poor, 5 is excellent</p>${picker('Sleep', 'sleep', ['Poor', 'OK', 'Good'], null)}${picker('Anything sore?', 'areas', BODY_AREAS.filter(a => a !== 'Other'), [], true)}`,
    [{ label: 'Start workout', a: 'startChecked' }, { label: 'Skip check in', a: 'startNow', cls: 'ghost' }]);
}
function launch(checkin) {
  const { session, opts, adapted, choices = {} } = ui.pendingStart; ui.pendingStart = null;
  const tired = checkin && ((checkin.physical && +checkin.physical <= 2) || checkin.sleep === 'Poor');
  const w = L.buildWorkout(S, session, EX, S.settings, 'programme', { ...opts, hold: opts.hold || !!tired });
  if (checkin) w.checkin = checkin;
  if (opts.deload) w.deload = true;
  if (adapted?.length) w.adapted = adapted;
  for (const it of w.items) {
    const hit = (EX[it.exId].areas || []).find(a => (checkin?.areas || []).includes(a));
    if (choices[it.exId]) { if (choices[it.exId] === 'light') { L.lighten(it, S.settings.increments[EX[it.exId].load] || 2.5); it.why = 'About 80% today, as you chose to go lighter.'; } delete it.caution; } // already decided in the preview
    else if (hit && !it.caution) it.caution = hit;
  }
  startWorkout(w);
  if (tired && !opts.deload) toast('Holding weights steady today');
}
function editSheet() {
  const w = ui.editW;
  openSheet(`Edit ${w.name}`, `<p class="small muted">${fmt(w.date)}. Change weights or reps, tick Remove to delete a set.</p>${w.items.map((it, i) => { const e = EX[it.exId] || { name: it.exId, load: 'dumbbell' }; return `<div class="card"><b>${esc(e.name)}</b>
    ${it.sets.map((x, k) => `<div class="erow"><span class="n">${k + 1}</span>${e.load === 'bodyweight' ? '' : `<label class="f"><span>kg</span><input name="w_${i}_${k}" type="number" inputmode="decimal" step="any" value="${x.w ?? ''}"></label>`}<label class="f"><span>Reps</span><input name="r_${i}_${k}" type="number" inputmode="numeric" value="${x.reps ?? ''}"></label><label class="check"><input type="checkbox" name="x_${i}_${k}" ${x.remove ? 'checked' : ''}><span>Remove</span></label></div>`).join('')}
    <button class="link" data-a="editAddSet" data-i="${i}">Add a set</button></div>`; }).join('')}`, [{ label: 'Save changes', a: 'editSave' }]);
}
function readEdit() {
  const f = form();
  ui.editW.items.forEach((it, i) => it.sets.forEach((x, k) => {
    if (`w_${i}_${k}` in f) x.w = num(f[`w_${i}_${k}`]);
    if (`r_${i}_${k}` in f) { const r = num(f[`r_${i}_${k}`]); if (r !== x.reps) { delete x.l; delete x.r; } x.reps = r; }
    x.remove = !!f[`x_${i}_${k}`];
  }));
}
function gptPromptText() {
  return `You are helping me update my training app, Ollie's Trainer. Using my notes below (and anything earlier in this chat), reply with ONE JSON code block in exactly this format and nothing else. Only include the parts that should change. Never invent injuries, results or advice I have not given you. If something is unclear, ask me before writing the JSON.

{
  "type": "ollies-trainer-update",
  "label": "Short description of this update",
  "programme": [
    {"op": "set", "session": 1, "exercise": "bench", "sets": [3, 3], "reps": [8, 10], "note": "optional"},
    {"op": "add", "session": 1, "exercise": "reverse-fly", "sets": [2, 3], "reps": [12, 15]},
    {"op": "remove", "session": 1, "exercise": "tri-pushdown"},
    {"op": "replace", "session": 1, "exercise": "tri-pushdown", "with": "db-curl"},
    {"op": "rename", "session": 1, "name": "New session name"}
  ],
  "newExercises": [{"name": "Exercise name", "primary": ["Chest"], "secondary": [], "needs": ["cable"], "load": "cable", "kind": "isolation", "unilateral": false, "areas": ["Shoulder"]}],
  "exercises": {"bench": {"tolerance": "Currently testing", "cues": "Personal technique notes", "reference": 60}},
  "body": [{"area": "Knee", "side": "Left", "status": "active", "title": "Short summary", "notes": "What happened", "triggers": "What makes it worse", "helps": "What helps"}],
  "bodyUpdates": [{"area": "Knee", "side": "Left", "status": "improving"}],
  "guidance": [{"source": "Who gave it", "text": "The advice", "status": "current", "supersedes": "a few words from the older advice it replaces"}],
  "rehab": [{"name": "Exercise", "detail": "How to do it", "frequency": "Daily"}],
  "priorities": {"Side delts": "very-high"},
  "goal": {"name": "Goal name", "targetDate": "July 2027", "targetWeight": "80 to 81 kg", "notes": "Notes"}
}

Rules:
- "session" is the session number below. "exercise" and "with" use the exercise id below, or the exact name of a new exercise added in the same update.
- "sets" and "reps" are [lowest, highest]. Weights are in kg. "reference" is kg total for a barbell, or kg per dumbbell.
- Only use the values listed below.

Sessions:
${S.programme.sessions.map((s, i) => `${i + 1}. ${s.name}: ${s.items.map(it => EX[it.exId]?.name || it.exId).join(', ')}`).join('\n')}

Exercise ids:
${shown().map(e => `${e.id} = ${e.name}`).join('\n')}

Muscles: ${MUSCLE_ORDER.join(', ')}
Body areas: ${BODY_AREAS.join(', ')}
Sides: ${SIDES.join(', ')}
Statuses: ${STATUSES.join(', ')}
Tolerance: ${TOLERANCES.filter(t => t !== 'Not set').join(', ')}
Priority levels: ${PRIORITY_LEVELS.filter(p => p[0]).map(p => p[0]).join(', ')}
Equipment ids: ${EQUIPMENT.map(e => e[0]).join(', ')}
Load types: ${LOADS.map(l => l[0]).join(', ')}
Rehab frequency: Daily, Most days, Twice a week, Weekly, As needed
Guidance status: current, needs confirming, superseded, historical

My notes:
`;
}

function describe(r) {
  const day = r.when === -1 ? ' yesterday' : '';
  if (r.kind === 'set') { const it = curItem(), e = info(it.exId), k = r.index ?? it.sets.findIndex(x => !x.done), cur = it.sets[k] || it.sets[it.sets.length - 1] || {}; const w = r.w ?? cur.w, reps = r.reps ?? cur.reps;
    return `${e.name}, set ${(k < 0 ? it.sets.length : k) + 1}: ${e.load === 'bodyweight' || !w ? '' : `${+w} kg × `}${reps ?? '?'} reps${r.discomfort ? `. Discomfort: ${[r.discomfort.side, r.discomfort.area].filter(x => !/Not app/.test(x)).join(' ').toLowerCase()}` : ''}`; }
  if (r.kind === 'addSet') return 'Add another set to this exercise';
  if (r.kind === 'skip') return 'Skip this exercise';
  if (r.kind === 'rest') return `Start a rest timer for ${r.seconds >= 60 ? `${Math.floor(r.seconds / 60)} min${r.seconds % 60 ? ' ' + r.seconds % 60 + ' s' : ''}` : r.seconds + ' seconds'}`;
  if (r.kind === 'weight') return `Body weight${day}: ${r.kg} kg`;
  if (r.kind === 'activity') return `${ACT[r.type].name}${day}${r.duration ? `, ${r.duration} min` : ''}${r.distance ? `, ${r.distance} km` : ''}${r.intensity ? `, ${r.intensity.toLowerCase()}` : ''}`;
  if (r.kind === 'discomfort') return `${S.active && ui.inWorkout ? 'Discomfort on this exercise' : 'Note' + day}: ${[r.side, r.area].filter(x => !/Not app/.test(x)).join(' ').toLowerCase()}${r.type !== 'Unspecified' ? ', ' + r.type.toLowerCase() : ''}`;
  return `Save as a note${day}`;
}

const A = {
  tab(d) { ui.tab = d.k; ui.sub = ui.exId = ui.sessionId = ui.tsub = null; render(); },
  tsub(d) { ui.tsub = d.k; ui.muscle = null; render(); },
  muscle(d) { const stay = ui.tab === 'train' && ui.tsub === 'muscles' && !ui.exId; ui.tab = 'train'; ui.tsub = 'muscles'; ui.exId = null; ui.muscle = d.m; ui.keepScroll = stay; render(); if (stay && innerWidth < 600) document.getElementById('mpanel')?.scrollIntoView({ behavior: 'smooth', block: 'start' }); },
  pt(d, el) { const c = el.closest('.chart'); c.querySelectorAll('.pt.on').forEach(x => x.classList.remove('on')); el.previousElementSibling?.classList.add('on'); c.querySelector('.chartread').textContent = d.t; },
  pose(d) { ui.pose = d.k; ui.cmp = null; ui.keepScroll = true; render(); },
  balDays(d) { ui.balDays = +d.k; ui.keepScroll = true; render(); },
  bodyView(d) { ui.bodyView = d.k; ui.keepScroll = true; render(); },
  bodySpot(d) {
    const recs = S.body.filter(b => b.area === d.area && (b.side === d.side || /Both|Not app/.test(b.side || '') || d.side === 'Not applicable'));
    openSheet(`${d.side === 'Not applicable' ? '' : d.side + ' '}${d.area}`, recs.length ? `<div class="list">${recs.map(b => `<button class="item" data-a="editBody" data-id="${b.id}"><b>${esc(b.title || b.area)} <span class="badge ${b.status === 'active' ? 'warn' : ''}">${b.status}</span></b><span class="small muted">${esc(b.side || '')} · updated ${short(b.updated || b.date)}</span></button>`).join('')}</div>` : '<p class="muted">Nothing recorded here.</p>',
      [{ label: 'Add a record here', a: 'editBody', d: `data-area="${esc(d.area)}" data-side="${esc(d.side)}"` }]);
  },
  rehabTick(d) { const i = S.rehabLog.findIndex(l => l.id === d.id && l.date === today()); if (i >= 0) S.rehabLog.splice(i, 1); else S.rehabLog.push({ id: d.id, date: today() }); ui.keepScroll = true; commit(); },
  rehabToggle(d) { const r = S.rehab.find(x => x.id === d.id); r.active = !r.active; ui.keepScroll = true; commit(); },
  editRehab(d) {
    const r = S.rehab.find(x => x.id === d.id) || { frequency: 'Daily', active: true };
    openSheet(r.id ? 'Edit rehab exercise' : 'New rehab exercise', `${field('Name', 'name', r.name || '')}${area('How to do it', 'detail', r.detail || '')}${select('How often', 'frequency', ['Daily', 'Most days', 'Twice a week', 'Weekly', 'As needed'], r.frequency)}${field('From (optional)', 'source', r.source || '')}<label class="check"><input type="checkbox" name="active" ${r.active ? 'checked' : ''}><span>Switched on</span></label><input type="hidden" name="id" value="${r.id || ''}">`,
      [{ label: 'Save', a: 'saveRehab' }, ...(r.id ? [{ label: 'Delete', a: 'delRehab', d: `data-id="${r.id}"`, cls: 'danger' }] : [])]);
  },
  saveRehab() { const f = form(); if (!f.name) return toast('Add a name'); const { id, ...rec } = f, ex = S.rehab.find(x => x.id === id); if (ex) Object.assign(ex, rec); else S.rehab.push({ id: L.uid(), ...rec }); closeSheet(); commit(); },
  delRehab(d) { S.rehab = S.rehab.filter(x => x.id !== d.id); S.rehabLog = S.rehabLog.filter(l => l.id !== d.id); closeSheet(); commit(); },
  weekly() {
    const rv = L.weeklyReview(S, EX, MUSCLE_ORDER, today(), S.priorities), recentW = S.weights.some(w => L.diffDays(w.date, today()) <= 3 && w.date <= today());
    openSheet('Weekly check in', `${rv ? `<div class="card"><div class="stats"><div><b>${rv.liftDays}</b><span>lifting days</span></div><div><b>${rv.minutes}</b><span>activity min</span></div><div><b>${rv.rests}</b><span>rest days</span></div></div>${rv.observations.length ? `<ul class="obs">${rv.observations.map(o => `<li>${esc(o)}</li>`).join('')}</ul>` : ''}<p class="act"><b>One thing:</b> ${esc(rv.action)}</p></div>` : ''}
      ${recentW ? '' : field('Morning weight (kg, optional)', 'kg', '', 'number', 'inputmode="decimal" step="any"')}${picker('Overall recovery this week', 'recovery', ['Poor', 'OK', 'Good'], null)}${picker('Symptoms compared with last week', 'symptoms', ['Better', 'Same', 'Worse', 'None'], null)}${area('Anything else? (optional)', 'notes')}`, [{ label: 'Save', a: 'saveWeekly' }]);
  },
  saveWeekly() { const f = form(), v = num(f.kg); if (v != null) { if (!(v > 20 && v < 300)) return toast('Enter a weight in kg'); S.weights = S.weights.filter(x => x.date !== today()); S.weights.push({ date: today(), kg: v }); }
    S.checkins.weekly.push({ date: today(), recovery: picked('recovery'), symptoms: picked('symptoms'), notes: f.notes || '' }); closeSheet(); commit(); toast('Saved. See Progress for the full picture.'); },
  weeklySkip() { S.checkins.weekly.push({ date: today(), skipped: true }); ui.keepScroll = true; commit(); },
  monthly() {
    ui.newPhotos = {};
    const last = [...S.measurements].sort((a, b) => a.date.localeCompare(b.date)).pop() || {};
    const lastOf = k => [...S.measurements].filter(m => m[k] != null).sort((a, b) => a.date.localeCompare(b.date)).pop()?.[k];
    openSheet('Progress check in', `<p class="small muted">All optional. Fill in only what you measured today.</p>
      <div class="seg" role="group" aria-label="Tape unit"><button data-a="lengthUnit" data-k="cm" aria-pressed="${LU() === 'cm'}">cm</button><button data-a="lengthUnit" data-k="in" aria-pressed="${LU() === 'in'}">inches</button></div>
      <p class="eyebrow">Tape</p><p class="small muted">Same time of day, relaxed, tape level.</p><div class="g2f">${MEASURES.map(([k, l]) => { const v = lastOf(k); return field(`${l} (${LU()})`, k, '', 'number', `inputmode="decimal" step="any" placeholder="${v != null ? 'Last ' + toUnit(v) : ''}"`); }).join('')}</div>
      <details ${S.measurements.some(m => Object.keys(m).some(k => k.startsWith('sf_'))) ? 'open' : ''}><summary>Callipers (mm)</summary><p class="small muted">Right side, pinch twice and use the average. Back means just below the shoulder blade. A body fat estimate needs chest, abdomen and thigh, or all 7 sites.</p>
      <div class="g2f">${SKINFOLDS.map(([k, l]) => { const v = lastOf('sf_' + k); return field(`${l} (mm)`, 'sf_' + k, '', 'number', `inputmode="decimal" step="any" placeholder="${v != null ? 'Last ' + v : ''}"`); }).join('')}</div>
      ${field('Body fat %, if your callipers or scales gave one', 'bf', '', 'number', 'inputmode="decimal" step="any"')}</details>
      <p class="eyebrow">Photos</p><p class="small muted">Same spot, light and pose each time makes comparisons fair.</p><div class="photopick">${[['front', 'Front'], ['side', 'Side'], ['back', 'Back']].map(([k, l]) => `<label class="btn ghost filebtn" id="pp-${k}">${l}<input type="file" accept="image/*" data-c="photoPick" data-k="${k}" hidden></label>`).join('')}</div>`, [{ label: 'Save', a: 'saveMonthly' }]);
  },
  async saveMonthly() {
    const f = form(), rec = { date: today() }; let any = false;
    for (const [k] of MEASURES) { let v = num(f[k]); if (v != null) { v = fromUnit(v); if (!(v > 10 && v < 250)) return toast(`Check the measurements are in ${LU() === 'in' ? 'inches' : 'cm'}`); rec[k] = v; any = true; } }
    for (const [k] of SKINFOLDS) { const v = num(f['sf_' + k]); if (v != null) { if (!(v >= 1 && v <= 80)) return toast('Calliper readings should be in mm, between 1 and 80'); rec['sf_' + k] = v; any = true; } }
    { const v = num(f.bf); if (v != null) { if (!(v >= 2 && v <= 60)) return toast('Body fat should be a percentage between 2 and 60'); rec.bf = v; any = true; } }
    if (any) S.measurements.push(rec);
    const poses = Object.keys(ui.newPhotos);
    try { for (const k of poses) await Photos.addPhoto({ id: L.uid(), date: today(), pose: k, blob: ui.newPhotos[k] }); }
    catch (e) { toast('Could not save the photos on this device'); }
    if (!any && !poses.length) S.checkins.monthlySkipped.push(today());
    ui.newPhotos = {}; await loadPhotos(); closeSheet(); commit(); toast(any || poses.length ? 'Saved' : 'Nothing added. Ask again in 4 weeks.');
  },
  monthlySkip() { S.checkins.monthlySkipped.push(today()); ui.keepScroll = true; commit(); },
  evening(d) { if (+d.m) { S.activities.push({ id: L.uid(), loggedAt: new Date().toISOString(), type: 'walk', date: today(), duration: +d.m, distance: null, intensity: 'Easy', notes: '' }); toast('Walk logged'); } else S.checkins.eveningSkipped = today(); ui.keepScroll = true; commit(); },
  delPhotoAsk(d) { ask('Delete this photo?', 'It is removed from this phone permanently.', 'Delete photo', 'delPhoto', `data-id="${d.id}"`); },
  async delPhoto(d) { await Photos.deletePhoto(d.id); if (ui.urls[d.id]) { URL.revokeObjectURL(ui.urls[d.id]); delete ui.urls[d.id]; } await loadPhotos(); closeSheet(); ui.keepScroll = true; commit(); },
  async exportPhotos() {
    const files = ui.photos.map(p => new File([p.blob], `Ollies Trainer ${p.pose} ${p.date}.jpg`, { type: 'image/jpeg' }));
    try { if (navigator.canShare?.({ files })) return await navigator.share({ files, title: "Ollie's Trainer photos" }); } catch (e) { if (e.name === 'AbortError') return; }
    files.forEach((f, i) => setTimeout(() => { const a = document.createElement('a'); a.href = URL.createObjectURL(f); a.download = f.name; document.body.append(a); a.click(); a.remove(); }, i * 300));
  },
  sub(d) { ui.tab = 'profile'; ui.sub = d.k || null; render(); },
  back() { if (ui.exId) { ui.exId = null; if (ui.from) { ui.tab = ui.from; ui.from = null; } } else if (ui.tsub) { ui.tsub = null; ui.muscle = null; } else ui.sessionId = null; render(); },
  openSession(d) { ui.sessionId = d.id; render(); },
  openEx(d) { if (ui.tab !== 'train') { ui.from = ui.tab; ui.tab = 'train'; } ui.exId = d.id; render(); },
  closeSheet,
  weekCal() { const t = today(); ui.tab = 'calendar'; ui.cal = { y: +t.slice(0, 4), m: +t.slice(5, 7), sel: t, mode: 'week' }; render(); },
  lengthUnit(d) {
    const old = LU(), f = form(), photos = ui.newPhotos;
    if (old === d.k) return;
    S.settings.lengthUnit = d.k; Store.save(S); A.monthly(); ui.newPhotos = photos;
    // Put back anything already typed, converting tape values to the new unit.
    for (const [k, v] of Object.entries(f)) { const el = $sheet.querySelector(`[name="${k}"]`); if (!el || v === '') continue;
      const isTape = MEASURES.some(m => m[0] === k), n = num(v);
      el.value = isTape && n != null ? toUnit(old === 'in' ? n * 2.54 : n) : v; }
    for (const k of Object.keys(photos)) { const lab = document.getElementById('pp-' + k); if (lab) { lab.firstChild.textContent = `${k[0].toUpperCase() + k.slice(1)} added ✓`; lab.classList.add('on'); } }
  },
  videoWrong(d) { (S.exercises[d.id] ||= {}).videoHidden = true; ui.keepScroll = true; commit(); toast('Hidden. Add your own link below if you have one.'); },
  videoRestore(d) { if (S.exercises[d.id]) delete S.exercises[d.id].videoHidden; ui.keepScroll = true; commit(); },
  doneAsk(d) {
    const sess = S.programme.sessions[+d.i];
    openSheet(`Mark ${sess.name} as done?`, `<p class="small muted">Use this when you trained without logging it. Your cycle moves on to the next session. No sets are recorded, so weight suggestions stay based on your last logged session.</p>
      ${picker('When', 'when', [['0', 'Today'], ['-1', 'Yesterday'], ['-2', '2 days ago']], '0')}<input type="hidden" name="i" value="${+d.i}">`,
      [{ label: 'Mark as done', a: 'doneSave' }, { label: 'Log the sets instead', a: 'start', d: `data-i="${+d.i}"`, cls: 'ghost' }]);
  },
  doneSave() { const f = form(), when = +(picked('when') || 0), i = +f.i; L.markDone(S, i, L.addDays(today(), when)); closeSheet(); commit(); toast(`Done. Next up: ${S.programme.sessions[(i + 1) % S.programme.sessions.length].name}`); },
  undoDone(d) { const w = S.workouts.find(x => x.id === d.id); if (!w) return; S.workouts = S.workouts.filter(x => x.id !== d.id); S.programme.anchor = w.prevAnchor ?? S.programme.anchor; commit(); toast('Undone'); },
  pickSession() {
    const next = L.nextSessionIndex(S);
    openSheet('Pick a session', `<div class="list">${S.programme.sessions.map((s, i) => `<button class="item ${i === next ? 'next' : ''}" data-a="start" data-i="${i}"><b>${i + 1}. ${esc(s.name)}${i === next ? ' <span class="badge">Next</span>' : ''}</b><span>${sessionSummary(s)}</span></button>`).join('')}
      <button class="item" data-a="startReset"><b>Short full body session</b><span>Light, about 20 minutes. Does not move your cycle.</span></button><button class="item" data-a="adapt"><b>Train Around Me</b><span>Adapt today's session for time, kit or soreness</span></button></div>
      <p class="small muted">Starting a different session counts it as done and carries on the cycle from there.</p>`);
  },
  renameSession(d) { const s = S.programme.sessions[+d.i]; openSheet('Rename session', `${field('Name', 'name', s.name)}<input type="hidden" name="i" value="${+d.i}">`, [{ label: 'Save', a: 'saveSessionName' }]); },
  saveSessionName() { const f = form(), name = f.name.replace(/[<>]/g, '').slice(0, 60); if (!name) return toast('Add a name'); S.programme.sessions[+f.i].name = name; closeSheet(); commit(); },
  moveSession(d) { if (L.moveSession(S, +d.i, +d.d)) { ui.sessionId = S.programme.sessions[+d.i + +d.d].id; ui.keepScroll = true; commit(); } },
  editCustom(d) {
    const e = EX[d.id] || { load: 'dumbbell', kind: 'isolation', primary: [], secondary: [], needs: [], areas: [] };
    openSheet(e.id ? 'Edit exercise' : 'Add your own exercise', `${field('Name', 'name', e.name || '')}${picker('Main muscles', 'cp', MUSCLE_ORDER, e.primary, true)}${picker('Also works (optional)', 'cs', MUSCLE_ORDER, e.secondary, true)}
      ${select('How it is loaded', 'load', LOADS, e.load)}${select('Type', 'kind', [['compound', 'Compound, several joints'], ['isolation', 'Isolation, one joint']], e.kind)}
      ${picker('Equipment needed', 'cn', EQUIPMENT.map(q => [q[0], q[1]]), e.needs, true)}${picker('Body areas it loads, for sore day warnings', 'ca', BODY_AREAS.filter(a => a !== 'Other'), e.areas, true)}
      <label class="check"><input type="checkbox" name="unilateral" ${e.unilateral ? 'checked' : ''}><span>One side at a time</span></label><input type="hidden" name="id" value="${e.id || ''}">`,
      [{ label: 'Save', a: 'saveCustom' }, ...(e.id ? [{ label: 'Remove from library', a: 'hideCustom', d: `data-id="${e.id}"`, cls: 'danger' }] : [])]);
  },
  saveCustom() {
    const f = form(), x = Store.cleanCustom({ name: f.name, primary: picked('cp'), secondary: picked('cs'), needs: picked('cn'), areas: picked('ca'), load: f.load, kind: f.kind, unilateral: f.unilateral }, f.id || undefined);
    if (!x) return toast('Add a name and at least 1 main muscle');
    const i = S.customExercises.findIndex(c => c.id === x.id); if (i >= 0) S.customExercises[i] = x; else S.customExercises.push(x);
    closeSheet(); commit(); toast('Saved to your library');
  },
  hideCustom(d) { if (S.programme.sessions.some(s => s.items.some(i => i.exId === d.id))) return toast('Remove it from your sessions first'); const c = S.customExercises.find(x => x.id === d.id); c.hidden = true; ui.exId = null; closeSheet(); commit(); toast('Removed. Its history is kept.'); },
  editWorkout(d) { ui.editW = JSON.parse(JSON.stringify(S.workouts.find(w => w.id === d.id))); editSheet(); },
  editAddSet(d) { readEdit(); const it = ui.editW.items[+d.i], l = it.sets[it.sets.length - 1] || {}; it.sets.push({ w: l.w ?? null, reps: l.reps ?? null, done: true }); editSheet(); },
  editSave() {
    readEdit(); const w = ui.editW;
    w.items.forEach(it => { it.sets = it.sets.filter(x => !x.remove && x.reps > 0).map(({ remove, ...x }) => ({ ...x, done: true })); });
    const i = S.workouts.findIndex(x => x.id === w.id); S.workouts[i] = w; ui.editW = null; closeSheet(); commit(); toast('Workout updated');
  },
  gptPrompt() {
    const text = gptPromptText();
    try { navigator.clipboard?.writeText(text).then(() => toast('Prompt copied'), () => {}); } catch (e) { /* shown below to copy by hand */ }
    openSheet('ChatGPT prompt', `<p class="small muted">Paste this into ChatGPT, then add your notes, for example what your physio said. Paste ChatGPT's whole reply into the import box. Nothing changes until you approve the preview.</p><textarea class="mono" rows="12" readonly>${esc(text)}</textarea>`);
    setTimeout(() => $sheet.querySelector('textarea')?.select(), 50);
  },
  theme() { S.settings.theme = S.settings.theme === 'light' ? 'dark' : 'light'; applyTheme(); ui.keepScroll = true; commit(); },
  setAnchor(d) { S.programme.anchor = { index: +d.i, at: new Date().toISOString() }; ui.sessionId = null; ui.tab = 'today'; toast(`Next session: ${S.programme.sessions[+d.i].name}`); commit(); },
  start(d) { if (S.active) return A.resume(); beginSession(S.programme.sessions[+d.i], {}); },
  startDeload() { if (S.active) return A.resume(); const i = L.nextSessionIndex(S); if (i == null) return toast('Confirm your next session first'); beginSession(S.programme.sessions[i], { deload: true }); },
  startChecked() { const c = { mental: picked('mental'), physical: picked('physical'), sleep: picked('sleep'), areas: picked('areas') || [] }; launch(Object.values(c).some(v => v && v.length) ? c : null); },
  startNow() { launch(null); },
  pick(d, el) { const box = el.parentElement, on = el.getAttribute('aria-pressed') === 'true'; if (!box.dataset.multi) box.querySelectorAll('button').forEach(b => b.setAttribute('aria-pressed', 'false')); el.setAttribute('aria-pressed', String(!on)); },
  followUp(d) {
    const w = S.workouts.find(x => x.id === d.id); if (!w) return;
    if (d.s !== 'flare') { w.followUp = { status: d.s, at: new Date().toISOString() }; ui.keepScroll = true; commit(); return d.s === 'skipped' ? null : toast('Thanks, noted'); }
    openSheet('What flared up?', `${select('Where', 'area', BODY_AREAS)}${select('Side', 'side', SIDES, 'Left')}${select('What it feels like', 'type', ['Joint discomfort', 'Sharp pain', 'Nerve like', 'Muscle soreness', 'Unspecified'])}${picker('Compared with yesterday', 'trend', ['Worse', 'Same', 'Easing'], null)}<input type="hidden" name="id" value="${w.id}">
    <p class="small muted">Exercises from that session that load this area will hold their weight next time. This is a possible link, not a diagnosis. Numbness, weakness or pain that keeps worsening should be checked by a professional. New bladder or bowel problems, numbness between the legs or growing leg weakness with back pain need urgent medical help.</p>`, [{ label: 'Save', a: 'saveFlare' }]);
  },
  saveFlare() { const f = form(), w = S.workouts.find(x => x.id === f.id); w.followUp = { status: 'flare', area: f.area, side: f.side, type: f.type, trend: picked('trend'), at: new Date().toISOString() }; closeSheet(); commit(); toast('Noted. Affected exercises will hold.'); },
  adapt() {
    if (S.active) return A.resume();
    if (L.nextSessionIndex(S) == null) return toast('Confirm your next session first');
    openSheet('Train Around Me', `<p class="small muted">Tell me what is different today. Tap, type or dictate. It changes today only, never your programme.</p>
    <label class="f"><span>In your own words (optional)</span><textarea name="text" rows="2" placeholder="I have only got 20 minutes and my lower back is playing up"></textarea></label>
    ${picker('Time', 'minutes', [['15', '15 min'], ['20', '20'], ['30', '30'], ['45', '45'], ['60', '60']], null)}${picker('Feeling', 'feeling', [['rough', 'Rough'], ['ok', 'OK'], ['great', 'Great']], null)}
    ${select('Where', 'place', Object.entries(S.equipment.profiles).map(([k, v]) => [k, v.name]), S.equipment.active)}${picker('Anything sore?', 'areas', BODY_AREAS.filter(a => a !== 'Other'), [], true)}`, [{ label: 'Show me the plan', a: 'adaptPreview' }]);
  },
  adaptPreview() {
    const f = form(), p = parseAdapt(f.text), mins = picked('minutes'), feel = picked('feeling'), ar = picked('areas') || [];
    if (p.instead) { closeSheet(); toast('Log it when you are done'); return A.logActivity({ type: p.instead }); }
    const place = p.place && f.place === S.equipment.active ? p.place : f.place;
    const o = { minutes: mins ? +mins : p.minutes, feeling: feel || p.feeling, areas: [...new Set([...ar, ...(p.areas || [])])], equipment: S.equipment.profiles[place].items };
    const sess = S.programme.sessions[L.nextSessionIndex(S)], r = L.adaptSession(S, sess, shown(), S.settings, o);
    ui.adapt = { ...r, areas: o.areas };
    const understood = [o.minutes ? `${o.minutes} minutes` : '', o.feeling && o.feeling !== 'ok' ? `feeling ${o.feeling}` : '', place !== S.equipment.active ? S.equipment.profiles[place].name.toLowerCase() : '', ...o.areas.map(a => `${a.toLowerCase()} sore`)].filter(Boolean);
    if (!r.session.items.length) return openSheet('Nothing left to train', `<p class="muted">Every exercise in ${esc(sess.name)} is affected by what you told me. A recovery day, a walk or some gentle mobility is the better call today.</p>`, [{ label: 'Log a recovery activity', a: 'logActivity' }]);
    openSheet(sess.name, `<p class="small muted">${understood.length ? 'Understood: ' + esc(understood.join(', ')) + '.' : 'Nothing to change, so this is your normal session.'}</p>
    ${r.changes.length ? `<ul>${r.changes.map(c => `<li>${esc(c)}</li>`).join('')}</ul>` : ''}
    <div class="list">${r.session.items.map((i, n) => `<div class="item"><b>${esc(EX[i.exId].name)}</b><span>${range(i.sets)} × ${range(i.reps)}</span>${i.caution ? `<span class="warnt">Loads your ${esc(i.caution.toLowerCase())}. Best to stay off it today.</span>${picker('', 'c' + n, [['out', 'Leave out'], ['light', 'Go lighter'], ['keep', 'Keep']], null)}` : ''}</div>`).join('')}</div><p class="small muted">About ${r.minutes} minutes including warm ups, before anything you leave out. Flagged exercises you do not decide on now will ask again during the workout. Today only.</p>`, [{ label: 'Start this version', a: 'startAdapted' }]);
  },
  startAdapted() {
    const r = ui.adapt, changes = [...r.changes], choices = {};
    const items = r.session.items.filter((i, n) => { if (!i.caution) return true; const c = picked('c' + n);
      if (c === 'out') { changes.push(`Left out ${EX[i.exId].name}, ${i.caution.toLowerCase()} sore`); return false; }
      if (c) choices[i.exId] = c;
      if (c === 'light') changes.push(`Went lighter on ${EX[i.exId].name}`);
      return true; });
    if (!items.length) return toast('Nothing left. Keep at least 1 exercise, or take a recovery day.');
    ui.pendingStart = { session: { ...r.session, items }, opts: { hold: r.hold }, adapted: changes, choices };
    launch(r.areas.length ? { areas: r.areas } : null);
  },
  say() {
    openSheet('Dictate a log', `<p class="small muted">Tap the microphone on your keyboard and speak, or type. For example: ${S.active && ui.inWorkout ? '"62 and a half kilos, 8 reps" or "second set was 8 reps"' : '"did a 45 minute walk this morning" or "weighed 78.6 kilos"'}.</p><label class="f"><span>What happened?</span><textarea name="say" rows="3" autofocus></textarea></label>`, [{ label: 'Log it', a: 'sayParse' }]);
    setTimeout(() => $sheet.querySelector('textarea')?.focus(), 60);
  },
  sayParse() {
    const text = form().say; if (!text) return toast('Say or type something first');
    const r = parse(text, { inWorkout: !!(S.active && ui.inWorkout) }); ui.said = r;
    if (r.kind === 'unknown') return openSheet('Not sure what that was', `<p>"${esc(text)}"</p><p class="muted">${esc(r.ask || 'I could not match that to a set, activity, weight or symptom, and I will not guess.')}</p>`, [{ label: 'Try again', a: 'say' }, { label: 'Save it as a note', a: 'sayNote', cls: 'ghost' }]);
    openSheet('Log this?', `<p class="muted">"${esc(text)}"</p><p class="stat2">${esc(describe(r))}</p>`, [{ label: 'Confirm', a: 'sayApply' }, ...(r.kind === 'note' ? [] : [{ label: 'Save as a note instead', a: 'sayNote', cls: 'ghost' }])]);
  },
  sayNote() { const r = ui.said; S.notes.push({ id: L.uid(), date: L.addDays(today(), r.when || 0), text: r.raw }); closeSheet(); commit(); toast('Note saved'); },
  sayApply() {
    const r = ui.said, day = L.addDays(today(), r.when || 0), inW = S.active && ui.inWorkout;
    if (r.kind === 'set') {
      const it = curItem(), e = info(it.exId); let k = r.index ?? it.sets.findIndex(x => !x.done);
      if (r.index != null && r.index >= it.sets.length) return toast(`There is no set ${r.index + 1} yet`);
      if (k < 0) { const l = it.sets[it.sets.length - 1] || {}; it.sets.push({ w: l.w ?? null, reps: l.reps ?? null, done: false }); k = it.sets.length - 1; }
      const x = it.sets[k], was = x.done;
      if (r.w != null) { x.w = r.w; it.sets.forEach((y, j) => { if (j > k && !y.done && y.w == null) y.w = r.w; }); }
      else if (x.w == null && k > 0) x.w = it.sets[k - 1].w; // same weight as the set before
      if (r.reps != null) { x.reps = r.reps; if (it.sides) { x.l = r.reps; x.r = r.reps; } }
      if (!(x.reps > 0)) return toast('I need the reps for that set');
      x.done = true; x.at ||= new Date().toISOString(); it.skipped = false;
      if (r.discomfort) it.discomfort = r.discomfort;
      if (!was && S.settings.autoRest) ui.rest = Date.now() + (e.kind === 'compound' ? S.settings.restCompound : S.settings.restIsolation) * 1000;
    } else if (r.kind === 'addSet' && inW) A.addSet();
    else if (r.kind === 'skip' && inW) curItem().skipped = true;
    else if (r.kind === 'rest') ui.rest = Date.now() + r.seconds * 1000;
    else if (r.kind === 'weight') { S.weights = S.weights.filter(x => x.date !== day); S.weights.push({ date: day, kg: r.kg }); }
    else if (r.kind === 'activity') S.activities.push({ id: L.uid(), loggedAt: new Date().toISOString(), type: r.type, date: day, duration: r.duration ?? null, distance: r.distance ?? null, intensity: r.intensity || '', notes: '' });
    else if (r.kind === 'discomfort' && inW) curItem().discomfort = { area: r.area, side: r.side, type: r.type, severity: r.severity };
    else if (r.kind === 'discomfort' || r.kind === 'note') S.notes.push({ id: L.uid(), date: day, text: r.raw });
    else return toast('That only works during a workout');
    closeSheet(); ui.keepScroll = true; commit(); toast('Logged');
  },
  delNote(d) { S.notes = S.notes.filter(n => n.id !== d.id); ui.keepScroll = true; commit(); },
  startReset() {
    if (S.active) return A.resume();
    const w = L.buildReset(S, RESET_ORDER, EX, S.settings);
    if (w.items.length < 2) return openSheet('Reset session', '<p class="muted">A reset uses exercises you have already logged, at about 55% of your usual weight. Log a normal session or two first and it will build itself.</p>');
    startWorkout(w);
  },
  resume() { ui.inWorkout = true; render(); window.scrollTo(0, 0); },
  minimise() { ui.inWorkout = false; ui.tab = 'today'; render(); },
  goto(d) { const w = S.active; w.cursor = +d.i; ui.hint = ''; commit(); window.scrollTo(0, 0); },
  step(d) { const it = curItem(), s = it.sets[+d.k]; if (s.done) return; const v = Math.max(0, (+s[d.f] || 0) + +d.d); s[d.f] = d.f === 'w' ? Math.round(v * 100) / 100 : v; if (d.f === 'w') adjustReps(it, +d.k); syncSides(s); ui.keepScroll = true; commit(); },
  sides() { const it = curItem(); it.sides = !it.sides; it.sets.forEach(x => { if (it.sides) { x.l ??= x.reps; x.r ??= x.reps; } else { delete x.l; delete x.r; } }); ui.keepScroll = true; commit(); },
  tick(d) {
    const it = curItem(), s = it.sets[+d.k], e = info(it.exId);
    if (!s.done && !(s.reps > 0)) return toast('Enter the reps first');
    s.done = !s.done; buzz(); audioOn();
    if (s.done) { ui.pop = +d.k; s.at = new Date().toISOString(); if (S.settings.autoRest) ui.rest = Date.now() + (e.kind === 'compound' ? S.settings.restCompound : S.settings.restIsolation) * 1000; }
    else ui.rest = null;
    ui.keepScroll = true; commit();
  },
  addSet() { const it = curItem(), l = it.sets[it.sets.length - 1] || {}; it.sets.push({ w: l.w ?? null, reps: l.reps ?? it.target.reps[0], done: false }); ui.keepScroll = true; commit(); },
  removeSet() { curItem().sets.pop(); ui.keepScroll = true; commit(); },
  skip() { curItem().skipped = true; commit(); },
  lighter() { const it = curItem(); L.lighten(it, S.settings.increments[info(it.exId).load] || 2.5); ui.hint = 'Dropped to about 80%. Stop if it complains.'; ui.keepScroll = true; commit(); },
  keepAsIs() { const it = curItem(); it.cautionSeen = it.caution; delete it.caution; ui.keepScroll = true; commit(); },
  unskip() { curItem().skipped = false; commit(); },
  restAdd() { if (ui.rest) ui.rest += 30000; },
  restStop() { ui.rest = null; document.getElementById('rest')?.classList.remove('on'); },
  swap() {
    const it = curItem(), e = EX[it.exId];
    const alts = shown().filter(x => x.id !== e.id && available(x) && x.primary.some(m => e.primary.map(grp).includes(grp(m))) && !/paused|Avoid/.test(S.exercises[x.id]?.tolerance || ''));
    openSheet('Swap for today', alts.length ? `<p class="small muted">This changes today's workout only, not your programme.</p><div class="list">${alts.map(x => `<button class="item" data-a="swapTo" data-id="${x.id}"><b>${esc(x.name)}</b><span>${x.primary.join(', ')} ${tolBadge(x.id)}</span></button>`).join('')}</div>` : '<p class="muted">No suitable alternative in this equipment profile. You can skip it instead.</p>');
  },
  swapTo(d) {
    const it = curItem(), e = EX[d.id], s = L.suggest(S, e, { reps: it.target.reps }, S.settings);
    Object.assign(it, { swappedFrom: it.swappedFrom || it.exId, exId: d.id, why: s.why, discomfort: null, sets: it.sets.map(() => ({ w: s.weight, reps: s.reps, done: false })) });
    closeSheet(); commit();
  },
  discomfort() {
    const c = curItem().discomfort || {};
    openSheet('Discomfort', `${select('Where', 'area', BODY_AREAS, c.area)}${select('Side', 'side', SIDES, c.side || 'Left')}${select('What it feels like', 'type', ['Muscle soreness', 'Joint discomfort', 'Sharp pain', 'Nerve like'], c.type)}${select('Severity', 'severity', [['1', '1 Mild'], ['2', '2'], ['3', '3 Moderate'], ['4', '4'], ['5', '5 Severe']], c.severity || '2')}
    <p class="small muted">Never push through sharp, worsening or nerve like pain. Numbness, weakness or pain that keeps getting worse should be checked by a professional. This app does not diagnose.</p>`,
      [{ label: 'Save and skip the rest', a: 'saveDiscomfort', d: 'data-skip="1"' }, { label: 'Save and carry on', a: 'saveDiscomfort', cls: 'ghost' }, ...(c.area ? [{ label: 'Clear', a: 'clearDiscomfort', cls: 'ghost' }] : [])]);
  },
  saveDiscomfort(d) { const it = curItem(); it.discomfort = form(); if (d.skip) { it.sets = it.sets.filter(s => s.done); it.skipped = !it.sets.length; if (!it.skipped) toast('Remaining sets removed'); } closeSheet(); commit(); },
  clearDiscomfort() { curItem().discomfort = null; closeSheet(); commit(); },
  finishAsk() {
    const w = S.active, done = w.items.reduce((n, i) => n + i.sets.filter(s => s.done).length, 0);
    if (!done) return ask('Nothing logged', 'No sets are ticked, so there is nothing to save. Discard this workout?', 'Discard', 'discard');
    openSheet('Finish workout', `<p class="muted">${done} set${done > 1 ? 's' : ''} logged across ${w.items.filter(i => i.sets.some(s => s.done)).length} exercises. Unticked sets are not saved.</p>${picker('Mind now', 'pmental', ONE5, null)}${picker('Body now', 'pphysical', ONE5, null)}${picker('How hard was it? (1 easy, 10 maximal)', 'pdiff', ['1', '2', '3', '4', '5', '6', '7', '8', '9', '10'], null)}${field('Any new or aggravated symptoms? (optional)', 'symptoms')}${area('Anything else worth noting? (optional)', 'note')}`, [{ label: 'Save workout', a: 'finish' }]);
  },
  finish() {
    const w = S.active; if (!w) return closeSheet();
    const f = form(), note = f.note || '', post = { mental: picked('pmental'), physical: picked('pphysical'), difficulty: picked('pdiff'), symptoms: f.symptoms || '' };
    if (Object.values(post).some(Boolean)) w.post = post;
    w.items = w.items.map(i => ({ ...i, sets: i.sets.filter(s => s.done) }));
    Object.assign(w, { finishedAt: new Date().toISOString(), date: L.localDate(new Date(w.startedAt)), note });
    delete w.cursor;
    if (!S.workouts.some(x => x.id === w.id)) S.workouts.push(w); // guard against a double save
    S.active = null; ui.inWorkout = false; ui.rest = null; ui.tab = 'today'; closeSheet(); commit(); toast('Workout saved');
  },
  discard() { S.active = null; ui.inWorkout = false; ui.rest = null; closeSheet(); commit(); },
  logActivity(d) { openSheet('Log activity', activityForm({ type: d.type || 'walk', date: d.date || today() }), [{ label: 'Save', a: 'saveActivity' }]); },
  editActivity(d) { const a = S.activities.find(x => x.id === d.id); openSheet('Edit activity', activityForm(a), [{ label: 'Save', a: 'saveActivity' }, { label: 'Delete', a: 'delActivity', d: `data-id="${a.id}"`, cls: 'danger' }]); },
  saveActivity() {
    const f = form(); if (!f.date) return toast('Pick a date');
    const rec = { type: f.type, date: f.date, duration: num(f.duration), distance: num(f.distance), intensity: f.intensity, notes: f.notes };
    const ex = S.activities.find(x => x.id === f.id);
    if (ex) Object.assign(ex, rec); else S.activities.push({ id: L.uid(), loggedAt: new Date().toISOString(), ...rec });
    closeSheet(); commit(); toast('Saved');
  },
  delActivity(d) { S.activities = S.activities.filter(x => x.id !== d.id); closeSheet(); commit(); },
  logWeight(d) { openSheet('Body weight', `${field('Weight (kg)', 'kg', '', 'number', 'inputmode="decimal" step="any" autofocus')}${field('Date', 'date', d.date || today(), 'date')}`, [{ label: 'Save', a: 'saveWeight' }]); },
  saveWeight() { const f = form(), v = num(f.kg); if (!(v > 20 && v < 300) || !f.date) return toast('Enter a weight in kg'); S.weights = S.weights.filter(x => x.date !== f.date); S.weights.push({ date: f.date, kg: v }); closeSheet(); commit(); toast('Saved'); },
  calSel(d) { ui.cal.sel = d.d; ui.keepScroll = true; render(); },
  calNav(d) {
    if (ui.cal.mode === 'week') { const sel = L.addDays(ui.cal.sel, 7 * +d.d); Object.assign(ui.cal, { sel, y: +sel.slice(0, 4), m: +sel.slice(5, 7) }); }
    else { let { y, m } = ui.cal; m += +d.d; if (m < 1) { m = 12; y--; } if (m > 12) { m = 1; y++; } Object.assign(ui.cal, { y, m }); }
    ui.keepScroll = true; render();
  },
  calMode(d) { ui.cal.mode = d.k; ui.keepScroll = true; render(); },
  moveWorkout(d) { const w = S.workouts.find(x => x.id === d.id); openSheet('Change workout date', `${field('Date', 'date', w.date, 'date')}<input type="hidden" name="id" value="${w.id}">`, [{ label: 'Save', a: 'saveMove' }]); },
  saveMove() { const f = form(), w = S.workouts.find(x => x.id === f.id); if (f.date) { w.date = f.date; ui.cal.sel = f.date; } closeSheet(); commit(); },
  delWorkoutAsk(d) { ask('Delete this workout?', 'This removes it from your history. If it was your latest programme session, the rolling cycle steps back.', 'Delete workout', 'delWorkout', `data-id="${d.id}"`); },
  delWorkout(d) { S.workouts = S.workouts.filter(x => x.id !== d.id); closeSheet(); commit(); },
  editItem(d) {
    const it = S.programme.sessions.find(s => s.id === d.s).items[+d.n];
    openSheet(EX[it.exId]?.name || 'Exercise', `<div class="row gap">${field('Sets from', 's0', it.sets[0], 'number', 'inputmode="numeric"')}${field('Sets to', 's1', it.sets[1], 'number', 'inputmode="numeric"')}</div><div class="row gap">${field('Reps from', 'r0', it.reps[0], 'number', 'inputmode="numeric"')}${field('Reps to', 'r1', it.reps[1], 'number', 'inputmode="numeric"')}</div>${field('Note', 'note', it.note || '')}<input type="hidden" name="s" value="${d.s}"><input type="hidden" name="n" value="${d.n}">`,
      [{ label: 'Save', a: 'saveItem' }, { label: 'Remove from session', a: 'removeItem', d: `data-s="${d.s}" data-n="${d.n}"`, cls: 'danger' }]);
  },
  saveItem() {
    const f = form(), it = S.programme.sessions.find(s => s.id === f.s).items[+f.n];
    const s0 = Math.max(1, +f.s0 || 1), r0 = Math.max(1, +f.r0 || 1);
    it.sets = [s0, Math.max(s0, +f.s1 || s0)]; it.reps = [r0, Math.max(r0, +f.r1 || r0)]; it.note = f.note;
    closeSheet(); commit();
  },
  removeItem(d) { S.programme.sessions.find(s => s.id === d.s).items.splice(+d.n, 1); closeSheet(); commit(); },
  addItem(d) { openSheet('Add exercise', `${select('Exercise', 'exId', shown().map(e => [e.id, e.name]))}<input type="hidden" name="s" value="${d.s}">`, [{ label: 'Add', a: 'saveNewItem' }]); },
  saveNewItem() { const f = form(); S.programme.sessions.find(s => s.id === f.s).items.push({ exId: f.exId, sets: [2, 2], reps: [10, 12] }); closeSheet(); commit(); },
  editBody(d) {
    const b = S.body.find(x => x.id === d.id) || { status: 'active', side: d.side || 'Left', area: d.area };
    openSheet(b.id ? 'Edit record' : 'New record', `${select('Area', 'area', BODY_AREAS, b.area)}${select('Side', 'side', SIDES, b.side)}${select('Status', 'status', STATUSES, b.status)}${field('Summary', 'title', b.title || '')}
    ${select('Severity now', 'severity', ['', '1', '2', '3', '4', '5'], b.severity || '')}${area('History and symptoms', 'notes', b.notes || '')}${area('Known triggers', 'triggers', b.triggers || '')}${area('What has helped', 'helps', b.helps || '')}<input type="hidden" name="id" value="${b.id || ''}">`,
      [{ label: 'Save', a: 'saveBody' }, ...(b.id ? [{ label: 'Delete', a: 'delBody', d: `data-id="${b.id}"`, cls: 'danger' }] : [])]);
  },
  saveBody() { const f = form(), ex = S.body.find(x => x.id === f.id); const { id, ...rec } = f; if (ex) Object.assign(ex, rec, { updated: today() }); else S.body.push({ id: L.uid(), date: today(), updated: today(), ...rec }); closeSheet(); commit(); },
  delBody(d) { S.body = S.body.filter(x => x.id !== d.id); closeSheet(); commit(); },
  editGuide(d) {
    const g = S.guidance.find(x => x.id === d.id) || { status: 'current', date: today() };
    openSheet(g.id ? 'Edit guidance' : 'New guidance', `${field('Who gave it', 'source', g.source || '')}${area('Guidance', 'text', g.text || '')}${field('Date given', 'date', g.date, 'date')}${select('Status', 'status', ['current', 'needs confirming', 'superseded', 'historical'], g.status)}<input type="hidden" name="id" value="${g.id || ''}">`,
      [{ label: 'Save', a: 'saveGuide' }, ...(g.id ? [{ label: 'Delete', a: 'delGuide', d: `data-id="${g.id}"`, cls: 'danger' }] : [])]);
  },
  saveGuide() { const f = form(), ex = S.guidance.find(x => x.id === f.id); const { id, ...rec } = f; if (!rec.text) return toast('Add the guidance'); if (ex) Object.assign(ex, rec); else S.guidance.push({ id: L.uid(), ...rec }); closeSheet(); commit(); },
  delGuide(d) { S.guidance = S.guidance.filter(x => x.id !== d.id); closeSheet(); commit(); },
  importPaste() { const t = document.getElementById('importText').value.trim(); if (!t) return toast('Paste an update first'); try { importObj(Store.extractJson(t)); } catch (e) { toast(e instanceof SyntaxError ? 'That text is not a valid update' : e.message); } },
  applyUpdate() { Store.applyUpdate(S, ui.pending, L.uid, today(), ALLEX); ui.pending = null; closeSheet(); commit(); toast('Update applied'); },
  applyBackup() { Store.dailyBackup(S, today()); S = Store.migrate(ui.pending.state); ui.pending = null; ui.inWorkout = false; applyTheme(); closeSheet(); commit(); toast('Backup restored'); },
  undoAsk() { ask('Reverse last update?', `This puts your profile, My Body, guidance and exercise notes back to how they were before "${S.undo.label}". Workout history is not affected.`, 'Reverse it', 'undo'); },
  undo() { Store.undoUpdate(S); closeSheet(); commit(); toast('Update reversed'); },
  export() {
    const blob = new Blob([Store.exportFile(S)], { type: 'application/json' }), a = document.createElement('a');
    a.href = URL.createObjectURL(blob); a.download = `Ollies Trainer backup ${today()}.json`; document.body.append(a); a.click(); a.remove(); setTimeout(() => URL.revokeObjectURL(a.href), 5000);
  },
  restoreAsk(d) { ask('Restore snapshot?', `This replaces everything on this device with the snapshot from ${fmt(d.d)}.`, 'Restore', 'restore', `data-d="${d.d}"`); },
  restore(d) { S = Store.readBackup(d.d); ui.inWorkout = false; closeSheet(); commit(); toast('Snapshot restored'); },
  wipeAsk() { ask('Delete everything?', 'This permanently removes all workouts, activities, records and settings from this device. Export a backup first if you might want it.', 'Delete all data', 'wipe'); },
  wipe() { Object.keys(localStorage).filter(k => k.startsWith('ot.')).forEach(k => localStorage.removeItem(k)); Photos.clearPhotos().catch(() => {}); ui.photos = []; S = Store.blank(); applyTheme(); ui.inWorkout = false; ui.sub = null; ui.tab = 'today'; closeSheet(); commit(); }
};

const C = {
  setVal(el) { const it = curItem(), s = it.sets[+el.dataset.k], v = num(el.value); s[el.dataset.f] = v == null ? null : Math.max(0, v); if (el.dataset.f === 'w') adjustReps(it, +el.dataset.k); syncSides(s); ui.keepScroll = true; commit(); },
  exField(el) {
    const id = el.dataset.id, k = el.dataset.k, v = el.value.trim();
    if (k === 'videoUrl' && v && !Store.safeUrl(v)) return toast('Use a full link starting with https://');
    S.exercises[id] ||= {}; S.exercises[id][k] = k === 'reference' ? num(v) : v; if (k === 'videoUrl') S.exercises[id].videoChecked = today(); Store.save(S); toast('Saved');
  },
  prio(el) { if (el.value) S.priorities[el.dataset.m] = el.value; else delete S.priorities[el.dataset.m]; Store.save(S); toast('Saved'); },
  prompt(el) { S.settings.prompts = { ...P(), [el.dataset.k]: el.checked }; Store.save(S); },
  cmp(el) { ui.cmp = el.value; ui.keepScroll = true; render(); },
  photoPick(el) { const f = el.files[0], k = el.dataset.k; if (!f) return; const lab = document.getElementById('pp-' + k); lab.firstChild.textContent = 'Preparing…';
    Photos.shrink(f).then(b => { ui.newPhotos[k] = b; lab.firstChild.textContent = `${k[0].toUpperCase() + k.slice(1)} added ✓`; lab.classList.add('on'); }).catch(() => { lab.firstChild.textContent = 'Could not read that photo'; }); },
  pField(el) { S[el.dataset.o][el.dataset.k] = el.value.trim(); Store.save(S); toast('Saved'); },
  eqActive(el) { S.equipment.active = el.value; commit(); },
  eqItem(el) { const items = S.equipment.profiles[S.equipment.active].items, k = el.dataset.k; if (el.checked) items.push(k); else items.splice(items.indexOf(k), 1); Store.save(S); },
  setting(el) { S.settings[el.dataset.k] = el.type === 'checkbox' ? el.checked : Math.min(900, Math.max(0, +el.value || 0)); Store.save(S); toast('Saved'); },
  incr(el) { const v = +el.value; if (v > 0) { S.settings.increments[el.dataset.k] = v; Store.save(S); toast('Saved'); } },
  importFile(el) { const f = el.files[0]; if (!f) return; f.text().then(t => importObj(Store.extractJson(t))).catch(e => toast(e instanceof SyntaxError ? 'That file is not a valid update' : e.message)); el.value = ''; }
};

document.addEventListener('click', ev => { const el = ev.target.closest('[data-a]'); if (!el || el.disabled) return; const fn = A[el.dataset.a]; if (fn) { ev.preventDefault(); fn(el.dataset, el); } });
document.addEventListener('change', ev => { const el = ev.target.closest('[data-c]'); if (el && C[el.dataset.c]) C[el.dataset.c](el); });
document.addEventListener('visibilitychange', () => { if (!document.hidden) { Store.dailyBackup(S, today()); if (!ui.sheet && !(S.active && ui.inWorkout)) { ui.keepScroll = true; render(); } } });

render();
document.getElementById('splash')?.remove();
// Pick up new releases: check on launch and whenever the app comes back to the front, then reload once onto the new version.
if ('serviceWorker' in navigator && (location.protocol === 'https:' || location.hostname === 'localhost')) {
  const had = !!navigator.serviceWorker.controller;
  navigator.serviceWorker.register('sw.js', { updateViaCache: 'none' }).then(reg => {
    reg.update().catch(() => {});
    document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'visible') reg.update().catch(() => {}); });
  }).catch(() => {});
  let reloaded = false;
  navigator.serviceWorker.addEventListener('controllerchange', () => { if (had && !reloaded && !S.active) { reloaded = true; location.reload(); } });
}
window.__ot = { get state() { return S; } }; // read only handle for testing
