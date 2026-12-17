import { test } from 'node:test';
import assert from 'node:assert/strict';
import { Vector3 } from 'three';
import { sampleHeroWalk, balconyLift } from '../../../public/crossing/muster.mjs';
import { bakeTrain, TRAIN_COLS, TRAIN_ROWS } from '../../../public/crossing/musterTrain.mjs';
import { bakeSleeveMotion, fitSleeveMotion } from '../../../public/crossing/musterSleeveMotion.mjs';

const walk = { tEnd: 15, sample: (time: number) => sampleHeroWalk(time, true) };
const stride = walk.sample(walk.tEnd).dist / (10 + 1 / 33);

test('an offline train solve interpolates in film time and rejects an unpinned bake', () => {
  const size = TRAIN_COLS * TRAIN_ROWS;
  const offsets = Array(961 * size * 3).fill(0);
  offsets[(60 * size + TRAIN_COLS) * 3] = .08;
  const track = { version: 1, start: 0, fps: 60, frames: 961, cols: TRAIN_COLS, rows: TRAIN_ROWS, offsets };
  const pose = Array.from({length: size}, () => new Vector3());
  const t = 1 + .5 / 60;
  bakeTrain(walk, stride, track)(t, pose);
  assert.ok(Math.abs(pose[TRAIN_COLS].x - .04) < 1e-6);
  offsets[0] = .2;
  const fallback = Array.from({length: size}, () => new Vector3());
  bakeTrain(walk, stride, track)(t, pose);
  bakeTrain(walk, stride)(t, fallback);
  assert.deepEqual(pose, fallback);
});

test('each sleeve swings and settles with both seams held through seeks', () => {
  const apply = fitSleeveMotion(64, 64);
  const peak = (pose: Float32Array) => Math.max(...pose.map(Math.abs));
  for (const sign of [1, -1]) {
    const sample = bakeSleeveMotion(walk, stride, balconyLift, sign);
    const field = (t: number) => {
      const p = new Float32Array(65 * 64 * 3);
      apply(p, sample(t), balconyLift(t, sign < 0), t < 15 ? 1 : 0);
      assert.ok(p.every(Number.isFinite));
      assert.equal(peak(p.subarray(0, 64 * 3)), 0);
      assert.equal(peak(p.subarray(-64 * 3)), 0);
      return p;
    };
    const walkPose = field(11.9);
    assert.ok(peak(walkPose) > .003);
    const lift = peak(field(53.8));
    assert.ok(lift > .008 && lift < .07);
    assert.ok(peak(field(55.4)) < lift);
    assert.equal(peak(field(58)), 0);
    assert.deepEqual(field(11.9), walkPose);
    assert.equal(peak(field(20)), 0);
    if (sign > 0) {
      const reach = [23.5, 23.7, 24, 24.4, 24.6];
      assert.ok(Math.max(...reach.map(t => peak(field(t)))) > .001);
    }
  }
});
