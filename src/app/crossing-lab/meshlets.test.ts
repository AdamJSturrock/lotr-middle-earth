import { test } from 'node:test';
import assert from 'node:assert/strict';
import { BufferAttribute, InterleavedBuffer, InterleavedBufferAttribute } from 'three';
import { activeSkinLanes } from '../../../public/crossing/army.mjs';
import { clusterise, meshletSize, skinFrame, sphereOf } from '../../../public/crossing/meshlets.mjs';

/** A sheet of `w` by `h` squares, two triangles each, in a scattered order. */
function sheet(w: number, h: number) {
  const points = new Float32Array((w + 1) * (h + 1) * 3);
  for (let y = 0; y <= h; y++) for (let x = 0; x <= w; x++) points.set([x, y, Math.sin(x * 0.3)], (y * (w + 1) + x) * 3);
  const triangles: number[][] = [];
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      const a = y * (w + 1) + x, b = a + 1, c = a + w + 1, d = c + 1;
      triangles.push([a, b, d], [a, d, c]);
    }
  }
  // Shuffled the same way every run, so neighbours are not neighbours in the list.
  for (let i = triangles.length - 1, seed = 7; i > 0; i--) {
    seed = (seed * 1103515245 + 12345) >>> 0;
    const j = seed % (i + 1);
    [triangles[i], triangles[j]] = [triangles[j], triangles[i]];
  }
  return { corners: Uint32Array.from(triangles.flat()), points };
}

test('meshlets hold every triangle once, wound as before, all full but the last', () => {
  const { corners, points } = sheet(23, 17);
  const n = corners.length / 3;
  const out = clusterise(corners, points);
  assert.equal(out.count, Math.ceil(n / meshletSize));
  assert.equal(out.corners.length, out.count * meshletSize * 3);
  assert.deepEqual(out.triangles.slice(0, -1), new Array(out.count - 1).fill(meshletSize));
  assert.equal(out.triangles.reduce((a: number, b: number) => a + b, 0), n);
  const key = (a: number, b: number, c: number) => {
    // The same triangle in any rotation, but not mirrored.
    const r = [[a, b, c], [b, c, a], [c, a, b]].sort((p, q) => p[0] - q[0])[0];
    return r.join(',');
  };
  const before = new Map<string, number>();
  for (let t = 0; t < n; t++) {
    const k = key(corners[t * 3], corners[t * 3 + 1], corners[t * 3 + 2]);
    before.set(k, (before.get(k) ?? 0) + 1);
  }
  const after = new Map<string, number>();
  out.corners.forEach((_: number, i: number) => {
    if (i % 3) return;
    const m = Math.floor(i / (meshletSize * 3)), t = (i % (meshletSize * 3)) / 3;
    const [a, b, c] = [out.corners[i], out.corners[i + 1], out.corners[i + 2]];
    if (t >= out.triangles[m]) {
      // Padding: an empty triangle on one corner, which draws nothing.
      assert.ok(a === b && b === c);
      return;
    }
    after.set(key(a, b, c), (after.get(key(a, b, c)) ?? 0) + 1);
  });
  assert.deepEqual(after, before);
});

test('meshlets are compact: each spans a small part of the sheet', () => {
  const { corners, points } = sheet(40, 40);
  const out = clusterise(corners, points);
  const sphere = new Float32Array(4);
  const radii = [];
  for (let m = 0; m < out.count; m++) {
    sphereOf(out.corners, m * meshletSize * 3, out.triangles[m], points, sphere, 0);
    radii.push(sphere[3]);
  }
  radii.sort((a, b) => a - b);
  // 64 triangles is 32 unit squares: about a 6 x 6 patch, radius about 4.
  assert.ok(radii[radii.length >> 1] < 6, `median radius ${radii[radii.length >> 1]}`);
});

test('a meshlet\'s sphere holds all its corners', () => {
  const { corners, points } = sheet(9, 9);
  const out = clusterise(corners, points);
  const sphere = new Float32Array(4);
  for (let m = 0; m < out.count; m++) {
    sphereOf(out.corners, m * meshletSize * 3, out.triangles[m], points, sphere, 0);
    for (let i = m * meshletSize * 3; i < (m * meshletSize + out.triangles[m]) * 3; i++) {
      const v = out.corners[i] * 3;
      assert.ok(Math.hypot(points[v] - sphere[0], points[v + 1] - sphere[1], points[v + 2] - sphere[2]) <= sphere[3]);
    }
  }
});

test('Muster omits only weights that are zero across the whole part', () => {
  const rigid = new BufferAttribute(new Float32Array([1, 0, 0, 0, 1, 0, 0, 0]), 4);
  assert.deepEqual(activeSkinLanes(rigid), ['x']);

  // Interleaved normalized weights can use a fourth joint only on the last
  // vertex. Joint indices in the adjacent bytes must not count as weights.
  const packed = new InterleavedBuffer(new Uint8Array([
    6, 7, 8, 9, 255, 0, 0, 0,
    2, 3, 4, 5, 127, 0, 127, 1,
  ]), 8);
  const weights = new InterleavedBufferAttribute(packed, 4, 4, true);
  assert.deepEqual(activeSkinLanes(weights), ['x', 'z', 'w']);
});

test('skinning on the CPU matches the shader\'s four weighted bone rows', () => {
  // Bone 0 moves up by 1, bone 1 turns a quarter about y; a vertex half on each.
  const rows = new Float32Array([
    1, 0, 0, 0, 0, 1, 0, 1, 0, 0, 1, 0,
    0, 0, 1, 0, 0, 1, 0, 0, -1, 0, 0, 0,
  ]);
  const out = skinFrame(rows, 0, {
    position: new Float32Array([2, 0, 0]),
    bones: new Uint32Array([0, 1, 0, 0]),
    weights: new Float32Array([0.5, 0.5, 0, 0]),
  }, new Float32Array(3));
  assert.deepEqual([...out], [1, 0.5, -1]);
});
