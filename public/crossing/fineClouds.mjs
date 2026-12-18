// Finer clouds for exploring by day, at dawn and at dusk: AllWeatherJS's cloud shapes and light path in this world's own
// sky colours. The LOTR sky, the night and the film keep volumetricClouds.mjs as it is.
//
// The deck is traced at low resolution, half of that while anything moves, and built up over frames. That pays for a
// 96-cell noise volume with mip levels (ours has 32) and longer light taps at every step. The result is one texture: light in rgb and
// the share of sky still showing in alpha, which the sky shader lays over its own gradient, sun and stars.
// Ported from https://github.com/maxliebscher/AllWeatherJS at commit 4876307 (MIT, see allweather-LICENSE.txt).
import { THREE } from '../vendor/crossing-cf7c979f.mjs';
import { prepareSky } from './allweather/prepare.js';
import { volumeWidth } from './allweather/clouds/noise.js';
import { coverageMap } from './allweather/weather/coverage.js';
import { finePasses } from './fineCloudsWgsl.mjs';

const { positionLocal, sampler, texture, texture3D, uniform, uv, vec4, wgslFn } = THREE.TSL;

/** Rows of the finished layer, steps through the deck and light taps a step. */
export const FINE_QUALITY = Object.freeze({ rows: 432, steps: 32, lights: 4 });
/** The viewer stands this far above the clouds' own ground, so the deck hangs about 290 m overhead wherever the camera is. */
const VIEWER = 18;
/** Height of the deck's middle over the viewer, for finding where a cloud stood a frame ago. */
const DECK = 430;
/** The same wind that carries our own clouds and their shadows, in metres a second. */
const WIND = Object.freeze([-18, 7.5]);

const clamp = (x, lo = 0, hi = 1) => Math.min(hi, Math.max(lo, x));
const smooth = (a, b, x) => { const t = clamp((x - a) / (b - a)); return t * t * (3 - 2 * t); };
const value = (v) => ({ value: v });

/** How much of the finer deck to show: all of it by day, dawn and dusk, none at night, which keeps its own look. */
export function fineShare(night) {
  return 1 - smooth(0.35, 0.7, night);
}

/** Box-filtered RG8 levels of the noise, down to one texel. The automatic mipmap pass handles 2D only. */
function noiseLevels(base) {
  const levels = [base];
  let { width, data } = base;
  while (width > 1) {
    const n = width >> 1, span = width === 3 ? 3 : 2, bytes = new Uint8Array(2 * n ** 3);
    let k = 0;
    for (let z = 0; z < n; z++) for (let y = 0; y < n; y++) for (let x = 0; x < n; x++) for (let c = 0; c < 2; c++) {
      let sum = 0;
      for (let dz = 0; dz < span; dz++) for (let dy = 0; dy < span; dy++) for (let dx = 0; dx < span; dx++) {
        sum += data[2 * (((2 * z + dz) * width + 2 * y + dy) * width + 2 * x + dx) + c];
      }
      bytes[k++] = Math.round(sum / span ** 3);
    }
    levels.push({ data: bytes, width: n, height: n, depth: n });
    width = n;
    data = bytes;
  }
  return levels;
}

function noiseTexture(renderer, noise) {
  const volume = new THREE.Data3DTexture(noise, volumeWidth, volumeWidth, volumeWidth);
  volume.format = THREE.RGFormat;
  volume.wrapS = volume.wrapT = volume.wrapR = THREE.RepeatWrapping;
  volume.magFilter = THREE.LinearFilter;
  volume.minFilter = THREE.LinearMipmapLinearFilter;
  volume.unpackAlignment = 1;
  volume.generateMipmaps = false;
  // Three uploads the base slices itself. The smaller levels go into the same GPU texture straight after.
  volume.mipmaps = noiseLevels(volume.image);
  volume.onUpdate = ({ mipmaps }) => {
    const { backend } = renderer, { texture: gpu } = backend.get(volume);
    for (let level = 1; level < mipmaps.length; level++) {
      const { width, data } = mipmaps[level];
      backend.device.queue.writeTexture({ texture: gpu, mipLevel: level }, data,
        { bytesPerRow: width * 2, rowsPerImage: width }, [width, width, width]);
    }
  };
  volume.needsUpdate = true;
  return volume;
}

function makePass(refs, name) {
  const { wgsl, controls, images } = finePasses[name], values = [uv()], bindings = [];
  for (const { name: key, type } of controls) {
    const ref = refs[key], node = uniform(ref.value, ref.value?.isColor ? 'color' : type);
    bindings.push({ node, ref });
    values.push(node);
  }
  for (const { name: key, type } of images) {
    const ref = refs[key], image = type === 'sampler3D' ? texture3D(ref.value) : texture(ref.value);
    bindings.push({ node: image, ref });
    values.push(image, sampler(image));
  }
  const material = new THREE.NodeMaterial();
  material.name = 'Fine clouds ' + name;
  material.depthWrite = material.depthTest = material.fog = false;
  material.side = THREE.DoubleSide;
  // Turn the raster over once, so uv (0, 0) is the first texel and the smaller moving viewport starts there.
  material.vertexNode = vec4(positionLocal.x, positionLocal.y.negate(), 0, 1);
  material.fragmentNode = wgslFn(wgsl)(...values);
  const mesh = new THREE.Mesh(new THREE.PlaneGeometry(2, 2), material);
  mesh.frustumCulled = false;
  mesh.onBeforeRender = () => { for (const { node, ref } of bindings) node.value = ref.value; };
  return mesh;
}

/** Names of every value the two passes read, for the test that checks them against the generated bindings. */
export function fineInputs() {
  return {
    cameraBasis: value(new THREE.Matrix4()), aspect: value(1), tanFov: value(1), jitter: value(0), sampleBudget: value(FINE_QUALITY.steps),
    pixelSize: value(new THREE.Vector2()), offset: value(new THREE.Vector2()), steps: value(0), lightSteps: value(0),
    litColour: value(new THREE.Color()), lowColour: value(new THREE.Color()), highColour: value(new THREE.Color()), farColour: value(new THREE.Color()),
    origin: value(new THREE.Vector3()), skyAxis: value(new THREE.Vector3(0, 1, 0)), sunDir: value(new THREE.Vector3(0, 1, 0)),
    flow: value(new THREE.Vector3()), updraft: value(new THREE.Vector3()), heightASL: value(VIEWER), cloud: value(0), sunset: value(0), snowfall: value(0),
    // The library can shape a storm into the deck. Storms here are shaded by place in weatherAir.mjs, over any sky.
    stormAxis: value(new THREE.Vector4(0, 0, 0, 0)), stormTiming: value(new THREE.Vector4(0, 0, 0, 0)),
    worldToPrevious: value(new THREE.Matrix3()), moved: value(new THREE.Vector3()), oldLens: value(new THREE.Vector2()),
    scale: value(new THREE.Vector2(1, 1)), retention: value(0), deck: value(DECK),
  };
}

const JITTER = [[-0.25, 0.25], [0.25, -0.25], [-0.25, -0.25], [0.25, 0.25]];

export async function createFineClouds({ renderer, camera }) {
  const { noise } = await prepareSky();
  const volume = noiseTexture(renderer, noise), map = coverageMap();
  const coverage = new THREE.DataTexture(map.data, map.width, map.height);
  coverage.minFilter = coverage.magFilter = THREE.LinearFilter;
  coverage.wrapS = coverage.wrapT = THREE.RepeatWrapping;
  coverage.needsUpdate = true;

  const target = () => new THREE.RenderTarget(1, 1, { type: THREE.HalfFloatType, depthBuffer: false, stencilBuffer: false });
  const raw = target();
  let latest = target(), next = target();
  const u = { ...fineInputs(), cloudNoise: value(volume), weatherFieldMap: value(coverage), presentFrame: value(raw.texture), previousFrame: value(latest.texture) };
  const trace = makePass(u, 'fineClouds'), blend = makePass(u, 'fineBlend');
  const traceScene = new THREE.Scene().add(trace), blendScene = new THREE.Scene().add(blend), flat = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1);
  const layer = texture(latest.texture);

  const eye = new THREE.Vector3(), forward = new THREE.Vector3(), size = new THREE.Vector2();
  const old = { eye: new THREE.Vector3(), forward: new THREE.Vector3(), flow: new THREE.Vector3(), sun: new THREE.Vector3(), view: new THREE.Matrix4(),
    fx: 0, fy: 0, cover: 0, time: -1, key: 0 };
  const stats = { frames: 0, first: 0, held: 0, traced: [0, 0] };
  let phase = 0;

  /** True when some of the picture looks above the horizon. */
  function seesSky(e, tanX, tanY) {
    // Rows 1, 5 and 9 of the world matrix are the heights of the camera's own axes.
    return Math.abs(e[1]) * tanX + Math.abs(e[5]) * tanY - e[9] > 0.004;
  }

  return {
    /** The layer: premultiplied light, and the sky's share in alpha. Its first row is the bottom of the view. */
    layer, stats,
    /**
     * Once a frame, before the scene is drawn, with the camera in its final place.
     * `env` holds this world's sky uniforms; `time` is the clock that moves our own clouds.
     */
    update(env, time) {
      camera.updateWorldMatrix(true, false);
      const e = camera.matrixWorld.elements, lens = camera.projectionMatrix.elements, fx = lens[0], fy = lens[5];
      if (!seesSky(e, 1 / fx, 1 / fy)) { stats.held++; old.key = 0; return; }
      const sun = env.sunDirU.value, cover = clamp(env.cloudCoverU.value);
      eye.setFromMatrixPosition(camera.matrixWorld);
      forward.set(-e[8], -e[9], -e[10]);
      u.origin.value.set(eye.x, VIEWER, eye.z);
      u.flow.value.set(4217 + WIND[0] * time, 0, -2960 + WIND[1] * time);
      const lift = time * 1.5;
      u.updraft.value.set(76 * Math.sin(lift * 0.013), 48 * Math.sin(lift * 0.017), -59 * Math.sin(lift * 0.021));
      u.sunDir.value.copy(sun);
      u.cloud.value = cover;
      u.sunset.value = (1 - smooth(0.055, 0.52, sun.y)) * smooth(-0.175, 0.017, sun.y);
      u.litColour.value.copy(env.cloudLitU.value);
      u.lowColour.value.copy(env.cloudAmbLowU.value);
      u.highColour.value.copy(env.cloudAmbHighU.value);
      u.farColour.value.copy(env.horizonU.value).lerp(env.cloudAmbHighU.value, 0.25);
      u.cameraBasis.value.copy(camera.matrixWorld);
      u.aspect.value = fy / fx;
      u.tanFov.value = 1 / fy;

      renderer.getDrawingBufferSize(size);
      const tall = Math.max(1, Math.round(Math.min(FINE_QUALITY.rows * Math.min(1, Math.sqrt(2.4 / u.aspect.value)), size.y)));
      const wide = Math.max(1, Math.round(tall * u.aspect.value)), key = tall * 65536 + wide, dt = time - old.time;
      const steady = key === old.key && dt > 0 && dt < 0.2 && forward.dot(old.forward) > 0.9 && eye.distanceToSquared(old.eye) < 22500 &&
        sun.distanceTo(old.sun) < 0.05 && Math.abs(cover - old.cover) < 0.05 && Math.abs(fy / old.fy - 1) < 0.13 && Math.abs(fx / old.fx - 1) < 0.13;
      if (key !== old.key) for (const t of [raw, latest, next]) t.setSize(wide, tall);
      if (steady) {
        u.worldToPrevious.value.setFromMatrix4(old.view);
        u.moved.value.copy(eye).sub(old.eye).add(u.flow.value).sub(old.flow);
        u.oldLens.value.set(old.fx * 0.5, old.fy * 0.5);
        u.offset.value.fromArray(JITTER[phase % 4]);
        u.jitter.value = (++phase * 0.61803398875) % 1;
        u.retention.value = Math.max(0.6, 0.945 - dt * 0.43);
      } else {
        phase = 0;
        u.offset.value.set(0, 0);
        u.jitter.value = u.retention.value = 0;
        stats.first++;
      }
      const w = steady ? Math.ceil(wide / 2) : wide, h = steady ? Math.ceil(tall / 2) : tall;
      u.pixelSize.value.set(1 / w, 1 / h);
      u.scale.value.set(w / wide, h / tall);
      u.steps.value = FINE_QUALITY.steps;
      u.lightSteps.value = FINE_QUALITY.lights;
      u.previousFrame.value = latest.texture;
      raw.viewport.set(0, 0, w, h);

      const back = renderer.getRenderTarget(), face = renderer.getActiveCubeFace(), mip = renderer.getActiveMipmapLevel();
      try {
        renderer.setRenderTarget(raw);
        renderer.render(traceScene, flat);
        renderer.setRenderTarget(next);
        renderer.render(blendScene, flat);
        [latest, next] = [next, latest];
        layer.value = latest.texture;
        old.key = key;
      } finally {
        renderer.setRenderTarget(back, face, mip);
      }
      old.eye.copy(eye);
      old.forward.copy(forward);
      old.flow.copy(u.flow.value);
      old.sun.copy(sun);
      old.view.copy(camera.matrixWorld).invert();
      Object.assign(old, { fx, fy, cover, time });
      stats.frames++;
      stats.traced[0] = w;
      stats.traced[1] = h;
    },
    /** Forget earlier frames, after a spell in which nothing was drawn. */
    reset() { old.key = 0; },
    dispose() {
      for (const pass of [trace, blend]) { pass.geometry.dispose(); pass.material.dispose(); }
      for (const t of [raw, latest, next]) t.dispose();
      volume.dispose();
      coverage.dispose();
    },
  };
}
