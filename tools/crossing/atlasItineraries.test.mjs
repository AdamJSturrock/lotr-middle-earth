import assert from 'node:assert/strict';
import { test } from 'node:test';
import { Scene } from 'three';
import { journeys, journeyPath, sampleJourney, createJourneyLine } from '../../public/crossing/atlasJourney.mjs';
import { places, extraPlaces } from '../../public/crossing/atlasPlaces.mjs';
import { roadDistance } from '../../public/crossing/atlasRoads.mjs';
import { sample } from '../../public/crossing/atlasTerrain.mjs';

function stop(id, name) {
  return journeys.find(j => j.id === id).stops.find(s => s.name === name).fraction;
}

test('journey stops are ordered, unique and sampled on the illustrated path', () => {
  const ids = new Set([...places, ...extraPlaces].map(p => p.id));
  for (const {id, stops} of journeys) {
    assert.ok(!ids.has(id));
    ids.add(id);
    assert.equal(stops[0].fraction, 0);
    assert.equal(stops.at(-1).fraction, 1);
    const path = journeyPath(id);
    let last = -1;
    for (const {name, description, fraction} of stops) {
      assert.ok(name && description);
      assert.ok(fraction > last, name);
      last = fraction;
      const p = sampleJourney(id, fraction);
      assert.ok(path.some(([x,z]) => Math.hypot(p.x - x, p.z - z) < 1e-8), name);
    }
    let length = 0;
    for (let i = 1; i < path.length; i++) {
      const [x, z] = path[i], [u, v] = path[i-1];
      assert.ok(x !== u || z !== v);
      length += Math.hypot(x - u, z - v);
    }
    assert.equal(sampleJourney(id, 1).total, length);
    for (let i = 0; i <= 200; i++) {
      const {km,dx,dz} = sampleJourney(id, i / 200);
      assert.ok(Math.abs(km - length * i / 200) < 1e-8);
      assert.ok(Math.abs(Math.hypot(dx,dz) - 1) < 1e-10);
    }
  }
});

test('the boats follow the river channels and Shadowfax keeps to the Great West Road', () => {
  for (const [id, from, to] of [
    ['frodo', 'The Great River', 'Brown Lands'],
    ['bilbo', 'The Elvenking’s halls', 'Lake-town'],
    ['aragorn', 'Lower Anduin', 'Mouth of the Erui'],
    ['gandalf', 'Fords of Isen', 'Minas Tirith'],
  ]) {
    const a = stop(id, from), b = stop(id, to);
    for (let i = 1; i < 50; i++) {
      const {x,z} = sampleJourney(id, a + (b - a) * i / 50);
      if (id === 'gandalf') assert.ok(roadDistance(x,z) < 1e-8);
      else assert.ok(sample(x,z,{}).isWater, id + ' at ' + i);
    }
  }
});

test('each story line starts and ends on its own route and follows the terrain', () => {
  const scene = new Scene();
  for (const {id} of journeys) {
    if (id === 'deeping-road') continue; // Detailed checks in musterJourney.test.ts
    const line = createJourneyLine(scene, id);
    const v = line.geometry.getAttribute('position');
    for (const i of [0, v.count - 1]) {
      const {x,z} = sampleJourney(id, i ? 1 : 0);
      assert.equal(v.getX(i), Math.fround(x));
      assert.equal(v.getZ(i), Math.fround(z));
    }
    for (let i = 0; i < v.count; i += 79) {
      const {y} = sample(v.getX(i), v.getZ(i), {});
      assert.ok(Math.abs(v.getY(i) - y - .002) < .00001);
    }
    scene.remove(line);
    line.geometry.dispose();
    line.material.dispose();
  }
});
