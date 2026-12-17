// "The Last March of the Ents" + "Release the River!" Dam Breach & Flood Engine
// Real-time Three.js WebGPU / TSL module for Isengard Muster Lab.
//
// Features:
//   1. Lazy-loaded 6 rigged Ent GLB species (Treebeard, Oak, Pine, Birch, Willow, Chestnut)
//      instantiated via SkeletonUtils.clone into 61 unique Ents (Treebeard + 60 diverse Ents)
//      with pooled bark/moss hue variants, strict getTerrainHeight(x, z) ground lock, and
//      species-distinct sculpted procedural fallback silhouettes before/if GLBs load.
//   2. Three seamless cinematic modes:
//      - 'march': The Last March of the Ents emerging in a massive wedge out of misty Fangorn
//                 Forest (z = 700..1080m) led by Treebeard, with footfall ground dust puffs.
//      - 'siege': 18 Heavy Siege Ents (Oak/Chestnut) hurling spinning granite boulders
//                 at the Ring Wall with dust & ember impact bursts, plus
//                 10 Dam-Breacher Ents atop & along the NE Great Dam (+690, 48, -610, yaw=-0.72)
//                 smashing masonry & ripping stone rubble and timber splinters loose.
//      - 'flood': "Release the River!" — 3D TSL churning whitewater cataract bursting from
//                 the breached Great Dam down the NW gorge along riverCurve into a rising
//                 reflective flood basin across Isengard (y = 0.0 -> 2.4m), massive rising
//                 steam plumes quenching all 9 underground furnace caverns, tumbling broken
//                 masonry, and Treebeard commanding from the high dam overlook!
//   3. Zero per-frame heap allocations in update(dt) and 6 total VFX draw calls.

import { THREE, GLTFLoader, clone as skeletonClone } from '../vendor/crossing-cf7c979f.mjs';
import { MeshoptDecoder } from '../vendor/crossing-loaders-d410a21c.mjs';
import { crossingAssetUrl } from './crossingAssets.mjs';
import { CAVERN_PITS, isPointClearOfCaverns } from './isengardCaverns.mjs';

const {
  uniform, float, vec2, vec3, vec4, color, mix, max, min, clamp, smoothstep,
  sin, cos, abs, length, dot, pow, fract, normalize, mx_noise_float,
  positionLocal, positionWorld, normalWorld, cameraPosition, uv, texture,
  instancedBufferAttribute,
} = THREE.TSL;

// =====================================================================
// CANONICAL ISENGARD LANDMARKS & GREAT DAM COORDINATE FRAME
// (Exact 1:1 match with public/crossing/muster.mjs!)
// =====================================================================
import { gateAngle, gatePhase, metresPerPhase, steamPhaseAt, wallRadius as RING_WALL_R } from './musterFlood.mjs';
const ORTHANC_CLEAR_R = 21.5;

const DAM_POS_X = 690.0;
const DAM_POS_Y = 48.0;
const DAM_POS_Z = -610.0;
const DAM_YAW = -0.72;
const DAM_COS = Math.cos(DAM_YAW);
const DAM_SIN = Math.sin(DAM_YAW);

// Canonical Last March of the Ents axis: emerging NW out of East Fangorn Forest across the
// active logging front toward the River Isen, Ring Wall, and Tower of Orthanc!
const MARCH_ORIGIN_X = 575.0;
const MARCH_ORIGIN_Z = 815.0;
const MARCH_DIR_X = -0.588;
const MARCH_DIR_Z = -0.809;
const MARCH_RIGHT_X = 0.809;
const MARCH_RIGHT_Z = -0.588;
const MARCH_BASE_YAW = Math.atan2(MARCH_DIR_X, MARCH_DIR_Z);

// Fallback River Isen spline matching muster.mjs RIVER_ISEN_CURVE (NE Dam -> East flank -> South)
function buildDefaultRiverCurve() {
  return new THREE.CatmullRomCurve3([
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
}

/** Transform Great Dam local coordinates (lx, ly, lz) into world space (no allocation). */
function damLocalToWorld(lx, ly, lz, out) {
  out.x = DAM_POS_X + lx * DAM_COS + lz * DAM_SIN;
  out.y = DAM_POS_Y + ly;
  out.z = DAM_POS_Z - lx * DAM_SIN + lz * DAM_COS;
  return out;
}

// =====================================================================
// 3 DEDICATED CINEMATIC CAMERA PRESETS
// =====================================================================
export const ENTS_CAMERA_PRESETS = {
  EntsMarch: {
    pos: [561, 11.65, 794],
    look: [576, 11.5, 817],
    fov: 40,
    speed: 26,
  },
  EntsSiege: {
    pos: [65, 6.5, 619],
    look: [43, 7.5, 585],
    fov: 40,
    speed: 32,
  },
  DamBreach: {
    pos: [583, 112, -475],
    look: [681, 86, -599],
    fov: 42,
    speed: 38,
  },
};

// =====================================================================
// ENT SPECIES CONTRACT (6 RIGGED GLBS + PROCEDURAL FALLBACK PROFILES)
// =====================================================================
const ENT_SPECIES = [
  {
    key: 'treebeard',
    relPath: 'models/ent_treebeard.glb',
    height: 4.8,
    barkHex: 0x3b2f23,
    leafHex: 0x2a4021,
    crownStyle: 'oak',
    girth: 1.18,
  },
  {
    key: 'oak',
    relPath: 'models/ent_oak.glb',
    height: 5.2,
    barkHex: 0x3f3326,
    leafHex: 0x263c1e,
    crownStyle: 'oak',
    girth: 1.24,
  },
  {
    key: 'pine',
    relPath: 'models/ent_pine.glb',
    height: 6.4,
    barkHex: 0x362820,
    leafHex: 0x1a301d,
    crownStyle: 'pine',
    girth: 0.92,
  },
  {
    key: 'birch',
    relPath: 'models/ent_birch.glb',
    height: 4.9,
    barkHex: 0x9b968a,
    leafHex: 0x455b2a,
    crownStyle: 'birch',
    girth: 0.80,
  },
  {
    key: 'willow',
    relPath: 'models/ent_willow.glb',
    height: 4.5,
    barkHex: 0x383428,
    leafHex: 0x394f28,
    crownStyle: 'willow',
    girth: 1.05,
  },
  {
    key: 'chestnut',
    relPath: 'models/ent_chestnut.glb',
    height: 5.5,
    barkHex: 0x453124,
    leafHex: 0x364720,
    crownStyle: 'chestnut',
    girth: 1.28,
  },
];

const SPECIES_BY_KEY = Object.fromEntries(ENT_SPECIES.map((s) => [s.key, s]));
const CLIP_NAMES = ['idle', 'walk', 'throw_boulder', 'smash_dam'];

// =====================================================================
// DETERMINISTIC PRNG, NOISE & GEOMETRY MERGER
// =====================================================================
function makeRng(seed) {
  let s = seed | 0;
  return () => {
    s = (s * 16807) % 2147483647;
    if (s <= 0) s += 2147483646;
    return s / 2147483647;
  };
}

function clamp01(v) { return v < 0 ? 0 : v > 1 ? 1 : v; }
function smooth01(v) { const c = clamp01(v); return c * c * (3 - 2 * c); }
function lerp(a, b, t) { return a + (b - a) * t; }

function hash3(x, y, z) {
  const n = Math.sin(x * 127.1 + y * 311.7 + z * 74.7) * 43758.5453123;
  return n - Math.floor(n);
}

function noise3(x, y, z) {
  const ix = Math.floor(x), iy = Math.floor(y), iz = Math.floor(z);
  const fx = x - ix, fy = y - iy, fz = z - iz;
  const ux = fx * fx * (3 - 2 * fx);
  const uy = fy * fy * (3 - 2 * fy);
  const uz = fz * fz * (3 - 2 * fz);
  const a = lerp(lerp(hash3(ix, iy, iz), hash3(ix + 1, iy, iz), ux), lerp(hash3(ix, iy + 1, iz), hash3(ix + 1, iy + 1, iz), ux), uy);
  const b = lerp(lerp(hash3(ix, iy, iz + 1), hash3(ix + 1, iy, iz + 1), ux), lerp(hash3(ix, iy + 1, iz + 1), hash3(ix + 1, iy + 1, iz + 1), ux), uy);
  return lerp(a, b, uz) * 2 - 1;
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

// =====================================================================
// GRACEFUL PROCEDURAL ENT FALLBACK SILHOUETTES (6 DISTINCT SPECIES)
// Used immediately on setActive(true) until each rigged GLB finishes loading!
// =====================================================================
function buildSpeciesFallbackAssets(nightU) {
  const assets = {};
  const sharedDisposables = [];

  for (const sp of ENT_SPECIES) {
    const H = sp.height;
    const G = sp.girth;
    const barkParts = [];
    const leafParts = [];

    // Gnarled torso trunk (starts above root legs so legs swing cleanly)
    const torsoH = H * 0.44;
    const torso = new THREE.CylinderGeometry(0.32 * G, 0.42 * G, torsoH, 8, 3);
    const tp = torso.attributes.position;
    for (let i = 0; i < tp.count; i++) {
      const vx = tp.getX(i), vy = tp.getY(i), vz = tp.getZ(i);
      const twist = 1.0 + 0.16 * noise3(vx * 3.1, vy * 1.4, vz * 3.1);
      tp.setXYZ(i, vx * twist, vy + H * 0.48, vz * twist);
    }
    torso.computeVertexNormals();
    barkParts.push(torso);

    // Broad muscular bark shoulders + hunched neck/head crown
    const shoulders = new THREE.CylinderGeometry(0.46 * G, 0.34 * G, H * 0.16, 8, 1);
    shoulders.scale(1.35, 1.0, 0.85);
    shoulders.translate(0, H * 0.72, 0.05);
    barkParts.push(shoulders);

    const head = new THREE.CylinderGeometry(0.24 * G, 0.30 * G, H * 0.18, 7, 1);
    head.translate(0, H * 0.84, 0.14);
    barkParts.push(head);

    // Long hanging mossy beard for Treebeard & elder Oaks
    if (sp.key === 'treebeard' || sp.key === 'oak') {
      const beard = new THREE.ConeGeometry(0.26 * G, H * 0.28, 6);
      beard.rotateX(Math.PI);
      beard.translate(0, H * 0.65, 0.38 * G);
      barkParts.push(beard);
    }

    // 4 gnarled crown antlers / upper boughs jutting from head & shoulders
    for (let b = 0; b < 4; b++) {
      const ang = (b / 4) * Math.PI * 2 + 0.35;
      const bLen = H * (sp.crownStyle === 'pine' ? 0.24 : 0.32);
      const bough = new THREE.CylinderGeometry(0.05 * G, 0.12 * G, bLen, 5, 1);
      bough.rotateZ(Math.cos(ang) * 0.55);
      bough.rotateX(Math.sin(ang) * 0.50);
      bough.translate(Math.cos(ang) * 0.36 * G, H * 0.88 + bLen * 0.32, Math.sin(ang) * 0.30 * G);
      barkParts.push(bough);
    }

    // Species-specific foliage crown lobes
    if (sp.crownStyle === 'pine') {
      for (let tier = 0; tier < 3; tier++) {
        const cone = new THREE.ConeGeometry((0.78 - tier * 0.18) * G, H * 0.22, 7);
        cone.translate(0, H * (0.82 + tier * 0.14), -0.05);
        leafParts.push(cone);
      }
    } else if (sp.crownStyle === 'willow') {
      for (let w = 0; w < 5; w++) {
        const a = (w / 5) * Math.PI * 2;
        const drape = new THREE.CylinderGeometry(0.32 * G, 0.46 * G, H * 0.34, 6, 1);
        drape.translate(Math.cos(a) * 0.45 * G, H * 0.82, Math.sin(a) * 0.42 * G);
        leafParts.push(drape);
      }
    } else {
      const lobeCount = sp.crownStyle === 'chestnut' ? 5 : 4;
      for (let l = 0; l < lobeCount; l++) {
        const a = (l / lobeCount) * Math.PI * 2 + 0.4;
        const rL = (sp.crownStyle === 'birch' ? 0.42 : 0.62) * G;
        const lobe = new THREE.IcosahedronGeometry(rL, 1);
        lobe.scale(1.15, 0.78, 1.05);
        lobe.translate(Math.cos(a) * 0.44 * G, H * 0.94 + (l % 2) * 0.22, Math.sin(a) * 0.40 * G);
        leafParts.push(lobe);
      }
    }

    // Articulated leg geometry (pivots at hip y = H * 0.34, reaches exact y = 0!)
    const legH = H * 0.34;
    const legGeo = new THREE.CylinderGeometry(0.16 * G, 0.25 * G, legH, 6, 1);
    legGeo.translate(0, -legH * 0.5, 0);

    // Articulated branch-arm geometry (pivots at shoulder y = H * 0.72)
    const armLen = H * 0.44;
    const armGeo = new THREE.CylinderGeometry(0.14 * G, 0.08 * G, armLen, 6, 1);
    armGeo.translate(0, -armLen * 0.5, 0);

    const bodyGeo = mergeGeos(barkParts);
    const leafGeo = mergeGeos(leafParts);

    // Shared bark & leaf TSL materials (with nightU support)
    const barkMat = new THREE.MeshStandardNodeMaterial({ roughness: 0.94, metalness: 0.02 });
    const barkNoise = mx_noise_float(positionLocal.mul(2.4)).mul(0.22).add(0.88);
    const mossUp = smoothstep(float(0.35), float(0.88), normalWorld.y);
    const nightMul = mix(float(1.0), float(0.38), nightU);
    barkMat.colorNode = mix(color(sp.barkHex).mul(barkNoise), color(sp.leafHex).mul(0.85), mossUp.mul(0.35)).mul(nightMul);

    const leafMat = new THREE.MeshStandardNodeMaterial({ roughness: 0.90, metalness: 0.0 });
    const leafNoise = mx_noise_float(positionWorld.mul(0.45)).mul(0.25).add(0.85);
    leafMat.colorNode = color(sp.leafHex).mul(leafNoise).mul(nightMul);

    // Subtle warm ancient amber eye glints (classic Treebeard & Ent glow!)
    const eyeGeo = new THREE.BoxGeometry(0.26 * G, 0.08, 0.08);
    eyeGeo.translate(0, H * 0.84, 0.34 * G);
    const eyeMat = new THREE.MeshBasicNodeMaterial();
    eyeMat.colorNode = color(0xd8a84a).mul(mix(float(0.85), float(1.45), nightU));

    sharedDisposables.push(bodyGeo, leafGeo, legGeo, armGeo, eyeGeo, barkMat, leafMat, eyeMat);
    assets[sp.key] = { bodyGeo, leafGeo, legGeo, armGeo, eyeGeo, barkMat, leafMat, eyeMat, height: H, girth: G };
  }

  return { assets, sharedDisposables };
}

/** Construct a single articulated fallback Ent rig (zero allocations during update). */
function createFallbackEntRig(spAsset) {
  const root = new THREE.Group();
  const H = spAsset.height;
  const G = spAsset.girth;

  const torsoPivot = new THREE.Group();
  const bodyMesh = new THREE.Mesh(spAsset.bodyGeo, spAsset.barkMat);
  const leafMesh = new THREE.Mesh(spAsset.leafGeo, spAsset.leafMat);
  const eyeMesh = new THREE.Mesh(spAsset.eyeGeo, spAsset.eyeMat);
  torsoPivot.add(bodyMesh, leafMesh, eyeMesh);

  const armL = new THREE.Mesh(spAsset.armGeo, spAsset.barkMat);
  armL.position.set(-0.56 * G, H * 0.72, 0.06);
  const armR = new THREE.Mesh(spAsset.armGeo, spAsset.barkMat);
  armR.position.set(0.56 * G, H * 0.72, 0.06);
  torsoPivot.add(armL, armR);

  const legL = new THREE.Mesh(spAsset.legGeo, spAsset.barkMat);
  legL.position.set(-0.24 * G, H * 0.34, 0);
  const legR = new THREE.Mesh(spAsset.legGeo, spAsset.barkMat);
  legR.position.set(0.24 * G, H * 0.34, 0);

  // The shared torso geometry is authored in ground space. Lean about the hips.
  torsoPivot.position.y = legL.position.y;
  for (const child of torsoPivot.children) child.position.y -= torsoPivot.position.y;
  root.add(torsoPivot, legL, legR);
  return { root, torsoPivot, armL, armR, legL, legR };
}

// =====================================================================
// 1. INSTANCED FOOTFALL GROUND DUST & BOULDER IMPACT EMBER PUFFS (1 DC)
// =====================================================================
function buildDustAndImpactPuffs(clockU, nightU, smokeTex) {
  const MAX_PUFFS = 112;
  const posBirth = new Float32Array(MAX_PUFFS * 4); // x, y, z, birthT
  const velMeta = new Float32Array(MAX_PUFFS * 4);  // vx, vy, vz, packed(scale + type*100)
  for (let i = 0; i < MAX_PUFFS; i++) {
    posBirth[i * 4 + 3] = -9999.0; // inactive until spawned
    velMeta[i * 4 + 3] = 4.0;
  }

  const posAttr = new THREE.InstancedBufferAttribute(posBirth, 4);
  const metaAttr = new THREE.InstancedBufferAttribute(velMeta, 4);
  const aPosBirth = instancedBufferAttribute(posAttr);
  const aVelMeta = instancedBufferAttribute(metaAttr);

  const mat = new THREE.SpriteNodeMaterial({
    transparent: true,
    depthWrite: false,
    fog: true,
  });

  // Unpack type (0 = footfall mud dust, 1 = boulder impact stone dust + fiery ember flash)
  const rawMeta = aVelMeta.w;
  const isImpact = smoothstep(float(50.0), float(60.0), rawMeta);
  const baseScale = rawMeta.sub(isImpact.mul(100.0)).max(1.0);
  const lifetime = mix(float(2.4), float(3.4), isImpact);

  const age = clockU.sub(aPosBirth.w);
  const u = clamp(age.div(lifetime), float(0.0), float(1.0));
  const alive = smoothstep(float(0.0), float(0.04), age).mul(smoothstep(float(1.0), float(0.75), u));

  // Soft decelerating ballistic puff drift
  const dragT = float(1.0).sub(pow(float(1.0).sub(u), float(2.2)));
  const px = aPosBirth.x.add(aVelMeta.x.mul(dragT));
  const py = aPosBirth.y.add(aVelMeta.y.mul(dragT)).add(u.mul(mix(float(2.2), float(7.5), isImpact)));
  const pz = aPosBirth.z.add(aVelMeta.z.mul(dragT));
  mat.positionNode = vec3(px, py, pz);

  const grow = mix(baseScale.mul(0.55), baseScale.mul(2.45), pow(u, float(0.65))).mul(alive);
  mat.scaleNode = vec2(grow, grow.mul(0.82));
  mat.rotationNode = aPosBirth.w.mul(1.7).add(u.mul(1.2));

  const pUv = uv();
  const radSoft = smoothstep(float(0.50), float(0.08), length(pUv.sub(0.5))).pow(1.45);
  const texMask = smokeTex ? texture(smokeTex, pUv) : vec4(1.0, 1.0, 1.0, radSoft);

  const nightMul = mix(float(1.0), float(0.36), nightU);
  const dustCol = mix(color(0x5d5245), color(0x887f73), isImpact).mul(nightMul);
  // Brief incandescent ember flash at the center of boulder impacts!
  const emberFlash = isImpact.mul(smoothstep(float(0.38), float(0.0), u)).mul(smoothstep(float(0.42), float(0.0), length(pUv.sub(0.5))));
  const finalCol = dustCol.mul(texMask.rgb).add(color(0xff842a).mul(emberFlash).mul(2.2));
  const alpha = texMask.a.mul(radSoft).mul(alive).mul(mix(float(0.42), float(0.68), isImpact));

  mat.colorNode = vec4(finalCol, alpha);

  const geo = new THREE.PlaneGeometry(1, 1);
  const mesh = new THREE.Mesh(geo, mat);
  mesh.count = MAX_PUFFS;
  mesh.frustumCulled = false;
  mesh.renderOrder = 4;

  let cursor = 0;
  function emit(x, y, z, vx, vy, vz, scale, isImpactType, nowT) {
    const i4 = cursor * 4;
    posBirth[i4 + 0] = x;
    posBirth[i4 + 1] = y;
    posBirth[i4 + 2] = z;
    posBirth[i4 + 3] = nowT;
    velMeta[i4 + 0] = vx;
    velMeta[i4 + 1] = vy;
    velMeta[i4 + 2] = vz;
    velMeta[i4 + 3] = scale + (isImpactType ? 100.0 : 0.0);
    posAttr.needsUpdate = true;
    metaAttr.needsUpdate = true;
    cursor = (cursor + 1) % MAX_PUFFS;
  }

  function clear() {
    for (let i = 0; i < MAX_PUFFS; i++) posBirth[i * 4 + 3] = -9999.0;
    posAttr.needsUpdate = true;
  }

  return { mesh, geo, mat, emit, clear };
}

// =====================================================================
// 2. SPINNING JAGGED GRANITE SIEGE BOULDERS (1 DC)
// =====================================================================
// Both supplied throw clips drive the hand forward at frame 30 of 73.
const THROW_RELEASE = 30 / 73;

function buildBoulderSystem(nightU, sunDirU, count) {
  const geo = new THREE.IcosahedronGeometry(1.0, 2);
  const gp = geo.attributes.position;
  for (let i = 0; i < gp.count; i++) {
    const vx = gp.getX(i), vy = gp.getY(i), vz = gp.getZ(i);
    // Sharp fractured quarry-granite faceting
    const n1 = Math.abs(noise3(vx * 2.1 + 1.7, vy * 2.1 - 0.8, vz * 2.1 + 3.4));
    const n2 = noise3(vx * 4.5, vy * 4.5, vz * 4.5);
    const r = 0.72 + (1.0 - n1) * 0.42 + n2 * 0.08;
    gp.setXYZ(i, vx * r * 1.12, vy * r * 0.92, vz * r * 1.04);
  }
  geo.computeVertexNormals();

  const mat = new THREE.MeshStandardNodeMaterial({ roughness: 0.91, metalness: 0.05 });
  const gran = mx_noise_float(positionLocal.mul(3.8)).mul(0.5).add(0.5);
  const moss = smoothstep(float(0.52), float(0.92), normalWorld.y).mul(0.28);
  const sunRim = max(float(0.0), dot(normalWorld, sunDirU)).mul(0.25);
  const nightMul = mix(float(1.0), float(0.38), nightU);
  const rockCol = mix(color(0x2e3136), color(0x54595e), gran);
  mat.colorNode = mix(rockCol, color(0x3a482d), moss).add(vec3(sunRim)).mul(nightMul);

  const mesh = new THREE.InstancedMesh(geo, mat, count);
  mesh.frustumCulled = false;
  mesh.castShadow = false;
  mesh.receiveShadow = true;

  mesh.count = 0;
  mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
  return { mesh, geo, mat };
}

// =====================================================================
// 3. FLYING BROKEN MASONRY & TIMBER SPLINTERS (1 DC, 120 CHUNKS)
// =====================================================================
function buildDamDebrisSystem(nightU) {
  const COUNT = 120;
  const gravity = 19.6;
  const burstDuration = 2.6;
  const geo = new THREE.BoxGeometry(1.0, 0.72, 0.85);
  const gp = geo.attributes.position;
  for (let i = 0; i < gp.count; i++) {
    const vx = gp.getX(i), vy = gp.getY(i), vz = gp.getZ(i);
    const j = 0.82 + 0.34 * hash3(vx * 5.1, vy * 3.7, vz * 4.3);
    gp.setXYZ(i, vx * j, vy * j, vz * j);
  }
  geo.computeVertexNormals();

  const mat = new THREE.MeshStandardNodeMaterial({ roughness: 0.88, metalness: 0.06 });
  const speck = mx_noise_float(positionWorld.mul(0.42)).mul(0.5).add(0.5);
  const nightMul = mix(float(1.0), float(0.38), nightU);
  // Mix weathered dam masonry grey and dark timber splinters across instances
  mat.colorNode = mix(color(0x28231d), color(0x5c6066), speck).mul(nightMul);

  const mesh = new THREE.InstancedMesh(geo, mat, COUNT);
  mesh.frustumCulled = false;
  mesh.count = 0;

  // Keep launch transforms immutable. setMode staggers age within each launch window.
  const rng = makeRng(90421);
  const px = new Float32Array(COUNT);
  const py = new Float32Array(COUNT);
  const pz = new Float32Array(COUNT);
  const vx = new Float32Array(COUNT);
  const vy = new Float32Array(COUNT);
  const vz = new Float32Array(COUNT);
  const rx = new Float32Array(COUNT);
  const ry = new Float32Array(COUNT);
  const rz = new Float32Array(COUNT);
  const avx = new Float32Array(COUNT);
  const avy = new Float32Array(COUNT);
  const sx = new Float32Array(COUNT);
  const sy = new Float32Array(COUNT);
  const sz = new Float32Array(COUNT);
  const age = new Float32Array(COUNT);
  const life = new Float32Array(COUNT);
  const flight = new Float32Array(COUNT);

  const tmpW = new THREE.Vector3();
  function respawnChunk(i, floodMode) {
    if (i === 0) mesh.count = 0;
    const isTimber = (i % 3 === 0);
    // Match the bowed downstream face and its three catwalks in isengardLandscape.
    const lx = (rng() * 2 - 1) * (floodMode ? 19 : 44);
    const archZ = -10.5 + 16 * (lx / 94) ** 2;
    const tier = floodMode ? 2 : Math.floor(rng() * 3);
    const ly = (tier === 2 ? 55.2 : tier === 1 ? 37.5 : 19.5) + (isTimber ? 0.5 : rng() * 10);
    const lz = archZ + (tier === 2 ? 10.6 : tier === 1 ? 16.5 : 21.5) - (isTimber ? 0 : 3);
    damLocalToWorld(lx, ly, lz, tmpW);
    px[i] = tmpW.x;
    py[i] = tmpW.y;
    pz[i] = tmpW.z;

    // Solve the descending intersection with the plunge pool (local y = 6.45).
    // Keep the landing inside its banks, including the outer siege stations.
    vy[i] = floodMode ? 4 + rng() * 11 : 3 + rng() * 8;
    flight[i] = (vy[i] + Math.sqrt(vy[i] ** 2 + 2 * gravity * (ly - 6.45))) / gravity;
    const landingZ = floodMode ? 48 + rng() * 20 : 22 + rng() * 25;
    const landingX = Math.max(-46, Math.min(46, lx + (rng() * 2 - 1) * (floodMode ? 20 : 12)));
    const fwdSpeed = (landingZ - lz) / flight[i];
    const latSpeed = (landingX - lx) / flight[i];
    vx[i] = DAM_SIN * fwdSpeed + DAM_COS * latSpeed;
    vz[i] = DAM_COS * fwdSpeed - DAM_SIN * latSpeed;

    rx[i] = rng() * Math.PI * 2;
    ry[i] = rng() * Math.PI * 2;
    rz[i] = rng() * Math.PI * 2;
    avx[i] = (rng() * 2 - 1) * 5.2;
    avy[i] = (rng() * 2 - 1) * 4.8;

    if (isTimber) {
      sx[i] = 0.55 + rng() * 0.45;
      sy[i] = 0.45 + rng() * 0.35;
      sz[i] = 2.8 + rng() * 3.4; // snapped timber beam splinters!
    } else {
      const sc = 1.1 + rng() * 2.1; // cyclopean broken masonry blocks!
      sx[i] = sc * (0.85 + rng() * 0.45);
      sy[i] = sc * (0.70 + rng() * 0.40);
      sz[i] = sc * (0.85 + rng() * 0.45);
    }
    age[i] = 0.0;
    // Most of the breach breaks away immediately, with a sparse trailing fall.
    life[i] = floodMode ? lerp(0.55, burstDuration, (i / COUNT) ** 2) : 4.8 + rng() * 2.4;
  }

  for (let i = 0; i < COUNT; i++) {
    respawnChunk(i, false);
    age[i] = rng() * life[i]; // stagger initial phases
  }

  return {
    mesh, geo, mat, count: COUNT, flight, gravity, burstDuration,
    px, py, pz, vx, vy, vz, rx, ry, rz, avx, avy, sx, sy, sz, age, life,
    respawnChunk,
  };
}

// =====================================================================
// 4. "RELEASE THE RIVER!" 3D TSL FLOODWATER TORRENT & COURTYARD BASIN
//    (2 Draw Calls: Gorge/Breach Cataract + Rising Courtyard Flood Basin)
// =====================================================================
function buildFloodWaterSystem(clockU, sunDirU, nightU, riverCurve, getTerrainHeight) {
  const floodProgressU = uniform(0.0); // 0..1 wave surge progress from Great Dam down into Isengard
  const floodLevelU = uniform(-0.4);   // -0.4..+2.45m rising reflective courtyard flood level

  // The flood phase starts at 0.12 at the lip. Both branches share the plunge
  // pool, and the courtyard wave starts only as the flow exits the water arch.
  const forkPhase = 0.185;
  const atGate = (radius, y) => new THREE.Vector3(Math.sin(gateAngle) * radius, y, Math.cos(gateAngle) * radius);
  const outlet = atGate(RING_WALL_R - 10, 2.0);
  const damPoint = (y, z) => damLocalToWorld(0, y, z, new THREE.Vector3());
  const fork = damPoint(6, 68);
  const flowData = [];

  // Each control binds position, half-width and arrival phase together. Carry
  // distance separately so foam travels in metres even as the channel narrows.
  function buildTorrentRibbon(controls, steps, segsW, river = false) {
    const curve = new THREE.CatmullRomCurve3(controls.map(([p]) => p));
    const segsL = (controls.length - 1) * steps;
    const vCount = (segsL + 1) * (segsW + 1);
    const pos = new Float32Array(vCount * 3);
    const uvs = new Float32Array(vCount * 2);
    const idx = new Uint16Array(segsL * segsW * 6);
    const pt = new THREE.Vector3();
    const tan = new THREE.Vector3();
    const prev = new THREE.Vector3();
    let distance = 0;

    for (let i = 0; i <= segsL; i++) {
      const f = i / segsL;
      curve.getPoint(f, pt);
      curve.getTangent(f, tan);
      if (i) distance += pt.distanceTo(prev);
      prev.copy(pt);
      const invLen = 1 / Math.max(1e-5, Math.hypot(tan.x, tan.z));
      const rx = -tan.z * invLen;
      const rz = tan.x * invLen;
      const k = Math.min(controls.length - 2, Math.floor(i / steps));
      const t = i / steps - k;
      const halfW = lerp(controls[k][1], controls[k + 1][1], t);
      const phase = lerp(controls[k][2], controls[k + 1][2], t);
      // Clear the centre of the carved gorge but let the banks cut the sheet.
      // Keep the plunge, low arch and riverbed on their authored water levels.
      const gorge = !river && phase > forkPhase && phase < gatePhase;
      const waterY = gorge ? Math.max(pt.y, getTerrainHeight(pt.x, pt.z) + 1.6) : pt.y;
      const bankBlend = gorge ? smooth01((phase - forkPhase) / 0.04) * smooth01((gatePhase - phase) / 0.04) : 0;
      const energy = 0.16 + 0.84 * smooth01((halfW - 5) / 21);
      const fade = river
        ? smooth01(distance / 26) * smooth01((1 - f) / 0.08)
        : smooth01(distance / 12) * smooth01((1 - f) / 0.12);

      for (let j = 0; j <= segsW; j++) {
        const s = j / segsW;
        const lat = (s * 2 - 1) * halfW;
        const vi = i * (segsW + 1) + j;
        const x = pt.x + rx * lat;
        const z = pt.z + rz * lat;
        const tuck = bankBlend * smooth01((Math.abs(s - 0.5) - 0.27) / 0.23);
        const bankY = tuck > 0 ? Math.min(waterY, getTerrainHeight(x, z)) : waterY;
        pos[vi * 3] = x;
        pos[vi * 3 + 1] = lerp(waterY, bankY, tuck) + Math.sin(s * Math.PI) * energy * 1.6;
        pos[vi * 3 + 2] = z;
        uvs[vi * 2] = s;
        uvs[vi * 2 + 1] = phase;
        flowData.push(distance, energy, fade);
      }
    }

    let k = 0;
    for (let i = 0; i < segsL; i++) {
      for (let j = 0; j < segsW; j++) {
        const a = i * (segsW + 1) + j;
        const b = a + 1;
        const c = a + (segsW + 1);
        const d = c + 1;
        idx[k++] = a; idx[k++] = b; idx[k++] = c;
        idx[k++] = b; idx[k++] = d; idx[k++] = c;
      }
    }

    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.BufferAttribute(pos, 3));
    g.setAttribute('uv', new THREE.BufferAttribute(uvs, 2));
    g.setIndex(new THREE.BufferAttribute(idx, 1));
    g.computeVertexNormals();
    return g;
  }

  // Feed the 13.4 m central sluice, flare past its projecting sill and follow
  // the low ground around the outside of the wall to its 150° water arch.
  const mainBreachGeo = buildTorrentRibbon([
    [damPoint(56, -19), 6.4, 0.09],
    [damPoint(58, 1.5), 6.6, 0.12],
    [damPoint(47, 22), 15, 0.136],
    [damPoint(10, 46), 28, 0.165],
    [fork, 35, forkPhase],
    [damPoint(1, 105), 36, 0.21],
    [new THREE.Vector3(612, 46, -462), 34, 0.245],
    [new THREE.Vector3(565, 40, -387), 32, 0.28],
    [new THREE.Vector3(516, 22, -385), 30, 0.30],
    [new THREE.Vector3(458, 10, -426), 28, 0.33],
    [new THREE.Vector3(400, 5, -462), 23, 0.365],
    [new THREE.Vector3(346, 3.5, -504), 17, 0.4],
    [new THREE.Vector3(311, 2.8, -521), 11, 0.425],
    [atGate(RING_WALL_R + 14, 2.3), 5.3, 0.442],
    [atGate(RING_WALL_R, 2.1), 5.2, 0.452],
    [outlet, 5.3, gatePhase],
    [atGate(525, 1.5), 23, 0.48],
    [atGate(415, 0.6), 78, 0.53],
  ], 8, 16);

  // Match the existing river's descent from the plunge pool to the valley.
  const riverControls = [[fork, 23, forkPhase], [damPoint(3, 90), 32, 0.196]];
  const riverLength = riverCurve.getLength();
  for (let i = 0; i <= 48; i++) {
    const f = i / 48;
    const u = f * 0.56;
    const pt = riverCurve.getPointAt(u);
    const dist = 116 + u * riverLength;
    pt.y = lerp(54, -0.35, smooth01((dist - 16) / 324)) + 1.4;
    riverControls.push([pt, lerp(36, 50, f), lerp(0.216, 1.0, f)]);
  }
  const riverSurgeGeo = buildTorrentRibbon(riverControls, 3, 12, true);
  const torrentGeo = mergeGeos([mainBreachGeo, riverSurgeGeo]);
  torrentGeo.setAttribute('aFloodFlow', new THREE.Float32BufferAttribute(flowData, 3));

  // --- Draw Call A: Churning 3D TSL Floodwater Torrent Material ---
  const torrentMat = new THREE.MeshStandardNodeMaterial({
    roughness: 0.14,
    metalness: 0.24,
    transparent: true,
    depthWrite: false,
    side: THREE.DoubleSide,
  });

  torrentMat.forceSinglePass = true;
  const tUv = uv();
  const flow = THREE.TSL.attribute('aFloodFlow', 'vec3');
  const downstream = flow.x.sub(clockU.mul(36));
  const bankDist = min(tUv.x, tUv.x.oneMinus());
  const edgeTaper = smoothstep(0, 0.18, bankDist);
  const lateral = tUv.x.sub(0.5);
  const frontDist = floodProgressU.sub(tUv.y).sub(lateral.mul(lateral).mul(0.04));
  const crestBand = smoothstep(-0.002, 0.006, frontDist)
    .mul(smoothstep(0.006, 0.032, frontDist).oneMinus());
  const waveLift = sin(downstream.mul(0.19).add(tUv.x.mul(10))).mul(0.54)
    .add(crestBand.mul(4.6)).mul(edgeTaper).mul(flow.y).mul(flow.z);
  torrentMat.positionNode = vec3(positionLocal.x, positionLocal.y.add(waveLift), positionLocal.z);

  // Stretch the first octave into streaks and break their edges with finer foam.
  const streak = mx_noise_float(vec2(tUv.x.mul(13), downstream.mul(0.066)));
  const froth = mx_noise_float(vec2(tUv.x.mul(31).add(streak), downstream.mul(0.21)));
  const turb = streak.mul(0.6).add(froth.mul(0.4));
  const behindFront = smoothstep(-0.003, 0.004, frontDist.add(turb.mul(0.008)));
  const softEdge = smoothstep(0, 0.12, bankDist.mul(turb.mul(0.45).add(1))).mul(flow.z);

  const vDirT = normalize(cameraPosition.sub(positionWorld));
  const fresT = pow(float(1.0).sub(max(float(0.0), vDirT.y)), float(2.6));
  const steepCascade = smoothstep(0.44, 0.94, abs(normalWorld.y)).oneMinus();
  const impact = smoothstep(0.0, 0.037, abs(tUv.y.sub(0.169))).oneMinus();
  const aeration = steepCascade.mul(0.38).add(impact.mul(0.55))
    .add(crestBand.mul(0.72)).add(edgeTaper.oneMinus().mul(0.24));
  const foamMask = smoothstep(0.04, 0.76, turb.add(aeration));
  torrentMat.roughnessNode = mix(float(0.15), float(0.62), foamMask);
  const nightW = nightU;
  const deepGlacial = mix(color(0x10242d), color(0x061018), nightW);
  const skyMirror = mix(color(0x7692a0), color(0x223b58), nightW);
  const whiteFoam = mix(color(0xdbe8ef), color(0x6e8fa8), nightW);
  const sunSpec = pow(max(float(0.0), dot(normalize(vDirT.add(sunDirU)), normalWorld)), float(24.0))
    .mul(float(1.0).sub(nightW.mul(0.7)));
  const waterBody = mix(deepGlacial, skyMirror, clamp(fresT.mul(0.78).add(0.18), float(0.15), float(0.92)));
  const torrentCol = mix(waterBody, whiteFoam, foamMask).add(vec3(sunSpec.mul(0.35)));
  const torrentAlpha = behindFront.mul(softEdge).mul(mix(float(0.68), float(0.95), foamMask));

  torrentMat.colorNode = vec4(torrentCol, torrentAlpha);
  torrentMat.emissiveNode = whiteFoam.mul(foamMask).mul(mix(float(0.08), float(0.16), nightW));

  const torrentMesh = new THREE.Mesh(torrentGeo, torrentMat);
  torrentMesh.frustumCulled = false;
  torrentMesh.renderOrder = 3;

  // --- Draw Call B: The bore spreads from the arch, then settles to the fill level. ---
  const basinGeo = new THREE.RingGeometry(ORTHANC_CLEAR_R, RING_WALL_R - 3, 128, 44);
  basinGeo.rotateX(-Math.PI * 0.5);
  const basinMat = new THREE.MeshStandardNodeMaterial({
    metalness: 0.22,
    transparent: true,
    depthWrite: false,
  });

  // Both meshes are in scene coordinates. Use undeformed XZ in the vertex
  // stage so the displacement never depends on its own world position.
  const breachDist = length(positionLocal.xz.sub(vec2(outlet.x, outlet.z)));
  const radius = floodProgressU.sub(gatePhase).mul(metresPerPhase);
  const runup = radius.sub(breachDist);
  const bore = smoothstep(0, 24, runup).mul(smoothstep(24, 96, runup).oneMinus());
  const inflow = smoothstep(20, 220, breachDist).oneMinus();
  const phase = breachDist.mul(0.11).sub(clockU.mul(4.4));
  const surgeWave = sin(phase).mul(inflow.mul(0.20).add(0.08));
  const surface = max(float(0.24), floodLevelU).add(surgeWave).add(bore.mul(2.5));
  basinMat.positionNode = vec3(positionLocal.x, surface, positionLocal.z);

  const drift = positionLocal.xz.add(vec2(clockU.mul(11), clockU.mul(-17)));
  const chop = mx_noise_float(drift.mul(0.055));
  const wet = smoothstep(0, 15, runup.add(chop.mul(16)));
  const radFromCenter = length(positionLocal.xz);
  const wallFoam = smoothstep(RING_WALL_R - 28, RING_WALL_R - 4, radFromCenter);
  const orthancFoam = smoothstep(ORTHANC_CLEAR_R + 1, ORTHANC_CLEAR_R + 16, radFromCenter).oneMinus();
  // Break up the surface near the front, letting still water darken as the
  // bore moves on. Stretch small ripples across the direction of flow.
  const ripples = mx_noise_float(vec2(drift.x.mul(0.21), drift.y.mul(0.065)));
  const churn = smoothstep(60, 330, runup).oneMinus();
  const basinFoam = smoothstep(0.22, 0.90, chop.mul(0.28).add(ripples.mul(0.25))
    .mul(churn.mul(0.75).add(0.25))
    .add(wallFoam.mul(0.54)).add(orthancFoam.mul(0.66))
    .add(inflow.mul(0.30)).add(bore.mul(0.87)));
  basinMat.roughnessNode = mix(float(0.27), float(0.62), basinFoam);

  const vDirB = normalize(cameraPosition.sub(positionWorld));
  const fresB = pow(float(1.0).sub(max(float(0.0), vDirB.y)), float(3.0));
  const deepBasin = mix(color(0x10222b), color(0x060f17), nightW);
  const skyBasin = mix(color(0x8ea6b0), color(0x28405e), nightW);
  const basinBody = mix(deepBasin, skyBasin, clamp(fresB.mul(0.84).add(0.18), float(0.16), float(0.94)));
  const basinCol = mix(basinBody.mul(ripples.mul(0.13).add(0.94)), whiteFoam, basinFoam);
  const basinAlpha = wet.mul(mix(float(0.78), float(0.96), basinFoam));
  basinMat.colorNode = vec4(basinCol, basinAlpha);
  basinMat.emissiveNode = whiteFoam.mul(basinFoam).mul(0.09);

  const basinMesh = new THREE.Mesh(basinGeo, basinMat);
  basinMesh.frustumCulled = false;
  basinMesh.renderOrder = 2;

  return {
    torrentMesh,
    basinMesh,
    torrentGeo,
    torrentMat,
    basinGeo,
    basinMat,
    floodProgressU,
    floodLevelU,
  };
}

// =====================================================================
// 5. MASSIVE FURNACE-QUENCH STEAM PLUMES & DAM BREACH SPRAY (1 DC)
//    108 billowing steam puffs rising out of all 9 CAVERN_PITS +
//    36 boiling waterfall spray plumes at the foot of the breached Dam!
// =====================================================================
function buildQuenchSteamPlumes(_clockU, nightU, smokeTex) {
  const PER_PIT = 12;
  const PIT_COUNT = CAVERN_PITS.length; // 9 exact Isengard furnace caverns
  const DAM_SPRAY = 36;
  const TOTAL = PIT_COUNT * PER_PIT + DAM_SPRAY; // 144 sprites in ONE draw call!

  const rng = makeRng(73109);
  const originPhase = new Float32Array(TOTAL * 4); // x, contact time (-1 while dry), z, phase
  const sizeKind = new Float32Array(TOTAL * 4);    // minSz, maxSz, riseH, kind(0=cavern steam, 1=dam spray)
  // Match buildFloodWaterSystem's plunge reach and radial bore from the water arch.
  const contactPhase = new Float32Array(PIT_COUNT + 1);
  contactPhase[0] = 0.175;
  const steamLife = 9;
  const releaseSpan = 4.5;

  // Keep spray first so the draw can shrink back to just the falls after cooling.
  let idx = DAM_SPRAY;
  for (let p = 0; p < PIT_COUNT; p++) {
    const pit = CAVERN_PITS[p];
    contactPhase[p + 1] = steamPhaseAt(pit.x, pit.z);
    for (let k = 0; k < PER_PIT; k++) {
      const a = rng() * Math.PI * 2;
      const rad = Math.sqrt(rng()) * Math.min(pit.rx, pit.rz) * 0.48;
      const sx = pit.x + Math.cos(a) * rad;
      const sz = pit.z + Math.sin(a) * rad;
      originPhase[idx * 4 + 0] = sx;
      originPhase[idx * 4 + 1] = -1;
      originPhase[idx * 4 + 2] = sz;
      originPhase[idx * 4 + 3] = (k + rng() * 0.25) / PER_PIT;
      sizeKind[idx * 4 + 0] = 16.0 + pit.r * 0.25 + rng() * 8.0;
      sizeKind[idx * 4 + 1] = 48.0 + pit.r * 0.65 + rng() * 22.0;
      sizeKind[idx * 4 + 2] = 68.0 + pit.r * 1.45 + rng() * 45.0; // towering 70..145m steam columns!
      sizeKind[idx * 4 + 3] = 0.0; // furnace quench steam
      idx++;
    }
  }

  const tmpW = new THREE.Vector3();
  idx = 0;
  for (let d = 0; d < DAM_SPRAY; d++) {
    // Between the chute and the fork in the plunge pool.
    damLocalToWorld((rng() * 2 - 1) * 18, 6.45, 51 + rng() * 14, tmpW);
    originPhase[idx * 4 + 0] = tmpW.x;
    originPhase[idx * 4 + 1] = -1;
    originPhase[idx * 4 + 2] = tmpW.z;
    originPhase[idx * 4 + 3] = (d + rng() * 0.35) / DAM_SPRAY;
    sizeKind[idx * 4 + 0] = 14.0 + rng() * 10.0;
    sizeKind[idx * 4 + 1] = 38.0 + rng() * 24.0;
    sizeKind[idx * 4 + 2] = 36.0 + rng() * 28.0;
    sizeKind[idx * 4 + 3] = 1.0; // roaring dam spray mist
    idx++;
  }

  const steamIntensityU = uniform(0.0);
  const floodTimeU = uniform(0);
  const surfaceU = uniform(0);
  const origins = new THREE.InstancedBufferAttribute(originPhase, 4);
  const aOrig = instancedBufferAttribute(origins);
  const aSize = instancedBufferAttribute(new THREE.InstancedBufferAttribute(sizeKind, 4));

  const mat = new THREE.SpriteNodeMaterial({
    transparent: true,
    depthWrite: false,
    fog: true,
  });

  const isDamSpray = aSize.w;
  // Only the falls cycle. Each pit vents once, starting at the waterline.
  const sinceContact = floodTimeU.sub(aOrig.y);
  const steamAge = clamp(sinceContact.sub(aOrig.w.mul(releaseSpan)).div(steamLife), float(0), float(1));
  const sprayAge = fract(max(float(0), sinceContact.mul(0.24).sub(aOrig.w)));
  const age = mix(steamAge, sprayAge, isDamSpray);
  const baseY = mix(surfaceU, float(DAM_POS_Y + 6.45), isDamSpray);

  // Helical billowing rise + light easterly Isengard wind drift
  const swirlX = sin(floodTimeU.mul(0.55).add(aOrig.w.mul(18.0)).add(age.mul(4.5))).mul(age).mul(14.0).add(age.mul(18.0));
  const swirlZ = cos(floodTimeU.mul(0.48).add(aOrig.w.mul(14.0)).add(age.mul(3.8))).mul(age).mul(12.0).add(age.mul(8.0));
  const riseY = pow(age, float(1.18)).mul(aSize.z);
  mat.positionNode = vec3(aOrig.x.add(swirlX), baseY.add(riseY), aOrig.z.add(swirlZ));

  const live = smoothstep(float(-1), float(0), aOrig.y).mul(smoothstep(float(0), float(0.035), age))
    .mul(float(1).sub(smoothstep(float(0.88), float(1), age)));
  const sz = mix(aSize.x, aSize.y, pow(age, float(0.72))).mul(live);
  mat.scaleNode = vec2(sz, sz.mul(0.92));
  mat.rotationNode = aOrig.w.mul(6.28).add(age.mul(1.1));

  const pUv = uv();
  const radSoft = smoothstep(float(0.50), float(0.06), length(pUv.sub(0.5))).pow(1.4);
  const texSample = smokeTex ? texture(smokeTex, pUv) : vec4(1.0, 1.0, 1.0, radSoft);

  const fade = smoothstep(float(0.0), float(0.065), age).mul(pow(float(1.0).sub(age), float(0.95)));
  const nightMul = mix(float(1.0), float(0.38), nightU);

  // The flash belongs to the initial contact, never to subsequent puffs.
  const quenchWarmth = float(1).sub(isDamSpray)
    .mul(float(1).sub(smoothstep(float(0.15), float(1.45), sinceContact))).mul(0.55);
  const coolSteam = mix(color(0xbfd0d8), color(0xe4eef2), age).mul(nightMul);
  const steamCol = mix(coolSteam, color(0xe89a64), quenchWarmth);
  const alpha = texSample.a.mul(radSoft).mul(fade).mul(steamIntensityU).mul(mix(float(0.52), float(0.46), isDamSpray));

  mat.colorNode = vec4(texSample.rgb.mul(steamCol), alpha);

  const geo = new THREE.PlaneGeometry(1, 1);
  const mesh = new THREE.Mesh(geo, mat);
  mesh.count = DAM_SPRAY;
  mesh.frustumCulled = false;
  mesh.renderOrder = 5;

  function updateFlood(seconds, progress, level) {
    const reset = seconds < floodTimeU.value;
    floodTimeU.value = seconds;
    surfaceU.value = Math.max(0.24, level);
    mesh.visible = progress >= contactPhase[0];
    steamIntensityU.value = smooth01((progress - contactPhase[0]) / 0.025);
    mesh.count = DAM_SPRAY;
    // Latch each arrival once. No catch-up loop or per-frame buffer uploads.
    for (let source = 0; source < contactPhase.length; source++) {
      const first = source === 0 ? 1 : (DAM_SPRAY + (source - 1) * PER_PIT) * 4 + 1;
      let hit = reset ? -1 : originPhase[first];
      if (hit < 0 && progress >= contactPhase[source]) hit = seconds;
      if (hit !== originPhase[first]) {
        const count = source === 0 ? DAM_SPRAY : PER_PIT;
        for (let k = 0; k < count; k++) originPhase[first + k * 4] = hit;
        origins.needsUpdate = true;
      }
      if (source > 0 && hit >= 0 && seconds - hit < steamLife + releaseSpan) mesh.count = TOTAL;
    }
  }

  return { mesh, geo, mat, steamIntensityU, updateFlood };
}

// =====================================================================
// ENT ROSTER LAYOUT: 61 UNIQUE ENTS (TREEBEARD + 60 DIVERSE ENTS)
// Every Ent has curated coordinates for 'march', 'siege', and 'flood'!
// =====================================================================
function buildEntRoster(getTerrainHeight) {
  const rng = makeRng(202607);
  const roster = [];
  const tmpW = new THREE.Vector3();

  // Species distribution for the 60 non-Treebeard Ents:
  //   0: Treebeard (Hero vanguard)
  //   1..18: 18 Heavy Siege Ents (10 chestnut, 8 oak) -> throw_boulder in siege!
  //   19..28: 10 Dam-Breacher Ents (4 oak, 3 pine, 3 chestnut) -> smash_dam on Great Dam!
  //   29..60: 32 Flank & Forest Ents (diverse oak, pine, birch, willow, chestnut)
  const siegeSpecies = [
    'chestnut', 'oak', 'chestnut', 'oak', 'chestnut', 'oak',
    'chestnut', 'oak', 'chestnut', 'chestnut', 'oak', 'chestnut',
    'oak', 'chestnut', 'oak', 'chestnut', 'oak', 'chestnut',
  ];
  const damSpecies = [
    'oak', 'chestnut', 'pine', 'oak', 'chestnut',
    'pine', 'oak', 'chestnut', 'pine', 'oak',
  ];
  const flankPool = ['pine', 'birch', 'willow', 'oak', 'chestnut', 'pine', 'birch', 'willow'];

  // Curated Great Dam assault stations (local dam coordinates on parapets, catwalks & lower piers!)
  const damStations = [
    // Upper west & east crest parapets flanking the 14m sluice breach
    { lx: -24, ly: 68.6, lz: -5.5, yaw: DAM_YAW + 0.35, onDam: true },
    { lx: -42, ly: 68.6, lz: -5.5, yaw: DAM_YAW + 0.15, onDam: true },
    { lx: 28,  ly: 68.6, lz: -5.5, yaw: DAM_YAW - 0.32, onDam: true },
    { lx: 46,  ly: 68.6, lz: -5.5, yaw: DAM_YAW - 0.18, onDam: true },
    // Upper & mid battered front steps / sluice catwalk
    { lx: -15, ly: 54.0, lz: 7.5,  yaw: DAM_YAW + Math.PI + 0.25, onDam: true },
    { lx: 15,  ly: 54.0, lz: 7.5,  yaw: DAM_YAW + Math.PI - 0.25, onDam: true },
    // Massive lower cyclopean buttress piers at dam foot
    { lx: -37, ly: 0.0,  lz: 23.0, yaw: DAM_YAW + Math.PI, onDam: false },
    { lx: -18, ly: 0.0,  lz: 24.0, yaw: DAM_YAW + Math.PI + 0.15, onDam: false },
    { lx: 18,  ly: 0.0,  lz: 24.0, yaw: DAM_YAW + Math.PI - 0.15, onDam: false },
    { lx: 37,  ly: 0.0,  lz: 23.0, yaw: DAM_YAW + Math.PI, onDam: false },
  ];

  // Helper to pick a clear courtyard wading point avoiding Orthanc & all 9 CAVERN_PITS
  function pickClearCourtyard(minR, maxR) {
    for (let tries = 0; tries < 40; tries++) {
      const a = rng() * Math.PI * 2;
      const r = lerp(minR, maxR, Math.sqrt(rng()));
      const x = Math.sin(a) * r;
      const z = Math.cos(a) * r;
      if (isPointClearOfCaverns(x, z, 18.0)) return { x, z };
    }
    return { x: (rng() - 0.5) * 160, z: 240 + rng() * 140 };
  }

  // The march stays in the positive quadrant of muster.mjs's isengardMountains.
  // Sample its 224-segment PlaneGeometry triangles. The continuous height
  // function can be metres above or below the drawn hillside between vertices.
  const axis = new Float32Array(113);
  const heights = new Float32Array(axis.length ** 2).fill(NaN);
  for (let i = 0; i < axis.length; i++) {
    const u = Math.fround(i / 112);
    axis[i] = (u * 0.45 + u ** 2.6 * 3.5) / 3.95 * 5200;
  }
  function cellAt(p) {
    let lo = 0, hi = axis.length - 1;
    while (hi - lo > 1) {
      const mid = (hi + lo) >> 1;
      if (axis[mid] <= p) lo = mid;
      else hi = mid;
    }
    return lo;
  }
  function vertexY(i, j) {
    const k = j * axis.length + i;
    if (Number.isNaN(heights[k])) heights[k] = getTerrainHeight(axis[i], axis[j]);
    return heights[k];
  }
  function marchGround(x, z) {
    const i = cellAt(x), j = cellAt(z);
    const u = (x - axis[i]) / (axis[i + 1] - axis[i]);
    const v = (z - axis[j]) / (axis[j + 1] - axis[j]);
    const b = vertexY(i, j + 1), d = vertexY(i + 1, j);
    return u + v <= 1
      ? (1 - u - v) * vertexY(i, j) + u * d + v * b
      : (u + v - 1) * vertexY(i + 1, j + 1) + (1 - u) * b + (1 - v) * d;
  }

  // Full stride and half stance width in metres from the six walk clips.
  const strides = { treebeard: 2.48, oak: 2.72, pine: 3.12, birch: 2.76, willow: 2.60, chestnut: 3.26 };
  const stances = { treebeard: 0.37, oak: 0.64, pine: 0.25, birch: 0.28, willow: 0.57, chestnut: 0.54 };
  for (let i = 0; i < 61; i++) {
    let speciesKey;
    let role;
    if (i === 0) {
      speciesKey = 'treebeard';
      role = 'treebeard';
    } else if (i <= 18) {
      speciesKey = siegeSpecies[i - 1];
      role = 'siege';
    } else if (i <= 28) {
      speciesKey = damSpecies[i - 19];
      role = 'dam';
    } else {
      speciesKey = flankPool[(i - 29) % flankPool.length];
      role = 'flank';
    }

    const scale = i === 0 ? 1.18 : (0.88 + rng() * 0.30); // 0.88..1.18x unique scale!
    const walkSpeed = i === 0 ? 2.05 : (1.60 + rng() * 0.80); // 1.6..2.4 m/s!
    const phase = rng() * Math.PI * 2;
    const animSpeed = 0.88 + rng() * 0.26;
    const hueVariant = i === 0 ? 0 : (i % 4); // 4 pooled bark/moss variants per species

    // --- 1. MARCH MODE POSE (Heroic V-Wedge emerging NW out of East Fangorn Forest toward River Isen & Orthanc!) ---
    let marchLat, marchS0;
    if (i === 0) {
      // Treebeard striding proudly at the vanguard on Fangorn's scarred eastern logging edge!
      marchLat = 0.0;
      marchS0 = 0.0;
    } else {
      // Dramatic widening V-wedge fanning back into dense East Fangorn woodland (keeping strictly east of River Isen!)
      const rank = (i - 1) / 60; // 0..1 depth into wedge
      const side = (i % 2 === 0 ? 1 : -1);
      const fracLat = 0.16 + 0.84 * rng();
      const spreadRight = 22.0 + Math.pow(rank, 0.85) * 205.0; // generous spread climbing eastern foothills
      const spreadLeft = 18.0 + Math.pow(rank, 0.85) * 105.0;  // stays cleanly east of River Isen bank
      marchLat = side > 0
        ? fracLat * spreadRight + (rng() - 0.5) * 12.0
        : -fracLat * spreadLeft + (rng() - 0.5) * 10.0;
      // Pull flanks back into an unmistakable arrowhead wedge emerging out of the trees!
      const wedgePull = Math.abs(marchLat) * 0.36;
      marchS0 = -(14.0 + rank * 300.0 + wedgePull * 0.45 + (rng() - 0.5) * 16.0);
      marchS0 = Math.max(-355.0, marchS0);
    }
    const marchX = MARCH_ORIGIN_X + MARCH_DIR_X * marchS0 + MARCH_RIGHT_X * marchLat;
    const marchZ0 = MARCH_ORIGIN_Z + MARCH_DIR_Z * marchS0 + MARCH_RIGHT_Z * marchLat;

    // --- 2. SIEGE MODE POSE (Ring Wall boulder bombardment + Great Dam assault!) ---
    let siegeX, siegeY, siegeZ, siegeYaw, siegeOnDam = false;
    let throwTargetX = 0, throwTargetY = 14, throwTargetZ = 540;

    if (role === 'treebeard') {
      siegeX = 24.0;
      siegeZ = 626.0;
      siegeY = getTerrainHeight(siegeX, siegeZ);
      siegeYaw = Math.atan2(-siegeX, -siegeZ); // facing Orthanc
    } else if (role === 'siege') {
      const idxS = i - 1; // 0..17
      // Position 18 Heavy Siege Ents along the South, SE, and SW Ring Wall arc!
      const arcAngle = lerp(-0.78, 0.82, idxS / 17) + (rng() - 0.5) * 0.05; // radians around +Z
      const ringDist = (idxS % 4 === 0) ? (465 + rng() * 45) : (598 + rng() * 38); // 4 breached inside + 14 outside Ring Wall!
      siegeX = Math.sin(arcAngle) * ringDist;
      siegeZ = Math.cos(arcAngle) * ringDist;
      if (!isPointClearOfCaverns(siegeX, siegeZ, 16.0)) {
        siegeX = Math.sin(arcAngle) * 612;
        siegeZ = Math.cos(arcAngle) * 612;
      }
      siegeY = getTerrainHeight(siegeX, siegeZ);
      // Snap to the cap slabs on buildCinemaRingWall's 24 flat wall faces.
      // Preserve the seeded draw sequence for the other formations.
      const nearCap = rng() > 35 / 55 && ringDist > RING_WALL_R;
      const aim = arcAngle + (rng() - 0.5) * 0.07;
      const step = Math.PI / 12;
      const face = Math.round(aim / step) * step;
      const localX = RING_WALL_R * Math.tan(aim - face);
      const halfSpan = RING_WALL_R * Math.tan(step / 2) + 1.4;
      const outer = Math.abs(localX) > 31;
      const gatePier = face === 0 && !outer;
      const capX = (localX < 0 ? -1 : 1) * (face === 0
        ? (gatePier ? 14.6 : (18.5 + halfSpan) / 2)
        : halfSpan * (outer ? 0.6 : 0.2));
      const capZ = RING_WALL_R + (nearCap ? 3 + rng() : Math.sign(ringDist - RING_WALL_R) * 2);
      throwTargetX = Math.sin(face) * capZ + Math.cos(face) * capX;
      throwTargetZ = Math.cos(face) * capZ - Math.sin(face) * capX;
      throwTargetY = gatePier ? 15.3 : 14.125;
      siegeYaw = Math.atan2(throwTargetX - siegeX, throwTargetZ - siegeZ);
    } else if (role === 'dam') {
      const st = damStations[i - 19];
      damLocalToWorld(st.lx, st.ly, st.lz, tmpW);
      siegeX = tmpW.x;
      siegeZ = tmpW.z;
      siegeY = st.onDam ? tmpW.y : Math.max(47.2, getTerrainHeight(siegeX, siegeZ));
      siegeYaw = st.yaw;
      siegeOnDam = st.onDam;
    } else {
      // 32 flanking & approaching Ents ringing the southern/east/west wasteland
      const idxF = i - 29;
      const a = lerp(-1.35, 1.35, idxF / 31) + (rng() - 0.5) * 0.08;
      const r = 615 + rng() * 115;
      siegeX = Math.sin(a) * r;
      siegeZ = Math.cos(a) * r;
      siegeY = getTerrainHeight(siegeX, siegeZ);
      siegeYaw = Math.atan2(-siegeX, -siegeZ);
    }

    // --- 3. FLOOD MODE POSE ("Release the River!" — Treebeard on high dam overlook + wading Ents!) ---
    let floodX, floodY, floodZ, floodYaw, floodOnDam = false;
    if (role === 'treebeard') {
      // Treebeard perched heroically on the western surviving NE-dam parapet beside the roaring breach!
      damLocalToWorld(-21.0, 68.6, -5.0, tmpW);
      floodX = tmpW.x;
      floodY = tmpW.y;
      floodZ = tmpW.z;
      floodYaw = DAM_YAW + 0.12; // facing downstream SW toward Isengard & DamBreach camera!
      floodOnDam = true;
    } else if (role === 'dam') {
      const st = damStations[i - 19];
      // Keep Ents on the surviving flanking parapets & canyon rim rocks clear of the central breached cataract!
      const safeLx = st.lx < 0 ? Math.min(-24, st.lx - 6) : Math.max(30, st.lx + 6);
      const safeLy = st.onDam ? 68.6 : 0.0;
      const safeLz = st.onDam ? -5.5 : 34.0;
      damLocalToWorld(safeLx, safeLy, safeLz, tmpW);
      floodX = tmpW.x;
      floodZ = tmpW.z;
      floodY = st.onDam ? tmpW.y : Math.max(47.2, getTerrainHeight(floodX, floodZ));
      floodYaw = DAM_YAW + (safeLx < 0 ? 0.35 : -0.35);
      floodOnDam = st.onDam;
    } else {
      // 50 Ents wading across the flooded Ring of Isengard courtyard toward Orthanc!
      const pt = pickClearCourtyard(110, 515);
      floodX = pt.x;
      floodZ = pt.z;
      floodY = getTerrainHeight(floodX, floodZ);
      floodYaw = Math.atan2(-floodX, -floodZ);
    }

    roster.push({
      id: i,
      speciesKey,
      role,
      scale,
      walkSpeed,
      phase,
      animSpeed,
      hueVariant,
      marchLat,
      marchS0,
      marchCurS: marchS0,
      marchGround,
      marchStride: strides[speciesKey] * scale,
      marchStance: stances[speciesKey] * scale,
      marchX,
      marchZ0,
      marchCurZ: marchZ0,
      siegeX, siegeY, siegeZ, siegeYaw, siegeOnDam,
      throwTargetX, throwTargetY, throwTargetZ,
      floodX, floodY, floodZ, floodYaw, floodOnDam,
      // Live runtime handles (populated lazily)
      container: new THREE.Group(),
      fallback: null,
      glbRoot: null,
      mixer: null,
      actions: null,
      activeClip: null,
      curX: marchX,
      curY: 0,
      curZ: marchZ0,
      curYaw: MARCH_BASE_YAW,
    });
  }

  return roster;
}

// =====================================================================
// MAIN FACTORY: createEntsMarch
// =====================================================================
export function createEntsMarch({
  scene,
  sunDirU,
  nightU,
  smokeTex,
  getTerrainHeight,
  riverCurve,
} = {}) {
  // Flow, dust and impacts all restart with the action on replay.
  const clockU = uniform(0.0);
  const sunU = sunDirU || uniform(new THREE.Vector3(-0.34, 0.16, -0.92).normalize());
  const nightUniform = nightU || uniform(0.0);
  const terrainHeight = typeof getTerrainHeight === 'function' ? getTerrainHeight : () => 0.0;
  const activeRiverCurve = riverCurve || buildDefaultRiverCurve();

  const group = new THREE.Group();
  group.name = 'EntsMarchExperience';
  group.visible = false;
  if (scene && !group.parent) scene.add(group);

  // Build 61-Ent roster + lightweight procedural fallback silhouettes
  const entsGroup = new THREE.Group();
  entsGroup.name = 'EntsCast61';
  group.add(entsGroup);

  const fallbackPack = buildSpeciesFallbackAssets(nightUniform);
  const roster = buildEntRoster(terrainHeight);

  for (let i = 0; i < roster.length; i++) {
    const ent = roster[i];
    const spAsset = fallbackPack.assets[ent.speciesKey];
    const rig = createFallbackEntRig(spAsset);
    ent.fallback = rig;
    ent.container.add(rig.root);
    ent.container.scale.setScalar(ent.scale);
    entsGroup.add(ent.container);
  }

  // Build 6-draw-call VFX layer (Dust/Embers, Boulders, Dam Debris, Flood Torrent, Courtyard Basin, Steam Plumes)
  const puffs = buildDustAndImpactPuffs(clockU, nightUniform, smokeTex);
  const throwers = roster.filter(ent => ent.role === 'siege');
  const boulders = buildBoulderSystem(nightUniform, sunU, throwers.length);
  const debris = buildDamDebrisSystem(nightUniform);
  const floodWater = buildFloodWaterSystem(clockU, sunU, nightUniform, activeRiverCurve, terrainHeight);
  const steam = buildQuenchSteamPlumes(clockU, nightUniform, smokeTex);

  boulders.mesh.visible = false;
  debris.mesh.visible = false;
  floodWater.torrentMesh.visible = false;
  floodWater.basinMesh.visible = false;
  steam.mesh.visible = false;

  group.add(
    puffs.mesh,
    boulders.mesh,
    debris.mesh,
    floodWater.torrentMesh,
    floodWater.basinMesh,
    steam.mesh,
  );

  // Stagger the first wind-ups so even the first volley starts in hand.
  const bRng = makeRng(51908);
  for (let b = 0; b < throwers.length; b++) {
    const ent = throwers[b];
    const distance = Math.hypot(ent.throwTargetX - ent.siegeX, ent.throwTargetZ - ent.siegeZ);
    const flightDur = Math.sqrt((distance + 22) / 16);
    const cycleDur = Math.max(4.2 + bRng() * 1.1, (flightDur + 0.4) / (1 - THROW_RELEASE));
    ent.throwSlot = {
      cycleDur,
      offset: (THROW_RELEASE - ((b * 0.382 + 0.66) % 1)) * cycleDur - 0.12,
      time: 0,
      release: THROW_RELEASE * cycleDur,
      flightDur,
      start: new THREE.Vector3(),
      radius: (0.85 + bRng() * 0.27) * ent.scale,
      spinX: (bRng() * 2 - 1) * 4.2,
      spinY: (bRng() * 2 - 1) * 3.8,
      spinZ: (bRng() * 2 - 1) * 3.5,
    };
  }

  // ===================================================================
  // LAZY GLB LOADER (0ms OVERHEAD UNTIL setActive(true) IS CALLED!)
  // ===================================================================
  let disposed = false;
  const loadingSpecies = new Set();
  const speciesResources = new Map();

  function releaseSpecies(speciesKey, resources) {
    for (const ent of roster) {
      if (ent.speciesKey !== speciesKey || !ent.glbRoot) continue;
      ent.mixer?.stopAllAction();
      ent.mixer?.uncacheRoot(ent.glbRoot);
      ent.container.remove(ent.glbRoot);
      ent.glbRoot = ent.mixer = ent.actions = ent.activeClip = null;
      ent.fallback.root.visible = true;
    }
    // The embedded WebP maps are shared by all tints, including both ORM slots.
    const images = new Set();
    for (const resource of resources) {
      if (resource.isTexture && resource.image?.close) images.add(resource.image);
      resource.dispose();
    }
    for (const image of images) image.close();
  }

  // Record ownership before validation so late and rejected loads can be released too.
  function collectSpeciesResources(templateScene, resources) {
    const baseMats = new Set();
    let hasRig = false;
    templateScene.traverse((o) => {
      if (o.geometry) resources.add(o.geometry);
      if (o.skeleton) resources.add(o.skeleton);
      if (o.isSkinnedMesh && o.skeleton?.bones.length) hasRig = true;
      if (!o.isMesh || !o.material) return;
      const mats = Array.isArray(o.material) ? o.material : [o.material];
      for (const m of mats) {
        if (!m || baseMats.has(m)) continue;
        baseMats.add(m);
        resources.add(m);
        for (const value of Object.values(m)) {
          if (value?.isTexture) resources.add(value);
        }
      }
    });
    if (!hasRig) throw new Error('Missing Ent rig');
    return baseMats;
  }

  /** Only create the bark and foliage tints used by this species in the roster. */
  function buildSpeciesMaterialVariants(speciesKey, baseMats, resources) {
    const tintHexes = [0xffffff, 0xe8f2df, 0xe2dcd6, 0xf2e6d6];
    const tmpTint = new THREE.Color();
    const variants = [];
    for (const ent of roster) {
      const v = ent.hueVariant;
      if (ent.speciesKey !== speciesKey || variants[v]) continue;
      const mapForVariant = new Map();
      tmpTint.setHex(tintHexes[v]);
      for (const origMat of baseMats) {
        if (v === 0 || !origMat.color || /eyes|rider/i.test(origMat.name)) {
          mapForVariant.set(origMat, origMat);
        } else {
          const clonedMat = origMat.clone();
          clonedMat.color.multiply(tmpTint);
          resources.add(clonedMat);
          mapForVariant.set(origMat, clonedMat);
        }
      }
      variants[v] = mapForVariant;
    }
    return variants;
  }

  function resolveClipMap(animations) {
    const resolved = {};
    for (const clip of animations || []) {
      if (!clip?.tracks?.length || !Number.isFinite(clip.duration) || clip.duration <= 0) continue;
      const name = (clip.name || '').toLowerCase().split('|').pop().trim().replace(/[ -]+/g, '_');
      if (CLIP_NAMES.includes(name) && (!resolved[name] || clip.name === name)) resolved[name] = clip;
    }
    return resolved;
  }

  function desiredClipForEnt(ent, curMode) {
    if (curMode === 'march') return 'walk';
    if (curMode === 'siege') {
      if (ent.role === 'siege') return 'throw_boulder';
      if (ent.role === 'dam') return 'smash_dam';
      if (ent.role === 'treebeard') return 'idle';
      return 'walk';
    }
    // 'flood' mode
    if (ent.role === 'dam') return 'smash_dam';
    if (ent.role === 'treebeard') return 'idle';
    return (ent.id % 4 === 0) ? 'walk' : 'idle';
  }

  function applyEntClip(ent, clipKey, fadeDur = 0.45) {
    if (!ent.actions) {
      updateFallbackPose(ent, clipKey, modeElapsed);
      return;
    }
    const next = ent.actions[clipKey];
    const prev = ent.activeClip ? ent.actions[ent.activeClip] : null;
    if (prev === next) return;
    next.reset().setEffectiveWeight(1).setEffectiveTimeScale(ent.animSpeed);
    const duration = next.getClip().duration;
    if (clipKey === 'throw_boulder') {
      const slot = ent.throwSlot;
      slot.hand = ent.glbRoot.getObjectByName('Hand_R');
      next.setEffectiveTimeScale(0);
      next.time = slot.time / slot.cycleDur * duration;
    } else {
      next.time = (modeElapsed * ent.animSpeed + ent.phase / (2 * Math.PI) * duration) % duration;
    }
    if (prev) next.crossFadeFrom(prev, fadeDur, false);
    next.play();
    // Sample before revealing a newly loaded rig, even when playback is paused.
    if (!prev) ent.mixer.update(0);
    ent.activeClip = clipKey;
  }

  function attachGLBToSpecies(speciesKey, gltf, resources) {
    const templateScene = gltf.scene;
    const baseMats = collectSpeciesResources(templateScene, resources);
    if (disposed) return;
    const clipMap = resolveClipMap(gltf.animations);
    const missing = CLIP_NAMES.filter(name => !clipMap[name]);
    if (missing.length) throw new Error(`Missing Ent clips: ${missing.join(', ')}`);
    templateScene.updateMatrixWorld(true);
    const box = new THREE.Box3().setFromObject(templateScene);
    if (!Number.isFinite(box.max.y - box.min.y) || box.max.y <= box.min.y) throw new Error('Invalid Ent bounds');
    const matVariants = buildSpeciesMaterialVariants(speciesKey, baseMats, resources);

    for (let i = 0; i < roster.length; i++) {
      const ent = roster[i];
      if (ent.speciesKey !== speciesKey || ent.glbRoot) continue;

      const cloned = skeletonClone(templateScene);
      cloned.position.y -= box.min.y;
      const vMap = matVariants[ent.hueVariant];
      cloned.traverse((o) => {
        if (!o.isMesh) return;
        if (o.skeleton) resources.add(o.skeleton);
        o.frustumCulled = false;
        o.castShadow = false;
        o.receiveShadow = true;
        if (Array.isArray(o.material)) {
          o.material = o.material.map((m) => vMap.get(m) || m);
        } else if (o.material) {
          o.material = vMap.get(o.material) || o.material;
        }
      });

      const mixer = new THREE.AnimationMixer(cloned);
      const actions = {};
      for (const name of CLIP_NAMES) actions[name] = mixer.clipAction(clipMap[name]);

      ent.glbRoot = cloned;
      ent.mixer = mixer;
      ent.actions = actions;
      ent.activeClip = null;
      applyEntClip(ent, desiredClipForEnt(ent, mode));
      ent.container.add(cloned);
      ent.fallback.root.visible = false;
    }
  }

  async function loadSpecies(loader, sp) {
    const url = crossingAssetUrl(sp.relPath);
    const local = new URL(sp.relPath, import.meta.url).pathname;
    const sources = url.startsWith('/') ? [url] : [url, local + new URL(url).search];
    for (const source of sources) {
      const resources = new Set();
      try {
        const gltf = await loader.loadAsync(source);
        attachGLBToSpecies(sp.key, gltf, resources);
        if (disposed) releaseSpecies(sp.key, resources);
        else speciesResources.set(sp.key, resources);
        return;
      } catch (error) {
        // Roll back partial attachment before trying the worker's local copy.
        releaseSpecies(sp.key, resources);
        if (disposed) return;
        if (source === sources.at(-1)) throw error;
      }
    }
  }

  function ensureModelsLoaded() {
    if (disposed || speciesResources.size === ENT_SPECIES.length) return;
    const loader = new GLTFLoader();
    if (MeshoptDecoder) loader.setMeshoptDecoder(MeshoptDecoder);

    for (const sp of ENT_SPECIES) {
      if (speciesResources.has(sp.key) || loadingSpecies.has(sp.key)) continue;
      loadingSpecies.add(sp.key);
      loadSpecies(loader, sp)
        .catch(error => {
          if (!disposed) console.warn(`[Ents] Using procedural ${sp.key}`, error);
        })
        .finally(() => loadingSpecies.delete(sp.key));
    }
  }

  // ===================================================================
  // MODE & LIFECYCLE STATE
  // ===================================================================
  let active = false;
  let mode = 'march'; // 'march' | 'siege' | 'flood'
  let modeElapsed = 0.0;

  // Pre-allocated scratch math objects (ZERO per-frame heap allocations!)
  const tmpMat = new THREE.Matrix4();
  const tmpPos = new THREE.Vector3();
  const tmpQuat = new THREE.Quaternion();
  const tmpScale = new THREE.Vector3();
  const tmpEuler = new THREE.Euler();

  function syncModeVisibilityAndPoses(resetClock) {
    if (resetClock) {
      modeElapsed = 0;
      clockU.value = 0;
    }
    const isSiege = mode === 'siege';
    const isFlood = mode === 'flood';

    boulders.mesh.visible = active && isSiege;
    if (isSiege && resetClock) boulders.mesh.count = 0;
    debris.mesh.visible = active && (isSiege || isFlood);
    floodWater.torrentMesh.visible = active && isFlood;
    floodWater.basinMesh.visible = active && isFlood;
    steam.mesh.visible = active && (isFlood || isSiege);

    if (!isFlood || resetClock) {
      floodWater.floodProgressU.value = isFlood ? 0.12 : 0;
      floodWater.floodLevelU.value = isFlood ? -0.35 : -0.4;
    }
    steam.steamIntensityU.value = isFlood ? 0.0 : (isSiege ? 0.14 : 0.0);

    for (let i = 0; i < roster.length; i++) {
      const ent = roster[i];
      if (mode === 'march') {
        if (resetClock) ent.marchCurS = ent.marchS0;
        ent.curX = MARCH_ORIGIN_X + MARCH_DIR_X * ent.marchCurS + MARCH_RIGHT_X * ent.marchLat;
        ent.curZ = MARCH_ORIGIN_Z + MARCH_DIR_Z * ent.marchCurS + MARCH_RIGHT_Z * ent.marchLat;
        ent.curY = terrainHeight(ent.curX, ent.curZ);
        ent.curYaw = MARCH_BASE_YAW; // Facing NW across logging front & River Isen toward Orthanc
      } else if (isSiege) {
        ent.curX = ent.siegeX;
        ent.curZ = ent.siegeZ;
        ent.curY = ent.siegeOnDam ? ent.siegeY : terrainHeight(ent.curX, ent.curZ);
        ent.curYaw = ent.siegeYaw;
        if (resetClock && ent.throwSlot) ent.throwSlot.time = Math.max(0, ent.throwSlot.offset);
      } else {
        ent.curX = ent.floodX;
        ent.curZ = ent.floodZ;
        ent.curY = ent.floodOnDam ? ent.floodY : terrainHeight(ent.curX, ent.curZ);
        ent.curYaw = ent.floodYaw;
      }
      ent.container.position.set(ent.curX, ent.curY, ent.curZ);
      ent.container.rotation.set(0, ent.curYaw, 0);
      applyEntClip(ent, desiredClipForEnt(ent, mode), 0.4);
    }
  }

  function setActive(enabled) {
    if (disposed) return;
    const next = Boolean(enabled);
    if (next === active) return;
    active = next;
    group.visible = active;
    if (active) {
      ensureModelsLoaded();
      syncModeVisibilityAndPoses(false);
    } else {
      boulders.mesh.visible = false;
      debris.mesh.visible = false;
      floodWater.torrentMesh.visible = false;
      floodWater.basinMesh.visible = false;
      steam.mesh.visible = false;
    }
  }

  function setMode(nextMode) {
    if (disposed) return;
    const valid = (nextMode === 'march' || nextMode === 'siege' || nextMode === 'flood') ? nextMode : 'march';
    // Selecting the active card again replays the approach or breach.
    mode = valid;
    puffs.clear();
    for (let i = 0; i < debris.count; i++) {
      debris.respawnChunk(i, mode === 'flood');
      debris.age[i] = (i / debris.count) * debris.life[i];
    }
    syncModeVisibilityAndPoses(true);
    if (mode === 'flood') steam.updateFlood(0, 0, 0);
  }

  // ===================================================================
  // PER-FRAME UPDATE
  // ===================================================================
  function updateFallbackPose(ent, clipKey, nowT) {
    const fb = ent.fallback;
    if (!fb || !fb.root.visible) return;
    const cyc = nowT * 2.5 * ent.animSpeed + ent.phase;
    const hipY = fb.legL.position.y;
    fb.torsoPivot.position.y = hipY;
    if (clipKey === 'walk') {
      const s = Math.sin(cyc);
      fb.legL.rotation.x = s * 0.42;
      fb.legR.rotation.x = -s * 0.42;
      fb.armL.rotation.x = -s * 0.34;
      fb.armR.rotation.x = s * 0.34;
      fb.torsoPivot.position.y += Math.abs(s) * 0.16;
      fb.torsoPivot.rotation.z = s * 0.045;
      fb.torsoPivot.rotation.x = 0.06;
    } else if (clipKey === 'throw_boulder') {
      const u = ent.throwSlot.time / ent.throwSlot.cycleDur;
      const swing = smooth01((u - 0.33) / 0.24);
      const windUp = smooth01(u / 0.33) - swing;
      const followThrough = swing - smooth01((u - 0.58) / 0.38);
      const pitch = -2.95 * windUp + 0.38 * followThrough;
      fb.armL.rotation.x = pitch;
      fb.armR.rotation.x = pitch;
      fb.legL.rotation.x = 0.16;
      fb.legR.rotation.x = -0.18;
      fb.torsoPivot.rotation.x = -windUp * 0.22 + 0.28 * followThrough;
      fb.torsoPivot.rotation.z = 0.0;
    } else if (clipKey === 'smash_dam') {
      const slam = Math.sin(cyc * 1.45);
      const heave = slam > 0 ? slam * 1.85 : slam * 0.55;
      fb.armL.rotation.x = -1.1 - heave;
      fb.armR.rotation.x = -1.1 - heave * 0.92;
      fb.legL.rotation.x = 0.14;
      fb.legR.rotation.x = -0.14;
      fb.torsoPivot.position.y += Math.max(0, -slam) * 0.12;
      fb.torsoPivot.rotation.x = 0.18 - heave * 0.14;
      fb.torsoPivot.rotation.z = Math.cos(cyc * 0.7) * 0.05;
    } else {
      // Majestic breathing idle sway
      const sway = Math.sin(nowT * 0.9 + ent.phase);
      fb.legL.rotation.x = 0.0;
      fb.legR.rotation.x = 0.0;
      fb.armL.rotation.x = sway * 0.08;
      fb.armR.rotation.x = -sway * 0.08;
      fb.torsoPivot.rotation.x = 0.02 + sway * 0.03;
      fb.torsoPivot.rotation.z = Math.cos(nowT * 0.7 + ent.phase) * 0.025;
    }
    // Swinging both straight legs shortens their vertical reach.
    const stance = Math.min(Math.abs(fb.legL.rotation.x), Math.abs(fb.legR.rotation.x));
    fb.root.position.y = hipY * (Math.cos(stance) - 1);
  }

  function update(dt) {
    if (!active || disposed) return;
    const safeDt = Math.min(0.1, Math.max(0.0, Number.isFinite(dt) ? dt : 0.016));
    modeElapsed += safeDt;
    const nowT = modeElapsed;
    clockU.value = nowT;

    // -----------------------------------------------------------------
    // 1. UPDATE ALL 61 ENTS (TERRAIN-LOCKED MARCH, MIXERS & FOOTFALLS)
    // -----------------------------------------------------------------
    for (let i = 0; i < roster.length; i++) {
      const ent = roster[i];
      if (mode !== 'march') {
        if (mode === 'siege' && ent.throwSlot) {
          const slot = ent.throwSlot;
          slot.time = Math.max(0, modeElapsed + slot.offset) % slot.cycleDur;
          const action = ent.actions?.throw_boulder;
          if (action) action.time = slot.time / slot.cycleDur * action.getClip().duration;
        }
        if (ent.mixer) ent.mixer.update(safeDt);
        updateFallbackPose(ent, desiredClipForEnt(ent, mode), nowT);
      }

      if (mode === 'march') {
        // Keep the wedge and seeded lanes. Longer legs cover more ground per
        // beat, and each marcher eases in and out of pace independently.
        const stride = ent.marchStride;
        const pace = lerp(ent.walkSpeed, stride * 0.48 * ent.animSpeed, 0.58);
        const travel = safeDt * pace * (1 + 0.09 * Math.sin(modeElapsed * 0.73 + ent.phase));
        ent.marchCurS += travel;
        const wrapMax = ent.id === 0 ? 78.0 : (ent.marchLat < -40.0 ? 28.0 : 72.0);
        const wrapMin = ent.id === 0 ? -36.0 : -355.0;
        const wrapped = ent.marchCurS > wrapMax;
        if (wrapped) {
          ent.marchCurS = wrapMin + (ent.marchCurS - wrapMax);
        }

        const distance = ent.marchCurS - ent.marchS0;
        const cycles = distance / stride + ent.phase / (2 * Math.PI);
        const phase = cycles - Math.floor(cycles);
        const angle = phase * 2 * Math.PI;
        const swing = Math.sin(angle);
        const load = Math.cos(angle);
        const walk = ent.actions?.walk;
        if (walk) {
          // Sample by distance even on a late GLB swap. Advance mixer fades
          // normally and leave the action's playback rate intact for other modes.
          const rate = walk.timeScale;
          walk.time = phase * walk.getClip().duration;
          walk.timeScale = 0;
          ent.mixer.update(safeDt);
          walk.timeScale = rate;
        }

        // Slow the root as each foot reaches forward, then pass over the
        // planted foot faster at mid-stance. Face the tangent of this lane.
        const along = ent.marchCurS + stride * 0.033 * Math.sin(2 * angle);
        const bend = 0.095 * ent.animSpeed;
        const heading = distance * bend + ent.phase;
        const width = i === 0 ? 0.45 : 1.25;
        const lat = ent.marchLat + width * (Math.sin(heading) - Math.sin(ent.phase));
        ent.curX = MARCH_ORIGIN_X + MARCH_DIR_X * along + MARCH_RIGHT_X * lat;
        ent.curZ = MARCH_ORIGIN_Z + MARCH_DIR_Z * along + MARCH_RIGHT_Z * lat;
        ent.curYaw = MARCH_BASE_YAW - Math.atan(width * bend * Math.cos(heading));

        const sy = Math.sin(ent.curYaw), cy = Math.cos(ent.curYaw);
        const reach = stride * 0.25 * swing;
        let stance = ent.marchStance;
        // The skinned walk already lowers the sole at contact. Compensate
        // for that dip instead of adding the procedural rig's hip drop.
        let soleY = (0.025 + 0.014 * swing * swing) * ent.scale;
        const fb = ent.fallback;
        if (fb?.root.visible) {
          const leg = fb.legR.position.y * ent.scale;
          const pitch = Math.asin(reach / leg);
          stance = fb.legR.position.x * ent.scale;
          fb.root.position.y = 0; // March applies leg shortening in soleY below.
          fb.legL.rotation.x = pitch;
          fb.legR.rotation.x = -pitch;
          fb.armL.rotation.x = -0.34 * swing;
          fb.armR.rotation.x = 0.34 * swing;
          fb.torsoPivot.position.y = fb.legR.position.y - 0.085 * swing * swing;
          fb.torsoPivot.rotation.set(0.055, 0, 0.045 * load);
          soleY = leg * (Math.cos(pitch) - 1) + stance * Math.abs(Math.sin(pitch)) - 0.025;
        }

        // Project both soles onto the actual slope, allowing the recovering
        // foot to clear it. Keep the trunk low through the transfer of weight.
        const dx = cy * stance + sy * reach;
        const dz = -sy * stance + cy * reach;
        const rightY = ent.marchGround(ent.curX + dx, ent.curZ + dz);
        const leftY = ent.marchGround(ent.curX - dx, ent.curZ - dz);
        const lift = 0.15 * ent.scale;
        ent.curY = Math.max(rightY + Math.min(0, swing) * lift, leftY - Math.max(0, swing) * lift) + soleY;
        ent.container.position.set(ent.curX, ent.curY, ent.curZ);
        ent.container.rotation.set(0.022 * swing * swing, ent.curYaw, 0.018 * load, 'YXZ');

        // Contacts are at 1/4 and 3/4 of the walk, not the passing pose.
        const beat = cycles * 2 - 0.5;
        if (!wrapped && Math.floor(beat) !== Math.floor(beat - 2 * travel / stride)
            && ent.marchCurS > -135 && (i < 26 || (i & 1) === 0)) {
          const side = swing > 0 ? 1 : -1;
          const kick = 0.45 + 0.14 * Math.sin(ent.phase + angle);
          puffs.emit(
            ent.curX + dx * side, (side > 0 ? rightY : leftY) + 0.045, ent.curZ + dz * side,
            cy * side * kick - sy * 0.55, 0.24, -sy * side * kick - cy * 0.55,
            (i === 0 ? 1.7 : 1.24) * ent.scale, false, clockU.value,
          );
        }
      } else if (mode === 'siege') {
        // Subtle siege body recoil / weight shift while grounded
        const sway = ent.throwSlot ? 0 : Math.sin(nowT * 1.4 + ent.phase) * 0.04;
        ent.container.rotation.set(0, ent.curYaw + sway, 0);
      } else {
        // Flood mode: Treebeard & wading Ents subtly brace against swirling currents
        const sway = Math.sin(nowT * 1.1 + ent.phase) * 0.05;
        ent.container.rotation.set(0, ent.curYaw + sway, 0);
      }
    }

    // -----------------------------------------------------------------
    // 2. SIEGE MODE: HAND RELEASE, BALLISTIC FLIGHT AND CAPSTONE IMPACT
    // -----------------------------------------------------------------
    if (mode === 'siege') {
      let visible = 0;
      for (let b = 0; b < throwers.length; b++) {
        const ent = throwers[b];
        const slot = ent.throwSlot;
        const age = slot.time - slot.release;
        const sinceHit = age - slot.flightDur;
        if (sinceHit >= 0) {
          // Cross the contact time once, even if the frame straddles it.
          if (sinceHit < safeDt) {
            const birth = clockU.value - sinceHit;
            const dx = Math.sin(b * 3.1), dz = Math.cos(b * 2.7);
            puffs.emit(ent.throwTargetX, ent.throwTargetY, ent.throwTargetZ,
              dx * 4.5, 5.2, dz * 4.5, 7.2, true, birth);
            puffs.emit(ent.throwTargetX, ent.throwTargetY, ent.throwTargetZ,
              -dx * 3.2, 3.8, -dz * 3.2, 5.6, true, birth);
          }
          continue;
        }

        if (age <= 0 || age < safeDt) {
          // Read the posed palm after the mixer. The fallback pivots at the shoulder.
          if (ent.glbRoot && slot.hand) {
            slot.hand.localToWorld(tmpPos.set(0, 0.22, 0));
          } else {
            const reach = SPECIES_BY_KEY[ent.speciesKey].height * 0.44;
            ent.fallback.armL.localToWorld(tmpPos.set(0, -reach, 0));
          }
          group.worldToLocal(tmpPos);
          tmpPos.y += slot.radius * 0.42;
          if (age <= 0) slot.start.copy(tmpPos);
          else slot.start.lerp(tmpPos, 1 - age / safeDt);
        }

        // Freeze the launch point while the arm follows through. The stone's
        // bottom meets the cap at flightDur, with constant downward acceleration.
        const flight = Math.max(0, age);
        const f = flight / slot.flightDur;
        tmpPos.set(
          lerp(slot.start.x, ent.throwTargetX, f),
          lerp(slot.start.y, ent.throwTargetY + slot.radius, f) + 12 * flight * (slot.flightDur - flight),
          lerp(slot.start.z, ent.throwTargetZ, f),
        );
        tmpEuler.set(flight * slot.spinX, ent.curYaw + flight * slot.spinY, flight * slot.spinZ);
        tmpQuat.setFromEuler(tmpEuler);
        tmpScale.setScalar(slot.radius);
        tmpMat.compose(tmpPos, tmpQuat, tmpScale);
        boulders.mesh.setMatrixAt(visible++, tmpMat);
      }
      boulders.mesh.count = visible;
      boulders.mesh.instanceMatrix.needsUpdate = true;
    }

    // -----------------------------------------------------------------
    // 3. GREAT DAM MASONRY RUBBLE & TIMBER SPLINTERS (SIEGE + FLOOD)
    // -----------------------------------------------------------------
    if (mode === 'siege' || (mode === 'flood' && (modeElapsed <= debris.burstDuration || debris.mesh.count > 0))) {
      const isFlood = mode === 'flood';
      let live = 0;
      for (let i = 0; i < debris.count; i++) {
        const elapsed = modeElapsed - debris.age[i];
        if (elapsed < 0) continue;
        const t = isFlood ? elapsed : elapsed % debris.life[i];
        const remaining = debris.flight[i] - t;
        if (t === 0 || remaining <= 0) continue;

        // A launch always starts at the wall, even after a long frame or a mode switch.
        const fadeSc = smooth01(t / 0.09) * smooth01(remaining / 0.12);
        tmpPos.set(
          debris.px[i] + debris.vx[i] * t,
          debris.py[i] + (debris.vy[i] - 0.5 * debris.gravity * t) * t,
          debris.pz[i] + debris.vz[i] * t,
        );
        tmpEuler.set(debris.rx[i] + debris.avx[i] * t, debris.ry[i] + debris.avy[i] * t, debris.rz[i]);
        tmpQuat.setFromEuler(tmpEuler);
        tmpScale.set(debris.sx[i] * fadeSc, debris.sy[i] * fadeSc, debris.sz[i] * fadeSc);
        tmpMat.compose(tmpPos, tmpQuat, tmpScale);
        debris.mesh.setMatrixAt(live++, tmpMat);
      }
      debris.mesh.count = live;
      debris.mesh.visible = live > 0;
      if (live > 0) debris.mesh.instanceMatrix.needsUpdate = true;
    }

    // -----------------------------------------------------------------
    // 4. "RELEASE THE RIVER!" FLOOD SURGE & QUENCHING FURNACE STEAM
    // -----------------------------------------------------------------
    if (mode === 'flood') {
      // Immediate dramatic breach cataract (0.12) surging down the gorge over 8s -> 2.42m deep flood basin!
      const prog = lerp(0.12, 1.0, smooth01(modeElapsed / 8.0));
      floodWater.floodProgressU.value = prog;
      // Courtyard flood level rises from y = -0.35m -> +2.42m as water pours through the NW breach!
      const basinFill = smooth01((modeElapsed - 1.8) / 9.0);
      floodWater.floodLevelU.value = lerp(-0.35, 2.42, basinFill);
      steam.updateFlood(modeElapsed, prog, floodWater.floodLevelU.value);
    } else if (mode === 'siege') {
      steam.mesh.visible = false;
      steam.steamIntensityU.value = 0;
    }
  }

  function frameCamera(camera) {
    // The action clock stops with the simulation during shader compilation.
    // A manual navigation gesture returns camera ownership to the player.
    if (!active) return;
    if (mode === 'march') {
      const lead = roster[0];
      const x = lead.curX - 14, z = lead.curZ - 21;
      camera.position.set(x, lead.marchGround(x, z) + 3.1, z);
      camera.lookAt(lead.curX + 1, lead.curY + 3.4, lead.curZ + 2);
    } else if (mode === 'siege') {
      const sweep = smooth01(modeElapsed / 8);
      camera.position.set(65 + 18 * sweep, 6.5 + 14 * sweep, 619 - 9 * sweep);
      camera.lookAt(43 - 24 * sweep, 7.5 + 6 * sweep, 585);
    } else if (modeElapsed < 3.65) {
      const pull = smooth01(modeElapsed / 3.65);
      camera.position.set(583 - 25 * pull, 112 + 23 * pull, -475 + 35 * pull);
      camera.lookAt(681 - 12 * pull, 86 - 9 * pull, -599 + 18 * pull);
    } else {
      // Cut downstream when the bore clears the arch. Pull up above the
      // quarries so the expanding front and successive steam plumes read.
      const s = smooth01((modeElapsed - 3.65) / 6.7);
      camera.position.set(163 - 410 * s, 88 + 206 * s, -282 + 462 * s);
      camera.lookAt(274 - 218 * s, 8, -479 + 475 * s);
    }
  }

  function getCameraPresets() {
    return {
      EntsMarch: {
        pos: ENTS_CAMERA_PRESETS.EntsMarch.pos.slice(),
        look: ENTS_CAMERA_PRESETS.EntsMarch.look.slice(),
        fov: ENTS_CAMERA_PRESETS.EntsMarch.fov,
        speed: ENTS_CAMERA_PRESETS.EntsMarch.speed,
      },
      EntsSiege: {
        pos: ENTS_CAMERA_PRESETS.EntsSiege.pos.slice(),
        look: ENTS_CAMERA_PRESETS.EntsSiege.look.slice(),
        fov: ENTS_CAMERA_PRESETS.EntsSiege.fov,
        speed: ENTS_CAMERA_PRESETS.EntsSiege.speed,
      },
      DamBreach: {
        pos: ENTS_CAMERA_PRESETS.DamBreach.pos.slice(),
        look: ENTS_CAMERA_PRESETS.DamBreach.look.slice(),
        fov: ENTS_CAMERA_PRESETS.DamBreach.fov,
        speed: ENTS_CAMERA_PRESETS.DamBreach.speed,
      },
    };
  }

  function dispose() {
    if (disposed) return;
    disposed = true;
    active = false;
    group.visible = false;

    for (const [key, resources] of speciesResources) releaseSpecies(key, resources);
    speciesResources.clear();
    for (const d of fallbackPack.sharedDisposables) {
      if (d && typeof d.dispose === 'function') d.dispose();
    }

    puffs.geo.dispose();
    puffs.mat.dispose();
    boulders.geo.dispose();
    boulders.mat.dispose();
    debris.geo.dispose();
    debris.mat.dispose();
    floodWater.torrentGeo.dispose();
    floodWater.torrentMat.dispose();
    floodWater.basinGeo.dispose();
    floodWater.basinMat.dispose();
    steam.geo.dispose();
    steam.mat.dispose();

    if (group.parent) group.parent.remove(group);
  }

  return {
    group,
    setActive,
    setMode,
    get floodProgress() { return floodWater.floodProgressU.value; },
    get floodLevel() { return floodWater.floodLevelU.value; },
    isActive: () => active,
    getMode: () => mode,
    update,
    getCameraPresets,
    frameCamera,
    dispose,
  };
}
