// The GPU battle: battleRules.mjs's step() as compute passes. Read that file
// first: this one only translates it. Whole numbers throughout (WGSL integer
// arithmetic wraps the same on every GPU), so a tick here and a tick of the
// JavaScript twin give the same state, bit for bit.
import { THREE } from '../vendor/crossing-cf7c979f.mjs';
import {
  CELL, CORPSE_FADE, CORPSE_LINGER, ENEMY_SPACE, FALLEN, MARCH, PUSH_DIV, PUSH_MAX, REACH, SEPARATION, SPEED,
  STOP_DIST, STRIKE, TICK_HZ, battleField, deploy,
} from './battleRules.mjs';

const {
  Fn, If, Loop, uniform, storage, instanceIndex, atomicAdd, atomicStore, atomicLoad, atomicExchange,
  uint, int, ivec4, bitcast, max, min, abs, bool, clamp, select, float, vec2, vec4, mix, hash, length,
} = THREE.TSL;

const REACH2 = REACH * REACH, SEPARATION2 = SEPARATION * SEPARATION, STOP2 = STOP_DIST * STOP_DIST, ENEMY_SPACE2 = ENEMY_SPACE * ENEMY_SPACE;

/** battleRules.mjs hash32(), on u32. */
export const hash32 = Fn(([value]) => {
  const state = uint(value).mul(uint(747796405)).add(uint(2891336453)).toVar();
  const word = state.shiftRight(state.shiftRight(uint(28)).add(uint(4))).bitXor(state).mul(uint(277803737)).toVar();
  return word.shiftRight(uint(22)).bitXor(word);
});
const bits = (i) => bitcast(i, 'uint');
// battleRules.mjs pack(): bits 0-7 dx, 8-15 dz (signed), 16-23 the ticks he
// has been at it, 24-31 what he is doing.
const pack = (dx, dz, action, age) => bitcast(
  bits(dx).bitAnd(uint(0xff)).bitOr(bits(dz).bitAnd(uint(0xff)).shiftLeft(uint(8)))
    .bitOr(uint(age).shiftLeft(uint(16))).bitOr(uint(action).shiftLeft(uint(24))), 'int');
const faceOf = (w) => [w.shiftLeft(int(24)).shiftRight(int(24)), w.shiftLeft(int(16)).shiftRight(int(24))];
const actionOf = (w) => bits(w).shiftRight(uint(24));
const ageOf = (w) => bits(w).shiftRight(uint(16)).bitAnd(uint(0xff));
const doing = (w, action) => select(actionOf(w).equal(uint(action)), ageOf(w).add(uint(1)).min(uint(255)), uint(0));
const isqrt = Fn(([n]) => {
  const rest = int(n).toVar(), root = int(0).toVar();
  for (let bit = 1 << 24; bit > 0; bit >>= 2) {
    If(rest.greaterThanEqual(root.add(int(bit))), () => {
      rest.subAssign(root.add(int(bit)));
      root.assign(root.shiftRight(int(1)).add(int(bit)));
    }).Else(() => {
      root.assign(root.shiftRight(int(1)));
    });
  }
  return root;
});

/**
 * @param renderer a started WebGPURenderer
 * @param perSide soldiers a side
 */
export function createBattle(renderer, perSide) {
  const field = battleField(perSide);
  const { count, gridX, gridZ, halfX, halfZ } = field;
  const cells = gridX * gridZ;
  const opening = deploy(field);
  // Both ping-pong states in one buffer, halves [0, count) and [count, 2count):
  // one binding instead of two, so the army's sort pass stays within the
  // eight storage buffers every WebGPU device allows a stage.
  const both = new Int32Array(count * 8);
  both.set(opening);
  both.set(opening, count * 4);
  const buffer = new THREE.StorageInstancedBufferAttribute(both, 4);
  const stateNode = storage(buffer, 'ivec4', count * 2);
  const half = (k) => ({ element: (id) => stateNode.element(uint(id).add(uint(k * count))) });
  const states = [half(0), half(1)];
  const heads = storage(new THREE.StorageBufferAttribute(new Uint32Array(cells), 1), 'uint', cells).toAtomic();
  const next = storage(new THREE.StorageBufferAttribute(new Uint32Array(count), 1), 'uint', count);
  const damage = storage(new THREE.StorageBufferAttribute(new Uint32Array(count), 1), 'uint', count).toAtomic();
  const tallyBuffer = new THREE.StorageBufferAttribute(new Uint32Array(3), 1);
  const tally = storage(tallyBuffer, 'uint', 3).toAtomic();
  const tick = uniform(0, 'uint');

  const teamOf = (id) => select(uint(id).lessThan(uint(perSide)), int(0), int(1));
  const cellOf = (x, z) => {
    const cx = clamp(x.add(int(halfX)).div(int(CELL)), int(0), int(gridX - 1));
    const cz = clamp(z.add(int(halfZ)).div(int(CELL)), int(0), int(gridZ - 1));
    return [cx, cz];
  };

  const clearHeads = Fn(() => {
    If(instanceIndex.lessThan(uint(cells)), () => { atomicStore(heads.element(instanceIndex), uint(0)); });
  })().compute(cells);
  const clearTally = Fn(() => {
    for (let k = 0; k < 3; k++) atomicStore(tally.element(k), uint(0));
  })().compute(1);

  const bin = (cur) => Fn(() => {
    const id = instanceIndex;
    If(id.lessThan(uint(count)), () => {
      const me = cur.element(id).toVar();
      If(me.z.greaterThan(int(0)), () => {
        const [cx, cz] = cellOf(me.x, me.y);
        const cell = uint(cz.mul(int(gridX)).add(cx));
        next.element(id).assign(atomicExchange(heads.element(cell), id.add(uint(1))));
      });
    });
  })().compute(count);

  const think = (cur, nxt) => Fn(() => {
    const id = instanceIndex;
    If(id.lessThan(uint(count)), () => {
      const me = cur.element(id).toVar();
      If(me.z.greaterThan(int(0)), () => {
        const x = me.x, z = me.y, team = teamOf(id).toVar();
        const [cx, cz] = cellOf(x, z);
        const best = int(-1).toVar(), bestD2 = int(0x7fffffff).toVar(), bestDx = int(0).toVar(), bestDz = int(0).toVar();
        const pushX = int(0).toVar(), pushZ = int(0).toVar(), blocked = bool(false).toVar();
        for (let oz = -1; oz <= 1; oz++) {
          for (let ox = -1; ox <= 1; ox++) {
            const nx = cx.add(int(ox)), nz = cz.add(int(oz));
            If(nx.greaterThanEqual(int(0)).and(nx.lessThan(int(gridX))).and(nz.greaterThanEqual(int(0))).and(nz.lessThan(int(gridZ))), () => {
              const j = atomicLoad(heads.element(uint(nz.mul(int(gridX)).add(nx)))).toVar();
              Loop(j.notEqual(uint(0)), () => {
                const other = j.sub(uint(1)).toVar();
                If(other.notEqual(id), () => {
                  const them = cur.element(other);
                  const dx = them.x.sub(x).toVar(), dz = them.y.sub(z).toVar();
                  const d2 = dx.mul(dx).add(dz.mul(dz)).toVar();
                  If(teamOf(other).notEqual(team), () => {
                    If(d2.lessThan(bestD2).or(d2.equal(bestD2).and(int(other).lessThan(best))), () => {
                      best.assign(int(other)); bestD2.assign(d2); bestDx.assign(dx); bestDz.assign(dz);
                    });
                    If(d2.lessThan(int(ENEMY_SPACE2)), () => {
                      If(d2.equal(int(0)), () => {
                        pushX.addAssign(select(id.lessThan(other), int(-ENEMY_SPACE), int(ENEMY_SPACE)));
                      }).Else(() => {
                        pushX.subAssign(dx.mul(int(ENEMY_SPACE2).sub(d2)).div(int(ENEMY_SPACE2)));
                        pushZ.subAssign(dz.mul(int(ENEMY_SPACE2).sub(d2)).div(int(ENEMY_SPACE2)));
                      });
                    });
                  }).Else(() => {
                    If(d2.lessThan(int(SEPARATION2)), () => {
                      If(d2.equal(int(0)), () => {
                        pushX.addAssign(select(id.lessThan(other), int(-SEPARATION), int(SEPARATION)));
                      }).Else(() => {
                        pushX.subAssign(dx.mul(int(SEPARATION2).sub(d2)).div(int(SEPARATION2)));
                        pushZ.subAssign(dz.mul(int(SEPARATION2).sub(d2)).div(int(SEPARATION2)));
                      });
                    });
                    If(d2.lessThan(int(STOP2)), () => {
                      // A friend close ahead, along his side's way forward: he holds his ground.
                      const ahead = select(team.equal(int(0)), dz.negate(), dz);
                      If(ahead.greaterThan(int(0)).and(ahead.greaterThan(abs(dx))), () => { blocked.assign(true); });
                    });
                  });
                });
                j.assign(next.element(other));
              });
            });
          }
        }
        const moveX = int(0).toVar(), moveZ = int(0).toVar(), action = uint(MARCH).toVar();
        const faceX = int(0).toVar(), faceZ = select(team.equal(int(0)), int(-SPEED), int(SPEED)).toVar();
        If(best.greaterThanEqual(int(0)), () => {
          const dist = max(int(1), isqrt(bestD2)).toVar();
          faceX.assign(bestDx.mul(int(SPEED)).div(dist));
          faceZ.assign(bestDz.mul(int(SPEED)).div(dist));
          If(bestD2.lessThanEqual(int(REACH2)), () => {
            const blow = uint(8).add(hash32(id.bitXor(tick.mul(uint(0x9e3779b1)))).bitAnd(uint(15)));
            atomicAdd(damage.element(uint(best)), blow);
            action.assign(uint(STRIKE));
          }).ElseIf(blocked.not(), () => {
            // Close in, but stop at reach (battleRules step).
            const stride = min(int(SPEED), dist.sub(int(REACH)).add(int(1)));
            moveX.assign(bestDx.mul(stride).div(dist));
            moveZ.assign(bestDz.mul(stride).div(dist));
          });
        }).ElseIf(blocked.not(), () => {
          moveZ.assign(faceZ);
        });
        const nx = clamp(x.add(moveX).add(clamp(pushX.div(int(PUSH_DIV)), int(-PUSH_MAX), int(PUSH_MAX))), int(-halfX), int(halfX - 1));
        const nz = clamp(z.add(moveZ).add(clamp(pushZ.div(int(PUSH_DIV)), int(-PUSH_MAX), int(PUSH_MAX))), int(-halfZ), int(halfZ - 1));
        nxt.element(id).assign(ivec4(nx, nz, me.z, pack(faceX, faceZ, action, doing(me.w, action))));
      }).Else(() => {
        const [dx, dz] = faceOf(me.w);
        nxt.element(id).assign(ivec4(me.x, me.y, me.z, pack(dx, dz, uint(FALLEN), doing(me.w, FALLEN))));
      });
    });
  })().compute(count);

  const resolve = (nxt) => Fn(() => {
    const id = instanceIndex;
    If(id.lessThan(uint(count)), () => {
      const me = nxt.element(id).toVar();
      const hp = me.z.toVar(), w = me.w.toVar();
      If(hp.greaterThan(int(0)), () => {
        hp.subAssign(int(atomicLoad(damage.element(id))));
        If(hp.lessThanEqual(int(0)), () => {
          const [dx, dz] = faceOf(w);
          w.assign(pack(dx, dz, uint(FALLEN), uint(0)));
        });
      });
      atomicStore(damage.element(id), uint(0));
      nxt.element(id).assign(ivec4(me.x, me.y, hp, w));
      If(hp.greaterThan(int(0)), () => { atomicAdd(tally.element(uint(teamOf(id).add(int(1)))), uint(1)); });
      const h = hash32(hash32(hash32(hash32(id).bitXor(bits(me.x))).bitXor(bits(me.y))).bitXor(bits(hp)));
      atomicAdd(tally.element(0), h);
    });
  })().compute(count);

  // Ping-pong: a tick reads one state buffer and writes the other.
  const ticks = [0, 1].map((k) => [clearHeads, clearTally, bin(states[k]), think(states[k], states[1 - k]), resolve(states[1 - k])]);
  let done = 0, owed = 0;
  // What the renderer reads: the two latest states and how far the clock
  // has gone from the older to the newer.
  const read = storage(buffer, 'ivec4', count * 2).toReadOnly();
  const newer = uniform(0, 'uint'), between = uniform(0);
  const latest = (id) => read.element(uint(id).add(newer.mul(uint(count))));
  const view = {
    /** vec4(x, z in metres, how much of him is drawn (1, until a fallen
     *  soldier has lain CORPSE_LINGER seconds; then down to 0 over
     *  CORPSE_FADE, and at 0 he is not drawn at all), walk seed in [0, 1)). */
    soldier: (id) => {
      const now = latest(id);
      const before = read.element(uint(id).add(uint(1).sub(newer).mul(uint(count))));
      const at = mix(vec2(before.x, before.y), vec2(now.x, now.y), between).mul(0.001);
      const lain = float(ageOf(now.w)).add(between).div(TICK_HZ);
      const shown = select(actionOf(now.w).equal(uint(FALLEN)),
        clamp(float(CORPSE_LINGER + CORPSE_FADE).sub(lain).div(CORPSE_FADE), 0, 1), float(1));
      return vec4(at.x, at.y, shown, hash(id.add(uint(7919))));
    },
    /** vec2(what he is doing: MARCH, STRIKE or FALLEN, seconds he has been
     *  at it, up to 255 ticks' worth). */
    doing: (id) => {
      const w = latest(id).w;
      return vec2(float(actionOf(w)), float(ageOf(w)).add(between).div(TICK_HZ));
    },
    /** vec2(cos, sin) of the turn from the model's own facing (-z) to his. */
    facing: (id) => {
      const [x, z] = faceOf(latest(id).w);
      const dx = float(x), dz = float(z);
      const n = max(length(vec2(dx, dz)), 1e-3);
      return vec2(dz.negate().div(n), dx.negate().div(n));
    },
    /** 0 for the army facing south at the start, 1 for the other. */
    team: (id) => select(uint(id).lessThan(uint(perSide)), float(0), float(1)),
  };
  return {
    field, tickNode: tick, view,
    /** Run the ticks the clock owes (at most two a frame) and set how far
     *  the drawing is between the last two. */
    advance(seconds) {
      owed = Math.min(owed + seconds * TICK_HZ, 2);
      while (owed >= 1) { this.step(); owed -= 1; }
      newer.value = done % 2;
      between.value = done === 0 ? 1 : owed;
    },
    /** Which buffer holds the latest state (the other holds the one before). */
    get current() { return done % 2; },
    get ticks() { return done; },
    step() {
      tick.value = done;
      renderer.compute(ticks[done % 2]);
      done++;
    },
    /** [checksum, team 0 alive, team 1 alive] after the last tick. */
    async tally() { return new Uint32Array(await renderer.getArrayBufferAsync(tallyBuffer)); },
    async state() { return new Int32Array(await renderer.getArrayBufferAsync(buffer, null, (done % 2) * count * 16, count * 16)); },
  };
}
