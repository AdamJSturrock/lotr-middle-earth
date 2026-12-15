// The army translates as a single formation. Bake light in its rest coordinates
// so changing the clock, camera or sun never moves a pixel in this texture.
import { THREE } from '../vendor/crossing-cf7c979f.mjs';

const { Fn, If, float, texture, uniform } = THREE.TSL;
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

export function createMusterTorchField() {
  const data = new Uint8Array(SIDE * SIDE);
  const map = new THREE.DataTexture(data, SIDE, SIDE, THREE.RedFormat);
  map.minFilter = map.magFilter = THREE.LinearFilter;
  map.needsUpdate = true;
  const intensity = uniform(0);
  let baked;
  function update(bearers, strength) {
    intensity.value = strength > 0.005 ? strength : 0;
    // The assignment array is replaced on layout or density changes only.
    if (!intensity.value || baked === bearers) return;
    bake(data, bearers);
    map.needsUpdate = true;
    baked = bearers;
  }
  // Both the picture and dot vertex shaders sample once at the soldier's feet.
  const at = Fn(([xz]) => {
    const fill = float(0).toVar();
    If(intensity.greaterThan(0), () => {
      fill.assign(texture(map, xz.div(SPAN).add(0.5)).level(0).r.mul(intensity));
    });
    return fill;
  });
  return { map, intensity, update, at };
}
