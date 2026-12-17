import { createTorchLod } from './torchLod.mjs';
// Nighttime Fire-Lab Torches & Dynamic Firelight System (WebGPU / TSL)
// Matches Shards of Stone's /fire-lab aesthetic (FLUID_FLAME_FIRE_PALETTE,
// cylindrical rising fluid flame cards, forged wrought-iron cages, rising
// ember sparks, ground glow, and a fixed pool of source-bound point lights).
import { THREE } from '../vendor/crossing-cf7c979f.mjs';
import { unitRoll } from './armyUnits.mjs';
import { formationAnchor, TICKS_PER_METRE, FORMATION_CAPACITY, FORMATION_WIDTH } from './musterFormation.mjs';
import { normalizeTorchDensity, TORCH_DENSITY } from './torchDensity.mjs';

const {
  Fn, If, uniform, float, uint, vec2, vec3, vec4, color, mix, max, min, clamp, smoothstep, select,
  sin, cos, abs, length, exp, fract, atan, dot, mx_noise_float, varying, varyingProperty,
  positionLocal, positionWorld, normalWorld, cameraPosition, uv, instancedBufferAttribute,
} = THREE.TSL;

/** Cinema /fire-lab display-space fire palette: incandescent #fff3cc core, vivid #ff7b1a mid-tongues, deep #9c1b06 crimson tips. */
export const FLUID_FLAME_FIRE_PALETTE = Object.freeze({
  core: [1.85, 1.66, 1.12],
  mid: [1.48, 0.46, 0.048],
  tip: [0.66, 0.055, 0.007],
  smoke: [0.18, 0.16, 0.15],
});

// =====================================================================
// DETERMINISTIC PRNG & SELF-CONTAINED GEOMETRY MERGER
// =====================================================================
function makeRng(seed) {
  let s = seed | 0;
  return () => {
    s = (s * 16807) % 2147483647;
    if (s <= 0) s += 2147483646;
    return s / 2147483647;
  };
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

const _upAxis = new THREE.Vector3(0, 1, 0);
const _strutDir = new THREE.Vector3();
const _strutQ = new THREE.Quaternion();
const _strutM = new THREE.Matrix4();
const _strutOne = new THREE.Vector3(1, 1, 1);

function addStrut(parts, p0, p1, rBot, rTop, segs = 5) {
  _strutDir.subVectors(p1, p0);
  const len = _strutDir.length();
  if (len < 1e-4) return;
  const g = new THREE.CylinderGeometry(rTop, rBot, len, segs, 1);
  g.translate(0, len * 0.5, 0);
  _strutQ.setFromUnitVectors(_upAxis, _strutDir.normalize());
  _strutM.compose(p0, _strutQ, _strutOne);
  g.applyMatrix4(_strutM);
  parts.push(g);
}

/**
 * Forged wrought-iron caged wooden torch geometry rooted at flame origin (0, 0, 0):
 * charred shaft extends down to y = -1.25m, flared wrought-iron fire basket rises to y = +0.18m.
 */
function buildIronCagedTorchGeo() {
  const parts = [];
  // Tapered charred dark wooden shaft (hand grip at y = -1.15 up to socket at y = -0.10)
  const shaft = new THREE.CylinderGeometry(0.042, 0.028, 1.16, 6, 1);
  shaft.translate(0, -0.68, 0);
  parts.push(shaft);

  // Forged iron socket collar + grip band
  const collar = new THREE.CylinderGeometry(0.058, 0.048, 0.12, 6, 1);
  collar.translate(0, -0.12, 0);
  parts.push(collar);

  const grip = new THREE.CylinderGeometry(0.040, 0.036, 0.28, 6, 1);
  grip.translate(0, -0.78, 0);
  parts.push(grip);

  // Flared hollow forged-iron cup (bottom cup cradling the glowing coal bed)
  const cup = new THREE.CylinderGeometry(0.125, 0.052, 0.22, 8, 1, true);
  cup.translate(0, -0.01, 0);
  parts.push(cup);

  // Top forged iron rim ring
  const rim = new THREE.TorusGeometry(0.132, 0.016, 5, 10);
  rim.rotateX(Math.PI * 0.5);
  rim.translate(0, 0.14, 0);
  parts.push(rim);

  // 4 wrought-iron fire-basket cage bars flaring outward around the coal bed
  for (let i = 0; i < 4; i++) {
    const a = (i / 4) * Math.PI * 2 + Math.PI * 0.25;
    const c = Math.cos(a);
    const s = Math.sin(a);
    addStrut(
      parts,
      new THREE.Vector3(c * 0.052, -0.11, s * 0.052),
      new THREE.Vector3(c * 0.145, 0.18, s * 0.145),
      0.012,
      0.009,
      4,
    );
  }

  // 3 short charred fuel stubs poking up inside the open iron basket
  for (let i = 0; i < 3; i++) {
    const a = (i / 3) * Math.PI * 2 + 0.4;
    const c = Math.cos(a);
    const s = Math.sin(a);
    addStrut(
      parts,
      new THREE.Vector3(c * 0.025, -0.02, s * 0.025),
      new THREE.Vector3(c * 0.072, 0.14 + (i % 2) * 0.03, s * 0.072),
      0.022,
      0.015,
      4,
    );
  }

  return mergeGeos(parts);
}

// One 3 m search cell spans the brightest part of a carried flame's pool
// plus the lateral offset of its bowl. A formation marches as one, so only
// a new packed layout needs a new grid. Keep IDs, not frozen world positions.
const SHADOW_NEIGHBOURS = 6;
export function indexTorchCasters(layout) {
  const cellSize = 3;
  const centre = Math.ceil(32768 / TICKS_PER_METRE / cellSize) + 1;
  const side = centre * 2;
  const heads = new Int32Array(side * side).fill(-1);
  const next = new Int32Array(layout.count);
  const cell = (x, z) => centre + Math.floor(x / cellSize) + (centre + Math.floor(z / cellSize)) * side;
  for (let id = 0; id < layout.count; id++) {
    const { x, z } = formationAnchor(layout, id);
    const bin = cell(x, z);
    next[id] = heads[bin];
    heads[bin] = id;
  }
  const distances = new Float64Array(SHADOW_NEIGHBOURS);
  return (bearer, out, offset = 0) => {
    out.fill(-1, offset, offset + SHADOW_NEIGHBOURS);
    distances.fill(cellSize * cellSize);
    const home = cell(bearer.x, bearer.z);
    for (let row = -side; row <= side; row += side) {
      for (let col = -1; col <= 1; col++) {
        for (let id = heads[home + row + col]; id !== -1; id = next[id]) {
          if (id === bearer.soldierId) continue;
          const { x, z } = formationAnchor(layout, id);
          const d2 = (x - bearer.x) ** 2 + (z - bearer.z) ** 2;
          let j = SHADOW_NEIGHBOURS - 1;
          if (d2 >= distances[j]) continue;
          while (j > 0 && d2 < distances[j - 1]) {
            distances[j] = distances[j - 1];
            out[offset + j] = out[offset + j - 1];
            j--;
          }
          distances[j] = d2;
          out[offset + j] = id;
        }
      }
    }
  };
}

// =====================================================================
// REUSABLE WEBGPU TSL TORCH & DYNAMIC FIRELIGHT SYSTEM
// Shared by the courtyard and the march.
// =====================================================================
export function createTorchSystem({
  torches,
  clock,
  emberCount = 360,
  lightPoolSize = 4,
  lightDistance = 38,
  lightDecay = 1.52,
  lightBaseIntensity = 48,
  groundGlowScale = 0.55,
  windVec = [-0.20, 0.08],
  marchPosNodeFn = null, // Optional TSL Fn(aRoot, aMarch, clock) -> vec3 worldRoot for moving march torches!
  marchGroundYFn = null, // Optional TSL Fn(aShape, aMarch, clock) -> float groundY for moving march torches!
  soldierTorchPosNodeFn = null, // Optional TSL Fn(aSoldierId, aRoot, clock) -> vec4(worldX, worldY, worldZ, vis) for live GPU army torchbearers!
  soldierGroundYNodeFn = null, // Optional TSL Fn(xz) -> float groundY for army torch ground-glow pools & spark surface alignment!
  poolShadows = null,
  fixtureCount = null, // Optional cap on static iron cage fixtures (e.g. architectural landmarks ONLY; army torchbearers carry real Tripo torches!)
  compactCount = null,
  frontCount = null,
}) {
  const n = torches.length;
  const maxFixtures = fixtureCount != null ? Math.min(n, fixtureCount) : n;
  const group = new THREE.Group();
  group.name = 'FireLabTorchSystem';
  // Keep `group.visible = true` ALWAYS so its PointLights stay registered in WebGPU LightsNode
  // (intensity = 0 in daylight -> ZERO scene-wide PBR shader recompilation when toggling Dusk/Night!).
  // Toggle ONLY `visualGroup.visible` for the instanced flame/spark/glow meshes.
  const visualGroup = new THREE.Group();
  visualGroup.name = 'FireLabTorchVisuals';
  visualGroup.visible = false;
  group.add(visualGroup);

  const intensityU = uniform(0.0);
  const windXU = uniform(windVec[0]);
  const windZU = uniform(windVec[1]);

  // Pack per-torch instanced buffers
  const rootsArr = new Float32Array(n * 4);  // worldX, worldY (flame root), worldZ, phase
  const shapesArr = new Float32Array(n * 4); // flameWidth, flameHeight, groundY, flickerSpeed
  const marchArr = new Float32Array(n * 4);  // curveS, lateral, scale, tilt (used when marchPosNodeFn is provided)
  const soldierIdsArr = new Float32Array(n); // >= 0: live GPU soldier ID; < 0: static landmark brazier

  for (let i = 0; i < n; i++) {
    const t = torches[i];
    rootsArr[i * 4 + 0] = t.x;
    rootsArr[i * 4 + 1] = t.y;
    rootsArr[i * 4 + 2] = t.z;
    rootsArr[i * 4 + 3] = t.phase ?? (i * 1.6180339) % 1.0 * Math.PI * 2;

    const w = t.flameW ?? 0.76;
    const h = t.flameH ?? w * 2.12;
    shapesArr[i * 4 + 0] = w;
    shapesArr[i * 4 + 1] = h;
    shapesArr[i * 4 + 2] = t.groundY ?? 0.0;
    shapesArr[i * 4 + 3] = t.speed ?? (0.85 + ((i * 37) % 10) * 0.04);

    marchArr[i * 4 + 0] = t.curveS ?? 0.0;
    marchArr[i * 4 + 1] = t.lateral ?? 0.0;
    marchArr[i * 4 + 2] = t.scale ?? 1.0;
    marchArr[i * 4 + 3] = t.tilt ?? 0.0;

    soldierIdsArr[i] = t.soldierId ?? -1;
  }

  const identityM = new THREE.Matrix4();
  const rootAttrBuf = new THREE.InstancedBufferAttribute(rootsArr, 4);
  const shapeAttrBuf = new THREE.InstancedBufferAttribute(shapesArr, 4);
  const marchAttrBuf = new THREE.InstancedBufferAttribute(marchArr, 4);
  const soldierIdAttrBuf = new THREE.InstancedBufferAttribute(soldierIdsArr, 1);

  const aRoot = instancedBufferAttribute(rootAttrBuf);
  const aShape = instancedBufferAttribute(shapeAttrBuf);
  const aMarch = instancedBufferAttribute(marchAttrBuf);
  const aSoldierId = instancedBufferAttribute(soldierIdAttrBuf);

  const liveDataNode = () => {
    if (soldierTorchPosNodeFn) {
      const sold = soldierTorchPosNodeFn(aSoldierId, aRoot, clock).toVar();
      const isSold = aSoldierId.greaterThanEqual(0.0);
      return vec4(
        select(isSold, sold.xyz, aRoot.xyz),
        select(isSold, sold.w, float(1.0)),
      ).toVar();
    }
    return vec4(marchPosNodeFn ? marchPosNodeFn(aRoot, aMarch, clock) : aRoot.xyz, float(1.0)).toVar();
  };
  const liveGroundYNode = (xzNode = null) => {
    if (soldierTorchPosNodeFn) {
      const soldGY = (soldierGroundYNodeFn && xzNode) ? soldierGroundYNodeFn(xzNode) : float(0.0);
      return select(aSoldierId.greaterThanEqual(0.0), soldGY, aShape.z);
    }
    return marchGroundYFn ? marchGroundYFn(aShape, aMarch, clock) : aShape.z;
  };

  // -----------------------------------------------------------------
  // 1. INSTANCED IRON-CAGED TORCH FIXTURES (1 draw call — landmarks only when fixtureCount is set!)
  // -----------------------------------------------------------------
  const fixtureGeo = buildIronCagedTorchGeo();
  const fixtureMat = new THREE.MeshStandardNodeMaterial({
    roughness: 0.68,
    metalness: 0.58,
    side: THREE.DoubleSide,
  });

  if (marchPosNodeFn) {
    // GPU-driven marching placement so torches stay locked to marching Uruk-hai hands!
    const rootPos = liveDataNode().xyz;
    const sc = aMarch.z;
    const tilt = aMarch.w;
    const lp = positionLocal;
    const tilted = vec3(
      lp.x.add(lp.y.mul(sin(tilt))),
      lp.y.mul(cos(tilt)),
      lp.z,
    ).mul(sc);
    fixtureMat.positionNode = rootPos.add(tilted);
  }
  const cageMask = smoothstep(float(-0.14), float(0.02), positionLocal.y);
  const baseMetal = mix(color(0x231711), color(0x2c3038), cageMask);
  fixtureMat.colorNode = baseMetal;
  const cupBounce = smoothstep(float(-0.10), float(0.16), positionLocal.y).mul(intensityU);
  const innerRimGlow = smoothstep(float(0.02), float(0.17), positionLocal.y).mul(intensityU);
  const cupFlick = sin(clock.mul(9.2).add(aRoot.w)).mul(0.12)
    .add(sin(clock.mul(17.6).add(aRoot.w.mul(2.3))).mul(0.06))
    .add(0.86);
  fixtureMat.emissiveNode = mix(vec3(0.95, 0.22, 0.02), vec3(1.55, 0.52, 0.06), innerRimGlow)
    .mul(cupBounce)
    .mul(cupFlick)
    .mul(0.68);

  const fixtureInst = new THREE.InstancedMesh(fixtureGeo, fixtureMat, Math.max(1, maxFixtures));
  const m = new THREE.Matrix4();
  const q = new THREE.Quaternion();
  const vPos = new THREE.Vector3();
  const vSc = new THREE.Vector3();
  const eul = new THREE.Euler();
  for (let i = 0; i < maxFixtures; i++) {
    if (marchPosNodeFn) {
      fixtureInst.setMatrixAt(i, identityM);
    } else {
      const t = torches[i];
      const sc = t.scale ?? 1.0;
      eul.set(t.tiltX ?? 0, t.yaw ?? 0, t.tiltZ ?? 0);
      q.setFromEuler(eul);
      vPos.set(t.x, t.y, t.z);
      vSc.setScalar(sc);
      fixtureInst.setMatrixAt(i, m.compose(vPos, q, vSc));
    }
  }
  fixtureInst.count = maxFixtures;
  fixtureInst.frustumCulled = false;
  fixtureInst.castShadow = false;
  fixtureInst.receiveShadow = true;
  if (maxFixtures > 0) visualGroup.add(fixtureInst);

  // -----------------------------------------------------------------
  // 2. SOFT GLOWING CHARRED-COAL / EMBER CORE INSIDE EVERY TORCH BOWL (1 draw call)
  // Ultra-lean 4-vertex camera-facing billboard (25x fewer vertices than a sphere!)
  // with smooth radial incandescent coal core tucked into the charred burlap bowl.
  // -----------------------------------------------------------------
  const coreGeo = new THREE.PlaneGeometry(0.21, 0.21);
  const coreMat = new THREE.MeshBasicNodeMaterial({
    transparent: true,
    depthWrite: false,
    depthTest: true,
    blending: THREE.AdditiveBlending,
    side: THREE.DoubleSide,
    fog: false,
  });
  {
    const vCoreMeta = varyingProperty('vec3', 'torchCoreMeta');
    coreMat.positionNode = Fn(() => {
      const liveData = liveDataNode().toVar();
      const rootPos = liveData.xyz.toVar();
      const visMask = liveData.w;
      const dist = length(cameraPosition.sub(rootPos)).max(0.001).toVar();
      // Use a camera-facing ember, even looking straight down. At range a
      // 15 cm coal bed can cover less than one sample on a wide lens.
      const rightC = THREE.TSL.cameraWorldMatrix.element(0).xyz;
      const upC = THREE.TSL.cameraWorldMatrix.element(1).xyz;
      const physical = aMarch.z.mul(0.21);
      const projected = THREE.TSL.viewportSize.y.mul(THREE.TSL.cameraProjectionMatrix.element(1).y);
      const minWidth = min(dist.mul(9.0).div(max(projected, 1)), 2.8);
      const width = marchPosNodeFn ? physical : max(physical, minWidth);
      const sc = width.div(0.21).mul(smoothstep(0.0, 0.18, intensityU)).mul(visMask);
      const distant = smoothstep(physical, physical.mul(2.5), width);
      const dFade = exp(dist.mul(-0.00055));
      const corePulseV = sin(clock.mul(10.5).add(aRoot.w)).mul(0.11)
        .add(sin(clock.mul(19.3).add(aRoot.w.mul(2.7))).mul(0.06))
        .add(0.88);
      vCoreMeta.assign(vec3(intensityU.mul(dFade).mul(visMask), corePulseV, distant));
      const coreCenter = rootPos.add(vec3(0.0, distant.mul(0.12).sub(0.025), 0.0));
      return coreCenter
        .add(rightC.mul(positionLocal.x.mul(sc)))
        .add(upC.mul(positionLocal.y.mul(sc)));
    })();

    const cUv = uv().sub(0.5).mul(2.0);
    const cR2 = cUv.x.mul(cUv.x).add(cUv.y.mul(cUv.y));
    const softRad = smoothstep(1.0, 0.05, length(cUv)).pow(mix(float(1.65), float(0.96), vCoreMeta.z));
    const emberCol = mix(
      vec3(1.58, 0.50, 0.055),
      vec3(2.25, 1.98, 1.32),
      exp(cR2.mul(-3.2)),
    )
      .mul(vCoreMeta.y)
      .mul(softRad);
    const vis = vCoreMeta.x;
    const warmth = mix(vec3(1.0), vec3(1.0, 0.67, 0.34), vCoreMeta.z);
    coreMat.colorNode = vec4(emberCol.mul(warmth).mul(vis), softRad.mul(vis).mul(0.94));
  }
  const coreInst = new THREE.InstancedMesh(coreGeo, coreMat, n);
  for (let i = 0; i < n; i++) coreInst.setMatrixAt(i, identityM);
  coreInst.frustumCulled = false;
  coreInst.renderOrder = 5;
  visualGroup.add(coreInst);

  // -----------------------------------------------------------------
  // 3. WEBGPU TSL PROCEDURAL VOLUMETRIC FLUID FLAME CARDS (1 draw call!)
  // Upright cylindrical billboard tilted slightly toward camera, cinema
  // fire-lab blackbody palette (#fff3cc -> #ff7b1a -> #9c1b06) + wind-sheared
  // turbulent flame licks & premultiplied curling smoke!
  // -----------------------------------------------------------------
  const cardGeo = new THREE.PlaneGeometry(1, 1, 1, 2);
  cardGeo.translate(0, 0.5, 0); // x in [-0.5, 0.5], y in [0, 1]

  const flameMat = new THREE.MeshBasicNodeMaterial({
    transparent: true,
    depthWrite: false,
    depthTest: true,
    side: THREE.DoubleSide,
    fog: false,
    blending: THREE.CustomBlending,
    blendSrc: THREE.OneFactor,
    blendDst: THREE.OneMinusSrcAlphaFactor,
    blendEquation: THREE.AddEquation,
  });

  {
    // Wrap ALL vertex math inside Fn(() => ...) with explicit .toVar() + varyingProperty
    // so liveDataNode() executes ONCE per vertex instead of 14x exponential TSL inlining!
    const vFlameMeta = varyingProperty('vec4', 'torchFlameMeta');
    flameMat.positionNode = Fn(() => {
      const liveData = liveDataNode().toVar();
      const rootPos = liveData.xyz.toVar();
      const visMask = liveData.w;
      const phase = aRoot.w;
      const width = aShape.x;
      const height = aShape.y;
      const flkSpeed = aShape.w;

      const toCam = cameraPosition.sub(rootPos).toVar();
      const camDist = length(toCam).max(0.001).toVar();
      const viewDir = toCam.div(camDist);

      const horiz = vec2(toCam.x, toCam.z).toVar();
      const horizLen = length(horiz).max(0.001).toVar();
      const fwdXZ = horiz.div(horizLen).toVar();
      const rightAxis = vec3(fwdXZ.y, float(0.0), fwdXZ.x.negate()).toVar();

      const pitch = atan(max(toCam.y, float(0.0)), horizLen);
      const tilt = min(float(0.76), pitch.mul(0.54)).toVar();
      const upAxis = vec3(
        fwdXZ.x.negate().mul(sin(tilt)),
        cos(tilt),
        fwdXZ.y.negate().mul(sin(tilt)),
      ).toVar();

      const distBoost = clamp(camDist.sub(45.0).div(320.0), float(0.0), float(1.0)).mul(0.88).add(1.0);
      const activeScale = smoothstep(float(0.0), float(0.20), intensityU).mul(visMask);
      const wLive = width.mul(distBoost).mul(activeScale).toVar();
      const hLive = height.mul(distBoost).mul(activeScale).toVar();

      const gustWave = sin(clock.mul(1.85).add(rootPos.x.mul(0.08)).add(rootPos.z.mul(0.06)).add(phase)).mul(0.24)
        .add(cos(clock.mul(3.15).sub(rootPos.z.mul(0.09)).add(phase.mul(1.4))).mul(0.12))
        .add(1.0).toVar();
      const windProj = clamp(windXU.mul(rightAxis.x).add(windZU.mul(rightAxis.z)), float(-0.45), float(0.45));
      const gustShear = windProj.mul(gustWave).mul(0.55);

      const vNorm = positionLocal.y;
      const breath = sin(clock.mul(flkSpeed.mul(8.6)).add(phase.mul(1.3))).mul(0.055)
        .add(cos(clock.mul(flkSpeed.mul(14.2)).add(phase.mul(2.5))).mul(0.032))
        .add(1.0);
      const whip = sin(clock.mul(flkSpeed.mul(6.8)).add(phase).add(vNorm.mul(3.8))).mul(0.16)
        .add(cos(clock.mul(flkSpeed.mul(11.6)).add(phase.mul(1.7)).sub(vNorm.mul(5.4))).mul(0.075))
        .add(sin(clock.mul(flkSpeed.mul(17.4)).add(phase.mul(2.9)).add(vNorm.mul(7.2))).mul(0.03));
      const windBend = vNorm.pow(1.48);
      const windOffset = vec3(
        windXU.mul(gustWave).mul(windBend).mul(wLive).add(rightAxis.x.mul(whip.mul(windBend).mul(wLive))),
        float(0.0),
        windZU.mul(gustWave).mul(windBend).mul(wLive).add(rightAxis.z.mul(whip.mul(windBend).mul(wLive))),
      );

      const distFadeV = exp(camDist.mul(-0.00046));
      vFlameMeta.assign(vec4(intensityU.mul(distFadeV).mul(visMask), gustShear, phase, flkSpeed));

      const camNudge = min(width.mul(0.16), float(0.095));
      const placedRoot = rootPos.sub(vec3(0.0, float(0.08), 0.0)).add(viewDir.mul(camNudge));
      return placedRoot
        .add(rightAxis.mul(positionLocal.x.mul(wLive)))
        .add(upAxis.mul(vNorm.mul(hLive).mul(breath)))
        .add(windOffset);
    })();
    const visScale = vFlameMeta.x;
    const fGustShear = vFlameMeta.y;
    const fPhase = vFlameMeta.z;
    const fFlkSpeed = vFlameMeta.w;

    // Fragment: multi-octave upward-advected turbulent FBM + wind-sheared flame licks + curling smoke!
    const pUv = uv();
    const tAdv = clock.mul(fFlkSpeed.mul(3.55));
    const seedOff = fPhase.mul(7.13);
    const shearX = fGustShear.mul(pUv.y.pow(1.30));
    const uSheared = pUv.x.sub(shearX);

    // Octave 1: buoyant rising convective plume (accelerates & squeezes inward toward tip)
    const squeeze = float(1.0).add(pUv.y.mul(0.45));
    const p1 = vec3(
      uSheared.sub(0.5).mul(3.4).mul(squeeze).add(seedOff),
      pUv.y.mul(2.55).sub(tAdv),
      clock.mul(0.62).add(seedOff),
    );
    const n1 = mx_noise_float(p1);
    // Domain warp horizontal & vertical coordinates so tongues curl, pinch & shed organic licks!
    const warpAmt = smoothstep(float(0.04), float(0.62), pUv.y);
    const warpX = n1.mul(0.24).mul(warpAmt);
    const warpY = n1.mul(0.08).mul(warpAmt);

    // Octave 2: Kelvin-Helmholtz curling vortex tongues (2-octave fast WebGPU fire-lab noise)
    const p2 = vec3(
      uSheared.add(warpX).mul(6.8).add(seedOff.mul(1.3)),
      pUv.y.add(warpY).mul(5.4).sub(tAdv.mul(1.85)),
      clock.mul(1.12).sub(seedOff),
    );
    const n2 = mx_noise_float(p2);

    const fbm = n1.mul(0.58).add(n2.mul(0.42)).mul(0.5).add(0.5);
    // Sharp turbulent ridge accentuates leaping amber tongues & wind-sheared tip licks
    const lickRidge = float(1.0).sub(abs(n2)).pow(2.0);

    // Teardrop buoyant flame envelope: tight rounded base cradled inside burlap bowl, full warm belly, tapering tongues
    const cx = uSheared.sub(0.5).add(warpX.mul(0.64)).add(n2.mul(0.045).mul(warpAmt));
    const halfWidth = mix(float(0.31), float(0.055), smoothstep(float(0.15), float(0.92), pUv.y))
      .mul(smoothstep(float(0.0), float(0.20), pUv.y).mul(0.58).add(0.42));
    const radial = abs(cx).div(halfWidth.max(0.02));

    // Smooth feathered elliptical base alpha fade so fire erupts seamlessly out of the charred burlap rags!
    const baseCurve = cx.mul(cx).mul(0.68);
    const rootFade = smoothstep(baseCurve, baseCurve.add(float(0.22)).add(fbm.mul(0.05)), pUv.y);
    const edgeFade = rootFade
      .mul(smoothstep(float(0.0), float(0.07), pUv.x))
      .mul(smoothstep(float(0.0), float(0.07), float(1.0).sub(pUv.x)))
      .mul(smoothstep(float(0.0), float(0.09), float(1.0).sub(pUv.y)));

    // Heat field h with focused incandescent inner flame spine + turbulent leaping tongues
    const heightCool = smoothstep(float(0.97), float(0.13), pUv.y);
    const lickBoost = lickRidge.mul(0.24).mul(smoothstep(float(0.22), float(0.75), pUv.y));
    const tongueCarve = radial.sub(fbm.mul(0.74)).sub(lickBoost).add(pUv.y.mul(0.36));
    const bodyHeat = smoothstep(float(0.92), float(-0.20), tongueCarve).mul(heightCool);
    const coreCx = cx.mul(1.18);
    const coreHotspot = exp(coreCx.mul(coreCx).mul(-32.0).sub(pUv.y.sub(0.26).pow(2.0).mul(19.0)))
      .mul(float(0.68).add(fbm.mul(0.18)));
    // Warm molten coal-bed glow nestled at the burlap rim (uv.y ~ 0.08..0.20)
    const coalBaseGlow = exp(cx.mul(cx).mul(-36.0).sub(pUv.y.sub(0.13).pow(2.0).mul(52.0)))
      .mul(smoothstep(float(0.02), float(0.13), pUv.y))
      .mul(0.48);
    // Organic 3-harmonic per-torch chaotic flicker
    const flickerPulse = sin(clock.mul(fFlkSpeed.mul(11.3)).add(fPhase)).mul(0.085)
      .add(sin(clock.mul(fFlkSpeed.mul(19.7)).add(fPhase.mul(2.3))).mul(0.055))
      .add(cos(clock.mul(fFlkSpeed.mul(5.1)).add(fPhase.mul(0.7))).mul(0.04))
      .add(0.97);
    const h = bodyHeat.mul(1.20).add(coreHotspot).mul(flickerPulse).max(0.0);

    // Cinema Fire-Lab Blackbody Palette:
    //   peak white-gold core (#fff3cc) -> vivid amber-orange mid-tongues (#ff7b1a) -> deep crimson-ember tips (#9c1b06)
    const colWhiteCore = vec3(2.35, 2.14, 1.48);
    const colCore = vec3(...FLUID_FLAME_FIRE_PALETTE.core);
    const colMid = vec3(...FLUID_FLAME_FIRE_PALETTE.mid);
    const colTip = vec3(...FLUID_FLAME_FIRE_PALETTE.tip);
    const colSmoke = vec3(...FLUID_FLAME_FIRE_PALETTE.smoke);

    const softMask = smoothstep(float(0.07), float(0.38), h).mul(edgeFade);
    const midT = smoothstep(float(0.14), float(0.54), h);
    const coreT = smoothstep(float(0.56), float(0.98), h);
    const whiteCoreT = smoothstep(float(0.88), float(1.36), h)
      .mul(smoothstep(float(0.58), float(0.16), pUv.y));
    const age = clamp(pUv.y, float(0.0), float(1.0));

    let fireCol = mix(colTip, colMid, midT);
    // Accentuate vivid dancing #ff7b1a amber-orange ripples along leaping flame tongues
    fireCol = fireCol.add(colMid.mul(lickRidge.mul(0.28).mul(midT).mul(float(1.0).sub(coreT))));
    fireCol = mix(fireCol, colCore, coreT);
    fireCol = mix(fireCol, colWhiteCore, whiteCoreT);
    // Cool upper flame tips & trailing wisps into deep crimson-ember (#9c1b06)
    const tipCool = smoothstep(float(0.38), float(0.92), age).mul(float(1.0).sub(coreT.mul(0.78)));
    fireCol = mix(fireCol, colTip, tipCool.mul(0.72));
    // Self-glow peak above 1.0 for fiery midnight contrast through Two Towers filmic roll-off
    fireCol = fireCol.mul(float(1.0).add(smoothstep(float(0.58), float(1.30), h).mul(0.88)));

    // Dual-layer soft warm torch-corona + nocturnal mist scatter halo (zero rectangular edges!)
    const haloDist = length(vec2(pUv.x.sub(0.5).mul(1.48), pUv.y.sub(0.29).mul(1.75)));
    const haloGlow = exp(haloDist.mul(haloDist).mul(-6.2)).mul(edgeFade).mul(0.34).mul(flickerPulse);
    const wideFade = smoothstep(float(0.0), float(0.22), pUv.x)
      .mul(smoothstep(float(0.0), float(0.22), float(1.0).sub(pUv.x)))
      .mul(smoothstep(float(0.0), float(0.22), pUv.y))
      .mul(smoothstep(float(0.0), float(0.24), float(1.0).sub(pUv.y)));
    const scatterDist = length(vec2(pUv.x.sub(0.5).mul(1.25), pUv.y.sub(0.32).mul(1.35)));
    const mistHalo = exp(scatterDist.mul(scatterDist).mul(-3.4)).mul(wideFade).mul(0.16).mul(flickerPulse);

    const fireRgb = fireCol.mul(softMask)
      .add(colMid.mul(haloGlow.add(coalBaseGlow.mul(flickerPulse))))
      .add(vec3(1.32, 0.42, 0.045).mul(mistHalo));
    const fireA = clamp(softMask.mul(float(0.24).add(smoothstep(float(0.30), float(0.92), h).mul(0.74))).add(coalBaseGlow.mul(0.38)), float(0.0), float(1.0));

    // Subtle dark curling oil-torch smoke wisp above the crimson tips (underlit warmly by the flame)
    const smokeEdge = smoothstep(float(0.0), float(0.18), pUv.x)
      .mul(smoothstep(float(0.0), float(0.18), float(1.0).sub(pUv.x)))
      .mul(smoothstep(float(0.0), float(0.24), float(1.0).sub(pUv.y)));
    const smokeBand = smoothstep(float(0.38), float(0.74), pUv.y).mul(smoothstep(float(0.96), float(0.62), pUv.y));
    const sDens = smoothstep(float(0.38), float(0.78), fbm).mul(smokeBand).mul(smoothstep(float(0.45), float(0.05), abs(cx)));
    const smokeA = clamp(sDens.mul(0.40), float(0.0), float(0.52)).mul(edgeFade).mul(smokeEdge);
    const smokeCol = mix(colSmoke, colSmoke.mul(0.52), sDens).add(colMid.mul(0.16).mul(smoothstep(float(0.04), float(0.38), h)));
    const smokeRgb = smokeCol.mul(smokeA);

    const finalRgb = fireRgb.add(smokeRgb.mul(float(1.0).sub(fireA))).mul(visScale);
    const finalA = clamp(fireA.add(smokeA.mul(float(1.0).sub(fireA))).mul(visScale), float(0.0), float(1.0));
    flameMat.colorNode = vec4(finalRgb, finalA);
  }

  const flameInst = new THREE.InstancedMesh(cardGeo, flameMat, n);
  for (let i = 0; i < n; i++) flameInst.setMatrixAt(i, identityM);
  flameInst.frustumCulled = false;
  flameInst.renderOrder = 6;
  visualGroup.add(flameInst);

  // -----------------------------------------------------------------
  // 4. INSTANCED RISING EMBER SPARKS (~600 glowing drifting sparks, 1 draw call!)
  // -----------------------------------------------------------------
  const rng = makeRng(90210 + n * 17);
  const sparkRoots = new Float32Array(emberCount * 4);
  const sparkSeeds = new Float32Array(emberCount * 4);
  const sparkMarch = new Float32Array(emberCount * 4);
  const sparkSoldierIds = new Float32Array(emberCount);
  for (let i = 0; i < emberCount; i++) {
    const ti = i % n;
    const t = torches[ti];
    sparkRoots[i * 4 + 0] = t.x + (rng() - 0.5) * 0.22;
    sparkRoots[i * 4 + 1] = t.y + 0.15;
    sparkRoots[i * 4 + 2] = t.z + (rng() - 0.5) * 0.22;
    sparkRoots[i * 4 + 3] = t.phase ?? rng() * Math.PI * 2;

    sparkSeeds[i * 4 + 0] = rng(); // age phase
    sparkSeeds[i * 4 + 1] = 0.24 + rng() * 0.26; // rise speed
    sparkSeeds[i * 4 + 2] = 3.2 + rng() * 4.2;   // rise height
    sparkSeeds[i * 4 + 3] = rng(); // size & temp

    sparkMarch[i * 4 + 0] = t.curveS ?? 0.0;
    sparkMarch[i * 4 + 1] = (t.lateral ?? 0.0) + (rng() - 0.5) * 0.25;
    sparkMarch[i * 4 + 2] = t.scale ?? 1.0;
    sparkMarch[i * 4 + 3] = t.tilt ?? 0.0;

    sparkSoldierIds[i] = t.soldierId ?? -1;
  }

  const spRootAttrBuf = new THREE.InstancedBufferAttribute(sparkRoots, 4);
  const spSeedAttrBuf = new THREE.InstancedBufferAttribute(sparkSeeds, 4);
  const spMarchAttrBuf = new THREE.InstancedBufferAttribute(sparkMarch, 4);
  const spSoldierIdAttrBuf = new THREE.InstancedBufferAttribute(sparkSoldierIds, 1);

  const spRootAttr = instancedBufferAttribute(spRootAttrBuf);
  const spSeedAttr = instancedBufferAttribute(spSeedAttrBuf);
  const spMarchAttr = instancedBufferAttribute(spMarchAttrBuf);
  const spSoldierIdAttr = instancedBufferAttribute(spSoldierIdAttrBuf);

  const sparkMat = new THREE.SpriteNodeMaterial({
    transparent: true,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
    fog: false,
  });
  {
    // Sparks launch straight from cached CPU torch roots (aRoot) + exact groundY lift — ZERO redundant 300-line
    // soldier/cavern shader duplication inside sparkMat (10x faster Night compile & 60 FPS!)
    const rawBaseRoot = (marchPosNodeFn ? marchPosNodeFn(spRootAttr, spMarchAttr, clock) : spRootAttr.xyz).toVar();
    const spSoldGY = (soldierTorchPosNodeFn && soldierGroundYNodeFn)
      ? select(spSoldierIdAttr.greaterThanEqual(0.0), soldierGroundYNodeFn(vec2(rawBaseRoot.x, rawBaseRoot.z)), float(0.0))
      : float(0.0);
    const baseRoot = vec3(rawBaseRoot.x, rawBaseRoot.y.add(spSoldGY), rawBaseRoot.z).toVar();
    const spVis = float(1.0);
    const age = fract(clock.mul(spSeedAttr.y).add(spSeedAttr.x));
    const rise = age.pow(0.84).mul(spSeedAttr.z);
    // Deterministic per-spark nozzle spread so live soldier torches emit an organic plume rather than a single pinpoint
    const spSpawnOff = vec3(
      sin(spSeedAttr.w.mul(61.7)).mul(0.12),
      fract(spSeedAttr.x.mul(13.7)).mul(0.14).add(0.06),
      cos(spSeedAttr.w.mul(47.3)).mul(0.12),
    );
    const swirlAmp = float(0.24).add(age.mul(0.52));
    const windCarry = age.pow(1.22).mul(8.6);
    const curlX = sin(clock.mul(2.9).add(spSeedAttr.w.mul(42.0)).add(age.mul(6.8))).mul(swirlAmp)
      .add(cos(clock.mul(5.1).add(spSeedAttr.x.mul(29.0)).sub(age.mul(4.5))).mul(0.14))
      .add(windXU.mul(windCarry));
    const curlZ = cos(clock.mul(2.5).add(spSeedAttr.x.mul(38.0)).add(age.mul(5.8))).mul(swirlAmp)
      .add(sin(clock.mul(4.7).add(spSeedAttr.w.mul(33.0)).add(age.mul(4.2))).mul(0.14))
      .add(windZU.mul(windCarry));
    const spPos = baseRoot.add(spSpawnOff).add(vec3(curlX, rise, curlZ));
    sparkMat.positionNode = spPos;

    const spDist = length(spPos.sub(cameraPosition));
    const spDistLift = clamp(spDist.sub(26.0).div(220.0), float(0.0), float(1.0)).mul(0.65).add(1.0);
    const spSize = spSeedAttr.w.mul(0.062).add(0.030)
      .mul(spDistLift)
      .mul(float(1.0).sub(age).pow(0.48))
      .mul(smoothstep(float(0.0), float(0.20), intensityU))
      .mul(spVis);
    const stretchY = mix(float(1.62), float(1.12), age);
    sparkMat.scaleNode = vec2(spSize, spSize.mul(stretchY));

    // Pass spark vertex values strictly via `varying` so soldierTorchPosNodeFn NEVER runs in fragment shader!
    const twinkleV = sin(clock.mul(spSeedAttr.w.mul(22.0).add(16.0)).add(spSeedAttr.x.mul(53.0))).mul(0.26).add(0.78);
    const lifeFadeV = smoothstep(float(0.0), float(0.06), age).mul(float(1.0).sub(age).pow(1.25));
    const dFadeV = exp(spDist.mul(-0.0014));
    const tempV = clamp(float(1.0).sub(age.mul(0.95)).add(spSeedAttr.w.mul(0.28)).sub(0.10), float(0.0), float(1.0));
    const vSparkMeta = varying(vec4(intensityU.mul(dFadeV).mul(spVis), lifeFadeV, tempV, twinkleV), 'torchSparkMeta');

    const spR = length(uv().sub(0.5));
    const spCore = smoothstep(float(0.26), float(0.04), spR);
    const spHalo = exp(spR.mul(spR).mul(-16.0)).mul(smoothstep(float(0.50), float(0.22), spR)).mul(0.62);
    const disc = clamp(spCore.add(spHalo), float(0.0), float(1.0));
    // Cooling blackbody cinder arc: white-gold (#fff3cc) -> vivid amber-orange (#ff7b1a) -> deep crimson-ember (#9c1b06)
    const coolCol = mix(vec3(1.10, 0.12, 0.015), vec3(1.92, 0.62, 0.06), smoothstep(float(0.0), float(0.55), vSparkMeta.z));
    const sparkCol = mix(
      coolCol,
      vec3(2.48, 2.18, 1.44),
      smoothstep(float(0.52), float(1.0), vSparkMeta.z).mul(spCore.mul(0.65).add(0.35)),
    ).mul(vSparkMeta.w);
    sparkMat.colorNode = vec4(
      sparkCol.mul(vSparkMeta.x),
      disc.mul(vSparkMeta.y).mul(vSparkMeta.x).mul(0.95),
    );
  }
  const sparkMesh = new THREE.Mesh(new THREE.PlaneGeometry(1, 1), sparkMat);
  sparkMesh.count = emberCount;
  sparkMesh.frustumCulled = false;
  sparkMesh.renderOrder = 7;
  visualGroup.add(sparkMesh);

  // -----------------------------------------------------------------
  // 5. Ground glow and local shadows share one instanced draw.
  // -----------------------------------------------------------------
  const glowGeo = new THREE.PlaneGeometry(1, 1);
  glowGeo.rotateX(-Math.PI * 0.5);
  const glowMat = new THREE.MeshBasicNodeMaterial({
    transparent: true,
    depthWrite: false,
    depthTest: true,
    blending: THREE.AdditiveBlending,
    fog: false,
  });
  {
    // Ground-glow pools sit flat on the exact terrain surface under each torchbearer — wrap vertex math
    // inside Fn(() => ...) with .toVar() + varyingProperty so march/groundY nodes evaluate ONCE per vertex!
    const poolGain = varyingProperty('float', 'torchGlowGain');
    const poolOffset = varyingProperty('vec2', 'torchPoolOffset');
    const profiles = [];
    const casterIds = [aSoldierId];
    if (poolShadows) {
      // Two vec3 attributes share a single instanced vertex buffer.
      for (const offset of [0, 3]) {
        const ids = instancedBufferAttribute(new THREE.InterleavedBufferAttribute(poolShadows.ids, 3, offset));
        casterIds.push(ids.x, ids.y, ids.z);
      }
      for (let i = 0; i < casterIds.length; i++) {
        profiles.push(varyingProperty('vec4', 'torchCaster' + i));
      }
    }
    glowMat.positionNode = Fn(() => {
      const live = liveDataNode().toVar();
      const rootPos = live.xyz.toVar();
      const visMask = live.w;
      const gY = liveGroundYNode(vec2(rootPos.x, rootPos.z)).toVar();
      const phase = aRoot.w;
      const flkSpeed = aShape.w;
      const flick = sin(clock.mul(flkSpeed.mul(7.4)).add(phase)).mul(0.11)
        .add(sin(clock.mul(flkSpeed.mul(15.2)).add(phase.mul(2.1))).mul(0.065))
        .add(cos(clock.mul(flkSpeed.mul(4.1)).add(phase.mul(0.9))).mul(0.035))
        .add(0.90).toVar();
      // Preserve the falloff on high ground along the march route.
      const elevationFade = float(1).sub(smoothstep(float(24.0), float(32.0), gY).mul(0.62)).toVar();
      const fixtureSize = aShape.x.mul(17.5 * groundGlowScale).mul(flick.mul(0.14).add(0.92)).mul(elevationFade.mul(0.35).add(0.65));
      const activeSc = smoothstep(float(0.0), float(0.20), intensityU).mul(visMask);
      // Subtle downwind drift so torchlight pools breathe & shift with the wind-sheared flames
      const poolDriftX = windXU.mul(0.45).add(sin(clock.mul(flkSpeed.mul(5.8)).add(phase)).mul(0.12));
      const poolDriftZ = windZU.mul(0.45).add(cos(clock.mul(flkSpeed.mul(5.2)).add(phase.mul(1.3))).mul(0.12));
      // Keep the glow below the boots on the flat muster floor. The
      // sloping march route and raised architectural fixtures need clearance.
      const rise = poolShadows ? select(aSoldierId.greaterThanEqual(0), float(0.012), float(0.24)) : float(0.24);
      // Soldier pools stay under the same flame in world space. Only
      // the intensity flickers. Keep the wind drift on fixed braziers.
      const mobile = poolShadows ? aSoldierId.greaterThanEqual(0) : null;
      const diameter = mobile ? select(mobile, aShape.x.mul(17.5 * groundGlowScale), fixtureSize) : fixtureSize;
      const drift = vec2(poolDriftX, poolDriftZ);
      const center = rootPos.xz.add(mobile ? select(mobile, vec2(0), drift) : drift);
      const groundCenter = vec3(center.x, gY.add(rise), center.y).toVar();

      const camDist = length(groundCenter.sub(cameraPosition)).toVar();
      const nearAtten = smoothstep(float(3.5), float(16.0), camDist).mul(0.48).add(0.52);
      const farFade = exp(camDist.mul(-0.00046));
      const fixtureFade = nearAtten.mul(farFade);
      poolGain.assign(flick.mul(intensityU).mul(mobile ? select(mobile, float(1), fixtureFade) : fixtureFade).mul(visMask).mul(elevationFade));
      const offset = positionLocal.mul(diameter.mul(activeSc)).toVar();
      if (poolShadows) {
        poolOffset.assign(offset.xz);
        const carried = aSoldierId.greaterThanEqual(0);
        for (const profile of profiles) profile.assign(vec4(1, 0, 100, 1));
        If(poolShadows.enabled.greaterThan(0.5).and(carried), () => {
          // Evaluate the same GPU placement as the visible soldier. The
          // contact stays at his boots as the hand swings, the army moves
          // or the formation scatter changes.
          const lightHeight = rootPos.y.sub(gY).max(1.55).toVar();
          for (let i = 0; i < profiles.length; i++) {
            const id = casterIds[i];
            const feet = poolShadows.soldier(uint(max(id, 0))).xy.toVar();
            const delta = feet.sub(groundCenter.xz).toVar();
            const d = length(delta).max(0.001).toVar();
            // Project the opaque lower body, letting the much softer
            // shoulder shadow dissipate inside the light's falloff.
            const reach = clamp(d.mul(1.08).div(lightHeight.sub(1.08)), 0.32, 1.48);
            const start = select(id.greaterThanEqual(0), d, float(100));
            profiles[i].assign(vec4(delta.div(d), start, float(1).div(reach)));
          }
        });
      }
      return groundCenter.add(offset);
    })();

    const rVec = uv().sub(0.5).mul(2.0);
    const r2 = rVec.x.mul(rVec.x).add(rVec.y.mul(rVec.y));
    const edgeCut = smoothstep(float(1.0), float(0.42), length(rVec));
    // Two-zone Two Towers armor/ground scatter: hot amber-gold inner pool + wide deep ember apron
    const innerPool = exp(r2.mul(-7.2)).mul(edgeCut);
    const outerPool = exp(r2.mul(-2.8)).mul(edgeCut);
    const poolFalloff = innerPool.mul(0.58).add(outerPool.mul(0.42));

    const radialWarmth = mix(
      vec3(1.18, 0.24, 0.025),
      vec3(1.58, 0.62, 0.09),
      clamp(innerPool.mul(1.35), float(0.0), float(1.0)),
    );
    const poolCol = radialWarmth.mul(poolGain);
    // Attenuate this light alone. Overlapping pools still illuminate
    // from their own direction, and shadow overlap cannot blacken the floor.
    const transmission = poolShadows ? Fn(() => {
      const cover = float(0).toVar();
      If(poolShadows.enabled.greaterThan(0.5), () => {
        for (const profile of profiles) {
          const along = dot(poolOffset, profile.xy).sub(profile.z).toVar();
          const across = abs(poolOffset.x.mul(profile.y).sub(poolOffset.y.mul(profile.x)));
          const t = clamp(along.mul(profile.w), 0, 1).toVar();
          const penumbra = smoothstep(0.105, t.mul(0.20).add(0.285), across);
          const footprint = smoothstep(-0.17, 0.025, along).mul(smoothstep(1, 0.30, t));
          cover.assign(max(cover, footprint.mul(penumbra.oneMinus())));
        }
      });
      return cover.mul(0.86).oneMinus();
    })() : float(1);
    glowMat.colorNode = vec4(poolCol, poolFalloff.mul(0.38).mul(poolGain).mul(transmission));
  }
  const glowInst = new THREE.InstancedMesh(glowGeo, glowMat, n);
  for (let i = 0; i < n; i++) glowInst.setMatrixAt(i, identityM);
  glowInst.frustumCulled = false;
  glowInst.renderOrder = 3;
  visualGroup.add(glowInst);

  // -----------------------------------------------------------------
  // 6. A fixed light pool follows nearby emitters. Keep the slot and the
  // flicker with the torch when its distance rank changes.
  // -----------------------------------------------------------------
  const fireLightCol = new THREE.Color(0xff7b1a);
  const lights = [];
  for (let i = 0; i < lightPoolSize; i++) {
    const pl = new THREE.PointLight(fireLightCol, 0, lightDistance, lightDecay);
    pl.castShadow = false;
    pl.position.set(0, -200, 0);
    group.add(pl);
    lights.push(pl);
  }

  let activeTorchCount = n;
  const lastCamPos = new THREE.Vector3();
  let lastAnimT = 0;
  let lightsPrimed = false;

  // Scratch candidate array (zero per-frame allocations!)
  const slotOwner = new Int32Array(lightPoolSize).fill(-1);
  const slotGain = new Float32Array(lightPoolSize);
  const wanted = new Uint8Array(n);
  const candD2 = new Float32Array(n);
  const chosenIdx = new Int32Array(lightPoolSize);
  const dynX = new Float32Array(n);
  const dynY = new Float32Array(n);
  const dynZ = new Float32Array(n);
  for (let i = 0; i < n; i++) {
    dynX[i] = torches[i].x;
    dynY[i] = torches[i].y;
    dynZ[i] = torches[i].z;
  }

  function setLayoutMode(mode) {
    lightsPrimed = false;
    if (mode === 'compact' && compactCount != null) {
      activeTorchCount = Math.min(n, compactCount);
    } else if (mode === 'front' && frontCount != null) {
      activeTorchCount = Math.min(n, frontCount);
    } else {
      activeTorchCount = n;
    }
    fixtureInst.count = Math.min(maxFixtures, activeTorchCount);
    coreInst.count = activeTorchCount;
    flameInst.count = activeTorchCount;
    glowInst.count = activeTorchCount;
    sparkMesh.count = Math.max(120, Math.round(emberCount * (activeTorchCount / Math.max(1, n))));
  }

  /**
   * Dynamically rebind army torch slots `[startIdx .. activeCount - 1]` to live GPU `uruk_torch`
   * soldier IDs in <1.5ms whenever army count switches (`50k Film` <-> `100k` <-> `250k` <-> `1.0M`).
   */
  function setSoldierAssignments(startIdx, armyAssignments) {
    const usable = Math.min(n - startIdx, armyAssignments.length);
    const nextActive = startIdx + usable;
    for (let k = 0; k < usable; k++) {
      const i = startIdx + k;
      const a = armyAssignments[k];
      torches[i].x = a.x;
      torches[i].y = a.y;
      torches[i].z = a.z;
      torches[i].soldierId = a.soldierId;
      dynX[i] = a.x;
      dynY[i] = a.y;
      dynZ[i] = a.z;

      rootsArr[i * 4 + 0] = a.x;
      rootsArr[i * 4 + 1] = a.y;
      rootsArr[i * 4 + 2] = a.z;
      rootsArr[i * 4 + 3] = a.phase;

      shapesArr[i * 4 + 0] = a.flameW;
      shapesArr[i * 4 + 1] = a.flameH;
      shapesArr[i * 4 + 2] = 0.0;
      shapesArr[i * 4 + 3] = a.speed;

      soldierIdsArr[i] = a.soldierId;
    }
    for (let i = nextActive; i < n; i++) {
      soldierIdsArr[i] = -1;
      torches[i].soldierId = -1;
    }
    rootAttrBuf.needsUpdate = true;
    shapeAttrBuf.needsUpdate = true;
    soldierIdAttrBuf.needsUpdate = true;

    // Remap rising sparks cleanly across only the active landmarks + active live torchbearers!
    const sparkActiveCount = Math.max(120, Math.round(emberCount * (nextActive / Math.max(1, n))));
    for (let i = 0; i < sparkActiveCount; i++) {
      const ti = i % Math.max(1, nextActive);
      const t = torches[ti];
      sparkRoots[i * 4 + 0] = t.x;
      sparkRoots[i * 4 + 1] = t.y + 0.14;
      sparkRoots[i * 4 + 2] = t.z;
      sparkRoots[i * 4 + 3] = rootsArr[ti * 4 + 3];
      sparkSoldierIds[i] = soldierIdsArr[ti];
    }
    spRootAttrBuf.needsUpdate = true;
    spSoldierIdAttrBuf.needsUpdate = true;

    activeTorchCount = nextActive;
    fixtureInst.count = Math.min(maxFixtures, activeTorchCount);
    coreInst.count = activeTorchCount;
    flameInst.count = activeTorchCount;
    glowInst.count = activeTorchCount;
    sparkMesh.count = sparkActiveCount;
    lightsPrimed = false;
  }

  function setCompact(isCompact) {
    setLayoutMode(isCompact ? 'compact' : (frontCount != null ? 'front' : 'circle'));
  }

  /**
   * Update torch visibility, dynamic positions and nearby point lights.
   * @param {number} intensity - 0..1 torch intensity
   * @param {THREE.Camera} camera - active camera
   * @param {number} animT - live animation clock in seconds
   * @param {boolean} allowLights - set false when another torch system owns the active area
   * @param {(i: number, outX: Float32Array, outY: Float32Array, outZ: Float32Array) => void} [evalPos]
   */
  function update(intensity, camera, animT, allowLights = true, evalPos = null) {
    const clamped = Math.max(0, Math.min(1, intensity));
    intensityU.value = clamped;

    const visible = clamped > 0.005;
    visualGroup.visible = visible;
    if (!visible || !allowLights || !camera) {
      for (const light of lights) light.intensity = 0;
      lightsPrimed = false;
      return;
    }

    const dt = animT - lastAnimT;
    lastAnimT = animT;
    const cx = camera.position.x;
    const cy = camera.position.y;
    const cz = camera.position.z;
    const camJump = Math.hypot(cx - lastCamPos.x, cy - lastCamPos.y, cz - lastCamPos.z);
    // A seek, camera cut or paused orbit should show the sampled frame
    // immediately, independent of the time spent on the preceding shot.
    const snapNow = !lightsPrimed || camJump > 32 || dt <= 0 || dt > 0.25;
    if (snapNow) slotOwner.fill(-1);
    lastCamPos.set(cx, cy, cz);
    lightsPrimed = true;

    const count = activeTorchCount;
    if (evalPos) {
      for (let i = 0; i < count; i++) evalPos(i, dynX, dynY, dynZ);
    }

    // Score every active torch by distance^2 to camera
    for (let i = 0; i < count; i++) {
      const dx = dynX[i] - cx;
      const dy = (dynY[i] - cy) * 1.4;
      const dz = dynZ[i] - cz;
      candD2[i] = dx * dx + dy * dy + dz * dz;
    }

    // Avoid lighting the same cluster twice.
    const minSep2 = 7.5 * 7.5;
    let picked = 0;
    for (let slot = 0; slot < lights.length; slot++) {
      let bestI = -1;
      let bestD2 = 1e18;
      for (let i = 0; i < count; i++) {
        const d2 = candD2[i];
        if (d2 >= bestD2) continue;
        // Check spacing against already-picked lights
        let tooClose = false;
        for (let p = 0; p < picked; p++) {
          const pi = chosenIdx[p];
          const sdx = dynX[i] - dynX[pi];
          const sdy = dynY[i] - dynY[pi];
          const sdz = dynZ[i] - dynZ[pi];
          if (sdx * sdx + sdy * sdy + sdz * sdz < minSep2) {
            tooClose = true;
            break;
          }
        }
        if (!tooClose) {
          bestD2 = d2;
          bestI = i;
        }
      }
      if (bestI < 0) break;
      chosenIdx[picked++] = bestI;
    }

    // Reserve every retained source before reusing any slot. Indices
    // identify emitters until setSoldierAssignments rebinds the buffer.
    wanted.fill(0, 0, count);
    for (let i = 0; i < picked; i++) wanted[chosenIdx[i]] = 1;
    for (let i = 0; i < lights.length; i++) {
      const owner = slotOwner[i];
      if (owner >= 0 && wanted[owner]) wanted[owner] = 2;
    }
    const step = snapNow ? 1 : dt / 0.09;
    let next = 0;
    for (let i = 0; i < lights.length; i++) {
      const pl = lights[i];
      let ti = slotOwner[i];
      if (ti >= 0 && wanted[ti] === 2) {
        slotGain[i] = Math.min(1, slotGain[i] + step);
      } else {
        // Fade out on the old torch. Move only when dark, never through
        // the intervening soldiers, then brighten on the new torch.
        slotGain[i] = Math.max(0, slotGain[i] - step);
        if (ti < 0 || slotGain[i] === 0) {
          while (next < picked && wanted[chosenIdx[next]] !== 1) next++;
          ti = next < picked ? chosenIdx[next++] : -1;
          slotOwner[i] = ti;
          slotGain[i] = snapNow && ti >= 0 ? 1 : 0;
          pl.intensity = 0;
        }
      }
      if (ti < 0) continue;
      pl.position.set(dynX[ti], dynY[ti] + 0.85, dynZ[ti]);
      const phase = rootsArr[ti * 4 + 3];
      const time = animT * shapesArr[ti * 4 + 3];
      const flick = 0.85
        + 0.095 * Math.sin(time * 7.3 + phase)
        + 0.055 * Math.sin(time * 17.9 + phase * 2.1)
        + 0.035 * Math.cos(time * 3.7 + phase * 0.8);
      // Scale light down gracefully if the nearest torch is very far (> 220m, e.g. high aerial)
      const distFade = Math.max(0.25, Math.min(1.0, 1.0 - (Math.sqrt(candD2[ti]) - 90) / 380));
      const boost = torches[ti].lightBoost ?? 1.0;
      pl.intensity = lightBaseIntensity * boost * clamped * flick * distFade * slotGain[i];
    }
  }

  return {
    group,
    intensityU,
    lights,
    setCompact,
    setLayoutMode,
    setSoldierAssignments,
    update,
    count: n,
    landmarkCount: maxFixtures,
    baseTorches: torches,
  };
}

// A one-based rank lets the sort, model, impostor and shadow passes resolve
// identical equipment from one slider uniform. A negative limit means the legacy mix.
export function createMusterTorchOrder() {
  const height = Math.ceil(FORMATION_CAPACITY / FORMATION_WIDTH);
  const ranks = new Float32Array(height * FORMATION_WIDTH);
  const map = new THREE.DataTexture(ranks, FORMATION_WIDTH, height, THREE.RedFormat, THREE.FloatType);
  map.needsUpdate = true;
  const limit = uniform(-1);
  const dense = uniform(0);
  const equipped = Fn(([id, native, torch, alternate]) => {
    const result = uint(native).toVar();
    If(limit.greaterThanEqual(0), () => {
      const cell = THREE.TSL.ivec2(id.mod(uint(FORMATION_WIDTH)), id.div(uint(FORMATION_WIDTH)));
      const rank = THREE.TSL.textureLoad(map, cell).r;
      result.assign(select(rank.lessThanEqual(limit), torch, select(native.equal(torch), alternate, native)));
    });
    return result;
  });
  return { map, ranks, limit, dense, equipped };
}

// Keep the spatially separated detailed sources as the first ranks. Shuffle
// the rest once per formation. Moving the slider only changes the drawn prefix.
function orderRemainder(count, detailed, ranks) {
  ranks.fill(0, 0, count);
  for (let i = 0; i < detailed.length; i++) ranks[detailed[i].soldierId] = i + 1;
  const ids = new Float32Array(count - detailed.length);
  const random = makeRng(70173 + count);
  let n = 0;
  for (let id = 0; id < count; id++) {
    if (ranks[id]) continue;
    const at = Math.floor(random() * (n + 1));
    ids[n++] = ids[at];
    ids[at] = id;
  }
  for (let i = 0; i < ids.length; i++) ranks[ids[i]] = detailed.length + i + 1;
  return ids;
}

// One extra draw for every bearer beyond the detailed flame budget. No
// per-soldier matrix, object or light. Resolve the animated bowl up close,
// then blend to its average height as the whole figure shrinks to a dot.
function createCrowdFlames(clock, intensity, place, socket) {
  const geometry = new THREE.InstancedBufferGeometry();
  const plane = new THREE.PlaneGeometry(1, 1);
  geometry.setIndex(plane.index);
  geometry.setAttribute('position', plane.attributes.position);
  geometry.setAttribute('uv', plane.attributes.uv);
  const ids = new THREE.InstancedBufferAttribute(new Float32Array(FORMATION_CAPACITY), 1);
  geometry.setAttribute('bearerId', ids);
  geometry.instanceCount = 0;
  const material = new THREE.MeshBasicNodeMaterial({
    transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, fog: false,
  });
  const packing = uniform(0);
  const meta = varyingProperty('vec3', 'crowdFlameMeta');
  material.positionNode = Fn(() => {
    const id = THREE.TSL.attribute('bearerId', 'float');
    const xz = place(uint(id)).toVar();
    const seed = THREE.TSL.hash(uint(id)).toVar();
    const root = vec3(xz.x, seed.mul(.30).add(2.02), xz.y).toVar();
    const distance = length(cameraPosition.sub(root)).toVar();
    const far = smoothstep(42, 95, distance).toVar();
    If(distance.lessThan(95), () => {
      root.assign(mix(socket(id, null, clock).xyz, root, far));
    });
    const pulse = sin(clock.mul(10.5).add(seed.mul(6.283))).mul(.19).add(.81);
    const projection = THREE.TSL.viewportSize.y.mul(THREE.TSL.cameraProjectionMatrix.element(1).y);
    const physical = float(.255);
    const width = max(physical, min(distance.mul(4.2).div(max(projection, 1)), 1.65)).toVar();
    const height = max(width, pulse.mul(.59));
    // A minimum pixel footprint avoids scintillation. Attenuate its energy
    // with distance so a dense horizon doesn't turn into a white band.
    // More ranks project into a pixel at grazing angles. Compensate for
    // overlapping cards while retaining distinct hot cores in the foreground.
    const grazing = distance.div(abs(cameraPosition.y.sub(root.y)).max(1)).min(32);
    const overlap = packing.mul(grazing).mul(smoothstep(8, 86, distance));
    const gain = float(.32).div(width).min(1).pow(1.5).mul(intensity).mul(pulse)
      .mul(seed.mul(.62).add(.69)).div(overlap.add(1));
    meta.assign(vec3(gain, far, pulse));
    return root.add(vec3(0, mix(.22, .12, far), 0))
      .add(THREE.TSL.cameraWorldMatrix.element(0).xyz.mul(positionLocal.x.mul(width)))
      .add(THREE.TSL.cameraWorldMatrix.element(1).xyz.mul(positionLocal.y.mul(height)));
  })();
  const q = uv().mul(2).sub(1);
  const taper = q.y.add(.5).mul(meta.y.oneMinus());
  const wave = sin(q.y.mul(7).add(meta.z.mul(20))).mul(.10).mul(meta.y.oneMinus());
  const x = q.x.add(taper.mul(meta.z.sub(.95).add(wave))).mul(taper.mul(.55).add(1));
  const r2 = x.mul(x).add(q.y.mul(q.y));
  const ember = smoothstep(.02, .72, r2).oneMinus();
  const fire = mix(vec3(1.3, .15, .008), vec3(1.98, .95, .19), ember);
  material.colorNode = vec4(fire, smoothstep(.02, 1, r2).oneMinus().mul(meta.x));
  const mesh = new THREE.Mesh(geometry, material);
  mesh.name = 'IsengardCrowdFlames';
  mesh.frustumCulled = false;
  mesh.renderOrder = 5;
  mesh.visible = false;
  let current;
  function set(source) {
    if (source && current !== source.ids) {
      current = source.ids;
      ids.array.set(current);
      ids.needsUpdate = true;
    }
    geometry.instanceCount = source?.count ?? 0;
    packing.value = source ? .42 * source.count / (source.layout.count * source.layout.pitch ** 2) : 0;
    mesh.visible = geometry.instanceCount > 0;
  }
  return { mesh, set };
}

// One triangle per visible group or resolved bearer. A GPU-written indirect
// count keeps the draw proportional to the active levels, without readback.
function createDistantFlames(place, travel, clock, intensity, socket) {
  const { instanceIndex, cameraWorldMatrix, cameraProjectionMatrix, viewportSize, hash } = THREE.TSL;
  const lod = createTorchLod(place, travel, clock);
  const fraction = uniform(0);
  const geometry = new THREE.BufferGeometry();
  geometry.setIndirect(lod.args);
  geometry.setAttribute('position', new THREE.Float32BufferAttribute([-1, -1, 0, 1, -1, 0, 0, 1.55, 0], 3));
  const material = new THREE.MeshBasicNodeMaterial({
    transparent: true, blending: THREE.AdditiveBlending, depthWrite: false, fog: false,
  });
  const radiance = varyingProperty('vec3', 'musterFire');
  const local = varyingProperty('vec2', 'musterFireUv');
  material.positionNode = Fn(() => {
    const sprite = lod.sprites.element(instanceIndex).toVar();
    const id = uint(sprite.w.max(0));
    const root = sprite.xy.add(vec2(0, travel)).toVar();
    const eye = vec3(root.x, 2.25, root.y).sub(cameraPosition);
    const d = length(eye).max(0.01).toVar();
    const phase = hash(id.add(uint(503))).mul(6.283).toVar();
    const pulse = select(sprite.w.lessThan(0), float(0.86),
      sin(clock.mul(9.1).add(phase)).mul(0.2).add(0.86)).toVar();
    const pos = vec3(root.x, pulse.mul(0.20).add(2.18), root.y).toVar();
    If(d.lessThan(80), () => {
      // Use the very same animated cup as the detailed flame near the lens.
      const cup = socket(float(id), null, clock).xyz.add(vec3(0, 0.14, 0));
      pos.assign(mix(cup, pos, smoothstep(60, 80, d)));
    });
    const projection = viewportSize.y.mul(cameraProjectionMatrix.element(1).y).max(1);
    const metres = d.mul(2).div(projection).toVar();
    const width = max(0.115, metres.mul(0.94)).min(1.1).toVar();
    const height = max(width, pulse.mul(0.28));
    // Spread bright groups across more pixels. The inverse area multiplier
    // preserves the summed contribution in the additive flame pass.
    const scale = sprite.z.max(1).min(9).sqrt().toVar();
    const energy = sprite.z.div(scale.mul(scale));
    // Limit the brightness of subpixel flames as more converge in a pixel.
    const falloff = float(1).div(float(1).add(fraction.mul(metres.add(0.14)).mul(8)));
    radiance.assign(vec3(1.45, 0.30, 0.028).mul(energy).mul(intensity).mul(falloff));
    local.assign(positionLocal.xy);
    return pos.add(cameraWorldMatrix.element(0).xyz.mul(positionLocal.x.mul(width).mul(scale)))
      .add(cameraWorldMatrix.element(1).xyz.mul(positionLocal.y.mul(height).mul(scale)));
  })();
  const radial = dot(local, local);
  const fire = exp(radial.mul(-3.65));
  material.colorNode = vec4(radiance.mul(fire).mul(vec3(1, 1, 1).add(vec3(0.15, 1.0, 3.2).mul(fire))), 1);
  const mesh = new THREE.Mesh(geometry, material);
  mesh.count = 0;
  mesh.name = 'MusterDistantFlames';
  mesh.frustumCulled = false;
  mesh.renderOrder = 5;
  mesh.visible = false;
  return {
    mesh, compute: lod.compute, dispose: lod.dispose,
    set(source) {
      lod.set(source);
      mesh.visible = !!source;
      fraction.value = source ? source.count / source.layout.count : 0;
    },
  };
}

export function createIsengardNightTorches({
  travel = null,
  clock,
  forges = /** @type {number[][]} */ ([]),
  torchOrder = createMusterTorchOrder(),
  basinPlace = null,
  layout = /** @type {ReturnType<typeof import('./muster.mjs').musterLayout> | null} */ (null),
  shadowsEnabled = null,
  soldierNodeFn = null,
  soldierTorchPosNodeFn = null,
  soldierGroundYNodeFn = null,
}) {
  const rng = makeRng(20261214);
  const torches = [];

  // Keep the balcony clear in every camera. Portraits use the separate
  // key and fill lights in muster.mjs, without visible flame emitters.
  // 4 Orthanc pedestal stair torches
  for (const [x, z] of [[-11.5, 29.0], [11.5, 29.0], [-20.5, 31.5], [20.5, 31.5]]) {
    torches.push({ x, y: 2.85, z, groundY: 0.0, flameW: 0.96, flameH: 2.05, scale: 1.25, lightBoost: 1.15, phase: rng() * Math.PI * 2, soldierId: -1 });
  }
  // 12 Isengard Southern Gatehouse & Ring Wall parapet torches
  for (const sgn of [-1, 1]) {
    torches.push(
      { x: sgn * 17.5, y: 3.4, z: 560.0, groundY: 0.0, flameW: 1.12, flameH: 2.35, scale: 1.35, lightBoost: 1.25, phase: rng() * Math.PI * 2, soldierId: -1 },
      { x: sgn * 17.5, y: 3.4, z: 586.0, groundY: 0.0, flameW: 1.12, flameH: 2.35, scale: 1.35, lightBoost: 1.25, phase: rng() * Math.PI * 2, soldierId: -1 },
      { x: sgn * 25.0, y: 24.8, z: 568.0, groundY: 23.0, flameW: 1.25, flameH: 2.60, scale: 1.45, lightBoost: 1.35, phase: rng() * Math.PI * 2, soldierId: -1 },
      { x: sgn * 36.0, y: 24.4, z: 572.0, groundY: 23.0, flameW: 1.15, flameH: 2.40, scale: 1.35, lightBoost: 1.20, phase: rng() * Math.PI * 2, soldierId: -1 },
      { x: sgn * 12.0, y: 2.5, z: 538.0, groundY: 0.0, flameW: 0.88, flameH: 1.88, scale: 1.10, lightBoost: 1.0, phase: rng() * Math.PI * 2, soldierId: -1 },
      { x: sgn * 14.5, y: 2.5, z: 604.0, groundY: 0.0, flameW: 0.92, flameH: 1.95, scale: 1.12, lightBoost: 1.0, phase: rng() * Math.PI * 2, soldierId: -1 },
    );
  }
  const landmarkCount = torches.length;

  const isClearPit = (x, z) => {
    for (let k = 0; k < forges.length; k++) {
      const [fx, fz, sz] = forges[k];
      if (Math.hypot(x - fx, z - fz) < 38.0 * Math.sqrt(sz)) return false;
    }
    return true;
  };

  const circleCount = 700;
  let density = TORCH_DENSITY.min;
  // Percentages persist across army changes. Legacy links retain their original allocation.
  let percent = null;
  const baseAllocation = () => layout?.filmCompact ? 220 : layout?.fullCircle ? circleCount : 480;

  // Resume the seeded sampler only when the slider reaches a new high.
  // Existing bearers keep their positions and flicker phases throughout a drag.
  function* sampleArmyTorchbearers(targetLayout, baseCount) {
    if (!targetLayout?.positions || !targetLayout.count || !targetLayout.cols) return;
    const { count, cols, rows, filmCompact, fullCircle } = targetLayout;
    if (targetLayout.positions.length < count * 4) return;
    let sampled = 0;
    // The grid keeps the largest spacing so the same 3x3 search works as
    // the radius shrinks. A repeated ID always finds its own anchor.
    const cellSize = filmCompact ? 11.5 : fullCircle ? 14.5 : 13.0;
    let minDist2 = cellSize * cellSize;
    const invCell = 1.0 / cellSize;
    const grid = new Map();
    const cellKey = (cx, cz) => ((cx + 1024) << 12) | (cz + 1024);

    // Seed spatial hash with landmarks so army flames never stack on top of stair/gate braziers
    for (let k = 0; k < landmarkCount; k++) {
      const cx = Math.floor(torches[k].x * invCell);
      const cz = Math.floor(torches[k].z * invCell);
      const key = cellKey(cx, cz);
      let bucket = grid.get(key);
      if (!bucket) { bucket = []; grid.set(key, bucket); }
      bucket.push(torches[k].x, torches[k].z);
    }

    const sRng = makeRng(20261214 ^ (count * 2654435761 >>> 0));
    const attemptsPerPass = Math.min(42000, 4 * count);
    for (let a = 0; sampled < baseCount * TORCH_DENSITY.max; a++) {
      // If a tightly packed cohort runs out of space, relax the radius
      // further. Stop for tiny custom layouts with too few torch bearers.
      if (a >= attemptsPerPass) {
        if (minDist2 <= 4) break;
        minDist2 *= 0.75;
        a = 0;
      }
      const col = Math.floor(sRng() * cols);
      const row = Math.floor(sRng() * rows);
      const id = row * cols + col;
      if (id < 0 || id >= count) continue;
      // STRICTLY sample real `uruk_torch` soldiers (top 12% roll >= 88 carrying uruk_torchbearer.glb!)
      if (unitRoll(id) < 88) continue;

      const { x, z } = formationAnchor(targetLayout, id);
      const r = Math.hypot(x, z);
      // Match exact STL Orthanc hull (0, +9.5m) & Grand Front Staircase exclusion so torch slots stay live
      const rOrth = Math.hypot(x, z - 9.5);
      if (rOrth < 28.0) continue;
      if (Math.abs(x) <= 6.2 && z >= 15.0 && z <= 39.0) continue;
      if (filmCompact) {
        if (z < 35.0 || z > 346.0 || r > 362.0 || Math.abs(x) > 136.0) continue;
      } else if (fullCircle) {
        if (r > 536.0) continue;
      } else {
        if (z < 35.0 || z > 518.0 || r > 510.0) continue;
      }
      if (!isClearPit(x, z)) continue;

      // O(1) 3x3 spatial hash neighborhood spacing check
      const cx = Math.floor(x * invCell);
      const cz = Math.floor(z * invCell);
      let tooClose = false;
      for (let ox = -1; ox <= 1 && !tooClose; ox++) {
        for (let oz = -1; oz <= 1 && !tooClose; oz++) {
          const bucket = grid.get(cellKey(cx + ox, cz + oz));
          if (!bucket) continue;
          for (let b = 0; b < bucket.length; b += 2) {
            const dx = x - bucket[b];
            const dz = z - bucket[b + 1];
            if (dx * dx + dz * dz < minDist2) {
              tooClose = true;
              break;
            }
          }
        }
      }
      if (tooClose) continue;

      const key = cellKey(cx, cz);
      let bucket = grid.get(key);
      if (!bucket) { bucket = []; grid.set(key, bucket); }
      bucket.push(x, z);

      const fw = 0.36 + sRng() * 0.11;
      yield {
        soldierId: id,
        x,
        y: 2.15,
        z,
        flameW: fw,
        flameH: fw * (2.15 + sRng() * 0.25),
        phase: sRng() * Math.PI * 2,
        speed: 0.88 + sRng() * 0.34,
      };
      sampled++;
      if (sampled === baseCount || sampled === 2 * baseCount) {
        // Doubling the count halves the area available to each flame.
        minDist2 *= 0.5;
        a = 0;
      }
    }
  }

  // Allocate once. Only the active prefix is drawn, with fixtures reserved
  // for the landmarks and the same four nearest lights at every density.
  const MAX_ARMY_TORCHES = circleCount * TORCH_DENSITY.max;
  for (let i = 0; i < MAX_ARMY_TORCHES; i++) {
    const fw = 0.40;
    torches.push({
      x: 0,
      y: 2.15,
      z: 60 + i * 0.5,
      groundY: 0.0,
      flameW: fw,
      flameH: fw * 2.25,
      scale: 0.72,
      lightBoost: 1.0,
      phase: rng() * Math.PI * 2,
      soldierId: -1,
    });
  }

  const poolShadows = shadowsEnabled && soldierNodeFn ? {
    enabled: shadowsEnabled,
    soldier: soldierNodeFn,
    ids: new THREE.InstancedInterleavedBuffer(new Float32Array(torches.length * SHADOW_NEIGHBOURS).fill(-1), SHADOW_NEIGHBOURS),
  } : null;
  const sys = createTorchSystem({
    torches,
    poolShadows,
    clock,
    // setSoldierAssignments scales the spark draw by the active fraction.
    emberCount: Math.round(360 * torches.length / (landmarkCount + circleCount)),
    lightPoolSize: 4,
    lightDistance: 44,
    lightDecay: 1.52,
    lightBaseIntensity: 58,
    groundGlowScale: 0.58,
    windVec: [-0.22, 0.08],
    soldierTorchPosNodeFn,
    soldierGroundYNodeFn,
    fixtureCount: landmarkCount,
  });

  // Keep the public scene as the default. The optional indirect draw
  // replaces only the extra crowd, never the individually attached flames.
  const grouped = travel && new URLSearchParams(globalThis.location?.search).get('torchLod') === '1';
  const flames = !basinPlace || !soldierTorchPosNodeFn ? null : grouped
    ? createDistantFlames(basinPlace, travel, clock, sys.intensityU, soldierTorchPosNodeFn)
    : createCrowdFlames(clock, sys.intensityU, basinPlace, soldierTorchPosNodeFn);
  if (flames) sys.group.getObjectByName('FireLabTorchVisuals').add(flames.mesh);
  let remainder = null;
  let denseSources = null;
  let torchBearers = [];
  let positions;
  let findCasters;
  let shadowCount = 0;
  let sampler;
  const sampledBearers = [];
  function assign() {
    const baseCount = baseAllocation();
    if (!sampler || positions !== layout?.positions) {
      positions = layout?.positions;
      sampler = sampleArmyTorchbearers(layout, baseCount);
      sampledBearers.length = 0;
      remainder = null;
      findCasters = null;
      shadowCount = 0;
    }
    const count = layout?.count ?? 0;
    const target = percent == null ? Math.round(baseCount * density) : Math.round(count * percent / 100);
    // Freeze a complete ordering only when a percentage is requested.
    const budget = percent == null ? target : baseCount * TORCH_DENSITY.max;
    while (sampledBearers.length < budget) {
      const next = sampler.next();
      if (next.done) break;
      sampledBearers.push(next.value);
    }
    if (percent != null && !remainder && count) {
      remainder = orderRemainder(count, sampledBearers, torchOrder.ranks);
      torchOrder.map.needsUpdate = true;
    }
    const extra = percent == null ? 0 : Math.max(0, target - sampledBearers.length);
    denseSources = extra ? { ids: remainder, count: extra, layout } : null;
    torchOrder.limit.value = percent == null ? -1 : target;
    torchOrder.dense.value = Math.min(1, extra / Math.max(1, sampledBearers.length));
    flames?.set(denseSources);
    const size = Math.min(target, sampledBearers.length);
    if (!size || size !== torchBearers.length || torchBearers[0] !== sampledBearers[0]) {
      torchBearers = sampledBearers.slice(0, size);
      sys.setSoldierAssignments(landmarkCount, torchBearers);
    }
  }
  const total = () => torchBearers.length + (denseSources?.count ?? 0);
  assign();
  return {
    ...sys,
    get count() { return landmarkCount + total(); },
    get torchCount() { return total(); },
    get denseSources() { return denseSources; },
    computeFlames(renderer, camera, distance) {
      if (flames?.mesh.visible && sys.intensityU.value > 0.005) flames.compute?.(renderer, camera, distance);
    },
    dispose() {
      flames?.dispose?.();
      flames?.mesh.geometry.dispose();
      flames?.mesh.material.dispose();
    },
    get torchBearers() { return torchBearers; },
    update(intensity, camera, animT, allowLights = true, evalPos = null) {
      if (shadowCount < torchBearers.length && poolShadows?.enabled.value > 0.5 && intensity > 0.005) {
        findCasters ??= indexTorchCasters(layout);
        for (let i = shadowCount; i < torchBearers.length; i++) {
          findCasters(torchBearers[i], poolShadows.ids.array, (landmarkCount + i) * SHADOW_NEIGHBOURS);
        }
        poolShadows.ids.needsUpdate = true;
        shadowCount = torchBearers.length;
      }
      sys.update(intensity, camera, animT, allowLights, evalPos);
    },
    get torchCapacity() { return layout?.count ?? 0; },
    get torchDensity() { return percent == null ? density : total() / baseAllocation(); },
    setLayout(nextLayout) {
      // Muster mutates its layout in place, replacing the packed anchors.
      if (positions && layout === nextLayout && positions === nextLayout.positions) return;
      layout = nextLayout;
      sampler = null;
      assign();
    },
    setTorchPercent(value) {
      if (!Number.isFinite(value) || value < 0 || value > 100 || value === percent) return;
      percent = value;
      assign();
    },
    setTorchDensity(value) {
      const next = normalizeTorchDensity(value, NaN);
      if (!Number.isFinite(next) || (percent == null && next === density)) return;
      percent = null;
      density = next;
      assign();
    },
  };
}
