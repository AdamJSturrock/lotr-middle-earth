// Atlas coordinates are kilometres, +X east, +Z south. Control points below
// use metres for the last two columns (water level and optional half-width).
// A shared control pins both the position and the stage of a confluence.
export const rivers = [];
export const lakes = [];

const cell = 6;
const stride = 1024;
const bins = new Map();
function index(feature, left, top, right, bottom) {
  for (let j = Math.floor(top / cell); j <= Math.floor(bottom / cell); j++) {
    for (let i = Math.floor(left / cell); i <= Math.floor(right / cell); i++) {
      const key = j * stride + i;
      const list = bins.get(key);
      if (list) list.push(feature);
      else bins.set(key, [feature]);
    }
  }
}

function lake(name, x, z, rx, rz, metres, depth) {
  lakes.push({ name, x, z, rx, rz });
  const scale = Math.min(rx, rz);
  const reach = Math.min(12, 1.5 + scale * .36);
  const margin = 1.25 + reach / scale;
  index({ x, z, rx, rz, scale, reach, level: metres / 1000, depth: depth / 1000 },
    x - rx * margin, z - rz * margin, x + rx * margin, z + rz * margin);
}

lake('Sea of Rhun', 886, -205, 104, 81, 106, 92);
lake('Nurnen', 741, 391, 94, 39, 154, 54);
lake('Long Lake', 480, -779, 6.8, 15, 327, 46);
lake('Lake Evendim', -595, -706, 25, 32, 283, 68);
lake('Anduin headwater tarn', 116, -849, 3.5, 6, 671, 23);
lake('Mirrormere', 67, -306, 1.4, 3.3, 742, 41);
lake('Nen Hithoel', 353, 122, 5.6, 13, 140, 62);
lake('Nin-in-Eilph', -202, -217, 11, 6, 55, 3);
lake('Blue Mountains tarn', -884, -795, 4, 8, 494, 31);

function smooth(t) { return t * t * (3 - 2 * t); }
function span(a, b) { return Math.hypot(a[0] - b[0], a[1] - b[1]); }
function grade(a, b, c) {
  if (a === b || b === c) return (c[2] - a[2]) / span(a, c);
  const l = (b[2] - a[2]) / span(a, b);
  const r = (c[2] - b[2]) / span(b, c);
  return l * r > 0 ? 2 * l * r / (l + r) : 0;
}

// Chord-length tangents keep short reaches under control. The harmonic mean
// of adjacent grades gives monotone cubic levels, including flat lake reaches.
// Bake bends once, so the inset, ribbons and terrain sample identical paths.
function river(name, width, controls) {
  const points = [];
  const phase = rivers.length * 3.81;
  rivers.push({ name, points });
  let lastWidth = (controls[0][3] ?? width) / 1000;
  for (let k = 1; k < controls.length; k++) {
    const a = controls[k - 2] ?? controls[0], b = controls[k - 1];
    const c = controls[k], d = controls[k + 1] ?? c;
    const length = span(b, c);
    const left = length / (span(a, b) + length);
    const right = length / (length + span(c, d));
    const m0 = grade(a, b, c) * length, m1 = grade(b, c, d) * length;
    const count = Math.max(5, Math.ceil(length / 1.5));
    const amplitude = Math.min(2.4, length * .049, length * length * .002);
    if (k === 1) points.push([b[0], b[1], b[2] / 1000]);
    for (let j = 1; j <= count; j++) {
      const t = j / count, u = smooth(t);
      const p = t * (1 - t) * (1 - t), q = t * t * (t - 1);
      const s = length * t;
      const bend = amplitude * 16 * p * t *
        (.69 * Math.sin(phase + s * .19) + .24 * Math.sin(s * .49 + k) + .07 * Math.sin(s * 1.14));
      const x = b[0] + (c[0] - b[0]) * u + (c[0] - a[0]) * left * p +
        (d[0] - b[0]) * right * q - (c[1] - b[1]) * bend / length;
      const z = b[1] + (c[1] - b[1]) * u + (c[1] - a[1]) * left * p +
        (d[1] - b[1]) * right * q + (c[0] - b[0]) * bend / length;
      const level = (b[2] + (c[2] - b[2]) * u + p * m0 + q * m1) / 1000;
      const w = ((b[3] ?? width) * (1 - u) + (c[3] ?? width) * u) / 1000;
      const [x0, z0, h0] = points[points.length - 1];
      const dx = x - x0, dz = z - z0;
      const reach = 1.6 + 16 * Math.max(w, lastWidth);
      index({ x: x0, z: z0, dx, dz, inv: 1 / (dx * dx + dz * dz),
        level: h0, dh: level - h0, width: lastWidth, dw: w - lastWidth, id: rivers.length },
        Math.min(x0, x) - reach, Math.min(z0, z) - reach,
        Math.max(x0, x) + reach, Math.max(z0, z) + reach);
      points.push([x, z, level]);
      lastWidth = w;
    }
  }
}

const langwell = [128,-822,311], carrock = [153,-588,252];
const gladden = [173,-455,231], lorien = [202,-283,199], limlight = [232,-187,177];
const entwash = [385,215,69], morgul = [495,299,43], erui = [486,400,22];
const delta = [330,525,3];

river('Anduin', 235, [
  [116,-849,671,48],[117,-840,671,54],langwell,[131,-748,291,119],[163,-692,269,145],
  carrock,[166,-517,241],gladden,[188,-376,214],lorien,limlight,[255,-120,169],
  [313,-75,162],[376,-51,157],[365,6,154],[330,65,152],[374,93,147],
  [356,107,140],[353,122,140],[349,135,140],[342,141,131],[356,146,91],
  [383,151,82],entwash,[446,244,61,310],[491,274,48,340],morgul,
  [503,338,36,390],erui,[462,468,11,470],[389,524,6,531],delta,
  [259,529,1,780],[232,534,0,992],
]);
river('Langwell', 51, [[83,-893,1370],[96,-855,881],langwell]);
river('Greylin', 45, [[229,-889,419],[195,-841,328],[159,-830,317],langwell]);
river('Rushdown', 34, [[69,-746,1350],[95,-679,738],[121,-608,299],carrock]);
river('Gladden', 74, [[53,-495,1360],[85,-466,563],[129,-477,353],gladden]);
const nimrodel = [108,-280,249];
river('Silverlode', 52, [[67,-306,742],[70,-302,742],[86,-288,451],nimrodel,[143,-267,225],lorien]);
river('Nimrodel', 23, [[60,-265,1019],[79,-274,516],nimrodel]);
river('Limlight', 59, [[41,-186,653],[104,-174,216],[157,-196,190],limlight]);
const snow = [211,68,134];
river('Entwash', 125, [[38,-68,538,34],[86,-26,225,61],[121,19,194],snow,
  [272,87,118],[316,161,89],[363,185,77],entwash]);
river('Snowbourn', 37, [[126,145,964],[148,117,236],[174,100,168],snow]);
river('Morgulduin', 31, [[570,288,445],[548,290,201],[524,301,83],morgul]);
river('Erui', 49, [[387,287,423],[426,337,123],[448,373,61],erui]);
river('Ethir Anduin', 220, [delta,[287,553,1],[267,545,0]]);
river('Entwash delta', 57, [[316,161,89],[337,207,78],entwash]);

const adorn = [-58,55,146];
river('Isen', 92, [[-5,-58,1070,14],[3,-35,532,22],[-1,-12,335,29],
  [-.39,-6.4,315,24],[.24,-4.8,307,27],[.12,-3.95,303,24],
  [.48,-3.23,300,27],[.32,-2.66,297,23],[.46,-2,294,30],
  [.78,-1.52,292,24],[.69,-1.12,291,28],[.85,-.7,289,26],
  [.79,-.35,288,31],[.805,0,287,34],[.918,.24,286.6,29],[.845,.5,286,35],
  [2,12,249,44],[-8,36,192,68],adorn,[-106,67,98],[-187,89,51],[-261,131,0,205]]);
river('Adorn', 42, [[-104,127,837],[-92,93,298],adorn]);

// Eriador, the northern downs and the western seaboard.
const ford = [-263,-176,44], angle = [-120,-377,161], swan = [-202,-217,55];
const bruinen = [-56,-472,235];
river('Greyflood', 181, [ford,[-328,-133,31],[-393,-106,21],[-436,-54,9],[-488,-16,0,358]]);
river('Hoarwell', 87, [[31,-758,547],[-43,-701,288],[-89,-614,261],
  [-109,-545,226],[-93,-443,204],angle,[-163,-323,124],[-198,-242,77],ford]);
river('Bruinen', 54, [[44,-696,1250],[7,-640,513],[-19,-579,359],bruinen,angle]);
river('Glanduin', 71, [[13,-342,426],[-54,-303,187],[-142,-234,113],[-186,-221,55],swan,[-220,-204,55],ford]);
river('Sirannon', 26, [[35,-314,811],[-4,-307,397],[-54,-303,187]]);
const shire = [-574,-499,148], sarn = [-581,-388,87];
river('Brandywine', 107, [[-595,-706,283],[-571,-675,283],[-562,-600,220],
  [-579,-557,184],shire,[-548,-443,116],sarn,[-626,-292,44],[-687,-202,21],[-711,-164,0,221]]);
river('The Water', 26, [[-728,-559,359],[-651,-520,205],[-614,-532,181],shire]);
river('Withywindle', 21, [[-482,-493,254],[-519,-472,186],[-548,-443,116]]);
river('Shirebourn', 24, [[-662,-473,244],[-620,-441,158],sarn]);
const downs = [-503,-399,118];
river('Baranduin tributary', 32, [[-467,-598,391],[-451,-481,192],downs,sarn]);
river('Lhun', 115, [[-828,-918,623],[-817,-801,312],[-840,-695,233],
  [-829,-610,92],[-879,-546,18],[-923,-517,0,326]]);
river('Little Lhun', 42, [[-884,-795,494],[-881,-783,494],[-840,-695,233]]);
river('Evendim feeder', 39, [[-652,-849,379],[-617,-767,316],[-595,-746,283],[-595,-706,283]]);
river('Lindon stream', 41, [[-914,-694,1132],[-958,-664,223],[-1112,-632,0]]);

// Greenwood and the eastern watershed.
const esgaroth = [480,-779,327], running = [614,-549,196], celduin = [724,-358,132];
river('River Running', 106, [[476,-831,701,19],[477,-803,368,43],[479,-797,327],
  esgaroth,[483,-761,327],[511,-712,287],[542,-643,251],running,
  [639,-465,163],celduin,[785,-280,106],[827,-248,106]]);
river('Forest River', 65, [[302,-872,445],[319,-805,355],[376,-767,342],[465,-778,327],esgaroth]);
river('Enchanted Stream', 18, [[305,-668,361],[348,-724,350],[376,-767,342]]);
river('Carnen', 83, [[778,-752,748],[733,-677,393],[686,-588,262],running]);
river('Redwater tributary', 29, [[864,-539,272],[796,-421,203],celduin]);
river('Nurnen west inflow', 51, [[562,375,421],[601,392,205],[628,390,154],[704,388,154]]);
river('Nurnen south inflow', 36, [[784,485,953],[748,447,231],[737,435,154],[741,391,154]]);
river('Nurnen east inflow', 62, [[933,320,180],[882,348,166],[846,365,154],[781,390,154]]);

// South slopes of the White Mountains, the coastal fiefs and Harad.
const ringlo = [119,369,24], poros = [462,468,11];
river('Lefnui', 84, [[-110,150,369],[-151,208,103],[-177,244,16],[-190,267,0]]);
river('Blackroot', 54, [[33,143,1023],[35,213,243],[62,302,86],[65,316,0]]);
river('Ringlo', 73, [[149,188,334],[144,254,148],[116,312,59],ringlo,[94,391,0]]);
river('Ciril', 38, [[96,177,334],[81,258,135],[99,333,68],ringlo]);
river('Gilrain', 57, [[212,204,786],[203,283,76],[211,354,41],[205,401,0]]);
river('Serni', 42, [[245,228,437],[251,307,127],[227,375,43],[205,401,0]]);
river('Sirith', 52, [[308,255,1145],[318,329,176],[305,409,65],[270,489,0]]);
river('Poros', 88, [[574,449,551],[545,470,132],[511,465,49],poros]);
river('Harnen', 108, [[620,509,87],[578,574,61],[483,604,44],[407,626,19],[378,623,0]]);

// Coverage is the union of the channels. Each reach contributes a broad
// valley cut, then a much narrower graded bank ties the terrain to the
// prescribed stage. This also closes gaps where the base terrain lies low.
// Segments from one river are contiguous in each bin. Project onto just the
// closest one before evaluating the profile, especially on steep headwaters.
export function hydro(x, z, h, out, shore) {
  out.height = h;
  out.water = h < 0 ? 0 : -1;
  out.wet = h < 0 ? 1 : 0;
  // A river mouth overlaps the sea. Continue the distance field across
  // that join without carrying the riverbed or its stage offshore.
  if (h < 0 && (!shore || shore.bank < -.25)) return;
  const list = bins.get(Math.floor(z / cell) * stride + Math.floor(x / cell));
  if (!list) return;

  let valley = h, floodplain = h, bank = h, best = 0, wet = 0;
  for (let i = 0; i < list.length;) {
    const first = list[i++];
    let distance, reach, level, width, depth;
    if (first.rx) {
      const u = (x - first.x) / first.rx, v = (z - first.z) / first.rz;
      // Distort the shore in lake space, leaving the deep basin level.
      const r = Math.sqrt(u * u + v * v);
      if (r > 1.25 + first.reach / first.scale) continue;
      const radius = 1 + .095 * Math.sin(4 * u + 3 * v) + .067 * Math.sin(7 * v - 2 * u)
        + .036 * Math.sin(14 * u + 9 * v) + .021 * Math.sin(23 * v - 19 * u);
      distance = (r - radius) * first.scale;
      reach = first.reach;
      level = first.level;
      width = Math.min(1.5, first.scale * .17);
      depth = first.depth * Math.min(1, -distance * 2 / first.scale);
    } else {
      let closest = first, min2 = Infinity, along = 0;
      let seg = first;
      for (;;) {
        const px = x - seg.x, pz = z - seg.z;
        const t = Math.max(0, Math.min(1, (px * seg.dx + pz * seg.dz) * seg.inv));
        const dx = px - seg.dx * t, dz = pz - seg.dz * t;
        const d2 = dx * dx + dz * dz;
        if (d2 < min2) {
          min2 = d2;
          closest = seg;
          along = t;
        }
        if (i === list.length || list[i].id !== first.id) break;
        seg = list[i++];
      }
      width = closest.width + closest.dw * along;
      reach = 1.6 + 15 * width;
      distance = Math.sqrt(min2) - width;
      level = closest.level + closest.dh * along;
      const fraction = Math.max(0, 1 + distance / width);
      depth = (.0015 + .014 * Math.sqrt(width)) * (1 - fraction * fraction);
    }
    if (distance >= reach) continue;
    if (shore) shore.bank = Math.min(shore.bank, distance);
    if (h < 0) continue;
    const dry = Math.max(0, distance);
    const slope = level + dry * (.036 + .009 * dry);
    const falloff = 1 - smooth(dry / reach);
    valley = Math.min(valley, h + (slope - h) * falloff);
    // On low patches spread the grade over the floodplain, so narrow
    // headwaters do not stand on a thin ridge above adjacent terrain.
    if (h < level) floodplain = Math.max(floodplain, h + (level - h) * falloff);
    const fringe = Math.min(reach, .02 + 1.8 * width);
    if (distance >= fringe) continue;
    const moisture = 1 - smooth(dry / fringe);
    // Prefer the deepest interior at junctions, so a bank cannot dam another
    // channel. Keep dry banks above water and return the submerged bed separately.
    const weight = distance <= 0 ? 1 - distance / width : moisture;
    if (weight > best) {
      best = weight;
      wet = moisture;
      bank = distance <= 0 ? level - depth : slope;
      out.water = distance <= 0 ? level : -1;
    }
  }
  if (h < 0) return;
  const ground = valley + (floodplain - h);
  out.height = ground + (bank - ground) * wet;
  out.wet = wet;
}
