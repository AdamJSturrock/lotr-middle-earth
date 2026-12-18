// Rain and snow around the camera, and the splashes, rings and powder where they land.
// The simulation is AllWeatherJS's precipitation-core.js. This is the drawing half of its src/precipitation.js, ported
// to one instanced Three.js WebGPU node material (MIT, see allweather-NOTICE.md).
import { THREE } from '../vendor/crossing-cf7c979f.mjs';
import { createPrecipitationField } from './allweather/precipitation-core.js';

const {
  cameraProjectionMatrix, cameraViewMatrix, instancedDynamicBufferAttribute, int, positionLocal, texture, uniform, uv, varying, vec4,
} = THREE.TSL;

const clamp = (x) => Math.min(1, Math.max(0, x));
const bell = (x) => Math.exp(-x * x);
const RAIN = 0, SNOW = 1, RING = 2, SPLASH = 3;

/** The library's four particle maps, stacked as one array texture so every particle is one draw. */
function particleMaps() {
  const size = 64, data = new Uint8Array(size * size * 4 * 4);
  let k = 0;
  for (const kind of [RAIN, SNOW, RING, SPLASH]) for (let j = 0; j < size; j++) for (let i = 0; i < size; i++) {
    const x = (2 * i + 1) / size - 1, y = (2 * j + 1) / size - 1;
    const r = Math.hypot(x, y), a = Math.atan2(y, x);
    let alpha = 0, tone = 1;
    if (kind === RAIN) {
      const t = 0.5 * (y + 1);
      alpha = bell(x * (1.66 + t)) * clamp(t * 18) * (1 - t ** 1.6);
    } else if (kind === SNOW) {
      const edge = 0.84 + 0.09 * Math.sin(6 * a) + 0.05 * Math.cos(9 * a);
      alpha = clamp((edge - r) * 2.8) * bell(r * 1.22);
    } else if (kind === RING) {
      const wave = r + 0.011 * Math.cos(a * 5) + 0.007 * Math.sin(a * 9);
      const crest = bell((wave - 0.82) * 24), trough = bell((wave - 0.72) * 15);
      alpha = (crest + 0.59 * trough + 0.26 * bell((wave - 0.46) * 18)) * (0.77 + 0.23 * Math.cos(2 * a + 0.8));
      tone = 1 - 0.91 * trough;
    } else {
      for (let n = -3; n <= 3; n++) {
        const h = 0.46 + 0.35 * Math.sin(8.9 * n + 4), ridge = n * (0.18 + 0.09 * y);
        alpha += bell((x - ridge) * 21) * (bell((y - h) * 11) + 0.73 * bell((y - h + 0.42) * 3.2));
      }
      alpha += 0.5 * bell(x * 2) * bell((y + 0.7) * 6);
    }
    data[k++] = Math.round(228 * tone);
    data[k++] = Math.round(242 * tone);
    data[k++] = Math.round(255 * tone);
    data[k++] = Math.round(255 * clamp(alpha));
  }
  const map = new THREE.DataArrayTexture(data, size, size, 4);
  map.magFilter = THREE.LinearFilter;
  map.minFilter = THREE.LinearMipmapLinearFilter;
  map.generateMipmaps = true;
  map.needsUpdate = true;
  return map;
}

/** Rain and snow in the air around the camera, and what they do where they land. One draw call. */
export function createPrecipitationLayer({ scene, groundAt, roofAt, ringAt, seed = 1, quality = 'high', density = 2.4 }) {
  const field = createPrecipitationField({ quality, seed, groundAt, roofAt, rainDensity: density, snowDensity: density });
  const { budget } = field.stats, capacity = budget.rain + budget.snow + 3 * budget.impacts;
  const attributes = [0, 1, 2].map(() => new THREE.InstancedBufferAttribute(new Float32Array(capacity * 4), 4).setUsage(THREE.DynamicDrawUsage));
  const [place, across, up] = attributes, P = place.array, A = across.array, U = up.array;
  const map = particleMaps(), litU = uniform(new THREE.Color(1, 1, 1));
  const material = new THREE.MeshBasicNodeMaterial({ transparent: true, depthWrite: false, side: THREE.DoubleSide, forceSinglePass: true, fog: false });
  material.name = 'Weather precipitation';
  // Offsets are taken from the eye on the CPU. 140 km from the origin a float cannot place a 1 cm drop.
  const at = instancedDynamicBufferAttribute(place), ax = instancedDynamicBufferAttribute(across), uy = instancedDynamicBufferAttribute(up);
  const offset = at.xyz.add(ax.xyz.mul(positionLocal.x)).add(uy.xyz.mul(positionLocal.y));
  material.vertexNode = cameraProjectionMatrix.mul(vec4(cameraViewMatrix.mul(vec4(offset, 0)).xyz, 1));
  const look = texture(map, uv()).depth(int(varying(ax.w).add(0.5)));
  material.colorNode = vec4(look.rgb.mul(litU).mul(varying(uy.w)), look.a.mul(varying(at.w)));
  const mesh = new THREE.Mesh(new THREE.PlaneGeometry(1, 1), material);
  mesh.name = 'Weather precipitation';
  mesh.frustumCulled = mesh.visible = false;
  mesh.renderOrder = 8;
  mesh.raycast = () => {};
  scene.add(mesh);

  const stats = { rain: 0, snow: 0, rings: 0, splashes: 0, powder: 0 };
  const eye = new THREE.Vector3(), right = new THREE.Vector3(), vertical = new THREE.Vector3();
  const a = new THREE.Vector3(), b = new THREE.Vector3(), sight = new THREE.Vector3(), last = new THREE.Vector3(NaN, 0, 0);
  const projection = new THREE.Matrix4(), frustum = new THREE.Frustum(), sphere = new THREE.Sphere(), point = sphere.center;
  let count = 0, haste = 0;

  function draw(kind, alpha, gain) {
    const i = 4 * count++;
    P[i] = point.x - eye.x;
    P[i + 1] = point.y - eye.y;
    P[i + 2] = point.z - eye.z;
    P[i + 3] = alpha;
    A[i] = a.x;
    A[i + 1] = a.y;
    A[i + 2] = a.z;
    A[i + 3] = kind;
    U[i] = b.x;
    U[i + 1] = b.y;
    U[i + 2] = b.z;
    U[i + 3] = gain;
  }

  function reactions() {
    sphere.radius = 0.3;
    for (let i = 0; i < field.stats.impacts; i++) {
      const hit = field.impacts[i], t = hit.age / hit.life;
      point.set(hit.x, hit.y + 0.012, hit.z);
      if (!frustum.intersectsSphere(sphere)) continue;
      const rise = hit.dx * hit.slopeX + hit.dz * hit.slopeZ;
      if (hit.snow) {
        const w = hit.size * (0.047 + t * 0.125);
        point.set(point.x + hit.dx, point.y + rise + 0.041 * Math.sin(t * Math.PI), point.z + hit.dz);
        a.copy(right).multiplyScalar(w);
        b.copy(vertical).multiplyScalar(w * 0.47);
        draw(SNOW, 0.34 * (1 - t) ** 2 * (1 - 0.67 * hit.wetness), 1.15);
        stats.powder++;
        continue;
      }
      if (hit.wetness > 0.03 && ringAt(hit.x, hit.z, hit)) {
        const d = hit.size * (0.047 + (0.16 + 0.26 * hit.wetness) * (1 - (1 - t) ** 2));
        const u = d * Math.cos(hit.angle), v = d * Math.sin(hit.angle);
        a.set(u, hit.slopeX * u + hit.slopeZ * v, v);
        b.set(v, hit.slopeX * v - hit.slopeZ * u, -u);
        draw(RING, 0.65 * hit.wetness * (1 - t) ** 1.55, 0.9);
        stats.rings++;
      }
      const phase = hit.age / 0.146;
      if (phase < 1) {
        const h = (0.038 + Math.sin(Math.PI * phase) * 0.107) * hit.size;
        point.set(point.x + hit.dx, point.y + rise + h * 0.42, point.z + hit.dz);
        a.copy(right).multiplyScalar(hit.size * (0.055 + 0.148 * phase));
        b.copy(vertical).multiplyScalar(h);
        draw(SPLASH, 0.78 * (1 - phase), 1);
        stats.splashes++;
      }
    }
  }

  function falling(streaks, shutter, fade) {
    if (streaks) for (let i = 0; i < field.rain.count; i++) {
      const p = field.rain.slots[i];
      if (!p.alpha) continue;
      b.set(-p.vx, p.speed, -p.vz).multiplyScalar(shutter);
      sphere.radius = 0.5 * b.length() + 0.015;
      point.set(p.x, p.y, p.z).addScaledVector(b, 0.5);
      if (!frustum.intersectsSphere(sphere)) continue;
      sight.subVectors(eye, point);
      a.crossVectors(b, sight);
      if (a.lengthSq() < 1e-10) a.copy(right);
      const width = Math.max(p.size, sight.length() * 0.0015);
      a.setLength(width);
      draw(RAIN, fade * p.alpha * 0.74 * Math.sqrt(p.size / width), 1.35);
      stats.rain++;
    }
    sphere.radius = 0.08;
    for (let i = 0; i < field.snow.count; i++) {
      const p = field.snow.slots[i];
      if (!p.alpha) continue;
      point.set(p.x, p.y, p.z);
      if (!frustum.intersectsSphere(sphere)) continue;
      const size = Math.max(p.size, point.distanceTo(eye) * 0.0021);
      const u = size * Math.cos(p.angle), v = size * Math.sin(p.angle);
      a.copy(right).multiplyScalar(u).addScaledVector(vertical, v);
      b.copy(vertical).multiplyScalar(u).addScaledVector(right, -v);
      draw(SNOW, fade * p.alpha * 0.88 * Math.min(1, (p.size / size) ** 1.2), 1.25);
      stats.snow++;
    }
  }

  return {
    mesh, field, stats, material,
    /** `weather`: the director's state plus `light` (linear colour on a drop) and `streaks` (false leaves only impacts). */
    update(camera, weather, dt, { light, streaks = true, hidden = false }) {
      const active = !hidden && (weather.rain > 0.002 || weather.snow > 0.002 || field.stats.impacts > 0);
      if (!active) { mesh.visible = false; return stats; }
      camera.getWorldPosition(eye);
      // Streaming past at aircraft speed the volume is refilled every frame and would sparkle.
      const step = Number.isFinite(last.x) && dt > 0 ? eye.distanceTo(last) / dt : 0;
      haste += ((step > 400 ? 1 : 0) - haste) * Math.min(1, dt * 8);
      last.copy(eye);
      field.update(eye, { time: weather.time, rain: weather.rain, snow: weather.snow, windX: weather.windX, windZ: weather.windZ,
        wind: weather.wind, wetness: weather.wetness, season: weather.snow > weather.rain ? 3 : 2 }, dt);
      right.setFromMatrixColumn(camera.matrixWorld, 0).normalize();
      vertical.setFromMatrixColumn(camera.matrixWorld, 1).normalize();
      projection.multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse);
      frustum.setFromProjectionMatrix(projection, camera.coordinateSystem, camera.reversedDepth);
      count = stats.rain = stats.snow = stats.rings = stats.splashes = stats.powder = 0;
      reactions();
      falling(streaks, 0.021, 1 - haste);
      litU.value.copy(light);
      mesh.count = count;
      mesh.visible = count > 0;
      if (count) for (const attr of attributes) {
        attr.clearUpdateRanges();
        attr.addUpdateRange(0, count * 4);
        attr.needsUpdate = true;
      }
      return stats;
    },
    dispose() {
      mesh.removeFromParent();
      mesh.geometry.dispose();
      material.dispose();
      map.dispose();
    },
  };
}
