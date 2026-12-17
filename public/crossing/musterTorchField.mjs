// Each army translates as a single formation. Bake once in rest coordinates,
// then move the lookup with the formation and filter it at the camera's scale.
import { THREE } from '../vendor/crossing-cf7c979f.mjs';
import { formationAnchor } from './musterFormation.mjs';

const { Fn, If, float, texture, uniform, vec3 } = THREE.TSL;
const SIDE = 1024;
const BASIN = { x: 0, z: 0, dx: 0, dz: 1, span: 1152 };
const RADIUS = 6;

function bake(data, bearers, restUV, cell) {
  data.fill(0);
  const reach = RADIUS / cell;
  const uv = new THREE.Vector2();
  for (const { x, z } of bearers) {
    // Integer texel indices refer to centres, matching the bilinear GPU read.
    uv.set(x, z).applyMatrix3(restUV);
    const cx = uv.x * SIDE - 0.5;
    const cz = uv.y * SIDE - 0.5;
    const x0 = Math.max(0, Math.ceil(cx - reach)), x1 = Math.min(SIDE - 1, Math.floor(cx + reach));
    // The last road cohort follows the first across the lap seam. The basin
    // has a dark 24 m border, so no basin light reaches a wrapping row.
    const z0 = Math.ceil(cz - reach), z1 = Math.floor(cz + reach);
    for (let row = z0; row <= z1; row++) {
      const dz = (row - cz) * cell;
      const start = ((row + SIDE) % SIDE) * SIDE;
      for (let col = x0; col <= x1; col++) {
        const dx = (col - cx) * cell;
        const d2 = dx * dx + dz * dz;
        if (d2 >= RADIUS * RADIUS) continue;
        // A broad source at head height, tapering smoothly to zero at the rim.
        const rim = 1 - d2 / (RADIUS * RADIUS);
        const value = 255 * rim * rim / (1 + 0.20 * d2);
        const i = start + col;
        data[i] = Math.min(255, data[i] + Math.round(value));
      }
    }
  }
}

// The RTS groups compatible lights into coarser cells while conserving
// power and its centre. The basin has a common height and torch colour, so
// project the same quantities onto its regular grid. Splitting one source
// across its four neighbours preserves the first moment below a texel too.
function bakeDense(data, dense, energy, rowPass) {
  const { ids, count, layout } = dense;
  const scale = SIDE / BASIN.span;
  energy.fill(0);
  for (let i = 0; i < count; i++) {
    const { x, z } = formationAnchor(layout, ids[i]);
    const u = x * scale + (SIDE - 1) * .5, v = z * scale + (SIDE - 1) * .5;
    const col = Math.floor(u), row = Math.floor(v);
    const dx = u - col, dz = v - row;
    const j = row * SIDE + col;
    energy[j] += (1 - dx) * (1 - dz);
    energy[j + 1] += dx * (1 - dz);
    energy[j + SIDE] += (1 - dx) * dz;
    energy[j + SIDE + 1] += dx * dz;
  }

  // A separable fit to the 6 m pool above. Integrated power is 13.51
  // texels (radial reference 13.53). Two sweeps replace a hundred distance
  // tests per source. All basin anchors have at least 24 m of padding.
  const end = energy.length - 4 * SIDE;
  for (let i = 4; i < energy.length - 4; i++) {
    rowPass[i] = energy[i] + .79 * (energy[i - 1] + energy[i + 1])
      + .40 * (energy[i - 2] + energy[i + 2]) + .12 * (energy[i - 3] + energy[i + 3])
      + .028 * (energy[i - 4] + energy[i + 4]);
  }
  let peak = 1;
  for (let i = 4 * SIDE; i < end; i++) {
    const power = data[i] / 255 + rowPass[i] + .79 * (rowPass[i - SIDE] + rowPass[i + SIDE])
      + .40 * (rowPass[i - 2 * SIDE] + rowPass[i + 2 * SIDE])
      + .12 * (rowPass[i - 3 * SIDE] + rowPass[i + 3 * SIDE])
      + .028 * (rowPass[i - 4 * SIDE] + rowPass[i + 4 * SIDE]);
    energy[i] = power;
    peak = Math.max(peak, power);
  }
  // Store linear energy so the GPU can average neighbouring cells
  // without clipping their combined power before the camera resolves them.
  const toByte = 255 / peak;
  for (let i = 4 * SIDE; i < end; i++) data[i] = energy[i] * toByte + .5;
  return peak;
}

export function createMusterTorchField() {
  const data = new Uint8Array(SIDE * SIDE);
  const map = new THREE.DataTexture(data, SIDE, SIDE, THREE.RedFormat);
  map.wrapT = THREE.RepeatWrapping;
  map.magFilter = THREE.LinearFilter;
  map.minFilter = THREE.LinearMipmapLinearFilter;
  map.generateMipmaps = true;
  map.needsUpdate = true;
  const intensity = uniform(0);
  const restUV = new THREE.Matrix3();
  const worldToUV = uniform(new THREE.Matrix3());
  const texelsPerMetre = uniform(SIDE / BASIN.span);
  const powerRange = uniform(1);
  let baked, region, extra, energy, rowPass;
  // Keep the detailed assignment and the extra prefix stable between
  // slider changes. Neither travel nor a light-level change needs a bake.
  function update(bearers, strength, travel = 0, area = BASIN,
    dense = /** @type {{ids: Float32Array, count: number, layout: {positions: Uint8Array}} | null} */ (null)) {
    intensity.value = strength > 0.005 ? strength : 0;
    if (!intensity.value) return;
    const { x, z, dx, dz, span } = area;
    if (baked !== bearers || region !== area || extra !== dense) {
      // Columns run along V and files across U, in metres from the centre.
      restUV.set(
        dz / span, -dx / span, 0.5 - (dz * x - dx * z) / span,
        dx / span,  dz / span, 0.5 - (dx * x + dz * z) / span,
        0, 0, 1,
      );
      texelsPerMetre.value = SIDE / span;
      bake(data, bearers, restUV, span / SIDE);
      powerRange.value = 1;
      if (area === BASIN && dense?.count) {
        energy ??= new Float32Array(data.length);
        rowPass ??= new Float32Array(data.length);
        powerRange.value = bakeDense(data, dense, energy, rowPass);
      }
      extra = dense;
      map.needsUpdate = true;
      baked = bearers;
      region = area;
    }
    worldToUV.value.makeTranslation(0, -(travel % span) / span).multiply(restUV);
  }
  const at = Fn(([xz, metresPerPixel]) => {
    const fill = float(0).toVar();
    If(intensity.greaterThan(0), () => {
      // Blend local pools into averages as they shrink. Keep the same
      // four-pixel footprint on pictures and dots, capped at 8x8 base texels so
      // distant ranks stay dark between groups of lights.
      const level = metresPerPixel.mul(texelsPerMetre).mul(4).max(1).log2().min(3);
      const uv = worldToUV.mul(vec3(xz, 1)).xy;
      const power = texture(map, uv).level(level).r.mul(powerRange);
      // Keep single lights unchanged. Packed ranks approach twice the
      // brightness without turning the entire million-strong army white.
      const excess = power.sub(1).max(0);
      fill.assign(power.min(1).add(excess.div(excess.add(1))).mul(intensity));
    });
    return fill;
  });
  return { map, powerRange, intensity, worldToUV, update, at };
}
