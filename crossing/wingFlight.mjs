/*!
 * Turn rate, bank control, stroke pressure, dive flare and chase framing
 * adapted from src/native/{soaring,chase}.js in CDMX Eagle
 * https://github.com/nim442/cdmx-eagle/tree/94d5096d864e3847968b1efdf0bc9f74d928d27a
 *
 * MIT License
 *
 * Copyright (c) 2026 nim442
 *
 * Permission is hereby granted, free of charge, to any person obtaining a copy
 * of this software and associated documentation files (the "Software"), to deal
 * in the Software without restriction, including without limitation the rights
 * to use, copy, modify, merge, publish, distribute, sublicense, and/or sell
 * copies of the Software, and to permit persons to whom the Software is
 * furnished to do so, subject to the following conditions:
 *
 * The above copyright notice and this permission notice shall be included in all
 * copies or substantial portions of the Software.
 *
 * THE SOFTWARE IS PROVIDED "AS IS", WITHOUT WARRANTY OF ANY KIND, EXPRESS OR
 * IMPLIED, INCLUDING BUT NOT LIMITED TO THE WARRANTIES OF MERCHANTABILITY,
 * FITNESS FOR A PARTICULAR PURPOSE AND NONINFRINGEMENT. IN NO EVENT SHALL THE
 * AUTHORS OR COPYRIGHT HOLDERS BE LIABLE FOR ANY CLAIM, DAMAGES OR OTHER
 * LIABILITY, WHETHER IN AN ACTION OF CONTRACT, TORT OR OTHERWISE, ARISING FROM,
 * OUT OF OR IN CONNECTION WITH THE SOFTWARE OR THE USE OR OTHER DEALINGS IN THE
 * SOFTWARE.
 */

const { sin, cos, abs, max, min, PI } = Math;
const TAU = PI * 2;
const clamp = (v, lo = 0, hi = 1) => min(hi, max(lo, v));
const decay = (x, to, k, t) => x + (to - x) * -Math.expm1(-k * t);
const delta = (a, b) => Math.atan2(sin(a - b), cos(a - b));

// Cadence 0 gives constant thrust and neutral buoyancy. Distances in metres.
export const flightProfiles = {
  crow:    { cruise: 17, turn: 1.28, cadence: 4.6, boom: 3,  feet: .16 },
  eagle:   { cruise: 32, turn: 1,    cadence: 2.3, boom: 11, feet: .68 },
  skyEagle:{ cruise: 41, turn: .86,  cadence: 2.4, boom: 11, feet: .75 },
  griffin: { cruise: 34, turn: .87,  cadence: 1.9, boom: 12, feet: 1.1 },
  wyvern:  { cruise: 38, turn: 1.12, cadence: 2.6, boom: 11, feet: .92 },
  drake:   { cruise: 31, turn: .92,  cadence: 1.7, boom: 13, feet: 1.1 },
  dragon:  { cruise: 36, turn: .64,  cadence: 1.3, boom: 16, feet: 1.4 },
  gyro:    { cruise: 30, turn: 1.16, cadence: 0,   boom: 10, feet: 1 },
  galleon: { cruise: 22, turn: .41,  cadence: 0,   boom: 19, feet: 2 },
  coatl:   { cruise: 35, turn: 1.19, cadence: 2.1, boom: 11, feet: .8 },
};

function turnRate(v, brake, tuck, pivot) {
  const rate = clamp(23 / max(1, v), .53, 1.28) * (1.166 + .963 * brake) * (1 - .27 * tuck);
  const target = min(4.164, 71.3 / max(1, v));
  return rate + pivot * (1 - .61 * tuck) * max(0, target - rate);
}

// One tap completes a stroke even if released before the loaded downbeat.
// The raised cosine concentrates the work around the horizontal wing pose.
function stroke(s, dt, cadence, hold) {
  if (!cadence) return Number(!!hold);
  if (!hold && s.phase === 0) {
    s.flap = decay(s.flap, 0, 13, dt);
    return 0;
  }
  s.phase += dt * cadence * TAU;
  if (s.phase >= TAU) s.phase = hold ? s.phase - TAU : 0;
  s.flap = decay(s.flap, 1, 27, dt);
  const q = clamp((s.phase / TAU - .219) / .563);
  return (1 - cos(q * TAU)) / .563;
}

/**
 * Shared by two local single-player scenes, independent of the RTS worker.
 * Y up, yaw zero looks down -Z, positive turns go right. Time in seconds.
 * Callers supply world heights (possibly overhanging) and obstacle response.
 */
export function createFlight(options) {
  const { profile = 'eagle', ground = () => 0, resolve, draft, ceiling = Infinity } = options;
  const mount = flightProfiles[profile];
  const cruise = mount.cruise * (options.speedScale ?? 1);
  const boom = options.cameraDistance ?? mount.boom;
  const powered = !mount.cadence;
  const skim = mount.feet + mount.boom * .1;
  // Scale the force budget alongside each mount's flight speed.
  const g = cruise * .56;
  const s = {};
  const prev = {};
  let bankRate, head, tilt, roll, fov, length;

  function reset({ x, y, z, yaw }) {
    Object.assign(s, {
      x, y: max(y, ground(x, z, y) + skim), z, yaw, pitch: 0, bank: 0,
      speed: cruise, phase: 0, flap: 0, tuck: 0, brake: 0, perched: false,
    });
    bankRate = tilt = roll = 0;
    head = yaw;
    fov = 59;
    length = boom;
    return s;
  }

  function advance(dt, input) {
    Object.assign(prev, s);
    if (s.perched) {
      if (!input.flap) return;
      s.perched = false;
      s.speed = cruise * .62;
      s.pitch = .68;
      s.y += skim - mount.feet;
    }

    const steer = clamp(input.steer || 0, -1, 1);
    const vertical = clamp(input.vertical || 0, -1, 1);
    const landing = input.perch && !input.flap;
    const floor = ground(s.x, s.z, s.y);
    const gap = s.y - floor;
    const near = landing && gap < cruise * .75;
    const limit = typeof ceiling === 'function' ? ceiling(floor) : ceiling;
    // A crow powers its climb, then glides as it levels out. Space still
    // supplies an independent stroke and is required to leave a perch.
    const climb = profile === 'crow' && vertical > 0 && !landing && !input.brake && !input.tuck && s.y < limit - 1;
    const powerStroke = input.flap || climb;
    const beat = stroke(s, dt, mount.cadence, powerStroke && !input.tuck);
    s.brake = decay(s.brake, input.brake || near ? 1 : 0, 9.4, dt);
    const fold = max(Number(!!input.tuck), clamp(-s.pitch - .34) * (1 - s.flap));
    s.tuck = decay(s.tuck, fold * (1 - s.brake), 10, dt);

    // A damped rolling moment makes a quick reversal pass through level.
    const speed = s.speed / cruise;
    const bankLimit = (powered ? .53 : 1.08) * (1 - .26 * s.tuck - .32 * clamp(-s.pitch));
    const frequency = 12.6 * mount.turn;
    const accel = clamp((steer * bankLimit - s.bank) * frequency ** 2 - 1.74 * frequency * bankRate, -46, 46);
    bankRate += accel * dt;
    s.bank += bankRate * dt;
    const pivot = s.brake * s.flap * abs(steer);
    const rate = turnRate(speed * 20, s.brake, s.tuck, pivot);
    s.yaw += (.19 * steer + .81 * s.bank / bankLimit) * rate * mount.turn * dt;

    // Aim the glide, trading speed against height. A tight turn spends lift.
    const glide = powered ? 0 : -.045 - .055 * s.bank ** 2;
    const neutral = glide + .23 * s.flap - .48 * s.tuck;
    let pitch = neutral + abs(vertical) * ((vertical < 0 ? -1.29 : .84) - neutral);
    if (landing) pitch = -.58;
    if (!powered && !powerStroke) pitch = min(pitch, .84 - 1.17 * clamp((.68 - speed) / .34));

    // Begin the flare before reaching the surface. Use the available lift
    // after banking to estimate the radius of the pull-out, then check the
    // ground ahead for a slope. A final contact clamp catches abrupt steps.
    const clearance = landing ? mount.feet : skim;
    const recovery = g * clamp(4.15 * cos(s.bank) - 1, .61, 3.08);
    const radius = max(2.2, s.speed ** 2 / recovery);
    const preopen = max(0, -sin(s.pitch) * s.speed) * .187;
    const reach = max(0, gap - clearance - preopen);
    const flare = -Math.acos(clamp(1 - reach / radius, .057, 1));
    const ahead = s.speed * .35;
    const rise = ground(s.x + sin(s.yaw) * ahead, s.z - cos(s.yaw) * ahead, s.y) + clearance - s.y;
    pitch = max(pitch, flare, min(.84, Math.atan2(rise, ahead)));
    pitch = min(pitch, clamp((limit - s.y) / (cruise * 1.2), -.6, .84));
    s.pitch = decay(s.pitch, pitch, 5.27 + 2.48 * clamp(1 - reach / radius), dt);

    // Gravity along the path, quadratic drag and finite stroke power.
    // Low-speed assistance keeps a stalled mount controllable.
    const thrust = .72 * beat / max(1, speed);
    const assist = powered ? .55 * (1 - speed) + .045 : .65 * max(0, .86 - speed);
    const drag = (.045 * (1 - .66 * s.tuck) + .052 * s.bank ** 2 + 1.8 * s.brake) * speed ** 2;
    const drive = -sin(s.pitch) + assist + thrust - drag;
    s.speed = clamp(s.speed + drive * g * dt, cruise * (powered ? .06 : .32), cruise * 2.65);
    const travel = dt * (s.speed + prev.speed) * .5;
    const horizontal = cos(s.pitch) * travel;
    s.x += sin(s.yaw) * horizontal;
    s.z -= cos(s.yaw) * horizontal;
    s.y += sin(s.pitch) * travel + (draft?.(s.x, s.z, s.y) ?? 0) * dt;
    // Entering from a high free camera or leaving a ridge should start
    // a descent, never drop the bird to a lower local limit in one frame.
    s.y = min(s.y, typeof ceiling === 'function' ? max(prev.y, limit) : limit);
    resolve?.(s, prev);
    const bottom = ground(s.x, s.z, s.y);
    if (landing && s.y <= bottom + mount.feet + .16) {
      s.y = bottom + mount.feet;
      s.perched = true;
      bankRate = s.bank = s.pitch = s.speed = s.phase = s.flap = s.tuck = s.brake = 0;
    } else if (s.y < bottom + clearance) {
      s.y = bottom + clearance;
      s.pitch = max(0, s.pitch);
    }
  }

  function step(dt, input = {}) {
    // Small sweeps even during a hitch, with no catch-up after a tab switch.
    const elapsed = clamp(dt, 0, .2);
    const count = Math.ceil(elapsed * 120);
    for (let i = 0; i < count; ++i) advance(elapsed / count, input);
    return s;
  }

  function camera(dt, lookYaw = 0, lookPitch = 0) {
    const t = clamp(dt, 0, .2);
    const rush = clamp((s.speed / cruise - 1) * .75);
    head += decay(0, delta(s.yaw, head), 8, t);
    tilt = decay(tilt, s.pitch * .82, 7, t);
    roll = decay(roll, -.17 * s.bank, 7, t);
    fov = decay(fov, 59 + 14 * rush - 6 * s.brake, 5, t);

    // Orbit the moving shoulder. Probe the whole boom so a hill between
    // camera and mount retracts the lens even if the desired eye is clear.
    const yaw = head + lookYaw;
    const desired = boom * (1 + .1 * rush - .18 * Number(s.perched));
    // Keep the full arm on a flat surface even when the player looks up.
    const low = Math.asin(clamp((ground(s.x, s.z, s.y) + .12 - s.y) / desired, -.99, .99));
    const up = clamp(.23 - tilt - lookPitch, low, 1.45);
    const dx = -sin(yaw) * cos(up), dy = sin(up), dz = cos(yaw) * cos(up);
    const blocked = d => {
      const y = s.y + dy * d;
      return y < ground(s.x + dx * d, s.z + dz * d, y) + .1;
    };
    let clear = desired;
    for (let i = 1; i <= 8; ++i) {
      let far = desired * i / 8;
      if (!blocked(far)) continue;
      // A fixed minimum boom length can put the eye *inside* a near
      // wall. Find the last safe point on this side, even in a crevice.
      let near = desired * (i - 1) / 8;
      for (let j = 0; j < 6; ++j) {
        const mid = (near + far) * .5;
        if (blocked(mid)) far = mid;
        else near = mid;
      }
      clear = max(0, near - .06);
      break;
    }
    length = min(clear, decay(length, clear, 5, t));
    const x = s.x + dx * length, z = s.z + dz * length;
    const y = s.y + dy * length;
    const lead = clamp(.7 * delta(s.yaw, head) + .048 * s.bank, -.164, .164);
    return {
      x, y, z,
      tx: s.x + cos(yaw) * length * lead,
      ty: s.y + length * .12,
      tz: s.z + sin(yaw) * length * lead,
      fov: max(fov, min(96, 360 / PI * Math.atan2(boom * .33, length))),
      roll,
    };
  }

  reset(options);
  return { state: s, step, camera, reset };
}
