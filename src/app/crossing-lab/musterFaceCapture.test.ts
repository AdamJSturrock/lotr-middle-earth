import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { test } from 'node:test';
import { fileURLToPath } from 'node:url';
import { parseFaceCaptureCsv } from '../../../public/crossing/musterFaceCapture.mjs';
import { parsePerformance } from '../../../public/crossing/musterPerformance.mjs';

const options = { actor: 'grima', allowedMorphNames: ['jawOpen', 'eyeBlinkLeft', 'mouthSmileRight'] };
const read = (csv: string) => parseFaceCaptureCsv(csv, options);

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
