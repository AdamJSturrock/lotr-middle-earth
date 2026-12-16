// Sierra water for the Middle-earth WebGPU world (Three.js WebGPU / TSL).
//
// Native TSL adaptation of Sierra Water by Rehan: https://patch.gg/rehan/sierra-water
// The adapted source is MIT licensed. Its notice is reproduced verbatim here and
// in sierra-water-NOTICE.md, which also lists every change made for this world.
//
// MIT License
//
// Copyright (c) 2026 Rehan and Sierra Water contributors
//
// Permission is hereby granted, free of charge, to any person obtaining a copy
// of this software and associated documentation files (the "Software"), to deal
// in the Software without restriction, including without limitation the rights
// to use, copy, modify, merge, publish, distribute, sublicense, and/or sell
// copies of the Software, and to permit persons to whom the Software is
// furnished to do so, subject to the following conditions:
//
// The above copyright notice and this permission notice shall be included in all
// copies or substantial portions of the Software.
//
// THE SOFTWARE IS PROVIDED "AS IS", WITHOUT WARRANTY OF ANY KIND, EXPRESS OR
// IMPLIED, INCLUDING BUT NOT LIMITED TO THE WARRANTIES OF MERCHANTABILITY,
// FITNESS FOR A PARTICULAR PURPOSE AND NONINFRINGEMENT. IN NO EVENT SHALL THE
// AUTHORS OR COPYRIGHT HOLDERS BE LIABLE FOR ANY CLAIM, DAMAGES OR OTHER
// LIABILITY, WHETHER IN AN ACTION OF CONTRACT, TORT OR OTHERWISE, ARISING FROM,
// OUT OF OR IN CONNECTION WITH THE SOFTWARE OR THE USE OR OTHER DEALINGS IN THE
// SOFTWARE.
//
// Exports:
//   createSierraWater({ clock, initial })  shared state: style, clarity, wind, uniforms
//   bindSierraMaterial(water, mesh, build) swaps a mesh between its original and Sierra material
//   createSierraWaterMaterial({...})       Isengard reservoir / River Isen material
//   sierraContinentWater({...})            water radiance for the continental terrain material
//
// Original mode never builds a Sierra node, texture or material. Sierra materials
// are compiled the first time the option is chosen and kept for instant toggling.

import { THREE } from '../vendor/crossing-cf7c979f.mjs';

const {
  uniform, float, vec2, vec3, vec4, attribute, uv, texture,
  mix, max, min, clamp, smoothstep, step, sin, abs, dot, pow, exp, sqrt, inverseSqrt, tanh, asin,
  normalize, reflect, refract, length, fwidth, fract, mod,
  positionWorld, positionLocal, positionView, cameraPosition, cameraWorldMatrix,
} = THREE.TSL;

export const SIERRA_WATER_SOURCE = 'https://patch.gg/rehan/sierra-water';

// ---------------------------------------------------------------------
// Settings shared with the HUD (src/app/muster-lab/waterSettings.ts mirrors these).
// Ranges follow the Sierra Water API: clarity 40–160 %, wind 0–150 %.
// ---------------------------------------------------------------------

export const WATER_STYLES = Object.freeze(['original', 'sierra']);
export const WATER_LIMITS = Object.freeze({ clarity: Object.freeze([0.4, 1.6]), wind: Object.freeze([0, 1.5]) });
export const WATER_DEFAULTS = Object.freeze({ style: 'original', clarity: 1, wind: 1 });

const clampNum = (v, lo, hi) => (v < lo ? lo : v > hi ? hi : v);
const round2 = (v) => Math.round(v * 100) / 100;

/** Merge a partial update onto `base`, clamping to the supported ranges. */
export function normalizeWaterSettings(input = {}, base = WATER_DEFAULTS) {
  const src = input && typeof input === 'object' ? input : {};
  const style = WATER_STYLES.includes(src.style) ? src.style : base.style;
  const c = Number(src.clarity);
  const w = Number(src.wind);
  const clarity = src.clarity != null && Number.isFinite(c)
    ? round2(clampNum(c, WATER_LIMITS.clarity[0], WATER_LIMITS.clarity[1]))
    : base.clarity;
  const wind = src.wind != null && Number.isFinite(w)
    ? round2(clampNum(w, WATER_LIMITS.wind[0], WATER_LIMITS.wind[1]))
    : base.wind;
  return { style, clarity, wind };
}

// ---------------------------------------------------------------------
// Optics (lake-optics.js). Measured spectral absorption reduced to linear
// RGB along 1–6 m paths. The angular scattering split is an estimate.
// ---------------------------------------------------------------------

export const absorption = Object.freeze([0.298, 0.058, 0.044]);
export const beamLoss = 0.22;
export const diffuseLoss = 0.03;
export const returnFit = Object.freeze([0.47459, 5.8254, 2.6168, 29.6214]);
export const WATER_IOR = 1.333;

// Backscattered share of the beam loss used for the deep-water colour. Sierra
// leaves the angular split open; 1.8 % is a typical clear-lake value.
export const BACKSCATTER_FRACTION = 0.018;

/**
 * A collimated ray changes direction at the lake surface. Before Fresnel loss it
 * still illuminates the same horizontal area. The cosine ratio is kept in w.
 * `out` needs a set(x, y, z, w) method (THREE.Vector4).
 */
export function refractedSun(out, light) {
  const n = WATER_IOR;
  const y = Math.sqrt(1 - (1 - light.y * light.y) / (n * n));
  return out.set(light.x / n, y, light.z / n, light.y / y);
}

/**
 * Loss on the trip from the sky depends on the underwater ray length and the
 * downward irradiance. Only the trip to the viewer adds the beam (veil) loss.
 * Sierra's lakeOpticalDepth(), scaled by turbidity = 1 / clarity.
 */
export function lakeOpticalDepth(path, incoming, drop, turbidity = 1, out = [0, 0, 0]) {
  for (let i = 0; i < 3; i++) {
    out[i] = turbidity * (absorption[i] * (path + incoming) + beamLoss * path + diffuseLoss * drop);
  }
  return out;
}

/**
 * Fraction of diffuse upwelling flux returned through the column by the
 * water-air interface, summed over successive reflections (Sierra bedReturnGLSL).
 */
export function bedReturn(colour, depth, turbidity = 1, out = [0, 0, 0]) {
  const [r, a, b, c] = returnFit;
  for (let i = 0; i < 3; i++) {
    const tau = depth * turbidity * (absorption[i] + diffuseLoss);
    const poly = 1 + tau * (a + tau * (b + c * tau));
    out[i] = colour[i] * poly / (poly - r * Math.min(colour[i], 0.81));
  }
  return out;
}

/** Deep-water irradiance reflectance per channel (0.33 bb / (a + bb), bb scaled by turbidity). */
export function deepReflectance(turbidity = 1, out = [0, 0, 0]) {
  const bb = BACKSCATTER_FRACTION * beamLoss * turbidity;
  for (let i = 0; i < 3; i++) out[i] = 0.33 * bb / (absorption[i] + bb);
  return out;
}

// ---------------------------------------------------------------------
// Waves (lake-swell.js, shoal.js)
// ---------------------------------------------------------------------

const TAU = 2 * Math.PI;
const GRAVITY = 9.81;
const SURFACE_TENSION = 7.28e-5; // m^3/s^2, water at 20 °C

/** Deep-water gravity–capillary dispersion. Capillary terms are negligible near 1 rad/m. */
export function dispersion(k) {
  return Math.sqrt(GRAVITY * k + SURFACE_TENSION * k * k * k);
}

// Four incommensurate gravity waves across the main fetch. Wave numbers are
// radians/metre, amplitudes metres, phases radians.
export const lakeModes = Object.freeze([
  [0.96, -0.36, 0.01904, 0.35, 3.4],
  [1.15, -0.09, 0.0168, 2.48, 1.3],
  [0.81, 0.31, 0.0224, 3.11, 4.7],
  [1.27, 0.55, 0.01344, 5.80, 0.9],
].map(([x, z, a, f, r]) => Object.freeze({ x, z, a, f, r, omega: dispersion(Math.hypot(x, z)) })));

/** Keep time bounded on the GPU: phase_i = time * omega_i mod 2π. */
export function lakePhases(time, out = new Float32Array(4)) {
  const t = Math.max(0, Number(time) || 0);
  for (let i = 0; i < 4; i++) out[i] = (t * lakeModes[i].omega) % TAU;
  return out;
}

/**
 * Airy gravity waves at fixed frequency (shoal.js): k tanh(kh) = k0, and the
 * amplitude gain from the exact group-velocity ratio.
 */
export function fixedFrequency(h, reference = 1.1) {
  if (!(h > 0)) throw new RangeError('Depth must be positive');
  if (h > 16) return { k: reference, gain: 1 };
  let k = Math.sqrt(reference * reference + reference / h);
  for (let i = 0; i < 5; i++) {
    const t = Math.tanh(k * h);
    k -= (k * t - reference) / (t + k * h * (1 - t * t));
  }
  const t = Math.tanh(k * h);
  return { k, gain: 1 / Math.sqrt(t + k * h * (1 - t * t)) };
}

/**
 * Explicit form of the same relation for the shader (Guo 2002):
 * kh ≈ x² / (1 − exp(−x^β))^(1/β), x = √(k0 h), β = 2.4901.
 * Within 0.8 % (k) and 0.3 % (gain) of fixedFrequency().
 */
export const GUO_BETA = 2.4901;
export function shoalApprox(h, reference = 1.1) {
  const x = Math.sqrt(Math.max(1e-4, reference * h));
  const q = (x * x) / Math.pow(1 - Math.exp(-Math.pow(x, GUO_BETA)), 1 / GUO_BETA);
  const t = Math.tanh(q);
  return { k: q / h, gain: 1 / Math.sqrt(t + q * (1 - t * t)) };
}

/** Sierra's shoreline amplitude taper, widened by `scale` for coarser meshes. */
export function shoreGain(depth, scale = 1) {
  const t = clampNum((depth - 0.05 * scale) / (0.30 * scale), 0, 1);
  return 0.34 + 0.66 * t * t * (3 - 2 * t);
}

// ---------------------------------------------------------------------
// Procedural surface atlas (water.js surfaceAtlas). One periodic tile with two
// wave slopes (rg), an intensity field (b) and the distance to the nearest
// cell edge (a). Built once on first use; all octaves mip cleanly.
// ---------------------------------------------------------------------

export const CAUSTIC_EDGE = 0.14;

export function buildSurfaceAtlasData() {
  const n = 256, m = n - 1, size = n * n;
  let seed = 0x719cada;
  function rng() {
    seed = (Math.imul(1664525, seed) + 1013904223) >>> 0;
    return seed / 4294967296;
  }
  const randomTable = () => Float32Array.from({ length: size }, rng);
  const random = randomTable();
  function tile(x, y, cells, offset) {
    x *= cells;
    y *= cells;
    const i = Math.floor(x), j = Math.floor(y), wrap = cells - 1;
    const a = (i & wrap) + offset, b = ((i + 1) & wrap) + offset;
    const c = (j & wrap) * n, d = ((j + 1) & wrap) * n;
    x -= i;
    y -= j;
    x *= x * (3 - 2 * x);
    y *= y * (3 - 2 * y);
    return (random[c + a] * (1 - x) + random[c + b] * x) * (1 - y)
      + (random[d + a] * (1 - x) + random[d + b] * x) * y;
  }
  const foamX = randomTable(), foamY = randomTable();
  function edge(x, y) {
    x *= 16;
    y *= 16;
    const ix = Math.floor(x), iy = Math.floor(y);
    let d1 = 10, d2 = 10;
    for (let j = iy - 1; j <= iy + 1; j++) {
      for (let i = ix - 1; i <= ix + 1; i++) {
        const p = (i & 15) + (j & 15) * 16;
        const dx = i + foamX[p] - x, dy = j + foamY[p] - y;
        const d = dx * dx + dy * dy;
        d2 = Math.min(d2, Math.max(d1, d));
        d1 = Math.min(d1, d);
      }
    }
    return Math.sqrt(d2) - Math.sqrt(d1);
  }
  const data = new Uint8Array(size * 4);
  const height = new Float32Array(size);
  const packed = (x) => Math.min(255, Math.max(0, Math.round(255 * x)));
  for (let i = 0; i < size; i++) {
    const u = (i & m) / n, v = (i >> 8) / n;
    const x = u + 0.066 * tile(u, v, 8, 0) + 0.012 * tile(u, v, 16, 16);
    const y = v + 0.065 * tile(u, v, 8, 32) + 0.012 * tile(u, v, 16, 48);
    const a = tile(x, y, 4, 60);
    const b = tile(x, y, 8, 64);
    const c = tile(x, y, 16, 72);
    const d = tile(x, y, 32, 88);
    const e = tile(x, y, 64, 120);
    height[i] = 0.43 * b + 0.33 * c + 0.17 * d + 0.07 * e;
    data[4 * i + 2] = packed(a * 0.41 + b * 0.29 + c * 0.19 + d * 0.18 + e * 0.13 - 0.1);
    data[4 * i + 3] = packed(edge(x, y) * 1.64);
  }
  for (let i = 0; i < size; i++) {
    const row = i & ~m;
    const dx = height[row + ((i + 1) & m)] - height[row + ((i - 1) & m)];
    const dz = height[(i + n) & (size - 1)] - height[(i - n) & (size - 1)];
    data[4 * i] = packed(0.5 - dx * 3.6);
    data[4 * i + 1] = packed(0.5 - dz * 3.6);
  }
  // Mean of the caustic web term used by the shader, so focusing conserves energy.
  let web = 0;
  for (let i = 0; i < size; i++) {
    const t = clampNum(data[4 * i + 3] / 255 / CAUSTIC_EDGE, 0, 1);
    web += 1 - t * t * (3 - 2 * t);
  }
  return { data, size: n, webMean: web / size };
}

let sharedAtlas = null;

function surfaceAtlas() {
  if (sharedAtlas) return sharedAtlas;
  const { data, size, webMean } = buildSurfaceAtlasData();
  const tex = new THREE.DataTexture(data, size, size);
  tex.wrapS = tex.wrapT = THREE.RepeatWrapping;
  tex.minFilter = THREE.LinearMipmapLinearFilter;
  tex.magFilter = THREE.LinearFilter;
  tex.generateMipmaps = true;
  tex.anisotropy = 4;
  tex.name = 'SierraSurfaceAtlas';
  tex.needsUpdate = true;
  sharedAtlas = { texture: tex, webMean, users: 0 };
  return sharedAtlas;
}

// ---------------------------------------------------------------------
// Shared state: one per scene. Targets swap materials when the style changes.
// ---------------------------------------------------------------------

export function createSierraWater({ clock = null, initial = null } = {}) {
  let settings = normalizeWaterSettings(initial ?? {});
  const clarityU = uniform(settings.clarity);
  const windU = uniform(settings.wind);
  const phase = new THREE.Vector4();
  const scratch = new Float32Array(4);
  // Only evaluated while a Sierra material is drawn.
  const phaseU = uniform(phase).onFrameUpdate((frame) => {
    const t = clock && Number.isFinite(clock.value) ? clock.value : (frame?.time ?? 0);
    lakePhases(t, scratch);
    phase.set(scratch[0], scratch[1], scratch[2], scratch[3]);
  });
  const targets = new Set();
  let atlas = null;
  let disposed = false;

  function atlasEntry() {
    if (!atlas) {
      atlas = surfaceAtlas();
      atlas.users++;
    }
    return atlas;
  }

  const api = {
    uniforms: { clarityU, windU, phaseU },
    get atlas() { return atlasEntry().texture; },
    get webMean() { return atlasEntry().webMean; },
    /** True once a Sierra material has been built (Original mode never builds the atlas). */
    get atlasReady() { return atlas !== null; },
    get style() { return settings.style; },
    get targetCount() { return targets.size; },
    get() { return { ...settings }; },
    set(opts = {}) {
      if (disposed) return { ...settings };
      const next = normalizeWaterSettings(opts, settings);
      const styleChanged = next.style !== settings.style;
      settings = next;
      clarityU.value = next.clarity;
      windU.value = next.wind;
      if (styleChanged) for (const target of targets) target.apply(next.style);
      return { ...settings };
    },
    /** target: { apply(style), dispose?() }. Returns an unregister function. */
    register(target) {
      if (disposed || !target || typeof target.apply !== 'function') return () => {};
      targets.add(target);
      target.apply(settings.style);
      return () => {
        if (!targets.delete(target)) return;
        target.apply('original');
        target.dispose?.();
      };
    },
    dispose() {
      if (disposed) return;
      disposed = true;
      for (const target of targets) {
        target.apply('original');
        target.dispose?.();
      }
      targets.clear();
      if (atlas && --atlas.users <= 0 && sharedAtlas === atlas) {
        atlas.texture.dispose();
        sharedAtlas = null;
      }
      atlas = null;
      settings = { ...settings, style: 'original' };
    },
  };
  return api;
}

/**
 * Swap `mesh` between its current (original) material and a lazily built
 * Sierra material. Returns the unregister function (restores the original).
 */
export function bindSierraMaterial(water, mesh, build) {
  if (!water || typeof water.register !== 'function' || !mesh) return () => {};
  const original = mesh.material;
  let sierra = null;
  return water.register({
    apply(style) {
      if (style === 'sierra') {
        sierra ??= build();
        mesh.material = sierra;
      } else {
        mesh.material = original;
      }
      mesh.userData.waterStyle = style;
    },
    dispose() {
      sierra?.dispose();
      sierra = null;
    },
  });
}

// ---------------------------------------------------------------------
// TSL shading
// ---------------------------------------------------------------------

// Radiance calibration against the scene rig in muster.mjs: LOTR daylight key
// ≈ 2.7 at 72 % cloud, sky colours from ENV_U. Tune after a visual check.
export const SIERRA_CALIBRATION = Object.freeze({
  sunPower: 2.6,      // key-light irradiance per unit ENV_U.sunGlowU
  skyPower: 0.7,      // sky irradiance / π per unit sky colour
  waterLeaving: 0.6,  // radiance transmitted up through the interface
  chopGain: 0.8,      // atlas slope → physical slope at 100 % wind (≈ 0.1 rms resolved)
  modeGain: 1.6,      // lake swell slope gain for coarser world meshes
  causticGain: 0.9,
});

function unitDir(d) {
  const x = Number(d?.[0]), z = Number(d?.[1]);
  const l = Math.hypot(x, z);
  return l > 1e-6 ? [x / l, z / l] : [1, 0];
}

// Isengard's valley wind (isengardLandscape.mjs WIND_WORLD_X/Z), also used on the continent.
const DEFAULT_WIND_DIR = unitDir([0.78, 0.62]);

const lin = (r, g, b) => vec3(r, g, b);

function lightRig({ env = null, sunDirU = null, nightU = null, shadow = null } = {}) {
  const C = SIERRA_CALIBRATION;
  const sunDir = normalize(sunDirU ?? env?.sunDirU ?? vec3(-0.34, 0.16, -0.92));
  const night = nightU ?? env?.nightU ?? float(0);
  const zenith = env?.zenithU ?? lin(0.044, 0.074, 0.093);
  const horizon = env?.horizonU ?? lin(0.48, 0.565, 0.55);
  const below = env?.belowU ?? lin(0.09, 0.105, 0.105);
  const haze = env?.hazeU ?? lin(0.2, 0.25, 0.26);
  const sunGlow = env?.sunGlowU ?? lin(1.04, 1.03, 0.96);
  const clouds = env?.cloudCoverU ?? float(0.72);
  // Same cloud curve as the muster key light: 1.0 at the LOTR 72 % deck.
  const cloudSun = mix(
    mix(float(1.16), float(1.0), clamp(clouds.div(0.72), 0, 1)),
    mix(float(1.0), float(0.65), clamp(clouds.sub(0.72).div(0.28), 0, 1)),
    step(float(0.72), clouds),
  );
  const ly = max(sunDir.y, 0);
  const sunUp = smoothstep(float(-0.03), float(0.06), sunDir.y);
  const sunIrr = vec3(sunGlow).mul(C.sunPower).mul(cloudSun).mul(mix(float(1.0), float(0.4), night))
    .mul(sunUp).mul(shadow ?? float(1));
  const skyRad = mix(vec3(horizon), vec3(zenith), 0.45).mul(C.skyPower);
  return { sunDir, night, zenith, horizon, below, haze, sunIrr, skyRad, ly };
}

function schlick(cosTheta) {
  return float(0.02).add(pow(float(1).sub(clamp(cosTheta, 0, 1)), 5).mul(0.98));
}

/** k/k0 (capped at 1.48 like Sierra's refraction index) and amplitude gain at depth. */
function shoalNode(depth, k0) {
  const x2 = max(depth.mul(k0), float(0.02)); // k0 h
  const q = x2.div(pow(float(1).sub(exp(pow(x2, GUO_BETA / 2).negate())), 1 / GUO_BETA));
  const t = tanh(q);
  return {
    ratio: min(q.div(x2), float(1.48)),
    gain: min(inverseSqrt(t.add(q.mul(float(1).sub(t.mul(t))))), float(1.6)),
  };
}

function modeVectors(windDir) {
  const [wx, wz] = windDir;
  const px = -wz, pz = wx;
  // Sierra's oblique modes face +x. Map +x to the wind and +z across it.
  const kx = lakeModes.map((m) => m.x * wx + m.z * px);
  const kz = lakeModes.map((m) => m.x * wz + m.z * pz);
  return {
    KX: vec4(...kx),
    KZ: vec4(...kz),
    AMP: vec4(...lakeModes.map((m) => m.a)),
    PH: vec4(...lakeModes.map((m) => m.f)),
  };
}

/**
 * Core Sierra surface: slopes, Fresnel sky, sun glitter, Sierra column optics.
 * All texture reads are in uniform control flow (no branches).
 */
function sierraSurface(o) {
  const {
    water, timeU, rig, depth, modeXZ, texXZ,
    windDir = DEFAULT_WIND_DIR, worldAligned = false, shoreScale = 1,
    bedColour = [0.17, 0.16, 0.14], occlusion = 0.05,
    current = null, rapids = float(0), detail = 'full', contact = null,
  } = o;
  const C = SIERRA_CALIBRATION;
  const full = detail === 'full';
  const unitWind = unitDir(windDir);
  const atlasTex = water.atlas;
  const { clarityU, windU, phaseU } = water.uniforms;
  const tex = (coord) => texture(atlasTex, coord);
  const t = timeU;
  const V = normalize(cameraPosition.sub(positionWorld));
  const fp = max(length(fwidth(texXZ)), float(0.0005));
  const turb = float(1).div(clarityU);

  const [wx, wz] = unitWind;
  const W = vec2(wx, wz);
  const P = vec2(-wz, wx);
  const fromWind = (s) => P.mul(s.x).add(W.mul(s.y));

  // Gust patches drifting downwind at about 2.5 m/s (cat's paws on open water).
  const gustS = tex(texXZ.sub(W.mul(t.mul(2.5))).mul(0.004)).b;
  const windNow = windU.mul(mix(float(0.55), float(1.4), smoothstep(float(0.3), float(0.72), gustS)));

  // Shoaling: shorter, steeper waves and Sierra's waterline taper.
  const sh = shoalNode(depth, 1.1);
  const shore = float(0.34).add(smoothstep(float(0.05 * shoreScale), float(0.35 * shoreScale), depth).mul(0.66));
  const waveScale = shore.mul(sh.ratio).mul(sh.gain);

  // Reference ripple octaves (water.js lake path). In the wind frame where the
  // mesh is small; world-aligned on the continent to keep periodic UVs exact.
  const st = worldAligned ? texXZ : vec2(dot(texXZ, P), dot(texXZ, W));
  let chop;
  let fleckB = float(0.5);
  let windB;
  if (worldAligned) {
    const swellV = fromWind(vec2(0.122, 0.625));
    const gustV = fromWind(vec2(0.572, 0.271));
    const swell = tex(st.sub(swellV.mul(t)).mul(vec2(0.041, 0.072)));
    const breeze = tex(st.sub(gustV.mul(t)).mul(vec2(0.332, 0.59)));
    windB = breeze.b;
    chop = swell.rg.sub(0.5).mul(0.46).add(breeze.rg.sub(0.5).mul(0.39));
  } else {
    const swell = tex(st.mul(vec2(0.041, 0.072)).add(t.mul(vec2(-0.005, -0.045))));
    const breeze = tex(st.mul(vec2(0.332, 0.59)).add(t.mul(vec2(-0.19, -0.16))));
    const r = vec2(st.x.mul(0.83).add(st.y.mul(0.56)), st.x.mul(-0.56).add(st.y.mul(0.83)));
    const fleck = tex(r.mul(vec2(0.63, 0.84)).sub(t.mul(vec2(0.12, 0.35))));
    fleckB = fleck.b;
    windB = breeze.b;
    chop = fromWind(swell.rg.sub(0.5).mul(0.46).add(breeze.rg.sub(0.5).mul(0.39)).add(fleck.rg.sub(0.5).mul(0.40)));
  }
  let slope = chop.mul(sqrt(windNow).mul(C.chopGain)).mul(waveScale);

  // Current: two-phase advection along the channel (water.js shadeRiver).
  let currentB = float(0.5);
  let speed = float(0);
  if (current) {
    const { coord, dir, speed: localSpeed, meanSpeed } = current;
    speed = localSpeed;
    const rate = 1.65;
    const wavePhase = vec2(dot(coord, vec2(0.19, 0.09)), dot(coord, vec2(-0.071, 0.17)));
    const offset = sin(wavePhase.x).mul(0.112).add(sin(wavePhase.y).mul(0.063));
    const phaseA = fract(t.mul(rate).add(0.365).add(offset));
    const phaseB = fract(phaseA.add(0.5));
    const k = smoothstep(float(0), float(1), abs(phaseA.mul(2).sub(1)));
    const drift = vec2(0, meanSpeed);
    const origin = coord.sub(drift.mul(t));
    const travel = vec2(0, localSpeed).sub(drift).div(rate);
    const a = origin.sub(travel.mul(phaseA.sub(0.5)));
    const b = origin.sub(travel.mul(phaseB.sub(0.5)));
    const waves = mix(tex(a.mul(vec2(0.075, 0.169))), tex(b.mul(vec2(0.075, 0.169))), k);
    // Variance of two blended samples: restore the 26/35 cycle average.
    const contrast = smoothstep(float(0.3), float(2.2), localSpeed).mul(0.76);
    const gainFlow = float(1).add(contrast.mul(inverseSqrt(float(1).sub(k.mul(float(1).sub(k)).mul(2))).mul(0.861892).sub(1)));
    const s = waves.rg.sub(0.5).mul(gainFlow).mul(vec2(0.78, 1.0)).mul(0.61);
    const across = vec2(dir.y.negate(), dir.x);
    const flowSlope = across.mul(s.x).add(dir.mul(s.y));
    const churn = float(0.18).add(rapids.mul(0.8)).add(smoothstep(float(0.3), float(2.4), localSpeed).mul(0.25));
    slope = slope.add(flowSlope.mul(churn.mul(C.chopGain)).mul(shore));
    currentB = float(0.5).add(waves.b.sub(0.5).mul(gainFlow));
  }

  // Sierra's four lake modes. Fade once a wavelength falls below a few pixels.
  const { KX, KZ, AMP, PH } = modeVectors(unitWind);
  const arg = KX.mul(modeXZ.x).add(KZ.mul(modeXZ.y)).add(PH).sub(phaseU);
  const dh = sin(arg).mul(AMP).negate();
  const modeFade = float(1).sub(smoothstep(float(0.7), float(3.0), fp));
  slope = slope.add(vec2(dot(dh, KX), dot(dh, KZ)).mul(windNow.mul(C.modeGain).mul(waveScale).mul(modeFade)));

  const N = normalize(vec3(slope.x.negate(), float(1), slope.y.negate()));
  const NdV = max(dot(N, V), float(0.02));
  const F = schlick(NdV);

  // Sky reflection with the surrounding ridgeline below `occlusion`.
  const R = reflect(V.negate(), N);
  const Ry = max(R.y, 0);
  const sky = mix(vec3(rig.horizon), vec3(rig.zenith), pow(Ry, 0.55));
  const ridge = mix(vec3(rig.below), vec3(rig.haze), 0.35).mul(0.85);
  const reflected = mix(sky, ridge, smoothstep(float(occlusion + 0.05), float(Math.max(0, occlusion - 0.03)), Ry));

  // Sun glitter. Cox–Munk slope variance for the unresolved part of the sea.
  const L = rig.sunDir;
  const H = normalize(V.add(L));
  const NdH = max(dot(N, H), float(0.001));
  const NdH2 = NdH.mul(NdH);
  const tan2 = float(1).sub(NdH2).div(NdH2);
  const windMs = windNow.mul(6.5).add(speed.mul(0.8));
  const coxMunk = float(0.003).add(windMs.mul(0.00512));
  const sigma2 = mix(float(0.0022), coxMunk, smoothstep(float(0.03), float(2.0), fp));
  const D = min(exp(tan2.div(sigma2).negate()).div(sigma2.mul(Math.PI).mul(NdH2.mul(NdH2))), float(400));
  const glint = rig.sunIrr.mul(schlick(dot(V, H)).mul(D).div(NdV.mul(4)))
    .mul(smoothstep(float(0), float(0.05), dot(N, L)));

  // Light entering the water (refractedSun) and the viewing ray below it.
  const n = WATER_IOR;
  const muS = sqrt(float(1).sub(float(1).sub(rig.ly.mul(rig.ly)).div(n * n)));
  const refr = refract(V.negate(), N, 1 / n);
  const muV = max(refr.y.negate(), float(0.25));
  const sunIn = rig.sunIrr.mul(rig.ly).mul(float(1).sub(schlick(rig.ly))).div(Math.PI);
  const skyIn = rig.skyRad.mul(0.934);

  // Sierra column: lakeOpticalDepth(path, incoming, drop) × turbidity.
  const path = depth.div(muV);
  const incoming = depth.div(muS);
  const A = vec3(...absorption);
  const od = A.mul(path.add(incoming)).add(path.mul(beamLoss)).add(depth.mul(diffuseLoss)).mul(turb);
  const Tbed = exp(od.negate());

  // Bed seen along the refracted ray: cobbles and gravel from the atlas cells.
  const bedXZ = texXZ.add(refr.xz.div(muV).mul(depth));
  const cob = tex(bedXZ.mul(1 / 9));
  let pebble = mix(float(0.55), float(1.0), smoothstep(float(0.02), float(0.3), cob.a))
    .mul(mix(float(0.78), float(1.18), cob.b));
  let caustic = float(1);
  if (full) {
    const grav = tex(bedXZ.mul(1 / 2.4).add(0.37));
    pebble = pebble.mul(mix(float(0.85), float(1.12), grav.b))
      .mul(mix(float(0.8), float(1.0), smoothstep(float(0.02), float(0.25), grav.a)));
    // Focused sunlight: two drifting cell webs, mean-corrected so energy is kept.
    const cA = tex(bedXZ.mul(0.17).add(W.mul(t.mul(0.05))));
    const cB = tex(vec2(bedXZ.x.mul(0.19).sub(bedXZ.y.mul(0.13)), bedXZ.x.mul(0.13).add(bedXZ.y.mul(0.19))).sub(P.mul(t.mul(0.037))));
    const web = float(2).sub(smoothstep(float(0), float(CAUSTIC_EDGE), cA.a)).sub(smoothstep(float(0), float(CAUSTIC_EDGE), cB.a));
    const focus = smoothstep(float(0.08), float(0.7), depth).mul(exp(depth.mul(turb).mul(-0.28)))
      .mul(float(1).sub(smoothstep(float(0.2), float(1.2), fp)))
      .mul(clamp(windNow, 0, 1.2).add(rapids.mul(0.4)));
    caustic = max(float(1).add(web.sub(2 * water.webMean).mul(focus).mul(C.causticGain)), float(0.2));
  }
  let bed = vec3(...bedColour).mul(pebble).mul(mix(float(1), float(0.72), smoothstep(float(2), float(9), depth)));
  // Sierra bed return: the interface sends part of the upwelling flux back down.
  const [rFit, aFit, bFit, cFit] = returnFit;
  const tauR = A.add(diffuseLoss).mul(depth.mul(turb));
  const poly = float(1).add(tauR.mul(tauR.mul(tauR.mul(cFit).add(bFit)).add(aFit)));
  bed = bed.mul(poly.div(poly.sub(min(bed, vec3(0.81)).mul(rFit))));

  // Deep-water colour from the backscattered share of the beam loss.
  const bb = turb.mul(BACKSCATTER_FRACTION * beamLoss);
  const Rinf = bb.mul(0.33).div(A.add(bb));
  const under = sunIn.mul(caustic).add(skyIn).mul(bed).mul(Tbed)
    .add(sunIn.add(skyIn).mul(Rinf).mul(vec3(1).sub(Tbed)));

  let radiance = under.mul(float(1).sub(F).mul(C.waterLeaving)).add(reflected.mul(F)).add(glint);

  // Shoreline lap and current whitewater (Sierra swash band, widened for the mesh).
  const band = float(1).sub(smoothstep(float(0.04 * shoreScale), float(0.28 * shoreScale), depth));
  const lap = sin(depth.mul(6.0 / shoreScale).sub(t.mul(1.7)).add(fleckB.mul(5.0))).mul(0.5).add(0.5);
  let foam = band.mul(smoothstep(float(0.55), float(0.9), lap.mul(0.6).add(windB.mul(0.6))))
    .mul(smoothstep(float(0), float(0.03 * shoreScale), depth))
    .mul(min(float(1), windNow.add(0.25)));
  if (contact) foam = foam.add(contact.mul(smoothstep(float(0.45), float(0.8), lap.mul(0.5).add(windB.mul(0.5)))).mul(0.6));
  if (current) {
    foam = foam.add(rapids.mul(smoothstep(float(0.48), float(0.8), currentB.mul(0.7).add(windB.mul(0.5)))).mul(0.85));
  }
  foam = clamp(foam, 0, 0.95);
  const foamLight = sunIn.add(skyIn).mul(0.75);
  radiance = mix(radiance, foamLight, foam);

  return { radiance, foam, N, F };
}

/**
 * Sierra material for the Isengard reservoir ('lake') or River Isen ('river').
 * Both meshes carry aWaterMeta = (depth m, contact or rapids weight). The river
 * also carries aWaterFlow = downstream unit vector (world xz).
 */
export function createSierraWaterMaterial({
  water, kind = 'lake', timeU, sunDirU = null, nightU = null, cShad = null, env = null,
  depthWrite = kind !== 'river', windDir = DEFAULT_WIND_DIR,
} = {}) {
  if (!water) throw new Error('createSierraWaterMaterial requires { water }');
  const isRiver = kind === 'river';
  const mat = new THREE.MeshBasicNodeMaterial({
    transparent: true,
    depthWrite,
    side: THREE.FrontSide,
  });
  mat.name = isRiver ? 'SierraRiverIsen' : 'SierraReservoir';
  const time = timeU ?? uniform(0);
  const meta = attribute('aWaterMeta', 'vec2');
  const depth = max(meta.x, float(0));
  const weight = clamp(meta.y, 0, 1);

  if (!isRiver) {
    // Existing long-fetch heave, scaled by the Sierra wind and the shore taper.
    const lp = positionLocal;
    const swellMask = smoothstep(float(0.0), float(4.5), depth);
    const w0 = sin(lp.x.mul(0.028).add(lp.z.mul(0.048)).add(time.mul(0.95))).mul(0.28);
    const w1 = sin(lp.x.mul(0.068).add(lp.z.mul(0.042)).add(time.mul(1.25))).mul(0.22);
    const w2 = sin(lp.x.mul(-0.045).add(lp.z.mul(0.082)).sub(time.mul(0.95)).add(Math.PI / 2)).mul(0.16);
    const w3 = sin(lp.x.mul(0.135).sub(lp.z.mul(0.095)).add(time.mul(1.75))).mul(0.09);
    const heave = w0.add(w1).add(w2).add(w3).mul(swellMask).mul(water.uniforms.windU.mul(0.5));
    mat.positionNode = vec3(lp.x, lp.y.add(heave), lp.z);
  }

  const rig = lightRig({ env, sunDirU, nightU, shadow: cShad });
  const xz = positionWorld.xz;
  let current = null;
  let alphaEdge = float(1);
  if (isRiver) {
    const flowAttr = attribute('aWaterFlow', 'vec2');
    const dir = normalize(flowAttr.add(vec2(0, 1e-5)));
    const wUv = uv();
    const s = wUv.x.mul(2).sub(1);
    const localSpeed = float(0.6).add(weight.mul(2.2)).mul(float(1).sub(s.mul(s).mul(0.6)));
    current = { coord: vec2(wUv.x.mul(100), wUv.y.div(0.042)), dir, speed: localSpeed, meanSpeed: 0.9 };
    // The outer rim is tucked into the bank; feather it like the original.
    alphaEdge = smoothstep(float(1.0), float(0.91), abs(s));
  }

  const { radiance, foam } = sierraSurface({
    water, timeU: time, rig, depth, modeXZ: xz, texXZ: xz,
    windDir, shoreScale: isRiver ? 1.6 : 2.4,
    bedColour: isRiver ? [0.15, 0.145, 0.13] : [0.17, 0.16, 0.14],
    occlusion: isRiver ? 0.12 : 0.2,
    current, rapids: isRiver ? weight : float(0), detail: 'full',
    contact: isRiver ? null : weight,
  });
  const alpha = clamp(smoothstep(float(0.0), float(isRiver ? 0.2 : 0.3), depth).add(foam.mul(0.5)), 0, 1).mul(alphaEdge);
  mat.colorNode = vec4(radiance, alpha);
  return mat;
}

/**
 * Water radiance for the continental terrain material. Depth is decoded from
 * the water vertex colour written by middleEarthTerrain.shadeVertex()
 * (shoal = 1 − smooth(1.5, 42, depth) in the green channel).
 */
export function sierraContinentWater({ water, waterW, timeU, env = null, windDir = DEFAULT_WIND_DIR }) {
  const vc = attribute('color', 'vec3');
  const shoal = clamp(vc.g.sub(0.072).div(0.162), 0, 1);
  const y = float(1).sub(shoal);
  const tInv = float(0.5).sub(sin(asin(float(1).sub(y.mul(2))).div(3)));
  // Shore triangles interpolate towards land colours; fade their depth to zero.
  const depth = float(1.5).add(tInv.mul(40.5)).mul(smoothstep(float(0.4), float(1.0), waterW));
  // Camera-relative xz keeps fp32 texture coordinates sharp far from Isengard.
  // Snapping the origin to 2 km keeps every octave's period whole.
  const rel = cameraWorldMatrix.mul(vec4(positionView, 0)).xyz.xz;
  const texXZ = rel.add(mod(cameraPosition.xz, 2000));
  const rig = lightRig({ env });
  const { radiance } = sierraSurface({
    water, timeU, rig, depth, modeXZ: positionWorld.xz, texXZ,
    // Decoded depth bottoms out at 1.5 m; scale 4 keeps the lap band on shore triangles.
    windDir, worldAligned: true, shoreScale: 4,
    bedColour: [0.2, 0.18, 0.14], occlusion: 0.035, detail: 'lite',
  });
  return radiance;
}
