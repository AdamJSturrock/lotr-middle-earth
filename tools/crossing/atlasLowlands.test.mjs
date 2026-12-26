import test from 'node:test';
import assert from 'node:assert/strict';
import { buildTerrain, sample } from '../../public/crossing/atlasTerrain.mjs';
import { getWorldPlace, sampleMiddleEarth, shadeVertex, WORLD_KM_TO_M } from '../../public/crossing/middleEarthTerrain.mjs';
import { forestBiome, LEAF } from '../../public/crossing/atlasWoodlands.mjs';
import { hedgerow, lowlandTint } from '../../public/crossing/atlasLowlands.mjs';

function atlasColour(x, z) {
  const half = 4, centre = half * (2 * half + 1) + half;
  const { colors } = buildTerrain({ x, z, half, range: .5 });
  return colors.slice(centre * 3, centre * 3 + 3);
}

function worldColour(x, z) {
  const wx = x * WORLD_KM_TO_M, wz = z * WORLD_KM_TO_M;
  const colors = new Float32Array(3);
  shadeVertex(colors, 0, new Float32Array(4), 0, wx, wz, sampleMiddleEarth(wx, wz), 0);
  return colors;
}

test('the atlas and the flight terrain distinguish grain, pasture, grassland and bog', () => {
  for (const shade of [atlasColour, worldColour]) {
    const pasture = shade(-651, -521.5), grain = shade(-620, -525);
    const rohan = shade(92, 40), peat = shade(467, 149);
    assert.ok(pasture[1] > 1.6 * pasture[0]);
    assert.ok(grain[0] > grain[1] && grain[1] > 2 * grain[2]);
    assert.ok(rohan[0] > rohan[1] && rohan[1] > 2 * rohan[2]);
    assert.ok(peat[2] > peat[0] && peat[1] < .6 * pasture[1]);
  }
});

test('field boundaries grow trees while the plots and settlement centres stay open', () => {
  let wooded = 0;
  for (let i = 0; i < 32; i++) for (let j = 0; j < 32; j++) {
    const x = -648 + i / 8, z = -512 + j / 8;
    const atlas = sample(x, z, {}).forest;
    const world = sampleMiddleEarth(x * WORLD_KM_TO_M, z * WORLD_KM_TO_M).forest;
    if (atlas > 0 || world > 0) assert.ok(hedgerow(x, z) > 0);
    if (atlas > .4 && world > .4) wooded++;
  }
  assert.ok(wooded > 10 && wooded < 180, wooded);
  for (const id of ['hobbiton', 'bywater', 'bree']) {
    const { ax, az, x, z } = getWorldPlace(id);
    assert.equal(sample(ax, az, {}).forest, 0);
    assert.equal(sampleMiddleEarth(x, z).forest, 0);
  }
});

test('distant fields converge to the regional average before they undersample', () => {
  const a = [], b = [];
  lowlandTint(a, 0, -651, -521.5, 0, 2);
  lowlandTint(b, 0, -620, -525, 0, 2);
  assert.deepEqual(a, b);
  assert.ok(a[1] > a[0]);
  assert.equal(lowlandTint(a, 0, 620, 259, 0, .1), 0);
});

test('broadleaf stands follow the Rushdown and Snowbourn without obstructing the rivers', () => {
  for (const [x, z] of [[120, -610], [148, 116.65]]) {
    assert.equal(forestBiome(x, z), LEAF);
    assert.ok(sample(x, z, {}).forest > .5);
    assert.ok(sampleMiddleEarth(x * WORLD_KM_TO_M, z * WORLD_KM_TO_M).forest > .5);
  }
  const stream = sample(148, 117, {});
  assert.ok(stream.isWater && stream.forest === 0);
});
