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
add('bree','bree',[.161,8,-23,.009],130);
add('lakeTown','esgaroth',[.315,6,17,.011],200);
add('rivendell','rivendell',[.295,5,21,.054],152);
add('dale','dale',[.316,8,14,.019],210);
group('elven', 125, {
  'caras-galadhon':[.233,8,13,.046], 'thranduils-halls':[.203,8,8,.025],
  'ost-in-edhil':[.286,16,26,.031], lindon:[.208,11,-14,.025],
});
add('elven','cerin-amroth',[.154,13,-13,.018],75);
group('gondor', 185, {
  'dol-amroth':[.62,23,-64,.045], pelargir:[.59,22,18,.019], harlond:[.45,21,54,.012],
  edhellond:[.45,23,12,.017], ethring:[.46,25,-48,.018], calembel:[.47,24,-56,.017],
  linhir:[.48,26,39,.014], 'cair-andros':[.54,23,-15,.023],
});
group('haven', 176, {
  'grey-havens':[.5,19,-128,.024], forlond:[.42,21,-6,.02], 'harlond-lindon':[.43,20,-149,.018],
  'lond-daer':[.45,22,-174,.012], umbar:[.49,18,174,.021], 'haven-of-umbar':[.48,20,-123,.018],
  dorwinion:[.45,22,61,.015],
});
group('stronghold', 105, {
  'dol-guldur':[.275,19,-27,.048], 'carn-dum':[.31,18,37,.044],
  'tower-of-cirith-ungol':[.212,17,24,.047], durthang:[.235,20,94,.056],
  'teeth-of-mordor':[.39,12,13,.064], fornost:[.295,29,-21,.016],
  annuminas:[.245,24,27,.014], tharbad:[.32,23,95,.013], 'amon-hen':[.108,21,23,.015],
  'amon-lhaw':[.137,18,-29,.018], 'tower-hills':[.285,15,23,.035],
});
group('dwarven', 90, {
  erebor:[.185,8,12,.039], 'doors-of-durin':[.061,8,-76,.012], 'east-gate':[.124,9,130,.034],
  gundabad:[.206,11,3,.059], 'iron-hills':[.217,14,-22,.038], moria:[.160,8,-165,.041],
  ravenhill:[.137,14,-19,.031], 'goblin-town':[.139,14,-141,.035],
});
for (const id of ['michel-delving','tuckborough','bucklebury','overhill','hardbottle','staddle']) add('hamlet', id, [.177,15,12,.009],132);
for (const id of ['archet','combe','woodhall','stock','waymeet','frogmorton','budgeford']) add('hamlet', id, [.168,16,-16,.007],132);
for (const id of ['bamfurlong','crickhollow','longbottom']) add('hamlet', id, [.144,18,15,.006],132);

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
