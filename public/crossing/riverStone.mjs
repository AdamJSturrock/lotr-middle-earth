// River-aligned ashlar. Units are metres; evaluate the relief even when
// the imported rock maps have not arrived. Only Osgiliath uses this finish.
import { THREE } from '../vendor/crossing-cf7c979f.mjs';
import { LANDMARK_TERRACES } from './middleEarthTerrain.mjs';

const { abs, cameraViewMatrix, clamp, color, dot, float, floor, fract, fwidth,
  max, min, mix, mx_noise_float, normalWorldGeometry, normalize, positionLocal,
  positionWorld, sign, smoothstep, texture, transformNormalByViewMatrix, vec2, vec3 } = THREE.TSL;

export function dressRiverStone(mat, { baseHex, roughness, alpineAlb, alpineNrm, waterlineY, sootTint, rubble }, keep) {
  const { eastX, eastZ } = LANDMARK_TERRACES.osgiliath;
  const across = vec3(eastX, 0, eastZ), along = vec3(-eastZ, 0, eastX), up = vec3(0, 1, 0);
  const n = normalize(normalWorldGeometry);
  const cap = abs(n.y).greaterThan(.72);
  const end = abs(dot(n, across)).greaterThan(abs(dot(n, along)));
  // Choose the tangent pair of the closest face. Local coordinates retain
  // millimetre-scale chips despite the city's 108 km world offset.
  const u = cap.select(across, end.select(along, across));
  const v = cap.select(along, up);
  const plane = vec2(dot(positionLocal, u), dot(positionLocal, v));
  const pixel = max(fwidth(plane.x), fwidth(plane.y));
  const detail = smoothstep(.12, .86, pixel).oneMinus();
  const grain = mx_noise_float(positionLocal.mul(2.65));
  const flake = mx_noise_float(positionLocal.mul(.62));
  const streak = mx_noise_float(positionLocal.mul(vec3(.30, .034, .30)));
  const cut = grain.mul(.059).add(flake.mul(.105));
  const height = cap.select(float(1.58), float(1.16));
  const row = plane.y.add(cut.mul(.32)).div(height);
  const band = floor(row);
  const offset = mx_noise_float(vec2(band, 2.41));
  const width = offset.mul(.72).add(2.36);
  const x = plane.x.add(cut).div(width).add(band.mul(.5)).add(offset.mul(.7));
  const id = vec2(floor(x), band);
  const tone = mx_noise_float(id.add(vec2(.17, .46)).mul(2.43));
  const face = fract(vec2(x, row)).sub(.5);
  const distance = vec2(.5).sub(abs(face)).mul(vec2(width, height));
  const edge = min(distance.x, distance.y).sub(max(grain.add(flake).sub(.29), 0).mul(.13));
  // Widen the filter with the pixel footprint and retire the joint pattern
  // before it can alias. The loose stones already have individual silhouettes.
  const visible = rubble ? float(0) : detail;
  const aa = min(.23, pixel.mul(.38));
  const joint = smoothstep(aa.negate(), aa.add(.089), edge).oneMinus().mul(visible);
  const bevel = smoothstep(0, aa.add(.16), edge).oneMinus().mul(visible);
  const axis = distance.x.lessThan(distance.y).select(u.mul(sign(face.x)), v.mul(sign(face.y)));
  let slope = axis.mul(bevel.mul(.66));
  let grainLight = grain.mul(.26).add(flake.mul(.31)).add(streak.mul(.29)).add(.94);
  if (alpineAlb) {
    const rock = texture(alpineAlb, plane.mul(.126)).rgb;
    grainLight = grainLight.mul(clamp(rock.r.mul(.76).add(.74), .7, 1.27));
  }
  if (alpineNrm) {
    const r = texture(alpineNrm, plane.mul(.126)).xy.mul(2).sub(1);
    slope = slope.add(u.mul(r.x).add(v.mul(r.y)).mul(.54));
  }
  const tangent = slope.sub(n.mul(dot(n, slope)));
  mat.normalNode = transformNormalByViewMatrix(normalize(n.add(tangent)), cameraViewMatrix);
  const shade = tone.mul(visible).mul(.52).add(1).mul(joint.mul(-.56).add(1));
  const damp = positionWorld.y.sub(waterlineY).add(streak.mul(5)).add(flake.mul(1.8));
  const wet = smoothstep(.4, 6.5, damp).oneMinus();
  const algae = smoothstep(1.5, 13, damp).oneMinus().mul(clamp(streak.mul(.68).add(.57), 0, 1));
  const soot = smoothstep(-.10, .57, mx_noise_float(positionLocal.mul(.047))).mul(sootTint);
  const stone = color(baseHex).mul(grainLight).mul(shade).mul(soot.oneMinus());
  const stained = mix(stone, stone.mul(vec3(.34, .48, .27)), algae);
  mat.colorNode = stained.mul(wet.mul(-.48).add(1)).mul(keep);
  mat.roughnessNode = mix(float(roughness).add(joint.mul(.14)).add(flake.mul(.18)), float(.31), wet).clamp(.28, .97);
}
