import { THREE } from '../vendor/crossing-cf7c979f.mjs';

// Measured between the two tips in the normalized Barad-dûr mesh.
export const socket = new THREE.Vector3(.028351, .939424, -.208804);

// BLN1 stores local centimetres in Three axes and one sRGB colour per
// vertex. The Blender exporter already duplicates sharp colour boundaries.
export function readArchitecture(data) {
  const view = new DataView(data);
  if (data.byteLength < 12 || view.getUint32(0) !== 0x424c4e31) throw new Error('Invalid BLN1 landmark');
  const n = view.getUint32(4, true), size = view.getUint32(8, true);
  const end = 12 + n * 10;
  if (n < 3 || n > 65535 || size < 3 || size % 3 || end + size * 2 !== data.byteLength) {
    throw new Error('Invalid landmark dimensions');
  }
  const index = new Uint16Array(data, end, size);
  if (index.some(i => i >= n)) throw new Error('Invalid landmark index');
  const pos = new Float32Array(n * 3), rgb = new Float32Array(n * 3);
  const color = new THREE.Color();
  for (let i = 0, j = 12; i < n; i++, j += 10) {
    for (let k = 0; k < 3; k++) pos[3*i+k] = view.getInt16(j + 2*k, true) / 100000;
    color.setRGB(view.getUint8(j+6)/255, view.getUint8(j+7)/255, view.getUint8(j+8)/255,
      THREE.SRGBColorSpace).toArray(rgb, i*3);
  }
  const geo = new THREE.BufferGeometry();
  geo.setIndex(new THREE.BufferAttribute(index, 1));
  geo.setAttribute('position', new THREE.BufferAttribute(pos, 3));
  geo.setAttribute('color', new THREE.BufferAttribute(rgb, 3));
  geo.computeVertexNormals();
  return geo;
}

export async function geometry(name, signal) {
  const response = await fetch(new URL('./atlas/' + name + '.dat', import.meta.url), { signal });
  if (!response.ok) throw new Error('Missing model: ' + name);
  const data = await response.arrayBuffer();
  if (name !== 'barad' && name !== 'minas') return readArchitecture(data);
  const [count, length] = new Uint32Array(data, 0, 2);
  if (count > 65535 || length % 3 || 8 + 6 * count + 2 * length !== data.byteLength) {
    throw new Error('Invalid landmark: ' + name);
  }
  const xyz = new Uint16Array(data, 8, 3 * count);
  const pos = new Float32Array(xyz.length);
  for (let j = 0; j < xyz.length; j++) {
    pos[j] = j % 3 === 1 ? xyz[j] / 65535 : xyz[j] * (4 / 65535) - 2;
  }
  const geo = new THREE.BufferGeometry();
  geo.setIndex(new THREE.BufferAttribute(new Uint16Array(data, 8 + xyz.byteLength, length), 1));
  geo.setAttribute('position', new THREE.BufferAttribute(pos, 3));
  geo.computeVertexNormals();
  return geo;
}

// This local emission term lights only the faces around the Eye. No
// scene-wide light loop or additional shadow pass is needed.
export function reflectedFire(time) {
  const { positionLocal, normalLocal, vec3, dot, exp, smoothstep, sin, mx_noise_float } = THREE.TSL;
  const delta = vec3(socket.x, socket.y, socket.z).sub(positionLocal);
  const d = delta.mul(vec3(18, 14, 20));
  const facing = dot(delta.normalize(), normalLocal).max(0).mul(.84).add(.16);
  const spill = exp(dot(d, d).negate()).mul(smoothstep(.84, .91, positionLocal.y));
  const grain = mx_noise_float(positionLocal.mul(330)).mul(.38).add(.93);
  const pulse = sin(time.mul(8.1)).mul(.057).add(sin(time.mul(16.9)).mul(.028)).add(1);
  return vec3(3.3, .93, .14).mul(spill.mul(facing).mul(grain).mul(pulse));
}
