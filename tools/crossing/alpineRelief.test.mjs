import assert from 'node:assert/strict';
import test from 'node:test';
import { relief } from '../../public/crossing/atlasRelief.mjs';
import { sample } from '../../public/crossing/atlasTerrain.mjs';
import { atlasToWorld, sampleMiddleEarth } from '../../public/crossing/middleEarthTerrain.mjs';

function world(x, z) {
  const p = atlasToWorld(x, z);
  return sampleMiddleEarth(p.x, p.z, {});
}

test('the three horns above Moria stand clear of their shoulders in both scales', () => {
  for (const [x, z] of [[50, -327], [44, -305], [58, -298]]) {
    const summit = world(x, z).y;
    assert.ok(summit > 3000 && summit < 4200);
    for (let i = 0; i < 12; i++) {
      const angle = i * Math.PI / 6;
      const a = x + 3 * Math.sin(angle), b = z + 3 * Math.cos(angle);
      assert.ok(relief(x, z) - relief(a, b) > .35);
      assert.ok(summit - world(a, b).y > 150);
    }
  }
});

test('glacial valleys have low, broad floors between high flanks', () => {
  // Each section crosses the valley centre, both shoulders and both walls.
  for (const [name, x, z, shoulder, wall] of [
    ['Dimrill Dale', 67, -306, 2, 7],
    ['Harrowdale', 127, 143, 2, 8],
    ['Blue Mountains', -884, -795, 4, 10],
  ]) {
    const centre = sample(x, z, {}).y;
    for (const side of [-1, 1]) {
      const low = sample(x + side * shoulder, z, {}).y;
      assert.ok(Math.abs(low - centre) < .2, name);
      assert.ok(sample(x + side * wall, z, {}).y - low > .5, name);
    }
  }
  assert.equal(world(67, -306).isWater, true);
  assert.equal(sample(67, -306, {}).y, .742);
});

test('the High Pass and Redhorn Pass are saddles across the divide', () => {
  for (const [x, z] of [[64, -660], [49, -319]]) {
    const pass = relief(x, z);
    for (const side of [-1, 1]) {
      assert.ok(relief(x + side * 7, z + 2) < pass);
      assert.ok(relief(x, z + side * 4) > pass);
    }
  }
});

test('the terraces enclose Rivendell without flooding the settlement', () => {
  const site = world(5, -641), river = world(7, -640);
  assert.equal(site.isWater, false);
  assert.equal(river.isWater, true);
  assert.ok(site.y > river.y);
  for (const x of [2, 13]) assert.ok(world(x, -640).y > site.y + 200);
});

test('glacier cuts match across the relief grid and regional bounds', () => {
  for (const [x, z] of [[64, -306], [67, -304], [128, 143], [7, -640],
    [-12, -640], [28, -640], [7, -663], [7, -622], [50, -370], [100, -298]]) {
    const e = 1e-6;
    assert.ok(Math.abs(relief(x - e, z) - relief(x + e, z)) < 1e-4);
    assert.ok(Math.abs(relief(x, z - e) - relief(x, z + e)) < 1e-4);
  }
});
