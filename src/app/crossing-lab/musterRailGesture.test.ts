import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  Bone, BufferGeometry, Float32BufferAttribute, Mesh, MeshBasicMaterial,
  Skeleton, SkinnedMesh, Uint16BufferAttribute, Vector3,
} from 'three';
import { bindCandleGrip, bindCostumeHands } from '../../../public/crossing/musterHands.mjs';

test('the free palm rolls over the balcony and stays on the coping through the cut', () => {
  // One wrist bone per hand, with the same cuff mark as the costume.
  const grip = Object.assign(new Bone(), { name: 'RightHand' });
  const palm = Object.assign(new Bone(), { name: 'LeftHand' });
  const arm = new Bone(), fore = new Bone();
  arm.position.set(.22, 1.45, 0);
  fore.position.set(0, -.30, 0);
  palm.position.set(-.048, -.088, .247);
  const g = new BufferGeometry();
  g.setAttribute('position', new Float32BufferAttribute([
    .17,1.062,.247, .17,1.04,.30, .12,1.06,.19, .23,1.06,.19,
  ], 3));
  g.setAttribute('skinIndex', new Uint16BufferAttribute(Array(4).fill([1,0,0,0]).flat(), 4));
  g.setAttribute('skinWeight', new Float32BufferAttribute(Array(4).fill([1,0,0,0]).flat(), 4));
  g.setIndex([0,2,3, 0,1,2]);
  const mesh = new SkinnedMesh(g, new MeshBasicMaterial());
  mesh.add(arm, grip);
  arm.add(fore);
  fore.add(palm);
  mesh.bind(new Skeleton([grip, palm, fore, arm]));
  mesh.scale.setScalar(1.044);
  const hands = bindCostumeHands(mesh);
  assert.ok(hands?.placeHand);
  const place = hands.placeHand;
  const fingers = palm.getObjectByName('RailHand') as Mesh;
  const rest = palm.position.clone(), p = new Vector3();
  function measure(t: number, z: number) {
    mesh.position.set(.48, 33, z);
    for (const joint of [arm, fore, palm]) joint.quaternion.identity();
    palm.position.copy(rest);
    place(t, 33, 27.24);
    mesh.updateMatrixWorld(true);
    let stone = Infinity, outer = Infinity;
    for (let i = 0; i < fingers.geometry.attributes.position.count; i++) {
      fingers.getVertexPosition(i, p).applyMatrix4(fingers.matrixWorld);
      if (p.z <= 27.25) stone = Math.min(stone, p.y);
      else outer = Math.min(outer, p.y);
    }
    return { stone, outer };
  }
  try {
    const settled = measure(30.73, 26.92);
    assert.ok(settled.stone >= 34.02 && settled.stone < 34.025);
    assert.ok(settled.outer < 34 && settled.outer > 33.93);
    assert.equal(fingers.morphTargetInfluences![0], 1);
    assert.ok(measure(22.9, 26.88).stone > 34.1);
    assert.equal(fingers.morphTargetInfluences![0], 0);
    const afterSeek = measure(24.60, 26.88);
    assert.ok(Math.abs(afterSeek.outer - settled.outer) < 1e-5);
    assert.equal(grip.quaternion.w, 1);
    measure(32, 26.5);
    assert.equal(fingers.morphTargetInfluences![0], 0);
    assert.deepEqual(palm.position, rest);
  } finally {
    hands.dispose();
    mesh.skeleton.dispose();
    mesh.material.dispose();
    g.dispose();
  }
});

test('the candle hand follows the right wrist without cutting the cached coat or opposite sleeve', () => {
  const wrist = Object.assign(new Bone(), { name: 'RightHand' });
  const source = new BufferGeometry();
  source.setAttribute('position', new Float32BufferAttribute([
    -.16,1.26,.28, -.13,1.26,.3, -.17,1.27,.31,
     .16,1.26,.28,  .13,1.26,.3,  .17,1.27,.31,
  ], 3));
  source.setAttribute('skinIndex', new Uint16BufferAttribute(Array(24).fill(0), 4));
  source.setAttribute('skinWeight', new Float32BufferAttribute(Array(6).fill([1,0,0,0]).flat(), 4));
  source.setIndex([0,1,2, 3,4,5]);
  const coat = new SkinnedMesh(source, new MeshBasicMaterial());
  coat.add(wrist);
  coat.bind(new Skeleton([wrist]));
  const release = bindCandleGrip(coat);
  assert.ok(release);
  assert.equal(wrist.getObjectByName('CandleGrip')?.parent, wrist);
  assert.equal(source.index?.count, 6);
  assert.deepEqual(Array.from(coat.geometry.index!.array), [3,4,5]);
  release();
  assert.equal(coat.geometry, source);
  assert.equal(wrist.children.length, 0);
  coat.skeleton.dispose();
  coat.material.dispose();
  source.dispose();
});
