// The GPU battle's rules, in whole numbers only, as plain JavaScript. The
// compute passes in battle.mjs are a line-for-line copy of step(); a lockstep
// peer could run either and agree to the bit, because nothing here rounds:
// positions are millimetres, hit points are integers, square roots are found
// digit by digit, and every quantity two soldiers contribute to is a sum or
// a minimum taken in an order-free way.
//
// One tick, for every living soldier:
//  1. bin him into a 2 m cell;
//  2. look through his 3x3 cells: the nearest enemy (ties to the lower
//     number), and a push away from every friend closer than SEPARATION and
//     every enemy closer than ENEMY_SPACE, so bodies never run into each other;
//  3. strike that enemy if he is within REACH, else step towards him, no
//     further than reach, else (no enemy within sight) march on towards the
//     enemy's side; but a soldier with a friend close ahead of him (within
//     45 degrees of his side's way forward) holds his ground, so the ranks
//     behind a fight wait their turn instead of crushing into it;
//  4. take the damage everyone dealt him; at 0 hit points he falls, and
//     lies where he fell.
// Each soldier also carries what he is doing (marching, striking or fallen)
// and for how many ticks he has been doing it, so the army can draw his walk,
// his swing or his fall. The checksum is the wrapping sum of a hash of every
// soldier's position and hit points.

export const SPACING_X = 1100;          // mm between files
export const SPACING_Z = 1474;          // mm between ranks
export const GAP = 40000;               // mm between the two armies at the start
export const CELL = 2000;               // mm, the side of a bin
export const SPEED = 85;                // mm a tick (1.7 m/s at 20 ticks a second)
export const REACH = 2000;              // mm, centre to centre: arm and weapon reach
export const SEPARATION = 1000;         // mm, friends closer than this push apart
export const STOP_DIST = 1350;          // mm, hold ground behind a friend ahead before compressing
export const ENEMY_SPACE = 1400;        // mm, enemies closer than this push apart
export const PUSH_DIV = 3;              // damps separation push so stopped ranks settle without judder
export const PUSH_MAX = (SPEED / PUSH_DIV) | 0;
// Drawing only, never the battle: a fallen soldier lies CORPSE_LINGER seconds,
// then dissolves over CORPSE_FADE (3 s total) and is culled cleanly.
export const CORPSE_LINGER = 2.5;
export const CORPSE_FADE = 0.5;
export const HP = 100;
export const TICK_HZ = 20;
export const MARGIN = 60000;            // mm of field around the armies
// What a soldier is doing.
export const MARCH = 0, STRIKE = 1, FALLEN = 2;
const AGE_MAX = 255;

const REACH2 = REACH * REACH;
const SEPARATION2 = SEPARATION * SEPARATION;
const STOP2 = STOP_DIST * STOP_DIST;
const ENEMY_SPACE2 = ENEMY_SPACE * ENEMY_SPACE;

/** 32-bit PCG hash, as WGSL computes it on u32. */
export function hash32(x) {
  const state = (Math.imul(x >>> 0, 747796405) + 2891336453) >>> 0;
  const word = Math.imul(((state >>> ((state >>> 28) + 4)) ^ state) >>> 0, 277803737) >>> 0;
  return ((word >>> 22) ^ word) >>> 0;
}

/** floor(sqrt(n)) for 0 <= n < 2^26, digit by digit. */
export function isqrt(n) {
  let rest = n | 0, root = 0;
  for (let bit = 1 << 24; bit > 0; bit >>= 2) {
    if (rest >= root + bit) {
      rest = (rest - root - bit) | 0;
      root = (root >> 1) + bit;
    } else {
      root >>= 1;
    }
  }
  return root;
}

/** How a battle of `perSide` a side is laid out. */
export function battleField(perSide) {
  const columns = Math.max(1, Math.round(Math.sqrt(perSide * 4)));
  const rows = Math.ceil(perSide / columns);
  const half = GAP / 2 + rows * SPACING_Z;
  const width = columns * SPACING_X + 2 * MARGIN;
  const depth = 2 * half + 2 * MARGIN;
  const gridX = Math.ceil(width / CELL), gridZ = Math.ceil(depth / CELL);
  return { perSide, count: perSide * 2, columns, rows, gridX, gridZ, halfX: (gridX * CELL) / 2, halfZ: (gridZ * CELL) / 2 };
}

/** Soldier `id`'s team: the first half face south (-z), the rest north. */
export const teamOf = (field, id) => (id < field.perSide ? 0 : 1);

/** The opening state: [x, z, hp, w] per soldier, w packing the way he faces
 *  (dx, dz, each within +-SPEED), what he is doing and for how many ticks:
 *  see pack(). */
export function deploy(field) {
  const state = new Int32Array(field.count * 4);
  for (let id = 0; id < field.count; id++) {
    const team = teamOf(field, id), k = id - team * field.perSide;
    const column = k % field.columns, row = Math.floor(k / field.columns);
    const jitter = hash32(id) % 201 - 100;
    const x = ((2 * column - (field.columns - 1)) * SPACING_X) / 2 + jitter;
    const z = (GAP / 2 + row * SPACING_Z) * (team === 0 ? 1 : -1);
    state.set([x | 0, z, HP, pack(0, team === 0 ? -SPEED : SPEED, MARCH, 0)], id * 4);
  }
  return state;
}

/** Bits 0-7 dx and 8-15 dz (signed), 16-23 the ticks he has been at it (up
 *  to 255), 24-31 what he is doing. */
export const pack = (dx, dz, action, age) => ((dx & 0xff) | ((dz & 0xff) << 8) | ((age & 0xff) << 16) | (action << 24)) | 0;
export const unpack = (p) => [(p << 24) >> 24, (p << 16) >> 24];
export const actionOf = (p) => p >>> 24;
export const ageOf = (p) => (p >>> 16) & 0xff;
/** He goes on doing what he was doing, a tick longer, or starts afresh. */
const doing = (p, action) => (actionOf(p) === action ? Math.min(AGE_MAX, ageOf(p) + 1) : 0);

const cellOf = (field, x, z) => {
  const cx = Math.min(field.gridX - 1, Math.max(0, ((x + field.halfX) / CELL) | 0));
  const cz = Math.min(field.gridZ - 1, Math.max(0, ((z + field.halfZ) / CELL) | 0));
  return [cx, cz];
};

/** The damage one blow does: 8 to 23 (decisive melee kills in ~1 swing). */
export const blow = (id, tick) => 8 + (hash32((id ^ Math.imul(tick, 0x9e3779b1)) >>> 0) & 15);

/** One tick. Reads `state`, returns the next state and its checksum. */
export function step(field, state, tick) {
  const { count, gridX, gridZ, halfX, halfZ } = field;
  // 1. bins (any order: nothing below depends on the order inside a cell)
  const heads = new Int32Array(gridX * gridZ), next = new Int32Array(count);
  for (let id = 0; id < count; id++) {
    if (state[id * 4 + 2] <= 0) continue;
    const [cx, cz] = cellOf(field, state[id * 4], state[id * 4 + 1]);
    const cell = cz * gridX + cx;
    next[id] = heads[cell];
    heads[cell] = id + 1;
  }
  const out = new Int32Array(state);
  const damage = new Int32Array(count);
  // 2-3. look, then strike, close in or march
  for (let id = 0; id < count; id++) {
    const w = state[id * 4 + 3];
    if (state[id * 4 + 2] <= 0) {
      const [dx, dz] = unpack(w);
      out[id * 4 + 3] = pack(dx, dz, FALLEN, doing(w, FALLEN));
      continue;
    }
    const x = state[id * 4], z = state[id * 4 + 1], team = teamOf(field, id);
    const [cx, cz] = cellOf(field, x, z);
    let best = -1, bestD2 = 0x7fffffff, bestDx = 0, bestDz = 0, pushX = 0, pushZ = 0, blocked = false;
    for (let nz = Math.max(0, cz - 1); nz <= Math.min(gridZ - 1, cz + 1); nz++) {
      for (let nx = Math.max(0, cx - 1); nx <= Math.min(gridX - 1, cx + 1); nx++) {
        for (let j = heads[nz * gridX + nx]; j !== 0; j = next[j - 1]) {
          const other = j - 1;
          if (other === id) continue;
          const dx = (state[other * 4] - x) | 0, dz = (state[other * 4 + 1] - z) | 0;
          const d2 = (Math.imul(dx, dx) + Math.imul(dz, dz)) | 0;
          if (teamOf(field, other) !== team) {
            if (d2 < bestD2 || (d2 === bestD2 && other < best)) { best = other; bestD2 = d2; bestDx = dx; bestDz = dz; }
            if (d2 < ENEMY_SPACE2) {
              if (d2 === 0) {
                pushX = (pushX + (id < other ? -ENEMY_SPACE : ENEMY_SPACE)) | 0;
              } else {
                pushX = (pushX - ((Math.imul(dx, ENEMY_SPACE2 - d2) / ENEMY_SPACE2) | 0)) | 0;
                pushZ = (pushZ - ((Math.imul(dz, ENEMY_SPACE2 - d2) / ENEMY_SPACE2) | 0)) | 0;
              }
            }
          } else {
            if (d2 < SEPARATION2) {
              if (d2 === 0) {
                pushX = (pushX + (id < other ? -SEPARATION : SEPARATION)) | 0;
              } else {
                pushX = (pushX - ((Math.imul(dx, SEPARATION2 - d2) / SEPARATION2) | 0)) | 0;
                pushZ = (pushZ - ((Math.imul(dz, SEPARATION2 - d2) / SEPARATION2) | 0)) | 0;
              }
            }
            if (d2 < STOP2) {
              // How far ahead of him the friend stands, along his side's way forward.
              const ahead = team === 0 ? -dz : dz;
              if (ahead > 0 && ahead > Math.abs(dx)) blocked = true;
            }
          }
        }
      }
    }
    let moveX = 0, moveZ = 0, faceX = 0, faceZ = team === 0 ? -SPEED : SPEED, action = MARCH;
    if (best >= 0) {
      const dist = Math.max(1, isqrt(bestD2));
      faceX = (Math.imul(bestDx, SPEED) / dist) | 0;
      faceZ = (Math.imul(bestDz, SPEED) / dist) | 0;
      if (bestD2 <= REACH2) { damage[best] += blow(id, tick); action = STRIKE; }
      else if (!blocked) {
        // Close in, but stop at reach (a millimetre inside it at least, so
        // he is never left a hair out of reach and standing still).
        const stride = Math.min(SPEED, dist - REACH + 1);
        moveX = (Math.imul(bestDx, stride) / dist) | 0;
        moveZ = (Math.imul(bestDz, stride) / dist) | 0;
      }
    } else if (!blocked) {
      moveZ = faceZ;
    }
    const clampPush = (v) => Math.max(-PUSH_MAX, Math.min(PUSH_MAX, (v / PUSH_DIV) | 0));
    out[id * 4] = Math.max(-halfX, Math.min(halfX - 1, x + moveX + clampPush(pushX)));
    out[id * 4 + 1] = Math.max(-halfZ, Math.min(halfZ - 1, z + moveZ + clampPush(pushZ)));
    out[id * 4 + 3] = pack(faceX, faceZ, action, doing(w, action));
  }
  // 4. wounds, and the checksum
  let sum = 0;
  const alive = [0, 0];
  for (let id = 0; id < count; id++) {
    const hp = out[id * 4 + 2];
    if (hp > 0) {
      out[id * 4 + 2] = hp - damage[id];
      if (out[id * 4 + 2] <= 0) {
        const [dx, dz] = unpack(out[id * 4 + 3]);
        out[id * 4 + 3] = pack(dx, dz, FALLEN, 0);
      }
    }
    if (out[id * 4 + 2] > 0) alive[teamOf(field, id)]++;
    sum = (sum + stateHash(id, out[id * 4], out[id * 4 + 1], out[id * 4 + 2])) >>> 0;
  }
  return { state: out, sum, alive };
}

export const stateHash = (id, x, z, hp) =>
  hash32((hash32((hash32((hash32(id) ^ x) >>> 0) ^ z) >>> 0) ^ hp) >>> 0);
