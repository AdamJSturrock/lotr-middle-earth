// AllWeatherJS's complete sky, as a lab option to compare with ours (`?sky=allweather`). Nothing imports this file
// unless that option is on.
//
// Ported from https://github.com/maxliebscher/AllWeatherJS at commit 4876307 (MIT, see allweather-LICENSE.txt):
// src/sky.js, src/clouds/{sky,history,shadows,lens,field}.js and src/gpu/{index,volume}.js, against this world's own
// Three.js bundle. The shaders are translated ahead of time (skyAllWeatherWgsl.mjs); the noise, the solar tables and
// the coverage map are the library's files under allweather/. What is ours is the mapping in `update`: this world's
// sun, hour, cloud slider and weather in, the library's colour model out.
import { THREE as T } from '../vendor/crossing-cf7c979f.mjs';
import { prepareSky, checkFields } from './allweather/prepare.js';
import { writeStormUniforms } from './allweather/storm-front.js';
import { volumeWidth } from './allweather/clouds/noise.js';
import { cloudBase } from './allweather/weather/column.js';
import { coverageMap } from './allweather/weather/coverage.js';
import { airSize, directTint } from './allweather/weather/solar-air.js';
import { skyPasses } from './skyAllWeatherWgsl.mjs';

const { cameraWorldMatrix, positionLocal, sampler, texture, texture3D, uniform, uv, vec4, wgslFn } = T.TSL;

/** Their demo shows this radiance through ACES at 0.846. Ours goes through ACES at 1.08, so it is scaled to match. */
export const SKY_EXPOSURE = 0.78;
/** Viewer heights given to the clouds. The deck's base stays 267 to 305 m overhead, near our own 340 to 480 m. */
export const EYE_RANGE = Object.freeze([1.7, 40]);

const SETTINGS = {
  low: { height: 216, steps: 24, lights: 3 },
  medium: { height: 432, steps: 48, lights: 5 },
  high: { height: 768, steps: 76, lights: 6 },
};
const clamp = (x, lo = 0, hi = 1) => Math.min(hi, Math.max(lo, x));
const lerp = (a, b, t) => a + (b - a) * t;
const smooth = (a, b, x) => { const t = clamp((x - a) / (b - a)); return t * t * (3 - 2 * t); };
const value = (v) => ({ value: v });

// ── Textures (src/clouds/field.js, src/gpu/volume.js) ───────────────────────

/** Box-filtered RG8 levels of a cubic volume, down to one texel. The automatic mipmap pass handles 2D only. */
export function volumeLevels(base) {
  const levels = [base];
  let { width, data } = base;
  while (width > 1) {
    const n = Math.floor(width / 2), row = 2 * width, plane = width * row, bytes = new Uint8Array(2 * n ** 3);
    let k = 0;
    for (let z = 0; z < n; z++) for (let y = 0; y < n; y++) for (let x = 0; x < n; x++) for (let channel = 0; channel < 2; channel++) {
      if (width === 3) {
        let sum = 0;
        for (let i = channel; i < data.length; i += 2) sum += data[i];
        bytes[k++] = Math.round(sum / 27);
        continue;
      }
      const i = 2 * (plane * z + row * y + x * 2) + channel, j = i + plane;
      bytes[k++] = (data[i] + data[i + 2] + data[i + row] + data[i + row + 2] +
        data[j] + data[j + 2] + data[j + row] + data[j + row + 2] + 4) >> 3;
    }
    levels.push({ data: bytes, width: n, height: n, depth: n });
    width = n;
    data = bytes;
  }
  return levels;
}

function prepareTextures(renderer, { daylight, noise }) {
  const air = new T.Data3DTexture(daylight, airSize.view, airSize.sun, airSize.back);
  air.minFilter = air.magFilter = T.LinearFilter;
  air.needsUpdate = true;

  const volume = new T.Data3DTexture(noise, volumeWidth, volumeWidth, volumeWidth);
  volume.format = T.RGFormat;
  volume.wrapS = volume.wrapT = volume.wrapR = T.RepeatWrapping;
  volume.magFilter = T.LinearFilter;
  volume.minFilter = T.LinearMipmapLinearFilter;
  volume.unpackAlignment = 1;
  volume.generateMipmaps = false;
  // Three uploads the base slices itself. The smaller levels go into the same GPU texture straight after.
  volume.mipmaps = volumeLevels(volume.image);
  volume.onUpdate = ({ mipmaps }) => {
    const { backend } = renderer, { texture: gpu } = backend.get(volume);
    for (let level = 1; level < mipmaps.length; level++) {
      const { width, data } = mipmaps[level];
      backend.device.queue.writeTexture({ texture: gpu, mipLevel: level }, data, { bytesPerRow: width * 2, rowsPerImage: width }, [width, width, width]);
    }
  };
  volume.needsUpdate = true;

  const map = coverageMap(), coverage = new T.DataTexture(map.data, map.width, map.height);
  coverage.minFilter = coverage.magFilter = T.LinearFilter;
  coverage.wrapS = coverage.wrapT = T.RepeatWrapping;
  coverage.needsUpdate = true;
  return { air, volume, coverage, dispose() { air.dispose(); volume.dispose(); coverage.dispose(); } };
}

// ── Passes (src/gpu/index.js) ───────────────────────────────────────────────

function makePass(refs, pass, finish = (node) => node) {
  const { wgsl, controls, images } = skyPasses[pass], values = [uv()], bindings = [];
  for (const { name, type } of controls) {
    if (name === 'cameraWorld') { values.push(cameraWorldMatrix); continue; }
    const ref = refs[name];
    if (!ref) throw new TypeError(`Missing ${pass} uniform ${name}`);
    const node = uniform(ref.value, ref.value?.isColor ? 'color' : type);
    bindings.push({ node, ref });
    values.push(node);
  }
  let empty;
  for (const { name, type } of images) {
    const ref = refs[name];
    if (!ref) throw new TypeError(`Missing ${pass} texture ${name}`);
    if (!ref.value && !empty) {
      empty = new T.DataTexture(new Uint8Array(4), 1, 1);
      empty.minFilter = empty.magFilter = T.LinearFilter;
      empty.needsUpdate = true;
    }
    const image = type === 'sampler3D' ? texture3D(ref.value) : texture(ref.value ?? empty);
    bindings.push({ node: image, ref });
    values.push(image, sampler(image));
  }
  const material = new T.NodeMaterial();
  material.name = 'AllWeatherJS ' + pass;
  material.depthWrite = material.depthTest = false;
  material.fog = false;
  material.side = T.DoubleSide;
  // Turn the off-screen raster over once, so UV (0, 0) is the first texel and the smaller moving viewport starts there.
  material.vertexNode = pass === 'display' ? vec4(positionLocal.xy, 1, 1) : vec4(positionLocal.x, positionLocal.y.negate(), 0, 1);
  material.fragmentNode = finish(wgslFn(wgsl)(...values));
  const mesh = new T.Mesh(new T.PlaneGeometry(2, 2), material);
  mesh.name = material.name;
  mesh.frustumCulled = false;
  mesh.onBeforeRender = () => { for (const { node, ref } of bindings) node.value = ref.value ?? empty; };
  mesh.userData.release = () => { mesh.geometry.dispose(); material.dispose(); empty?.dispose(); };
  return mesh;
}

// ── One HDR view for the sky, aimed above the horizon when the camera looks down (src/clouds/lens.js) ────────────────

function createLens() {
  const view = { matrixWorld: new T.Matrix4(), matrixWorldInverse: new T.Matrix4(), projectionMatrix: new T.Matrix4() };
  const transform = new T.Matrix3(), basis = new T.Matrix4(), axis = new T.Vector3();
  const screen = value(new T.Matrix3()), skyToWorld = value(new T.Matrix3()), correctView = value(0);
  return {
    screen, skyToWorld, correctView,
    // The host camera here is always an unscaled, centred perspective camera, so the library's corrections for crops,
    // skew and scaled rigs are left out.
    aim(camera, u) {
      view.projectionMatrix.copy(camera.projectionMatrix);
      const lens = view.projectionMatrix.elements, fx = lens[0], fy = lens[5];
      view.matrixWorld.copy(camera.matrixWorld);
      axis.copy(u.skyAxis.value).transformDirection(camera.matrixWorldInverse);
      const { x, y, z } = axis;
      if (z > 0 && u.mode.value === 0 && u.heightASL.value < cloudBase - 90) {
        transform.set(1 - 2 * x * x, -2 * x * y, -2 * x * z, 2 * y * x, 2 * y * y - 1, 2 * y * z, -2 * z * x, -2 * z * y, 1 - 2 * z * z);
        view.matrixWorld.multiply(basis.setFromMatrix3(transform).transpose());
      } else transform.identity();
      view.matrixWorldInverse.copy(view.matrixWorld).invert();
      screen.value.set(fx * 0.5, 0, -0.5, 0, fy * 0.5, -0.5, 0, 0, -1).multiply(transform);
      u.cameraBasis.value.copy(view.matrixWorld);
      u.aspect.value = fy / fx;
      u.tanFov.value = 1 / fy;
      return view;
    },
  };
}

// ── Reprojection (src/clouds/history.js) ────────────────────────────────────

function createHistory() {
  const view = new T.Matrix4(), oldView = new T.Matrix4(), world = new T.Matrix4(), projection = new T.Matrix4();
  const horizon = new T.Color(), sun = new T.Vector3(), eye = new T.Vector3(), wind = new T.Vector3();
  const prevLens = new T.Vector2(), oldForward = new T.Vector3(), forward = new T.Vector3(), prevOffset = new T.Vector4(0, 0, 0, 0);
  const weights = new T.Vector2(), timing = new T.Vector4(0, 0, 0, 0), axis = new T.Vector4(0, 0, 0, 0);
  const toPrevious = new T.Matrix3(), moved = new T.Vector3(), turn = new T.Matrix3();
  const samples = [[-0.25, 0.25], [0.25, -0.25], [-0.25, -0.25], [0.25, 0.25]];
  const resolve = {
    presentFrame: value(null), previousFrame: value(null), toPrevious: value(toPrevious), oldLens: value(prevLens),
    oldOffset: value(prevOffset), moved: value(moved), previousBasis: value(new T.Matrix3()), scaledView: value(0),
    retention: value(0), scale: value(new T.Vector2(1, 1)),
  };
  const stats = { first: 0, reused: 0, stationary: 0, traced: [0, 0] };
  const old = {};
  let time = -1, phase = 0, previousKey;
  const watched = ['cloud', 'night', 'sunset', 'haze', 'rainfall', 'snowfall', 'bow', 'rainFront'];
  return {
    resolve, stats,
    prepare(camera, u, width, height, key) {
      const same = previousKey === key, dt = u.clock.value - time;
      let change = Infinity;
      if (same) {
        change = Math.max(sun.distanceTo(u.sunDir.value), weights.distanceTo(u.lightMix.value),
          Math.abs(u.charge.value - old.charge) * 0.8, Math.abs(u.airSpeed.value - old.airSpeed) * 0.25);
        for (const name of watched) change = Math.max(change, Math.abs(u[name].value - old[name]));
      }
      const lens = camera.projectionMatrix.elements, was = projection.elements;
      if (same && dt === 0 && change === 0 && timing.equals(u.stormTiming.value) && axis.equals(u.stormAxis.value) &&
        wind.equals(u.flow.value) && horizon.equals(u.horizonColor.value) && camera.matrixWorld.equals(world) &&
        Math.abs(lens[0] - was[0]) < 1e-12 && Math.abs(lens[5] - was[5]) < 1e-12) {
        stats.stationary++;
        return 'hold';
      }
      forward.setFromMatrixColumn(camera.matrixWorld, 2);
      const valid = same && dt > 0 && dt < 0.19 && change < 0.058 && wind.distanceToSquared(u.flow.value) < 9 &&
        eye.distanceToSquared(u.origin.value) < 36 && forward.dot(oldForward) > 0.925 &&
        Math.abs(lens[5] / was[5] - 1) < 0.13 && Math.abs(lens[0] / was[0] - 1) < 0.13;
      if (valid) {
        turn.setFromMatrix4(oldView);
        view.multiplyMatrices(oldView, camera.matrixWorld);
        toPrevious.setFromMatrix4(view);
        const e = toPrevious.elements;
        for (let j = 0; j < 3; j++) { e[j] /= lens[0]; e[3 + j] /= lens[5]; }
        prevLens.set(was[0] * 0.5, was[5] * 0.5);
        moved.copy(u.origin.value).sub(eye).add(u.flow.value).sub(wind).applyMatrix3(turn);
        resolve.retention.value = Math.max(0.56, 0.928 - change * 3.1 - dt * 0.43);
        u.offset.value.fromArray(samples[phase % 4]);
        phase++;
        u.jitter.value = (phase * 0.61803398875) % 1;
        stats.reused++;
      } else {
        phase = 0;
        resolve.retention.value = 0;
        u.offset.value.set(0, 0);
        u.jitter.value = 0;
        stats.first++;
      }
      const w = valid ? Math.ceil(width * 0.5) : width, h = valid ? Math.ceil(height * 0.5) : height;
      u.pixelSize.value.set(1 / w, 1 / h);
      resolve.scale.value.set(w / width, h / height);
      stats.traced[0] = w;
      stats.traced[1] = h;
      return valid ? 'motion' : 'first';
    },
    save(camera, u, key) {
      eye.copy(u.origin.value);
      sun.copy(u.sunDir.value);
      wind.copy(u.flow.value);
      weights.copy(u.lightMix.value);
      oldView.copy(camera.matrixWorldInverse);
      oldForward.copy(forward);
      world.copy(camera.matrixWorld);
      projection.copy(camera.projectionMatrix);
      horizon.copy(u.horizonColor.value);
      timing.copy(u.stormTiming.value);
      axis.copy(u.stormAxis.value);
      for (const name of [...watched, 'charge', 'airSpeed']) old[name] = u[name].value;
      time = u.clock.value;
      previousKey = key;
    },
    invalidate() { previousKey = undefined; },
  };
}

// ── Opacity seen along the sunlight, for the clouds' own light shafts and rain columns (src/clouds/shadows.js) ───────

function createShade(uniforms) {
  const halfWidth = 1344, inverse = 1 / (2 * halfWidth);
  const target = new T.RenderTarget(1, 1, { depthBuffer: false, stencilBuffer: false, generateMipmaps: true,
    format: T.RGBAFormat, minFilter: T.LinearMipmapLinearFilter });
  const scene = new T.Scene(), camera = new T.OrthographicCamera(-1, 1, 1, -1, 0, 1);
  const across = new T.Vector3(), vertical = new T.Vector3(), centre = new T.Vector3(), sun = new T.Vector3(), lastFlow = new T.Vector3();
  const timing = new T.Vector4(0, 0, 0, 0), axis = new T.Vector4(0, 0, 0, 0), shadeTaps = value(16);
  const shared = {
    cloudShadeMap: value(target.texture), cloudAxisU: value(new T.Vector3()), cloudAxisV: value(new T.Vector3()),
    cloudCentre: value(centre), cloudStrength: value(0), cloudAir: value(new T.Color()),
  };
  const screen = makePass({ ...uniforms, sunAcross: value(across), sunVertical: value(vertical), shadeTaps }, 'shadow');
  scene.add(screen);
  let frames = 0, writes = 0, cover = 0, lastSnow = 0, lastFront = 0, lastSunset = 0, lastTime = -1, stale = true;
  return {
    uniforms: shared,
    invalidate() { stale = true; },
    draw(renderer, quality) {
      const size = quality === 'high' ? 384 : quality === 'low' ? 144 : 256;
      const { origin, sunDir, skyAxis, cloud, flow, clock, snowfall, night, rainFront, stormTiming, stormAxis } = uniforms;
      frames++;
      const weights = uniforms.lightMix.value, warm = uniforms.sunset.value;
      shared.cloudStrength.value = (1 - night.value) * weights.x * (0.765 + 0.099 * cloud.value) + night.value * weights.y * 0.46;
      const energy = weights.x * (1 - night.value) * (1 - 0.96 * uniforms.rainfall.value) * (1 - 0.65 * snowfall.value) *
        (1 - uniforms.haze.value) * (1 - 0.61 * smooth(0.55, 0.95, cloud.value));
      const t = warm * warm * (3 - 2 * warm); // sunlightInAir() in src/clouds/light.js
      shared.cloudAir.value.setRGB(1, 0.907 - 0.51 * t, 0.765 - 0.711 * t).multiplyScalar((0.35 + 0.16 * warm) * energy);
      if (stormTiming.value.y > 0) {
        const p = stormTiming.value.x;
        shared.cloudAir.value.multiplyScalar(1 + 1.9 * (smooth(20, 22.5, p) - smooth(24, 28, p)));
      }
      if (!stale && target.width === size && timing.equals(stormTiming.value) && axis.equals(stormAxis.value) &&
        Math.abs(rainFront.value - lastFront) < 0.009 && Math.abs(cloud.value - cover) < 0.006 &&
        Math.abs(lastSnow - snowfall.value) < 0.02 && Math.abs(lastSunset - warm) < 0.009 &&
        sun.distanceToSquared(sunDir.value) < 0.000003 && lastFlow.distanceToSquared(flow.value) < 0.52 &&
        centre.distanceToSquared(origin.value) < 0.56 && Math.abs(clock.value - lastTime) < 0.185) return;
      stale = false;
      lastSunset = warm;
      timing.copy(stormTiming.value);
      axis.copy(stormAxis.value);
      centre.copy(origin.value);
      sun.copy(sunDir.value);
      across.crossVectors(skyAxis.value, sun);
      if (across.lengthSq() < 1e-6) across.set(Math.abs(sun.x) < 0.75 ? 1 : 0, 0, Math.abs(sun.x) < 0.75 ? 0 : 1).projectOnPlane(sun);
      across.normalize();
      vertical.crossVectors(sun, across).normalize();
      shared.cloudAxisU.value.copy(across).multiplyScalar(inverse);
      shared.cloudAxisV.value.copy(vertical).multiplyScalar(inverse);
      const diagonal = 1 - smooth(0.07, 0.42, Math.abs(sun.dot(skyAxis.value)));
      shadeTaps.value = quality === 'high' ? 26 + Math.round(6 * diagonal)
        : quality === 'low' ? 10 + Math.round(4 * diagonal) : 17 + Math.round(10 * diagonal);
      lastFlow.copy(flow.value);
      cover = cloud.value;
      lastTime = clock.value;
      lastSnow = snowfall.value;
      lastFront = rainFront.value;
      target.setSize(size, size);
      renderer.setRenderTarget(target);
      renderer.render(scene, camera);
      writes++;
    },
    stats: () => ({ width: target.width, taps: shadeTaps.value, frames, writes }),
    dispose() { screen.userData.release(); target.dispose(); },
  };
}

// ── This world's weather in the library's terms ─────────────────────────────

/** The colour half of illuminate() in src/weather/solar.js, for a sun direction and night value that are already known. */
export function skyColours(s, out) {
  const y = s.sun.y, night = s.night;
  const evening = (1 - smooth(0.055, 0.52, y)) * smooth(-0.175, 0.017, y), day = smooth(-0.053, 0.104, y) * (1 - night);
  const overcast = smooth(0.52, 0.98, s.clouds);
  out.sunset = evening * (1 - night);
  out.daylight = day;
  out.moonlight = smooth(-0.01, 0.22, s.moon.y) * night;
  directTint(out.tint, y);
  const haze = 1 - (1 - overcast * 0.63) * (1 - s.haze) * (1 - 0.59 * s.rain) * (1 - 0.42 * s.snow);
  const light = (1 - night) * (1 - 0.46 * s.rain - 0.23 * s.storm + 0.23 * s.snow), tone = light * (0.6 - 0.15 * overcast);
  out.horizon.r = 0.009 + light * (0.232 + 0.331 * out.sunset) * (1 - haze) + tone * haze * 0.934;
  out.horizon.g = 0.015 + light * (0.356 + 0.001 * out.sunset) * (1 - haze) + tone * haze;
  out.horizon.b = 0.037 + light * (0.631 - 0.247 * out.sunset) * (1 - haze) + tone * haze * 1.091;
  return out;
}

/** Names of every value the passes can read, for the test that checks them against the generated bindings. */
export function skyUniforms() {
  return {
    cloud: value(0), clock: value(0), sunset: value(0), night: value(0), haze: value(0), charge: value(0), bow: value(0),
    clearDay: value(0), rainfall: value(0), snowfall: value(0), rainFront: value(0), airSpeed: value(1),
    groundWind: value(new T.Vector2()), discharge: value(new T.Vector4(0, 0, 0, 0)),
    stormAxis: value(new T.Vector4(0, 0, 0, 0)), stormTiming: value(new T.Vector4(0, 0, 0, 0)),
    horizonColor: value(new T.Color()), airSun: value(new T.Color()),
    solarDir: value(new T.Vector3(0, 1, 0)), sunDir: value(new T.Vector3(0, 1, 0)), moonDir: value(new T.Vector3(0.45, 0.65, -0.5).normalize()),
    flow: value(new T.Vector3()), flashPoint: value(new T.Vector3()), updraft: value(new T.Vector3()), lightMix: value(new T.Vector2(1, 0)),
    origin: value(new T.Vector3()), skyAxis: value(new T.Vector3(0, 1, 0)), heightASL: value(0),
    cameraBasis: value(new T.Matrix4()), aspect: value(1), tanFov: value(1),
    steps: value(0), sampleBudget: value(1), lightSteps: value(0), mode: value(0),
    jitter: value(0), pixelSize: value(new T.Vector2()), offset: value(new T.Vector2()),
  };
}

/**
 * @param {{ scene: any, camera: any, renderer: any, quality?: 'low' | 'medium' | 'high', exposure?: number }} options
 * The returned mesh is already in `scene`. While it is enabled the host must leave `scene.backgroundNode` empty.
 */
export async function createAllWeatherSky({ scene, camera, renderer, quality = 'medium', exposure = SKY_EXPOSURE }) {
  if (!SETTINGS[quality]) throw new RangeError('Unknown sky quality: ' + quality);
  if (!renderer.backend?.isWebGPUBackend) throw new Error('The comparison sky needs the WebGPU backend');
  const fields = await prepareSky();
  checkFields(fields);
  const textures = prepareTextures(renderer, fields);
  const u = { ...skyUniforms(), weatherFieldMap: value(textures.coverage), cloudNoise: value(textures.volume), daylightAir: value(textures.air) };
  const shade = createShade(u);
  Object.assign(u, shade.uniforms);

  const target = () => new T.RenderTarget(1, 1, { type: T.HalfFloatType, depthBuffer: false, stencilBuffer: false });
  const raw = target(), passScene = new T.Scene(), resolveScene = new T.Scene(), passCamera = new T.OrthographicCamera(-1, 1, 1, -1, 0, 1);
  let latest = target(), next = target();
  const history = createHistory(), lens = createLens();
  history.resolve.presentFrame.value = raw.texture;
  const trace = makePass(u, 'trace'), resolve = makePass({ ...history.resolve, pixelSize: u.pixelSize, offset: u.offset }, 'resolve');
  passScene.add(trace);
  resolveScene.add(resolve);
  const skyTexture = value(raw.texture), exposureU = uniform(exposure);
  const display = makePass({ skyTexture, toSky: lens.screen, skyToWorld: lens.skyToWorld, correctView: lens.correctView, aspect: u.aspect,
    tanFov: u.tanFov, horizonColor: u.horizonColor, night: u.night, haze: u.haze, mode: u.mode, skyAxis: u.skyAxis }, 'display',
  (node) => vec4(node.rgb.mul(exposureU), 1));
  display.name = 'AllWeatherJS sky';
  // Last of the opaque draws, at the far plane, so only pixels with nothing in front of them are shaded.
  display.renderOrder = 1000;
  display.material.depthTest = true;
  display.raycast = () => {};
  scene.add(display);

  const eye = new T.Vector3(), sun = new T.Vector3(), moon = new T.Vector3(), horizon = new T.Color();
  const colours = { horizon: new T.Color(), tint: new T.Color(), sunset: 0, daylight: 1, moonlight: 0 };
  const flow = new T.Vector3(4217, 0, -2960);
  let enabled = true, lastTime, height = null, airTravel = 0, quick = quality;

  function render() {
    const p = SETTINGS[quick], view = lens.aim(camera, u);
    const most = renderer.backend.device.limits.maxTextureDimension2D;
    const tall = Math.max(1, Math.floor(Math.min(p.height * Math.min(1, Math.sqrt(2.4 / u.aspect.value)), most / u.aspect.value)));
    const wide = Math.min(most, Math.max(1, Math.round(tall * u.aspect.value)));
    const key = tall * 65536 + wide, draw = history.prepare(view, u, wide, tall, key);
    if (draw === 'hold') return;
    raw.setSize(wide, tall);
    latest.setSize(wide, tall);
    next.setSize(wide, tall);
    raw.viewport.set(0, 0, ...history.stats.traced);
    u.steps.value = draw === 'first' ? Math.round(p.steps * 1.5) : p.steps;
    u.sampleBudget.value = p.steps;
    u.lightSteps.value = p.lights;
    history.resolve.previousFrame.value = draw === 'first' ? null : latest.texture;
    const old = renderer.getRenderTarget(), face = renderer.getActiveCubeFace(), mip = renderer.getActiveMipmapLevel();
    const mrt = renderer.getMRT(), clipped = renderer.getScissorTest(), xr = renderer.xr?.enabled;
    if (clipped) renderer.setScissorTest(false);
    if (renderer.xr) renderer.xr.enabled = false;
    try {
      if (mrt) renderer.setMRT(null);
      shade.draw(renderer, quick);
      renderer.setRenderTarget(raw);
      renderer.render(passScene, passCamera);
      renderer.setRenderTarget(next);
      renderer.render(resolveScene, passCamera);
      [latest, next] = [next, latest];
      skyTexture.value = latest.texture;
      history.save(view, u, key);
    } catch (error) {
      history.invalidate();
      shade.invalidate();
      throw error;
    } finally {
      if (renderer.xr) renderer.xr.enabled = xr;
      if (mrt) renderer.setMRT(mrt);
      renderer.setRenderTarget(old, face, mip);
      if (clipped) renderer.setScissorTest(true);
    }
  }

  return {
    mesh: display,
    uniforms: u,
    /** Colour of the library's horizon in this world's units, for haze that should meet it. */
    horizon,
    get enabled() { return enabled; },
    setEnabled(on) {
      enabled = display.visible = !!on;
      if (!enabled) { history.invalidate(); shade.invalidate(); lastTime = undefined; }
    },
    setQuality(next) { if (SETTINGS[next]) quick = next; },
    setExposure(next) { exposureU.value = next; },
    /**
     * Once a frame, before the scene pass, with the camera in its final place.
     *   time     seconds; a held clock and a still camera cost nothing
     *   sunDir   towards the sun by day and towards the moon by night (ENV_U.sunDirU)
     *   night    0 to 1 (ENV_U.nightU)
     *   elevation optional sine of the sun's height to use in place of sunDir.y, keeping its bearing
     *   clouds, rain, snow, storm, haze   0 to 1
     *   wind, windX, windZ   speed in m/s and the ground wind's components
     *   eyeY     the viewer's height above the local ground in metres; trueHeight: true takes it unclamped
     *   front    a storm front sample, or null;  strike  the lightning now in the sky, or null
     */
    update({ time = 0, sunDir, night = 0, elevation, clouds = 0.42, rain = 0, snow = 0, storm = 0, haze = 0, wind = 4.6,
      windX = wind * 0.415, windZ = -wind * 0.173, eyeY = 1.7, trueHeight = false, front = null, strike = null }) {
      if (!enabled) return;
      camera.updateWorldMatrix(true, false);
      eye.setFromMatrixPosition(camera.matrixWorld);
      const dt = lastTime === undefined || time < lastTime ? 0 : Math.min(0.25, time - lastTime);
      lastTime = time;
      // Follow the land gently. A cliff passing under a flying camera must not shake the clouds.
      const goal = trueHeight ? eyeY : clamp(eyeY, ...EYE_RANGE);
      height = height === null || Math.abs(goal - height) > 60 ? goal : lerp(height, goal, 1 - Math.exp(-dt / 1.5));

      sun.copy(sunDir).normalize();
      if (night > 0.5) {
        // Our one direction has become the moon's. Their sun goes below the opposite horizon.
        moon.copy(sun);
        sun.set(-moon.x, -0.42, -moon.z).normalize();
      } else {
        moon.set(-sun.x, 0.3, -sun.z).normalize();
        // Our sun stops at 4 degrees and fades. Theirs has to sink through the horizon to bring the dusk colours.
        const rise = (Number.isFinite(elevation) ? elevation : sun.y) - 0.34 * night;
        const k = Math.sqrt(Math.max(0, 1 - rise * rise)) / (Math.hypot(sun.x, sun.z) || 1);
        sun.set(sun.x * k, rise, sun.z * k);
      }
      skyColours({ sun, moon, night, clouds, rain, snow, storm, haze }, colours);

      const travel = wind * dt, pace = Math.hypot(windX, windZ) || 1;
      airTravel += travel * 0.306;
      flow.x -= (windX / pace) * travel * 1.531;
      flow.z -= (windZ / pace) * travel * 1.531;
      flow.y = -0.038 * airTravel;

      u.sunDir.value.copy(night > 0.7 ? moon : sun);
      u.solarDir.value.copy(sun);
      u.moonDir.value.copy(moon);
      u.lightMix.value.set(colours.daylight, colours.moonlight);
      u.horizonColor.value.copy(colours.horizon);
      u.airSun.value.copy(colours.tint);
      u.clock.value = time;
      u.night.value = night;
      u.sunset.value = colours.sunset;
      u.haze.value = haze;
      u.cloud.value = clouds;
      u.clearDay.value = Math.max(0, 1 - clouds * 1.9);
      u.rainFront.value = front ? Math.max(rain, front.band ?? 0) : rain;
      u.rainfall.value = rain;
      u.snowfall.value = snow;
      u.airSpeed.value = wind * 0.2;
      u.flow.value.copy(flow);
      u.groundWind.value.set(windX, windZ);
      writeStormUniforms(front, u.stormAxis.value, u.stormTiming.value);
      u.charge.value = strike?.charge ?? 0;
      const s = strike?.source;
      if (s) u.flashPoint.value.set(strike.cloudX ?? s.cloudX ?? s.x, (s.cloudY ?? s.y) - eye.y + height, strike.cloudZ ?? s.cloudZ ?? s.z);
      u.discharge.value.set(strike?.returnStroke ?? 0, strike?.impact ?? 0, strike?.afterglow ?? 0, strike?.age ?? 0);
      u.origin.value.set(eye.x, height, eye.z);
      u.heightASL.value = height;
      u.updraft.value.set(76 * Math.sin(airTravel * 0.013), 48 * Math.sin(airTravel * 0.017), -59 * Math.sin(airTravel * 0.021));
      horizon.copy(colours.horizon).multiplyScalar(exposureU.value);
      render();
    },
    invalidate() { history.invalidate(); shade.invalidate(); },
    stats: () => ({ enabled, quality: quick, exposure: exposureU.value, eyeHeight: height, target: [raw.width, raw.height],
      steps: u.steps.value, lightSteps: u.lightSteps.value, shade: shade.stats(), history: { ...history.stats, traced: [...history.stats.traced] } }),
    dispose() {
      enabled = false;
      display.removeFromParent();
      for (const pass of [trace, resolve, display]) pass.userData.release();
      raw.dispose();
      latest.dispose();
      next.dispose();
      shade.dispose();
      textures.dispose();
    },
  };
}
