// Turns a dictated or typed sentence into one structured entry. Plain rules, no AI and no audio.
// It never guesses: anything unclear comes back as { kind: 'unknown' } so the app can ask.

const UNITS = { zero: 0, one: 1, two: 2, three: 3, four: 4, five: 5, six: 6, seven: 7, eight: 8, nine: 9, ten: 10, eleven: 11, twelve: 12, thirteen: 13, fourteen: 14, fifteen: 15, sixteen: 16, seventeen: 17, eighteen: 18, nineteen: 19 };
const TENS = { twenty: 20, thirty: 30, forty: 40, fifty: 50, sixty: 60, seventy: 70, eighty: 80, ninety: 90 };

// "sixty two and a half" becomes "62.5", "a hundred and five" becomes "105".
export function numify(text) {
  let t = ' ' + text.toLowerCase().replace(/[,;!?]/g, ' , ').replace(/(\d)\.(?!\d)/g, '$1 ').replace(/\.(\s|$)/g, ' ').replace(/-/g, ' ').replace(/\s+/g, ' ') + ' ';
  const words = t.trim().split(' '), out = [];
  let cur = null, last = '';
  const flush = () => { if (cur !== null) { out.push(String(cur)); cur = null; last = ''; } };
  for (let i = 0; i < words.length; i++) {
    const w = words[i], nx = words[i + 1];
    if (w in UNITS) { if (cur !== null && last === 'tens' && UNITS[w] < 10) cur += UNITS[w]; else if (cur !== null && last === 'hundred') cur += UNITS[w]; else { flush(); cur = UNITS[w]; } last = 'unit'; }
    else if (w in TENS) { if (cur !== null && last === 'hundred') cur += TENS[w]; else { flush(); cur = TENS[w]; } last = 'tens'; }
    else if (w === 'hundred' && cur !== null && cur < 10) { cur *= 100; last = 'hundred'; }
    else if ((w === 'a' || w === 'one') && nx === 'hundred') { flush(); cur = 100; last = 'hundred'; i++; }
    else if (w === 'and' && cur !== null && last === 'hundred' && (nx in UNITS || nx in TENS)) { /* a hundred and five */ }
    else { flush(); out.push(w); }
  }
  flush();
  return out.join(' ')
    .replace(/(\d+) point (\d+)/g, '$1.$2')
    .replace(/(\d+)(?:\.0)? and a half/g, (m, a) => `${+a + 0.5}`)
    .replace(/(\d+) and a quarter/g, (m, a) => `${+a + 0.25}`)
    .replace(/(\d+) and three quarters/g, (m, a) => `${+a + 0.75}`)
    .replace(/half an hour/g, '30 minutes').replace(/\ban hour\b/g, '60 minutes');
}

const ORD = { first: 0, second: 1, third: 2, fourth: 3, fifth: 4, sixth: 5, '1st': 0, '2nd': 1, '3rd': 2, '4th': 3, '5th': 4, '6th': 5 };
const AREA_WORDS = [['Neck and traps', /\b(neck|traps?)\b/], ['Lower back', /\blower back\b/], ['Mid back', /\b(mid(dle)? back|upper back|shoulder blade|thoracic)\b/], ['Lower back', /\bback\b/],
  ['Shoulder', /\bshoulders?\b/], ['Wrist', /\bwrists?\b/], ['Elbow', /\belbows?\b/], ['Hip', /\bhips?\b/], ['Knee', /\bknees?\b/], ['Quadriceps', /\b(quads?|quadriceps|thighs?)\b/],
  ['Hamstring', /\b(hamstrings?|hammies)\b/], ['Calf', /\b(calf|calves)\b/], ['Foot', /\b(foot|feet|heel|arch)\b/]];
const ACTIVITY_WORDS = [['rest', /\b(complete |full )?rest day\b/], ['pilates', /\bpilates\b/], ['cycle-in', /\b(indoor (cycle|cycling|bike|ride)|spin(ning)?|turbo|peloton|exercise bike)\b/],
  ['cycle-out', /\b(cycle|cycled|cycling|bike ride|biked|rode|ride)\b/], ['walk', /\b(walk|walked|walking|stroll)\b/], ['run', /\b(run|ran|running|jog|jogged)\b/],
  ['swim', /\b(swim|swam|swimming)\b/], ['golf', /\bgolf\b/], ['hike', /\b(hike|hiked|hiking)\b/], ['mobility', /\b(mobility|stretch(ed|ing)?|foam roll(ed|ing)?)\b/], ['rehab', /\b(rehab|physio exercises)\b/]];
const BAD = /\b(nervy|nerve|tingl\w*|numb\w*|pinch\w*|sharp|pain\w*|hurt\w*|hurting|sore|ache\w*|aching|twinge\w*|tweak\w*|niggl\w*|uncomfortable|discomfort|flar\w*|playing up|spasm\w*|tight)\b/;
const GOOD = /\b(better|improved|improving|fine|good|great|ok|okay|eased|easier)\b/;

export function findArea(t) { for (const [name, re] of AREA_WORDS) if (re.test(t)) return name; return null; }
export function findAreas(t) { const out = []; let rest = t; for (const [name, re] of AREA_WORDS) if (re.test(rest)) { if (!out.includes(name)) out.push(name); rest = rest.replace(new RegExp(re.source, 'g'), ' '); } return out; }
const side = t => /\bleft\b/.test(t) ? 'Left' : /\bright\b/.test(t) ? 'Right' : /\bboth\b/.test(t) ? 'Both' : null;
const symptomType = t => /nervy|nerve|tingl|numb|pinch/.test(t) ? 'Nerve like' : /sharp/.test(t) ? 'Sharp pain' : /sore|ache|aching|tight/.test(t) ? 'Muscle soreness' : 'Unspecified';
const all = (t, re) => [...t.matchAll(re)].map(m => +m[1]);

// ctx: { inWorkout: boolean }
export function parse(text, ctx = {}) {
  const raw = (text || '').trim();
  if (!raw) return { kind: 'unknown', raw };
  const t = numify(raw), when = /\byesterday\b/.test(t) ? -1 : 0;

  let m = t.match(/(\d+(?:\.\d+)?) ?(minutes?|mins?|seconds?|secs?)\b.*\brest\b(?! day)/) || t.match(/\brest\b.*?(\d+(?:\.\d+)?) ?(minutes?|mins?|seconds?|secs?)\b/);
  if (m && /timer|rest for|start|set a/.test(t)) return { kind: 'rest', seconds: Math.round(+m[1] * (/^m/.test(m[2]) ? 60 : 1)), raw };
  if (/\b(add|do) (another|a|an extra|one more|1 more) set\b|\b(another|one more|1 more|extra) set\b/.test(t)) return { kind: 'addSet', raw };
  if (/^\s*skip\b|\bskip (this|that|the) (exercise|one)\b/.test(t)) return { kind: 'skip', raw };

  const kgs = all(t, /(\d+(?:\.\d+)?) ?(?:kg|kgs|kilos?|kilograms?|k)\b/g), reps = all(t, /(\d+) ?(?:reps?|repetitions?)\b/g);
  if (/\b(weigh|weighed|weight was|body ?weight|bodyweight)\b/.test(t) && !reps.length) {
    return kgs.length === 1 && kgs[0] >= 30 && kgs[0] <= 250 ? { kind: 'weight', kg: kgs[0], when, raw } : { kind: 'unknown', raw, ask: 'I could not find one clear body weight in that.' };
  }

  const hasSet = reps.length || /\bsame weight\b/.test(t) || (ctx.inWorkout && kgs.length);
  if (hasSet) {
    if (!ctx.inWorkout) return { kind: 'unknown', raw, ask: 'That sounds like a set. Start a workout first, then log it.' };
    if (kgs.length > 1 || reps.length > 1) return { kind: 'unknown', raw, ask: 'I heard more than one number for weight or reps. Say one set at a time.' };
    const om = t.match(/\b(first|second|third|fourth|fifth|sixth|1st|2nd|3rd|4th|5th|6th) set\b/) || t.match(/\bset (\d)\b/);
    const index = om ? (om[1] in ORD ? ORD[om[1]] : +om[1] - 1) : null;
    if (!reps.length && index === null) return { kind: 'unknown', raw, ask: 'I need the number of reps as well.' };
    const out = { kind: 'set', index, raw };
    if (kgs.length) out.w = kgs[0];
    if (reps.length) out.reps = reps[0];
    const a = BAD.test(t) ? findArea(t) : null;
    if (a) out.discomfort = { area: a, side: side(t) || 'Not applicable', type: symptomType(t), severity: '2' };
    return out;
  }

  const area = findArea(t), bad = BAD.test(t), good = GOOD.test(t);
  if (area && bad && !(good && !/\b(not|n't|worse)\b/.test(t) && /\b(better|improved|improving|eased|easier)\b/.test(t))) {
    return { kind: 'discomfort', area, side: side(t) || 'Not applicable', type: symptomType(t), severity: '2', when, raw };
  }

  for (const [type, re] of ACTIVITY_WORDS) {
    if (!re.test(t)) continue;
    if (type !== 'rest' && /\b(want|going|plan|will|might|should)\b/.test(t) && !/\b(did|done|went|was)\b/.test(t)) break; // a plan, not something done
    const out = { kind: 'activity', type, when, raw };
    const mins = all(t, /(\d+(?:\.\d+)?) ?(?:minutes?|mins?)\b/g), hrs = all(t, /(\d+(?:\.\d+)?) ?(?:hours?|hrs?)\b/g), km = all(t, /(\d+(?:\.\d+)?) ?(?:km|kilomet\w+|k)\b/g);
    if (mins.length > 1 || hrs.length > 1 || km.length > 1) return { kind: 'unknown', raw, ask: 'I heard more than one duration or distance.' };
    if (mins.length || hrs.length) out.duration = Math.round((hrs[0] || 0) * 60 + (mins[0] || 0));
    if (km.length) out.distance = km[0];
    out.intensity = /\b(easy|gentle|light|steady)\b/.test(t) ? 'Easy' : /\bmoderate\b/.test(t) ? 'Moderate' : /\b(hard|tough|intense|flat out)\b/.test(t) ? 'Hard' : '';
    return out;
  }

  if (area || /\b(feel|feeling|felt|slept|sleep|tired|mentally|physically|stressed)\b/.test(t)) return { kind: 'note', text: raw, when, raw };
  return { kind: 'unknown', raw };
}

// Keyword reading of a Train Around Me request.
export function parseAdapt(text) {
  const t = numify(text || ''), out = {};
  const mins = all(t, /(\d+) ?(?:minutes?|mins?)\b/g); if (mins.length === 1) out.minutes = mins[0];
  if (/\bhotel\b/.test(t)) out.place = 'hotel'; else if (/\b(commercial|public|big) gym\b|\bthe gym\b/.test(t)) out.place = 'commercial';
  else if (/\b(no equipment|no kit|bodyweight only)\b/.test(t)) out.place = 'none'; else if (/\b(travelling|traveling|away|on the road)\b/.test(t)) out.place = 'travel'; else if (/\bhome\b/.test(t)) out.place = 'home';
  if (/\b(terribl\w*|badly|awful|rough|exhausted|knackered|shattered|tired|wiped|run down|slept (poorly|badly))\b/.test(t)) out.feeling = 'rough';
  else if (/\b(brilliant|great|amazing|strong|fresh|fantastic|really good)\b/.test(t)) out.feeling = 'great';
  const areas = BAD.test(t) || /\b(my|the)\b/.test(t) ? findAreas(t) : []; if (areas.length && (BAD.test(t))) out.areas = areas;
  const d = t.match(/\b(\d+) days? off\b/); if (d) out.daysOff = +d[1];
  for (const [type, re] of ACTIVITY_WORDS) if (type !== 'rest' && re.test(t) && /\binstead\b/.test(t)) out.instead = type;
  return out;
}
