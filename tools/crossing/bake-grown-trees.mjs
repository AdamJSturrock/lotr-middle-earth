// Grow Middle-earth's trees with ProcThreeTree and pack them for the browser.
//   node tools/crossing/bake-grown-trees.mjs <ProcThreeTree checkout> [--floor]
// Writes public/crossing/forest-trees/ and its manifest, grownTreeFiles.mjs. With --floor it also grows the
// ferns, boulders and leaf litter of the test grove into public/crossing/grove/, which git ignores.
// Grown with ProcThreeTree commit d356b5c (2.17.3 and one leaf fix).
import { createHash } from 'node:crypto';
import { mkdirSync, readdirSync, rmSync, writeFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { pathToFileURL } from 'node:url';
import { gzipSync } from 'node:zlib';
import { MeshoptEncoder } from 'meshoptimizer';
import sharp from 'sharp';
import { FANGORN_SPECIES, RECIPE_TONE } from '../../public/crossing/forestSpecies.mjs';
import { bakeForestAtlas } from './forestAtlasBake.mjs';

const args = process.argv.slice(2);
const withFloor = args.includes('--floor');
const source = resolve(args.find(a => !a.startsWith('--')) ?? '../ProcThreeTree');
const { createTree, createMeshLOD } = await import(pathToFileURL(source + '/src/index.js').href);
await MeshoptEncoder.ready;
const treeDir = 'public/crossing/forest-trees/', groveDir = 'public/crossing/grove/';
rmSync(treeDir, { recursive: true, force: true });
mkdirSync(treeDir, { recursive: true });
let bytes = 0;

// Tree files carry their own hash, so a browser may keep them forever.
function keep(name, type, data) {
  const file = name + '-' + createHash('sha256').update(data).digest('hex').slice(0, 10) + '.' + type;
  writeFileSync(treeDir + file, data);
  bytes += data.length;
  return file;
}

const ancient = { habit: 'moss', flare: 1.9, surfaceRoots: .55, bend: 1.05, irregularity: 1.35, twist: 1.15, lichen: .85 };
// `levels` are [bark detail, leaf detail] for the near, middle and far meshes.
const species = {
  oak: { name: 'Sessile Oak', height: 24, recipe: { ...ancient, spread: .76, radius: 1.06, flare: 1.15, surfaceRoots: .4, leaf: '#4a5a2c', tips: '#858a4c', bark: '#6b6052' },
    spray: { leaves: 11, scale: .33 }, levels: [[.15, .17], [.028, .045], [.005, .006]] },
  beech: { name: 'Silver Beech', height: 26, recipe: { ...ancient, spread: .68, radius: .8, flare: 1.35, surfaceRoots: .45, rootType: 'buttress', leaf: '#3f5432', tips: '#7a8648', bark: '#766d60' },
    spray: { leaves: 17, scale: .215 }, levels: [[.15, .15], [.028, .04], [.005, .005]] },
  spruce: { name: 'Norway Spruce', height: 30, recipe: { habit: 'old', spread: .36, radius: .62, flare: 1.1, irregularity: .8, lichen: .7, leaf: '#2c4232', tips: '#566b4a', bark: '#5f5348' },
    spray: { leaves: 11, scale: .37 }, fill: .08, levels: [[.12, .27], [.028, .12], [.005, .016]] },
};
// The two trees of each kind in forestSpecies.mjs.
const kinds = {
  FangornOak: [['oak', 11], ['oak', 27]],
  MethedrasSpruce: [['spruce', 19], ['spruce', 7]],
  FangornBeech: [['beech', 11], ['beech', 42]],
};
// Forest floor of the test grove. `scale` enlarges the model.
const floor = {
  fern: { species: 'Royal Fern', scale: 1, recipe: { planes: 'star' }, levels: [null] },
  ladyfern: { species: 'Lady Fern', scale: 1.1, recipe: { planes: 'star' }, levels: [null] },
  boulder: { species: 'Granite Boulder', scale: 1.8, recipe: {}, levels: [.1, .03] },
};

const linear = v => v <= .04045 ? v / 12.92 : ((v + .055) / 1.055) ** 2.4;
const srgb = v => v <= .0031308 ? 12.92 * v : 1.055 * v ** (1 / 2.4) - .055;

// How much sky each point sees through the crown. Leaves fill a coarse grid,
// and every vertex looks outward and up through it.
function skylight(mesh, height) {
  const n = 40, half = height * .75, cell = 2 * half / n;
  const density = new Float32Array(n * n * n);
  const at = (x, y, z) => {
    const i = Math.floor((x + half) / cell), j = Math.floor(y / cell), k = Math.floor((z + half) / cell);
    return i < 0 || j < 0 || k < 0 || i >= n || j >= n || k >= n ? -1 : i + n * (j + n * k);
  };
  const p = mesh.leaf.attributes.position.array, idx = mesh.leaf.index.array;
  for (let t = 0; t < idx.length; t += 3) {
    const a = idx[t] * 3, b = idx[t + 1] * 3, c = idx[t + 2] * 3;
    const u = [p[b] - p[a], p[b + 1] - p[a + 1], p[b + 2] - p[a + 2]], v = [p[c] - p[a], p[c + 1] - p[a + 1], p[c + 2] - p[a + 2]];
    const area = .5 * Math.hypot(u[1] * v[2] - u[2] * v[1], u[2] * v[0] - u[0] * v[2], u[0] * v[1] - u[1] * v[0]);
    const q = at((p[a] + p[b] + p[c]) / 3, (p[a + 1] + p[b + 1] + p[c + 1]) / 3, (p[a + 2] + p[b + 2] + p[c + 2]) / 3);
    if (q >= 0) density[q] += area * .5 * .42 / cell ** 3; // mean projected area, less the cut-out
  }
  const rays = [];
  for (let i = 0; i < 18; i++) {
    const y = .06 + .94 * (i + .5) / 18, r = Math.sqrt(1 - y * y), f = i * 2.39996;
    rays.push([r * Math.cos(f), y, r * Math.sin(f), .35 + y]);
  }
  const total = rays.reduce((s, r) => s + r[3], 0);
  const cache = new Map();
  return (x, y, z) => {
    const key = Math.round(x / cell * 2) + ',' + Math.round(y / cell * 2) + ',' + Math.round(z / cell * 2);
    if (cache.has(key)) return cache.get(key);
    let sum = 0;
    for (const [dx, dy, dz, w] of rays) {
      let depth = 0;
      for (let s = .9; s < n; s++) {
        const q = at(x + dx * s * cell, y + dy * s * cell, z + dz * s * cell);
        if (q < 0) break;
        depth += density[q] * cell;
      }
      sum += w * Math.exp(-depth * .62);
    }
    cache.set(key, sum / total);
    return sum / total;
  };
}

// Twigs thinner than the limit vanish behind the leaves at a distance. Each
// limb is its own connected piece, so its area and length give its radius.
function dropTwigs(geometry, limit) {
  const p = geometry.attributes.position.array, index = geometry.index.array;
  const parent = Int32Array.from({ length: p.length / 3 }, (_, i) => i);
  const root = i => { while (parent[i] !== i) i = parent[i] = parent[parent[i]]; return i; };
  for (let i = 0; i < index.length; i += 3) for (const j of [1, 2]) parent[root(index[i + j])] = root(index[i]);
  const limbs = new Map();
  for (let i = 0; i < index.length; i += 3) {
    const id = root(index[i]);
    const limb = limbs.get(id) ?? limbs.set(id, { area: 0, lo: [1e9, 1e9, 1e9], hi: [-1e9, -1e9, -1e9] }).get(id);
    const [a, b, c] = [0, 1, 2].map(j => index[i + j] * 3);
    const u = [0, 1, 2].map(k => p[b + k] - p[a + k]), v = [0, 1, 2].map(k => p[c + k] - p[a + k]);
    limb.area += .5 * Math.hypot(u[1] * v[2] - u[2] * v[1], u[2] * v[0] - u[0] * v[2], u[0] * v[1] - u[1] * v[0]);
    for (const q of [a, b, c]) for (let k = 0; k < 3; k++) { limb.lo[k] = Math.min(limb.lo[k], p[q + k]); limb.hi[k] = Math.max(limb.hi[k], p[q + k]); }
  }
  for (const limb of limbs.values()) limb.keep = limb.area / (2 * Math.PI * Math.hypot(...limb.hi.map((h, k) => h - limb.lo[k]))) > limit;
  const kept = [];
  for (let i = 0; i < index.length; i += 3) if (limbs.get(root(index[i])).keep) kept.push(index[i], index[i + 1], index[i + 2]);
  const result = geometry.clone();
  result.setIndex(kept);
  return result;
}

// The moss the library lays on low bark is spring green. Fiordland pillow
// moss is darker and browner, and everything under the canopy is muted.
function ageBark({ attributes: { color } }) {
  for (let i = 0; i < color.count; i++) {
    const r = color.getX(i), g = color.getY(i), b = color.getZ(i);
    // Keep just the thickest of it. The page lays its own moss over the top.
    const green = Math.min(1, Math.max(0, (g - Math.max(r, b)) * 1.5 - .25)), luma = .3 * r + .59 * g + .11 * b;
    const even = Math.min(.62, luma * .8), bare = [1.06, 1, .88].map(c => c * even), moss = [.40, .47, .24].map(c => c * even * 1.5);
    color.setXYZ(i, ...bare.map((c, k) => c + (moss[k] - c) * green * .75));
  }
}

// One leaf per card looks giant from the path. Redraw each quarter of the
// atlas as a twig with many small leaves. The card and its UVs stay the same.
function sprayMaps({ albedo, normal }, { leaves, scale }) {
  const n = albedo.image.width, half = n / 2, source = albedo.image.data, bumps = normal.image.data;
  const rgba = new Float32Array(n * n * 4), tilt = new Float32Array(n * n * 3);
  for (let i = 0; i < tilt.length; i += 3) tilt[i + 2] = 1;
  let seed = 9;
  const rand = () => (seed = Math.imul(seed, 1664525) + 1013904223 >>> 0) / 4294967296;
  // The box each source leaf fills in its quarter, base to tip along +v.
  const boxes = [0, 1, 2, 3].map(q => {
    const ox = (q % 2) * half, oy = (q >> 1) * half, box = [half, half, 0, 0];
    for (let y = 0; y < half; y++) for (let x = 0; x < half; x++) if (source[((oy + y) * n + ox + x) * 4 + 3] > 110) {
      box[0] = Math.min(box[0], x); box[1] = Math.min(box[1], y); box[2] = Math.max(box[2], x); box[3] = Math.max(box[3], y);
    }
    return { ox, oy, x0: box[0], y0: box[1], w: box[2] - box[0], h: box[3] - box[1] };
  });
  const mean = [0, 0, 0];
  let weight = 0;
  for (let i = 0; i < source.length; i += 4) if (source[i + 3] > 200) { for (let k = 0; k < 3; k++) mean[k] += source[i + k]; weight++; }
  for (let k = 0; k < 3; k++) mean[k] /= weight;
  for (let i = 0; i < rgba.length; i += 4) for (let k = 0; k < 3; k++) rgba[i + k] = mean[k] * .8;
  const stemX = t => .5 + .035 * Math.sin(t * 5.2);
  for (let q = 0; q < 4; q++) {
    const { ox, oy } = boxes[q];
    for (let y = 2; y < half * .9; y++) for (let x = 0; x < half; x++) {
      const t = y / half, d = Math.abs(x / half - stemX(t)), r = .0075 * (1.15 - t);
      if (d > r * 1.6) continue;
      const i = ((oy + y) * n + ox + x) * 4, a = Math.min(1, (r * 1.6 - d) / (r * .6));
      [74, 62, 44].forEach((c, k) => { rgba[i + k] = c; });
      rgba[i + 3] = 255 * a;
    }
    for (let j = 0; j < leaves; j++) {
      const last = j === leaves - 1, t = last ? .80 : .07 + .75 * j / (leaves - 1) + (rand() - .5) * .03;
      const side = j % 2 ? 1 : -1, angle = last ? (rand() - .5) * .4 : side * (1.36 - .6 * t + (rand() - .5) * .55);
      const s = scale * (last ? .72 : (1.04 - .34 * t) * (.85 + rand() * .3));
      const from = boxes[rand() * 4 | 0], aspect = from.w / from.h, c = Math.cos(angle), z = Math.sin(angle);
      const bx = stemX(t), by = t, light = .8 + .34 * rand(), lean = [(rand() - .5) * .5, (rand() - .5) * .5];
      const R = s * 1.15, x0 = Math.max(0, (bx - R) * half | 0), x1 = Math.min(half - 1, (bx + R) * half | 0);
      const y0 = Math.max(0, (by - R) * half | 0), y1 = Math.min(half - 1, (by + R) * half | 0);
      for (let y = y0; y <= y1; y++) for (let x = x0; x <= x1; x++) {
        const dx = x / half - bx, dy = y / half - by;
        const along = (dx * z + dy * c) / s, across = (dx * c - dy * z) / s;
        const u = across / aspect + .5;
        if (along < 0 || along > 1 || u < 0 || u > 1) continue;
        const sx = from.ox + from.x0 + u * from.w, sy = from.oy + from.y0 + along * from.h;
        const ix = Math.min(n - 2, sx | 0), iy = Math.min(n - 2, sy | 0), fx = sx - ix, fy = sy - iy;
        const pick = (data, k) => (data[(iy * n + ix) * 4 + k] * (1 - fx) + data[(iy * n + ix + 1) * 4 + k] * fx) * (1 - fy)
          + (data[((iy + 1) * n + ix) * 4 + k] * (1 - fx) + data[((iy + 1) * n + ix + 1) * 4 + k] * fx) * fy;
        const a = Math.min(1, Math.max(0, (pick(source, 3) / 255 - .3) / .35));
        if (!a) continue;
        const i = ((oy + y) * n + ox + x) * 4, g = (oy + y) * n + ox + x, shade = light * (.74 + .26 * Math.min(1, along * 2.4));
        for (let k = 0; k < 3; k++) rgba[i + k] += (pick(source, k) * shade - rgba[i + k]) * a;
        rgba[i + 3] = Math.max(rgba[i + 3], 255 * a);
        const nx = pick(bumps, 0) / 127.5 - 1, ny = pick(bumps, 1) / 127.5 - 1;
        const turned = [nx * c + ny * z + lean[0], -nx * z + ny * c + lean[1], 1];
        for (let k = 0; k < 3; k++) tilt[g * 3 + k] += (turned[k] - tilt[g * 3 + k]) * a;
      }
    }
  }
  const bump = new Uint8Array(n * n * 4);
  for (let i = 0; i < n * n; i++) {
    const len = Math.hypot(tilt[i * 3], tilt[i * 3 + 1], tilt[i * 3 + 2]);
    for (let k = 0; k < 3; k++) bump[i * 4 + k] = 127.5 + 127.5 * tilt[i * 3 + k] / len;
    bump[i * 4 + 3] = 255;
  }
  albedo.image = { data: Uint8Array.from(rgba, v => Math.min(255, v)), width: n, height: n };
  normal.image = { data: bump, width: n, height: n };
}

// Old man's beard. Pale strands hang from the undersides of the limbs, each
// tuft two crossed strips. The library's own hanging moss costs 35,000 triangles.
function beard(geometry, height, count, seed, sky) {
  const p = geometry.attributes.position.array, m = geometry.attributes.normal.array, index = geometry.index.array;
  const spots = [];
  for (let i = 0; i < index.length; i += 3) {
    const v = index[i] * 3, y = p[v + 1] / height, r = Math.hypot(p[v], p[v + 2]);
    if (m[v + 1] < -.35 && y > .26 && y < .82 && r > 1.1 && sky(p[v], p[v + 1], p[v + 2]) < .5) spots.push(v);
  }
  let s = seed * 7919 + 1;
  const rand = () => (s = Math.imul(s, 1664525) + 1013904223 >>> 0) / 4294967296;
  const pos = [], nrm = [], uv = [], col = [], wind = [], idx = [];
  for (let i = 0; i < count && spots.length; i++) {
    const v = spots[rand() * spots.length | 0], long = .45 + 1.5 * rand() ** 2, wide = .13 + .2 * rand(), yaw = rand() * Math.PI, tile = rand() * 4 | 0;
    const phase = rand() * 255, tone = .8 + rand() * .35;
    for (let k = 0; k < 2; k++) {
      const a = yaw + k * Math.PI / 2, dx = Math.cos(a) * wide, dz = Math.sin(a) * wide, first = pos.length / 3;
      for (const [side, down] of [[-1, 0], [1, 0], [-1, .5], [1, .5], [-1, 1], [1, 1]]) {
        pos.push(p[v] + dx * side, p[v + 1] + .03 - down * long, p[v + 2] + dz * side);
        nrm.push(-Math.sin(a) * .6, .8, Math.cos(a) * .6);
        uv.push((tile + .5 + side * .48) / 4, down);
        col.push(tone, tone, tone);
        wind.push(down * 255, phase);
      }
      idx.push(first, first + 2, first + 1, first + 1, first + 2, first + 3, first + 2, first + 4, first + 3, first + 3, first + 4, first + 5);
    }
  }
  const attr = (array, itemSize) => ({ array: Float32Array.from(array), itemSize, count: array.length / itemSize,
    getX(i) { return this.array[i * itemSize]; }, getY(i) { return this.array[i * itemSize + 1]; }, getZ(i) { return this.array[i * itemSize + 2]; },
    getComponent(i, k) { return this.array[i * itemSize + k]; } });
  return { attributes: { position: attr(pos, 3), normal: attr(nrm, 3), uv: attr(uv, 2), color: attr(col, 3), wind: attr(wind, 2) }, index: { array: Uint32Array.from(idx) } };
}
async function beardMap() {
  const w = 512, h = 512, data = new Float32Array(w * h * 4);
  let seed = 77;
  const rand = () => (seed = Math.imul(seed, 1664525) + 1013904223 >>> 0) / 4294967296;
  for (let i = 0; i < data.length; i += 4) data.set([92, 99, 78, 0], i);
  for (let tile = 0; tile < 4; tile++) for (let j = 0; j < 46; j++) {
    const spread = (rand() + rand() - 1) * .42, reach = (.35 + .63 * rand()) * (1 - Math.abs(spread) * 1.1), wave = rand() * 6, light = .72 + rand() * .5, thick = .7 + rand() * 1.2;
    for (let y = 0; y < h * reach; y++) {
      const t = y / h, x = (tile + .5 + spread * (.35 + t * .75) + .025 * Math.sin(t * 13 + wave) + .011 * Math.sin(t * 41 + wave * 3)) * w / 4;
      const r = thick * (1 - .75 * t / reach);
      for (let q = Math.floor(x - r - 1); q <= x + r + 1; q++) {
        if (q < tile * w / 4 || q >= (tile + 1) * w / 4) continue;
        const a = Math.min(1, Math.max(0, r + .6 - Math.abs(q - x))), i = (y * w + q) * 4;
        [112, 121, 94].forEach((c, k) => { data[i + k] += (c * light - data[i + k]) * a; });
        data[i + 3] = Math.max(data[i + 3], 255 * a);
      }
    }
  }
  return keep('beard', 'webp', await sharp(Buffer.from(Uint8Array.from(data, v => Math.min(255, v))), { raw: { width: w, height: h, channels: 4 } }).webp({ quality: 88, alphaQuality: 92 }).toBuffer());
}

// One 20-byte vertex: position, sky and leaf reach, folded normal, gust phase,
// UV across the part's own range, and colour as square roots. Entropy the eye
// cannot see is rounded away before meshoptimizer packs what is left.
const chunks = [];
let length = 0;
function pack(geometry, { scale = 1, reach, sky, steps = 4095 }) {
  const { position, normal, uv, color, wind } = geometry.attributes;
  const indices = Uint32Array.from(geometry.index.array);
  const ids = new Map();
  for (let i = 0; i < indices.length; i++) {
    const v = indices[i];
    if (!ids.has(v)) ids.set(v, ids.size);
    indices[i] = ids.get(v);
  }
  const [remap] = MeshoptEncoder.reorderMesh(indices, true, true);
  const n = ids.size, data = new Uint8Array(n * 20), view = new DataView(data.buffer);
  let u0 = Infinity, u1 = -Infinity, v0 = Infinity, v1 = -Infinity;
  for (const v of ids.keys()) {
    u0 = Math.min(u0, uv.getX(v)); u1 = Math.max(u1, uv.getX(v));
    v0 = Math.min(v0, uv.getY(v)); v1 = Math.max(v1, uv.getY(v));
  }
  const range = [u0, u1 - u0 || 1, v0, v1 - v0 || 1], unit = v => Math.max(0, Math.min(1, v));
  for (const [v, first] of ids) {
    const at = remap[first] * 20, p = [position.getX(v), position.getY(v), position.getZ(v)];
    for (let k = 0; k < 3; k++) view.setInt16(at + k * 2, Math.round(Math.max(-1, Math.min(1, p[k] * scale / reach)) * steps) * (32767 / steps | 0), true);
    data[at + 6] = Math.round(31 * unit(sky ? sky(...p) : 1)) * 8;
    data[at + 7] = wind ? Math.round(wind.array[v * wind.itemSize] / 17) * 17 : 0;
    let x = normal.getX(v), y = normal.getY(v), z = normal.getZ(v);
    const sum = Math.abs(x) + Math.abs(y) + Math.abs(z) || 1;
    x /= sum; y /= sum; z /= sum;
    if (z < 0) [x, y] = [(1 - Math.abs(y)) * (x < 0 ? -1 : 1), (1 - Math.abs(x)) * (y < 0 ? -1 : 1)];
    view.setInt8(at + 8, Math.round(x * 31) * 4);
    view.setInt8(at + 9, Math.round(y * 31) * 4);
    data[at + 10] = wind ? wind.array[v * wind.itemSize + 1] & 0xf0 : 0;
    view.setUint16(at + 12, Math.round(unit((uv.getX(v) - range[0]) / range[1]) * 4095) * 16, true);
    view.setUint16(at + 14, Math.round(unit((uv.getY(v) - range[2]) / range[3]) * 4095) * 16, true);
    for (let k = 0; k < 3; k++) data[at + 16 + k] = Math.round(Math.sqrt(unit((color ? color.getComponent(v, k) : 1) / 2)) * 31) * 8;
  }
  const vertexData = MeshoptEncoder.encodeVertexBufferLevel(data, n, 20, 2, 0);
  const indexData = MeshoptEncoder.encodeIndexBuffer(new Uint8Array(indices.buffer), indices.length, 4);
  const at = [length, vertexData.length, length + vertexData.length, indexData.length];
  chunks.push(vertexData, indexData);
  length += vertexData.length + indexData.length;
  return { vertices: n, count: indices.length, reach: +(reach * 32767 / (steps * (32767 / steps | 0))).toFixed(4), range: range.map(v => +v.toFixed(5)), at };
}
function packed() {
  const data = gzipSync(Buffer.concat(chunks), { level: 9 });
  chunks.length = length = 0;
  return data;
}

async function image(map, size, { alpha = false, quality = 82 } = {}) {
  const { data, width, height } = map.image;
  let im = sharp(Buffer.from(data.buffer, data.byteOffset, width * height * 4), { raw: { width, height, channels: 4 } });
  if (!alpha) im = im.removeAlpha();
  if (width !== size) im = im.resize(size, size);
  return im.webp({ quality, alphaQuality: 90, smartSubsample: true, effort: 6 }).toBuffer();
}
async function maps(tree, size, write) {
  const { bark, leaf } = tree.maps, set = {};
  if (tree.children[0].geometry.index?.count) set.bark = { albedo: write('bark', await image(bark.albedo, size, { quality: 74 })),
    normal: write('bark-normal', await image(bark.normal, size * 3 / 4, { quality: 60 })), orm: write('bark-orm', await image(bark.orm, size / 2, { quality: 80 })) };
  if (tree.children[1].geometry.index?.count) set.leaf = { albedo: write('leaf', await image(leaf.albedo, size, { alpha: true, quality: 86 })),
    normal: write('leaf-normal', await image(leaf.normal, size / 2, { quality: 84 })) };
  return set;
}

// The same 8 x 8 sheet of views as public/crossing/forest-views, so distant
// trees can use forestImpostors.mjs unchanged. Leaves are brought to the neutral
// crown colour the realms' palettes expect, and bark is damp and dark, as a
// palette tints that too.
const GRID = 8, TILE = 128;
// One mesh as the sheet sees it, with the light of its place in the crown.
function exposed(geo, map, tint, sky) {
  const p = geo.attributes.position.array, c = geo.attributes.color.array, color = new Float32Array(p.length);
  for (let i = 0; i < p.length; i += 3) {
    const light = .44 + .86 * sky(p[i], p[i + 1], p[i + 2]);
    for (let k = 0; k < 3; k++) color[i + k] = c[i + k] * light * tint[k];
  }
  return { position: p, uv: geo.attributes.uv.array, color, index: geo.index.array, map, alphaTest: .4 };
}
function sheetParts(mesh, tree, sky, neutral) {
  const mean = [0, 0, 0], bark = tree.maps.bark.albedo.image.data;
  for (let i = 0; i < bark.length; i += 4) for (let k = 0; k < 3; k++) mean[k] += linear(bark[i + k] / 255) * 4 / bark.length;
  return [exposed(mesh.bark, null, mean.map((c, k) => c * [.27, .29, .26][k]), sky), exposed(mesh.leaf, tree.maps.leaf.albedo.image, neutral, sky)];
}
// Carry the crown's colour out under the clear pixels around it. Filtering
// reads them at every leaf edge, and black or white there would show as specks.
function bleed(pixels, width, left, top) {
  const solid = 110, levels = [];
  let size = TILE, level = new Float32Array(size * size * 4);
  for (let y = 0; y < size; y++) for (let x = 0; x < size; x++) {
    const p = ((top + y) * width + left + x) * 4, o = (y * size + x) * 4;
    if (pixels[p + 3] < solid) continue;
    for (let k = 0; k < 3; k++) level[o + k] = pixels[p + k];
    level[o + 3] = 1;
  }
  while (size > 1) {
    levels.push([size, level]);
    const half = size / 2, next = new Float32Array(half * half * 4);
    for (let y = 0; y < size; y++) for (let x = 0; x < size; x++)
      for (let k = 0; k < 4; k++) next[((y >> 1) * half + (x >> 1)) * 4 + k] += level[(y * size + x) * 4 + k];
    size = half; level = next;
  }
  for (let y = 0; y < TILE; y++) for (let x = 0; x < TILE; x++) {
    const p = ((top + y) * width + left + x) * 4;
    if (pixels[p + 3] >= solid) continue;
    // Five leaves or more, so no single bright one spreads.
    let o = 0, from = level;
    for (const [i, [wide, data]] of levels.entries()) {
      const at = ((y >> i) * wide + (x >> i)) * 4;
      if (data[at + 3] >= 5) { from = data; o = at; break; }
    }
    if (from[o + 3]) for (let k = 0; k < 3; k++) pixels[p + k] = from[o + k] / from[o + 3];
  }
}
async function views(parts, id, height, supersample = 4) {
  const dim = GRID * TILE, center = [0, height / 2, 0];
  let radius = 0;
  for (const { position: p } of parts) for (let i = 0; i < p.length; i += 3) radius = Math.max(radius, Math.hypot(p[i], p[i + 1] - center[1], p[i + 2]));
  radius *= 1.05;
  const atlas = bakeForestAtlas(parts, { grid: GRID, size: TILE * supersample, center, radius }), wide = dim * supersample;
  for (let i = 0; i < atlas.length; i += 4) if (atlas[i + 3]) for (let k = 0; k < 3; k++) atlas[i + k] = 255 * srgb(atlas[i + k] / 255);
  const small = await sharp(Buffer.from(atlas.buffer), { raw: { width: wide, height: wide, channels: 4 } })
    .flip().resize(dim, dim, { kernel: 'linear' }).raw().toBuffer();
  for (let row = 0; row < GRID; row++) for (let col = 0; col < GRID; col++) bleed(small, dim, col * TILE, row * TILE);
  const file = keep(id + '-views', 'webp', await sharp(small, { raw: { width: dim, height: dim, channels: 4 } }).webp({ quality: 76, alphaQuality: 82, effort: 6, exact: true }).toBuffer());
  return { file, height: +height.toFixed(3), radius: +radius.toFixed(4) };
}

// Far woods are drawn a grove at a time. Each clump is a disc of whole trees,
// baked to one sheet like a single tree, so a closed canopy costs two triangles.
const clumps = {
  broadSmall: { radius: 24, gap: 9.5, kinds: ['FangornOak', 'FangornBeech', 'FangornBeech'] },
  firSmall: { radius: 24, gap: 9.5, kinds: ['MethedrasSpruce'] },
  broadLarge: { radius: 62, gap: 10.5, kinds: ['FangornOak', 'FangornBeech', 'FangornBeech'] },
  firLarge: { radius: 62, gap: 11, kinds: ['MethedrasSpruce'] },
};
async function clump(id, { radius, gap, kinds: names }, stock) {
  let seed = 991 + id.length * 37;
  const rand = () => (seed = Math.imul(seed, 1664525) + 1013904223 >>> 0) / 4294967296;
  const spots = [], parts = [];
  for (let i = 0; i < 9000; i++) {
    const r = radius * Math.sqrt(rand()), a = rand() * 2 * Math.PI, x = r * Math.cos(a), z = r * Math.sin(a);
    if (spots.every(s => (s[0] - x) ** 2 + (s[1] - z) ** 2 > gap * gap)) spots.push([x, z]);
  }
  let top = 0;
  for (const [x, z] of spots) {
    const name = names[rand() * names.length | 0], item = FANGORN_SPECIES.find(s => s.name === name), tree = stock[name][rand() * 2 | 0];
    const size = item.height * (.82 + .5 * rand()), k = size / tree.height, yaw = rand() * 2 * Math.PI, c = Math.cos(yaw) * k, q = Math.sin(yaw) * k;
    // Each tree keeps its own shade, so a grove is never one flat colour.
    const bright = .7 + .6 * rand(), warm = .26 * (rand() - .5), own = [bright * (1 + warm), bright, bright * (1 - warm)];
    top = Math.max(top, size);
    for (const part of tree.parts) {
      const n = part.position.length, position = new Float32Array(n), color = new Float32Array(n);
      for (let i = 0; i < n; i += 3) {
        const [px, py, pz] = [part.position[i], part.position[i + 1], part.position[i + 2]];
        position[i] = x + px * c + pz * q; position[i + 1] = py * k; position[i + 2] = z - px * q + pz * c;
        // Neighbours close in around the lower crowns.
        const lit = (.5 + .5 * Math.min(1, Math.max(0, py / tree.height) ** 1.3 * 1.15));
        for (let j = 0; j < 3; j++) color[i + j] = part.color[i + j] * lit * own[j];
      }
      parts.push({ ...part, position, color });
    }
  }
  const sheet = await views(parts, id, top, 3);
  console.log(id, spots.length, 'trees', (parts.reduce((t, p) => t + p.index.length / 3, 0) / 1000).toFixed(0) + 'k triangles');
  return { ...sheet, radiusM: radius };
}

// The crown's mean colour in linear light, so a realm's palette can replace
// the species' own green without losing the detail in the leaves.
function meanTone(tree, leaf) {
  const { data } = tree.maps.leaf.albedo.image, sum = [0, 0, 0], c = leaf.attributes.color.array, tint = [0, 0, 0];
  let weight = 0;
  for (let i = 0; i < data.length; i += 4) {
    weight += data[i + 3];
    for (let k = 0; k < 3; k++) sum[k] += linear(data[i + k] / 255) * data[i + 3];
  }
  for (let i = 0; i < c.length; i += 3) for (let k = 0; k < 3; k++) tint[k] += c[i + k] * 3 / c.length;
  return sum.map((v, k) => +(v / weight * tint[k]).toFixed(5));
}

const manifest = { beard: await beardMap(), species: {}, kinds: {}, clumps: {} }, stock = {};
const fallen = [];
for (const [kind, pair] of Object.entries(kinds)) {
  manifest.kinds[kind] = [];
  stock[kind] = [];
  for (const [id, seed] of pair) {
    const started = performance.now(), { name, height, recipe, levels, spray, fill = .24 } = species[id];
    const tree = createTree({ species: name, height, seed, ...recipe, resolution: 1024 });
    ageBark(tree.children[0].geometry);
    // Send the root tips into the soil. The ground is never as flat as the model.
    const roots = tree.children[0].geometry.attributes.position;
    for (let i = 0; i < roots.count; i++) {
      const r = Math.hypot(roots.getX(i), roots.getZ(i)), y = roots.getY(i);
      if (y < 2 && r > 1.6) roots.setY(i, y - (r - 1.6) ** 1.25 * .2 * (1 - y / 2));
    }
    const first = !manifest.species[id];
    if (spray && first && id !== 'spruce') { const { data, width } = tree.maps.leaf.albedo.image; fallen.push({ data, width }); }
    if (spray) sprayMaps(tree.maps.leaf, spray);
    const cut = new Map();
    const reduce = f => cut.get(f) ?? cut.set(f, createMeshLOD(tree, f)).get(f);
    const meshes = levels.map(([b, l], i) => ({ bark: dropTwigs(reduce(b).children[0].geometry, [0, .02, .055][i]), leaf: reduce(l).children[1].geometry }));
    const sky = skylight({ leaf: reduce(.25).children[1].geometry }, height);
    if (first) manifest.species[id] = { name, fill, tone: meanTone(tree, meshes[0].leaf), maps: await maps(tree, 1024, (part, data) => keep(id + '-' + part, 'webp', data)) };
    let top = 0, reach = 0;
    for (const g of Object.values(meshes[0])) {
      g.computeBoundingBox();
      const { min, max } = g.boundingBox;
      top = Math.max(top, max.y);
      reach = Math.max(reach, -min.x, -min.y, -min.z, max.x, max.y, max.z);
    }
    reach *= 1.12;
    const parts = meshes.map((m, i) => ({ bark: pack(m.bark, { reach, sky }), leaf: pack(m.leaf, { reach, sky, steps: 2047 }),
      ...(i < 2 && { beard: pack(beard(meshes[0].bark, top, i ? 90 : 260, seed, sky), { reach, sky, steps: 2047 }) }) }));
    const label = id + manifest.kinds[kind].filter(v => v.species === id).length, data = packed();
    const neutral = RECIPE_TONE[kind === 'MethedrasSpruce' ? 'conifer' : 'broadleaf'].map((v, k) => v / manifest.species[id].tone[k]);
    manifest.kinds[kind].push({ species: id, seed, height: +top.toFixed(3), file: keep(label, 'bin', data), levels: parts, views: await views(sheetParts(meshes[0], tree, sky, neutral), label, top) });
    stock[kind].push({ height: top, parts: sheetParts(meshes[kind === 'MethedrasSpruce' ? 2 : 1], tree, sky, neutral).map(p => ({ ...p, position: p.position.slice(), map: p.map && { ...p.map, data: p.map.data.slice() } })) });
    console.log(label, name, 'full', tree.stats.triangles, '->', parts.map(l => Object.values(l).map(p => p.count / 3).join('+')).join('  '),
      'top', top.toFixed(1), (data.length / 1024).toFixed(0) + ' KB', Math.round(performance.now() - started) + ' ms');
    tree.dispose();
  }
}
for (const [id, plan] of Object.entries(clumps)) manifest.clumps[id] = await clump(id, plan, stock);
writeFileSync('public/crossing/grownTreeFiles.mjs', '// Generated by node tools/crossing/bake-grown-trees.mjs\nexport const grownTreeFiles = ' + JSON.stringify(manifest) + ';\n');
console.log(readdirSync(treeDir).length + ' files,', (bytes / 1048576).toFixed(2) + ' MB');

if (withFloor) {
  mkdirSync(groveDir, { recursive: true });
  await litterMap(fallen);
  const list = {};
  for (const [id, { species: name, scale, recipe, levels }] of Object.entries(floor)) {
    const model = createTree({ species: name, seed: 5, ...recipe, resolution: 512 });
    const meshes = levels.map(f => f ? createMeshLOD(model, f) : model);
    let reach = 0;
    for (const c of meshes[0].children) if (c.geometry.index?.count) {
      c.geometry.computeBoundingBox();
      const { min, max } = c.geometry.boundingBox;
      reach = Math.max(reach, ...[-min.x, -min.y, -min.z, max.x, max.y, max.z].map(q => q * scale));
    }
    reach *= 1.1;
    const parts = meshes.map(m => Object.fromEntries(['bark', 'leaf'].flatMap((part, i) =>
      m.children[i].geometry.index?.count ? [[part, pack(m.children[i].geometry, { scale, reach })]] : [])));
    writeFileSync(groveDir + id + '.bin', packed());
    list[id] = { file: id + '.bin', height: reach, levels: parts, maps: await maps(model, 512, (part, data) => { const file = id + '-' + part + '.webp'; writeFileSync(groveDir + file, data); return file; }) };
  }
  writeFileSync(groveDir + 'floor.json', JSON.stringify(list));
}
