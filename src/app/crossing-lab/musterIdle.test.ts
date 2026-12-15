import { test } from 'node:test';
import assert from 'node:assert/strict';
import { planCells } from '../../../public/crossing/army.mjs';
import { pictureLayout } from '../../../public/crossing/armyLayout.mjs';

const layout = pictureLayout({ acting: true });
const spans = {
  walk: { start: 0, frames: 64 },
  strike: [{ start: 64, frames: 32 }],
  fall: [{ start: 96, frames: 16 }],
};
const first = layout.fallFrom(0);

test('Muster idle starts at phase zero and carries motion across both ends of the loop', () => {
  const { plan, standing, fallen } = planCells({ spans }, layout, true);
  const idle = [first, first + 1, first + 2, first + 3];
  for (let i = 0; i < idle.length; i++) {
    const pose = plan[idle[i]];
    assert.equal(pose.frame, 96 + 4 * i);
    assert.equal(pose.phase, i / 4);
    assert.equal(pose.action, 2);
    assert.equal(pose.next, idle[(i + 1) % 4]);
    assert.equal(pose.back, idle[(i + 3) % 4]);
    assert.equal(pose.nextPhase, plan[pose.next].phase);
    assert.equal(pose.backPhase, plan[pose.back].phase);
    assert.equal(pose.fall, undefined);
  }
  // The same lists drive the dot colours and ground shadow areas.
  assert.deepEqual(fallen, idle);
  assert.deepEqual(standing, Array.from({ length: first }, (_, i) => i));
});

test('actual falls keep their individual centres, hold still and finish on the last frame', () => {
  const { plan, fallen } = planCells({ spans }, layout);
  for (let i = 0; i < 4; i++) {
    const pose = plan[first + i];
    assert.equal(pose.frame, [100, 104, 107, 111][i]);
    assert.deepEqual(pose.fall, [0, i]);
    assert.equal(pose.next, first + i);
    assert.equal(pose.back, first + i);
  }
  assert.deepEqual(fallen, [first + 3]);
  const missing = planCells({ spans: { ...spans, fall: [] } }, layout);
  assert.deepEqual(missing.fallen, missing.standing);
});
