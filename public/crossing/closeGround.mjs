// SPDX-License-Identifier: MPL-2.0
// This Source Code Form is subject to the terms of the Mozilla Public License, v. 2.0. If a copy of the MPL was not
// distributed with this file, You can obtain one at https://mozilla.org/MPL/2.0/.
//
// Close-up ground, worked out per pixel, so soil, rock and snow stay sharp however near the camera comes.
// The hash, the packed grains, the loose stones and the rule that detail fades to its average before it is finer than
// a pixel are adapted from MapSynth by xirtus (https://github.com/xirtus/mapsynth, src/shaders/tools.wgsl and
// earth.wgsl, MPL-2.0). Changed here: integer lattices anchored to the camera, analytic slopes, and an endless
// ladder of scales. See mapsynth-NOTICE.md.
//
// It draws no colour of its own. It returns a slope and a change of brightness that averages to nothing, and both reach
// zero before the pixels grow too large to show them. The textures carry on alone from there, so there is no border.
import { THREE } from '../vendor/crossing-cf7c979f.mjs';

const { cameraWorldMatrix, dFdx, dFdy, dot, float, length, positionView, uniform, vec3, vec4, wgsl, wgslFn } = THREE.TSL;

/** `?ground=classic` draws the textures alone, to compare. */
export const closeGroundOn = (search = globalThis.location?.search ?? '') =>
  new URLSearchParams(search).get('ground') !== 'classic';

export const TOOLS_WGSL = /* wgsl */`
fn cg_ss(a: f32, b: f32, x: f32) -> f32 {
  let t = clamp((x - a) / (b - a), 0.0, 1.0);
  return t * t * (3.0 - 2.0 * t);
}
fn cg_hash(c: vec3i) -> u32 {
  var h = u32(c.x) * 0x8da6b343u + u32(c.y) * 0xd8163841u + u32(c.z) * 0xcb1ab31fu;
  h ^= h >> 15u; h *= 0x2c1b3c6du; h ^= h >> 12u; h *= 0x297a2d39u;
  return h ^ (h >> 15u);
}
fn cg_three(h: u32) -> vec3f {
  return vec3f(f32(h & 1023u), f32((h >> 10u) & 1023u), f32((h >> 20u) & 1023u)) / 1023.0;
}
fn cg_again(h: u32) -> u32 { return (h * 0x9e3779b1u) ^ (h >> 13u); }
fn cg_lean(c: vec3i) -> vec3f { return 2.8 * (cg_three(cg_hash(c)) - 0.5); }
// Gradient noise, about -0.5..0.5, with its slope: x is the value, yzw the slope per cell.
fn cg_noise(c: vec3i, f: vec3f) -> vec4f {
  let u = f * f * f * (f * (f * 6.0 - 15.0) + 10.0);
  let du = 30.0 * f * f * (f * (f - 2.0) + 1.0);
  let g0 = cg_lean(c); let g1 = cg_lean(c + vec3i(1, 0, 0));
  let g2 = cg_lean(c + vec3i(0, 1, 0)); let g3 = cg_lean(c + vec3i(1, 1, 0));
  let g4 = cg_lean(c + vec3i(0, 0, 1)); let g5 = cg_lean(c + vec3i(1, 0, 1));
  let g6 = cg_lean(c + vec3i(0, 1, 1)); let g7 = cg_lean(c + vec3i(1, 1, 1));
  let v0 = dot(g0, f); let v1 = dot(g1, f - vec3f(1.0, 0.0, 0.0));
  let v2 = dot(g2, f - vec3f(0.0, 1.0, 0.0)); let v3 = dot(g3, f - vec3f(1.0, 1.0, 0.0));
  let v4 = dot(g4, f - vec3f(0.0, 0.0, 1.0)); let v5 = dot(g5, f - vec3f(1.0, 0.0, 1.0));
  let v6 = dot(g6, f - vec3f(0.0, 1.0, 1.0)); let v7 = dot(g7, f - 1.0);
  let xy = v0 - v1 - v2 + v3; let yz = v0 - v2 - v4 + v6; let zx = v0 - v1 - v4 + v5;
  let all = -v0 + v1 + v2 - v3 + v4 - v5 - v6 + v7;
  let value = v0 + u.x * (v1 - v0) + u.y * (v2 - v0) + u.z * (v4 - v0)
    + u.x * u.y * xy + u.y * u.z * yz + u.z * u.x * zx + u.x * u.y * u.z * all;
  let slope = g0 + u.x * (g1 - g0) + u.y * (g2 - g0) + u.z * (g4 - g0)
    + u.x * u.y * (g0 - g1 - g2 + g3) + u.y * u.z * (g0 - g2 - g4 + g6) + u.z * u.x * (g0 - g1 - g4 + g5)
    + u.x * u.y * u.z * (-g0 + g1 + g2 - g3 + g4 - g5 - g6 + g7)
    + du * (vec3f(v1, v2, v4) - v0 + u.yzx * vec3f(xy, yz, zx) + u.zxy * vec3f(zx, xy, yz) + u.yzx * u.zxy * all);
  return vec4f(value, slope);
}
// Loose stones, none wider than a cell, so eight cells hold every one that can reach here.
// xyz is the slope, w how far this point is inside a stone, and tint its own shade.
fn cg_stones(b: vec3i, rel: vec3f, n: f32, share: f32, tint: ptr<function, f32>) -> vec4f {
  let q = rel * n - 0.5;
  let i = floor(q);
  let c = b * i32(n) + vec3i(i);
  var best = vec4f(0.0);
  for (var k = 0; k < 8; k++) {
    let o = vec3i(k & 1, (k >> 1) & 1, k >> 2);
    let id = cg_hash(c + o);
    let t = cg_three(cg_again(id));
    if (t.x > share) { continue; }
    let r = mix(0.22, 0.5, t.y);
    let d = (q - i - vec3f(o) - (cg_three(id) - 0.5) * (1.0 - 2.0 * r) ) / r;
    let h = 1.0 - dot(d, d);
    if (h > best.w) { best = vec4f(-2.0 * d, h); *tint = t.z - 0.5; }
  }
  return best;
}
// Grains packed tight: x how far from the nearest border, yzw random per grain.
fn cg_grains(b: vec3i, rel: vec3f, n: f32) -> vec4f {
  let q = rel * n;
  let i = floor(q);
  let c = b * i32(n) + vec3i(i);
  var near = 9.0; var next = 9.0; var id = 0u;
  for (var k = 0; k < 27; k++) {
    let o = vec3i(k % 3, (k / 3) % 3, k / 9) - 1;
    let h = cg_hash(c + o);
    let d = i + vec3f(o) + cg_three(h) - q;
    let l = dot(d, d);
    if (l < near) { next = near; near = l; id = h; } else if (l < next) { next = l; }
  }
  return vec4f(sqrt(next) - sqrt(near), cg_three(cg_again(id)));
}
`;

// made: how much of the ground is soil, rock and snow. coarse: the widest scale it adds, as cells to the metre in
// powers of two, where the textures leave off. xyz is the slope, w the change of brightness.
export const GROUND_WGSL = /* wgsl */`
fn cg_ground(base: vec3f, rel: vec3f, px: f32, made: vec3f, coarse: f32) -> vec4f {
  let widest = exp2(coarse);
  if (px * widest > 0.45 || made.x + made.y + made.z < 0.01) { return vec4f(0.0); }
  let b = vec3i(base);
  var slope = vec3f(0.0);
  var tone = 0.0;

  // A ladder of ever finer relief. A step appears once three pixels fit in it, so there is always a next one, and
  // the seventh above it leaves as it comes: by then it is wider than anyone would notice.
  let climb = -log2(px * 2.2);
  let top = ceil(climb);
  let steep = dot(made, vec3f(0.135, 0.12, 0.05));
  let shade = dot(made, vec3f(0.24, 0.19, 0.035));
  // Relief costs a little light on average. Give it back, or the ground would darken as the eye comes near.
  let even = dot(made, vec3f(0.02, 0.011, 0.006));
  for (var i = 0; i < 7; i++) {
    let k = top - f32(i);
    if (k < coarse) { break; }
    let n = exp2(k);
    var w = 1.0 - cg_ss(0.2, 0.45, px * n);
    if (i == 6) { w *= top - climb; }
    let p = rel * n;
    let e = cg_noise(b * i32(n) + vec3i(floor(p)), fract(p));
    slope += e.yzw * (steep * w);
    tone += (e.x * shade + even) * w;
  }

  let rough = tone;
  if (made.x > 0.02) {
    // Crumbs, clods and a few buried stones.
    var tint = 0.0;
    let crumb = made.x * (1.0 - cg_ss(0.2, 0.5, px * 88.0));
    if (crumb > 0.0) {
      let s = cg_stones(b, rel, 88.0, 0.72, &tint);
      let edge = cg_ss(0.0, 0.3, s.w);
      slope += s.xyz * (0.24 * crumb * edge);
      tone += crumb * (edge * (0.10 + 0.26 * tint) - 0.05);
    }
    let clod = made.x * (1.0 - cg_ss(0.2, 0.5, px * 21.0));
    if (clod > 0.0 && widest < 22.0) {
      let s = cg_stones(b, rel, 21.0, 0.34, &tint);
      let edge = cg_ss(0.0, 0.18, s.w);
      slope += s.xyz * (0.36 * clod * edge);
      tone += clod * (edge * (0.17 + 0.5 * tint) - 0.022);
    }
  }
  if (made.y > 0.02) {
    // Hairline cracks run where slow noise crosses zero. The finer relief makes them ragged.
    let split = made.y * (1.0 - cg_ss(0.003, 0.02, px));
    if (split > 0.0) {
      let p = rel * 5.0;
      let e = cg_noise(b * 5 + vec3i(floor(p)), fract(p));
      let r = rel * 3.0;
      let m = cg_noise(b * 3 + vec3i(floor(r)) + 977, fract(r));
      let away = abs(e.x + 0.13 * rough) / max(length(e.yzw) * 5.0, 1.2);
      let wide = 0.0016 * cg_ss(-0.05, 0.25, m.x);
      // A crack narrower than a pixel darkens it by the share it covers.
      let line = clamp((wide + 0.5 * px - away) / px, 0.0, 1.0) * min(1.0, 2.0 * wide / px);
      tone -= split * line * 0.62;
    }
    // Crystals: each has its own shade and catches the light its own way.
    let grain = made.y * (1.0 - cg_ss(0.2, 0.5, px * 210.0));
    if (grain > 0.0) {
      let g = cg_grains(b, rel, 210.0);
      slope += (g.yzw - 0.5) * (0.17 * grain);
      tone += grain * ((g.y - 0.5) * 0.34 - 0.09 * (1.0 - cg_ss(0.0, 0.16, g.x)) + 0.03);
    }
  }
  if (made.z > 0.02) {
    // Snow is grains of ice, most of them dull and a few facing the light.
    let ice = made.z * (1.0 - cg_ss(0.2, 0.5, px * 420.0));
    if (ice > 0.0) {
      let g = cg_grains(b, rel, 420.0);
      slope += (g.yzw - 0.5) * (0.2 * ice);
      tone += ice * ((g.y - 0.5) * 0.07 + 0.3 * cg_ss(0.965, 1.0, g.w) - 0.005);
    }
  }
  return vec4f(slope, clamp(tone, -0.72, 0.9));
}
`;

/** Splits one coordinate of the eye into whole metres and the rest. Shaders keep the whole part as an integer, so
 *  the detail is as steady at Barad-dûr, 150 km out, as at the origin. */
export function splitMetres(v) {
  const whole = Math.floor(v);
  return [whole, v - whole];
}

const eye = new THREE.Vector3();
const part = (which) => {
  const node = uniform(new THREE.Vector3());
  node.onRenderUpdate(({ camera }) => {
    eye.setFromMatrixPosition(camera.matrixWorld);
    node.value.set(splitMetres(eye.x)[which], splitMetres(eye.y)[which], splitMetres(eye.z)[which]);
  });
  return node;
};
let drawn = null;

/**
 * @param {{ soil?: any, stone?: any, snow?: any, coarse?: number }} made shares of each material, 0 to 1
 * @returns {{ tone: any, bend: (normal: any, amount?: any) => any }} `tone` multiplies a colour, `bend` tilts a
 *   world-space normal.
 */
export function closeGround({ soil = float(0), stone = float(0), snow = float(0), coarse = 2 }) {
  drawn ??= wgslFn(GROUND_WGSL, [wgsl(TOOLS_WGSL)]);
  // Measured from the eye: a world position has only centimetres left out in Mordor.
  const rel = part(1).add(cameraWorldMatrix.mul(vec4(positionView, 0)).xyz).toVar();
  const across = length(dFdx(rel)), along = length(dFdy(rel));
  // Seen at a slant a pixel is long and thin. Go by its area, but never by less than a third of its length.
  const px = across.mul(along).sqrt().max(across.max(along).mul(.34)).max(1e-6);
  const found = drawn({ base: part(0), rel, px, made: vec3(soil, stone, snow), coarse: float(coarse) }).toVar();
  return {
    tone: found.w.add(1),
    bend: (normal, amount = float(1)) =>
      normal.sub(found.xyz.sub(normal.mul(dot(normal, found.xyz))).mul(amount)).normalize(),
  };
}
