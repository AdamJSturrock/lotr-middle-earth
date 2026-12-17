// A tangent plane fixed to the sky. One drawing unit is the full height of
// the 10-degree view through the centre of the slit.
import { geometry, reflectedFire, socket } from './atlasModels.mjs';
import { THREE } from '../vendor/crossing-cf7c979f.mjs';

const { Fn, abs, atan, dot, exp, float, floor, fract, fwidth, length, max, min,
  mix, sin, smoothstep, texture, uniform, uv, vec2, vec3, vec4 } = THREE.TSL;
const WIDTH = 3.2, HEIGHT = 2.26;
const IRIS = .128, EYE_UV_SPAN = 5;
const FRAME = 2 * Math.tan(5 * Math.PI / 180);

// The tower is 1.45 km high at a map distance of ~720 km. The iris is
// ~.114 km across. Its unassisted angular width is smaller than a pixel.
// A faint glint can grow to a few pixels while the viewer holds the bearing.
const naturalScale = .114 / Math.hypot(667, 272) / (.28 * FRAME);
export function visionScale(focus, push, hint, aspect) {
  const glint = naturalScale + .045 * hint;
  const close = Math.max(6.9, Math.min(10, aspect / .265));
  return glint + (1 - glint) * focus + (close - 1) * push;
}

// Bake a periodic turbulence field once. R is billow density, G broken
// crests, B small-scale erosion and A independent seeds for the updraught.
function ashField() {
  const size = 256, data = new Uint8Array(size * size * 4);
  let seed = 0x241b3;
  const random = () => {
    seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0;
    return seed / 4294967296;
  };
  const grid = Float32Array.from({ length: size * size }, random);
  const lerp = (a, b, t) => a + (b - a) * t;
  for (let y = 0, i = 0; y < size; y++) for (let x = 0; x < size; x++, i += 4) {
    let cloud = 0, ridges = 0, grit = 0, weight = .42;
    for (let n = 8; n <= size; n *= 2) {
      const u = x * n / size, v = y * n / size;
      const a = u | 0, b = v | 0, c = (a + 1) % n, d = (b + 1) % n;
      const t = u - a, s = v - b;
      const f = t * t * (3 - 2 * t);
      const h = lerp(lerp(grid[b * n + a], grid[b * n + c], f),
        lerp(grid[d * n + a], grid[d * n + c], f), s * s * (3 - 2 * s));
      cloud += weight * h;
      ridges += weight * (1 - Math.abs(2 * h - 1));
      if (n >= 64) grit += h * (32 / n);
      weight *= .6;
    }
    data[i] = cloud * 254;
    data[i + 1] = ridges * 254;
    data[i + 2] = grit * 290;
    data[i + 3] = random() * 256;
  }
  const field = new THREE.DataTexture(data, size, size);
  field.wrapS = field.wrapT = THREE.RepeatWrapping;
  field.magFilter = THREE.LinearFilter;
  field.minFilter = THREE.LinearMipmapLinearFilter;
  field.generateMipmaps = true;
  field.needsUpdate = true;
  return field;
}

// Same animated source in the distant vision and between the actual horns.
function eyeColour(eye, field, time) {
  // Adapted from https://www.shadertoy.com/view/33cSW2
  // The two moving polar bands from the supplied 33cSW2 shader now
  // follow the lid contours. Subtract a vertically offset circle on
  // either side of the equator, so the corners meet in points.
  const noise = at => texture(field, at);
  const fade = (a, b, v) => smoothstep(a, b, v).oneMinus();
  const px = fwidth(eye.y).max(.001);
  const x = eye.x, ax = abs(x);
  const y = eye.y.sub(x.mul(.036)).add(sin(time.mul(.73)).mul(.012));
  const flow = noise(eye.mul(vec2(.47, .68)).sub(vec2(time.mul(.054), time.mul(.102))));
  const detail = noise(eye.mul(1.63).sub(vec2(time.mul(.16), time.mul(.23))).add(flow.rg.mul(.31)));
  const churn = flow.r.sub(.49).mul(.17).add(detail.r.sub(.48).mul(.088));
  const ay = abs(y.add(churn.mul(.6)));
  const boundary = length(vec2(x, ay.add(.72))).sub(1.31);
  const distance = boundary.add(churn.mul(.45));
  const radial = length(vec2(x, y.mul(1.07)));
  const theta = atan(y.add(.000001), x).div(2 * Math.PI);
  // Curl the fibres as they rise. Integral turn counts join both sides
  // of the atan seam, including in the much brighter filament layer.
  const twist = flow.r.sub(.5).mul(.056).add(detail.r.sub(.5).mul(.012));
  const polar = (r, n, speed) => noise(vec2(radial.mul(r).sub(time.mul(speed)), theta.add(twist).mul(n)));
  const a = polar(.4, 4, .1), b = polar(.6, 7, .2), c = polar(.2, 3, .1);
  const streak = a.r.mul(.46).add(b.r.mul(.33)).add(c.r.mul(.21));
  const flare = streak.sub(.49).mul(.40).add(churn);
  const rim = distance.add(flare);
  const thread = (d, w) => fade(0, px.add(w), abs(d));
  const rays = smoothstep(.26, .74, streak.add(b.b.sub(.5).mul(.25)));
  const torn = fade(-.04, .18, rim);
  const hot = thread(rim, .132).add(thread(rim.add(.108), .087).mul(.65));
  const wisps = thread(rim.add(detail.g.sub(.5).mul(.17)), .026);
  const flame = thread(distance.add(flare.mul(1.8)), .21);

  // A pointed pupil with a live, ragged incandescent edge. The region
  // just outside it stays dark enough to see the individual fibres.
  const halfLength = float(.39).add(sin(time.mul(1.65)).mul(.014));
  const fy = abs(y).div(halfLength);
  const halfWidth = float(.091).add(sin(time.mul(1.33)).mul(.003));
  const slit = abs(x.sub(y.mul(.048)).add(churn.mul(.073)))
    .sub(halfWidth.mul(float(1).sub(fy.mul(fy)))).add(streak.sub(.5).mul(.026));
  const pupil = fade(px.mul(-.3), px.add(.006), slit);
  const lining = thread(slit.add(flare.mul(.09)), .044).mul(fade(.34,.51,ay));

  // Branching discharges reach the horns in short unequal pulses.
  const sign = smoothstep(-.01, .01, x);
  const lane = vec2(ax.mul(.92), time.mul(.45).add(sign.mul(.53)));
  const jitter = noise(lane).r.sub(.5).mul(.29).add(noise(lane.mul(3.7)).r.sub(.5).mul(.075));
  const bridge = smoothstep(.39, .79, ax).mul(fade(1.03, 1.29, ax));
  const path = y.add(jitter).sub(ax.sub(.82).mul(.38));
  const spark = thread(path, .012).add(thread(path.add(ax.sub(.78).mul(1.12)).add(churn), .008));
  const pulse = smoothstep(.23, .96, sin(time.mul(7.3).add(sign.mul(3.7))).add(detail.g.mul(.31)));
  const arcs = spark.mul(bridge).mul(pulse);

  const core = rays.mul(rays).mul(1.1).add(detail.r.mul(.32)).mul(torn);
  const energy = core.add(hot.mul(rays.add(.41))).add(flame.mul(.43))
    .add(wisps.mul(.86)).add(lining.mul(rays.add(.56)).mul(1.9)).add(arcs.mul(2.3));
  const heat = energy.mul(.76).clamp(0, 3);
  // Deep coals, red-orange flame, then gold. Only the narrowest strands
  // reach white heat. Work in linear light before the scene grade.
  const flameColor = vec3(heat.mul(heat).mul(2.12).add(.093),
    heat.pow(3).mul(.24).add(.006), heat.pow(4).mul(.009).add(.0009));
  const radiance = mix(flameColor, vec3(.012, .002, .0007), pupil);
  const coverage = max(torn, max(arcs, flame.mul(.78))).clamp(0, 1);
  const halo = exp(dot(eye, eye).mul(-1.04)).mul(.54);
  return {
    radiance: radiance.add(vec3(1, .22, .025).mul(halo).mul(coverage.oneMinus())),
    coverage: max(coverage, halo),
  };
}

export function createTowerEye(time) {
  const field = ashField();
  const mat = new THREE.MeshBasicNodeMaterial({
    transparent: true, side: THREE.DoubleSide, depthWrite: false, fog: false,
  });
  mat.colorNode = Fn(() => {
    const q = uv().sub(.5).mul(EYE_UV_SPAN);
    const { radiance, coverage } = eyeColour(q, field, time);
    return vec4(radiance, coverage);
  })();
  mat.addEventListener('dispose', () => field.dispose());
  return new THREE.Mesh(new THREE.PlaneGeometry(.18, .18), mat);
}

function horizonColour(field, time, strength, rush, stormMix) {
  return Fn(() => {
    const p = uv().sub(.5).mul(vec2(WIDTH, HEIGHT));
    const x = p.x, y = p.y;
    const noise = at => texture(field, at);
    const falloff = v => exp(dot(v, v).negate());
    const fade = (a, b, v) => smoothstep(a, b, v).oneMinus();
    const pixel = fwidth(y).max(.0001);
    // Signed-distance coverage, preserving fractional energy on fine lines.
    const edge = d => {
      const w = fwidth(d).max(pixel).mul(.65);
      return fade(w.negate(), w, d);
    };
    const thread = (d, radius) => {
      const w = fwidth(d).max(pixel);
      return fade(max(0, float(radius).sub(w.mul(.6))), float(radius).add(w.mul(.6)), abs(d))
        .mul(min(1, float(radius).mul(2).div(w)));
    };

    // Wind shears the rising ash above the vent. Two speeds keep the bright
    // undersides rolling independently of the cold upper cloud bank.
    const wind = vec2(time.mul(.012), time.mul(-.019));
    const billow = noise(p.mul(vec2(.57, .94)).add(wind));
    const curl = billow.rg.sub(.5);
    const smoke = noise(p.mul(vec2(1.34, 2.1)).add(curl.mul(.26)).add(wind.mul(1.65)));
    const grain = noise(p.mul(2.8).add(wind.mul(2.3)));
    const ash = billow.r.mul(.54).add(smoke.r.mul(.32)).add(grain.g.mul(.14));
    const drift = p.add(curl.mul(.27)).add(smoke.rg.sub(.5).mul(.095));
    const bank = falloff(drift.add(vec2(.03, .09)).mul(vec2(1.25, 2.85)));
    const vent = vec2(x.sub(.43), y.add(.076));
    const column = falloff(vec2(drift.x.sub(.43).add(y.mul(.38)).mul(5.6), drift.y.mul(2.6)));
    const heat = bank.mul(.52).add(column.mul(.46)).mul(smoothstep(.23, .76, ash));
    const underlight = smoothstep(.39, .71, smoke.g).mul(heat);
    const sky = vec3(.026, .031, .044).mul(ash.add(.48))
      .add(vec3(.52, .095, .014).mul(heat))
      .add(vec3(.38, .14, .026).mul(underlight))
      .add(vec3(.68, .16, .018).mul(falloff(vent.mul(vec2(7, 12)))));

    // Short double strokes wander between cells and die away in the ash.
    const cycle = time.mul(.153).add(.37);
    const phase = fract(cycle);
    const flash = fade(.002, .022, abs(phase.sub(.09)))
      .add(fade(.001, .009, abs(phase.sub(.122))).mul(.62));
    const cell = sin(floor(cycle).mul(53.7)).mul(.49).sub(.21);
    const crack = noise(vec2(y.mul(1.64), cell));
    const bolt = x.sub(cell).add(y.mul(.29)).add(crack.r.sub(.5).mul(.17))
      .add(crack.b.sub(.45).mul(.031));
    const charge = flash.mul(falloff(vec2(x.sub(cell).mul(4), y.sub(.1).mul(4.9))));
    const storm = sky.add(vec3(.72, .49, .3).mul(charge)
      .mul(thread(bolt, .0012).add(ash.mul(.42))));

    // Three independent skylines. The caldera breaks the steeper cone,
    // whose lava channels fan out and vanish behind the nearer foothills.
    const ridge = noise(vec2(x.mul(.71), .73));
    const scree = noise(vec2(x.mul(2.5), .12));
    const rock = noise(p.mul(vec2(3.1, 1.38)));
    const teeth = scree.g.sub(.5).mul(.063).add(scree.b.sub(.45).mul(.029));
    const farY = ridge.r.sub(.5).mul(.55).add(teeth).sub(.27)
      .add(falloff(vec2(x.add(.53).mul(5), 0)).mul(.12));
    const far = edge(y.sub(farY));
    const lip = abs(vent.x).sub(.048);
    const slope = max(lip.mul(.84), lip.mul(-.58)).sub(teeth.mul(.72));
    const cone = edge(vent.y.add(slope));
    const nearY = ridge.g.sub(.5).mul(.23).sub(.46).add(teeth.mul(.56))
      .add(falloff(vec2(x.mul(7), 0)).mul(.081));
    const near = edge(y.sub(nearY));
    const rockLight = rock.g.mul(.65).add(rock.b.mul(.35));
    const hills = mix(storm, vec3(.065, .047, .05).mul(rockLight.add(.61)), far);
    const channel = noise(vec2(vent.y.mul(1.8), .38));
    const flow = vent.x.add(channel.r.sub(.5).mul(.052)).add(channel.b.sub(.45).mul(.014));
    const run = (start, tilt, width) => thread(flow.sub(start).add(vent.y.mul(tilt)), width);
    const lava = run(-.031, -.76, .0019).add(run(.011, .24, .0025)).add(run(.037, .65, .0014))
      .mul(smoothstep(.24, .65, rockLight)).mul(smoothstep(-.34, -.04, vent.y));
    const crater = falloff(vent.mul(vec2(17, 31)));
    const basalt = vec3(.025, .019, .025).mul(rockLight.add(.56))
      .add(vec3(.93, .175, .016).mul(lava.mul(.74).add(crater.mul(.68))));
    const terrain = mix(mix(hills, basalt, cone), vec3(.014, .015, .021).mul(rockLight.add(.5)), near);

    const q = p.div(IRIS);
    const glow = falloff(p.mul(vec2(4.7, 5.2)));
    const { radiance, coverage } = eyeColour(q, field, time);
    const background = terrain.add(vec3(.25, .039, .002).mul(glow));

    const dust = p.mul(vec2(24, 19)).add(vec2(time.mul(.37), time.mul(-1.06)));
    const seed = noise(floor(dust).add(.5).div(256)).level(0);
    const offset = fract(seed.rb.mul(vec2(13.37, 17.21))).mul(.68).add(.16);
    const spark = length(fract(dust).sub(offset).mul(vec2(1, .52)));
    const emberWidth = max(.044, pixel.mul(18));
    const embers = fade(.009, emberWidth, spark).mul(float(.044).div(emberWidth))
      .mul(smoothstep(.84, .99, seed.a))
      .mul(bank).mul(sin(time.mul(4).add(seed.b.mul(34))).mul(.38).add(.62));
    // A short radial smear during the acceleration only. Sample rays in the
    // same polar frame as the iris so the streaks converge on the pupil.
    const theta = atan(p.x, p.y.add(.000001));
    const ray = noise(vec2(theta.mul(5 / Math.PI), length(p).mul(.26).sub(time.mul(.55))));
    const rushLight = smoothstep(.26, .78, ray.r).mul(rush).mul(smoothstep(.045, .23, length(p)));
    const rgb = background.add(vec3(.76, .21, .026).mul(embers))
      .add(vec3(1.8, .52, .105).mul(rushLight));

    const haze = max(bank.mul(.94), column.mul(.88)).add(ash.sub(.48).mul(.22));
    const solid = max(far, max(cone, near));
    const density = max(solid, max(glow, smoothstep(.03, .83, haze)));
    // Bound the displacement so even the outermost turbulence reaches
    // zero alpha before a physical edge of the quad can enter view.
    const feather = abs(mix(p, drift, .5));
    const border = fade(.82, 1.49, feather.x).mul(fade(.54, 1.02, feather.y));
    // Composite in linear light. At hand-off only the same transparent
    // iris is present. Let the storm fill in behind it as the rush builds.
    const behind = density.mul(border).mul(stormMix).mul(coverage.oneMinus());
    const alpha = coverage.add(behind);
    const composite = radiance.mul(coverage).add(rgb.mul(behind)).div(alpha.max(.00001));
    return vec4(composite, alpha.mul(strength));
  })();
}

export function createHorizon(scene, camera, clock, direction) {
  const field = ashField();
  const strength = uniform(0), rush = uniform(0), stormMix = uniform(1);
  const socketRay = new THREE.Vector3(), worldScale = new THREE.Vector3();
  let hiddenEye = null;
  function restoreEye() {
    if (hiddenEye) hiddenEye.visible = true;
    hiddenEye = null;
  }
  const ray = new THREE.Vector3();
  const material = new THREE.MeshBasicNodeMaterial({
    transparent: true, depthTest: false, depthWrite: false, fog: false,
  });
  material.colorNode = horizonColour(field, clock, strength, rush, stormMix);
  const plane = new THREE.Mesh(new THREE.PlaneGeometry(WIDTH, HEIGHT), material);
  plane.name = 'Muster horizon';
  // This is the vision overlay. The physical tower still uses scene depth.
  plane.renderOrder = 10000;
  // Layer 30 is also visible on its own during the full-frame rush.
  plane.layers.enable(30);
  plane.visible = false;
  scene.add(plane);
  let controller, tower;
  async function loadTower() {
    controller = new AbortController();
    try {
      const geo = await geometry('barad', controller.signal);
      if (controller.signal.aborted) return geo.dispose();
      const stone = new THREE.MeshBasicNodeMaterial({ fog: false, transparent: true, depthTest: false, depthWrite: false });
      const { normalLocal, positionLocal } = THREE.TSL;
      const rim = dot(normalLocal, vec3(.71,.46,.55)).max(0);
      const basalt = vec3(.003,.003,.007).add(vec3(.036,.032,.04).mul(rim));
      const veil = smoothstep(.776,.862,positionLocal.y).mul(strength);
      stone.colorNode = vec4(basalt.add(reflectedFire(clock)), veil);
      tower = new THREE.Mesh(geo, stone);
      tower.renderOrder = plane.renderOrder + 1;
      // The measured eye radius is .036 of the mesh height. Move the
      // model 22% closer than the sky, keeping that angular size constant.
      tower.scale.setScalar(IRIS / .036 * .78);
      tower.visible = false;
      plane.add(tower);
    } catch (e) {
      if (!controller.signal.aborted) console.warn('Horizon tower unavailable', e);
    }
  }

  return {
    drawImmersed(draw) {
      const mask = camera.layers.mask;
      camera.layers.set(30);
      try { draw(); } finally { camera.layers.mask = mask; }
    },
    update(value, enabled, push = 0, speed = 0, hint = 0, sight = direction, towerEye = null) {
      restoreEye();
      // Use the actual landmark through the optical zoom. The sky tower
      // is only a proxy for a landmark outside the streamed world.
      const local = !!towerEye;
      plane.visible = enabled && (local ? push > 0 : value > 0 || hint > 0);
      if (tower) tower.visible = plane.visible && !local && value > 0;
      if (!plane.visible) return;
      rush.value = speed;
      camera.getWorldDirection(ray);
      plane.quaternion.copy(camera.quaternion);
      const { clamp, smoothstep, lerp } = THREE.MathUtils;
      const lens = 2 * Math.tan(camera.getEffectiveFOV() * Math.PI / 360);
      const magnification = Math.max(1, lens / FRAME);
      let scale;
      if (local) {
        // Project the real socket and the exact UV footprint used by
        // createTowerEye. Replace only that quad, never the fortress.
        towerEye.getWorldPosition(socketRay).sub(camera.position);
        const range = socketRay.length();
        if (range > 0) socketRay.multiplyScalar(1 / range);
        towerEye.getWorldScale(worldScale);
        const radius = towerEye.geometry.parameters.width * worldScale.x / EYE_UV_SPAN;
        const start = radius / (Math.max(camera.near, range) * FRAME * IRIS);
        const end = visionScale(1, 1, 0, camera.aspect) * magnification;
        const align = smoothstep(push, 0, .55);
        scale = lerp(start, Math.max(start, end), push);
        ray.lerp(socketRay, 1 - align).normalize();
        stormMix.value = smoothstep(push, 0, .44);
        strength.value = 1;
        if (towerEye.visible) {
          hiddenEye = towerEye;
          towerEye.visible = false;
        }
      } else {
        scale = visionScale(value, push, hint, camera.aspect) * lerp(1, magnification, clamp(push, 0, 1));
        ray.lerp(sight, 1 - value).normalize();
        stormMix.value = 1;
        strength.value = value + .20 * hint * (1 - value);
        if (!controller && hint > .1) void loadTower();
      }
      const distance = camera.far * .94 / Math.max(1, scale);
      camera.getWorldPosition(plane.position).addScaledVector(ray, distance);
      plane.scale.setScalar(distance * FRAME * scale);
      if (tower?.visible) {
        tower.position.copy(socket).multiplyScalar(-tower.scale.x);
        tower.position.z += .22 / (FRAME * scale);
      }
    },
    dispose() {
      restoreEye();
      controller?.abort();
      tower?.geometry.dispose();
      tower?.material.dispose();
      plane.removeFromParent();
      plane.geometry.dispose();
      material.dispose();
      field.dispose();
    },
  };
}
