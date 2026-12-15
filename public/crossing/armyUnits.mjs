// Who is in the GPU army. Three sets: four of the game's own units, as the game
// ships them; the Soldier from the three.js examples; or every unit the game
// has that walks (everyUnit.mjs). A marching army is a set's march mix (its
// horde unless it has its own); in a battle the horde (the army that starts
// in the north) meets its host.
// Each soldier's unit follows from his number alone, the same way here and in
// the shader (army.mjs unitNode).
import { hash32 } from './battleRules.mjs';
import { everyUnit } from './everyUnit.mjs';
import { crossingAssetUrl } from './crossingAssets.mjs';

const CDN = 'https://assets.shardsofstone.com/assets/models';

// The two armies' colours (sRGB), on the units that carry team colour.
export const HORDE_COLOUR = 0xa3241c, HOST_COLOUR = 0x2b5fb4;

/** Each unit: the file the army loads (the game's own 5k-triangle level,
 *  meshopt geometry and KTX2 textures; the army simplifies it further for
 *  its smaller models), where its clips are if not in that
 *  file, the clips it plays (a walk and a swing that loop, a fall that ends
 *  lying on the ground), its height in metres (the game fits every unit to
 *  one tile; the army lets the big ones be big), its army's colour, and the
 *  turn that faces it south (-z): the files face +z, the army bakes south. */
export const units = {
  goblin: {
    url: `${CDN}/goblin/units/goblin_brawler/decimated-shared/character_5k.glb`,
    clips: { walk: 'walk', strike: 'attack_2', fall: 'death_4' },
    height: 1.35, colour: HORDE_COLOUR, yaw: Math.PI,
  },
  troll: {
    url: `${CDN}/creep/units/creep_troll_headhunter/decimated-shared/character_5k.glb`,
    clips: { walk: 'walk', strike: 'attack_2', fall: 'death_4' },
    height: 2.0, colour: HORDE_COLOUR, yaw: Math.PI,
  },
  ogre: {
    url: `${CDN}/creep/units/creep_ogre_bruiser/decimated-shared/character_5k.glb`,
    clips: { walk: 'walk', strike: 'attack_2', fall: 'death_4' },
    height: 2.4, colour: HORDE_COLOUR, yaw: Math.PI,
  },
  human: {
    url: `${CDN}/human/units/human_man_at_arms/decimated-shared/character_5k.glb`,
    clipsUrl: `${CDN}/human/units/human_man_at_arms/optimized-128/animations.glb`,
    clips: { walk: 'walk', strike: 'attack', fall: 'death_7' },
    height: 1.8, colour: HOST_COLOUR, yaw: Math.PI,
  },
  // The Soldier from the three.js examples, loaded from threejs.org. He has
  // only an idle, a walk and a run: in a battle he stands his ground, and he
  // falls by toppling onto his back (his root node, `Character`, turned
  // over). No dye mask: the host is tinted its army's colour.
  soldier: {
    url: 'https://threejs.org/examples/models/gltf/Soldier.glb',
    clips: { walk: 'Walk', strike: 'Idle', fall: 'Idle' }, topple: 'Character',
    height: 1.8, colour: null, tint: true, yaw: 0,
  },
  soldierHost: {
    url: 'https://threejs.org/examples/models/gltf/Soldier.glb',
    clips: { walk: 'Walk', strike: 'Idle', fall: 'Idle' }, topple: 'Character',
    height: 1.8, colour: HOST_COLOUR, tint: true, yaw: 0,
  },
  // The muster's Weta Digital Uruk-hai host: native Blender A-pose rigs with
  // clenched-fist grips, grounded boots, 2K PBR hammered black-iron plate armor,
  // and four distinct movie-accurate loadouts (served pre-gzipped from R2):
  uruk: {
    url: crossingAssetUrl('models/uruk_pikeman.glb'),
    clips: { walk: 'walk', strike: 'attack_2', fall: 'death_2' },
    height: 2.02, colour: 0x1a1c20, yaw: Math.PI, iron: 0.9,
  },
  uruk_banner: {
    url: crossingAssetUrl('models/uruk_banner.glb'),
    clips: { walk: 'walk', strike: 'attack_2', fall: 'death_2' },
    height: 2.02, colour: 0x1a1c20, yaw: Math.PI, iron: 0.9,
  },
  uruk_sword: {
    url: crossingAssetUrl('models/uruk_swordsman.glb'),
    clips: { walk: 'walk', strike: 'attack_2', fall: 'death_2' },
    height: 2.00, colour: 0x1a1c20, yaw: Math.PI, iron: 0.9,
  },
  uruk_torch: {
    url: crossingAssetUrl('models/uruk_torchbearer.glb'),
    clips: { walk: 'walk', strike: 'attack_2', fall: 'death_2' },
    height: 2.02, colour: 0x1a1c20, yaw: Math.PI, iron: 0.9,
  },
};

// The Every-unit army (everyUnit.mjs): each unit fights for the side its
// race takes. Marching, they all go together.
const hostRaces = new Set(['human', 'dwarf', 'high_elf', 'wood_elf', 'lizardmen']);
for (const [path, height, walk, strikes, falls, ownClips] of everyUnit) {
  const [race, , id] = path.split('/');
  units[id] = {
    url: `${CDN}/${path}/decimated-shared/character_5k.glb`,
    ...(ownClips ? { clipsUrl: `${CDN}/${path}/optimized-128/animations.glb` } : {}),
    clips: { walk, strike: strikes[0], fall: falls[0] },
    // His unit's other swings and falls, for soldiers who use those instead.
    variants: { strike: strikes.slice(1), fall: falls.slice(1) },
    height, colour: hostRaces.has(race) ? HOST_COLOUR : HORDE_COLOUR, yaw: Math.PI, race,
  };
}

/** How many units the Every-unit army takes from the front of everyUnit. */
export const EVERY_UNITS = 48;

/** The Every-unit set of the first `n` units of everyUnit, each an equal share. */
export function everyArmy(n = EVERY_UNITS) {
  const taken = everyUnit.slice(0, n).map(([path]) => path.split('/'));
  const side = (host) => taken.filter(([race]) => hostRaces.has(race) === host).map(([, , id]) => [id, 1]);
  return { march: taken.map(([, , id]) => [id, 1]), horde: side(false), host: side(true) };
}

/** Each set: its horde and its host, as mixes ([unit, share] pairs, a share
 *  being a weight; a bare unit is the whole of it), and the mix that marches
 *  (the horde unless it says otherwise). */
export const armies = {
  stone: { horde: [['goblin', 50], ['troll', 30], ['ogre', 20]], host: 'human' },
  soldiers: { horde: [['soldier', 100]], host: 'soldierHost' },
  every: everyArmy(),
  // The muster's host: 63% Pikemen, 3% Standard-Bearers (holding White-Hand banners),
  // 22% Swordsmen+Shield, 12% Torch-Bearers+Shield (keeping uruk_torch strictly at roll >= 88!).
  muster: { horde: [['uruk', 63], ['uruk_banner', 3], ['uruk_sword', 22], ['uruk_torch', 12]], host: 'human' },
};
export const horde = armies.stone.horde;

const mix = (side) => typeof side === 'string' ? [[side, 1]] : side;
/** A set's three mixes, each a list of [unit, share]. `set` is a set's name
 *  or a set itself (such as everyArmy(n)). */
export function mixes(set = 'stone') {
  const { horde, host, march } = typeof set === 'string' ? armies[set] : set;
  return { horde, host: mix(host), march: march ?? horde };
}

/** The units a march or a battle draws, in the order unitOf() numbers them. */
export function roster(battle, set = 'stone') {
  const { horde, host, march } = mixes(set);
  return battle ? [...horde, ...host].map(([key]) => key) : march.map(([key]) => key);
}

/** The hash a soldier's unit is drawn from: 0 to total - 1. */
export const UNIT_SALT = 0x2545f491;
export const unitRoll = (id, total = 100) => hash32((id ^ UNIT_SALT) >>> 0) % total;

/** Which entry of a mix soldier `id` draws. */
export function pick(id, mixed) {
  const total = mixed.reduce((sum, [, share]) => sum + share, 0);
  const roll = unitRoll(id, total);
  let below = 0;
  for (let k = 0; k < mixed.length; k++) {
    below += mixed[k][1];
    if (roll < below) return k;
  }
  return mixed.length - 1;
}

/** A mix as the shader looks it up: entry `roll` (unitRoll's, over the
 *  mix's total) is the unit that roll draws, numbered from `first`. */
export function mixTable(mixed, first = 0) {
  return mixed.flatMap(([, share], k) => new Array(share).fill(first + k));
}

/** Soldier `id`'s unit, as an index into roster(battle). In a battle the
 *  second half (from `perSide` on) are the host. */
export function unitOf(id, perSide, battle, set = 'stone') {
  const { horde, host, march } = mixes(set);
  if (!battle) return pick(id, march);
  return id >= perSide ? horde.length + pick(id, host) : pick(id, horde);
}

/** How many soldiers of an army of `count` each unit has. */
export function unitCounts(count, perSide, battle, set = 'stone') {
  const counts = new Array(roster(battle, set).length).fill(0);
  for (let id = 0; id < count; id++) counts[unitOf(id, perSide, battle, set)]++;
  return counts;
}
