import { test } from 'node:test';
import assert from 'node:assert/strict';
import { MathUtils, PerspectiveCamera } from 'three';
import { visionScale } from '../../../public/crossing/musterHorizon.mjs';
import { createHorizonFocus, horizonDirection } from '../../../public/crossing/musterHorizonFocus.mjs';

function near(actual: number, expected: number) {
  assert.ok(Math.abs(actual - expected) < 0.01, `expected ${expected}, got ${actual}`);
}

function setup({ x = 0, z = 150, ridgeHeight = 0, reducedMotion = false } = {}) {
  const camera = new PerspectiveCamera(38, 16 / 9);
  camera.position.set(x, 20, z);
  camera.lookAt(camera.position.clone().add(horizonDirection));
  const vignette = { value: 0 };
  const sky = { strength: 0, visible: false, push: 0, rush: 0 };
  const horizon = {
    update(strength: number, visible: boolean, push: number, rush: number) {
      Object.assign(sky, { strength, visible, push, rush });
    },
  };
  const terrain = (sx: number) => sx > 700 && sx < 1000 ? ridgeHeight : 0;
  const focus = createHorizonFocus(camera, horizon, vignette, terrain, reducedMotion);
  function advance(frames: number, dt = 1 / 60) {
    for (let i = 0; i < frames; i++) focus.step(dt, true);
  }
  return { camera, vignette, sky, focus, advance };
}

test('the horizon is ESE at 10° elevation with north along −Z', () => {
  const { x, y, z } = horizonDirection;
  near(MathUtils.radToDeg(Math.atan2(x, -z)), 112.5);
  near(MathUtils.radToDeg(Math.atan2(y, Math.hypot(x, z))), 10);
  assert.ok(Math.abs(horizonDirection.length() - 1) < 1e-6);
});

test('the vision stays hidden off axis, then moves from a pinpoint to the full frame', () => {
  const { camera, sky, advance } = setup();
  camera.rotateY(MathUtils.degToRad(12));
  advance(180);
  assert.equal(sky.visible, false);
  assert.equal(sky.strength, 0);
  camera.rotateY(MathUtils.degToRad(-12));
  advance(22);
  assert.equal(sky.strength, 0);
  const aperture = Math.tan(MathUtils.degToRad(5)) / Math.tan(MathUtils.degToRad(19));
  const pixels = (hint: number) => 1080 * .28 * aperture * visionScale(0, 0, hint, camera.aspect);
  assert.ok(pixels(0) < 1 && pixels(1) < 4);
  for (const aspect of [.5, 1, 16/9, 21/9]) {
    const size = visionScale(1, 1, 1, aspect);
    assert.ok(.28 * size > aspect && .15 * size > 1);
  }
});

test('after 0.48 s of clear dwell the lens eases from 38° to 10° in 0.65 s', () => {
  const { camera, vignette, sky, advance } = setup();
  advance(28);
  assert.equal(camera.zoom, 1);
  assert.equal(vignette.value, 0);
  advance(1);
  assert.ok(camera.zoom > 1 && camera.getEffectiveFOV() > 10);
  advance(19); // 0.80 s, just before the middle of the zoom
  assert.ok(vignette.value > 0.45 && vignette.value < 0.5);
  advance(20);
  assert.equal(camera.fov, 38);
  near(camera.getEffectiveFOV(), 10);
  assert.equal(vignette.value, 1);
  assert.deepEqual(sky, { strength: 1, visible: true, push: 0, rush: 0 });
});

test('the punch starts at 1.22 s total, rush peaks at speed and the overshoot settles by 1.66 s', () => {
  const { camera, sky, advance } = setup();
  advance(121, 0.01);
  assert.equal(sky.push, 0);
  assert.equal(sky.rush, 0);
  advance(7, 0.01);
  assert.ok(sky.push > 0 && sky.push < 0.2);
  assert.ok(sky.rush > 0 && sky.rush < 1);
  advance(6, 0.01); // 1.34 s
  near(sky.push, 0.575);
  near(sky.rush, 1);
  advance(6, 0.01);
  assert.ok(sky.push > 1 && sky.push < 1.15);
  assert.ok(sky.rush > 0 && sky.rush < 1);
  advance(6, 0.01); // 1.46 s
  near(sky.push, 1.15);
  assert.equal(sky.rush, 0);
  near(camera.getEffectiveFOV(), 10);
  advance(10, 0.01);
  assert.ok(sky.push > 1 && sky.push < 1.15);
  advance(10, 0.01);
  assert.equal(sky.push, 1);
  assert.equal(sky.rush, 0);
});

test('drifting outside the acquisition cone while locked does not replay the punch', () => {
  const { camera, sky, advance } = setup();
  advance(120);
  camera.rotateY(MathUtils.degToRad(4.2));
  advance(12);
  assert.ok(sky.push > 0 && sky.push < 1);
  camera.rotateY(MathUtils.degToRad(-4.2));
  for (let i = 0; i < 120; i++) {
    advance(1);
    assert.ok(sky.push > 0 && sky.push <= 1);
    assert.equal(sky.rush, 0);
  }
  assert.equal(sky.push, 1);
});

test('an obstruction mid-punch cancels streaks and a fresh look needs the full dwell', () => {
  const { camera, sky, advance } = setup();
  advance(80);
  const interrupted = sky.push;
  assert.ok(interrupted > 0 && sky.rush > 0);
  camera.position.set(-100, 20, -41);
  advance(1);
  assert.ok(sky.push > 0 && sky.push < interrupted);
  assert.equal(sky.rush, 0);
  camera.position.set(0, 20, 150);
  advance(20);
  assert.equal(camera.zoom, 1);
  assert.equal(sky.push, 0);
  advance(53);
  assert.equal(sky.push, 0);
  assert.equal(sky.rush, 0);
  advance(7);
  near(sky.push, interrupted);
  assert.ok(sky.rush > 0);
});

test('turning away restores the lens selected while focused', () => {
  const { camera, vignette, sky, advance } = setup();
  advance(240);
  assert.ok(camera.zoom > 1);
  camera.fov = 30;
  camera.updateProjectionMatrix();
  advance(1);
  near(camera.getEffectiveFOV(), 10);
  camera.rotation.set(0, 0, 0);
  advance(15, 0.01);
  assert.ok(camera.zoom > 1);
  near(sky.push, 0.5);
  assert.equal(sky.rush, 0);
  advance(15, 0.01);
  assert.equal(sky.push, 0);
  assert.equal(camera.fov, 30);
  assert.equal(camera.zoom, 1);
  near(camera.getEffectiveFOV(), 30);
  assert.equal(vignette.value, 0);
});

for (const [obstacle, options] of [
  ['ridge', { ridgeHeight: 260 }],
  ['tower', { x: -100, z: -41 }],
] as const) {
  test(`a ${obstacle} across the sightline blocks focus`, () => {
    const { camera, vignette, sky, advance } = setup(options);
    advance(240);
    assert.equal(sky.visible, false);
    assert.equal(camera.zoom, 1);
    assert.equal(vignette.value, 0);
    assert.equal(sky.push, 0);
    assert.equal(sky.rush, 0);
  });
}

test('film mode and explicit reset immediately clear focus and restart dwell', () => {
  for (const film of [true, false]) {
    const { camera, vignette, sky, focus, advance } = setup();
    advance(80);
    assert.ok(camera.zoom > 1);
    assert.ok(sky.push > 0 && sky.rush > 0);
    if (film) focus.step(1 / 60, false);
    else focus.reset();
    assert.equal(camera.zoom, 1);
    assert.equal(vignette.value, 0);
    assert.deepEqual(sky, { strength: 0, visible: false, push: 0, rush: 0 });
    advance(28);
    assert.equal(camera.zoom, 1);
  }
});

test('reduced motion reveals the horizon without zoom, push or streaks', () => {
  const { camera, vignette, sky, advance } = setup({ reducedMotion: true });
  for (let i = 0; i < 120; i++) {
    advance(1);
    assert.equal(camera.zoom, 1);
    assert.equal(sky.push, 0);
    assert.equal(sky.rush, 0);
  }
  near(camera.getEffectiveFOV(), 38);
  assert.equal(vignette.value, 1);
  assert.deepEqual(sky, { strength: 1, visible: true, push: 0, rush: 0 });
});
