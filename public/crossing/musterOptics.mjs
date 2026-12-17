// The separate wet surface / recessed iris, axial refraction correction,
// polar fibres and lid film follow Humanoit's portrait/cornea.js and iris.js.
// The actor textures, bindings and WebGPU implementation belong to Muster.
import { THREE } from '../vendor/crossing-cf7c979f.mjs';

const { abs, dot, exp, float, fwidth, length, mix, normalize, positionViewDirection, cameraViewMatrix,
  pow, reflect, refract, smoothstep, sqrt, texture, transpose, uniform, vec2, vec3 } = THREE.TSL;

const TILE = 128;
const bell = x => Math.exp(-x * x);

// Store radial bundles and shadowed crypts in a small mipmapped field.
// Integer angular frequencies join continuously across the polar seam.
// R is the pigment gain around 128, G is the warmer band near the pupil.
export function irisField(lead) {
  const bytes = new Uint8Array(TILE * TILE * 4);
  const seed = lead ? 3.17 : 1.35;
  for (let j = 0; j < TILE; j++) for (let i = 0; i < TILE; i++) {
    const x = (i + 0.5) / (TILE / 2) - 1, y = (j + 0.5) / (TILE / 2) - 1;
    const r = Math.hypot(x, y);
    const a = Math.atan2(y, x) + seed;
    const t = a + 0.022 * Math.sin(9 * a + 6 * r) + 0.009 * Math.cos(17 * a - 8 * r);
    const band = r - (0.52 + 0.045 * Math.sin(12 * a) + 0.02 * Math.sin(21 * t));
    const ridge = bell(band * 21);
    const fibres = Math.sin(41 * t + 3 * r) + 0.64 * Math.cos(73 * t - 5 * r)
      + 0.48 * Math.sin(111 * t + 19 * r);
    const cleft = bell(band * 6) * Math.max(0, Math.cos(28 * t + Math.sin(a * 11)));
    const gain = 0.31 * fibres - 0.67 * cleft + 0.31 * ridge + 0.15 * Math.cos(13 * a);
    const at = 4 * (j * TILE + i);
    bytes[at] = 128 + Math.round(95 * gain);
    bytes[at + 1] = Math.round(255 * ridge);
    bytes[at + 2] = 0;
    bytes[at + 3] = 255;
  }
  return bytes;
}

// The open eye mesh is skinned. Its model matrix alone would leave the
// optical axis behind on a head turn. Resolve after the final tracked pose.
export function eyeFrame(face, head) {
  const slot = face?.skeleton?.bones.indexOf(head) ?? -1;
  const bind = slot < 0 ? null : face.skeleton.boneInverses[slot].clone().multiply(face.bindMatrix);
  const matrix = new THREE.Matrix4(), rotation = new THREE.Matrix4();
  return uniform(new THREE.Matrix3()).onObjectUpdate(({ camera, object }, node) => {
    matrix.multiplyMatrices(camera.matrixWorldInverse, bind ? head.matrixWorld : object.matrixWorld);
    if (bind) matrix.multiply(bind);
    return node.value.setFromMatrix4(rotation.extractRotation(matrix));
  });
}

// Use each source's real direction, colour and power. The room lamp moves
// while the actors walk. The exterior return crosses sides during a cut.
export function eyeLight(source, head, exposure) {
  const L = new THREE.Vector3(), target = new THREE.Vector3(), axis = new THREE.Vector3();
  const direction = uniform(new THREE.Vector4()).onObjectUpdate(({ camera }, node) => {
    L.setFromMatrixPosition(source.matrixWorld);
    target.setFromMatrixPosition(source.isDirectionalLight ? source.target.matrixWorld : head.matrixWorld);
    L.sub(target);
    const distance = L.length();
    let attenuation = source.isDirectionalLight ? 1 : 1 / Math.max(1, distance ** source.decay);
    if (source.isSpotLight) {
      axis.setFromMatrixPosition(source.matrixWorld);
      target.setFromMatrixPosition(source.target.matrixWorld);
      axis.sub(target).normalize();
      const edge = Math.cos(source.angle), centre = Math.cos(source.angle * (1 - source.penumbra));
      attenuation *= THREE.MathUtils.smoothstep(axis.dot(L) / Math.max(distance, 0.001), edge, centre);
      if (source.distance > 0) attenuation *= Math.max(0, 1 - (distance / source.distance) ** 4) ** 2;
    }
    L.transformDirection(camera.matrixWorldInverse);
    const power = source.visible ? Math.min(1.3, exposure * attenuation * source.intensity) : 0;
    return node.value.set(L.x, L.y, L.z, power);
  });
  return direction;
}

export function applyEyeOptics(mat, { face, head, env, map, lead, open, xy, iris, upper, lower, blink }) {
  const field = new THREE.DataTexture(irisField(lead), TILE, TILE);
  field.name = 'Muster iris fibres';
  field.generateMipmaps = true;
  field.minFilter = THREE.LinearMipmapLinearFilter;
  field.magFilter = THREE.LinearFilter;
  field.needsUpdate = true;
  const basis = eyeFrame(face, head);
  const localView = transpose(basis).mul(positionViewDirection);
  const radius = 6;
  const q = iris.div(radius);
  const r2 = dot(q, q);
  const capXY = q.div(1.39);
  const cap = normalize(vec3(capXY, sqrt(dot(capXY, capXY).oneMinus().max(0.01))));
  const ray = V => {
    const through = refract(V.negate(), cap, float(1 / 1.376));
    return through.xy.div(through.z.negate().max(0.32));
  };
  // Keep the authored frontal gaze and limbus. Only off-axis views see
  // the displacement through the fluid between the cornea and the iris.
  const shift = ray(localView).sub(ray(vec3(0, 0, 1))).mul(r2.oneMinus().max(0)).mul(1.75);
  const inside = iris.add(shift);
  const distance = length(inside);
  const pupil = mix(lead ? 0.88 : 0.84, 1, smoothstep(1.4, 4.8, distance));
  const uv = inside.mul(pupil).mul(vec2(1, -1)).div(open ? 25.3 : 22).add(0.5).clamp(0.01, 0.99);
  const sample = texture(map, uv).rgb;
  const detail = texture(field, inside.sub(shift.mul(0.12)).div(2 * radius).add(0.5)).rg;
  const pigment = sample.mul(lead ? vec3(0.95, 0.88, 0.81) : vec3(0.43, 0.40, 0.37));
  const structure = detail.x.sub(0.5).mul(0.93).add(1);
  const colour = pigment.mul(structure).add(vec3(0.036, 0.021, 0.006).mul(detail.y));
  const ring = smoothstep(4.45, 5.63, distance);
  const white = smoothstep(5.31, 6.34, distance);
  const corners = smoothstep(4.8, 11.0, abs(xy.x));
  const sclera = mix(vec3(0.223, 0.223, 0.218), vec3(0.171, 0.108, 0.093), corners);
  const irisColour = colour.mul(mix(1, 0.61, ring));
  const contact = mix(0.30, 1, smoothstep(-0.55, 4.0, upper))
    .mul(mix(0.47, 1, smoothstep(-0.12, 1.45, lower))).mul(mix(1, 0.64, corners));
  const diffuse = mix(irisColour, sclera, white).mul(contact);

  // Light reaches a concave iris under a convex wet interface. Keep the
  // material specular low to avoid a second reflection from the iris.
  const globe = normalize(vec3(xy, 13));
  const corneal = smoothstep(0.62, 1.28, r2).oneMinus();
  const wet = normalize(basis.mul(mix(globe, cap, corneal)));
  const bowl = normalize(vec3(inside.mul(-0.049), 1));
  mat.normalNode = normalize(basis.mul(mix(globe, bowl, corneal)));
  mat.colorNode = diffuse;
  mat.ior = 1.376;
  mat.roughness = 0.42;
  mat.clearcoat = 0;
  mat.specularIntensity = 0.08;
  mat.envMapIntensity = 0.26;
  const R = reflect(positionViewDirection.negate(), wet);
  const fresnel = pow(dot(wet, positionViewDirection).clamp(0, 1).oneMinus(), 5).mul(0.978).add(0.022).min(0.12);
  const aa = length(fwidth(R)).mul(0.45).clamp(0.008, 0.22);
  const wetBand = lower.sub(0.25).div(fwidth(lower).mul(0.5).max(0.06).add(0.07));
  const water = exp(wetBand.mul(wetBand).negate()).mul(corners.oneMinus());
  const visible = smoothstep(-0.20, 0.75, upper).mul(smoothstep(-0.20, 0.65, lower)).mul(blink.oneMinus());
  // A bright opening fills more of the cornea than the key itself.
  // Use world up so the sky stays level when the camera rolls.
  // Keep the lower meniscus wet even between the small lamp highlights.
  let reflection = vec3(0);
  if (env.horizonU && env.nightU) {
    const sky = env.horizonU.mul(env.nightU.oneMinus()).mul(fresnel);
    const elevation = dot(R, cameraViewMatrix[1].xyz);
    const window = smoothstep(0.10, 0.43, elevation)
      .mul(smoothstep(0.70, 0.94, elevation).oneMinus()).mul(R.z.max(0));
    const aperture = smoothstep(0.08, 0.50, localView.z);
    reflection = sky.mul(window.mul(1.75).add(water.mul(2.5))).mul(aperture);
  }
  const lights = [[env.eyeKey, 0.43], [env.eyeBounce, 0.74], [env.eyeRoom, 0.37]];
  for (const [source, exposure] of lights) {
    if (!source || !head) continue;
    const light = eyeLight(source, head, exposure);
    const dir = light.xyz, power = uniform(source.color).mul(light.w);
    const d = length(R.sub(dir));
    const soft = exp(d.mul(d).mul(-10));
    const panel = smoothstep(float(0.114).sub(aa), aa.add(0.136), d).oneMinus();
    const shine = panel.mul(open ? 46 : 31).add(soft.mul(open ? 2.9 : 2.25)).mul(fresnel).mul(mix(0.26, 1, corneal));
    const film = water.mul(soft.mul(0.19).add(0.038));
    const localLight = transpose(basis).mul(dir);
    const arc = smoothstep(0.08, 0.5, dot(q, localLight.xy).negate()).mul(localLight.z.max(0));
    const focus = diffuse.mul(arc.mul(0.42)).mul(white.oneMinus());
    reflection = reflection.add(power.mul(focus.add(shine.add(film))));
  }
  mat.emissiveNode = diffuse.mul(0.14).add(reflection.mul(visible));
  mat.needsUpdate = true;
  return () => field.dispose();
}
