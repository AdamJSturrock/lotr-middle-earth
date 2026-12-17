import assert from 'node:assert/strict';
import { test } from 'node:test';
import * as THREE from 'three';
import { createLipSolver, LEAD } from '../../../public/crossing/musterLipRig.mjs';
import { parsePerformance } from '../../../public/crossing/musterPerformance.mjs';

const pose = () => ({
  weights: {
    jawOpen: 0.24, mouthOpen: 0.10, mouthClose: 0, mouthPucker: 0,
    mouthStretchLeft: 0, mouthPressRight: 0, browInnerUp: 0.16,
    eyeBlinkLeft: 0, eyeWideLeft: 0.7, eyeLookDownLeft: 0.45, eyeWideRight: 0.6,
  },
  jawAngle: 0.24 * 0.16,
});
const channels = Object.keys(pose().weights);
const source = 'vision-landmarks';

// Exercise both the preserved indices after refinement and a remapped
// replacement with a different jaw response and fewer lip pairs.
function fixture(lead: boolean, fitted = false) {
  const rig = fitted ? {
    count: lead ? 23729 : 23498, corners: lead ? [11981, 6137] : [11870, 6082],
    upper: [1, 2, 3], lower: [4, 5, 6],
  } : lead ? LEAD : { count: 8, corners: [0, 7], upper: [1, 2, 3], lower: [4, 5, 6] };
  const geo = new THREE.BufferGeometry();
  const attr = () => new THREE.BufferAttribute(new Float32Array((rig.count + (lead ? 2 : 0)) * 3), 3);
  const p = attr();
  p.setX(rig.corners[0], -0.022).setX(rig.corners[1], 0.022);
  const [jaw, open, close, pucker, stretch, press] = Array.from({ length: 6 }, attr);
  rig.upper.forEach((u, i) => {
    const x = (i + 1) / (rig.upper.length + 1) - 0.5;
    p.setX(u, x * 0.044).setX(rig.lower[i], x * 0.044);
    jaw.setY(rig.lower[i], -(lead ? 0.028 : 0.018) * (1 - Math.abs(x)));
    open.setY(u, 0.007);
    close.setY(u, -0.009);
    pucker.setY(u, 0.002);
    if (i === 0) press.setY(u, -0.008);
  });
  pucker.setX(rig.corners[1], -0.006);
  stretch.setX(rig.corners[1], 0.004);
  if (lead) geo.userData.originalVertexCount = rig.count;
  geo.setAttribute('position', p);
  geo.morphTargetsRelative = true;
  geo.morphAttributes.position = [jaw, open, close, pucker, stretch, press];
  const face = new THREE.SkinnedMesh(geo);
  face.morphTargetDictionary = {
    'ARKit.JawOpen': 0, mouthOpen: 1, mouthClose: 2, mouthPucker: 3,
    mouthStretch_L: 4, mouthPress_R: 5,
  };
  if (!lead || fitted) face.userData.musterLipRig = rig;
  if (fitted) {
    // Each side can raise the upper edge by about 2.7 mm.
    for (const side of ['Left', 'Right']) {
      const delta = attr();
      for (const i of rig.upper) delta.setY(i, 0.0027);
      face.morphTargetDictionary!['mouthUpperUp' + side] = geo.morphAttributes.position.push(delta) - 1;
    }
  }
  const solver = createLipSolver({ getObjectByName: () => face }, lead);
  assert.ok(solver);
  return solver;
}

for (const lead of [true, false]) {
  const actor = lead ? 'saruman' : 'grima';
  test(actor + ' matches the measured opening after simultaneous jaw, lip and corner motion', () => {
    const solver = fixture(lead);
    const weights = { jawOpen: 0.82, mouthPucker: 0.45, mouthStretchLeft: 0.6, browInnerUp: 0.8 };
    const track = parsePerformance({ actor, source, frames: [
      { t: 1, shot: 1, lipGapRatio: 0.18, weights },
      { t: 1.1, shot: 1, lipGapRatio: 0, weights: { ...weights, mouthClose: 1 } },
    ] }, channels);
    for (const t of [1.1, 1, 1.05, 1, 1.1]) {
      const vis = pose();
      track.apply(t, vis, solver);
      const w = vis.weights;
      const width = 44 - 6 * w.mouthPucker + 4 * w.mouthStretchLeft;
      const height = (lead ? 28 : 18) * w.jawOpen + 7 * w.mouthOpen + 2 * w.mouthPucker - 9 * w.mouthClose;
      assert.ok(Math.abs(height / width - 0.18 * (1.1 - t) / 0.1) < 1e-6);
      assert.equal(vis.jawAngle, w.jawOpen * (lead ? 0.16 : 0.14));
      assert.equal(w.browInnerUp, 0.8);
      if (t === 1.1) assert.equal(w.jawOpen, 0);
    }
  });
}

test('a unilateral lip press cannot cross the opposite lip at the edge of the mouth', () => {
  const solver = fixture(false);
  const w = { ...pose().weights, mouthPressRight: 1 };
  solver.fit(w, 0.04);
  assert.ok(Math.abs(solver.measure(w) - 0.04) < 1e-6);
  const edgeGap = 18 * 0.75 * w.jawOpen + 7 * w.mouthOpen - 8 * w.mouthPressRight;
  assert.ok(edgeGap >= -1e-6);
  assert.ok(w.mouthPressRight > 0 && w.mouthPressRight < 1);
});

test('a shout can exceed jaw-only travel when the lips also open', () => {
  const solver = fixture(true);
  const w = { ...pose().weights, mouthOpen: 0.8 };
  solver.fit(w, 0.70); // 30.8 mm required, but the jaw alone can move only 28 mm.
  assert.ok(Math.abs(solver.measure(w) - 0.70) < 1e-6);
  assert.ok(Math.abs(w.jawOpen - 0.9) < 1e-6);
  assert.equal(w.mouthOpen, 0.8);
});

test('confidence blends apertures, blink limits stay local and cuts do not interpolate', () => {
  const solver = fixture(true);
  const frames = [
    { t: 0, shot: 1, lipGapRatio: 0.2, weights: { eyeBlinkLeft: 1 } },
    { t: 0.04, shot: 2, lipGapRatio: 0.4, weights: { eyeBlinkLeft: 1 }, confidence: 0.5 },
    { t: 0.08, shot: 2, lipGapRatio: 0, weights: { eyeBlinkLeft: 0 }, confidence: 0 },
  ];
  const track = parsePerformance({ actor: 'saruman', source, frames }, channels);
  for (const t of [0.02, 0.08]) {
    const vis = pose();
    track.apply(t, vis, solver);
    assert.deepEqual(vis, pose());
  }
  const vis = pose();
  track.apply(0, vis, solver);
  assert.equal(vis.weights.eyeWideLeft, 0);
  assert.equal(vis.weights.eyeLookDownLeft, 0);
  assert.equal(vis.weights.eyeWideRight, 0.6);
  const partial = pose();
  const gap = solver.measure(partial.weights);
  track.apply(0.04, partial, solver);
  assert.ok(Math.abs(solver.measure(partial.weights) - (0.4 + gap) / 2) < 1e-6);
});

test('a tracked lip seal overrides the inhale while an uncertain closure keeps the blend', () => {
  const solver = fixture(false);
  const frames = [0.9, 0.5].map((confidence, i) => ({
    t: i * 0.04, confidence, lipGapRatio: 0, weights: { mouthClose: 1 },
  }));
  const track = parsePerformance({ actor: 'grima', source, frames }, channels);
  const closed = pose(), partial = pose();
  const rest = solver.measure(partial.weights);
  track.apply(0, closed, solver);
  track.apply(0.04, partial, solver);
  assert.ok(rest > 0);
  assert.ok(solver.measure(closed.weights) < 1e-6);
  assert.ok(Math.abs(solver.measure(partial.weights) - rest / 2) < 1e-6);
});

test('unmeasured input retains direct target weights and malformed observations fail early', () => {
  const parse = (frame: unknown) => parsePerformance({ actor: 'saruman', source, frames: [frame] }, channels);
  const sample = { t: 0, weights: { jawOpen: 0.63 } };
  const vis = pose();
  parse(sample).apply(0, vis, fixture(true));
  assert.equal(vis.weights.jawOpen, 0.63);
  for (const lipGapRatio of [-1, 1.5, NaN, null, '0.23']) {
    assert.throws(() => parse({ ...sample, lipGapRatio }), /lipGapRatio/);
  }
  assert.throws(() => parse({ ...sample, shot: {} }), /shot/);
});

test('fitted close-ups show the tooth line without stretching a seal or changing other shots', () => {
  for (const lead of [true, false]) {
    const solver = fixture(lead, true);
    const actor = lead ? 'saruman' : 'grima';
    const shot = lead ? 7 : 9;
    const lipGapRatio = lead ? 0.53 : 0.07;
    const weights = { ...pose().weights, mouthOpen: 0, mouthUpperUpLeft: 0, mouthUpperUpRight: 0 };
    const sample = { weights, shot, lipGapRatio };
    const track = parsePerformance({ actor, source, frames: [
      { t: 0, ...sample }, { t: 1, ...sample, lipGapRatio: 0 }, { t: 2, ...sample, shot: 3 },
    ] }, Object.keys(weights));
    const at = (t: number) => {
      const vis = { weights: { ...weights }, jawAngle: 0 };
      track.apply(t, vis, solver);
      return vis.weights;
    };
    const w = at(0);
    const lift = 2.7 * (w.mouthUpperUpLeft + w.mouthUpperUpRight);
    assert.ok(lead ? lift > 3.9 && lift < 4.1 : lift > 1.7 && lift < 1.9);
    assert.ok(Math.abs(solver.measure(w) - (lead ? 0.378 : 0.12)) < 1e-6);
    assert.equal(w.mouthStretchLeft, lead ? 0.48 : 0);
    assert.equal(solver.measure(at(1)), 0);
    assert.equal(at(1).mouthUpperUpLeft, 0);
    assert.ok(Math.abs(solver.measure(at(2)) - lipGapRatio) < 1e-6);
    assert.equal(at(2).mouthUpperUpLeft, 0);
    assert.deepEqual(at(0), w);
  }
});

test('calibrated lids preserve full blinks, the opposite lid and the stock performance', () => {
  const weights = { eyeBlinkLeft: 0, eyeBlinkRight: 1, eyeWideLeft: 0.12,
    eyeWideRight: 0.2, eyeSquintLeft: 0.22, browOuterUpLeft: 0.25 };
  const track = parsePerformance({ actor: 'saruman', source, frames: [
    { t: 0, shot: 7, weights }, { t: 1, shot: 10, weights },
  ] }, Object.keys(weights));
  const at = (t: number, fitted: boolean) => {
    const vis = { weights: { ...weights }, jawAngle: 0 };
    track.apply(t, vis, fixture(true, fitted));
    return vis.weights;
  };
  const shout = at(0, true), quiet = at(1, true);
  assert.ok(shout.browOuterUpLeft > weights.browOuterUpLeft);
  assert.ok(shout.eyeWideLeft > weights.eyeWideLeft);
  assert.ok(quiet.eyeBlinkLeft > 0 && quiet.eyeBlinkLeft < 0.4);
  assert.equal(quiet.eyeBlinkRight, 1);
  assert.equal(quiet.eyeWideRight, 0);
  assert.equal(at(0, false).eyeWideLeft, weights.eyeWideLeft);
  assert.equal(at(1, false).eyeBlinkLeft, 0);
  assert.deepEqual(at(1, true), quiet);
});
