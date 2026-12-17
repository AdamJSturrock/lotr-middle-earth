import assert from 'node:assert/strict';
import { test } from 'node:test';
import * as THREE from 'three';
import { calibrateHead, fitCastProfile, fitReactionProfile } from '../../../public/crossing/musterFaceCalibration.mjs';
import { refineHeadGeometry } from '../../../public/crossing/musterHeadGeometry.mjs';
import { FOLLOWER, LEAD } from '../../../public/crossing/musterLipRig.mjs';

test('the reaction fit widens the jaw without moving the eyes, splitting the lips or altering a custom head', () => {
  const { face, position, normal } = head(FOLLOWER, 23498);
  position.setXYZ(0, 0.0317, 1.545, 0.1061);
  position.setXYZ(1, 0.058, 1.481, 0.083);
  position.setXYZ(2, 0.024, 1.481, 0.116);
  position.setXYZ(3, 0.024, 1.481, 0.116);
  const point = (i: number) => new THREE.Vector3().fromBufferAttribute(position, i);
  const eye = point(0);
  face.userData.musterLipRig = { count: 23498, corners: [0, 1] };
  assert.equal(fitReactionProfile(face), false);
  face.userData.musterLipRig.corners = [11870, 6082];
  assert.equal(fitReactionProfile(face), true);
  assert.deepEqual(point(0), eye);
  assert.ok(point(1).x > 0.064 && point(1).x < 0.069);
  assert.ok(point(2).x < 0.022);
  assert.deepEqual(point(2), point(3));
  assert.ok(Math.abs(new THREE.Vector3().fromBufferAttribute(normal, 1).length() - 1) < 1e-6);
  assert.equal(fitReactionProfile(face), false);
});

// Pad to the rig's vertex count, but only index two triangles sharing edge 0–1.
function head(rig = FOLLOWER, count = rig.count) {
  const source = new THREE.BufferGeometry();
  const floats = (size = 3) => new THREE.BufferAttribute(new Float32Array(count * size), size);
  const position = floats(), normal = floats(), uv = floats(2);
  const skinIndex = new THREE.BufferAttribute(new Uint16Array(count * 4), 4);
  const skinWeight = floats(4);
  for (let i = 0; i < count; i++) {
    normal.setZ(i, 1);
    skinIndex.setX(i, 7);
    skinWeight.setX(i, 1);
  }
  position.setXYZ(0, -0.01, 0, 0).setXYZ(1, 0.01, 0, 0);
  position.setXYZ(2, 0, 0.01, 0).setXYZ(3, 0, -0.01, 0);
  normal.setXYZ(0, -0.28, 0, 0.96).setXYZ(1, 0.28, 0, 0.96);
  uv.setXY(0, 0, 0.25).setXY(1, 1, 0.75);
  // Tip, wing centres and a point on the slope of the left wing, in metres.
  position.setXYZ(4, 0.00123, 1.51763, 0.14699);
  position.setXYZ(5, 0.01523, 1.51363, 0.12699);
  position.setXYZ(6, -0.01277, 1.51363, 0.12699);
  position.setXYZ(7, 0.02223, 1.51363, 0.12699);
  for (const [name, attr] of Object.entries({ position, normal, uv, skinIndex, skinWeight })) {
    source.setAttribute(name, attr);
  }
  source.setIndex([0, 1, 2, 1, 0, 3]);
  source.morphTargetsRelative = true;
  const names = ['jawOpen', 'ARKit.NoseSneer_L', 'noseSneerRight'];
  source.morphAttributes.position = names.map(name => Object.assign(floats(), { name }));
  source.morphAttributes.normal = names.map(name => Object.assign(floats(), { name }));
  const face = new THREE.SkinnedMesh(source);
  face.name = rig.name;
  const root = new THREE.Group().add(face);
  return { root, face, source, position, normal };
}

// Find the split from connectivity, independent of the subdivision's output order.
function midpoint(geometry: THREE.BufferGeometry, a: number, b: number) {
  const index = geometry.index!;
  function neighbours(vertex: number) {
    const result = new Set<number>();
    for (let i = 0; i < index.count; i += 3) {
      const triangle = [index.getX(i), index.getX(i + 1), index.getX(i + 2)];
      if (triangle.includes(vertex)) for (const v of triangle) if (v !== vertex) result.add(v);
    }
    return result;
  }
  const other = neighbours(b);
  const common = [...neighbours(a)].filter(v => other.has(v));
  assert.equal(common.length, 1, 'each indexed edge must have exactly one midpoint');
  return common[0];
}

function xyz(attr: THREE.BufferAttribute | THREE.InterleavedBufferAttribute, i: number) {
  return new THREE.Vector3().fromBufferAttribute(attr, i);
}

function near(actual: THREE.Vector3, x: number, y: number, z: number) {
  assert.ok(actual.distanceTo(new THREE.Vector3(x, y, z)) < 1e-7, `${actual.toArray()} ≈ ${[x, y, z]}`);
}

test('refinement shares interior midpoints and interpolates relative motion and posed normals', () => {
  const { root, face, source } = head(LEAD);
  const jaw = source.morphAttributes.position![0];
  jaw.setXYZ(0, 0.002, -0.002, 0).setXYZ(1, 0.004, -0.004, 0.002);
  // Both authored normals end at (0, 0.6, 0.8) in the jaw pose.
  source.morphAttributes.normal![0].setXYZ(0, 0.28, 0.6, -0.16).setXYZ(1, -0.28, 0.6, -0.16);
  const before = source.toJSON();
  const release = refineHeadGeometry(root, true);
  assert.ok(release);
  const refined = face.geometry;
  assert.notEqual(refined, source);
  assert.equal(refined.index!.count, 24);
  assert.equal(refined.attributes.position.count, LEAD.count + 5);
  assert.equal(refined.morphTargetsRelative, true);
  const i = midpoint(refined, 0, 1);
  const { position, normal, uv, skinIndex, skinWeight } = refined.attributes;
  near(xyz(position, i), 0, 0, 0.0006);
  near(xyz(position, midpoint(refined, 0, 2)), -0.005, 0.005, 0);
  assert.deepEqual([uv.getX(i), uv.getY(i), skinIndex.getX(i), skinWeight.getX(i)], [0.5, 0.5, 7, 1]);
  const delta = refined.morphAttributes.position![0];
  assert.equal(delta.name, 'jawOpen');
  near(xyz(delta, i), 0.003, -0.003, 0.001);
  near(xyz(normal, i), 0, 0, 1);
  near(xyz(normal, i).add(xyz(refined.morphAttributes.normal![0], i)), 0, 0.6, 0.8);
  assert.deepEqual(source.toJSON(), before);
  release();
});

test('a thin triangle in a morph pose limits curvature even when the bind pose is wide', () => {
  const { root, face, source } = head();
  source.morphAttributes.position![0].setY(3, 0.009); // 1 mm altitude at full weight
  const release = refineHeadGeometry(root, false);
  assert.ok(release);
  near(xyz(face.geometry.attributes.position, midpoint(face.geometry, 0, 1)), 0, 0, 0.0001);
  release();
});

test('coincident lip edges stay closed at rest and separate with the jaw without welding', () => {
  const { root, face, source, position, normal } = head();
  const [a, b] = FOLLOWER.upper, [c, d] = FOLLOWER.lower;
  for (const [left, right] of [[a, b], [c, d]]) {
    position.copyAt(left, position, 0).copyAt(right, position, 1);
    normal.copyAt(left, normal, 0).copyAt(right, normal, 1);
  }
  // Give each lip two incident faces so the boundary rule alone cannot keep it closed.
  position.setXYZ(8, 0, 0.01, -0.005).setXYZ(9, 0, -0.01, -0.005);
  source.setIndex([a, b, 2, b, a, 3, c, d, 8, d, c, 9]);
  source.morphAttributes.position![0].setY(c, -0.004).setY(d, -0.008);
  const release = refineHeadGeometry(root, false);
  assert.ok(release);
  const upper = midpoint(face.geometry, a, b), lower = midpoint(face.geometry, c, d);
  assert.notEqual(upper, lower);
  const rest = face.geometry.attributes.position, jaw = face.geometry.morphAttributes.position![0];
  near(xyz(rest, upper), 0, 0, 0);
  near(xyz(rest, lower), 0, 0, 0);
  near(xyz(jaw, upper), 0, 0, 0);
  near(xyz(jaw, lower), 0, -0.006, 0);
  release();
});

test('calibration repairs empty sneers on a private copy and preserves the shared geometry', () => {
  const { root, face, source } = head();
  const before = source.toJSON();
  assert.equal(calibrateHead(root, false), true);
  const calibrated = face.geometry;
  assert.notEqual(calibrated, source);
  const [jaw, left, right] = calibrated.morphAttributes.position!;
  near(xyz(left, 5), 0.001, 0.0032, 0.0011);
  near(xyz(right, 6), -0.001, 0.0032, 0.0011);
  for (const [target, i] of [[left, 6], [right, 5], [left, 4], [jaw, 5]] as const) {
    near(xyz(target, i), 0, 0, 0);
  }
  const correction = xyz(calibrated.morphAttributes.normal![1], 7);
  assert.ok(correction.length() > 0);
  assert.ok(Math.abs(correction.add(xyz(calibrated.attributes.normal, 7)).length() - 1) < 1e-7);
  assert.equal(calibrateHead(root, false), false);
  assert.equal(face.geometry, calibrated);
  assert.deepEqual(source.toJSON(), before);
});

test('calibration leaves an authored sneer intact when repairing the opposite side', () => {
  const { root, face, source } = head();
  const authored = source.morphAttributes.position![1];
  authored.setY(5, 0.002);
  const before = authored.array.slice();
  assert.equal(calibrateHead(root, false), true);
  assert.deepEqual(face.geometry.morphAttributes.position![1].array, before);
  near(xyz(face.geometry.morphAttributes.position![2], 6), -0.001, 0.0032, 0.0011);
});

test('release restores the calibrated geometry once and never overwrites a later replacement', () => {
  const { root, face } = head();
  assert.ok(calibrateHead(root, false));
  const calibrated = face.geometry;
  let disposals = 0;
  calibrated.addEventListener('dispose', () => assert.fail('disposed the input geometry'));
  for (const replacement of [null, new THREE.BufferGeometry()]) {
    const release = refineHeadGeometry(root, false);
    assert.ok(release);
    face.geometry.addEventListener('dispose', () => disposals++);
    if (replacement) face.geometry = replacement;
    release();
    release();
    assert.equal(face.geometry, replacement ?? calibrated);
    assert.equal(disposals, replacement ? 2 : 1);
  }
});

test('incompatible topology, landmark or skinning fails without replacing the input', () => {
  const wrong = head(FOLLOWER, FOLLOWER.count - 1);
  assert.equal(calibrateHead(wrong.root, false), false);
  assert.equal(refineHeadGeometry(wrong.root, false), null);
  assert.equal(wrong.face.geometry, wrong.source);

  const { root, face, source } = head();
  source.attributes.position.setZ(4, 0.16);
  assert.equal(calibrateHead(root, false), false);
  source.attributes.skinIndex.setX(FOLLOWER.count - 1, 8);
  assert.equal(refineHeadGeometry(root, false), null);
  assert.equal(face.geometry, source);
});

test('cast planes follow the fitted mesh, preserving eyelids, seams, nape and relative shapes', () => {
  for (const lead of [true, false]) {
    const count = lead ? 23729 : 23498;
    const corners = lead ? [11981, 6137] : [11870, 6082];
    const { face, position, normal, source } = head(lead ? LEAD : FOLLOWER, count);
    const eye = lead ? 1.76251 : 1.54555;
    const point = (i: number) => new THREE.Vector3().fromBufferAttribute(position, i);
    face.userData.musterLipRig = { count, corners };
    position.setXYZ(0, 0.031, eye, lead ? 0.089 : 0.106);
    position.setXYZ(1, 0.069, eye, lead ? 0.047 : 0.068);
    position.setXYZ(2, -0.069, eye, lead ? 0.047 : 0.068);
    position.setXYZ(3, 0.004, eye - 0.093, -0.05);
    position.setXYZ(4, 0.046, eye - 0.051, lead ? 0.075 : 0.102);
    position.setXYZ(5, 0, eye - (lead ? 0.078 : 0.062), lead ? 0.110 : 0.130);
    position.copyAt(6, position, 5);
    const delta = source.morphAttributes.position[0];
    delta.setY(5, -0.003);
    const before = [0, 1, 2, 3, 4, 5, 6].map(point);
    assert.equal(fitCastProfile(face, !lead), false);
    assert.equal(fitCastProfile(face, lead), true);
    assert.ok(point(1).x > before[1].x + 0.002);
    assert.equal(point(1).x, -point(2).x);
    assert.ok(point(4).z > before[4].z + 0.003);
    for (const i of [0, 3, 5, 6]) assert.deepEqual(point(i), before[i]);
    assert.equal(delta.getY(5), Math.fround(-0.003));
    assert.ok(Math.abs(new THREE.Vector3().fromBufferAttribute(normal, 4).length() - 1) < 1e-6);
    assert.ok(source.boundingBox?.containsPoint(point(1)));
    assert.equal(fitCastProfile(face, lead), false);
  }
});
