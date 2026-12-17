// Adapted from Humanoit's portrait/complexion.js, portrait/brows.js,
// portrait/surface.js and skin shading. All maps here are made at runtime
// from a seed, in the neutral coordinate frame of the two browser heads.
import { THREE } from '../vendor/crossing-cf7c979f.mjs';

const { abs, clamp, cos, cross, dFdx, dFdy, dot, exp, max, mix, pow,
  positionGeometry, smoothstep, texture, vec2, vec3 } = THREE.TSL;

function random(seed) {
  return () => ((seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0) / 4294967296);
}

function filteredMap(name, bytes, width, height) {
  const map = new THREE.DataTexture(bytes, width, height);
  map.name = name;
  map.generateMipmaps = true;
  map.minFilter = THREE.LinearMipmapLinearFilter;
  map.magFilter = THREE.LinearFilter;
  map.needsUpdate = true;
  return map;
}

// Keep a single copy across heads. The lab can reload the cast without
// reloading the page, so release each map with its last skin material.
function share(create) {
  let map, users = 0;
  return (material) => {
    map ??= create();
    users++;
    function release() {
      material.removeEventListener('dispose', release);
      if (--users === 0) {
        map.dispose();
        map = null;
      }
    }
    material.addEventListener('dispose', release);
    return map;
  };
}

const complexionMap = share(() => {
  const size = 384, rand = random(79193);
  const field = new Float32Array(size * size * 4);
  function stamp(channel, count, minRadius, maxRadius, strength) {
    for (let n = 0; n < count; n++) {
      const x = rand() * size, y = rand() * size;
      const radius = minRadius + rand() * (maxRadius - minRadius);
      const amount = strength * (0.48 + 0.52 * rand()) * (channel === 1 && rand() > 0.5 ? -1 : 1);
      const angle = Math.PI * rand(), u = Math.cos(angle) / radius, v = Math.sin(angle) / radius;
      const stretch = 0.87 + 0.94 * rand(), span = Math.ceil(radius * 1.2);
      for (let j = Math.floor(y) - span; j <= y + span; j++) {
        for (let i = Math.floor(x) - span; i <= x + span; i++) {
          const a = (i - x) * u + (j - y) * v;
          const b = ((j - y) * u - (i - x) * v) * stretch;
          const d = a * a + b * b;
          if (d >= 1) continue;
          const index = ((j + size) % size) * size + (i + size) % size;
          field[4 * index + channel] += amount * (1 - d) ** 2 * (channel === 2 ? 1 + 2 * d : 1);
        }
      }
    }
  }
  stamp(0, 13800, 1.05, 2.38, -0.47);
  stamp(0, 3800, 1.4, 3.2, 0.17);
  stamp(1, 164, 14, 51, 0.27);
  stamp(1, 1800, 2.8, 14, 0.18);
  stamp(2, 142, 2.4, 7.8, 0.91);
  stamp(2, 294, 1, 3.4, 0.38);
  const bytes = new Uint8ClampedArray(field.length);
  for (let i = 0; i < field.length; i += 4) {
    bytes[i] = 255 * (0.544 + field[i] + 0.17 * (rand() - 0.5));
    bytes[i + 1] = 255 * (0.5 + field[i + 1]);
    bytes[i + 2] = 255 * field[i + 2];
    bytes[i + 3] = 255 * rand();
  }
  const map = filteredMap('Dermal relief and pigment', new Uint8Array(bytes.buffer), size, size);
  map.wrapS = map.wrapT = THREE.RepeatWrapping;
  return map;
});

// Bake the two independent sets of guides into pre-multiplied grey and
// coverage. Skinning the surface then takes the hairs with it, including
// on a frown. The map covers x = ±64 mm, y = -4 to 28 mm above eye level.
const browMap = share(() => {
  const width = 1024, height = 256;
  const pixels = new Uint8ClampedArray(width * height * 4);
  for (const side of [-1, 1]) {
    const rand = random(side < 0 ? 3135 : 27752);
    const noise = () => rand() - 0.5;
    for (let n = 0; n < 208; n++) {
      const t = 0.012 + 0.923 * ((n + rand()) / 208);
      const inner = 1 - THREE.MathUtils.smoothstep(t, 0.015, 0.27);
      const outer = THREE.MathUtils.smoothstep(t, 0.57, 0.98);
      const row = ((n * 0.618034 + 0.21 * rand()) % 1) * 2 - 1;
      const y = 12 + 3.1 * Math.sin(Math.PI * t) + 0.2 * t + 0.36 * Math.sin(38 * t + side);
      const spread = (3.1 - 1.7 * outer) * row;
      const reach = (7.1 - 3.55 * outer) * (1 - inner) + 1.72 * inner;
      const rise = 4.7 * inner + 0.6 - 0.8 * outer - spread * 0.52 + noise() * 2;
      for (let hair = 0; hair < 3; hair++) {
        const x0 = 8 + 46 * t + noise(), y0 = y + spread - 2 * inner + noise();
        const dx = reach + noise() * 2, dy = rise + noise() * 1.8;
        const value = 12 + 116 * rand() ** 3;
        const steps = Math.ceil(16 * Math.hypot(dx, dy));
        for (let k = 0; k < steps; k++) {
          const f = k / steps;
          const x = 512 + side * 8 * (x0 + f * dx);
          const h = 8 * (4 + y0 + f * dy + Math.sin(Math.PI * f) * 0.88);
          for (let j = Math.floor(h); j <= h + 1; j++) {
            for (let i = Math.floor(x); i <= x + 1; i++) {
              const a = (1 - Math.abs(x - i)) * (1 - Math.abs(h - j)) * (1 - f * f);
              const off = 4 * (j * width + i);
              pixels[off] += a * (value - pixels[off]);
              pixels[off + 3] += a * (255 - pixels[off + 3]);
            }
          }
        }
      }
    }
  }
  return filteredMap('Swept brow fibres', new Uint8Array(pixels.buffer), width, height);
});

export function sweptBrows(material, rgb, faceY, front) {
  const uv = vec2(positionGeometry.x.div(0.128).add(0.5), faceY.div(0.032).add(0.125));
  const hairs = texture(browMap(material), uv);
  const layer = vec3(1, 0.97, 0.92).mul(hairs.r).sub(rgb.mul(hairs.a));
  return rgb.add(layer.mul(front).mul(0.72));
}

export function sampleDermis(material, { isSaruman, faceY, eyeFront, orbitalSkin, lip, pixelWidth, wrinkleUniforms }) {
  const map = complexionMap(material);
  const p = positionGeometry;
  // Quartic triplanar weights, based on the undeformed template's slope.
  const gradient = abs(cross(dFdx(p), dFdy(p)));
  const g = gradient.div(max(1e-12, max(max(gradient.x, gradient.y), gradient.z)));
  const squared = g.mul(g);
  const quartic = squared.mul(squared);
  const w = quartic.div(max(0.00001, quartic.x.add(quartic.y).add(quartic.z)));
  const st = p.mul(20.8);
  const detail = texture(map, vec2(st.z, st.y).add(0.13)).mul(w.x)
    .add(texture(map, vec2(st.x, st.z).sub(0.61)).mul(w.y))
    .add(texture(map, st.xy).mul(w.z));
  const broad = texture(map, vec2(st.x.add(st.z.mul(0.57)), st.y.sub(st.z.mul(0.31))).mul(0.277));
  const mm = vec2(abs(p.x), faceY).mul(1000);
  function spot(x, y, rx, ry) {
    const d = mm.sub(vec2(x, y)).div(vec2(rx, ry));
    return exp(dot(d, d).negate()).mul(eyeFront);
  }

  const cheeks = spot(42, -21, 23, 18);
  const nose = spot(5, isSaruman ? -41 : -32, 15, 13);
  const vascular = clamp(cheeks.add(nose), 0, 1);
  const tone = detail.g.sub(0.5).mul(0.32).add(broad.g.sub(0.5).mul(0.68));
  const flush = tone.add(vascular.mul(0.19)).mul(isSaruman ? 0.83 : 0.44);
  const pigment = detail.b.mul(0.17).add(broad.b.mul(0.056))
    .mul(cheeks.add(0.48)).mul(isSaruman ? 1 : 0.5);
  const absorption = exp(vec3(0.12, -0.34, -0.23).mul(flush).sub(vec3(0.87, 1.37, 1.63).mul(pigment)));

  // Finer furrows join the broad animated muscle folds. A slight irregular
  // bend keeps the compression lines from being parallel or ruler straight.
  const phase = mm.y.mul(0.94).add(mm.x.mul(mm.x).mul(0.0019)).add(broad.g.mul(3)).add(detail.g.mul(0.5));
  const motion = wrinkleUniforms.uBrowRaise.mul(0.75).add(wrinkleUniforms.uBrowFurrow.mul(0.25));
  const lines = pow(clamp(cos(phase).mul(0.5).add(0.5), 0, 1), 9)
    .mul(spot(0, 41, 44, 15)).mul(motion.add(isSaruman ? 0.51 : 0.23))
    .mul(smoothstep(0.0007, 0.0026, pixelWidth).oneMinus());
  const relief = detail.r.sub(0.5);
  const grain = relief.mul(0.088).add(detail.a.sub(0.5).mul(0.04));
  const tint = absorption.mul(grain.mul(0.65).add(1).sub(lines.mul(0.19)));
  const roughness = detail.g.sub(0.5).mul(0.087).add(detail.r.oneMinus().sub(0.48).mul(0.13))
    .mul(0.65).add(0.344 + 0.389 * 0.52).add(vascular.mul(0.032)).add(lines.mul(0.06));
  const pores = smoothstep(0.00024, 0.00086, pixelWidth).oneMinus()
    .mul(orbitalSkin.mul(0.65).oneMinus()).mul(lip.mul(0.86).oneMinus());
  const ear = smoothstep(0.065, 0.078, abs(p.x)).mul(smoothstep(0.025, 0.057, abs(faceY.add(0.016))).oneMinus());
  const thin = max(ear, max(nose.mul(0.72), lip.mul(0.56)));
  return { tint, relief, pores, lines, roughness, thin };
}

// Analytic RGB absorption through thin tissue. Estimate optical depth from
// the facial regions and angle of incidence, as there is no thickness bake.
export function transmittedLight(thin, ndotl, viewBack) {
  const back = clamp(ndotl.negate(), 0, 1);
  const depth = mix(2.2, 0.62, thin).div(back.mul(0.38).add(0.62));
  return exp(vec3(-1, -2.45, -3.65).mul(depth)).mul(vec3(0.86, 0.46, 0.32))
    .mul(back).mul(thin).mul(mix(0.55, 1, pow(viewBack, 4)));
}
