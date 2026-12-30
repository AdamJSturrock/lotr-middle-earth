// Film-Grade Isengard Landscape Module for public/crossing/muster.mjs (Three.js WebGPU / TSL)
//
// Exports:
//   1. buildIsengardDamAndWater({
//        damStoneAlb, damStoneNrm, timberAlb, smokeTex,
//        clock, sunDirU, nightU, cloudShadowNode,
//        getTerrainHeight, riverCurve,
//        water, env,   // optional Sierra water state (sierraWater.mjs) and ENV_U sky uniforms
//      })
//      -> THREE.Group with .userData.update(dt, t)
//
//   2. buildFangornForestAndStumps({
//        barkAlb, timberAlb, foliageTex, smokeTex,
//        clock, sunDirU, nightU, cloudShadowNode,
//        getTerrainHeight, riverIsenDist,
//      })
//      -> THREE.Group with .userData.update(dt, t), .userData.updateLod(camera, height) and .userData.setCinema(enabled)
//
// Architecture:
//   - Zero React/Next/DOM-required crashes (graceful headless fallback for CanvasTextures).
//   - 100% deterministic PRNG (zero Math.random).
//   - The tree lab's recipe ladders in camera-relative instanced buckets.

import { forestCardBatch } from './forestImpostors.mjs';
import { fangornTemplates } from './fangornTemplates.mjs';
import { FANGORN_REACH_M, FANGORN_SPECIES, FANGORN_BELTS } from './forestSpecies.mjs';
import { FIR, forestPalette, OLD } from './atlasWoodlands.mjs';
import { buildGrownForest, realmTint } from './grownTrees.mjs';
import { WORLD_KM_TO_M } from './middleEarthTerrain.mjs';
import { THREE } from '../vendor/crossing-cf7c979f.mjs';
import { bindSierraMaterial, createSierraWaterMaterial } from './sierraWater.mjs';

const {
  uniform, float, vec2, vec3, vec4, color, mix, max, min, clamp, smoothstep,
  sin, cos, abs, length, dot, pow, exp, sqrt, fract, normalize, reflect,
  mx_noise_float, positionWorld, positionLocal, normalWorld, normalWorldGeometry,
  cameraPosition, cameraViewMatrix, transformNormalByViewMatrix, uv, texture,
  instancedBufferAttribute, attribute,
} = THREE.TSL;

// =====================================================================
// SHARED CONSTANTS, DETERMINISTIC MATH & GEOMETRY UTILITIES
// =====================================================================

const DAM_ORIGIN = { x: 690, y: 48, z: -610 };
const DAM_YAW = -0.72;
const DAM_COS = Math.cos(DAM_YAW);
const DAM_SIN = Math.sin(DAM_YAW);
const RESERVOIR_LOCAL_Y = 56.0; // World Y = 48 + 56 = 104m
const RESERVOIR_WORLD_Y = DAM_ORIGIN.y + RESERVOIR_LOCAL_Y;

const DEFAULT_SUN_DIR = new THREE.Vector3(-0.34, 0.16, -0.92).normalize();
// Diagonal valley wind direction (matches Isengard smelter smoke drift)
const WIND_WORLD_X = 0.78;
const WIND_WORLD_Z = 0.62;

export const DEFAULT_RIVER_ISEN_CURVE = new THREE.CatmullRomCurve3([
  new THREE.Vector3(622, 0, -495),
  new THREE.Vector3(646, 0, -305),
  new THREE.Vector3(668, 0, -65),
  new THREE.Vector3(652, 0, 205),
  new THREE.Vector3(555, 0, 465),
  new THREE.Vector3(405, 0, 740),
  new THREE.Vector3(255, 0, 1095),
  new THREE.Vector3(420, 0, 1540),
  new THREE.Vector3(295, 0, 2100),
  new THREE.Vector3(465, 0, 2650),
]);

const DEFAULT_RIVER_SAMPLES = DEFAULT_RIVER_ISEN_CURVE.getPoints(96).map((v) => [v.x, v.z]);

/** Fast piecewise-linear River Isen centerline X at world Z (monotonic south along East flank). */
function riverCenterXAtZ(z) {
  const n = DEFAULT_RIVER_SAMPLES.length;
  if (z <= DEFAULT_RIVER_SAMPLES[0][1]) return DEFAULT_RIVER_SAMPLES[0][0];
  if (z >= DEFAULT_RIVER_SAMPLES[n - 1][1]) return DEFAULT_RIVER_SAMPLES[n - 1][0];
  let lo = 0;
  let hi = n - 1;
  while (hi - lo > 1) {
    const mid = (lo + hi) >> 1;
    if (DEFAULT_RIVER_SAMPLES[mid][1] <= z) lo = mid;
    else hi = mid;
  }
  const [x0, z0] = DEFAULT_RIVER_SAMPLES[lo];
  const [x1, z1] = DEFAULT_RIVER_SAMPLES[hi];
  const t = z1 > z0 + 1e-4 ? (z - z0) / (z1 - z0) : 0;
  return x0 + (x1 - x0) * t;
}

function clampNum(v, lo, hi) {
  return v < lo ? lo : v > hi ? hi : v;
}

function clamp01(v) {
  return v < 0 ? 0 : v > 1 ? 1 : v;
}

function lerp(a, b, t) {
  return a + (b - a) * t;
}

function smooth(t) {
  const c = clamp01(t);
  return c * c * (3 - 2 * c);
}

function ramp(v, a, b) {
  return smooth((v - a) / (b - a));
}

/**
 * Shared 1:1 monotonic River Isen water elevation profile (matches muster.mjs mountainHeightAt()):
 * y = 54.0m at Dam plunge pool exit -> smooth rocky gorge cascade -> y = -0.35m across valley plain & Fangorn!
 */
export function riverWaterYAtDist(dist) {
  const PLUNGE_Y = 54.0;
  const VALLEY_Y = -0.35;
  if (dist <= 16.0) return PLUNGE_Y;
  if (dist >= 340.0) return VALLEY_Y;
  return lerp(PLUNGE_Y, VALLEY_Y, smooth((dist - 16.0) / 324.0));
}

/**
 * Half-width of the River Isen water ribbon extending ~6-10m past the sloped earthen waterline
 * so BOTH edges tuck cleanly inside the incised terrain banks with ZERO floating gap!
 */
function riverHalfWidthAt(u, dist, z) {
  const plungeFlare = 6.0 * smooth(1.0 - dist / 65.0);
  const farWiden = lerp(0.0, 8.0, ramp(z, 1300.0, 2600.0));
  return lerp(45.0, 48.0, smooth(u)) + farWiden + plungeFlare;
}

function makeRng(seed) {
  let s = seed | 0;
  if (s <= 0) s = 12345;
  return () => {
    s = (Math.imul(s, 16807) % 2147483647 + 2147483647) % 2147483647;
    if (s === 0) s = 1;
    return s / 2147483647;
  };
}

function hash2(ix, iz) {
  let n = (Math.imul(ix | 0, 374761393) + Math.imul(iz | 0, 668265263)) | 0;
  n = Math.imul(n ^ (n >>> 13), 1274126177);
  return ((n ^ (n >>> 16)) >>> 0) / 4294967295;
}

function noise2(x, z) {
  const ix = Math.floor(x);
  const iz = Math.floor(z);
  const fx = x - ix;
  const fz = z - iz;
  const ux = fx * fx * (3 - 2 * fx);
  const uz = fz * fz * (3 - 2 * fz);
  const a = hash2(ix, iz);
  const b = hash2(ix + 1, iz);
  const c = hash2(ix, iz + 1);
  const d = hash2(ix + 1, iz + 1);
  return lerp(lerp(a, b, ux), lerp(c, d, ux), uz) * 2 - 1;
}

function defaultRiverIsenDist(x, z) {
  let minD2 = 1e12;
  for (let i = 0; i < DEFAULT_RIVER_SAMPLES.length - 1; i++) {
    const [ax, az] = DEFAULT_RIVER_SAMPLES[i];
    const [bx, bz] = DEFAULT_RIVER_SAMPLES[i + 1];
    const vx = bx - ax;
    const vz = bz - az;
    const len2 = vx * vx + vz * vz;
    const t = len2 > 1e-6 ? clamp01(((x - ax) * vx + (z - az) * vz) / len2) : 0;
    const dx = x - (ax + vx * t);
    const dz = z - (az + vz * t);
    const d2 = dx * dx + dz * dz;
    if (d2 < minD2) minD2 = d2;
  }
  return Math.sqrt(minD2);
}

/** Transform dam-local coordinates (lx = across gorge, ly = up from y=48, lz = downstream) to world space. */
function damToWorld(lx, ly, lz) {
  return new THREE.Vector3(
    DAM_ORIGIN.x + lx * DAM_COS + lz * DAM_SIN,
    DAM_ORIGIN.y + ly,
    DAM_ORIGIN.z - lx * DAM_SIN + lz * DAM_COS,
  );
}

export function damFrame(x, z) {
  const dx = x - DAM_ORIGIN.x, dz = z - DAM_ORIGIN.z;
  return { along: dx * DAM_SIN + dz * DAM_COS, across: dx * DAM_COS - dz * DAM_SIN };
}

export function isenFromPlungePool(curve = DEFAULT_RIVER_ISEN_CURVE) {
  return new THREE.CatmullRomCurve3([
    damToWorld(0, -DAM_ORIGIN.y, 18),
    damToWorld(0, -DAM_ORIGIN.y, 52),
    damToWorld(-0.6, -DAM_ORIGIN.y, 90),
    ...curve.getPoints(42),
  ]);
}

const LAKE_LENGTH_M = 1550;
export const HEADWATER_M = 4200;

// d is metres along dam-local -Z. The upper bends turn north into the
// mountain saddle, well inside the detailed terrain's ±5200 m square.
export function upstreamProfile(d) {
  const center = -28 * ramp(d, 0, 210) + 58 * ramp(d, 210, 850)
    + 110 * ramp(d, 1140, 1660) - 250 * ramp(d, 1660, 2200)
    + 145 * ramp(d, 2200, 2670) - 640 * ramp(d, 2670, 3500)
    - 175 * ramp(d, 3500, 4150) + 46 * Math.sin((d - 3500) / 115) * ramp(d, 3500, 3670);
  const inlet = ramp(d, 850, LAKE_LENGTH_M);
  const halfWidth = 70 + 146 * ramp(d, 100, 570) - 118 * inlet
    - 22 * ramp(d, LAKE_LENGTH_M, 3900) + 7 * Math.sin(d / 105);
  const waterY = RESERVOIR_WORLD_Y + 0.000016 * Math.max(0, d - LAKE_LENGTH_M) ** 2;
  return { center, halfWidth, waterY };
}

/** Arch centerline Z in dam-local space as a function of lateral x (bows upstream -Z against hydraulic load). */
function damArchCenterZ(lx) {
  const u = clampNum(lx / 94.0, -1.0, 1.0);
  // Subtle monumental arch-gravity bow: center at -10.5m, canyon abutments sweep downstream to +5.5m
  return -10.5 + 16.0 * (u * u);
}

/** Local arch tangent yaw angle (radians around Y) at lateral x so buttresses & parapets follow the curve. */
function damArchYaw(lx) {
  const u = clampNum(lx / 94.0, -1.0, 1.0);
  const dzdx = (32.0 * u) / 94.0;
  return -Math.atan(dzdx);
}

function resolveCloudShadow(cloudShadowNode, timeU) {
  if (typeof cloudShadowNode === 'function') {
    return cloudShadowNode(positionWorld.xz, timeU);
  }
  if (cloudShadowNode != null) {
    return cloudShadowNode;
  }
  return float(1.0);
}

/** Smooth normalized 3-axis triplanar blend weights (zero stretching on steep cliff faces). */
function triplanarWeights(nrmNode, sharpness = 4.0) {
  const w = pow(abs(nrmNode).add(float(0.0001)), float(sharpness));
  return w.div(w.x.add(w.y).add(w.z));
}

/** True 3-axis world-space triplanar albedo projection (X=zy, Y=xz, Z=xy). */
function sampleTriplanarAlbedo(tex, posNode, nrmNode, scaleU, scaleV = scaleU, sharpness = 4.0) {
  const w = triplanarWeights(nrmNode, sharpness);
  const sU = float(scaleU);
  const sV = float(scaleV);
  const cX = texture(tex, vec2(posNode.z.mul(sU), posNode.y.mul(sV))).rgb;
  const cY = texture(tex, vec2(posNode.x.mul(sU), posNode.z.mul(sU))).rgb;
  const cZ = texture(tex, vec2(posNode.x.mul(sU), posNode.y.mul(sV))).rgb;
  return cX.mul(w.x).add(cY.mul(w.y)).add(cZ.mul(w.z));
}

/** Whiteout 3-axis world-space triplanar normal perturbation (seam-free on any cliff angle). */
function sampleTriplanarNormal(nrmTex, posNode, nrmNode, scaleU, scaleV = scaleU, strength = 1.0, sharpness = 4.0) {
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
}

/**
 * Sculpt a jagged, fractured dark-basalt canyon cliff crag with angular cleavage planes,
 * stepped horizontal alpine strata ledges, and a deep flared base skirt that seats into steep slopes.
 */
function addBasaltCliffCrag(parts, cx, cy, cz, rx, ry, rz, yaw = 0, pitch = 0, roll = 0, seed = 1.0, leanX = 0.0) {
  const g = new THREE.IcosahedronGeometry(1.0, 2);
  const gp = g.attributes.position;
  const sA = seed * 3.17;
  const sB = seed * 5.41;
  const colFreq = 4.0 + (Math.abs(Math.floor(seed * 7.0)) % 4);

  for (let i = 0; i < gp.count; i++) {
    const vx = gp.getX(i);
    const vy = gp.getY(i);
    const vz = gp.getZ(i);
    const ang = Math.atan2(vz, vx);

    // Ridged multi-octave fracture noise -> crisp chiseled rock planes instead of smooth blobs
    const n1 = noise2(vx * 1.9 + sA, vz * 1.9 + vy * 1.3 + sB);
    const n2 = noise2(vx * 3.8 - vy * 2.4 + sB, vz * 3.8 + sA);
    const ridge1 = 1.0 - Math.abs(n1);
    const ridge2 = 1.0 - Math.abs(n2);
    // Angular columnar basalt flutes along vertical cliff sides
    const flute = Math.abs(Math.sin(ang * colFreq + n1 * 1.35));
    // Stepped horizontal rock-shelf strata benches
    const strata = Math.sin(vy * 7.2 + n1 * 2.1) * 0.11;

    // Broad flared talus skirt below midline plunging deep into hillside; angular chiseled crest above
    const skirtFlare = vy < 0.0 ? (1.0 + (-vy) * 0.44) : (1.0 - Math.pow(vy, 1.45) * 0.34);
    const radSculpt = (0.72 + ridge1 * 0.28 + ridge2 * 0.15 + flute * 0.14 + strata) * skirtFlare;

    // Flatten bottom underside slightly while pulling jagged peak crest upward with tectonic lean
    const ySculpt = vy < 0.0
      ? vy * (1.05 + 0.15 * ridge1)
      : vy * (0.86 + 0.30 * ridge1 + 0.14 * ridge2);
    const crestSkewX = vy > 0.0 ? vy * leanX : 0.0;

    gp.setXYZ(
      i,
      (vx * radSculpt + crestSkewX) * rx,
      ySculpt * ry,
      vz * radSculpt * rz,
    );
  }
  g.computeVertexNormals();
  if (pitch) g.rotateX(pitch);
  if (roll) g.rotateZ(roll);
  if (yaw) g.rotateY(yaw);
  g.translate(cx, cy, cz);
  parts.push(g);
}

/** Merge BufferGeometries preserving position, normal, uv, and optional extra float attributes (e.g. aFoliageMeta). */
function mergeGeos(geos, extraAttrs = []) {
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
  const extras = extraAttrs.map(({ name, itemSize, fill }) => ({
    name,
    itemSize,
    fill: fill || new Array(itemSize).fill(0),
    arr: new Float32Array(totalVerts * itemSize),
  }));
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
      const k2 = (vOff + i) * 2;
      if (gu) {
        uvs[k2] = gu.getX(i);
        uvs[k2 + 1] = gu.getY(i);
      }
      for (const ex of extras) {
        const attr = g.attributes[ex.name];
        const base = (vOff + i) * ex.itemSize;
        if (attr) {
          for (let c = 0; c < ex.itemSize; c++) {
            ex.arr[base + c] = attr.array[i * ex.itemSize + c];
          }
        } else {
          for (let c = 0; c < ex.itemSize; c++) {
            ex.arr[base + c] = ex.fill[c];
          }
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
  for (const ex of extras) {
    merged.setAttribute(ex.name, new THREE.BufferAttribute(ex.arr, ex.itemSize));
  }
  merged.setIndex(new THREE.BufferAttribute(idx, 1));
  return merged;
}

/** Scale BoxGeometry UVs to physical meters so masonry & timber normal maps stay crisp and unstretched. */
function scaleBoxUVs(geo, sx, sy, sz, uvScale = 0.085) {
  const gu = geo.attributes.uv;
  if (!gu || gu.count < 24) return;
  const dims = [
    [sz, sy], // +X
    [sz, sy], // -X
    [sx, sz], // +Y
    [sx, sz], // -Y
    [sx, sy], // +Z
    [sx, sy], // -Z
  ];
  for (let f = 0; f < 6; f++) {
    const [fw, fh] = dims[f];
    for (let v = 0; v < 4; v++) {
      const i = f * 4 + v;
      gu.setXY(i, gu.getX(i) * fw * uvScale, gu.getY(i) * fh * uvScale);
    }
  }
}

function addMetricBox(parts, sx, sy, sz, px, py, pz, rx = 0, ry = 0, rz = 0, uvScale = 0.085) {
  const g = new THREE.BoxGeometry(sx, sy, sz);
  scaleBoxUVs(g, sx, sy, sz, uvScale);
  if (rx) g.rotateX(rx);
  if (ry) g.rotateY(ry);
  if (rz) g.rotateZ(rz);
  g.translate(px, py, pz);
  parts.push(g);
}

/** Battered 4-sided stone prism (wider base bw x bd tapering to tw x td over height h). */
function addBatteredPrism(parts, bw, bd, tw, td, h, px, py, pz, ry = 0, uvScale = 0.085, zShiftTop = 0) {
  const g = new THREE.BoxGeometry(1, 1, 1);
  const gp = g.attributes.position;
  for (let i = 0; i < gp.count; i++) {
    const x = gp.getX(i);
    const y = gp.getY(i);
    const z = gp.getZ(i);
    const isTop = y > 0;
    gp.setXYZ(
      i,
      x * (isTop ? tw : bw),
      y * h,
      z * (isTop ? td : bd) + (isTop ? zShiftTop : 0),
    );
  }
  scaleBoxUVs(g, (bw + tw) * 0.5, h, (bd + td) * 0.5, uvScale);
  g.computeVertexNormals();
  if (ry) g.rotateY(ry);
  g.translate(px, py, pz);
  parts.push(g);
}

/** Build a curved horizontal masonry/timber arch strip along damArchCenterZ(lx) with metric UVs. */
function addCurvedArchSection(parts, x0, x1, segs, yBot, yTop, zOffBackBot, zOffFrontBot, zOffBackTop, zOffFrontTop, uvScale = 0.085) {
  const positions = [];
  const uvs = [];
  const indices = [];

  const pushQuad = (a, b, c, d, u0, u1, v0, v1) => {
    const base = positions.length / 3;
    positions.push(a[0], a[1], a[2], b[0], b[1], b[2], c[0], c[1], c[2], d[0], d[1], d[2]);
    uvs.push(u0, v0, u1, v0, u1, v1, u0, v1);
    indices.push(base, base + 1, base + 2, base, base + 2, base + 3);
  };

  let arcDist = 0;
  let prevX = x0;
  let prevZ = damArchCenterZ(x0);
  const pts = [];
  for (let i = 0; i <= segs; i++) {
    const f = i / segs;
    const x = lerp(x0, x1, f);
    const cz = damArchCenterZ(x);
    if (i > 0) arcDist += Math.hypot(x - prevX, cz - prevZ);
    prevX = x;
    prevZ = cz;
    // Outward normal of arch curve in XZ (pointing downstream +Z)
    const u = clampNum(x / 94.0, -1.0, 1.0);
    const dzdx = (32.0 * u) / 94.0;
    const invLen = 1.0 / Math.hypot(dzdx, 1.0);
    const nx = -dzdx * invLen;
    const nz = 1.0 * invLen;
    pts.push({
      s: arcDist,
      fb: [x + nx * zOffFrontBot, yBot, cz + nz * zOffFrontBot],
      ft: [x + nx * zOffFrontTop, yTop, cz + nz * zOffFrontTop],
      bb: [x + nx * zOffBackBot, yBot, cz + nz * zOffBackBot],
      bt: [x + nx * zOffBackTop, yTop, cz + nz * zOffBackTop],
    });
  }

  const hSpan = (yTop - yBot) * uvScale;
  for (let i = 0; i < segs; i++) {
    const p0 = pts[i];
    const p1 = pts[i + 1];
    const u0 = p0.s * uvScale;
    const u1 = p1.s * uvScale;
    const dTop = Math.hypot(p0.ft[0] - p0.bt[0], p0.ft[2] - p0.bt[2]) * uvScale;
    // Downstream battered face (+Z)
    pushQuad(p0.fb, p1.fb, p1.ft, p0.ft, u0, u1, 0, hSpan);
    // Upstream reservoir face (-Z)
    pushQuad(p1.bb, p0.bb, p0.bt, p1.bt, u1, u0, 0, hSpan);
    // Top coping face (+Y)
    pushQuad(p0.ft, p1.ft, p1.bt, p0.bt, u0, u1, 0, dTop);
    // Underside face (-Y)
    pushQuad(p0.bb, p1.bb, p1.fb, p0.fb, u0, u1, 0, dTop);
  }
  // End caps
  const first = pts[0];
  const last = pts[segs];
  const dCap = Math.hypot(first.fb[0] - first.bb[0], first.fb[2] - first.bb[2]) * uvScale;
  pushQuad(first.bb, first.fb, first.ft, first.bt, 0, dCap, 0, hSpan);
  pushQuad(last.fb, last.bb, last.bt, last.ft, 0, dCap, 0, hSpan);

  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geo.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
  geo.setIndex(indices);
  geo.computeVertexNormals();
  parts.push(geo);
}

/** Tapered cylindrical limb between two 3D points with smooth end normals & optional wind metadata. */
function addTaperedLimb(parts, a, b, rBot, rTop, segs = 6, windBot = 0, windTop = 0, phase = 0, aoBot = 0.55, aoTop = 0.72) {
  const dir = new THREE.Vector3().subVectors(b, a);
  const len = dir.length();
  if (len < 1e-4) return;
  const g = new THREE.CylinderGeometry(rTop, rBot, len, segs, 1, false);
  const gp = g.attributes.position;
  const meta = new Float32Array(gp.count * 3);
  for (let i = 0; i < gp.count; i++) {
    const f = clamp01(gp.getY(i) / len + 0.5);
    meta[i * 3 + 0] = lerp(aoBot, aoTop, f);
    meta[i * 3 + 1] = lerp(windBot, windTop, f);
    meta[i * 3 + 2] = phase;
  }
  g.setAttribute('aFoliageMeta', new THREE.BufferAttribute(meta, 3));

  const quat = new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 1, 0), dir.clone().normalize());
  const mat = new THREE.Matrix4().compose(a.clone().add(b).multiplyScalar(0.5), quat, new THREE.Vector3(1, 1, 1));
  g.applyMatrix4(mat);
  parts.push(g);
}

// =====================================================================
// PROCEDURAL CANVAS TEXTURES (Foliage Alpha-Cutout Fronds & Soft Mist)
// =====================================================================

let _cachedSoftPuffTex = null;
function getFallbackMistTexture() {
  if (_cachedSoftPuffTex) return _cachedSoftPuffTex;
  if (typeof document === 'undefined') return null;
  const S = 128;
  const canvas = document.createElement('canvas');
  canvas.width = S;
  canvas.height = S;
  const ctx = canvas.getContext('2d');
  if (!ctx) return null;
  const grad = ctx.createRadialGradient(S * 0.5, S * 0.5, 4, S * 0.5, S * 0.5, S * 0.48);
  grad.addColorStop(0.0, 'rgba(235, 244, 248, 0.92)');
  grad.addColorStop(0.42, 'rgba(215, 230, 236, 0.55)');
  grad.addColorStop(0.75, 'rgba(195, 212, 220, 0.16)');
  grad.addColorStop(1.0, 'rgba(180, 200, 210, 0.0)');
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, S, S);
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.wrapS = tex.wrapT = THREE.ClampToEdgeWrapping;
  tex.needsUpdate = true;
  _cachedSoftPuffTex = tex;
  return tex;
}

/**
 * Alpha-bleed RGB post-process on a canvas ImageData so mipmap downsampling at alphaTest
 * boundaries NEVER darkens or creates halo edges on distant forest silhouettes.
 */
function bleedAlphaRGB(ctx, w, h, fallbackR, fallbackG, fallbackB) {
  const img = ctx.getImageData(0, 0, w, h);
  const d = img.data;
  // Pass 1: copy nearest opaque neighbor RGB into semi-transparent fringe (2 iterations)
  const tmp = new Uint8ClampedArray(d);
  for (let pass = 0; pass < 2; pass++) {
    const src = pass === 0 ? d : tmp;
    const dst = pass === 0 ? tmp : d;
    for (let y = 1; y < h - 1; y++) {
      for (let x = 1; x < w - 1; x++) {
        const idx = (y * w + x) * 4;
        if (src[idx + 3] > 28) continue;
        let rSum = 0;
        let gSum = 0;
        let bSum = 0;
        let cnt = 0;
        for (let oy = -1; oy <= 1; oy++) {
          for (let ox = -1; ox <= 1; ox++) {
            const ni = ((y + oy) * w + (x + ox)) * 4;
            if (src[ni + 3] > 80) {
              rSum += src[ni];
              gSum += src[ni + 1];
              bSum += src[ni + 2];
              cnt++;
            }
          }
        }
        if (cnt > 0) {
          dst[idx] = (rSum / cnt) | 0;
          dst[idx + 1] = (gSum / cnt) | 0;
          dst[idx + 2] = (bSum / cnt) | 0;
        } else if (pass === 1) {
          dst[idx] = fallbackR;
          dst[idx + 1] = fallbackG;
          dst[idx + 2] = fallbackB;
        }
      }
    }
  }
  ctx.putImageData(img, 0, 0);
}

let _cachedBroadleafTex = null;
/**
 * High-res 512x512 procedural alpha-cutout Fangorn Oak / Beech multi-leaf frond cluster texture.
 * Crisp lobed leaves radiating from organic dark twigs with real air gaps and zero neon green!
 */
export function buildBroadleafFoliageTexture() {
  if (_cachedBroadleafTex) return _cachedBroadleafTex;
  if (typeof document === 'undefined') return null;

  const S = 512;
  const canvas = document.createElement('canvas');
  canvas.width = S;
  canvas.height = S;
  const ctx = canvas.getContext('2d');
  if (!ctx) return null;

  ctx.clearRect(0, 0, S, S);
  const rand = makeRng(84217);

  // Helper to paint an organic multi-lobed oak/beech leaf silhouette with midrib vein
  const drawLobedLeaf = (cx, cy, ang, len, wid, fillCol, veinCol) => {
    ctx.save();
    ctx.translate(cx, cy);
    ctx.rotate(ang);
    ctx.fillStyle = fillCol;
    ctx.beginPath();
    ctx.moveTo(0, 0);
    // 3 scalloped lobes per side for crisp botanical oak silhouette
    ctx.bezierCurveTo(-wid * 0.45, -len * 0.14, -wid * 0.92, -len * 0.28, -wid * 0.56, -len * 0.42);
    ctx.bezierCurveTo(-wid * 1.05, -len * 0.56, -wid * 0.98, -len * 0.74, -wid * 0.48, -len * 0.80);
    ctx.bezierCurveTo(-wid * 0.58, -len * 0.94, -wid * 0.22, -len * 1.04, 0, -len);
    ctx.bezierCurveTo(wid * 0.22, -len * 1.04, wid * 0.58, -len * 0.94, wid * 0.48, -len * 0.80);
    ctx.bezierCurveTo(wid * 0.98, -len * 0.74, wid * 1.05, -len * 0.56, wid * 0.56, -len * 0.42);
    ctx.bezierCurveTo(wid * 0.92, -len * 0.28, wid * 0.45, -len * 0.14, 0, 0);
    ctx.closePath();
    ctx.fill();

    // Subtle central midrib vein for micro-texture detail
    ctx.strokeStyle = veinCol;
    ctx.lineWidth = Math.max(1.0, wid * 0.08);
    ctx.beginPath();
    ctx.moveTo(0, -len * 0.05);
    ctx.lineTo(0, -len * 0.86);
    ctx.stroke();
    ctx.restore();
  };

  // 1. Dark woody radiating twig skeleton (6 primary shoots fanning from base-center)
  const twigs = [
    { x0: 256, y0: 472, x1: 252, y1: 112, w: 6.5 },
    { x0: 255, y0: 410, x1: 108, y1: 245, w: 4.8 },
    { x0: 257, y0: 400, x1: 408, y1: 252, w: 4.8 },
    { x0: 254, y0: 325, x1: 122, y1: 145, w: 4.0 },
    { x0: 258, y0: 318, x1: 394, y1: 150, w: 4.0 },
    { x0: 254, y0: 240, x1: 185, y1: 86,  w: 3.2 },
    { x0: 256, y0: 235, x1: 332, y1: 92,  w: 3.2 },
  ];
  ctx.lineCap = 'round';
  for (const tw of twigs) {
    ctx.strokeStyle = '#251e16';
    ctx.lineWidth = tw.w;
    ctx.beginPath();
    ctx.moveTo(tw.x0, tw.y0);
    const mx = (tw.x0 + tw.x1) * 0.5 + (rand() - 0.5) * 26;
    const my = (tw.y0 + tw.y1) * 0.5 + (rand() - 0.5) * 20;
    ctx.quadraticCurveTo(mx, my, tw.x1, tw.y1);
    ctx.stroke();
  }

  // 2. Warm muted NZ russet-olive / highland moss / weathered ochre-olive palette (#464833..#5c583f, ZERO neon or black-green!)
  const darkPalette = ['#1e2416', '#242a1a', '#1b2114', '#272c1b'];
  const midPalette = ['#3b4227', '#464833', '#394026', '#4d4d34', '#545036'];
  const hiPalette = ['#54583c', '#5c583f', '#59593b', '#666044'];

  // 3. Layer 1: deep shadowed inner leaves (110 leaves for fuller interior crown volume)
  for (let i = 0; i < 110; i++) {
    const tw = twigs[i % twigs.length];
    const f = 0.16 + rand() * 0.80;
    const bx = lerp(tw.x0, tw.x1, f) + (rand() - 0.5) * 76;
    const by = lerp(tw.y0, tw.y1, f) + (rand() - 0.5) * 66;
    const distC = Math.hypot((bx - 256) / 212, (by - 256) / 216);
    if (distC > 0.94) continue;
    const ang = Math.atan2(by - 320, bx - 256) + Math.PI * 0.5 + (rand() - 0.5) * 1.4;
    const len = 38 + rand() * 36;
    const wid = len * (0.40 + rand() * 0.16);
    const col = darkPalette[(rand() * darkPalette.length) | 0];
    drawLobedLeaf(bx, by, ang, len, wid, col, 'rgba(20, 26, 16, 0.55)');
  }

  // 4. Layer 2: mid-tone dense botanical oak/beech frond leaves (120 leaves)
  for (let i = 0; i < 120; i++) {
    const tw = twigs[(i * 3) % twigs.length];
    const f = 0.16 + rand() * 0.82;
    const bx = lerp(tw.x0, tw.x1, f) + (rand() - 0.5) * 86;
    const by = lerp(tw.y0, tw.y1, f) + (rand() - 0.5) * 76;
    const distC = Math.hypot((bx - 256) / 214, (by - 250) / 214);
    if (distC > 0.94) continue;
    const ang = Math.atan2(by - 310, bx - 256) + Math.PI * 0.5 + (rand() - 0.5) * 1.3;
    const len = 32 + rand() * 32;
    const wid = len * (0.38 + rand() * 0.15);
    const col = midPalette[(rand() * midPalette.length) | 0];
    drawLobedLeaf(bx, by, ang, len, wid, col, 'rgba(66, 78, 48, 0.42)');
  }

  // 5. Layer 3: outer feathery crown-tip highlight sprig leaves (75 soft outer leaves tapering cleanly inside quad!)
  for (let i = 0; i < 75; i++) {
    const tw = twigs[(i * 5) % twigs.length];
    const f = 0.36 + rand() * 0.62;
    const bx = lerp(tw.x0, tw.x1, f) + (rand() - 0.5) * 72;
    const by = lerp(tw.y0, tw.y1, f) + (rand() - 0.5) * 66;
    const distC = Math.hypot((bx - 256) / 216, (by - 248) / 216);
    if (distC > 0.95) continue;
    const ang = Math.atan2(by - 300, bx - 256) + Math.PI * 0.5 + (rand() - 0.5) * 1.25;
    const len = 22 + rand() * 24;
    const wid = len * (0.35 + rand() * 0.14);
    const col = hiPalette[(rand() * hiPalette.length) | 0];
    ctx.globalAlpha = distC > 0.78 ? 0.74 : 0.94;
    drawLobedLeaf(bx, by, ang, len, wid, col, 'rgba(92, 106, 72, 0.45)');
  }
  ctx.globalAlpha = 1.0;

  bleedAlphaRGB(ctx, S, S, 70, 72, 51);

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.generateMipmaps = true;
  tex.minFilter = THREE.LinearMipmapLinearFilter;
  tex.magFilter = THREE.LinearFilter;
  tex.anisotropy = 4;
  tex.needsUpdate = true;
  _cachedBroadleafTex = tex;
  return tex;
}

let _cachedConiferTex = null;
/**
 * High-res 512x512 procedural alpha-cutout Methedras Spruce / Fir drooping pine-needle bough spray.
 * Crisp feathery needle fans radiating from lateral conifer twigs for authentic jagged alpine silhouettes!
 */
export function buildConiferNeedleTexture() {
  if (_cachedConiferTex) return _cachedConiferTex;
  if (typeof document === 'undefined') return null;

  const S = 512;
  const canvas = document.createElement('canvas');
  canvas.width = S;
  canvas.height = S;
  const ctx = canvas.getContext('2d');
  if (!ctx) return null;

  ctx.clearRect(0, 0, S, S);
  const rand = makeRng(99317);

  // Helper: draw a pine-needle frond branchlet filled with crisp chevron needle strokes
  const drawNeedleShoot = (x0, y0, x1, y1, needleLen, density, colors) => {
    const dx = x1 - x0;
    const dy = y1 - y0;
    const len = Math.hypot(dx, dy);
    if (len < 2) return;
    const ux = dx / len;
    const uy = dy / len;
    const nx = -uy;
    const ny = ux;

    // Woody core twig
    ctx.strokeStyle = '#271e16';
    ctx.lineWidth = Math.max(1.8, needleLen * 0.12);
    ctx.lineCap = 'round';
    ctx.beginPath();
    ctx.moveTo(x0, y0);
    ctx.lineTo(x1, y1);
    ctx.stroke();

    // Radiating chevron pine needles along both sides of the shoot
    const steps = Math.max(10, Math.floor(density));
    for (let i = 0; i <= steps; i++) {
      const f = i / steps;
      const taper = 0.35 + 0.85 * Math.sin(clamp01(f * 0.92 + 0.08) * Math.PI * 0.85);
      const px = x0 + dx * f;
      const py = y0 + dy * f;
      for (const sgn of [-1, 1]) {
        for (let k = 0; k < 2; k++) {
          const nL = needleLen * taper * (0.68 + rand() * 0.52);
          const sweep = 0.55 + rand() * 0.45;
          const ex = px + (ux * sweep + nx * sgn * (0.85 + rand() * 0.25)) * nL;
          const ey = py + (uy * sweep + ny * sgn * (0.85 + rand() * 0.25)) * nL;
          ctx.strokeStyle = colors[(rand() * colors.length) | 0];
          ctx.lineWidth = 2.0 + rand() * 1.9;
          ctx.beginPath();
          ctx.moveTo(px, py);
          ctx.lineTo(ex, ey);
          ctx.stroke();
        }
      }
    }
  };

  const deepSpruce = ['#101f18', '#13251d', '#0e1b15', '#162920'];
  const midSpruce = ['#1e382b', '#254233', '#1b3328', '#2b4838'];
  const tipSpruce = ['#345645', '#3f6351', '#325243', '#456856'];

  // Main central drooping spruce bough spine (base at bottom y=492 -> jagged tip at top y=26)
  // Lateral paired frondlets narrowing from wide base to pointed conifer tip
  const pairs = [
    { fy: 0.18, spread: 195, drop: 55, nLen: 34, den: 26 },
    { fy: 0.32, spread: 185, drop: 64, nLen: 32, den: 25 },
    { fy: 0.46, spread: 162, drop: 68, nLen: 29, den: 22 },
    { fy: 0.60, spread: 132, drop: 66, nLen: 26, den: 20 },
    { fy: 0.74, spread: 96,  drop: 58, nLen: 23, den: 17 },
    { fy: 0.86, spread: 58,  drop: 42, nLen: 19, den: 13 },
  ];

  // Back shadow needle layer
  drawNeedleShoot(256, 488, 256, 36, 36, 48, deepSpruce);
  for (const p of pairs) {
    const sy = lerp(472, 48, p.fy);
    for (const sgn of [-1, 1]) {
      const tx = 256 + sgn * p.spread * (0.92 + rand() * 0.14);
      const ty = sy - p.drop + (rand() - 0.5) * 18;
      drawNeedleShoot(256, sy, tx, ty, p.nLen, p.den, deepSpruce);
      // Secondary sub-twig branching off each lateral shoot for dense authentic spruce texture
      const mx = lerp(256, tx, 0.52);
      const my = lerp(sy, ty, 0.52);
      drawNeedleShoot(mx, my, mx + sgn * p.spread * 0.34, my - p.drop * 0.55, p.nLen * 0.78, p.den * 0.6, midSpruce);
    }
  }

  // Front brighter needle tips catching cold overcast sky light
  drawNeedleShoot(256, 468, 256, 26, 28, 40, midSpruce);
  for (const p of pairs) {
    const sy = lerp(468, 52, p.fy);
    for (const sgn of [-1, 1]) {
      const tx = 256 + sgn * p.spread * 0.94;
      const ty = sy - p.drop - 4;
      drawNeedleShoot(256, sy - 3, tx, ty, p.nLen * 0.82, p.den * 0.75, p.fy > 0.55 ? tipSpruce : midSpruce);
    }
  }

  bleedAlphaRGB(ctx, S, S, 30, 50, 40);

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.generateMipmaps = true;
  tex.minFilter = THREE.LinearMipmapLinearFilter;
  tex.magFilter = THREE.LinearFilter;
  tex.anisotropy = 4;
  tex.needsUpdate = true;
  _cachedConiferTex = tex;
  return tex;
}

// =====================================================================
// SHARED AAA WATER TSL SHADER BUILDER (Reservoir Lake & River Isen)
// =====================================================================

/**
 * Build physical Alpine Water MeshStandardNodeMaterial with:
 * - Dual-layer scrolling procedural TSL Gerstner/FBM wave normals (`normalNode`)
 * - Beer-Lambert physical depth absorption (glacial slate-teal -> murky stony shallows)
 * - Animated shoreline/bank lapping foam contours + rapid whitewater streaks
 * - Accurate overcast sky / mountain Fresnel reflection + sun/moon specular glint
 */
function buildAlpineWaterMaterial({
  timeU,
  sunDirU,
  nightU,
  cShad,
  isRiver = false,
}) {
  // The channel already evaluates reflected sky and sun below. Applying
  // the scene's specular lobe again bleaches it at grazing flight angles.
  const mat = isRiver
    ? new THREE.MeshBasicNodeMaterial({ transparent: true, depthWrite: false })
    : new THREE.MeshStandardNodeMaterial({ roughness: .18, metalness: .04, transparent: true });

  // Per-vertex water metadata: aWaterMeta = vec2(depthMeters, foamOrRapidsWeight)
  const wMeta = attribute('aWaterMeta', 'vec2');
  const depth = max(float(0.0), wMeta.x);
  const edgeOrRapids = clamp(wMeta.y, float(0.0), float(1.0));

  // Vertex Gerstner swell on reservoir lake (attenuated cleanly to zero at shoreline)
  if (!isRiver) {
    // The sheet overlaps the banks so neighbouring wet triangles meet.
    // Dry cells beyond the spring must write neither colour nor depth.
    mat.maskNode = wMeta.x.greaterThan(.015);
    const lp = positionLocal;
    const swellMask = smoothstep(float(0.0), float(4.5), depth);
    // Long-fetch alpine fjord wind swell rolling down the 1,550m valley + layered cross-swells
    const w0 = sin(lp.x.mul(0.028).add(lp.z.mul(0.048)).add(timeU.mul(0.95))).mul(0.28);
    const w1 = sin(lp.x.mul(0.068).add(lp.z.mul(0.042)).add(timeU.mul(1.25))).mul(0.22);
    const w2 = cos(lp.x.mul(-0.045).add(lp.z.mul(0.082)).sub(timeU.mul(0.95))).mul(0.16);
    const w3 = sin(lp.x.mul(0.135).sub(lp.z.mul(0.095)).add(timeU.mul(1.75))).mul(0.09);
    const heave = w0.add(w1).add(w2).add(w3).mul(swellMask);
    mat.positionNode = vec3(lp.x, lp.y.add(heave), lp.z);
  }

  // Dual-layer scrolling procedural ripple heightfield for analytical finite-difference normals
  const evalRippleHeight = (xzPos, uvCoord) => {
    if (isRiver) {
      // Fast downstream directional flow ripples along UV.y (increases downstream along River Isen)
      const f1 = mx_noise_float(vec3(
        uvCoord.x.mul(7.2).add(sin(uvCoord.y.mul(0.55)).mul(0.45)),
        uvCoord.y.mul(2.8).sub(timeU.mul(1.85)),
        timeU.mul(0.36),
      ));
      const f2 = mx_noise_float(vec3(
        uvCoord.x.mul(15.5).sub(timeU.mul(0.26)),
        uvCoord.y.mul(6.8).sub(timeU.mul(3.05)),
        timeU.mul(0.54).add(4.7),
      ));
      const f3 = mx_noise_float(vec3(
        xzPos.x.mul(0.24),
        xzPos.y.mul(0.24).sub(timeU.mul(1.15)),
        float(9.3),
      ));
      return f1.mul(0.58).add(f2.mul(0.34)).add(f3.mul(0.20));
    }
    // Reservoir: macro wind-fetch fjord bands + wind-driven cross-scrolling Gerstner swells + crisp FBM wavelets
    const p0 = vec3(
      xzPos.x.mul(0.024).add(timeU.mul(0.12 * WIND_WORLD_X)),
      xzPos.y.mul(0.024).add(timeU.mul(0.12 * WIND_WORLD_Z)),
      timeU.mul(0.14),
    );
    const p1 = vec3(
      xzPos.x.mul(0.072).add(timeU.mul(0.32 * WIND_WORLD_X)),
      xzPos.y.mul(0.084).add(timeU.mul(0.26 * WIND_WORLD_Z)),
      timeU.mul(0.26),
    );
    const p2 = vec3(
      xzPos.x.mul(0.185).sub(timeU.mul(0.36)),
      xzPos.y.mul(0.165).add(timeU.mul(0.30)),
      timeU.mul(0.42).add(6.1),
    );
    const p3 = vec3(
      xzPos.x.mul(0.38).add(timeU.mul(0.48)),
      xzPos.y.mul(0.34).sub(timeU.mul(0.36)),
      timeU.mul(0.55).add(11.4),
    );
    const gerst = sin(xzPos.x.mul(0.15).add(xzPos.y.mul(0.11)).add(timeU.mul(1.65))).mul(0.32)
      .add(cos(xzPos.x.mul(-0.12).add(xzPos.y.mul(0.21)).sub(timeU.mul(1.30))).mul(0.25))
      .add(sin(xzPos.x.mul(0.29).sub(xzPos.y.mul(0.23)).add(timeU.mul(2.15))).mul(0.14));
    return mx_noise_float(p0).mul(0.44)
      .add(mx_noise_float(p1).mul(0.54))
      .add(mx_noise_float(p2).mul(0.40))
      .add(mx_noise_float(p3).mul(0.22))
      .add(gerst);
  };

  const wXZ = positionWorld.xz;
  const wUv = uv();
  const epsW = float(isRiver ? 0.42 : 0.55);
  const epsU = float(0.055);

  const hC = evalRippleHeight(wXZ, wUv);
  const hX = evalRippleHeight(wXZ.add(vec2(epsW, 0.0)), wUv.add(vec2(epsU, 0.0)));
  const hZ = evalRippleHeight(wXZ.add(vec2(0.0, epsW)), wUv.add(vec2(0.0, epsU)));

  // Crisp, pronounced wave normal relief so dark glacial ripples read cleanly from Dam & aerial cameras
  const bumpStrength = isRiver
    ? mix(float(0.58), float(0.98), edgeOrRapids)
    : float(0.76);
  // Average out subpixel waves and glints at aerial viewing distances.
  const footprint = length(wXZ.fwidth());
  const waveDetail = smoothstep(.4, 4, footprint).oneMinus();
  const dHdx = hX.sub(hC).mul(bumpStrength).mul(waveDetail);
  const dHdz = hZ.sub(hC).mul(bumpStrength).mul(waveDetail);
  const surfaceN = isRiver ? vec3(0, 1, 0) : normalWorldGeometry;
  const waterWorldN = normalize(surfaceN.add(vec3(dHdx.negate(), 0, dHdz.negate())));

  if (!isRiver) mat.normalNode = transformNormalByViewMatrix(waterWorldN, cameraViewMatrix);

  // Physical Beer-Lambert depth absorption:
  // Reservoir: deep cold glacial abyss (#06131a) -> mid-fjord slate-teal (#0c212b) -> rocky mountain coves (#14262c)
  // River Isen: deep glacial dark teal-indigo channel (#091c26 -> #143240) with crisp frothy whitewater rapids!
  const shallowBedCol = isRiver ? color(0x183c48) : color(0x14262c);
  const midAlpineCol = isRiver ? color(0x143240) : color(0x0c212b);
  const deepGlacialCol = isRiver ? color(0x091c26) : color(0x06131a);

  const absR = exp(depth.negate().mul(isRiver ? 0.68 : 0.28));
  const absG = exp(depth.negate().mul(isRiver ? 0.40 : 0.15));
  const absB = exp(depth.negate().mul(isRiver ? 0.30 : 0.11));
  const beerT = vec3(absR, absG, absB);
  const deepMix = mix(deepGlacialCol, midAlpineCol, smoothstep(2.2, 16, depth).oneMinus());
  // Subtle trough-darkening / crest-catching modulation so wave relief reads clearly even in diffuse overcast light
  const waveShade = mix(float(1), mix(float(0.74), float(1.30), clamp(hC.mul(0.50).add(0.5), float(0.0), float(1.0))), waveDetail);
  let waterBody = mix(deepMix, shallowBedCol, beerT.mul(0.70)).mul(waveShade);
  if (isRiver) {
    // Restrained aerated glacial teal infusion in turbulent gorge rapids so deep indigo-teal water stays dramatic!
    waterBody = mix(waterBody, color(0x174554).mul(waveShade), edgeOrRapids.mul(0.30));
  }

  // Clamped Schlick Fresnel reflection (moody overcast mountain bowl, NEVER milky white at grazing angles!)
  const viewDir = normalize(cameraPosition.sub(positionWorld));
  const nDotV = clamp(dot(waterWorldN, viewDir), float(0.0), float(1.0));
  const fresnel = float(0.04).add(float(0.96).mul(pow(float(1.0).sub(nDotV), float(4.0))));
  const fresnelMix = clamp(fresnel.mul(0.46).add(isRiver ? 0.08 : 0.06), float(isRiver ? 0.08 : 0.06), float(0.46));

  const reflDir = reflect(viewDir.negate(), waterWorldN);
  const skyAlt = clamp(reflDir.y, float(0.0), float(1.0));
  const dayZenith = color(0x203440);
  const dayHorizon = color(0x647c88);
  const nightZenith = color(0x091220);
  const nightHorizon = color(0x1b2e46);
  const reflZenith = mix(dayZenith, nightZenith, nightU);
  const reflHorizon = mix(dayHorizon, nightHorizon, nightU);

  // Moody overcast mountain-bowl reflection tint (clear glistening ribbon on open River Isen, deep cinematic fjord on Reservoir)
  const canyonOcc = isRiver
    ? float(0.88)
    : mix(float(0.56), float(0.94), smoothstep(float(0.0), float(18.0), depth));
  const skyRefl = mix(reflHorizon, reflZenith, pow(skyAlt, float(0.58)))
    .mul(canyonOcc)
    .mul(mix(float(isRiver ? 0.66 : 0.56), float(0.34), nightU));

  // Crisp sun / moon specular glint modulated by cloud shadow
  const sunDirN = normalize(sunDirU);
  const halfVec = normalize(viewDir.add(sunDirN));
  const nDotH = max(dot(waterWorldN, halfVec), float(0.0));
  const specTight = pow(nDotH, float(isRiver ? 112.0 : 148.0)).mul(isRiver ? 1.15 : 0.96);
  const specBroad = pow(nDotH, float(26.0)).mul(isRiver ? 0.18 : 0.12);
  const specCol = mix(color(0xb6ced8), color(0x5a84b4), nightU);
  const sunGlint = specCol.mul(specTight.add(specBroad)).mul(mix(float(isRiver ? 0.88 : 0.76), float(0.42), nightU)).mul(cShad);

  // Animated lapping shoreline foam lines + directional wave-crest foam + gorge whitewater rapids streaks
  const foamNoise = mx_noise_float(vec3(
    wXZ.x.mul(0.24).add(timeU.mul(isRiver ? 0.40 : 0.20)),
    wXZ.y.mul(0.24).sub(timeU.mul(isRiver ? 0.84 : 0.16)),
    timeU.mul(0.28),
  )).mul(0.5).add(0.5);

  let foamMask;
  let bankMask = float(0.0);
  let edgeAlpha;
  if (isRiver) {
    // Cross-section coordinate: |wUv.x * 2 - 1| = 0 at river center, ~0.72..0.82 at incised waterline, 1.0 tucked inside sloped bank
    const bankDist = abs(wUv.x.mul(2.0).sub(1.0));
    const bankJitter = mx_noise_float(vec3(wXZ.x.mul(0.075), wXZ.y.mul(0.075), float(3.1))).mul(0.045);
    const bankCoord = bankDist.add(bankJitter);

    // Damp dark muddy/shingle bank-contact fringe right where shallow water meets the incised terrain slopes
    const shallowZone = smoothstep(.05, 2.4, depth).oneMinus();
    bankMask = max(shallowZone, smoothstep(.59, .89, bankCoord));

    // Crisp animated bank-contact lapping foam lines (edgeFoam) hugging BOTH incised earthen/rocky riverbanks
    const depthLap = sin(depth.mul(4.8).sub(timeU.mul(3.1)).add(foamNoise.mul(3.8))).mul(0.5).add(0.5);
    const bankLap = sin(bankCoord.mul(30.0).sub(timeU.mul(2.7)).add(foamNoise.mul(3.2))).mul(0.5).add(0.5);
    const contactZone = max(
      shallowZone.mul(smoothstep(float(0.02), float(0.45), depth)),
      smoothstep(.75, .88, bankCoord).oneMinus().mul(smoothstep(.58, .74, bankCoord)),
    );
    const edgeFoam = contactZone
      .mul(smoothstep(float(0.30), float(0.76), depthLap.mul(0.55).add(bankLap.mul(0.45)).mul(foamNoise.add(0.30))))
      .mul(0.72);

    // Crisp multi-octave domain-warped frothy whitewater filaments (ZERO flat marble noise!):
    // Leaves rich dark glacial indigo-teal currents clearly visible between high-contrast foam veins!
    const rapidWarp = mx_noise_float(vec3(
      wUv.x.mul(9.5),
      wUv.y.mul(2.4).sub(timeU.mul(3.4)),
      timeU.mul(0.42),
    ));
    const rapidStreakMain = mx_noise_float(vec3(
      wUv.x.mul(16.5).add(rapidWarp.mul(1.65)),
      wUv.y.mul(4.2).sub(timeU.mul(5.2)),
      timeU.mul(0.65),
    )).mul(0.5).add(0.5);
    const rapidStreakFine = mx_noise_float(vec3(
      wUv.x.mul(34.0).sub(rapidWarp.mul(1.45)),
      wUv.y.mul(8.8).sub(timeU.mul(7.6)),
      timeU.mul(0.95).add(5.3),
    )).mul(0.5).add(0.5);
    const rapidLace = mx_noise_float(vec3(
      wUv.x.mul(58.0).add(rapidWarp.mul(1.1)),
      wUv.y.mul(15.0).sub(timeU.mul(10.2)),
      timeU.mul(1.25).add(9.7),
    )).mul(0.5).add(0.5);
    // Sharp ridged whitewater foam crests (high-contrast frothy lace veins instead of grey clouds!)
    const rapidRidge = float(1.0).sub(abs(mx_noise_float(vec3(
      wUv.x.mul(18.0).add(rapidWarp.mul(1.5)),
      wUv.y.mul(4.6).sub(timeU.mul(5.6)),
      timeU.mul(0.72).add(2.1),
    ))));
    const rapidPattern = rapidStreakMain.mul(0.28)
      .add(rapidStreakFine.mul(0.32))
      .add(rapidLace.mul(0.18))
      .add(pow(rapidRidge, float(2.4)).mul(0.42));
    const rapidFoam = edgeOrRapids
      .mul(smoothstep(float(0.56), float(0.88), rapidPattern))
      .mul(float(1.0).sub(bankMask.mul(0.52)))
      .mul(0.88);
    // Extra churning aerated spray lace concentrated strictly near the dam plunge exit, decaying smoothly downstream
    const plungeTailFroth = pow(edgeOrRapids, float(2.6))
      .mul(smoothstep(float(0.46), float(0.82), rapidStreakFine.mul(0.54).add(rapidLace.mul(0.46))))
      .mul(float(1.0).sub(bankMask.mul(0.60)))
      .mul(0.46);

    // Subtle crisp mid-channel current filaments so dark glacial water reads as fast-moving liquid!
    const currentLine = smoothstep(float(0.68), float(0.92), rapidStreakFine.mul(0.60).add(rapidLace.mul(0.24)).add(hC.mul(0.22)))
      .mul(float(1.0).sub(bankMask.mul(0.82)))
      .mul(0.22);

    foamMask = clamp(edgeFoam.add(rapidFoam).add(plungeTailFroth).add(currentLine), float(0.0), float(0.95));
    // Fade into the shingle over the last metre of water depth. Foam
    // survives farther up the bank than the darker body of the current.
    edgeAlpha = smoothstep(.03, 1.18, depth).mul(.84).add(.15)
      .add(foamMask.mul(.37)).min(.99).mul(smoothstep(.81, .98, bankCoord).oneMinus());
  } else {
    // Lapping alpine shoreline foam along BOTH rocky mountain flanks + curved dam masonry face + wind-driven crest foam
    const shoreZone = smoothstep(.08, 5.2, depth).oneMinus();
    const lapWave = sin(depth.mul(3.4).sub(timeU.mul(2.1)).add(foamNoise.mul(4.2))).mul(0.5).add(0.5);
    const shoreFoam = shoreZone.mul(smoothstep(float(0.42), float(0.82), lapWave.mul(0.64).add(foamNoise.mul(0.46)))).mul(0.66);
    const damLap = edgeOrRapids.mul(smoothstep(float(0.30), float(0.74), foamNoise.add(sin(timeU.mul(2.0).add(wXZ.x.mul(0.18))).mul(0.20)))).mul(0.68);

    // Wind-driven directional alpine wave-crest foam streaks across the expansive 1,550m fjord
    const crestStreak = mx_noise_float(vec3(
      wXZ.x.mul(0.12).add(wXZ.y.mul(0.08)).add(timeU.mul(0.44 * WIND_WORLD_X)),
      wXZ.y.mul(0.22).sub(wXZ.x.mul(0.09)).add(timeU.mul(0.34 * WIND_WORLD_Z)),
      timeU.mul(0.32).add(7.4),
    )).mul(0.5).add(0.5);
    const openWater = smoothstep(float(2.0), float(8.5), depth);
    const crestFoam = smoothstep(float(0.28), float(0.84), hC)
      .mul(smoothstep(float(0.40), float(0.80), crestStreak.mul(0.72).add(foamNoise.mul(0.28))))
      .mul(openWater)
      .mul(0.40);

    foamMask = clamp(shoreFoam.add(damLap).add(crestFoam), float(0.0), float(0.88));
    edgeAlpha = smoothstep(.015, .36, depth).mul(.98);
  }

  const foamCol = mix(
    isRiver ? color(0xdbeaf0) : color(0xb6ccd6),
    color(0x3a4f60),
    nightU.mul(0.85),
  ).mul(cShad);

  // Combine Beer-Lambert dark glacial body, clamped Fresnel reflection (<= 0.46), cloud shadow, glint, and foam
  const litWater = mix(waterBody.mul(mix(float(1.0), float(0.32), nightU)), skyRefl, fresnelMix)
    .mul(mix(float(0.72), float(1.0), cShad))
    .add(sunGlint.mul(waveDetail));

  let finalCol = mix(litWater, foamCol, foamMask.mul(waveDetail.mul(.82).add(.18)));

  // For River Isen, blend damp dark muddy/shingle bank-contact tint right where water meets incised earth slopes
  if (isRiver) {
    const bankNoise = mx_noise_float(vec3(wXZ.x.mul(0.18), wXZ.y.mul(0.18), float(12.7))).mul(0.5).add(0.5);
    const dampBankCol = mix(color(0x0d1416), color(0x1c2420), bankNoise)
      .mul(mix(float(1.0), float(0.34), nightU))
      .mul(mix(float(0.74), float(1.0), cShad));
    // Long, bent streaks still resolve when each pixel spans metres.
    // Broader pools alternate with bright shoals below the cascade.
    const bend = sin(wUv.y.mul(.31)).mul(.54);
    const drift = mx_noise_float(vec3(wUv.x.mul(5).add(bend), wUv.y.mul(.48).sub(timeU.mul(.056)), 4.7));
    const streak = smoothstep(-.44, .57, drift);
    const open = smoothstep(0, 3, depth);
    const current = mix(color(0x163739), color(0x668d96), streak)
      .mul(cShad).mul(mix(1, .24, nightU));
    const farWater = mix(litWater, current, open.mul(.56))
      .add(foamCol.mul(edgeOrRapids).mul(streak).mul(.42));
    finalCol = mix(farWater, finalCol, waveDetail);
    finalCol = mix(finalCol, dampBankCol, bankMask.mul(float(1.0).sub(foamMask.mul(.72))));
  }

  mat.colorNode = vec4(finalCol, edgeAlpha);
  if (!isRiver) mat.roughnessNode = mix(float(.59), mix(float(.18), float(.66), foamMask), waveDetail);
  return mat;
}

// =====================================================================
// 1. GREAT DAM OF THE RIVER ISEN + ALPINE RESERVOIR + RIVER ISEN
// =====================================================================

export function buildIsengardDamAndWater({
  damStoneAlb = null,
  damStoneNrm = null,
  timberAlb = null,
  smokeTex = null,
  clock = null,
  sunDirU = null,
  nightU = null,
  cloudShadowNode = null,
  getTerrainHeight = /** @type {null | ((x: number, z: number) => number)} */ (null),
  riverCurve = null,
  water = null,
  env = null,
} = {}) {
  const rootGroup = new THREE.Group();
  rootGroup.name = 'IsengardDamAndWater';

  const ownsClock = !clock;
  const timeU = clock || uniform(0.0);
  const sunU = sunDirU || uniform(DEFAULT_SUN_DIR.clone());
  const nightUniform = nightU || uniform(0.0);
  const sprayPulseU = uniform(1.0);
  const cShad = resolveCloudShadow(cloudShadowNode, timeU);

  const sampleRawTerrain = (x, z) => (typeof getTerrainHeight === 'function' ? getTerrainHeight(x, z) : 0.0);

  // Local group positioned & oriented identically to the carved NW canyon gorge
  const damGroup = new THREE.Group();
  damGroup.name = 'IsengardGreatDamLocal';
  damGroup.position.set(DAM_ORIGIN.x, DAM_ORIGIN.y, DAM_ORIGIN.z);
  damGroup.rotation.y = DAM_YAW;
  rootGroup.add(damGroup);

  // Sluice gate layout along the curved dam crest:
  // Center hero main sluice (x=0, w=13.5m, sill y=54m) + 2 flanking relief sluices (x=±28.5m, w=7.2m, sill y=55.5m)
  const SLUICES = [
    { x: -28.5, w: 7.2,  sillY: 55.5, crownY: 63.5, isMain: false },
    { x:   0.0, w: 13.4, sillY: 54.0, crownY: 64.5, isMain: true  },
    { x:  28.5, w: 7.2,  sillY: 55.5, crownY: 63.5, isMain: false },
  ];

  // -----------------------------------------------------------------
  // A. CURVED CYCLOPEAN MASONRY DAM WALL + 9 DEEP-RIBBED BUTTRESSES + CLIFF ABUTMENTS (1 draw call)
  // -----------------------------------------------------------------
  const stoneParts = [];

  // 1. Massive battered arched cyclopean main wall tiers spanning x = -94..+94m (deep into BOTH canyon cliffs!)
  // Foundation footing plunges to local y = -24m (world y = 24m) so ZERO gaps ever appear on canyon slopes
  addCurvedArchSection(stoneParts, -96, 96, 26, -24.0, 12.0, -15.5, 22.0, -13.5, 16.5, 0.068);
  // Lower-mid battered stone tier
  addCurvedArchSection(stoneParts, -94, 94, 24,  12.0, 34.0, -13.5, 16.5, -12.0, 11.4, 0.072);
  // Corbelled masonry string-course ledge at y = 34m
  addCurvedArchSection(stoneParts, -90, 90, 22,  33.2, 35.4, -12.4, 12.4, -12.2, 12.0, 0.078);
  // Upper-mid battered stone tier up to sluice sill level (y = 54m)
  addCurvedArchSection(stoneParts, -92, 92, 24,  34.0, 54.0, -12.0, 11.4, -10.8,  7.6, 0.075);
  // Heavy corbelled gallery cornice beneath crest walkway
  addCurvedArchSection(stoneParts, -88, 88, 22,  53.2, 55.2, -11.2,  8.6, -11.0,  8.4, 0.080);

  // 2. Segmented crest wall between the 3 recessed arched sluice tunnels (+1.8m bolder crest: y = 54..68.0m)
  const CREST_RISE = 1.8;
  const crestSpans = [
    [-92.0, -32.1],
    [-24.9,  -6.7],
    [  6.7,  24.9],
    [ 32.1,  92.0],
  ];
  for (const [xa, xb] of crestSpans) {
    const segs = Math.max(4, Math.round((xb - xa) / 6.5));
    addCurvedArchSection(stoneParts, xa, xb, segs, 54.0, 66.2 + CREST_RISE, -10.8, 7.6, -10.2, 6.5, 0.080);
    // Heavy overhanging stone crest coping cap (+1.8m higher & bolder above reservoir waterline)
    addCurvedArchSection(stoneParts, xa, xb, segs, 66.0 + CREST_RISE, 67.8 + CREST_RISE, -11.0, 7.3, -11.0, 7.3, 0.085);
    // Plain, massive, continuous heavy cyclopean stone dam parapet walls (brutal industrial masonry — NO castle battlements!)
    addCurvedArchSection(stoneParts, xa, xb, segs, 67.7 + CREST_RISE, 70.6 + CREST_RISE, 4.1, 7.1, 4.5, 6.8, 0.086);
    // Plain beveled heavy coping capstone running seamlessly along downstream parapet top
    addCurvedArchSection(stoneParts, xa, xb, segs, 70.5 + CREST_RISE, 71.3 + CREST_RISE, 4.2, 7.2, 4.5, 6.9, 0.090);
    // Plain continuous heavy stone upstream wave-wall parapet
    addCurvedArchSection(stoneParts, xa, xb, segs, 67.7 + CREST_RISE, 70.2 + CREST_RISE, -10.7, -8.0, -10.4, -8.3, 0.088);
  }

  // 3. Recessed Arched Sluice Gate Tunnels, Voussoir Stone Lintels & Protruding Spillway Lips
  for (const sl of SLUICES) {
    const cz = damArchCenterZ(sl.x);
    const ry = damArchYaw(sl.x);
    const hw = sl.w * 0.5;
    // Heavy stone spillway chute sill / projecting apron lip
    addBatteredPrism(stoneParts, sl.w + 2.6, 11.5, sl.w + 1.8, 9.5, 4.2, sl.x, sl.sillY - 1.6, cz + 6.8, ry, 0.085, 0.8);
    // Twin massive stepped sluice cheek-piers flanking tunnel opening (raised +1.8m to support plain dam parapet)
    for (const sgn of [-1, 1]) {
      addBatteredPrism(stoneParts, 3.8, 17.8, 3.0, 15.6, 14.5 + CREST_RISE, sl.x + sgn * (hw + 1.6), sl.sillY + 6.8 + CREST_RISE * 0.5, cz - 1.2, ry, 0.082);
    }
    // Deep arched stone voussoir lintel bridge + continuous plain stone parapet beam over the sluice opening
    addMetricBox(stoneParts, sl.w + 4.8, 4.4 + CREST_RISE, 16.4, sl.x, sl.crownY + 2.4 + CREST_RISE * 0.55, cz - 1.4, 0, ry, 0, 0.082);
    addMetricBox(stoneParts, sl.w + 5.2, 2.9, 2.7, sl.x, 69.2 + CREST_RISE, cz + 5.6, 0, ry, 0, 0.086);
    addMetricBox(stoneParts, sl.w + 5.2, 2.5, 2.4, sl.x, 69.0 + CREST_RISE, cz - 9.3, 0, ry, 0, 0.086);
    // Stepped arched voussoir keystone corbels on downstream mouth
    for (let v = -2; v <= 2; v++) {
      const archRise = (1.0 - (v * v) / 6.0) * 1.45;
      addMetricBox(
        stoneParts,
        (sl.w / 4.7),
        2.8,
        3.5,
        sl.x + v * (sl.w * 0.21),
        sl.crownY + archRise + 0.4,
        cz + 6.3,
        0,
        ry,
        -v * 0.14,
        0.09,
      );
    }
  }

  // 4. Plain Cyclopean Stone Dam Parapet — NO castle-style crenellations or merlon blocks!
  //    (Continuous heavy battered stone breastwork & coping cap in step 2 + sluice parapet beams in step 3
  //     give Saruman's dam its authentic brutal industrial Two Towers cyclopean masonry skyline.)

  // 5. 9 Deep-Ribbed Tapered Cyclopean Stone Buttresses sweeping across the arched downstream face!
  // Positioned symmetrically around the 3 sluice channels (1 central sub-sluice cutwater + 4 flanking pairs = 9)
  const NINE_BUTTRESS_XS = [-67.0, -50.5, -35.5, -18.0, 0.0, 18.0, 35.5, 50.5, 67.0];
  for (let i = 0; i < NINE_BUTTRESS_XS.length; i++) {
    const bx = NINE_BUTTRESS_XS[i];
    const isCenterCutwater = (i === 4);
    const cz = damArchCenterZ(bx);
    const ry = damArchYaw(bx);
    const sinY = Math.sin(ry);
    const cosY = Math.cos(ry);
    // Forward direction (+Z in local buttress frame)
    const fwdX = -sinY;
    const fwdZ = cosY;

    // Massive foundation plinth jutting far forward into canyon rock
    addBatteredPrism(
      stoneParts,
      isCenterCutwater ? 6.2 : 8.4,
      19.0,
      isCenterCutwater ? 4.8 : 6.8,
      14.0,
      36.0,
      bx + fwdX * 19.5,
      -4.0,
      cz + fwdZ * 19.5,
      ry,
      0.075,
      -2.2,
    );
    // Mid battered buttress tier
    addBatteredPrism(
      stoneParts,
      isCenterCutwater ? 4.6 : 6.8,
      14.2,
      isCenterCutwater ? 3.4 : 5.4,
      9.6,
      28.0,
      bx + fwdX * 14.5,
      27.5,
      cz + fwdZ * 14.5,
      ry,
      0.080,
      -2.0,
    );
    // Upper buttress crown pier (center cutwater stops cleanly below central sluice spillway lip at y=50m!)
    if (!isCenterCutwater) {
      addBatteredPrism(
        stoneParts,
        5.8,
        10.5,
        4.6,
        7.0,
        26.5 + CREST_RISE,
        bx + fwdX * 9.8,
        53.5 + CREST_RISE * 0.5,
        cz + fwdZ * 9.8,
        ry,
        0.082,
        -1.5,
      );
      // Flush sloped cyclopean buttress shoulder cap terminating cleanly at the plain parapet rim (NO castle turret!)
      addBatteredPrism(
        stoneParts,
        5.2,
        7.6,
        4.2,
        5.6,
        2.4,
        bx + fwdX * 7.6,
        67.6 + CREST_RISE,
        cz + fwdZ * 7.6,
        ry,
        0.088,
      );
    }
    // Deep sloped triangular forward buttress spine rib (signature Saruman sharp masonry profile)
    const ribH = isCenterCutwater ? 48.0 : 66.0;
    const ribY = isCenterCutwater ? 18.0 : 28.0;
    addMetricBox(
      stoneParts,
      isCenterCutwater ? 3.2 : 4.2,
      ribH,
      6.4,
      bx + fwdX * 18.5,
      ribY,
      cz + fwdZ * 18.5,
      -0.25,
      ry,
      0,
      0.082,
    );
  }

  // 6. Massive Canyon Cliff Stone Abutments & Wing Bastions (deeply embedded -36m into BOTH canyon cliff walls!)
  for (const sgn of [-1, 1]) {
    const ax = sgn * 84.0;
    const cz = damArchCenterZ(ax);
    const ry = damArchYaw(ax) + sgn * 0.22;
    // Huge battered rock-anchored wing bastion plunging to y = -36m (zero floating ends!)
    addBatteredPrism(stoneParts, 30.0, 48.0, 23.0, 36.0, 108.0, ax + sgn * 8.0, 18.0, cz + 4.0, ry, 0.062);
    // Secondary terraced abutment shoulder extending out to ±124m deeply keyed into canyon cliff rock
    addBatteredPrism(stoneParts, 38.0, 56.0, 28.0, 44.0, 102.0, ax + sgn * 28.0, 17.0, cz + 10.0, ry, 0.058);
    // Downstream gorge retaining wing wall cradling plunge pool edges down into canyon bedrock
    addBatteredPrism(stoneParts, 18.0, 36.0, 12.0, 26.0, 54.0, sgn * 48.0, -2.0, cz + 26.0, sgn * 0.35, 0.068);
  }

  const damStoneGeo = mergeGeos(stoneParts);
  const damStoneMat = new THREE.MeshStandardNodeMaterial({ roughness: 0.88, metalness: 0.08 });

  // World-space stone texture + cyclopean ashlar relief + vertical seepage streaks + alpine moss + splash wetness
  const wX = positionWorld.x;
  const wY = positionWorld.y;
  const wZ = positionWorld.z;
  const stoneUv = vec2(wX.add(wZ).mul(0.036), wY.mul(0.052));
  const baseStone = damStoneAlb
    ? texture(damStoneAlb, stoneUv).rgb
    : color(0x3a4045);

  // Crisp cyclopean masonry course mortar grooves & staggered block tonal variation for clear wide-shot relief
  const courseWave = abs(sin(positionLocal.y.mul(1.42)));
  const courseMortar = smoothstep(float(0.06), float(0.24), courseWave);
  const blockJoint = abs(sin(positionLocal.x.mul(0.68).add(sin(positionLocal.y.mul(0.71)).mul(1.8))));
  const blockMortar = smoothstep(float(0.05), float(0.22), blockJoint);
  const mortarShadow = mix(float(0.56), float(1.0), courseMortar.mul(0.62).add(blockMortar.mul(0.38)));
  const blockTone = mx_noise_float(vec3(positionLocal.x.mul(0.22), positionLocal.y.mul(0.34), positionLocal.z.mul(0.22))).mul(0.5).add(0.5);
  const cyclopeanVar = mix(float(0.80), float(1.18), blockTone).mul(mortarShadow);

  // Vertical water-seepage streaks stretched 8x vertically down the dam face
  const streakN1 = mx_noise_float(vec3(positionLocal.x.mul(0.28), positionLocal.y.mul(0.032), positionLocal.z.mul(0.22))).mul(0.5).add(0.5);
  const streakN2 = mx_noise_float(vec3(positionLocal.x.mul(0.72), positionLocal.y.mul(0.065), float(2.7))).mul(0.5).add(0.5);
  // Concentrate seepage streaks below the sluice sills and mortar seams
  const belowCrest = smoothstep(float(65.5), float(50.0), positionLocal.y);
  const nearCenterSluice = exp(positionLocal.x.div(11.0).pow(2.0).negate());
  const nearSideSluice = exp(abs(positionLocal.x).sub(28.5).div(7.0).pow(2.0).negate());
  const sluiceSeep = clamp(nearCenterSluice.add(nearSideSluice).mul(0.85).add(0.36), float(0.0), float(1.0));
  const seepage = smoothstep(float(0.34), float(0.74), streakN1.mul(0.62).add(streakN2.mul(0.38)))
    .mul(belowCrest)
    .mul(sluiceSeep);

  // Lower waterfall splash wetness zone (world y < 78m) + damp reservoir crest mist
  const splashWet = smoothstep(float(80.0), float(52.0), wY);
  const crestDamp = smoothstep(float(64.0), float(70.5), positionLocal.y).mul(0.34);
  const totalWet = clamp(seepage.mul(0.88).add(splashWet.mul(0.82)).add(crestDamp), float(0.0), float(1.0));

  // Rich dark olive-slate alpine moss clinging to damp ledges, buttress shoulders, seepage & parapet coping
  const mossNoise = mx_noise_float(vec3(positionLocal.x.mul(0.15), positionLocal.y.mul(0.12), positionLocal.z.mul(0.15))).mul(0.5).add(0.5);
  const mossPatch = smoothstep(float(0.38), float(0.74), mossNoise)
    .mul(clamp(normalWorld.y.mul(0.78).add(seepage.mul(0.72)).add(0.16), float(0.0), float(1.0)))
    .mul(smoothstep(float(73.0), float(20.0), positionLocal.y));

  // Crisp cool overcast silver-stone edge highlight on top parapet battlements & coping rims
  const topHighlight = smoothstep(float(0.62), float(0.92), normalWorld.y).mul(smoothstep(float(58.0), float(69.5), positionLocal.y));

  let stoneCol = baseStone.mul(cyclopeanVar).mul(mix(float(0.60), float(0.26), totalWet));
  stoneCol = mix(stoneCol, color(0x3a3f2b), mossPatch.mul(0.68));
  stoneCol = mix(stoneCol, stoneCol.mul(1.28).add(vec3(0.035, 0.045, 0.052)), topHighlight.mul(0.45));
  damStoneMat.colorNode = stoneCol.mul(cShad);
  const damUpClamp = smoothstep(float(0.35), float(0.85), normalWorld.y);
  damStoneMat.roughnessNode = mix(mix(float(0.88), float(0.42), totalWet), float(0.76), damUpClamp);

  if (damStoneNrm) {
    damStoneNrm.wrapS = damStoneNrm.wrapT = THREE.RepeatWrapping;
    damStoneMat.normalMap = damStoneNrm;
    damStoneMat.normalScale = new THREE.Vector2(1.85, 1.85);
  }

  const damStoneMesh = new THREE.Mesh(damStoneGeo, damStoneMat);
  damStoneMesh.name = 'IsengardDamStone';
  damStoneMesh.frustumCulled = false;
  damStoneMesh.receiveShadow = true;
  damGroup.add(damStoneMesh);

  // -----------------------------------------------------------------
  // A2. MASSIVE JAGGED DARK-BASALT CANYON ABUTMENT CLIFF CRAGS (1 merged draw call, 3-axis triplanar wet basalt PBR!)
  //     Anchors BOTH left & right stone dam wings + plunge pool gorge flanks into rugged mountain canyon rock walls!
  // -----------------------------------------------------------------
  const cliffParts = [];
  const terrainLocalYAt = (lx, lz, fallbackY) => {
    if (typeof getTerrainHeight !== 'function') return fallbackY;
    const wp = damToWorld(lx, 0, lz);
    return sampleRawTerrain(wp.x, wp.z) - DAM_ORIGIN.y;
  };

  // Place sculpted basalt cliff crags on BOTH canyon flanks (left sgn=-1, right sgn=+1) with distinct geological seeds
  for (const sgn of [-1, 1]) {
    const sideSeed = sgn < 0 ? 11.7 : 29.3;
    const asym = sgn < 0 ? 1.0 : -1.0;

    // Tier 1: Primary Dam-Wing Anchor Cliff Crags locking tightly around & ABOVE the stone wing bastions (|lx| = 84..128m)
    const wingSpecs = [
      { lx:  84, lz:  16, rx: 28, ry: 52, rz: 26, topY: 74, yaw: 0.25, pitch: -0.06, roll: -0.14 },
      { lx: 102, lz:   2, rx: 36, ry: 62, rz: 32, topY: 86, yaw: 0.62, pitch:  0.04, roll: -0.18 },
      { lx: 122, lz: -14, rx: 40, ry: 70, rz: 36, topY: 98, yaw: 1.05, pitch: -0.05, roll: -0.16 },
      { lx:  92, lz: -22, rx: 32, ry: 56, rz: 30, topY: 82, yaw: 1.48, pitch:  0.06, roll: -0.12 },
    ];
    wingSpecs.forEach((sp, k) => {
      const lx = sgn * (sp.lx + asym * (k % 2 === 0 ? 3.5 : -2.5));
      const lz = sp.lz + asym * (k % 2 === 0 ? -3.0 : 4.0);
      const groundY = terrainLocalYAt(lx, lz, sp.topY - sp.ry * 0.65);
      const cy = Math.max(groundY + sp.ry * 0.20, sp.topY - sp.ry * 0.78);
      addBasaltCliffCrag(
        cliffParts,
        lx, cy, lz,
        sp.rx, sp.ry, sp.rz,
        sgn * sp.yaw + k * 0.31,
        sp.pitch,
        sgn * sp.roll,
        sideSeed + k * 2.13,
        sgn * 0.16,
      );
    });

    // Tier 2: Towering Outer Canyon Gorge Rim & Shoulder Crags climbing high up the flanking slopes (|lx| = 136..228m)
    const rimSpecs = [
      { lx: 146, lz:  26, rx: 40, ry: 66, rz: 34, topY:  98, yaw: 0.42 },
      { lx: 168, lz:  -6, rx: 46, ry: 76, rz: 38, topY: 114, yaw: 0.94 },
      { lx: 196, lz:  18, rx: 48, ry: 80, rz: 40, topY: 124, yaw: 1.38 },
      { lx: 184, lz: -44, rx: 44, ry: 72, rz: 38, topY: 112, yaw: 1.86 },
      { lx: 222, lz: -24, rx: 52, ry: 84, rz: 44, topY: 132, yaw: 2.24 },
      { lx: 152, lz:  62, rx: 38, ry: 58, rz: 34, topY:  84, yaw: 0.72 },
    ];
    rimSpecs.forEach((sp, k) => {
      const lx = sgn * (sp.lx + asym * (k % 2 === 0 ? 5.0 : -4.0));
      const lz = sp.lz + asym * (k % 2 === 0 ? 5.0 : -4.5);
      const groundY = terrainLocalYAt(lx, lz, sp.topY - sp.ry * 0.6);
      const cy = Math.max(groundY + sp.ry * 0.12, sp.topY - sp.ry * 0.80);
      addBasaltCliffCrag(
        cliffParts,
        lx, cy, lz,
        sp.rx, sp.ry, sp.rz,
        sgn * sp.yaw + k * 0.47,
        (k % 2 === 0 ? 0.05 : -0.05),
        sgn * -0.14,
        sideSeed + 10.5 + k * 2.71,
        sgn * 0.20,
      );
    });

    // Tier 3: Wet Dark-Basalt Gorge Walls & Plunge-Pool Shoulder Crags framing BOTH riverbanks (|lx| = 56..134m, lz = 28..126m)
    const gorgeSpecs = [
      { lx:  58, lz:  34, rx: 17, ry: 26, rz: 19, topY: 28, yaw: 0.35 },
      { lx:  76, lz:  42, rx: 24, ry: 38, rz: 25, topY: 48, yaw: 0.82 },
      { lx: 108, lz:  48, rx: 32, ry: 50, rz: 28, topY: 66, yaw: 1.24 },
      { lx:  60, lz:  66, rx: 18, ry: 25, rz: 22, topY: 25, yaw: 1.62 },
      { lx:  86, lz:  76, rx: 26, ry: 40, rz: 26, topY: 46, yaw: 2.04 },
      { lx: 118, lz:  88, rx: 34, ry: 50, rz: 30, topY: 64, yaw: 2.45 },
      { lx:  64, lz: 104, rx: 20, ry: 26, rz: 24, topY: 24, yaw: 0.54 },
      { lx:  94, lz: 114, rx: 28, ry: 38, rz: 26, topY: 42, yaw: 1.18 },
    ];
    gorgeSpecs.forEach((sp, k) => {
      const lx = sgn * (sp.lx + asym * (k % 2 === 0 ? 2.5 : -2.0));
      const lz = sp.lz + asym * (k % 2 === 0 ? -3.5 : 3.5);
      const groundY = terrainLocalYAt(lx, lz, sp.topY - sp.ry * 0.6);
      const cy = Math.max(groundY + sp.ry * 0.14, sp.topY - sp.ry * 0.78);
      addBasaltCliffCrag(
        cliffParts,
        lx, cy, lz,
        sp.rx, sp.ry, sp.rz,
        sgn * sp.yaw + k * 0.29,
        (k % 2 === 0 ? -0.06 : 0.05),
        sgn * -0.10,
        sideSeed + 24.3 + k * 1.97,
        sgn * 0.12,
      );
    });

    // Tier 4: Upstream Reservoir Canyon Headland Cliffs framing the fjord portal behind the dam wings (lz = -112..-42m)
    const upSpecs = [
      { lx: 122, lz: -54, rx: 34, ry: 58, rz: 30, topY:  90, yaw: 0.65 },
      { lx: 158, lz: -78, rx: 42, ry: 68, rz: 36, topY: 106, yaw: 1.32 },
      { lx: 136, lz: -108, rx: 36, ry: 60, rz: 34, topY:  94, yaw: 1.95 },
    ];
    upSpecs.forEach((sp, k) => {
      const lx = sgn * (sp.lx + asym * (k === 1 ? 6.0 : -3.0));
      const lz = sp.lz + asym * 4.5;
      const groundY = terrainLocalYAt(lx, lz, sp.topY - sp.ry * 0.6);
      const cy = Math.max(groundY + sp.ry * 0.14, sp.topY - sp.ry * 0.78);
      addBasaltCliffCrag(
        cliffParts,
        lx, cy, lz,
        sp.rx, sp.ry, sp.rz,
        sgn * sp.yaw,
        0.04,
        sgn * -0.14,
        sideSeed + 41.7 + k * 3.11,
        sgn * 0.18,
      );
    });
  }

  const cliffGeo = mergeGeos(cliffParts);
  // Step the west abutment down toward the open valley. Leave the dam
  // wings and the rock below the reservoir line untouched.
  const cliffPos = cliffGeo.attributes.position;
  for (let i = 0; i < cliffPos.count; i++) {
    const shoulder = ramp(-cliffPos.getX(i), 92, 216);
    const aboveWater = Math.max(0, cliffPos.getY(i) - RESERVOIR_LOCAL_Y);
    cliffPos.setY(i, cliffPos.getY(i) - aboveWater * shoulder * 0.80);
  }
  cliffGeo.computeVertexNormals();
  const cliffMat = new THREE.MeshStandardNodeMaterial({ roughness: 0.88, metalness: 0.08 });

  // Full 3-axis world-space triplanar wet dark-basalt rock PBR (zero UV stretching on vertical canyon walls!)
  if (damStoneAlb) {
    damStoneAlb.wrapS = damStoneAlb.wrapT = THREE.RepeatWrapping;
  }
  if (damStoneNrm) {
    damStoneNrm.wrapS = damStoneNrm.wrapT = THREE.RepeatWrapping;
  }
  const triBasaltTex = damStoneAlb
    ? sampleTriplanarAlbedo(damStoneAlb, positionWorld, normalWorldGeometry, 0.038, 0.048, 4.0)
    : color(0x282e34);

  // Geological horizontal basalt strata + vertical columnar cleavage fissures
  const strataWarp = mx_noise_float(positionWorld.mul(0.032)).mul(3.2);
  const strataBand = sin(positionWorld.y.mul(0.32).add(strataWarp)).mul(0.5).add(0.5);
  const fissureNoise = abs(mx_noise_float(vec3(positionWorld.x.mul(0.14), positionWorld.y.mul(0.045), positionWorld.z.mul(0.14))));
  const fissureDark = smoothstep(float(0.04), float(0.28), fissureNoise);
  const microGrain = mx_noise_float(positionWorld.mul(0.24)).mul(0.5).add(0.5);

  // Dark volcanic/alpine charcoal basalt base (#14191e -> #2b3238)
  const basaltTone = mix(color(0x161b20), color(0x323940), strataBand.mul(0.55).add(microGrain.mul(0.45)));
  let cliffCol = mix(basaltTone, triBasaltTex.mul(basaltTone).mul(2.15), float(0.68))
    .mul(mix(float(0.46), float(1.12), fissureDark));

  // Waterfall plunge-pool mist & lower gorge rock wetness (glossy dark wet basalt near water y < 78m!)
  const gorgeWetY = smoothstep(float(82.0), float(53.0), positionWorld.y);
  const gorgeSprayProx = smoothstep(float(125.0), float(42.0), abs(positionLocal.x))
    .mul(smoothstep(float(-15.0), float(32.0), positionLocal.z));
  const cliffWet = clamp(gorgeWetY.mul(0.75).add(gorgeSprayProx.mul(0.55)), float(0.0), float(1.0));
  cliffCol = cliffCol.mul(mix(float(0.95), float(0.42), cliffWet));

  // Damp highland alpine moss/peat clinging to upward-facing cliff ledges so crags fuse naturally into the hillsides
  const cliffMossN = mx_noise_float(vec3(positionWorld.x.mul(0.055), positionWorld.y.mul(0.04), positionWorld.z.mul(0.055))).mul(0.5).add(0.5);
  const cliffMoss = smoothstep(float(0.56), float(0.84), normalWorld.y)
    .mul(smoothstep(float(0.32), float(0.74), cliffMossN))
    .mul(float(1.0).sub(cliffWet.mul(0.45)));
  cliffCol = mix(cliffCol, color(0x464833), cliffMoss.mul(0.64));

  // Crisp cool overcast weathered silver-basalt edge highlight on sharp exposed cliff ridges
  const ridgeEdge = smoothstep(float(0.28), float(0.78), normalWorld.y)
    .mul(smoothstep(float(0.52), float(0.88), microGrain))
    .mul(float(1.0).sub(cliffMoss));
  cliffCol = mix(cliffCol, cliffCol.mul(1.26).add(vec3(0.025, 0.032, 0.038)), ridgeEdge.mul(0.36));

  cliffMat.colorNode = cliffCol.mul(mix(float(1.0), float(0.32), nightUniform)).mul(cShad);
  const cliffUpClamp = smoothstep(float(0.30), float(0.82), normalWorld.y);
  cliffMat.roughnessNode = mix(mix(float(0.90), float(0.44), cliffWet), float(0.80), cliffUpClamp);

  if (damStoneNrm) {
    const cliffWorldN = sampleTriplanarNormal(damStoneNrm, positionWorld, normalWorldGeometry, 0.042, 0.052, 1.72, 4.0);
    cliffMat.normalNode = transformNormalByViewMatrix(cliffWorldN, cameraViewMatrix);
  }

  const cliffMesh = new THREE.Mesh(cliffGeo, cliffMat);
  cliffMesh.name = 'IsengardDamAbutmentCliffs';
  cliffMesh.frustumCulled = false;
  cliffMesh.receiveShadow = true;
  damGroup.add(cliffMesh);

  // -----------------------------------------------------------------
  // B. FORGED IRON PORTCULLIS GRATES, WINCH GEARS & STRUCTURAL BRACING (1 draw call)
  // -----------------------------------------------------------------
  const ironParts = [];

  for (const sl of SLUICES) {
    const cz = damArchCenterZ(sl.x);
    const ry = damArchYaw(sl.x);
    const nBars = sl.isMain ? 11 : 7;
    const grateH = sl.isMain ? 6.4 : 5.4;
    const grateY = sl.sillY + 6.4; // Lifted partially so foaming water roars underneath!
    // Vertical heavy portcullis iron bars + sharpened bottom spikes
    for (let b = 0; b < nBars; b++) {
      const bf = nBars > 1 ? b / (nBars - 1) - 0.5 : 0;
      const bx = sl.x + bf * (sl.w - 1.1);
      addMetricBox(ironParts, 0.34, grateH, 0.34, bx, grateY, cz + 4.8, 0, ry, 0, 0.25);
    }
    // 3 Horizontal riveted crossbars on each portcullis gate
    for (const cyOff of [-grateH * 0.42, 0.0, grateH * 0.42]) {
      addMetricBox(ironParts, sl.w - 0.4, 0.42, 0.46, sl.x, grateY + cyOff, cz + 4.8, 0, ry, 0, 0.25);
    }
    // Overhead iron winch drum, twin hoist chains & toothed gear wheels above each sluice
    const drumY = sl.crownY + 9.2 + CREST_RISE;
    addMetricBox(ironParts, sl.w + 1.2, 1.05, 1.05, sl.x, drumY, cz + 4.5, 0.4, ry, 0, 0.25);
    for (const sgn of [-1, 1]) {
      // Heavy iron spoked winch wheel
      addMetricBox(ironParts, 0.45, 3.2, 3.2, sl.x + sgn * (sl.w * 0.46), drumY, cz + 4.5, 0.78, ry, 0, 0.25);
      // Tensioned vertical hoist chain down to portcullis
      addMetricBox(ironParts, 0.24, drumY - grateY, 0.24, sl.x + sgn * (sl.w * 0.32), (drumY + grateY) * 0.5, cz + 4.65, 0, ry, 0, 0.3);
    }
  }

  // Heavy forged-iron masonry tie-back straps & anchor plates bolted across the 9 buttresses
  for (let i = 0; i < NINE_BUTTRESS_XS.length; i++) {
    const bx = NINE_BUTTRESS_XS[i];
    const cz = damArchCenterZ(bx);
    const ry = damArchYaw(bx);
    for (const [ty, tz] of [[24, 17.5], [46, 12.2]]) {
      if (i === 4 && ty > 40) continue;
      addMetricBox(ironParts, 6.2, 0.75, 0.55, bx, ty, cz + tz, 0, ry, 0, 0.25);
      addMetricBox(ironParts, 1.4, 2.2, 0.75, bx, ty, cz + tz + 0.15, 0, ry, 0, 0.25);
    }
  }

  const damIronGeo = mergeGeos(ironParts);
  const damIronMat = new THREE.MeshStandardNodeMaterial({ roughness: 0.42, metalness: 0.78 });
  const rustVar = mx_noise_float(positionWorld.mul(0.28)).mul(0.5).add(0.5);
  damIronMat.colorNode = mix(color(0x16191d), color(0x2d241d), rustVar.mul(0.45)).mul(cShad);
  const damIronMesh = new THREE.Mesh(damIronGeo, damIronMat);
  damIronMesh.name = 'IsengardDamIron';
  damIronMesh.frustumCulled = false;
  damGroup.add(damIronMesh);

  // -----------------------------------------------------------------
  // C. MULTI-TIERED TIMBER CRANE GANTRIES, CATWALKS & SCAFFOLDING (1 draw call)
  // -----------------------------------------------------------------
  const timberParts = [];

  // 3 Curved horizontal wooden catwalk galleries clinging to the arched downstream dam face
  const catwalks = [
    { y: 19.5, zOff: 21.5, xSpan: 64 },
    { y: 37.5, zOff: 16.5, xSpan: 68 },
    { y: 55.2, zOff: 10.6, xSpan: 72 },
  ];
  for (const cw of catwalks) {
    // Decking plank run & outer guardrail following arch curve
    addCurvedArchSection(timberParts, -cw.xSpan, cw.xSpan, 18, cw.y, cw.y + 0.55, cw.zOff - 2.6, cw.zOff + 1.2, cw.zOff - 2.6, cw.zOff + 1.2, 0.22);
    addCurvedArchSection(timberParts, -cw.xSpan, cw.xSpan, 18, cw.y + 1.25, cw.y + 1.55, cw.zOff + 0.9, cw.zOff + 1.2, cw.zOff + 0.9, cw.zOff + 1.2, 0.25);
  }

  // 8 Battered vertical timber scaffolding bents with cross-bracing between the 9 buttresses
  const scafXs = [-59, -43, -26.5, -9.5, 9.5, 26.5, 43, 59];
  for (const sx of scafXs) {
    const cz = damArchCenterZ(sx);
    const ry = damArchYaw(sx);
    addMetricBox(timberParts, 0.62, 58.0, 0.62, sx - 1.4, 28.0, cz + 18.8, -0.20, ry, 0, 0.22);
    addMetricBox(timberParts, 0.62, 58.0, 0.62, sx + 1.4, 28.0, cz + 18.8, -0.20, ry, 0, 0.22);
    for (const cy of [12, 24, 36, 48]) {
      const zFace = cz + 23.0 - cy * 0.205;
      addMetricBox(timberParts, 3.6, 0.42, 0.42, sx, cy, zFace, 0, ry, 0, 0.22);
      // Diagonal X-bracing struts
      addMetricBox(timberParts, 0.32, 9.4, 0.32, sx, cy + 5.2, zFace - 0.8, 0, ry, 0.44, 0.22);
      addMetricBox(timberParts, 0.32, 9.4, 0.32, sx, cy + 5.2, zFace - 0.8, 0, ry, -0.44, 0.22);
    }
  }

  // 3 Overhead Timber Crane Gantries & Sluice Hoist Towers atop the dam crest
  for (const sl of SLUICES) {
    const cz = damArchCenterZ(sl.x);
    const ry = damArchYaw(sl.x);
    const hTower = sl.isMain ? 15.5 : 11.5;
    const baseY = sl.crownY + 3.6 + CREST_RISE;
    const span = sl.w * 0.5 + 1.4;
    // Twin heavy A-frame timber hoist legs on both sides of the sluice
    for (const sgn of [-1, 1]) {
      addMetricBox(timberParts, 0.95, hTower, 0.95, sl.x + sgn * span, baseY + hTower * 0.46, cz + 3.2, -0.14, ry, 0, 0.20);
      addMetricBox(timberParts, 0.95, hTower, 0.95, sl.x + sgn * span, baseY + hTower * 0.46, cz - 3.6, 0.14, ry, 0, 0.20);
      // Horizontal tie-beam
      addMetricBox(timberParts, 0.72, 0.72, 8.2, sl.x + sgn * span, baseY + hTower * 0.75, cz - 0.2, 0, ry, 0, 0.20);
    }
    // Overhead heavy gantry bridge beam & pitched protective shingle canopy roof
    const topY = baseY + hTower * 0.88;
    addMetricBox(timberParts, sl.w + 5.2, 1.15, 2.2, sl.x, topY, cz + 1.4, 0, ry, 0, 0.20);
    addMetricBox(timberParts, sl.w + 5.2, 1.15, 2.2, sl.x, topY, cz - 1.8, 0, ry, 0, 0.20);
    // Cantilevered wooden derrick crane jib projecting over the downstream face on main & side towers
    if (sl.isMain) {
      addMetricBox(timberParts, 0.85, 0.95, 18.5, sl.x - 5.2, topY + 2.8, cz + 6.5, -0.26, ry, 0, 0.20);
      addMetricBox(timberParts, 0.85, 0.95, 18.5, sl.x + 5.2, topY + 2.8, cz + 6.5, -0.26, ry, 0, 0.20);
      addMetricBox(timberParts, 12.2, 0.65, 0.65, sl.x, topY + 5.2, cz + 14.5, 0, ry, 0, 0.20);
    }
  }

  const damTimberGeo = mergeGeos(timberParts);
  const damTimberMat = new THREE.MeshStandardNodeMaterial({ roughness: 0.92, metalness: 0.04 });
  const timberBase = timberAlb
    ? texture(timberAlb, vec2(positionWorld.x.add(positionWorld.z).mul(0.22), positionWorld.y.mul(0.22))).rgb.mul(0.46)
    : color(0x261f18);
  const timberWet = smoothstep(float(82.0), float(52.0), positionWorld.y);
  damTimberMat.colorNode = mix(timberBase, timberBase.mul(0.55), timberWet).mul(cShad);
  const damTimberMesh = new THREE.Mesh(damTimberGeo, damTimberMat);
  damTimberMesh.name = 'IsengardDamTimber';
  damTimberMesh.frustumCulled = false;
  damGroup.add(damTimberMesh);

  // -----------------------------------------------------------------
  // D. One indexed surface from the arched dam to the mountain spring.
  // Keep the original lake grid density and share the inlet row with the river.
  const LAKE_NX = 84;
  const basinRows = 112;
  const LAKE_NZ = basinRows + Math.ceil((HEADWATER_M - LAKE_LENGTH_M) / 18);
  const LAKE_MAX_HALF_W = 320;
  const lakeVertCount = (LAKE_NX + 1) * (LAKE_NZ + 1);
  const lakePos = new Float32Array(lakeVertCount * 3);
  const lakeUv = new Float32Array(lakeVertCount * 2);
  const lakeMeta = new Float32Array(lakeVertCount * 2); // (depthMeters, damContactWeight)
  const lakeIdx = lakeVertCount > 65535
    ? new Uint32Array(LAKE_NX * LAKE_NZ * 6)
    : new Uint16Array(LAKE_NX * LAKE_NZ * 6);

  for (let iz = 0; iz <= LAKE_NZ; iz++) {
    const vz = Math.min(1, iz / basinRows);
    const d = LAKE_LENGTH_M * (0.58 * vz + 0.42 * vz * vz)
      + (HEADWATER_M - LAKE_LENGTH_M) * (Math.max(0, iz - basinRows) / (LAKE_NZ - basinRows));
    const { center, halfWidth, waterY } = upstreamProfile(d);
    // Cover the interpolated shoreline even on the coarse outer mountain grid.
    const halfW = Math.min(LAKE_MAX_HALF_W, halfWidth + 84 + 26 * ramp(d, 170, 560));

    for (let ix = 0; ix <= LAKE_NX; ix++) {
      const ux = ix / LAKE_NX; // 0..1 across fjord width
      const sx = ux * 2.0 - 1.0; // -1..+1
      const lx = center + sx * halfW;

      // Conform front edge tightly into the dam's arched upstream masonry face!
      const zFront = damArchCenterZ(lx) - 6.5;
      const lz = -d + zFront * (1 - ramp(d, 0, 160));
      const distFromDam = Math.max(0.0, zFront - lz);

      const wPos = damToWorld(lx, waterY - DAM_ORIGIN.y, lz);
      const bedY = sampleRawTerrain(wPos.x, wPos.z);

      // Depth controls shoreline foam and damps the swell over shallow banks.
      const fjordRelX = sx / 0.78;
      let depth = typeof getTerrainHeight === 'function'
        ? Math.max(0.0, waterY - bedY)
        : Math.max(
            0.0,
            32.0 * Math.exp(-(fjordRelX * fjordRelX) * 1.45) * (0.24 + 0.76 * Math.sin(clamp01(vz) * Math.PI * 0.92 + 0.08)),
          );

      // Ensure water directly against the curved dam interior wall always has real glacial depth
      if (distFromDam < 28.0 && Math.abs(lx) < 84.0) {
        depth = Math.max(depth, lerp(32.0, 4.5, Math.abs(lx) / 84.0));
      }

      // Physical-meter dam masonry contact weight for animated lapping foam right against the curved dam face
      const damContact = smooth(1.0 - distFromDam / 16.0) * smooth(1.0 - Math.abs(lx) / 88.0);

      const vi = iz * (LAKE_NX + 1) + ix;
      lakePos[vi * 3 + 0] = lx;
      lakePos[vi * 3 + 1] = waterY - DAM_ORIGIN.y;
      lakePos[vi * 3 + 2] = lz;
      // Uniform physical-meter UVs so wave ripples never stretch across the 1,550m x 640m fjord
      lakeUv[vi * 2 + 0] = lx * 0.045;
      lakeUv[vi * 2 + 1] = lz * 0.045;
      lakeMeta[vi * 2 + 0] = depth;
      lakeMeta[vi * 2 + 1] = damContact;
    }
  }
  let li = 0;
  for (let iz = 0; iz < LAKE_NZ; iz++) {
    for (let ix = 0; ix < LAKE_NX; ix++) {
      const a = iz * (LAKE_NX + 1) + ix;
      const b = a + 1;
      const c = a + (LAKE_NX + 1);
      const d = c + 1;
      // Winding order for upward +Y normal (since lz decreases as iz increases, (+X) x (-Z) = +Y)
      lakeIdx[li++] = a; lakeIdx[li++] = b; lakeIdx[li++] = c;
      lakeIdx[li++] = b; lakeIdx[li++] = d; lakeIdx[li++] = c;
    }
  }
  const lakeGeo = new THREE.BufferGeometry();
  lakeGeo.setAttribute('position', new THREE.BufferAttribute(lakePos, 3));
  lakeGeo.setAttribute('uv', new THREE.BufferAttribute(lakeUv, 2));
  lakeGeo.setAttribute('aWaterMeta', new THREE.BufferAttribute(lakeMeta, 2));
  lakeGeo.setIndex(new THREE.BufferAttribute(lakeIdx, 1));
  lakeGeo.computeVertexNormals();

  const lakeMat = buildAlpineWaterMaterial({
    timeU,
    sunDirU: sunU,
    nightU: nightUniform,
    cShad,
    isRiver: false,
  });
  const lakeMesh = new THREE.Mesh(lakeGeo, lakeMat);
  lakeMesh.name = 'IsengardAlpineReservoir';
  lakeMesh.frustumCulled = false;
  lakeMesh.renderOrder = 1;
  damGroup.add(lakeMesh);
  bindSierraMaterial(water, lakeMesh, () => createSierraWaterMaterial({
    water, kind: 'lake', timeU, sunDirU: sunU, nightU: nightUniform, cShad, env,
    windDir: [WIND_WORLD_X, WIND_WORLD_Z],
  }));

  // -----------------------------------------------------------------
  // E. MULTI-STAGE FOAMING TRIPLE SLUICE SPILLWAYS (1 merged draw call)
  // -----------------------------------------------------------------
  const spillParts = [];
  for (const sl of SLUICES) {
    const cz = damArchCenterZ(sl.x);
    const ry = damArchYaw(sl.x);
    const cosY = Math.cos(ry);
    const sinY = Math.sin(ry);
    const fwdX = -sinY;
    const fwdZ = cosY;
    const rightX = cosY;
    const rightZ = sinY;

    const chuteW = sl.isMain ? 12.2 : 6.4;
    const segU = 10;
    const segV = 24;
    const g = new THREE.PlaneGeometry(1, 1, segU, segV);
    const gp = g.attributes.position;
    const gu = g.attributes.uv;
    for (let i = 0; i < gp.count; i++) {
      const u = gp.getX(i) + 0.5; // 0..1 across width
      const t = 0.5 - gp.getY(i); // 0 tucked inside sluice lip -> 1 deep inside churning plunge pool mist
      const lat = (u - 0.5) * chuteW * (0.88 + t * 0.68);
      // Volumetric arch bulge along center of jet + smooth parabolic gravity trajectory plunging cleanly under PLUNGE_LOCAL_Y
      const bulge = Math.sin(u * Math.PI) * (1.25 + t * 0.95);
      const y = lerp(sl.sillY + 1.5, 4.4, Math.pow(t, 1.52));
      const fwd = 4.8 + Math.pow(t, 1.08) * (sl.isMain ? 26.2 : 23.6) + bulge;
      const px = sl.x + rightX * lat + fwdX * fwd;
      const pz = cz + rightZ * lat + fwdZ * fwd;
      gp.setXYZ(i, px, y, pz);
      gu.setXY(i, u, t);
    }
    g.computeVertexNormals();
    spillParts.push(g);
  }
  const spillGeo = mergeGeos(spillParts);

  const spillMat = new THREE.MeshStandardNodeMaterial({
    transparent: true,
    depthWrite: false,
    roughness: 0.26,
    metalness: 0.05,
    side: THREE.DoubleSide,
  });
  const sUv = uv();
  // 3 fast-scrolling multi-octave braided waterfall streaks + ridged foam veins pouring down the 3 sluices
  const stWarp = mx_noise_float(vec3(sUv.x.mul(5.5), sUv.y.mul(3.2).sub(timeU.mul(2.4)), timeU.mul(0.42)));
  const st1 = mx_noise_float(vec3(sUv.x.mul(8.5).add(stWarp.mul(0.8)), sUv.y.mul(5.0).sub(timeU.mul(3.4)), timeU.mul(0.55))).mul(0.5).add(0.5);
  const st2 = mx_noise_float(vec3(sUv.x.mul(17.0).sub(stWarp.mul(0.7)), sUv.y.mul(10.5).sub(timeU.mul(5.4)), float(3.4))).mul(0.5).add(0.5);
  const st3 = mx_noise_float(vec3(sUv.x.mul(30.0), sUv.y.mul(18.0).sub(timeU.mul(7.6)), timeU.mul(0.95))).mul(0.5).add(0.5);
  const stRidge = float(1.0).sub(abs(mx_noise_float(vec3(sUv.x.mul(14.0).add(stWarp.mul(0.6)), sUv.y.mul(4.5).sub(timeU.mul(4.8)), timeU.mul(0.68)))));
  const foamDensity = smoothstep(
    float(0.28),
    float(0.82),
    st1.mul(0.36).add(st2.mul(0.28)).add(st3.mul(0.16)).add(pow(stRidge, float(2.0)).mul(0.34)),
  );
  // Deep glacial water core near sluice lip breaking into roaring aerated whitewater toward plunge impact
  const aerated = clamp(foamDensity.mul(0.85).add(pow(sUv.y, float(1.55)).mul(0.42)), float(0.0), float(1.0));
  const edgeFeather = smoothstep(float(0.0), float(0.16), sUv.x).mul(smoothstep(float(1.0), float(0.84), sUv.x));
  const topBotFeather = smoothstep(float(0.0), float(0.06), sUv.y).mul(smoothstep(float(1.0), float(0.90), sUv.y));

  const chuteCore = color(0x0d2b38);
  const chuteMid = color(0x1c4b5c);
  const chuteFoam = color(0xe8f3f7);
  const waterRibbons = mix(chuteCore, chuteMid, smoothstep(float(0.15), float(0.65), st1));
  const spillCol = mix(waterRibbons, chuteFoam, aerated)
    .mul(mix(float(1.0), float(0.36), nightUniform))
    .mul(mix(float(0.78), float(1.0), cShad));
  spillMat.colorNode = vec4(spillCol, edgeFeather.mul(topBotFeather).mul(aerated.mul(0.52).add(0.42)));
  spillMat.roughnessNode = mix(float(0.14), float(0.58), aerated);

  const spillMesh = new THREE.Mesh(spillGeo, spillMat);
  spillMesh.name = 'IsengardDamSpillways';
  spillMesh.frustumCulled = false;
  spillMesh.renderOrder = 2;
  damGroup.add(spillMesh);

  // -----------------------------------------------------------------
  // F. DEEP GLACIAL INDIGO-TEAL PLUNGE POOL BASIN & FROTHY SLUICE IMPACT TURBULENCE (1 draw call)
  //    Uses exact dam-local XZ crater coords + analytical liquid normals + Fresnel sky reflection + multi-octave foam!
  // -----------------------------------------------------------------
  const PLUNGE_LOCAL_Y = 6.45; // World Y = 54.45m: seated cleanly 0.45m over River Isen start (54.0m) with zero gap!
  const PLUNGE_Z_CENTER = 34.0;
  const boilGeo = new THREE.PlaneGeometry(106, 82, 48, 36).rotateX(-Math.PI / 2);
  const boilMat = new THREE.MeshStandardNodeMaterial({
    transparent: true,
    depthWrite: false,
    roughness: 0.20,
    metalness: 0.04,
  });

  // Exact dam-local coordinates on the plunge pool plane (lx in [-53..53], lz in [-7..75], downstream = +lz!)
  const pLx = positionLocal.x;
  const pLz = positionLocal.z.add(float(PLUNGE_Z_CENTER));

  // Exact distances from the 3 waterfall impact craters (center: lx=0,lz=22.8; flanks: lx=±31.5,lz=21.5)
  const dMain = length(vec2(pLx.div(13.5), pLz.sub(22.8).div(10.2)));
  const dLeft = length(vec2(pLx.add(31.5).div(8.8), pLz.sub(21.5).div(8.0)));
  const dRight = length(vec2(pLx.sub(31.5).div(8.8), pLz.sub(21.5).div(8.0)));
  const boilDist = min(dMain, min(dLeft, dRight));

  // Smooth perimeter feather so plunge pool blends invisibly into RiverIsenWater downstream & into cliff flanks
  const boilEdgeFade = smoothstep(float(53.0), float(38.0), abs(pLx))
    .mul(smoothstep(float(-4.0), float(12.0), pLz))
    .mul(smoothstep(float(75.0), float(50.0), pLz));

  // 3 concentrated impact craters + 3 turbulent frothy outflow wakes decaying smoothly downstream into River Isen
  const impactCore = clamp(
    smoothstep(float(1.18), float(0.18), dMain)
      .add(smoothstep(float(1.08), float(0.18), dLeft).mul(0.88))
      .add(smoothstep(float(1.08), float(0.18), dRight).mul(0.88)),
    float(0.0),
    float(1.0),
  );
  const downstreamDecay = smoothstep(float(15.0), float(24.0), pLz)
    .mul(smoothstep(float(72.0), float(28.0), pLz));
  const wakeMain = exp(pLx.div(14.5).pow(2.0).negate()).mul(downstreamDecay);
  const wakeLeft = exp(pLx.add(29.5).div(9.2).pow(2.0).negate()).mul(downstreamDecay).mul(0.76);
  const wakeRight = exp(pLx.sub(29.5).div(9.2).pow(2.0).negate()).mul(downstreamDecay).mul(0.76);
  const wakeZone = clamp(wakeMain.add(wakeLeft).add(wakeRight), float(0.0), float(1.0));
  const turbulenceZone = clamp(impactCore.add(wakeZone.mul(0.68)), float(0.0), float(1.0));

  // Animated standing boil surge heave around the 3 spillway impact craters (tapers smoothly to 0 at edges)
  const surgeAmp = clamp(impactCore.mul(0.85).add(wakeZone.mul(0.30)), float(0.0), float(1.0)).mul(boilEdgeFade);
  const surgeWave = sin(boilDist.mul(12.0).sub(timeU.mul(5.4))).mul(0.36)
    .add(cos(pLx.mul(0.26).add(pLz.mul(0.22).sub(timeU.mul(4.2)))).mul(0.22));
  boilMat.positionNode = vec3(positionLocal.x, positionLocal.y.add(surgeWave.mul(surgeAmp)), positionLocal.z);

  // Analytical finite-difference liquid water normals for crisp overcast reflections & boiling wave relief
  const evalBoilH = (xN, zN) => {
    const w1 = mx_noise_float(vec3(xN.mul(0.14), zN.mul(0.12).sub(timeU.mul(1.85)), timeU.mul(0.55)));
    const w2 = mx_noise_float(vec3(xN.mul(0.34).add(w1.mul(0.8)), zN.mul(0.28).sub(timeU.mul(3.4)), timeU.mul(0.85).add(3.7)));
    const w3 = mx_noise_float(vec3(xN.mul(0.68), zN.mul(0.58).sub(timeU.mul(5.2)), timeU.mul(1.15).add(8.4)));
    return w1.mul(0.48).add(w2.mul(0.34)).add(w3.mul(0.18));
  };
  const bEps = float(0.45);
  const bhC = evalBoilH(pLx, pLz);
  const bhX = evalBoilH(pLx.add(bEps), pLz);
  const bhZ = evalBoilH(pLx, pLz.add(bEps));
  const boilBump = mix(float(0.62), float(1.05), turbulenceZone);
  // Transform local slope normals into world space using dam yaw (DAM_COS, DAM_SIN)
  const dBx = bhX.sub(bhC).mul(boilBump).negate();
  const dBz = bhZ.sub(bhC).mul(boilBump).negate();
  const boilWorldN = normalize(vec3(
    dBx.mul(float(DAM_COS)).add(dBz.mul(float(DAM_SIN))),
    float(1.0),
    dBx.mul(float(-DAM_SIN)).add(dBz.mul(float(DAM_COS))),
  ));
  boilMat.normalNode = transformNormalByViewMatrix(boilWorldN, cameraViewMatrix);

  // Multi-octave domain-warped frothy whitewater flowing DOWNSTREAM (+pLz - timeU)
  const churnWarp = mx_noise_float(vec3(pLx.mul(0.095), pLz.mul(0.085).sub(timeU.mul(1.9)), timeU.mul(0.52)));
  const churnOct1 = mx_noise_float(vec3(
    pLx.mul(0.18).add(churnWarp.mul(1.6)),
    pLz.mul(0.14).sub(timeU.mul(3.2)),
    timeU.mul(0.75).add(1.4),
  )).mul(0.5).add(0.5);
  const churnOct2 = mx_noise_float(vec3(
    pLx.mul(0.42).sub(churnWarp.mul(1.4)),
    pLz.mul(0.32).sub(timeU.mul(5.2)),
    timeU.mul(1.05).add(4.9),
  )).mul(0.5).add(0.5);
  const churnOct3 = mx_noise_float(vec3(
    pLx.mul(0.86).add(churnWarp.mul(1.0)),
    pLz.mul(0.68).sub(timeU.mul(7.8)),
    timeU.mul(1.40).add(9.2),
  )).mul(0.5).add(0.5);
  const churnRidge = float(1.0).sub(abs(mx_noise_float(vec3(
    pLx.mul(0.24).add(churnWarp.mul(1.3)),
    pLz.mul(0.19).sub(timeU.mul(3.9)),
    timeU.mul(0.88).add(6.3),
  ))));
  const ringRipple = sin(boilDist.mul(13.5).sub(timeU.mul(5.8)).add(churnWarp.mul(2.6))).mul(0.5).add(0.5);

  // Strong dense boiling froth at the 3 sluice impact collars; broken lacy foam ribbons decaying smoothly downstream!
  const impactFroth = impactCore
    .mul(smoothstep(float(0.22), float(0.76), churnOct1.mul(0.35).add(churnOct2.mul(0.35)).add(ringRipple.mul(0.30))))
    .mul(0.94);
  const wakeLace = wakeZone
    .mul(smoothstep(float(0.50), float(0.86), churnOct1.mul(0.26).add(churnOct2.mul(0.32)).add(churnOct3.mul(0.18)).add(pow(churnRidge, float(2.3)).mul(0.42))))
    .mul(0.84);
  const boilFoam = clamp(impactFroth.add(wakeLace), float(0.0), float(0.94));

  // Deep glacial dark teal-indigo water base (#091c26 -> #143240) with subtle aerated turquoise right inside impact cores
  const bWaveShade = mix(float(0.76), float(1.26), clamp(bhC.mul(0.52).add(0.5), float(0.0), float(1.0)));
  let poolBaseCol = mix(color(0x091c26), color(0x143240), clamp(churnOct1.mul(0.62).add(turbulenceZone.mul(0.38)), float(0.0), float(1.0)))
    .mul(bWaveShade);
  poolBaseCol = mix(poolBaseCol, color(0x194b5a).mul(bWaveShade), impactCore.mul(0.42));

  // Clamped overcast Fresnel reflection + crisp specular glint matching River Isen water continuity
  const bViewDir = normalize(cameraPosition.sub(positionWorld));
  const bNdotV = clamp(dot(boilWorldN, bViewDir), float(0.0), float(1.0));
  const bFresnel = clamp(float(0.04).add(float(0.96).mul(pow(float(1.0).sub(bNdotV), float(4.0)))).mul(0.42), float(0.06), float(0.42));
  const bReflDir = reflect(bViewDir.negate(), boilWorldN);
  const bSkyRefl = mix(
    mix(color(0x5e7684), color(0x1b2e46), nightUniform),
    mix(color(0x1f3340), color(0x091220), nightUniform),
    pow(clamp(bReflDir.y, float(0.0), float(1.0)), float(0.60)),
  ).mul(mix(float(0.58), float(0.32), nightUniform));

  const bHalf = normalize(bViewDir.add(normalize(sunU)));
  const bSpec = pow(max(dot(boilWorldN, bHalf), float(0.0)), float(96.0)).mul(0.95);
  const bGlint = mix(color(0xb8d2dc), color(0x5a84b4), nightUniform).mul(bSpec).mul(cShad);

  const litPoolWater = mix(poolBaseCol.mul(mix(float(1.0), float(0.34), nightUniform)), bSkyRefl, bFresnel)
    .mul(mix(float(0.74), float(1.0), cShad))
    .add(bGlint);
  const boilFoamCol = mix(color(0xe2f0f5), color(0x3c5264), nightUniform.mul(0.85)).mul(cShad);
  const boilCol = mix(litPoolWater, boilFoamCol, boilFoam);

  // Solid deep water across the central basin transitioning invisibly into RiverIsenWater downstream
  const basinCoverage = clamp(impactCore.mul(0.92).add(wakeZone.mul(0.84)).add(smoothstep(float(46.0), float(14.0), pLz).mul(0.78)), float(0.0), float(0.95));
  boilMat.colorNode = vec4(boilCol, clamp(basinCoverage.add(boilFoam.mul(0.25)), float(0.0), float(0.96)).mul(boilEdgeFade));
  boilMat.roughnessNode = mix(float(0.16), float(0.64), boilFoam);

  const boilMesh = new THREE.Mesh(boilGeo, boilMat);
  boilMesh.name = 'IsengardDamPlungeBoil';
  boilMesh.position.set(0, PLUNGE_LOCAL_Y, PLUNGE_Z_CENTER);
  boilMesh.frustumCulled = false;
  boilMesh.renderOrder = 2;
  damGroup.add(boilMesh);

  // -----------------------------------------------------------------
  // G. SEAMLESS CONTINUOUS GORGE CASCADE + INCISED RIVER ISEN SEATED 1:1 IN TERRAIN CHANNEL (1 draw call)
  // -----------------------------------------------------------------
  const fullRiverCurve = isenFromPlungePool(riverCurve || DEFAULT_RIVER_ISEN_CURVE);

  const R_SEGS = 200;
  const R_COLS = 14; // 14 cross-section vertices: deep glacial channel + shallow shingle banks tucked solidly into incised terrain!
  const rVerts = (R_SEGS + 1) * R_COLS;
  const rPos = new Float32Array(rVerts * 3);
  const rNrm = new Float32Array(rVerts * 3);
  const rUv = new Float32Array(rVerts * 2);
  const rMeta = new Float32Array(rVerts * 2); // (depthMeters, rapidsFactor)
  const rFlow = new Float32Array(rVerts * 2); // downstream unit vector (world xz), read by Sierra water
  const rIdx = new Uint16Array(R_SEGS * (R_COLS - 1) * 6);

  const pt = new THREE.Vector3();
  const tan = new THREE.Vector3();
  let runningDist = 0;
  let prevPt = null;
  const boulderSlots = [];
  let minChannelW = Infinity;
  let maxChannelW = 0;

  for (let i = 0; i <= R_SEGS; i++) {
    const u = i / R_SEGS;
    fullRiverCurve.getPointAt(u, pt);
    fullRiverCurve.getTangentAt(u, tan);
    if (prevPt) runningDist += Math.hypot(pt.x - prevPt.x, pt.z - prevPt.z);
    prevPt = pt.clone();

    const nx = -tan.z;
    const nz = tan.x;
    const inv = 1.0 / Math.max(1e-5, Math.hypot(nx, nz));
    const rx = nx * inv;
    const rz = nz * inv;

    // 1:1 elevation match with mountainHeightAt() river carve:
    // y = 54.0m at Dam plunge pool exit -> smooth monotonic rocky gorge cascade -> y = -0.35m across valley & Fangorn!
    const waterY = riverWaterYAtDist(runningDist);

    // Ribbon extends 6-10m past the sloped incised waterline so BOTH edges embed solidly inside terrain banks (ZERO gap!)
    const halfW = riverHalfWidthAt(u, runningDist, pt.z);
    const farWiden = lerp(0.0, 8.0, ramp(pt.z, 1300.0, 2600.0));
    const bedHalfW = 24.0 + farWiden;
    const bankOuterW = 58.0 + farWiden;
    const gorgeExtra = lerp(4.6, 0.0, ramp(runningDist, 220.0, 380.0));
    const minBankAbove = lerp(18.0, 5.2, ramp(runningDist, 180.0, 360.0));
    // Analytic waterline half-width where incised sloped earthen bank crosses waterY (~34-42m)
    const wettedHalfW = lerp(bedHalfW, bankOuterW, (4.8 + gorgeExtra) / (4.8 + gorgeExtra + minBankAbove));
    if (runningDist > 76.0) {
      const wettedW = wettedHalfW * 2.0;
      if (wettedW < minChannelW) minChannelW = wettedW;
      if (wettedW > maxChannelW) maxChannelW = wettedW;
    }

    // Peak whitewater turbulence right below the 3 sluices, decaying smoothly downstream into dark churning River Isen currents!
    const gorgeRapids = clamp01(0.72 * smooth(1.0 - runningDist / 145.0) + 0.34 * smooth(1.0 - runningDist / 380.0));
    const shoalRapids = Math.pow(Math.max(0, Math.sin(u * 42.0 + 0.7)), 3.2) * 0.46;
    const baseRapids = clamp01(gorgeRapids + shoalRapids);

    // Record candidate positions for wet basalt riverbank & cascade boulders right along the wetted waterline
    if (i > 2 && i < R_SEGS - 8 && (i % 2 === 0)) {
      boulderSlots.push({ x: pt.x, y: waterY, z: pt.z, rx, rz, halfW: wettedHalfW, rapids: baseRapids });
    }

    for (let c = 0; c < R_COLS; c++) {
      const s = (c / (R_COLS - 1)) * 2.0 - 1.0; // -1 .. +1 across full bank-tucked river ribbon
      const absS = Math.abs(s);
      const latDist = absS * halfW;
      const wx = pt.x + rx * s * halfW;
      const wz = pt.z + rz * s * halfW;

      // Exact physical water depth from incised U-shaped bed cross-section (4.8m center -> 0.0m at sloped bank waterline!)
      const bankT = ramp(latDist, bedHalfW, bankOuterW);
      const analyticBedY = lerp(waterY - (4.8 + gorgeExtra), waterY + minBankAbove, bankT);
      let bedY = analyticBedY;
      if (waterY > 1.5 && typeof getTerrainHeight === 'function') {
        bedY = Math.max(analyticBedY, sampleRawTerrain(wx, wz));
      }
      const depth = Math.max(0.0, waterY - bedY);

      // Keep water plane dead-level across the entire wetted surface; tuck outermost buried rim (-0.14m) cleanly into bank slope
      const tuckDrop = smooth((absS - 0.86) / 0.14) * 0.14;
      const vertY = waterY - tuckDrop;

      const vi = i * R_COLS + c;
      rPos[vi * 3 + 0] = wx;
      rPos[vi * 3 + 1] = vertY;
      rPos[vi * 3 + 2] = wz;
      rNrm[vi * 3 + 0] = 0;
      rNrm[vi * 3 + 1] = 1;
      rNrm[vi * 3 + 2] = 0;
      rUv[vi * 2 + 0] = c / (R_COLS - 1);
      rUv[vi * 2 + 1] = runningDist * 0.042;
      rMeta[vi * 2 + 0] = depth;
      rMeta[vi * 2 + 1] = clamp01(baseRapids * (0.45 + 0.55 * clamp01(depth / 3.2)));
      rFlow[vi * 2 + 0] = rz;
      rFlow[vi * 2 + 1] = -rx;
    }
  }

  let ri = 0;
  for (let i = 0; i < R_SEGS; i++) {
    for (let c = 0; c < R_COLS - 1; c++) {
      const a = i * R_COLS + c;
      const b = a + 1;
      const d = a + R_COLS;
      const e = d + 1;
      // Upward +Y normal winding (matches rx = -tan.z, rz = tan.x)
      rIdx[ri++] = a; rIdx[ri++] = b; rIdx[ri++] = d;
      rIdx[ri++] = b; rIdx[ri++] = e; rIdx[ri++] = d;
    }
  }

  const riverGeo = new THREE.BufferGeometry();
  riverGeo.setAttribute('position', new THREE.BufferAttribute(rPos, 3));
  riverGeo.setAttribute('normal', new THREE.BufferAttribute(rNrm, 3));
  riverGeo.setAttribute('uv', new THREE.BufferAttribute(rUv, 2));
  riverGeo.setAttribute('aWaterMeta', new THREE.BufferAttribute(rMeta, 2));
  riverGeo.setAttribute('aWaterFlow', new THREE.BufferAttribute(rFlow, 2));
  riverGeo.setIndex(new THREE.BufferAttribute(rIdx, 1));

  const riverMat = buildAlpineWaterMaterial({
    timeU,
    sunDirU: sunU,
    nightU: nightUniform,
    cShad,
    isRiver: true,
  });
  const riverMesh = new THREE.Mesh(riverGeo, riverMat);
  riverMesh.name = 'RiverIsenWater';
  riverMesh.frustumCulled = false;
  riverMesh.renderOrder = 1;
  rootGroup.add(riverMesh);
  bindSierraMaterial(water, riverMesh, () => createSierraWaterMaterial({
    water, kind: 'river', timeU, sunDirU: sunU, nightU: nightUniform, cShad, env,
    windDir: [WIND_WORLD_X, WIND_WORLD_Z],
  }));

  // -----------------------------------------------------------------
  // H. WET DARK BASALT RIVERBED & GORGE RAPIDS BOULDERS (1 InstancedMesh draw call)
  // -----------------------------------------------------------------
  const randB = makeRng(44921);
  const boulderGeo = new THREE.IcosahedronGeometry(1.0, 1);
  const bp = boulderGeo.attributes.position;
  for (let i = 0; i < bp.count; i++) {
    const vx = bp.getX(i);
    const vy = bp.getY(i);
    const vz = bp.getZ(i);
    const n = 0.78 + 0.34 * noise2(vx * 2.2 + 1.3, vz * 2.2 - vy * 1.4);
    bp.setXYZ(i, vx * n * 1.25, vy * n * 0.72, vz * n * 1.05);
  }
  boulderGeo.computeVertexNormals();

  const boulderMat = new THREE.MeshStandardNodeMaterial({ roughness: 0.32, metalness: 0.12 });
  const bNoise = mx_noise_float(positionWorld.mul(0.45)).mul(0.5).add(0.5);
  boulderMat.colorNode = mix(color(0x181c20), color(0x2d3234), bNoise).mul(cShad);

  const bMats = [];
  const mTmp = new THREE.Matrix4();
  const qTmp = new THREE.Quaternion();
  const vPos = new THREE.Vector3();
  const vSc = new THREE.Vector3();
  const eTmp = new THREE.Euler();

  for (const slot of boulderSlots) {
    const countHere = slot.rapids > 0.32 ? 2 : 1;
    for (let k = 0; k < countHere && bMats.length < 84; k++) {
      const sideSgn = (randB() < 0.5 ? -1 : 1) * (0.42 + randB() * 0.62);
      const bx = slot.x + slot.rx * sideSgn * slot.halfW;
      const bz = slot.z + slot.rz * sideSgn * slot.halfW;
      const sc = 1.15 + randB() * 2.45;
      eTmp.set((randB() - 0.5) * 0.5, randB() * Math.PI * 2, (randB() - 0.5) * 0.5);
      qTmp.setFromEuler(eTmp);
      vPos.set(bx, slot.y - sc * 0.22, bz);
      vSc.set(sc * (0.85 + randB() * 0.45), sc * (0.65 + randB() * 0.4), sc * (0.85 + randB() * 0.45));
      bMats.push(mTmp.clone().compose(vPos, qTmp, vSc));
    }
  }
  // Low bars of fractured basalt accumulate on the inside of bends.
  // Use the same instance batch as the rapids. Their submerged feet
  // merge with the bed while dry facets interrupt the long foam line.
  for (const slot of boulderSlots) {
    if (slot.y > 0 || slot.z > 1670) continue;
    for (const side of [-1, 1]) {
      const weight = noise2(slot.z * .009, side * 2.31);
      if (weight < -.32) continue;
      const count = Math.floor(3 + (weight + .3) * 8);
      for (let i = 0; i < count; i++) {
        const along = (randB() - .5) * 38;
        const across = side * (slot.halfW - 4 + randB() * 9 - weight * 7);
        const bx = slot.x + across * slot.rx + along * slot.rz;
        const bz = slot.z + across * slot.rz - along * slot.rx;
        const scale = .58 + randB() ** 2 * (3.6 + weight * 2);
        const bed = sampleRawTerrain(bx, bz);
        if (bed > slot.y + 5 || Math.hypot(bx, bz) < 608) continue;
        // The land sampler clamps underwater heights to zero. Continue
        // the incised bed below that level so every bar reaches the bottom.
        const widen = 8 * ramp(bz, 1300, 2600);
        const depth = Math.max(0, 4.8 - 10 * ramp(Math.abs(across), 24 + widen, 58 + widen));
        const perch = bed > 0 ? bed : slot.y;
        vPos.set(bx, perch - .18 * scale - .5 * depth, bz);
        vSc.set(scale * (.66 + randB() * .36), scale * (.44 + .46 * randB()) + depth, scale * 1.42);
        eTmp.set((randB() - .5) * .29, Math.atan2(slot.rz, -slot.rx) + randB() - .5, randB() * .36);
        bMats.push(mTmp.clone().compose(vPos, qTmp.setFromEuler(eTmp), vSc));
      }
    }
  }
  const boulderInst = new THREE.InstancedMesh(boulderGeo, boulderMat, Math.max(1, bMats.length));
  boulderInst.name = 'RiverIsenBoulders';
  bMats.forEach((mt, i) => boulderInst.setMatrixAt(i, mt));
  boulderInst.count = bMats.length;
  boulderInst.frustumCulled = false;
  rootGroup.add(boulderInst);

  // -----------------------------------------------------------------
  // I. RISING VOLUMETRIC WATERFALL SPRAY MIST PUFFS (1 instanced sprite draw call, +0 extra draws!)
  //    Billowing aerated mist plumes rising directly from ALL 3 sluice waterfall impact basins!
  // -----------------------------------------------------------------
  const activeSprayTex = smokeTex || getFallbackMistTexture();
  let sprayCount = 0;
  if (activeSprayTex) {
    const N_SPRAY = 66;
    const sPosData = new Float32Array(N_SPRAY * 4); // (lx, ly, lz, seedPhase)
    const sMetaData = new Float32Array(N_SPRAY * 4); // (riseH, driftOut, baseScale, opacityMult)
    const randS = makeRng(71233);
    for (let i = 0; i < N_SPRAY; i++) {
      // 30 puffs on main center basin + 18 on left basin + 18 on right basin (hugging actual waterfall impact zones!)
      const sl = i < 30 ? SLUICES[1] : (i < 48 ? SLUICES[0] : SLUICES[2]);
      const isBaseCollar = (i % 2 === 0);
      const impactX = sl.isMain ? 0.0 : (sl.x < 0 ? -31.5 : 31.5);
      const impactZ = sl.isMain ? 22.8 : 21.5;

      sPosData[i * 4 + 0] = impactX + (randS() - 0.5) * (sl.isMain ? 20.0 : 12.0);
      sPosData[i * 4 + 1] = PLUNGE_LOCAL_Y + (isBaseCollar ? (0.4 + randS() * 3.0) : (2.2 + randS() * 5.0));
      sPosData[i * 4 + 2] = impactZ + (randS() - 0.35) * (sl.isMain ? 10.5 : 7.5);
      sPosData[i * 4 + 3] = (i / N_SPRAY + randS() * 0.05) % 1.0;

      sMetaData[i * 4 + 0] = isBaseCollar ? (9.0 + randS() * 7.5) : (17.0 + randS() * 14.0); // upward billowing mist rise
      sMetaData[i * 4 + 1] = isBaseCollar ? (3.5 + randS() * 4.5) : (7.0 + randS() * 8.5);  // gentle downstream drift
      sMetaData[i * 4 + 2] = (sl.isMain ? 13.5 : 10.0) + randS() * (isBaseCollar ? 6.5 : 8.5);
      sMetaData[i * 4 + 3] = isBaseCollar ? (0.60 + randS() * 0.22) : (0.42 + randS() * 0.18);
    }

    const aSPos = instancedBufferAttribute(new THREE.InstancedBufferAttribute(sPosData, 4));
    const aSMeta = instancedBufferAttribute(new THREE.InstancedBufferAttribute(sMetaData, 4));
    const sprayMat = new THREE.SpriteNodeMaterial({ transparent: true, depthWrite: false, fog: true });

    const age = fract(timeU.mul(0.22).add(aSPos.w));
    const swayX = sin(timeU.mul(0.72).add(aSPos.w.mul(23.0))).mul(2.8).mul(age);
    const curlY = pow(age, float(0.82)).mul(aSMeta.x);
    sprayMat.positionNode = vec3(
      aSPos.x.add(swayX),
      aSPos.y.add(curlY),
      aSPos.z.add(pow(age, float(1.15)).mul(aSMeta.y)),
    );
    const sz = mix(aSMeta.z.mul(0.75), aSMeta.z.mul(2.15), pow(age, float(0.78))).mul(sprayPulseU);
    sprayMat.scaleNode = vec2(sz.mul(1.22), sz.mul(0.96));
    sprayMat.rotationNode = aSPos.w.mul(6.283).add(age.mul(0.85));

    const texS = texture(activeSprayTex, uv());
    // Noise-warped radial feathering -> natural feathery mist clouds with ZERO circular puff outlines!
    const mistEdgeWarp = mx_noise_float(vec3(uv().mul(3.4), aSPos.w.mul(19.0).add(timeU.mul(0.18)))).mul(0.068);
    const radSoft = smoothstep(float(0.46), float(0.05), length(uv().sub(0.5)).add(mistEdgeWarp)).pow(1.38);
    const lifeFade = smoothstep(float(0.0), float(0.14), age).mul(pow(float(1.0).sub(age), float(1.25)));
    const sprayCol = mix(color(0xd4e5ee), color(0x4a6276), nightUniform.mul(0.85))
      .mul(mix(float(0.84), float(1.0), cShad));
    sprayMat.colorNode = vec4(texS.rgb.mul(sprayCol), texS.a.mul(radSoft).mul(lifeFade).mul(aSMeta.w));

    const sprayMesh = new THREE.Mesh(new THREE.PlaneGeometry(1, 1), sprayMat);
    sprayMesh.name = 'IsengardDamWaterfallSpray';
    sprayMesh.count = N_SPRAY;
    sprayMesh.frustumCulled = false;
    sprayMesh.renderOrder = 3;
    damGroup.add(sprayMesh);
    sprayCount = N_SPRAY;
  }

  let accumTime = 0;
  rootGroup.userData.update = (dt = 0, t = undefined) => {
    const curT = Number.isFinite(t) ? t : (accumTime += (dt || 0));
    if (ownsClock) timeU.value = curT;
    // Gentle atmospheric barometric breathing in waterfall mist plume density
    sprayPulseU.value = 0.96 + 0.06 * Math.sin(curT * 0.42);
  };

  rootGroup.userData.stats = {
    drawCalls: activeSprayTex ? 10 : 9,
    sluiceCount: SLUICES.length,
    buttressCount: NINE_BUTTRESS_XS.length,
    abutmentCliffCrags: cliffParts.length,
    boulderCount: bMats.length,
    spraySprites: sprayCount,
    riverSegments: R_SEGS,
    riverChannelWidthRangeMeters: [Math.round(minChannelW * 10) / 10, Math.round(maxChannelW * 10) / 10],
    reservoirLengthMeters: LAKE_LENGTH_M,
    headwaterDistanceMeters: HEADWATER_M,
    reservoirWidthMeters: LAKE_MAX_HALF_W * 2.0,
    reservoirSubdivisions: `${LAKE_NX}x${LAKE_NZ}`,
    reservoirVertexCount: lakeVertCount,
    reservoirFresnelMax: 0.46,
    damCrestRiseMeters: CREST_RISE,
  };

  return rootGroup;
}

// =====================================================================
// 2. ANCIENT FANGORN FOREST & DEVASTATED TIMBER BORDER
// =====================================================================

// The game recipes store Z-up world pixels. The exported ladders have already
// been rotated into valley space and normalised to one tree-height. All rungs
// of one variant use the same dimensions, root, yaw and grove tint.
export function recipeGeometry(rung, height, spread, conifer) {
  const bytes = Uint8Array.from(atob(rung.vertices), (c) => c.charCodeAt(0));
  const data = new DataView(bytes.buffer);
  const count = bytes.length / 12;
  const position = new Float32Array(count * 3);
  const normal = new Float32Array(count * 3);
  const color = new Float32Array(count * 3);
  const meta = new Float32Array(count * 3);
  const bark = new THREE.Color(0x362f26);
  const underside = new THREE.Color(conifer ? 0x132a22 : 0x202917);
  const tips = new THREE.Color(conifer ? 0x365541 : 0x545936);
  const tint = new THREE.Color();
  for (let i = 0; i < count; i++) {
    const off = i * 12, j = i * 3;
    for (let k = 0; k < 3; k++) {
      position[j + k] = data.getInt16(off + 2 * k, true) / 30000;
      normal[j + k] = data.getInt8(off + 6 + k) / 127;
    }
    const value = data.getUint8(off + 9) / 128;
    const h = position[j + 1];
    if (i < rung.barkEnd) tint.copy(bark);
    else tint.lerpColors(underside, tips, smooth((h - 0.18) / 0.82));
    tint.multiplyScalar(0.45 + 0.55 * value).toArray(color, j);
    meta[j] = clamp01(value);
    meta[j + 1] = data.getUint8(off + 10) / 255;
    meta[j + 2] = data.getUint8(off + 11) / 255 * Math.PI * 2;
  }
  const indices = Uint8Array.from(atob(rung.indices), (c) => c.charCodeAt(0));
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.BufferAttribute(position, 3));
  geo.setAttribute('normal', new THREE.BufferAttribute(normal, 3));
  geo.setAttribute('color', new THREE.BufferAttribute(color, 3));
  geo.setAttribute('aFoliageMeta', new THREE.BufferAttribute(meta, 3));
  geo.setIndex(new THREE.BufferAttribute(new Uint16Array(indices.buffer), 1));
  return geo.scale(height * spread, height, height * spread);
}

function addBroadleafFrondCluster(parts, cx, cy, cz, rx, ry, rz, aoBase, windWeight, phase, rand, middle) {
  // Intersecting fronds plus a pitched cap keep the crown full from above.
  for (let c = 0; c < 4; c++) {
    if (middle && c === 2) continue;
    const g = new THREE.PlaneGeometry(1, 1, middle ? 1 : 2, middle ? 1 : 2);
    const gp = g.attributes.position;
    const gn = g.attributes.normal;
    const meta = new Float32Array(gp.count * 3);

    const isCap = (c === 3);
    const cardW = (rx + rz) * (isCap ? (1.08 + rand() * 0.22) : (1.04 + rand() * 0.24));
    const cardH = isCap ? ((rx + rz) * (0.98 + rand() * 0.20)) : (ry * (1.95 + rand() * 0.35));
    const yaw = (c / 3) * Math.PI + (rand() - 0.5) * 0.45;
    const pitch = isCap ? (1.18 + (rand() - 0.5) * 0.26) : ((rand() - 0.5) * 0.38 + (c === 2 ? 0.52 : 0.18));
    const roll = (rand() - 0.5) * 0.36;

    const eul = new THREE.Euler(pitch, yaw, roll, 'YXZ');
    const q = new THREE.Quaternion().setFromEuler(eul);
    const vTmp = new THREE.Vector3();
    const nTmp = new THREE.Vector3();

    for (let i = 0; i < gp.count; i++) {
      const lx = gp.getX(i);
      const ly = gp.getY(i);
      // Pronounced dome camber so cards catch overhead overcast sky light as cohesive 3D crowns without flat planar seams
      const camber = middle ? 0 : (0.25 - (lx * lx + ly * ly)) * (isCap ? 0.62 : 0.48);
      vTmp.set(lx * cardW, ly * cardH, camber * Math.min(rx, rz));
      vTmp.applyQuaternion(q);
      const wx = cx + vTmp.x;
      const wy = cy + vTmp.y + (isCap ? ry * 0.22 : 0.0);
      const wz = cz + vTmp.z;
      gp.setXYZ(i, wx, wy, wz);

      // Outward spherical crown normal blended with card normal -> smooth cohesive volumetric tree shading!
      nTmp.set(wx - cx * 0.35, wy - (cy - ry * 0.85), wz - cz * 0.35).normalize();
      gn.setXYZ(i, nTmp.x, nTmp.y, nTmp.z);

      const hBias = clamp01((ly + 0.5) * 0.65 + 0.25);
      const rEdge = clamp01(Math.hypot(lx, ly) * 1.4);
      meta[i * 3 + 0] = clamp01(aoBase * (0.74 + 0.40 * hBias));
      meta[i * 3 + 1] = windWeight * (0.85 + 0.32 * rEdge);
      meta[i * 3 + 2] = phase + c * 1.37;
    }
    g.setAttribute('aFoliageMeta', new THREE.BufferAttribute(meta, 3));
    parts.push(g);
  }
}

function addSpruceTier(woodParts, leafParts, rand, tier, tIdx, middle, base) {
  const azBase = tIdx * 0.71;
  for (let b = 0; b < tier.nBoughs; b++) {
    const az = azBase + (b / tier.nBoughs) * Math.PI * 2 + (rand() - 0.5) * 0.26;
    const bLen = tier.rad * (0.86 + rand() * 0.28);
    const bDroop = tier.droop * (0.85 + rand() * 0.30);
    const bWid = tier.w * (0.85 + rand() * 0.28);

    if (!middle && tIdx < 6) {
      const limbStart = base;
      const limbEnd = base.clone().add(new THREE.Vector3(Math.cos(az) * bLen * 0.72, -bDroop * 0.45, Math.sin(az) * bLen * 0.72));
      addTaperedLimb(woodParts, limbStart, limbEnd, 0.20 - tIdx * 0.025, 0.07, 4, tier.wind * 0.25, tier.wind * 0.65, tIdx + b * 0.7, 0.46, 0.62);
    }
    const planes = !middle && tIdx < 6 ? [0, 1] : [0];
    for (const pMode of planes) {
      const g = new THREE.PlaneGeometry(1, 1, middle ? 1 : 2, middle ? 1 : 2);
      const gp = g.attributes.position;
      const gn = g.attributes.normal;
      const gu = g.attributes.uv;
      const meta = new Float32Array(gp.count * 3);

      const cA = Math.cos(az);
      const sA = Math.sin(az);
      const sideX = -sA;
      const sideZ = cA;
      const tilt = pMode === 0 ? 0.23 : (b % 2 === 0 ? 0.58 : -0.58);

      for (let i = 0; i < gp.count; i++) {
        const uSide = gp.getX(i); // -0.5..+0.5 across bough width
        const vOut = gp.getY(i) + 0.5; // 0 at trunk -> 1 at outer needle tip (matches conifer texture UV!)
        const rDist = vOut * bLen;
        const sagY = -Math.pow(vOut, 1.35) * bDroop + Math.pow(vOut, 3.0) * 0.28;
        const lateral = uSide * bWid * (0.72 + 0.35 * (1.0 - vOut * 0.45));
        const rollY = Math.sin(tilt) * lateral * 0.72;
        const rollLat = Math.cos(tilt) * lateral;

        const wx = base.x + cA * rDist + sideX * rollLat;
        const wy = base.y + sagY + rollY + (rand() - 0.5) * 0.14;
        const wz = base.z + sA * rDist + sideZ * rollLat;
        gp.setXYZ(i, wx, wy, wz);

        const nVec = new THREE.Vector3(cA * 0.55, 0.78, sA * 0.55).normalize();
        gn.setXYZ(i, nVec.x, nVec.y, nVec.z);

        gu.setXY(i, uSide + 0.5, vOut);

        meta[i * 3 + 0] = clamp01(tier.ao * (0.65 + 0.45 * vOut));
        meta[i * 3 + 1] = tier.wind * (0.45 + 0.65 * vOut);
        meta[i * 3 + 2] = tIdx * 1.4 + b * 0.9;
      }
      g.setAttribute('aFoliageMeta', new THREE.BufferAttribute(meta, 3));
      leafParts.push(g);
    }
  }
}

// ProcTree gives foliage at one branch tip a common gust phase. Use those
// groups to place botanical fronds in place of the solid crown shells.
// Only the distant rung keeps the baked silhouette.
export function buildLeafyTree(tree, barkEnd, seed, height, conifer, middle) {
  const { position, aFoliageMeta } = tree.attributes;
  const rand = makeRng(seed);
  const point = new THREE.Vector3();
  const clusters = new Map();
  for (let i = barkEnd; i < position.count; i++) {
    const phase = aFoliageMeta.getZ(i);
    if (!clusters.has(phase)) clusters.set(phase, new THREE.Box3());
    clusters.get(phase).expandByPoint(point.fromBufferAttribute(position, i));
  }

  // The exporter writes the bark first, including the woody forks.
  const indices = tree.index.array;
  tree.setIndex(new THREE.BufferAttribute(indices.slice(0, indices.findIndex(i => i >= barkEnd)), 1));
  for (const key of ['position', 'normal', 'aFoliageMeta']) {
    tree.setAttribute(key, new THREE.BufferAttribute(tree.attributes[key].array.slice(0, barkEnd * 3), 3));
  }
  const woodParts = [tree];
  const leafParts = [];
  let tierIndex = 0;
  for (const [phase, box] of clusters) {
    const center = box.getCenter(new THREE.Vector3());
    const radius = box.getSize(new THREE.Vector3()).multiplyScalar(0.5);
    const h = center.y / height;
    const wind = h * h;
    const ao = 0.42 + 0.49 * h;
    const base = new THREE.Vector3();
    let closest = Infinity;
    for (let i = 0; i < barkEnd; i++) {
      point.fromBufferAttribute(position, i);
      const d = point.distanceToSquared(center);
      if (d < closest) {
        base.copy(point);
        closest = d;
      }
    }
    if (conifer) {
      base.lerp(center, 0.56);
      base.y = center.y + radius.y * 0.15;
      const rad = (radius.x + radius.z) * 0.58;
      const tier = {
        rad, wind, ao, nBoughs: Math.max(4, Math.round(4 + rad * 0.64)),
        droop: radius.y * 0.93, w: Math.max(1.5, rad * 0.94),
      };
      addSpruceTier(woodParts, leafParts, rand, tier, tierIndex++, middle, base);
      if (box.max.y > height * 0.98) {
        for (let side = 0; side < 2; side++) {
          const tip = new THREE.PlaneGeometry(2.4, 4.0);
          tip.rotateY(side * Math.PI / 2 + 0.35);
          tip.translate(base.x, height - 1.8, base.z);
          const meta = new THREE.BufferAttribute(new Float32Array(12), 3);
          for (let i = 0; i < 4; i++) meta.setXYZ(i, ao, wind, phase);
          tip.setAttribute('aFoliageMeta', meta);
          leafParts.push(tip);
        }
      }
      continue;
    }
    const { x, z } = radius;
    const y = Math.max(radius.y * 1.5, (x + z) * 0.31);
    if (!middle && closest > 0.04) {
      addTaperedLimb(woodParts, base, center, 0.16, 0.075, 4, wind * 0.7, wind, phase);
    }
    addBroadleafFrondCluster(leafParts, center.x, center.y, center.z,
      x, y, z, ao, wind, phase, rand, middle);
    const az = rand() * Math.PI * 2;
    for (const side of [-1, 1]) {
      const angle = az + side * 1.28;
      const fork = center.clone().add(new THREE.Vector3(
        Math.sin(angle) * x * 0.68, y * side * (0.25 + rand() * 0.3), Math.cos(angle) * z * 0.68,
      ));
      if (!middle) addTaperedLimb(woodParts, center, fork, 0.09, 0.029, 4, wind, wind * 1.08, phase);
      addBroadleafFrondCluster(leafParts, fork.x, fork.y, fork.z,
        x * 0.68, y * 0.78, z * 0.68, ao + 0.03 * side, wind * 1.08, phase, rand, middle);
    }
  }
  const extra = [{ name: 'aFoliageMeta', itemSize: 3 }];
  return { wood: mergeGeos(woodParts, extra), leaves: mergeGeos(leafParts, extra) };
}

/**
 * Archetype 4a: Charred Dead Snag (tall skeletal burnt trunk + jagged broken dead branches).
 */
function buildCharredSnagGeo() {
  const parts = [];
  const rand = makeRng(31907);

  const p0 = new THREE.Vector3(0, -1.45, 0);
  const p1 = new THREE.Vector3(0.28, 3.4, -0.18);
  const p2 = new THREE.Vector3(-0.32, 7.2, 0.24);
  const p3 = new THREE.Vector3(0.14, 10.6, -0.12);
  addTaperedLimb(parts, p0, p1, 0.76, 0.48, 6, 0, 0, 0, 0.30, 0.45);
  addTaperedLimb(parts, p1, p2, 0.48, 0.28, 5, 0, 0, 0, 0.45, 0.60);
  addTaperedLimb(parts, p2, p3, 0.28, 0.07, 5, 0, 0, 0, 0.60, 0.75);

  for (let r = 0; r < 4; r++) {
    const ra = (r / 4) * Math.PI * 2 + 0.45;
    addTaperedLimb(
      parts,
      new THREE.Vector3(Math.cos(ra) * 1.25, -1.4, Math.sin(ra) * 1.25),
      new THREE.Vector3(Math.cos(ra) * 0.22, 1.9, Math.sin(ra) * 0.22),
      0.32,
      0.18,
      4,
    );
  }
  // 4 jagged broken dead skeletal limbs reaching eerily into the overcast sky
  const deadLimbs = [
    { base: p1.clone().lerp(p2, 0.45), az: 0.4, elev: 0.55, len: 3.4, r: 0.19 },
    { base: p1.clone().lerp(p2, 0.85), az: 2.3, elev: 0.62, len: 3.1, r: 0.17 },
    { base: p2.clone().lerp(p3, 0.35), az: 4.1, elev: 0.48, len: 2.7, r: 0.14 },
    { base: p2.clone().lerp(p3, 0.70), az: 5.5, elev: 0.78, len: 2.2, r: 0.11 },
  ];
  for (const dl of deadLimbs) {
    const mid = dl.base.clone().add(new THREE.Vector3(
      Math.cos(dl.az) * Math.cos(dl.elev) * dl.len * 0.58,
      Math.sin(dl.elev) * dl.len * 0.58,
      Math.sin(dl.az) * Math.cos(dl.elev) * dl.len * 0.58,
    ));
    const tip = mid.clone().add(new THREE.Vector3(
      Math.cos(dl.az + (rand() - 0.5) * 0.6) * dl.len * 0.45,
      (0.35 + rand() * 0.45) * dl.len * 0.45,
      Math.sin(dl.az + (rand() - 0.5) * 0.6) * dl.len * 0.45,
    ));
    addTaperedLimb(parts, dl.base, mid, dl.r, dl.r * 0.55, 4);
    addTaperedLimb(parts, mid, tip, dl.r * 0.55, 0.04, 4);
  }
  return mergeGeos(parts);
}

/**
 * Archetype 4b: Hacked Jagged Tree Stump (deep flared roots + diagonal axe-notched splintered top).
 */
function buildHackedStumpGeo() {
  const g = new THREE.CylinderGeometry(0.46, 0.86, 3.6, 10, 6);
  const gp = g.attributes.position;
  for (let i = 0; i < gp.count; i++) {
    const vx = gp.getX(i);
    const vy = gp.getY(i);
    const vz = gp.getZ(i);
    const ang = Math.atan2(vz, vx);
    const hNorm = (vy + 1.8) / 3.6; // 0 bottom .. 1 top
    // Heavy flared buttress roots plunging down to y = -0.95m
    const rootFlare = hNorm < 0.42
      ? (1.0 + (0.42 - hNorm) * 1.55 * (0.55 + 0.45 * Math.sin(ang * 5.0 + 0.3)))
      : 1.0;
    // Diagonal axe-felling bevel + ragged vertical splinter spikes on top
    const axeBevel = hNorm > 0.68 ? (vx * 0.42) * ((hNorm - 0.68) / 0.32) : 0.0;
    const splinter = hNorm > 0.74
      ? (Math.sin(ang * 4.0 + 0.6) * 0.52 + Math.cos(ang * 7.0) * 0.34) * ((hNorm - 0.74) / 0.26)
      : 0.0;
    gp.setXYZ(i, vx * rootFlare, vy + 0.85 + axeBevel + splinter, vz * rootFlare);
  }
  g.computeVertexNormals();
  return g;
}

/**
 * Archetype 4c: Splintered Felled Log (tapered fallen trunk + snapped broken branch stubs).
 */
function buildFelledLogGeo() {
  const parts = [];
  addTaperedLimb(parts, new THREE.Vector3(-6.4, 0.34, 0.0), new THREE.Vector3(0.3, 0.42, 0.24), 0.60, 0.39, 6);
  addTaperedLimb(parts, new THREE.Vector3(0.3, 0.42, 0.24), new THREE.Vector3(6.6, 0.25, -0.18), 0.39, 0.19, 6);
  // Broken branch snags jutting organically from the felled trunk
  addTaperedLimb(parts, new THREE.Vector3(1.5, 0.40, 0.20), new THREE.Vector3(3.3, 1.42, 1.25), 0.21, 0.07, 4);
  addTaperedLimb(parts, new THREE.Vector3(-1.9, 0.39, 0.08), new THREE.Vector3(-0.4, 1.22, -1.12), 0.23, 0.08, 4);
  addTaperedLimb(parts, new THREE.Vector3(3.9, 0.32, 0.02), new THREE.Vector3(5.1, 0.98, -0.78), 0.15, 0.05, 4);
  return mergeGeos(parts);
}

/**
 * Shared TSL Wind-Sway displacement node applied identically to BOTH wood and foliage meshes
 * of a living tree archetype so bough crowns NEVER detach from branches!
 */
function buildCohesiveTreeWindPositionNode(timeU, gustStrengthU, aMeta, aWind) {
  // aMeta = vec3(ao, windWeight, vertexPhase)
  // aWind = vec4(localWindX, localWindZ, spatialGustPhase, trunkFlexScale)
  const wWeight = aMeta.y;
  const vPhase = aMeta.z;
  const gustPhase = aWind.z;

  // Cohesive travelling gust fronts sweeping across the Fangorn valley
  const slowBend = sin(timeU.mul(1.12).sub(gustPhase)).mul(0.58)
    .add(sin(timeU.mul(2.18).sub(gustPhase.mul(1.55))).mul(0.24))
    .add(float(0.22)); // subtle steady prevailing valley breeze
  const bendMag = slowBend.mul(wWeight).mul(aWind.w).mul(gustStrengthU);

  // Fine high-frequency bough-tip leaf rustle (only affects outer foliage where wWeight > 0.2)
  const rustle = sin(timeU.mul(4.4).add(vPhase).add(gustPhase.mul(2.3)))
    .mul(0.14)
    .mul(wWeight.mul(wWeight))
    .mul(gustStrengthU);

  const dx = aWind.x.mul(bendMag).add(aWind.y.negate().mul(rustle));
  const dz = aWind.y.mul(bendMag).add(aWind.x.mul(rustle));
  // Subtle vertical arc dip as tall boughs bend downwind
  const dy = abs(bendMag).mul(-0.08);
  return positionLocal.add(vec3(dx, dy, dz));
}

/**
 * Build Photorealistic Botanical Foliage TSL Material (Triple-A Fangorn Woodland Depth):
 * - Alpha-cutout crisp leaf/needle texture (`alphaTest: 0.36`, mipmapped)
 * - Cool overcast sky crown top-lighting (`normalWorld.y` + vertical `positionLocal.y` canopy gradient
 *   from shadowed dark primeval forest interior near bottom to lush mossy olive-emerald upper boughs)
 * - Organic per-cluster leaf tonal variation (moss green, ancient deep pine, muted ochre-olive autumn hints)
 * - Subtle overcast rim translucency + backlit chlorophyll scatter cleanly separating overlapping canopies in 3D!
 * - Synchronized cohesive world-space wind gust sway
 */
function buildBotanicalFoliageMaterial({
  regional, haze, leafTex,
  isConifer,
  timeU,
  gustStrengthU,
  sunDirU,
  nightU,
  cShad,
  aTint,
  aWind,
}) {
  const mat = new THREE.MeshStandardNodeMaterial({
    roughness: isConifer ? 0.88 : 0.82,
    metalness: 0.0,
    side: THREE.DoubleSide,
    alphaToCoverage: true,
  });

  const aMeta = attribute('aFoliageMeta', 'vec3'); // (ao, windWeight, vertexPhase)
  mat.positionNode = buildCohesiveTreeWindPositionNode(timeU, gustStrengthU, aMeta, aWind);

  // Sample botanical leaf/needle texture with soft organic radial-feathered alphaToCoverage (ZERO hard card cutout edges!)
  const texSample = leafTex ? texture(leafTex, uv()) : vec4(0.20, 0.28, 0.19, 1.0);
  if (leafTex) {
    const edgeN = mx_noise_float(vec3(uv().mul(6.5), aMeta.z.mul(1.7))).mul(0.08);
    const cardRad = isConifer
      ? max(abs(uv().x.sub(0.5)).mul(1.08), abs(uv().y.sub(0.5)).mul(0.98))
      : length(uv().sub(0.5));
    const cardSoftFeather = smoothstep(float(0.31), float(0.51), cardRad.add(edgeN)).oneMinus();
    const softAlpha = clamp(texSample.a.mul(cardSoftFeather), float(0.0), float(1.0));
    mat.opacityNode = smoothstep(float(0.14), float(0.62), softAlpha);
    mat.maskNode = softAlpha.greaterThan(0.14);
  }

  if (regional) {
    // The atlas is baked with neutral leaves, per-branch occlusion and
    // one regional tint. Preserve that response on the live branches.
    // Individual leaf cards face in every direction, but the whole crown
    // still gathers skylight when seen from above.
    const sky = normalize(normalWorldGeometry.mul(.27).add(vec3(.08, 1, .12)));
    mat.normalNode = transformNormalByViewMatrix(sky, cameraViewMatrix);
    const exposure = aMeta.x.mul(.67).add(.53);
    mat.colorNode = texSample.rgb.mul(aTint.rgb).mul(exposure).mul(cShad);
    if (haze) mat.emissiveNode = haze;
    return mat;
  }

  // 1. Vertical canopy height gradient & cool overcast sky-dome crown exposure
  const bakedAO = clamp(aMeta.x, float(0.24), float(1.0));
  const canopyH = isConifer
    ? smoothstep(float(3.0), float(20.5), positionLocal.y)
    : smoothstep(float(4.2), float(14.8), positionLocal.y);
  const skyExposure = smoothstep(float(-0.26), float(0.84), normalWorld.y);
  const crownTopMask = clamp(
    skyExposure.mul(0.58).add(canopyH.mul(0.52)).mul(bakedAO.mul(0.50).add(0.50)),
    float(0.0),
    float(1.0),
  );

  // 2. Organic per-cluster & per-grove leaf tonal variation (distinct frond clusters inside EVERY tree!)
  const clusterSeed = vec3(
    positionWorld.x.mul(0.18).add(aMeta.z.mul(0.37)),
    positionWorld.y.mul(0.22).add(aTint.w.mul(7.3)),
    positionWorld.z.mul(0.18).sub(aMeta.z.mul(0.29)),
  );
  const clusterTone = mx_noise_float(clusterSeed).mul(0.5).add(0.5);
  const clusterWarm = mx_noise_float(clusterSeed.mul(1.75).add(vec3(4.1, 8.3, 2.7))).mul(0.5).add(0.5);
  const macroGrove = mx_noise_float(positionWorld.xz.mul(0.022)).mul(0.5).add(0.5);

  // Base leaf texture tinted by per-tree palette + grove variation
  let leafRgb = texSample.rgb.mul(aTint.rgb).mul(mix(float(0.82), float(1.20), macroGrove));

  // Ancient deep alpine pine (conifer) vs. warm muted NZ russet-olive tussock-woodland crowns (broadleaf, f_19.jpg!)
  const deepPineCol = isConifer ? color(0x0d211b) : color(0x1d261a);
  const mossyCrownCol = isConifer ? color(0x284e3e) : color(0x464833);
  const ochreHintCol = isConifer ? color(0x3b4829) : color(0x5c583f);

  leafRgb = mix(leafRgb, deepPineCol, smoothstep(float(0.12), float(0.48), clusterTone).oneMinus().mul(0.34));
  leafRgb = mix(leafRgb, mossyCrownCol, crownTopMask.mul(smoothstep(float(0.28), float(0.80), clusterTone)).mul(isConifer ? 0.34 : 0.48));
  // Warm muted NZ russet-olive & ochre highland hints selectively catching upper sunlit outer clusters
  const ochreMask = smoothstep(float(0.52), float(0.88), clusterWarm)
    .mul(canopyH.mul(0.75).add(0.25))
    .mul(isConifer ? 0.16 : 0.46);
  leafRgb = mix(leafRgb, ochreHintCol, ochreMask);

  // 3. Shadowed dark forest interior near bottom -> rich directional & cool overcast sky crown top-lighting!
  const sunDirN = normalize(sunDirU);
  const wrapSun = clamp(dot(normalWorld, sunDirN).mul(0.5).add(0.5), float(0.0), float(1.0));
  const interiorDepth = clamp(canopyH.mul(0.56).add(bakedAO.mul(0.44)), float(0.0), float(1.0));
  const shadeGain = mix(float(0.38), float(1.16), pow(interiorDepth, float(0.90)))
    .mul(mix(float(0.76), float(1.24), skyExposure.mul(0.68).add(wrapSun.mul(0.32))));

  const interiorTint = isConifer ? color(0x081310) : color(0x141a12);
  const skyCrownTint = mix(
    isConifer ? color(0x365952) : color(0x5a6048),
    color(0x122030),
    nightU,
  );
  let shadedLeaf = mix(interiorTint, leafRgb.mul(shadeGain), smoothstep(float(0.05), float(0.68), interiorDepth.add(skyExposure.mul(0.28))));
  // Soft cool overcast sky-fill illuminating upward-facing upper canopy boughs
  shadedLeaf = mix(shadedLeaf, shadedLeaf.mul(1.08).add(skyCrownTint.mul(0.24)), skyExposure.mul(crownTopMask).mul(0.42))
    .mul(mix(float(0.72), float(1.0), cShad));

  // 4. Subtle Overcast Rim Translucency + Physical Backlit Leaf Scatter (cleanly separates overlapping canopies!)
  const toCam = cameraPosition.sub(positionWorld);
  const camDist = length(toCam);
  const viewDir = normalize(toCam);
  const viewGrazing = pow(clamp(float(1.0).sub(abs(dot(normalWorld, viewDir))), float(0.0), float(1.0)), float(2.15));
  const frondEdge = smoothstep(float(0.10), float(0.46), length(uv().sub(0.5)));
  const thinCrown = smoothstep(float(0.12), float(0.95), canopyH.mul(0.58).add(bakedAO.mul(0.42)));

  const overcastRim = viewGrazing
    .mul(frondEdge.mul(0.62).add(0.38))
    .mul(skyExposure.mul(0.65).add(0.35))
    .mul(thinCrown);
  const overcastRimCol = isConifer ? color(0x284d44) : color(0x51573c);

  const backScatter = pow(clamp(dot(viewDir, sunDirN.negate()), float(0.0), float(1.0)), float(3.0));
  const sssTint = isConifer ? color(0x1d3f31) : color(0x455723);

  // 5. Smooth overcast aerial mist attenuation & chroma desaturation with distance (`camDist`)
  //    so distant Fangorn canopies melt organically into misty dark mountain cliffs and
  //    NEVER pop bright neon-green against dark misty slopes!
  const distDesat = smoothstep(float(360.0), float(1450.0), camDist);
  const aerialMistAmt = smoothstep(float(420.0), float(1950.0), camDist).mul(float(0.62));
  const leafLuma = dot(shadedLeaf, vec3(0.299, 0.587, 0.114));
  const mutedFarLeaf = mix(shadedLeaf, vec3(leafLuma).mul(vec3(0.88, 0.94, 0.98)), distDesat.mul(float(0.55)));
  const overcastMistCol = mix(color(0x3a4a54), color(0x0d1726), nightU);
  mat.colorNode = mix(mutedFarLeaf.mul(0.82), overcastMistCol, aerialMistAmt);
  // Subtle damp rainforest leaf sheen on top sky-exposed boughs (breaks flat chalky matte look!)
  mat.roughnessNode = mix(float(isConifer ? 0.92 : 0.88), float(isConifer ? 0.82 : 0.78), crownTopMask.mul(skyExposure));

  const emissiveDistFade = smoothstep(float(320.0), float(1250.0), camDist).oneMinus();
  const rimAndSss = overcastRimCol.mul(overcastRim.mul(0.42))
    .add(sssTint.mul(backScatter.mul(0.68).add(wrapSun.mul(0.14))).mul(thinCrown))
    .mul(float(1.0).sub(nightU.mul(0.90)))
    .mul(mix(float(0.75), float(1.0), cShad))
    .mul(emissiveDistFade);
  mat.emissiveNode = rimAndSss.mul(0.42);

  return mat;
}

function buildLivingBarkMaterial({ barkTex, timeU, gustStrengthU, cShad, aWind }) {
  const mat = new THREE.MeshStandardNodeMaterial({ roughness: 0.90, metalness: 0.02 });
  const aMeta = attribute('aFoliageMeta', 'vec3');
  mat.positionNode = buildCohesiveTreeWindPositionNode(timeU, gustStrengthU, aMeta, aWind);

  const barkBase = barkTex
    ? texture(barkTex, vec2(positionWorld.x.add(positionWorld.z).mul(0.24), positionWorld.y.mul(0.24))).rgb.mul(0.64)
    : color(0x362c22);
  const barkFurrow = mx_noise_float(vec3(positionWorld.x.mul(1.1), positionWorld.y.mul(0.26), positionWorld.z.mul(1.1))).mul(0.5).add(0.5);
  const mossBase = smoothstep(float(6.4), float(0.1), positionLocal.y);
  const bakedAO = clamp(aMeta.x, float(0.45), float(1.0));
  const topLimbCatch = smoothstep(float(0.26), float(0.82), normalWorld.y).mul(smoothstep(float(2.2), float(10.0), positionLocal.y));

  let barkCol = barkBase.mul(mix(float(0.66), float(1.24), barkFurrow));
  barkCol = mix(barkCol, color(0x3f442d), mossBase.mul(0.44));
  barkCol = mix(barkCol, barkCol.mul(1.30).add(vec3(0.032, 0.038, 0.030)), topLimbCatch.mul(0.44));
  mat.colorNode = barkCol.mul(bakedAO).mul(cShad);
  mat.emissiveNode = barkCol.mul(0.13).mul(cShad);
  mat.roughnessNode = mix(float(0.92), float(0.74), mossBase.mul(0.60));
  return mat;
}

// The tree lab's projected-height sweep adapted to this standalone Y-up
// camera. Each visible tree occupies one rung. Packed draw buffers change
// only when a tree enters or leaves a bucket, never just because it sways.
export function buildRecipeForest(species, { sheets, haze, timeU, gustStrengthU, sunU, nightUniform, cShad, barkTex }) {
  const root = new THREE.Group();
  root.name = 'FangornProcTrees';
  const trees = [];
  const buckets = [];
  const planters = [];
  const aWind = attribute('aTreeWind', 'vec4');
  const aTint = attribute('aTreeTint', 'vec4');
  const close = buildLivingBarkMaterial({ barkTex, timeU, gustStrengthU, cShad, aWind });
  const far = new THREE.MeshLambertNodeMaterial({ vertexColors: true });
  far.colorNode = aTint.rgb.mul(cShad);

  for (const { name, matrices, windData, tintData, height, widths, leafTex, conifer, stands } of species) {
    const variants = conifer ? fangornTemplates.spruce : fangornTemplates.broadleaf;
    const sprays = buildBotanicalFoliageMaterial({
      regional: !!stands, haze, leafTex, isConifer: conifer, timeU, gustStrengthU, sunDirU: sunU,
      nightU: nightUniform, cShad, aTint, aWind,
    });
    variants.forEach((ladder, variant) => {
      const stand = stands?.[variant];
      const capacity = stand ? stand.capacity : Math.ceil(matrices.length / variants.length);
      if (!capacity) return;
      const box = new THREE.Box3();
      const rungs = ladder.map((rung, level) => {
        const geometry = recipeGeometry(rung, height, widths[variant], conifer);
        const tint = new THREE.InstancedBufferAttribute(new Float32Array(capacity * 4), 4);
        const wind = level < 2 ? new THREE.InstancedBufferAttribute(new Float32Array(capacity * 4), 4) : null;
        const meshes = [];
        function add(geo, material, suffix) {
          geo.computeBoundingBox();
          box.union(geo.boundingBox);
          geo.setAttribute('aTreeTint', tint);
          if (wind) geo.setAttribute('aTreeWind', wind);
          const mesh = new THREE.InstancedMesh(geo, material, capacity);
          if (meshes.length) mesh.instanceMatrix = meshes[0].instanceMatrix;
          mesh.name = name + variant + 'LOD' + level + suffix;
          mesh.frustumCulled = false;
          mesh.visible = false;
          mesh.count = 0;
          root.add(mesh);
          meshes.push(mesh);
        }
        if (level < 2) {
          const { wood, leaves } = buildLeafyTree(geometry, rung.barkEnd, 4541 + variant, height, conifer, level === 1);
          add(wood, close, '');
          add(leaves, sprays, 'Leaves');
        } else {
          add(geometry, far, '');
        }
        const bucket = { meshes, tint, wind, level, ids: new Int32Array(capacity).fill(-1), count: 0, dirty: false };
        buckets.push(bucket);
        return bucket;
      });
      const sheet = sheets?.entries[name + variant];
      const cards = sheet ? [false, true].map(horizon => {
        const card = forestCardBatch(root, sheet, capacity, horizon, { shade: cShad, clock: timeU, haze });
        const bucket = { card, tint: card.tint, wind: null, meshes: [], ids: new Int32Array(capacity).fill(-1), count: 0, dirty: false };
        buckets.push(bucket);
        return bucket;
      }) : null;
      const bound = box.getBoundingSphere(new THREE.Sphere());
      bound.radius += 1.5;
      const scratch = new THREE.Vector3();
      const pool = [];
      // Streaming replaces the sites without rebuilding any geometry or
      // materials. The valley provides a fixed interleaved list instead.
      planters.push(() => {
        const poses = stand ? stand.matrices : matrices;
        const tints = stand ? stand.tintData : tintData;
        const winds = stand ? stand.windData : windData;
        const count = stand ? stand.count : poses.length;
        for (let id = stand ? 0 : variant; id < count; id += stand ? 1 : variants.length) {
          const matrix = poses[id];
          const tree = pool[id] ??= { id, matrix, tintData: tints, windData: winds,
            ladder, rungs, sheet, cards, bound: new THREE.Sphere() };
          tree.previous = -1;
          tree.stagger = .91 + tints[id * 4 + 3] * .18;
          tree.bound.copy(bound).applyMatrix4(matrix);
          tree.height = height * scratch.setFromMatrixColumn(matrix, 1).length();
          trees.push(tree);
        }
      });
    });
  }

  const frustum = new THREE.Frustum();
  const clip = new THREE.Matrix4();
  const previous = new THREE.Matrix4();
  let lastHeight = 0;
  let revision = -1;
  // Detailed branches, reduced branches, blended view, distant silhouette.
  const counts = sheets ? [0, 0, 0, 0] : [0, 0, 0];
  function replant() {
    lastHeight = -1;
    trees.length = 0;
    for (const b of buckets) b.ids.fill(-1);
    for (const plant of planters) plant();
  }
  replant();
  function update(camera, height) {
    const view = camera.matrixWorldInverse;
    clip.multiplyMatrices(camera.projectionMatrix, view);
    if (height === lastHeight && previous.equals(clip) && revision === sheets?.revision) return;
    revision = sheets?.revision;
    previous.copy(clip);
    lastHeight = height;
    frustum.setFromProjectionMatrix(clip, camera.coordinateSystem);
    const focal = height * camera.projectionMatrix.elements[5] * 0.5;
    const e = view.elements;
    counts.fill(0);
    for (const bucket of buckets) bucket.count = 0;
    for (const tree of trees) {
      if (!frustum.intersectsSphere(tree.bound)) {
        tree.previous = -1;
        continue;
      }
      const { x, y, z } = tree.bound.center;
      const depth = -(x * e[2] + y * e[6] + z * e[10] + e[14]);
      const px = tree.height * focal / Math.max(0.1, depth);
      let level = 0;
      // Refine immediately. Coarsen only once clear of the measured boundary.
      const baked = tree.sheet?.ready;
      const levels = baked ? 4 : tree.rungs.length;
      for (let i = 1; i < levels; i++) {
        const coarsening = tree.previous >= 0 && tree.previous < i;
        const factor = coarsening ? 1 - fangornTemplates.hysteresis : 1;
        const boundary = baked ? (i === 1 ? 150 : i === 2 ? 79 : 14) * tree.stagger : tree.ladder[i].maxPx;
        if (px > boundary * factor) break;
        level = i;
      }
      tree.previous = level;
      counts[level]++;
      const b = baked && level >= 2 ? tree.cards[level - 2] : tree.rungs[level];
      const slot = b.count++;
      if (b.ids[slot] === tree.id) continue;
      b.ids[slot] = tree.id;
      b.dirty = true;
      if (b.card) {
        const m = tree.matrix.elements;
        const horizontal = Math.hypot(m[0], m[2]);
        b.card.write(slot, m[12], m[13], m[14], m[0] / horizontal, -m[2] / horizontal,
          .5 * (horizontal + Math.hypot(m[8], m[10])), Math.hypot(m[4], m[5], m[6]));
      } else b.meshes[0].setMatrixAt(slot, tree.matrix);
      const k = tree.id * 4;
      for (let i = 0; i < 4; i++) {
        b.tint.array[slot * 4 + i] = tree.tintData[k + i];
        if (b.wind) b.wind.array[slot * 4 + i] = tree.windData[k + i];
      }
    }
    for (const b of buckets) {
      b.card?.finish(b.count, b.dirty);
      for (const mesh of b.meshes) {
        mesh.count = b.count;
        mesh.visible = b.count > 0;
        if (b.dirty && mesh === b.meshes[0]) mesh.instanceMatrix.needsUpdate = true;
      }
      if (b.dirty) {
        b.tint.needsUpdate = true;
        if (b.wind) b.wind.needsUpdate = true;
        b.dirty = false;
      }
    }
  }
  return { root, counts, update, replant };
}

// The film sees the logging front from across the valley. Keep the exact
// ground contacts and rotations and reject whole sectors outside the shot.
function buildDistantLoggingFront(stumps, logs, snags, cloudShadow) {
  const distant = new THREE.Group();
  distant.name = 'FangornDistantLoggingFront';
  const mat = new THREE.MeshLambertNodeMaterial({ vertexColors: true });
  mat.colorNode = vec3(cloudShadow);
  const matrix = new THREE.Matrix4();

  // A single bound around the entire valley encloses the camera. Split into
  // sectors around the tower so Three can reject the far side of the ring.
  function batch(source, geometry) {
    const sectors = Array.from({ length: 8 }, () => []);
    const transforms = source.instanceMatrix.array;
    for (let i = 0; i < source.count; i++) {
      const azimuth = Math.atan2(transforms[i * 16 + 12], transforms[i * 16 + 14]);
      sectors[Math.floor(azimuth * 4 / Math.PI + 4) % 8].push(i);
    }
    for (const indices of sectors) {
      if (!indices.length) continue;
      const mesh = new THREE.InstancedMesh(geometry, mat, indices.length);
      mesh.name = source.name + 'Distant';
      indices.forEach((id, index) => {
        source.getMatrixAt(id, matrix);
        mesh.setMatrixAt(index, matrix);
      });
      mesh.computeBoundingSphere();
      distant.add(mesh);
    }
  }

  function shaded(geometry, hex) {
    const rgb = new THREE.Color(hex);
    const colors = new Float32Array(geometry.attributes.position.count * 3);
    for (let i = 0; i < colors.length; i += 3) rgb.toArray(colors, i);
    geometry.setAttribute('color', new THREE.BufferAttribute(colors, 3));
    return geometry;
  }
  batch(stumps, shaded(new THREE.CylinderGeometry(0.48, 0.88, 3.6, 4).translate(0, 0.85, 0), 0x483b2b));
  batch(logs, shaded(new THREE.CylinderGeometry(0.22, 0.60, 13, 4).rotateZ(-Math.PI / 2).translate(0, 0.4, 0), 0x3a3228));
  batch(snags, shaded(new THREE.CylinderGeometry(0.09, 0.78, 12, 4, 1, true).translate(0, 4.6, 0), 0x26231c));
  return distant;
}

export function buildFangornForestAndStumps({
  grown = null,
  atmosphere = null,
  sheets = null,
  barkAlb = null,
  timberAlb = null,
  foliageTex = null,
  smokeTex = null,
  clock = null,
  sunDirU = null,
  nightU = null,
  cloudShadowNode = null,
  getTerrainHeight = null,
  riverIsenDist = null,
  roadX = () => 0,
} = {}) {
  const group = new THREE.Group();
  group.name = 'FangornForestAndStumps';

  const ownsClock = !clock;
  const timeU = clock || uniform(0.0);
  const sunU = sunDirU || uniform(DEFAULT_SUN_DIR.clone());
  const nightUniform = nightU || uniform(0.0);
  const gustStrengthU = atmosphere?.gustStrengthU ?? uniform(0.72);
  const cShad = resolveCloudShadow(cloudShadowNode, timeU);

  const activeBarkTex = barkAlb || timberAlb || null;
  const activeBroadleafTex = foliageTex || buildBroadleafFoliageTexture();
  const activeConiferTex = buildConiferNeedleTexture();
  const activeMistTex = smokeTex || getFallbackMistTexture();

  // The supplied sampler already includes the stretched valley triangles and
  // the continental apron. Dry land on that apron can be below local zero.
  const groundYAt = getTerrainHeight || (() => 0);
  const riverDistAt = (x, z) => (typeof riverIsenDist === 'function' ? riverIsenDist(x, z) : defaultRiverIsenDist(x, z));

  let rand = makeRng(31337);
  const mTmp = new THREE.Matrix4();
  const qTmp = new THREE.Quaternion();
  const vPos = new THREE.Vector3();
  const vSc = new THREE.Vector3();
  const eTmp = new THREE.Euler();

  // Helper to pack per-instance matrix, normalized ancient-forest tint RGB multipliers, and world-to-local wind vectors
  const createLivingSpeciesInst = ({ name, height, widths, conifer }, capacity, tintPalette, flexScale) => {
    const leafTex = conifer ? activeConiferTex : activeBroadleafTex;
    const matrices = [];
    const tintData = new Float32Array(capacity * 4);
    const windData = new Float32Array(capacity * 4);

    const addInstance = (x, y, z, sx, sy, sz, yaw, pitch, roll, tintIdx) => {
      const idx = matrices.length;
      if (idx >= capacity) return false;
      eTmp.set(pitch, yaw, roll, 'YXZ');
      qTmp.setFromEuler(eTmp);
      vPos.set(x, y, z);
      vSc.set(sx, sy, sz);
      matrices.push(mTmp.clone().compose(vPos, qTmp, vSc));

      // Normalized linear RGB tint multiplier calibrated for rich ancient temperate forest variety (ZERO neon green!)
      const [tr, tg, tb] = tintPalette[tintIdx % tintPalette.length];
      const lumJit = 0.78 + rand() * 0.32;
      tintData[idx * 4 + 0] = tr * lumJit;
      tintData[idx * 4 + 1] = tg * lumJit;
      tintData[idx * 4 + 2] = tb * lumJit;
      tintData[idx * 4 + 3] = rand();
      // One wood with the rest of Fangorn, so it takes its colour from the same map.
      if (grown) realmTint(tintData, idx * 4, forestPalette(x / WORLD_KM_TO_M, z / WORLD_KM_TO_M, tintData[idx * 4 + 3], y, conifer ? FIR : OLD).hex, tintData[idx * 4 + 3], conifer);

      // Transform shared world wind vector (WIND_WORLD_X, WIND_WORLD_Z) into this instance's local XZ frame!
      const cy = Math.cos(yaw);
      const syw = Math.sin(yaw);
      const lwx = WIND_WORLD_X * cy - WIND_WORLD_Z * syw;
      const lwz = WIND_WORLD_X * syw + WIND_WORLD_Z * cy;
      // Travelling gust wave phase along world wind direction
      const gustPhase = (x * WIND_WORLD_X + z * WIND_WORLD_Z) * 0.018 + (rand() - 0.5) * 0.45;
      windData[idx * 4 + 0] = lwx;
      windData[idx * 4 + 1] = lwz;
      windData[idx * 4 + 2] = gustPhase;
      windData[idx * 4 + 3] = flexScale * (0.85 + rand() * 0.30);
      return true;
    };

    return { addInstance, name, height, widths, leafTex, conifer, matrices, tintData, windData,
      get count() { return matrices.length; }, get full() { return matrices.length >= capacity; } };
  };

  // Normalized linear RGB hue-shift multipliers (warm NZ russet-olive & ochre highland foothills on East/SE slope, dark pine on Methedras!)
  const OAK_PALETTE = [
    [0.98, 0.98, 0.72], // warm NZ russet-olive oak
    [0.86, 0.88, 0.68], // muted highland olive-oak
    [1.12, 1.00, 0.66], // warm russet-ochre autumn bough
    [0.90, 0.94, 0.74], // weathered sage-olive canopy
    [1.18, 0.96, 0.62], // golden russet-olive oak
    [0.94, 0.94, 0.72], // primeval warm olive-moss
  ];
  const SPRUCE_PALETTE = [
    [0.76, 0.98, 0.90], // ancient deep pine-spruce
    [0.64, 0.86, 0.82], // shadowed Methedras fir
    [0.82, 1.02, 1.02], // cool misty silver-spruce
    [0.72, 0.94, 0.82], // alpine emerald-pine
    [0.88, 0.98, 0.84], // sunlit upper-slope spruce
    [0.66, 0.84, 0.88], // cold slate-blue conifer
  ];
  const BEECH_PALETTE = [
    [1.00, 0.99, 0.72], // warm NZ olive-ochre beech
    [1.14, 0.99, 0.66], // muted golden russet-olive hint
    [0.92, 0.95, 0.74], // weathered olive woodland beech
    [1.18, 0.95, 0.60], // dusky autumn russet-ochre beech
    [0.94, 0.96, 0.76], // soft highland olive-moss canopy
    [1.02, 0.96, 0.68], // warm weathered russet beech
  ];

  // Leave some room per species. The exposure of the terrain should
  // determine the mix, including in the last groves placed.
  const [oak, spruce, beech] = FANGORN_SPECIES;
  const oakBuilder = createLivingSpeciesInst(oak, 5300, OAK_PALETTE, 0.85);
  const spruceBuilder = createLivingSpeciesInst(spruce, 4300, SPRUCE_PALETTE, 0.72);
  const beechBuilder = createLivingSpeciesInst(beech, 4200, BEECH_PALETTE, 0.92);

  // Follow the Isen around the logging front. The long bends leave bays
  // of open ground, with smaller scallops where the last groves break up.
  const forestEdge = (z) => {
    const bank = riverCenterXAtZ(z) + 76;
    const clearing = 650 + 55 * Math.sin(z * 0.008 + 0.4) + 38 * noise2(9, z / 140);
    return Math.max(580, bank, clearing) + 24 * (1 + noise2(z / 64, 17));
  };

  // Keep a clean sightline window around the Fangorn camera [760, 74, 960] -> [120, 26, 180]
  // so trees frame left/right edges while the active logging front (x = 430..615, z = 500..940) reads clearly!
  const isInFangornCameraWindow = (x, z) => {
    if (Math.hypot(x - 760.0, z - 960.0) < 46.0) return true;
    // Narrow 48m sight corridor from camera [760,960] toward logging front [540,700]
    const vx = 540.0 - 760.0, vz = 700.0 - 960.0;
    const len2 = vx * vx + vz * vz;
    const t = clamp01(((x - 760.0) * vx + (z - 960.0) * vz) / len2);
    if (t > 0.0 && t < 1.0) {
      const px = 760.0 + vx * t, pz = 960.0 + vz * t;
      if (Math.hypot(x - px, z - pz) < 42.0) return true;
    }
    return false;
  };

  // Exclude trees and stumps from the full watercourse, including the upper bends.
  const isInDamOrReservoir = (x, z, ty, slope = 0.0) => {
    const { along, across } = damFrame(x, z);
    if (along < 25 && along >= -HEADWATER_M) {
      const { center, halfWidth, waterY } = upstreamProfile(-along);
      const bank = Math.abs(across - center) - halfWidth;
      if (bank < 12 || (bank < 75 && ty < waterY + 5)) return true;
    }
    // Keep the entire NE Dam canyon gorge & immediate rocky flanks (x ~ 350..850, z ~ -800..-120) barren basalt cliff
    if (along > -260.0 && along < 460.0 && Math.abs(across) < 250.0) return true;
    // Keep high/steep misty NE mountain flanks surrounding the Dam clear of stray clumps
    if (Math.hypot(along, across) < 560.0 && (ty > 55.0 || slope > 0.30)) return true;
    return false;
  };

  const livingCount = () => oakBuilder.count + spruceBuilder.count + beechBuilder.count;
  const INNER_LIVING = 6800;

  // Allow crowns to overlap but separate trunk bases, even across neighbouring
  // groves and at the edge where old stumps and slash meet standing timber.
  const spacing = 4;
  const roots = new Map();
  const rootCell = (x, z) => Math.floor(x / spacing) + 2048 * Math.floor(z / spacing);
  function nearRoot(x, z, radius) {
    const cell = rootCell(x, z);
    for (let row = -1; row <= 1; row++) {
      for (let col = -1; col <= 1; col++) {
        const nearby = roots.get(cell + row * 2048 + col);
        if (nearby?.some(([px, pz]) => (x - px) ** 2 + (z - pz) ** 2 < radius ** 2)) return true;
      }
    }
    return false;
  }
  const tryPlaceLivingTree = (x, z, groveBias = null) => {
    const inEastFangorn = x > 580;
    const edge = inEastFangorn ? forestEdge(z) : 0;
    const rad = Math.hypot(x, z);
    const fringe = noise2(x / 170, z / 170) + 0.4 * noise2(x / 52, z / 52);
    if (rad >= FANGORN_REACH_M || isInFangornCameraWindow(x, z)) return false;
    if (inEastFangorn) {
      if (x < edge || rad < 777 + 36 * fringe) return false;
      if (z > 360 && x < 625 && rad < 1120) return false;
    } else if (z > 0 || rad < 960) return false;
    if (z > 565 && Math.abs(x - roadX(z)) < 28) return false;
    if (nearRoot(x, z, spacing) || riverDistAt(x, z) < 70) return false;

    const ty = groundYAt(x, z);
    const treeLine = inEastFangorn ? 390 + 49 * fringe : 148;
    if (!Number.isFinite(ty) || ty >= treeLine) return false;
    // Across a root plate, reject exposed rock without following a single
    // contour. Use the actual surface for the anchor, even at a mesh seam.
    const slope = Math.hypot(
      groundYAt(x + 4, z) - groundYAt(x - 4, z),
      groundYAt(x, z + 4) - groundYAt(x, z - 4),
    ) / 8;
    if (slope > 0.58 || isInDamOrReservoir(x, z, ty, slope)) return false;
    if (rand() < 0.8 * ramp(ty, treeLine - 70, treeLine) + 0.55 * ramp(slope, 0.38, 0.58)) return false;

    // Rocky shelves above the dam carry firs. Away from the gorge, oak and
    // beech follow the low saddles north as well as south of the tower.
    const damDistance = Math.hypot(x - DAM_ORIGIN.x, z - DAM_ORIGIN.z);
    const exposure = 0.75 * ramp(ty, 85, 245) + 0.42 * ramp(slope, 0.24, 0.45)
      + 0.5 * (1 - ramp(damDistance, 580, 1020));
    const coniferAffinity = clamp01(0.08 + exposure + 0.24 * noise2(x / 370, z / 370)
      + (groveBias === 'spruce' ? 0.36 : -0.11));
    const alpine = !inEastFangorn || ty > 245 + 20 * fringe
      || (damDistance < 720 && (ty > 55 || slope > 0.30));
    const species = alpine || rand() < coniferAffinity ? spruceBuilder
      : rand() < (groveBias === 'beech' ? 0.69 : 0.19) ? beechBuilder : oakBuilder;
    if (species.full) return false;
    const cell = rootCell(x, z);
    if (!roots.has(cell)) roots.set(cell, []);
    roots.get(cell).push([x, z]);

    const yaw = rand() * Math.PI * 2;
    const pitch = (rand() - 0.5) * 0.09;
    const rollAng = (rand() - 0.5) * 0.09;
    // STRICT GROUND-LOCK: embed every trunk root flare >= 0.38m (and deeper on slopes!)
    const seatY = ty - 0.38 - slope * 0.55;
    const tintIdx = (rand() * 6) | 0;

    // Natural dense forest-edge taper along the East Fangorn logging border, towering deep inside East Fangorn groves
    const edgeFactor = inEastFangorn
      ? lerp(0.90, 1.14, smooth((x - edge) / 240.0))
      : 1.04;

    if (species === spruceBuilder) {
      const sc = (0.94 + rand() * 0.90) * edgeFactor; // ~20m..40m tall dark Methedras spruces
      return spruceBuilder.addInstance(x, seatY, z, sc * (0.88 + rand() * 0.28), sc * (0.92 + rand() * 0.32), sc * (0.88 + rand() * 0.28), yaw, pitch, rollAng, tintIdx);
    }
    if (species === oakBuilder) {
      const sc = (0.98 + rand() * 0.92) * edgeFactor; // ~17m..34m tall ancient gnarled Fangorn oaks
      return oakBuilder.addInstance(x, seatY, z, sc * (0.94 + rand() * 0.32), sc * (0.86 + rand() * 0.34), sc * (0.94 + rand() * 0.32), yaw, pitch, rollAng, tintIdx);
    }
    const sc = (0.96 + rand() * 0.88) * edgeFactor; // ~18m..34m tall sweeping ancient beeches
    return beechBuilder.addInstance(x, seatY, z, sc * (0.92 + rand() * 0.30), sc * (0.88 + rand() * 0.36), sc * (0.92 + rand() * 0.30), yaw, pitch, rollAng, tintIdx);
  };

  // Interleaving long and short groves along the folds avoids straight
  // sampling boundaries. Each control point is [east, south, half-width].
  const belt = (points) => new THREE.CatmullRomCurve3(
    points.map(([x, z, width]) => new THREE.Vector3(x, width, z)),
  );
  const northeast = belt(FANGORN_BELTS.northeast);
  const eastPass = belt(FANGORN_BELTS.eastPass);
  const southSpur = belt(FANGORN_BELTS.southSpur);
  const valley = belt(FANGORN_BELTS.valley);

  function plantGroves(path, target, bias) {
    const center = new THREE.Vector3(), tangent = new THREE.Vector3();
    for (let g = 0; g < 180 && livingCount() < target; g++) {
      // Favor the far end of the northeast arm where bare rock rejects more roots.
      const t = path === northeast ? rand() ** 0.75 : rand();
      path.getPoint(t, center);
      path.getTangent(t, tangent);
      // Width lives in the unused Y coordinate, so only XZ contributes
      // to the longitudinal direction and the spacing of the canopy.
      tangent.y = 0;
      tangent.normalize();
      const offset = (rand() + rand() - 1) * center.y;
      const gx = center.x - tangent.z * offset;
      const gz = center.z + tangent.x * offset;
      const size = 40 + rand() * 62;
      const width = size * (0.36 + 0.52 * rand());
      const species = bias || (rand() < 0.54 ? 'oak' : 'beech');
      const n = 12 + Math.floor(rand() * 16);
      for (let m = 0; m < n && livingCount() < target; m++) {
        const angle = rand() * Math.PI * 2;
        const r = Math.sqrt(rand());
        const along = r * size * Math.cos(angle), across = r * width * Math.sin(angle);
        tryPlaceLivingTree(gx + tangent.x * along - tangent.z * across,
          gz + tangent.z * along + tangent.x * across, species);
      }
    }
  }

  // A few distant conifers behind the northern ridge, away from the plain.
  for (let i = 0; i < 900 && livingCount() < 125; i++) {
    const a = Math.PI * (0.91 + rand() * 0.52);
    const rad = 980 + rand() * 1160;
    tryPlaceLivingTree(Math.sin(a) * rad, Math.cos(a) * rad, 'spruce');
  }

  // Reserve spruce for the high shoulders before filling the lower woods.
  plantGroves(northeast, 1050, 'spruce');
  plantGroves(southSpur, 1740);
  plantGroves(eastPass, 2900);
  plantGroves(valley, 4150);

  // Lower mixed woods knit the uphill groves together along the saddle.
  const shoulder = belt(FANGORN_BELTS.shoulder);
  plantGroves(shoulder, 5080);

  // Stagger clumps and individual trees along the winding east bank.
  const bank = belt(FANGORN_BELTS.bank);
  plantGroves(bank, 6050);
  for (let i = 0; i < INNER_LIVING * 4 && livingCount() < INNER_LIVING; i++) {
    const z = 95 + rand() * 1710;
    const x = forestEdge(z) + rand() ** 1.4 * (345 + 115 * noise2(5, z / 185));
    tryPlaceLivingTree(x, z);
  }

  // Continue past the first crest into the lower eastern valley. Two arms
  // skirt the exposed stone, rejoining in the old growth beyond the ridge.
  // Using separate groves keeps the high, bare centre and the pass to Rohan
  // clear, even when approaching from above.
  const saddle = belt(FANGORN_BELTS.saddle);
  const shelf = belt(FANGORN_BELTS.shelf);
  const oldGrowth = belt(FANGORN_BELTS.oldGrowth);
  plantGroves(saddle, INNER_LIVING + 1250);
  plantGroves(shelf, INNER_LIVING + 2350);
  plantGroves(oldGrowth, INNER_LIVING + 4200);

  const planted = [oakBuilder, beechBuilder, spruceBuilder];
  const living = grown ? buildGrownForest(grown, planted, atmosphere ?? { timeU, gustStrengthU, sunU, cShad })
    : buildRecipeForest(planted, { sheets, timeU, gustStrengthU, sunU, nightUniform, cShad, barkTex: activeBarkTex });
  group.add(living.root);
  group.userData.updateLod = living.update;
  // Whether a valley tree already stands within `r` metres, up to a grove's width.
  group.userData.wooded = (x, z, r) => {
    for (let dx = r > 14 ? -r + 8 : 0; dx < r; dx += 16) for (let dz = r > 14 ? -r + 8 : 0; dz < r; dz += 16)
      if (nearRoot(x + dx, z + dz, Math.min(r, 14))) return true;
    return false;
  };
  const detailed = new THREE.Group();
  detailed.name = 'FangornExploreLoggingFront';

  // -----------------------------------------------------------------
  // ARCHETYPE 4: DEVASTATED CLEAR-CUT WASTELAND (West/SW of River Isen)
  // + ACTIVE LOGGING/CHOPPING FRONT ALONG FANGORN'S WESTERN BORDER (x ~ riverX + 35..190m)!
  // Charred Dead Snags + Hacked Stumps + Splintered Felled Logs + Smoldering Ash Wisps
  // -----------------------------------------------------------------
  const charredMat = new THREE.MeshStandardNodeMaterial({ roughness: 0.94, metalness: 0.02 });
  const cBarkBase = activeBarkTex
    ? texture(activeBarkTex, vec2(positionWorld.x.add(positionWorld.z).mul(0.32), positionWorld.y.mul(0.32))).rgb
    : color(0x3a3228);
  const charGrad = smoothstep(float(0.6), float(3.8), positionLocal.y);
  const tussockVar = mx_noise_float(positionWorld.xz.mul(0.024).add(vec2(5.1, -8.3))).mul(0.5).add(0.5);
  // Warm NZ russet-olive tussock & moss clinging to low stump root-flares & felled logs so clear-cut plain fuses seamlessly (f_19.jpg!)
  const rootTussock = smoothstep(float(1.25), float(0.05), positionLocal.y).mul(smoothstep(float(0.18), float(0.78), normalWorld.y));
  const tussockCol = mix(color(0x464833), color(0x5c583f), tussockVar);
  // Pale weathered ochre heartwood on freshly axe-cut upward-facing stump tops & sun-bleached felled log crowns!
  const cutFace = smoothstep(float(0.72), float(0.94), normalWorld.y).mul(smoothstep(float(0.45), float(1.65), positionLocal.y));
  const weatheredTimber = mix(cBarkBase.mul(0.66), color(0x26231c), charGrad.mul(0.52));
  const withTussock = mix(weatheredTimber, tussockCol, rootTussock.mul(0.54));
  charredMat.colorNode = mix(withTussock, color(0x7c6a4d), cutFace.mul(0.62)).mul(cShad);

  // Seed the logging front independently of grove rejection counts.
  rand = makeRng(2042699118);
  // Helper to sample devastated clear-cut coordinates:
  //  - Hero Fangorn Logging Front right in view of Fangorn camera [760, 74, 960] -> [120, 26, 180] (x = 420..625, z = 480..960)
  //  - Southern & SW balcony-visible felled plain & outer ring-wall perimeter (z > 360, x in -750..+580)
  //  - Active logging border along the full East bank of the River Isen
  const sampleDevastationXZ = (westShare, frontShare, maxRad) => {
    const roll = rand();
    if (roll < frontShare * 0.62) {
      // Hero Fangorn Camera Logging Front: dense half-felled stumps, felled logs & slash right along x = 425..620, z = 480..950!
      const z = 480.0 + rand() * 470.0;
      const rx = riverCenterXAtZ(z);
      const x = Math.max(rx + 42.0, 425.0) + rand() * 195.0;
      return [x, z, Math.hypot(x, z)];
    }
    if (roll < frontShare) {
      // Extended Saruman logging front right along the East bank & Fangorn woodland border!
      const z = -160.0 + Math.pow(rand(), 0.92) * 1720.0;
      const x = riverCenterXAtZ(z) + 40.0 + Math.pow(rand(), 1.15) * 195.0;
      return [x, z, Math.hypot(x, z)];
    }
    if (roll < frontShare + westShare) {
      // Broad devastated South/SW balcony-visible clear-cut stump & slash plain (z > 360, x in -750..+580)!
      const a = -2.15 + rand() * 3.10;
      const rad = 595.0 + Math.pow(rand(), 0.88) * (maxRad - 595.0);
      const x = Math.sin(a) * rad;
      const z = Math.cos(a) * rad;
      return [x, z, rad];
    }
    // Outer ring-wall felled perimeter directly south/southwest (replaces old living PASS 0 rim trees!)
    const a = -1.65 + rand() * 2.65;
    const rad = 595.0 + Math.pow(rand(), 1.05) * 280.0;
    return [Math.sin(a) * rad, Math.cos(a) * rad, rad];
  };

  // 4a. Hacked Splintered Stumps (1,120 instances: balcony felled plain + dense Fangorn camera logging front!)
  const stumpGeo = buildHackedStumpGeo();
  const STUMP_CAP = 1120;
  const stumpInst = new THREE.InstancedMesh(stumpGeo, charredMat, STUMP_CAP);
  stumpInst.name = 'DevastatedHackedStumps';
  let stPlaced = 0;
  for (let i = 0; i < STUMP_CAP * 6 && stPlaced < STUMP_CAP; i++) {
    const [x, z, rad] = sampleDevastationXZ(0.46, 0.42, 1620.0);
    if (rad < 588.0 || rad > 1850.0) continue;
    if (z > 565 && Math.abs(x - roadX(z)) < 22) continue;
    // Keep even the widest downstream reach clear of felled wood.
    if (riverDistAt(x, z) < 58 || nearRoot(x, z, 3)) continue;
    const ty = groundYAt(x, z);
    if (ty > 102 || isInDamOrReservoir(x, z, ty)) continue;
    const slope = Math.hypot(groundYAt(x + 8, z) - groundYAt(x - 8, z), groundYAt(x, z + 8) - groundYAt(x, z - 8)) / 16.0;
    if (slope > 0.56) continue;

    const hSc = 0.62 + rand() * 1.15;
    const rSc = 0.78 + rand() * 0.84;
    eTmp.set((rand() - 0.5) * 0.16, rand() * Math.PI * 2, (rand() - 0.5) * 0.16);
    qTmp.setFromEuler(eTmp);
    vPos.set(x, ty - 0.36 - slope * 0.25, z);
    vSc.set(rSc, hSc, rSc);
    stumpInst.setMatrixAt(stPlaced++, mTmp.compose(vPos, qTmp, vSc));
  }
  stumpInst.count = stPlaced;

  // 4b. Splintered Felled Logs & Slash Piles (560 instances: balcony plain + dense logging front along Fangorn!)
  const logGeo = buildFelledLogGeo();
  const LOG_CAP = 560;
  const logInst = new THREE.InstancedMesh(logGeo, charredMat, LOG_CAP);
  logInst.name = 'DevastatedFelledLogs';
  let lgPlaced = 0;
  const smolderAnchors = [];
  for (let i = 0; i < LOG_CAP * 6 && lgPlaced < LOG_CAP; i++) {
    const [x, z, rad] = sampleDevastationXZ(0.42, 0.46, 1560.0);
    if (rad < 588.0 || rad > 1800.0) continue;
    if (z > 565 && Math.abs(x - roadX(z)) < 24) continue;
    if (riverDistAt(x, z) < 67 || nearRoot(x, z, 3)) continue;
    const ty = groundYAt(x, z);
    if (ty > 92 || isInDamOrReservoir(x, z, ty)) continue;
    const yaw = rand() * Math.PI * 2;
    // A positive Three.js yaw sends local +X towards -Z. Fit the trunk
    // along that axis at its scaled length to avoid cantilevered logs.
    const sc = 0.78 + rand() * 0.78;
    const half = 6.5 * sc;
    const dx = Math.cos(yaw) * half;
    const dz = -Math.sin(yaw) * half;
    if (nearRoot(x + dx, z + dz, 3) || nearRoot(x - dx, z - dz, 3)
      || nearRoot(x + dx * .5, z + dz * .5, 3) || nearRoot(x - dx * .5, z - dz * .5, 3)) continue;
    const tyF = groundYAt(x + dx, z + dz);
    const tyB = groundYAt(x - dx, z - dz);
    const pitch = Math.atan2(tyF - tyB, 2 * half);
    const mid = (tyF + tyB) * .5;
    if (Math.abs(pitch) > 0.44 || Math.abs(ty - mid) > .4) continue;
    eTmp.set(0, yaw, pitch, 'YXZ');
    qTmp.setFromEuler(eTmp);
    const seatY = Math.min(ty, mid) - 0.20;
    vPos.set(x, seatY, z);
    vSc.set(sc, sc * (0.88 + rand() * 0.35), sc * (0.88 + rand() * 0.35));
    logInst.setMatrixAt(lgPlaced++, mTmp.compose(vPos, qTmp, vSc));

    // Anchor 32 rising smoldering smoke wisps — prioritizing the Fangorn camera logging front (x=425..625, z=480..950)!
    const inHeroFront = x > 425 && x < 630 && z > 480 && z < 950;
    if (smolderAnchors.length < 32 && ((inHeroFront && lgPlaced % 6 === 0) || (rad < 1080 && lgPlaced % 14 === 0))) {
      smolderAnchors.push([x, Math.max(ty, seatY + 0.45), z]);
    }
  }
  logInst.count = lgPlaced;

  // 4c. Charred Dead Skeletal Snags (220 instances: haunting balcony clear-cut plain & Fangorn logging edge!)
  const snagGeo = buildCharredSnagGeo();
  const SNAG_CAP = 220;
  const snagInst = new THREE.InstancedMesh(snagGeo, charredMat, SNAG_CAP);
  snagInst.name = 'DevastatedCharredSnags';
  let snPlaced = 0;
  for (let i = 0; i < SNAG_CAP * 7 && snPlaced < SNAG_CAP; i++) {
    const [x, z, rad] = sampleDevastationXZ(0.46, 0.42, 1580.0);
    if (rad < 602.0 || rad > 1820.0) continue;
    if (z > 565 && Math.abs(x - roadX(z)) < 26) continue;
    if (riverDistAt(x, z) < 58 || nearRoot(x, z, 3)) continue;
    const ty = groundYAt(x, z);
    if (ty > 108 || isInDamOrReservoir(x, z, ty)) continue;
    const slope = Math.hypot(groundYAt(x + 8, z) - groundYAt(x - 8, z), groundYAt(x, z + 8) - groundYAt(x, z - 8)) / 16.0;
    if (slope > 0.54) continue;

    const sc = 0.78 + rand() * 0.72;
    eTmp.set((rand() - 0.5) * 0.16, rand() * Math.PI * 2, (rand() - 0.5) * 0.16);
    qTmp.setFromEuler(eTmp);
    vPos.set(x, ty - 0.38 - slope * 0.42, z);
    vSc.set(sc * (0.88 + rand() * 0.28), sc * (0.85 + rand() * 0.40), sc * (0.88 + rand() * 0.28));
    snagInst.setMatrixAt(snPlaced++, mTmp.compose(vPos, qTmp, vSc));
  }
  snagInst.count = snPlaced;

  detailed.add(stumpInst, logInst, snagInst);
  const distant = buildDistantLoggingFront(stumpInst, logInst, snagInst, cShad);
  distant.visible = false;
  group.add(detailed, distant);
  group.userData.setCinema = (enabled) => {
    distant.visible = enabled;
    detailed.visible = !enabled;
  };

  // -----------------------------------------------------------------
  // ATMOSPHERIC LAYER (1 combined SpriteNodeMaterial draw call):
  // - 32 rising ash/smoke wisps from smoldering devastation & Fangorn logging-front woodpiles
  // - 20 soft low-lying misty-teal Fangorn forest valley mist sheets (concentrated East/SE of River Isen!)
  // -----------------------------------------------------------------
  let wispMistCount = 0;
  if (activeMistTex) {
    const MIST_CAP = 20;
    const totalSprites = smolderAnchors.length + MIST_CAP;
    const pData = new Float32Array(totalSprites * 4); // (x, y, z, phase)
    const mData = new Float32Array(totalSprites * 4); // (scaleX, scaleY, riseOrDrift, isAshWisp 1|0)

    let spIdx = 0;
    // 1. Smoldering woodpile ash/smoke wisps (clearly visible rising from the Fangorn logging front!)
    for (const [ax, ay, az] of smolderAnchors) {
      pData[spIdx * 4 + 0] = ax;
      pData[spIdx * 4 + 1] = ay + 1.4;
      pData[spIdx * 4 + 2] = az;
      pData[spIdx * 4 + 3] = rand();

      const wSz = 13.0 + rand() * 11.0;
      mData[spIdx * 4 + 0] = wSz;
      mData[spIdx * 4 + 1] = wSz * 1.55;
      mData[spIdx * 4 + 2] = 24.0 + rand() * 18.0; // rising plume height
      mData[spIdx * 4 + 3] = 1.0; // ash wisp mode
      spIdx++;
    }

    // 2. Soft low-lying Fangorn forest valley mist sheets (75% anchored over East/SE Fangorn woodland!)
    let mistPlaced = 0;
    for (let i = 0; i < MIST_CAP * 16 && mistPlaced < MIST_CAP; i++) {
      let mx;
      let mz;
      if (mistPlaced < Math.floor(MIST_CAP * 0.75)) {
        mz = -180.0 + rand() * 1850.0;
        mx = riverCenterXAtZ(mz) + 80.0 + rand() * 1150.0;
      } else {
        const a = rand() * Math.PI * 2;
        const rad = 1040 + rand() * 940;
        mx = Math.sin(a) * rad;
        mz = Math.cos(a) * rad;
      }
      const ty = groundYAt(mx, mz);
      if (ty > 142 || isInDamOrReservoir(mx, mz, ty)) continue;
      pData[spIdx * 4 + 0] = mx;
      pData[spIdx * 4 + 1] = ty + 20.0 + rand() * 18.0;
      pData[spIdx * 4 + 2] = mz;
      pData[spIdx * 4 + 3] = rand();

      const sz = 230.0 + rand() * 165.0;
      mData[spIdx * 4 + 0] = sz * 1.85;
      mData[spIdx * 4 + 1] = sz * 0.42;
      mData[spIdx * 4 + 2] = 44.0; // gentle horizontal drift amplitude
      mData[spIdx * 4 + 3] = 0.0; // forest mist mode
      spIdx++;
      mistPlaced++;
    }

    const aP = instancedBufferAttribute(new THREE.InstancedBufferAttribute(pData.subarray(0, spIdx * 4), 4));
    const aM = instancedBufferAttribute(new THREE.InstancedBufferAttribute(mData.subarray(0, spIdx * 4), 4));
    const atmoMat = new THREE.SpriteNodeMaterial({ transparent: true, depthWrite: false, fog: true });

    const isWisp = aM.w;
    const age = fract(timeU.mul(0.085).add(aP.w));

    // Wisp rises & drifts diagonally downwind; forest mist hovers gently horizontally
    const wispPos = vec3(
      aP.x.add(age.mul(14.0 * WIND_WORLD_X)).add(sin(timeU.mul(0.6).add(aP.w.mul(17.0))).mul(2.4)),
      aP.y.add(age.mul(aM.z)),
      aP.z.add(age.mul(14.0 * WIND_WORLD_Z)),
    );
    const mistPos = vec3(
      aP.x.add(sin(timeU.mul(0.045).add(aP.w.mul(25.0))).mul(aM.z)),
      aP.y,
      aP.z,
    );
    atmoMat.positionNode = mix(mistPos, wispPos, isWisp);

    const wispScale = vec2(aM.x.mul(mix(float(0.65), float(2.15), age)), aM.y.mul(mix(float(0.65), float(2.25), age)));
    const mistScale = vec2(aM.x, aM.y);
    atmoMat.scaleNode = mix(mistScale, wispScale, isWisp);
    atmoMat.rotationNode = mix(aP.w.mul(0.4).sub(0.2), aP.w.mul(6.283).add(age.mul(0.65)), isWisp);

    const sTex = texture(activeMistTex, uv());
    const radSoft = smoothstep(float(0.47), float(0.06), length(uv().sub(0.5))).pow(1.45);
    const wispFade = smoothstep(float(0.0), float(0.20), age).mul(pow(float(1.0).sub(age), float(1.05))).mul(0.42);
    const away = smoothstep(float(40.0), float(180.0), length(vec3(aP.x, aP.y, aP.z).sub(cameraPosition)));
    const mistFade = float(0.24).mul(away);

    const wispCol = mix(color(0x667076), color(0x2d3338), nightUniform.mul(0.8));
    const mistCol = mix(color(0x9bb4bc), color(0x30455a), nightUniform.mul(0.85));
    const finalAtmoCol = mix(mistCol, wispCol, isWisp).mul(mix(float(0.84), float(1.0), cShad));
    atmoMat.colorNode = vec4(sTex.rgb.mul(finalAtmoCol), sTex.a.mul(radSoft).mul(mix(mistFade, wispFade, isWisp)));

    const atmoMesh = new THREE.Mesh(new THREE.PlaneGeometry(1, 1), atmoMat);
    atmoMesh.name = 'FangornMistAndAshWisps';
    atmoMesh.count = spIdx;
    atmoMesh.frustumCulled = false;
    atmoMesh.renderOrder = 2;
    group.add(atmoMesh);
    wispMistCount = spIdx;
  }

  let accumTime = 0;
  group.userData.update = (dt = 0, t = undefined) => {
    const curT = Number.isFinite(t) ? t : (accumTime += (dt || 0));
    if (ownsClock) timeU.value = curT;
    // Organic sweeping valley wind gusts (lull ~0.55 to brisk Fangorn gust ~1.12)
    gustStrengthU.value = 0.78 + 0.24 * Math.sin(curT * 0.27) + 0.12 * Math.cos(curT * 0.61);
  };

  group.userData.stats = {
    get archetypeDrawCalls() { return living.root.children.filter((mesh) => mesh.visible).length +
      (distant.visible ? distant.children.length : detailed.children.length); },
    get totalDrawCalls() { return this.archetypeDrawCalls + (wispMistCount ? 1 : 0); },
    livingTrees: livingCount(),
    drawnByRung: living.counts,
    oakCount: oakBuilder.count,
    spruceCount: spruceBuilder.count,
    beechCount: beechBuilder.count,
    stumpCount: stPlaced,
    logCount: lgPlaced,
    snagCount: snPlaced,
    totalBotanicalInstances: livingCount() + stPlaced + lgPlaced + snPlaced,
    smolderWisps: smolderAnchors.length,
    atmoSprites: wispMistCount,
  };

  return group;
}
