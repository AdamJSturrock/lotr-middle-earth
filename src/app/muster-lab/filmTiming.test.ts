import assert from 'node:assert/strict';
import test from 'node:test';
import { crowdMotion, FILM, FRAME, HD_CUTS, REFERENCE_DURATION, REFERENCE_END, REFERENCE_START, referenceTime, referenceNotice, stepFrame } from './filmTiming';

test('HD comparison has no held frame at either end of the film or after a shorter media load', () => {
  assert.equal(referenceTime(0, false), null);
  assert.equal(referenceTime(REFERENCE_START, true), 0);
  assert.equal(referenceTime(REFERENCE_END - 0.001, false), 1616.5 * FRAME);
  assert.equal(referenceTime(REFERENCE_END, true), null);
  assert.equal(referenceTime(72.5, false), null);
  assert.equal(referenceTime(FILM, false), null);
  assert.equal(referenceTime(5, false, 3), null);
});

test('rounded shot marks seek to the first source frame after the cut', () => {
  // Zero-based first frames after each of the eleven cuts in the local HD clip.
  const cuts = [
    [18.60, 418], [22.14, 503], [30.75, 709], [35.99, 835], [39.79, 926],
    [52.34, 1227], [53.84, 1263], [55.71, 1308], [58.84, 1383], [63.82, 1502], [67.99, 1602],
  ];
  for (const [t, frame] of cuts) {
    assert.equal(referenceTime(t, false), (frame + 0.5) * FRAME);
    assert.equal(referenceTime(stepFrame(t, -1), false), (frame - 0.5) * FRAME);
    assert.equal(referenceTime(stepFrame(t, 1), false), (frame + 1.5) * FRAME);
    assert.ok(Math.abs(referenceTime(t, true)! - frame * FRAME) < FRAME / 2);
  }
});

test('stepping back onto a cut from either direction restores its camera time', () => {
  for (const { t } of HD_CUTS) {
    assert.equal(stepFrame(stepFrame(t, -1), 1), t);
    assert.equal(stepFrame(stepFrame(t, 1), -1), t);
  }
});

test('the comparison pane and wipe handle only appear for available footage', () => {
  assert.ok(referenceNotice(0, REFERENCE_DURATION, false));
  assert.equal(referenceNotice(REFERENCE_START, REFERENCE_DURATION, false), null);
  assert.ok(referenceNotice(REFERENCE_END, REFERENCE_DURATION, false));
  assert.ok(referenceNotice(30.75, REFERENCE_DURATION, true));
  assert.equal(referenceNotice(30.75, REFERENCE_DURATION, false), null);
});

test('crowd interpolation follows the browser cadence without changing film speed', () => {
  for (const hz of [30, 60, 75, 90, 120, 144]) {
    const intervals = [NaN, 0, 180, ...Array(7).fill(1000 / hz)];
    assert.equal(crowdMotion(intervals), hz > 60 ? 'Adaptive' : 'Baked');
  }
  assert.equal(crowdMotion([]), 'Baked');
  assert.equal(crowdMotion([8, 9, 8]), 'Baked');
});
