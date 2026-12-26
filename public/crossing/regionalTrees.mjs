import { cleared } from './atlasDistricts.mjs';
// Generate stable tree sites on the terrain worker. Near the camera every root
// is a tree. Farther out the same grids carry whole groves, each drawn from one
// sheet, so a wood stays closed from the ground to high above the mountains.
// Past the last grove the ground wears the canopy's own colour.
import { FIR, LEAF, hash, forestBiome, forestDensity, forestPalette, grovePalette, FOREST_GOLD, OLD, MIRK } from './atlasWoodlands.mjs';
import { roadDistance } from './atlasRoads.mjs';
import { WORLD_KM_TO_M, sampleMiddleEarth } from './middleEarthTerrain.mjs';

export const TREE_STRIDE = 8;
// Kinds 0 to 5 are two shapes of oak, spruce and beech. These follow them.
export const CLUMP_KINDS = ['broadSmall', 'firSmall', 'broadLarge', 'firLarge'];
const FIRST_CLUMP = 6;
// [spacing, reach, reach of single trees, grove: 0 small or 1 large, its scale]
const bands = [[17, 1280, 1280], [43, 3100, 1180, 0, 1.12], [104, 7400, 2700, 1, 1], [262, 27000, 0, 1, 2.45]];
const CLUMPS_FROM = 6200;
export const VALLEY_M = 2050;
// With the forest field on, single trees stop here and the field carries the
// woods on to the horizon. `field: 1` keeps the farthest groves as cards.
export const FIELD_NEAR_M = 1280;

// Leave room for larger crowns even when their band streams out. Checking
// the fixed grid instead of the accepted sites keeps neighbours deterministic.
function jitter(i, j, step, salt) {
  return (hash(i, j, step + salt) - .5) * .74;
}
function crowded(x, z, step) {
  for (const [spacing, , single] of bands) {
    if (spacing <= step || !single) continue;
    const i = Math.round(x / spacing), j = Math.round(z / spacing);
    const dx = x - (i + jitter(i, j, spacing, 11)) * spacing;
    const dz = z - (j + jitter(i, j, spacing, 29)) * spacing;
    if (dx*dx + dz*dz < 4.2*4.2) return true;
  }
  return false;
}

// Interpolate the visible terrain's actual triangle, including stitched edges.
// Using a new sample alone puts trunks in midair on coarser mountain rings.
function rootHeight(terrain, dx, dz) {
  const { positions, biomes, half, step, rings } = terrain;
  const span = Math.max(Math.abs(dx), Math.abs(dz));
  let level = 0, spacing = step;
  while (span >= half * spacing && level < rings-1) { level++; spacing *= 2; }
  if (span >= half * spacing) return NaN;
  const stride = 2 * half + 1;
  const x = dx / spacing + half, z = dz / spacing + half;
  const i = Math.floor(x), j = Math.floor(z), u = x - i, v = z - j;
  const a = (level * stride + j) * stride + i;
  const b = a + 1, c = a + stride, d = c + 1;
  const lower = u + v <= 1, k = lower ? a : d;
  if (biomes[b*4+3] || biomes[c*4+3] || biomes[k*4+3]) return NaN;
  const y = positions[k*3+1];
  const sx = positions[b*3+1] - y, sz = positions[c*3+1] - y;
  if (sx*sx + sz*sz > .64 * spacing*spacing) return NaN;
  return lower ? y + u*sx + v*sz : y + (1-v)*sx + (1-u)*sz;
}

// Height range of the drawn ground under a grove. A wide one on a steep slope
// would hang in the air on one side.
function rise(terrain, dx, dz, r, y) {
  let low = y, high = y;
  for (const [a, b] of [[r, 0], [-r, 0], [0, r], [0, -r]]) {
    const h = rootHeight(terrain, dx + a, dz + b);
    if (!Number.isFinite(h)) return Infinity;
    low = Math.min(low, h); high = Math.max(high, h);
  }
  return high - low;
}

export function regionalTreeSites({ cx, cz, alt, field = 0 }, terrain) {
  const records = [], s = {};
  for (const [step, reach, single, size, spread] of bands) {
    if (alt >= reach || field > 1 && step > 200) continue;
    const inner = step > 200 ? CLUMPS_FROM : 0;
    const firstX = Math.floor((cx-reach)/step), lastX = Math.ceil((cx+reach)/step);
    const firstZ = Math.floor((cz-reach)/step), lastZ = Math.ceil((cz+reach)/step);
    for (let j = firstZ; j <= lastZ; j++) for (let i = firstX; i <= lastX; i++) {
      const x = (i + jitter(i, j, step, 11)) * step;
      const z = (j + jitter(i, j, step, 29)) * step;
      const dx = x-cx, dz = z-cz;
      const edge = .86 + .14 * hash(i,j,step+31), far = Math.sqrt(dx*dx + dz*dz + alt*alt) / edge;
      if (far > reach || far < inner) continue;
      const clump = far > single;
      if (field && step < 200 && (clump || far > FIELD_NEAR_M)) continue;
      // Isengard plants its own trees, until they leave the view. The streamed
      // wood closes in around them from the east.
      if (x*x + z*z < VALLEY_M * VALLEY_M && far < 17000) continue;
      const ax = x/WORLD_KM_TO_M, az = z/WORLD_KM_TO_M;
      const roll = hash(i,j,step+73), cover = forestDensity(ax, az, .1), least = step > 200 ? .42 + .2 * roll : .16 + .34 * roll;
      if (clump ? cover < least : roll >= cover || crowded(x, z, step)) continue;
      if (cleared(ax,az,WORLD_KM_TO_M,roll)) continue;
      const y = rootHeight(terrain, dx, dz);
      if (!Number.isFinite(y)) continue;
      sampleMiddleEarth(x, z, s);
      if (s.isWater || (clump ? s.forest < least : s.forest <= roll) || s.ash > .6 || s.snow > .4 || roadDistance(ax, az) < (clump ? .02 : .045)) continue;
      const seed = hash(i,j,step+131);
      const shades = clump ? grovePalette : forestPalette, realm = shades(ax, az, seed, s.y);
      const fir = hash(i,j,step+197) < realm.coniferBias;
      // Firs stay dark among oaks and beeches. In Mirkwood everything already is.
      const palette = fir && realm.kind !== MIRK ? { ...shades(ax, az, seed, s.y, FIR), kind: realm.kind } : realm;
      const yaw = hash(i,j,step+311)*Math.PI*2;
      const tree = (tx, ty, tz, n) => records.push(tx, ty, tz, fir || n > 1 ? 2 + (n & 1) : 4 + (n & 1),
        .95 + .5 * hash(i,j,step+461+n), yaw + n * 1.7, palette.hex, hash(i,j,step+491+n));
      if (clump) {
        // A wide disc would hang off a steep slope and scallop the edge of the
        // wood. Break it up there, at last into single trees.
        const grow = .94 + .14 * hash(i,j,step+251);
        const grove = (gx, gz, large, scale, turn) => {
          const r = (large ? 40 : 18) * scale, gy = rootHeight(terrain, gx-cx, gz-cz), tilt = rise(terrain, gx-cx, gz-cz, r, gy);
          if (!(tilt < .36 * r)) return false;
          records.push(gx, gy - tilt * .18, gz, FIRST_CLUMP + 2 * large + (fir ? 1 : 0), scale, yaw + turn, palette.hex, seed);
          return true;
        };
        // Rock shows through a thin wood. Dark discs on it would give them away.
        const thick = Math.min(cover, s.forest);
        if (thick > (size ? .62 : .4) && grove(x, z, size, spread * grow, 0)) continue;
        if (!size) { tree(x, y, z, 0); continue; }
        const far = step > 200, parts = far ? 3 : 4;
        for (let n = 0; n < parts; n++) {
          const a = yaw + n * 2 * Math.PI / parts, gx = x + step * .27 * Math.cos(a), gz = z + step * .27 * Math.sin(a);
          if (forestDensity(gx/WORLD_KM_TO_M, gz/WORLD_KM_TO_M, .1) < .2 || thick > .4 && grove(gx, gz, far ? 1 : 0, (far ? 1.1 : 1.15) * grow, n * 1.7) || far) continue;
          const ty = rootHeight(terrain, gx-cx, gz-cz);
          if (Number.isFinite(ty)) tree(gx, ty, gz, n);
        }
        continue;
      }
      // Preserve the oak/spruce/beech order shared by live and baked trees.
      // Taller, narrower crowns predominate in the Golden Wood.
      const beechShare = palette.kind === FOREST_GOLD ? .82 : palette.kind === OLD ? .43
        : palette.kind === MIRK ? .24 : .55;
      const species = fir ? 1 : hash(i,j,step+239) < beechShare ? 2 : 0;
      const variant = hash(i,j,step+249) < .5 ? 0 : 1;
      const scale = (.79 + hash(i,j,step+251)*.68) * (step === 104 ? 1.24 : 1);
      records.push(x, y, z, 2 * species + variant, scale, yaw, palette.hex, seed);
    }
  }
  return Float32Array.from(records);
}

// The forest field's share of each ground vertex: the chance a tree grows
// there, by the same rules the single trees follow (cover, water, ash, snow
// and roads), and the realm whose trees grow there. Rivers and steep ground
// are read from the ground itself, as rootHeight does.
export function forestFieldCover(terrain) {
  const { positions, biomes, canopy, half, rings, step } = terrain;
  const stride = 2 * half + 1, area = stride * stride, count = rings * area;
  const out = new Float32Array(count * 2);
  for (let a = 0; a < count; a++) {
    out[a * 2 + 1] = LEAF;
    const forest = canopy[a * 4 + 3];
    if (!(forest > 0) || biomes[a * 4 + 3] > 0 || biomes[a * 4 + 2] > .6 || biomes[a * 4 + 1] > .4) continue;
    const ax = positions[a * 3] / WORLD_KM_TO_M, az = positions[a * 3 + 2] / WORLD_KM_TO_M;
    // Thin out on pale snowy or ashen ground rather than stop at the line, and
    // where the ground is drawn as bare rock.
    const pale = Math.max(0, biomes[a * 4 + 1] - .15) / .25 + Math.max(0, biomes[a * 4 + 2] - .3) / .3;
    const bare = Math.min(1, Math.max(0, (biomes[a * 4] - .5) / .4));
    let cover = Math.min(forest, forestDensity(ax, az, .1)) * Math.max(0, 1 - pale) * (1 - bare * bare * (3 - 2 * bare));
    if (!(cover > 0) || cleared(ax,az,WORLD_KM_TO_M,.5)) continue;
    // A road between two vertices still opens the wood, so widen it to the grid.
    const wide = .045 + .5 * step * 2 ** Math.floor(a / area) / WORLD_KM_TO_M;
    const road = roadDistance(ax, az);
    if (road < wide) { const t = Math.max(0, (road - .02) / (wide - .02)); cover *= t * t * (3 - 2 * t); }
    out[a * 2] = cover;
    out[a * 2 + 1] = forestBiome(ax, az);
  }
  return out;
}
