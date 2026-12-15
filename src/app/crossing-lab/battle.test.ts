import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  actionOf, ageOf, battleField, blow, deploy, hash32, isqrt, pack, step, teamOf, unpack, FALLEN, HP, MARCH, SPEED, STRIKE,
  CORPSE_FADE, CORPSE_LINGER, REACH, TICK_HZ,
} from '../../../public/crossing/battleRules.mjs';

test('the square root is exact for every value a tick can ask for', () => {
  for (let n = 0; n < 70000; n++) {
    const r = isqrt(n);
    assert.ok(r * r <= n && (r + 1) * (r + 1) > n, String(n));
  }
  for (const n of [2 ** 24, 2 ** 25 - 1, 2 ** 26 - 1, 36_000_000]) {
    const r = isqrt(n);
    assert.ok(r * r <= n && (r + 1) * (r + 1) > n, String(n));
  }
});

test('hashes, blows and facings are whole-number functions with fixed values', () => {
  assert.equal(hash32(0), hash32(0));
  assert.ok([0, 1, 2, 3, 7, 0xffffffff].every((x) => Number.isInteger(hash32(x)) && hash32(x) >= 0 && hash32(x) < 2 ** 32));
  for (let t = 0; t < 50; t++) assert.ok(blow(t * 31, t) >= 8 && blow(t * 31, t) <= 23);
  for (const [dx, dz] of [[0, 0], [SPEED, -SPEED], [-1, 1], [-SPEED, SPEED]]) {
    for (const [action, age] of [[MARCH, 0], [STRIKE, 17], [FALLEN, 255]]) {
      const w = pack(dx, dz, action, age);
      assert.deepEqual([...unpack(w), actionOf(w), ageOf(w)], [dx, dz, action, age]);
    }
  }
});

test('two armies march, meet and fight, and the same ticks give the same state', () => {
  const field = battleField(500);
  let a = deploy(field), b = deploy(field);
  let met = -1;
  for (let t = 0; t < 320; t++) {
    const ra = step(field, a, t), rb = step(field, b, t);
    assert.equal(ra.sum, rb.sum);
    a = ra.state; b = rb.state;
    if (met < 0 && ra.alive[0] + ra.alive[1] < 1000) met = t;
  }
  assert.deepEqual(a, b);
  assert.ok(met > 200 && met < 320, 'they meet after crossing the gap: ' + met);
  for (let id = 0; id < field.count; id++) assert.ok(a[id * 4 + 2] <= HP);
});

test('soldiers march, strike when an enemy is in reach, and lie where they fall', () => {
  const field = battleField(500);
  let state = deploy(field);
  const fell = new Map<number, { tick: number; x: number; z: number }>();
  let struck = 0;
  for (let t = 0; t < 320; t++) {
    const before = state;
    state = step(field, state, t).state;
    for (let id = 0; id < field.count; id++) {
      const w = state[id * 4 + 3], hp = state[id * 4 + 2];
      if (actionOf(w) === STRIKE) struck++;
      // Dead is fallen, and fallen is dead.
      assert.equal(actionOf(w) === FALLEN, hp <= 0, `soldier ${id} at tick ${t}`);
      if (hp <= 0 && before[id * 4 + 2] > 0) {
        assert.equal(ageOf(w), 0);
        fell.set(id, { tick: t, x: state[id * 4], z: state[id * 4 + 1] });
      }
      if (hp <= 0) {
        const f = fell.get(id)!;
        assert.equal(ageOf(w), Math.min(255, t - f.tick));
        assert.deepEqual([state[id * 4], state[id * 4 + 1]], [f.x, f.z]);
      } else if (t > 0 && actionOf(w) === actionOf(before[id * 4 + 3])) {
        assert.equal(ageOf(w), Math.min(255, ageOf(before[id * 4 + 3]) + 1));
      }
    }
  }
  assert.ok(struck > 0 && fell.size > 0, `${struck} strikes, ${fell.size} fallen`);
});

// Checksums the WebGPU compute passes in battle.mjs produced (Chrome on Apple
// Metal-3) and the twin reproduced at every tick (tools/perf/battleParity.mjs,
// 2026-12-14, after decisive melee damage, damped separation and STOP_DIST).
// A change to the rules changes these: then prove GPU and twin agree again
// (tools/perf/battleParity.mjs) and record the new values.
test('the twin still computes the battle the GPU was proved against', () => {
  const field = battleField(2000);
  let state = deploy(field);
  const want = new Map([[0, 0x5ececf22], [100, 0xf5969b53], [200, 0xfcbcb8da], [300, 0x0ff81d95], [399, 0x4f5c561b]]);
  for (let t = 0; t < 400; t++) {
    const r = step(field, state, t);
    state = r.state;
    if (want.has(t)) assert.equal(r.sum, want.get(t), 'tick ' + t);
  }
});

test('fighting soldiers keep their bodies apart, and the ranks behind wait smoothly without judder', () => {
  const field = battleField(2000);
  let state = deploy(field);
  const prevDz = new Int32Array(field.count);
  let reversals = 0;
  for (let t = 0; t < 400; t++) {
    const before = state;
    state = step(field, state, t).state;
    if (t >= 260) {
      for (let i = 0; i < field.count; i++) {
        if (state[i * 4 + 2] <= 0) continue;
        const dzStep = state[i * 4 + 1] - before[i * 4 + 1];
        if ((prevDz[i] > 10 && dzStep < -10) || (prevDz[i] < -10 && dzStep > 10)) reversals++;
        prevDz[i] = dzStep;
      }
    }
  }
  const enemy: number[] = [], friend: number[] = [];
  for (let i = 0; i < field.count; i++) {
    if (state[i * 4 + 2] <= 0 || actionOf(state[i * 4 + 3]) !== STRIKE) continue;
    let e = Infinity, f = Infinity;
    for (let j = 0; j < field.count; j++) {
      if (j === i || state[j * 4 + 2] <= 0) continue;
      const d = Math.hypot(state[j * 4] - state[i * 4], state[j * 4 + 1] - state[i * 4 + 1]);
      if (teamOf(field, j) !== teamOf(field, i)) e = Math.min(e, d); else f = Math.min(f, d);
    }
    enemy.push(e); friend.push(f);
  }
  const fifth = (a: number[]) => a.slice().sort((x, y) => x - y)[Math.floor(a.length * 0.05)];
  assert.ok(enemy.length > 20, `${enemy.length} fighting`);
  // An ogre and a man at arms are about a metre across together: the front
  // lines stand further apart than that, and nobody stands inside a friend.
  assert.ok(fifth(enemy) >= 1100, 'nearest enemy, 5th percentile: ' + fifth(enemy));
  assert.ok(fifth(friend) >= 600, 'nearest friend, 5th percentile: ' + fifth(friend));
  assert.ok(Math.min(...enemy) <= REACH, 'every striker has an enemy in reach');
  // Damped separation and STOP_DIST prevent 10 Hz forward/back juddering.
  assert.ok(reversals < 50, `unexpected judder reversals: ${reversals}`);
});

test('the fallen despawn cleanly at 3 seconds, well before the age counter runs out', () => {
  assert.ok(CORPSE_LINGER > 0 && CORPSE_FADE > 0);
  assert.equal(CORPSE_LINGER + CORPSE_FADE, 3);
  assert.ok((CORPSE_LINGER + CORPSE_FADE) * TICK_HZ <= 255);
});
