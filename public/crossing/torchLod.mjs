// Visible emitters in percentage mode. The separate diffuse field keeps all
// ranked sources at full resolution, so zooming never moves the light on armour.
import { THREE } from '../vendor/crossing-cf7c979f.mjs';
import { FORMATION_CAPACITY } from './musterFormation.mjs';

const {
  Fn, If, abs, atomicAdd, atomicLoad, atomicStore, attributeArray, dot, float, hash,
  instanceIndex, length, max, select, smoothstep, storage, uint, uniform, uniformArray, vec2, vec3, vec4,
} = THREE.TSL;

const HALF_SPAN = 576; // 552 m basin plus scatter and a dark border
const SIDE = 288;
const FINE = SIDE * SIDE;
const CELLS = FINE + FINE / 4;
const UNITS = 2048; // Even 1M peak pulses in one cell fit in u32.

// Detailed sockets are allocated in a 12 m square snapped to a 3 m grid.
// Fade completely before either the square or the 45 m height gate changes.
export function detailShare(anchor, eye) {
  const delta = abs(anchor.sub(eye.xz));
  const horizontal = smoothstep(6, 10.5, max(delta.x, delta.y)).oneMinus();
  const vertical = smoothstep(26, 39, eye.y.sub(2).abs()).oneMinus();
  return horizontal.mul(vertical);
}

export function createTorchLod(view, clock) {
  // Each bearer can contribute one individual and at most one share in
  // each of two fixed grids. Never compact on the CPU or read back a count.
  const size = FORMATION_CAPACITY + CELLS;
  const list = attributeArray(size, 'vec4');
  const sums = attributeArray(CELLS * 3, 'uint').toAtomic();
  const count = attributeArray(1, 'uint').toAtomic();
  const args = new THREE.IndirectStorageBufferAttribute(new Uint32Array([3, 0, 0, 0]), 1);
  const draw = storage(args, 'uint', args.count);
  const eye = uniform(new THREE.Vector3());
  const focal = uniform(1);
  const dimensions = new THREE.Vector2();
  const projection = new THREE.Matrix4();
  const frustum = new THREE.Frustum();
  const planes = uniformArray(Array.from({ length: 6 }, () => new THREE.Vector4()));
  const reset = Fn(() => {
    atomicStore(count.element(0), uint(0));
  })().compute(1).setName('Muster flames / Reset');

  function append(xz, energy, id) {
    // Cull after merging so a pan never changes membership. Allow for
    // off-centre sockets and the largest 3x flame billboard at the edge.
    const centre = vec4(xz.x, 2.25, xz.y, 1).toVar();
    let inside = dot(planes.element(0), centre).greaterThan(-7);
    for (let i = 1; i < 6; i++) inside = inside.and(dot(planes.element(i), centre).greaterThan(-7));
    If(inside, () => {
      const slot = atomicAdd(count.element(0), uint(1)).toVar();
      list.element(slot).assign(vec4(xz, float(energy).div(UNITS), id));
    });
  }

  function accumulate(p, side, start, weight) {
    If(weight.greaterThan(uint(0)), () => {
      const coord = p.mul(side).toVar();
      const idx = uint(coord.y).mul(uint(side)).add(uint(coord.x)).add(uint(start)).mul(uint(3)).toVar();
      const moment = coord.fract().mul(float(weight)).round().toVar();
      atomicAdd(sums.element(idx), weight);
      atomicAdd(sums.element(idx.add(uint(1))), uint(moment.x));
      atomicAdd(sums.element(idx.add(uint(2))), uint(moment.y));
    });
  }

  const split = Fn(() => {
    If(instanceIndex.lessThan(uint(view.torchLimit)), () => {
      const id = view.torchRanks.idNode(instanceIndex).toVar();
      const anchor = view.anchorOf(id).toVar();
      const rest = view.place(id).sub(vec2(0, view.travel)).toVar();
      const distance = length(vec3(rest.x, 2.25, rest.y).sub(eye)).max(0.01).toVar();
      const pixels = focal.div(distance).toVar(); // projected size of one metre
      const pulse = clock.mul(9.1).add(hash(id.add(uint(503))).mul(6.283)).sin().mul(0.2).add(0.86);
      const energy = uint(pulse.mul(detailShare(anchor, eye).oneMinus()).mul(UNITS).round()).toVar();

      // Split by projected spacing, with individual sockets guaranteed near
      // the lens even on a tiny render target. Subtract each share once.
      const single = max(smoothstep(0.8, 1.8, pixels), smoothstep(80, 115, distance).oneMinus());
      const own = uint(float(energy).mul(single).round()).toVar();
      If(own.greaterThan(uint(0)), () => {
        append(rest, own, float(id));
      });
      const left = energy.sub(own).toVar();
      If(left.greaterThan(uint(0)), () => {
        const p = rest.add(HALF_SPAN).div(HALF_SPAN * 2).clamp(0, 0.999999).toVar();
        const fine = uint(float(left).mul(smoothstep(0.28, 0.65, pixels)).round()).toVar();
        accumulate(p, SIDE, 0, fine);
        accumulate(p, SIDE / 2, FINE, left.sub(fine));
      });
    });
  })().compute(1).setName('Muster flames / Split');

  const resolve = Fn(() => {
    If(instanceIndex.lessThan(uint(CELLS)), () => {
      const base = instanceIndex.mul(uint(3)).toVar();
      const energy = atomicLoad(sums.element(base)).toVar();
      If(energy.greaterThan(uint(0)), () => {
        const coarse = instanceIndex.greaterThanEqual(uint(FINE));
        const side = select(coarse, uint(SIDE / 2), uint(SIDE)).toVar();
        const cell = select(coarse, instanceIndex.sub(uint(FINE)), instanceIndex).toVar();
        const centre = vec2(cell.mod(side), cell.div(side));
        const moment = vec2(atomicLoad(sums.element(base.add(uint(1)))), atomicLoad(sums.element(base.add(uint(2)))));
        const rest = centre.add(moment.div(float(energy))).mul(float(HALF_SPAN * 2).div(float(side))).sub(HALF_SPAN);
        append(rest, energy, float(-1));
        for (let i = 0; i < 3; i++) atomicStore(sums.element(base.add(uint(i))), uint(0));
      });
    });
  })().compute(CELLS).setName('Muster flames / Resolve');
  const finish = Fn(() => {
    draw.element(1).assign(atomicLoad(count.element(0)));
  })().compute(1).setName('Muster flames / Draw count');

  const passes = [reset, split, resolve, finish];
  return {
    args, eye, sprites: storage(list.value, 'vec4', size).toReadOnly(),
    compute(renderer, camera, travel = 0) {
      if (view.torchLimit.value <= 0) return;
      eye.value.copy(camera.position);
      eye.value.z -= travel;
      camera.updateMatrixWorld();
      projection.multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse);
      frustum.setFromProjectionMatrix(projection, camera.coordinateSystem);
      frustum.planes.forEach(({normal, constant}, i) => {
        planes.array[i].set(normal.x, normal.y, normal.z, constant + travel * normal.z);
      });
      renderer.getDrawingBufferSize(dimensions);
      focal.value = Math.max(1, dimensions.y * camera.projectionMatrix.elements[5] * 0.5);
      split.count = view.torchLimit.value;
      renderer.compute(passes);
    },
    dispose() {
      for (const pass of passes) pass.dispose();
      for (const buffer of [list.value, sums.value, count.value, args]) buffer.dispose();
    },
  };
}
