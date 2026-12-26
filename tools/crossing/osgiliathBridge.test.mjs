import { test } from 'node:test';
import assert from 'node:assert/strict';
import { THREE } from '../../public/vendor/crossing-cf7c979f.mjs';
import { bridge } from '../../public/crossing/anduin.mjs';
import { buildOsgiliathBridge } from '../../public/crossing/osgiliathBridge.mjs';

const meshes = Object.values(buildOsgiliathBridge()).map(geo => new THREE.Mesh(geo));
const bay = bridge.span / (bridge.piers - 1);
const pier = i => i * bay - bridge.span / 2;

function hit(x, y, z, dx, dy, dz) {
  const ray = new THREE.Raycaster(new THREE.Vector3(x, y, z), new THREE.Vector3(dx, dy, dz));
  return ray.intersectObjects(meshes)[0]?.point;
}

test('the visible pier faces meet the Anduin foam footprint on both sides', () => {
  const tip = bridge.cutwaterOffset + bridge.pierWidth / 2;
  for (let i = 0; i < bridge.piers; i++) {
    const x = pier(i);
    for (const side of [-1, 1]) {
      const end = hit(x, -7, side * 30, 0, 0, -side);
      const flank = hit(x + side * 20, -7, 0, -side, 0, 0);
      assert.ok(Math.abs(end.z - side * tip) < .01);
      assert.ok(Math.abs(flank.x - x - side * bridge.pierWidth / 2) < .01);
    }
  }
});

test('the five intact barrels rise in a curve and the broken span stays open', () => {
  const ceiling = x => hit(x, -7, 0, 0, 1, 0)?.y;
  for (let i = 0; i < bridge.piers - 1; i++) {
    const x = pier(i) + bay / 2;
    if (i === 2) {
      for (const z of [-10, 0, 10]) {
        assert.equal(hit(x, 35, z, 0, -1, 0), undefined);
        assert.equal(hit(x, -7, z, 0, 1, 0), undefined);
      }
      assert.ok(ceiling(x - 22) > 6 && ceiling(x + 22) > 6);
      continue;
    }
    assert.ok(ceiling(x) > 15);
    for (const side of [-1, 1]) {
      const shoulder = ceiling(x + side * 20);
      assert.ok(shoulder < ceiling(x) - 4);
      assert.ok(ceiling(x + side * 10) > (ceiling(x) + shoulder) / 2 + .8);
    }
    assert.equal(hit(x, 35, 0, 0, -1, 0).y, 22);
  }
});

test('bridge stays in the three existing masonry batches with usable face normals', () => {
  assert.equal(meshes.length, 3);
  let triangles = 0;
  for (const { geometry } of meshes) {
    triangles += geometry.index.count / 3;
    const { normal } = geometry.attributes;
    for (let i = 0; i < normal.count; i++) {
      assert.ok(Math.abs(Math.hypot(normal.getX(i), normal.getY(i), normal.getZ(i)) - 1) < 1e-5);
    }
  }
  assert.ok(triangles < 12000);
});

test('the river finish drives surface normals and wet roughness even before rock maps arrive', async () => {
  const { dressRiverStone } = await import('../../public/crossing/riverStone.mjs');
  for (const rubble of [false, true]) {
    const mat = new THREE.MeshStandardNodeMaterial();
    const map = new THREE.Texture();
    dressRiverStone(mat, {
      baseHex: 0xc6beac, roughness: .86, waterlineY: -110, sootTint: .18, rubble,
      alpineAlb: rubble ? map : null, alpineNrm: rubble ? map : null,
    }, THREE.TSL.float(1));
    for (const channel of [mat.normalNode, mat.roughnessNode, mat.colorNode]) assert.ok(channel?.isNode);
    mat.dispose();
    map.dispose();
  }
});
