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
  ex('db-shoulder', 'Supported dumbbell shoulder press', ['Shoulders'], ['Triceps'], ['dumbbells', 'bench'], 'dumbbell', 'compound'),
  ex('tri-pushdown', 'Triangle bar triceps pushdown', ['Triceps'], [], ['cable', 'tribar'], 'cable', 'isolation'),
  ex('sa-pulldown', 'Single arm cable pulldown', ['Lats'], ['Biceps', 'Rear delts'], ['cable'], 'cable', 'compound', { unilateral: true }),
  ex('cs-row', 'Chest supported dumbbell row', ['Back'], ['Lats', 'Biceps', 'Rear delts'], ['dumbbells', 'bench'], 'dumbbell', 'compound'),
  ex('reverse-fly', 'Standing cable reverse fly', ['Rear delts'], ['Back'], ['cable'], 'cable', 'isolation'),
  ex('hammer-curl', 'Standing hammer curl', ['Biceps'], ['Forearms'], ['dumbbells'], 'dumbbell', 'isolation'),
  ex('db-curl', 'Standing dumbbell curl', ['Biceps'], ['Forearms'], ['dumbbells'], 'dumbbell', 'isolation'),
  ex('shrug', 'Light dumbbell shrug', ['Traps'], [], ['dumbbells'], 'dumbbell', 'isolation'),
  ex('bw-squat', 'Bodyweight squat', ['Quads'], ['Glutes', 'Adductors'], [], 'bodyweight', 'compound'),
  ex('ham-curl', 'Hamstring curl', ['Hamstrings'], [], ['hamcurl'], 'machine', 'isolation'),
  ex('leg-ext', 'Light leg extension', ['Quads'], [], ['legext'], 'machine', 'isolation'),
  ex('calf-raise', 'Calf raise', ['Calves'], [], [], 'bodyweight', 'isolation'),
  ex('bss', 'Bulgarian split squat', ['Quads'], ['Glutes', 'Adductors', 'Hamstrings'], ['bench'], 'dumbbell', 'compound', { unilateral: true, optionalLoad: true }),
  ex('bird-dog', 'Bird dog', ['Core'], ['Glutes'], [], 'bodyweight', 'isolation', { unilateral: true })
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

export const RESET_ORDER = ['bw-squat', 'bench', 'db-press', 'sa-pulldown', 'cs-row', 'ham-curl', 'hammer-curl'];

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
