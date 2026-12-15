// Museum-Grade 3D Caverns, Forge Pits, Scaffolding Towers, Derrick Cranes,
// Waterwheels, Subterranean Molten Forges & Industrial Smoke Plumes of Isengard
// for public/crossing/muster.mjs (Three.js WebGPU / TSL).
//
// Exports:
//   - CAVERN_PITS: 9 completely asymmetric, non-mirrored radial-sector pit definitions
//     matching the Two Towers aerial map while keeping the southern Uruk-hai mustering
//     corridor (z > 20, |x| < 185) and all 8 radial stone causeways 100% clear.
//   - pitShapeEvalJS(pit, wx, wz): exact JS evaluator matching the TSL ground cutout 1:1.
//   - isPointClearOfCaverns(wx, wz, margin): JS clearance check.
//   - computeSpoilHeapFootprints(pits): deterministic 1:1 spoil-heap placement list [{ x, z, r, h, ... }].
//   - createCavernGroundMask(xzNode, pits): drop-in TSL maskNode punching exact jagged
//     asymmetric crescent / kidney / fissure openings through the y=0 terrain plane.
//   - createCavernSoldierClearance(xzNode, extraMargin, pits): TSL soldier exclusion mask (pits, berms & spoil heaps).
//   - createCavernTerrainHeightTSL(xzNode, pits): fast noise-free TSL talus/spoil-skirt height (>= 0.0).
//   - createCavernGroundScorchAndGlow(xzNode, clock, ENV_U, pits): TSL mask, rim scorch & forge glow.
//   - buildIsengardCaverns({ clock, cloudShadowAt, ENV_U, rockAlb, rockNrm, timberAlb, timberNrm, smokeTex }):
//     builds the entire 15-draw-call (<18 budget) Isengard cavern complex and returns
//     { group, pits, update(t), setFlood(progress, level), stats }.

import { THREE } from '../vendor/crossing-cf7c979f.mjs';
import { floodReachAt, outletX, outletZ } from './musterFlood.mjs';

const {
  uniform, float, vec2, vec3, vec4, color, mix, max, min, clamp, smoothstep,
  sin, cos, abs, length, dot, pow, exp, sqrt, atan, fract, normalize,
  mx_noise_float, positionWorld, positionLocal, normalWorld, normalLocal,
  normalWorldGeometry, faceDirection, cameraPosition, cameraViewMatrix,
  transformNormalByViewMatrix, transformNormalToView,
  uv, texture, instancedBufferAttribute, attribute, varying,
} = THREE.TSL;

// =====================================================================
// 1. ASYMMETRIC RADIAL-SECTOR CAVERN DEFINITIONS (9 NON-MIRRORED PITS)
//    - Zero left/right mirroring in position, radius, angle, or shape
//    - Every pit has unique curved-spine bend, asymmetric end-taper,
//      5-term irregular polygonal harmonics, and sharp quarry-shelf jags
//    - Strictly outside the southern Uruk-hai corridor (z > 20, |x| < 185)
//    - Strictly between the 8 radial spoke causeways (0°, ±45°, ±90°, ±135°, 180°)
//    - Strictly inside the inner Ring Road (r < 535m) & Ring Wall (R = 575m)
// =====================================================================
export const CAVERN_PITS = [
  {
    id: 'west_great_rift',
    name: 'West Great Forge Rift',
    shape: 'curved_rift',
    x: -365, z: 188,
    r: 44, rx: 56, rz: 26, rot: 0.62, depth: 38,
    sz: 4.60, seed: 1.73,
    bend: 0.38, taper: 0.26,
    harmonics: [0.09, 0.4, 0.13, 1.9, 0.11, -0.7, 0.06, 2.4, 0.05, -1.2],
    jagAmp: 0.055,
    bridgeAngles: [0.18, -0.26],
    portalAngles: [0.78, 2.35, 3.85, 5.42],
    smokeStyle: 'heavy_coal',
  },
  {
    id: 'se_kidney_smelter',
    name: 'Southeast Kidney Smelter',
    shape: 'kidney',
    x: 386, z: 262,
    r: 37, rx: 43, rz: 28, rot: -0.46, depth: 36,
    sz: 3.26, seed: 4.19,
    bend: -0.34, taper: -0.22,
    harmonics: [0.07, -1.1, 0.14, 0.5, 0.12, 2.1, 0.08, -0.4, 0.04, 1.8],
    jagAmp: 0.052,
    bridgeAngles: [-0.08],
    portalAngles: [0.55, 1.95, 3.45, 5.10],
    smokeStyle: 'heavy_coal',
  },
  {
    id: 'east_inner_trench',
    name: 'East Inner Slag Trench',
    shape: 'jagged_trench',
    x: 276, z: 68,
    r: 28, rx: 36, rz: 19, rot: -0.24, depth: 32,
    sz: 1.87, seed: 7.41,
    bend: 0.28, taper: 0.32,
    harmonics: [0.11, 1.8, 0.10, -2.2, 0.14, 0.6, 0.05, 1.3, 0.06, -0.5],
    jagAmp: 0.060,
    bridgeAngles: [0.05, 0.42],
    portalAngles: [1.05, 2.85, 4.70],
    smokeStyle: 'mixed_steam',
  },
  {
    id: 'sw_cinder_quarry',
    name: 'Southwest Cinder Quarry',
    shape: 'polygonal_crater',
    x: -248, z: 416,
    r: 25, rx: 32, rz: 19, rot: 0.96, depth: 30,
    sz: 1.49, seed: 10.87,
    bend: -0.26, taper: 0.28,
    harmonics: [0.08, -2.5, 0.12, 1.1, 0.15, -1.6, 0.07, 0.9, 0.05, 2.7],
    jagAmp: 0.058,
    bridgeAngles: [-0.12],
    portalAngles: [0.90, 2.75, 4.95],
    smokeStyle: 'heavy_coal',
  },
  {
    id: 'wnw_foundry_pit',
    name: 'West-Northwest Deep Foundry',
    shape: 'polygonal_foundry',
    x: -386, z: -136,
    r: 37, rx: 45, rz: 30, rot: -0.44, depth: 35,
    sz: 3.26, seed: 13.52,
    bend: -0.22, taper: 0.18,
    harmonics: [0.10, 0.9, 0.09, -0.8, 0.14, 2.6, 0.09, -1.7, 0.05, 0.3],
    jagAmp: 0.050,
    bridgeAngles: [0.14, -0.30],
    portalAngles: [0.42, 1.82, 3.30, 4.88],
    smokeStyle: 'heavy_coal',
  },
  {
    id: 'west_inner_slag',
    name: 'West Inner Ore Fissure',
    shape: 'narrow_fissure',
    x: -228, z: -58,
    r: 22, rx: 27, rz: 17, rot: 0.18, depth: 28,
    sz: 1.15, seed: 16.94,
    bend: 0.30, taper: -0.25,
    harmonics: [0.08, -0.6, 0.13, 2.4, 0.11, -1.1, 0.06, 0.5, 0.05, -2.1],
    jagAmp: 0.058,
    bridgeAngles: [0.02],
    portalAngles: [1.15, 3.15, 5.05],
    smokeStyle: 'mixed_steam',
  },
  {
    id: 'ene_crescent_forge',
    name: 'East-Northeast Crescent Forge',
    shape: 'crescent',
    x: 368, z: -214,
    r: 35, rx: 46, rz: 25, rot: 0.74, depth: 34,
    sz: 2.91, seed: 21.33,
    bend: 0.40, taper: -0.18,
    harmonics: [0.09, 2.1, 0.12, -1.3, 0.13, 0.4, 0.07, 2.8, 0.04, -0.9],
    jagAmp: 0.054,
    bridgeAngles: [-0.10, 0.34],
    portalAngles: [0.68, 2.22, 3.92, 5.38],
    smokeStyle: 'heavy_coal',
  },
  {
    id: 'nnw_deep_shaft',
    name: 'North-Northwest Deep Shaft',
    shape: 'lobed_shaft',
    x: -136, z: -268,
    r: 31, rx: 38, rz: 24, rot: 0.88, depth: 33,
    sz: 2.29, seed: 25.11,
    bend: -0.28, taper: 0.24,
    harmonics: [0.08, -1.8, 0.11, 0.9, 0.15, -2.3, 0.08, 1.4, 0.05, 0.7],
    jagAmp: 0.056,
    bridgeAngles: [0.08],
    portalAngles: [0.85, 2.60, 4.45],
    smokeStyle: 'heavy_coal',
  },
  {
    id: 'nne_outer_fissure',
    name: 'North-Northeast Outer Rift',
    shape: 'angled_fissure',
    x: 195, z: -362,
    r: 26, rx: 35, rz: 18, rot: -0.92, depth: 29,
    sz: 1.61, seed: 29.67,
    bend: 0.34, taper: -0.30,
    harmonics: [0.10, 1.2, 0.13, -0.4, 0.12, 1.9, 0.06, -2.0, 0.05, 1.1],
    jagAmp: 0.060,
    bridgeAngles: [-0.06],
    portalAngles: [1.10, 3.05, 5.15],
    smokeStyle: 'mixed_steam',
  },
];

// =====================================================================
// 2. DETERMINISTIC PRNG, NOISE & EXACT INVERTIBLE ASYMMETRIC PIT SHAPE
//    Both JS 3D cliff geometry and TSL ground cutout use the EXACT SAME
//    invertible bend + taper + 5-harmonic jagged polygonal boundary!
// =====================================================================
function clampNum(v, lo, hi) {
  return v < lo ? lo : v > hi ? hi : v;
}

function hash2(ix, iz) {
  const n = Math.sin(ix * 127.1 + iz * 311.7) * 43758.5453123;
  return n - Math.floor(n);
}

function noise2(x, z) {
  const ix = Math.floor(x), iz = Math.floor(z);
  const fx = x - ix, fz = z - iz;
  const ux = fx * fx * (3 - 2 * fx);
  const uz = fz * fz * (3 - 2 * fz);
  const a = hash2(ix, iz);
  const b = hash2(ix + 1, iz);
  const c = hash2(ix, iz + 1);
  const d = hash2(ix + 1, iz + 1);
  return ((a + (b - a) * ux) + ((c - a) + (a - b - c + d) * ux) * uz) * 2 - 1;
}

function fbm2(x, z) {
  return noise2(x, z) * 0.62 + noise2(x * 2.13 + 7.1, z * 2.13 - 4.3) * 0.28 + noise2(x * 4.41 - 3.2, z * 4.41 + 9.7) * 0.10;
}

/** Sharp angular ridged multifractal [0..1] for fractured volcanic basalt crags & talus scree. */
function ridged2(x, z) {
  const n1 = 1.0 - Math.abs(noise2(x, z));
  const n2 = 1.0 - Math.abs(noise2(x * 2.17 + 11.3, z * 2.17 - 7.9));
  const n3 = 1.0 - Math.abs(noise2(x * 4.61 - 5.4, z * 4.61 + 13.1));
  return n1 * n1 * 0.56 + n2 * n2 * 0.30 + n3 * n3 * 0.14;
}

function pitBoundaryRadiusJS(pit, theta) {
  const [a1, ph1, a2, ph2, a3, ph3, a4, ph4, a5, ph5] = pit.harmonics;
  const poly = 1.0
    + a1 * Math.cos(theta + ph1)
    + a2 * Math.sin(2.0 * theta + ph2)
    + a3 * Math.cos(3.0 * theta + ph3)
    + a4 * Math.sin(4.0 * theta + ph4)
    + a5 * Math.cos(5.0 * theta + ph5);
  const jag = pit.jagAmp * (
    0.62 * Math.sin(7.0 * theta + pit.seed * 3.1)
    + 0.38 * Math.cos(11.0 * theta - pit.seed * 4.7)
  );
  return Math.max(0.56, poly + jag);
}

/** Forward map: parametric (theta, u) -> world (wx, wz). u = 1.0 is the exact chasm lip. */
export function pitParamToWorldJS(pit, theta, u) {
  const R = pitBoundaryRadiusJS(pit, theta) * u;
  const ex = Math.cos(theta) * R;
  const ez = Math.sin(theta) * R;
  const taperF = clampNum(1.0 + pit.taper * clampNum(ex, -1.2, 1.2), 0.58, 1.48);
  const lx = ex * pit.rx;
  const lz = (ez * taperF + pit.bend * (ex * ex - 0.35)) * pit.rz;
  const c = Math.cos(pit.rot), s = Math.sin(pit.rot);
  return {
    wx: pit.x + lx * c - lz * s,
    wz: pit.z + lx * s + lz * c,
    lx, lz, ex, ez,
  };
}

/** Exact analytic inverse: world (wx, wz) -> { u, eDist, mouthR, theta, lx, lz, ex, ez }. */
export function pitShapeEvalJS(pit, wx, wz) {
  const dx = wx - pit.x, dz = wz - pit.z;
  const c = Math.cos(pit.rot), s = Math.sin(pit.rot);
  const lx = dx * c + dz * s;
  const lz = -dx * s + dz * c;
  const ex = lx / pit.rx;
  const taperF = clampNum(1.0 + pit.taper * clampNum(ex, -1.2, 1.2), 0.58, 1.48);
  const ez = (lz / pit.rz - pit.bend * (ex * ex - 0.35)) / taperF;
  const eDist = Math.hypot(ex, ez);
  const theta = Math.atan2(ez, ex);
  const mouthR = pitBoundaryRadiusJS(pit, theta);
  return { u: eDist / mouthR, eDist, mouthR, theta, lx, lz, ex, ez };
}

/** Check whether world point (wx, wz) is clear of all pits + extra margin in meters. */
export function isPointClearOfCaverns(wx, wz, marginMeters = 14.0, pits = CAVERN_PITS) {
  for (const p of pits) {
    const ev = pitShapeEvalJS(p, wx, wz);
    const uMargin = 1.0 + marginMeters / Math.max(12.0, p.r);
    if (ev.u < uMargin) return false;
  }
  return true;
}

/** Check whether a world point sits inside the protected southern Uruk-hai mustering corridor. */
function inSouthernCorridor(wx, wz, pad = 6.0) {
  return (wz > 20.0 - pad) && (Math.abs(wx) < 185.0 + pad);
}

/** Check minimum distance to any of the 8 radial spoke causeways (0°, ±45°, ±90°, ±135°, 180°). */
function spokeClearanceMeters(wx, wz) {
  const r = Math.hypot(wx, wz);
  if (r < 36.0) return 0.0;
  const ang = Math.atan2(wx, wz);
  return Math.abs(Math.sin(ang * 4.0)) * r;
}

let _cachedDefaultSpoilHeaps = null;

/**
 * Deterministic 1:1 placement list of freestanding volcanic basalt spoil heaps around all pits.
 * Shared identically by buildIsengardCaverns() (CavernSpoilHeaps InstancedMesh),
 * createCavernSoldierClearance(), and createCavernTerrainHeightTSL() so geometry and TSL match 1:1.
 *
 * Each entry exposes `{ x, z, r, h, y, yaw, sx, sy, sz, pitId }`:
 *   - `r`: effective outer talus footprint radius in meters (matches buildSpoilHeapGeo() flared base)
 *   - `h`: peak world elevation in meters above y=0
 */
export function computeSpoilHeapFootprints(pits = CAVERN_PITS) {
  if (pits === CAVERN_PITS && _cachedDefaultSpoilHeaps) {
    return _cachedDefaultSpoilHeaps;
  }
  let prng = 819437;
  const rand = () => ((prng = (prng * 16807) % 2147483647) / 2147483647);
  const heaps = [];
  for (let k = 0; k < pits.length; k++) {
    const pit = pits[k];
    const spoilCount = pit.r >= 32 ? 4 : 3;
    for (let s = 0; s < spoilCount; s++) {
      const th = pit.seed * 1.9 + (s / spoilCount) * Math.PI * 2 + 0.5 + (rand() - 0.5) * 0.55;
      const pt = pitParamToWorldJS(pit, th, 1.62 + rand() * 0.34);
      const yaw = rand() * Math.PI * 2;
      const sx = 0.72 + rand() * 0.78;
      const sy = 0.58 + rand() * 0.72;
      const sz = 0.72 + rand() * 0.78;
      if (inSouthernCorridor(pt.wx, pt.wz, 16.0) || Math.hypot(pt.wx, pt.wz) > 528 || spokeClearanceMeters(pt.wx, pt.wz) < 16) {
        continue;
      }
      // buildSpoilHeapGeo() is a sculpted ConeGeometry(14.5, 9.2) with flared toe/crag lobes extending ~18.2m
      // and summit ~6.2m local placed at y = -0.45.
      const r = 18.2 * Math.max(sx, sz);
      const h = Math.max(1.2, 6.2 * sy - 0.45);
      heaps.push({
        x: pt.wx,
        z: pt.wz,
        r,
        h,
        y: -0.45,
        yaw,
        sx,
        sy,
        sz,
        pitId: pit.id,
      });
    }
  }
  if (pits === CAVERN_PITS) {
    _cachedDefaultSpoilHeaps = heaps;
  }
  return heaps;
}

// =====================================================================
// 3. TSL DROP-IN HELPERS FOR muster.mjs GROUND CUTOUT, SCORCH & ARMY
// =====================================================================
function pitCoordinatesTSL(xzNode, pit) {
  const c = Math.cos(pit.rot), s = Math.sin(pit.rot);
  const dx = xzNode.x.sub(float(pit.x));
  const dz = xzNode.y.sub(float(pit.z));
  const lx = dx.mul(float(c)).add(dz.mul(float(s)));
  const lz = dx.mul(float(-s)).add(dz.mul(float(c)));
  const ex = lx.div(float(pit.rx));
  const taperF = clamp(
    float(1.0).add(float(pit.taper).mul(clamp(ex, float(-1.2), float(1.2)))),
    float(0.58),
    float(1.48),
  );
  const bendOff = float(pit.bend).mul(ex.mul(ex).sub(float(0.35)));
  const ez = lz.div(float(pit.rz)).sub(bendOff).div(taperF);
  return { ex, ez, radius2: ex.mul(ex).add(ez.mul(ez)) };
}

function pitNormalizedUTSL(xzNode, pit, { ex, ez, radius2 } = pitCoordinatesTSL(xzNode, pit)) {
  const eDist = sqrt(radius2.add(float(1e-6)));
  const theta = atan(ez, ex);

  const [a1, ph1, a2, ph2, a3, ph3, a4, ph4, a5, ph5] = pit.harmonics;
  const poly = float(1.0)
    .add(cos(theta.add(float(ph1))).mul(float(a1)))
    .add(sin(theta.mul(float(2.0)).add(float(ph2))).mul(float(a2)))
    .add(cos(theta.mul(float(3.0)).add(float(ph3))).mul(float(a3)))
    .add(sin(theta.mul(float(4.0)).add(float(ph4))).mul(float(a4)))
    .add(cos(theta.mul(float(5.0)).add(float(ph5))).mul(float(a5)));
  const jag = float(pit.jagAmp).mul(
    sin(theta.mul(float(7.0)).add(float(pit.seed * 3.1))).mul(float(0.62))
      .add(cos(theta.mul(float(11.0)).sub(float(pit.seed * 4.7))).mul(float(0.38))),
  );
  const mouthR = max(float(0.56), poly.add(jag));
  return eDist.div(mouthR);
}

/** Resolve live dusk/night factor [0..1] from any ENV_U convention used by muster.mjs. */
function resolveNightFactor(ENV_U) {
  if (!ENV_U) return float(0.0);
  if (ENV_U.nightU) return ENV_U.nightU;
  if (ENV_U.nightWeightU) return ENV_U.nightWeightU;
  if (ENV_U.sunElevU) return smoothstep(float(0.20), float(-0.06), ENV_U.sunElevU);
  if (ENV_U.sunDirU) return smoothstep(float(0.20), float(-0.05), ENV_U.sunDirU.y);
  return float(0.0);
}

// Cut just inside the cliff lip, where the raised berm covers u = 0.985..1.65.
const PIT_CUTOUT_U = 0.992;

/** Exact 1:1 TSL ground cutout boolean node (pass as `plan.groundMask` -> `material.maskNode`). */
export function createCavernGroundMask(xzNode, pits = CAVERN_PITS) {
  let mask = float(1.0).greaterThan(float(0.0));
  for (const pit of pits) {
    const u = pitNormalizedUTSL(xzNode, pit);
    mask = mask.and(u.greaterThan(float(PIT_CUTOUT_U)));
  }
  return mask;
}

/**
 * Exact 1:1 TSL soldier exclusion boolean node:
 *  - Keeps Uruk-hai cleanly outside every pit chasm, cliff, scaffolding tower, crane & steep spoil berm
 *    (`u > 1.58 + extraMarginMeters / Math.max(14.0, pit.r)`).
 *  - Also excludes soldiers from the steep cores of all freestanding basalt spoil heaps
 *    (`length(xz - heapCenter) > heap.r * 0.92`) so zero soldiers clip through rock mounds.
 */
export function createCavernSoldierClearance(xzNode, extraMarginMeters = 18.0, pits = CAVERN_PITS) {
  let clear = float(1.0).greaterThan(float(0.0));
  for (const pit of pits) {
    const u = pitNormalizedUTSL(xzNode, pit);
    const uClear = 1.58 + extraMarginMeters / Math.max(14.0, pit.r);
    clear = clear.and(u.greaterThan(float(uClear)));
  }
  const heaps = computeSpoilHeapFootprints(pits);
  for (const heap of heaps) {
    const d = length(xzNode.sub(vec2(float(heap.x), float(heap.z))));
    clear = clear.and(d.greaterThan(float(heap.r * 0.92)));
  }
  return clear;
}

/**
 * Ultra-lean, noise-free TSL cavern terrain elevation query (`>= 0.0` meters) matching:
 *  - Outer basalt talus aprons around all pit berms (`u ∈ [1.45 .. 1.98]`, smoothly rising to berm crest)
 *  - Outer skirts of all freestanding basalt spoil heaps (`dist ∈ [0.85*r .. 1.28*r]`)
 * Keeps Uruk-hai boots planted cleanly on top of sloping rocky aprons without nested noise overhead.
 */
export function createCavernTerrainHeightTSL(xzNode, pits = CAVERN_PITS) {
  let h = float(0.0);
  for (const pit of pits) {
    const bermH = 2.4 + (pit.r / 44.0) * 2.1;
    const u = pitNormalizedUTSL(xzNode, pit);
    // Smooth cubic outer talus apron matching buildSinglePitCliffGeo() (u=1.98 -> 0m .. u=1.45 -> ~0.48*bermH)
    const apronT = smoothstep(float(1.98), float(1.45), u);
    const apronH = apronT.mul(apronT).mul(apronT).mul(float(bermH * 0.48));
    // Smooth continuity onto upper berm shoulder (u=1.48 -> 1.20), zeroed cleanly inside open chasm (u < 0.98)
    const crestT = smoothstep(float(1.48), float(1.20), u);
    const pitH = apronH.add(crestT.mul(float(bermH * 0.42))).mul(smoothstep(float(0.98), float(1.06), u));
    h = max(h, pitH);
  }
  const heaps = computeSpoilHeapFootprints(pits);
  for (const heap of heaps) {
    const dist = length(xzNode.sub(vec2(float(heap.x), float(heap.z))));
    // Smooth outer spoil-heap talus skirt (dist=1.28*r -> 0m .. dist=0.85*r -> ~0.42*heap.h)
    const skirtT = smoothstep(float(heap.r * 1.28), float(heap.r * 0.85), dist);
    const heapH = skirtT.mul(skirtT).mul(float(heap.h * 0.42));
    h = max(h, heapH);
  }
  return max(float(0.0), h);
}

// In untapered pit coordinates every harmonic is bounded by its amplitude.
// Beyond u = 3.2 the mask and scorch are constant and rim falloff is < 4e-10.
export function pitGroundRadiusSquared(pit) {
  let maxRadius = 1 + Math.abs(pit.jagAmp);
  for (let i = 0; i < pit.harmonics.length; i += 2) maxRadius += Math.abs(pit.harmonics[i]);
  return (3.2 * maxRadius) ** 2;
}

/** Share one evaluation of the irregular boundary between ground discard and colour. */
export function createCavernGroundScorchAndGlow(xzNode, clock, ENV_U = null, pits = CAVERN_PITS) {
  const { Fn, If } = THREE.TSL;
  const clk = clock || uniform(0.0);
  const nightF = resolveNightFactor(ENV_U);
  const field = Fn(() => {
    const nearest = float(4).toVar();
    const scorch = float(1).toVar();
    const glow = float(0).toVar();
    for (const pit of pits) {
      const coords = pitCoordinatesTSL(xzNode, pit);
      If(coords.radius2.lessThan(pitGroundRadiusSquared(pit)), () => {
        const u = pitNormalizedUTSL(xzNode, pit, coords).toVar();
        nearest.assign(min(nearest, u));
        scorch.mulAssign(mix(0.14, 1.0, smoothstep(0.96, 2.05, u)));
        const d = max(0, u.sub(0.92));
        glow.addAssign(exp(d.mul(d).mul(-4.2)));
      });
    }
    If(glow.greaterThan(0), () => {
      const crack = mx_noise_float(xzNode.mul(0.09)).mul(0.5).add(0.5).pow(2.4);
      const pulse = sin(clk.mul(3.4).add(xzNode.x.mul(0.035))).mul(0.16).add(0.84);
      glow.mulAssign(crack.mul(0.55).add(0.45).mul(pulse));
    });
    return vec3(nearest, scorch, glow);
  })();
  const boost = float(0.85).add(nightF.mul(float(1.85)));
  return {
    mask: field.x.greaterThan(PIT_CUTOUT_U),
    scorch: field.y,
    pitGlow: field.z.min(float(1.35)).mul(boost),
  };
}

// =====================================================================
// 4. SELF-CONTAINED GEOMETRY BUILDERS & MERGER
// =====================================================================
function mergeGeos(geos, withCavernAttr = false) {
  let totalVerts = 0;
  let totalIdx = 0;
  for (const g of geos) {
    if (!g.attributes.normal) g.computeVertexNormals();
    totalVerts += g.attributes.position.count;
    totalIdx += g.index ? g.index.count : g.attributes.position.count;
  }
  const pos = new Float32Array(totalVerts * 3);
  const nrm = new Float32Array(totalVerts * 3);
  const uvs = new Float32Array(totalVerts * 2);
  const cav = withCavernAttr ? new Float32Array(totalVerts * 4) : null;
  const idx = totalVerts > 65535 ? new Uint32Array(totalIdx) : new Uint16Array(totalIdx);

  let vOff = 0, iOff = 0;
  for (const g of geos) {
    const gp = g.attributes.position;
    const gn = g.attributes.normal;
    const gu = g.attributes.uv;
    const gc = withCavernAttr ? g.attributes.aCavern : null;
    const vc = gp.count;
    for (let i = 0; i < vc; i++) {
      const k3 = (vOff + i) * 3;
      pos[k3] = gp.getX(i); pos[k3 + 1] = gp.getY(i); pos[k3 + 2] = gp.getZ(i);
      nrm[k3] = gn.getX(i); nrm[k3 + 1] = gn.getY(i); nrm[k3 + 2] = gn.getZ(i);
      if (gu) {
        const k2 = (vOff + i) * 2;
        uvs[k2] = gu.getX(i); uvs[k2 + 1] = gu.getY(i);
      }
      if (cav) {
        const k4 = (vOff + i) * 4;
        if (gc) {
          cav[k4] = gc.getX(i); cav[k4 + 1] = gc.getY(i); cav[k4 + 2] = gc.getZ(i); cav[k4 + 3] = gc.getW(i);
        } else {
          cav[k4] = 0; cav[k4 + 1] = 0; cav[k4 + 2] = 0; cav[k4 + 3] = 0;
        }
      }
    }
    if (g.index) {
      const gi = g.index;
      for (let i = 0; i < gi.count; i++) idx[iOff++] = gi.getX(i) + vOff;
    } else {
      for (let i = 0; i < vc; i++) idx[iOff++] = vOff + i;
    }
    vOff += vc;
    g.dispose();
  }
  const merged = new THREE.BufferGeometry();
  merged.setAttribute('position', new THREE.BufferAttribute(pos, 3));
  merged.setAttribute('normal', new THREE.BufferAttribute(nrm, 3));
  merged.setAttribute('uv', new THREE.BufferAttribute(uvs, 2));
  if (cav) merged.setAttribute('aCavern', new THREE.BufferAttribute(cav, 4));
  merged.setIndex(new THREE.BufferAttribute(idx, 1));
  return merged;
}

function scaleBoxUVs(geo, sx, sy, sz, uvScale = 0.22) {
  const gu = geo.attributes.uv;
  if (!gu || gu.count < 24) return;
  const dims = [
    [sz, sy], [sz, sy], [sx, sz], [sx, sz], [sx, sy], [sx, sy],
  ];
  for (let f = 0; f < 6; f++) {
    const [fw, fh] = dims[f];
    for (let v = 0; v < 4; v++) {
      const i = f * 4 + v;
      gu.setXY(i, gu.getX(i) * fw * uvScale, gu.getY(i) * fh * uvScale);
    }
  }
}

function addBox(parts, sx, sy, sz, px, py, pz, rx = 0, ry = 0, rz = 0, uvScale = 0.22) {
  const g = new THREE.BoxGeometry(sx, sy, sz);
  scaleBoxUVs(g, sx, sy, sz, uvScale);
  if (rx) g.rotateX(rx);
  if (ry) g.rotateY(ry);
  if (rz) g.rotateZ(rz);
  g.translate(px, py, pz);
  parts.push(g);
}

/** Add a beam spanning exactly from world/local point A to point B with cross-section (w × d). */
const _vA = new THREE.Vector3();
const _vB = new THREE.Vector3();
const _vDir = new THREE.Vector3();
const _vUp = new THREE.Vector3(0, 1, 0);
const _qTmp = new THREE.Quaternion();
const _mTmp = new THREE.Matrix4();

function addBeamBetween(parts, ax, ay, az, bx, by, bz, w, d = w, uvScale = 0.22) {
  _vA.set(ax, ay, az);
  _vB.set(bx, by, bz);
  _vDir.subVectors(_vB, _vA);
  const len = _vDir.length();
  if (len < 1e-4) return;
  _vDir.divideScalar(len);
  const g = new THREE.BoxGeometry(w, len, d);
  scaleBoxUVs(g, w, len, d, uvScale);
  if (Math.abs(_vDir.y) > 0.999) {
    if (_vDir.y < 0) g.rotateX(Math.PI);
  } else {
    _qTmp.setFromUnitVectors(_vUp, _vDir);
    _mTmp.makeRotationFromQuaternion(_qTmp);
    g.applyMatrix4(_mTmp);
  }
  g.translate((ax + bx) * 0.5, (ay + by) * 0.5, (az + bz) * 0.5);
  parts.push(g);
}

function addPlacedGeo(parts, geo, px, py, pz, rx = 0, ry = 0, rz = 0) {
  if (rx) geo.rotateX(rx);
  if (ry) geo.rotateY(ry);
  if (rz) geo.rotateZ(rz);
  geo.translate(px, py, pz);
  parts.push(geo);
}

function addTaperedPrism(parts, bw, bd, tw, td, h, px, py, pz, ry = 0, uvScale = 0.16) {
  const g = new THREE.BoxGeometry(1, 1, 1);
  const gp = g.attributes.position;
  for (let i = 0; i < gp.count; i++) {
    const x = gp.getX(i), y = gp.getY(i), z = gp.getZ(i);
    const top = y > 0;
    gp.setXYZ(i, x * (top ? tw : bw), y * h, z * (top ? td : bd));
  }
  scaleBoxUVs(g, (bw + tw) * 0.5, h, (bd + td) * 0.5, uvScale);
  g.computeVertexNormals();
  if (ry) g.rotateY(ry);
  g.translate(px, py, pz);
  parts.push(g);
}

// =====================================================================
// 5. PROCEDURAL HERO COMPONENT BUILDERS
// =====================================================================

/**
 * Build sculpted 3D terraced basalt cavern walls + jagged fractured volcanic basalt
 * spoil crag & noise-feathered talus scree skirt for ONE asymmetric pit, returning
 * a BufferGeometry with `aCavern` attribute:
 *   aCavern.x = depth01 (0 at rim/berm .. 1 at chasm floor)
 *   aCavern.y = bermMask (1.0 outer mud apron -> 0.52 jagged crag crest -> 0.18 pit brink -> 0.0 cliff wall)
 *   aCavern.z = creviceAO (0 in deep recessed strata/fracture crevices .. 1 on angular crag ridges)
 *   aCavern.w = pitSeed
 */
function buildSinglePitCliffGeo(pit) {
  const segs = 128;
  // 22 profile rings: ragged mud-feathered outer talus apron -> jagged fractured basalt spoil crag ->
  // sharp overhanging quarry lip -> 3 jagged stratified cliff terraces -> deep floor skirt.
  const D = pit.depth;
  const bermH = 2.4 + (pit.r / 44.0) * 2.1; // +3.4m..+4.5m rugged volcanic basalt spoil crags

  // Ring spec: { u, y, berm, tongueR, cragR, cragY, strata, depth01, kind }
  const rings = [
    // Ragged mud-feathered outer talus scree apron (tapers organically into dark wet Isengard mud!)
    { u: 1.82,  y: -0.26,          berm: 1.00, tongueR: 0.15, cragR: 0.024, cragY: 0.04, strata: 0.30, depth01: 0.00, kind: 'toe' },
    { u: 1.66,  y: 0.14,           berm: 0.94, tongueR: 0.15, cragR: 0.024, cragY: 0.52, strata: 0.42, depth01: 0.00, kind: 'talus' },
    { u: 1.52,  y: bermH * 0.26,   berm: 0.84, tongueR: 0.14, cragR: 0.024, cragY: 1.05, strata: 0.56, depth01: 0.00, kind: 'talus' },
    { u: 1.40,  y: bermH * 0.54,   berm: 0.72, tongueR: 0.12, cragR: 0.024, cragY: 1.40, strata: 0.68, depth01: 0.00, kind: 'crag' },
    { u: 1.30,  y: bermH * 0.80,   berm: 0.62, tongueR: 0.10, cragR: 0.022, cragY: 1.68, strata: 0.82, depth01: 0.00, kind: 'crag' },
    { u: 1.20,  y: bermH * 1.00,   berm: 0.52, tongueR: 0.08, cragR: 0.022, cragY: 1.85, strata: 0.96, depth01: 0.00, kind: 'crag' },
    { u: 1.12,  y: bermH * 0.80,   berm: 0.42, tongueR: 0.05, cragR: 0.020, cragY: 1.45, strata: 0.86, depth01: 0.01, kind: 'crag' },
    { u: 1.06,  y: bermH * 0.46,   berm: 0.30, tongueR: 0.02, cragR: 0.016, cragY: 0.92, strata: 0.74, depth01: 0.03, kind: 'brink' },
    // Sharp jagged basalt chasm lip straddling the u=0.992 ground cutout with zero terrain gap!
    { u: 1.022, y: 0.92,           berm: 0.18, tongueR: 0.00, cragR: 0.010, cragY: 0.46, strata: 0.66, depth01: 0.05, kind: 'lipOuter' },
    { u: 0.964, y: -0.92,          berm: 0.04, tongueR: 0.00, cragR: 0.010, cragY: 0.44, strata: 0.46, depth01: 0.08, kind: 'lipInner' },
    // Upper sheer basalt cliff (with slight undercut overhang)
    { u: 0.995, y: -D * 0.14,      berm: 0.00, tongueR: 0.00, cragR: 0.075, cragY: 0.85, strata: 0.30, depth01: 0.16, kind: 'cliff' },
    { u: 0.940, y: -D * 0.24,      berm: 0.00, tongueR: 0.00, cragR: 0.085, cragY: 0.95, strata: 0.55, depth01: 0.25, kind: 'cliff' },
    // TERRACE 1: uneven jagged quarry shelf (~-8..-10m)
    { u: 0.805, y: -D * 0.27,      berm: 0.00, tongueR: 0.00, cragR: 0.085, cragY: 1.00, strata: 0.92, depth01: 0.30, kind: 'cliff' },
    { u: 0.780, y: -D * 0.36,      berm: 0.00, tongueR: 0.00, cragR: 0.095, cragY: 1.00, strata: 0.38, depth01: 0.39, kind: 'cliff' },
    // Middle sheer stratified cliff face
    { u: 0.810, y: -D * 0.47,      berm: 0.00, tongueR: 0.00, cragR: 0.095, cragY: 1.10, strata: 0.26, depth01: 0.50, kind: 'cliff' },
    { u: 0.760, y: -D * 0.55,      berm: 0.00, tongueR: 0.00, cragR: 0.095, cragY: 0.95, strata: 0.62, depth01: 0.58, kind: 'cliff' },
    // TERRACE 2: deep fractured basalt cliff bench (~-18..-22m, beside tunnel portals!)
    { u: 0.635, y: -D * 0.59,      berm: 0.00, tongueR: 0.00, cragR: 0.095, cragY: 1.05, strata: 0.88, depth01: 0.63, kind: 'cliff' },
    { u: 0.605, y: -D * 0.69,      berm: 0.00, tongueR: 0.00, cragR: 0.095, cragY: 1.10, strata: 0.36, depth01: 0.72, kind: 'cliff' },
    // TERRACE 3: lower rugged smelter wall plunging to abyssal forge floor
    { u: 0.625, y: -D * 0.80,      berm: 0.00, tongueR: 0.00, cragR: 0.085, cragY: 1.00, strata: 0.28, depth01: 0.83, kind: 'cliff' },
    { u: 0.530, y: -D * 0.86,      berm: 0.00, tongueR: 0.00, cragR: 0.085, cragY: 0.90, strata: 0.74, depth01: 0.89, kind: 'cliff' },
    { u: 0.485, y: -D * 0.97,      berm: 0.00, tongueR: 0.00, cragR: 0.075, cragY: 0.70, strata: 0.34, depth01: 0.98, kind: 'cliff' },
    { u: 0.440, y: -D * 1.07,      berm: 0.00, tongueR: 0.00, cragR: 0.045, cragY: 0.20, strata: 0.20, depth01: 1.00, kind: 'cliff' },
  ];

  const rCount = rings.length;
  const cols = segs + 1;
  const vCount = rCount * cols;
  const pos = new Float32Array(vCount * 3);
  const uvs = new Float32Array(vCount * 2);
  const cav = new Float32Array(vCount * 4);

  const seed = pit.seed;
  // Precompute per-column arc length at u=1.0 for clean physical-meter UVs
  const arcU = new Float32Array(cols);
  let prevP = pitParamToWorldJS(pit, 0, 1.0);
  for (let c = 1; c <= segs; c++) {
    const th = (c / segs) * Math.PI * 2;
    const curP = pitParamToWorldJS(pit, th, 1.0);
    arcU[c] = arcU[c - 1] + Math.hypot(curP.wx - prevP.wx, curP.wz - prevP.wz);
    prevP = curP;
  }

  // Track cumulative vertical/radial profile distance for V UV coordinate
  let vAccum = 0;
  for (let r = 0; r < rCount; r++) {
    const rk = rings[r];
    if (r > 0) {
      const dr = (rings[r].u - rings[r - 1].u) * pit.r;
      const dy = rings[r].y - rings[r - 1].y;
      vAccum += Math.hypot(dr, dy);
    }
    for (let c = 0; c <= segs; c++) {
      const idx = r * cols + c;
      const cWrap = c % segs;
      const th = (cWrap / segs) * Math.PI * 2;
      const cx = Math.cos(th), cz = Math.sin(th);

      // Coherent angular rock-buttress & talus-tongue lobes (seamless at cWrap=0, zero ring fold-over!)
      const nTongueA = fbm2(cx * 2.6 + seed * 1.7, cz * 2.6 - seed * 1.1);
      const nTongueB = ridged2(cx * 5.2 - seed * 0.9, cz * 5.2 + seed * 2.1) * 2.0 - 1.0;
      const uTongue = rk.tongueR * (nTongueA * 0.58 + nTongueB * 0.42);

      // Multi-scale angular crag & fracture noise along ring profile
      const nMacro = fbm2(cx * 2.8 + seed + r * 0.25, cz * 2.8 - seed * 0.7 + r * 0.21);
      const nFine = noise2(cx * 8.4 - r * 0.95 + seed * 1.9, cz * 8.4 + r * 0.82);
      const nShelf = Math.sin(th * 3.0 + seed * 1.3 + r * 0.45) * 0.55 + Math.cos(th * 5.0 - seed * 2.1) * 0.45;

      // Uneven fractured spoil outcrop height (tall craggy rock spires alternating with low quarry passes!)
      const outcropRaw = ridged2(cx * 2.1 + seed * 2.3, cz * 2.1 - seed * 1.4) * 0.58
        + (0.5 + 0.5 * fbm2(cx * 3.6 - seed * 1.8, cz * 3.6 + seed * 0.9)) * 0.42;
      const bermOutcrop = 0.36 + 0.86 * outcropRaw;

      const uJitter = uTongue + rk.cragR * (nMacro * 0.62 + nFine * 0.38);
      let uFinal = Math.max(0.28, rk.u + uJitter);
      if (rk.kind === 'lipOuter') uFinal = Math.max(1.006, uFinal);
      if (rk.kind === 'lipInner') uFinal = Math.min(0.980, uFinal);

      const pt = pitParamToWorldJS(pit, th, uFinal);

      // World-space multi-frequency angular basalt crags & faceted talus scree (consistent physical meter scale!)
      const cragRidge = ridged2(pt.wx * 0.078 + seed * 1.1, pt.wz * 0.078 - seed * 0.7);
      const screeBlock = ridged2(pt.wx * 0.21 - seed * 1.7, pt.wz * 0.21 + seed * 2.3);
      const screeChip = ridged2(pt.wx * 0.42 + seed * 2.9, pt.wz * 0.42 - seed * 1.9);
      // Stepped basalt fracture quantization creates chiseled angular rock ledges instead of smooth clay!
      const facetedCrag = (Math.floor(cragRidge * 4.0) / 4.0) * 0.42 + cragRidge * 0.58;
      const angularDisp = (facetedCrag - 0.38) * 1.05 + (screeBlock - 0.44) * 0.68 + (screeChip - 0.45) * 0.30;

      let yFinal = rk.y;
      let crevice = rk.strata;
      if (rk.kind === 'toe') {
        yFinal = -0.26;
        crevice = clampNum(0.32 + screeBlock * 0.30, 0.15, 0.75);
      } else if (rk.kind === 'talus') {
        // Parts of outer talus dip naturally under y=0 while jagged rock tongues poke out of the mud!
        yFinal = rk.y * bermOutcrop + rk.cragY * angularDisp;
        crevice = clampNum(rk.strata * 0.45 + facetedCrag * 0.36 + screeBlock * 0.24, 0.08, 1.0);
      } else if (rk.kind === 'crag' || rk.kind === 'brink') {
        yFinal = Math.max(0.32, rk.y * bermOutcrop + rk.cragY * angularDisp);
        crevice = clampNum(rk.strata * 0.38 + facetedCrag * 0.42 + screeBlock * 0.26, 0.06, 1.0);
      } else if (rk.kind === 'lipOuter') {
        yFinal = Math.max(0.45, rk.y + rk.cragY * angularDisp);
        crevice = clampNum(rk.strata * 0.45 + facetedCrag * 0.35 + screeBlock * 0.22, 0.08, 1.0);
      } else if (rk.kind === 'lipInner') {
        yFinal = Math.min(-0.45, rk.y + rk.cragY * (angularDisp - 0.15));
        crevice = clampNum(rk.strata * 0.50 + screeBlock * 0.32, 0.08, 1.0);
      } else {
        // Uneven dipping quarry strata & tilted excavation benches inside chasm walls
        const dip = Math.sin(th * 2.0 + seed) * 1.45 * (1.0 - Math.abs(rk.depth01 - 0.5) * 1.6);
        yFinal = rk.y + dip + rk.cragY * (nMacro * 0.50 + nShelf * 0.28 + (facetedCrag - 0.45) * 0.55);
        crevice = clampNum(rk.strata + nFine * 0.22 + (screeBlock - 0.45) * 0.24, 0.06, 1.0);
      }

      pos[idx * 3 + 0] = pt.wx;
      pos[idx * 3 + 1] = yFinal;
      pos[idx * 3 + 2] = pt.wz;

      uvs[idx * 2 + 0] = arcU[c] * 0.068;
      uvs[idx * 2 + 1] = vAccum * 0.074;

      cav[idx * 4 + 0] = rk.depth01;
      cav[idx * 4 + 1] = rk.berm;
      cav[idx * 4 + 2] = crevice;
      cav[idx * 4 + 3] = seed;
    }
  }

  const indices = [];
  for (let r = 0; r < rCount - 1; r++) {
    for (let c = 0; c < segs; c++) {
      const a = r * cols + c;
      const b = (r + 1) * cols + c;
      const cc = (r + 1) * cols + (c + 1);
      const d = r * cols + (c + 1);
      // Winding (a, b, d) & (b, cc, d): T_ring x T_theta -> UPWARD on berm, INWARD on cliffs!
      indices.push(a, b, d, b, cc, d);
    }
  }

  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.BufferAttribute(pos, 3));
  geo.setAttribute('uv', new THREE.BufferAttribute(uvs, 2));
  geo.setAttribute('aCavern', new THREE.BufferAttribute(cav, 4));
  geo.setIndex(indices);
  geo.computeVertexNormals();
  return geo;
}

/**
 * Build undulating deep cavern forge floor mesh matching the asymmetric pit silhouette.
 */
function buildSinglePitFloorGeo(pit) {
  const segs = 40;
  const rings = 4;
  const floorY = -pit.depth + 1.4;
  const pos = [];
  const uvs = [];
  const indices = [];

  // Center vertex
  const cen = pitParamToWorldJS(pit, 0, 0.0);
  pos.push(cen.wx, floorY + 0.35, cen.wz);
  uvs.push(0.5, 0.5);

  for (let r = 1; r <= rings; r++) {
    const u = (r / rings) * 0.68; // extends safely past lower cliff wall skirt (u≈0.44..0.52)
    for (let c = 0; c < segs; c++) {
      const th = (c / segs) * Math.PI * 2;
      const pt = pitParamToWorldJS(pit, th, u);
      const bump = fbm2(pt.wx * 0.08 + pit.seed, pt.wz * 0.08 - pit.seed) * 1.15;
      pos.push(pt.wx, floorY + bump, pt.wz);
      uvs.push(0.5 + Math.cos(th) * u * 0.5, 0.5 + Math.sin(th) * u * 0.5);
    }
  }

  // Center fan (CCW viewed from +Y so normal faces +Y upward!)
  for (let c = 0; c < segs; c++) {
    const cNext = (c + 1) % segs;
    indices.push(0, 1 + cNext, 1 + c);
  }
  // Concentric rings
  for (let r = 1; r < rings; r++) {
    const baseA = 1 + (r - 1) * segs;
    const baseB = 1 + r * segs;
    for (let c = 0; c < segs; c++) {
      const cNext = (c + 1) % segs;
      const a0 = baseA + c, a1 = baseA + cNext;
      const b0 = baseB + c, b1 = baseB + cNext;
      indices.push(a0, a1, b1, a0, b1, b0);
    }
  }

  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  geo.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
  geo.setIndex(indices);
  geo.computeVertexNormals();
  return geo;
}

/**
 * Build carved recessed lateral cave-tunnel portals in the lower cliff faces,
 * plus recessed roaring blast-furnace fire panels & iron portcullis grates!
 */
function appendPitTunnelPortals(pit, tunnelRockParts, furnaceFireParts, ironParts, floorParts, glowPositions) {
  const angles = pit.portalAngles || [0.7, 2.5, 4.4];
  angles.forEach((th, idx) => {
    // Alternate between Terrace 2 deep portals and mid-lower portals
    const isLower = (idx % 2 === 0);
    const uWall = isLower ? 0.56 : 0.72;
    const baseY = isLower ? (-pit.depth + 2.2) : (-pit.depth * 0.56);
    const pt = pitParamToWorldJS(pit, th, uWall);
    const ptIn = pitParamToWorldJS(pit, th, uWall * 0.65);

    // Direction facing INWARD toward pit center (+Z in portal local frame)
    let fwdX = ptIn.wx - pt.wx;
    let fwdZ = ptIn.wz - pt.wz;
    const fLen = Math.hypot(fwdX, fwdZ) || 1.0;
    fwdX /= fLen; fwdZ /= fLen;
    const yaw = Math.atan2(fwdX, fwdZ);

    const wHalf = 4.0 + (idx % 3) * 0.9; // 8..11.6m wide menacing cave mouth!
    const hSpring = 4.6 + (idx % 2) * 1.2;
    const archRise = 3.8 + (idx % 2) * 0.8;
    const tunnelLen = 11.5;

    const localRock = [];
    const localFire = [];
    const localIron = [];
    const localFloor = [];

    // Left & right jagged battered rock jamb buttress piers
    for (const sgn of [-1, 1]) {
      addTaperedPrism(localRock, 3.4, tunnelLen, 2.5, tunnelLen * 0.92, hSpring + 1.8, sgn * (wHalf + 1.5), (hSpring - 0.6) * 0.5, -tunnelLen * 0.38);
      // Heavy protruding front rock pilaster framing the cave opening
      addTaperedPrism(localRock, 2.4, 3.0, 1.8, 2.2, hSpring + 2.8, sgn * (wHalf + 1.2), (hSpring + 0.5) * 0.5, 1.2);
    }

    // 9-segment rough-hewn vaulted basalt cave arch + recessed dark gallery ceiling
    const segs = 9;
    for (let s = 0; s < segs; s++) {
      const a0 = (s / segs) * Math.PI;
      const a1 = ((s + 1) / segs) * Math.PI;
      const x0 = -Math.cos(a0) * wHalf, y0 = hSpring + Math.sin(a0) * archRise;
      const x1 = -Math.cos(a1) * wHalf, y1 = hSpring + Math.sin(a1) * archRise;
      const dx = x1 - x0, dy = y1 - y0;
      const segW = Math.hypot(dx, dy) + 0.45;
      const segAng = Math.atan2(dy, dx);
      const nx = -dy / Math.hypot(dx, dy), ny = dx / Math.hypot(dx, dy);
      const thick = 2.6 + (s % 2) * 0.45;
      addBox(localRock, segW, thick, tunnelLen, (x0 + x1) * 0.5 + nx * (thick * 0.5), (y0 + y1) * 0.5 + ny * (thick * 0.5), -tunnelLen * 0.38, 0, 0, segAng, 0.14);
      // Jagged overhanging brow stone keystone ring
      addBox(localRock, segW * 0.92, thick * 1.15, 2.4, (x0 + x1) * 0.5 + nx * (thick * 0.58), (y0 + y1) * 0.5 + ny * (thick * 0.58), 1.4, 0, 0, segAng, 0.14);
    }

    // Deep dark recessed tunnel back-wall
    addBox(localRock, wHalf * 2.4, hSpring + archRise + 2.0, 2.2, 0, (hSpring + archRise) * 0.5, -tunnelLen * 0.88, 0, 0, 0, 0.14);

    // Molten slag river tongue spilling out of the cave tunnel onto the chasm terrace!
    addBox(localFloor, wHalf * 1.85, 0.55, tunnelLen + 4.5, 0, -0.15, -tunnelLen * 0.22, 0, 0, 0, 0.12);

    // Roaring subterranean blast-furnace fire backdrop deep inside the tunnel mouth!
    const firePlane = new THREE.PlaneGeometry(wHalf * 1.92, hSpring + archRise * 0.82);
    firePlane.translate(0, (hSpring + archRise * 0.82) * 0.5, -4.4);
    localFire.push(firePlane);

    // Forged blackened iron blast-furnace portcullis grate bars silhouetted in front of the fire!
    for (let bx = -wHalf + 0.9; bx <= wHalf - 0.85; bx += 1.25) {
      const frac = clampNum(Math.abs(bx) / wHalf, 0, 0.98);
      const barH = hSpring + Math.sqrt(Math.max(0.04, 1.0 - frac * frac)) * archRise;
      addBox(localIron, 0.24, barH, 0.24, bx, barH * 0.5, -2.5, 0, 0, 0, 0.3);
    }
    for (const cy of [1.6, 3.6, 5.6]) {
      if (cy < hSpring + archRise * 0.65) {
        addBox(localIron, wHalf * 1.96, 0.28, 0.30, 0, cy, -2.5, 0, 0, 0, 0.3);
      }
    }

    // Transform all portal parts into world space
    const placeInto = (src, dst) => {
      for (const g of src) {
        g.rotateY(yaw);
        g.translate(pt.wx, baseY, pt.wz);
        dst.push(g);
      }
    };
    placeInto(localRock, tunnelRockParts);
    placeInto(localFire, furnaceFireParts);
    placeInto(localIron, ironParts);
    placeInto(localFloor, floorParts);

    // Register a furnace light-pool haze sprite right at the tunnel mouth!
    glowPositions.push([
      pt.wx + fwdX * 3.0,
      baseY + hSpring * 0.68,
      pt.wz + fwdZ * 3.0,
      wHalf * 3.6,
      pit.seed + idx * 1.7,
    ]);
  });
}

/**
 * Reusable Hero 3-Story Cross-Braced Charred Timber Scaffolding Tower
 * (Matches ents_008.jpg & ents_020.jpg: 4 rough battered corner logs projecting
 * above the top deck, 3 slatted plank platforms, full diagonal X-bracing,
 * perimeter guardrails, and climbing wooden access ladders!)
 */
function buildScaffoldingTowerGeo() {
  const parts = [];
  const totalH = 18.6;
  const tiers = [5.2, 10.6, 15.8];
  const halfAtY = (y) => 2.55 - (y / totalH) * 0.72;

  // 4 battered corner heavy timber posts projecting 2.8m above the top deck AND plunging -6.5m deep into rock/berm!
  for (const sx of [-1, 1]) {
    for (const sz of [-1, 1]) {
      const bx = sx * halfAtY(0), bz = sz * halfAtY(0);
      const fx = sx * (halfAtY(0) + 0.35), fz = sz * (halfAtY(0) + 0.35);
      const tx = sx * halfAtY(totalH), tz = sz * halfAtY(totalH);
      addBeamBetween(parts, fx, -6.5, fz, tx, totalH + (sx === sz ? 0.6 : -0.2), tz, 0.44, 0.44);
      // Lower buried foundation X-brace struts ensuring zero floating corners on sloped berms
      addBeamBetween(parts, fx, -4.2, fz, -bx, 0.2, bz, 0.24, 0.24);
    }
  }

  // 3 stories: horizontal collar beams, slatted plank deck, perimeter handrails, diagonal X-bracing!
  let prevY = 0.2;
  for (let t = 0; t < tiers.length; t++) {
    const ty = tiers[t];
    const h = halfAtY(ty);
    const hPrev = halfAtY(prevY);

    // 4 perimeter horizontal tie beams
    addBox(parts, h * 2.28, 0.34, 0.34, 0, ty,  h);
    addBox(parts, h * 2.28, 0.34, 0.34, 0, ty, -h);
    addBox(parts, 0.34, 0.34, h * 2.28,  h, ty, 0);
    addBox(parts, 0.34, 0.34, h * 2.28, -h, ty, 0);

    // Slatted rough wooden deck planks (leave corner hatch opening for ladder!)
    const plankCount = 7;
    for (let p = 0; p < plankCount; p++) {
      const f = -0.88 + (p / (plankCount - 1)) * 1.76;
      const pLen = (t < 2 && p >= 5) ? h * 1.25 : h * 2.12;
      const xOff = (t < 2 && p >= 5) ? -h * 0.42 : 0;
      addBox(parts, pLen, 0.16, 0.42, xOff, ty + 0.24, f * h);
    }

    // Crude waist-high timber railing on all 4 sides
    const ry = ty + 1.35;
    const hr = halfAtY(ry);
    addBox(parts, hr * 2.10, 0.18, 0.18, 0, ry,  hr);
    addBox(parts, hr * 2.10, 0.18, 0.18, 0, ry, -hr);
    addBox(parts, 0.18, 0.18, hr * 2.10,  hr, ry, 0);
    addBox(parts, 0.18, 0.18, hr * 2.10, -hr, ry, 0);
    // Mid-rail stanchions
    for (const sgn of [-1, 1]) {
      addBox(parts, 0.18, 1.4, 0.18, 0, ty + 0.72, sgn * hr);
      addBox(parts, 0.18, 1.4, 0.18, sgn * hr, ty + 0.72, 0);
    }

    // Full diagonal X-bracing struts on all 4 faces of this tier!
    for (const sgn of [-1, 1]) {
      addBeamBetween(parts, -hPrev, prevY, sgn * hPrev,  h, ty, sgn * h, 0.24, 0.24);
      addBeamBetween(parts,  hPrev, prevY, sgn * hPrev, -h, ty, sgn * h, 0.24, 0.24);
      addBeamBetween(parts, sgn * hPrev, prevY, -hPrev, sgn * h, ty,  h, 0.24, 0.24);
      addBeamBetween(parts, sgn * hPrev, prevY,  hPrev, sgn * h, ty, -h, 0.24, 0.24);
    }

    // Inclined wooden access ladder climbing between tiers
    const ladX = (t % 2 === 0) ? (h * 0.52) : (-h * 0.52);
    for (const rSgn of [-1, 1]) {
      addBeamBetween(parts, ladX + rSgn * 0.36, prevY - 0.2, hPrev * 0.72, ladX + rSgn * 0.36, ty + 0.6, h * 0.36, 0.13, 0.13);
    }
    const rungs = 6;
    for (let r = 0; r < rungs; r++) {
      const f = (r + 0.5) / rungs;
      const ly = prevY + (ty - prevY) * f;
      const lz = hPrev * 0.72 + (h * 0.36 - hPrev * 0.72) * f;
      addBox(parts, 0.78, 0.10, 0.10, ladX, ly, lz);
    }

    prevY = ty;
  }

  // Top cantilevered hoist cross-beam & diagonal jib arm (iconic ents_008 top rig!)
  const topH = halfAtY(tiers[2]);
  addBeamBetween(parts, -topH, tiers[2] + 1.8, 0, topH + 2.8, tiers[2] + 3.4, 0, 0.30, 0.30);
  addBeamBetween(parts, topH, tiers[2], 0, topH + 2.2, tiers[2] + 3.1, 0, 0.24, 0.24);

  return mergeGeos(parts);
}

/**
 * Reusable Hero Angled A-Frame Jib Pulley Derrick Crane
 * (Matches ents_023.jpg & ents_020.jpg: heavy X-braced timber gantry deck,
 * twin rear counterweight crib & backstays, long twin-spar cantilevered A-frame
 * jib boom jutting +14m out over the chasm mouth, pulley headblock!)
 * Local +Z points straight OUT over the fiery chasm!
 */
function buildDerrickCraneGeo() {
  const parts = [];

  // 1. Heavy timber gantry frame base plunging deeply (-6.5m) into rim rock so zero legs ever float!
  for (const sx of [-1, 1]) {
    for (const sz of [-1, 1]) {
      addBeamBetween(parts, sx * 2.95, -6.5, sz * 3.15, sx * 2.2, 6.8, sz * 2.4, 0.48, 0.48);
    }
    // Side X-braces + lower foundation sill tie-beam connecting gantry solidly to rear counterweight pier
    addBeamBetween(parts, sx * 2.6, 0.4, -2.7, sx * 2.2, 6.4,  2.3, 0.28, 0.28);
    addBeamBetween(parts, sx * 2.6, 0.4,  2.7, sx * 2.2, 6.4, -2.3, 0.28, 0.28);
    addBeamBetween(parts, sx * 2.65, -0.4, 2.75, sx * 2.15, -0.4, -6.2, 0.42, 0.42);
    addBeamBetween(parts, sx * 2.80, -3.2, 2.95, sx * 2.15, -3.2, -6.2, 0.36, 0.36);
  }
  // Front & rear X-braces
  for (const sz of [-1, 1]) {
    addBeamBetween(parts, -2.6, 0.4, sz * 2.7,  2.2, 6.4, sz * 2.3, 0.28, 0.28);
    addBeamBetween(parts,  2.6, 0.4, sz * 2.7, -2.2, 6.4, sz * 2.3, 0.28, 0.28);
  }
  // Operator gantry plank deck at y = 6.8m + side rails
  for (let p = -3; p <= 3; p++) {
    addBox(parts, 5.2, 0.24, 0.66, 0, 6.9, p * 0.80);
  }
  addBox(parts, 5.4, 0.40, 0.40, 0, 6.55,  2.45);
  addBox(parts, 5.4, 0.40, 0.40, 0, 6.55, -2.45);

  // 2. Grounded heavy rear stone-ballast timber counterweight crib pier (z = -6.2m, seated -5.5m deep into berm!)
  addBox(parts, 4.6, 7.6, 3.2, 0, -1.55, -6.2);
  for (const sx of [-1, 1]) {
    for (const szOff of [-1.45, 1.45]) {
      addBox(parts, 0.44, 8.8, 0.44, sx * 2.25, -2.1, -6.2 + szOff);
    }
    addBeamBetween(parts, sx * 2.0, 1.4, -6.0, sx * 2.2, 6.6, -2.3, 0.36, 0.36);
  }

  // 3. Tall A-frame mast king-posts rising from gantry deck (y = 6.8..15.2m)
  for (const sx of [-1, 1]) {
    addBeamBetween(parts, sx * 2.1, 6.8, 0.8, sx * 0.9, 15.2, 0.2, 0.44, 0.44);
    // Heavy rear backstays anchoring mast crown down to counterweight crib!
    addBeamBetween(parts, sx * 0.9, 14.9, 0.2, sx * 1.9, 1.8, -6.2, 0.36, 0.36);
  }
  addBox(parts, 3.2, 0.46, 0.48, 0, 15.0, 0.2);

  // 4. Massive cantilevered twin-spar A-frame jib boom jutting far out (+Z) over the abyss!
  //    Tip sits cleanly at local (0, 19.4, 13.8) so hanging iron chain attaches with 0.000m accuracy!
  for (const sx of [-1, 1]) {
    addBeamBetween(parts, sx * 2.0, 6.9, 2.2, sx * 0.55, 19.4, 13.8, 0.46, 0.46);
    // Upper tension tie-beams from A-frame mast crown out to jib boom tip!
    addBeamBetween(parts, sx * 0.85, 15.0, 0.2, sx * 0.55, 19.4, 13.8, 0.30, 0.30);
    // Underside diagonal compression struts from front base up to mid-boom
    addBeamBetween(parts, sx * 2.4, 2.2, 2.7, sx * 1.25, 13.2, 8.0, 0.34, 0.34);
  }
  // Cross-spreaders lashed along the angled jib boom
  for (const f of [0.28, 0.56, 0.82, 1.0]) {
    const by = 6.9 + (19.4 - 6.9) * f;
    const bz = 2.2 + (13.8 - 2.2) * f;
    const span = (2.0 + (0.55 - 2.0) * f) * 2.35;
    addBox(parts, span, 0.36, 0.38, 0, by, bz, 0.80, 0, 0);
  }
  // Timber pulley headblock cheeks at tip (0, 19.0, 13.8)
  addBox(parts, 1.45, 1.15, 1.25, 0, 18.85, 13.8);

  return mergeGeos(parts);
}

/**
 * Reusable Giant Spoked Subterranean Wooden Waterwheel / Forge Winch Wheel
 * (Matches ents_020.jpg & ents_021.jpg: radius 4.2m, double heavy timber rims,
 * 16 angled paddle-bucket boards, 8 crossed diametric spokes, axle drum!
 * Spins smoothly around local Z axis in update(t)!)
 */
function buildWaterwheelGeo() {
  const parts = [];
  const R = 4.2;
  const halfW = 0.78;
  const segs = 16;
  const segLen = (2 * Math.PI * R) / segs + 0.16;

  for (let i = 0; i < segs; i++) {
    const a = (i / segs) * Math.PI * 2;
    const ca = Math.cos(a), sa = Math.sin(a);
    // Twin heavy outer timber wheel rims + inner brace rings
    for (const sgn of [-1, 1]) {
      addBox(parts, 0.44, segLen, 0.32, ca * R, sa * R, sgn * halfW, 0, 0, a);
      addBox(parts, 0.28, segLen * 0.56, 0.24, ca * (R * 0.56), sa * (R * 0.56), sgn * (halfW * 0.88), 0, 0, a);
    }
    // Angled wooden waterwheel paddle-bucket trough bridging twin rims!
    addBox(parts, 0.76, 0.18, halfW * 2.15, ca * (R + 0.10), sa * (R + 0.10), 0, 0, 0, a + 0.42);
  }

  // 8 heavy crossed diametric timber spokes (16 radial arms!)
  for (let k = 0; k < 4; k++) {
    const a = (k / 4) * Math.PI;
    for (const sgn of [-1, 1]) {
      addBox(parts, 0.30, R * 1.98, 0.24, 0, 0, sgn * (halfW * 0.78), 0, 0, a);
    }
  }

  // Heavy central timber axle drum
  const axle = new THREE.CylinderGeometry(0.72, 0.72, halfW * 3.1, 10);
  axle.rotateX(Math.PI * 0.5);
  parts.push(axle);

  return mergeGeos(parts);
}

/**
 * Reusable Jagged Fractured Basalt & Charcoal Slag Spoil Crag Heap
 */
function buildSpoilHeapGeo() {
  const geo = new THREE.ConeGeometry(14.5, 9.2, 28, 10);
  const gp = geo.attributes.position;
  for (let i = 0; i < gp.count; i++) {
    const vx = gp.getX(i), vy = gp.getY(i), vz = gp.getZ(i);
    const h01 = clampNum((vy + 4.6) / 9.2, 0.0, 1.0);
    const ang = Math.atan2(vz, vx);
    const cragA = ridged2(vx * 0.16 + 1.7, vz * 0.16 - 2.3);
    const cragB = ridged2(vx * 0.38 - 3.1, vz * 0.38 + 4.2);
    const faceted = (Math.floor(cragA * 3.5) / 3.5) * 0.45 + cragA * 0.55;
    const lobe = 1.0
      + 0.28 * Math.sin(ang * 3.0 + 0.7)
      + 0.16 * Math.cos(ang * 2.0 - 1.1)
      + 0.24 * (faceted - 0.45)
      + 0.14 * (cragB - 0.45);
    // Flare the base skirt smoothly outward into a ragged talus apron
    const toeFlare = 1.0 + Math.pow(1.0 - h01, 2.2) * 0.28;
    const crownSlump = h01 > 0.70 ? (1.0 - (h01 - 0.70) * 0.95) : 1.0;
    const ridgeY = ((faceted - 0.42) * 1.95 + (cragB - 0.45) * 0.85) * Math.sin(h01 * Math.PI);
    const baseY = h01 < 0.04 ? -0.35 : ((vy + 4.2) * crownSlump + ridgeY);
    gp.setXYZ(i, vx * lobe * toeFlare, baseY, vz * lobe * toeFlare);
  }
  geo.computeVertexNormals();
  return geo;
}

/**
 * Reusable Domed Brick/Mud Smelter Beehive Kiln (media_1797274863741_07f0983a.jpg & ents_020.jpg!)
 */
function buildBeehiveKilnGeo() {
  const parts = [];
  const dome = new THREE.SphereGeometry(7.8, 16, 10, 0, Math.PI * 2, 0, Math.PI * 0.58);
  dome.scale(1.0, 1.08, 1.0);
  dome.translate(0, 0.8, 0);
  parts.push(dome);
  const plinth = new THREE.CylinderGeometry(8.0, 9.0, 2.6, 16);
  plinth.translate(0, 0.8, 0);
  parts.push(plinth);
  const flue = new THREE.CylinderGeometry(1.9, 2.7, 2.8, 10);
  flue.translate(0, 8.9, 0);
  parts.push(flue);
  // Projecting front stoking vestibule (+Z local)
  addTaperedPrism(parts, 4.0, 3.8, 3.2, 3.2, 4.6, 0, 2.0, 7.6);
  // Buttress ribs around dome
  for (let b = 0; b < 5; b++) {
    const a = ((b + 1) / 6) * Math.PI * 2;
    addTaperedPrism(parts, 1.5, 2.2, 0.9, 1.2, 5.2, Math.sin(a) * 7.8, 2.4, Math.cos(a) * 7.8, a);
  }
  return mergeGeos(parts);
}

/**
 * Append custom-fitted per-pit catwalk bridges spanning narrow fissure necks,
 * cantilevered rim lookout gangways (ents_007.jpg), cliff-wall terraced walkways
 * & descending ladders (ents_021.jpg), and subterranean wooden forge bellows frames!
 */
function appendPitCatwalksAndTimberwork(pit, timberParts, ironParts, wheelPlacements, rand) {
  // 1. Spanning Wooden Plank Catwalk Bridges across the fissure throat!
  for (const brOff of (pit.bridgeAngles || [0.0])) {
    // Pick two opposite rim anchors spanning across the narrower axis (local Z at ex = brOff)
    const ex = clampNum(brOff, -0.55, 0.55);
    const thA = Math.atan2(0.95, ex);
    const thB = Math.atan2(-0.95, ex);
    const pA = pitParamToWorldJS(pit, thA, 1.12);
    const pB = pitParamToWorldJS(pit, thB, 1.12);
    const spanLen = Math.hypot(pB.wx - pA.wx, pB.wz - pA.wz);
    if (spanLen < 16 || spanLen > 92) continue;

    const midX = (pA.wx + pB.wx) * 0.5;
    const midZ = (pA.wz + pB.wz) * 0.5;
    const yaw = Math.atan2(pB.wx - pA.wx, pB.wz - pA.wz);
    const deckY = 1.65;

    const local = [];
    // Twin heavy timber stringer girders spanning full fissure width
    for (const sgn of [-1, 1]) {
      addBox(local, 0.48, 0.68, spanLen + 4.0, sgn * 1.45, deckY - 0.35, 0);
      // Handrail top & mid rails
      addBox(local, 0.18, 0.20, spanLen + 2.0, sgn * 1.68, deckY + 1.25, 0);
      addBox(local, 0.14, 0.16, spanLen + 2.0, sgn * 1.68, deckY + 0.65, 0);
      // Vertical railing stanchions
      const posts = Math.max(4, Math.floor(spanLen / 4.2));
      for (let i = 0; i <= posts; i++) {
        const pz = -spanLen * 0.5 + (i / posts) * spanLen;
        addBox(local, 0.22, 1.55, 0.22, sgn * 1.68, deckY + 0.55, pz);
      }
      // Steep diagonal timber trestle legs wedging solidly into the -12m cliff walls!
      const legZ = spanLen * 0.34;
      addBeamBetween(local, sgn * 1.45, deckY - 0.4, -legZ + 5.5, sgn * 1.9, -11.5, -legZ - 4.0, 0.48, 0.48);
      addBeamBetween(local, sgn * 1.45, deckY - 0.4,  legZ - 5.5, sgn * 1.9, -11.5,  legZ + 4.0, 0.48, 0.48);
      // Grounded vertical abutment crib posts seating BOTH bridge approaches deeply into rim rock!
      for (const endSgn of [-1, 1]) {
        const endZ = endSgn * (spanLen * 0.5 + 1.1);
        addBox(local, 0.44, 8.2, 0.44, sgn * 1.45, deckY - 4.1, endZ);
      }
      // Mid-span timber king-post truss struts for long spans
      if (spanLen > 42) {
        addBeamBetween(local, sgn * 1.5, deckY - 0.4, 0, sgn * 2.1, -14.5, -6.5, 0.42, 0.42);
        addBeamBetween(local, sgn * 1.5, deckY - 0.4, 0, sgn * 2.1, -14.5,  6.5, 0.42, 0.42);
      }
    }
    // Individual rough slatted wooden deck planks
    const plankStep = 1.15;
    const pNum = Math.floor((spanLen + 2.5) / plankStep);
    for (let i = 0; i <= pNum; i++) {
      const pz = -(spanLen + 2.5) * 0.5 + i * plankStep;
      const jitter = (i % 3 - 1) * 0.08;
      addBox(local, 3.45 + jitter, 0.18, 0.72, jitter * 0.5, deckY + 0.08, pz);
    }

    for (const g of local) {
      g.rotateY(yaw);
      g.translate(midX, 0, midZ);
      timberParts.push(g);
    }
  }

  // 2. Cantilevered Rim Lookout Gangways / Ramparts jutting over the chasm lip (ents_007.jpg!)
  const gangwayCount = 3;
  for (let gIdx = 0; gIdx < gangwayCount; gIdx++) {
    const th = pit.seed * 0.7 + (gIdx / gangwayCount) * Math.PI * 2 + 0.4;
    const pRim = pitParamToWorldJS(pit, th, 1.04);
    const pIn = pitParamToWorldJS(pit, th, 0.65);
    const yaw = Math.atan2(pIn.wx - pRim.wx, pIn.wz - pRim.wz);
    const gLen = 8.5 + rand() * 3.5;

    const local = [];
    const rearExt = 3.8;
    const totalLen = gLen + rearExt;
    const zMid = (gLen * 0.85 - rearExt) * 0.5;
    for (const sgn of [-1, 1]) {
      addBox(local, 0.36, 0.42, totalLen, sgn * 1.35, 1.45, zMid);
      addBox(local, 0.18, 0.18, totalLen, sgn * 1.50, 2.75, zMid);
      // Grounded vertical rim-anchor stilts plunging deeply (-6.5m) into the rim berm rock!
      for (const anchorZ of [-rearExt + 0.5, -0.6, 1.4]) {
        addBox(local, 0.38, 8.4, 0.38, sgn * 1.35, -2.6, anchorZ);
      }
      // Heavy underside knee-brace struts wedged solidly into the rocky cliff below
      addBeamBetween(local, sgn * 1.35, 1.3, gLen * 0.72, sgn * 1.45, -7.2, -1.6, 0.38, 0.38);
      addBeamBetween(local, sgn * 1.35, 1.3, gLen * 0.38, sgn * 1.45, -5.8, -2.2, 0.32, 0.32);
      for (const pz of [-rearExt + 0.5, -0.5, gLen * 0.35, gLen * 0.80]) {
        addBox(local, 0.22, 1.65, 0.22, sgn * 1.50, 2.15, pz);
      }
    }
    // End rail & slatted deck planks extending back onto the rim berm
    addBox(local, 3.1, 0.18, 0.18, 0, 2.75, gLen * 0.85);
    for (let pz = -rearExt + 0.3; pz <= gLen * 0.84; pz += 0.85) {
      addBox(local, 3.15, 0.16, 0.56, 0, 1.72, pz);
    }
    // Descending mine ladder hanging down the cliff face from the gangway tip!
    for (const sgn of [-1, 1]) {
      addBeamBetween(local, sgn * 0.45, 1.8, gLen * 0.76, sgn * 0.45, -13.5, gLen * 0.42, 0.16, 0.16);
    }
    for (let r = 0; r < 12; r++) {
      const f = r / 11;
      addBox(local, 1.0, 0.11, 0.11, 0, 1.2 - f * 14.2, gLen * (0.74 - f * 0.32));
    }

    for (const g of local) {
      g.rotateY(yaw);
      g.translate(pRim.wx, 0, pRim.wz);
      timberParts.push(g);
    }
  }

  // 3. Subterranean Terraced Cliff-Wall Shoring Walkways, Bellows Frames & Underground Waterwheels (ents_021.jpg!)
  const terraceWalks = [
    { u: 0.82, y: -pit.depth * 0.27 + 0.5, segCount: 10 },
    { u: 0.65, y: -pit.depth * 0.59 + 0.5, segCount: 8 },
  ];
  for (const tw of terraceWalks) {
    const startTh = pit.seed * 0.45;
    for (let s = 0; s < tw.segCount; s++) {
      const a0 = startTh + (s / tw.segCount) * Math.PI * 1.45;
      const a1 = startTh + ((s + 1) / tw.segCount) * Math.PI * 1.45;
      const p0 = pitParamToWorldJS(pit, a0, tw.u);
      const p1 = pitParamToWorldJS(pit, a1, tw.u);
      const p0Wall = pitParamToWorldJS(pit, a0, tw.u + 0.11);
      // Heavy shoring walkway girder + guardrail along cliff terrace
      addBeamBetween(timberParts, p0.wx, tw.y, p0.wz, p1.wx, tw.y, p1.wz, 2.2, 0.36);
      addBeamBetween(timberParts, p0.wx, tw.y + 1.35, p0.wz, p1.wx, tw.y + 1.35, p1.wz, 0.22, 0.22);
      // Deep vertical cliff-shoring timber posts + rock-wall knee struts anchoring walkway firmly into terrace shelf
      addBox(timberParts, 0.38, 9.2, 0.38, p0.wx, tw.y - 3.9, p0.wz);
      addBeamBetween(timberParts, p0.wx, tw.y - 0.1, p0.wz, p0Wall.wx, tw.y - 4.4, p0Wall.wz, 0.32, 0.32);
      if (s === tw.segCount - 1) {
        const p1Wall = pitParamToWorldJS(pit, a1, tw.u + 0.11);
        addBox(timberParts, 0.38, 9.2, 0.38, p1.wx, tw.y - 3.9, p1.wz);
        addBeamBetween(timberParts, p1.wx, tw.y - 0.1, p1.wz, p1Wall.wx, tw.y - 4.4, p1Wall.wz, 0.32, 0.32);
      }
    }
  }

  // Subterranean Waterwheel & Forge Bellows Timber Frame mounted deep inside each pit wall (ents_021.jpg!)
  const wTh = (pit.portalAngles?.[0] ?? 0.8) + 0.48;
  const wp = pitParamToWorldJS(pit, wTh, 0.68);
  const wpIn = pitParamToWorldJS(pit, wTh, 0.35);
  const wYaw = Math.atan2(wpIn.wx - wp.wx, wpIn.wz - wp.wz);
  const wy = -pit.depth * 0.46;

  // Heavy A-frame timber wheel cradle & grounded forge bellows frame bolted deeply into subterranean cliff wall
  const cradle = [];
  for (const sgn of [-1, 1]) {
    addBeamBetween(cradle, sgn * 1.6, -9.2, -2.6, sgn * 1.6, 1.2, 0.2, 0.42, 0.42);
    addBeamBetween(cradle, sgn * 1.6, -9.2,  3.2, sgn * 1.6, 1.2, 0.2, 0.42, 0.42);
    addBox(cradle, 0.38, 0.38, 6.2, sgn * 1.6, -1.8, 0.4);
  }
  // Wooden forge bellows frame beside the waterwheel, supported on 4 grounded crib stilts down into cliff rock
  addBox(cradle, 3.8, 2.0, 2.6, 4.4, -2.6, -0.5, 0.22, 0, 0);
  addBox(cradle, 4.2, 0.32, 3.0, 4.4, -1.4, -0.5, 0.34, 0, 0);
  for (const bx of [2.8, 6.0]) {
    for (const bz of [-1.6, 0.6]) {
      addBox(cradle, 0.36, 7.2, 0.36, bx, -6.2, bz);
    }
  }
  for (const g of cradle) {
    g.rotateY(wYaw);
    g.translate(wp.wx, wy, wp.wz);
    timberParts.push(g);
  }
  // Iron axle shaft + bellows nozzle
  const ironAx = new THREE.CylinderGeometry(0.28, 0.28, 4.2, 8);
  ironAx.rotateZ(Math.PI * 0.5);
  ironAx.rotateY(wYaw);
  ironAx.translate(wp.wx, wy + 0.5, wp.wz);
  ironParts.push(ironAx);

  // Register animated subterranean waterwheel!
  wheelPlacements.push({
    x: wp.wx, y: wy + 0.5, z: wp.wz,
    yaw: wYaw + Math.PI * 0.5,
    scale: 1.05 + rand() * 0.35,
    speed: (rand() > 0.5 ? 1 : -1) * (0.24 + rand() * 0.26),
    phase: rand() * Math.PI * 2,
  });
}

/**
 * Append hanging iron hoist chain + suspended iron slag crucible OR barred ore cage
 * directly beneath a derrick crane's jib tip!
 */
function appendCraneChainAndCrucible(ironParts, tipX, tipY, tipZ, pitDepth, isCage, rand) {
  const dropLen = 16.0 + rand() * (pitDepth * 0.58);
  const botY = tipY - dropLen;

  // Heavy forged iron hoist chain (alternating orthogonal link bars down the full drop!)
  const linkStep = 1.05;
  const links = Math.max(8, Math.floor(dropLen / linkStep));
  for (let i = 0; i < links; i++) {
    const ly = tipY - (i + 0.5) * linkStep;
    const alt = (i % 2 === 0);
    addBox(ironParts, alt ? 0.34 : 0.14, linkStep * 0.92, alt ? 0.14 : 0.34, tipX, ly, tipZ, 0, 0, 0, 0.4);
  }
  // Iron pulley sheave wheel inside jib headblock
  const sheave = new THREE.CylinderGeometry(0.62, 0.62, 0.30, 10);
  sheave.rotateZ(Math.PI * 0.5);
  sheave.translate(tipX, tipY - 0.4, tipZ);
  ironParts.push(sheave);

  if (isCage) {
    // Suspended barred iron slag/ore hoist cage!
    const cw = 2.4, ch = 2.8;
    addBox(ironParts, cw, 0.24, cw, tipX, botY - ch, tipZ, 0, 0, 0, 0.35);
    addBox(ironParts, cw, 0.24, cw, tipX, botY, tipZ, 0, 0, 0, 0.35);
    for (const sx of [-1, 1]) {
      for (const sz of [-1, 1]) {
        addBox(ironParts, 0.18, ch, 0.18, tipX + sx * (cw * 0.46), botY - ch * 0.5, tipZ + sz * (cw * 0.46), 0, 0, 0, 0.35);
        addBeamBetween(ironParts, tipX, botY + 1.2, tipZ, tipX + sx * (cw * 0.44), botY, tipZ + sz * (cw * 0.44), 0.12, 0.12);
      }
      addBox(ironParts, 0.14, ch, 0.14, tipX + sx * (cw * 0.46), botY - ch * 0.5, tipZ, 0, 0, 0, 0.35);
      addBox(ironParts, 0.14, ch, 0.14, tipX, botY - ch * 0.5, tipZ + sx * (cw * 0.46), 0, 0, 0, 0.35);
    }
  } else {
    // Suspended heavy riveted octagonal iron molten-slag crucible cauldron + bail yoke!
    const pot = new THREE.CylinderGeometry(1.55, 1.05, 2.3, 8);
    pot.translate(tipX, botY - 1.7, tipZ);
    ironParts.push(pot);
    const lip = new THREE.CylinderGeometry(1.75, 1.65, 0.34, 8);
    lip.translate(tipX, botY - 0.55, tipZ);
    ironParts.push(lip);
    // Lifting bail yoke
    addBeamBetween(ironParts, tipX, botY + 0.8, tipZ, tipX - 1.55, botY - 0.6, tipZ, 0.16, 0.16);
    addBeamBetween(ironParts, tipX, botY + 0.8, tipZ, tipX + 1.55, botY - 0.6, tipZ, 0.16, 0.16);
  }
}

/**
 * Append rim iron ore carts / wheeled slag troughs on short timber-and-iron tram rails!
 */
function appendIronOreCart(ironParts, timberParts, wx, wy, wz, yaw) {
  const localI = [];
  const localT = [];
  // Short grounded timber sleeper & ballast crib + iron rail track (9m, embedded -0.9m underground!)
  addBox(localT, 2.35, 0.96, 9.2, 0, -0.44, 0);
  for (let z = -4.2; z <= 4.2; z += 1.05) {
    addBox(localT, 2.1, 0.16, 0.24, 0, 0.08, z);
  }
  for (const sgn of [-1, 1]) {
    addBox(localI, 0.12, 0.14, 9.0, sgn * 0.72, 0.20, 0, 0, 0, 0, 0.4);
  }
  // Heavy riveted trapezoidal iron ore cart hopper
  addTaperedPrism(localI, 1.35, 2.15, 1.85, 2.75, 1.35, 0, 1.35, 0, 0, 0.35);
  // 4 forged iron flanged wheels
  for (const sx of [-1, 1]) {
    for (const sz of [-1, 1]) {
      const wh = new THREE.CylinderGeometry(0.42, 0.42, 0.18, 10);
      wh.rotateZ(Math.PI * 0.5);
      wh.translate(sx * 0.78, 0.56, sz * 0.85);
      localI.push(wh);
    }
  }
  for (const g of localI) { g.rotateY(yaw); g.translate(wx, wy, wz); ironParts.push(g); }
  for (const g of localT) { g.rotateY(yaw); g.translate(wx, wy, wz); timberParts.push(g); }
}

/**
 * Append shattered felled tree stumps (splintered Fangorn/Isengard clearings)
 * and stacked timber log piles awaiting the furnaces around outer pit rims!
 */
function appendStumpAndLogStack(woodParts, wx, wy, wz, yaw, isStack, sc) {
  const local = [];
  if (isStack) {
    // Stacked felled timber log pyramid (3-2-1 rows of rough logs!)
    const logLen = 5.4 * sc;
    const logR = 0.34 * sc;
    const rows = [
      { y: logR, xs: [-2.1, -0.7, 0.7, 2.1] },
      { y: logR * 2.7, xs: [-1.4, 0.0, 1.4] },
      { y: logR * 4.4, xs: [-0.7, 0.7] },
    ];
    for (const row of rows) {
      for (const xf of row.xs) {
        const cyl = new THREE.CylinderGeometry(logR * 0.92, logR * 1.06, logLen, 7);
        cyl.rotateX(Math.PI * 0.5);
        cyl.translate(xf * logR * 1.55, row.y, 0);
        local.push(cyl);
      }
    }
    // Timber retaining stakes flanking the stack
    for (const sx of [-1, 1]) {
      for (const sz of [-1, 1]) {
        addBox(local, 0.22 * sc, 2.1 * sc, 0.22 * sc, sx * (logR * 4.2), 0.9 * sc, sz * (logLen * 0.32));
      }
    }
  } else {
    // Shattered felled tree stump with buttress roots & jagged splintered crown!
    const h = (1.6 + sc * 0.85);
    const trunk = new THREE.CylinderGeometry(0.55 * sc, 0.95 * sc, h, 8);
    trunk.translate(0, h * 0.45, 0);
    local.push(trunk);
    // 5 flaring surface roots
    for (let r = 0; r < 5; r++) {
      const a = (r / 5) * Math.PI * 2 + 0.3;
      addBeamBetween(local, Math.cos(a) * 0.4 * sc, h * 0.35, Math.sin(a) * 0.4 * sc, Math.cos(a) * 1.85 * sc, -0.15, Math.sin(a) * 1.85 * sc, 0.34 * sc, 0.30 * sc);
    }
    // 3 jagged splinter shards sticking up from broken trunk crown
    for (let s = 0; s < 3; s++) {
      const a = (s / 3) * Math.PI * 2 + 0.7;
      const cone = new THREE.ConeGeometry(0.24 * sc, 0.95 * sc, 4);
      cone.rotateZ(0.18 * (s - 1));
      cone.translate(Math.cos(a) * 0.32 * sc, h * 0.96, Math.sin(a) * 0.32 * sc);
      local.push(cone);
    }
  }
  for (const g of local) {
    g.rotateY(yaw);
    g.translate(wx, wy, wz);
    woodParts.push(g);
  }
}

// =====================================================================
// Shared by the floor, pit materials, embers and steam emitters.
export function createFurnaceCooling() {
  const floodReach = uniform(-1);
  const floodSurface = uniform(0.24);
  function setFlood(progress, level = 0.24) {
    floodReach.value = floodReachAt(progress);
    floodSurface.value = progress > 0 ? Math.max(0.24, level) : 0.24;
  }
  const heatAt = xz => varying(smoothstep(0, 81,
    floodReach.sub(length(xz.sub(vec2(outletX, outletZ))))).oneMinus());
  return { setFlood, heatAt, floodReach, floodSurface };
}

// 6. MAIN EXPORT: buildIsengardCaverns(...) — 15 LEAN DRAW CALLS TOTAL!
// =====================================================================
export function buildIsengardCaverns({
  cooling = createFurnaceCooling(),
  clock = null,
  cloudShadowAt = null,
  ENV_U = null,
  rockAlb = null,
  rockNrm = null,
  timberAlb = null,
  timberNrm = null,
  smokeTex = null,
} = {}) {
  const group = new THREE.Group();
  group.name = 'IsengardCavernsComplex';

  const localClock = clock || uniform(0.0);
  const ownsClock = !clock;
  const nightF = resolveNightFactor(ENV_U);
  const cShad = (typeof cloudShadowAt === 'function')
    ? cloudShadowAt(positionWorld.xz, localClock)
    : float(1.0);

  const { setFlood, heatAt, floodReach, floodSurface } = cooling;
  const forgeHeat = heatAt(positionWorld.xz);

  // Deterministic PRNG for 100% reproducible cinema layout
  let prng = 419273;
  const rand = () => ((prng = (prng * 16807) % 2147483647) / 2147483647);

  // ===================================================================
  // A. SHARED WORLD-SPACE TRIPLANAR PBR HELPERS & TSL MATERIALS
  //    Zero UV stretching on -38m vertical basalt shafts, timber trusses,
  //    spoil cones, beehive kilns, and forged ironwork (0 extra draw calls!)
  // ===================================================================
  const ensureRepeatTex = (tex) => {
    if (!tex) return null;
    if (tex.wrapS !== THREE.RepeatWrapping) tex.wrapS = THREE.RepeatWrapping;
    if (tex.wrapT !== THREE.RepeatWrapping) tex.wrapT = THREE.RepeatWrapping;
    return tex;
  };
  const rAlb = ensureRepeatTex(rockAlb);
  const rNrm = ensureRepeatTex(rockNrm);
  const tAlb = ensureRepeatTex(timberAlb);
  const tNrm = ensureRepeatTex(timberNrm);

  const triplanarWeights = (nrmNode, sharpness = 4.0) => {
    const w = pow(abs(nrmNode).add(float(0.0001)), float(sharpness));
    return w.div(w.x.add(w.y).add(w.z));
  };

  /** True 3-axis triplanar albedo projection (X=zy, Y=xz, Z=xy) — zero stretching on any face angle! */
  const sampleTriplanarAlbedo = (tex, posNode, nrmNode, scaleU, scaleV = scaleU, sharpness = 4.0) => {
    const w = triplanarWeights(nrmNode, sharpness);
    const sU = float(scaleU);
    const sV = float(scaleV);
    const cX = texture(tex, vec2(posNode.z.mul(sU), posNode.y.mul(sV))).rgb;
    const cY = texture(tex, vec2(posNode.x.mul(sU), posNode.z.mul(sU))).rgb;
    const cZ = texture(tex, vec2(posNode.x.mul(sU), posNode.y.mul(sV))).rgb;
    return cX.mul(w.x).add(cY.mul(w.y)).add(cZ.mul(w.z));
  };

  /** Whiteout 3-axis triplanar normal perturbation (exact identity for flat normal (0.5,0.5,1), zero sign(0) seams!). */
  const sampleTriplanarNormal = (nrmTex, posNode, nrmNode, scaleU, scaleV = scaleU, strength = 1.0, sharpness = 4.0) => {
    const n = normalize(nrmNode);
    const w = triplanarWeights(n, sharpness);
    const sU = float(scaleU);
    const sV = float(scaleV);
    const str = float(strength);

    const unpack = (raw) => {
      const t = raw.mul(float(2.0)).sub(float(1.0));
      return vec3(t.x.mul(str), t.y.mul(str), t.z);
    };
    const tX = unpack(texture(nrmTex, vec2(posNode.z.mul(sU), posNode.y.mul(sV))).rgb);
    const tY = unpack(texture(nrmTex, vec2(posNode.x.mul(sU), posNode.z.mul(sU))).rgb);
    const tZ = unpack(texture(nrmTex, vec2(posNode.x.mul(sU), posNode.y.mul(sV))).rgb);

    const wNX = vec3(abs(tX.z).mul(n.x), tX.y.add(n.y), tX.x.add(n.z));
    const wNY = vec3(tY.x.add(n.x), abs(tY.z).mul(n.y), tY.y.add(n.z));
    const wNZ = vec3(tZ.x.add(n.x), tZ.y.add(n.y), abs(tZ.z).mul(n.z));
    return normalize(wNX.mul(w.x).add(wNY.mul(w.y)).add(wNZ.mul(w.z)));
  };

  const applyTriplanarWorldNormal = (mat, nrmTex, scaleU, scaleV, strength, isDoubleSide = false, sharpness = 4.0) => {
    if (!nrmTex) return;
    const geomN = isDoubleSide ? normalWorldGeometry.mul(faceDirection) : normalWorldGeometry;
    const worldN = sampleTriplanarNormal(nrmTex, positionWorld, geomN, scaleU, scaleV, strength, sharpness);
    mat.normalNode = transformNormalByViewMatrix(worldN, cameraViewMatrix);
  };

  const applyTriplanarLocalNormal = (mat, nrmTex, scaleU, scaleV, strength, sharpness = 4.0) => {
    if (!nrmTex) return;
    const localN = sampleTriplanarNormal(nrmTex, positionLocal, normalLocal, scaleU, scaleV, strength, sharpness);
    mat.normalNode = transformNormalToView(localN);
  };

  /** Fast rotated-ellipse radial proximity [0..1] to the 9 fiery cavern pits (1 inside/rim .. 0 outer flanks). */
  const computePitProximity = (xzNode) => {
    let prox = float(0.0);
    for (const pit of CAVERN_PITS) {
      const c = Math.cos(pit.rot), s = Math.sin(pit.rot);
      const dx = xzNode.x.sub(float(pit.x));
      const dz = xzNode.y.sub(float(pit.z));
      const lx = dx.mul(float(c)).add(dz.mul(float(s)));
      const lz = dx.mul(float(-s)).add(dz.mul(float(c)));
      const ex = lx.div(float(pit.rx));
      const ez = lz.div(float(pit.rz));
      const eDist = sqrt(ex.mul(ex).add(ez.mul(ez)).add(float(1e-5)));
      prox = max(prox, smoothstep(float(1.88), float(0.95), eDist));
    }
    return prox;
  };
  const pitProx = computePitProximity(positionWorld.xz);

  // 1. Wet Soot-Blackened Volcanic Basalt Chasm Cliffs & Jagged Crushed-Charcoal Spoil Berms Material
  //    - Dual-scale 3-axis world-space triplanar rockAlb + rockNrm (crisp basalt strata + fine gravel grit!)
  //    - Rich dark wet volcanic basalt & crushed charcoal slag (~3x darker than pale clay, ZERO chalky wash!)
  //    - Smooth noise-feathered outer-skirt color, roughness & normal blend seamlessly into dark wet Isengard mud!
  //    - Warm fiery orange-red furnace ember bounce raking across the jagged pit brink & lower chasm walls!
  const cliffMat = new THREE.MeshStandardNodeMaterial({
    side: THREE.DoubleSide,
    roughness: 0.88,
    metalness: 0.04,
  });
  const cavAttr = attribute('aCavern', 'vec4');
  const depth01 = cavAttr.x;
  const bermMask = cavAttr.y;
  const creviceAO = cavAttr.z;
  const pitSeed = cavAttr.w;

  const rockMacro = mx_noise_float(positionWorld.mul(float(0.052))).mul(float(0.5)).add(float(0.5));
  const strataPrimary = sin(positionWorld.y.mul(float(1.28)).add(rockMacro.mul(float(4.2)))).mul(float(0.5)).add(float(0.5));
  const strataFine = sin(positionWorld.y.mul(float(3.85)).sub(rockMacro.mul(float(2.6)))).mul(float(0.5)).add(float(0.5));
  const strataBand = strataPrimary.mul(float(0.68)).add(strataFine.mul(float(0.32)));
  const fineGritA = mx_noise_float(positionWorld.mul(float(0.55))).mul(float(0.22)).add(float(0.89));
  const fineGritB = mx_noise_float(positionWorld.mul(float(1.95)).add(vec3(3.7, -5.1, 2.3))).mul(float(0.16)).add(float(0.92));
  const fineGrit = fineGritA.mul(fineGritB);
  const topShelf = smoothstep(float(0.55), float(0.92), normalWorld.y);

  // Dual-scale triplanar volcanic basalt & crushed charcoal slag (macro strata + crisp fine gravel grain)
  const rockMacroTex = rAlb
    ? sampleTriplanarAlbedo(rAlb, positionWorld, normalWorldGeometry, 0.058, 0.072, 4.0)
    : mix(color(0x1b1e22), color(0x292d31), rockMacro);
  const rockFineTex = rAlb
    ? sampleTriplanarAlbedo(rAlb, positionWorld, normalWorldGeometry, 0.24, 0.26, 4.0)
    : mix(color(0x1b1e22), color(0x262a2e), fineGritA);
  const rockBase = mix(rockMacroTex, rockFineTex, float(0.40))
    .mul(vec3(0.140, 0.142, 0.145))
    .mul(mix(float(0.60), float(1.26), rockMacro));

  // Heavy charred soot-black crust concentrated around the jagged pit brink & crushed slag pockets
  const brinkZone = smoothstep(float(0.62), float(0.08), abs(bermMask.sub(float(0.32))))
    .mul(smoothstep(float(0.24), float(0.0), depth01));
  const scorchCrustN = mx_noise_float(positionWorld.mul(float(0.22))).mul(float(0.5)).add(float(0.5));
  const rimScorchMask = clamp(brinkZone.mul(scorchCrustN.mul(float(0.55)).add(float(0.55))), float(0.0), float(0.92));

  // Wet glossy volcanic soot & rainwater seepage veins streaming down fractured basalt faces & talus gullies
  const veinNoise = mx_noise_float(vec3(
    positionWorld.x.mul(float(0.24)),
    positionWorld.y.mul(float(0.06)),
    positionWorld.z.mul(float(0.24)),
  )).mul(float(0.5)).add(float(0.5));
  const sootVeinMask = smoothstep(float(0.42), float(0.80), veinNoise)
    .mul(mix(float(0.52), float(1.0), smoothstep(float(0.06), float(0.75), depth01)))
    .mul(topShelf.oneMinus().mul(float(0.65)).add(float(0.35)));

  // High-contrast dark basalt strata + deep crevice AO (restrained ridge edge so dark slag never washes pale!)
  const ridgeEdgeGlint = smoothstep(float(0.74), float(0.98), creviceAO).mul(float(0.06));
  const strataMod = mix(float(0.52), float(1.18), strataBand)
    .mul(mix(float(0.30), float(1.06), creviceAO))
    .mul(float(1.0).add(ridgeEdgeGlint));
  const depthDark = mix(float(1.0), float(0.30), smoothstep(float(0.10), float(0.92), depth01));
  const cloudMod = mix(float(1.0), cShad, smoothstep(float(0.28), float(0.02), depth01));

  // Warm orange-red molten forge bounce illuminating chasm cliffs AND raking across the jagged pit brink!
  const underFace = smoothstep(float(0.64), float(-0.35), normalWorld.y);
  const bounceDepth = smoothstep(float(0.04), float(0.92), depth01).pow(float(1.25));
  const brinkBounce = smoothstep(float(0.64), float(0.08), bermMask)
    .mul(smoothstep(float(0.24), float(0.0), depth01))
    .mul(mix(float(0.32), float(0.78), underFace).add(smoothstep(float(0.55), float(0.92), creviceAO).mul(float(0.18))));
  const cliffFlick = sin(localClock.mul(float(4.1)).add(pitSeed.mul(float(2.3))).add(positionWorld.x.mul(float(0.05)))).mul(float(0.16)).add(float(0.84));
  const cliffHeatNoise = mx_noise_float(positionWorld.mul(float(0.14)).add(vec3(0, localClock.mul(float(-0.22)), 0))).mul(float(0.45)).add(float(0.55));
  const forgeBoost = float(1.0).add(nightF.mul(float(1.85)));
  const underGlow = vec3(2.35, 0.52, 0.06)
    .mul(bounceDepth.mul(mix(float(0.52), float(1.40), underFace)).add(brinkBounce.mul(float(0.58))))
    .mul(cliffHeatNoise).mul(cliffFlick).mul(forgeBoost).mul(forgeHeat);

  let basaltCol = rockBase.mul(strataMod).mul(depthDark);
  basaltCol = mix(basaltCol, basaltCol.mul(vec3(0.34, 0.31, 0.30)), rimScorchMask);
  basaltCol = mix(basaltCol, basaltCol.mul(vec3(0.42, 0.44, 0.48)), sootVeinMask.mul(float(0.64)));
  basaltCol = basaltCol.mul(fineGrit);

  // Seamless noise-feathered outer-skirt color & height transition into exact dark wet Isengard mud (matching army.mjs!)
  const mudBroad = mx_noise_float(positionWorld.xz.mul(float(0.011))).mul(float(0.5)).add(float(0.5));
  const mudPatch = mx_noise_float(positionWorld.xz.mul(float(0.028)).add(vec2(9.1, -4.3))).mul(float(0.5)).add(float(0.5));
  const mudTexNear = rAlb ? texture(rAlb, positionWorld.xz.mul(float(0.055))).rgb : vec3(0.14, 0.13, 0.12);
  const mudTexFar = rAlb ? texture(rAlb, positionWorld.xz.mul(float(0.009)).add(vec2(0.37, 0.71))).rgb : vec3(0.14, 0.13, 0.12);
  const mudScorchApprox = mix(float(0.38), float(0.76), smoothstep(float(0.62), float(0.98), bermMask));
  const wetMudCol = mix(mudTexNear, mudTexFar, float(0.42))
    .mul(mix(float(0.68), float(1.22), mudBroad))
    .mul(vec3(0.20, 0.19, 0.175))
    .mul(mix(float(0.64), float(1.22), mudPatch))
    .mul(mudScorchApprox);

  const skirtBreakN = mx_noise_float(positionWorld.xz.mul(float(0.11))).mul(float(0.62))
    .add(mx_noise_float(positionWorld.xz.mul(float(0.34)).add(vec2(6.4, -4.8))).mul(float(0.38)));
  const outerBermZone = smoothstep(float(0.56), float(0.94), bermMask);
  const skirtHeightFade = smoothstep(float(1.65), float(-0.04), positionWorld.y.add(skirtBreakN.mul(float(0.72))));
  const skirtToeLock = outerBermZone.mul(smoothstep(float(0.32), float(-0.02), positionWorld.y));
  const skirtMudBlend = clamp(max(outerBermZone.mul(skirtHeightFade), skirtToeLock), float(0.0), float(1.0));

  const finalCliffSurface = mix(basaltCol, wetMudCol, skirtMudBlend);
  cliffMat.colorNode = finalCliffSurface.mul(cloudMod).add(underGlow.mul(skirtMudBlend.oneMinus()));

  // Dark wet volcanic basalt & crushed charcoal slag roughness:
  // Clamp upward-facing crests & outer spoil berms strictly >= 0.74 so dark slag NEVER mirrors sky like ice!
  const cliffUpMask = smoothstep(float(0.15), float(0.62), normalWorld.y);
  const bermRoughClamp = clamp(max(cliffUpMask, smoothstep(float(0.12), float(0.42), bermMask)), float(0.0), float(1.0));
  const basaltWetGloss = clamp(
    sootVeinMask.mul(float(0.48))
      .add(smoothstep(float(0.28), float(0.92), depth01).mul(creviceAO.oneMinus()).mul(float(0.36))),
    float(0.0),
    float(1.0),
  ).mul(bermRoughClamp.oneMinus());
  const cliffMinRough = mix(float(0.60), float(0.76), bermRoughClamp);
  const basaltRough = clamp(mix(float(0.92), cliffMinRough, basaltWetGloss), cliffMinRough, float(0.94));
  cliffMat.roughnessNode = clamp(mix(basaltRough, float(0.92), skirtMudBlend), float(0.60), float(0.94));

  // Dual-scale strong triplanar basalt + fine gravel normal relief, relaxing cleanly into flat mud normal at outer toe!
  if (rNrm) {
    const geomN = normalWorldGeometry.mul(faceDirection);
    const macroN = sampleTriplanarNormal(rNrm, positionWorld, geomN, 0.058, 0.072, 1.85, 4.0);
    const fineGritN = sampleTriplanarNormal(rNrm, positionWorld, macroN, 0.24, 0.26, 1.10, 4.0);
    const mudFlatN = sampleTriplanarNormal(rNrm, positionWorld, vec3(0.0, 1.0, 0.0), 0.16, 0.16, 0.85, 4.0);
    const normalToeBlend = clamp(outerBermZone.mul(smoothstep(float(0.85), float(0.02), positionWorld.y)), float(0.0), float(0.96));
    const worldN = normalize(mix(fineGritN, mudFlatN, normalToeBlend));
    cliffMat.normalNode = transformNormalByViewMatrix(worldN, cameraViewMatrix);
  }

  // 2. Recessed Subterranean Cave-Tunnel Rock Portals Material (3-axis triplanar basalt + soot veins + furnace spill)
  const tunnelMat = new THREE.MeshStandardNodeMaterial({ roughness: 0.86, metalness: 0.08 });
  const tNoise = mx_noise_float(positionWorld.mul(float(0.18))).mul(float(0.5)).add(float(0.5));
  const tStrata = sin(positionWorld.y.mul(float(1.55)).add(tNoise.mul(float(2.8)))).mul(float(0.18)).add(float(0.88));
  const tSootVein = smoothstep(float(0.44), float(0.84), mx_noise_float(vec3(
    positionWorld.x.mul(float(0.26)),
    positionWorld.y.mul(float(0.06)),
    positionWorld.z.mul(float(0.26)),
  )).mul(float(0.5)).add(float(0.5)));
  const tBase = rAlb
    ? sampleTriplanarAlbedo(rAlb, positionWorld, normalWorldGeometry, 0.075, 0.085, 4.0)
      .mul(vec3(0.30, 0.31, 0.33))
      .mul(tStrata)
    : color(0x111418).mul(tStrata);
  const tFlick = sin(localClock.mul(float(4.8)).add(positionWorld.z.mul(float(0.09)))).mul(float(0.18)).add(float(0.82));
  const tFireSpill = vec3(2.05, 0.46, 0.05)
    .mul(smoothstep(float(-2.0), float(-24.0), positionWorld.y).mul(float(0.55)).add(float(0.28)))
    .mul(tNoise.mul(float(0.5)).add(float(0.5)))
    .mul(tFlick)
    .mul(float(0.85).add(nightF.mul(float(1.65))));
  tunnelMat.colorNode = mix(tBase, tBase.mul(float(0.45)), tSootVein.mul(float(0.65))).add(tFireSpill.mul(forgeHeat));
  tunnelMat.roughnessNode = clamp(mix(float(0.90), float(0.38), tSootVein), float(0.38), float(0.90));
  applyTriplanarWorldNormal(tunnelMat, rNrm, 0.075, 0.085, 1.35, false, 4.0);

  // 3. Animated Subterranean Molten Iron Crucible Rivers & Textured Basalt-Slag Floor Material
  const forgeFloorMat = new THREE.MeshBasicNodeMaterial({ fog: true });
  const flowUV = positionWorld.xz.mul(float(0.075)).add(vec2(localClock.mul(float(0.035)), localClock.mul(float(-0.022))));
  const flowUV2 = positionWorld.xz.mul(float(0.165)).add(vec2(localClock.mul(float(-0.048)), localClock.mul(float(0.031))));
  const river1 = mx_noise_float(flowUV).mul(float(0.5)).add(float(0.5));
  const river2 = mx_noise_float(flowUV2).mul(float(0.5)).add(float(0.5));
  const magmaField = river1.mul(float(0.62)).add(river2.mul(float(0.38)));
  const crustMask = smoothstep(float(0.42), float(0.74), magmaField).mul(forgeHeat);
  const whiteHot = smoothstep(float(0.72), float(0.94), magmaField);
  const floorPulse = sin(localClock.mul(float(3.3)).add(positionWorld.x.mul(float(0.06))).sub(positionWorld.z.mul(float(0.04)))).mul(float(0.18)).add(float(0.82));
  const magmaBoost = float(1.15).add(nightF.mul(float(1.35)));
  const crustCol = rAlb
    ? texture(rAlb, positionWorld.xz.mul(float(0.068))).rgb.mul(vec3(0.14, 0.10, 0.09)).add(vec3(0.022, 0.012, 0.010))
    : vec3(0.04, 0.024, 0.020);
  const moltenRed = vec3(1.65, 0.28, 0.03);
  const moltenGold = vec3(3.10, 1.25, 0.22);
  const moltenCol = mix(crustCol, mix(moltenRed, moltenGold, whiteHot).mul(floorPulse).mul(magmaBoost), crustMask);
  forgeFloorMat.colorNode = moltenCol;

  // 4. Roaring Blast-Furnace Fire Grate Backdrop Material (inside every subterranean cave portal!)
  const furnaceFireMat = new THREE.MeshBasicNodeMaterial({ side: THREE.DoubleSide, fog: true });
  const fScroll = vec2(uv().x.mul(float(4.5)), uv().y.mul(float(3.2)).sub(localClock.mul(float(1.85))));
  const fScroll2 = vec2(uv().x.mul(float(9.2)).add(float(3.7)), uv().y.mul(float(6.4)).sub(localClock.mul(float(2.9))));
  const fNoise = mx_noise_float(fScroll).mul(float(0.62)).add(mx_noise_float(fScroll2).mul(float(0.38))).mul(float(0.5)).add(float(0.5));
  const fShape = smoothstep(float(1.02), float(0.08), uv().y).mul(smoothstep(float(0.52), float(0.10), abs(uv().x.sub(float(0.5)))));
  const fCore = clamp(fShape.mul(fNoise.mul(float(0.95)).add(float(0.45))), float(0.0), float(1.0));
  const fFlick = sin(localClock.mul(float(7.6)).add(positionWorld.x.mul(float(0.2)))).mul(float(0.15)).add(float(0.85));
  const fBoost = float(1.25).add(nightF.mul(float(1.30)));
  const fireColor = mix(
    vec3(0.18, 0.03, 0.01),
    mix(vec3(2.2, 0.45, 0.05), vec3(3.6, 1.85, 0.48), smoothstep(float(0.45), float(0.92), fCore)),
    smoothstep(float(0.12), float(0.65), fCore),
  ).mul(fFlick).mul(fBoost);
  furnaceFireMat.colorNode = fireColor.mul(forgeHeat);

  // 5. Full Triplanar Weathered Soot-Stained Dark Charcoal Mine Timber Material Factory
  //    Used across ALL scaffolding towers, derrick cranes, trestle bridges, shoring beams,
  //    catwalks, ladders, bellows frames, animated waterwheels/winches, stumps & log stacks!
  //    - Desaturated soot-stained dark charcoal wood (ZERO bright red paint!)
  //    - Subtle molten furnace underside bounce confined strictly to emissiveNode deep inside pits (y < 2m)!
  const buildMineTimberMaterial = ({
    localSpace = false,
    tint = [0.76, 0.74, 0.72],
    scaleU = 0.34,
    scaleV = 0.28,
    glowScale = 1.0,
  } = {}) => {
    const mat = new THREE.MeshStandardNodeMaterial({ roughness: 0.90, metalness: 0.04 });
    const samplePos = localSpace ? positionLocal : positionWorld;
    const sampleNrm = localSpace ? normalLocal : normalWorldGeometry;

    const woodVar = mx_noise_float(samplePos.mul(float(0.28))).mul(float(0.22)).add(float(0.89));
    const grainMicro = mx_noise_float(vec3(samplePos.x.mul(float(1.4)), samplePos.y.mul(float(0.35)), samplePos.z.mul(float(1.4)))).mul(float(0.12)).add(float(0.94));
    const rawWood = tAlb
      ? sampleTriplanarAlbedo(tAlb, samplePos, sampleNrm, scaleU, scaleV, 4.0)
      : color(0x282522);
    const woodGrey = dot(rawWood, vec3(0.299, 0.587, 0.114));
    // Weathered soot-stained dark charcoal timber (cool desaturated charred wood — NO bright red!)
    const baseWood = mix(vec3(woodGrey), rawWood, float(0.28))
      .mul(vec3(tint[0], tint[1], tint[2]))
      .mul(float(0.46));

    // Heavy soot-blackening near fiery pits & across weathered rim cranes
    const lowPitY = smoothstep(float(4.5), float(-4.5), positionWorld.y);
    const rimSootZone = pitProx.mul(smoothstep(float(12.0), float(-1.5), positionWorld.y));
    const sootN = mx_noise_float(positionWorld.mul(float(0.31))).mul(float(0.5)).add(float(0.5));
    const sootChar = clamp(
      max(lowPitY, rimSootZone.mul(float(0.85))).mul(sootN.mul(float(0.40)).add(float(0.60))),
      float(0.0),
      float(0.82),
    );
    const charredWood = mix(baseWood.mul(woodVar).mul(grainMicro), baseWood.mul(vec3(0.38, 0.37, 0.36)), sootChar);

    // Matte weathered charcoal-timber roughness (0.78..0.95 — never glossy!)
    const rainFace = smoothstep(float(0.25), float(0.88), normalWorld.y);
    const dampNoise = mx_noise_float(positionWorld.mul(float(0.24)).add(vec3(3.1, 0.0, -2.7))).mul(float(0.5)).add(float(0.5));
    const dampSheen = clamp(
      rainFace.mul(float(0.52)).add(dampNoise.mul(float(0.44))).sub(sootChar.mul(float(0.24))),
      float(0.0),
      float(1.0),
    );
    mat.roughnessNode = clamp(mix(float(0.95), float(0.78), dampSheen), float(0.78), float(0.95));

    // Subtle warm smelter bounce STRICTLY on downward-facing undersides deep inside pits (y < 2.2m)
    // Placed in emissiveNode (never tints above-ground cranes or vertical beams bright red!)
    const tUnder = smoothstep(float(-0.05), float(-0.75), normalWorld.y);
    const tLowProx = smoothstep(float(2.2), float(-16.0), positionWorld.y).mul(pitProx);
    const timberFlick = sin(localClock.mul(float(4.5)).add(positionWorld.x.mul(float(0.07))).add(positionWorld.z.mul(float(0.05)))).mul(float(0.14)).add(float(0.86));
    const tForgeRim = vec3(0.42, 0.13, 0.025)
      .mul(tUnder)
      .mul(tLowProx)
      .mul(timberFlick)
      .mul(float(glowScale))
      .mul(float(0.50).add(nightF.mul(float(1.40))));

    const tCloud = mix(float(1.0), cShad, smoothstep(float(-6.0), float(4.0), positionWorld.y));
    mat.colorNode = charredWood.mul(tCloud);
    mat.emissiveNode = tForgeRim.mul(forgeHeat);

    if (localSpace) {
      applyTriplanarLocalNormal(mat, tNrm, scaleU, scaleV, 1.35, 4.0);
    } else {
      applyTriplanarWorldNormal(mat, tNrm, scaleU, scaleV, 1.35, false, 4.0);
    }
    return mat;
  };

  // 5a. Static Mine Timber (Scaffolding Towers, Derrick Cranes, Trestle Bridges, Shoring, Catwalks, Ladders)
  const timberMat = buildMineTimberMaterial({
    localSpace: false,
    tint: [0.76, 0.74, 0.72],
    scaleU: 0.34,
    scaleV: 0.28,
    glowScale: 1.0,
  });

  // 5b. Spinning Waterwheels & Rim Winch Wheels (local-space triplanar locks grain to rotation — 0 extra draw calls!)
  const wheelMat = buildMineTimberMaterial({
    localSpace: true,
    tint: [0.74, 0.72, 0.70],
    scaleU: 0.36,
    scaleV: 0.30,
    glowScale: 1.0,
  });

  // 6. Oiled Wrought Isengard Ironwork Material
  //    (Hoist Chains, Pulley Sheaves, Crucibles, Cages, Blast-Furnace Grates, Axles, Ore Carts & Tram Rails!)
  const ironMat = new THREE.MeshStandardNodeMaterial({ roughness: 0.62, metalness: 0.62 });
  const iPatina = mx_noise_float(positionWorld.mul(float(0.72))).mul(float(0.5)).add(float(0.5));
  const iMicroPit = mx_noise_float(positionWorld.mul(float(2.35)).add(vec3(5.2, -3.7, 1.9))).mul(float(0.5)).add(float(0.5));
  const iRustMask = smoothstep(float(0.56), float(0.86), iPatina.mul(float(0.65)).add(iMicroPit.mul(float(0.35))));
  const iSootMask = clamp(
    pitProx.mul(smoothstep(float(6.0), float(-6.0), positionWorld.y)).mul(iPatina.mul(float(0.45)).add(float(0.55))),
    float(0.0),
    float(0.85),
  );
  const iRockGrit = rAlb
    ? sampleTriplanarAlbedo(rAlb, positionWorld, normalWorldGeometry, 0.48, 0.48, 4.0).mul(float(0.28)).add(float(0.78))
    : vec3(1.0, 1.0, 1.0);
  const iBaseMetal = mix(color(0x14171c), color(0x23282f), iMicroPit).mul(iRockGrit);
  const iRustCol = mix(iBaseMetal, color(0x241e1a), iRustMask.mul(float(0.28)));
  const iFinalCol = mix(iRustCol, iRustCol.mul(vec3(0.52, 0.51, 0.50)), iSootMask);

  const iUnder = smoothstep(float(-0.05), float(-0.70), normalWorld.y);
  const iFlick = sin(localClock.mul(float(4.7)).add(positionWorld.z.mul(float(0.11)))).mul(float(0.14)).add(float(0.86));
  const iGlow = vec3(0.38, 0.12, 0.02)
    .mul(smoothstep(float(2.0), float(-16.0), positionWorld.y))
    .mul(pitProx)
    .mul(iUnder)
    .mul(iFlick)
    .mul(float(0.45).add(nightF.mul(float(1.25))));
  ironMat.colorNode = iFinalCol.mul(mix(float(1.0), cShad, smoothstep(float(-4.0), float(4.0), positionWorld.y)));
  ironMat.emissiveNode = iGlow.mul(forgeHeat);

  // Oiled wrought iron roughness (0.50..0.76 — dark gunmetal sheen without sky-mirror glare)
  const iRoughFactor = clamp(
    iRustMask.mul(float(0.58)).add(iSootMask.mul(float(0.52))).add(iMicroPit.oneMinus().mul(float(0.24))),
    float(0.0),
    float(1.0),
  );
  ironMat.roughnessNode = clamp(mix(float(0.50), float(0.76), iRoughFactor), float(0.50), float(0.76));
  applyTriplanarWorldNormal(ironMat, rNrm, 0.48, 0.48, 0.55, false, 4.0);

  // 7. Excavated Dark Volcanic Charcoal-Basalt & Crushed Slag Spoil Heap Material
  //    Roughness strictly >= 0.74 (upward crests >= 0.84) so dark slag NEVER mirrors sky like ice!
  const spoilMat = new THREE.MeshStandardNodeMaterial({ roughness: 0.88, metalness: 0.04 });
  const sMacro = mx_noise_float(positionWorld.mul(float(0.062))).mul(float(0.5)).add(float(0.5));
  const sGrit = mx_noise_float(positionWorld.mul(float(0.68))).mul(float(0.22)).add(float(0.89))
    .mul(mx_noise_float(positionWorld.mul(float(2.1))).mul(float(0.14)).add(float(0.93)));
  const sStrata = sin(positionWorld.y.mul(float(1.75)).add(sMacro.mul(float(3.4)))).mul(float(0.22)).add(float(0.84));
  const sTop = smoothstep(float(0.58), float(0.94), normalWorld.y);
  const sSootVein = smoothstep(float(0.44), float(0.82), mx_noise_float(vec3(
    positionWorld.x.mul(float(0.22)),
    positionWorld.y.mul(float(0.08)),
    positionWorld.z.mul(float(0.22)),
  )).mul(float(0.5)).add(float(0.5)));
  const sTexMacro = rAlb
    ? sampleTriplanarAlbedo(rAlb, positionWorld, normalWorldGeometry, 0.068, 0.078, 4.0)
    : mix(color(0x1b1e22), color(0x292d31), sMacro);
  const sTexFine = rAlb
    ? sampleTriplanarAlbedo(rAlb, positionWorld, normalWorldGeometry, 0.26, 0.28, 4.0)
    : mix(color(0x1b1e22), color(0x262a2e), sMacro);
  const sBase = mix(sTexMacro, sTexFine, float(0.42))
    .mul(vec3(0.138, 0.140, 0.144))
    .mul(sStrata)
    .mul(mix(float(0.64), float(1.22), sMacro))
    .mul(sGrit);
  const sScorch = clamp(pitProx.mul(float(0.75)).mul(sMacro.mul(float(0.5)).add(float(0.5))), float(0.0), float(0.78));
  let sCol = mix(sBase, sBase.mul(vec3(0.44, 0.43, 0.42)), max(sScorch, sSootVein.mul(float(0.55))));
  // Noise-feathered mud-skirt transition at base of each spoil heap (zero razor ground seam!)
  const sSkirtNoise = mx_noise_float(positionWorld.xz.mul(float(0.15))).mul(float(0.65))
    .add(mx_noise_float(positionWorld.xz.mul(float(0.42))).mul(float(0.35)));
  const sMudBlend = clamp(smoothstep(float(1.45), float(0.02), positionWorld.y.add(sSkirtNoise.mul(float(0.55)))), float(0.0), float(1.0));
  const sMudCol = (rAlb ? texture(rAlb, positionWorld.xz.mul(float(0.055))).rgb : vec3(0.14, 0.13, 0.12))
    .mul(vec3(0.18, 0.17, 0.155))
    .mul(mix(float(0.65), float(1.15), sMacro));
  sCol = mix(sCol, sMudCol, sMudBlend);
  const sRimBounce = vec3(0.45, 0.13, 0.02)
    .mul(pitProx.pow(float(1.6)))
    .mul(sTop.oneMinus())
    .mul(sMudBlend.oneMinus())
    .mul(float(0.18).add(nightF.mul(float(0.65))));
  spoilMat.colorNode = sCol.mul(cShad);
  spoilMat.emissiveNode = sRimBounce.mul(forgeHeat);
  const sUpClamp = smoothstep(float(0.15), float(0.65), normalWorld.y);
  const sMinRough = mix(float(0.74), float(0.84), sUpClamp);
  const sBaseRough = clamp(mix(float(0.93), sMinRough, sSootVein.mul(float(0.50))), sMinRough, float(0.94));
  spoilMat.roughnessNode = clamp(mix(sBaseRough, float(0.92), sMudBlend), float(0.74), float(0.94));
  if (rNrm) {
    const sMacroN = sampleTriplanarNormal(rNrm, positionWorld, normalWorldGeometry, 0.068, 0.078, 1.75, 4.0);
    const sFineN = sampleTriplanarNormal(rNrm, positionWorld, sMacroN, 0.26, 0.28, 1.05, 4.0);
    const sMudN = sampleTriplanarNormal(rNrm, positionWorld, vec3(0.0, 1.0, 0.0), 0.16, 0.16, 0.85, 4.0);
    spoilMat.normalNode = transformNormalByViewMatrix(normalize(mix(sFineN, sMudN, sMudBlend.mul(float(0.92)))), cameraViewMatrix);
  }

  // 8. Domed Beehive Smelter Kiln Material (3-axis triplanar rockAlb + rockNrm masonry + pulsing fiery arch!)
  const kilnMat = new THREE.MeshStandardNodeMaterial({ roughness: 0.88, metalness: 0.08 });
  const kNoise = mx_noise_float(positionWorld.mul(float(0.16))).mul(float(0.5)).add(float(0.5));
  const kCourse = smoothstep(float(0.08), float(0.28), abs(sin(positionLocal.y.mul(float(2.4)))));
  const kMortar = mix(float(0.68), float(1.06), kCourse);
  const kBase = rAlb
    ? sampleTriplanarAlbedo(rAlb, positionWorld, normalWorldGeometry, 0.095, 0.095, 4.0)
      .mul(vec3(0.42, 0.38, 0.34))
      .mul(kMortar)
      .add(vec3(0.024, 0.018, 0.014))
    : color(0x211c19).mul(kMortar);
  const kMouth = smoothstep(float(3.8), float(0.5), positionLocal.y)
    .mul(smoothstep(float(6.6), float(9.2), positionLocal.z))
    .mul(smoothstep(float(1.65), float(0.25), abs(positionLocal.x)));
  const kFlueGlow = smoothstep(float(8.6), float(10.4), positionLocal.y).mul(float(0.48));
  const kFlueSoot = smoothstep(float(5.8), float(9.6), positionLocal.y).mul(float(0.65));
  const kFlick = sin(localClock.mul(float(5.2)).add(positionWorld.x.mul(float(0.11)))).mul(float(0.16)).add(float(0.84));
  const kFire = vec3(2.20, 0.54, 0.07).mul(kMouth.add(kFlueGlow)).mul(kFlick).mul(float(0.78).add(nightF.mul(float(1.50))));
  kilnMat.colorNode = mix(kBase, kBase.mul(vec3(0.32, 0.30, 0.30)), kFlueSoot).mul(cShad).add(kFire.mul(forgeHeat));
  kilnMat.roughnessNode = clamp(mix(float(0.94), float(0.74), kNoise.mul(float(0.55)).add(kFlueSoot.mul(float(0.45)))), float(0.74), float(0.94));
  applyTriplanarWorldNormal(kilnMat, rNrm, 0.095, 0.095, 1.30, false, 4.0);

  // 9. Splintered Felled Stumps & Stacked Timber Logs Material (3-axis triplanar timberAlb + timberNrm @ 1.35!)
  const woodPileMat = buildMineTimberMaterial({
    localSpace: false,
    tint: [0.84, 0.78, 0.70],
    scaleU: 0.38,
    scaleV: 0.32,
    glowScale: 0.45,
  });

  // ===================================================================
  // B. BUILD ALL 9 ASYMMETRIC CAVERNS & COLLECT INSTANCES / MERGED PARTS
  // ===================================================================
  const cliffGeos = [];
  const floorParts = [];
  const tunnelRockParts = [];
  const furnaceFireParts = [];
  const catwalkTimberParts = [];
  const ironParts = [];
  const woodPileParts = [];

  const towerMatrices = [];
  const craneMatrices = [];
  const spoilMatrices = [];
  const kilnMatrices = [];
  const wheelPlacements = []; // Animated in update(t)!
  const glowPositions = [];   // [x, y, z, scale, seed]

  const mat4 = new THREE.Matrix4();
  const quat = new THREE.Quaternion();
  const vPos = new THREE.Vector3();
  const vSc = new THREE.Vector3();
  const eul = new THREE.Euler();

  for (let k = 0; k < CAVERN_PITS.length; k++) {
    const pit = CAVERN_PITS[k];

    // 1. Sculpted 3D terraced basalt chasm walls + raised outer rocky spoil berm
    cliffGeos.push(buildSinglePitCliffGeo(pit));

    // 2. Undulating subterranean molten iron forge floor
    floorParts.push(buildSinglePitFloorGeo(pit));

    // 3. Recessed lateral cave-tunnel portals + blast-furnace fire grates + iron bars
    appendPitTunnelPortals(pit, tunnelRockParts, furnaceFireParts, ironParts, floorParts, glowPositions);

    // 4. Spanning wooden catwalk bridges, rim gangways, terraced cliff walkways & subterranean waterwheel
    appendPitCatwalksAndTimberwork(pit, catwalkTimberParts, ironParts, wheelPlacements, rand);

    // Register central pit-mouth molten glow haze sprites (2 per pit, offset along the asymmetric rift!)
    for (const exOff of [-0.32, 0.32]) {
      const thM = exOff > 0 ? 0.15 : Math.PI - 0.15;
      const mp = pitParamToWorldJS(pit, thM, 0.38);
      glowPositions.push([mp.wx, -pit.depth * 0.34, mp.wz, pit.r * 1.65, pit.seed + exOff * 5.0]);
    }

    // 5. Tall 3-Story Cross-Braced Timber Scaffolding Towers (3–4 per pit: BOTH on rim berms AND down inside terraces!)
    const rimTowers = pit.r >= 34 ? 3 : 2;
    for (let t = 0; t < rimTowers; t++) {
      const th = pit.seed * 0.9 + (t / rimTowers) * Math.PI * 2 + 0.35 + (rand() - 0.5) * 0.45;
      const pt = pitParamToWorldJS(pit, th, 1.24 + rand() * 0.10);
      if (inSouthernCorridor(pt.wx, pt.wz, 8.0) || Math.hypot(pt.wx, pt.wz) > 532) continue;
      const yaw = Math.atan2(pit.x - pt.wx, pit.z - pt.wz) + (rand() - 0.5) * 0.55;
      const sc = 0.88 + rand() * 0.46; // 16.4m..24.9m tall!
      eul.set(0, yaw, 0); quat.setFromEuler(eul);
      vPos.set(pt.wx, 0.75, pt.wz); vSc.set(sc, sc, sc);
      towerMatrices.push(mat4.clone().compose(vPos, quat, vSc));
    }
    // 1–2 Towers rising straight OUT of the deep chasm terrace ledges (iconic ents_020.jpg silhouette!)
    const pitTowers = pit.r >= 32 ? 2 : 1;
    for (let t = 0; t < pitTowers; t++) {
      const th = pit.seed * 1.4 + t * Math.PI + 1.15 + (rand() - 0.5) * 0.5;
      const pt = pitParamToWorldJS(pit, th, 0.78);
      const yaw = Math.atan2(pit.x - pt.wx, pit.z - pt.wz) + (rand() - 0.5) * 0.6;
      const sc = 1.05 + rand() * 0.35; // 19.5m..26m rising up from -10m terrace past the smoky rim!
      eul.set(0, yaw, 0); quat.setFromEuler(eul);
      vPos.set(pt.wx, -pit.depth * 0.30, pt.wz); vSc.set(sc, sc, sc);
      towerMatrices.push(mat4.clone().compose(vPos, quat, vSc));
    }

    // 6. Angled A-Frame Jib Pulley Derrick Cranes (2–3 per pit) + Hanging Iron Chains + Crucibles/Cages + Rim Winch Wheels!
    const craneCount = pit.r >= 34 ? 3 : 2;
    for (let c = 0; c < craneCount; c++) {
      const th = pit.seed * 1.3 + (c / craneCount) * Math.PI * 2 + 0.92 + (rand() - 0.5) * 0.42;
      const pt = pitParamToWorldJS(pit, th, 1.18 + rand() * 0.08);
      if (inSouthernCorridor(pt.wx, pt.wz, 8.0) || Math.hypot(pt.wx, pt.wz) > 532) continue;
      const ptTarget = pitParamToWorldJS(pit, th, 0.40);
      const yaw = Math.atan2(ptTarget.wx - pt.wx, ptTarget.wz - pt.wz) + (rand() - 0.5) * 0.22;
      const sc = 0.85 + rand() * 0.36;
      const baseY = 0.95;
      eul.set(0, yaw, 0); quat.setFromEuler(eul);
      vPos.set(pt.wx, baseY, pt.wz); vSc.set(sc, sc, sc);
      craneMatrices.push(mat4.clone().compose(vPos, quat, vSc));

      // Compute exact world jib tip (local 0, 19.4, 13.8) -> hang heavy forged iron chain & crucible/cage!
      const sinY = Math.sin(yaw), cosY = Math.cos(yaw);
      const tipX = pt.wx + sinY * (13.8 * sc);
      const tipY = baseY + 19.4 * sc;
      const tipZ = pt.wz + cosY * (13.8 * sc);
      appendCraneChainAndCrucible(ironParts, tipX, tipY, tipZ, pit.depth, (c + k) % 2 === 0, rand);

      // Mount an animated spoked rim hoist wheel right beside half the crane gantries on a grounded A-frame timber trestle!
      if (c < 2) {
        const side = (c % 2 === 0) ? 1 : -1;
        const rightX = cosY, rightZ = -sinY;
        const wxW = pt.wx + rightX * side * (3.1 * sc);
        const wyW = baseY + 5.2 * sc;
        const wzW = pt.wz + rightZ * side * (3.1 * sc);
        // Grounded A-frame stanchion legs plunging -4.5m into berm + horizontal axle beam bolted to gantry!
        const fwdX = sinY, fwdZ = cosY;
        const outerX = pt.wx + rightX * side * (4.1 * sc);
        const outerZ = pt.wz + rightZ * side * (4.1 * sc);
        const innerX = pt.wx + rightX * side * (2.0 * sc);
        const innerZ = pt.wz + rightZ * side * (2.0 * sc);
        addBeamBetween(catwalkTimberParts, innerX, wyW, innerZ, outerX, wyW, outerZ, 0.36 * sc, 0.36 * sc);
        addBeamBetween(catwalkTimberParts, outerX + fwdX * (1.8 * sc), -4.5, outerZ + fwdZ * (1.8 * sc), outerX, wyW + 0.3 * sc, outerZ, 0.36 * sc, 0.36 * sc);
        addBeamBetween(catwalkTimberParts, outerX - fwdX * (1.8 * sc), -4.5, outerZ - fwdZ * (1.8 * sc), outerX, wyW + 0.3 * sc, outerZ, 0.36 * sc, 0.36 * sc);
        wheelPlacements.push({
          x: wxW,
          y: wyW,
          z: wzW,
          yaw: yaw + Math.PI * 0.5,
          scale: 0.72 * sc,
          speed: side * (0.28 + rand() * 0.25),
          phase: rand() * Math.PI * 2,
        });
      }
    }

    // 7. Rim Iron Ore Carts & Short Tram Rails (2 per pit, seated cleanly on flat outer rim aprons!)
    for (let oc = 0; oc < 2; oc++) {
      const th = pit.seed * 0.6 + oc * 2.85 + 1.4;
      const pt = pitParamToWorldJS(pit, th, 1.56 + rand() * 0.14);
      if (inSouthernCorridor(pt.wx, pt.wz, 10.0) || Math.hypot(pt.wx, pt.wz) > 528 || spokeClearanceMeters(pt.wx, pt.wz) < 12) continue;
      const yaw = Math.atan2(pit.x - pt.wx, pit.z - pt.wz) + (rand() - 0.5) * 0.4;
      appendIronOreCart(ironParts, catwalkTimberParts, pt.wx, 0.0, pt.wz, yaw);
    }

    // 8. Smoked-Earth Radial Spoil Heaps are populated 1:1 from computeSpoilHeapFootprints(CAVERN_PITS) below!

    // 9. Iconic Domed Beehive Smelter Kilns near outer flanks (1–2 per pit)
    const kilnCount = (k % 3 === 2) ? 1 : 2;
    for (let d = 0; d < kilnCount; d++) {
      const th = pit.seed * 1.1 + d * 2.55 + 0.75 + (rand() - 0.5) * 0.45;
      const pt = pitParamToWorldJS(pit, th, 1.72 + d * 0.22 + rand() * 0.16);
      if (inSouthernCorridor(pt.wx, pt.wz, 16.0) || Math.hypot(pt.wx, pt.wz) > 522 || spokeClearanceMeters(pt.wx, pt.wz) < 18) continue;
      const sc = 0.80 + rand() * 0.42;
      const yaw = Math.atan2(pit.x - pt.wx, pit.z - pt.wz) + (rand() - 0.5) * 0.9;
      eul.set(0, yaw, 0); quat.setFromEuler(eul);
      vPos.set(pt.wx, -0.35, pt.wz); vSc.set(sc, sc * (0.90 + rand() * 0.22), sc);
      kilnMatrices.push(mat4.clone().compose(vPos, quat, vSc));
    }

    // 10. Shattered Tree-Stump Clearings & Stacked Felled Timber Log Piles around outer rims!
    for (let st = 0; st < 6; st++) {
      const th = pit.seed * 2.3 + (st / 6) * Math.PI * 2 + rand() * 0.5;
      const isStack = (st < 2);
      const pt = pitParamToWorldJS(pit, th, (isStack ? 1.50 : 1.66) + rand() * 0.38);
      if (inSouthernCorridor(pt.wx, pt.wz, 10.0) || Math.hypot(pt.wx, pt.wz) > 532 || spokeClearanceMeters(pt.wx, pt.wz) < 10) continue;
      appendStumpAndLogStack(woodPileParts, pt.wx, 0.0, pt.wz, rand() * Math.PI * 2, isStack, 0.82 + rand() * 0.45);
    }
  }

  // Build CavernSpoilHeaps instance transforms 1:1 from shared computeSpoilHeapFootprints(CAVERN_PITS)
  // so 3D rock mounds, createCavernSoldierClearance(), and createCavernTerrainHeightTSL() match identically!
  const spoilHeaps = computeSpoilHeapFootprints(CAVERN_PITS);
  for (const sh of spoilHeaps) {
    eul.set(0, sh.yaw, 0); quat.setFromEuler(eul);
    vPos.set(sh.x, sh.y, sh.z);
    vSc.set(sh.sx, sh.sy, sh.sz);
    spoilMatrices.push(mat4.clone().compose(vPos, quat, vSc));
  }

  // ===================================================================
  // C. ASSEMBLE THE 12 SOLID / INSTANCED 3D ARCHITECTURE DRAW CALLS
  // ===================================================================
  const mkMerged = (name, parts, mat, withCavAttr = false, castShadow = false) => {
    const geo = mergeGeos(parts, withCavAttr);
    const mesh = new THREE.Mesh(geo, mat);
    mesh.name = name;
    mesh.frustumCulled = false;
    mesh.receiveShadow = true;
    mesh.castShadow = castShadow;
    return mesh;
  };

  const mkInst = (name, geo, mat, matrices) => {
    const count = Math.max(1, matrices.length);
    const im = new THREE.InstancedMesh(geo, mat, count);
    im.name = name;
    matrices.forEach((m, i) => im.setMatrixAt(i, m));
    im.instanceMatrix.needsUpdate = true;
    im.frustumCulled = false;
    im.receiveShadow = true;
    im.castShadow = false;
    return im;
  };

  // Draw Calls #1..#12
  const cliffMesh = mkMerged('CavernCliffWalls', cliffGeos, cliffMat, true);
  const tunnelMesh = mkMerged('CavernTunnelPortals', tunnelRockParts, tunnelMat);
  const floorMesh = mkMerged('CavernForgeFloors', floorParts, forgeFloorMat);
  const furnaceMesh = mkMerged('CavernFurnaceGrates', furnaceFireParts, furnaceFireMat);
  const towerMesh = mkInst('CavernScaffoldingTowers', buildScaffoldingTowerGeo(), timberMat, towerMatrices);
  const craneMesh = mkInst('CavernDerrickCranes', buildDerrickCraneGeo(), timberMat, craneMatrices);
  const catwalkMesh = mkMerged('CavernCatwalksAndBridges', catwalkTimberParts, timberMat);
  const wheelGeo = buildWaterwheelGeo();
  const wheelMesh = new THREE.InstancedMesh(wheelGeo, wheelMat, Math.max(1, wheelPlacements.length));
  wheelMesh.name = 'CavernWaterwheels';
  wheelMesh.frustumCulled = false;
  wheelMesh.receiveShadow = true;
  const ironMesh = mkMerged('CavernIronWorkAndChains', ironParts, ironMat);
  const spoilMesh = mkInst('CavernSpoilHeaps', buildSpoilHeapGeo(), spoilMat, spoilMatrices);
  const kilnMesh = mkInst('CavernBeehiveKilns', buildBeehiveKilnGeo(), kilnMat, kilnMatrices);
  const woodPileMesh = mkMerged('CavernStumpsAndTimberStacks', woodPileParts, woodPileMat);

  // Initialize animated waterwheel transforms (updated smoothly every frame in update(t)!)
  const _wMat = new THREE.Matrix4();
  const _wQuatY = new THREE.Quaternion();
  const _wQuatSpin = new THREE.Quaternion();
  const _wQuatFinal = new THREE.Quaternion();
  const _wPos = new THREE.Vector3();
  const _wSc = new THREE.Vector3();
  const _axisY = new THREE.Vector3(0, 1, 0);
  const _axisZ = new THREE.Vector3(0, 0, 1);

  const updateWheels = (t) => {
    for (let i = 0; i < wheelPlacements.length; i++) {
      const wp = wheelPlacements[i];
      _wPos.set(wp.x, wp.y, wp.z);
      _wSc.set(wp.scale, wp.scale, wp.scale);
      _wQuatY.setFromAxisAngle(_axisY, wp.yaw);
      _wQuatSpin.setFromAxisAngle(_axisZ, wp.phase + t * wp.speed);
      _wQuatFinal.multiplyQuaternions(_wQuatY, _wQuatSpin);
      _wMat.compose(_wPos, _wQuatFinal, _wSc);
      wheelMesh.setMatrixAt(i, _wMat);
    }
    wheelMesh.instanceMatrix.needsUpdate = true;
  };
  updateWheels(0.0);

  // ===================================================================
  // D. DRAW CALL #13: VOLUMETRIC MOLTEN FURNACE GLOW HAZE INSIDE PITS
  // ===================================================================
  const glowCount = glowPositions.length;
  const glowData = new Float32Array(glowCount * 4);
  const glowSeed = new Float32Array(glowCount);
  for (let i = 0; i < glowCount; i++) {
    const [gx, gy, gz, gs, gsd] = glowPositions[i];
    glowData[i * 4 + 0] = gx;
    glowData[i * 4 + 1] = gy;
    glowData[i * 4 + 2] = gz;
    glowData[i * 4 + 3] = gs;
    glowSeed[i] = gsd;
  }
  const gPosAt = instancedBufferAttribute(new THREE.InstancedBufferAttribute(glowData, 4));
  const gSeedAt = instancedBufferAttribute(new THREE.InstancedBufferAttribute(glowSeed, 1));
  const glowMat = new THREE.SpriteNodeMaterial({
    transparent: true,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
    fog: true,
  });
  const gPulse = sin(localClock.mul(float(3.2)).add(gSeedAt.mul(float(4.1)))).mul(float(0.18)).add(float(0.82));
  glowMat.positionNode = vec3(gPosAt.x, gPosAt.y.add(sin(localClock.mul(float(1.4)).add(gSeedAt)).mul(float(1.2))), gPosAt.z);
  glowMat.scaleNode = vec2(gPosAt.w.mul(gPulse), gPosAt.w.mul(float(0.76)).mul(gPulse));
  const gDist = length(uv().sub(float(0.5)));
  const gWarp = mx_noise_float(vec3(uv().mul(float(3.4)), gSeedAt.add(localClock.mul(float(0.25))))).mul(float(0.08));
  const gRad = smoothstep(float(0.48), float(0.04), gDist.add(gWarp)).pow(float(1.85));
  const gTint = mix(vec3(1.55, 0.36, 0.04), vec3(2.45, 0.92, 0.18), smoothstep(float(0.32), float(0.05), gDist));
  const gAlpha = gRad.mul(mix(float(0.26), float(0.58), nightF)).mul(gPulse);
  glowMat.colorNode = vec4(gTint, gAlpha.mul(heatAt(gPosAt.xz)));
  const glowHazeMesh = new THREE.Mesh(new THREE.PlaneGeometry(1, 1), glowMat);
  glowHazeMesh.name = 'CavernMoltenGlowHaze';
  glowHazeMesh.count = glowCount;
  glowHazeMesh.frustumCulled = false;
  glowHazeMesh.renderOrder = 2;

  // ===================================================================
  // E. DRAW CALL #14: RISING FIERY EMBER SPARKS & HOT ASH CINDERS
  // ===================================================================
  const sparkCount = 360;
  const sparkData = new Float32Array(sparkCount * 4);
  const sparkMeta = new Float32Array(sparkCount * 2);
  for (let i = 0; i < sparkCount; i++) {
    const pit = CAVERN_PITS[i % CAVERN_PITS.length];
    const th = rand() * Math.PI * 2;
    const u = Math.sqrt(rand()) * 0.82;
    const pt = pitParamToWorldJS(pit, th, u);
    sparkData[i * 4 + 0] = pt.wx;
    sparkData[i * 4 + 1] = -pit.depth * (0.25 + rand() * 0.55);
    sparkData[i * 4 + 2] = pt.wz;
    sparkData[i * 4 + 3] = rand(); // phase offset
    sparkMeta[i * 2 + 0] = 0.45 + rand() * 0.95; // speed / scale seed
    sparkMeta[i * 2 + 1] = pit.depth + 32.0 + rand() * 28.0; // rise height
  }
  const spAt = instancedBufferAttribute(new THREE.InstancedBufferAttribute(sparkData, 4));
  const spMetaAt = instancedBufferAttribute(new THREE.InstancedBufferAttribute(sparkMeta, 2));
  const sparkAge = fract(localClock.mul(float(0.11).mul(spMetaAt.x.mul(float(0.45)).add(float(0.65)))).add(spAt.w));
  const spRise = sparkAge.mul(spMetaAt.y);
  const spSwayX = sin(localClock.mul(float(2.1)).add(spAt.w.mul(float(47.0)))).mul(float(5.5)).sub(sparkAge.mul(float(18.0)));
  const spSwayZ = cos(localClock.mul(float(1.7)).add(spMetaAt.x.mul(float(33.0)))).mul(float(4.8)).add(sparkAge.mul(float(7.5)));

  const sparkMat = new THREE.SpriteNodeMaterial({
    transparent: true,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
    fog: true,
  });
  sparkMat.positionNode = vec3(spAt.x.add(spSwayX), spAt.y.add(spRise), spAt.z.add(spSwayZ));
  const spSize = spMetaAt.x.mul(float(0.28)).add(float(0.14)).mul(sparkAge.oneMinus().pow(float(0.45)));
  sparkMat.scaleNode = vec2(spSize, spSize.mul(float(1.35)));
  const spDisc = smoothstep(float(0.48), float(0.06), length(uv().sub(float(0.5))));
  const spFade = smoothstep(float(0.0), float(0.12), sparkAge).mul(sparkAge.oneMinus().pow(float(1.35)));
  const spHot = mix(vec3(2.1, 0.48, 0.06), vec3(3.2, 1.85, 0.45), spMetaAt.x).mul(float(1.0).add(nightF.mul(float(1.15))));
  sparkMat.colorNode = vec4(spHot, spDisc.mul(spFade).mul(float(0.92)).mul(heatAt(spAt.xz)));
  const sparkMesh = new THREE.Mesh(new THREE.PlaneGeometry(1, 1), sparkMat);
  sparkMesh.name = 'CavernFurnaceSparks';
  sparkMesh.count = sparkCount;
  sparkMesh.frustumCulled = false;
  sparkMesh.renderOrder = 3;

  // ===================================================================
  // All pit and stack smoke shares one instanced draw. Each source has its
  // own rise time, but puffs within it keep their spacing as the clock moves.
  const PIT_PLUME_TUNING = {
    west_great_rift:    { puffs: 42, height: 278, driftX: -172, driftZ:  36, baseW: 22, swellRatio: 3.6, curlAmp: 26, steamMix: 0.00, opacityMul: 0.96, glowW: 1.00 },
    se_kidney_smelter:  { puffs: 36, height: 215, driftX: -112, driftZ: -26, baseW: 19, swellRatio: 3.1, curlAmp: 22, steamMix: 0.04, opacityMul: 0.84, glowW: 0.95 },
    east_inner_trench:  { puffs: 28, height: 132, driftX:  -64, driftZ:  28, baseW: 15, swellRatio: 2.8, curlAmp: 16, steamMix: 0.24, opacityMul: 0.64, glowW: 0.85 },
    sw_cinder_quarry:   { puffs: 32, height: 174, driftX:  -92, driftZ:  48, baseW: 17, swellRatio: 3.0, curlAmp: 20, steamMix: 0.06, opacityMul: 0.78, glowW: 0.90 },
    wnw_foundry_pit:    { puffs: 38, height: 248, driftX: -148, driftZ: -18, baseW: 21, swellRatio: 3.4, curlAmp: 24, steamMix: 0.00, opacityMul: 0.90, glowW: 1.00 },
    west_inner_slag:    { puffs: 26, height: 118, driftX:  -52, driftZ: -32, baseW: 14, swellRatio: 2.8, curlAmp: 14, steamMix: 0.28, opacityMul: 0.58, glowW: 0.80 },
    ene_crescent_forge: { puffs: 40, height: 262, driftX: -156, driftZ:  14, baseW: 20, swellRatio: 3.5, curlAmp: 28, steamMix: 0.02, opacityMul: 0.92, glowW: 1.00 },
    nnw_deep_shaft:     { puffs: 34, height: 126, driftX: -138, driftZ:  42, baseW: 23, swellRatio: 3.2, curlAmp: 19, steamMix: 0.05, opacityMul: 0.80, glowW: 0.92 },
    nne_outer_fissure:  { puffs: 30, height: 104, driftX:  -72, driftZ: -38, baseW: 16, swellRatio: 2.9, curlAmp: 18, steamMix: 0.16, opacityMul: 0.68, glowW: 0.88 },
  };

  // Start inside each bent shaft, then at the actual scaled flue tops.
  // Placement can reject kilns near roads, the gate or the mustering ground.
  const sources = CAVERN_PITS.map(pit => {
    const tune = PIT_PLUME_TUNING[pit.id] ?? {
      puffs: 28, height: 185, driftX: -96, driftZ: 20, baseW: 18,
      swellRatio: 3, curlAmp: 20, steamMix: .05, opacityMul: .8, glowW: .9,
    };
    const { wx, wz } = pitParamToWorldJS(pit, 0, 0);
    return {
      ...tune, x: wx, y: -pit.depth * .24, z: wz, seed: pit.seed,
      gateDistance: Math.hypot(pit.x - outletX, pit.z - outletZ),
      life: 23 + tune.height * .063, mixed: pit.smokeStyle === 'mixed_steam',
    };
  });
  kilnMesh.geometry.computeBoundingBox();
  const flueY = kilnMesh.geometry.boundingBox.max.y;
  for (const matrix of kilnMatrices) {
    const { x, y, z } = new THREE.Vector3(0, flueY, 0).applyMatrix4(matrix);
    const width = new THREE.Vector3().setFromMatrixScale(matrix).x;
    const seed = x * .13 + z * .38;
    const height = width * (32 + 8 * Math.sin(seed));
    sources.push({
      x, y, z, seed, height, puffs: 12, baseW: 6.2 * width,
      gateDistance: Math.hypot(x - outletX, z - outletZ),
      driftX: -height * .66, driftZ: height * .15, curlAmp: height * .085,
      life: 10 + height * .16, swellRatio: 2.65,
      steamMix: .06, opacityMul: .84, glowW: 0,
    });
  }

  // Keep a single flight path per source. Different speeds or base points
  // within a column leave detached sprites and periodically empty the vent.
  const smokeCount = sources.reduce((sum, s) => sum + s.puffs, 0);
  const smokeBase = new Float32Array(smokeCount * 4);
  const smokeKin = new Float32Array(smokeCount * 4);
  const smokeLook = new Float32Array(smokeCount * 4);
  const smokeShape = new Float32Array(smokeCount * 4);
  const smokeDistance = new Float32Array(smokeCount);
  let offset = 0;
  for (const s of sources) {
    smokeDistance.fill(s.gateDistance, offset / 4, offset / 4 + s.puffs);
    for (let i = 0; i < s.puffs; i++) {
      const phase = (i + rand() * .24) / s.puffs;
      smokeBase.set([s.x, s.y, s.z, phase], offset);
      smokeKin.set([s.height, s.driftX, s.driftZ, s.life], offset);
      const steam = s.mixed && i % 3 === 0 ? Math.max(.28, s.steamMix) : s.steamMix;
      smokeLook.set([s.baseW, steam, rand() * Math.PI * 2, s.opacityMul], offset);
      smokeShape.set([s.swellRatio, s.seed, s.curlAmp, s.glowW], offset);
      offset += 4;
    }
  }

  const particles = data => instancedBufferAttribute(new THREE.InstancedBufferAttribute(data, 4));
  const base = particles(smokeBase);
  const flight = particles(smokeKin);
  const look = particles(smokeLook);
  const shape = particles(smokeShape);
  const age = fract(localClock.div(flight.w).add(base.w));
  // Denser spacing at the lip keeps the plume attached through each wrap.
  const launch = float(1).sub(age);
  const rise = age.mul(float(1).sub(launch.mul(launch).mul(.45)));
  const diameter = look.x.mul(mix(float(1), shape.x, age));
  // Rise through the throat before the wind catches the smoke. The same
  // gust travels up the entire column. Smaller eddies stay inside its width.
  const gust = rise.mul(7.8).add(shape.y).sub(localClock.mul(.24));
  const curl = vec2(sin(gust), cos(gust.mul(.8))).mul(shape.z).mul(rise);
  const roll = look.z.add(age.mul(2.5));
  const eddy = vec2(cos(roll), sin(roll)).mul(diameter).mul(age.mul(.12));
  const drift = flight.yz.mul(rise.mul(rise)).add(curl).add(eddy);
  const world = base.xyz.add(vec3(drift.x, rise.mul(flight.x), drift.y));
  // The vent dies first. Let smoke already aloft disperse as steam takes over.
  const ventDistance = instancedBufferAttribute(new THREE.InstancedBufferAttribute(smokeDistance, 1));
  const aloft = smoothstep(0, 85, world.y.sub(floodSurface));
  const smokeLive = smoothstep(aloft.mul(45), aloft.mul(90).add(54), floodReach.sub(ventDistance)).oneMinus();
  const range = length(world.sub(cameraPosition));
  const width = diameter.mul(sin(roll).mul(.095).add(1));
  // Collapse transparent billboards at the camera and at the dispersing
  // end of a plume so they do not shade the entire foreground for zero alpha.
  const away = smoothstep(diameter.mul(.53), diameter.mul(1.12), range);
  const taper = float(1).sub(smoothstep(.8, 1, age));
  const size = width.mul(away).mul(taper).mul(smoothstep(0, .06, smokeLive));
  const smokeMat = new THREE.SpriteNodeMaterial({
    transparent: true, depthWrite: false, fog: false, forceSinglePass: true,
  });
  smokeMat.positionNode = world;
  smokeMat.scaleNode = vec2(size.mul(age.mul(.25).add(1.06)), size.mul(1.28));
  smokeMat.rotationNode = sin(roll).mul(.66);

  // Evaluate haze, forge bounce and opacity once per vertex. Fade in over
  // part of the vent width so even the tallest plumes meet their source.
  const core = mix(color(0x111c20), color(0x39494d), look.y);
  const edge = mix(color(0x4a5a5d), color(0x77888a), look.y);
  const light = mix(float(1), float(.24), nightF);
  const glow = float(1).sub(smoothstep(-5, 10, world.y)).mul(shape.w)
    .mul(mix(float(.16), float(.5), nightF));
  const lift = smoothstep(210, 1200, range).mul(age.mul(.29).add(.2));
  const haze = ENV_U?.hazeU ?? color(0x667983);
  const tint = amount => mix(mix(mix(core, edge, amount).mul(light), color(0xce672b), glow), haze, lift);
  const start = smoothstep(0, look.x.mul(.22), rise.mul(flight.x));
  const fade = start.mul(float(1).sub(smoothstep(.34, .97, age))).mul(away);
  const opacity = fade.mul(look.w).mul(mix(float(.57), float(.39), look.y)).mul(smokeLive);
  const dark = varying(vec4(tint(age.mul(.15)), opacity));
  const bright = varying(tint(age.mul(.65).add(.26)));
  const mip = varying(smoothstep(110, 810, range).mul(1.45).add(3.15));

  // The photographed plume has transparent corners. An octagon removes
  // 29% of each quad before rasterization. Feather inside its shortest edge.
  const puffUV = uv();
  const delta = puffUV.sub(.5);
  const r2 = dot(delta, delta);
  const feather = float(1).sub(smoothstep(.15, .21, r2));
  const sample = smokeTex ? texture(smokeTex, puffUV).level(mip) : null;
  const coverage = sample ? sample.a : float(1).sub(smoothstep(0, .21, r2));
  const litEdge = sample ? smoothstep(.24, .74, sample.r) : puffUV.y;
  const density = coverage.mul(1.28).div(coverage.add(.62)).mul(feather);
  smokeMat.colorNode = vec4(mix(dark.rgb, bright, litEdge), density.mul(dark.a));

  const smokePlumesMesh = new THREE.Mesh(new THREE.CircleGeometry(.5, 8), smokeMat);
  smokePlumesMesh.name = 'CavernSmokePlumes';
  smokePlumesMesh.count = smokeCount;
  smokePlumesMesh.frustumCulled = false;
  smokePlumesMesh.renderOrder = 2;

  // Add all 15 draw calls to root group
  const meshes = [
    cliffMesh,        // 1
    tunnelMesh,       // 2
    floorMesh,        // 3
    furnaceMesh,      // 4
    towerMesh,        // 5
    craneMesh,        // 6
    catwalkMesh,      // 7
    wheelMesh,        // 8
    ironMesh,         // 9
    spoilMesh,        // 10
    kilnMesh,         // 11
    woodPileMesh,     // 12
    glowHazeMesh,     // 13
    sparkMesh,        // 14
    smokePlumesMesh,  // 15
  ];
  for (const m of meshes) group.add(m);

  // Compute exact draw call & triangle stats for verification / perf telemetry
  let totalTriangles = 0;
  for (const m of meshes) {
    const g = m.geometry;
    const trisPer = g.index ? (g.index.count / 3) : (g.attributes.position.count / 3);
    const mult = (m.isInstancedMesh || typeof m.count === 'number') ? (m.count || 1) : 1;
    totalTriangles += Math.round(trisPer * mult);
  }

  function update(t = 0) {
    if (ownsClock) localClock.value = t;
    updateWheels(t);
  }

  return {
    group,
    pits: CAVERN_PITS,
    update,
    setFlood,
    heatAt,
    stats: {
      drawCalls: meshes.length,
      totalTriangles,
      pitCount: CAVERN_PITS.length,
      towerCount: towerMatrices.length,
      craneCount: craneMatrices.length,
      wheelCount: wheelPlacements.length,
      spoilHeapCount: spoilMatrices.length,
      kilnCount: kilnMatrices.length,
      sparkCount,
      smokePlumeCount: sources.length,
      smokePuffCount: smokeCount,
    },
  };
}
