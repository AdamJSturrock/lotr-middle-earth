import { test } from 'node:test';
import assert from 'node:assert/strict';
import { THREE } from '../../../public/vendor/crossing-cf7c979f.mjs';
import { createTorchSystem, indexTorchCasters } from '../../../public/crossing/nightTorches.mjs';
import { formationAnchor, TICKS_PER_METRE } from '../../../public/crossing/musterFormation.mjs';

function setup() {
  const camera = new THREE.PerspectiveCamera(46, 1.5, 0.02, 5000);
  const clock = THREE.TSL.uniform(0);
  const positions = [-10, 10, 31, 42];
  const torches = positions.map((x, i) => ({ x, y: 3, z: 5, phase: i * 3.55, speed: 1 }));
  const system = createTorchSystem({ torches, clock, lightPoolSize: 2 });
  function sample(cameraX: number, time: number, movement = 0) {
    camera.position.set(cameraX, 2, 4);
    clock.value = time;
    system.update(1, camera, time, true, (i: number, x: Float32Array) => {
      x[i] = positions[i] + movement;
    });
    return system.lights.map(light => ({ x: light.position.x, intensity: light.intensity }));
  }
  return { positions, sample };
}

test('lights follow their bearers through rank swaps and change owners only while dark', () => {
  const { positions, sample } = setup();
  assert.deepEqual(sample(-2, 1).map(light => light.x), [-10, 10]);
  // The second bearer overtakes the first in the distance ranking.
  assert.deepEqual(sample(2, 1.03).map(light => light.x), [-10, 10]);
  assert.deepEqual(sample(4, 1.04, 1.5).map(light => light.x), [-8.5, 11.5]);

  let previous = sample(4, 1.05);
  let transfers = 0;
  for (let frame = 1; frame <= 60; frame++) {
    const now = sample(Math.min(39, 4 + frame), 1.05 + frame / 60);
    assert.notEqual(now[0].x, now[1].x);
    for (const [slot, light] of now.entries()) {
      assert.ok(positions.includes(light.x), 'Light left its bearer');
      if (light.x !== previous[slot].x) {
        assert.equal(light.intensity, 0);
        transfers++;
      }
    }
    previous = now;
  }
  assert.equal(transfers, 2);
  assert.deepEqual(previous.map(light => light.x).sort((a, b) => a - b), [31, 42]);
  assert.ok(previous.every(light => light.intensity > 0));
});

test('seeking during a handoff restores the sampled lights and their flicker immediately', () => {
  const { sample } = setup();
  const start = sample(-2, 1);
  const jumped = sample(20, 1.02);
  // Stay below the camera cut threshold so the clock must reset the handoff.
  assert.ok(jumped[0].intensity > 0 && jumped[0].intensity < start[0].intensity);
  assert.deepEqual(sample(-2, 1), start);
  const destination = setup().sample(20, 3);
  assert.deepEqual(sample(20, 3), destination);
  assert.deepEqual(sample(20, 3), destination);
});

test('a torch pool uses the nearest six other feet across cell boundaries and clears empty slots', () => {
  const points = [
    [-0.1, 0.1], [2.5, 0], [-0.2, 0.5], [1.8, 0], [0.6, -0.4],
    [-1.7, 0], [1, 0], [0, 2.3], [0, -3.1], [19, -2],
  ];
  const positions = new Uint8Array(points.length * 4);
  const packed = new DataView(positions.buffer);
  points.forEach(([x, z], i) => {
    packed.setUint16(i * 4, 32768 + Math.round(x * TICKS_PER_METRE));
    packed.setUint16(i * 4 + 2, 32768 + Math.round(z * TICKS_PER_METRE));
  });
  const layout = { count: points.length, positions };
  const nearest = indexTorchCasters(layout);
  const out = new Float32Array(12).fill(-2);
  nearest({ soldierId: 0, ...formationAnchor(layout, 0) }, out, 6);
  assert.deepEqual([...out.slice(6)], [2, 4, 6, 5, 3, 7]);
  nearest({ soldierId: 9, ...formationAnchor(layout, 9) }, out, 6);
  assert.deepEqual([...out.slice(6)], [-1, -1, -1, -1, -1, -1]);
  assert.ok(out.slice(0, 6).every(id => id === -2));
});
