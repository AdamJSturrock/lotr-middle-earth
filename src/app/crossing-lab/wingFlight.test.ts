import assert from 'node:assert/strict';
import { test } from 'node:test';
import { createFlight, flightProfiles, type FlightController, type FlightInput, type FlightProfile } from '../../../public/crossing/wingFlight.mjs';

const start = { x: 0, y: 100, z: 0, yaw: 0 };
function run(flight: FlightController, input: FlightInput, seconds = 1, fps = 60) {
  for (let i = 0; i < seconds * fps; ++i) flight.step(1 / fps, input);
  return flight.state;
}

test('banking changes heading, braking tightens the turn and diving builds speed', () => {
  const turn = run(createFlight(start), { steer: 1 });
  assert.ok(turn.bank > 0 && turn.x > 0 && turn.z < 0 && turn.yaw > 0);
  const brake = run(createFlight(start), { brake: true, steer: 1 });
  assert.ok(brake.speed < turn.speed && brake.yaw > turn.yaw);
  const dive = run(createFlight(start), { vertical: -1, tuck: true });
  assert.ok(dive.speed > turn.speed && dive.y < turn.y && dive.tuck > .9);
  const climb = run(createFlight(start), { vertical: 1, flap: true });
  assert.ok(climb.y > start.y + 10);
});

test('one stroke completes on release, the sim matches across frame rates, reset clears the camera', () => {
  const f = createFlight(start);
  f.step(.01, { flap: true });
  assert.ok(f.step(.1).phase > 0);
  assert.equal(run(f, {}, 1).phase, 0);
  const input = { flap: true, steer: -.35 };
  f.reset(start);
  const slow = { ...run(f, input, 2, 30) };
  f.camera(.1);
  f.reset(start);
  assert.deepEqual(f.camera(0), createFlight(start).camera(0));
  assert.deepEqual(run(f, input, 2, 120), slow);
});

test('terrain, ceiling and thermal lift use the active world, even on a long frame', () => {
  let sweeps = 0;
  const f = createFlight({
    ...start, ceiling: 105,
    ground: (x, z, y) => y >= 80 ? 80 : 0,
    draft: () => 8,
    resolve(s, prev) {
      assert.ok(Math.hypot(s.x - prev.x, s.y - prev.y, s.z - prev.z) < 1);
      sweeps++;
    },
  });
  f.step(8);
  assert.equal(sweeps, 24);
  assert.ok(f.state.y > start.y);
  assert.equal(run(f, { flap: true }, 3).y, 105);
  assert.ok(run(f, { vertical: -1 }, 4).y > 80);
  f.reset({ ...start, y: 40 });
  assert.ok(f.state.y < 80);
});

test('all mounts flare, land, stay perched and launch on Space', () => {
  const profiles = Object.keys(flightProfiles) as FlightProfile[];
  for (const profile of profiles) {
    const f = createFlight({ ...start, y: 30, profile });
    const skim = run(f, { vertical: -1 }, 5).y;
    assert.ok(skim > 0 && skim < 6, profile);
    const landed = { ...run(f, { perch: true }, 4) };
    assert.ok(landed.perched && landed.y < skim && landed.speed === 0, profile);
    assert.deepEqual(run(f, {}), landed);
    const takeoff = run(f, { flap: true });
    assert.ok(!takeoff.perched && takeoff.y > landed.y && takeoff.speed > 0, profile);
  }
});

test('a ridge behind the mount retracts the eye, free look leaves flight unchanged', () => {
  const f = createFlight({ ...start, ground: (_, z) => z > 5 && z < 8 ? 110 : 0 });
  const pose = { ...f.state };
  const eye = f.camera(.01);
  assert.ok(eye.z > 0 && eye.z < 5);
  assert.ok(f.camera(.1, Math.PI / 2).x < 0);
  assert.deepEqual(f.state, pose);
});

test('a wall one metre behind the bird never jerks the camera to its roof', () => {
  const f = createFlight({ ...start, ground: (_, z) => z > 1 ? 260 : 0 });
  const eye = f.camera(1 / 60);
  assert.ok(eye.z > .75 && eye.z < 1);
  assert.ok(eye.y > start.y && eye.y < start.y + 1);
});
