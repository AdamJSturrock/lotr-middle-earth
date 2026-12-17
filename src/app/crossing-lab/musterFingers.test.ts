import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  Bone, BufferGeometry, Float32BufferAttribute, MeshBasicMaterial, Skeleton, SkinnedMesh,
  Uint16BufferAttribute, Vector3,
} from 'three';
import { bindCostumeHands, bindCandleGrip } from '../../../public/crossing/musterHands.mjs';
import { propPoseAt } from '../../../public/crossing/musterFingers.mjs';

function fixture() {
  const g = new BufferGeometry();
  g.setAttribute('position', new Float32BufferAttribute([
    -.16,1.26,.28, -.13,1.26,.30, -.17,1.27,.31, .14,1,.19, .12,1,.20, .17,1,.19,
  ], 3));
  g.setAttribute('skinIndex', new Uint16BufferAttribute([
    0,0,0,0, 0,0,0,0, 0,0,0,0, 1,0,0,0, 1,0,0,0, 1,0,0,0,
  ], 4));
  g.setAttribute('skinWeight', new Float32BufferAttribute(Array(6).fill([1,0,0,0]).flat(),4));
  g.setIndex([0,1,2, 3,4,5]);
  const mesh = new SkinnedMesh(g, new MeshBasicMaterial());
  const right = Object.assign(new Bone(), { name: 'RightHand' });
  const left = Object.assign(new Bone(), { name: 'LeftHand' });
  mesh.add(right, left);
  mesh.bind(new Skeleton([right,left]));
  return mesh;
}

test('a single index bend moves its fingertip and leaves the adjacent fingertip and wrist fixed', () => {
  const model = fixture();
  const hands = bindCostumeHands(model)!;
  const hand = model.getObjectByName('RailHand') as SkinnedMesh;
  assert.equal(hand.skeleton.bones.length, 20);
  const pose = (angle: number) => {
    hands.poseLeft({ indexPip: angle });
    model.updateMatrixWorld(true);
    return ['index_03_l','middle_03_l','LeftHand'].map(name =>
      model.getObjectByName(name)!.getWorldPosition(new Vector3()));
  };
  const rest = pose(0), bent = pose(54);
  assert.ok(rest[0].distanceTo(bent[0]) > 0.01);
  assert.deepEqual(rest.slice(1), bent.slice(1));
  assert.deepEqual(pose(0), rest);
  hands.dispose();
});

for (const candle of [false, true]) {
  const name = candle ? 'CandleGrip' : 'StaffGrip';
  test(name + ' tightens around its own shaft and restores the same pose after a seek', () => {
    const model = fixture();
    const hands = candle ? null : bindCostumeHands(model);
    const release = candle ? bindCandleGrip(model) : null;
    const hand = model.getObjectByName(name) as SkinnedMesh;
    const base = candle ? new Vector3(-.156,1.26,.287) : new Vector3(-.195,1.443,.185);
    const axis = candle ? new Vector3(.17,1,-.285).normalize() : new Vector3(0,1,0);
    function sample(t: number) {
      hands?.poseRight(propPoseAt(t));
      release?.pose(t);
      model.updateMatrixWorld(true);
      const p = new Vector3();
      const { position, skinIndex } = hand.geometry.attributes;
      let nearest = Infinity;
      for (let i = 0; i < position.count; i++) {
        if (!skinIndex.getY(i)) continue;
        hand.getVertexPosition(i, p);
        nearest = Math.min(nearest, p.sub(base).cross(axis).length());
      }
      assert.ok(nearest >= (candle ? 0.01195 : 0.01495) && nearest < 0.017);
      return hand.getObjectByName('index_03_r')!.getWorldPosition(p);
    }
    const loose = sample(0), tight = sample(candle ? 25 : 54);
    assert.ok(loose.distanceTo(tight) > 0.001);
    assert.deepEqual(sample(0), loose);
    hands?.dispose();
    release?.();
  });
}
