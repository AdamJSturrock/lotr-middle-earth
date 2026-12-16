// The army translates as a single formation. Bake light in its rest coordinates
// so changing the clock, camera or sun never moves a pixel in this texture.
import { THREE } from '../vendor/crossing-cf7c979f.mjs';

const {
  Fn, If, atomicAdd, atomicStore, attributeArray, float, hash, instanceIndex, int,
  storage, texture, textureStore, uint, uniform, uvec2, vec2, vec4,
} = THREE.TSL;
const SIDE = 1024;
const SPAN = 1152; // metres, including a dark border outside the 552 m basin
const CELL = SPAN / SIDE;
const RADIUS = 6;

function bake(data, bearers) {
  data.fill(0);
  const reach = RADIUS / CELL;
  for (const { x, z } of bearers) {
    // Integer texel indices refer to centres, matching the bilinear GPU read.
    const cx = x / CELL + (SIDE - 1) * 0.5;
    const cz = z / CELL + (SIDE - 1) * 0.5;
    const x0 = Math.max(0, Math.ceil(cx - reach)), x1 = Math.min(SIDE - 1, Math.floor(cx + reach));
    const z0 = Math.max(0, Math.ceil(cz - reach)), z1 = Math.min(SIDE - 1, Math.floor(cz + reach));
    for (let row = z0; row <= z1; row++) {
      const dz = (row - cz) * CELL;
      for (let col = x0; col <= x1; col++) {
        const dx = (col - cx) * CELL;
        const d2 = dx * dx + dz * dz;
        if (d2 >= RADIUS * RADIUS) continue;
        // A broad source at head height, tapering smoothly to zero at the rim.
        const rim = 1 - d2 / (RADIUS * RADIUS);
        const value = 255 * rim * rim / (1 + 0.20 * d2);
        const i = row * SIDE + col;
        data[i] = Math.min(255, data[i] + Math.round(value));
      }
    }
  }
}

// At 1.5 m per cell the 6 m falloff reaches three nonzero taps either side.
// Filter a single scalar field, not a list of lights per visible soldier.
const GRID = 768;
const CELLS = GRID * GRID;
const STEP = SPAN / GRID;
const UNITS = 1024; // 1M coincident sources at peak flicker still fit in a u32.

function percentageField({ idNode, place, travel, clock, limit }) {
  const bins = attributeArray(CELLS, 'uint').toAtomic();
  const counts = storage(bins.value, 'uint', CELLS).toReadOnly();
  const rows = attributeArray(CELLS, 'float');
  const output = new THREE.StorageTexture(GRID, GRID);
  output.generateMipmaps = false;
  output.magFilter = output.minFilter = THREE.LinearFilter;

  const inject = Fn(() => {
    If(instanceIndex.lessThan(uint(limit)), () => {
      const id = idNode(instanceIndex).toVar();
      // The same packed anchor, jitter and march offset used by the army shader.
      const rest = place(id).sub(vec2(0, travel));
      const p = rest.div(STEP).add((GRID - 1) * 0.5).toVar();
      If(p.greaterThanEqual(vec2(0)).all().and(p.lessThan(vec2(GRID - 1)).all()), () => {
        const first = uint(p.y).mul(uint(GRID)).add(uint(p.x)).toVar();
        const f = p.fract().toVar();
        const phase = hash(id).mul(6.2831853);
        const energy = clock.mul(6).add(phase).sin().mul(0.22).add(1).mul(UNITS).toVar();
        const add = (offset, weight) => atomicAdd(bins.element(first.add(uint(offset))), uint(energy.mul(weight).round()));
        add(0, f.x.oneMinus().mul(f.y.oneMinus()));
        add(1, f.x.mul(f.y.oneMinus()));
        add(GRID, f.x.oneMinus().mul(f.y));
        add(GRID + 1, f.x.mul(f.y));
      });
    });
  })().compute(1).setName('Torch field / Bin');

  // Separable approximation of the classic radial falloff. The outer 24 m
  // border is dark, so clamping taps cannot repeat a source across an edge.
  function blur(buffer, coordinate, stride) {
    const read = offset => float(buffer.element(int(instanceIndex).add(offset.mul(stride))));
    const sum = float(buffer.element(instanceIndex)).toVar();
    for (let i = 1; i * STEP < RADIUS; i++) {
      const d2 = (i * STEP) ** 2;
      const weight = (1 - d2 / (RADIUS * RADIUS)) ** 2 / (1 + 0.20 * d2);
      const left = coordinate.min(i).negate();
      const right = int(GRID - 1).sub(coordinate).min(i);
      sum.addAssign(read(left).add(read(right)).mul(weight));
    }
    return sum;
  }

  const horizontal = Fn(() => {
    rows.element(instanceIndex).assign(blur(counts, int(instanceIndex.mod(uint(GRID))), 1));
  })().compute(CELLS).setName('Torch field / Horizontal');

  const vertical = Fn(() => {
    const row = instanceIndex.div(uint(GRID));
    const energy = blur(rows, int(row), GRID).div(UNITS).toVar();
    // Soft shoulder keeps individual torches legible while preserving variation
    // in the tightly packed centre of a fully lit formation.
    const fill = energy.div(energy.add(1.25)).sqrt().mul(0.9);
    textureStore(output, uvec2(instanceIndex.mod(uint(GRID)), row), vec4(fill));
    // All bin reads completed in the previous dispatch. Empty the whole field
    // even when fewer torches are active, without a fourth pass.
    atomicStore(bins.element(instanceIndex), uint(0));
  })().compute(CELLS).setName('Torch field / Vertical');

  const passes = [inject, horizontal, vertical];
  return {
    limit, output,
    compute(renderer) {
      inject.count = limit.value;
      renderer.compute(passes);
    },
    dispose() {
      for (const pass of passes) pass.dispose();
      bins.value.dispose();
      rows.value.dispose();
      output.dispose();
    },
  };
}

export function createMusterTorchField() {
  const data = new Uint8Array(SIDE * SIDE);
  const map = new THREE.DataTexture(data, SIDE, SIDE, THREE.RedFormat);
  map.minFilter = map.magFilter = THREE.LinearFilter;
  map.needsUpdate = true;
  const intensity = uniform(0);
  let baked, gpu;
  function setup(options) {
    if (gpu) throw new Error('Torch field already set up.');
    gpu = percentageField(options);
  }
  function compute(renderer) {
    if (intensity.value && gpu?.limit.value > 0) gpu.compute(renderer);
  }
  function dispose() {
    gpu?.dispose();
    map.dispose();
  }
  function update(bearers, strength) {
    intensity.value = strength > 0.005 ? strength : 0;
    // The assignment array is replaced on layout or density changes only.
    if (!intensity.value || gpu?.limit.value >= 0 || baked === bearers) return;
    bake(data, bearers);
    map.needsUpdate = true;
    baked = bearers;
  }
  // Both the picture and dot vertex shaders sample once at the soldier's feet.
  const at = Fn(([xz]) => {
    const fill = float(0).toVar();
    If(intensity.greaterThan(0), () => {
      const uv = xz.div(SPAN).add(0.5);
      const sample = source => fill.assign(texture(source, uv).level(0).r.mul(intensity));
      if (!gpu) sample(map);
      else {
        If(gpu.limit.lessThan(0), () => { sample(map); })
          .ElseIf(gpu.limit.greaterThan(0), () => { sample(gpu.output); });
      }
    });
    return fill;
  });
  return { map, intensity, setup, update, compute, at, dispose };
}
