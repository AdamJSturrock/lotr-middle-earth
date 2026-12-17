import { test } from 'node:test';
import assert from 'node:assert/strict';
import * as THREE from 'three';
import { THREE as vendor } from '../../../public/vendor/crossing-cf7c979f.mjs';
import { roster, unitOf } from '../../../public/crossing/armyUnits.mjs';
import { createHelmsDeepMarch, roadSoldierJS } from '../../../public/crossing/helmsDeepMarch.mjs';
import { createMuster, forges, musterPlace } from '../../../public/crossing/muster.mjs';
import { createMusterTorchField } from '../../../public/crossing/musterTorchField.mjs';
import { createIsengardNightTorches } from '../../../public/crossing/nightTorches.mjs';
import { readTorchParams } from '../../../public/crossing/torchDensity.mjs';

test('torch bookmarks preserve zero, prefer the army percentage and accept legacy density links', () => {
  assert.deepEqual(readTorchParams('?count=100000&torchDensity=4'), { torchDensity: 4 });
  assert.deepEqual(readTorchParams('?torchPercent=0&torchDensity=4'), { torchPercent: 0 });
  assert.deepEqual(readTorchParams('?torchPercent=0.125'), { torchPercent: .125 });
  for (const value of ['', '-1', 'Infinity', '101', 'NaN']) {
    assert.deepEqual(readTorchParams('?torchPercent=' + value), { torchDensity: 1 });
  }
});

test('the torch slider counts only army bearers and keeps their share across army sizes', () => {
  const plan = createMuster(100_000);
  const lights = createIsengardNightTorches({ clock: plan.time, layout: plan.layout, forges });
  plan.attachBanners(lights);
  lights.setTorchDensity(4);
  assert.equal(lights.torchCount, 1920);
  const ids = lights.torchBearers.map(({ soldierId }: { soldierId: number }) => soldierId);
  lights.setTorchPercent(0);
  assert.equal(lights.torchCount, 0);
  assert.equal(lights.count, lights.landmarkCount);
  lights.setTorchPercent(.001);
  assert.equal(lights.torchCount, 1);
  lights.setTorchPercent(1.25);
  assert.equal(lights.torchCount, 1250);
  assert.deepEqual(lights.torchBearers.map(({ soldierId }: { soldierId: number }) => soldierId), ids.slice(0, 1250));
  for (const [size, expected] of [
    [50_000, 625], [250_000, 3125], [1_000_000, 12500], [100_000, 1250],
  ]) {
    plan.setCount(size);
    assert.equal(lights.torchCapacity, size);
    assert.equal(lights.torchCount, expected);
  }
  lights.setTorchDensity(4);
  assert.equal(lights.torchCount, 1920);
  plan.view.formationTexture.dispose();
  plan.view.torchField.map.dispose();
});

test('density adds real torch bearers without replacing the lit ranks', () => {
  const plan = createMuster(50_000);
  const lights = createIsengardNightTorches({ clock: plan.time, layout: plan.layout, forges });
  plan.attachBanners(lights);
  const { baseTorches, landmarkCount } = lights;
  const rosterKeys = roster(false, 'muster');
  const visuals = lights.group.getObjectByName('FireLabTorchVisuals');
  assert.ok(visuals);
  // Only the four ground-level stairs and the twelve gate/wall braziers
  // should be visible from the exterior. No flames flank the balcony.
  const fixtures: { y: number; z: number }[] = baseTorches.slice(0, landmarkCount);
  assert.equal(landmarkCount, 16);
  assert.equal(fixtures.filter(t => t.z < 50 && t.y < 4).length, 4);
  assert.equal(fixtures.filter(t => t.z > 500).length, 12);
  assert.equal(lights.torchDensity, 1);
  assert.equal(lights.torchCount, 220);

  for (const [population, base] of [[50_000, 220], [100_000, 480], [250_000, 480], [1_000_000, 700]]) {
    const layout = plan.setCount(population);
    // Population changes use the same mutable layout and keep the last setting.
    assert.equal(lights.torchCount, base * lights.torchDensity);
    const original = layout.positions.slice();
    let full: number[] = [];
    for (const density of [4, 3.9, 3, 2.5, 2.1, 2, 1, 1.1, 4]) {
      lights.setTorchDensity(density);
      const expected = Math.round(base * density);
      assert.equal(lights.torchDensity, density);
      assert.equal(lights.torchCount, expected);
      assert.equal(lights.count, landmarkCount + expected);

      const ids: number[] = [];
      for (let i = 0; i < baseTorches.length; i++) {
        const { soldierId, x, z } = baseTorches[i];
        if (i < landmarkCount || i >= lights.count) {
          assert.equal(soldierId, -1);
          continue;
        }
        assert.ok(Number.isInteger(soldierId) && soldierId >= 0 && soldierId < population);
        assert.equal(rosterKeys[unitOf(soldierId, 0, false, 'muster')], 'uruk_torch');
        assert.deepEqual({ x, z }, musterPlace(layout, soldierId));
        ids.push(soldierId);
      }
      assert.equal(new Set(ids).size, expected);
      if (!full.length) full = ids;
      else assert.deepEqual(ids, full.slice(0, ids.length));

      // The flame, core and glow draw the active prefix of a fixed buffer.
      let matching = 0;
      for (const mesh of visuals.children) {
        if (mesh.count === lights.count) {
          assert.ok(mesh.instanceMatrix.count >= lights.count);
          matching++;
        }
      }
      assert.equal(matching, 3);
    }
    assert.deepEqual(layout.positions, original);
  }
  lights.setTorchDensity(2.32);
  assert.equal(lights.torchDensity, 2.3);
  assert.equal(lights.torchCount, 1610);
  for (const invalid of [0, -1, 4.1, NaN, Infinity]) {
    lights.setTorchDensity(invalid);
    assert.equal(lights.torchDensity, 2.3);
    assert.equal(lights.torchCount, 1610);
  }
  lights.setLayout(null);
  assert.equal(lights.torchCount, 0);
  assert.equal(lights.count, landmarkCount);
  plan.view.formationTexture.dispose();
  plan.view.torchField.map.dispose();
});

test('filtered torchlight stays on the formation through travel, road laps and seeks', t => {
  const field = createMusterTorchField();
  const { map, worldToUV, intensity } = field;
  const { TSL } = vendor as { TSL: typeof import('three/tsl') };
  const clock = TSL.uniform(0);
  const march = createHelmsDeepMarch({
    clock, torchField: field, soldierTorchPosNodeFn: () => TSL.vec4(0, 0, 0, 1),
  });
  t.after(() => {
    march.dispose();
    map.dispose();
  });
  assert.equal(map.generateMipmaps, true);
  assert.equal(map.minFilter, THREE.LinearMipmapLinearFilter);
  assert.equal(map.wrapT, THREE.RepeatWrapping);
  const { data, width, height } = map.image;
  const uv = (x: number, z: number) => {
    const p = new THREE.Vector2(x, z).applyMatrix3(worldToUV.value);
    p.y -= Math.floor(p.y);
    return p;
  };
  const sample = (x: number, z: number) => {
    const p = uv(x, z);
    return data[Math.floor(p.y * height) * width + Math.floor(p.x * width)];
  };
  const basin = [{ x: 145, z: 210 }];
  field.update(basin, 1);
  const initial = map.version;
  const lit = sample(145, 210);
  assert.ok(lit > 200);
  field.update(basin, 0.5, 18);
  assert.equal(sample(145, 228), lit);
  assert.equal(sample(145, 210), 0);
  assert.equal(map.version, initial);

  march.setMode('night');
  const camera = new THREE.PerspectiveCamera();
  const bearers = march.torchSystem.baseTorches;
  const last = bearers[bearers.length - 1];
  let start;
  for (const time of [0, 20, 1010 / 1.7, 9.5]) {
    clock.value = time;
    const { x, z } = roadSoldierJS(last.soldierId, time);
    camera.position.set(x, 4, z);
    march.update(time, camera, 0.8, 0);
    const here = uv(x, z);
    start ??= here;
    assert.ok(here.distanceTo(start) < 1e-8);
    assert.ok(sample(x, z) > 200);
    assert.equal(intensity.value, 0.8);
    assert.equal(map.version, initial + 1);
  }
  march.update(10, camera, 0, 0);
  assert.equal(intensity.value, 0);
  assert.equal(map.version, initial + 1);
  march.setMode(null);
  field.update(basin, 1);
  assert.equal(sample(145, 210), lit);
  assert.equal(map.version, initial + 2);
});

test('every Isengard soldier can carry a torch without allocating a million local lights', () => {
  const plan = createMuster(1_000_000);
  const { torchOrder } = plan.view;
  const lights = createIsengardNightTorches({ clock: plan.time, layout: plan.layout, forges, torchOrder });
  plan.attachBanners(lights);
  lights.setTorchPercent(100);
  assert.equal(lights.torchCount, 1_000_000);
  assert.equal(lights.count, 1_000_016);
  assert.equal(lights.torchBearers.length, 2800);
  assert.equal(lights.lights.length, 4);
  const { ids, count } = lights.denseSources!;
  assert.equal(count, 997_200);
  const seen = new Uint8Array(1_000_000);
  let rank = 0;
  const check = (id: number) => {
    assert.equal(seen[id]++, 0);
    assert.equal(torchOrder.ranks[id], ++rank);
  };
  for (const { soldierId } of lights.torchBearers) check(soldierId);
  for (const id of ids) check(id);
  assert.equal(rank, 1_000_000);
  const version = torchOrder.map.version;
  lights.setTorchPercent(23.4567);
  assert.equal(lights.denseSources!.ids, ids);
  assert.equal(lights.denseSources!.count, 234567 - 2800);
  assert.equal(torchOrder.limit.value, 234567);
  assert.equal(torchOrder.map.version, version);
  plan.setCount(50_000);
  assert.equal(lights.torchCount, 11728);
  assert.notEqual(lights.denseSources!.ids, ids);
  lights.setTorchPercent(0);
  assert.equal(lights.denseSources, null);
  assert.equal(torchOrder.limit.value, 0);
  assert.equal(lights.count, lights.landmarkCount);
  lights.setTorchDensity(4);
  assert.equal(torchOrder.limit.value, -1);
  assert.equal(lights.torchCount, 880);
  torchOrder.map.dispose();
  plan.view.formationTexture.dispose();
  plan.view.torchField.map.dispose();
});
