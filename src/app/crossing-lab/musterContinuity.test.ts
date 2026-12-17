import assert from 'node:assert/strict';
import { test } from 'node:test';
import { PerspectiveCamera, Scene, Vector3 } from 'three';
import { buildMiddleEarthTerrain, sampleMiddleEarth, WORLD_PLACES } from '../../../public/crossing/middleEarthTerrain.mjs';
import { createHorizon } from '../../../public/crossing/musterHorizon.mjs';
import { createHorizonFocus } from '../../../public/crossing/musterHorizonFocus.mjs';

test('the continental mesh covers the basin at flight and overview distances', () => {
  for (const [cx, cz, alt, renderDistM] of [[0, 0, 80, 60000], [800, 4300, 6000, 60000], [0, 0, 14000, 120000]]) {
    const { indices, positions, half, rings } = buildMiddleEarthTerrain({ cx, cz, alt, renderDistM, half: 24 });
    assert.equal(indices.length, half ** 2 * (1 + 3 * rings) * 6);
    assert.ok(positions.every(Number.isFinite));
    const center = half * (2 * half + 2);
    assert.ok(indices.includes(center));
    if (!cx && !cz) assert.ok(positions[center * 3 + 1] < -28, 'leave the detailed excavations open');
  }
});

test('the southern skyline retains its profile and joins the normal flight grid', () => {
  const { positions, indices, colors, biomes, half, rings, vertexCount, triangleCount } =
    buildMiddleEarthTerrain({ cx: 0, cz: 0, half: 64, alt: 35, renderDistM: 60000 });
  const coarse = rings * (half * 2 + 1) ** 2;
  assert.ok(vertexCount > coarse && vertexCount - coarse < 35000);
  assert.equal(positions.length, 3 * vertexCount);
  assert.equal(colors.length, 3 * vertexCount);
  assert.equal(biomes.length, 4 * vertexCount);
  assert.equal(indices.length, triangleCount * 3);
  assert.ok(positions.every(Number.isFinite) && colors.every(Number.isFinite) && biomes.every(Number.isFinite));
  let peak = 0, area = 0;
  for (let j = 0; j < indices.length; j += 3) {
    const a = 3 * indices[j], b = 3 * indices[j + 1], c = 3 * indices[j + 2];
    const dx = positions[c] - positions[a], dz = positions[b + 2] - positions[a + 2];
    const cross = dx * dz - (positions[b] - positions[a]) * (positions[c + 2] - positions[a + 2]);
    assert.ok(cross > 0, 'no reversed, out-of-range or empty triangles');
    area += cross / 2;
    if (Math.abs(positions[a]) < 5000 && positions[a + 2] > 18000 && positions[a + 2] < 22000) {
      assert.ok(cross <= 96 ** 2);
      peak = Math.max(peak, positions[a + 1]);
    }
  }
  assert.ok(peak > 2500);
  assert.equal(area, (positions[coarse * 3 - 1] * 2) ** 2);
  // At the outer edge of the parent ring the fine samples follow the
  // chord between the shared vertices, even across a steep slope.
  const edge = new Map<number, number>();
  for (let j = 0; j < positions.length; j += 3) {
    if (positions[j + 2] === 24576) edge.set(positions[j], positions[j + 1]);
  }
  const start = { y: 0 }, end = { y: 0 };
  sampleMiddleEarth(0, 24576, start);
  sampleMiddleEarth(768, 24576, end);
  for (let i = 0; i <= 8; i++) assert.ok(Math.abs(edge.get(i * 96)! - (start.y + (end.y - start.y) * i / 8)) < .001);
});

test('the gaze follows the tower from different parts of the world and releases on turn', () => {
  const tower = WORLD_PLACES.find(p => p.id === 'barad-dur');
  assert.ok(tower);
  const target = new Vector3(tower.x, tower.y + 1200, tower.z);
  const camera = new PerspectiveCamera(38, 16 / 9);
  const vignette = { value: 0 };
  const focus = createHorizonFocus(camera, { update() {} }, vignette, () => 0);
  function advance(seconds: number) {
    for (let i = 0; i < seconds * 60; i++) focus.step(1 / 60, true, target);
  }
  for (const [x, y, z] of [[0, 35, 25], [21000, 3150, 8000], [target.x + 2100, target.y - 500, target.z]]) {
    camera.position.set(x, y, z);
    const aim = x === 0 ? new Vector3(target.x, y, target.z) : target;
    camera.lookAt(aim);
    advance(.3);
    assert.equal(camera.zoom, 1);
    advance(1.7);
    assert.ok(camera.getEffectiveFOV() < 11);
    assert.equal(vignette.value, 1);
    assert.equal(focus.immersed, true);
    camera.lookAt(x, y, z - 250);
    advance(.5);
    assert.equal(camera.zoom, 1);
    assert.equal(vignette.value, 0);
    assert.equal(focus.immersed, false);
  }
});

test('a full-frame vision restores the previous camera layers even on a failed draw', () => {
  const camera = new PerspectiveCamera(), scene = new Scene();
  camera.layers.enable(4);
  const original = camera.layers.mask;
  const horizon = createHorizon(scene, camera, 0, new Vector3(1, 0, 0));
  const vision = scene.getObjectByName('Muster horizon')!;
  assert.ok(vision.layers.test(camera.layers));
  assert.throws(() => horizon.drawImmersed(() => {
    assert.ok(vision.layers.test(camera.layers));
    assert.ok(!camera.layers.isEnabled(0));
    throw new Error('interrupted');
  }), /interrupted/);
  assert.equal(camera.layers.mask, original);
  horizon.dispose();
  assert.equal(scene.children.length, 0);
});
