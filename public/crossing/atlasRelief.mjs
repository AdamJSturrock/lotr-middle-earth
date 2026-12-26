import { rivers } from './atlasWaters.mjs';

// World coordinates and heights in km. X east, Z south. The open shore
// runs north to south beyond both map edges. Land lies east of an odd
// number of crossings of a westward ray, even inside the long firths.
const shore = [
  [-1204,-1590],[-1160,-1434],[-1182,-1366],[-1135,-1310],[-1158,-1259],
  [-1082,-1214],[-1094,-1175],[-1042,-1149],[-1067,-1090],[-999,-1073],
  [-985,-1028],[-933,-1001],[-912,-951],[-935,-920],[-899,-885],
  [-934,-863],[-947,-814],[-993,-776],[-1005,-728],[-1042,-702],
  [-1064,-656],[-1112,-632],[-1131,-588],[-1105,-597],[-1082,-571],
  // Forlindon, the Gulf of Lune and Harlindon.
  [-1046,-572],[-1011,-551],[-976,-548],[-949,-533],[-925,-536],
  [-913,-560],[-899,-570],[-900,-538],[-919,-520],[-932,-509],
  [-967,-505],[-996,-478],[-1048,-465],[-1072,-435],[-1045,-422],
  [-1023,-369],[-976,-344],[-947,-294],[-941,-246],[-911,-228],
  [-897,-259],[-868,-271],[-853,-249],[-810,-226],[-781,-188],
  // The long coast of Minhiriath, Greyflood estuary and the Isen.
  [-741,-159],[-711,-164],[-690,-127],[-650,-96],[-616,-87],
  [-588,-54],[-559,-48],[-542,-22],[-516,-18],[-488,-16],[-507,-1],
  [-496,19],[-461,29],[-434,56],[-408,53],[-371,88],[-318,95],
  [-295,119],[-261,131],[-282,142],[-288,167],[-313,186],[-322,212],
  // Cape of Andrast, Anfalas, the promontory of Belfalas.
  [-363,239],[-328,244],[-295,232],[-266,251],[-223,249],[-190,267],
  [-153,260],[-105,288],[-83,278],[-29,307],[-2,303],[37,330],
  [65,316],[88,325],[95,352],[76,380],[94,391],[101,423],[132,443],
  [144,471],[169,449],[173,419],[205,401],[219,414],[238,409],
  // Head of the bay, Ethir Anduin and the long bight of Harondor.
  [252,441],[249,470],[270,489],[265,507],[238,512],[246,524],
  [232,534],[244,542],[253,551],[267,545],[288,562],[313,550],
  [353,562],[387,594],[378,623],[337,651],[324,680],[284,695],
  [256,739],[201,767],[191,795],[139,819],[117,844],[88,858],
  // Haven of Umbar and the southern headlands.
  [72,888],[119,877],[144,881],[169,896],[141,897],[119,909],
  [80,910],[51,899],[41,928],[72,962],[65,988],[94,1014],
  [77,1064],[29,1087],[21,1121],[-11,1155],[-26,1214],[-86,1250],
  [-92,1310],[-151,1390],
];

let seed = 0x7c954ef3;
function randomSigned() {
  seed ^= seed << 13;
  seed ^= seed >>> 17;
  seed ^= seed << 5;
  return seed / 2147483648;
}

// Displace normal to each chord. Subdivision keeps every authored cape
// and estuary fixed, and gives the inset the same coves as the mesh.
export const coastline = [shore[0]];
function subdivide(a, b) {
  const dx = b[0] - a[0], dz = b[1] - a[1];
  if (dx * dx + dz * dz < 16) {
    coastline.push(b);
    return;
  }
  const k = randomSigned() * 0.139;
  const m = [(a[0] + b[0]) * 0.5 - dz * k, (a[1] + b[1]) * 0.5 + dx * k];
  subdivide(a, m);
  subdivide(m, b);
}
for (let i = 1; i < shore.length; i++) subdivide(shore[i - 1], shore[i]);

function clamp(t) { return Math.max(0, Math.min(1, t)); }
function smooth(t) {
  t = clamp(t);
  return t * t * (3 - 2 * t);
}
function sq(t) { return t * t; }
function segment(a, b) {
  const x = a[0], z = a[1], dx = b[0] - x, dz = b[1] - z;
  return { x, z, dx, dz, inv: 1 / (dx * dx + dz * dz) };
}
function distance2(s, x, z) {
  const u = x - s.x, v = z - s.z;
  const t = clamp((u * s.dx + v * s.dz) * s.inv);
  return sq(u - t * s.dx) + sq(v - t * s.dz);
}

// 16 km cells. Retain only edges within a cell diagonal of the nearest
// edge to its centre. Farther edges cannot win anywhere in that cell.
const N = 208, ORIGIN = 1664, SHELF = 104;
const edges = new Array(N * N);
const ranges = new Array(N * N);
const rows = new Array(ORIGIN * 2);
function cell(x) { return Math.floor((x + ORIGIN) / 16); }
function indexSegment(bins, s, pad) {
  const left = Math.max(0, cell(s.x + Math.min(0, s.dx) - pad));
  const right = Math.min(N - 1, cell(s.x + Math.max(0, s.dx) + pad));
  const top = Math.max(0, cell(s.z + Math.min(0, s.dz) - pad));
  const bottom = Math.min(N - 1, cell(s.z + Math.max(0, s.dz) + pad));
  for (let j = top; j <= bottom; j++) {
    for (let i = left; i <= right; i++) (bins[j * N + i] ??= []).push(s);
  }
}
for (let i = 1; i < coastline.length; i++) {
  const a = coastline[i - 1], b = coastline[i], s = segment(a, b);
  indexSegment(edges, s, SHELF);
  const end = Math.floor(Math.max(a[1], b[1])) + ORIGIN;
  for (let j = Math.floor(Math.min(a[1], b[1])) + ORIGIN; j <= end; j++) {
    (rows[j] ??= []).push(s);
  }
}
edges.forEach((list, i) => {
  const x = (i % N) * 16 + 8 - ORIGIN, z = Math.floor(i / N) * 16 + 8 - ORIGIN;
  let best = SHELF * SHELF;
  for (const s of list) best = Math.min(best, distance2(s, x, z));
  const limit = sq(Math.sqrt(best) + 23);
  edges[i] = list.filter(s => distance2(s, x, z) <= limit);
});

function coastDistance(x, z) {
  if (x > 500) return SHELF;
  const row = rows[Math.floor(z) + ORIGIN];
  let land = false;
  if (row) for (let i = 0; i < row.length; i++) {
    const s = row[i];
    if ((s.z > z) !== (s.z + s.dz > z) && s.x + (z - s.z) * s.dx / s.dz < x) land = !land;
  }
  const list = edges[cell(z) * N + cell(x)];
  let d = SHELF * SHELF;
  if (list) for (let i = 0; i < list.length; i++) d = Math.min(d, distance2(list[i], x, z));
  return (land ? 1 : -1) * Math.sqrt(d);
}

// Rotated, offset octaves of smooth value noise. Scramble the row
// offsets to avoid a visible short vertical repeat at ground scale.
const values = new Float32Array(65536);
seed = 0xfc722bdb; // Coast edits must not move inland peaks.
for (let i = 0; i < values.length; i++) values[i] = randomSigned();
export function noise(x, z) {
  const i = Math.floor(x), j = Math.floor(z);
  const u = x - i, v = z - j;
  const a = u * u * (3 - 2 * u), b = v * v * (3 - 2 * v);
  const p = i + j * 15731, q = p + 15731;
  const lo = values[p & 65535], hi = values[q & 65535];
  return (lo + a * (values[(p + 1) & 65535] - lo)) * (1 - b)
    + (hi + a * (values[(q + 1) & 65535] - hi)) * b;
}

// Crest controls are [east, south, uplift, optional half-width]. Low
// saddles are part of the spine so the two flanks fall into the same pass.
function chain(width, ...points) {
  for (let i = 1; i < points.length; i++) {
    const a = points[i - 1], b = points[i], s = segment(a, b);
    s.h = a[2];
    s.dh = b[2] - a[2];
    s.w = a[3] ?? width;
    s.dw = (b[3] ?? width) - s.w;
    indexSegment(ranges, s, Math.max(s.w, s.w + s.dw));
  }
}

// Misty Mountains, the shoulders of the three peaks and the southern horns.
chain(61, [100,-921,3.9],[83,-888,3.2],[94,-857,2.6,43],[75,-815,3.8],
  [62,-766,3.1],[83,-730,4.1],[59,-685,3.5],[64,-660,1.35,38],
  [53,-632,3.4],[67,-586,3.9],[45,-545,2.4],[54,-499,3.8],
  [33,-458,3.4],[40,-410,4.2],[59,-373,3.1],[50,-344,4.2],
  [48,-321,2.1,45],[39,-301,4.5],[48,-284,4],[24,-253,3.7],
  [29,-202,3],[12,-166,3.6],[25,-126,3.2],[13,-93,3.8,48],
  [-6,-65,3.1,42],[-13,-31,2.6,30],[-7,-12,1.5,18],[0,0,0,10]);
chain(33, [68,-740,2.8],[24,-730,1.7],[-12,-701,0.45]);
chain(29, [59,-579,3.1],[97,-548,1.5],[104,-509,0.4]);
chain(34, [41,-405,3.3],[-8,-392,1.8],[-46,-362,0.5]);
chain(25, [42,-306,3.4],[68,-299,3.2],[83,-276,1.1]);
chain(24, [15,-93,2.6],[46,-76,1.7],[54,-52,0.5]);
chain(19, [-9,-40,2.1],[-32,-16,1.6],[-28,15,0.3]);
chain(15, [10,-60,2.5],[15,-25,1.9],[11,-4,0.7]);

// Grey Mountains, Withered Heath, Iron Hills and the isolated Lonely Mountain.
chain(57, [98,-922,3.8],[157,-951,3.1],[208,-932,2.8],[252,-948,3.6],
  [320,-915,3.5],[365,-924,2.4],[407,-906,3.4],[458,-916,2.8],
  [502,-899,3.2],[565,-884,1.6],[601,-851,0.4]);
chain(43, [352,-933,2.6],[423,-965,2.9],[509,-970,2.2],[582,-950,0.9]);
chain(45, [659,-723,0.3],[712,-747,1.1],[748,-733,1.4],[789,-752,1.8],
  [855,-759,1.2],[897,-787,0.4]);
chain(21, [449,-843,0.12],[476,-831,3.7,26],[497,-820,0.3,13]);
chain(13, [472,-857,0.3],[476,-831,3.6],[469,-813,0.45]);
chain(36, [319,-630,0.2],[375,-603,1.15],[436,-610,1.4],[481,-581,0.25]);

// Ered Luin split at the Gulf, the northern waste, Evendim, North Downs,
// Weather Hills, Barrow-downs and the folded hills of central Eriador.
chain(55, [-1052,-1145,0.6],[-961,-1061,1.5],[-873,-1009,2.1],[-841,-947,2.7],
  [-870,-891,2.4],[-851,-835,2.8],[-883,-777,3.2],[-872,-724,2.3],
  [-898,-666,3.1],[-883,-609,1.6],[-889,-565,0.15,22]);
chain(49, [-886,-509,0.26,18],[-899,-471,2.3],[-878,-433,2.7],
  [-893,-382,2.2],[-866,-333,1.7],[-837,-299,0.3]);
chain(92, [-849,-1022,1.5],[-696,-1077,2.1],[-558,-1045,1.7],[-431,-1087,2.5],
  [-278,-1063,2],[-165,-1115,1.5],[-51,-1082,1.9],[96,-942,2.8]);
chain(46, [-287,-844,0.3],[-219,-918,1.5],[-145,-934,2],[-56,-921,1.1],[95,-920,3]);
chain(48, [-754,-652,0.25],[-692,-708,0.92],[-641,-690,0.61],[-609,-652,0.16]);
chain(40, [-535,-761,0.27],[-486,-718,0.65],[-464,-678,0.41],[-458,-617,0.1]);
chain(18, [-338,-634,0.13],[-354,-593,0.48],[-368,-550,0.51],[-370,-536,0.05]);
chain(25, [-542,-530,0.07],[-521,-477,0.24],[-488,-452,0.08]);
chain(38, [-453,-420,0.12],[-400,-378,0.48],[-335,-377,0.41],[-281,-346,0.06]);

// White Mountains. Leave the Gap open, with fingers enclosing the Deep,
// Harrowdale and the narrow eastern spur below the Pelennor.
chain(52, [-309,209,0.25,25],[-259,180,1.2,32],[-229,164,2.4],[-183,171,2.9],
  [-143,143,3.5],[-96,129,2.6],[-58,101,3.6],[-20,113,3.1],[0,101,3.9,42],
  [34,118,3.3],[73,115,4.2],[102,146,3.5],[150,159,4.1],[176,179,3.2],
  [224,187,3.8],[254,213,2.6],[305,217,3.9],[343,251,3.1],[383,255,3.6,35],
  [411,270,2.8,34],[437,276,3.5,26],[454,282,1.65,12],[464,282,0,6]);
chain(22, [-33,110,2.4],[-17,79,1.9],[-8,65,0.4]);
chain(15, [25,116,3.1],[17,83,1.8],[24,72,0.35]);
chain(23, [99,144,2.7],[126,127,2],[121,109,0.48]);
chain(21, [170,173,2.8],[169,134,1.7],[192,122,0.25]);
chain(39, [-89,129,2.5],[-68,179,1.8],[-97,226,0.31]);
chain(37, [62,123,2.4],[40,192,1.5],[60,246,0.2]);
chain(42, [214,192,2.8],[190,241,1.5],[123,267,0.46]);
chain(33, [328,237,2.7],[313,284,1.6],[263,312,0.2]);
chain(26, [439,276,2.1],[419,307,1.1],[371,336,0.18]);
chain(34, [114,338,0.22],[133,391,0.79],[147,443,0.18]);
chain(35, [271,10,0.1],[303,66,0.68],[309,112,0.56],[334,139,0.11]);

// Mordor. Breaks in the western wall open onto the Morgul vale and
// Morannon. Interior spurs divide the volcanic plateau from Nurn.
chain(34, [551,185,0.12,11],[536,199,2.7,24],[544,227,3.4],[526,255,2.9],
  [541,278,2.2,23],[553,290,0.55,14],[547,308,2.9],[559,340,3.3],
  [542,378,2.7],[554,413,3.4],[544,453,2.4],[581,478,3.1],[630,469,2.4],
  [668,491,3.1],[733,505,2.4],[774,481,2.9],[837,480,2.2],[892,447,0.45]);
chain(37, [551,185,0.1,12],[568,180,2.3,23],[606,195,3.1],[659,181,2.8],
  [685,159,3.5],[742,173,2.9],[793,149,2.6],[852,172,1.8],[914,165,0.36]);
chain(24, [651,183,2.1],[646,218,1.5],[669,249,1.3],[667,272,0]);
chain(22, [552,323,2.1],[605,345,1.5],[657,333,1.1],[698,346,0.18]);
chain(31, [769,157,2.2],[797,223,1.9],[776,258,1.2],[795,316,0.25]);
chain(32, [502,520,0.12],[545,578,0.81],[613,598,1.2],[731,583,0.17]);
chain(49, [256,819,0.1],[311,857,1.1],[364,930,1.8],[429,956,1.2],[506,1042,0.2]);
chain(67, [1074,-726,0.2],[1107,-620,1.8],[1208,-517,2.4],[1231,-415,1.3],[1312,-310,0.3]);
chain(53, [913,-65,0.2],[992,-14,1.5],[1093,-23,1.9],[1178,29,0.2]);

function uplift(x, z) {
  const list = ranges[cell(z) * N + cell(x)];
  if (!list) return 0;
  let height = 0;
  for (let i = 0; i < list.length; i++) {
    const s = list[i], u = x - s.x, v = z - s.z;
    const t = clamp((u * s.dx + v * s.dz) * s.inv);
    const d2 = sq(u - t * s.dx) + sq(v - t * s.dz);
    const w = s.w + t * s.dw;
    if (d2 >= w * w) continue;
    const f = 1 - Math.sqrt(d2) / w;
    height = Math.max(height, (s.h + t * s.dh) * f * f * (1.6 - 0.6 * f));
  }
  return height;
}

// Follow the upper reaches of mountain rivers with much broader glacial
// troughs. A glacier rounds off the short meanders of today's channel.
// Use chords of about 5 km, keeping the surveyed stages at their ends.
// hydro() still cuts the final stream, banks and lake shores afterwards.
const glaciers = new Array(N * N);
function glacier(points, radius, remaining = Infinity) {
  let a = points[0];
  for (let i = 1; i < points.length && remaining > 0; i++) {
    const b = points[i];
    const span = Math.hypot(b[0] - a[0], b[1] - a[1]);
    if (span < 4.5 && i < points.length - 1) continue;
    const s = segment(a, b);
    s.h = a[2];
    s.dh = b[2] - a[2];
    s.radius = radius;
    s.run = remaining;
    s.span = span;
    indexSegment(glaciers, s, radius);
    remaining -= span;
    a = b;
  }
}

// The heads north of the tarns trace their long axes. End each valley
// above the plain, avoiding a sudden lip where the ice once ran out.
function iceStream(name, length, radius, head) {
  const { points } = rivers.find(r => r.name === name);
  glacier(head ? [head, ...points] : points, radius, length);
}
iceStream('Silverlode', 53, 8, [66,-313,1.02]);
iceStream('Sirannon', 42, 6);
iceStream('Gladden', 53, 9);
iceStream('Bruinen', 72, 7);
iceStream('Langwell', 88, 7);
iceStream('Anduin', 39, 11, [116,-855,.75]);
iceStream('Rushdown', 84, 8);
iceStream('Little Lhun', 66, 12, [-884,-802,.62]);
iceStream('Lindon stream', 39, 6);
iceStream('Snowbourn', 31, 9);
iceStream('Blackroot', 48, 8);
iceStream('River Running', 18, 4);

// Saddles worn through the divide, opening into valleys on either side.
glacier([[35,-314,.86], [42,-318,1.58], [49,-319,1.98], [55,-317,1.73],
  [60,-315,1.38], [66,-313,1.02]], 3.2);
glacier([[40,-655,1.04], [51,-657,1.16], [58,-658,1.22], [64,-660,1.29],
  [71,-659,1.13], [84,-655,.97]], 4.5);

function glacialValley(h, x, z, fold, stone, gully, scree) {
  const list = glaciers[cell(z) * N + cell(x)];
  if (!list) return h;
  // Warp both flanks with shared strata. Narrow tributary cuts notch
  // the walls and fade into the moraine on the gentle valley floor.
  const pinch = 1.21 + .12 * fold + .065 * stone + .025 * gully;
  const rubble = .032 * stone + .016 * gully + .005 * scree;
  let ground = h;
  for (let i = 0; i < list.length; i++) {
    const s = list[i], u = x - s.x, v = z - s.z;
    const t = clamp((u * s.dx + v * s.dz) * s.inv);
    const d2 = sq(u - t * s.dx) + sq(v - t * s.dz);
    if (d2 >= sq(s.radius)) continue;
    const r = Math.sqrt(d2) * pinch / s.radius;
    const floor = s.h + t * s.dh + .058 + rubble + .34 * r * r;
    // Broad U section, merging smoothly into the untouched ridgeline.
    const cut = (1 - smooth((r - .22) / .78)) * smooth((s.run - t * s.span) / 13);
    ground = Math.min(ground, h + (floor - h) * cut);
  }
  return ground;
}

// The spurs run downhill from a knife-edge crest. Carve the cirques
// between them before the glacial passes cut across their lower ends.
function horn(h, x, z, height, stone, gully, scree, rocks, grit) {
  const d2 = x*x + z*z;
  if (d2 >= 64) return h;
  const d = Math.sqrt(d2);
  const apron = smooth((8 - d) / 4);
  // Warp the three intersecting faces, preserving the survey point.
  const flank = smooth(d / .68);
  const u = x + flank * (.34 * stone + .13 * gully + .046 * scree);
  const v = z + flank * (.31 * gully + .08 * scree);
  const face = Math.max(.93*u + .25*v, -.64*u + .81*v, -.32*u - .79*v);
  // Broken side summits on the east and west shoulders leave saddles
  // between the pinnacles. The summit pyramid rises above the divide.
  const crest = Math.min(face * 1.24,
    .66 + 1.12 * Math.abs(u + 1.43) + .72 * Math.abs(v + .24),
    .92 + .86 * Math.abs(u - 2.15) + 1.25 * Math.abs(v - .15),
    .62 + .39 * Math.abs(u) + .97 * Math.abs(v - .09*u));
  // Sample in a fan so flutes spread below the headwall. Finer scree
  // breaks up the rock without cutting a seam across the angular wrap.
  const spread = 5 / (d + 1.4);
  const rib = noise(11 + u*spread, 43 + v*spread);
  const chute = noise(u*spread*2.6 + .21*gully, v*spread*2.6 + .32*stone);
  const cut = .47 * Math.abs(rib) + .21 * Math.abs(chute)
    + .13 * Math.abs(scree) + .051 * Math.abs(rocks) + .012 * Math.abs(grit);
  const ridge = Math.max(h - .31 * smooth((h - 1.7) / 1.4), height - crest);
  return h + apron * (ridge - h - flank * cut * smooth((ridge - 1.4) / 1.1));
}

// Locally fit a valley floor or terrace to a known elevation. Smooth the
// transition over the surrounding foothills, leaving the outer peaks intact.
function terrace(h, dx, dz, radius, level) {
  const r2 = (dx * dx + dz * dz) / (radius * radius);
  return r2 >= 1 ? h : level + (h - level) * smooth(Math.sqrt(r2));
}

// Local crest sections [along, across, rise, half-width] in km. Interpolate
// across the whole face so a high section feeds a ridge on either side.
function ridge(sections, along, across) {
  if (along <= sections[0][0]) return 0;
  for (let i = 1; i < sections.length; i++) {
    const a = sections[i - 1], b = sections[i];
    if (along > b[0]) continue;
    const t = (along - a[0]) / (b[0] - a[0]);
    const d = Math.abs(across - a[1] - t * (b[1] - a[1]));
    const f = Math.max(0, 1 - d / (a[3] + t * (b[3] - a[3])));
    return (a[2] + t * (b[2] - a[2])) * f * f * (1.6 - 0.6 * f);
  }
  return 0;
}

// Mindolluin runs west from the city. Short scarps alternate with broken
// shelves, then broaden into the eastern end of the White Mountains.
const mindolluin = [
  [0.35,0,0,0.6],[1.05,0.04,0.63,1.1],[1.47,-0.08,0.71,1.45],
  [1.94,0.12,1.24,1.85],[2.36,0.05,1.29,2.1],[3.14,-0.18,2.04,2.85],
  [3.8,-0.47,1.67,3.4],[5.15,-0.8,1.92,4.3],[6.7,-0.36,1.06,4.7],
  [8.6,-1.6,0.91,5.1],[13,-2,0,5.5],
];
const northSpur = [
  [0.6,-0.8,0,0.6],[1.8,-1.21,0.54,1.02],[2.7,-1.5,0.79,1.25],
  [4.42,-1.15,1.36,2.2],[7,-2.9,0.46,2.9],[9,-3.5,0,3],
];
const southSpur = [
  [0.55,1.35,0,0.5],[1.6,1.1,0.45,1],[2.64,0.96,1.15,1.46],
  [3.7,1.67,0.84,1.75],[5.12,1.45,1.02,2.6],[8.1,0.6,0,3.4],
];
function cityRidges(x, z) {
  return Math.max(ridge(mindolluin, -x, z), ridge(northSpur, -x, z), ridge(southSpur, -x, z));
}

// Two intersecting fins north and east of Barad-dûr. Leave a low saddle
// behind the tower to separate its silhouette from the higher teeth.
const eastFin = [
  [-7,3.6,0,1.9],[-4.3,3.27,0.87,2.35],[-3.2,3.93,1.41,2.1],
  [-2.1,3.45,0.68,1.92],[-1.35,3.18,1.04,1.8],[-1,3.09,0.83,1.75],
  [-0.65,3.06,1.33,1.86],[0.2,3.34,0.87,2.05],[1.42,4.22,0.5,2.2],
  [2.33,4.57,1.18,1.83],[2.96,4.36,0.68,1.7],[3.39,4.1,0.91,1.4],
  [3.7,4.2,0.63,1.65],[5.9,5.5,0,1.6],
];
const northFin = [
  [-5.6,-5.7,0,2.4],[-3.18,-4.8,0.75,2.1],[-2.25,-4.13,0.53,1.94],
  [-0.64,-3.56,1.17,2.28],[0.5,-3.2,0.72,2.1],[1.62,-3.93,1.36,2.4],
  [3.4,-4.5,0.93,2.38],[6.9,-5.6,0,2.7],
];
function towerRidges(x, z) {
  return Math.max(ridge(eastFin, z, x), ridge(northFin, x, z));
}

function rockyGround(h, x, z, floor, ridges, gully, scree, rocks, grit) {
  const r = Math.sqrt(x * x + z * z);
  if (r <= 0.87) return floor;
  // Warp the ledges at the scale of individual outcrops. Fold the smaller
  // cuts along the same fractures to leave sharp ribs between the gullies.
  const fault = noise(0.73 * x + 0.51 * z + 0.23 * gully, 1.37 * z - 0.4 * x);
  const rise = ridges(x + 0.22 * gully + 0.06 * scree, z + 0.26 * fault + 0.05 * rocks);
  if (rise === 0 && r >= 0.99) return h;
  const cleft = noise(1.7 * x + 2.31 * z + 0.43 * fault, 0.72 * z - 0.55 * x + 0.24 * gully);
  const cut = 0.32 * Math.abs(cleft) + 0.23 * Math.abs(fault) + 0.14 * Math.abs(gully)
    + 0.1 * Math.abs(scree) + 0.038 * Math.abs(rocks) + 0.009 * Math.abs(grit);
  // sample() supplies the longer blend from the foundation to the cliff.
  return floor + smooth((r - 0.87) / 0.12) * (h - floor + rise * (1.23 - cut));
}

function volcano(x, z, ground, crags) {
  const d = Math.sqrt(x * x + z * z);
  if (d >= 12) return ground;
  // Radial fluting on the flanks, an uneven lip and a steep inner wall.
  const r = Math.max(0.32, d);
  const lava = noise(x * 6 / r + 64, z * 6 / r - 29) * smooth((d - 0.31) / 0.5);
  const rim = 0.64 + 0.045 * noise(x * 3 + 6, z * 3);
  const slope = clamp(1 - (d - rim) / 10.5);
  const cone = slope * slope * (1.055 + 0.059 * lava + 0.065 * crags);
  return ground + cone - 0.43 * smooth((rim - d) / 0.44);
}

/** Bare terrain height in kilometres, relative to mean sea level. */
export function relief(x, z, shore) {
  const shoreKm = coastDistance(x, z);
  if (shore) shore.bank = shoreKm;
  const u = 0.8 * x + 0.6 * z, v = 0.8 * z - 0.6 * x;
  const broad = noise(u * 0.006 + 35, v * 0.006 - 18);
  if (shoreKm <= 0) {
    const depth = -shoreKm;
    return -(0.19 * smooth(depth / 54) + 0.024 * smooth(depth / 2)
      + (2.65 + 0.64 * broad) * smooth((depth - 34) / 70));
  }

  const swell = noise(x * 0.024 + 13, z * 0.024 - 53);
  const hills = noise(u * 0.081 - 109, v * 0.081 + 71);
  const fold = noise(x * 0.19 + 29, z * 0.19 + 32);
  const stone = noise(u * 0.47 - 71, v * 0.47 + 2);
  const gully = noise(x * 1.17 + 3, z * 1.17 - 85);
  const scree = noise(u * 3.2, v * 3.2 + 37);
  const rocks = noise(x * 10.3 + 22, z * 10.3 - 41);
  const grit = noise(u * 40 + 4, v * 40 + 91);
  const fine = 0.0028 * gully + 0.0013 * scree + 0.00053 * rocks + 0.00021 * grit;

  // Low southern floodplain rising into the northern uplands. Shorter
  // wavelengths carry progressively less relief across open grassland.
  let h = 0.125 + 0.26 * smooth((375 - z) / 1280) + 0.075 * broad
    + 0.043 * swell + 0.023 * hills + 0.011 * fold + 0.005 * stone + fine;
  h += 0.09 * smooth(1 - (sq((x - 18) / 240) + sq((z - 14) / 195)));
  h += 0.13 * smooth((x - 812) / 650) + 0.085 * smooth((z - 600) / 460);
  h = Math.max(0.018, h);

  // Warp the range coordinates before the bin lookup. This keeps the
  // bin boundaries invisible even where the crest bends sharply.
  const rx = x + 10 * swell + 3.7 * hills + 1.23 * fold + 0.41 * stone;
  const rz = z + 9 * noise(v * 0.027 + 63, u * 0.027 - 13)
    + 3.8 * noise(x * 0.087 + 83, z * 0.087 - 35) + 1.15 * stone + 0.38 * gully;
  let spine = uplift(rx, rz);
  // The north face of the eastern spur drops sharply to the lowlands.
  if (x > 310 && x < 500 && z > 125 && z < 335) {
    const face = smooth((z - 214 - 0.55 * (x - 385) + 3 * hills) / 29);
    spine *= 1 - (1 - face) * smooth((x - 310) / 56) * smooth((500 - x) / 35)
      * smooth((z - 125) / 44);
  }
  if (spine > 0) {
    // Folded noise produces knife edges. Warp the finer cuts with their
    // parent folds so gullies branch down the face instead of stippling it.
    const a = noise(rx * 0.065 + 3, rz * 0.065 + 61);
    const b = noise(u * 0.145 + 0.48 * a, v * 0.145 + 0.42 * hills);
    const c = noise(x * 0.33 + 0.45 * b, z * 0.33 + 0.37 * a);
    const cut = 0.4 * Math.abs(a) + 0.26 * Math.abs(b) + 0.135 * Math.abs(c)
      + 0.07 * Math.abs(gully) + 0.028 * Math.abs(scree)
      + 0.009 * Math.abs(rocks) + 0.0028 * Math.abs(grit);
    h += spine * (1.105 + 0.125 * hills - cut) * (0.12 + 0.88 * smooth(shoreKm / 23));
  }

  // Caradhras, Celebdil and Fanuidhol stand above the two approaches
  // to Moria. Keep the sharp tips fixed as the flanks break into ribs.
  if (x > 0 && x < 100 && z > -370 && z < -250) {
    h = horn(h, x - 50, z + 327, 4.48, stone, gully, scree, rocks, grit);
    h = horn(h, -z - 305, x - 44, 4.28, stone, gully, scree, rocks, grit);
    h = horn(h, 58 - x, -298 - z, 4.07, stone, gully, scree, rocks, grit);
  }
  h = glacialValley(h, x, z, fold, stone, gully, scree);

  // The Bruinen emerges from a cleft at Rivendell. Two limestone
  // shelves step back from its banks, open to the south-west.
  if (x > -12 && x < 28 && z > -663 && z < -622) {
    const across = .86 * (x - 7) + .51 * (z + 640);
    const along = .51 * (x - 7) - .86 * (z + 640);
    const wall = Math.abs(across + .62 * fold + .21 * stone + .09 * gully);
    const ledge = .21 * smooth((wall - 2.8) / .43) + .34 * smooth((wall - 3.9) / .91);
    h += ledge * (1 - smooth((wall - 5) / 5)) * (1 - smooth(Math.abs(along - 2) / 14))
      * (1 + .27 * stone + .11 * gully + .05 * scree);
  }

  if (z > 125 && z < 535 && x > 487 && x < 970) {
    const ash = smooth((rx - 520) / 60) * smooth((rz - 144) / 76)
      * smooth((515 - rz) / 89) * smooth((946 - rx) / 220);
    h += ash * (0.17 + 0.18 * smooth((410 - z) / 148)
      + 0.039 * fold + 0.02 * stone + 0.009 * gully + 2 * fine);
    h = terrace(h, x - 551, z - 185, 14, 0.31);
    h = terrace(h, x - 548, z - 290, 10, 0.42);
    h = terrace(h, x - 667, z - 272, 13, 0.55);
    if (Math.abs(x - 667) < 9 && Math.abs(z - 272) < 10) {
      h = rockyGround(h, x - 667, z - 272, 0.55, towerRidges, gully, scree, rocks, grit);
    }
    h = terrace(h, x - 620, z - 259, 19, 0.45);
    if (Math.abs(x - 620) < 12 && Math.abs(z - 259) < 12) {
      h = volcano(x - 620, z - 259, h, stone + 0.47 * gully + 0.18 * scree);
    }
  }
  h = terrace(h, x, z, 12, 0.29);
  h = terrace(h, x - 5, z - 72, 11, 0.37);
  h = terrace(h, x - 151, z - 118, 14, 0.32);
  h = terrace(h, x - 464, z - 282, 9, 0.135);
  if (x > 450 && x < 465 && Math.abs(z - 282) < 8) {
    h = rockyGround(h, x - 464, z - 282, 0.135, cityRidges, gully, scree, rocks, grit);
  }
  h = terrace(h, x - 491, z - 274, 16, 0.062);

  if (shoreKm < SHELF) {
    // Low, gently shelving estuaries interrupt the exposed cliff coast.
    const mouths = Math.min(1, (sq(x + 488) + sq(z + 16)) / 1600,
      (sq(x + 261) + sq(z - 131)) / 1225, (sq(x - 232) + sq(z - 534)) / 4900);
    const cliff = smooth(mouths) * smooth((swell + 0.46 * hills + 0.2) * 1.5);
    const beach = 0.12 * smooth(shoreKm / 4) + 0.88 * smooth(shoreKm / SHELF);
    const bluff = smooth(shoreKm / (0.24 + 0.12 * fold));
    h *= beach + (bluff - beach) * cliff;
  }
  return h;
}
