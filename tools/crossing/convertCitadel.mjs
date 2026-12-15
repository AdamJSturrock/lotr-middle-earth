// node tools/crossing/convertCitadel.mjs ../MinasTirith.stl public/crossing/atlas/minas.dat
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { MeshoptEncoder, MeshoptSimplifier } from 'meshoptimizer';
import { Earcut } from 'three/src/extras/Earcut.js';

// The outer wall sits on a display plinth ending around STL Z = 4.2.
// Keep its narrow shoulder. The back cliff runs ~5.7 degrees off the X axis.
const floor = 4;
const yaw = Math.PI / 32;
const targetFaces = 82_000;

function readCitadel(stl) {
  const faces = stl.length >= 84 ? stl.readUInt32LE(80) : 0;
  if (!faces || stl.length !== 84 + faces * 50) throw new Error('Expected a binary STL');
  const soup = new Float32Array(faces * 9);
  const sin = Math.sin(yaw), cos = Math.cos(yaw);
  let used = 0;
  for (let p = 96; p < stl.length; p += 50) {
    // Snap just the crossing triangles' lower vertices to the ground plane.
    if (stl.readFloatLE(p + 8) <= floor && stl.readFloatLE(p + 20) <= floor && stl.readFloatLE(p + 32) <= floor) continue;
    for (let i = p; i < p + 36; i += 12) {
      const x = stl.readFloatLE(i), y = stl.readFloatLE(i + 4), z = stl.readFloatLE(i + 8);
      if (!Number.isFinite(x + y + z)) throw new Error('Non-finite STL position');
      // Rotate Z-up to Y-up, then place the gate on +Z without reflecting the mesh.
      soup[used++] = x * cos + y * sin;
      soup[used++] = Math.max(0, z - floor);
      soup[used++] = x * sin - y * cos;
    }
  }
  if (!used) throw new Error('No geometry above the plinth');
  const indices = MeshoptSimplifier.generatePositionRemap(soup.subarray(0, used), 3);
  const [remap, count] = MeshoptSimplifier.compactMesh(indices);
  const positions = new Float32Array(count * 3);
  for (let i = 0; i < remap.length; i++) {
    if (remap[i] !== 0xffffffff) positions.set(soup.subarray(i * 3, i * 3 + 3), remap[i] * 3);
  }
  return { positions, indices, faces };
}

function closeBase(positions, indices) {
  // The cut crosses a single continuous skirt. Follow its oriented edges in order.
  const next = new Map();
  for (let i = 0; i < indices.length; i++) {
    const a = indices[i], b = indices[i % 3 === 2 ? i - 2 : i + 1];
    if (positions[a * 3 + 1] === 0 && positions[b * 3 + 1] === 0) {
      if (next.has(a)) throw new Error('Ambiguous plinth boundary');
      next.set(a, b);
    }
  }
  const rim = [], xz = [];
  const start = next.keys().next().value;
  let v = start;
  while (next.has(v)) {
    rim.push(v);
    xz.push(positions[v * 3], positions[v * 3 + 2]);
    const to = next.get(v);
    next.delete(v);
    v = to;
  }
  if (next.size || v !== start || rim.length < 3) throw new Error('Expected one closed plinth outline');
  // Earcut returns CCW triangles in XZ, which face down in Three.js.
  const cap = Earcut.triangulate(xz, [], 2);
  if (cap.length !== (rim.length - 2) * 3) throw new Error('Incomplete underside');
  const closed = new Uint32Array(indices.length + cap.length);
  closed.set(indices);
  closed.set(cap.map(i => rim[i]), indices.length);
  return closed;
}

// A collapsed sliver can leave two coincident, oppositely wound triangles.
// Drop both faces before reordering so unused tip vertices disappear too.
function removeFins(indices) {
  const faces = new Map();
  for (let i = 0; i < indices.length; i += 3) {
    const a = indices[i], b = indices[i + 1], c = indices[i + 2];
    const lo = Math.min(a, b, c), hi = Math.max(a, b, c);
    const key = `${lo}/${a + b + c - lo - hi}/${hi}`;
    if (!faces.delete(key)) faces.set(key, i);
  }
  let used = 0;
  for (const i of faces.values()) {
    indices.copyWithin(used, i, i + 3);
    used += 3;
  }
  return indices.subarray(0, used);
}

function pack(positions, indices) {
  const [remap, count] = MeshoptEncoder.reorderMesh(indices, true, false);
  if (count >= 65536 || indices.length / 3 < 40_000 || indices.length / 3 > 85_000) {
    throw new Error(`Mesh outside budget: ${count} vertices, ${indices.length / 3} faces`);
  }
  const min = [Infinity, Infinity, Infinity], max = min.map(() => -Infinity);
  for (let i = 0; i < remap.length; i++) {
    if (remap[i] === 0xffffffff) continue;
    for (let k = 0; k < 3; k++) {
      min[k] = Math.min(min[k], positions[3 * i + k]);
      max[k] = Math.max(max[k], positions[3 * i + k]);
    }
  }
  const height = max[1] - min[1];
  const center = [(min[0] + max[0]) / 2, min[1], (min[2] + max[2]) / 2];
  const out = Buffer.alloc(8 + 6 * count + 2 * indices.length);
  if (out.length >= 900_000 || !(height > 0)) throw new Error('Invalid mesh size');
  out.writeUInt32LE(count, 0);
  out.writeUInt32LE(indices.length, 4);
  for (let i = 0; i < remap.length; i++) {
    if (remap[i] === 0xffffffff) continue;
    for (let k = 0; k < 3; k++) {
      const value = (positions[3 * i + k] - center[k]) / height;
      const unit = k === 1 ? value : (value + 2) / 4;
      out.writeUInt16LE(Math.round(unit * 65535), 8 + 6 * remap[i] + 2 * k);
    }
  }
  indices.forEach((index, i) => out.writeUInt16LE(index, 8 + 6 * count + 2 * i));
  console.log({ vertices: count, faces: indices.length / 3, bytes: out.length,
    dimensions: max.map((v, k) => (v - min[k]) / height), front: '+Z' });
  return out;
}

const [src, dest] = process.argv.slice(2);
if (!src || !dest || process.argv.length !== 4 || resolve(src) === resolve(dest)) {
  throw new Error('Usage: node tools/crossing/convertCitadel.mjs <source.stl> <dest.dat>');
}
await Promise.all([MeshoptSimplifier.ready, MeshoptEncoder.ready]);
const { positions, indices, faces } = readCitadel(readFileSync(src));
const closed = closeBase(positions, indices);
const [mesh, error] = MeshoptSimplifier.simplify(closed, positions, 3, targetFaces * 3, 0.01, ['Prune']);
console.log({ sourceFaces: faces, trimmedFaces: closed.length / 3, error });
const data = pack(positions, removeFins(mesh));
mkdirSync(dirname(dest), { recursive: true });
writeFileSync(dest, data);
