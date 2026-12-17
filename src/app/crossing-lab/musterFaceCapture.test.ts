import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { test } from 'node:test';
import { fileURLToPath } from 'node:url';
import { parseFaceCaptureCsv, retargetFaceLandmarks } from '../../../public/crossing/musterFaceCapture.mjs';
import { parsePerformance } from '../../../public/crossing/musterPerformance.mjs';

const options = { actor: 'grima', allowedMorphNames: ['jawOpen', 'eyeBlinkLeft', 'mouthSmileRight'] };
const read = (csv: string) => parseFaceCaptureCsv(csv, options);

function observation(frame: number, shot: number, gap: number, roll = 0, blink = false) {
  const point = (x: number, y: number) => [
    500 + x * Math.cos(roll) - y * Math.sin(roll),
    200 + x * Math.sin(roll) + y * Math.cos(roll),
  ];
  const mirror = (sign: number, y: number, h: number) => [
    point(70 * sign, y), point(60 * sign, y - h), point(40 * sign, y - h),
    point(30 * sign, y), point(40 * sign, y + h), point(60 * sign, y + h),
  ];
  return {
    frame, t: frame / 24, shot, confidence: 1,
    face: {
      nose: Array.from({ length: 8 }, () => point(0, 60)),
      eyes: [mirror(-1, 0, 6), mirror(1, 0, blink ? 0 : 6)],
      brows: [mirror(-1, -20, 4), mirror(1, blink ? -25 : -20, 4)],
      outer: Array.from({ length: 14 }, (_, i) =>
        point(-40 * Math.cos(i * Math.PI / 7), 100 - 15 * Math.sin(i * Math.PI / 7))),
      inner: [-20, 0, 20, 20, 0, -20].map((x, i) => point(x, 100 + (i < 3 ? 0 : gap))),
    },
  };
}

test('Vision capture measures roll-independent inner gap / outer width and separates camera cuts', () => {
  for (const actor of ['saruman', 'grima']) {
    const { source, frames } = retargetFaceLandmarks([
      observation(0, 1, 0), observation(1, 2, 16, 0.2), observation(2, 2, 16), observation(12, 2, 0),
    ], { ...options, actor });
    assert.equal(source, 'vision-landmarks');
    assert.deepEqual(frames.map(f => f.lipGapRatio), [0, 0.2, 0.2, 0]);
    assert.equal(frames[0].weights.mouthClose, 1);
    assert.equal(frames[1].weights.mouthClose, 0);
    assert.equal(frames[1].weights.jawOpen, frames[2].weights.jawOpen);
    assert.deepEqual(frames.map(f => f.shot), [1, 2, 2, 2]);
  }
});

test('image-right lid and brow follow the actor’s left and malformed contours are skipped', () => {
  const bad = observation(3, 2, 0);
  bad.face.inner.pop();
  const { frames } = retargetFaceLandmarks([
    observation(0, 2, 0), observation(1, 2, 0, 0, true), observation(2, 2, 0), bad,
  ], options);
  assert.equal(frames.length, 3);
  const w = frames[1].weights;
  assert.ok(w.eyeBlinkLeft > 0.6);
  assert.equal(w.eyeBlinkRight, 0);
  assert.ok(w.browOuterUpLeft > 0);
  assert.equal(w.browOuterUpRight, 0);
  assert.ok(!Object.hasOwn(frames[0], 'head'));
});

function poseSample(frame: number, shot: number, dx: number, turn = 0, nod = 0, roll = 0) {
  const sample = observation(frame, shot, frame % 2 ? 18 : 0, roll, !!(frame % 2));
  const { face } = sample;
  const move = ([x, y]: number[]) => [x + dx, y];
  const nose = face.nose.map(([x, y]) => move([
    x + turn * Math.cos(roll) - nod * Math.sin(roll),
    y + turn * Math.sin(roll) + nod * Math.cos(roll),
  ]));
  const jaw = Array.from({ length: 17 }, (_, i) =>
    move([500 + (i - 8) * 14 * Math.cos(roll), 200 + (i - 8) * 14 * Math.sin(roll)]));
  return {
    ...sample, width: 1920, height: 800,
    face: {
      confidence: 0.9, nose, jaw, eyes: face.eyes.map(e => e.map(move)), brows: face.brows.map(b => b.map(move)),
      inner: face.inner.map(move), outer: face.outer.map(move),
    },
  };
}

test('pose preserves camera pans, uses the eye line and resets yaw and pitch on cuts', () => {
  const first = Array.from({ length: 9 }, (_, i) => poseSample(i, 2, i * 4, (i - 4) * 2, i - 4, 0.2));
  const { frames } = retargetFaceLandmarks([...first, poseSample(9, 3, 300, 40, 20, -0.1)], options);
  for (let i = 0; i < 9; i++) {
    const { head } = frames[i];
    assert.ok(head);
    assert.ok(Math.abs(head.x * 1920 - (500 + i * 4)) < 0.002);
    assert.ok(Math.abs(head.y * 800 - 200) < 0.002);
    assert.ok(Math.abs(head.span * 1920 - 100) < 0.002);
    assert.equal(head.roll, 0.2);
    assert.equal(Math.sign(head.yaw), Math.sign(i - 4));
    assert.equal(Math.sign(head.pitch), Math.sign(i - 4));
  }
  const next = frames[9].head;
  assert.ok(next);
  assert.ok(Math.abs(next.x * 1920 - 800) < 0.002);
  assert.equal(next.yaw, 0);
  assert.equal(next.pitch, 0);
  assert.equal(next.roll, -0.1);
});

test('pose rejects isolated detector jumps and skips missing temples without losing expressions', () => {
  const samples = Array.from({ length: 11 }, (_, i) => poseSample(i, 2, i === 4 ? 30 : 0));
  samples[8].face.jaw.pop();
  samples[9] = poseSample(9, 2, 100);
  samples[10] = poseSample(10, 2, 100);
  const { frames } = retargetFaceLandmarks(samples, options);
  assert.equal(frames.length, 11);
  assert.ok(Math.abs(frames[4].head!.x * 1920 - 500) < 0.15);
  assert.ok(!Object.hasOwn(frames[8], 'head'));
  assert.ok(Math.abs(frames[9].head!.x * 1920 - 600) < 0.002);
});

function pupilSample(frame: number, shot: number, right: number, up: number) {
  const roll = 0.2;
  // Even frames of this fixture have both lids open.
  const sample = poseSample(frame * 2, shot, 0, 0, 0, roll);
  const pupils = sample.face.eyes.map(e => [[
    (e[0][0] + e[3][0]) / 2 + right * Math.cos(roll) + up * Math.sin(roll),
    (e[0][1] + e[3][1]) / 2 + right * Math.sin(roll) - up * Math.cos(roll),
  ]]);
  return { ...sample, frame, t: frame / 24, face: { ...sample.face, pupils } };
}

test('binocular look follows screen direction under roll and recalibrates vertical offset on cuts', () => {
  const { frames } = retargetFaceLandmarks([
    ...[0, 0, 0, 2, 2].map((y, i) => pupilSample(i, 2, 3, y)),
    ...[5, 6, 7].map(i => pupilSample(i, 3, -3, -2)),
  ], options);
  const a = frames[4].weights, b = frames[5].weights;
  assert.ok(a.eyeLookOutLeft > 0.3);
  assert.equal(a.eyeLookOutLeft, a.eyeLookInRight);
  assert.equal(a.eyeLookInLeft, 0);
  assert.equal(a.eyeLookOutRight, 0);
  assert.ok(a.eyeLookUpLeft > 0.25);
  assert.equal(a.eyeLookUpLeft, a.eyeLookUpRight);
  assert.equal(a.eyeLookDownLeft, 0);
  assert.equal(a.eyeLookDownRight, 0);
  assert.equal(b.eyeLookInLeft, a.eyeLookOutLeft);
  assert.equal(b.eyeLookInLeft, b.eyeLookOutRight);
  assert.equal(b.eyeLookDownRight, 0);
  assert.equal(b.eyeLookUpRight, 0);
});

test('an absent pupil, conflicting eyes and a blink all leave gaze to the original performance', () => {
  const samples = Array.from({ length: 12 }, (_, i) => pupilSample(i, 9, 0, 0));
  samples[2].face.pupils.pop();
  samples[5].face.pupils[0][0][0] += 7;
  samples[8].face.eyes[1] = poseSample(1, 9, 0, 0, 0, 0.2).face.eyes[1];
  const { frames } = retargetFaceLandmarks(samples, options);
  for (const i of [2, 5, 8]) {
    assert.ok(!Object.keys(frames[i].weights).some(k => k.startsWith('eyeLook')));
    assert.ok(frames[i].head);
  }
  assert.equal(Object.keys(frames[0].weights).filter(k => k.startsWith('eyeLook')).length, 8);
});

test('quoted CSV maps rig aliases and ignores metadata, rotations and unsafe keys', () => {
  const data = read([
    '\uFEFF"Time (seconds)", "ARKit.JawOpen",EyeBlink_L,BlendShapeCount,Note,HeadYaw,constructor,__proto__,Tracking Confidence',
    '"2.5", "0", .4, 51,"take ""A"",\r\nline two",-15,1,1,1',
    '',
    '2.625,7e-1,,51,,-16,1,1,0',
    '2.75,,1,51,,-14,1,1,.25',
    '',
  ].join('\r\n'));
  assert.deepEqual(data, {
    actor: 'grima',
    frames: [
      { t: 2.5, weights: { jawOpen: 0, eyeBlinkLeft: 0.4 }, confidence: 1 },
      { t: 2.625, weights: { jawOpen: 0.7 }, confidence: 0 },
      { t: 2.75, weights: { eyeBlinkLeft: 1 }, confidence: 0.25 },
    ],
  });
  const track = parsePerformance(JSON.parse(JSON.stringify(data)), options.allowedMorphNames);
  const sample = (t: number) => {
    const pose = { weights: { jawOpen: 0.5, eyeBlinkLeft: 0.2 }, jawAngle: 0.07 };
    track.apply(t, pose);
    return pose;
  };
  assert.equal(sample(2.5).jawAngle, 0);
  assert.equal(sample(2.625).weights.jawOpen, 0.5);
  assert.equal(sample(2.75).weights.jawOpen, 0.5);
  assert.equal(sample(2.75).weights.eyeBlinkLeft, 0.4);
});

test('timecode rolls over the hour and keeps both endpoints of a tracking gap', () => {
  const data = read('Timecode,JawOpen\n11:59:59:45.000,0\n12:00:00:00.000,1\n12:00:00:16.000,.75');
  assert.deepEqual(data.frames.map(frame => frame.t), [0, 0.25, 31 / 60]);
  const track = parsePerformance(data, options.allowedMorphNames);
  for (const [t, expected] of [[0, 0], [0.125, 0.5], [0.25, 1], [0.4, 0.2], [31 / 60, 0.75]]) {
    const pose = { weights: { jawOpen: 0.2 }, jawAngle: 0 };
    track.apply(t, pose);
    assert.equal(pose.weights.jawOpen, expected);
  }
});

test('explicit start preserves spacing for seconds and fractional frame rates', () => {
  const placed = { ...options, start: 4, fps: 29.97 };
  const timed = parseFaceCaptureCsv('Time,JawOpen\n00:00:00:29,0\n00:00:01:00,0', placed);
  assert.deepEqual(timed.frames.map(frame => frame.t), [4, 4 + 1 / 29.97]);
  const sparse = parseFaceCaptureCsv('t,JawOpen\n10,0\n10.125,\n10.5,1', placed);
  assert.deepEqual(sparse.frames[1], { t: 4.125, weights: {}, confidence: 1 });
  assert.equal(sparse.frames[2].t, 4.5);
});

test('rejects malformed CSV, ambiguous headers and missing samples', () => {
  for (const csv of [
    '', '  \n', 'Seconds,JawOpen', 'JawOpen\n0', 'Time,HeadYaw\n0,1',
    'Time,JawOpen,ARKit.JawOpen\n0,0,1', 'Time,t,JawOpen\n0,0,1',
    'Time,JawOpen,Confidence,TrackingConfidence\n0,1,1,0',
    'Time,JawOpen\n0,', 'Time,JawOpen\n0', 'Time,JawOpen\n0,1,2',
    'Time,JawOpen\n0,"1', 'Time,JawOpen\n0,"1"x', 'Time,JawOpen\n0,1"',
  ]) assert.throws(() => read(csv), Error, csv);
});

test('rejects invalid timestamps, values, rates and actor IDs without coercion', () => {
  for (const stamp of ['', '-1', 'NaN', '1e999', '00:00:60:00', '00:60:00:00', '24:00:00:00',
    '00:00:01:60', '00:00:00:0', '00:00:00:01x', '1,0\n1', '2,0\n1', '00:00:00:00,0\n1']) {
    assert.throws(() => read('Timecode,JawOpen\n' + stamp + ',0'), /time/i, stamp);
  }
  for (const value of ['NaN', 'Infinity', '-.01', '1.01', '1x', '0x1', '1e999']) {
    assert.throws(() => read('Seconds,JawOpen\n0,' + value), /jawOpen/);
    assert.throws(() => read('Seconds,JawOpen,Confidence\n0,1,' + value), /confidence/);
  }
  assert.throws(() => read('Seconds,JawOpen,Confidence\n0,1,'), /confidence/);
  const csv = 'Seconds,JawOpen\n1,0';
  for (const fps of [0, -1, Infinity, NaN]) {
    assert.throws(() => parseFaceCaptureCsv(csv, { ...options, fps }), /fps/i);
  }
  assert.throws(() => parseFaceCaptureCsv(csv, { ...options, actor: 'other' }), /actor/);
  assert.throws(() => parseFaceCaptureCsv(csv, { ...options, start: -1 }), /start/i);
});

const cli = fileURLToPath(new URL('../../../tools/crossing/convertMusterFace.mjs', import.meta.url));
const convert = (input: string, ...args: string[]) =>
  spawnSync(process.execPath, [cli, '--actor', 'saruman', ...args, '-'], { input, encoding: 'utf8' });

test('offline CLI emits only performance JSON and uses the actual rig allowlist', () => {
  const result = convert('Timecode,JawOpen,MouthSmileRight,HeadPitch\n08:37:25:21,0,1,-4\n08:37:26:00,1,,4',
    '--fps', '24', '--start', '2');
  assert.equal(result.status, 0, result.stderr);
  const data = JSON.parse(result.stdout);
  assert.deepEqual(data.frames, [
    { t: 2, weights: { jawOpen: 0, mouthSmileRight: 1 }, confidence: 1 },
    { t: 2.125, weights: { jawOpen: 1 }, confidence: 1 },
  ]);
  assert.equal(parsePerformance(data, options.allowedMorphNames).actor, 'saruman');
});

test('CLI fails before writing JSON on invalid input or flags', () => {
  for (const result of [
    convert('Time,JawOpen\n0,0\n1,-1'),
    convert('Timecode,JawOpen\n00:00:00:24,0', '--fps', '24'),
    convert('Time,JawOpen\n0,1', '--fps', 'bad'),
    convert('Time,JawOpen\n0,1', '--fps', '0x18'),
    convert('Time,JawOpen\n0,1', '--start', ''),
  ]) {
    assert.equal(result.status, 1);
    assert.equal(result.stdout, '');
    assert.match(result.stderr, /weight|timecode|fps|start/i);
  }
});
