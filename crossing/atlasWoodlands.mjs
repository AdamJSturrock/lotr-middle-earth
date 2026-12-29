// Physical forest cover for both Middle-earth renderers, in atlas km, +Z south.
// These are approximate Third Age boundaries fitted to the game's rivers,
// settlements and ridges. No renderer imports here — terrain workers sample this.
import { places, extraPlaces } from './atlasPlaces.mjs';
import { hedgerow } from './atlasLowlands.mjs';
import { rivers } from './atlasWaters.mjs';

export function smooth(t) {
  return t <= 0 ? 0 : t >= 1 ? 1 : t * t * (3 - 2 * t);
}

export function hash(x, z, salt) {
  let h = Math.imul(x, 0x1f1f1f1f) ^ Math.imul(z, 0x6c8e9cf5) ^ salt;
  h = Math.imul(h ^ (h >>> 16), 0x7feb352d);
  h = Math.imul(h ^ (h >>> 15), 0x846ca68b);
  return ((h ^ (h >>> 16)) >>> 0) / 4294967296;
}

export function noise(x, z) {
  const i = Math.floor(x), j = Math.floor(z);
  const u = smooth(x - i), v = smooth(z - j);
  return (1 - v) * ((1 - u) * hash(i, j, 1729) + u * hash(i + 1, j, 1729))
    + v * ((1 - u) * hash(i, j + 1, 1729) + u * hash(i + 1, j + 1, 1729));
}

export const FIR = 0, LEAF = 1, FOREST_GOLD = 2, MIRK = 3, OLD = 4, ITHILIEN = 5;
const bins = Array.from({ length: 48 * 48 }, () => []);
function index(patch, left, top, right, bottom) {
  for (let j = Math.floor(top / 64); j <= Math.floor(bottom / 64); j++)
    for (let i = Math.floor(left / 64); i <= Math.floor(right / 64); i++)
      bins[(j + 23) * 48 + i + 22].push(patch);
}

// Section rows are [Z, western edge, eastern edge]. Split
// at survey points so a query only tests the sections in its local bin.
// The interior fades towards any edge, with interlocking stands and glades.
function woodland(kind, weight, fringe, rows, bank = null) {
  for (let i = 1; i < rows.length; i++) {
    const [z, left, right] = rows[i - 1], [end, leftEnd, rightEnd] = rows[i];
    index({
      kind, weight, bank, z, end, left, right,
      north: rows[0][0], south: rows[rows.length - 1][0], scale: 1 / fringe,
      dl: (leftEnd - left) / (end - z), dr: (rightEnd - right) / (end - z),
    }, Math.min(left, leftEnd), z, Math.max(right, rightEnd), end);
  }
}

// Index the actual river reaches by kilometre. A meander can intersect
// a row more than once. Keep the woods on their side of the outer bank.
function riverX(name) {
  const points = rivers.find(r => r.name === name).points;
  const rows = new Map();
  for (let i = 1; i < points.length; i++) {
    const [x, z] = points[i - 1], [x1, z1] = points[i];
    if (z1 === z) continue;
    const low = Math.min(z, z1), high = Math.max(z, z1);
    const s = { x, z, low, high, slope: (x1 - x) / (z1 - z) };
    for (let row = Math.floor(low); row <= Math.floor(high); row++) {
      if (!rows.has(row)) rows.set(row, []);
      rows.get(row).push(s);
    }
  }
  return (z, east = true) => {
    const candidates = rows.get(Math.floor(z));
    let edge = east ? -Infinity : Infinity;
    if (candidates) for (let i = 0; i < candidates.length; i++) {
      const s = candidates[i];
      if (z < s.low || z > s.high) continue;
      const x = s.x + (z - s.z) * s.slope;
      edge = east ? Math.max(x, edge) : Math.min(x, edge);
    }
    return edge;
  };
}
const anduin = riverX('Anduin'), brandywine = riverX('Brandywine');
const hoarwell = riverX('Hoarwell'), bruinen = riverX('Bruinen');

function grove(x, z, rx, rz, weight, kind = LEAF) {
  index({ x, z, ix: 1 / rx, iz: 1 / rz, weight, kind }, x - rx, z - rz, x + rx, z + rz);
}

// Fangorn. Both the upper Limlight and the Entwash rise under the trees.
// The southwest spur follows the eastern lip of the detailed Isen valley,
// thinning along the south before the Gap and the plains of Rohan.
woodland(OLD, 1, 10, [
  [-197, 38, 61], [-187, 29, 90], [-174, 25, 112], [-151, 25, 129],
  [-123, 22, 144], [-98, 20, 135], [-75, 14, 144], [-53, 11, 134],
  [-28, 6, 120], [-13, 4, 100], [0, 5, 85], [9, 9, 65], [16, 30, 44],
]);

// The Golden Wood follows Nimrodel and Silverlode to the west bank
// of Anduin, leaving the Field of Celebrant open to the south.
woodland(FOREST_GOLD, 1, 9, [
  [-335, 114, 164], [-318, 96, 199], [-294, 83, 207], [-277, 77, 206],
  [-261, 92, 191], [-249, 117, 161], [-244, 128, 141],
], (x, z) => anduin(z, false) - x);

// Greenwood surrounds the Enchanted Stream and lower Forest River.
// Leave the East Bight open, with the Narrows on its west side and
// a final lobe around Amon Lanc opposite Lórien.
woodland(MIRK, 1, 15, [
  [-839, 267, 316], [-811, 229, 395], [-780, 216, 448], [-751, 230, 474],
  [-705, 210, 475], [-638, 225, 509], [-573, 213, 499], [-532, 243, 485],
  [-478, 245, 505], [-447, 254, 478], [-439, 249, 438], [-424, 246, 402],
  [-410, 249, 399], [-391, 249, 383], [-377, 241, 388], [-360, 236, 409], [-346, 243, 456], [-312, 228, 462], [-280, 210, 399],
  [-253, 241, 383], [-224, 295, 337],
], (x, z) => x - anduin(z));

// Eriador. The Old Forest lies on the Withywindle, across the Brandywine
// from the Shire and south of the East Road. Chetwood is northeast of Bree.
woodland(OLD, .99, 5, [
  [-505, -545, -532], [-497, -568, -514], [-485, -574, -502], [-471, -573, -504],
  [-453, -563, -521], [-440, -552, -542],
], (x, z) => x - brandywine(z) - 3);
grove(-454, -544, 23, 22, .93);  // Chetwood
grove(-653, -546, 21, 14, .91);  // Bindbole Wood
grove(-613, -482, 23, 20, .91);  // Woody End
grove(-710, -548, 44, 37, .54);  // western Shire
grove(-680, -139, 48, 26, .98, OLD); // Eryn Vorn below the Brandywine mouth
// The Trollshaws straddle the East Road between Hoarwell and Bruinen.
woodland(LEAF, .93, 9, [
  [-674, -59, -33], [-637, -93, 1], [-592, -114, -1],
  [-559, -108, -23], [-529, -74, -48],
], (x, z) => Math.min(x - hoarwell(z), bruinen(z, false) - x));

// Gondor. Place the woods under the beacon summits, leaving the low
// plains, the mouths of the Entwash and the Pelennor Fields open.
grove(187, 153, 26, 21, .92); // Firien Wood, north slopes of Halifirien
grove(386, 239, 38, 22, .98); // Drúadan Forest beneath Eilenach
grove(431, 254, 15, 14, .86); // Grey Wood below Amon Dîn
// Ithilien is a long, narrow belt between Anduin and Ephel Dúath. It
// follows the westward bend of the river south to the Poros.
woodland(ITHILIEN, .87, 7, [
  [207, 492, 507], [231, 448, 527], [249, 448, 531], [277, 483, 532],
  [299, 490, 532], [341, 491, 528], [385, 476, 525],
  [426, 465, 517], [457, 456, 499], [466, 463, 472],
], (x, z) => x - anduin(z));

// Unnamed woodland on the northeastern shore of the Sea of Rhûn.
// Lake margins are cut by the same hydro sampler as the water surface.
woodland(LEAF, .84, 8, [
  [-318, 931, 947], [-302, 891, 983], [-277, 898, 1003],
  [-255, 952, 1014], [-234, 976, 1022], [-219, 981, 1002],
]);

// Narrow deciduous galleries at the Carrock follow the river, leaving
// the Vale open on either side. The water mask clears the channel.
woodland(LEAF, .78, 1.3, [
  [-610, 149, 161], [-588, 147, 159], [-564, 150, 165],
], (x, z) => 2.7 - Math.abs(x - anduin(z)));

// Northern foothills, scattered fir groves off the main Anduin floodplain.
grove(156, -844, 79, 66, .55, FIR);
grove(111, -640, 42, 157, .65, FIR);
grove(85, -478, 52, 145, .77, FIR);
grove(-16, -687, 62, 122, .74, FIR);
grove(-41, -432, 89, 126, .68, FIR);
grove(-86, -232, 67, 118, .61);
grove(560, -870, 183, 62, .61, FIR);
grove(679, -684, 81, 102, .44, FIR);
// Lindon and the Blue Mountains, the western uplands and Dunland.
grove(-975, -597, 86, 253, .88);
grove(-858, -668, 69, 187, .8, FIR);
grove(-850, -392, 73, 129, .75);
grove(-258, -126, 92, 99, .64);
// Drúwaith Iaur and the southern flanks of the White Mountains.
grove(-243, 197, 101, 70, .88);
grove(-96, 164, 96, 49, .69);
grove(76, 194, 123, 46, .63);
grove(262, 270, 103, 43, .70);
grove(270, 391, 87, 64, .72);
grove(134, 343, 76, 77, .60);

// Broadleaf stands break the fir woods on valley floors and pick out bends
// between the reed beds. Index a few banks at load time rather than searching
// the river network for every tree. The usual water and road exclusions apply.
function riverGroves(name, fromX, toX, radius) {
  const { points } = rivers.find(r => r.name === name);
  for (let i = 1; i < points.length; i++) {
    const [x, z] = points[i];
    if (x < fromX || x > toX || hash(i, name.length, 259) > .31) continue;
    const breadth = radius * (.4 + .6 * hash(i, name.length, 110));
    grove(x, z, breadth, breadth * .82, .8);
  }
}
riverGroves('The Water', -707, -575, 1.1);
riverGroves('Glanduin', -237, -159, 2.2);
riverGroves('Gladden', 123, 173, 1.9);
riverGroves('Rushdown', 99, 153, 2.7);
riverGroves('Snowbourn', 146, 206, 1.2);
riverGroves('Entwash delta', 317, 380, 2.6);

// Windbreaks and streamside copses around inhabited valleys.
grove(150.69, 117.86, .24, .44, .82);
grove(151.35, 118.07, .17, .58, .75);
grove(151.03, 118.44, .68, .13, .62);
grove(4.78, 71.68, .12, .29, .76, FIR);
grove(5.24, 71.58, .14, .32, .79, FIR);
grove(-368.21, -549.87, .18, .4, .72);

// Negative weights are settlement clearings with a soft outer margin.
// Anchor them to the same locations as the map labels and landmarks.
const clearings = {
  isengard: 5, 'helms-deep': .32, edoras: .25, moria: 3, rivendell: 2,
  gundabad: 4, shire: 2, hobbiton: .45, bywater: .45, bree: 3, weathertop: .09, 'grey-havens': 4,
  fornost: 4, tharbad: 3, erebor: 4, dale: 3, esgaroth: 4,
  'minas-tirith': 6, osgiliath: 5, 'minas-morgul': 4, 'black-gate': 5,
  'barad-dur': 5, umbar: 5,
};
for (const { id, x, z } of [...places, ...extraPlaces]) {
  const radius = clearings[id];
  if (radius) grove(x, z, radius, radius, -1);
}

// Let longer inlets cross the fringe and break up the straight survey
// sections with small stands. Both masks stay within the mapped boundary.
// The centre of each grove, riverbanks and settlement clearings stay fixed.
function fringeWeight(edge, x, z) {
  if (edge <= 0) return 0;
  if (edge >= 1.6) return 1;
  const inlet = noise(.063 * x + 76, .063 * z + 43);
  const stand = noise(.25 * x + 103, .25 * z + 58);
  return smooth(edge * (0.625 + 1.37 * inlet * inlet + .6 * stand));
}
function weightAt(p, x, z) {
  if (p.scale) {
    if (z < p.z || z > p.end) return 0;
    const along = z - p.z;
    let margin = Math.min(x - (p.left + p.dl * along), p.right + p.dr * along - x,
      z - p.north, p.south - z);
    if (margin <= 0) return 0;
    if (p.bank) margin = Math.min(margin, p.bank(x, z));
    return p.weight * fringeWeight(margin * p.scale, x, z);
  }
  const u = (x - p.x) * p.ix, v = (z - p.z) * p.iz;
  const d = u * u + v * v;
  if (p.weight < 0) return smooth((d - .4) / .6) - 1;
  return p.weight * fringeWeight((1 - d) * 1.8, x, z);
}

function localBin(x, z) {
  if (x < -1350 || x > 1550 || z < -1460 || z > 1250) return null;
  return bins[(Math.floor(z / 64) + 23) * 48 + Math.floor(x / 64) + 22];
}

// Keep one weight function for tree type, colour and canopy coverage.
// No temporary allocations in terrain sampling or the tree stream.
export function forestBiome(x, z) {
  const patches = localBin(x, z);
  let best = 0, kind = LEAF;
  if (patches) for (let i = 0; i < patches.length; i++) {
    const p = patches[i], strength = weightAt(p, x, z);
    if (strength > best) {
      best = strength;
      kind = p.kind;
    }
  }
  return kind;
}

function regionalDensity(x, z, y) {
  if (y <= .001 || y >= 1.85) return 0;
  const patches = localBin(x, z);
  if (!patches) return 0;
  const line = 1.85 - .7 * smooth((-z - 260) / 710);
  if (y >= line) return 0;
  let edge = hedgerow(x, z), clearing = 1;
  for (let i = 0; i < patches.length; i++) {
    const strength = weightAt(patches[i], x, z);
    if (strength < 0) clearing = Math.min(clearing, 1 + strength);
    else edge = Math.max(edge, strength);
  }
  if (!edge || !clearing) return 0;
  const climate = smooth((line - y) / .52) * smooth((y - .001) / .012);
  const breaks = .46 * noise(x * .077, z * .077) + .34 * noise(x * .43, z * .43)
    + .2 * noise(x * 3.8, z * 3.8);
  return climate * clearing * smooth(edge * 3) * smooth((edge + breaks * .76 - .46) * 1.32)
    * (.64 + .36 * smooth((breaks - .24) * 2.6));
}

// Both the atlas and flight tree streams reject open country at 100 m
// before asking for a precise ground sample. Keep the scrub in this same
// density function so the lower slopes survive that first pass.
export function forestDensity(x, z, y) {
  const woods = regionalDensity(x,z,y);
  if (Math.abs(x)>4.12 || z < -4.12 || z >= .64 || y >= .72 || y <= .001) return woods;
  const r = Math.hypot(x,z);
  const cover = smooth((r-.83)/.41) * smooth((4.12-r)/1.82)
    * smooth((.72-y)/.31) * smooth((.64-z)/.98);
  if (!cover) return woods;
  const patch = noise(x*3.5,z*4) + .36*noise(x*17,z*16);
  return Math.max(woods, cover*smooth((patch-.43)/.61));
}

// Deterministic palette selection. Settle on the same colour when a tree
// switches representation. More pines at the upper edge of mixed woods.
function palette(kind, coniferBias, ...colours) {
  return colours.map(hex => ({ kind, coniferBias, hex }));
}
const PALETTES = [
  palette(FIR, .85, 0x1e3824, 0x28452b, 0x24452d, 0x203f34),
  palette(LEAF, .16, 0x355c28, 0x2b4e24, 0x416332, 0x385534),
  palette(FOREST_GOLD, 0, 0xc89a2c, 0xa97d22, 0xe4af40, 0xb59639),
  palette(MIRK, .38, 0x162b1f, 0x1c3424, 0x233925, 0x1c382e),
  palette(OLD, .18, 0x243e23, 0x2f4927, 0x405126, 0x2e4024),
  palette(ITHILIEN, .32, 0x2e5229, 0x3b5f31, 0x405b25, 0x425d36),
];
// The mean colour of a wood in linear light, muted the way its crowns are.
// The ground wears it beyond the last tree. Firs take over up the slope.
const linear = v => v <= .04045 ? v / 12.92 : ((v + .055) / 1.055) ** 2.4;
export function muted(rgb) {
  const luma = .2126 * rgb[0] + .7152 * rgb[1] + .0722 * rgb[2], keep = rgb[1] > rgb[0] ? .78 : 1;
  return rgb.map(v => luma + (v - luma) * keep);
}
const channels = hex => [16, 8, 0].map(shift => linear((hex >> shift & 255) / 255));
const MEANS = PALETTES.map(shades => channels(shades[0].hex).map((_, k) =>
  shades.reduce((sum, { hex }) => sum + channels(hex)[k], 0) / shades.length));
const TONES = MEANS.map(muted);
// How far the firs have taken over from the realm's own trees.
const firs = (kind, elevationM) => kind === FOREST_GOLD ? 0 : smooth((elevationM - 300) / 450);
export function canopyTone(x, z, elevationM, out, at = 0, weight = 1, kind = forestBiome(x, z)) {
  const high = firs(kind, elevationM);
  for (let k = 0; k < 3; k++) out[at + k] = weight * (TONES[kind][k] * (1 - high) + TONES[FIR][k] * high);
  return out;
}
// A grove holds every shade of its realm, so it stays close to the mean. What
// difference is left drifts over half a kilometre instead of grove by grove.
export function grovePalette(x, z, seed, elevationM, realm = forestBiome(x, z)) {
  const { kind, coniferBias } = forestPalette(x, z, seed, elevationM, realm);
  const high = firs(realm, elevationM), shades = PALETTES[realm];
  const at = 2.999 * Math.min(1, Math.max(0, .5 + 1.5 * (noise(x * .55, z * .55) - .5) + .2 * (seed - .5))), i = Math.floor(at);
  const a = channels(shades[i].hex), b = channels(shades[i + 1].hex);
  const mixed = a.map((v, k) => {
    const own = v + (b[k] - v) * (at - i);
    const c = (own * .6 + MEANS[realm][k] * .4) * (1 - high) + MEANS[FIR][k] * high;
    return Math.round(255 * (c <= .0031308 ? c * 12.92 : 1.055 * c ** (1 / 2.4) - .055));
  });
  return { kind, coniferBias, hex: mixed[0] << 16 | mixed[1] << 8 | mixed[2] };
}
export function forestPalette(x, z, seed = .5, elevationM = 0, kind = forestBiome(x, z)) {
  // Stagger treeline changes across several hundred metres to avoid a
  // uniform band of dark conifers at a single contour.
  const high = kind !== FOREST_GOLD && elevationM > 300 + 450 * seed;
  return PALETTES[high ? FIR : kind][Math.min(3, Math.floor(4 * seed))];
}
