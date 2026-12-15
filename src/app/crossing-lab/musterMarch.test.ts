import assert from 'node:assert/strict';
import { test, type TestContext } from 'node:test';
import { createEntsMarch } from '../../../public/crossing/entsMarch.mjs';
import { gatePhase, wallRadius } from '../../../public/crossing/musterFlood.mjs';
import { PerspectiveCamera } from 'three';
import { GLTFLoader } from '../../../public/vendor/crossing-cf7c979f.mjs';

function proceduralMarch(t: TestContext) {
  // Keep the procedural cast in place without starting any asset requests.
  t.mock.method(GLTFLoader.prototype, 'loadAsync', () => new Promise<never>(() => {}));
  const march = createEntsMarch();
  t.after(() => march.dispose());
  const camera = new PerspectiveCamera();
  const frame = () => {
    march.frameCamera(camera);
    return [...camera.position.toArray(), ...camera.quaternion.toArray()];
  };
  march.setActive(true);
  return { march, camera, frame };
}

test('replaying the flood restarts the water and camera together on a running clock', (t) => {
  const { march, camera, frame } = proceduralMarch(t);
  const sample = () => ({
    pose: frame(), progress: march.floodProgress, level: march.floodLevel,
  });
  march.setMode('flood');
  march.update(0);
  const start = sample();
  assert.ok(start.progress < gatePhase && start.level < 0);
  assert.ok(Math.hypot(camera.position.x, camera.position.z) > wallRadius);

  let firstInside: number | undefined;
  for (let i = 1; i <= 120; i++) {
    march.update(0.1);
    march.frameCamera(camera);
    if (Math.hypot(camera.position.x, camera.position.z) < wallRadius) {
      firstInside ??= march.floodProgress;
    }
  }
  assert.ok(firstInside !== undefined && firstInside >= gatePhase && firstInside < 1,
    'Camera should cut into the courtyard after the front clears the arch and before full flood');
  const filled = sample();
  assert.equal(filled.progress, 1);
  assert.ok(filled.level > 0);
  assert.ok(Math.hypot(camera.position.x, camera.position.z) < wallRadius);

  march.setMode('flood');
  assert.equal(march.floodProgress, start.progress);
  assert.equal(march.floodLevel, start.level);
  march.update(0);
  assert.deepEqual(sample(), start);
  march.setMode('siege');
  assert.equal(march.floodProgress, 0);
  assert.ok(march.floodLevel < 0);
});

test('reselecting march resets the moving lead and deactivation releases the camera', (t) => {
  const { march, camera, frame } = proceduralMarch(t);
  march.setMode('march');
  march.update(0);
  const start = frame();
  for (let i = 1; i <= 10; i++) march.update(0.1);
  assert.notDeepEqual(frame(), start);
  march.setMode('march');
  march.update(0);
  assert.deepEqual(frame(), start);

  march.setActive(false);
  camera.position.set(4, 5, 6);
  camera.rotation.set(0.2, -0.6, 0);
  const manual = [...camera.position.toArray(), ...camera.quaternion.toArray()];
  march.update(0.1);
  assert.deepEqual(frame(), manual);
});
