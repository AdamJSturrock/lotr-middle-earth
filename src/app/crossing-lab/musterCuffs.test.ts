import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  Bone, BufferGeometry, Float32BufferAttribute, MeshBasicMaterial, Skeleton, SkinnedMesh, Uint16BufferAttribute,
} from 'three';
import { bindCostumeHands } from '../../../public/crossing/musterHands.mjs';
import { bindRobe } from '../../../public/crossing/musterDrape.mjs';

test('a loose tip on a closed panel is trimmed without cutting a UV seam or an open hem', () => {
  const g = new BufferGeometry();
  // A tetrahedron, a duplicate of its first edge for a loose tip, then a
  // second panel whose two open edges are the actual hem of the robe.
  const a = [0, .6, 0], b = [.03, .6, 0];
  g.setAttribute('position', new Float32BufferAttribute([
    ...a, ...b, 0,.65,0, 0,.6,.03, ...a, ...b, 0,.55,0,
    -.03,.6,0, -.03,.65,0,
  ], 3));
  g.setAttribute('skinIndex', new Uint16BufferAttribute(new Uint16Array(36), 4));
  g.setAttribute('skinWeight', new Float32BufferAttribute(Array(9).fill([1,0,0,0]).flat(), 4));
  const panel = [0,1,2, 1,0,3, 0,2,3, 1,3,2, 0,7,8];
  const source = [...panel, 4,5,6];
  g.setIndex(source);
  const mesh = new SkinnedMesh(g, new MeshBasicMaterial());
  const spine = Object.assign(new Bone(), { name: 'Spine' });
  mesh.add(spine);
  mesh.bind(new Skeleton([spine]));
  const robe = bindRobe(mesh);
  try {
    assert.deepEqual(Array.from(mesh.geometry.index!.array), panel);
    assert.deepEqual(Array.from(g.index!.array), source);
  } finally {
    robe.dispose();
    assert.equal(mesh.geometry, g);
    mesh.skeleton.dispose();
    mesh.material.dispose();
    g.dispose();
  }
});

test('the sleeve rim stays closed across texture splits when the stock hands are removed', () => {
  const mesh = new SkinnedMesh(new BufferGeometry(), new MeshBasicMaterial());
  const bones = ['RightHand', 'LeftHand'].map(name => Object.assign(new Bone(), { name }));
  mesh.add(...bones);
  mesh.bind(new Skeleton(bones));
  const positions: number[] = [], joints: number[] = [], weights: number[] = [];
  const indices: number[] = [], sleeve: number[] = [], lining: number[] = [];
  for (const [side, x, y, z] of [[0, -0.217, 1.449, 0.108], [1, 0.171, 1.060, 0.246]]) {
    const start = positions.length / 3;
    // The sleeve ends at a square cuff. The first rim point appears twice
    // in the index because the atlas is split there.
    positions.push(x, y, z - 0.06,
      x - 0.04, y, z - 0.02,  x, y + 0.05, z - 0.01,
      x + 0.04, y, z - 0.02,  x, y - 0.05, z - 0.01,
      x - 0.04, y, z - 0.02,  x, y, z + 0.01,  x, y, z + 0.11);
    for (let i = 0; i < 8; i++) {
      joints.push(side, 0, 0, 0);
      weights.push(1, 0, 0, 0);
    }
    const wrist = start + 6, tip = start + 7;
    for (let a = start + 1; a <= start + 4; a++) {
      const b = a + 1;
      indices.push(start, a, b, b, a, tip);
      sleeve.push(start, a, b);
      lining.push(b, a, wrist);
    }
    indices.push(start + 1, tip, wrist);
  }
  const g = mesh.geometry;
  g.setAttribute('position', new Float32BufferAttribute(positions, 3));
  g.setAttribute('skinIndex', new Uint16BufferAttribute(joints, 4));
  g.setAttribute('skinWeight', new Float32BufferAttribute(weights, 4));
  g.setIndex(indices);
  const original = g.index;
  const hands = bindCostumeHands(mesh);
  assert.ok(hands);
  try {
    assert.deepEqual(Array.from(g.index!.array), [...sleeve, ...lining]);
  } finally {
    hands.dispose();
    assert.equal(g.index, original);
    mesh.skeleton.dispose();
    mesh.material.dispose();
    g.dispose();
  }
});
