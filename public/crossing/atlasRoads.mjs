// Kilometres east and south of Isengard. Surveyed against relief and hydro:
// keep the road data independent of terrain sampling, which calls roadDistance.
import { places } from './atlasPlaces.mjs';

function at(id, east = 0, south = 0) {
  const { x, z } = places.find(p => p.id === id);
  return [x + east, z + south];
}

const bree = at('bree');
const bywater = at('shire', 0, 2);
const greenway = [-439,-334];
const westBank = [-9.2,34.5];
const deeping = [10,48];
const pelennor = at('minas-tirith', 1.12, -.26);
const crossroads = [510,285];
const morannon = at('black-gate');

export const roads = [];

// Chord-length cubic tangents ease bends without moving junctions or fords.
// Keep short, closely surveyed stretches straight between their bank markers.
function route(name, controls) {
  const points = [controls[0]];
  const length = (a, b) => Math.hypot(b[0] - a[0], b[1] - a[1]);
  for (let i = 1; i < controls.length; i++) {
    const a = controls[i - 2] ?? controls[0], b = controls[i - 1];
    const c = controls[i], d = controls[i + 1] ?? c;
    const span = length(b, c), count = Math.ceil(span / 2);
    const left = span / (length(a, b) + span), right = span / (span + length(c, d));
    for (let j = 1; j < count; j++) {
      const t = j / count, u = t * t * (3 - 2 * t);
      const p = left * t * (1 - t) ** 2, q = right * t * t * (t - 1);
      points.push([
        b[0] + (c[0] - b[0]) * u + (c[0] - a[0]) * p + (d[0] - b[0]) * q,
        b[1] + (c[1] - b[1]) * u + (c[1] - a[1]) * p + (d[1] - b[1]) * q,
      ]);
    }
    points.push(c);
  }
  roads.push({ name, points });
}

// Leave the Havens on the south shore. Pass below the Weather Hills,
// cross the Hoarwell at the Last Bridge and climb the west bank of Bruinen.
route('Great East Road', [
  at('grey-havens', .5, 1.65),[-917,-515],[-902,-516],[-891,-520],[-877,-524],
  [-847,-522],[-810,-529],[-772,-526],[-741,-514],[-706,-516],[-677,-512],
  bywater,[-635,-516],[-609,-511],[-588,-500],[-577,-493],[-568,-496],
  [-550,-505],[-520,-513],[-494,-518],bree,[-451,-521],[-428,-526],
  [-391,-531],[-368,-537],[-342,-541],[-301,-536],[-273,-540],[-241,-551],
  [-212,-553],[-178,-561],[-145,-564],[-119,-567],[-106,-563],[-93,-565],
  [-72,-579],[-49,-585],[-35,-599],[-19,-609],[-10,-622],[-6,-631],
  [0,-636],[3,-638],at('rivendell', .6, .6),
]);

// The Greenway skirts the western ends of the downs. The bridge at
// Tharbad spans the united Greyflood just below the two headstreams.
route('North-South Road (Greenway)', [
  at('fornost', 0, 1),[-493,-671],[-489,-647],[-481,-626],[-482,-593],
  [-477,-561],[-479,-538],bree,[-470,-494],[-465,-473],[-457,-456],
  [-445,-442],[-436,-422],[-445,-397],[-449,-374],greenway,[-414,-309],
  [-377,-287],[-348,-258],[-313,-237],[-282,-205],[-269,-184],
  [-265,-177],[-263.8,-175.46],[-262.6,-173.9],[-254,-166],[-223,-150],
  [-190,-126],[-165,-95],[-132,-74],[-106,-45],[-89,-16],[-72,4],
  [-53,22],[-36,27],[-18,30],westBank,
]);

// Keep to the outside of the Shirebourn, fording the Brandywine below
// the confluence. The track rejoins the Greenway south of the downs.
route('Sarn Ford Track', [
  bywater,[-659,-501],[-674,-480],[-673,-467],[-646,-447],[-625,-431],
  [-614,-410],[-600,-395],[-590,-388],[-583,-384],[-575,-380],
  [-553,-376],[-527,-364],[-497,-360],[-465,-342],greenway,
]);

route('Isengard Road', [
  westBank,[-7.6,31.5],[-5.1,26],[-2.9,22],[-1.8,17],[.2,11],[.7,7],
  [1.48,5.12],[1.63,4.795],[1.35,4.1],[1.1,3.3],[.91,2.3],[.76,1.52],[.61,1.13],
  [.35,.94],[.1,.83],[0,.73],[0,.58],
]);

// The West Road crosses Snowbourn upstream of the plain, then threads
// between the Entwash distributary and the northern mountain spurs.
route('Great West Road', [
  westBank,[-8,36],[-6.8,37.5],[-2,41],deeping,[24,53],[40,57],[64,60],[85,64],
  [103,70],[116,75],[127,84],[136,97],[145,110],[148,114],[149.1,116],
  at('edoras', 0, -.85),[157,115],[168,111],[179,110],[201,119],
  [223,125],[244,134],[259,140],[279,149],[296,154],[310,164],
  [315,168],[318.69,168.17],[322,168],[335,179],[352,193],[366,204],
  [373,210],[375,214.4],[378,218],[387,222],[396,227.8],[404,229],
  [411,234.5],[419,239],[430,240],[442,246],[453,253],[461,260],
  [465,268],[466,276],[465.6,280.4],pelennor,
]);
route('Edoras Gate', [
  at('edoras', 0, -.85), [150.75,117.56],[150.63,117.86],[150.64,118.1],
  [150.76,118.26],[150.93,118.3],[151,118.246],[151,118.208],
]);
route('Deeping Road', [
  deeping,[11,55],[12.6,61],[12.4,64],[12.3,64.9],[12.15,66.1],
  [11.1,67.05],[10.8,67.7],[9.4,68.15],[8,68.6],[7.1,69.3],
  at('helms-deep', .3, -.7),[5.12,71.56],[4.987,71.746],[4.952,71.82],
  // Meet the surveyed end of the 13 m causeway on the north approach.
  at('helms-deep', -.042, -.161),
]);

// The bridge crosses the Anduin squarely at Osgiliath. Follow the north
// bank through the last, narrow bends of the Morgulduin gorge.
route('Morgul Road', [
  pelennor,[467,281.4],[475,280],[484,278.5],[489.7,275],at('osgiliath'),
  [492.3,273],[496,272.7],[503,277],crossroads,[519,290],[527,292.8],
  [530,295.8],[530.35,297.15],[531.4,297.6],[532.4,298.1],[533.42,297.54],[534.55,296.47],
  [535.65,295.22],[536.88,294.18],
  [538.24,293.49],[539.6,292.85],[540.97,292.21],[542.37,291.70],
  [543.77,291.19],[545.14,290.66],[546.54,290.2],at('minas-morgul', -.5, -.08),
]);

route('North Road of Ithilien', [
  crossroads,[503,272],[498,261],[496,248],[498,232],[507,211],
  [512,194],[525,177],[535,173],[544,172],[551,176],[552,181],morannon,
]);
// Use the low pass, then round the southern foot of the volcanic cone.
route('Road to Barad-dûr', [
  morannon,[554,187],[558,193],[561,198],[566,203],[570,209],[573,216],
  [581,224],[586,236],[594,250],[603,262],[613,270],[624,272],[637,276],
  [649,274],[657,274],[662,273],at('barad-dur', -1.12, .43),
]);
route('Harad Road', [
  crossroads,[511,294],[513,300.44],[515,309],[513,326],[514,343],
  [506,358],[502,372],[501,389],[505,411],[501,432],[497,449],
  [500,465.45],[502,479],[494,501],[480,524],[472,554],[480,579],
  [492,601.5],[507,627],[536,653],[563,698],[581,743],at('harad'),
]);
route('South Road', [
  pelennor,[466,284],[468,293],[466,313],[459,333],[460,354],
  [453,366],[445,380],[432,392],[424,413],[410,438],[391,457],
  [374,486],[351,506],[330,516],
]);

// Pad segment bounds by the full query radius so even a verge straddling
// a cell edge needs only one lookup. No per-query allocations.
const radius = .02, cell = 2, stride = 4096;
const bins = new Map();
function cellOf(x) { return Math.floor(x / cell); }
for (const { points } of roads) {
  for (let i = 1; i < points.length; i++) {
    const [x, z] = points[i - 1], [x1, z1] = points[i];
    const dx = x1 - x, dz = z1 - z;
    const segment = { x, z, dx, dz, inv: 1 / (dx * dx + dz * dz) };
    const right = cellOf(Math.max(x, x1) + radius);
    const bottom = cellOf(Math.max(z, z1) + radius);
    for (let row = cellOf(Math.min(z, z1) - radius); row <= bottom; row++) {
      for (let col = cellOf(Math.min(x, x1) - radius); col <= right; col++) {
        const id = col + row * stride;
        const list = bins.get(id);
        if (list) list.push(segment);
        else bins.set(id, [segment]);
      }
    }
  }
}

/** Nearest centreline in km, or Infinity beyond 20 metres. */
export function roadDistance(x, z) {
  const list = bins.get(cellOf(x) + cellOf(z) * stride);
  if (!list) return Infinity;
  let best = Infinity;
  for (let i = 0; i < list.length; i++) {
    const s = list[i], u = x - s.x, v = z - s.z;
    const t = Math.max(0, Math.min(1, (u * s.dx + v * s.dz) * s.inv));
    const dx = u - t * s.dx, dz = v - t * s.dz;
    best = Math.min(best, dx * dx + dz * dz);
  }
  return best <= radius * radius ? Math.sqrt(best) : Infinity;
}
