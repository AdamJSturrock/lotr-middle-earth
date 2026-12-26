import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { Bone, BufferGeometry, Float32BufferAttribute, Uint16BufferAttribute, Vector3 } from 'three';
import {
  parseRobe, resamplePanel, sampleRobe, skirtMap, skirtRest, SKIRT_BOTTOM, SKIRT_TOP,
} from '../../../public/crossing/musterRobeMotion.mjs';
import { TRAIN_BOTTOM, TRAIN_COLS, TRAIN_ROWS, TRAIN_TOP } from '../../../public/crossing/musterTrain.mjs';

const read = (name: string) => {
  const file = readFileSync(new URL(`../../../public/crossing/robes/${name}.bin`, import.meta.url));
  return file.buffer.slice(file.byteOffset, file.byteOffset + file.byteLength) as ArrayBuffer;
};
const grid = (n: number) => Array.from({ length: n }, () => new Vector3());

for (const [name, tEnd, top, bottom] of [
  ['saruman', 15, TRAIN_TOP, TRAIN_BOTTOM], ['grima', 15.2, SKIRT_TOP, SKIRT_BOTTOM],
] as const) {
  test(`${name}'s baked robe stays pinned, off the floor and free of jumps`, () => {
    const track = parseRobe(read(name))!;
    assert.ok(track);
    assert.ok((track.frames - 1) / track.fps >= tEnd + 1 - 1 / track.fps, 'covers the walk and its settle');
    const { rows, cols } = track;
    const now = grid(rows * cols), last = grid(rows * cols);
    let travel = 0;
    sampleRobe(track, 0, last);
    for (let f = 1; f <= (tEnd + 1) * 60; f++) {
      sampleRobe(track, f / 60, now);
      for (let i = 0; i < now.length; i++) {
        const row = Math.floor(i / cols);
        if (!row) assert.equal(now[i].lengthSq(), 0);
        assert.ok(top + (bottom - top) * row / (rows - 1) + now[i].y > 0.0199);
        assert.ok(now[i].length() < 0.4);
        // The boot itself swings at about 3 m/s.
        assert.ok(now[i].distanceTo(last[i]) < 0.05);
        travel = Math.max(travel, now[i].length());
        last[i].copy(now[i]);
      }
    }
    assert.ok(travel > 0.1, 'the walk moves the cloth');
    sampleRobe(track, tEnd + 1, now);
    assert.ok(now.every(p => p.length() < 0.002), 'back on the authored hang');
    sampleRobe(track, 6.2, now);
    const turn = now.map(p => p.clone());
    sampleRobe(track, 60, now);
    sampleRobe(track, 6.2, now);
    assert.deepEqual(now, turn, 'a seek is a pure lookup');
  });
}

test('a truncated or foreign robe file falls back', () => {
  const good = read('grima');
  assert.equal(parseRobe(good.slice(0, good.byteLength - 2)), null);
  assert.equal(parseRobe(new TextEncoder().encode('<!DOCTYPE html><title>404</title>').buffer as ArrayBuffer), null);
  assert.equal(parseRobe(new ArrayBuffer(4)), null);
});

test('the sleeves and folds read the same cloth as the finer panel', () => {
  const rows = 24, cols = 15, fine = grid(rows * cols), coarse = grid(TRAIN_ROWS * TRAIN_COLS);
  fine.forEach((p, i) => p.set(i % cols / (cols - 1), Math.floor(i / cols) / (rows - 1), 0));
  resamplePanel(fine, rows, cols, coarse, TRAIN_ROWS, TRAIN_COLS);
  coarse.forEach((p, i) => {
    assert.ok(Math.abs(p.x - i % TRAIN_COLS / (TRAIN_COLS - 1)) < 1e-9);
    assert.ok(Math.abs(p.y - Math.floor(i / TRAIN_COLS) / (TRAIN_ROWS - 1)) < 1e-9);
  });
});

test('only the back and sides of the robe follow, never a hand, sleeve or boot', () => {
  const bones = ['Hips', 'LeftFoot', 'RightHand', 'LeftForeArm'].map((name) => {
    const b = new Bone();
    b.name = name;
    return b;
  });
  const rows = 20, cols = 32, rest = skirtRest(rows, cols);
  const pos: number[] = [], joint: number[] = [], index: number[] = [];
  const add = (x: number, y: number, z: number, j: number) => {
    pos.push(x, y, z);
    joint.push(j, 0, 0, 0);
    return joint.length / 4 - 1;
  };
  for (const p of rest) add(p.x, p.y, p.z, 0);
  for (let r = 1; r < rows; r++) {
    for (let c = 0; c < cols; c++) {
      const a = (r - 1) * cols + c, b = (r - 1) * cols + (c + 1) % cols;
      index.push(a, a + cols, b, b, a + cols, b + cols);
    }
  }
  const boot = add(0.1, 0.01, -0.06, 1);
  index.push(boot, add(0.12, 0.2, -0.06, 1), add(0.08, 0.2, -0.06, 1));
  // A hand and a sleeve joined to the skirt at its lower back.
  const seam = (rows - 5) * cols + cols / 2;
  const hand = add(0.02, 0.4, -0.3, 2), sleeve = add(-0.02, 0.4, -0.3, 3);
  index.push(seam, hand, sleeve);
  const g = new BufferGeometry();
  g.setAttribute('position', new Float32BufferAttribute(pos, 3));
  g.setAttribute('skinIndex', new Uint16BufferAttribute(joint, 4));
  g.setAttribute('skinWeight', new Float32BufferAttribute(joint.map((_, i) => i % 4 ? 0 : 1), 4));
  g.setIndex(index);
  const map = skirtMap(g, bones);
  const weight = (i: number) => map[3 * i + 2];
  assert.equal(weight(boot), 0);
  assert.equal(weight(hand), 0);
  assert.equal(weight(sleeve), 0);
  assert.equal(weight(seam), 1);
  assert.equal(weight((rows - 5) * cols), 0, 'centre front stays with the shin');
  assert.equal(weight(cols / 2), 0, 'waist stays with the body');
  for (let i = cols; i < rest.length; i++) {
    const turn = Math.abs(map[3 * i] * cols - i % cols);
    assert.ok(Math.min(turn, cols - turn) < 0.05);
    assert.ok(Math.abs(map[3 * i + 1] * (rows - 1) - Math.floor(i / cols)) < 1e-4);
  }
});
