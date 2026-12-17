import { test } from 'node:test';
import assert from 'node:assert/strict';
import { Mesh, Raycaster, Texture, Vector3 } from 'three';
import { buildOrthancChamber1to1, legacyFrontRailPart } from '../../../public/crossing/orthancChamber.mjs';

test('replace only the front rail of the quantized balcony', () => {
  for (const side of [-1, 1]) {
    assert.equal(legacyFrontRailPart(side * 2.3591, 33.98, 27.3001), 'coping');
    assert.equal(legacyFrontRailPart(side * 2.296, 33.24, 27.05), 'backing');
    assert.equal(legacyFrontRailPart(side * .64, 33.9, 27.26), 'picket');
    assert.equal(legacyFrontRailPart(side * 2.352, 33.24, 27.29), null, 'plinth');
    assert.equal(legacyFrontRailPart(side * 2.4, 34.02, 27.29), null, 'corner block');
    assert.equal(legacyFrontRailPart(side * 2.313, 33.98, 27.324), null, 'side return');
  }
});

test('carved balcony leaves the hand contact plane flat and the bays open', () => {
  const { group } = buildOrthancChamber1to1({
    ledgeY: 33, faceZ: 22.99, obsidianAlb: new Texture(), obsidianNrm: new Texture(), ENV_U: {},
  });
  group.updateMatrixWorld(true);
  const rail = group.getObjectByName('Orthanc_BalconyParapet') as Mesh;
  const down = new Vector3(0, -1, 0), front = new Vector3(0, 0, -1);
  const hit = (x: number, y: number, z = 28, dir = front) =>
    new Raycaster(new Vector3(x, y, z), dir).intersectObject(rail)[0]?.point;
  for (const x of [.55, .65, .75, .81]) {
    for (const z of [27.04, 27.13, 27.239]) {
      assert.ok(Math.abs(hit(x, 35, z, down).y - 34.02) < .001, 'palm');
    }
    for (const y of [33.933, 33.96, 33.99, 34.007, 34.018]) {
      assert.ok(hit(x, y).z <= 27.251, 'finger clearance');
    }
  }
  for (const x of [-.79, 1.18]) assert.ok(hit(x, 34.29), 'swept finial');
  for (const x of [-.56, -.28, 0, .28, .56, .84]) {
    assert.ok(hit(x, 33.68), 'spindle');
    assert.equal(hit(x + .14, 33.68), undefined, 'open bay');
    assert.ok(hit(x, 33.866), 'flared capital');
    assert.equal(hit(x + .14, 33.866), undefined, 'scalloped underside');
  }
});
