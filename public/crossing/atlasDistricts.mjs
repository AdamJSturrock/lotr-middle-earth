// Each view describes the first approach in the atlas and in the full world.
// Radius and pivot lift are km. Elevation and bearing from south are degrees.
import { places, extraPlaces } from './atlasPlaces.mjs';

export const districts = new Map();
function add(kind, id, view, clearing) {
  districts.set(id, { kind, view, clearing });
}
function group(kind, clearing, entries) {
  for (const [id, view] of Object.entries(entries)) add(kind, id, view, clearing);
}
group('shire', 150, { hobbiton:[.17,5,9,.014], bywater:[.145,5,-13,.009] });
add('forestGate','forest-gate',[.025,5,-64,.0057],96);
add('crossroads','crossroads',[.022,13,-26,.0031],80);
add('rhosgobel','rhosgobel',[.020,11,12,.00425],90);
add('erech','erech',[.014,5,33,.0108],165);
add('dunharrow','dunharrow',[.131,12,-143,.035],160);
add('withywindle','bombadil',[.023,7,14,.0049],87);
add('homestead','beorns-house',[.05,8,24,.0059],90);
add('barrows','barrow-downs',[.041,2,11,.0046],175);
add('bree','bree',[.161,8,-23,.009],130);
add('lakeTown','esgaroth',[.315,6,17,.011],200);
add('rivendell','rivendell',[.295,5,21,.054],152);
add('dale','dale',[.316,8,14,.019],210);
group('elven', 125, {
  'caras-galadhon':[.212,8,13,.046], 'thranduils-halls':[.169,9,3,.021],
  'ost-in-edhil':[.252,16,21,.030], lindon:[.181,15,-6,.023],
});
add('elven','cerin-amroth',[.154,13,-13,.018],75);
group('gondor', 185, {
  'dol-amroth':[.36,10,-64,.042], pelargir:[.246,4,-18,.022], harlond:[.45,21,54,.012],
  edhellond:[.45,23,12,.017], ethring:[.46,25,-48,.018], calembel:[.47,24,-56,.017],
  linhir:[.48,26,39,.014], 'cair-andros':[.54,23,-15,.023],
});
group('haven', 176, {
  'grey-havens':[.309,2,-139,.038], forlond:[.328,11,-6,.02], 'harlond-lindon':[.32,12,-149,.018],
  'lond-daer':[.31,12,-174,.012], umbar:[.324,4,184,.031], 'haven-of-umbar':[.366,11,-123,.018],
  dorwinion:[.346,11,61,.015],
});
group('stronghold', 105, {
  'dol-guldur':[.207,6,-18,.041], 'carn-dum':[.31,18,37,.044],
  'tower-of-cirith-ungol':[.212,17,24,.047], durthang:[.244,9,51,.055],
  'teeth-of-mordor':[.39,12,13,.064], fornost:[.295,29,-21,.016],
  annuminas:[.245,24,27,.014], tharbad:[.32,23,95,.013], 'amon-hen':[.079,13,21,.017],
  'amon-lhaw':[.137,18,-29,.018], 'tower-hills':[.285,15,23,.035],
});
group('dwarven', 90, {
  erebor:[.251,4,1,.052], 'doors-of-durin':[.0195,5,-86,.0034], 'east-gate':[.154,12,134,.030],
  gundabad:[.206,11,3,.059], 'iron-hills':[.217,14,-22,.038], moria:[.119,7,-164,.026],
  ravenhill:[.137,14,-19,.031], 'goblin-town':[.139,14,-141,.035],
});
for (const id of ['michel-delving','tuckborough','bucklebury','overhill','hardbottle','staddle']) add('hamlet', id, [.143,10,15,.012],132);
for (const id of ['archet','combe','woodhall','stock','waymeet','frogmorton','budgeford']) add('hamlet', id, [.143,10,-14,.009],132);
for (const id of ['bamfurlong','crickhollow','longbottom']) add('hamlet', id, [.127,11,15,.006],132);

for (const id of ['greenholm','nobottle','tighfield','gamwich','tookbank','pincup','willowbottom','deephallow',
  'rushey','standelf','dwaling','whitfurrows','scary','brockenborings','newbury','haysend','little-delving','needlehole']) {
  add('hamlet', id, [.154,11,8,.009],132);
}

export const sites = [...places, ...extraPlaces].filter(site => districts.has(site.id));

// Index the clearings by atlas kilometre. A clearing in the compressed
// world is wider on the map, but has the same physical dimensions.
const cells = new Map();
const cell = (x,z) => Math.floor(x) + 4096 * Math.floor(z);
for (const site of sites) {
  const r = districts.get(site.id).clearing;
  const span = Math.ceil((r + 40) / 220);
  for (let i=-span; i<=span; i++) for (let j=-span; j<=span; j++) {
    const k = cell(site.x+i,site.z+j);
    if (!cells.has(k)) cells.set(k, []);
    cells.get(k).push({x:site.x,z:site.z,r});
  }
}
export function cleared(x,z,metresPerKm,seed) {
  const nearby = cells.get(cell(x,z));
  if (!nearby) return false;
  return nearby.some(s => Math.hypot(x-s.x,z-s.z)*metresPerKm < s.r + 38*seed);
}
