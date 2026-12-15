// The army director draws the column. Its soldiers and the four nearest
// torch lights follow the same analytic road across the valley.
import { THREE } from '../vendor/crossing-cf7c979f.mjs';
import { roster, unitOf } from './armyUnits.mjs';
import { hash32 } from './battleRules.mjs';
import { createTorchSystem } from './nightTorches.mjs';

const {
  Fn, uniform, uint, float, vec2, vec3, vec4, color, mix, max, clamp, smoothstep,
  sin, cos, abs, length, dot, hash, exp, fract, mod, normalize, mx_noise_float,
  positionLocal, positionWorld, normalWorld, cameraPosition, uv, texture,
  instancedBufferAttribute,
} = THREE.TSL;

// =====================================================================
// SHARED ANALYTICAL S-CURVE & CORRIDOR CONSTANTS (EXACT JS <-> TSL TWIN!)
// =====================================================================
const Z_START = 1410.0;
const Z_SPAN = 780.0;
const S_AMP = 145.0;
const S_FREQ = Math.PI * 2.15;
export const MARCH_COUNT = 8000;
const FILES = 16, RANKS = 25;
const RANK_PITCH = 1.88, FILE_PITCH = 1.22;
const COHORT_LENGTH = RANKS * RANK_PITCH + 3.5;
const LAP = MARCH_COUNT / (FILES * RANKS) * COHORT_LENGTH;
const MARCH_SPEED = 1.7;
const K = S_FREQ / Z_SPAN;
const MID_Z = Z_START + Z_SPAN / 2;
const CORRIDOR_BASE_Y = 14.5;
const CORRIDOR_SLOPE_Z = 0.0055;

export const MARCH_PRESETS = {
  valley: {
    name: 'MarchValley',
    pos: [-138.0, 134.0, 2035.0],
    look: [12.0, 22.0, 1685.0],
    fov: 44,
    speed: 42,
    mode: 'fly',
  },
  pikes: {
    name: 'MarchPikes',
    pos: [-9, 17.9, 1809],
    look: [-30, 16.6, 1776],
    fov: 34,
    speed: 14,
    mode: 'fly',
  },
  night: {
    name: 'MarchNight',
    pos: [4, 18.8, 1794],
    look: [-37, 15.5, 1768],
    fov: 36,
    speed: 14,
    mode: 'fly',
  },
};

function clamp01(v) { return Math.min(1, Math.max(0, v)); }
function smooth(t) { const c = clamp01(t); return c * c * (3 - 2 * c); }
function lerp(a, b, t) { return a + (b - a) * t; }

function makeRng(seed) {
  let s = seed | 0;
  return () => {
    s = (s * 16807) % 2147483647;
    if (s <= 0) s += 2147483646;
    return s / 2147483647;
  };
}

function noise2(x, y) {
  const xi = Math.floor(x);
  const yi = Math.floor(y);
  const fx = x - xi;
  const fy = y - yi;
  const h = (a, b) => {
    let n = (a * 374761393 + b * 668265263) | 0;
    n = Math.imul(n ^ (n >>> 13), 1274126177);
    return ((n ^ (n >>> 16)) >>> 0) / 4294967295 * 2 - 1;
  };
  const u = fx * fx * (3 - 2 * fx);
  const v = fy * fy * (3 - 2 * fy);
  return lerp(lerp(h(xi, yi), h(xi + 1, yi), u), lerp(h(xi, yi + 1), h(xi + 1, yi + 1), u), v);
}

function ridged(x, y, octaves) {
  let sum = 0;
  let amp = 0.5;
  let f = 1;
  let weight = 1;
  for (let o = 0; o < octaves; o++) {
    const r = 1 - Math.abs(noise2(x * f + o * 17.3, y * f - o * 9.1));
    const v = r * r * weight;
    weight = Math.min(1, v * 2);
    sum += v * amp;
    amp *= 0.5;
    f *= 2.03;
  }
  return sum;
}

function mergeGeos(geos) {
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
  const idx = totalVerts > 65535 ? new Uint32Array(totalIdx) : new Uint16Array(totalIdx);
  let vOff = 0;
  let iOff = 0;
  for (const g of geos) {
    const gp = g.attributes.position;
    const gn = g.attributes.normal;
    const gu = g.attributes.uv;
    const vc = gp.count;
    for (let i = 0; i < vc; i++) {
      const k3 = (vOff + i) * 3;
      pos[k3] = gp.getX(i);
      pos[k3 + 1] = gp.getY(i);
      pos[k3 + 2] = gp.getZ(i);
      nrm[k3] = gn.getX(i);
      nrm[k3 + 1] = gn.getY(i);
      nrm[k3 + 2] = gn.getZ(i);
      if (gu) {
        const k2 = (vOff + i) * 2;
        uvs[k2] = gu.getX(i);
        uvs[k2 + 1] = gu.getY(i);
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
  merged.setIndex(new THREE.BufferAttribute(idx, 1));
  return merged;
}

/** JS evaluation of S-curve centerline, unit tangent, and unit right vector. */
function curveAtJS(s) {
  const z = Z_START + s * Z_SPAN;
  const ang = (s - 0.5) * S_FREQ;
  const x = S_AMP * Math.sin(ang);
  const dx = S_AMP * S_FREQ * Math.cos(ang);
  const dz = Z_SPAN;
  const invLen = 1 / Math.hypot(dx, dz);
  const fwdX = dx * invLen;
  const fwdZ = dz * invLen;
  const rightX = fwdZ;
  const rightZ = -fwdX;
  return { x, z, rightX, rightZ };
}

// The Fourier inverse of the road's arc integral, in metres about its
// midpoint. For this sine road the mean ds/dθ is 152.45925 m/rad. Three
// harmonics reduce centre-file speed error below 0.85%. Evaluate them
// as sin(2q) times a quadratic in cos(2q), without a lookup or iteration.
const METRES_PER_RADIAN = 152.45924712;
const A1 = -0.11271186, A2 = 0.01579037, A3 = -0.00341499;
const B0 = A1 - A3, B1 = 2 * A2, B2 = 4 * A3;
const TURN1 = 1.62, TURN3 = -1.34, TURN5 = 0.62;

// A file outside a turn has farther to walk. Advance its station by
// lateral offset times the tangent angle, fitted as an odd polynomial
// in cos(arc / METRES_PER_RADIAN) to avoid a second curve evaluation.
// Each rank can fan around a bend without changing lanes or accumulating drift.
export const roadSoldier = Fn(([id, liveClock]) => {
  const rank = id.div(uint(FILES)).toVar();
  const file = float(id.mod(uint(FILES))).toVar();
  const cohort = rank.div(uint(RANKS)).toVar();
  const shift = hash(cohort.add(uint(137))).sub(0.5).mul(0.68);
  const wave = float(rank).mul(0.27).toVar();
  const scatter = hash(id.add(uint(29))).toVar();
  const lat = file.sub((FILES - 1) / 2).mul(FILE_PITCH).add(shift)
    .add(sin(wave).mul(0.15)).add(fract(scatter.mul(256)).sub(0.5).mul(0.16)).toVar();
  const station = float(cohort).mul(COHORT_LENGTH)
    .add(float(rank.mod(uint(RANKS))).add(0.5).mul(RANK_PITCH))
    .add(sin(wave.add(file.mul(0.45))).mul(0.26)).add(scatter.sub(0.5).mul(0.30));
  const arc = fract(station.add(liveClock.mul(MARCH_SPEED)).div(LAP)).sub(0.5).mul(LAP).toVar();
  const u = cos(arc.div(METRES_PER_RADIAN)).toVar();
  const u2 = u.mul(u).toVar();
  const turn = u.mul(u2.mul(TURN5).add(TURN3).mul(u2).add(TURN1));
  const q = arc.add(lat.mul(turn)).div(METRES_PER_RADIAN).toVar();
  const c = cos(q.mul(2)).toVar();
  const theta = q.add(sin(q.mul(2)).mul(c.mul(B2).add(B1).mul(c).add(B0))).toVar();
  const right = normalize(vec2(1, cos(theta).mul(-S_AMP * K)));
  const centre = vec2(sin(theta).mul(S_AMP), theta.div(K).add(MID_Z));
  return vec4(centre.add(right.mul(lat)), 1, hash(id.add(uint(7919))));
});

// Project the offset position back onto the centre tangent before taking
// the derivative. Army models face local -Z and turnedTo expects (cos, sin).
export const roadHeading = Fn(([xz]) => {
  const theta = xz.y.sub(MID_Z).mul(K).toVar();
  const slope = cos(theta).mul(S_AMP * K).toVar();
  const dz = xz.x.sub(sin(theta).mul(S_AMP)).mul(slope).div(slope.mul(slope).add(1));
  return normalize(vec2(-1, cos(theta.add(dz.mul(K))).mul(-S_AMP * K)));
});

export function roadHeadingJS(x, z) {
  const theta = (z - MID_Z) * K;
  const slope = Math.cos(theta) * S_AMP * K;
  const dz = (x - Math.sin(theta) * S_AMP) * slope / (1 + slope * slope);
  const tangent = Math.cos(theta + dz * K) * S_AMP * K;
  const inv = 1 / Math.hypot(1, tangent);
  return [-inv, -tangent * inv];
}

export const roadGround = Fn(([xz]) => corridorGroundYTSL(xz.x, xz.y));

// THREE.TSL.hash uses the same PCG as battleRules. Round before extracting
// the low bits so file scatter is identical at shader float precision.
const seed = id => Math.fround(hash32(id) / 4294967296);
export function roadSoldierJS(id, liveClock) {
  const rank = Math.floor(id / FILES), file = id % FILES;
  const cohort = Math.floor(rank / RANKS);
  const wave = rank * 0.27, scatter = seed(id + 29);
  const lat = (file - (FILES - 1) / 2) * FILE_PITCH + (seed(cohort + 137) - 0.5) * 0.68
    + Math.sin(wave) * 0.15 + (scatter * 256 % 1 - 0.5) * 0.16;
  const station = cohort * COHORT_LENGTH + (rank % RANKS + 0.5) * RANK_PITCH
    + Math.sin(wave + file * 0.45) * 0.26 + (scatter - 0.5) * 0.30;
  const travel = station + liveClock * MARCH_SPEED;
  const arc = travel - Math.floor(travel / LAP) * LAP - LAP / 2;
  const u = Math.cos(arc / METRES_PER_RADIAN);
  const turn = u * (TURN1 + u * u * (TURN3 + u * u * TURN5));
  const q = (arc + lat * turn) / METRES_PER_RADIAN;
  const c = Math.cos(2 * q);
  const theta = q + Math.sin(2 * q) * ((c * B2 + B1) * c + B0);
  const centre = curveAtJS(theta / S_FREQ + 0.5);
  const x = centre.x + centre.rightX * lat, z = centre.z + centre.rightZ * lat;
  return { x, z, y: valleyHeightAt(x, z), phaseOffset: seed(id + 7919), lat };
}

function torchPoolFieldTSL(worldPos, ENV_U) {
  // The road mask is independent of the light switch.
  const sEst = clamp(worldPos.z.sub(Z_START).div(Z_SPAN), float(0.0), float(1.0));
  const curveXEst = sin(sEst.sub(0.5).mul(S_FREQ)).mul(S_AMP);
  const distCurve = abs(worldPos.x.sub(curveXEst));
  const corridorLon = smoothstep(float(Z_START - 25.0), float(Z_START + 38.0), worldPos.z)
    .mul(smoothstep(float(Z_START + Z_SPAN + 25.0), float(Z_START + Z_SPAN - 38.0), worldPos.z));

  // Each tracked light carries its own flicker, switch and handover fade in w.
  // Use the strongest local reflection, tapering to zero five metres away.
  let pool = float(0);
  for (const light of ENV_U.torchPools) {
    const delta = worldPos.sub(light.xyz);
    const falloff = max(float(0), float(1).sub(dot(delta, delta).mul(1 / 25)));
    pool = max(pool, falloff.mul(falloff).mul(light.w));
  }
  return { pool, distCurve, corridorLon };
}

/**
 * Dual-layer height-stratified atmospheric valley mist (ZERO extra draw calls!):
 *   1. Low drifting river-basin & march-corridor ground mist (y ≈ 12..40m)
 *   2. Mid/distant alpine valley aerial perspective separating hills & snow-capped Misty Mountains
 * In Night March, low mist over the S-curve catches warm flickering orange-amber torch scatter!
 */
function valleyMistLayersTSL(worldPos, clock, ENV_U, torchField = null) {
  const nightW = ENV_U ? ENV_U.nightU : float(0.0);
  const camDist = length(cameraPosition.sub(worldPos));

  // Layer 1: Low valley-floor river & column mist drifting slowly in the cross-valley breeze
  const mistDrift = mx_noise_float(vec3(
    worldPos.x.mul(0.0072).sub(clock.mul(0.048)),
    worldPos.y.mul(0.032),
    worldPos.z.mul(0.0072).add(clock.mul(0.018)),
  )).mul(0.5).add(0.5);
  const lowHeight = exp(max(float(0.0), worldPos.y.sub(12.2)).mul(-0.048));
  const lowDist = smoothstep(float(16.0), float(185.0), camDist);
  const lowDensity = lowHeight.mul(lowDist).mul(mix(float(0.32), float(0.52), nightW))
    .mul(mix(float(0.65), float(1.22), mistDrift));

  // Layer 2: Elevated foothill/mountain aerial mist veil separating Rohan ridges & Misty Mountains
  const alpineH = worldPos.y.sub(88.0).div(68.0);
  const alpineBand = exp(alpineH.mul(alpineH).negate()).mul(0.45).add(0.55);
  const farDist = smoothstep(float(160.0), float(1180.0), camDist);
  const farDensity = farDist.mul(alpineBand).mul(mix(float(0.44), float(0.36), nightW));

  const mistAmt = clamp(lowDensity.add(farDensity), float(0.0), float(0.58));

  // Daytime NZ highland cool silver-slate vs Night March stormy indigo-blue mist
  const dayMistCol = mix(color(0x7c8e96), color(0x94a6ae), farDist);
  const nightMistCol = mix(color(0x0b1524), color(0x16263d), farDist.mul(0.75).add(0.25));
  const mistCol = mix(dayMistCol, nightMistCol, nightW);

  // Subtle warm torch-scattered mist halo rising above the marching S-curve in Night March!
  let torchMistEmissive = vec3(0.0, 0.0, 0.0);
  if (torchField) {
    const mistHalo = torchField.pool
      .mul(exp(max(float(0.0), worldPos.y.sub(13.5)).mul(-0.095)))
      .mul(smoothstep(float(10.0), float(95.0), camDist))
      .mul(mix(float(0.72), float(1.18), mistDrift));
    torchMistEmissive = color(0xc95614).mul(mistHalo).mul(nightW).mul(0.07);
  }

  return { mistAmt, mistCol, torchMistEmissive, mistDrift };
}

/** Exact braided river main-axis X coordinate for a given Z. */
function riverAxisX(z) {
  const u = (z - 1340.0) / 960.0;
  return -245.0 + Math.sin(u * 4.2 + 0.5) * 48.0 - u * 45.0;
}

/**
 * Analytical cross-slope floor relief inside the ±24m S-curve march corridor
 * (base Z-slope + gentle organic valley cross-undulation + sloped left/right embankment rise).
 * Matched 1:1 by `corridorGroundYTSL` so every marching soldier, pike, banner & torch sits 100% flush!
 */
function corridorReliefJS(x, z, absPerp) {
  const corridorY = CORRIDOR_BASE_Y + (z - 1800.0) * CORRIDOR_SLOPE_Z;
  const undul = Math.sin(x * 0.022 + z * 0.015) * 0.16
    + Math.cos(x * 0.041 - z * 0.027 + 1.2) * 0.09;
  const bankT = smooth((absPerp - 11.0) / 23.0);
  const bankRise = bankT * bankT * 1.45;
  return corridorY + undul + bankRise;
}

/**
 * TSL twin of corridorReliefJS. The road takes priority over both basins
 * across the full march width, including the outside of each bend.
 */
function corridorGroundYTSL(wxIn, wzIn) {
  const wx = wxIn.toVar();
  const wz = wzIn.toVar();
  const uClamped = clamp(wz.sub(Z_START).div(Z_SPAN), float(0.0), float(1.0)).toVar();
  const ang = uClamped.sub(0.5).mul(S_FREQ).toVar();
  const curveX = sin(ang).mul(S_AMP);
  const dxdz = cos(ang).mul(S_AMP * S_FREQ / Z_SPAN);
  const perpDist = abs(wx.sub(curveX)).div(length(vec2(float(1.0), dxdz))).toVar();

  const corridorY = float(CORRIDOR_BASE_Y).add(wz.sub(1800.0).mul(CORRIDOR_SLOPE_Z));
  const undul = sin(wx.mul(0.022).add(wz.mul(0.015))).mul(0.16)
    .add(cos(wx.mul(0.041).sub(wz.mul(0.027)).add(1.2)).mul(0.09));
  const bankT = smoothstep(float(11.0), float(34.0), perpDist).toVar();
  const bankRise = bankT.mul(bankT).mul(1.45);
  return corridorY.add(undul).add(bankRise).toVar();
}

/** Sculpted Rohan Foothills, braided river bed, S-curve march floor & distant Misty Mountains. */
function valleyHeightAt(x, z) {
  const u = (z - Z_START) / Z_SPAN;
  const uClamped = clamp01(u);
  const ang = (uClamped - 0.5) * S_FREQ;
  const curveX = S_AMP * Math.sin(ang);
  const dxdz = (S_AMP * S_FREQ / Z_SPAN) * Math.cos(ang);
  const distCurve = Math.abs(x - curveX);
  const perpDist = distCurve / Math.hypot(1.0, dxdz);
  const endDist = Math.max(Z_START - z, z - Z_START - Z_SPAN, 0);
  // Leave a full cell of clearance around the outside files. The same
  // analytic surface also drives the moving torch lights on the CPU.
  if (perpDist <= 30 && endDist <= 30) return corridorReliefJS(x, z, perpDist);
  const corridorY = CORRIDOR_BASE_Y + (z - 1800.0) * CORRIDOR_SLOPE_Z;

  // Base gently rolling valley meadow
  const broad = noise2(x * 0.0022, z * 0.0022) * 8.5 + noise2(x * 0.0062 + 4.1, z * 0.0062 - 2.3) * 3.2;
  const crag = ridged(x * 0.0028, z * 0.0028, 4);
  const meadow = corridorY + 3.2 + broad * 0.46;

  // West hillside and the spur below the overlook.
  const westHill = Math.exp(-(((x + 340) / 210) ** 2) - (((z - 2130) / 230) ** 2)) * (68.0 + 36.0 * crag);
  const swSpur = Math.exp(-(((x + 195) / 145) ** 2) - (((z - 2165) / 155) ** 2)) * (34.0 + 18.0 * crag);

  // 2. East / NE rolling golden-ochre Rohan hills (iconic backdrop behind Pike Forest!)
  const eastHills = Math.exp(-(((x - 355) / 260) ** 2) - (((z - 1720) / 360) ** 2)) * (66.0 + 44.0 * crag);
  const eastKnoll = Math.exp(-(((x - 195) / 135) ** 2) - (((z - 1660) / 160) ** 2)) * (26.0 + 16.0 * crag);
  const seRidge = Math.exp(-(((x - 380) / 240) ** 2) - (((z - 2120) / 220) ** 2)) * (56.0 + 28.0 * crag);

  // 3. Towering Snow-Capped Misty Mountains framing the northern/NW/NE horizon!
  const northDist = Math.max(0, 1400 - z);
  const northRange = northDist > 0
    ? smooth(northDist / 520) * (160.0 + 280.0 * ridged(x * 0.0014, z * 0.0014, 5))
    : 0;
  const nwPeak = Math.exp(-(((x + 640) / 380) ** 2) - (((z - 1220) / 320) ** 2)) * (240.0 + 230.0 * crag);
  const nePeak = Math.exp(-(((x - 680) / 420) ** 2) - (((z - 1260) / 340) ** 2)) * (220.0 + 240.0 * crag);
  const farWestMtn = Math.exp(-(((x + 920) / 420) ** 2) - (((z - 1720) / 560) ** 2)) * (210.0 + 180.0 * crag);
  const farEastMtn = Math.exp(-(((x - 980) / 440) ** 2) - (((z - 1760) / 560) ** 2)) * (205.0 + 190.0 * crag);
  // Ease the foothills down across a broad, irregular valley floor. Long
  // mountain tails otherwise form parallel walls on the shoulders of the road.
  const apron = smooth((Math.abs(x + 28 + broad * 4) - 74) / 310);
  const hills = westHill + swSpur + eastHills + eastKnoll + seRidge;
  const peaks = nwPeak + nePeak + farWestMtn + farEastMtn;
  let y = meadow + northRange + (hills + peaks) * lerp(apron, 1, smooth(endDist / 250));

  // Cut three beds below the same waterline. Their union leaves dry gravel
  // bars between branches and a continuous surface where branches meet.
  const r = x - riverAxisX(z);
  if (Math.abs(r) < 170 && z > 1200 && z < 2400) {
    const t = (z - 1320) / 960;
    const bend = r + 2.8 * noise2(x * 0.026, z * 0.024);
    const bank = Math.min(
      Math.abs(bend - 19 * Math.sin(t * 5.5)) - 11.5 - 2.8 * Math.sin(t * 11),
      Math.abs(bend + 17 - 14 * Math.sin(t * 7.4 + 1.8)) - 6.8,
      Math.abs(bend - 15 - 12 * Math.sin(t * 6.2 + 3.4)) - 7.2,
    );
    const gravel = 14.2 + 0.85 * noise2(x * 0.045, z * 0.032);
    const channel = (1 - smooth((bank + 5) / 10)) * smooth((z - 1310) / 56) * smooth((2290 - z) / 56);
    const floodplain = (1 - smooth((Math.abs(r) - 44) / 126)) * smooth((z - 1200) / 110) * smooth((2400 - z) / 110);
    y = lerp(y, lerp(gravel, 11.25, channel), floodplain);
  }

  // An uneven shoreline and a shallow shelf ease the tarn into the east hills.
  const tarnD = Math.hypot((x - 195) / 88, (z - 1575) / 52);
  if (tarnD < 2.8) {
    const shore = tarnD + 0.13 * noise2(x * 0.023, z * 0.026);
    const basin = lerp(11.4, 14.6, smooth((shore - 0.68) / 0.32));
    y = lerp(basin, y, smooth((tarnD - 1) / 1.8));
  }

  if (perpDist < 120 && endDist < 140) {
    const shoulder = lerp(10, 90, smooth((Math.abs(r) - 42) / 70));
    const road = (1 - smooth((perpDist - 30) / shoulder)) * (1 - smooth((endDist - 30) / 110));
    y = lerp(y, corridorReliefJS(x, z, perpDist), road);
  }

  return Math.max(10.5, y);
}

// =====================================================================
// SCULPTED GEOMETRY BUILDERS (LOW DRAW CALLS, HIGH SILHOUETTE QUALITY!)
// =====================================================================

/** Sculpted Rohan valley & Misty Mountain heightfield (Draw Call 1). */
function buildValleyTerrain(alpineAlb, alpineNrm, earthAlb, clock, cloudShadowAt, ENV_U) {
  // Keep 4 × 5 m cells across the whole march and river, then open the
  // grid out towards the skyline. The mesh still fits a 16-bit index.
  const axis = (lo, hi, step) => {
    const rim = 30;
    const n = (hi - lo) / step;
    return Array.from({ length: n + 2 * rim + 1 }, (_, i) => {
      const k = i - rim;
      const v = lo + k * step;
      if (k < 0) return v - (1380 + lo - rim * step) * (k / rim) ** 2;
      if (k > n) return v + (1380 - hi - rim * step) * ((k - n) / rim) ** 2;
      return v;
    });
  };
  const xs = axis(-400, 304, 4);
  const zs = axis(-520, 520, 5);
  const geo = new THREE.PlaneGeometry(2, 2, xs.length - 1, zs.length - 1);
  const p = geo.attributes.position;
  const uvAttr = geo.attributes.uv;

  for (let i = 0; i < p.count; i++) {
    const x = xs[i % xs.length];
    const z = 1800 + zs[Math.floor(i / xs.length)];
    const y = valleyHeightAt(x, z);
    p.setXYZ(i, x, y, z);
    uvAttr.setXY(i, x * 0.008, z * 0.008);
  }
  geo.computeVertexNormals();

  const mat = new THREE.MeshStandardNodeMaterial({ roughness: 0.92, metalness: 0.03 });
  if (alpineNrm) {
    mat.normalMap = alpineNrm;
    mat.normalScale = new THREE.Vector2(1.15, 1.15);
  }

  const nightW = ENV_U ? ENV_U.nightU : float(0.0);
  const cShad = cloudShadowAt ? cloudShadowAt(positionWorld.xz, clock) : float(1.0);
  const steep = float(1).sub(smoothstep(float(0.45), float(0.86), normalWorld.y));
  const biomePatch = mx_noise_float(positionWorld.xz.mul(0.0024).add(vec2(3.1, -6.4))).mul(0.5).add(0.5);
  const macro = mx_noise_float(positionWorld.xz.mul(0.0052)).mul(0.5).add(0.5);
  const micro = mx_noise_float(positionWorld.xz.mul(0.028)).mul(0.5).add(0.5);
  const gullyVar = mx_noise_float(positionWorld.xz.mul(0.013).add(vec2(-7.8, 4.3))).mul(0.5).add(0.5);
  const rockHeight = smoothstep(float(86.0), float(178.0), positionWorld.y);
  const snowNoise = mx_noise_float(positionWorld.xz.mul(0.0055)).mul(48.0);
  const snowLine = smoothstep(float(166.0), float(272.0), positionWorld.y.add(snowNoise))
    .mul(smoothstep(float(0.30), float(0.72), normalWorld.y));

  // Trampled muddy umber war-road along the S-curve army column + wet shingle river/tarn margins
  const torchField = torchPoolFieldTSL(positionWorld, ENV_U);
  const angle = clamp(positionWorld.z.sub(Z_START).div(Z_SPAN), 0, 1).sub(0.5).mul(S_FREQ);
  const slope = cos(angle).mul(S_AMP * S_FREQ / Z_SPAN);
  const across = torchField.distCurve.div(length(vec2(float(1), slope)));
  const onTrack = float(1).sub(smoothstep(float(11), float(27), across)).mul(torchField.corridorLon);
  const trackCore = float(1).sub(smoothstep(float(4.5), float(16), across)).mul(torchField.corridorLon);
  // Keep low meadows at the downhill end of the road out of the wet shingle.
  const riverU = positionWorld.z.sub(1340).div(960);
  const riverX = sin(riverU.mul(4.2).add(0.5)).mul(48).sub(245).sub(riverU.mul(45));
  const riverBank = float(1).sub(smoothstep(float(40), float(58), abs(positionWorld.x.sub(riverX))));
  const tarnDist = length(positionWorld.xz.sub(vec2(195, 1575)).div(vec2(88, 52)));
  const tarnBank = float(1).sub(smoothstep(float(0.95), float(1.2), tarnDist));
  const wetShore = float(1).sub(smoothstep(float(12.6), float(14.8), positionWorld.y))
    .mul(max(riverBank, tarnBank)).mul(float(1).sub(onTrack));

  const texG = earthAlb ? texture(earthAlb, positionWorld.xz.mul(0.011)).rgb : vec3(0.42, 0.39, 0.31);
  const texR = alpineAlb
    ? texture(alpineAlb, vec2(positionWorld.x.add(positionWorld.z).mul(0.0062), positionWorld.y.mul(0.0078))).rgb
    : vec3(0.32, 0.35, 0.38);

  // Rich v15 NZ Glenorchy / Rohan earthy multi-biome palette (olive-green meadows, muddy umber-brown soil,
  // warm golden-russet highland tussock & wet dark rocky shale — ZERO sterile monochrome grey!):
  const nzOliveMeadow = mix(color(0x22341d), color(0x455833), macro.mul(0.62).add(micro.mul(0.38)))
    .mul(texG.g.mul(0.72).add(0.58));
  const muddyUmberSoil = mix(color(0x3a2f20), color(0x624e35), macro.mul(0.58).add(gullyVar.mul(0.42)))
    .mul(texG.r.mul(0.72).add(0.56));
  const russetTussock = mix(color(0x52482c), color(0x826c42), macro.mul(0.68).add(micro.mul(0.32)))
    .mul(texG.r.mul(0.68).add(0.60));

  // Blend rich olive valley floor -> earthy umber patches -> rolling russet-ochre highland slopes
  const floorEarth = mix(nzOliveMeadow, muddyUmberSoil, biomePatch.mul(0.54).add(gullyVar.mul(0.18)));
  const hillElev = smoothstep(float(17.5), float(64.0), positionWorld.y);
  const tussockMix = clamp(hillElev.mul(0.66).add(macro.mul(0.34)).sub(biomePatch.mul(0.14)), float(0.0), float(1.0));
  let surfCol = mix(floorEarth, russetTussock, tussockMix);

  // Wet dark shingle & muddy umber bank along the braided river & tarn shoreline
  const riverShingle = mix(color(0x28231c), color(0x41392d), micro).mul(texG.r.mul(0.5).add(0.6));
  surfCol = mix(surfCol, riverShingle, wetShore.mul(0.76));

  // Churned dark umber-brown trampled war-road under the 2,400 marching Uruk-hai
  const trampledMud = mix(color(0x1f1913), color(0x362b1f), micro.mul(0.65).add(gullyVar.mul(0.35)))
    .mul(texG.r.mul(0.58).add(0.52));
  surfCol = mix(surfCol, trampledMud, onTrack.mul(0.84));

  // Wet dark rocky umber-shale on hillside crags transitioning to weathered Methedras alpine slate on high peaks
  const darkShale = mix(color(0x232220), color(0x3d3933), texR.r.mul(0.75).add(micro.mul(0.25)))
    .mul(vec3(0.92, 0.90, 0.85));
  const methedrasSlate = mix(texR.mul(vec3(0.62, 0.68, 0.72)), color(0x3f4e57), float(0.42));
  const cragRock = mix(darkShale, methedrasSlate, rockHeight);
  // Subtle olive moss & earthy scree clinging to flatter rocky ledges below tree line
  const rockMoss = smoothstep(float(0.58), float(0.88), normalWorld.y).mul(float(1.0).sub(rockHeight));
  const cragFinal = mix(cragRock, color(0x3b482b), rockMoss.mul(0.38));
  surfCol = mix(surfCol, cragFinal, max(steep, rockHeight));

  // Crisp snow-capped Misty Mountain peaks with glacial blue shadow hint
  surfCol = mix(surfCol, color(0xcad6de), snowLine.mul(0.88));

  // Rain-slick dynamic roughness: dry tussock matte, churned mud puddles & wet dark shale glistening at night!
  const puddleNoise = smoothstep(float(0.46), float(0.76), micro.mul(0.6).add(gullyVar.mul(0.4)));
  const mudWetness = max(trackCore.mul(0.72), wetShore.mul(0.82)).mul(puddleNoise.mul(0.65).add(0.35));
  const shaleWetness = max(steep, rockHeight.mul(0.5)).mul(nightW.mul(0.65).add(0.18));
  const wetGloss = clamp(max(mudWetness, shaleWetness).add(nightW.mul(0.28)), float(0.0), float(0.88));
  mat.roughnessNode = mix(float(0.93), float(0.28), wetGloss);

  // Night storm darkening + layered atmospheric valley mist + traveling warm flickering torch-glow pools!
  const nightMul = mix(float(1.0), float(0.40), nightW);
  const mist = valleyMistLayersTSL(positionWorld, clock, ENV_U, torchField);
  const litGround = surfCol.mul(cShad).mul(nightMul);
  mat.colorNode = mix(litGround, mist.mistCol, mist.mistAmt);

  // Warm amber torchlight pools reflecting across the wet muddy war-road & flanking rocky shale at night!
  const mudGlintBoost = float(1.0).add(trackCore.mul(0.55)).add(puddleNoise.mul(0.35));
  const torchGroundPool = mix(color(0xd84e0e), color(0xff8c2e), torchField.pool.min(1.0))
    .mul(torchField.pool)
    .mul(mudGlintBoost)
    .mul(nightW)
    .mul(0.16);
  mat.emissiveNode = torchGroundPool.add(mist.torchMistEmissive);

  const mesh = new THREE.Mesh(geo, mat);
  mesh.receiveShadow = true;
  mesh.frustumCulled = false;
  return mesh;
}

/** Braided Shimmering Silver Valley River (3 intertwining channels) + Silver Tarn (Draw Call 2). */
function buildBraidedSilverRiver(clock, cloudShadowAt, ENV_U) {
  const parts = [];
  const waterY = 12.6;

  // One upward-facing strip extends under the dry banks. The terrain
  // exposes the three branches without overlapping faces at confluences.
  const river = new THREE.PlaneGeometry(112, 1040, 1, 80);
  river.rotateX(-Math.PI * 0.5);
  const p = river.attributes.position;
  for (let i = 0; i < p.count; i++) {
    const z = 1800 + p.getZ(i);
    p.setXYZ(i, riverAxisX(z) + p.getX(i), waterY, z);
  }
  parts.push(river);

  // Hide the perimeter beyond even the outermost coves in the tarn shelf.
  const tarnGeo = new THREE.CircleGeometry(1, 40);
  tarnGeo.rotateX(-Math.PI * 0.5);
  tarnGeo.scale(102, 1, 61);
  tarnGeo.translate(195, waterY, 1575);
  parts.push(tarnGeo);

  const geo = mergeGeos(parts);
  const mat = new THREE.MeshStandardNodeMaterial({
    roughness: 0.24,
    metalness: 0.12,
  });

  const cShad = cloudShadowAt ? cloudShadowAt(positionWorld.xz, clock) : float(1.0);
  const rFlowA = mx_noise_float(vec3(positionWorld.x.mul(0.085), positionWorld.z.mul(0.048).sub(clock.mul(0.72)), clock.mul(0.20)))
    .mul(0.5).add(0.5);
  const rFlowB = mx_noise_float(vec3(positionWorld.x.mul(0.22).add(3.1), positionWorld.z.mul(0.14).sub(clock.mul(1.25)), clock.mul(0.32)))
    .mul(0.5).add(0.5);
  const ripple = rFlowA.mul(0.65).add(rFlowB.mul(0.35));
  const vDir = normalize(cameraPosition.sub(positionWorld));
  const fres = float(1.0).sub(max(float(0.0), vDir.y)).max(0.0001).pow(2.3);
  const nightW = ENV_U ? ENV_U.nightU : float(0.0);
  const skyRefl = mix(color(0x9fb4bd), color(0x2e4c76), nightW);
  const deepCol = mix(color(0x24343c), color(0x091220), nightW);
  let waterCol = mix(deepCol, skyRefl, clamp(fres.mul(0.78).add(0.26).add(ripple.mul(0.14)), float(0.24), float(0.96))).mul(cShad);

  // Subtle warm torchlight shimmer across river bends near the night march column + valley mist blend
  const torchField = torchPoolFieldTSL(positionWorld, ENV_U);
  const mist = valleyMistLayersTSL(positionWorld, clock, ENV_U, torchField);
  waterCol = mix(waterCol, mist.mistCol, mist.mistAmt.mul(0.85));
  mat.colorNode = waterCol;
  mat.roughnessNode = mix(float(0.18), float(0.34), ripple);
  mat.emissiveNode = color(0xe86e1c).mul(torchField.pool).mul(ripple.mul(0.8).add(0.4)).mul(fres.mul(0.65).add(0.35)).mul(nightW).mul(0.28);

  const mesh = new THREE.Mesh(geo, mat);
  mesh.frustumCulled = false;
  mesh.renderOrder = 2;
  return mesh;
}

/** Scattered craggy mossy dark volcanic shale boulders across the Rohan hillsides (Draw Call 3). */
function buildValleyBoulders(alpineAlb, clock, cloudShadowAt, ENV_U) {
  // Cut an oblique bedding plane and a broken shoulder into the same closed hull.
  const geo = new THREE.IcosahedronGeometry(1.0, 2);
  const gp = geo.attributes.position;
  for (let i = 0; i < gp.count; i++) {
    const vx = gp.getX(i);
    const vy = gp.getY(i);
    const vz = gp.getZ(i);
    const chip = noise2(vx * 4.7 + vy, vz * 4.7 - vy);
    const r = 0.94 + 0.18 * noise2(vx * 2.2 + 1.3, vz * 2.2 - vy * 1.6) + 0.06 * chip;
    const x = Math.min(vx * r, 0.74 - vz * 0.26 - vy * 0.15);
    const z = vz * r + vx * 0.14;
    const bed = 0.62 + x * 0.19 - z * 0.11 - (z + x * 0.4 > 0.24 ? 0.18 : 0);
    const y = Math.min(vy * r, bed + chip * 0.055, 0.98 - x * 0.65 + z * 0.28);
    gp.setXYZ(i, x * 1.22, y, z * 0.94);
    geo.attributes.uv.setY(i, y);
  }
  geo.computeVertexNormals();

  const mat = new THREE.MeshStandardNodeMaterial({ roughness: 0.88, metalness: 0.05 });
  const nightW = ENV_U ? ENV_U.nightU : float(0.0);
  const cShad = cloudShadowAt ? cloudShadowAt(positionWorld.xz, clock) : float(1.0);
  const topMoss = smoothstep(float(0.52), float(0.90), normalWorld.y);
  const texR = alpineAlb
    ? mix(texture(alpineAlb, vec2(positionWorld.x.add(positionWorld.z), positionWorld.y).mul(0.12)).rgb,
      texture(alpineAlb, positionWorld.xz.mul(0.12)).rgb, topMoss)
    : vec3(0.34, 0.37, 0.39);
  const lichenNoise = mx_noise_float(positionWorld.xz.mul(0.18)).mul(0.5).add(0.5);
  const baseMud = float(1.0).sub(smoothstep(float(0.08), float(0.40), uv().y));

  // Dark wet NZ volcanic shale with earthy umber soil staining at base & olive moss/lichen crowns
  const darkShale = mix(color(0x222325), color(0x3b3833), texR.r.mul(0.8).add(0.2));
  const mossCol = mix(color(0x3a4a29), color(0x5e583b), lichenNoise);
  let rockCol = mix(darkShale, mossCol, topMoss.mul(lichenNoise).mul(0.74));
  rockCol = mix(rockCol, color(0x2d241a), baseMud.mul(0.55));

  const nightMul = mix(float(1.0), float(0.38), nightW);
  const torchField = torchPoolFieldTSL(positionWorld, ENV_U);
  const mist = valleyMistLayersTSL(positionWorld, clock, ENV_U, torchField);
  mat.colorNode = mix(rockCol.mul(cShad).mul(nightMul), mist.mistCol, mist.mistAmt);
  mat.roughnessNode = mix(float(0.88), float(0.40), nightW.mul(0.75).add(baseMud.mul(0.25)));
  mat.emissiveNode = color(0xe0641a).mul(torchField.pool).mul(nightW).mul(0.24).add(mist.torchMistEmissive);

  const N = 260;
  const inst = new THREE.InstancedMesh(geo, mat, N);
  const rng = makeRng(44109);
  const m = new THREE.Matrix4();
  const q = new THREE.Quaternion();
  const vPos = new THREE.Vector3();
  const vSc = new THREE.Vector3();
  const eul = new THREE.Euler();

  let placed = 0;
  const up = new THREE.Vector3(0, 1, 0);
  const normal = new THREE.Vector3();
  const slope = new THREE.Quaternion();
  function placeRock(x, y, z) {
    // Fit the underside to the terrain across the footprint, then apply local yaw and tilt.
    const d = Math.min(vSc.x, vSc.z) * 0.7;
    normal.set(valleyHeightAt(x - d, z) - valleyHeightAt(x + d, z), 2 * d,
      valleyHeightAt(x, z - d) - valleyHeightAt(x, z + d)).normalize();
    q.setFromEuler(eul).premultiply(slope.setFromUnitVectors(up, normal));
    vPos.set(x, y - vSc.y * 0.16, z);
    inst.setMatrixAt(placed++, m.compose(vPos, q, vSc));
  }

  // Foreground boulders framing the valley overlook.
  const heroRocks = [
    [-212, 2046, 5.2], [-256, 2052, 6.4], [-224, 2018, 3.8],
    [-268, 2028, 7.5], [-186, 2032, 3.6], [-245, 1995, 4.4],
  ];
  for (const [hx, hz, hs] of heroRocks) {
    eul.set((rng() - 0.5) * 0.25, rng() * Math.PI * 2, (rng() - 0.5) * 0.25);
    vSc.set(hs * 1.2, hs * 0.85, hs * 1.1);
    placeRock(hx, valleyHeightAt(hx, hz), hz);
  }

  for (let i = 0; i < N * 5 && placed < N; i++) {
    const x = (rng() * 2 - 1) * 520;
    const z = 1420 + rng() * 820;
    const u = clamp01((z - Z_START) / Z_SPAN);
    const curve = curveAtJS(u);
    // Measure clearance perpendicular to the road, including its steep bends.
    if (Math.abs(x - curve.x) * curve.rightX < 38) continue;
    if (Math.abs(x - riverAxisX(z)) < 46) continue;
    const ty = valleyHeightAt(x, z);
    if (ty < 16.5 || ty > 140) continue;
    const sc = 1.6 + Math.pow(rng(), 1.5) * 6.8;
    eul.set((rng() - 0.5) * 0.35, rng() * Math.PI * 2, (rng() - 0.5) * 0.35);
    vSc.set(sc * (0.85 + rng() * 0.55), sc * (0.55 + rng() * 0.45), sc * (0.85 + rng() * 0.55));
    placeRock(x, ty, z);
  }
  inst.count = placed;
  inst.frustumCulled = false;
  inst.receiveShadow = true;
  return inst;
}

/** Deep muted ancient NZ olive/pine foreground tree canopies below the Valley overlook (Draw Call 4). */
function buildForegroundTrees(clock, cloudShadowAt, ENV_U) {
  const parts = [];
  const shape = makeRng(84217);
  const up = new THREE.Vector3(0, 1, 0);
  function limb(a, b, root, tip) {
    const axis = b.clone().sub(a);
    const g = new THREE.CylinderGeometry(tip, root, axis.length(), 6, 1, true);
    g.applyQuaternion(new THREE.Quaternion().setFromUnitVectors(up, axis.normalize()));
    g.translate((a.x + b.x) / 2, (a.y + b.y) / 2, (a.z + b.z) / 2);
    g.attributes.uv.array.fill(0);
    parts.push(g);
  }

  // Forked trunk and overlapping sprays share one material. UV stores foliage mask and exposure.
  const fork = new THREE.Vector3(0.23, 2.1, -0.16);
  const leader = new THREE.Vector3(-0.26, 6.4, 0.22);
  limb(new THREE.Vector3(0, -1.35, 0), fork, 0.55, 0.29);
  limb(fork, leader, 0.31, 0.09);
  for (const az of [0.4, 2.3, 4.7]) {
    limb(new THREE.Vector3(Math.cos(az) * 1.08, -1.15, Math.sin(az) * 1.08), fork, 0.32, 0.12);
  }
  const positions = [], tags = [], indices = [];
  function spray(center, radius, az) {
    const start = positions.length / 3;
    const { x, y, z } = center;
    const exposure = clamp01(y / 7.5);
    positions.push(x + Math.cos(az) * radius * 0.31, y + radius * 0.82, z + Math.sin(az) * radius * 0.31,
      x, y - radius * 0.57, z);
    tags.push(1, exposure, 1, exposure * 0.19);
    // Uneven, drooping edges break up the outline at the ends of individual boughs.
    for (let k = 0; k < 12; k++) {
      const angle = az + (k + shape() * 0.42) * Math.PI / 6;
      const reach = radius * (0.68 + shape() * 0.48);
      const lift = 0.28 * Math.cos(angle - az) + (shape() - 0.5) * 0.53;
      positions.push(x + Math.cos(angle) * reach, y + lift * radius, z + Math.sin(angle) * reach);
      tags.push(1, exposure * (0.55 + shape() * 0.39));
      const a = start + 2 + k, b = start + 2 + (k + 1) % 12;
      indices.push(start, b, a, start + 1, a, b);
    }
  }
  for (let j = 0; j < 8; j++) {
    const az = j * 2.4 + shape() * 0.4;
    const base = fork.clone().lerp(leader, j / 8);
    const reach = 2.75 - j * 0.19 + shape() * 0.48;
    const tip = base.clone().add(new THREE.Vector3(Math.cos(az) * reach, 1.2 + shape() * 0.6, Math.sin(az) * reach));
    limb(base, tip, 0.18 - j * 0.01, 0.058);
    spray(tip, 1.75 - j * 0.065, az);
    for (const side of [-1, 1]) {
      const dir = az + side * (0.78 + shape() * 0.5);
      const tuft = tip.clone().add(new THREE.Vector3(Math.cos(dir) * 1.25, shape() - 0.36, Math.sin(dir) * 1.25));
      spray(tuft, 1.05 + shape() * 0.52, dir);
    }
  }
  spray(leader, 1.86, 1.2);
  const foliage = new THREE.BufferGeometry();
  foliage.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  foliage.setAttribute('uv', new THREE.Float32BufferAttribute(tags, 2));
  foliage.setIndex(indices);
  const geo = mergeGeos([...parts, foliage]);

  const mat = new THREE.MeshStandardNodeMaterial({ roughness: 0.92, metalness: 0.0 });
  const nightW = ENV_U ? ENV_U.nightU : float(0.0);
  const cShad = cloudShadowAt ? cloudShadowAt(positionWorld.xz, clock) : float(1.0);
  const cVar = mx_noise_float(positionWorld.xz.mul(0.025)).mul(0.5).add(0.5);
  const crown = uv().y.mul(smoothstep(float(-0.25), float(0.85), normalWorld.y));
  const fleck = mx_noise_float(positionWorld.mul(1.65)).mul(0.32).add(0.95);
  const baseGreen = mix(color(0x152214), color(0x283a20), cVar);
  const crownTint = mix(color(0x3a4b2c), color(0x4c4a2b), cVar);
  const nightMul = mix(float(1.0), float(0.30), nightW);
  const mist = valleyMistLayersTSL(positionWorld, clock, ENV_U, null);
  const leaves = mix(baseGreen, crownTint, crown.mul(0.82)).mul(fleck);
  const bark = mix(color(0x221b16), color(0x403326), cVar);
  const treeCol = mix(bark, leaves, uv().x).mul(cShad).mul(nightMul);
  mat.colorNode = mix(treeCol, mist.mistCol, mist.mistAmt);

  const N = 120;
  const inst = new THREE.InstancedMesh(geo, mat, N);
  const rng = makeRng(88123);
  const [cameraX, , cameraZ] = MARCH_PRESETS.valley.pos;
  const m = new THREE.Matrix4();
  const q = new THREE.Quaternion();
  const vPos = new THREE.Vector3();
  const vSc = new THREE.Vector3();
  const eul = new THREE.Euler();

  let placed = 0;
  for (let i = 0; i < N * 6 && placed < N; i++) {
    // Cluster lush dark-olive NZ trees along the foreground hillside apron below Valley camera!
    const x = -340 + rng() * 340;
    const z = 1915 + rng() * 205;
    if (Math.hypot(x - cameraX, z - cameraZ) < 34) continue;
    const u = clamp01((z - Z_START) / Z_SPAN);
    const curve = curveAtJS(u);
    if (Math.abs(x - curve.x) * curve.rightX < 38) continue;
    if (Math.abs(x - riverAxisX(z)) < 36) continue;
    const ty = valleyHeightAt(x, z);
    if (ty < 13.5 || ty > 66) continue;
    // Reject steep cuts where the uphill side would swallow the lower branches.
    const dx = valleyHeightAt(x + 3, z) - valleyHeightAt(x - 3, z);
    const dz = valleyHeightAt(x, z + 3) - valleyHeightAt(x, z - 3);
    if (Math.hypot(dx, dz) > 4.2) continue;
    const sc = 1.15 + rng() * 1.15;
    eul.set(0, rng() * Math.PI * 2, 0);
    q.setFromEuler(eul);
    vPos.set(x, ty, z); // The flared trunk extends below its terrain anchor at every scale.
    vSc.set(sc * (0.9 + rng() * 0.35), sc * (0.85 + rng() * 0.35), sc * (0.9 + rng() * 0.35));
    inst.setMatrixAt(placed++, m.compose(vPos, q, vSc));
  }
  inst.count = placed;
  inst.frustumCulled = false;
  return inst;
}

/** Instanced Stormy Diagonal Midnight Rain Streaks around Camera (activates in Night March — 1 draw call!). */
function buildMidnightRainStreaks(clock, ENV_U) {
  const N = 1800;
  const rng = makeRng(99371);
  const seeds = new Float32Array(N * 4);
  for (let i = 0; i < N; i++) {
    seeds[i * 4 + 0] = rng();
    seeds[i * 4 + 1] = rng();
    seeds[i * 4 + 2] = rng();
    seeds[i * 4 + 3] = rng();
  }

  const rainU = uniform(0.0);
  const geo = new THREE.PlaneGeometry(0.020, 1.55);
  const aSeed = instancedBufferAttribute(new THREE.InstancedBufferAttribute(seeds, 4));

  const mat = new THREE.MeshBasicNodeMaterial({
    transparent: true,
    depthWrite: false,
    side: THREE.DoubleSide,
    blending: THREE.AdditiveBlending,
    fog: false,
  });

  const box = vec3(36.0, 20.0, 36.0);
  const corner = cameraPosition.sub(box.mul(0.5));
  const gust = sin(clock.mul(0.85)).mul(0.055);
  const windX = float(-0.32).add(gust); // bold ~18° stormy gale diagonal slant matching torch flames!
  const windZ = float(0.10);
  const fallSpeed = aSeed.w.mul(8.5).add(18.5);
  // Slanted wind-driven storm rain (-X gale push, rapid downward fall)
  const motion = vec3(
    clock.mul(fallSpeed.mul(windX)),
    clock.mul(fallSpeed).negate(),
    clock.mul(fallSpeed.mul(windZ)),
  );
  const center = mod(aSeed.xyz.mul(box).add(motion).sub(corner), box).add(corner);

  // Billboard streak horizontally toward camera while preserving its windswept stormy diagonal slant!
  const toCam = cameraPosition.sub(center);
  const horiz = vec2(toCam.x, toCam.z);
  const hLen = length(horiz).max(0.001);
  const fwdXZ = horiz.div(hLen);
  const rightAxis = vec3(fwdXZ.y, float(0.0), fwdXZ.x.negate());
  const rainDir = normalize(vec3(windX, float(1.0), windZ));

  const activeScale = smoothstep(float(0.0), float(0.15), rainU);
  const widthScale = mix(float(0.82), float(1.45), aSeed.w).mul(activeScale);
  const lenScale = aSeed.w.mul(0.75).add(0.70).mul(activeScale);
  mat.positionNode = center
    .add(rightAxis.mul(positionLocal.x.mul(widthScale)))
    .add(rainDir.mul(positionLocal.y.mul(lenScale)));

  const d = length(toCam);
  const distFade = smoothstep(float(1.2), float(3.8), d).mul(smoothstep(float(20.5), float(7.5), d));
  // Motion-blurred cinema shutter taper: bright falling droplet head near uv.y = 0.2, silky tapered wake upward!
  const vHead = smoothstep(float(0.0), float(0.18), uv().y);
  const vTail = smoothstep(float(1.0), float(0.16), uv().y).max(0.0001).pow(1.35);
  const hSoft = smoothstep(float(0.0), float(0.45), uv().x).mul(smoothstep(float(1.0), float(0.55), uv().x));
  const streakA = vHead.mul(vTail).mul(hSoft).mul(distFade).mul(rainU).mul(0.42);

  // Dual-tone cinematic storm rain: warm amber-gold glints where rain slashes past marching torches,
  // cold stormy silver-blue overhead & across the outer valley darkness!
  const rainTorch = torchPoolFieldTSL(center, ENV_U);
  const coldRain = mix(vec3(0.46, 0.72, 1.02), vec3(0.82, 0.94, 1.12), aSeed.w);
  const warmRain = vec3(1.22, 0.74, 0.34);
  const torchHit = clamp(rainTorch.pool.mul(0.95), float(0.0), float(0.82));
  const rainCol = mix(coldRain, warmRain, torchHit);
  mat.colorNode = vec4(rainCol.mul(streakA), streakA);

  const inst = new THREE.InstancedMesh(geo, mat, N);
  const idM = new THREE.Matrix4();
  for (let i = 0; i < N; i++) inst.setMatrixAt(i, idM);
  inst.frustumCulled = false;
  inst.renderOrder = 8;

  return { mesh: inst, rainU };
}

// =====================================================================
// MAIN BUILDER: HELM'S DEEP MARCH CORRIDOR EXPERIENCE
// =====================================================================
export function createHelmsDeepMarch({
  clock,
  alpineAlb,
  alpineNrm,
  earthAlb,
  soldierTorchPosNodeFn,
  cloudShadowAt,
  ENV_U: sceneEnv,
}) {
  const torchPools = Array.from({ length: 4 }, () => uniform(new THREE.Vector4(0, 0, 0, 0)));
  const ENV_U = { ...sceneEnv, nightU: sceneEnv?.nightU ?? float(0), torchPools };
  const group = new THREE.Group();
  group.name = 'HelmsDeepMarchCorridor';
  // Keep `group.visible = true` ALWAYS so torchSystem's 4 PointLights stay registered in WebGPU LightsNode
  // (intensity = 0 when inactive -> ZERO 50s scene-wide PBR shader recompilation on March toggle!).
  const visualRoot = new THREE.Group();
  visualRoot.name = 'HelmsDeepMarchVisuals';
  visualRoot.visible = false;
  group.add(visualRoot);

  visualRoot.add(
    buildValleyTerrain(alpineAlb, alpineNrm, earthAlb, clock, cloudShadowAt, ENV_U),
    buildBraidedSilverRiver(clock, cloudShadowAt, ENV_U),
    buildValleyBoulders(alpineAlb, clock, cloudShadowAt, ENV_U),
    buildForegroundTrees(clock, cloudShadowAt, ENV_U),
  );

  const marchTorches = [];
  const keys = roster(false, 'muster');
  const rng = makeRng(61904);
  for (let soldierId = 0; soldierId < MARCH_COUNT; soldierId++) {
    if (keys[unitOf(soldierId, 0, false, 'muster')] !== 'uruk_torch') continue;
    const { x, y, z } = roadSoldierJS(soldierId, 0);
    const flameW = 0.36 + rng() * 0.11;
    const scale = 1 + (seed(soldierId + 4099) + seed(soldierId + 7919) - 1) * 0.034;
    marchTorches.push({
      soldierId, x, y: 2.145 * scale, z, groundY: y, scale, flameW,
      flameH: flameW * (2.15 + rng() * 0.25), phase: rng() * 2 * Math.PI,
    });
  }

  const lightBaseIntensity = 32;
  const torchSystem = createTorchSystem({
    torches: marchTorches,
    clock,
    // The baked bearer owns the fixture. Static-root sparks would stay
    // behind on the road when their bearer moves.
    fixtureCount: 0,
    emberCount: 0,
    lightPoolSize: torchPools.length,
    lightDistance: 12,
    lightDecay: 2,
    lightBaseIntensity,
    groundGlowScale: 0.50,
    windVec: [-0.30, 0.10],
    soldierTorchPosNodeFn,
    soldierGroundYNodeFn: roadGround,
  });
  group.add(torchSystem.group);

  // Midnight Rain Streaks (only visible in Night March!)
  const rain = buildMidnightRainStreaks(clock, ENV_U);
  rain.mesh.visible = false;
  visualRoot.add(rain.mesh);

  // The shader samples the animated bowl. For selecting and moving the
  // four point lights, rotate its mean walk offset with the same bearer.
  let curAnimT = 0;
  const evalTorchPos = (i, outX, outY, outZ) => {
    const { soldierId, scale } = marchTorches[i];
    const { x, y, z } = roadSoldierJS(soldierId, curAnimT);
    const [c, s] = roadHeadingJS(x, z);
    outX[i] = x + (0.36 * c - 0.53 * s) * scale;
    outY[i] = y + 2.145 * scale;
    outZ[i] = z + (-0.36 * s - 0.53 * c) * scale;
  };

  function updateTorches(intensity, camera, animT) {
    curAnimT = animT;
    torchSystem.update(intensity, camera, animT, !!camera, evalTorchPos);
    for (let i = 0; i < torchPools.length; i++) {
      const light = torchSystem.lights[i];
      const { x, y, z } = light.position;
      torchPools[i].value.set(x, y, z, light.intensity / lightBaseIntensity);
    }
  }

  let activeMode = null; // null | 'valley' | 'pikes' | 'night'

  function setMode(mode) {
    activeMode = mode === 'valley' || mode === 'pikes' || mode === 'night' ? mode : null;
    visualRoot.visible = activeMode !== null;
    if (!visualRoot.visible) {
      rain.mesh.visible = false;
      rain.rainU.value = 0;
      updateTorches(0, null, 0);
    }
  }

  function update(animT, camera, torchIntensity, rainIntensity) {
    if (!activeMode) {
      visualRoot.visible = false;
      rain.mesh.visible = false;
      updateTorches(0, null, animT);
      return;
    }
    visualRoot.visible = true;

    const rVal = Math.max(0, Math.min(1, rainIntensity));
    rain.rainU.value = rVal;
    rain.mesh.visible = rVal > 0.01;

    updateTorches(soldierTorchPosNodeFn ? torchIntensity : 0, camera, animT);
  }

  return {
    group,
    groundHeight: valleyHeightAt,
    dispose() {
      group.removeFromParent();
      const owned = new Set();
      group.traverse(o => {
        if (o.isInstancedMesh) owned.add(o);
        if (o.geometry) owned.add(o.geometry);
        if (Array.isArray(o.material)) o.material.forEach(m => owned.add(m));
        else if (o.material) owned.add(o.material);
      });
      for (const resource of owned) resource?.dispose?.();
    },
    presets: MARCH_PRESETS,
    setMode,
    getMode: () => activeMode,
    update,
    torchSystem,
    rain,
  };
}
