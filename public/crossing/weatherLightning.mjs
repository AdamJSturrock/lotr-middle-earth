// A branching lightning bolt with its glow and ground contact.
// The path is AllWeatherJS's channel.js. The ribbons, halos and their light are ported from its src/lightning.js to a
// Three.js WebGPU node material (MIT, see allweather-NOTICE.md).
import { THREE } from '../vendor/crossing-cf7c979f.mjs';
import { buildChannel, maxChannelSegments } from './allweather/weather/channel.js';

const { attribute, texture, uv, vec4 } = THREE.TSL;

const clamp = (x) => Math.min(1, Math.max(0, x));

function plasmaMap() {
  const n = 96, bytes = new Uint8Array(4 * n * n);
  for (let i = 0; i < n * n; i++) {
    const u = ((i % n) + 0.5) * 2 / n - 1, v = (Math.floor(i / n) + 0.5) * 2 / n - 1, r2 = u * u + v * v;
    bytes.fill(255, 4 * i, 4 * i + 3);
    bytes[4 * i + 3] = Math.round(255 * Math.exp(-5.3 * r2) * clamp(2.5 * (1 - r2)));
  }
  const map = new THREE.DataTexture(bytes, n, n);
  map.minFilter = map.magFilter = THREE.LinearFilter;
  map.needsUpdate = true;
  return map;
}

/**
 * A branching bolt fixed in the world. It is rebuilt only when a new strike begins; a flash changes colours alone.
 * Widths grow with distance without the library's 2.7 m limit, because peaks here are seen from many kilometres away.
 */
export function createBoltLayer({ scene, seed = 1 }) {
  const step = 4, quadsMax = maxChannelSegments * 2 + Math.ceil(maxChannelSegments / step) + 3;
  const geometry = new THREE.BufferGeometry(), map = plasmaMap();
  const position = new THREE.BufferAttribute(new Float32Array(quadsMax * 12), 3);
  const colour = new THREE.BufferAttribute(new Float32Array(quadsMax * 12), 3).setUsage(THREE.DynamicDrawUsage);
  const tex = new THREE.BufferAttribute(new Float32Array(quadsMax * 8), 2), indices = new Uint16Array(quadsMax * 6);
  for (let i = 0; i < quadsMax; i++) indices.set([4 * i, 4 * i + 1, 4 * i + 2, 4 * i + 2, 4 * i + 1, 4 * i + 3], 6 * i);
  geometry.setAttribute('position', position);
  geometry.setAttribute('glowColour', colour);
  geometry.setAttribute('uv', tex);
  geometry.setIndex(new THREE.BufferAttribute(indices, 1));
  geometry.setDrawRange(0, 0);
  const material = new THREE.MeshBasicNodeMaterial({ transparent: true, blending: THREE.AdditiveBlending, side: THREE.DoubleSide,
    forceSinglePass: true, depthWrite: false, fog: false });
  material.name = 'Weather lightning';
  material.colorNode = vec4(attribute('glowColour', 'vec3'), texture(map, uv()).a);
  const mesh = new THREE.Mesh(geometry, material);
  mesh.name = 'Weather lightning';
  mesh.renderOrder = 7;
  mesh.frustumCulled = mesh.visible = false;
  mesh.raycast = () => {};
  scene.add(mesh);

  const A = new THREE.Vector3(), B = new THREE.Vector3(), tangent = new THREE.Vector3(), normal = new THREE.Vector3();
  const point = new THREE.Vector3(), eye = new THREE.Vector3(), aim = new THREE.Vector3();
  const upward = new THREE.Vector3(0, 1, 0), east = new THREE.Vector3(1, 0, 0);
  const energy = new Float32Array(maxChannelSegments), scatter = new Float32Array(maxChannelSegments), bloom = [];
  let segments = [], quads = 0, shown = -1, lastAge, strikeScale = 1;

  function corner(center, sign, w, u, v) {
    point.copy(center).addScaledVector(normal, sign * w);
    const k = 4 * quads + sign * 0.5 + 0.5 + 2 * u;
    position.setXYZ(k, point.x, point.y, point.z);
    tex.setXY(k, sign * 0.5 + 0.5, v);
  }
  function strip(width, round = false) {
    corner(A, -1, width, 0, round ? 0 : 0.5);
    corner(A, 1, width, 0, round ? 0 : 0.5);
    corner(B, -1, width, 1, round ? 1 : 0.5);
    corner(B, 1, width, 1, round ? 1 : 0.5);
    quads++;
  }
  function upload(attr) {
    attr.clearUpdateRanges();
    attr.addUpdateRange(0, quads * 4 * attr.itemSize);
    attr.needsUpdate = true;
  }
  function build(camera, s) {
    shown = s.id;
    lastAge = undefined;
    // Keep the geometry near its own origin so float positions stay exact out at the edge of the map.
    mesh.position.set(s.x, 0, s.z);
    segments = s.cloudY > s.y ? buildChannel({ x: 0, y: s.cloudY, z: 0, id: s.id, cloudX: s.cloudX - s.x, cloudZ: s.cloudZ - s.z }, seed, s.y) : [];
    camera.getWorldPosition(eye);
    eye.sub(mesh.position);
    const distance = aim.set(0, s.y, 0).sub(eye).length();
    const worldWidth = Math.max(0.58, distance * 0.00105 * Math.tan(camera.fov * Math.PI / 360) / 0.414);
    strikeScale = worldWidth / 2.2;
    quads = 0;
    for (let i = 0; i < segments.length; i++) {
      const seg = segments[i];
      A.copy(seg.a);
      B.copy(seg.b);
      tangent.subVectors(B, A);
      const length = tangent.length();
      tangent.normalize();
      aim.subVectors(A, eye);
      normal.crossVectors(tangent, aim);
      if (normal.lengthSq() < 1e-10) normal.crossVectors(tangent, Math.abs(tangent.y) > 0.9 ? east : upward);
      normal.normalize();
      const width = worldWidth * (seg.level === 0 ? 1.39 : 0.55 + seg.power * 0.37);
      A.addScaledVector(tangent, -width * 0.4);
      B.addScaledVector(tangent, width * 0.4);
      strip(width);
      const radius = width * (seg.level === 0 ? 8.8 : 5.5);
      tangent.crossVectors(aim, normal).normalize();
      A.addScaledVector(tangent, -radius * 0.83);
      B.addScaledVector(tangent, radius * 0.83);
      strip(radius, true);
      scatter[i] = length / (length + radius * 0.59);
      const veil = clamp(((s.cloudY - seg.a.y) / Math.min(102, (s.cloudY - s.y) * 0.26) - 0.46) / 0.54);
      energy[i] = veil * veil * seg.power * (seg.level === 0 ? 1 : seg.level === 1 ? 0.294 : seg.level === 2 ? 0.172 : 0.091);
    }
    bloom.length = 0;
    const radius = worldWidth * 53;
    for (let i = 0; i < segments.length && !segments[i].level; i += step) {
      let end = i;
      while (end < i + step - 1 && segments[end + 1]?.level === 0) end++;
      A.copy(segments[i].a);
      B.copy(segments[end].b);
      aim.subVectors(A, eye).normalize();
      normal.crossVectors(upward, aim).normalize();
      if (normal.lengthSq() < 1e-10) normal.copy(east);
      tangent.crossVectors(aim, normal).normalize();
      bloom.push({ t: segments[i].t0, weight: (A.distanceTo(B) / radius) * energy[i] });
      A.lerp(B, 0.5);
      B.copy(A).addScaledVector(tangent, radius);
      A.addScaledVector(tangent, -radius);
      strip(radius, true);
    }
    aim.set(0, s.y, 0).sub(eye);
    normal.crossVectors(upward, aim).normalize();
    if (normal.lengthSq() < 1e-10) normal.copy(east);
    const k = Math.max(1, strikeScale);
    A.set(0, s.y - 11 * k, 0);
    B.set(0, s.y + 18 * k, 0);
    strip(18 * k, true);
    A.y = s.y - 27 * k;
    B.y = s.y + 37 * k;
    strip(62 * k, true);
    A.set(s.cloudX - s.x, s.cloudY - 124 * k, s.cloudZ - s.z);
    B.set(s.cloudX - s.x, s.cloudY + 43 * k, s.cloudZ - s.z);
    strip(104 * k, true);
    geometry.setDrawRange(0, quads * 6);
    upload(position);
    upload(tex);
  }
  function paint(index, k, r, g, b) {
    for (let j = 4 * index; j < 4 * index + 4; j++) colour.setXYZ(j, k * r, k * g, k * b);
  }
  function illuminate(hit) {
    const { age, leader, returnStroke: stroke, impact, bolt } = hit;
    if (age === lastAge) return;
    lastAge = age;
    const branchFade = 0.085 + 0.915 * Math.exp(-Math.max(0, age) * 10);
    for (let i = 0; i < segments.length; i++) {
      const s = segments[i], fork = s.level !== 0;
      const length = clamp((leader - s.t0) / Math.max(0.003, s.t1 - s.t0));
      const rising = age < 0 ? 0 : clamp((age + 0.001 - (1 - s.t0) * 0.014) * 295);
      const first = age < 0 ? bolt * (fork ? 2.36 : 4.7) : 0.023 * (1 - rising);
      const k = energy[i] * length * (first + (fork ? branchFade : 1) * rising * (1.17 * bolt + 6.85 * stroke));
      paint(i * 2, k, 0.837, 0.893, 1);
      paint(i * 2 + 1, k * scatter[i] * (fork ? 0.154 : 0.225), 0.306, 0.448, 1);
    }
    for (let i = 0; i < bloom.length; i++) {
      const b = bloom[i], rise = clamp((age + 0.001 - (1 - b.t) * 0.014) * 295);
      paint(segments.length * 2 + i, b.weight * rise * (stroke * 0.58 + bolt * 0.115), 0.29, 0.38, 1);
    }
    paint(quads - 3, impact * 14, 1, 0.922, 0.824);
    paint(quads - 2, impact * 1.95, 0.49, 0.59, 1);
    paint(quads - 1, stroke * 0.51, 0.44, 0.55, 1);
    upload(colour);
  }
  return {
    mesh, material,
    get segments() { return segments.length; },
    update(camera, hit) {
      if (!hit || !(hit.bolt > 0.0001)) { mesh.visible = false; return; }
      if (hit.id !== shown) build(camera, hit.source);
      if (!segments.length) { mesh.visible = false; return; }
      illuminate(hit);
      mesh.visible = true;
    },
    dispose() {
      mesh.removeFromParent();
      geometry.dispose();
      material.dispose();
      map.dispose();
    },
  };
}
