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
    assert.ok(Number.isFinite(towns.floor(x,z)),id);
    if (id === 'rivendell') {
      assert.ok(Math.abs(towns.floor(x+31,z+49) - town.position.y - 19.77) < .5);
    }
    if (id === 'hobbiton') assert.ok(towns.floor(x-4,z-72) > town.position.y + 20);
    if (id === 'esgaroth') assert.ok(towns.floor(x,z) > town.position.y + 3);
    assert.equal(town.position.y, sampleMiddleEarth(x,z).y);
    const size = new THREE.Box3().setFromObject(town).getSize(new THREE.Vector3());
    assert.ok(size.x > 140 && size.x < 600, id + ' ' + size.toArray());
    // The woodland at Rivendell climbs several hundred metres up the cliff.
    // Measure the buildings around each pin separately from hillside scenery.
    const pos = town.geometry.attributes.position;
    const core = new THREE.Box3(), v = new THREE.Vector3();
    for (let i = 0; i < pos.count; i++) {
      v.fromBufferAttribute(pos,i).multiply(town.scale);
      if (Math.hypot(v.x,v.z) < 125) core.expandByPoint(v);
    }
    assert.ok(core.min.y < 4 && core.min.y > -30 && core.max.y > 12 && core.max.y < (id === 'rivendell' ? 150 : 100),
      id + ' core heights ' + [core.min.y,core.max.y]);
  }
  towns.update(0,0,100);
  assert.ok(scene.children.every(m => !m.visible));
  towns.dispose();
  assert.equal(scene.children.length, 0);
});
