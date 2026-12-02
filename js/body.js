// Original front and back body figure, drawn as simple shapes. Used for the muscle map,
// for showing what an exercise works, for muscle balance and for the My Body injury map.
// Shapes are drawn for the figure's left half of the picture (x < 100) and mirrored.

const SIL = 'M100 47 L92 49 L92 58 Q77 60 63 64 Q48 68 46 84 L44 122 L40 162 L38 196 Q35 212 42 215 Q49 215 48 200 L53 162 L62 124 L67 99 L70 140 Q73 168 74 190 Q70 206 70 222 L72 302 L76 330 L76 382 L78 396 Q73 406 81 407 L96 407 L96 396 L95 342 L97 302 L99 238 L100 236 Z';
const E = (cx, cy, rx, ry) => `<ellipse cx="${cx}" cy="${cy}" rx="${rx}" ry="${ry}"/>`;
const P = d => `<path d="${d}"/>`;
const R = (x, y, w, h) => `<rect x="${x}" y="${y}" width="${w}" height="${h}" rx="3"/>`;

const SHAPES = {
  front: [
    ['Traps', P('M92 57 Q80 60 68 64 Q80 66 92 62 Z')],
    ['Chest', P('M98 68 L72 69 Q64 82 70 99 Q84 107 98 103 Z')],
    ['Front delts', E(62, 78, 8, 12)],
    ['Side delts', E(51, 84, 5.5, 12)],
    ['Biceps', E(54.5, 112, 7, 17)],
    ['Forearms', E(47, 160, 5.5, 21)],
    ['Core', R(87, 108, 12, 74)],
    ['Core', P('M75 112 L85 112 L85 178 Q79 176 76 170 Z')],
    ['Quads', E(84, 266, 11, 38)],
    ['Adductors', E(95.5, 250, 3, 17)],
    ['Calves', E(84, 352, 7, 24)]
  ],
  back: [
    ['Traps', P('M100 49 L92 51 L92 58 Q79 61 66 66 Q80 72 91 94 L100 126 Z')],
    ['Upper back', P('M89 90 Q80 78 69 83 Q67 97 75 106 Q86 110 95 114 Z')],
    ['Rear delts', E(60, 79, 8, 11)],
    ['Side delts', E(50, 86, 5, 11)],
    ['Lats', P('M70 102 Q69 132 77 160 Q87 177 98 178 L98 132 Q90 116 78 108 Z')],
    ['Lower back', R(91, 150, 8, 42)],
    ['Triceps', E(54, 112, 7.5, 17)],
    ['Forearms', E(47, 160, 5.5, 21)],
    ['Glutes', E(86, 214, 14, 16)],
    ['Hamstrings', E(85, 272, 11, 34)],
    ['Adductors', E(95.5, 250, 3, 14)],
    ['Calves', E(85, 348, 9, 25)]
  ]
};

// Joint and area hotspots for My Body, in left half coordinates.
const SPOTS = {
  front: { 'Neck and traps': [84, 60], 'Shoulder': [55, 74], 'Elbow': [55, 130], 'Wrist': [44, 196], 'Hip': [74, 212], 'Quadriceps': [84, 262], 'Knee': [85, 316], 'Foot': [86, 398] },
  back: { 'Neck and traps': [86, 62], 'Shoulder': [56, 76], 'Mid back': [82, 108], 'Elbow': [55, 130], 'Lower back': [91, 182], 'Hip': [78, 212], 'Hamstring': [85, 272], 'Calf': [85, 346], 'Foot': [86, 398] }
};
const CENTRAL = ['Neck and traps', 'Mid back', 'Lower back'];

// The figure's own left is on the viewer's right from the front, and on the viewer's left from behind.
function spotX(view, x, side) {
  if (side === 'centre') return 100;
  const viewerLeft = view === 'back' ? side === 'Left' : side === 'Right';
  return viewerLeft ? x : 200 - x;
}

function shell(view, inner, label) {
  const l = view === 'front' ? ['R', 'L'] : ['L', 'R'];
  return `<svg class="fig" viewBox="0 0 200 420" role="img" aria-label="${label}">
  <path class="sil" d="${SIL}"/><g transform="matrix(-1 0 0 1 200 0)"><path class="sil" d="${SIL}"/></g><circle class="sil" cx="100" cy="29" r="17"/>
  ${inner}
  <text x="8" y="16" class="figl">${l[0]}</text><text x="192" y="16" class="figl" text-anchor="end">${l[1]}</text>
  <text x="100" y="418" class="figl" text-anchor="middle">${view === 'front' ? 'Front' : 'Back'}</text></svg>`;
}

// heat: { muscle: 0 to 1 }, sel: muscle name, tap: make muscles tappable.
export function muscleFigure(view, { heat = {}, sel = null, tap = false, label = '' } = {}) {
  const shape = ([m, tag]) => {
    const v = heat[m] || 0;
    const attrs = `class="mu${v ? ' on' : ''}${m === sel ? ' sel' : ''}"${v ? ` style="fill-opacity:${(0.22 + 0.78 * Math.min(1, v)).toFixed(2)}"` : ''}${tap ? ` data-a="muscle" data-m="${m}"` : ''}`;
    return tag.replace(/^<(\w+)/, `<$1 ${attrs}`);
  };
  const half = SHAPES[view].map(shape).join('');
  return shell(view, `${half}<g transform="matrix(-1 0 0 1 200 0)">${half}</g>`, label || `${view === 'front' ? 'Front' : 'Back'} muscle map`);
}

// records: [{ area, side, status }]. Every area gets a tappable spot so new records can be added.
export function injuryFigure(view, records) {
  const rank = { active: 4, improving: 3, historical: 2, resolved: 1 };
  const out = [];
  for (const [area, [x, y]] of Object.entries(SPOTS[view])) {
    // Central areas show 1 spot in the middle, plus side spots only where a record names a side.
    const sides = CENTRAL.includes(area) ? ['centre', ...['Left', 'Right'].filter(sd => records.some(r => r.area === area && r.side === sd))] : ['Left', 'Right'];
    for (const side of sides) {
      const recs = records.filter(r => r.area === area && (side === 'centre' ? /Not app|Both/.test(r.side || '') : (r.side === side || (!CENTRAL.includes(area) && /Both|Not app/.test(r.side || '')))));
      const top = recs.sort((a, b) => (rank[b.status] || 0) - (rank[a.status] || 0))[0];
      const cx = spotX(view, x, side), st = top ? top.status : 'none';
      const nm = `${side === 'centre' ? '' : side + ' '}${area}${top ? ', ' + top.status : ''}`;
      out.push(`<g class="spot ${st}" data-a="bodySpot" data-area="${area}" data-side="${side === 'centre' ? 'Not applicable' : side}"><title>${nm}</title><circle class="hit" cx="${cx}" cy="${y}" r="13"/><circle class="dot" cx="${cx}" cy="${y}" r="${top ? 7 : 4.5}"/></g>`);
    }
  }
  return shell(view, out.join(''), `${view === 'front' ? 'Front' : 'Back'} body map`);
}
