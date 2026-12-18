// A forest with nothing stored per tree, for the streamed continent. A tree is
// a number: the shaders turn it into its place, species, height, turn and tone,
// so nothing per tree is kept or uploaded. This is the tree field of the
// /tree-field-lab (songs-of-stone public/tree-field/treeField.mjs) with the
// same formulas and passes; the host feeds it the ground, the forest cover, the
// species and the models.
//
// Each frame, on the GPU:
//   1. reset   clears the counters.
//   2. blocks  tests each 16 x 16 block of trees against the view. A block in
//              view picks how far to merge its trees, and files its work.
//   3. trees   runs only the filed blocks (an indirect dispatch), works out
//              each tree, culls it and files its number by species and detail.
//   4. finish  writes the counts into the indirect draws.
// "Every tree" replaces 2 and 3 with one pass over the whole window. Both must
// file exactly the same trees; `check()` compares them.
//
// Cells are whole numbers, and every position is relative to the camera's own
// cell, so a tree 300 km from Isengard is as steady as one beside it.

import { THREE } from '../vendor/crossing-cf7c979f.mjs';

const {
  Fn, If, Loop, uniform, uniformArray, storage, instancedArray, instanceIndex, workgroupId, localId,
  atomicAdd, atomicStore, atomicLoad, uint, float, vec2, vec3, vec4, uvec2, ivec2, hash,
  select, mix, max, min, ceil, clamp, log2, sqrt, cos, sin, dot, distance, smoothstep,
} = THREE.TSL;

/** Levels of detail a ladder has, finest first. The last one also merges. */
export const LEVELS = 5;
/** Trees along a block's side. */
export const BLOCK = 16;
/** Cells are counted from this far west and north of the world's middle, so
 *  they stay positive. 65,536 cells a side fit a tree's number in 32 bits. */
export const ORIGIN = 32768;
/** How far a tree strays from the middle of its cell, as a share of the cell. */
const STRAY = 0.96;
const LUMP_X = 73856093;
const LUMP_Z = 19349663;

/** three.js's TSL `hash`, on the CPU. */
export const hashCpu = (seed) => {
  const e = (Math.imul(seed >>> 0, 747796405) + 2891336453) >>> 0;
  const t = Math.imul(((e >>> ((e >>> 28) + 4)) ^ e) >>> 0, 277803737) >>> 0;
  return (((t >>> 22) ^ t) >>> 0) / 2 ** 32;
};

/**
 * @param {object} o
 * @param {THREE.WebGPURenderer} o.renderer
 * @param {number} o.spacing      metres between neighbouring trees
 * @param {number} o.tree         typical height, which sets how far a block's trees merge
 * @param {number} o.tallest      the tallest a tree grows
 * @param {number} o.ladders      how many species ladders there are
 * @param {number[]} o.room       room for each level's tree numbers per ladder, in units of 1024
 * @param {number} o.reach        the farthest the field ever reaches, which sizes its window
 * @param {number[]} [o.levelPx]  projected height in pixels at which each finer level takes over
 * @param {number[]} [o.open]     stand density below which there are no trees, and above which the stand is full
 * @param {(p: any) => {height: any, cover: any}} o.site
 *        ground height and the chance a tree grows, at a point relative to the camera's cell
 * @param {(t: object) => {ladder: any, tall: any}} o.kind
 *        which ladder a tree belongs to and how tall it is, from its hashes and site
 * @param {(ladder: number, level: number, tree: object) => {geometry: THREE.BufferGeometry, material: THREE.Material}[]} o.build
 *        the parts drawn for one ladder and level; `tree` holds the tree's nodes
 * @param {any} [o.near]          a vec4 uniform the host also reads: near centre x, height above ground, z, reach
 * @param {(c: any, half: number) => any} [o.slope]
 *        how steeply the ground can climb around a block's middle; the `slope` uniform by default
 * @param {boolean} [o.payload]   file each visible tree's place, height, turn and `kind().carry` beside its
 *        number, so drawing reads them instead of working the tree out again at every vertex
 */
export function createForestField({
  renderer, spacing, tree: TREE, tallest: TALLEST, ladders, room: ROOM, reach,
  levelPx: LEVEL_PX = [300, 110, 34, 11], open: OPEN = [0.3, 0.38], site, kind, build, near: nearU = null, slope: slopeAt = null,
  payload = false,
}) {
  const SPACING = spacing;
  const LISTS = ladders * LEVELS;
  const COUNTERS = { inView: LISTS, work: LISTS + 1, blocks: LISTS + 2, count: LISTS + 3 };
  const WORK_ROOM = 128 * 1024;
  // A window of blocks around the camera's block, wide enough for the reach.
  const WIDE = 2 * Math.ceil(reach / (BLOCK * SPACING)) + 2;
  const BLOCKS = WIDE * WIDE;

  const u = {
    camCell: uniform(new THREE.Vector2(ORIGIN, ORIGIN), 'ivec2'),
    eye: uniform(new THREE.Vector3()),
    planes: uniformArray(Array.from({ length: 5 }, () => new THREE.Vector4()), 'vec4'),
    focal: uniform(900),
    minPx: uniform(2.6),
    // Single trees stand inside this: centre x, height above the ground, centre z, reach.
    near: nearU ?? uniform(new THREE.Vector4(0, 0, 0, 0)),
    far: uniform(reach),
    // The steepest the ground climbs, so a block's few samples bound all of it.
    slope: uniform(1),
    // The ground under the camera. Blocks merge by their distance from the eye
    // over this level, so a merged tree's drawing need not look the ground up.
    below: uniform(0),
  };

  // ------------------------------------------------------------ the formulas

  const camBlock = () => uvec2(u.camCell).div(uint(BLOCK));
  const blockAt = (i) => camBlock().sub(uint(WIDE / 2)).add(uvec2(i.mod(uint(WIDE)), i.div(uint(WIDE))));
  const numberOf = (cell) => cell.y.shiftLeft(uint(16)).bitOr(cell.x);
  const cellOf = (id) => uvec2(id.bitAnd(uint(0xffff)), id.shiftRight(uint(16)));
  const fromCamera = (cell) => vec2(ivec2(cell).sub(u.camCell)).mul(SPACING);

  /** Smooth noise on the whole-number grid of cells, `size` cells a side per lump. */
  const lumpy = (cell, size, seed) => {
    const g = cell.div(uint(size));
    const f = vec2(cell.mod(uint(size))).add(0.5).div(size);
    const e = f.mul(f).mul(f.mul(-2).add(3));
    const at = (dx, dz) => hash(g.x.add(uint(dx)).mul(uint(LUMP_X)).bitXor(g.y.add(uint(dz)).mul(uint(LUMP_Z))).add(uint(seed)));
    return mix(mix(at(0, 0), at(1, 0), e.x), mix(at(0, 1), at(1, 1), e.x), e.y);
  };

  /** Everything about one tree, from its number and cell. A merged tree stands
   *  for a square of `side` trees a side, and may stand anywhere in it. */
  const treeOf = (id, cell, side = null) => {
    const r0 = hash(id.mul(uint(4))).toVar();
    const r1 = hash(id.mul(uint(4)).add(uint(1))).toVar();
    const r2 = hash(id.mul(uint(4)).add(uint(2))).toVar();
    const r3 = hash(id.mul(uint(4)).add(uint(3))).toVar();
    const middle = side ? side.sub(1).mul(SPACING * 0.5) : float(0);
    const stray = vec2(r0, r1).sub(0.5).mul(SPACING * STRAY).mul(side ?? 1);
    const at = fromCamera(cell).add(middle).add(stray).toVar();
    const ground = site(at);
    // Stands thin out into clearings; trees at a clearing's edge are young.
    const growth = smoothstep(OPEN[0], OPEN[1], lumpy(cell, 64, 11).mul(0.65).add(lumpy(cell, 16, 23).mul(0.35))).toVar();
    const grows = hash(id.bitXor(uint(0x9e3779b9))).lessThan(ground.cover.mul(growth));
    const age = lumpy(cell, 32, 37).toVar();
    const tone = mix(r3.add(r0).mul(0.5), lumpy(cell, 24, 51), 0.55);
    const t = { id, cell, at, ground: ground.height, site: ground, grows, growth, age, tone, r: [r0, r1, r2, r3], turn: r2.mul(Math.PI * 2) };
    return Object.assign(t, kind(t));
  };

  /** How far a block merges: 2^level trees a side become one. */
  const levelOf = (block) => {
    const c = fromCamera(block.mul(uint(BLOCK)).add(uint(BLOCK / 2)));
    const d = distance(vec3(c.x, u.below.add(5), c.y), u.eye);
    return uint(clamp(ceil(log2(max(u.minPx.mul(d).div(u.focal.mul(TREE)), 1e-4))), 0, 4));
  };

  const inside = (centre, radius) => {
    let ok = null;
    for (let i = 0; i < 5; i++) {
      const plane = u.planes.element(i);
      const here = dot(plane.xyz, centre).add(plane.w).greaterThan(radius.negate());
      ok = ok ? ok.and(here) : here;
    }
    return ok;
  };

  // Single trees fade out between 86% and all of the near reach, each at its
  // own distance; field trees fade in the same way, so the two make one wood.
  const edgeOf = (id) => hash(id.bitXor(uint(0x5bd1e995))).mul(0.14).add(0.86);
  const nearDistance = (at) => distance(vec3(at.x, 0, at.y), u.near.xyz);

  // ----------------------------------------------------- what the GPU writes

  const counters = instancedArray(COUNTERS.count, 'uint').toAtomic();
  const bases = [];
  let size = 0;
  for (let s = 0; s < ladders; s++) for (const r of ROOM) { bases.push(size); size += r; }
  const rooms = Array.from({ length: ladders }, () => ROOM).flat();
  const ids = instancedArray(size * 1024, 'uint');
  // Per visible tree, this frame only: place and height, then what the host
  // carries (a colour) and the turn, with the merge side above it.
  const carried = payload ? [instancedArray(size * 1024, 'vec4'), instancedArray(size * 1024, 'vec4')] : null;
  const carriedRead = carried?.map((a) => storage(a.value, 'vec4', size * 1024).toReadOnly());
  const idsRead = storage(ids.value, 'uint', size * 1024).toReadOnly();
  const work = instancedArray(WORK_ROOM, 'uint');
  const lists = uniformArray(rooms.map((r, i) => new THREE.Vector4(bases[i], r, 0, 0)), 'vec4');
  const dispatch = new THREE.IndirectStorageBufferAttribute(new Uint32Array([256, 0, 1]), 1);
  const dispatchNode = storage(dispatch, 'uint', 3);

  /** Cull one tree and file its number. */
  const file = (id, cell, level) => {
    const side = float(uint(1).shiftLeft(level)).toVar();
    const tree = treeOf(id, cell, side);
    const half = tree.tall.mul(0.5).toVar();
    const centre = vec3(tree.at.x, tree.ground.add(half), tree.at.y).toVar();
    const near = nearDistance(tree.at).greaterThan(u.near.w.mul(edgeOf(id)));
    // The field thins out over the last quarter of its reach rather than stop at a line.
    const far = distance(centre, u.eye).lessThan(u.far.mul(hash(id.bitXor(uint(0x27d4eb2d))).mul(0.25).add(0.75)));
    If(tree.grows.and(near).and(far).and(inside(centre, half.mul(max(side, 1.15)))), () => {
      const px = tree.tall.mul(u.focal).div(distance(centre, u.eye)).toVar();
      const detail = select(px.greaterThan(LEVEL_PX[0]), uint(0), select(px.greaterThan(LEVEL_PX[1]), uint(1),
        select(px.greaterThan(LEVEL_PX[2]), uint(2), select(px.greaterThan(LEVEL_PX[3]), uint(3), uint(4)))));
      const list = uint(tree.ladder).mul(uint(LEVELS)).add(detail).toVar();
      const slot = atomicAdd(counters.element(list), uint(1)).toVar();
      const span = lists.element(list).toVar();
      If(slot.lessThan(uint(span.y).mul(uint(1024))), () => {
        const at = uint(span.x).mul(uint(1024)).add(slot).toVar();
        ids.element(at).assign(id);
        if (carried) {
          carried[0].element(at).assign(vec4(tree.at.x, tree.ground, tree.at.y, tree.tall));
          carried[1].element(at).assign(vec4(tree.carry ?? vec3(0), tree.turn.add(side.mul(8))));
        }
      });
      atomicAdd(counters.element(uint(COUNTERS.inView)), uint(1).shiftLeft(level.mul(uint(2))));
    });
  };

  const reset = Fn(() => {
    for (let i = 0; i < COUNTERS.count; i++) atomicStore(counters.element(uint(i)), uint(0));
  })().compute(1);

  // Half a block's side, and a cell more for trees that stray out of it.
  const HALF = (BLOCK / 2 + 0.5) * SPACING;
  const blocksPass = Fn(() => {
    const i = instanceIndex;
    If(i.lessThan(uint(BLOCKS)), () => {
      const block = blockAt(i).toVar();
      // The middle of the block's cells; trees stand around their cells' corners.
      const c = fromCamera(block.mul(uint(BLOCK))).add((BLOCK - 1) * 0.5 * SPACING).toVar();
      const level = levelOf(block).toVar();
      // The ground under the block, bounded from nine samples and how steeply
      // it can climb between them.
      const lo = float(1e9).toVar();
      const hi = float(-1e9).toVar();
      for (const dz of [-1, 0, 1]) for (const dx of [-1, 0, 1]) {
        const h = site(c.add(vec2(dx * HALF, dz * HALF))).height;
        lo.assign(min(lo, h));
        hi.assign(max(hi, h));
      }
      const pad = (slopeAt ? slopeAt(c, HALF) : u.slope).mul(HALF * Math.SQRT1_2);
      // The radius covers the block, the ground under it and the trees on it,
      // whose crowns spread 2^level times wider once merged.
      const low = lo.sub(pad);
      const top = hi.add(pad).add(TALLEST * 0.5);
      const centre = vec3(c.x, low.add(top).mul(0.5), c.y).toVar();
      const radius = sqrt(top.sub(low).mul(0.5).pow(2).add(2 * HALF * HALF))
        .add(max(float(uint(1).shiftLeft(level)), 1.15).mul(TALLEST * 0.5)).toVar();
      const beyondNear = nearDistance(c).add(HALF * Math.SQRT2).greaterThan(u.near.w.mul(0.86));
      const withinFar = distance(centre, u.eye).sub(radius).lessThan(u.far);
      If(beyondNear.and(withinFar).and(inside(centre, radius)), () => {
        atomicAdd(counters.element(uint(COUNTERS.blocks)), uint(1));
        If(level.equal(uint(0)), () => {
          const at = atomicAdd(counters.element(uint(COUNTERS.work)), uint(4)).toVar();
          If(at.add(uint(4)).lessThanEqual(uint(WORK_ROOM)), () => {
            for (let k = 0; k < 4; k++) work.element(at.add(uint(k))).assign(i.mul(uint(8)).add(uint(k)));
          });
        }).ElseIf(level.equal(uint(1)), () => {
          const at = atomicAdd(counters.element(uint(COUNTERS.work)), uint(1)).toVar();
          If(at.lessThan(uint(WORK_ROOM)), () => { work.element(at).assign(i.mul(uint(8)).add(uint(4))); });
        }).Else(() => {
          // Sixteen trees or fewer: not worth a second pass.
          const side = uint(BLOCK).shiftRight(level).toVar();
          Loop({ start: uint(0), end: side.mul(side), type: 'uint', condition: '<' }, ({ i: k }) => {
            const cell = block.mul(uint(BLOCK)).add(uvec2(k.mod(side), k.div(side)).shiftLeft(uvec2(level))).toVar();
            file(numberOf(cell).toVar(), cell, level);
          });
        });
      });
    });
  })().compute(BLOCKS, [64]);

  const aim = Fn(() => {
    const n = min(atomicLoad(counters.element(uint(COUNTERS.work))), uint(WORK_ROOM));
    dispatchNode.element(uint(0)).assign(uint(256));
    dispatchNode.element(uint(1)).assign(n.add(uint(255)).div(uint(256)));
    dispatchNode.element(uint(2)).assign(uint(1));
  })().compute(1);

  const treesPass = Fn(() => {
    const at = workgroupId.y.mul(uint(256)).add(workgroupId.x).toVar();
    If(at.lessThan(min(atomicLoad(counters.element(uint(COUNTERS.work))), uint(WORK_ROOM))), () => {
      const item = work.element(at).toVar();
      const part = item.mod(uint(8)).toVar();
      const corner = blockAt(item.div(uint(8))).mul(uint(BLOCK)).toVar();
      const level = select(part.equal(uint(4)), uint(1), uint(0)).toVar();
      const start = select(part.equal(uint(4)), uvec2(0, 0), uvec2(part.mod(uint(2)), part.div(uint(2))).mul(uint(8)));
      const cell = corner.add(start).add(localId.xy.shiftLeft(uvec2(level))).toVar();
      file(numberOf(cell).toVar(), cell, level);
    });
  })().computeKernel([8, 8, 1]);

  const CELLS = WIDE * BLOCK;
  let everyPass = null;
  const makeEvery = () => Fn(() => {
    const i = instanceIndex;
    If(i.lessThan(uint(CELLS * CELLS)), () => {
      const cell = camBlock().sub(uint(WIDE / 2)).mul(uint(BLOCK)).add(uvec2(i.mod(uint(CELLS)), i.div(uint(CELLS)))).toVar();
      const level = levelOf(cell.div(uint(BLOCK))).toVar();
      const rest = uint(1).shiftLeft(level).sub(uint(1));
      If(cell.x.bitAnd(rest).bitOr(cell.y.bitAnd(rest)).equal(uint(0)), () => { file(numberOf(cell).toVar(), cell, level); });
    });
  })().compute(CELLS * CELLS, [64]);

  // ------------------------------------------------------------ the pictures

  const args = new THREE.IndirectStorageBufferAttribute(new Uint32Array(LISTS * 5 * 4), 1);
  const argsNode = storage(args, 'uint', LISTS * 5 * 4);
  const root = new THREE.Group();
  root.name = 'ForestField';
  const drawn = [];
  const trianglesOf = new Array(LISTS).fill(0);
  let entry = 0;
  const parts = Array.from({ length: LISTS }, () => []);
  for (let s = 0; s < ladders; s++) for (let l = 0; l < LEVELS; l++) {
    const list = s * LEVELS + l;
    const slot = uint(bases[list] * 1024).add(instanceIndex).toVar();
    const id = idsRead.element(slot).toVar();
    let t, merged;
    if (carried) {
      const a = carriedRead[0].element(slot).toVar(), b = carriedRead[1].element(slot).toVar();
      const side = b.w.div(8).floor().toVar();
      merged = l === LEVELS - 1 ? side : float(1);
      t = { id, at: vec2(a.x, a.z), ground: a.y, tall: a.w, turn: b.w.sub(side.mul(8)), carry: b.xyz };
    } else {
      const cell = cellOf(id).toVar();
      // Only the furthest models merge: a merged block is too small for any finer one.
      merged = l === LEVELS - 1 ? float(uint(1).shiftLeft(levelOf(cell.div(uint(BLOCK))))).toVar() : float(1);
      t = treeOf(id, cell, l === LEVELS - 1 ? merged : null);
    }
    const ct = cos(t.turn).toVar();
    const st = sin(t.turn).toVar();
    /** A direction turned as the tree is. */
    const rotate = (v) => vec3(v.x.mul(ct).add(v.z.mul(st)), v.y, v.z.mul(ct).sub(v.x.mul(st)));
    Object.assign(t, {
      merged, rotate,
      /** A model `scale` metres to the tree's height, turned, widened when merged and stood on the ground. */
      place: (p, scale = 1) => rotate(p.mul(vec3(merged, 1, merged)).mul(t.tall.mul(scale))).add(vec3(t.at.x, t.ground, t.at.y)),
      eye: u.eye,
    });
    for (const { geometry: source, material } of build(s, l, t)) {
      // Every part of a level draws the same trees, each with its own counts.
      const geometry = new THREE.BufferGeometry();
      for (const [key, value] of Object.entries(source.attributes)) geometry.setAttribute(key, value);
      geometry.setIndex(source.index);
      geometry.boundingSphere = new THREE.Sphere(new THREE.Vector3(), Infinity);
      args.array[entry * 5] = source.index.count;
      geometry.setIndirect(args, entry * 20);
      parts[list].push(entry++);
      trianglesOf[list] += source.index.count / 3;
      const mesh = new THREE.Mesh(geometry, material);
      mesh.name = `ForestField_${s}_${l}`;
      mesh.frustumCulled = false;
      root.add(mesh);
      drawn.push(mesh);
    }
  }

  const finish = Fn(() => {
    for (let list = 0; list < LISTS; list++) {
      const n = min(atomicLoad(counters.element(uint(list))), uint(rooms[list] * 1024));
      for (const e of parts[list]) argsNode.element(uint(e * 5 + 1)).assign(n);
    }
  })().compute(1);

  // -------------------------------------------------------------- the camera

  const corner = new THREE.Vector3();
  const quaternion = new THREE.Quaternion();
  const position = new THREE.Vector3();
  /** Point the field at the camera. World x and z are doubles, so the cell and
   *  everything relative to it stay exact far from Isengard. */
  function aim3(camera, viewportHeight) {
    camera.updateMatrixWorld();
    camera.matrixWorld.decompose(position, quaternion, corner);
    const cx = Math.floor(position.x / SPACING) + ORIGIN;
    const cz = Math.floor(position.z / SPACING) + ORIGIN;
    u.camCell.value.set(cx, cz);
    const ox = (cx - ORIGIN) * SPACING, oz = (cz - ORIGIN) * SPACING;
    root.position.set(ox, 0, oz);
    root.updateMatrixWorld(true);
    u.eye.value.set(position.x - ox, position.y, position.z - oz);
    const fov = THREE.MathUtils.degToRad(camera.fov / (camera.zoom || 1));
    const t = Math.tan(fov / 2);
    u.focal.value = viewportHeight / (2 * t);
    // The four sides of the view, a little wide, and the plane behind the eye.
    const sides = [[1, 0, -t * camera.aspect * 1.04], [-1, 0, -t * camera.aspect * 1.04], [0, 1, -t * 1.04], [0, -1, -t * 1.04], [0, 0, -1]];
    sides.forEach((s, i) => {
      corner.set(...s).normalize().applyQuaternion(quaternion);
      u.planes.array[i].set(corner.x, corner.y, corner.z, -corner.dot(u.eye.value));
    });
    return { ox, oz };
  }

  // --------------------------------------------------------------- each frame

  const timing = { compute: [], cpu: [] };
  const push = (list, v, n = 60) => { if (v > 0) { list.push(v); if (list.length > n) list.shift(); } };
  const middle = (list) => list.length ? [...list].sort((a, b) => a - b)[list.length >> 1] : 0;
  const timer = new THREE.GPUTimer(renderer);
  let timingRun = 0, cull = 'blocks', counts = null;

  const steps = () => {
    const out = [() => renderer.compute(reset)];
    if (cull === 'every') out.push(() => renderer.compute(everyPass ??= makeEvery()));
    else out.push(() => renderer.compute(blocksPass), () => renderer.compute(aim), () => renderer.compute(treesPass, dispatch));
    out.push(() => renderer.compute(finish));
    return out;
  };
  /** Runs each step under its own timer and files the sum of the GPU's times
   *  for them, once the GPU reports them. One timer over every step would also
   *  count the GPU waiting between them. Drawing is left untimed: Apple GPUs
   *  overlap one frame's drawing with the next, so its timestamps overstate it. */
  function timed(list, work) {
    const run = timingRun;
    const parts = work.map((step) => { timer.begin(); step(); return timer.end(); });
    Promise.all(parts).then((times) => {
      if (run !== timingRun || times.some((t) => !t || !(t.delta > 0))) return;
      push(list, times.reduce((sum, t) => sum + t.delta, 0));
    }).catch(() => {});
  }

  async function readCounts() {
    const raw = new Uint32Array(await renderer.getArrayBufferAsync(counters.value));
    const filed = rooms.map((r, i) => Math.min(raw[i], r * 1024));
    return {
      drawn: filed.reduce((a, b) => a + b, 0),
      lists: Array.from(raw.slice(0, LISTS)),
      triangles: filed.reduce((a, n, i) => a + n * trianglesOf[i], 0),
      full: rooms.some((r, i) => raw[i] > r * 1024),
      inView: raw[COUNTERS.inView],
      blocks: raw[COUNTERS.blocks],
      work: raw[COUNTERS.work],
    };
  }

  let shown = false, checking = false, nearWorld = [0, 0, 0, 0], t0 = 0;
  return {
    /** Time each compute pass on the GPU (see `stats().computeMs`). */
    timing: false,
    root, uniforms: u, cellOf, fromCamera, SPACING, BLOCKS, CELLS, LISTS,
    /** Where single trees stand: around world (x, z), as seen from `alt`
     *  metres up, out to `reach`. */
    setNear(x, z, alt, reachM) { nearWorld = [x, z, alt, reachM]; },
    /** Point the field at this frame's camera, or hide it. Returns the camera
     *  cell's corner in world metres, which every field position is relative to. */
    aim(camera, viewportHeight, show = true) {
      shown = show;
      root.visible = show;
      if (!show) return null;
      t0 = performance.now();
      const origin = aim3(camera, viewportHeight);
      u.near.value.set(nearWorld[0] - origin.ox, nearWorld[2], nearWorld[1] - origin.oz, nearWorld[3]);
      return origin;
    },
    /** Run this frame's search, out to `far` metres, over ground at `below`
     *  metres under the camera. */
    run({ far = reach, slope = 1, below = 0 } = {}) {
      if (!shown || checking) return;
      u.far.value = Math.min(reach, far);
      u.slope.value = slope;
      u.below.value = below;
      // GPU timers cost a readback every frame, so they run only when asked for.
      if (this.timing) timed(timing.compute, steps());
      else for (const step of steps()) step();
      push(timing.cpu, performance.now() - t0);
    },
    /** Show or hide one level of every ladder, to see what each costs. */
    showLevel(level, on) { for (const m of drawn) if (m.name.endsWith('_' + level)) m.visible = on; },
    async counts() { counts = await readCounts(); return counts; },
    stats() {
      return { ...counts, computeMs: middle(timing.compute), cpuMs: middle(timing.cpu), samples: timing.compute.length,
        blocksInWindow: BLOCKS, cellsInWindow: CELLS * CELLS, cull };
    },
    clearTimes() { timingRun++; timing.compute.length = timing.cpu.length = 0; },
    /** Both searches must file the same trees, from the same camera. */
    async check() {
      if (!shown) return null;
      checking = true;
      const run = async (by) => {
        cull = by;
        for (const step of steps()) step();
        return readCounts();
      };
      const blocks = await run('blocks');
      const every = await run('every');
      cull = 'blocks';
      checking = false;
      return { same: blocks.lists.every((n, i) => n === every.lists[i]) && blocks.inView === every.inView, blocks, every };
    },
    dispose() {
      for (const mesh of drawn) { mesh.geometry.dispose(); mesh.material.dispose(); }
      root.removeFromParent();
      for (const node of [blocksPass, aim, treesPass, reset, finish, everyPass]) node?.dispose?.();
    },
  };
}
