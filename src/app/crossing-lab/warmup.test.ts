/**
 *   node --import tsx --test src/app/crossing-lab/warmup.test.ts
 */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { WARM_STEPS, warmPoses, within, type Orbit } from './warmup';

const close: Orbit = { tx: 100, ty: 200, yaw: -0.45, pitch: 0.42, dist: 560 };
const wide: Orbit = { tx: 300, ty: 250, yaw: -0.25, pitch: 0.78, dist: 3900 };
const opening: Orbit = { tx: 2113, ty: 1613, yaw: 0.3, pitch: 0.6, dist: 2100 };

test('the warm-up reaches both ends of the zoom and ends on the opening view', () => {
  const poses = warmPoses(close, wide, opening, 60, 9000);
  const dists = poses.map((p) => p.dist);
  assert.equal(Math.max(...dists), 9000, 'fully zoomed out: the far tree rungs');
  assert.equal(Math.min(...dists), 140, 'soldiers large enough for their finer outline');
  assert.deepEqual(poses.at(-1), opening);
});

test('the closest view never passes the camera limit', () => {
  const tight = warmPoses({ ...close, dist: 200 }, wide, opening, 60, 9000);
  assert.equal(Math.min(...tight.map((p) => p.dist)), 60);
});

test('poses are copies: drawing one cannot move a preset', () => {
  const poses = warmPoses(close, wide, opening, 60, 9000);
  for (const p of poses) p.dist = 1;
  assert.equal(close.dist, 560);
  assert.equal(wide.dist, 3900);
  assert.equal(opening.dist, 2100);
});

test('within: the work when it is quick, undefined when it is not', async () => {
  assert.equal(await within(Promise.resolve(7), 50), 7);
  assert.equal(await within(new Promise(() => {}), 20), undefined);
});

test('four named steps for the loading screen', () => {
  assert.equal(WARM_STEPS.length, 4);
});
