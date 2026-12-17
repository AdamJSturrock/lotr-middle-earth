import assert from 'node:assert/strict';
import { test } from 'node:test';
import { type Material, type Mesh, PerspectiveCamera, Scene } from 'three';
import { sample } from '../../../public/crossing/atlasTerrain.mjs';
import { atlasToWorld, sampleMiddleEarth } from '../../../public/crossing/middleEarthTerrain.mjs';
import { beaconSites, createMountainBeacons } from '../../../public/crossing/mountainBeacons.mjs';

for (const mode of ['atlas', 'world'] as const) {
  test(`${mode} beacons occupy seven dry summits with clear sightlines to their neighbours`, () => {
    const parent = new Scene();
    const world = mode === 'world';
    const terrain = world ? sampleMiddleEarth : sample;
    const metre = world ? 1 : .001;
    const km = world ? atlasToWorld(1, 0).x : 1;
    const heightAt = (x: number, z: number) => terrain(x, z, {}).y;
    const chain = createMountainBeacons({ parent, mode, heightAt });
    const stations = parent.children[0].children;
    assert.equal(stations.length, 7);
    assert.equal(new Set(beaconSites.map(s => s.name)).size, 7);
    assert.ok(beaconSites[0].x > 420 && beaconSites[6].x < 190);
    for (const [i, station] of stations.entries()) {
      const site = beaconSites[i], p = station.position;
      assert.equal(station.name, site.name);
      assert.equal(chain.summitFor(site.id), p);
      assert.ok(Math.hypot(p.x / km - site.x, p.z / km - site.z) < 2);
      assert.equal(terrain(p.x, p.z, {}).isWater, false);
      assert.equal(p.y, heightAt(p.x, p.z));
      assert.ok(p.y > 2000 * metre && p.y >= heightAt(site.x * km, site.z * km));
      for (let j = 0; j < 16; j++) {
        const angle = j * Math.PI / 8;
        assert.ok(heightAt(p.x + 50 * metre * Math.cos(angle), p.z + 50 * metre * Math.sin(angle)) < p.y);
      }
      if (!i) continue;
      const previous = stations[i - 1].position;
      const distance = Math.hypot(p.x - previous.x, p.z - previous.z) / km;
      assert.ok(previous.x > p.x && distance > 30 && distance < 65);
      for (let j = 1; j < 512; j++) {
        const q = p.clone().lerp(previous, j / 512);
        assert.ok(heightAt(q.x, q.z) < q.y + 23 * metre, site.name);
      }
    }
    chain.dispose();
  });
}

test('the crest supports a lookout even when a coarse grid misses its peak', () => {
  const parent = new Scene();
  const chain = createMountainBeacons({ parent, mode: 'world', heightAt: () => 2400 });
  const peak = chain.summitFor('beacons')!;
  const half = 8, step = 24, stride = 2 * half + 1;
  const positions = new Float32Array(stride * stride * 3);
  for (let row = 0; row < stride; row++) for (let col = 0; col < stride; col++) {
    positions.set([peak.x + (col - half - .5) * step, 2350, peak.z + (row - half - .5) * step],
      (row * stride + col) * 3);
  }
  chain.fitSummits(positions, step, half);
  assert.equal(positions[1], 2350);
  for (const offset of [0, 1, stride, stride + 1]) {
    const y = positions[(half * (stride + 1) + offset) * 3 + 1];
    assert.ok(y >= peak.y - 1 && y <= peak.y);
  }
  chain.dispose();
});

test('beacons share geometry, cull by distance and release only their own resources once', () => {
  const parent = new Scene(), camera = new PerspectiveCamera();
  parent.add(camera);
  let samples = 0;
  const chain = createMountainBeacons({ parent, mode: 'world', heightAt: () => { samples++; return 2400; } });
  const count = samples;
  const root = parent.children[1], first = root.children[0];
  const anchor = atlasToWorld(beaconSites[0].x, beaconSites[0].z);
  assert.deepEqual(first.position.toArray(), [anchor.x, 2400, anchor.z]);
  const [tower, fire, smoke] = first.children as Mesh[];
  const resources = new Set(root.children.flatMap(s => (s.children as Mesh[]).flatMap(m => [m.geometry, m.material as Material])));
  assert.equal(resources.size, 5);
  tower.geometry.computeBoundingBox();
  assert.ok(tower.geometry.boundingBox!.max.y > 17 && tower.geometry.boundingBox!.max.y < 25);
  assert.ok(tower.geometry.attributes.position.array.every(Number.isFinite));
  assert.ok(smoke.count > 1);
  camera.position.copy(first.position);
  chain.update(camera, 0);
  assert.ok(first.visible && tower.visible);
  const width = fire.scale.x;
  camera.position.y += 25000;
  chain.update(camera, 1);
  assert.ok(first.visible && !tower.visible && fire.scale.x > width);
  camera.position.y += 100000;
  chain.update(camera, 2);
  assert.ok(root.children.every(s => !s.visible));
  assert.equal(samples, count);
  let released = 0;
  for (const resource of resources) resource.addEventListener('dispose', () => released++);
  chain.dispose();
  chain.dispose();
  assert.equal(released, resources.size);
  assert.deepEqual(parent.children, [camera]);
});

test('missing or submerged terrain cannot produce floating stations', () => {
  const parent = new Scene();
  const chain = createMountainBeacons({ parent, mode: 'atlas', heightAt: (x: number) => x < 300 ? NaN : 0 });
  assert.equal(parent.children[0].children.length, 0);
  chain.dispose();
});
