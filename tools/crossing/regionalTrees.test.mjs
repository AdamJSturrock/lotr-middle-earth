import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { createHash } from 'node:crypto';
import { THREE } from '../../public/vendor/crossing-cf7c979f.mjs';
import { forestSheets } from '../../public/crossing/forestSheets.mjs';
import { buildFangornForestAndStumps } from '../../public/crossing/isengardLandscape.mjs';
import { buildMiddleEarthTerrain, sampleMiddleEarth, WORLD_KM_TO_M, WORLD_PLACES } from '../../public/crossing/middleEarthTerrain.mjs';
import { roadDistance } from '../../public/crossing/atlasRoads.mjs';
import { regionalTreeSites, TREE_STRIDE } from '../../public/crossing/regionalTrees.mjs';

test('the six immutable view sheets match the recipe manifest', () => {
  assert.equal(Object.keys(forestSheets).length, 6);
  for (const { file } of Object.values(forestSheets)) {
    const bytes = readFileSync(new URL('../../public/crossing/forest-views/' + file, import.meta.url));
    const digest = createHash('sha256').update(bytes).digest('hex').slice(0, 10);
    assert.ok(file.endsWith('-' + digest + '.webp'));
  }
});

test('Muster keeps mesh coverage while loading, then selects both card tiers without camera movement', () => {
  const sheets = { revision: 0, entries: {} };
  for (const [name, sheet] of Object.entries(forestSheets)) {
    sheets.entries[name] = { ...sheet, texture: new THREE.Texture(), ready: false };
  }
  const { userData: { stats, updateLod } } = buildFangornForestAndStumps({ sheets });
  const camera = new THREE.PerspectiveCamera(60, 16 / 9, .1, 20000);
  camera.position.set(0, 5000, 0);
  camera.lookAt(0, 0, 0);
  camera.updateMatrixWorld();
  updateLod(camera, 720);
  const n = stats.drawnByRung[2];
  assert.ok(n > 5000);
  assert.deepEqual(stats.drawnByRung, [0, 0, n, 0]);
  for (const sheet of Object.values(sheets.entries)) sheet.ready = true;
  sheets.revision++;
  updateLod(camera, 720);
  assert.deepEqual(stats.drawnByRung, [0, 0, 0, n]);
  updateLod(camera, 5000);
  // A few shorter trees can still fall below the staggered 14-pixel boundary.
  const [, , blended, single] = stats.drawnByRung;
  assert.ok(blended > .95 * n);
  assert.equal(blended + single, n);
});

test('streaming preserves trunk locations, clear paths and canopy when moving across Fangorn', () => {
  const request = { cx: 14976, cz: -17280, alt: 120, half: 64, renderDistM: 60000 };
  function grove(q) {
    const mesh = buildMiddleEarthTerrain(q);
    assert.equal(mesh.canopy.length * 3, mesh.positions.length * 4);
    assert.ok(mesh.canopy.every(Number.isFinite));
    const sites = regionalTreeSites(q, mesh);
    assert.ok(sites.length / TREE_STRIDE > 5000);
    const centre = [];
    for (let i = 0; i < sites.length; i += TREE_STRIDE) {
      const x = sites[i], y = sites[i+1], z = sites[i+2];
      if (sites[i+3] >= 6) continue;
      if (Math.hypot(x-request.cx, z-request.cz) > 300) continue;
      const terrain = sampleMiddleEarth(x, z);
      assert.ok(Number.isFinite(y) && terrain.forest > 0 && !terrain.isWater);
      assert.ok(roadDistance(x/WORLD_KM_TO_M, z/WORLD_KM_TO_M) >= .0449);
      for (const [xx, zz] of centre) assert.ok(Math.hypot(xx-x, zz-z) > 4.19);
      centre.push([x, z, ...sites.slice(i+3, i+TREE_STRIDE)]);
    }
    assert.ok(centre.length > 100);
    return centre;
  }
  assert.deepEqual(grove(request), grove({ ...request, cx: request.cx + 384 }));
});

test('the Lórien grove stays broadleaf', () => {
  const q = { cx: 26400, cz: -61380, alt: 100, half: 52, renderDistM: 60000 };
  const sites = regionalTreeSites(q, buildMiddleEarthTerrain(q));
  let count = 0, narrow = 0;
  for (let i = 0; i < sites.length; i += TREE_STRIDE) {
    if (Math.hypot(sites[i] - q.cx, sites[i+2] - q.cz) > 500) continue;
    if (sites[i+3] >= 6) continue;
    const species = sites[i+3] >> 1;
    assert.ok(species === 0 || species === 2);
    if (species === 2) narrow++;
    count++;
  }
  assert.ok(count > 300 && narrow > count * .65 && narrow < count);
});

test('the three world shortcuts open above the matching canopy within individual tree range', () => {
  for (const id of ['fangorn', 'lorien', 'mirkwood']) {
    const { preset } = WORLD_PLACES.find(place => place.id === id);
    const [x, y, z] = preset.eye;
    const ground = sampleMiddleEarth(x, z);
    assert.ok(ground.forest > .5 && y - ground.y > 70 && y - ground.y < 260, id);
    assert.ok(preset.target[1] < y, id);
  }
});

test('a wood stays in view from the ground to high above the mountains', () => {
  const { preset: { eye: [cx, , cz] } } = WORLD_PLACES.find(place => place.id === 'fangorn');
  for (const alt of [40, 400, 1500, 3000, 6000, 9000, 14000, 20000]) {
    const q = { cx, cz, alt, half: 64, renderDistM: 60000 }, sites = regionalTreeSites(q, buildMiddleEarthTerrain(q));
    let single = 0, cliff = 0, below = 0, reach = 0;
    for (let i = 0; i < sites.length; i += TREE_STRIDE) {
      const d = Math.hypot(sites[i] - cx, sites[i+2] - cz), kind = sites[i+3];
      assert.ok(Number.isFinite(sites[i+1]) && kind >= 0 && kind < 10);
      if (kind < 6 && Math.hypot(d, alt) < 2800) single++;
      else if (kind < 6) cliff++;
      if (d < alt) below++;
      reach = Math.max(reach, d);
    }
    assert.ok(alt < 1200 ? single > 1000 : single < 3000, alt + ' m: ' + single + ' single trees');
    assert.ok(alt < 400 || below > 40, alt + ' m: only ' + below + ' under the camera');
    // Far off, only ground too steep for a grove still carries single trees.
    assert.ok(cliff < 10000, alt + ' m: ' + cliff + ' far single trees');
    assert.ok(reach > 12000, alt + ' m: woods end at ' + reach);
    assert.ok(sites.length / TREE_STRIDE < 65000);
  }
});

test('the ground wears the colour of the wood on it', () => {
  for (const [id, gold] of [['fangorn', false], ['lorien', true]]) {
    const { preset: { eye: [cx, , cz] } } = WORLD_PLACES.find(place => place.id === id);
    const { canopy, positions } = buildMiddleEarthTerrain({ cx, cz, alt: 400, half: 32, renderDistM: 60000 });
    let best = 0;
    for (let i = 0; i < canopy.length; i += 4) if (canopy[i + 3] > canopy[best + 3] && Math.hypot(positions[i / 4 * 3] - cx, positions[i / 4 * 3 + 2] - cz) < 900) best = i;
    const [r, g, b, cover] = canopy.slice(best, best + 4);
    assert.ok(cover > .5 && b < g && b < r * 1.2, id);
    assert.equal(r > g, gold, id);
  }
});
