import assert from 'node:assert/strict';
import test from 'node:test';
import { THREE } from '../../public/vendor/crossing-cf7c979f.mjs';
import { LINE, contactFans, contactLight, contactLinePixels, contactShadowsOn } from '../../public/crossing/contactShadows.mjs';

test('contact shadows are off unless the address asks for them', () => {
  assert.equal(contactShadowsOn(''), false);
  assert.equal(contactShadowsOn('?contact=0'), false);
  assert.equal(contactShadowsOn('?mode=world&contact=1'), true);
});

test('every pixel lies on a line, wherever the sun stands', () => {
  const width = 300, height = 170;
  for (const [x, y] of [[150.3, 80.7], [0, 0], [-40.2, 60], [299.9, 169.5], [900.4, -700.1], [-5000.5, 90], [150, 4e6], [4e6, -4e6]]) {
    const seen = new Uint8Array(width * height), light = [x, y];
    const fans = contactFans(Math.trunc(x + .5), Math.trunc(y + .5), width, height);
    assert.ok(fans.length > 0 && fans.length <= 8);
    for (const fan of fans) for (let i = 0; i < LINE * fan[2] * fan[3]; i++) {
      for (const [px, py] of contactLinePixels(light, fan, i)) if (px >= 0 && py >= 0 && px < width && py < height) seen[py * width + px] = 1;
    }
    let missed = 0;
    for (let py = 0; py < height; py++) for (let px = 0; px < width; px++) {
      if (!seen[py * width + px] && Math.hypot(px + .5 - x, py + .5 - y) > 2) missed++;
    }
    assert.equal(missed, 0, `${missed} pixels missed with the sun at ${light}`);
  }
});

test('the sun projects to its pixel in front and to the opposite one behind', () => {
  const camera = new THREE.PerspectiveCamera(50, 2, .1, 1000);
  camera.coordinateSystem = THREE.WebGPUCoordinateSystem;
  camera.updateProjectionMatrix();
  camera.updateMatrixWorld();
  const [x, y, z, ahead] = contactLight(new THREE.Vector3(0, 0, -1), camera, 200, 100);
  assert.ok(Math.abs(x - 100) < 1e-6 && Math.abs(y - 50) < 1e-6 && z > 1 && ahead === 1);
  assert.equal(contactLight(new THREE.Vector3(0, .2, 1), camera, 200, 100)[3], -1);
  assert.ok(contactLight(new THREE.Vector3(1, 0, 0), camera, 200, 100).every(Number.isFinite));
});
