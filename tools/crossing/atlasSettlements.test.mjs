import { test } from 'node:test';
import assert from 'node:assert/strict';
import { THREE } from '../../public/vendor/crossing-cf7c979f.mjs';
import { places, extraPlaces } from '../../public/crossing/atlasPlaces.mjs';
import { sample } from '../../public/crossing/atlasTerrain.mjs';
import { createSettlements } from '../../public/crossing/atlasSettlements.mjs';

test('settlement miniatures load on approach, reuse a single batch each and release on exit', () => {
  const scene = new THREE.Scene(), towns = createSettlements(scene);
  const sites = [...places, ...extraPlaces];
  const ids = ['hobbiton','bywater','bree','rivendell','dale','esgaroth'];
  const visible = () => scene.children.filter(mesh => mesh.visible);
  let disposed = 0;
  towns.update(0,0,3000);
  assert.equal(scene.children.length,0);
  for (const id of ids) {
    const {x,z} = sites.find(site => site.id === id);
    towns.update(x,z,.55);
    assert.equal(visible().length,1,id);
    const [mesh] = visible();
    const { geometry, position } = mesh;
    assert.deepEqual(position.toArray(),[x,sample(x,z,{}).y,z]);
    const { position: xyz, color, normal } = geometry.attributes;
    for (const data of [xyz,color,normal]) {
      assert.equal(data.count,xyz.count);
      assert.ok(data.array.every(Number.isFinite),id);
    }
    assert.ok(geometry.index.array.every(i => i < xyz.count),id);
    assert.ok(geometry.index.count > 30000 && geometry.index.count < 180000 * 3,id);
    geometry.computeBoundingBox();
    const { min, max } = geometry.boundingBox;
    assert.ok(min.y < 0 && max.y > .015 && max.y < .16,id);
    assert.ok(max.x < .32 && min.x > -.32 && max.z < .25 && min.z > -.25,id);
    const floor = towns.floor(x,z);
    assert.ok(Number.isFinite(floor) && floor >= position.y - .001 && floor < position.y + .06, id);
    geometry.addEventListener('dispose', () => disposed++);
    towns.update(x,z,40);
    assert.equal(visible().length,0);
    towns.update(x,z,.32);
    assert.equal(visible()[0],mesh);
  }
  assert.equal(scene.children.length,ids.length);
  assert.equal(new Set(scene.children.map(mesh => mesh.material)).size,1);
  towns.dispose();
  assert.equal(disposed,ids.length);
  assert.equal(scene.children.length,0);
});
