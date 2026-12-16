import { test } from 'node:test';
import assert from 'node:assert/strict';
import { THREE } from '../../../public/vendor/crossing-cf7c979f.mjs';
import { createTorchRanks } from '../../../public/crossing/torchRanks.mjs';

test('all bearer IDs have one rank and exactly the requested prefix lights up', () => {
  const ranks = createTorchRanks(0);
  for (const size of [0, 1, 2, 7, 63, 1024, 1025, 99991, 1_000_000]) {
    ranks.setCount(size);
    const cutoff = Math.round(size * 0.173);
    let lit = 0;
    for (let id = 0; id < size; id++) {
      const rank = ranks.rankCPU(id);
      if (ranks.idAt(rank) !== id) assert.fail(`ID ${id} has no unique rank in ${size}`);
      if (rank < cutoff) lit++;
    }
    assert.equal(lit, cutoff);
    assert.equal(ranks.idAt(size), -1);
    assert.equal(ranks.rankCPU(size), -1);
  }
  ranks.dispose();
});

test('the same size recovers the same torch bearers after growth and shrinkage', () => {
  const ranks = createTorchRanks(12345);
  const snapshot = () => Array.from({ length: 12345 }, (_, i) => ranks.idAt(i));
  const initial = snapshot();
  ranks.setCount(1_000_000);
  ranks.setCount(9);
  ranks.setCount(12345);
  assert.deepEqual(snapshot(), initial);
  ranks.setCount(0);
  ranks.setCount(12345);
  assert.deepEqual(snapshot(), initial);
  for (const bad of [-1, 1.5, NaN, 1_000_001]) {
    assert.throws(() => ranks.setCount(bad), RangeError);
    assert.equal(ranks.rankCPU(bad), -1);
    assert.equal(ranks.idAt(bad), -1);
  }
  assert.deepEqual(snapshot(), initial);
  ranks.dispose();
});

test('both GPU lookups share one unfiltered uint texture and match CPU data across row boundaries', () => {
  const ranks = createTorchRanks(1234);
  const i = THREE.TSL.uint(1024);
  const source = ranks.rank(i);
  const inverse = ranks.idNode(i);
  assert.equal(source.generateNodeType(), 'uint');
  assert.equal(inverse.generateNodeType(), 'uint');
  assert.equal(source.sampler, false);
  const map = source.value;
  assert.equal(map, inverse.value);
  const version = map.version;
  ranks.setCount(1234);
  assert.equal(map.version, version);
  ranks.setCount(1_000_000);
  assert.equal(map.version, version + 1);
  assert.equal(map, ranks.rank(i).value);
  const { data, width, height } = map.image;
  for (const id of [0, width - 1, width, width + 1, 999999]) {
    assert.equal(data[id], ranks.rankCPU(id));
    assert.equal(data[width * height / 2 + id], ranks.idAt(id));
  }
  let disposed = false;
  map.addEventListener('dispose', () => { disposed = true; });
  ranks.dispose();
  assert.equal(disposed, true);
});

test('a sparse sample spreads across consecutive formation sectors and ID strides', () => {
  const ranks = createTorchRanks(1_000_000);
  const sectors = new Uint32Array(32);
  const strides = new Uint32Array(32);
  for (let i = 0; i < 10000; i++) {
    const id = ranks.idAt(i);
    sectors[Math.floor(id * sectors.length / 1_000_000)]++;
    strides[id % strides.length]++;
  }
  // 312.5 expected per group. Catch clumping and regular bands without
  // requiring a particular seed or exact counts in any one group.
  for (const n of [...sectors, ...strides]) assert.ok(n >= 200 && n <= 425);
  ranks.dispose();
});
