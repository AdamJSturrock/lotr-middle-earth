import test from 'node:test';
import assert from 'node:assert/strict';
import { THREE } from '../../public/vendor/crossing-cf7c979f.mjs';
import { createSettlements } from '../../public/crossing/atlasSettlements.mjs';
import { WORLD_KM_TO_M, getWorldPlace, sampleMiddleEarth } from '../../public/crossing/middleEarthTerrain.mjs';
import { places, extraPlaces } from '../../public/crossing/atlasPlaces.mjs';

test('every atlas pin can be reached at its own terrain altitude in free flight', () => {
  for (const { id, x, z } of [...places, ...extraPlaces]) {
    const target = getWorldPlace(id);
    assert.equal(target.x, x * WORLD_KM_TO_M, id);
    assert.equal(target.z, z * WORLD_KM_TO_M, id);
    assert.ok(Number.isFinite(target.y), id);
  }
});

test('free flight uses metre-scale towns and the world ground at each pin', () => {
  const scene = new THREE.Scene();
  const towns = createSettlements(scene, WORLD_KM_TO_M, sampleMiddleEarth);
  for (const id of ['hobbiton','bywater','bree','rivendell','dale','esgaroth']) {
    const {x,z,name} = getWorldPlace(id);
    towns.update(x,z,140);
    const town = scene.children.find(m => m.name === name);
    assert.ok(town?.visible, id);
    assert.equal(town.position.y, sampleMiddleEarth(x,z).y);
    const size = new THREE.Box3().setFromObject(town).getSize(new THREE.Vector3());
    assert.ok(size.x > 140 && size.x < 600 && size.y < 140, id + ' ' + size.toArray());
  }
  towns.update(0,0,100);
  assert.ok(scene.children.every(m => !m.visible));
  towns.dispose();
  assert.equal(scene.children.length, 0);
});
