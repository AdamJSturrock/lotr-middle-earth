import { test } from 'node:test';
import assert from 'node:assert/strict';
import { glide, groundMove, longestStep, pace, sprint, ticker } from '../../../public/crossing/keys.mjs';

const near = (a: number[], b: number[]) => a.forEach((v, i) => assert.ok(Math.abs(v - b[i]) < 1e-9, `${a} vs ${b}`));

test('glide moves a share of the reach a second, frame-rate independent', () => {
  const w = new Set(['KeyW']);
  assert.equal(glide(w, 1 / 60, 100).forward, 100 * pace / 60);
  // Two half frames go as far as one whole one.
  assert.equal(glide(w, 1 / 120, 100).forward * 2, glide(w, 1 / 60, 100).forward);
  // Speed scales with the reach: the same feel close in and far out.
  assert.equal(glide(w, 0.05, 1000).forward / glide(w, 0.05, 10).forward, 100);
});

test('glide reads every direction, arrows included, and Shift sprints', () => {
  assert.ok(glide(new Set(['ArrowUp']), 0.05, 10).forward > 0);
  assert.ok(glide(new Set(['KeyS']), 0.05, 10).forward < 0);
  assert.ok(glide(new Set(['KeyD']), 0.05, 10).right > 0);
  assert.ok(glide(new Set(['ArrowLeft']), 0.05, 10).right < 0);
  assert.ok(glide(new Set(['KeyE']), 0.05, 10).up > 0);
  assert.ok(glide(new Set(['KeyQ']), 0.05, 10).up < 0);
  assert.deepEqual(glide(new Set(['KeyW', 'KeyS']), 0.05, 10), { forward: 0, right: 0, up: 0 });
  assert.equal(glide(new Set(['KeyW', 'ShiftLeft']), 0.05, 10).forward, sprint * glide(new Set(['KeyW']), 0.05, 10).forward);
});

test('glide keeps diagonals no faster and caps a long frame', () => {
  const { forward, right } = glide(new Set(['KeyW', 'KeyD']), 0.05, 10);
  assert.ok(Math.abs(Math.hypot(forward, right) - glide(new Set(['KeyW']), 0.05, 10).forward) < 1e-12);
  assert.equal(glide(new Set(['KeyW']), 5, 10).forward, glide(new Set(['KeyW']), longestStep, 10).forward);
  assert.equal(glide(new Set(['KeyW']), -1, 10).forward, 0);
});

test('groundMove goes the way the camera faces, flat over the ground', () => {
  // Looking down -z from above: forward is -z, right is +x.
  near(groundMove([0, 50, 0], [0, 0, -50], [0, 1, 0], { forward: 2, right: 0, up: 0 }), [0, 0, -2]);
  near(groundMove([0, 50, 0], [0, 0, -50], [0, 1, 0], { forward: 0, right: 3, up: 0 }), [3, 0, 0]);
  // Looking down +x: right is +z.
  near(groundMove([0, 5, 0], [10, 0, 0], [0, 1, 0], { forward: 1, right: 1, up: 0.5 }), [1, 0.5, 1]);
  // Straight down: forward is the camera's up, laid flat.
  near(groundMove([0, 50, 0], [0, 0, 0], [0, 0, -1], { forward: 1, right: 0, up: 0 }), [0, 0, -1]);
});

test('ticker gives seconds between frames, 0 the first time', () => {
  const tick = ticker();
  assert.equal(tick(1000), 0);
  assert.equal(tick(1016), 0.016);
});
