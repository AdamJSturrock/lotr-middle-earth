import { test } from 'node:test';
import assert from 'node:assert/strict';
import { Matrix4, Object3D, PerspectiveCamera, Vector3 } from 'three';
import { parsePerformance, sampleHeadTracking } from '../../../public/crossing/musterPerformance.mjs';
import { createHeadTracking } from '../../../public/crossing/musterHeadTracking.mjs';
import { LEAD } from '../../../public/crossing/musterLipRig.mjs';

const pose = { x: 0.515, y: 0.47, span: 0.031, yaw: 0, pitch: 0, roll: 0.06, confidence: 1 };
const frame = (t: number, head = pose) => ({ t, head, shot: 3, confidence: 0, weights: {} });
const parse = (...frames: unknown[]) => parsePerformance({ actor: 'saruman', frames }, ['jawOpen']);
const near = (a: number, b: number) => assert.ok(Math.abs(a - b) < 1e-6, `${a} ≠ ${b}`);

test('pose confidence is independent of the mouth and seeking never interpolates through a cut or gap', () => {
  const a = frame(22, { ...pose, x: 0.3, roll: 3.1 });
  const b = frame(22.1, { ...pose, x: 0.7, roll: -3.1 });
  const track = parse(a, b, { ...frame(22.15), shot: 4 }, frame(23), { t: 23.1, weights: {} }, frame(23.2));
  a.head.x = 0;
  for (const t of [21, 22.125, 22.5, 23.05, 23.1, 23.15, 24, NaN]) {
    assert.equal(sampleHeadTracking(track, t), null);
  }
  for (const t of [22.05, 23.2, 22, 22.05]) {
    const sample = sampleHeadTracking(track, t);
    near(sample.x, t === 22 ? 0.3 : t === 23.2 ? pose.x : 0.5);
    if (t === 22.05) near(Math.abs(sample.roll), Math.PI);
  }
  assert.equal(sampleHeadTracking(parse({ t: 1, weights: { jawOpen: 0.3 } }), 1), null);
  assert.equal(sampleHeadTracking(null, 1), null);
});

test('the final exposure lasts up to the explicit cut and invalid observations fail on import', () => {
  const a = { ...frame(22), end: 22.04, confidence: 1, weights: { jawOpen: 0.5 } };
  const track = parse(a);
  assert.deepEqual(sampleHeadTracking(track, 22.0399), pose);
  assert.equal(sampleHeadTracking(track, 22.04), null);
  const vis = { weights: { jawOpen: 0 } };
  track.apply(22.0399, vis);
  near(vis.weights.jawOpen, 0.5);
  for (const bad of [{ x: -1 }, { y: 2 }, { span: 0 }, { roll: 90 }, { yaw: NaN }, { confidence: 4 }]) {
    assert.throws(() => parse(frame(22, { ...pose, ...bad })), /head/);
  }
  for (const end of [NaN, 22, 23]) assert.throws(() => parse({ ...a, end }), /end/);
  assert.throws(() => parse(a, frame(22.03)), /overlap/);
});

function setup(aspect = 2.4) {
  const camera = new PerspectiveCamera(22, aspect, 0.01, 100);
  camera.fov = Math.atan(Math.tan(11 * Math.PI / 180) * Math.max(1, 2.4 / aspect)) * 360 / Math.PI;
  camera.updateProjectionMatrix();
  const root = new Object3D(), head = new Object3D(), face = new Object3D();
  head.name = 'Head';
  face.name = LEAD.name;
  face.userData.musterLipRig = {};
  Object.assign(face, {
    bindMatrix: new Matrix4(),
    skeleton: { bones: [head], boneInverses: [new Matrix4().makeTranslation(0, -1.76126, -0.0875)] },
  });
  root.position.z = -2;
  root.add(head, face);
  return { root, head, camera, driver: createHeadTracking(root, true) };
}

test('the same rolled shot lands on the same active-picture marks at any viewport aspect', () => {
  for (const aspect of [1, 16 / 9, 2.4, 3.5]) {
    const { camera, head, root, driver } = setup(aspect);
    camera.rotateZ(0.08);
    const track = parse(frame(22));
    for (let i = 0; i < 3; i++) {
      driver.apply(track, 22, camera);
      const [l, r] = [-0.03, 0.03].map(x => new Vector3(x, 0, 0).applyMatrix4(head.matrixWorld).project(camera));
      const gateX = Math.min(1, 2.4 / aspect), gateY = Math.min(1, aspect / 2.4);
      near(0.5 + (l.x + r.x) / (4 * gateX), pose.x);
      near(0.5 - (l.y + r.y) / (4 * gateY), pose.y);
      near(Math.hypot(r.x - l.x, (r.y - l.y) / aspect) / (2 * gateX), pose.span);
      near(Math.atan2(l.y - r.y, (r.x - l.x) * aspect), pose.roll);
    }
    driver.reset();
    assert.deepEqual(root.position.toArray(), [0, 0, -2]);
    assert.deepEqual(head.quaternion.toArray(), [0, 0, 0, 1]);
  }
});

test('captured turns replace scripted follow, preserve the walk and bound bad measurements', () => {
  const { camera, head, root, driver } = setup();
  const rest = root.position.clone();
  head.rotation.y = 0.74;
  const target = { ...pose, yaw: 0.35, roll: 0 };
  driver.apply(parse(frame(22, target)), 22, camera, 0.74);
  near(head.rotation.y, target.yaw);
  driver.apply(parse(frame(22, { ...target, confidence: 0.1 })), 22, camera);
  near(head.rotation.y, 0.74);
  assert.ok(root.position.equals(rest));
  driver.apply(parse(frame(3)), 3, camera);
  assert.ok(root.position.equals(rest));
  driver.apply(parse(frame(22, { ...pose, x: 1, y: 1, span: 0.001 })), 22, camera);
  near(root.position.distanceTo(rest), Math.hypot(0.11, 0.075, 0.16));
});

test('landmark noise cannot slide the actor off the body pose, even with layered speech and seeks', () => {
  const { camera, head, root, driver } = setup();
  const frames = [
    frame(22.14, { ...pose, x: 0.4, y: 0.6, span: 0.02, yaw: -0.1 }),
    frame(22.20, { ...pose, x: 0.6, y: 0.4, span: 0.04, yaw: 0.1 }),
    frame(22.26, { ...pose, confidence: 0.12 }),
  ];
  const speech = { actor: 'saruman', source: 'humanoit-speech-v1', frames: [{ t: 22.14, weights: { jawOpen: 0.3 } }] };
  const track = parsePerformance({ actor: 'saruman', source: 'vision-landmarks', frames, speech }, ['jawOpen']);
  for (const t of [22.14, 22.17, 22.20, 22.26, 31.6, 22.14]) {
    driver.reset();
    // A new body pose, including any deliberate step, precedes face tracking.
    root.position.set(0.12, 0.01, t < 30 ? -2 : -2.21);
    const mark = root.position.clone();
    camera.position.x = (t - 22.14) * 0.02;
    driver.apply(track, t, camera);
    assert.ok(root.position.equals(mark));
    if (t === 22.14) assert.ok(head.rotation.y < -0.09);
    if (t === 22.20) assert.ok(head.rotation.y > 0.09);
    if (t >= 22.26) near(head.rotation.y, 0);
    driver.reset();
    assert.ok(root.position.equals(mark));
    near(head.rotation.y, 0);
  }
});

test('captured eye span rejects detector flicker without delaying a camera move or mixing shots', () => {
  const frames = Array.from({ length: 31 }, (_, i) => frame(23 + i / 24, {
    ...pose, x: 0.4 + i * 0.001, span: 0.02 + i * 0.0001,
  }));
  frames[15].head.span += 0.0002;
  const next = { ...frame(24.29, { ...pose, span: 0.17 }), shot: 4 };
  const track = parsePerformance({ actor: 'grima', source: 'vision-landmarks', frames: [...frames, next] }, []);
  for (const i of [0, 2, 15, 30, 15]) {
    const m = sampleHeadTracking(track, frames[i].t);
    near(m.x, frames[i].head.x);
    const error = Math.abs(m.span - (0.02 + i * 0.0001));
    assert.ok(error < (i === 15 ? 0.00005 : 1e-6));
  }
  near(sampleHeadTracking(track, next.t).span, 0.17);
  assert.equal(sampleHeadTracking(track, 24.27), null);
  near(sampleHeadTracking(parse(...frames), frames[15].t).span, frames[15].head.span);
});

test('partial face capture eases to the authored turn at dropouts and preserves explicit cuts', () => {
  const frames = [1, 1.07, 1.14, 1.21, 1.28, 2, 2.07, 2.14].map(t => ({ ...frame(t), shot: 1 }));
  const last = { ...frame(2.21), shot: 1, end: 2.25 };
  const track = parsePerformance({ actor: 'grima', source: 'vision-landmarks', frames: [...frames, last] }, []);
  for (const t of [1, 1.28, 1.35, 1.8, 2, 2.25]) assert.equal(sampleHeadTracking(track, t), null);
  for (const t of [1.07, 1.21, 2.07]) near(sampleHeadTracking(track, t).confidence, 0.5);
  for (const t of [1.14, 2.24]) near(sampleHeadTracking(track, t).confidence, 1);
});

test('camera-ray correction eases to its travel limit without snapping or overshoot', () => {
  const { camera, root, driver } = setup();
  const actualSpan = 0.03 * camera.projectionMatrix.elements[0] / 2;
  const depths = Array.from({ length: 17 }, (_, i) => {
    const expectedOffset = 0.12 + 0.005 * i;
    const span = actualSpan / (1 - expectedOffset / 2);
    driver.apply(parse(frame(22, { ...pose, span })), 22, camera);
    return root.position.z + 2;
  });
  near(depths[0], 0.12);
  near(depths.at(-1)!, 0.16);
  for (let i = 1; i < depths.length - 1; i++) {
    assert.ok(depths[i] >= depths[i - 1] - 1e-9 && depths[i] <= 0.160001);
    assert.ok(Math.abs(depths[i - 1] - 2 * depths[i] + depths[i + 1]) < 0.0005);
  }
});

test('shot pitch affects only a fitted cast head, with no accumulation when seeking', () => {
  const { root, driver, head, camera } = setup();
  const track = parse(frame(53.4, { ...pose, roll: 0 }));
  const seek = () => driver.apply(track, 53.4, camera, 0, 0, 0.105);
  seek();
  near(head.rotation.x, 0);
  Object.assign(root.getObjectByName(LEAD.name)!, { geometry: { userData: { castFitted: true } } });
  seek();
  near(head.rotation.x, 0.105);
  seek();
  near(head.rotation.x, 0.105);
  driver.reset();
  near(head.rotation.x, 0);
});
