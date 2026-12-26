import test from 'node:test';
import assert from 'node:assert/strict';
import { places, extraPlaces } from '../../public/crossing/atlasPlaces.mjs';
import { sample } from '../../public/crossing/atlasTerrain.mjs';
import { roadDistance } from '../../public/crossing/atlasRoads.mjs';

const destinations = [...places, ...extraPlaces];
const byId = new Map(destinations.map(p => [p.id, p]));

test('atlas destinations have distinct links, names and usable camera targets', () => {
  assert.equal(byId.size, destinations.length);
  assert.equal(new Set(destinations.map(p => p.name)).size, destinations.length);
  for (const { id, name, description, aliases = [], region, x, z, range } of destinations) {
    assert.match(id, /^[a-z0-9]+(?:-[a-z0-9]+)*$/);
    for (const label of [name, description, region, ...aliases]) {
      assert.ok(label && label.trim() === label, id);
    }
    assert.ok(x >= -1350 && x <= 1550 && z >= -1460 && z <= 1250, id);
    assert.ok(Number.isFinite(range) && range > 0, id);
    assert.ok(Number.isFinite(sample(x, z, {}).y), id);
  }
});

test('named crossings sit on both the road and the river', () => {
  for (const id of ['brandywine-bridge', 'sarn-ford', 'last-bridge', 'fords-of-isen',
    'crossings-of-poros', 'crossings-of-erui']) {
    const { x, z } = byId.get(id);
    assert.ok(roadDistance(x, z) < .01, id);
    assert.ok(sample(x, z, {}).isWater, id);
  }
});

test('riverside and coastal towns are on dry ground', () => {
  for (const id of ['hobbiton', 'bywater', 'bucklebury', 'haysend', 'annuminas',
    'thranduils-halls', 'pelargir', 'dol-amroth', 'linhir', 'ethring', 'calembel',
    'forlond', 'harlond-lindon', 'harlond', 'edhellond']) {
    const { x, z } = byId.get(id);
    assert.equal(sample(x, z, {}).isWater, false, id);
  }
});
