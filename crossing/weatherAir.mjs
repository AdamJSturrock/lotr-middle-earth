// Rain seen from a distance, the storm's shade on sky and land, and lightning inside the clouds.
// One full-screen step over the finished picture and its depth, used only while there is weather. The storm's
// place and shape on the ground follow stormCell() in allweather/storm-front.js, in TSL here.
import { THREE } from '../vendor/crossing-cf7c979f.mjs';
import { getVolumetricCloudTexture } from './volumetricClouds.mjs';

const {
  Fn, If, abs, dot, exp, float, length, max, min, mix, normalize, perspectiveDepthToViewZ, screenUV, select, sin,
  smoothstep, texture3D, uniform, vec2, vec3, vec4,
} = THREE.TSL;

/** Height of the cloud deck over the viewer, of a storm's dark columns, and the farthest rain worth adding up, in metres. */
const COLUMN = 430, CURTAIN = 1150, REACH = 15000;

export function createWeatherAir() {
  const U = {
    eye: uniform(new THREE.Vector3()), right: uniform(new THREE.Vector3()), up: uniform(new THREE.Vector3()), forward: uniform(new THREE.Vector3()),
    near: uniform(0.1), far: uniform(1000),
    axis: uniform(new THREE.Vector4()), timing: uniform(new THREE.Vector4()), fromOrigin: uniform(new THREE.Vector2()),
    steady: uniform(0), veil: uniform(new THREE.Color()), white: uniform(0),
    strike: uniform(new THREE.Vector4()), struck: uniform(new THREE.Vector4()), gain: uniform(1), night: uniform(0),
  };
  const noise = getVolumetricCloudTexture();

  // Local age of the storm at a place: 3 to 7 the gust, 9 to 22 the rain.
  const ageAt = Fn(([ground]) => {
    const rel = U.fromOrigin.add(ground).mul(U.timing.w);
    const side = dot(rel, vec2(U.axis.y.negate(), U.axis.x));
    return U.timing.x.sub(dot(rel, U.axis.xy)).add(sin(side.mul(0.68).add(U.timing.z)).mul(0.61)).add(sin(side.mul(2.08).sub(U.timing.z)).mul(0.24));
  });
  // Integral of smoothstep(a, b, x), as storm-front.js uses for its own travel.
  const area = (a, b, x) => {
    const u = x.sub(a).div(b - a).clamp(0, 1);
    return u.mul(u).mul(u).mul(u.mul(-0.5).add(1)).mul(b - a).add(max(x.sub(b), 0));
  };
  const shadeAt = (age) => smoothstep(1.2, 8.6, age).mul(smoothstep(18.5, 25, age).oneMinus()).mul(U.timing.y);

  /** Returns the scene's linear colour with the weather in front of it. */
  const node = (picture, depth) => Fn(() => {
    const ndc = vec2(screenUV.x.mul(2).sub(1), float(1).sub(screenUV.y.mul(2)));
    const leg = U.forward.add(U.right.mul(ndc.x)).add(U.up.mul(ndc.y));
    const stretch = length(leg), ray = leg.div(stretch).toVar();
    const d = depth.sample(screenUV).r.toVar();
    const sky = d.greaterThanEqual(1);
    const reach = select(sky, float(1e6), perspectiveDepthToViewZ(d, U.near, U.far).negate().mul(stretch)).toVar();
    const colour = picture.sample(screenUV).rgb.toVar();

    // Shade. The sky is read where the ray meets the cloud deck, the land where it stands.
    const deck = min(float(COLUMN).div(max(ray.y, 0.022)), REACH);
    const ground = ray.xz.mul(select(sky, deck, min(reach, 40000))).toVar();
    const grain = texture3D(noise, vec3(U.eye.xz.add(ground).mul(0.00019), 0.37).xzy).level(0).toVar();
    If(U.timing.y.greaterThan(0.001), () => {
      const age = ageAt(ground).toVar();
      const shade = shadeAt(age);
      // The shelf: a ragged darker lip that leads the rain in.
      const lip = smoothstep(4.6, 7.2, age.add(grain.r.mul(1.6))).mul(smoothstep(8.2, 11, age).oneMinus()).mul(U.timing.y);
      const amount = select(sky, shade.mul(0.5).add(lip.mul(0.24)), shade.mul(0.46));
      // A night sky has little light left to take. Keep the land readable under the storm.
      colour.mulAssign(mix(vec3(1), vec3(0.94, 1, 1.05), shade).mul(amount.mul(U.night.mul(-0.65).add(1)).oneMinus()));
    });

    // Falling water between the viewer and the picture. The steady part fills the air evenly.
    const reachUp = (height) => min(reach, select(ray.y.greaterThan(0.0005), float(height).div(max(ray.y, 0.0005)), float(REACH))).min(REACH);
    const tau = reachUp(COLUMN).mul(U.steady).toVar(), heavy = float(0).toVar();
    If(U.timing.y.greaterThan(0.001), () => {
      // Between two points on a ray the storm's age changes almost evenly, so each stretch of the rain band adds up
      // in closed form. Four short stretches near the viewer and long ones beyond: no dither, no banding.
      const path = reachUp(CURTAIN).toVar(), past = (x) => area(9, 11.8, x).sub(area(18.1, 22.4, x));
      const marks = [0, 0.05, 0.14, 0.3, 0.56, 1];
      let before = ageAt(ray.xz.mul(0)).toVar(), sumBefore = past(before).toVar();
      for (let i = 1; i < marks.length; i++) {
        const after = ageAt(ray.xz.mul(path.mul(marks[i]))).toVar(), sumAfter = past(after).toVar();
        const change = after.sub(before).toVar();
        const even = smoothstep(9, 11.8, after).sub(smoothstep(18.1, 22.4, after));
        const wet = select(abs(change).lessThan(0.02), even, sumAfter.sub(sumBefore).div(select(abs(change).lessThan(0.02), float(1), change)));
        // Shafts hang from the deck: lumps across the ground, nearly constant down the column.
        const at = ray.xz.mul(path.mul((marks[i - 1] + marks[i]) / 2)).add(U.eye.xz);
        const broad = texture3D(noise, vec3(at.x.mul(0.00021), 0.21, at.y.mul(0.00021))).level(0);
        const fine = texture3D(noise, vec3(at.x.mul(0.00083), ray.y.mul(0.3).add(0.6), at.y.mul(0.00083))).level(0);
        const strand = smoothstep(0.24, 0.78, broad.r.mul(0.66).add(fine.g.mul(0.34))).mul(1.5).add(0.22);
        heavy.addAssign(wet.max(0).mul(strand).mul(path.mul(marks[i] - marks[i - 1])));
        before = after;
        sumBefore = sumAfter;
      }
      // Even the thickest shaft lets a little of what is behind it through.
      heavy.mulAssign(U.timing.y.mul(0.00055));
      heavy.assign(heavy.negate().exp().oneMinus().mul(U.night.mul(-1.2).add(2.1)));
      tau.addAssign(heavy);
    });
    // The column is darkest under the cloud and lighter where it reaches the ground.
    const lifted = smoothstep(-0.02, 0.2, ray.y);
    const inside = mix(mix(float(0.54), float(0.36), lifted), float(1.15), U.night);
    const veil = U.veil.mul(mix(float(1), inside, heavy.div(tau.add(0.001)).clamp(0, 1)))
      .mul(mix(vec3(1), vec3(1.1, 1.1, 1.12), U.white));
    colour.assign(mix(veil, colour, exp(tau.negate())));

    // Light inside the cloud around the top of the channel, broken up by the cloud's own lumps.
    If(U.strike.w.greaterThan(0.0005), () => {
      const c = dot(ray, normalize(U.strike.xyz.sub(U.eye))).sub(1);
      const lumps = smoothstep(0.2, 0.85, grain.a.mul(0.55).add(grain.g.mul(0.45))).mul(1.5).add(0.25);
      const halo = exp(c.mul(95)).mul(1.25).add(exp(c.mul(11)).mul(0.34)).mul(U.strike.w);
      const lit = colour.mul(vec3(1.9, 2.15, 2.7)).mul(U.gain).add(vec3(0.034, 0.042, 0.062)).mul(halo);
      colour.addAssign(lit.mul(select(sky, lumps, float(0.32))));
      // The land near the foot of the bolt.
      const foot = ray.mul(reach).add(U.eye).sub(U.struck.xyz);
      const near = exp(dot(foot, foot).mul(U.struck.w).negate());
      colour.addAssign(select(sky, vec3(0), colour.mul(vec3(1.5, 1.7, 2.1)).mul(near).mul(U.strike.w).mul(U.gain)));
    });
    return vec4(max(colour, vec3(0)), 1);
  })();

  const forward = new THREE.Vector3();
  return {
    uniforms: U, node,
    /** `night` (0 to 1) lets a flash count for more when there is little else to see by. */
    update(camera, weather, veil, night = 0) {
      const e = camera.matrixWorld.elements, tan = Math.tan(camera.fov * Math.PI / 360) / camera.zoom;
      U.eye.value.set(e[12], e[13], e[14]);
      U.right.value.set(e[0], e[1], e[2]).multiplyScalar(tan * camera.aspect);
      U.up.value.set(e[4], e[5], e[6]).multiplyScalar(tan);
      U.forward.value.copy(forward.set(-e[8], -e[9], -e[10]));
      U.near.value = camera.near;
      U.far.value = camera.far;
      const p = weather.front;
      if (p) {
        U.axis.value.set(p.axisX, p.axisZ, p.originX, p.originZ);
        U.timing.value.set(p.phase, p.weight * weather.cover, p.twist, p.scale);
        U.fromOrigin.value.set(e[12] - p.originX, e[14] - p.originZ);
      } else U.timing.value.set(0, 0, 0, 0);
      U.gain.value = 1 + 1.6 * night;
      U.night.value = night;
      U.steady.value = weather.air * 0.00023;
      U.white.value = weather.whiteness;
      U.veil.value.copy(veil);
      const hit = weather.strike;
      U.strike.value.w = hit ? hit.glow : 0;
      if (hit?.source) {
        const s = hit.source;
        U.strike.value.set(s.cloudX, s.cloudY, s.cloudZ, hit.glow);
        U.struck.value.set(s.x, s.y, s.z, 1 / Math.max(300, (s.cloudY - s.y) * 0.9) ** 2);
      }
    },
  };
}
