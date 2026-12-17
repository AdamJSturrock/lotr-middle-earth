import { test } from 'node:test';
import assert from 'node:assert/strict';
import { Object3D, PerspectiveCamera, Quaternion, Vector3 } from 'three';
import { createBodyTracking, parseBodyTrack, sampleBodyTrack, smoothBodyCapture } from '../../../public/crossing/musterBodyTracking.mjs';

const valid = { t: 23, shot: 3, rightHand: [0.56, 0.34, 1] };
const FRAME = 1001 / 24000;
type Sample = { t: number; shot: number; rightHand: number[]; leftElbow: number[] };
const sample = (body: unknown, t: number) => sampleBodyTrack(body, t) as unknown as Sample | undefined;

test('body data is optional, sanitized and strictly confined to each shot', () => {
  assert.equal(parseBodyTrack(undefined), undefined);
  const input = { ...valid, rightHand: [...valid.rightHand], extra: true };
  const body = parseBodyTrack([input]);
  input.rightHand[0] = 0;
  assert.deepEqual(body, [valid]);
  for (const bad of [null, {}, [valid, valid], [{ ...valid, t: NaN }], [{ ...valid, shot: 2 }]]) {
    assert.throws(() => parseBodyTrack(bad));
  }
  for (const bad of [[0, 1], [1, 1, 1.1], [0, 1, null], [NaN, 1, 1], [-0.1, 0, 1], {}]) {
    assert.throws(() => parseBodyTrack([{ ...valid, leftElbow: bad }]));
  }
});

function setup(aspect = 2.4, left = false) {
  const root = new Object3D(), arm = new Object3D(), fore = new Object3D(), hand = new Object3D();
  const prefix = left ? 'Left' : 'Right';
  arm.name = prefix + 'Arm';
  fore.name = prefix + 'ForeArm';
  hand.name = prefix + 'Hand';
  root.position.set(-0.16, 0.13, -2);
  root.rotateY(0.3);
  root.add(arm);
  arm.add(fore);
  fore.add(hand);
  fore.position.set(0, -0.28, 0.05);
  hand.position.set(0.22, 0.13, 0.05);
  hand.rotateX(0.2);
  const camera = new PerspectiveCamera(28, aspect, 0.01, 100);
  camera.fov = Math.atan(Math.tan(14 * Math.PI / 180) * Math.max(1, 2.4 / aspect)) * 360 / Math.PI;
  camera.rotateZ(0.04);
  camera.updateProjectionMatrix();
  camera.updateWorldMatrix(true, false);
  const driver = createBodyTracking(root, true);
  return { root, camera, arm, fore, hand, driver };
}

test('a bounded correction moves the grip toward the mark without tilting the prop or sliding feet', () => {
  const results: Vector3[] = [];
  for (const aspect of [1, 2.4, 3.4]) {
    const { root, arm, fore, hand, driver, camera } = setup(aspect);
    const position = root.position.clone(), orientation = hand.getWorldQuaternion(new Quaternion());
    const restArm = arm.quaternion.clone(), restFore = fore.quaternion.clone();
    const grip = () => hand.localToWorld(new Vector3(0.038, 0.055, -0.036));
    function distance() {
      const p = grip().project(camera);
      return Math.hypot(2.4 * (0.5 + p.x / (2 * Math.min(1, 2.4 / aspect)) - valid.rightHand[0]),
        0.5 - p.y / (2 * Math.min(1, aspect / 2.4)) - valid.rightHand[1]);
    }
    const before = distance();
    const track = { body: parseBodyTrack([valid]) };
    driver.apply(track, 23, camera);
    results.push(grip());
    assert.ok(distance() < before);
    assert.ok(arm.quaternion.angleTo(restArm) <= 0.340001);
    assert.ok(fore.quaternion.angleTo(restFore) <= 0.480001);
    assert.ok(hand.getWorldQuaternion(new Quaternion()).angleTo(orientation) < 1e-6);
    assert.ok(root.position.equals(position));
    driver.apply(track, 23, camera);
    assert.ok(grip().distanceTo(results[0]) < 1e-6);
    driver.reset();
    assert.ok(arm.quaternion.equals(restArm) && fore.quaternion.equals(restFore));
  }
});

test('dropouts, weak marks and the frame just before a cut leave the authored pose alone', () => {
  const { arm, driver, camera } = setup();
  const rest = arm.quaternion.clone();
  const track = { body: parseBodyTrack([
    { ...valid, t: 22.14 }, { t: 22.3, shot: 3, rightElbow: [0.5, 0.6, 1] },
    { ...valid, rightHand: [0, 1, 0.1] },
  ]) };
  for (const t of [22.139, 22.19, 22.25, 23, NaN]) {
    driver.apply(track, 22.31, camera);
    assert.ok(!arm.quaternion.equals(rest));
    driver.apply(track, t, camera);
    assert.ok(arm.quaternion.equals(rest));
  }
});

test('lead left fingertips stay on the rail from 24.35 seconds', () => {
  const { arm, fore, hand, driver, camera } = setup(2.4, true);
  const mark = hand.getWorldPosition(new Vector3());
  const body = parseBodyTrack([23, 24.35].map(t => ({ t, shot: 3, leftHand: [0.8, 0.4, 1] })));
  driver.apply({ body }, 23, camera);
  assert.ok(mark.distanceTo(hand.getWorldPosition(new Vector3())) > 0.01);
  driver.apply({ body }, 24.35, camera);
  assert.ok(arm.quaternion.w === 1 && fore.quaternion.w === 1);
  assert.ok(mark.equals(hand.getWorldPosition(new Vector3())));
});

test('an isolated shoulder mark cannot rotate a held prop', () => {
  const { root, arm, hand, camera } = setup();
  const shoulder = new Object3D();
  shoulder.name = 'RightShoulder';
  root.add(shoulder);
  shoulder.add(arm);
  arm.position.x = -0.13;
  const driver = createBodyTracking(root, true);
  const orientation = hand.getWorldQuaternion(new Quaternion());
  const body = parseBodyTrack([{ t: 23, shot: 3, rightShoulder: [0.48, 0.24, 1] }]);
  driver.apply({ body }, 23, camera);
  const rotation = shoulder.quaternion.angleTo(new Quaternion());
  assert.ok(rotation > 0 && rotation <= 0.075001);
  assert.ok(hand.getWorldQuaternion(new Quaternion()).angleTo(orientation) < 1e-6);
  driver.reset();
  assert.equal(shoulder.quaternion.w, 1);
});

test('sampling returns a measurement exactly at its time and stays between neighbouring marks', () => {
  const marks = [
    { t: 23, shot: 3, leftElbow: [0.4, 0.5, 0.9], rightHand: [0.3, 0.6, 1] },
    { t: 23 + FRAME, shot: 3, leftElbow: [0.6, 0.7, 0.2], rightHand: [0.5, 0.2, 0.5] },
  ];
  const body = parseBodyTrack(marks);
  assert.deepEqual(sample(body, 23), marks[0]);
  for (const u of [0.1, 0.3, 0.5, 0.7, 0.9]) {
    const s = sample(body, 23 + u * FRAME)!;
    for (const key of ['leftElbow', 'rightHand'] as const) {
      const a = marks[0][key], b = marks[1][key];
      for (let k = 0; k < 3; k++) {
        assert.ok(s[key][k] >= Math.min(a[k], b[k]) - 1e-12 && s[key][k] <= Math.max(a[k], b[k]) + 1e-12);
      }
    }
  }
  // The confident elbow mark dominates the position half-way between them.
  const mid = sample(body, 23 + FRAME / 2)!;
  assert.ok(Math.abs(mid.leftElbow[0] - 0.4) < Math.abs(mid.leftElbow[0] - 0.6));
});

test('a sleeve occlusion eases out and reacquires without borrowing another shot', () => {
  const frames = Array.from({ length: 40 }, (_, i) => ({
    t: 22.14 + FRAME * i, shot: 3,
    rightHand: i < 10 || i >= 30 ? [0.56, 0.34, 1] : undefined,
  }));
  const smoothed = smoothBodyCapture(parseBodyTrack([{ t: 22.13, shot: 2, rightHand: [0.2, 0.1, 1] }, ...frames]));
  const confidence = (i: number) => sample(smoothed, frames[i].t)?.rightHand?.[2] ?? 0;
  assert.ok(Math.abs(sample(smoothed, 22.14)!.rightHand[0] - 0.56) < 1e-6);
  assert.ok(confidence(9) > confidence(10) && confidence(10) > 0);
  assert.equal(confidence(20), 0);
  assert.ok(confidence(30) > confidence(29) && confidence(30) < 1);
  for (let i = 1; i < frames.length; i++) assert.ok(Math.abs(confidence(i) - confidence(i - 1)) < 0.21);
});

test('the final filtered grip holds for the remainder of a partial exposure only', () => {
  const marks = Array.from({ length: 12 }, (_, i) => ({ ...valid, t: 30.73 - (11 - i) * FRAME }));
  const body = smoothBodyCapture(parseBodyTrack(marks));
  const grip = sample(body, 30.73)!.rightHand;
  assert.ok(grip[2] > 0.99);
  assert.deepEqual(sample(body, 30.749)!.rightHand, grip);
  assert.equal(sample(body, 30.75), undefined);
});

test('neither interpolation nor a fade crosses a cut', () => {
  const marks = [
    { t: 22.13, shot: 2, rightHand: [0.2, 0.2, 1] },
    { t: 22.14, shot: 3, rightHand: [0.8, 0.8, 1] },
  ];
  const body = parseBodyTrack(marks);
  const before = sample(body, 22.135)!;
  assert.deepEqual(before.rightHand.slice(0, 2), [0.2, 0.2]);
  assert.ok(Math.abs(before.rightHand[2] - (1 - (22.135 - 22.13) / FRAME)) < 1e-9);
  assert.deepEqual(sample(body, 22.14)!.rightHand, [0.8, 0.8, 1]);
  assert.equal(sample(parseBodyTrack([marks[0]]), 22.14), undefined);
  assert.equal(sample(parseBodyTrack([marks[1]]), 22.139), undefined);
});

test('sub-frame playback is continuous and never drops out between rounded frame times', () => {
  const { arm, hand, driver, camera } = setup();
  const rest = arm.quaternion.clone();
  const grip = () => hand.localToWorld(new Vector3(0.038, 0.055, -0.036));
  // Millisecond timestamps leave some gaps a hair longer than one frame.
  const times = Array.from({ length: 12 }, (_, i) => Math.round((23 + i * FRAME) * 1000) / 1000);
  const body = parseBodyTrack(times.map((t, i) => ({ t, shot: 3, rightHand: [0.53 + 0.005 * i, 0.34, 1] })));
  const perFrame: number[] = [];
  let previous: Vector3 | undefined;
  for (const t of times) {
    driver.apply({ body }, t, camera);
    const p = grip();
    if (previous) perFrame.push(p.distanceTo(previous));
    previous = p;
  }
  let largest = 0;
  previous = undefined;
  for (let i = 0; times[0] + i * FRAME / 8 <= times[times.length - 1]; i++) {
    const t = times[0] + i * FRAME / 8;
    driver.apply({ body }, t, camera);
    assert.ok(!arm.quaternion.equals(rest), 'correction dropped at ' + t);
    const p = grip();
    if (previous) largest = Math.max(largest, p.distanceTo(previous));
    previous = p;
  }
  assert.ok(Math.max(...perFrame) > 1e-5);
  assert.ok(largest < 0.5 * Math.max(...perFrame));
});

test('a briefly missing hand is bridged between real marks; a long gap fades to the authored pose', () => {
  const { arm, hand, driver, camera } = setup();
  const rest = arm.quaternion.clone();
  const grip = () => hand.localToWorld(new Vector3(0.038, 0.055, -0.036));
  const body = parseBodyTrack([
    { t: 23, shot: 3, rightHand: [0.56, 0.34, 1] },
    { t: 23 + FRAME, shot: 3 },
    { t: 23 + 2 * FRAME, shot: 3, rightHand: [0.56, 0.34, 1] },
    { t: 24, shot: 3, rightHand: [0.56, 0.34, 1] },
  ]);
  driver.apply({ body }, 23, camera);
  const measured = grip(), strong = arm.quaternion.angleTo(rest);
  for (const t of [23 + FRAME / 2, 23 + FRAME, 23 + 1.5 * FRAME]) {
    driver.apply({ body }, t, camera);
    assert.ok(grip().distanceTo(measured) < 1e-9);
  }
  driver.apply({ body }, 23 + 2.5 * FRAME, camera);
  const fading = arm.quaternion.angleTo(rest);
  assert.ok(fading > 0 && fading < strong);
  for (const t of [23 + 3 * FRAME + 1e-6, 23.5, 24 - FRAME - 1e-6, 24 + FRAME + 1e-6]) {
    driver.apply({ body }, t, camera);
    assert.ok(arm.quaternion.equals(rest), 'held a missing hand at ' + t);
  }
});

test('a faint hand mark cannot drag a tracked elbow back toward the mixer pose', () => {
  const elbowOnly = setup(), withHand = setup();
  const elbow = [0.5, 0.6, 1];
  elbowOnly.driver.apply({ body: parseBodyTrack([{ t: 23, shot: 3, rightElbow: elbow }]) }, 23, elbowOnly.camera);
  const orientation = withHand.hand.getWorldQuaternion(new Quaternion());
  withHand.driver.apply({ body: parseBodyTrack([{ t: 23, shot: 3, rightElbow: elbow, rightHand: [0.56, 0.34, 0.185] }]) },
    23, withHand.camera);
  assert.ok(elbowOnly.arm.quaternion.angleTo(new Quaternion()) > 0.01);
  assert.ok(withHand.arm.quaternion.angleTo(elbowOnly.arm.quaternion) < 1e-3);
  assert.ok(withHand.hand.getWorldQuaternion(new Quaternion()).angleTo(orientation) < 1e-6);
});

test('random seeks give the same pose as sequential playback', () => {
  const { hand, driver, camera } = setup();
  const grip = () => hand.localToWorld(new Vector3(0.038, 0.055, -0.036));
  const body = parseBodyTrack(Array.from({ length: 6 }, (_, i) => ({
    t: 23 + i * FRAME, shot: 3, rightHand: [0.5 + 0.02 * i, 0.34, i === 2 ? 0.4 : 1], rightElbow: [0.5, 0.6, 0.7],
  })));
  const times = [23.01, 23.05, 23.09, 23.13, 23.17, 23.2];
  const sequential = times.map(t => {
    driver.apply({ body }, t, camera);
    return grip();
  });
  for (const i of [4, 0, 5, 2, 1, 3, 3]) {
    driver.apply({ body }, times[i], camera);
    assert.ok(grip().distanceTo(sequential[i]) < 1e-12);
  }
});

test('a fading elbow or hand retains the shoulder counter-rotation at the confidence gate', () => {
  const { root, arm, hand, camera } = setup();
  const shoulder = new Object3D();
  shoulder.name = 'RightShoulder';
  root.add(shoulder);
  shoulder.add(arm);
  arm.position.x = -0.13;
  const driver = createBodyTracking(root, true);
  const grip = () => hand.localToWorld(new Vector3(0.038, 0.055, -0.036));
  const rest = grip();
  const mark = { t: 23, shot: 3, rightShoulder: [0.48, 0.24, 1] };
  driver.apply({ body: parseBodyTrack([mark]) }, 23, camera);
  const held = grip();
  assert.ok(held.distanceTo(rest) > 0.001);
  for (const joint of ['rightElbow', 'rightHand']) {
    for (const confidence of [0.179, 0.181, 0.18, 0.181]) {
      const body = parseBodyTrack([{ ...mark, [joint]: [0.5, 0.6, confidence] }]);
      driver.apply({ body }, 23, camera);
      assert.ok(grip().distanceTo(held) < 0.00001, joint + ' snapped at ' + confidence);
    }
  }
});

test('the listener ignores weak sleeve marks while his balcony hand is hidden', () => {
  const { root, arm, camera } = setup(2.4, true);
  const driver = createBodyTracking(root, false);
  const rest = arm.quaternion.clone();
  for (const [t, shot, confidence, tracked] of [
    [23, 3, 0.39, false], [23, 3, 0.8, true], [3, 1, 0.39, true],
  ] as const) {
    const body = parseBodyTrack([{ t, shot, leftElbow: [0.6, 0.7, confidence] }]);
    driver.apply({ body }, t, camera);
    assert.equal(!arm.quaternion.equals(rest), tracked);
  }
});
