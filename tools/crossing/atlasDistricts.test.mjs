import test from 'node:test';
import assert from 'node:assert/strict';
import { THREE } from '../../public/vendor/crossing-cf7c979f.mjs';
import { districts, sites } from '../../public/crossing/atlasDistricts.mjs';
import { createSettlements } from '../../public/crossing/atlasSettlements.mjs';
import { createVapour } from '../../public/crossing/atlasVapour.mjs';
import { sample } from '../../public/crossing/atlasTerrain.mjs';
import { sampleMiddleEarth, WORLD_KM_TO_M } from '../../public/crossing/middleEarthTerrain.mjs';

function checkGeometry(geometry, id) {
  const { position, normal, color } = geometry.attributes;
  assert.ok(position.count > 0 && geometry.index.count > 0, id);
  assert.equal(geometry.index.count % 3, 0, id);
  assert.equal(geometry.attributes.natural.count, position.count, id);
  if (id === 'erebor' || id === 'doors-of-durin') {
    assert.ok(geometry.attributes.natural.array.includes(255), id);
    assert.ok(geometry.attributes.natural.array.includes(0), id);
  }
  for (const attribute of [position, normal, color]) {
    assert.equal(attribute.count, position.count, id);
    const data = attribute.array;
    for (let i = 0; i < data.length; i++) {
      if (!Number.isFinite(data[i])) assert.fail(id + ' has a non-finite vertex attribute at ' + i);
    }
  }
  const indices = geometry.index.array;
  for (let i = 0; i < indices.length; i++) {
    if (indices[i] >= position.count) assert.fail(id + ' has an invalid vertex index at ' + i);
  }
}

for (const [label,units,terrain] of [['atlas',1,sample],['world',WORLD_KM_TO_M,sampleMiddleEarth]]) {
  const km = units === 1 ? 1 : 1000;
  test(label + ' district tour loads every camera, animates moving parts and evicts stale geometry', () => {
    assert.equal(districts.size, 79);
    assert.equal(sites.length, districts.size);
    assert.equal(new Set(sites.map(p => p.id)).size, districts.size);

    const scene = new THREE.Scene(), towns = createSettlements(scene, units, terrain);
    const camera = new THREE.PerspectiveCamera(43, 16/9, .0001*km, 100*km);
    // Do not retain evicted meshes while visiting the rest of the continent.
    const tracked = new WeakSet();
    let built = 0, disposed = 0;
    try {
      for (const site of sites) {
        const {id, name} = site;
        const {view, clearing} = districts.get(id);
        assert.ok(view.length === 4 && view.every(Number.isFinite), id);
        const [radius,pitch,bearing,lift] = view;
        assert.ok(radius > 0 && pitch > 0 && pitch < 90 && lift >= 0 && clearing > 0, id);
        const x = site.x*units, z = site.z*units, range = radius*km;
        const target = new THREE.Vector3(x,terrain(x,z,{}).y + lift*km,z);
        camera.position.setFromSphericalCoords(range, (90-pitch)*Math.PI/180, bearing*Math.PI/180).add(target);
        camera.lookAt(target);
        camera.updateMatrixWorld();
        const focus = target.clone().project(camera);
        assert.ok(Math.hypot(focus.x,focus.y) < 1e-6 && Math.abs(focus.z) < 1, id);

        towns.update(x,z,range,camera);
        for (const {geometry} of scene.children) {
          if (tracked.has(geometry)) continue;
          tracked.add(geometry);
          built++;
          geometry.addEventListener('dispose', () => disposed++);
        }
        assert.ok(scene.children.length <= 7, id);
        assert.equal(built - disposed, scene.children.length, id);
        const town = scene.children.find(mesh => mesh.name === name && mesh.visible);
        assert.ok(town, id);
        const port = towns.harbour(id);
        if (id === 'grey-havens' || id === 'esgaroth') {
          assert.equal(port?.mesh, town);
          assert.ok(Number.isFinite(port.waterline), id);
        }
        if (id === 'hobbiton') assert.equal(port, undefined);
        assert.deepEqual(town.position.toArray(), [x,terrain(x,z,{}).y,z], id);
        const {geometry} = town;
        const position = geometry.attributes.position;
        const moves = id === 'hobbiton' || id === 'esgaroth' || id === 'grey-havens';
        const before = moves ? position.array.slice() : null;
        towns.update(x,z,range,camera,1/30);
        assert.ok(town.visible && town.parent === scene, id);
        if (moves) {
          assert.ok(position.updateRanges.length > 0, id);
          assert.ok(position.array.some((v,i) => v !== before[i]), id);
        }
        checkGeometry(geometry,id);
      }
      assert.ok(disposed > 0);
    } finally {
      towns.dispose();
    }
    assert.equal(disposed, built);
    assert.equal(scene.children.length, 0);
  });

  // In Node the settlement renderer skips browser-only decorations. Exercise
  // the chimney batch separately without mocking document or loading assets.
  test(label + ' chimney smoke moves with time and clears on departure', () => {
    const scene = new THREE.Scene(), smoke = createVapour(scene,units,terrain);
    const camera = new THREE.PerspectiveCamera();
    const town = {id:'bree',mesh:new THREE.Object3D(),vents:[[2,10,3]]};
    camera.position.set(0,.03*km,.12*km);
    try {
      smoke.update(camera,0,[town]);
      const [batch] = scene.children;
      const {geometry} = batch;
      assert.ok(batch.visible && geometry.instanceCount > 0);
      const centres = geometry.attributes.aVapourCentre.array;
      const start = centres.slice(0,geometry.instanceCount*4);
      smoke.update(camera,1/20,[town]);
      assert.ok(centres.every(Number.isFinite));
      assert.ok(start.some((v,i) => v !== centres[i]));
      smoke.update(camera,1/20,[]);
      assert.equal(batch.visible,false);
    } finally {
      smoke.dispose();
    }
    assert.equal(scene.children.length,0);
  });
}
