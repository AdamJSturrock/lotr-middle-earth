// Horizontal kilometres in the atlas projection. Off-road passages are
// interpretations between landmarks, not surveyed walking distances.
import { places, extraPlaces } from './atlasPlaces.mjs';
import { roads } from './atlasRoads.mjs';
import { rivers } from './atlasWaters.mjs';

const sites = new Map([...places, ...extraPlaces].map(p => [p.id, [p.x, p.z]]));
const at = id => sites.get(id);
const road = name => roads.find(r => r.name === name).points;
const river = name => rivers.find(r => r.name === name).points;
const west = road('Great West Road'), east = road('Great East Road');
const isen = road('Isengard Road'), deeping = road('Deeping Road');
const anduin = river('Anduin'), forest = river('Forest River');
const morgul = road('Morgul Road'), ithilien = road('North Road of Ithilien');

// Enter and leave a named road or river at the nearest baked vertex. Take
// every bend, even when travelling upstream or against the road's direction.
function along(points, from = points[0], to = points.at(-1)) {
  function nearest([x, z]) {
    let best = Infinity, index = 0;
    for (let i = 0; i < points.length; i++) {
      const d = (x - points[i][0]) ** 2 + (z - points[i][1]) ** 2;
      if (d < best) { best = d; index = i; }
    }
    return index;
  }
  const i = nearest(from), j = nearest(to);
  return i <= j ? points.slice(i, j + 1) : points.slice(j, i + 1).reverse();
}

const tracks = new Map();
export const journeys = [];

// Each stage ends at a named stop. Derive the scrub positions from the
// track itself so an edit to a river cannot move the story off its banks.
function itinerary(id, name, description, stages) {
  const points = [], distances = [];
  let total = 0;
  const stops = stages.map(([name, description, ...vertices]) => {
    for (const [x, z] of vertices) {
      if (points.length) {
        const [u, v] = points.at(-1);
        const length = Math.hypot(x - u, z - v);
        if (!length) continue;
        total += length;
      }
      points.push([x, z]);
      distances.push(total);
    }
    return { name, description, fraction: total };
  });
  for (const stop of stops) stop.fraction /= total;
  journeys.push({ id, name, description, stops });
  tracks.set(id, { points, distances, total });
}

itinerary('deeping-road', 'Road to Helm’s Deep', 'March from the gates of Isengard to the Hornburg.', [
  ['Isengard', 'The column files through the southern gate into the valley of the Isen.', isen.at(-1)],
  ['Fords of Isen', 'The army crosses the river where the road turns east.',
    ...isen.slice().reverse(), ...along(west, west[0], [-8,36])],
  ['Deeping Road', 'The column leaves the Great West Road and turns towards the mountains.',
    ...along(west, [-8,36], deeping[0])],
  ['Helm’s Deep', 'The road ends beneath the stone causeway of the Hornburg.', ...deeping],
]);

itinerary('frodo', 'Frodo’s quest', 'Carry the Ring from Hobbiton to the fires of Mount Doom.', [
  ['Hobbiton', 'Frodo slips out of Bag End with Sam and Pippin as the Black Riders close in.', at('hobbiton')],
  ['Buckland', 'The hobbits cross the Brandywine by ferry and spend the night at Crickhollow.',
    [-648,-513], [-627,-508], [-610,-493], [-601,-478], [-584,-472],
    at('bucklebury-ferry'), at('crickhollow')],
  ['Old Forest', 'The paths bend downhill to the Withywindle and the roots of Old Man Willow.',
    [-551,-481], at('old-forest'), [-529,-469]],
  ['Bree', 'At the Prancing Pony the hobbits meet a Ranger who calls himself Strider.',
    at('bombadil'), at('barrow-downs'), [-490,-506], ...along(east, [-494,-518], at('bree'))],
  ['Weathertop', 'A blade of Morgul wounds Frodo beneath the ruined watchtower.',
    [-469,-529], at('chetwood'), [-434,-549], at('midgewater'), [-390,-559], [-377,-561], at('weathertop')],
  ['Lone-lands', 'The travellers keep south of the road, with the wounded Frodo on Bill the pony.',
    [-359,-541], [-340,-532], [-311,-526], [-294,-532], [-273,-540]],
  ['Last Bridge', 'A green stone on the bridge gives Strider hope that an ally has passed this way.',
    ...along(east, [-273,-540], [-106,-563])],
  ['Rivendell', 'Beyond the ford, the Council of Elrond must decide the fate of the Ring.',
    [-94,-573], at('trollshaws'), ...along(east, [-49,-585]), at('rivendell')],
  ['The Angle', 'The nine companions travel by night through the country between the Hoarwell and the Bruinen.',
    [-8,-614], [-23,-582], [-44,-526], [-63,-470], [-71,-435]],
  ['Eregion', 'Under the holly trees the Fellowship takes cover from flocks of spying crows.',
    [-64,-392], [-56,-370], at('eregion')],
  ['Doors of Durin', 'Snow turns the Fellowship back on the Redhorn Pass. The western door offers another way.',
    [-6,-357], [14,-349], [36,-341], [24,-333], [13,-326], [19,-318], at('doors-of-durin')],
  ['Moria', 'Beneath these peaks the Fellowship crosses the bridge of Khazad-dûm.',
    [43,-317], [49,-315], at('moria')],
  ['Lothlórien', 'The survivors find shelter among the mallorn trees of Caras Galadhon.',
    [61,-311], [65,-308], [65,-302], [73,-297], [83,-289], [98,-283], [104,-281],
    at('lorien'), [145,-274], at('caras-galadhon')],
  ['The Great River', 'Elven boats carry the company down the Silverlode into the Anduin.',
    [168,-273], ...along(river('Silverlode'), [171,-274])],
  ['Limlight', 'The river that marks the northern edge of Rohan flows in from the west.',
    ...along(anduin, [202,-283], [232,-187])],
  ['Brown Lands', 'Bare hills rise on the eastern bank. At night a pair of eyes follows the boats.',
    ...along(anduin, [232,-187], [376,-51])],
  ['Sarn Gebir', 'The company hauls the boats past the rapids under cover of the western bank.',
    ...along(anduin, [376,-51], [330,65]), [329,66]],
  ['Argonath', 'The stone kings guard the entrance to the lake of Nen Hithoel.',
    ...along(anduin, [332,68], [356,107])],
  ['Parth Galen', 'The Fellowship breaks on the western shore. Sam catches Frodo before he can leave alone.',
    ...along(anduin, [356,107], [353,122]), [350,129], at('parth-galen')],
  ['Emyn Muil', 'Frodo and Sam capture Gollum in the broken hills and take him as their guide.',
    [351,131], [358,130], [367,125], [371,117], at('emyn-muil')],
  ['Dead Marshes', 'Gollum picks a narrow way through the pools where the lights of the dead flicker.',
    [397,123], [408,119], [423,132], [437,134], [445,144], at('dead-marshes')],
  ['Black Gate', 'The gate is guarded. Gollum promises another entrance far to the south.',
    [478,147], [493,158], [512,163], [527,173], [541,181], [549,183]],
  ['Henneth Annûn', 'Faramir brings the hobbits to a hidden refuge behind a waterfall.',
    [539,176], ...along(ithilien, [535,173], [498,232]), at('henneth-annun')],
  ['Crossroads', 'A shaft of sunlight falls on a fallen king’s head, crowned with flowers.',
    [488,257], [497,265], ...along(ithilien, [503,272], ithilien[0])],
  ['Cirith Ungol', 'The stairs above Minas Morgul climb to the darkness of Shelob’s lair.',
    ...along(morgul, ithilien[0], [540,292]), [544,288], [548,286], [549,283], [553,282], at('cirith-ungol')],
  ['Mount Doom', 'The last ascent winds across the ash to the Chambers of Fire.',
    [561,280], [568,257], [566,236], [573,216], [579,222], [589,227],
    [596,236], [601,247], [607,255], [614,261], [618,262], at('mount-doom')],
]);

const barrels = along(forest, at('thranduils-halls'));
itinerary('bilbo', 'Bilbo and the Dwarves', 'Take the eastward road from the Shire to the Lonely Mountain.', [
  ['Hobbiton', 'Bilbo runs down the hill to join Thorin and his companions at Bywater.', at('hobbiton')],
  ['Brandywine Bridge', 'The company leaves the Shire behind on the old stone bridge.',
    ...along(east, [-651,-519], at('brandywine-bridge'))],
  ['Bree', 'The East Road crosses the Greenway below Bree-hill.',
    ...along(east, at('brandywine-bridge'), at('bree'))],
  ['Weather Hills', 'The road skirts the foot of Weathertop, once a watchtower of the North-kingdom.',
    ...along(east, at('bree'), [-368,-537])],
  ['Lone-lands', 'The inns grow scarce. The company camps in the rain with little dry wood for a fire.',
    ...along(east, [-368,-537], [-241,-551])],
  ['Trollshaws', 'Three trolls argue over supper until Gandalf’s trick keeps them out at sunrise.',
    ...along(east, [-241,-551], [-93,-565]), [-87,-575], at('trollshaws')],
  ['Rivendell', 'Elrond reads the moon-letters that reveal how to open the secret door.',
    ...along(east, [-49,-585]), at('rivendell')],
  ['High Pass', 'A storm drives the company into a cave with a hidden entrance to Goblin-town.',
    [17,-643], [29,-651], [45,-654], [53,-658], at('high-pass')],
  ['Goblin-town', 'Lost in the tunnels, Bilbo finds a ring before he meets Gollum.',
    [69,-658], [74,-651], [79,-647]],
  ['The Carrock', 'The eagles lift the company out of the burning trees and set them on a rock in the Anduin.',
    [94,-641], [109,-633], [134,-606], at('carrock')],
  ['Beorn’s house', 'Beorn gives them provisions and ponies for the last stretch of open country.', at('beorns-house')],
  ['Forest Gate', 'Gandalf leaves the company at the edge of Mirkwood.',
    [194,-605], [197,-637], [211,-657], at('forest-gate')],
  ['Enchanted Stream', 'The Dwarves haul a small boat across the dark stream, but Bombur falls in.',
    [247,-681], [262,-696], [286,-701], [310,-718], [333,-715], [348,-724]],
  ['The Elvenking’s halls', 'Bilbo packs the Dwarves into empty barrels bound for Lake-town.',
    [357,-736], [366,-744], [383,-753], barrels[0]],
  ['Lake-town', 'The barrels drift out of the trees and across Long Lake to the wooden quays.',
    ...barrels],
  ['Erebor', 'On the western flank a last ray of sun reveals the keyhole.',
    ...along(river('River Running'), at('esgaroth'), [479,-797]),
    [472,-803], [465,-812], [468,-822], [471,-828], [474,-830]],
]);

itinerary('aragorn', 'Aragorn’s return', 'Ride beneath the White Mountains and sail upstream to the Pelennor.', [
  ['Dunharrow', 'Aragorn leads the Grey Company into the Paths of the Dead.', at('dunharrow')],
  ['Stone of Erech', 'At the Black Stone the oathbreakers answer the heir of Isildur.',
    [125,143], [106,150], [89,147], [67,157], [47,162], at('erech')],
  ['Calembel', 'The riders leave the Blackroot Vale and cross the Ciril by an empty town.',
    [37,199], [43,218], [56,230], [63,245], at('calembel')],
  ['Linhir', 'The army of the Dead sweeps through the battle at the river crossing.',
    [95,267], [112,275], [134,279], [141,287], [159,309], [186,328], [196,361], at('linhir')],
  ['Pelargir', 'The Corsairs abandon their ships. Aragorn releases the Dead from their oath.',
    [227,390], [242,400], [258,411], [275,447], [291,466], [291,499], at('pelargir')],
  ['Lower Anduin', 'The captured ships turn north, rowing against the current of the Anduin.',
    ...along(anduin, at('pelargir'), [462,468])],
  ['Mouth of the Erui', 'Reinforcements from southern Gondor crowd the decks of the black ships.',
    ...along(anduin, [462,468], [486,400])],
  ['The Harlond', 'A south wind brings the fleet to the quays below Minas Tirith.',
    ...along(anduin, [486,400], at('harlond')), at('harlond')],
  ['Minas Tirith', 'After the battle Aragorn enters the city to tend the wounded in the Houses of Healing.',
    [484,297], [475,291], [469,284], morgul[0]],
  ['Osgiliath', 'The captains lead a small army east to draw Sauron’s eye away from the Ring.',
    ...along(morgul, morgul[0], at('osgiliath'))],
  ['Black Gate', 'The host makes its stand before the gates of Mordor.',
    ...along(morgul, at('osgiliath'), ithilien[0]), ...ithilien],
]);

itinerary('gandalf', 'Gandalf’s ride', 'Race east with Pippin on Shadowfax as Gondor lights its beacons.', [
  ['Isengard', 'A dark stone thrown from Orthanc lands near Pippin.', isen.at(-1)],
  ['Dol Baran', 'Pippin looks into the palantír. Gandalf sets out with him under cover of night.',
    ...along(isen, isen.at(-1), [-1.8,17]), [-6,19], at('dol-baran')],
  ['Fords of Isen', 'Shadowfax carries his riders across the Isen and onto the Great West Road.',
    ...along(isen, [-5.1,26], isen[0]), ...along(west, west[0], [-8,36])],
  ['Westfold', 'To the south, the valleys of the White Mountains shelter the people of the Westfold.',
    ...along(west, [-8,36], [64,60])],
  ['Edoras', 'Beyond the hill of the Golden Hall the long road runs beneath the White Mountains.',
    ...along(west, [64,60], road('Edoras Gate')[0])],
  ['Eastfold', 'The road skirts the mountains and the southern grasslands of Rohan.',
    ...along(west, road('Edoras Gate')[0], [279,149])],
  ['Anórien', 'The beacons burn on the heights above the road as riders hurry west to Rohan.',
    ...along(west, [279,149], [387,222])],
  ['Minas Tirith', 'Gandalf and Pippin reach the White City as darkness spreads from the east.',
    ...along(west, [387,222])],
]);

export function journeyPath(id) {
  return tracks.get(id).points;
}

function pointAt({ points, distances, total }, km) {
  if (km <= 0) return points[0];
  if (km >= total) return points.at(-1);
  let lo = 0, hi = points.length - 1;
  while (hi - lo > 1) {
    const mid = (lo + hi) >> 1;
    if (distances[mid] <= km) lo = mid;
    else hi = mid;
  }
  const t = (km - distances[lo]) / (distances[hi] - distances[lo]);
  const [x, z] = points[lo], [u, v] = points[hi];
  return [x + (u - x) * t, z + (v - z) * t];
}

/** Atlas kilometres east and south, with a unit heading in the same axes. */
export function sampleJourney(id, fraction) {
  const track = tracks.get(id);
  const { total } = track;
  const km = Math.max(0, Math.min(1, fraction)) * total;
  const [x, z] = pointAt(track, km);
  // Smooth the camera heading across bends without cutting the corners.
  const reach = id === 'deeping-road' ? .6 : 8;
  const [ax, az] = pointAt(track, km - reach), [bx, bz] = pointAt(track, km + reach);
  const span = Math.hypot(bx - ax, bz - az);
  return { x, z, dx: (bx - ax) / span, dz: (bz - az) / span, km, total };
}
