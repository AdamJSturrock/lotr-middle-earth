import { test } from 'node:test';
import assert from 'node:assert/strict';
import { Group, Mesh, Raycaster, Texture, Vector3 } from 'three';
import { THREE as vendor } from '../../../public/vendor/crossing-cf7c979f.mjs';
import { dressTowerExterior } from '../../../public/crossing/musterTower.mjs';

const { TSL } = vendor as { TSL: typeof import('three/tsl') };

test('the flared wings, entrance and stair are one carving below the balcony', () => {
  const root = new Group(), tower = new Mesh();
  tower.name = 'Orthanc_Tower';
  root.add(tower);
  dressTowerExterior(root, new Texture(), new Texture(), {
    sunDirU: TSL.uniform(new Vector3(-.34, .16, -.92)), nightU: TSL.uniform(0),
  });
  assert.equal(root.children.length, 2);
  const mesh = root.getObjectByName('Orthanc_Exterior') as Mesh;
  const { position, normal, skyAccess } = mesh.geometry.attributes;
  assert.equal(position.count, skyAccess.count);
  let arcade = 0, ledge = 0;
  const treads = new Set<number>();
  for (let i = 0; i < position.count; i++) {
    const x = Math.abs(position.getX(i)), y = position.getY(i), z = position.getZ(i);
    assert.ok(Number.isFinite(x + y + z + skyAccess.getX(i)));
    assert.ok(Math.hypot(normal.getX(i), normal.getY(i), normal.getZ(i)) > .99);
    if (y > 34 && y < 37) arcade = Math.max(arcade, x);
    if (y > 16 && y < 18) ledge = Math.max(ledge, x);
    if (x < 1.75 && y < 16 && z > 21.5 && Math.abs(normal.getY(i)) > .99) treads.add(y);
    if (x < 2.3 && y >= 33 && y <= 36) assert.ok(z < 22.99, 'keep the balcony and actors clear');
  }
  assert.ok(arcade > 16 && ledge > arcade + 2, 'lower course flares beyond the arches');
  assert.ok(treads.size >= 60 && Math.max(...treads) > 15, 'continuous staircase to the raised landing');

  // The reveal must project beyond the backing, with room for the original
  // tower surface at z~19.3 m behind it.
  function depth(x: number, y: number) {
    const ray = new Raycaster(new Vector3(x, y, 40), new Vector3(0, 0, -1));
    return ray.intersectObject(mesh)[0].point.z;
  }
  const door = depth(0, 18);
  assert.ok(door > 19.3 && door < 20);
  assert.ok(depth(-1.6, 18) > door + 1 && depth(1.6, 18) > door + 1);
  assert.ok(depth(0, 22) > door + 1, 'arch crown');
});
