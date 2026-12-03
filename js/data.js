// Static reference data. Nothing personal lives in this file.
// Personal details are imported on the device and stored locally only.

export const EQUIPMENT = [
  ['barbell', 'Olympic barbell and plates'], ['bench', 'Adjustable bench'], ['dumbbells', 'Dumbbells'],
  ['cable', 'Cable machine'], ['pulldown', 'Lat pulldown'], ['hamcurl', 'Hamstring curl machine'],
  ['legext', 'Leg extension machine'], ['ssb', 'Safety squat bar'], ['trapbar', 'Trap bar'],
  ['bands', 'Resistance bands'], ['tribar', 'Triangle bar attachment'], ['shouldermachine', 'Shoulder press machine'],
  ['pecdeck', 'Pec deck'], ['legpress', 'Leg press'], ['smith', 'Smith machine']
];

export const EQUIPMENT_PROFILES = {
  home: { name: 'Home gym', items: ['barbell', 'bench', 'dumbbells', 'cable', 'pulldown', 'hamcurl', 'legext', 'ssb', 'trapbar', 'bands', 'tribar'] },
  commercial: { name: 'Commercial gym', items: EQUIPMENT.map(e => e[0]) },
  hotel: { name: 'Hotel gym', items: ['bench', 'dumbbells', 'cable'] },
  travel: { name: 'Travelling', items: ['bands'] },
  none: { name: 'No equipment', items: [] }
};

// load: barbell = total weight including the bar, dumbbell = weight per dumbbell,
// machine and cable = stack resistance, bodyweight = no load.
const ex = (id, name, primary, secondary, needs, load, kind, extra = {}) =>
  ({ id, name, primary, secondary, needs, load, kind, tempo: 'About 3 seconds down, controlled', ...extra });

// Body areas each exercise loads most. Used to flag or leave out movements when an area is sore.
const AREAS = {'bench': ['Shoulder', 'Wrist', 'Elbow'], 'db-press': ['Shoulder', 'Wrist', 'Elbow'], 'db-shoulder': ['Shoulder', 'Elbow', 'Neck and traps'], 'tri-pushdown': ['Elbow'], 'sa-pulldown': ['Shoulder', 'Mid back', 'Elbow'], 'cs-row': ['Mid back', 'Lower back', 'Elbow', 'Neck and traps'], 'reverse-fly': ['Shoulder', 'Mid back'], 'hammer-curl': ['Elbow', 'Wrist'], 'db-curl': ['Elbow', 'Wrist'], 'shrug': ['Neck and traps'], 'bw-squat': ['Knee', 'Lower back', 'Hip'], 'ham-curl': ['Knee', 'Hamstring'], 'leg-ext': ['Knee', 'Quadriceps'], 'calf-raise': ['Calf', 'Foot'], 'bss': ['Knee', 'Hip', 'Quadriceps', 'Foot'], 'bird-dog': ['Lower back']};

export const EXERCISES = [
  ex('bench', 'Flat barbell bench press', ['Chest'], ['Triceps', 'Front delts'], ['barbell', 'bench'], 'barbell', 'compound'),
  ex('db-press', 'Flat dumbbell chest press', ['Chest'], ['Triceps', 'Front delts'], ['dumbbells', 'bench'], 'dumbbell', 'compound'),
  ex('db-shoulder', 'Supported dumbbell shoulder press', ['Front delts', 'Side delts'], ['Triceps', 'Traps'], ['dumbbells', 'bench'], 'dumbbell', 'compound'),
  ex('tri-pushdown', 'Triangle bar triceps pushdown', ['Triceps'], [], ['cable', 'tribar'], 'cable', 'isolation'),
  ex('sa-pulldown', 'Single arm cable pulldown', ['Lats'], ['Biceps', 'Upper back', 'Rear delts'], ['cable'], 'cable', 'compound', { unilateral: true }),
  ex('cs-row', 'Chest supported dumbbell row', ['Upper back', 'Lats'], ['Biceps', 'Rear delts'], ['dumbbells', 'bench'], 'dumbbell', 'compound'),
  ex('reverse-fly', 'Standing cable reverse fly', ['Rear delts'], ['Upper back'], ['cable'], 'cable', 'isolation'),
  ex('hammer-curl', 'Standing hammer curl', ['Biceps'], ['Forearms'], ['dumbbells'], 'dumbbell', 'isolation'),
  ex('db-curl', 'Standing dumbbell curl', ['Biceps'], ['Forearms'], ['dumbbells'], 'dumbbell', 'isolation'),
  ex('shrug', 'Light dumbbell shrug', ['Traps'], [], ['dumbbells'], 'dumbbell', 'isolation'),
  ex('bw-squat', 'Bodyweight squat', ['Quads'], ['Glutes', 'Adductors'], [], 'bodyweight', 'compound'),
  ex('ham-curl', 'Hamstring curl', ['Hamstrings'], [], ['hamcurl'], 'machine', 'isolation'),
  ex('leg-ext', 'Light leg extension', ['Quads'], [], ['legext'], 'machine', 'isolation'),
  ex('calf-raise', 'Calf raise', ['Calves'], [], [], 'bodyweight', 'isolation'),
  ex('bss', 'Bulgarian split squat', ['Quads', 'Glutes'], ['Adductors', 'Hamstrings'], ['bench'], 'dumbbell', 'compound', { unilateral: true, optionalLoad: true }),
  ex('bird-dog', 'Bird dog', ['Core', 'Lower back'], ['Glutes'], [], 'bodyweight', 'isolation', { unilateral: true })
].map(e => ({ ...e, areas: AREAS[e.id] || [] }));

const it = (exId, sets, reps, note) => ({ exId, sets, reps, ...(note ? { note } : {}) });

// Provisional starting programme. Editable in the app.
export const DEFAULT_PROGRAMME = [
  { id: 's1', name: 'Chest, shoulders and triceps', items: [it('bench', [3, 3], [8, 10]), it('db-shoulder', [2, 2], [10, 12]), it('tri-pushdown', [2, 3], [12, 15])] },
  { id: 's2', name: 'Back, rear delts and biceps', items: [it('sa-pulldown', [3, 3], [10, 12]), it('cs-row', [2, 2], [10, 12]), it('reverse-fly', [2, 3], [12, 15]), it('hammer-curl', [2, 2], [10, 12])] },
  { id: 's3', name: 'Legs A', items: [it('bw-squat', [2, 2], [15, 15]), it('ham-curl', [3, 3], [10, 15]), it('leg-ext', [2, 2], [12, 15], 'Can be supersetted with calf raises if comfortable'), it('calf-raise', [2, 2], [15, 15]), it('bss', [2, 2], [8, 8])] },
  { id: 's4', name: 'Chest, shoulders and triceps', items: [it('db-press', [3, 3], [10, 12]), it('db-shoulder', [2, 2], [10, 12]), it('tri-pushdown', [3, 3], [12, 15])] },
  { id: 's5', name: 'Back, traps and biceps', items: [it('sa-pulldown', [3, 3], [10, 12]), it('cs-row', [2, 2], [12, 15]), it('shrug', [2, 2], [12, 15]), it('db-curl', [2, 2], [10, 12])] },
  { id: 's6', name: 'Legs B', items: [it('bw-squat', [2, 2], [15, 15]), it('ham-curl', [3, 3], [12, 15]), it('bss', [2, 3], [8, 8]), it('calf-raise', [2, 2], [15, 15]), it('bird-dog', [2, 2], [6, 6], 'Only if comfortable')] }
];

export const RESET_ORDER = ['bw-squat', 'bench', 'db-press', 'sa-pulldown', 'cs-row', 'reverse-fly', 'ham-curl', 'hammer-curl'];

export const ACTIVITY_TYPES = [
  ['walk', 'Walking', 'light'], ['cycle-in', 'Indoor cycling', 'cardio'], ['cycle-out', 'Outdoor cycling', 'cardio'],
  ['run', 'Running', 'cardio'], ['pilates', 'Pilates', 'light'], ['mobility', 'Mobility', 'light'],
  ['swim', 'Swimming', 'cardio'], ['golf', 'Golf', 'light'], ['hike', 'Hiking', 'cardio'],
  ['rehab', 'Rehabilitation', 'light'], ['other', 'Other', 'light'], ['rest', 'Complete rest', 'rest']
];

export const BODY_AREAS = ['Shoulder', 'Wrist', 'Elbow', 'Neck and traps', 'Mid back', 'Lower back', 'Hip', 'Knee', 'Quadriceps', 'Hamstring', 'Calf', 'Foot', 'Other'];
export const SIDES = ['Left', 'Right', 'Both', 'Not applicable'];
export const STATUSES = ['active', 'improving', 'historical', 'resolved'];
export const TOLERANCES = ['Not set', 'Established and comfortable', 'Currently testing', 'Modified', 'Temporarily paused', 'Avoid for now'];
export const LOAD_LABEL = { barbell: 'kg total, bar included', dumbbell: 'kg per dumbbell', machine: 'kg on the stack', cable: 'kg on the stack', bodyweight: 'bodyweight' };

// Muscle groups used across the app. Plain language descriptions for the muscle map.
// view: which side of the body map shows it best.
export const MUSCLES = {
  'Chest': { view: 'front', what: 'Pectorals. Push the arms forwards and across the body, as in a press.', look: 'Builds thickness and projection across the front of the torso.' },
  'Front delts': { view: 'front', what: 'Front of the shoulder. Raises the arm forwards and helps every press.', look: 'Usually well trained already by chest and shoulder pressing.' },
  'Side delts': { view: 'front', what: 'Outer shoulder. Lifts the arm out to the side.', look: 'Adds width at the top of the frame, which makes the waist look narrower.' },
  'Rear delts': { view: 'back', what: 'Back of the shoulder. Pulls the arm backwards and out, as in a reverse fly.', look: 'Rounds out the shoulder from the side and behind, and supports shoulder posture.' },
  'Triceps': { view: 'back', what: 'Back of the upper arm, about two thirds of its size. Straightens the elbow.', look: 'The main driver of upper arm thickness.' },
  'Biceps': { view: 'front', what: 'Front of the upper arm. Bends the elbow and turns the palm up.', look: 'Adds peak and fullness to the front of the arm.' },
  'Forearms': { view: 'front', what: 'Grip and wrist muscles. Work hard in every pull and curl.', look: 'Fills out the lower arm.' },
  'Traps': { view: 'back', what: 'Trapezius. Lifts and steadies the shoulder blades and supports the neck.', look: 'Thickens the neckline and upper back.' },
  'Upper back': { view: 'back', what: 'Rhomboids, mid traps and teres. Pull the shoulder blades back and together.', look: 'Builds back thickness and helps posture.' },
  'Lats': { view: 'back', what: 'Latissimus dorsi. Pull the arms down and back, as in a pulldown.', look: 'The main source of back width and the V taper.' },
  'Lower back': { view: 'back', what: 'Spinal erectors. Keep the spine upright and steady under load.', look: 'Mostly about resilience rather than size.' },
  'Core': { view: 'front', what: 'Abdominals and obliques. Brace the trunk and resist twisting.', look: 'Definition comes mainly from low body fat. Training keeps them strong.' },
  'Glutes': { view: 'back', what: 'Gluteus muscles. Extend and steady the hip in squats, lunges and split squats.', look: 'Shape the hips and support the knees and lower back.' },
  'Quads': { view: 'front', what: 'Front of the thigh. Straighten the knee.', look: 'Most of the thigh size from the front.' },
  'Hamstrings': { view: 'back', what: 'Back of the thigh. Bend the knee and extend the hip.', look: 'Balance the thigh from the side and protect the knee.' },
  'Adductors': { view: 'front', what: 'Inner thigh. Pull the legs together and steady the hip.', look: 'Fill out the inner thigh.' },
  'Calves': { view: 'back', what: 'Gastrocnemius and soleus. Point the foot and push off the ground.', look: 'Balance the lower leg.' }
};
export const MUSCLE_ORDER = Object.keys(MUSCLES);
export const PRIORITY_LEVELS = [['', 'Not set'], ['very-high', 'Very high'], ['high', 'High'], ['medium-high', 'Medium high'], ['medium', 'Medium'], ['maintain', 'Maintain']];

// Demonstration videos. Each title and channel was confirmed with YouTube's own record on 3 December 2026.
// They were not watched frame by frame, so the app says so and lets the user flag a mismatch or add their own link.
const yt = (id, title, source, note = '') => ({ url: `https://www.youtube.com/watch?v=${id}`, title, source, note });
export const VIDEO_CHECKED = '2026-12-03';
export const VIDEOS = {
  'bench': yt('CjHIKDQ4RQo', 'How To Do A Barbell Bench Press Correctly', 'PureGym'),
  'db-press': yt('WLTU1j7Ur8M', 'Dumbbell Bench Press: Form, Muscles Worked, and Benefits', 'BarBend'),
  'db-shoulder': yt('SjFAL9nLKnw', 'How to do the Seated Shoulder Press', 'Max Euceda', 'The video uses a bench at about 60 degrees. Follow the angle in your own cues.'),
  'tri-pushdown': yt('9is5WxWZoSo', 'Standing Cable Tricep Pushdown with V Bar', 'Live Lean TV', 'A V bar and a triangle bar are the same attachment.'),
  'sa-pulldown': yt('LPahgWM7eUU', 'How To Do Single Lat Pulldowns', 'PureGym'),
  'cs-row': yt('ro2vfHfD0DQ', 'How To Do A Chest Supported Dumbbell Row Correctly', 'Jack Hanrahan Fitness'),
  'reverse-fly': yt('IaPphp40p64', 'How To: Standing Cable Reverse Fly', 'Live Lean TV'),
  'hammer-curl': yt('B4RznoFvTl4', 'How To Do Hammer Curls', 'PureGym'),
  'db-curl': yt('lDKwWXnzxDY', 'How To Do Dumbbell Bicep Curl', 'OriGym'),
  'shrug': yt('pKJtAOoTuoE', 'DB Shrugs (Exercise Library)', 'Horton Barbell', 'Keep the weight light and avoid neck tension.'),
  'bw-squat': yt('LLyhvvdcLB8', 'Bodyweight Squats (Exercise Library)', 'Horton Barbell', 'Go only as deep as feels comfortable.'),
  'ham-curl': yt('SbSNUXPRkc8', 'How To Do A Lying Leg Curl (Prone Leg Curl)', 'PureGym', 'This is the lying version. A seated machine sets up differently.'),
  'leg-ext': yt('4ZDm5EbiFI8', 'How To Do A Leg Extension', 'PureGym'),
  'calf-raise': yt('Zep-wKHWkNM', 'How To Do Calf Raises', 'PureGym', 'Shown on both legs. Your plan may use single leg raises.'),
  'bss': yt('_ggvauveEuk', 'How to Do Bulgarian Split Squats', 'All Strength Training'),
  'bird-dog': yt('LaLKNS7mxrk', 'Bird Dog Exercise for Beginners', 'Margaret Martin, Physical Therapist')
};
export const LOADS = [['barbell', 'Barbell, total weight'], ['dumbbell', 'Dumbbells, weight each'], ['machine', 'Machine'], ['cable', 'Cable'], ['bodyweight', 'Bodyweight']];

// Skinfold sites for callipers, measured in millimetres on the right side by convention.
export const SKINFOLDS = [['chest', 'Chest'], ['abdomen', 'Abdomen'], ['thigh', 'Thigh'], ['subscapular', 'Back'], ['triceps', 'Back of arm'], ['suprailiac', 'Above hip'], ['midaxillary', 'Under armpit']];
