// Route distances are atlas kilometres. Only the first few kilometres
// need easing to join the life-size southern gate to the wider world.
import { THREE } from '../vendor/crossing-cf7c979f.mjs';
import { atlasToWorld, sampleMiddleEarth } from './middleEarthTerrain.mjs';
import { deepingJourney } from './atlasJourney.mjs';

const { clamp, smoothstep } = THREE.MathUtils;
const start = deepingJourney(0);
// The local valley uses a life-size river and gate. The atlas centreline
// crosses that river twice before rejoining its own scale. Ease out of the
// gate along the west bank, matching both position and tangent at km 8.
const joinKm = 8;
function survey(km) {
  const p = deepingJourney(km / start.total);
  return atlasToWorld(p.x, p.z);
}
const gateZ = 580, join = survey(joinKm), tangent = survey(joinKm + .01);
const gradient = (tangent.x - join.x) / (tangent.z - join.z);
const endSpeed = (tangent.z - join.z) / .01;
const pass = Array.from({ length: 181 }, (_, i) => survey(joinKm + i / 10));

export function southRoadX(z) {
  if (z < join.z) return smoothstep(z, 790, join.z) * (join.x + gradient * (z - join.z));
  let i = 0, j = pass.length - 1;
  while (j > i + 1) {
    const m = (i + j) >> 1;
    if (pass[m].z > z) j = m;
    else i = m;
  }
  const a = pass[i], b = pass[j];
  return a.x + (b.x - a.x) * ((z - a.z) / (b.z - a.z));
}

// Cut a shallow saddle into the southern spur. Keep a broad, walkable
// crown through the centre and feather the shoulders into the existing hill.
export function southPassHeight(x, z, y) {
  if (z < 590 || z >= 4800 || x < -1400 || x > 600) return y;
  const distance = Math.abs(x - southRoadX(z));
  const width = 105 + 415 * smoothstep(z, 1650, 3000);
  if (distance >= width) return y;
  const grade = 34 * smoothstep(z, 590, 2080) + 12 * smoothstep(z, 1970, 2850)
    - 65 * smoothstep(z, 2850, 4480);
  const strength = (1 - smoothstep(distance, 28, width)) * (1 - smoothstep(z, 4310, 4800));
  return y + (grade - y) * strength;
}
const end = deepingJourney(1);
const mapFoot = atlasToWorld(end.x, end.z);
// The life-size keep reaches farther into the valley than its atlas icon.
export const rampFoot = { x: 30, z: -152 };
const keep = atlasToWorld(5, 72);
function point(fraction) {
  const p = deepingJourney(fraction);
  const { x, z } = atlasToWorld(p.x, p.z);
  if (p.km < joinKm) {
    const u = p.km / joinKm, v = 1 - u;
    const south = gateZ + (join.z - gateZ) * u * u * (3 - 2 * u)
      + joinKm * u * v * (100 * v - endSpeed * u);
    return { x: southRoadX(south), z: south, km: p.km, total: p.total };
  }
  const approach = smoothstep(p.km, p.total - 2.4, p.total);
  return {
    x: x + (keep.x + rampFoot.x - mapFoot.x) * approach,
    z: z + (keep.z + rampFoot.z - mapFoot.z) * approach,
    km: p.km, total: p.total,
  };
}

// The two arms of the Great West Road share this surveyed crossing with
// the Isen. Keep one level stone bed through the channel. The ramps sink
// into the natural gravel banks before the route bends in either direction.
const crossing = survey(38.5145);
const northBank = survey(38.4);
const bearing = Math.atan2(crossing.x - northBank.x, crossing.z - northBank.z);
const sin = Math.sin(bearing), cos = Math.cos(bearing);
const stage = sampleMiddleEarth(crossing.x, crossing.z).waterY;
const deck = along => stage + 1.23 + .030 * Math.abs(along);

export function fordHeight(x, z) {
  const dx = x - crossing.x, dz = z - crossing.z;
  const along = dx * sin + dz * cos;
  return Math.abs(along) <= 45 && Math.abs(dx * cos - dz * sin) <= 11
    ? deck(along) : -Infinity;
}

export function createIsenFord() {
  // Offset each course by half a block so the joints do not run the width
  // of the road. All stones and channel markers share a single draw.
  const stones = new THREE.InstancedMesh(new THREE.BoxGeometry(),
    new THREE.MeshStandardMaterial({ roughness: .76 }), 1200);
  stones.name = 'Fords of Isen';
  stones.position.set(crossing.x, stage, crossing.z);
  stones.rotation.y = bearing;
  const block = new THREE.Object3D(), tint = new THREE.Color();
  let id = 0, seed = 6509;
  const random = () => (seed = Math.imul(16807, seed) >>> 0) / 4294967296;
  function lay(x, y, z, width, height, length, colour, skew = 0) {
    block.position.set(x, y - stage - height * .5, z);
    block.scale.set(width, height, length);
    block.rotation.set(0, skew, 0);
    block.updateMatrix();
    stones.setMatrixAt(id, block.matrix);
    stones.setColorAt(id++, tint.setHex(colour).multiplyScalar(.73 + random() * .54));
  }
  for (let row = 0; row < 60; row++) {
    const z = (row - 29.5) * 1.5;
    const top = deck(z);
    for (let col = 0; col <= 10; col++) {
      const x = (col - 5) * 2.2 + (row % 2 - .5) * 1.1;
      lay(x, top - .035 * random(), z, 2.21, 3.2, 1.51, 0x978977);
    }
    for (const side of [-1, 1]) {
      const edge = side * (12 + random() * .45);
      lay(edge, top + random() * .26, z, 1.55, 3.6, 1.58, 0x696055, random() * .21);
      lay(edge + side * (1 + random()), top - random() * 1.9, z, 2, 3.6, 2.1, 0x49423a, random());
      if (row % 10 === 4) {
        lay(edge, top + 1.25, z, 1.6, 1.3, 1.65, 0x685e53);
        lay(edge, top + 3.25, z, 1.15, 2.1, 1.15, 0x998d7c);
        lay(edge, top + 3.55, z, 1.4, .32, 1.42, 0x514942);
      }
    }
  }
  stones.count = id;
  return stones;
}

export function worldRoadPose(input, valley = () => -Infinity) {
  const fraction = clamp(Number.isFinite(input) ? input : 0, 0, 1);
  const road = { ...point(fraction), fraction };
  const a = point(fraction - .009), b = point(fraction + .009);
  const dx = b.x - a.x, dz = b.z - a.z;
  const span = Math.hypot(dx, dz);
  const ground = (x, z) => Math.max(valley(x, z), sampleMiddleEarth(x, z, {}).y, fordHeight(x, z));
  const finish = smoothstep(road.km, road.total - 3, road.total);
  const x = road.x - 61 * finish, z = road.z + 85 * finish;
  const y = ground(x, z) + 42 * finish;
  const ford = 1 - smoothstep(Math.abs(road.km - 38.5145), .1, 1.45);
  const follow = 1 - finish;
  const behind = 258 - 136 * ford, side = 52 + 15 * ford;
  const cx = x + ((-behind * dx + side * dz) / span) * follow + 148 * finish;
  const cz = z - ((behind * dz + side * dx) / span) * follow - 465 * finish;
  let altitude = Math.max(y + 152 - 96 * ford, ground(cx, cz) + 92 - 58 * ford);
  // Look over ridges on the approach to the keep.
  for (let i = 1; i < 8; i++) {
    const t = i / 8;
    const h = ground(x + t * (cx - x), z + t * (cz - z));
    altitude = Math.max(altitude, y + (h - y + 9) / t);
  }
  return {
    pos: new THREE.Vector3(cx, altitude, cz),
    look: new THREE.Vector3(x, y + 5, z),
    fov: 46, speed: 120, road,
  };
}

// A narrow, filtered distance field follows the same path as the scrubber.
// Sample it on the existing terrain, so it cannot float above a bend or
// disappear under a different level of detail. Leave a border of zeroes.
const step = 5, width = 1024, height = 3264;
export function roadMask() {
  const data = new Uint8Array(width * height);
  const count = Math.ceil(start.total * 100);
  for (let i = 0; i <= count; i++) {
    const p = point(i / count);
    const u = (p.x + 2300) / step - .5, v = p.z / step - .5;
    const x = Math.round(u), z = Math.round(v);
    for (let j = z - 4; j <= z + 4; j++) {
      for (let k = x - 4; k <= x + 4; k++) {
        const distance = Math.sqrt((u - k) ** 2 + (v - j) ** 2) * step;
        const index = j * width + k;
        data[index] = Math.max(data[index], Math.round(255 * (1 - Math.min(1, distance / 20))));
      }
    }
  }
  const tex = new THREE.DataTexture(data, width, height, THREE.RedFormat);
  tex.minFilter = THREE.LinearMipmapLinearFilter;
  tex.magFilter = THREE.LinearFilter;
  tex.generateMipmaps = tex.needsUpdate = true;
  return tex;
}

export function roadCoverage(material, ground) {
  const mask = roadMask();
  material.addEventListener('dispose', () => mask.dispose());
  const { texture, vec2 } = THREE.TSL;
  const uv = ground.add(vec2(2300, 0)).div(vec2(width * step, height * step));
  return texture(mask, uv).r;
}
