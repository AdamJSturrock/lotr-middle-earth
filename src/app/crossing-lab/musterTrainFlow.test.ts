import assert from 'node:assert/strict';
import { test } from 'node:test';
import { Vector3 } from 'three';
import { bakeTrain, TRAIN_COLS, TRAIN_ROWS } from '../../../public/crossing/musterTrain.mjs';

test('each calf sweeps its own fold back before the hem catches up and falls', () => {
  // A straight walk isolates the alternating heel contact from turning inertia.
  const speed = 0.85, stride = 1.22, tEnd = 4;
  const sample = bakeTrain({
    tEnd,
    sample: (t: number) => ({ dist: Math.min(t, tEnd) * speed, speed: t < tEnd ? speed : 0, heading: 0 }),
  }, stride);
  const panel = Array.from({ length: TRAIN_COLS * TRAIN_ROWS }, () => new Vector3());
  const hem = (TRAIN_ROWS - 1) * TRAIN_COLS;
  for (const half of [0, 0.5]) {
    const caught = hem + (half === 0 ? TRAIN_COLS - 2 : 1);
    const free = hem + (half === 0 ? 1 : TRAIN_COLS - 2);
    const pose = (phase: number) => sample((1 + half + phase) * stride / speed, panel);
    pose(0.30);
    const calf = panel[caught - TRAIN_COLS].z;
    const edge = panel[caught].z;
    assert.ok(calf < edge - 0.02);
    pose(0.43);
    assert.ok(panel[caught - TRAIN_COLS].z > calf && panel[caught].z < edge);
    assert.ok(panel[caught].z < panel[free].z - 0.04);
    assert.ok(panel[caught].y > 0.015 && panel[free].y < 0.005);
    pose(0.56);
    assert.ok(panel[caught].y < 0.005);
  }
});
