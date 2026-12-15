// Team colour on the game's own unit models, as the game paints it
// (src/game/rendering/unitDye.ts and playerDyeRamp.ts), in TSL for the GPU
// army. A unit that carries team colour has `extras.sosDye` on its material
// and its mask in the glTF occlusion texture's red channel: 0 none, 0.5 the
// extended tier (large cloth), 1 the accent. The masked texels are painted
// with a ramp of the team's colour that follows their own brightness, so
// folds and highlights survive. The mask is never ambient occlusion.
import { THREE } from '../vendor/crossing-cf7c979f.mjs';

const {
  Fn, If, vec3, vec4, float, uint, mix, clamp, max, min, abs, step, smoothstep, pow, fract,
  select, texture, uv, materialColor, uniform, uniformArray,
} = THREE.TSL;

const DEFAULT_LUM = [0.2, 0.75];

/** The 10 in-game player seat colours (src/game/map/mapThumbnail.ts PLAYER_COLORS). */
export const PLAYER_COLORS = [
  0x3164bc, // 0 — Blue
  0xb20d1c, // 1 — Red
  0x57dbd2, // 2 — Teal
  0x644889, // 3 — Purple
  0xeded00, // 4 — Yellow
  0xe88700, // 5 — Orange
  0x3ea343, // 6 — Green
  0x8d5839, // 7 — Brown
  0xe2e8f0, // 8 — White
  0x1c1917, // 9 — Black
];

/** A colour's hue, saturation and value, all 0 to 1 (JavaScript). */
function hsv(r, g, b) {
  const hi = Math.max(r, g, b), lo = Math.min(r, g, b), d = hi - lo;
  let h = 0;
  if (d > 0) {
    if (hi === r) h = ((g - b) / d + 6) % 6;
    else if (hi === g) h = (b - r) / d + 2;
    else h = (r - g) / d + 4;
  }
  return [h / 6, hi > 0 ? d / hi : 0, hi];
}

/** Team dye HSV tuple [hue, rich, bright] matching playerDyeRamp.ts. */
export function ownerDyeHsv(hex) {
  const colour = new THREE.Color().setHex(hex, THREE.SRGBColorSpace);
  const [oh, os, ov] = hsv(...colour.getRGB(new THREE.Color(), THREE.SRGBColorSpace).toArray());
  // Greys (white, black) stay grey; saturated colours are at least 0.62 saturated.
  const saturation = os < 0.25 ? os : Math.max(os, 0.62);
  return [oh, saturation, Math.max(ov, 0.16)];
}

export const PLAYER_DYE_HSV = PLAYER_COLORS.map((hex) => new THREE.Vector4(...ownerDyeHsv(hex), 0));
export const PLAYER_LINEAR_RGB = PLAYER_COLORS.map((hex) => {
  const c = new THREE.Color().setHex(hex, THREE.SRGBColorSpace);
  return new THREE.Vector4(c.r, c.g, c.b, 0);
});

const toSrgb = (c) => mix(c.mul(12.92), pow(max(c, 1e-6), vec3(1 / 2.4)).mul(1.055).sub(0.055), step(vec3(0.0031308), c));
const toLinear = (c) => mix(c.div(12.92), pow(c.add(0.055).div(1.055), vec3(2.4)), step(vec3(0.04045), c));
const hsvToRgb = (h, s, v) => {
  const k = fract(vec3(5, 3, 1).div(6).add(h)).mul(6);
  return vec3(v).sub(vec3(v).mul(s).mul(clamp(min(k, vec3(4).sub(k)), 0, 1)));
};
const rgbToHsv = (c) => {
  const K = vec4(0, -1 / 3, 2 / 3, -1);
  const p = mix(vec4(c.bg, K.wz), vec4(c.gb, K.xy), step(c.b, c.g));
  const q = mix(vec4(p.xyw, c.r), vec4(c.r, p.yzx), step(p.x, c.r));
  const d = q.x.sub(min(q.w, q.y));
  const h = abs(q.z.add(q.w.sub(q.y).div(d.mul(6).add(1e-6))));
  return vec3(h, d.div(q.x.add(1e-6)), q.x);
};

/**
 * The unit's colour once dyed. `albedo` is linear (map times colour),
 * `mask` the occlusion texture's red channel, `owner` the team colour as
 * sRGB hex, `dye` the material's `extras.sosDye`. When `seat` is supplied
 * (`{ index, active, palette }`), `active > 0.5` recolours ONLY the dye mask
 * to one of the 10 in-game `PLAYER_COLORS` while leaving skin, wood and steel
 * untouched.
 */
export function dyed(albedo, mask, owner, dye, seat = null) {
  const [oh, saturation, brightVal] = ownerDyeHsv(owner);
  // Every number is a uniform, so units of any colour and dye share one shader program.
  const baseHsv = vec3(uniform(oh), uniform(saturation), uniform(brightVal));
  const lum = dye?.lum ?? {};
  return Fn(() => {
    const picked = seat
      ? select(seat.active.greaterThan(0.5), seat.palette.element(uint(seat.index)).xyz, baseHsv).toVar()
      : baseHsv;
    const hue = picked.x, rich = picked.y, bright = picked.z;
    const ramp = (value, [low, high]) => {
      const t = clamp(value.sub(uniform(low)).div(uniform(Math.max(high - low, 0.05))), 0, 1);
      const s = rich.mul(float(1).sub(smoothstep(0.78, 1, t).mul(0.25)));
      const v = clamp(value.div(uniform(Math.max(0.5 * (low + high), 0.05))).clamp(0.3, 1.35).mul(bright), 0, 1);
      return hsvToRgb(hue, s, v);
    };
    const accent = clamp(mask.sub(0.5).mul(2), 0, 1).toVar();
    const extended = mix(clamp(mask.mul(2), 0, 1), accent.oneMinus(), step(0.5001, mask));
    const srgb = toSrgb(albedo.rgb).toVar();
    const value = max(srgb.r, max(srgb.g, srgb.b)).toVar();
    const out = mix(srgb, ramp(value, lum.extended ?? DEFAULT_LUM), extended).toVar();
    out.assign(mix(out, ramp(value, lum.accent ?? DEFAULT_LUM), accent));
    return vec4(toLinear(out), albedo.a);
  })();
}

/**
 * Recolours a baked Shards of Stone picture's team-dyed cloth to one of the 10
 * in-game `PLAYER_COLORS` by matching pixels close to the unit's baked owner
 * hue & saturation in HSV, leaving skin, metal and wood intact.
 */
export function recolourTeamPicture(colour, ownerHsvVec, seatIndex, active, palette, bakedTint) {
  return Fn(() => {
    const out = vec3(colour).toVar();
    If(active.greaterThan(0.5), () => {
      const unlit = max(out.div(vec3(...bakedTint)), vec3(0));
      const srgb = toSrgb(unlit).toVar();
      const chsv = rgbToHsv(srgb).toVar();
      const hDist = abs(fract(chsv.x.sub(ownerHsvVec.x).add(0.5)).sub(0.5));
      const mask = smoothstep(0.14, 0.045, hDist).mul(smoothstep(0.2, 0.42, chsv.y));
      const target = palette.element(uint(seatIndex)).xyz;
      const valScale = clamp(chsv.z.div(max(ownerHsvVec.z, 0.25)), 0.35, 1.35);
      const dyedRgb = hsvToRgb(target.x, target.y, clamp(valScale.mul(target.z), 0, 1));
      out.assign(toLinear(mix(srgb, dyedRgb, mask)).mul(vec3(...bakedTint)));
    });
    return out;
  })();
}

/** Shared TSL uniform arrays for the 10 in-game team colours. */
export function createTeamPalettes() {
  return {
    hsv: uniformArray(PLAYER_DYE_HSV),
    rgb: uniformArray(PLAYER_LINEAR_RGB),
  };
}

/** The material the army draws a unit's part with: its own colour map,
 *  dyed where it carries team colour, lit by the sun alone (no emissive, no
 *  metal, its mask never used as occlusion). A unit without a dye mask may
 *  name its `plates` (a material painted whole in the team's colour) or ask
 *  for a `tint` of it over everything. */
export function paint(source, owner, { plates, tint, seat } = {}) {
  const material = new THREE.MeshStandardNodeMaterial();
  for (const key of ['map', 'normalMap', 'normalScale', 'color', 'side', 'transparent', 'opacity', 'alphaTest']) {
    const value = source[key];
    if (value?.isColor || value?.isVector2) material[key].copy(value);
    else if (value !== undefined) material[key] = value;
  }
  // The game's units are matte; the man at arms is exported fully metallic
  // and self-lit, which only reads right in the game's own lighting.
  material.metalness = 0;
  material.roughness = 0.8;
  if (plates && source.name === plates && owner != null) {
    material.color.setHex(owner, THREE.SRGBColorSpace);
    if (seat?.rgb) {
      const own = materialColor;
      material.colorNode = vec4(
        select(seat.active.greaterThan(0.5), seat.rgb.element(uint(seat.index)).xyz, own.rgb),
        own.a,
      );
    }
  }
  if (tint && owner != null) {
    const team = new THREE.Color().setHex(owner, THREE.SRGBColorSpace);
    material.color.multiply(new THREE.Color(1, 1, 1).lerp(team.multiplyScalar(2.2), 0.55));
  }
  const dye = source.userData?.sosDye;
  if (owner != null && dye && source.aoMap) {
    material.colorNode = dyed(materialColor, texture(source.aoMap, uv(source.aoMap.channel ?? 0)).r, owner, dye, seat);
  }
  return material;
}
