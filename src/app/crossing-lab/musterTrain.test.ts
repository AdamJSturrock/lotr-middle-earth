import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  Bone, BufferGeometry, Float32BufferAttribute, Mesh, MeshStandardMaterial,
  Skeleton, SkinnedMesh, SphereGeometry, Uint16BufferAttribute, Vector3,
} from 'three';
import { upgradeStaffAndCandle } from '../../../public/crossing/cinemaLookDev.mjs';
import { bindRobe } from '../../../public/crossing/musterDrape.mjs';
import { bindCostumeHands } from '../../../public/crossing/musterHands.mjs';
import { sampleHeroWalk, balconyLift } from '../../../public/crossing/muster.mjs';
import {
  bakeTrain, TRAIN_COLS, TRAIN_ROWS, TRAIN_TOP, TRAIN_BOTTOM,
} from '../../../public/crossing/musterTrain.mjs';

const walk = { tEnd: 15, sample: (time: number) => sampleHeroWalk(time, true) };
const sample = bakeTrain(walk, walk.sample(walk.tEnd).dist / (10 + 1 / 33));
const panel = () => Array.from({ length: TRAIN_COLS * TRAIN_ROWS }, () => new Vector3());

test('the four staff flutes hold the oval stone without changing the grip or source asset', () => {
  const x = -0.195, z = 0.185;
  const pts = [x, 1.445, z + 0.0148, x, 1.718, z + 0.009, x + 0.009, 1.718, z + 0.009];
  // Sample the inner lip, bevel and outer edge of each panel in bind space.
  for (const y of [1.7752, 1.886, 1.738, 1.674, 1.625]) {
    for (let k = 0; k < 4; k++) {
      const a = Math.PI / 15 + k * Math.PI / 2;
      for (const [r, w] of [[0.025, 0], [0.031, 0.002], [0.041, 0]]) {
        pts.push(x + r * Math.sin(a) + w * Math.cos(a), y, z + r * Math.cos(a) - w * Math.sin(a));
      }
    }
  }
  const g = new BufferGeometry();
  const raw = new Float32BufferAttribute(pts, 3);
  g.setAttribute('position', raw);
  g.setAttribute('skinIndex', new Uint16BufferAttribute(new Uint16Array(4 * raw.count).fill(10), 4));
  const staff = new SkinnedMesh(g, new MeshStandardMaterial());
  staff.name = 'Saruman_Staff';
  const ball = new SphereGeometry(0.025, 16, 12).translate(x, 1.755, z);
  const orb = new Mesh(ball, new MeshStandardMaterial());
  orb.name = 'Saruman_StaffOrb';
  staff.add(orb);
  const { staffMetalMats, staffOrbMats } = upgradeStaffAndCandle(staff, true);
  assert.equal(staffOrbMats.length, 1);
  assert.equal(staffMetalMats.length, 1);
  assert.notEqual(staff.geometry, g);
  assert.notEqual(orb.geometry, ball);
  const pos = staff.geometry.getAttribute('position');
  assert.deepEqual(pos.array.slice(0, 9), raw.array.slice(0, 9));
  assert.deepEqual(staff.geometry.attributes.skinIndex.array, g.attributes.skinIndex.array);
  const centre = orb.geometry.boundingBox!.getCenter(new Vector3());
  const size = orb.geometry.boundingBox!.getSize(new Vector3());
  assert.ok(centre.distanceTo(new Vector3(x, 1.755, z)) < 1e-6);
  assert.ok(Math.abs(size.y - 0.078) < 1e-6 && Math.abs(size.x - 0.067) < 1e-6);
  const radius = (i: number) => Math.hypot(pos.getX(i) - x, pos.getZ(i) - z);
  for (let i = 3; i < 15; i += 3) {
    assert.ok(Math.abs(radius(i) - size.x / 2) < 0.001, 'stone seated against the flutes');
    const panel = radius(i + 2);
    assert.ok(panel > size.x * 0.82 && panel < size.x * 0.90, 'panels hug the stone');
    assert.ok(radius(i + 14) - radius(i + 12) < 0.002, 'panel tapers to a point');
    assert.ok(pos.getY(i + 14) > centre.y + size.y * 1.4, 'tips rise above the stone');
    const corner = i + 26, waist = i + 38, foot = i + 50;
    assert.ok(pos.getY(corner) < centre.y - size.y * 0.80, 'corner sits below the oval');
    assert.ok(radius(corner) > radius(waist) * 2.5 && radius(foot) > radius(waist) * 1.7,
      'the flutes sweep in below the corners before flaring out again');
  }
  // Rear camera looks along the carried staff's old seam, 0.31 rad from +Z.
  const offset = (pos.getX(3) - x) * Math.cos(0.31) - (pos.getZ(3) - z) * Math.sin(0.31);
  assert.ok(offset > size.x * 0.06 && offset < size.x * 0.15, 'front flute crosses off centre');
  assert.equal(raw.getY(15), Math.fround(1.886));
  const crown = staff.geometry, pearl = orb.geometry;
  upgradeStaffAndCandle(staff, true);
  assert.equal(staff.geometry, crown);
  assert.equal(orb.geometry, pearl);
});

test('costume grip clears the shaft through a wrist turn and restores the original costume', () => {
  const right = new Bone(), left = new Bone();
  right.name = 'RightHand';
  left.name = 'LeftHand';
  right.position.set(-0.245, 1.385, 0.195);
  right.rotation.set(-0.42, 0.25, 0.23);
  const g = new BufferGeometry();
  g.setAttribute('position', new Float32BufferAttribute([
    -0.21,1.45,0.16, 0.17,1.05,0.34, -0.2,1.45,0.08, 0.17,1.05,0.18, 0,1.02,0.02,
  ], 3));
  g.setAttribute('skinIndex', new Uint16BufferAttribute([0,0,0,0, 1,0,0,0, 0,0,0,0, 1,0,0,0, 0,0,0,0], 4));
  g.setAttribute('skinWeight', new Float32BufferAttribute([1,0,0,0, 1,0,0,0, 1,0,0,0, 1,0,0,0, 1,0,0,0], 4));
  g.setIndex([0,2,4, 1,3,4, 2,3,4]);
  const original = g.index;
  const mesh = new SkinnedMesh(g, new MeshStandardMaterial());
  mesh.add(right, left);
  mesh.updateMatrixWorld(true);
  mesh.bind(new Skeleton([right,left]));
  const foot = right.worldToLocal(new Vector3(-0.195,0.02,0.185));
  const pearl = right.worldToLocal(new Vector3(-0.195,1.755,0.185));
  const hands = bindCostumeHands(mesh);
  assert.ok(hands);
  try {
    assert.deepEqual(Array.from(g.index!.array), [2,3,4]);
    assert.ok(hands.fingertips.length && left.getObjectByName('RailHand'));
    const fist = right.getObjectByName('StaffGrip') as Mesh;
    const pos = fist.geometry.getAttribute('position');
    const point = new Vector3();
    for (const pitch of [0, 0.7, 1.5, 0]) {
      right.rotation.x = pitch;
      right.updateMatrixWorld(true);
      const base = right.localToWorld(foot.clone());
      const axis = right.localToWorld(pearl.clone()).sub(base).normalize();
      let nearest = Infinity;
      for (let i = 0; i < pos.count; i++) {
        point.fromBufferAttribute(pos, i).applyMatrix4(fist.matrixWorld);
        nearest = Math.min(nearest, point.sub(base).cross(axis).length());
      }
      assert.ok(nearest > 0.0148 && nearest < 0.0156);
    }
  } finally {
    hands.dispose();
    assert.equal(g.index, original);
    assert.equal(right.children.length + left.children.length, 0);
    g.dispose();
    mesh.material.dispose();
    mesh.skeleton.dispose();
  }
});

test('sleeve contact supports fabric, keeps the cuff fixed and clears after lowering', () => {
  // A narrow strip crossing the left elbow, initially inside the arm.
  const bones = ['LeftArm', 'LeftForeArm', 'LeftHand', 'Spine'].map((name, i) => {
    const b = new Bone();
    b.name = name;
    b.position.set(0.24, 1.38 - 0.21 * i, 0);
    return b;
  });
  const g = new BufferGeometry();
  const positions = [], joints = [], weights = [], indices = [];
  for (let row = 0; row < 5; row++) {
    for (let side = 0; side < 2; side++) {
      positions.push(0.23 + side * 0.02, 1.38 - row * 0.105, 0.025);
      joints.push(Math.floor(row / 2), 0, 0, 0);
      weights.push(1, 0, 0, 0);
    }
    const v = 2 * row;
    if (row) indices.push(v-2, v, v-1, v-1, v, v+1);
  }
  g.setAttribute('position', new Float32BufferAttribute(positions, 3));
  g.setAttribute('skinIndex', new Uint16BufferAttribute(joints, 4));
  g.setAttribute('skinWeight', new Float32BufferAttribute(weights, 4));
  g.setIndex(indices);
  const mesh = new SkinnedMesh(g, new MeshStandardMaterial());
  mesh.add(...bones);
  mesh.updateMatrixWorld(true);
  mesh.bind(new Skeleton(bones));
  const robe = bindRobe(mesh);
  const offsets = mesh.geometry.getAttribute('robeOffset');
  const displacement = (i: number) => new Vector3().fromBufferAttribute(offsets, i);
  try {
    robe.update(mesh, 1, 0);
    const raised = displacement(4);
    assert.ok(raised.z > 0.02);
    assert.equal(displacement(8).lengthSq(), 0);
    robe.update(mesh, 0, 1);
    assert.equal(displacement(4).lengthSq(), 0);
    robe.update(mesh, 1, 0);
    assert.deepEqual(displacement(4), raised);
    robe.update(mesh, 0, 0);
    assert.equal(displacement(4).lengthSq(), 0);
    robe.update(mesh, 0, 0, 1);
    assert.ok(displacement(4).z > 0.01);
    assert.equal(displacement(8).lengthSq(), 0);
    robe.update(mesh, 0, 0, 0);
    assert.equal(displacement(4).lengthSq(), 0);
  } finally {
    robe.dispose();
    assert.equal(mesh.geometry, g);
    g.dispose();
    mesh.material.dispose();
    mesh.skeleton.dispose();
  }
});

test('the raised outer sleeve hangs below the wrist, follows the pose and clears on a seek', () => {
  const bones = ['LeftArm', 'LeftForeArm', 'LeftHand'].map((name, i) => {
    const bone = new Bone();
    bone.name = name;
    bone.position.set(0.20 + i * 0.10, 1.60 + i * 0.23, 0.05);
    return bone;
  });
  const g = new BufferGeometry();
  g.setAttribute('position', new Float32BufferAttribute([0.20, 1.53, 0, 0.28, 1.36, 0, 0.40, 2.06, 0], 3));
  g.setAttribute('skinIndex', new Uint16BufferAttribute([0,0,0,0, 1,0,0,0, 2,0,0,0], 4));
  g.setAttribute('skinWeight', new Float32BufferAttribute([1,0,0,0, 1,0,0,0, 1,0,0,0], 4));
  g.setIndex([0, 1, 2]);
  const mesh = new SkinnedMesh(g, new MeshStandardMaterial());
  mesh.add(...bones);
  mesh.updateMatrixWorld(true);
  mesh.bind(new Skeleton(bones));
  const robe = bindRobe(mesh, {});
  robe.bakeSleeves(walk, walk.sample(walk.tEnd).dist / (10 + 1 / 33), balconyLift);
  try {
    const sleeve = mesh.getObjectByName('LeftOuterSleeve') as Mesh;
    assert.equal(sleeve.visible, false);
    robe.update(mesh, 1, 0);
    assert.equal(sleeve.visible, true);
    const position = sleeve.geometry.getAttribute('position');
    const raised = position.array.slice();
    assert.ok(raised.every(Number.isFinite));
    assert.ok(sleeve.geometry.getAttribute('normal').array.every(Number.isFinite));
    sleeve.geometry.computeBoundingBox();
    const box = sleeve.geometry.boundingBox!;
    assert.ok(box.min.y < 1.55 && box.max.y > 2, 'dropped edge and high cuff');
    assert.ok(box.min.x > 0 && box.max.x < 0.65);
    // Remove all motion from the bones. The edge still carries momentum
    // through the cut, while the top seam remains on the forearm.
    robe.update(mesh, 1, 0, 0, 0);
    const entry = position.array.slice();
    sleeve.geometry.computeBoundingBox();
    // Only compare the free hem. The fixed armpit can be the lowest
    // point of the whole sleeve once the moving edge has risen.
    const outerHem = () => {
      let low = Infinity;
      for (let i = 0; i < position.count; i++) {
        if (position.getX(i) > 0.32) low = Math.min(low, position.getY(i));
      }
      assert.ok(Number.isFinite(low));
      return low;
    };
    const entryLow = outerHem();
    const entryTop = sleeve.geometry.boundingBox!.max.y;
    robe.update(mesh, 1, 0, 0, 0.46);
    sleeve.geometry.computeBoundingBox();
    assert.ok(outerHem() > entryLow + 0.045);
    assert.ok(Math.abs(sleeve.geometry.boundingBox!.max.y - entryTop) < 0.001);
    robe.update(mesh, 1, 0, 0, 0);
    assert.deepEqual(position.array, entry);
    const train = panel();
    sample(8.4, train);
    robe.update(mesh, 0, 0, 1, 0, train);
    assert.equal(sleeve.visible, true);
    const walking = position.array.slice();
    sleeve.geometry.computeBoundingBox();
    assert.ok(sleeve.geometry.boundingBox!.min.y < 0.68);
    for (const point of train) point.z -= 0.045;
    robe.update(mesh, 0, 0, 1, 0, train);
    assert.equal(position.getZ(0), walking[2], 'shoulder stays attached');
    assert.ok(position.getZ(position.count - 1) < walking[walking.length - 1] - 0.044);
    assert.ok(position.getX(0) < bones[0].position.x - 0.02, 'cap seated under yoke');
    assert.ok(position.getY(0) <= bones[0].position.y, 'no raised shoulder tip');
    // The free palm reaches 8 cm forward as it turns up. Its loose sleeve
    // should cover the cuff but stay inside the rail at the waist.
    const rest = bones[2].position.clone();
    mesh.position.set(0.48, 33, 26.88);
    mesh.scale.setScalar(1.044);
    bones[2].position.add(new Vector3(0, 0.16, 0.08));
    robe.update(mesh, 0, 0, 0, 0, train);
    assert.ok(sleeve.visible);
    const standing = position.array.slice();
    let front = -Infinity, waist = -Infinity;
    for (let i = 0; i < position.count; i++) {
      const p = new Vector3().fromBufferAttribute(position, i).applyMatrix4(mesh.matrixWorld);
      if (p.y > 34.20 && p.y < 34.30) front = Math.max(front, p.z);
      if (p.y > 33.93 && p.y < 34.02) waist = Math.max(waist, p.z);
    }
    assert.ok(front > 27.18 && front < 27.23, 'cloth reaches turned cuff');
    assert.ok(Number.isFinite(waist) && waist < 27.10, 'lower folds clear stone');
    mesh.position.set(0, 0, 0);
    mesh.scale.setScalar(1);
    robe.update(mesh, 0, 0, 0, 0, train);
    assert.deepEqual(position.array, standing, 'seek uses current local pose');
    bones[2].position.copy(rest);
    robe.update(mesh, 0, 0, 0, 0, train);
    assert.notDeepEqual(position.array, standing, 'cuff follows hand after walk');
    robe.update(mesh, 0, 0);
    assert.equal(sleeve.visible, false);
    bones[2].position.y -= 0.08;
    robe.update(mesh, 1, 0);
    assert.notDeepEqual(position.array, raised);
    robe.update(mesh, 0, 0, 1);
    assert.equal(sleeve.visible, false);
    bones[2].position.y += 0.08;
    robe.update(mesh, 1, 0);
    assert.deepEqual(position.array, raised);
    assert.equal(sleeve.geometry.getAttribute('position'), position);
  } finally {
    robe.dispose();
    assert.equal(mesh.getObjectByName('LeftOuterSleeve'), undefined);
    g.dispose();
    mesh.material.dispose();
    mesh.skeleton.dispose();
  }
});

test('a pinched sleeve opens around its own seam without moving the hand or adding a second arm', () => {
  // Place the hand pivot well away from the cuff.
  const hand = new Bone(), spine = new Bone();
  hand.name = 'RightHand';
  hand.position.set(-0.38, 1.6, 0.16);
  spine.name = 'Spine';
  const g = new BufferGeometry();
  const positions = [], joints = [], weights = [], indices = [];
  const sides = 16;
  for (let i = 0; i < 8; i++) {
    for (let j = 0; j < sides; j++) {
      const a = j * 2 * Math.PI / sides;
      positions.push(-0.25 + 0.018 * Math.cos(a), 1.44 - i * 0.046, 0.018 * Math.sin(a));
      joints.push(i === 0 ? 0 : 1, 0, 0, 0);
      weights.push(1, 0, 0, 0);
      const v = i * sides + j, next = i * sides + (j + 1) % sides;
      if (i) indices.push(v - sides, next - sides, v, next - sides, next, v);
    }
  }
  g.setAttribute('position', new Float32BufferAttribute(positions, 3));
  g.setAttribute('skinIndex', new Uint16BufferAttribute(joints, 4));
  g.setAttribute('skinWeight', new Float32BufferAttribute(weights, 4));
  g.setIndex(indices);
  const mesh = new SkinnedMesh(g, new MeshStandardMaterial());
  mesh.add(hand, spine);
  mesh.updateMatrixWorld(true);
  mesh.bind(new Skeleton([hand, spine]));
  const robe = bindRobe(mesh);
  const offsets = mesh.geometry.getAttribute('robeOffset');
  const point = (i: number) => new Vector3().fromBufferAttribute(g.getAttribute('position'), i)
    .add(new Vector3().fromBufferAttribute(offsets, i));
  try {
    robe.update(mesh, 0, 1);
    assert.equal(mesh.children.length, 2);
    const mid = 3 * sides;
    assert.ok(point(mid).distanceTo(point(mid + sides / 2)) > 0.06);
    for (let i = 0; i < sides; i++) assert.equal(new Vector3().fromBufferAttribute(offsets, i).length(), 0);
    const raised = point(mid);
    robe.update(mesh, 0, 0);
    assert.ok(point(mid).distanceTo(point(mid + sides / 2)) < 0.04);
    robe.update(mesh, 0, 1);
    assert.deepEqual(point(mid), raised);
  } finally {
    robe.dispose();
    g.dispose();
    mesh.material.dispose();
    mesh.skeleton.dispose();
  }
});

test('the shoulder seam stays pinned and the walking panel clears the floor', () => {
  const cloth = panel();
  const previous = panel();
  const step = (TRAIN_TOP - TRAIN_BOTTOM) / (TRAIN_ROWS - 1);
  for (let frame = 0; frame <= 16 * 60; frame++) {
    sample(frame / 60, cloth);
    for (let i = 0; i < cloth.length; i++) {
      const p = cloth[i];
      if (i < TRAIN_COLS) assert.equal(p.lengthSq(), 0);
      const height = TRAIN_TOP - Math.floor(i / TRAIN_COLS) * step + p.y;
      assert.ok(height >= TRAIN_BOTTOM - 1e-6);
      assert.ok(p.z <= 0.00801 && p.z > -0.17);
      assert.ok(Math.abs(p.x) < 0.12);
      assert.ok(p.distanceTo(previous[i]) < 0.015);
      previous[i].copy(p);
    }
  }
});

test('the train starts from its settled hang without a gravity drop', () => {
  const cloth = panel();
  sample(0, cloth);
  assert.ok(cloth.every(p => p.lengthSq() === 0));
  // Only the first push of the walk moves the panel, not a fall under gravity.
  sample(2 / 60, cloth);
  assert.ok(cloth.every(p => p.length() < 0.002));
  // Seeking is a pure lookup, so the start reads the same twice.
  const first = cloth.map(p => p.clone());
  sample(9, cloth);
  sample(2 / 60, cloth);
  assert.deepEqual(cloth, first);
});

test('the outside of a turn trails, settles and returns to the same pose after a seek', () => {
  const cloth = panel();
  sample(6.2, cloth);
  const right = cloth[cloth.length - 1], left = cloth[cloth.length - TRAIN_COLS];
  assert.ok(right.z < left.z - 0.04);
  const turn = cloth.map(p => p.clone());
  // Arriving at the balcony leaves only fading walk motion, no static sag
  // that the end fade would visibly lift back out.
  sample(15.1, cloth);
  assert.ok(cloth.every(p => p.length() < 0.03));
  sample(54.8, cloth);
  assert.ok(cloth.every(p => p.lengthSq() === 0));
  sample(6.2, cloth);
  assert.deepEqual(cloth, turn);
  sample(-1, cloth);
  assert.ok(cloth.every(p => p.lengthSq() === 0));
});
