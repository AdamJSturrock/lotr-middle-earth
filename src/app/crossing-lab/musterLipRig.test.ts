import assert from 'node:assert/strict';
import { test } from 'node:test';
import { verifyLipSeam } from '../../../public/crossing/musterLipRig.mjs';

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
