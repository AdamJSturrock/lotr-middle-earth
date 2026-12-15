import assert from 'node:assert/strict';
import { test } from 'node:test';
import { Scene } from 'three';
import { createJourneyLine, deepingJourney } from '../../../public/crossing/atlasJourney.mjs';
import { roadDistance } from '../../../public/crossing/atlasRoads.mjs';
import { sample } from '../../../public/crossing/atlasTerrain.mjs';

test('the journey runs from the south gate through both junctions to the keep', () => {
  const start = deepingJourney(0), end = deepingJourney(1);
  assert.deepEqual([start.x, start.z, start.km], [0, .58, 0]);
  assert.deepEqual([end.x, end.z, end.km], [5 - .042, 72 - .161, start.total]);
  assert.deepEqual(deepingJourney(-.1), start);
  assert.deepEqual(deepingJourney(1.1), end);
  assert.ok(end.total > 88 && end.total < 89);
  const approach = Math.hypot(.18,.26) + Math.hypot(.133,.186) + Math.hypot(.035,.074) + Math.hypot(.006,.019);
  for (const [km, x, z] of [
    [36.593476, -9.2, 34.5], // west bank of the Isen
    [60.282654, 10, 48], // turn off the Great West Road
    [end.total - approach, 5.3, 71.3],
    [end.total - Math.hypot(.006,.019), 4.952, 71.82],
  ]) {
    const p = deepingJourney(km / end.total);
    assert.ok(Math.hypot(p.x - x, p.z - z) < 1e-6, `off route at ${km} km`);
  }
});

test('equal progress covers equal road distance with a continuous forward heading', () => {
  let previous = deepingJourney(0);
  const { total } = previous;
  for (let i = 0; i <= 1000; i++) {
    const p = deepingJourney(i / 1000);
    assert.ok(Math.abs(p.km - total * i / 1000) < 1e-10);
    assert.ok(roadDistance(p.x, p.z) < 1e-8);
    assert.ok(Math.abs(Math.hypot(p.dx, p.dz) - 1) < 1e-10);
    assert.ok(p.dx * previous.dx + p.dz * previous.dz > .99, `abrupt turn at ${p.km} km`);
    if (i) assert.ok((p.x - previous.x) * p.dx + (p.z - previous.z) * p.dz > 0);
    previous = p;
  }
});

test('one hidden orbit line follows the journey just above land and water', () => {
  const scene = new Scene();
  const line = createJourneyLine(scene);
  try {
    assert.equal(line.parent, scene);
    assert.equal(line.type, 'Line');
    assert.equal(line.visible, false);
    assert.equal(line.material.depthTest, false);
    assert.equal(line.material.depthWrite, false);
    assert.equal(line.material.fog, false);
    assert.ok(line.renderOrder > 2);
    const points = line.geometry.getAttribute('position');
    const { total } = deepingJourney(1);
    let km = 0, water = 0;
    for (let i = 0; i < points.count; i++) {
      const x = points.getX(i), z = points.getZ(i);
      if (i) {
        const step = Math.hypot(x - points.getX(i - 1), z - points.getZ(i - 1));
        assert.ok(step > 0 && step < .026);
        km += step;
      }
      const p = deepingJourney(km / total);
      assert.ok(Math.hypot(x - p.x, z - p.z) < .00001);
      const surface = sample(x, z, {});
      if (surface.isWater) water++;
      assert.ok(Math.abs(points.getY(i) - surface.y - .002) < .00001);
    }
    assert.ok(water > 0, 'missed the river crossing');
    assert.ok(Math.abs(km - total) < .00001);
  } finally {
    scene.remove(line);
    line.geometry.dispose();
    line.material.dispose();
  }
});
