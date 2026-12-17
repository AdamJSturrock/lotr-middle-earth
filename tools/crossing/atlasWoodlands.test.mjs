import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  FIR, FOREST_GOLD, ITHILIEN, LEAF, MIRK, OLD,
  forestBiome, forestDensity, forestPalette,
} from '../../public/crossing/atlasWoodlands.mjs';
import { places } from '../../public/crossing/atlasPlaces.mjs';
import { roads } from '../../public/crossing/atlasRoads.mjs';
import { rivers } from '../../public/crossing/atlasWaters.mjs';
import { sample } from '../../public/crossing/atlasTerrain.mjs';
import { sampleMiddleEarth, WORLD_KM_TO_M } from '../../public/crossing/middleEarthTerrain.mjs';

function cinema(x, z) {
  return sampleMiddleEarth(x * WORLD_KM_TO_M, z * WORLD_KM_TO_M);
}

test('the map canopy and the unified terrain agree at major forest destinations', () => {
  for (const [id, biome] of [
    ['fangorn', OLD], ['lorien', FOREST_GOLD], ['mirkwood', MIRK],
    ['lindon', LEAF], ['druwaith-iaur', LEAF],
  ]) {
    const { x, z } = places.find(p => p.id === id);
    assert.equal(forestBiome(x, z), biome, id);
    assert.ok(sample(x, z, {}).forest > .5, id);
    assert.ok(cinema(x, z).forest > .5, id);
  }
});

test('Fangorn covers the headwaters, the wooded shoulder and the east edge of Isengard', () => {
  for (const [x, z] of [[65, -180], [55, -50], [17, 0], [12, -12], [9, -15]]) {
    assert.equal(forestBiome(x, z), OLD);
    assert.ok(sample(x, z, {}).forest > .5, [x, z].join(', '));
  }
  assert.ok(forestPalette(68, -79, .4, 15).coniferBias < .3);
  assert.equal(forestPalette(68, -79, .4, 850).kind, FIR);
  assert.equal(forestPalette(120, -279, .4, 850).coniferBias, 0);
});

test('regional stands survive the actual terrain, water and tree-line masks', () => {
  for (const [name, x, z, biome] of [
    ['Silverlode', 192, -281, FOREST_GOLD], ['Forest River', 408, -760, MIRK],
    ['Narrows', 322, -395, MIRK], ['Southern Mirkwood', 274, -287, MIRK],
    ['Old Forest', -532, -474, OLD], ['Chetwood', -454, -544, LEAF],
    ['Trollshaws', -68, -601, LEAF], ['Woody End', -613, -482, LEAF],
    ['Bindbole Wood', -653, -546, LEAF], ['Eryn Vorn', -680, -139, OLD],
    ['Firien Wood', 187, 153, LEAF], ['Drúadan Forest', 393, 231, LEAF],
    ['Grey Wood', 431, 254, LEAF], ['North Ithilien', 481, 228, ITHILIEN],
    ['Rhûn northeast shore', 962, -287, LEAF],
    ['Ithilien', 518, 324, ITHILIEN], ['South Ithilien', 485, 451, ITHILIEN],
  ]) {
    assert.equal(forestBiome(x, z), biome, name);
    assert.ok(cinema(x, z).forest > .45, name);
  }
});

test('the East Bight, grasslands and settled sites stay open', () => {
  for (const [x, z] of [
    [437, -395], [441, -377], [92, 40], [2, 36], [469, 265],
    [209, -285], [476, 342], [-560, -513], [622, 251],
  ]) {
    assert.equal(cinema(x, z).forest, 0, [x, z].join(', '));
  }
  for (const id of ['isengard', 'helms-deep', 'edoras', 'bree', 'shire', 'rivendell', 'minas-tirith']) {
    const { x, z } = places.find(p => p.id === id);
    assert.equal(sample(x, z, {}).forest, 0, id);
    assert.equal(cinema(x, z).forest, 0, id);
  }
  assert.equal(forestDensity(68, -79, 2), 0);
});

test('roads and river channels remain clear right through dense woods', () => {
  for (const paths of [roads, rivers]) {
    let crossings = 0;
    for (const { name, points } of paths) for (const [x, z] of points) {
      if (forestDensity(x, z, .1) >= .5) crossings++;
      assert.equal(sample(x, z, {}).forest, 0, name);
      assert.equal(cinema(x, z).forest, 0, name);
    }
    assert.ok(crossings > 100);
  }
});

test('woodland coverage is continuous across spatial bins and surveyed sections', () => {
  for (const [x, z] of [[64, -128], [384, -512], [256, -391], [-64, -592], [-512, -471]]) {
    const here = forestDensity(x, z, .2);
    for (const delta of [-1e-6, 1e-6]) {
      assert.ok(Math.abs(here - forestDensity(x + delta, z + delta, .2)) < 1e-4);
    }
  }
});

test('atlas streaming keeps regional species, clears the East Bight and repopulates on return', async () => {
  const { THREE } = await import('../../public/vendor/crossing-cf7c979f.mjs');
  const { createWoodland } = await import('../../public/crossing/atlasForest.mjs');
  const scene = new THREE.Scene();
  const woodland = createWoodland(scene, sample);
  function visit(x, z) {
    // Allow both resident grids to finish their per-frame budgets.
    for (let i = 0; i < 45; i++) woodland.update(x, z, .05);
    const counts = {};
    for (const mesh of scene.children) {
      counts[mesh.name] = mesh.count;
      for (const attr of [mesh.instanceMatrix, mesh.instanceColor]) {
        assert.ok(mesh.count <= attr.count);
        assert.ok(attr.array.subarray(0, mesh.count * attr.itemSize).every(Number.isFinite));
      }
    }
    return counts;
  }
  try {
    const fangorn = visit(68, -79);
    assert.ok(fangorn['Atlas old growth near'] > 0);
    const lorien = visit(120, -279);
    assert.equal(lorien['Atlas fir near'] + lorien['Atlas fir far'], 0);
    assert.ok(lorien['Atlas broadleaf near'] > 0);
    assert.ok(Object.values(visit(437, -395)).every(n => n === 0));
    assert.deepEqual(visit(68, -79), fangorn);
  } finally {
    woodland.dispose();
  }
  assert.equal(scene.children.length, 0);
});
