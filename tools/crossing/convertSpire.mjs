// node tools/crossing/convertSpire.mjs ../BaradDurV2.obj public/crossing/atlas/barad.dat
import { createReadStream } from 'node:fs';
import { mkdir, writeFile } from 'node:fs/promises';
import { dirname, resolve } from 'node:path';
import { MeshoptSimplifier as meshopt } from 'meshoptimizer/simplifier';
import { Vector3 } from 'three';
import { Earcut } from 'three/src/extras/Earcut.js';

const [src, dest] = process.argv.slice(2);
if (!src || !dest || resolve(src) === resolve(dest)) {
  throw new Error('Usage: node tools/crossing/convertSpire.mjs <source.obj> <destination.dat>');
}
await meshopt.ready;

// The bridge approaches the tower along +Z. Discard the display plinth and
// bury the bottoms of the cliffs up to the original rocky surface.
const floor = -365;
const crown = 'ToptowerPiece.001';
const structure = { xyz: [], triangles: [] };
const result = { xyz: [], triangles: [] };
let object, vertexCount = 0, faceCount = 0;

function append(mesh, positions, indices) {
  const offset = mesh.xyz.length / 3;
  for (const p of positions) mesh.xyz.push(p);
  for (const i of indices) mesh.triangles.push(offset + i);
}

function reduce(mesh, target) {
  const xyz = Float32Array.from(mesh.xyz);
  const ids = Uint32Array.from(mesh.triangles);
  const weld = meshopt.generatePositionRemap(xyz, 3);
  for (let i = 0; i < ids.length; i++) ids[i] = weld[ids[i]];
  const [indices] = meshopt.simplify(ids, xyz, 3, Math.min(ids.length, target * 3), 1, ['Prune']);
  const [remap, count] = meshopt.compactMesh(indices);
  const compact = new Float32Array(count * 3);
  for (let i = 0; i < remap.length; i++) {
    const j = remap[i];
    if (j < count) compact.set(xyz.subarray(3 * i, 3 * i + 3), 3 * j);
  }
  append(result, compact, indices);
}

function finishObject() {
  if (!object?.triangles.length) return;
  const { name, xyz, triangles } = object;
  if (name === crown) {
    // Keep both horn tips and the thin, curved inner edges at source detail.
    append(result, xyz, triangles);
  } else if (/rock|basalt|cliff/i.test(name)) {
    // Work on scanned rocks individually to bound WASM memory.
    reduce(object, Math.max(100, Math.round(triangles.length / 3 * 0.016)));
  } else {
    append(structure, xyz, triangles);
  }
}

// Project concave OBJ polygons onto their dominant plane. Earcut returns
// positive winding in 2D, so restore the source winding on the way out.
function triangulate(poly, xyz, triangles) {
  if (poly.length === 3) {
    triangles.push(poly[0], poly[1], poly[2]);
    return;
  }
  const normal = [0, 0, 0];
  let a = poly.at(-1) * 3;
  for (const id of poly) {
    const b = id * 3;
    for (let k = 0; k < 3; k++) {
      const u = (k + 1) % 3, v = (k + 2) % 3;
      normal[k] += (xyz[a + u] - xyz[b + u]) * (xyz[a + v] + xyz[b + v]);
    }
    a = b;
  }
  const magnitude = normal.map(Math.abs);
  const axis = magnitude.indexOf(Math.max(...magnitude));
  const uv = [];
  for (const i of poly) uv.push(xyz[3 * i + (axis + 1) % 3], xyz[3 * i + (axis + 2) % 3]);
  const ids = Earcut.triangulate(uv);
  if (normal[axis] < 0) ids.reverse();
  for (const i of ids) triangles.push(poly[i]);
}

function line(s) {
  if (s[1] !== ' ') return; // Ignore UVs, normals and materials.
  if (s[0] === 'o') {
    finishObject();
    const name = s.slice(2).trim();
    object = name.startsWith('RoundModelBase') ? null :
      { name, start: vertexCount, xyz: [], triangles: [] };
  } else if (s[0] === 'v') {
    vertexCount++;
    if (!object) return;
    const [, x, y, z] = s.split(' ');
    object.xyz.push(+x, Math.max(floor, +y), +z);
  } else if (s[0] === 'f') {
    faceCount++;
    if (!object) return;
    const { xyz, triangles, start } = object;
    const poly = [];
    let visible = false;
    // Blender exports each object's vertices before its faces, globally numbered.
    for (let p = 2; p < s.length; ) {
      let id = 0;
      while (s.charCodeAt(p) >= 48 && s.charCodeAt(p) <= 57) id = 10 * id + s.charCodeAt(p++) - 48;
      id -= start + 1;
      if (id < 0 || id * 3 >= xyz.length) throw new Error('Invalid OBJ index in ' + object.name);
      poly.push(id);
      if (xyz[id * 3 + 1] > floor) visible = true;
      p = s.indexOf(' ', p);
      if (p < 0) break;
      p++;
    }
    if (visible) triangulate(poly, xyz, triangles);
  }
}

let tail = '';
for await (const chunk of createReadStream(src, { encoding: 'utf8', highWaterMark: 256 * 1024 })) {
  const lines = (tail + chunk).split('\n');
  tail = lines.pop();
  for (const s of lines) line(s);
}
if (tail) line(tail);
finishObject();
const before = result.triangles.length / 3;
reduce(structure, 78000 - before);
console.log({ vertexCount, faceCount, before, simplified: result.triangles.length / 3 });

const { xyz, triangles } = result;
const lo = [Infinity, Infinity, Infinity], hi = [-Infinity, -Infinity, -Infinity];
for (const id of triangles) {
  for (let k = 0; k < 3; k++) {
    const p = xyz[3 * id + k];
    lo[k] = Math.min(lo[k], p);
    hi[k] = Math.max(hi[k], p);
  }
}
const height = hi[1] - lo[1];
const origin = [(lo[0] + hi[0]) / 2, lo[1], (lo[2] + hi[2]) / 2];
const normalized = (p, k) => (p - origin[k]) / height;
// Midpoint of the two inner edges at OBJ y=600. The horns are slightly
// rotated relative to the bridge. A radius of 0.036 leaves room for glow.
console.log({ lo, hi, origin, height, socket: [1.61, 600, -5.707].map(normalized) });

const packed = xyz.map((p, i) => {
  const value = normalized(p, i % 3);
  const q = Math.round(65535 * (i % 3 === 1 ? value : (value + 2) / 4));
  if (!(q >= 0 && q <= 65535)) throw new Error('Position outside encoding range');
  return q;
});

// Quantization can collapse thin triangles. Only index vertices used by
// nonzero-area triangles and merge identical quantized positions.
const groups = new Map(), positions = [], indices = [];
const faces = new Set();
for (let i = 0; i < triangles.length; i += 3) {
  const a = 3 * triangles[i], b = 3 * triangles[i + 1], c = 3 * triangles[i + 2];
  const x = packed[b] - packed[a], y = packed[b + 1] - packed[a + 1], z = packed[b + 2] - packed[a + 2];
  const u = packed[c] - packed[a], v = packed[c + 1] - packed[a + 1], w = packed[c + 2] - packed[a + 2];
  if (x * v === y * u && y * w === z * v && z * u === x * w) continue;
  // The X/Z quantization step is four times the Y step. Split folds
  // over 120 degrees so opposite sides of thin fins do not cancel out
  // when the loader calls computeVertexNormals().
  const normal = new Vector3(y * w - z * v, 4 * (z * u - x * w), x * v - y * u).normalize();
  const face = [];
  for (const p of [a, b, c]) {
    const key = packed[p] * 2 ** 32 + packed[p + 1] * 65536 + packed[p + 2];
    if (!groups.has(key)) groups.set(key, []);
    const variants = groups.get(key);
    let group = variants.find(g => g.normals.every(n => n.dot(normal) > -0.5));
    if (!group) {
      group = { id: positions.length / 3, normals: [] };
      variants.push(group);
      positions.push(packed[p], packed[p + 1], packed[p + 2]);
    }
    group.normals.push(normal);
    face.push(group.id);
  }
  const key = face.slice().sort((i, j) => i - j).join(',');
  if (!faces.has(key)) indices.push(...face);
  faces.add(key);
}
const vertices = positions.length / 3;
const bytes = 8 + 2 * (positions.length + indices.length);
console.log({ vertices, triangles: indices.length / 3, bytes });
if (vertices >= 65536 || bytes >= 900000 || indices.length < 120000 || indices.length > 255000) {
  throw new Error('Mesh outside spire budget');
}
const data = Buffer.alloc(bytes);
data.writeUInt32LE(vertices);
data.writeUInt32LE(indices.length, 4);
let cursor = 8;
for (const values of [positions, indices]) {
  for (const value of values) cursor = data.writeUInt16LE(value, cursor);
}
await mkdir(dirname(dest), { recursive: true });
await writeFile(dest, data);
