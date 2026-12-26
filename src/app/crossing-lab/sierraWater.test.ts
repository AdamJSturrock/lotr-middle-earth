import { test } from 'node:test';
import assert from 'node:assert/strict';
import { THREE } from '../../../public/vendor/crossing-cf7c979f.mjs';
import {
  absorption, beamLoss, diffuseLoss, returnFit, WATER_IOR,
  bedReturn, buildSurfaceAtlasData, createSierraWater, deepReflectance, dispersion,
  fixedFrequency, lakeModes, lakeOpticalDepth, lakePhases, normalizeWaterSettings,
  refractedSun, shoalApprox, shoreGain,
} from '../../../public/crossing/sierraWater.mjs';
import { buildIsengardDamAndWater } from '../../../public/crossing/isengardLandscape.mjs';
import { bridge } from '../../../public/crossing/anduin.mjs';
import { LANDMARK_TERRACES, sampleMiddleEarth } from '../../../public/crossing/middleEarthTerrain.mjs';
import { createUnifiedMiddleEarth } from '../../../public/crossing/middleEarthWorld.mjs';

const close = (a: number, b: number, tol: number, msg?: string) =>
  assert.ok(Math.abs(a - b) <= tol, `${msg ?? ''} ${a} vs ${b} (±${tol})`);

test('Sierra optics keep the reference spectral coefficients', () => {
  assert.deepEqual([...absorption], [0.298, 0.058, 0.044]);
  assert.equal(beamLoss, 0.22);
  assert.equal(diffuseLoss, 0.03);
  assert.deepEqual([...returnFit], [0.47459, 5.8254, 2.6168, 29.6214]);
  assert.equal(WATER_IOR, 1.333);
});

test('red is lost first along a water path and clarity lengthens every path', () => {
  const od = lakeOpticalDepth(2.5, 2.1, 2, 1);
  for (let i = 0; i < 3; i++) {
    close(od[i], absorption[i] * 4.6 + beamLoss * 2.5 + diffuseLoss * 2, 1e-12, `channel ${i}`);
  }
  assert.ok(od[0] > od[1] && od[1] > od[2], 'red > green > blue optical depth');
  const clear = lakeOpticalDepth(2.5, 2.1, 2, 1 / 1.6);
  const murky = lakeOpticalDepth(2.5, 2.1, 2, 1 / 0.4);
  for (let i = 0; i < 3; i++) {
    assert.ok(Math.exp(-clear[i]) > Math.exp(-od[i]) && Math.exp(-od[i]) > Math.exp(-murky[i]));
  }
  // Deep water is blue-green and murkier water scatters more light back.
  const deep = deepReflectance(1);
  assert.ok(deep[0] < deep[1] && deep[1] < deep[2]);
  assert.ok(deepReflectance(2.5)[1] > deep[1]);
});

test('bed return brightens shallow beds and vanishes with depth', () => {
  const bed = [0.25, 0.22, 0.18];
  const shallow = bedReturn(bed, 0);
  for (let i = 0; i < 3; i++) close(shallow[i], bed[i] / (1 - returnFit[0] * bed[i]), 1e-12);
  const deep = bedReturn(bed, 40);
  for (let i = 0; i < 3; i++) {
    assert.ok(shallow[i] > deep[i] && deep[i] >= bed[i]);
    close(deep[i], bed[i], bed[i] * 0.01);
  }
});

test('the refracted sun obeys Snell and keeps the horizontal area ratio', () => {
  const light = new THREE.Vector3(0.62, 0.38, -0.69).normalize();
  const out = refractedSun(new THREE.Vector4(), light);
  close(Math.hypot(out.x, out.y, out.z), 1, 1e-12, 'unit refracted ray');
  close(Math.hypot(out.x, out.z) * WATER_IOR, Math.hypot(light.x, light.z), 1e-12, 'Snell');
  close(out.w, light.y / out.y, 1e-12);
  assert.ok(out.y > light.y, 'the beam steepens under water');
});

test('the shader shoaling relation tracks the reference Newton solve', () => {
  for (const k0 of [Math.hypot(lakeModes[0].x, lakeModes[0].z), 1.1, 3]) {
    for (let h = 0.18; h <= 16; h *= 1.17) {
      const exact = fixedFrequency(h, k0);
      const approx = shoalApprox(h, k0);
      close(approx.k / exact.k, 1, 0.008, `k at h=${h.toFixed(2)} k0=${k0}`);
      close(approx.gain / exact.gain, 1, 0.003, `gain at h=${h.toFixed(2)} k0=${k0}`);
      assert.ok(exact.k >= k0 - 1e-9, 'waves shorten in shallow water');
    }
  }
  assert.deepEqual(fixedFrequency(20, 1.1), { k: 1.1, gain: 1 });
  assert.throws(() => fixedFrequency(0, 1.1), RangeError);
});

test('Sierra shoreline taper and wave phases match the reference', () => {
  close(shoreGain(0), 0.34, 1e-12);
  close(shoreGain(0.35), 1, 1e-12);
  let prev = 0;
  for (let h = 0; h <= 0.4; h += 0.01) {
    const g = shoreGain(h);
    assert.ok(g >= prev - 1e-12);
    prev = g;
  }
  for (const mode of lakeModes) {
    const k = Math.hypot(mode.x, mode.z);
    close(mode.omega, dispersion(k), 1e-12);
    close(mode.omega ** 2 / (9.81 * k), 1, 1e-4, 'gravity waves dominate near 1 rad/m');
  }
  for (const t of [0, 0.5, 37.25, 86400, 1e6]) {
    const p = lakePhases(t);
    for (let i = 0; i < 4; i++) {
      assert.ok(p[i] >= 0 && p[i] < 2 * Math.PI + 1e-6, `bounded phase at t=${t}`);
      close(Math.sin(p[i]), Math.sin(t * lakeModes[i].omega), 2e-3);
    }
  }
});

test('water settings clamp to the Sierra Water ranges', () => {
  assert.deepEqual(normalizeWaterSettings(), { style: 'original', clarity: 1, wind: 1 });
  assert.deepEqual(normalizeWaterSettings({ style: 'lava', clarity: 9, wind: -1 }), { style: 'original', clarity: 1.6, wind: 0 });
  assert.deepEqual(normalizeWaterSettings({ style: 'sierra', clarity: 0.1, wind: 4 }), { style: 'sierra', clarity: 0.4, wind: 1.5 });
  const base = { style: 'sierra', clarity: 1.25, wind: 0.6 };
  assert.deepEqual(normalizeWaterSettings({ wind: 0.8 }, base), { style: 'sierra', clarity: 1.25, wind: 0.8 });
  assert.deepEqual(normalizeWaterSettings({ clarity: Number.NaN, wind: null }, base), base);
});

test('the procedural surface atlas is deterministic and slope-neutral', () => {
  const a = buildSurfaceAtlasData();
  const b = buildSurfaceAtlasData();
  assert.equal(a.size, 256);
  assert.equal(a.data.length, 256 * 256 * 4);
  assert.deepEqual(a.data, b.data);
  const mean = [0, 0];
  for (let i = 0; i < a.data.length; i += 4) {
    mean[0] += a.data[i];
    mean[1] += a.data[i + 1];
  }
  for (const m of mean) close(m / (256 * 256) / 255, 0.5, 0.01, 'zero mean slope');
  assert.ok(a.webMean > 0.03 && a.webMean < 0.3);
});

test('Isengard water stays original until Sierra is chosen and toggles without rebuilding', () => {
  const plain = buildIsengardDamAndWater();
  const water = createSierraWater({ clock: THREE.TSL.uniform(4) });
  const group = buildIsengardDamAndWater({ water });
  const names = ['IsengardAlpineReservoir', 'RiverIsenWater'];
  const meshes = names.map((n) => group.getObjectByName(n));
  const originals = meshes.map((m) => m.material);
  names.forEach((n, i) => {
    const ref = plain.getObjectByName(n).material;
    assert.equal(originals[i].type, ref.type);
    assert.equal(originals[i].transparent, ref.transparent);
    assert.equal(originals[i].depthWrite, ref.depthWrite);
  });
  assert.equal(water.targetCount, 2);
  assert.equal(water.atlasReady, false, 'Original mode builds no Sierra texture');

  assert.deepEqual(water.set({ style: 'sierra' }), { style: 'sierra', clarity: 1, wind: 1 });
  const sierra = meshes.map((m) => m.material);
  assert.deepEqual(sierra.map((m) => m.name), ['SierraReservoir', 'SierraRiverIsen']);
  assert.ok(sierra.every((m) => m.isMeshBasicNodeMaterial && m.transparent));
  assert.deepEqual(sierra.map((m) => m.depthWrite), originals.map((m) => m.depthWrite));
  assert.equal(water.atlasReady, true);

  water.set({ clarity: 1.4, wind: 0.3 });
  assert.deepEqual(meshes.map((m) => m.material), sierra, 'tuning reuses the compiled materials');
  assert.equal(water.uniforms.clarityU.value, 1.4);
  assert.equal(water.uniforms.windU.value, 0.3);

  water.set({ style: 'original' });
  assert.deepEqual(meshes.map((m) => m.material), originals);
  water.set({ style: 'sierra' });
  assert.deepEqual(meshes.map((m) => m.material), sierra, 'Sierra materials are cached');

  water.dispose();
  assert.deepEqual(meshes.map((m) => m.material), originals, 'dispose restores the original look');
  assert.equal(water.set({ style: 'sierra' }).style, 'original');
});

test('River Isen carries a unit downstream vector for the current', () => {
  const river = buildIsengardDamAndWater().getObjectByName('RiverIsenWater');
  const { position, aWaterFlow, uv } = river.geometry.attributes;
  assert.equal(aWaterFlow.count, position.count);
  const cols = 14;
  const centre = 7;
  for (let i = 0; i < aWaterFlow.count; i++) {
    close(Math.hypot(aWaterFlow.getX(i), aWaterFlow.getY(i)), 1, 1e-5);
  }
  for (let row = 0; row + 1 < position.count / cols; row++) {
    const a = row * cols + centre, b = a + cols;
    const dx = position.getX(b) - position.getX(a);
    const dz = position.getZ(b) - position.getZ(a);
    assert.ok(dx * aWaterFlow.getX(a) + dz * aWaterFlow.getY(a) > 0, `row ${row} flows downstream`);
    assert.ok(uv.getY(b) > uv.getY(a));
  }
});

test('Anduin foam follows the carved banks and all five submerged piers', () => {
  const { x, z, eastX, eastZ, channelWidth, waterY } = LANDMARK_TERRACES.osgiliath;
  const at = (u: number, v: number) => sampleMiddleEarth(x + eastX * u - eastZ * v, z + eastZ * u + eastX * v, {});
  const bay = bridge.span / (bridge.piers - 1);
  const tip = bridge.cutwaterOffset + bridge.pierWidth / 2;
  // The repeated shader cell is centred at the origin. The two end
  // supports must stay on dry land and not spawn phantom wakes.
  assert.equal(bridge.piers % 2, 1);
  for (let i = 0; i < bridge.piers; i++) {
    const u = -bridge.span / 2 + i * bay;
    for (const v of [-tip, 0, tip, 120]) {
      const s = at(u, v);
      assert.equal(s.isWater, i > 0 && i < bridge.piers - 1);
      if (s.isWater) close(s.y, waterY, .001);
    }
  }
  for (const v of [-350, -90, 0, 90, 350]) for (const side of [-1, 1]) {
    assert.equal(at(side * (channelWidth / 2 - .1), v).isWater, true);
    assert.equal(at(side * (channelWidth / 2 + .1), v).isWater, false);
  }
});

test('continental water swaps to a Sierra terrain variant and back', () => {
  const water = createSierraWater({ clock: THREE.TSL.uniform(0) });
  const world = createUnifiedMiddleEarth({ scene: new THREE.Scene(), water });
  const original = world.terrainMesh.material;
  const geometry = world.terrainMesh.geometry;
  assert.equal(water.atlasReady, false);
  water.set({ style: 'sierra' });
  const sierra = world.terrainMesh.material;
  assert.notEqual(sierra, original);
  assert.equal(sierra.name, 'MiddleEarthTerrainSierra');
  assert.equal(sierra.vertexColors, true);
  // The continuous valley is now part of the streamed mesh, with no shader cut-out.
  assert.equal(world.terrainMesh.geometry, geometry);
  assert.equal(sierra.maskNode, original.maskNode);
  assert.equal(sierra.positionNode, original.positionNode);
  water.set({ style: 'original' });
  assert.equal(world.terrainMesh.material, original);
  world.dispose();
  water.dispose();
});

// Generate WGSL for each Sierra material without a GPU. This catches TSL type
// errors that would otherwise only appear when the browser compiles the pipeline.
function buildWgsl(mesh: unknown, scene: unknown) {
  const canvas = { width: 640, height: 360, style: {}, addEventListener() {}, removeEventListener() {}, getContext() { return null; } };
  const renderer = new THREE.WebGPURenderer({ canvas, antialias: false });
  renderer._bindings = undefined;
  const camera = new THREE.PerspectiveCamera(45, 16 / 9, 0.5, 200000);
  camera.position.set(510, 148, -445);
  camera.lookAt(690, 92, -610);
  camera.updateMatrixWorld(true);
  const builder = new THREE.WGSLNodeBuilder(mesh, renderer);
  builder.scene = scene;
  builder.camera = camera;
  builder.build();
  return builder.fragmentShader as string;
}

test('Sierra materials generate valid-looking WGSL with only uniform-flow texture reads', () => {
  const T = THREE.TSL;
  const env = {
    sunDirU: T.uniform(new THREE.Vector3(-0.34, 0.16, -0.92).normalize()),
    nightU: T.uniform(0),
    zenithU: T.uniform(new THREE.Color(0x283544)),
    horizonU: T.uniform(new THREE.Color(0x9aa8b4)),
    belowU: T.uniform(new THREE.Color(0x4c5864)),
    hazeU: T.uniform(new THREE.Color(0x7c8b8e)),
    sunGlowU: T.uniform(new THREE.Color(1, 1, 1)),
    cloudCoverU: T.uniform(0.72),
  };
  const water = createSierraWater({ clock: T.uniform(12.5) });
  const scene = new THREE.Scene();
  const group = buildIsengardDamAndWater({ water, env, sunDirU: env.sunDirU, nightU: env.nightU });
  scene.add(group);
  water.set({ style: 'sierra' });
  scene.updateMatrixWorld(true);
  for (const name of ['IsengardAlpineReservoir', 'RiverIsenWater']) {
    const wgsl = buildWgsl(group.getObjectByName(name), scene);
    assert.match(wgsl, /refract\(/, name);
    assert.match(wgsl, /vec3<f32>\( 0\.298, 0\.058, 0\.044 \)/, `${name} uses Sierra absorption`);
    assert.doesNotMatch(wgsl, /if \([^)]*\) \{[^}]*textureSample\(/, `${name} samples outside branches`);
  }

  const world = createUnifiedMiddleEarth({ scene, water, ENV_U: env });
  const camera = new THREE.PerspectiveCamera(45, 16 / 9, 1, 200000);
  camera.position.set(108000, 600, 60000);
  camera.lookAt(108500, 0, 61000);
  camera.updateMatrixWorld(true);
  world.update(camera, 0.016, false);
  scene.updateMatrixWorld(true);
  const terrain = buildWgsl(world.terrainMesh, scene);
  assert.match(terrain, /tsl_mod_vec2\( render\.cameraPosition\.xz/, 'camera-relative atlas coordinates');
  assert.match(terrain, /asin\(/, 'depth decoded from the vertex colour');
  water.set({ style: 'original' });
  const original = buildWgsl(world.terrainMesh, scene);
  for (const shader of [original, terrain]) {
    assert.match(shader, /anduinSurface\s*=\s*vec4<f32>/, 'analytic current in both styles');
    const { x, z } = LANDMARK_TERRACES.osgiliath;
    assert.ok(shader.includes(x.toFixed(1) + ', ' + z.toFixed(1)), 'river frame is anchored at the bridge');
    const branch = shader.match(/if\s*\([^{}]+\)\s*\{[^{}]*anduinSurface\s*=[^{}]*\}/)?.[0];
    assert.ok(branch, 'current detail is computed only in the local river branch');
    assert.doesNotMatch(branch, /textureSample\(|fwidth\(|dpd[xy]\(/, 'no implicit derivatives inside the branch');
  }
  world.dispose();
  water.dispose();
});
