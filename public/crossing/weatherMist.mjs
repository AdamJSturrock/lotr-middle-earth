// Mist banks that gather in hollows after rain.
// The density map and the slow drift are ported from AllWeatherJS's src/mist.js (MIT, see allweather-NOTICE.md).
import { THREE } from '../vendor/crossing-cf7c979f.mjs';
import { weatherRandom } from './weatherDirector.mjs';

const {
  cameraPosition, cameraWorldMatrix, cos, instancedBufferAttribute, length, positionLocal, sin, smoothstep, texture, uniform, uv,
  varying, vec3, vec4,
} = THREE.TSL;

const clamp = (x) => Math.min(1, Math.max(0, x));

function mistMap(random) {
  const w = 160, h = 64, rgba = new Uint8Array(4 * w * h), grain = Float32Array.from({ length: 64 * 64 }, random);
  function field(x, y) {
    const ix = Math.floor(x), iy = Math.floor(y);
    let u = x - ix, v = y - iy;
    u = u * u * (3 - 2 * u);
    v = v * v * (3 - 2 * v);
    const a = grain[(ix & 63) + 64 * (iy & 63)], b = grain[((ix + 1) & 63) + 64 * (iy & 63)];
    const c = grain[(ix & 63) + 64 * ((iy + 1) & 63)], d = grain[((ix + 1) & 63) + 64 * ((iy + 1) & 63)];
    return (a + u * (b - a)) * (1 - v) + (c + u * (d - c)) * v;
  }
  for (let i = 0; i < w * h; i++) {
    const u = (i % w + 0.5) / w, v = (Math.floor(i / w) + 0.5) / h;
    const a = field(u * 7, v * 3), b = field(u * 17 + a, v * 8 + a), c = field(u * 44 + b, v * 16 + b);
    const x = (u - 0.5) * 2, y = (v - 0.5) * 2 + 0.48 * (b - 0.5) + 0.42 * (a - 0.5), edge = Math.max(0, 1 - x * x - y * y);
    rgba[4 * i] = rgba[4 * i + 1] = rgba[4 * i + 2] = 255;
    rgba[4 * i + 3] = Math.min(255, 255 * edge * edge * (0.23 + 0.82 * a + 0.34 * b + 0.27 * c));
  }
  const map = new THREE.DataTexture(rgba, w, h);
  map.minFilter = THREE.LinearMipmapLinearFilter;
  map.magFilter = THREE.LinearFilter;
  map.generateMipmaps = true;
  map.needsUpdate = true;
  return map;
}

/** Banks that gather in hollows after rain. They move in the vertex shader, so a still patch costs no CPU. */
export function createMistLayer({ scene, hollows, radius = 2700, count = 96, seed = 1 }) {
  const random = weatherRandom(seed), map = mistMap(random);
  const spot = new THREE.InstancedBufferAttribute(new Float32Array(count * 4), 4);
  const size = new THREE.InstancedBufferAttribute(new Float32Array(count * 4), 4);
  const amountU = uniform(0), colourU = uniform(new THREE.Color()), timeU = uniform(0), drift = uniform(new THREE.Vector2());
  const material = new THREE.MeshBasicNodeMaterial({ transparent: true, depthWrite: false, side: THREE.DoubleSide, forceSinglePass: true, fog: false });
  material.name = 'Weather mist';
  const at = instancedBufferAttribute(spot), box = instancedBufferAttribute(size);
  const p = box.z.add(timeU.mul(0.084));
  const width = box.x.mul(sin(p).mul(0.14).add(1)), height = box.y.mul(sin(p.mul(1.43)).mul(0.19).add(0.92));
  const centre = at.xyz.add(vec3(cos(p).mul(box.x).mul(0.06).add(drift.x), height.mul(sin(p.mul(1.72)).mul(0.22).add(0.4)), sin(p).mul(box.x).mul(0.06).add(drift.y)));
  const right = cameraWorldMatrix.mul(vec4(1, 0, 0, 0)).xyz;
  material.positionNode = centre.add(right.mul(positionLocal.x.mul(width))).add(vec3(0, positionLocal.y.mul(height), 0));
  // Thin a bank out before the camera enters it, and at the edge of the patch.
  const away = length(centre.sub(cameraPosition));
  const fade = varying(smoothstep(box.x.mul(0.35), box.x.mul(1.1), away).mul(box.w));
  material.colorNode = vec4(colourU, texture(map, uv()).a.mul(fade).mul(amountU));
  const mesh = new THREE.Mesh(new THREE.PlaneGeometry(1, 1), material);
  mesh.name = 'Weather mist';
  mesh.frustumCulled = mesh.visible = false;
  mesh.renderOrder = 4;
  mesh.raycast = () => {};
  scene.add(mesh);
  let home = null, grown = 0;

  function settle(x, z) {
    home = { x, z };
    grown = 0;
    const cells = hollows(x, z, radius, random, count);
    // Far banks first, so nearer ones blend over them.
    cells.sort((a, b) => Math.hypot(b.x - x, b.z - z) - Math.hypot(a.x - x, a.z - z));
    cells.forEach((c, i) => {
      const w = radius * (0.09 + 0.15 * random()), edge = Math.hypot(c.x - x, c.z - z) / radius;
      spot.setXYZW(i, c.x, c.y, c.z, 0);
      size.setXYZW(i, w, w * (0.1 + 0.13 * random()), random() * 2 * Math.PI,
        clamp((1.02 - edge) * 4) * clamp(0.35 + c.depth / 26));
    });
    mesh.count = cells.length;
    spot.needsUpdate = size.needsUpdate = true;
  }
  return {
    mesh, material,
    get home() { return home; },
    update(eye, weather, dt, colour, speed = 0) {
      if (!(weather.mist > 0.01)) { mesh.visible = false; home = null; return; }
      const moved = home ? Math.hypot(eye.x - home.x, eye.z - home.z) : Infinity;
      if (moved > radius * 0.5 && speed < 500) settle(eye.x, eye.z);
      if (!home) return;
      grown = Math.min(1, grown + dt / 2.5);
      timeU.value = weather.time;
      amountU.value = weather.mist * grown * 0.36;
      colourU.value.copy(colour);
      mesh.visible = true;
    },
    dispose() {
      mesh.removeFromParent();
      mesh.geometry.dispose();
      material.dispose();
      map.dispose();
    },
  };
}
