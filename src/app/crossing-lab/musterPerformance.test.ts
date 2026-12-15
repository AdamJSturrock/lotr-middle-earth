import { test } from 'node:test';
import assert from 'node:assert/strict';
import { parsePerformance } from '../../../public/crossing/musterPerformance.mjs';

const shapes = ['jawOpen', 'mouthOpen', 'eyeBlinkLeft'];
const pose = () => ({
  weights: { jawOpen: 0.2, mouthOpen: 0.3, eyeBlinkLeft: 0.4 },
  jawAngle: 0.032,
  gazeX: 0.1,
});

function near(actual: number, expected: number) {
  assert.ok(Math.abs(actual - expected) < 1e-10, `Expected ${expected}, got ${actual}`);
}

test('absolute seconds support forward and reverse seeks, exact boundaries and dropouts', () => {
  const frames = [
    { t: 1, weights: { jawOpen: 0 } },
    { t: 1.1, weights: { jawOpen: 1 } },
    { t: 3, weights: { jawOpen: 0.45 } },
    { t: 3.25, weights: { jawOpen: 0.65 } },
  ];
  const track = parsePerformance({ actor: 'saruman', frames }, shapes);
  assert.equal(track.actor, 'saruman');
  frames[0].weights.jawOpen = 1;
  for (const [t, jaw] of [[1.05, 0.5], [3.125, 0.55], [1, 0], [3.25, 0.65], [3, 0.45], [1.1, 1], [1.05, 0.5]]) {
    const vis = pose();
    track.apply(t, vis);
    near(vis.weights.jawOpen, jaw);
    near(vis.jawAngle, jaw * 0.16);
    assert.equal(vis.weights.mouthOpen, 0.3);
    assert.equal(vis.gazeX, 0.1);
  }
  for (const t of [0.999, 1.1001, 2, 2.999, 3.251, NaN, Infinity]) {
    const vis = pose();
    track.apply(t, vis);
    assert.deepEqual(vis, pose());
  }
});

test('missing and low-confidence samples return smoothly to the current dialogue pose', () => {
  const track = parsePerformance({
    actor: 'grima',
    frames: [
      { t: 0, weights: { jawOpen: 1, mouthOpen: 0.7 }, confidence: 0.5 },
      { t: 0.1, weights: { jawOpen: 0, eyeBlinkLeft: 0.9 }, confidence: 0 },
      { t: 0.2, weights: { eyeBlinkLeft: 1 } },
      { t: 0.3, weights: { mouthOpen: 0.1 } },
    ],
  }, new Set(shapes));
  assert.equal(track.actor, 'grima');
  const vis = pose();
  track.apply(0.05, vis);
  near(vis.weights.jawOpen, 0.4);
  near(vis.jawAngle, 0.4 * 0.14);
  near(vis.weights.mouthOpen, 0.4);
  assert.equal(vis.weights.eyeBlinkLeft, 0.4);
  const inactive = pose();
  track.apply(0.1, inactive);
  assert.deepEqual(inactive, pose());
  const sparse = pose();
  track.apply(0.25, sparse);
  near(sparse.weights.eyeBlinkLeft, 0.7);
  near(sparse.weights.mouthOpen, 0.2);
  assert.equal(sparse.jawAngle, pose().jawAngle);
  assert.equal(sparse.weights.jawOpen, pose().weights.jawOpen);
});

test('a single frame applies only at its timestamp and only to permitted morphs', () => {
  const weights = JSON.parse('{"eyeBlinkLeft":1,"constructor":1,"__proto__":1,"unrelated":0.5}');
  const track = parsePerformance({ actor: 'grima', frames: [{ t: 0, weights }] }, shapes);
  const vis = pose();
  track.apply(0.01, vis);
  assert.deepEqual(vis, pose());
  track.apply(0, vis);
  assert.deepEqual(vis.weights, { ...pose().weights, eyeBlinkLeft: 1 });
  assert.equal(vis.jawAngle, pose().jawAngle);
});

test('invalid tracks fail before playback', () => {
  const good = { t: 1, weights: { jawOpen: 1 } };
  const parse = (frames: unknown) => parsePerformance({ actor: 'saruman', frames }, shapes);
  assert.throws(() => parsePerformance(null, shapes), /actor/);
  assert.throws(() => parsePerformance({ actor: 'unknown', frames: [good] }, shapes), /actor/);
  for (const bad of [null, {}, [], [null], [1], [{}], [{ t: 0, weights: [] }], [{ t: 0, weights: {} }],
    [{ t: 0, weights: { unrelated: 0 } }], [good, good], [good, { ...good, t: 0 }]]) {
    assert.throws(() => parse(bad));
  }
  for (const bad of [-1, NaN, Infinity, '0', null, true]) {
    assert.throws(() => parse([{ ...good, t: bad }]), /time/);
  }
  for (const bad of [-0.1, 1.01, '0.5', NaN, Infinity, null, {}, false]) {
    assert.throws(() => parse([{ ...good, weights: { jawOpen: bad } }]), /weight/);
    assert.throws(() => parse([{ ...good, confidence: bad }]), /confidence/);
  }
});
