import assert from 'node:assert/strict';
import { test } from 'node:test';
import { verifyLipSeam } from '../../../public/crossing/musterLipRig.mjs';
import { lidAdjustment } from '../../../public/crossing/musterGaze.mjs';
import { evalDialogueVisemes } from '../../../public/crossing/muster.mjs';

const neutral = [0, 1, 2, 3, 4, 5, 1, 2, 3, 4, 7];
const rig = { count: neutral.length, corners: [0, 5], upper: [1, 2, 3, 4], lower: [6, 7, 8, 9] };
const xyz = (i: number, c: number) => c === 0 ? neutral[i] : 0;
const jawY = (i: number) => rig.lower.includes(i) ? -1 : 0;

test('lip markers require both a closed seam and the correct jaw-open direction', () => {
  assert.ok(verifyLipSeam(rig, xyz, jawY));
  assert.equal(verifyLipSeam({ ...rig, upper: rig.lower, lower: rig.upper }, xyz, jawY), false);
  assert.equal(verifyLipSeam(rig, xyz, () => 0), false);
  assert.equal(verifyLipSeam(rig, (i: number, c: number) => i === 7 ? 12 : xyz(i, c), jawY), false);
});

test('lip markers reject reversed, distant or invalid corner vertices', () => {
  for (const corners of [[5, 0], [0, 4], [0, 10], [0, 11]]) {
    assert.equal(verifyLipSeam({ ...rig, corners }, xyz, jawY), false);
  }
});

test('conversational vowels stay below the shout and soften before the next consonant', () => {
  const shout = evalDialogueVisemes(53.79, true);
  const spoken = evalDialogueVisemes(4.65, false);
  assert.ok(spoken.weights.jawOpen > 0.25 && spoken.weights.jawOpen < 0.4);
  assert.ok(shout.weights.jawOpen > spoken.weights.jawOpen + 0.1);
  assert.ok(shout.weights.jawOpen > evalDialogueVisemes(54.14, true).weights.jawOpen);
  assert.ok(evalDialogueVisemes(60.71, true).weights.jawOpen > evalDialogueVisemes(60.95, true).weights.jawOpen);
  assert.deepEqual(evalDialogueVisemes(53.79, true), shout);
});

test('the lip seam closes on bilabials and the lower lip does not cross it in a pause', () => {
  for (const [time, lead] of [[1.17, false], [6.59, false], [25.50, true], [60.09, true], [61.6, true], [62.44, true]] as const) {
    const { weights, jawAngle } = evalDialogueVisemes(time, lead);
    assert.equal(jawAngle, 0);
    for (const key of ['jawOpen', 'mouthOpen', 'mouthFunnel', 'mouthShrugLower', 'mouthClose'] as const) {
      assert.equal(weights[key], 0, key + ' at ' + time);
    }
  }
});

test('the eyes lead each chamber turn and the visible aperture follows each lid', () => {
  for (const [start, turn, end] of [[6.59, 6.73, 7.5], [13.9, 14.12, 14.94]]) {
    const gaze = evalDialogueVisemes(turn, false);
    assert.ok(gaze.gazeX > evalDialogueVisemes(start, false).gazeX + 0.25);
    assert.ok(gaze.gazeX > evalDialogueVisemes(end, false).gazeX + 0.25);
    assert.ok(gaze.gazeY > 0.1);
    assert.equal(gaze.weights.eyeBlinkLeft, 0);
  }
  assert.ok(lidAdjustment(0.6, 0.1, 0) > 0);
  assert.ok(lidAdjustment(0.1, 0.4, 0) < 0);
  assert.equal(lidAdjustment(1, 0, 1), 0);
  assert.ok(lidAdjustment(1, 0, 0) <= 0.20);
});
