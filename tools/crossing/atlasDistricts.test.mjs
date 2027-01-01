import test from 'node:test';
import assert from 'node:assert/strict';
import { THREE } from '../../public/vendor/crossing-cf7c979f.mjs';
import { districts, sites } from '../../public/crossing/atlasDistricts.mjs';
import { createSettlements } from '../../public/crossing/atlasSettlements.mjs';
import { createVillagers } from '../../public/crossing/atlasVillagers.mjs';
import { woodlandTrail } from '../../public/crossing/atlasForestGate.mjs';
import { createWildlife } from '../../public/crossing/atlasWildlife.mjs';
import { createVapour } from '../../public/crossing/atlasVapour.mjs';
import { sample } from '../../public/crossing/atlasTerrain.mjs';
import { sampleMiddleEarth, WORLD_KM_TO_M } from '../../public/crossing/middleEarthTerrain.mjs';

function checkGeometry(geometry, id) {
  const { position, normal, color } = geometry.attributes;
  assert.ok(position.count > 0 && geometry.index.count > 0, id);
  assert.equal(geometry.index.count % 3, 0, id);
  assert.equal(geometry.attributes.natural.count, position.count, id);
  if (id === 'erebor' || id === 'doors-of-durin') {
    assert.ok(geometry.attributes.natural.array.includes(1), id);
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
    assert.equal(districts.size, 87);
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
        const floor = (u,v) => (towns.floor(x+u*km/1000,z+v*km/1000)-town.position.y)*1000/km;
        if (id === 'moria') {
          // The bridge curves up over a 22 m void. Only its narrow crown
          // should carry the camera, never an invisible deck over the drop.
          const a = -165*Math.PI/180;
          const across = (u,v) => floor(u*Math.cos(a)+v*Math.sin(a),v*Math.cos(a)-u*Math.sin(a));
          for (let v=50;v<=72;v+=.125) assert.ok(across(0,v)>20);
          assert.ok(Math.abs(across(0,61)-23.24)<.01);
          assert.equal(across(1,61),-Infinity);
          if (units !== 1) {
            for (let i=-64;i<=64;i+=8) for (let j=-40;j<=48;j+=8) {
              const u=x+i*Math.cos(a)+j*Math.sin(a), v=z+j*Math.cos(a)-i*Math.sin(a);
              assert.ok(terrain(u,v,{}).y < town.position.y+21, 'peak clips through the far gallery');
            }
          }
        }
        if (id === 'beorns-house') {
          for (const [u,v] of [[0,10.5],[2.53,17],[3.04,24],[1.52,30],[-.91,36]]) {
            assert.ok(Number.isFinite(floor(u,v)), 'approach has no walkable floor');
          }
        }
        if (id === 'forest-gate' || id === 'crossroads') {
          const walk = id === 'forest-gate' ? woodlandTrail : [[0,7],[.71,25],[3.7,45]];
          for (const [u,v] of walk) {
            const surface = terrain(x+u*km/1000,z+v*km/1000,{}).y;
            const rise = floor(u,v)-(surface-town.position.y)*1000/km;
            assert.ok(rise>0 && rise<6, id+' path leaves the ground');
          }
          const group = new THREE.Scene();
          const people = createVillagers(group,units);
          try {
            const sites = [{id,mesh:town,floorAt:floor}];
            people.update(camera,0,sites);
            const walkers = group.getObjectByName('Villagers · '+id);
            assert.ok(walkers.count>0, id+' has no travellers');
            const initial = walkers.instanceMatrix.array.slice();
            people.update(camera,.1,sites);
            const next = walkers.instanceMatrix.array;
            assert.ok(next.every(Number.isFinite));
            assert.ok(next.some((value,index)=>value!==initial[index]), id+' travellers stopped moving');
          } finally {
            people.dispose();
          }
          assert.equal(group.children.length,0);
        }
        if (id === 'erech') {
          assert.ok(town.geometry.attributes.natural.array.includes(2), 'polished surface missing');
          for (let u=-60; u<=60; u+=10) {
            assert.ok(Math.abs(terrain(x+u*km/1000,z,{}).y-town.position.y)<.00001*km);
          }
        }
        if (id === 'dunharrow') {
          const a = -135*Math.PI/180;
          for (const [u,v] of [[0,31],[0,-7],[-55,4],[55,4],[0,4]]) {
            const y = floor(u*Math.cos(a)+v*Math.sin(a),v*Math.cos(a)-u*Math.sin(a));
            assert.ok(Number.isFinite(y) && y>30 && y<38, 'walker left the camp');
          }
        }
        const port = towns.harbour(id);
        if (id === 'grey-havens' || id === 'esgaroth') {
          assert.equal(port?.mesh, town);
          assert.ok(Number.isFinite(port.waterline), id);
        }
        if (id === 'hobbiton') assert.equal(port, undefined);
        assert.deepEqual(town.position.toArray(), [x,terrain(x,z,{}).y,z], id);
        const {geometry} = town;
        const position = geometry.attributes.position;
        const moves = id === 'dunharrow' || id === 'erech' || id === 'hobbiton' || id === 'esgaroth' || id === 'grey-havens';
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
      smoke.update(camera,1/20,[{id:'moria',mesh:town.mesh}]);
      assert.ok(batch.visible && geometry.instanceCount > 0);
      const heat = centres.slice(0,geometry.instanceCount*4);
      smoke.update(camera,1/20,[{id:'moria',mesh:town.mesh}]);
      assert.ok(heat.some((v,i) => v !== centres[i]));
      smoke.update(camera,1/20,[]);
      assert.equal(batch.visible,false);
    } finally {
      smoke.dispose();
    }
    assert.equal(scene.children.length,0);
  });
}

for (const units of [1,WORLD_KM_TO_M]) {
  test('local flocks move in physical metres and dispose at scale ' + units, () => {
    const scene = new THREE.Scene(), camera = new THREE.PerspectiveCamera();
    const wildlife = createWildlife(scene,units,(x,z,out) => Object.assign(out,{y:0}));
    const metre = units===1 ? .001 : 1;
    try {
      for (const [id,name,count] of [['beorns-house','Bank swallows',3],['barrow-downs','Wheeling rooks',7],
          ['forest-gate','Woodland blues',10],['crossroads','Woodland blues',10],
          ['rhosgobel','Woodland blues',10],['bombadil','Woodland blues',10]]) {
        const site = sites.find(p => p.id===id);
        camera.position.set(site.x*units,9*metre,site.z*units+30*metre);
        const flock = scene.getObjectByName(name);
        wildlife.update(camera,0);
        assert.ok(flock.count >= count);
        const start = new THREE.Matrix4(), end = new THREE.Matrix4();
        flock.getMatrixAt(flock.count-1,start);
        wildlife.update(camera,.05);
        flock.getMatrixAt(flock.count-1,end);
        const travel = new THREE.Vector3().setFromMatrixPosition(start)
          .distanceTo(new THREE.Vector3().setFromMatrixPosition(end));
        assert.ok(travel>.01 && travel<2, name);
      }
    } finally {
      wildlife.dispose();
    }
    assert.equal(scene.children.length,0);
  });
}
