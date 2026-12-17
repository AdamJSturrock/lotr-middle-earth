import test from 'node:test';
import assert from 'node:assert/strict';
import { plantSites, groundY, pathX, CORE_M } from '../../public/crossing/fangornGrove.mjs';
import { forestView } from './forestAtlasBake.mjs';

const sites = plantSites();

test('the same seed plants the same grove', () => {
  assert.deepEqual(plantSites().map(s => [s.x, s.z, s.kind]), sites.map(s => [s.x, s.z, s.kind]));
  assert.notEqual(plantSites(5)[0].x, sites[0].x);
});

test('roots stand apart, on the ground and off the path', () => {
  for (const [i, s] of sites.entries()) {
    assert.equal(s.y, groundY(s.x, s.z));
    assert.ok(Math.hypot(s.x, s.z) >= 12);
    if (s.core) assert.ok(Math.abs(s.x - pathX(s.z)) >= 4.6, 'tree on the path');
    for (let j = i + 1; j < sites.length; j++) assert.ok(Math.hypot(s.x - sites[j].x, s.z - sites[j].z) >= 7, 'crowded roots');
  }
});

test('the hollow mixes all three kinds and heights stay within the valley range', () => {
  const core = sites.filter(s => s.core), share = k => core.filter(s => s.kind === k).length / core.length;
  assert.ok(core.length > 200 && core.every(s => Math.hypot(s.x, s.z) <= CORE_M));
  for (const k of [0, 1, 2]) assert.ok(share(k) > .1, 'kind ' + k + ' is missing');
  for (const s of sites) assert.ok(s.height > 14 && s.height < 54, 'height ' + s.height);
});

test('a baked view faces its own direction', () => {
  for (const [c, r] of [[0, 0], [3, 4], [7, 2]]) {
    const { dir, right, up } = forestView(c, r, 8);
    const dot = (a, b) => a.reduce((s, v, i) => s + v * b[i], 0);
    for (const [a, b] of [[dir, right], [dir, up], [right, up]]) assert.ok(Math.abs(dot(a, b)) < 1e-9);
    assert.ok(Math.abs(Math.hypot(...dir) - 1) < 1e-9 && dir[1] >= 0);
  }
});
