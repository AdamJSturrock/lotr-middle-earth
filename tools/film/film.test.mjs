import assert from 'node:assert/strict';
import { test } from 'node:test';
import { parsePerformance } from '../../public/crossing/musterPerformance.mjs';
import { FRAME, HD_CUTS, REFERENCE_END, REFERENCE_START, referenceTime } from '../../src/app/muster-lab/filmTiming.ts';
import { captureJob, filmShots, samplePlan } from './plan.mjs';

test('every shot is sampled inside its own cuts, on whole film frames', () => {
  const plan = samplePlan(), shots = filmShots();
  assert.equal(shots.length, HD_CUTS.length + 1);
  assert.equal(shots.at(-1).to, REFERENCE_END);
  for (const { shot, from, to } of shots) {
    const mine = plan.samples.filter((s) => s.shot === shot);
    assert.ok(mine.length >= 3, `shot ${shot}`);
    for (const { t, frame } of mine) {
      assert.ok(t > from + FRAME && t < to - FRAME, `shot ${shot} at ${t}`);
      // The scene and the clip must show the same moment the lab's own comparison would show.
      assert.ok(Math.abs(referenceTime(t, true) - (frame + 0.5) * FRAME) < 1e-9);
    }
  }
  assert.deepEqual(plan.samples.map((s) => s.id), plan.samples.map((_, i) => i + 1));
  assert.ok(plan.samples[0].t > REFERENCE_START);
});

test('a chosen shot makes a job of paused film frames at 12:5', () => {
  const plan = samplePlan({ only: [5] }), job = captureJob(plan, { width: 1200, count: 100000 });
  assert.deepEqual([...new Set(plan.samples.map((s) => s.shot))], [5]);
  assert.deepEqual(job.viewport, [1200, 500]);
  assert.match(job.query, /^t=[\d.]+&count=100000$/);
  assert.deepEqual(job.tasks[0], { type: 'film', name: 'r_001', t: plan.samples[0].t });
});

test('a MediaPipe track plays through the lab parser', () => {
  const frames = [0, 1].map((i) => ({ t: 36 + i * FRAME, shot: 5, confidence: 0.9, weights: { browInnerUp: 0.4, jawOpen: 0.2 } }));
  const track = parsePerformance({ actor: 'saruman', frames }, ['browInnerUp', 'jawOpen']);
  const vis = { weights: { browInnerUp: 0, jawOpen: 0 } };
  track.apply(36, vis);
  assert.ok(Math.abs(vis.weights.browInnerUp - 0.36) < 1e-9);
});
