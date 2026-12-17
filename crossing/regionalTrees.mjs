// Generate stable tree sites on the terrain worker. Extra understory and
// individual stems drop out before the more widely spaced dominant crowns.
// The ground colours carry the same woodland field beyond the last crown.
import { hash, forestDensity, forestPalette, FOREST_GOLD, OLD, MIRK } from './atlasWoodlands.mjs';
import { roadDistance } from './atlasRoads.mjs';
import { FANGORN_REACH_M } from './forestSpecies.mjs';
import { WORLD_KM_TO_M, sampleMiddleEarth } from './middleEarthTerrain.mjs';

export const TREE_STRIDE = 8;
const bands = [[17, 1280], [43, 2960], [104, 6800]];

// Leave room for larger crowns even when their band streams out. Checking
// the fixed grid instead of the accepted sites keeps neighbours deterministic.
function jitter(i, j, step, salt) {
  return (hash(i, j, step + salt) - .5) * .74;
}
function crowded(x, z, step) {
  for (const [spacing] of bands) {
    if (spacing <= step) continue;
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

export function regionalTreeSites({ cx, cz, alt }, terrain) {
  if (alt >= 6800) return new Float32Array(0);
  const records = [], s = {};
  for (const [step, reach] of bands) {
    if (alt >= reach) continue;
    const firstX = Math.floor((cx-reach)/step), lastX = Math.ceil((cx+reach)/step);
    const firstZ = Math.floor((cz-reach)/step), lastZ = Math.ceil((cz+reach)/step);
    for (let j = firstZ; j <= lastZ; j++) for (let i = firstX; i <= lastX; i++) {
      const x = (i + jitter(i, j, step, 11)) * step;
      const z = (j + jitter(i, j, step, 29)) * step;
      const dx = x-cx, dz = z-cz;
      const radius = reach * (.76 + .24 * hash(i,j,step+31));
      if (dx*dx + dz*dz + alt*alt > radius*radius ||
          x*x + z*z < FANGORN_REACH_M * FANGORN_REACH_M) continue;
      const ax = x/WORLD_KM_TO_M, az = z/WORLD_KM_TO_M;
      const roll = hash(i,j,step+73);
      if (roll >= forestDensity(ax, az, .1) || crowded(x, z, step)) continue;
      const y = rootHeight(terrain, dx, dz);
      if (!Number.isFinite(y)) continue;
      sampleMiddleEarth(x, z, s);
      if (s.isWater || s.forest <= roll || s.ash > .6 || s.snow > .4 || roadDistance(ax, az) < .045) continue;
      const seed = hash(i,j,step+131);
      const palette = forestPalette(ax, az, seed, s.y);
      const fir = hash(i,j,step+197) < palette.coniferBias;
      // Preserve the oak/spruce/beech order shared by live and baked trees.
      // Taller, narrower crowns predominate in the Golden Wood.
      const beechShare = palette.kind === FOREST_GOLD ? .82 : palette.kind === OLD ? .43
        : palette.kind === MIRK ? .24 : .55;
      const species = fir ? 1 : hash(i,j,step+239) < beechShare ? 2 : 0;
      const variant = hash(i,j,step+249) < .5 ? 0 : 1;
      const scale = (.79 + hash(i,j,step+251)*.68) * (step === 104 ? 1.24 : 1);
      records.push(x, y, z, 2 * species + variant, scale, hash(i,j,step+311)*Math.PI*2, palette.hex, seed);
    }
  }
  return Float32Array.from(records);
}
