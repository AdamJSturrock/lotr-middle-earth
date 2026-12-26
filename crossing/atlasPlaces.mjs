// Coordinates and horizontal orbit radii are in kilometres.
// Isengard is the origin, east is +X and south is +Z.
function place(id, name, region, x, z, range, description) {
  return { id, name, region, x, z, range, description };
}

// Approximate crest anchors in east-to-west signalling order. Each renderer
// refines these against its own elevation grid before placing the fires.
export const beaconSites = [
  { id: 'beacons', name: 'Amon Dîn', x: 435.50, z: 278.36 },
  { id: 'beacon-eilenach', name: 'Eilenach', x: 386.76, z: 252.88 },
  { id: 'beacon-nardol', name: 'Nardol', x: 349.83, z: 248.11 },
  { id: 'beacon-erelas', name: 'Erelas', x: 303.85, z: 228.40 },
  { id: 'beacon-min-rimmon', name: 'Min-Rimmon', x: 246.57, z: 210.15 },
  { id: 'beacon-calenhad', name: 'Calenhad', x: 222.59, z: 188.87 },
  { id: 'beacon-halifirien', name: 'Halifirien', x: 177.63, z: 180.08 },
];

export const places = [
  place('isengard', 'Isengard', 'Rohan', 0, 0, 2.6,
    'Steep slopes cradle the upper valley of the Isen.'),
  place('gap-of-rohan', 'Gap of Rohan', 'Rohan', 2, 36, 45,
    'Open grassland separates the Misty Mountains from the White Mountains.'),
  place('helms-deep', 'Helm’s Deep', 'Rohan', 5, 72, 12,
    'The Hornburg guards the narrow valley beneath the White Mountains.'),
  place('edoras', 'Edoras', 'Rohan', 151, 118, 25,
    'The golden hall stands above a winding road and three terraces of timber houses.'),
  place('fangorn', 'Fangorn Forest', 'Rohan', 68, -79, 52,
    'Forest spills down the eastern flank of the Misty Mountains.'),

  place('white-mountains', 'White Mountains', 'Gondor', 150, 159, 55,
    'The ridgeline bends southeast above the plains of Rohan.'),
  place('minas-tirith', 'Minas Tirith', 'Gondor', 464, 282, 3.3,
    'A rocky shelf rises above the plain west of the Anduin.'),
  place('osgiliath', 'Osgiliath', 'Gondor', 491, 274, 16,
    'The Anduin turns south between the plain and the eastern hills.'),
  place('anduin-delta', 'Anduin Delta', 'Gondor', 232, 534, 48,
    'The Anduin fans out into the Bay of Belfalas.'),
  place('druwaith-iaur', 'Drúwaith Iaur', 'Gondor', -251, 200, 44,
    'Woods cover the last foothills above the western coast.'),

  place('black-gate', 'Black Gate', 'Mordor', 551, 185, 16,
    'Two mountain ranges pinch together at a narrow pass.'),
  place('minas-morgul', 'Minas Morgul', 'Mordor', 548, 290, 12,
    'The Morgulduin cuts through the western mountains of Mordor.'),
  place('mount-doom', 'Mount Doom', 'Mordor', 620, 259, 14,
    'A lone volcanic cone rises from the dark plain.'),
  ...beaconSites.map(({id, name, x, z}, i) => place(id, name, 'Beacons of Gondor', x, z, .24,
    i === 6 ? 'The westernmost watchtower overlooks the road to Rohan.'
      : 'Follow the beacon fires west along the White Mountains to ' + beaconSites[i + 1].name + '.')),
  place('barad-dur', 'Barad-dûr', 'Mordor', 667, 272, 3.8,
    'A high spur overlooks the plain east of Mount Doom.'),
  place('nurnen', 'Sea of Núrnen', 'Mordor', 741, 391, 60,
    'An inland sea fills the basin north of the southern ridges.'),

  place('mouth-of-isen', 'Mouth of the Isen', 'Enedwaith', -261, 131, 30,
    'The Isen reaches the sea just north of the White Mountains.'),
  place('greyflood', 'Mouth of the Greyflood', 'Enedwaith', -488, -16, 36,
    'The river widens between two low headlands.'),

  place('lindon', 'Lindon', 'Lindon', -990, -610, 52,
    'Woodland fringes the coast west of the Blue Mountains.'),
  place('grey-havens', 'Grey Havens', 'Lindon', -922.409, -517, 32,
    'The River Lhûn spills into the narrow head of the gulf.'),
  place('blue-mountains', 'Blue Mountains', 'Lindon', -896, -672, 50,
    'Long ridges run south towards the Gulf of Lune.'),

  place('shire', 'The Shire', 'Eriador', -651, -521, 26,
    'Low green hills roll away from Hobbiton.'),
  place('bree', 'Bree', 'Eriador', -473, -520, 20,
    'The woods of Chetwood thin out into open country.'),
  place('weathertop', 'Weathertop', 'Eriador', -368, -550, 18,
    'Broken stone arches crown the southern end of the Weather Hills.'),
  place('fornost', 'Fornost', 'Eriador', -490, -690, 32,
    'The North Downs rise above the plain north of Bree.'),
  place('lake-evendim', 'Lake Evendim', 'Eriador', -595, -706, 40,
    'The Brandywine flows south from this broad lake.'),
  place('tharbad', 'Tharbad', 'Eriador', -263, -176, 24,
    'The Hoarwell and Glanduin meet to form the Greyflood.'),
  place('rivendell', 'Rivendell', 'Eriador', 5, -641, 16,
    'The Bruinen winds through a wooded mountain valley.'),

  place('moria', 'Moria', 'Misty Mountains', 55, -310, 22,
    'Steep slopes fall east towards Mirrormere.'),
  place('mirrormere', 'Mirrormere', 'Misty Mountains', 67, -306, 8,
    'The Silverlode begins in a slender mountain lake.'),
  place('misty-mountains', 'Misty Mountains', 'Misty Mountains', 40, -410, 60,
    'A long spine of peaks divides Eriador from the Anduin valley.'),
  place('gundabad', 'Mount Gundabad', 'Misty Mountains', 100, -921, 38,
    'The Misty Mountains meet the eastward sweep of the Grey Mountains.'),

  place('grey-mountains', 'Grey Mountains', 'Wilderland', 320, -915, 58,
    'A line of peaks stretches east across the far north.'),
  place('erebor', 'Erebor', 'Wilderland', 476, -831, 18,
    'The Lonely Mountain stands clear of the northern ranges.'),
  place('dale', 'Dale', 'Wilderland', 477, -803, 24,
    'The River Running descends from Erebor to Long Lake.'),
  place('esgaroth', 'Esgaroth', 'Wilderland', 480, -779, 21,
    'Long Lake lies at the northeastern edge of Mirkwood.'),
  place('iron-hills', 'Iron Hills', 'Wilderland', 790, -750, 48,
    'Broken ridges rise from the plains east of Erebor.'),
  place('mirkwood', 'Mirkwood', 'Wilderland', 402, -520, 60,
    'Dense woodland runs north to south for hundreds of kilometres.'),
  place('anduin-vale', 'Vale of Anduin', 'Wilderland', 153, -588, 55,
    'The river runs between the Misty Mountains and Mirkwood.'),
  place('lorien', 'Lothlórien', 'Wilderland', 120, -279, 36,
    'The Nimrodel meets the Silverlode beneath golden trees.'),
  place('anduin', 'Anduin', 'Wilderland', 376, -51, 44,
    'The Anduin bends back west on its way south.'),
  place('nen-hithoel', 'Nen Hithoel', 'Wilderland', 353, 122, 20,
    'The Anduin widens into a long, narrow lake.'),

  place('sea-of-rhun', 'Sea of Rhûn', 'Rhûn', 886, -205, 60,
    'A vast inland sea breaks the sweep of the eastern plains.'),
  place('umbar', 'Umbar', 'Harad', 161, 894.098, 38,
    'The southern coast curves around a sheltered bay.'),
  place('harad', 'Harad', 'Harad', 615, 785, 60,
    'Dry plains stretch south beyond the mountains of Mordor.'),
];

/** Straight-line distance in kilometres on the horizontal map. */
export function distance(a, b) {
  return Math.hypot(b.x - a.x, b.z - a.z);
}

/** Degrees clockwise from north in [0, 360), with 0 for coincident points. */
export function bearing(a, b) {
  const east = b.x - a.x;
  const north = a.z - b.z;
  if (east === 0 && north === 0) return 0;
  return (Math.atan2(east, north) * 180 / Math.PI + 360) % 360;
}

// Search names are independent of the short labels used on the globe.
const otherNames = {
  isengard: ['Angrenost', 'Orthanc', 'Nan Curunír'],
  'helms-deep': ['Hornburg', 'Aglarond', 'Deeping Wall'],
  edoras: ['Meduseld', 'Golden Hall'],
  fangorn: ['Entwood'],
  'white-mountains': ['Ered Nimrais'],
  'minas-tirith': ['Minas Anor', 'White City', 'City of Kings'],
  'anduin-delta': ['Ethir Anduin'],
  'black-gate': ['Morannon'],
  'minas-morgul': ['Minas Ithil'],
  'mount-doom': ['Orodruin', 'Amon Amarth', 'Sammath Naur'],
  'barad-dur': ['Dark Tower', 'Lugbúrz'],
  'grey-havens': ['Mithlond'],
  'blue-mountains': ['Ered Luin'],
  bree: ['Prancing Pony'],
  weathertop: ['Amon Sûl'],
  fornost: ['Fornost Erain', 'Deadmen’s Dike'],
  'lake-evendim': ['Nenuial'],
  rivendell: ['Imladris', 'Last Homely House'],
  moria: ['Khazad-dûm', 'Dwarrowdelf', 'Mines of Moria'],
  mirrormere: ['Kheled-zâram'],
  'misty-mountains': ['Hithaeglir'],
  'grey-mountains': ['Ered Mithrin'],
  erebor: ['Lonely Mountain', 'Kingdom under the Mountain'],
  esgaroth: ['Lake-town', 'Laketown'],
  mirkwood: ['Greenwood the Great', 'Eryn Lasgalen', 'Taur-nu-Fuin'],
  lorien: ['Lórien', 'Golden Wood', 'Lothlorien'],
  anduin: ['Great River'],
  harad: ['Haradwaith', 'Southlands'],
};
for (const p of places) if (otherNames[p.id]) p.aliases = otherNames[p.id];

// Keep minor destinations separate from the anchors used to construct terrain,
// draw distant labels and reserve the original settlement clearings.
export { extraPlaces } from './atlasGazetteer.mjs';
