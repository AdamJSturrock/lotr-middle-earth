// The column shares the Deeping Journey and the streamed Middle-earth ground.
import { THREE } from '../vendor/crossing-cf7c979f.mjs';
import { roster, unitOf } from './armyUnits.mjs';
import { hash32 } from './battleRules.mjs';
import { createTorchSystem } from './nightTorches.mjs';
import { deepingJourney } from './atlasJourney.mjs';
import { atlasToWorld, sampleMiddleEarth, WORLD_KM_TO_M, NEAR_TERRAIN_STEP } from './middleEarthTerrain.mjs';

const {
  Fn, uniform, uniformArray, uint, float, vec2, vec3, vec4, mix, max, clamp, smoothstep,
  sin, length, dot, hash, fract, floor, mod, normalize, positionLocal, cameraPosition, uv,
  instancedBufferAttribute,
} = THREE.TSL;

export const MARCH_COUNT = 8000;
const FILES = 16, RANKS = 25;
const RANK_PITCH = 1.88, FILE_PITCH = 1.22;
const COHORT_LENGTH = RANKS * RANK_PITCH + 3.5;
const LAP = MARCH_COUNT / (FILES * RANKS) * COHORT_LENGTH;
const MARCH_SPEED = 1.7;

// The road here is dry and nearly straight. Take its chord across the full
// column to keep the outer files within 1.4 m of their surveyed paths.
const km = 63;
const { total } = deepingJourney(1);
const fraction = km / total;
const centre = deepingJourney(fraction);
const halfKm = LAP / (2 * WORLD_KM_TO_M);
const start = deepingJourney((km - halfKm) / total);
const end = deepingJourney((km + halfKm) / total);
const span = Math.hypot(end.x - start.x, end.z - start.z);
const dx = (end.x - start.x) / span, dz = (end.z - start.z) / span;
const { x, z } = atlasToWorld(centre.x, centre.z);
export const MARCH_ANCHOR = { x, z, dx, dz, km, total, fraction };
const torchArea = { x, z, dx, dz, span: LAP };

// Mirror the two triangles per cell of the near terrain clipmap. The raw
// terrain sampler between vertices can miss the visible surface by 23 cm.
// Each vec4 stores both planes so the vertex shader needs one lookup.
const step = NEAR_TERRAIN_STEP;
const margin = 14; // outer files plus moving torch sockets
const halfX = Math.abs(dx) * LAP / 2 + margin, halfZ = Math.abs(dz) * LAP / 2 + margin;
const left = Math.floor((x - halfX) / step) * step;
const top = Math.floor((z - halfZ) / step) * step;
const cols = Math.ceil((x + halfX - left) / step);
const rows = Math.ceil((z + halfZ - top) / step);
function buildRoadCells() {
  const cells = [];
  let previous = [];
  const sample = {};
  for (let row = 0; row <= rows; row++) {
    const current = [];
    for (let col = 0; col <= cols; col++) {
      const h = Math.fround(sampleMiddleEarth(left + col * step, top + row * step, sample).y);
      current.push(h);
      if (row && col) {
        const a = previous[col - 1], b = previous[col], c = current[col - 1];
        cells.push(new THREE.Vector4(a, b - a, c - a, h - b - c + a));
      }
    }
    previous = current;
  }
  return cells;
}
const cells = buildRoadCells();
const groundCells = uniformArray(cells);
export const roadGround = Fn(([xz]) => {
  const grid = xz.sub(vec2(left, top)).div(step).toVar();
  const cell = floor(grid);
  const local = fract(grid).toVar();
  const i = uint(clamp(cell.y.mul(cols).add(cell.x), 0, cells.length - 1));
  const diagonal = max(float(0), local.x.add(local.y).sub(1));
  return dot(groundCells.element(i), vec4(1, local, diagonal));
});

export function roadGroundJS(wx, wz) {
  const u = (wx - left) / step, v = (wz - top) / step;
  const col = Math.floor(u), row = Math.floor(v);
  if (col < 0 || col >= cols || row < 0 || row >= rows) return sampleMiddleEarth(wx, wz).y;
  const a = cells[row * cols + col];
  const fx = u - col, fz = v - row;
  return a.x + a.y * fx + a.z * fz + a.w * Math.max(0, fx + fz - 1);
}

function pose(along, right, lift) {
  const wx = x + dx * along + dz * right;
  const wz = z + dz * along - dx * right;
  return [wx, roadGroundJS(wx, wz) + lift, wz];
}

export const MARCH_PRESETS = {
  valley: {
    name: 'MarchValley', pos: pose(345, -202, 138), look: pose(-48, 0, 4),
    fov: 44, speed: 42, mode: 'fly',
  },
  pikes: {
    name: 'MarchPikes', pos: pose(12, -11.4, 3.4), look: pose(-28, -2, 2.1),
    fov: 34, speed: 14, mode: 'fly',
  },
  night: {
    name: 'MarchNight', pos: pose(-6, 11.1, 3.9), look: pose(-52, -2, 1.4),
    fov: 36, speed: 14, mode: 'fly',
  },
};

function makeRng(seed) {
  let s = seed | 0;
  return () => {
    s = (s * 16807) % 2147483647;
    if (s <= 0) s += 2147483646;
    return s / 2147483647;
  };
}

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

  const position = vec2(x, z).add(vec2(dx, dz).mul(arc)).add(vec2(dz, -dx).mul(lat));
  return vec4(position, 1, hash(id.add(uint(7919))));
});

// Army models face local -Z. turnedTo maps it to (-sin, -cos).
export const roadHeading = Fn(() => vec2(-dz, -dx));

export function roadHeadingJS() {
  return [-dz, -dx];
}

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

  const wx = x + dx * arc + dz * lat, wz = z + dz * arc - dx * lat;
  return { x: wx, z: wz, y: roadGroundJS(wx, wz), phaseOffset: seed(id + 7919), lat };
}

function torchPoolFieldTSL(worldPos, torchPools) {
  // Each tracked light carries its own flicker, switch and handover fade in w.
  // Use the strongest local reflection, tapering to zero five metres away.
  let pool = float(0);
  for (const light of torchPools) {
    const delta = worldPos.sub(light.xyz);
    const falloff = max(float(0), float(1).sub(dot(delta, delta).mul(1 / 25)));
    pool = max(pool, falloff.mul(falloff).mul(light.w));
  }
  return pool;
}

/** Instanced Stormy Diagonal Midnight Rain Streaks around Camera (activates in Night March — 1 draw call!). */
function buildMidnightRainStreaks(clock, torchPools) {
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
    forceSinglePass: true,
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
  const rainTorch = torchPoolFieldTSL(center, torchPools);
  const coldRain = mix(vec3(0.46, 0.72, 1.02), vec3(0.82, 0.94, 1.12), aSeed.w);
  const warmRain = vec3(1.22, 0.74, 0.34);
  const torchHit = clamp(rainTorch.mul(0.95), float(0.0), float(0.82));
  const rainCol = mix(coldRain, warmRain, torchHit);
  mat.colorNode = vec4(rainCol.mul(streakA), streakA);

  const inst = new THREE.InstancedMesh(geo, mat, N);
  const idM = new THREE.Matrix4();
  for (let i = 0; i < N; i++) inst.setMatrixAt(i, idM);
  inst.frustumCulled = false;
  inst.renderOrder = 8;

  return { mesh: inst, rainU };
}

export function createHelmsDeepMarch({
  clock, soldierTorchPosNodeFn,
  torchField = /** @type {ReturnType<typeof import('./musterTorchField.mjs').createMusterTorchField> | null} */ (null),
}) {
  const torchPools = Array.from({ length: 4 }, () => uniform(new THREE.Vector4(0, 0, 0, 0)));
  const group = new THREE.Group();
  group.name = 'HelmsDeepMarch';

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
  const rain = buildMidnightRainStreaks(clock, torchPools);
  rain.mesh.visible = false;
  group.add(rain.mesh);

  // The shader samples the animated bowl. For selecting and moving the
  // four point lights, rotate its mean walk offset with the same bearer.
  let curAnimT = 0;
  const [c, s] = roadHeadingJS();
  const evalTorchPos = (i, outX, outY, outZ) => {
    const { soldierId, scale } = marchTorches[i];
    const { x, y, z } = roadSoldierJS(soldierId, curAnimT);
    outX[i] = x + (0.36 * c - 0.53 * s) * scale;
    outY[i] = y + 2.145 * scale;
    outZ[i] = z + (-0.36 * s - 0.53 * c) * scale;
  };

  function updateTorches(intensity, camera, animT) {
    curAnimT = animT;
    torchSystem.update(intensity, camera, animT, !!camera, evalTorchPos);
    torchField?.update(marchTorches, torchSystem.intensityU.value, animT * MARCH_SPEED, torchArea);
    for (let i = 0; i < torchPools.length; i++) {
      const light = torchSystem.lights[i];
      const { x, y, z } = light.position;
      torchPools[i].value.set(x, y, z, light.intensity / lightBaseIntensity);
    }
  }

  let activeMode = null; // null | 'valley' | 'pikes' | 'night'

  function setMode(mode) {
    activeMode = mode === 'valley' || mode === 'pikes' || mode === 'night' ? mode : null;
    if (!activeMode) {
      rain.mesh.visible = false;
      rain.rainU.value = 0;
      updateTorches(0, null, 0);
    }
  }

  function update(animT, camera, torchIntensity, rainIntensity) {
    if (!activeMode) {
      rain.mesh.visible = false;
      updateTorches(0, null, animT);
      return;
    }

    const rVal = Math.max(0, Math.min(1, rainIntensity));
    rain.rainU.value = rVal;
    rain.mesh.visible = rVal > 0.01;

    updateTorches(soldierTorchPosNodeFn ? torchIntensity : 0, camera, animT);
  }

  return {
    group,
    groundHeight: roadGroundJS,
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
