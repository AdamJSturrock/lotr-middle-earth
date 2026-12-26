import test from 'node:test';
import assert from 'node:assert/strict';
import { places, extraPlaces } from '../../public/crossing/atlasPlaces.mjs';
import { sample } from '../../public/crossing/atlasTerrain.mjs';
import { roadDistance } from '../../public/crossing/atlasRoads.mjs';
import { THREE } from '../../public/vendor/crossing-cf7c979f.mjs';
import { createSettlements } from '../../public/crossing/atlasSettlements.mjs';
import { gondorBearings } from '../../public/crossing/atlasGondor.mjs';
import { sampleMiddleEarth, WORLD_KM_TO_M } from '../../public/crossing/middleEarthTerrain.mjs';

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
    'thranduils-halls', 'pelargir', 'dol-amroth',
    'forlond', 'harlond-lindon', 'harlond']) {
    const { x, z } = byId.get(id);
    assert.equal(sample(x, z, {}).isWater, false, id);
  }
});

for (const [units, terrain] of [[1, sample], [WORLD_KM_TO_M, sampleMiddleEarth]]) {
  const atlas = units === 1;
  test((atlas ? 'atlas' : 'world') + ' river pins mark water beneath walkable bridges and quays', () => {
    const towns = createSettlements(new THREE.Scene(), units, terrain);
    const metre = atlas ? .001 : 1;
    try {
      // Distances from the channel centre to the start of the paved bank.
      for (const [id, span] of [
        ['calembel', atlas ? 36 : 9], ['linhir', atlas ? 36 : 9],
        ['ethring', atlas ? 69 : 16], ['edhellond', atlas ? 68 : 13],
      ]) {
        const site = byId.get(id);
        const x = site.x * units, z = site.z * units;
        const water = terrain(x,z,{});
        assert.ok(water.isWater, id);
        towns.update(x,z,400 * metre);
        const angle = gondorBearings[id] * Math.PI / 180;
        // Edhellond has an open channel and one waterfront to local north.
        const offsets = id === 'edhellond' ? [-span-4] : [-span-4, 0, span+4];
        for (const offset of offsets) {
          const u = x + Math.sin(angle) * offset * metre;
          const v = z + Math.cos(angle) * offset * metre;
          const deck = towns.floor(u,v);
          assert.ok(Number.isFinite(deck) && deck > water.y + metre && deck > terrain(u,v,{}).y,
            id + ' at ' + offset + ' m');
        }
      }
    } finally {
      towns.dispose();
    }
  });
}
