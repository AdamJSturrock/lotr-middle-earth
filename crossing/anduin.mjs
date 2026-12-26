// Local Anduin surface. The water is the terrain itself, so the rapids
// cannot float above a new terrain ring or flicker against a second mesh.
import { THREE } from '../vendor/crossing-cf7c979f.mjs';
import { LANDMARK_TERRACES } from './middleEarthTerrain.mjs';

const { Fn, If, abs, dot, length, max, mix, mx_noise_float, normalize,
  positionWorld, smoothstep, vec2, vec3, vec4 } = THREE.TSL;

const channel = LANDMARK_TERRACES.osgiliath;
export const bridge = Object.freeze({ span: 400, piers: 7, pierWidth: 15, cutwaterOffset: 14.5 });
const spacing = bridge.span / (bridge.piers - 1);
const halfWidth = channel.channelWidth / 2;

// The terrain grid has 24 m cells. Reconstruct the actual bank between
// samples, and hand it back to the atlas before the engineered reach ends.
export function anduinReach({ camDist, footprint, clock, nightU, viewDir, sunDir, sampledWater }) {
  const offset = positionWorld.xz.sub(vec2(channel.x, channel.z));
  const across = vec2(channel.eastX, channel.eastZ);
  const along = vec2(-channel.eastZ, channel.eastX);
  const u = dot(offset, across), v = dot(offset, along);
  const bank = abs(u).sub(halfWidth);
  const fade = (a, b, x) => smoothstep(a, b, x).oneMinus();
  const distance = length(offset);
  const near = fade(1100, 2700, camDist);
  const bankMask = fade(channel.radius * .72, channel.radius, distance)
    .mul(near).mul(fade(14, 24, bank));
  // The water colour and current carry on past the quays, but let the
  // streamed river dictate the shoreline as soon as it begins to bend.
  const reach = fade(650, 3100, distance).mul(near);
  const fine = fade(.22, 1.1, footprint);

  // Keep procedural detail inside the river. Evaluate screen derivatives
  // above the branch to keep them in uniform control flow on WebGPU.
  const surface = Fn(() => {
    const result = vec4(0).toVar('anduinSurface');
    const detail = fine.toVar();
    If(reach.greaterThan(0).and(bankMask.greaterThan(0).or(sampledWater.greaterThan(0))), () => {
      // Advect the long streaks with the current. Slower cross-ripples
      // break them up, with a separate phase on each side of each pier.
      const flow = v.sub(clock.mul(2.7));
      const swell = mx_noise_float(vec2(u.mul(.105), flow.mul(.048)));
      const curl = mx_noise_float(vec2(u.mul(.28), flow.mul(.16)).add(swell));
      const ripple = mx_noise_float(vec2(u.mul(.78), v.sub(clock.mul(1.7)).mul(1.32)).add(curl)).mul(detail);
      const fleck = mx_noise_float(vec2(u.mul(2.1), flow.mul(1.16)).add(curl.mul(2.5))).mul(detail);
      const grain = ripple.mul(.45).add(fleck.mul(.75));
      const edge = bank.add(swell.mul(1.6)).add(curl.mul(.6)).add(grain.mul(.35));

      // Fold into the nearest bay. The square ends of the cutwaters
      // split the flow into two widening, wandering shear layers.
      const x = u.sub(u.div(spacing).round().mul(spacing));
      const tip = bridge.cutwaterOffset + bridge.pierWidth / 2;
      const contact = max(abs(x).sub(bridge.pierWidth / 2), abs(v).sub(tip));
      const lap = fade(.12, 2.6, contact.add(grain).add(curl.mul(.64)));
      const tail = v.sub(tip).max(0);
      const width = tail.mul(.105).add(1.4);
      const eddy = abs(x.add(swell.mul(3.4)).add(curl.mul(2.3))).sub(tail.mul(.09).add(7.5));
      const wake = fade(0, width, abs(eddy)).mul(smoothstep(10, 27, v)).mul(fade(28, 122, v));
      const froth = smoothstep(-.22, .54, curl.add(grain.mul(.9)).add(swell.mul(.25)));
      const shore = fade(0, 2.2, abs(edge.add(1.1))).mul(bankMask);
      const foam = lap.mul(froth.mul(.83).add(.14)).add(wake.mul(froth).mul(.68))
        .add(shore.mul(froth).mul(.46)).min(1).mul(fade(.5, 3, footprint));

      // Sky breaks into shards on the moving face. Dim it under the
      // bridge and close to stone, where the sky is occluded.
      const chop = grain.mul(.14).add(curl.mul(.085)).add(swell.mul(.055));
      const n = normalize(vec3(chop, 1, ripple.mul(.21).sub(chop.mul(.35))));
      const grazing = dot(n, viewDir).clamp(0, 1).oneMinus().pow(3.5);
      const glint = dot(n, normalize(sunDir.add(viewDir))).max(0).pow(148).mul(smoothstep(0, .18, sunDir.y));
      // Project the reflected ray onto the nearest cutwater. A softened
      // slab intersection gives rippled dark silhouettes without a scene
      // copy, a second camera or screen-edge clipping.
      const ray = n.mul(dot(n, viewDir).mul(2)).sub(viewDir);
      const dir = vec2(dot(ray.xz, across), dot(ray.xz, along));
      const inv = THREE.TSL.step(vec2(0), dir).mul(2).sub(1).div(abs(dir).max(.0001));
      const toPier = vec2(x, v).negate().mul(inv);
      const extent = vec2(bridge.pierWidth / 2, tip).mul(abs(inv));
      const enter = toPier.sub(extent), exit = toPier.add(extent);
      const travel = max(enter.x, enter.y).max(0);
      const hit = smoothstep(-1, 1, exit.x.min(exit.y).sub(travel))
        .mul(fade(11, 21, travel.mul(ray.y.max(0))))
        .mul(fade(8, 30, travel)).mul(fade(22, 32, abs(x)));
      const shade = fade(0, 11, contact.add(curl.mul(2))).mul(.54)
        .add(fade(4, 29, abs(v)).mul(.21)).add(smoothstep(-15, 0, edge).mul(.22).mul(bankMask));
      const water = mix(vec3(.021, .066, .069), vec3(.084, .119, .086), smoothstep(-32, 0, edge).mul(bankMask));
      const sky = mix(vec3(.32, .405, .46), vec3(.056, .044, .033), hit);
      const reflected = mix(water, sky, grazing.mul(.73))
        .mul(swell.mul(.25).add(curl.mul(.22)).add(grain.mul(.19)).add(1))
        .add(glint.mul(.64)).mul(shade.oneMinus());
      const radiance = mix(reflected, vec3(.57, .66, .62), foam)
        .mul(mix(1, .075, nightU));
      result.assign(vec4(radiance, edge));
    });
    return result;
  })();

  const water = mix(sampledWater, fade(-.8, .7, surface.w), bankMask);
  const wet = bankMask.mul(fade(0, 9, surface.w)).mul(water.oneMinus());
  return { reach, water, wet, radiance: surface.rgb };
}
