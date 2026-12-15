#!/usr/bin/env node
// Lossless local extraction. No renderer, image decoder or animation playback.
import { readFileSync, writeFileSync } from 'node:fs';
import { parseArgs } from 'node:util';
import { LEAD, FOLLOWER, normalizeArkitKey } from '../../public/crossing/musterLipRig.mjs';

const usage = `Usage: node tools/crossing/exportMusterHead.mjs <actor.glb> <new-head.glb>
  Detects ${LEAD.name} or ${FOLLOWER.name} by node name.
  The output must be a new file. Use --out <path> or -o <path> instead of the second argument if preferred.`;
const check = (ok, message) => { if (!ok) throw new Error(message); };
const padding = length => (4 - length % 4) % 4;

function unpack(bytes) {
  const u32 = offset => bytes.readUInt32LE(offset);
  check(bytes.length >= 32 && u32(0) === 0x46546c67 && u32(4) === 2 && u32(8) === bytes.length,
    'Expected an intact GLB 2 file.');
  const end = 20 + u32(12);
  check(u32(16) === 0x4e4f534a && end % 4 === 0 && end + 8 <= bytes.length &&
    u32(end + 4) === 0x004e4942 && end + 8 + u32(end) === bytes.length,
  'Expected a JSON chunk and one embedded BIN chunk.');
  const g = JSON.parse(bytes.toString('utf8', 20, end), (key, value) => {
    check(key !== 'uri' && key !== '__proto__', 'Expected embedded GLB data only.');
    return value;
  });
  const size = g.buffers?.[0]?.byteLength;
  check(g.asset?.version === '2.0' && g.buffers?.length === 1 && Number.isSafeInteger(size) &&
    size > 0 && size <= u32(end) && u32(end) - size < 4, 'Invalid GLB buffer length or version.');
  return { g, bin: bytes.subarray(end + 8, end + 8 + size) };
}

function pack(out, chunks, size) {
  out.buffers = [{ byteLength: size }];
  const json = Buffer.from(JSON.stringify(out));
  const length = json.length + padding(json.length);
  const total = 28 + length + size;
  check(length + 20 <= 2 ** 21 && total <= 64 * 1024 * 1024, 'Head exceeds the importer size limit.');
  const bytes = Buffer.alloc(total);
  [0x46546c67, 2, total, length, 0x4e4f534a].forEach((v, i) => bytes.writeUInt32LE(v, i * 4));
  json.copy(bytes, 20);
  bytes.fill(32, 20 + json.length, 20 + length);
  bytes.writeUInt32LE(size, 20 + length);
  bytes.writeUInt32LE(0x004e4942, 24 + length);
  for (const [offset, data] of chunks) data.copy(bytes, 28 + length + offset);
  return bytes;
}

function extract({ g, bin }) {
  const faces = (g.nodes ?? []).filter(n => n.mesh != null && [LEAD.name, FOLLOWER.name].includes(n.name));
  check(faces.length === 1, `Expected exactly one ${LEAD.name} or ${FOLLOWER.name}, found ${faces.length}.`);
  const [face] = faces;
  const mesh = g.meshes?.[face.mesh], skin = g.skins?.[face.skin], p = mesh?.primitives?.[0];
  const names = mesh?.extras?.targetNames;
  check(skin?.joints?.some(i => g.nodes[i]?.name === 'Head') && skin.inverseBindMatrices != null,
    'Missing Head joint or inverse bind matrices.');
  check(mesh?.primitives?.length === 1 && (p.mode ?? 4) === 4 && !p.extensions &&
    ['POSITION', 'NORMAL', 'TEXCOORD_0', 'JOINTS_0', 'WEIGHTS_0'].every(k => Number.isInteger(p.attributes?.[k])) &&
    p.attributes.JOINTS_1 == null && p.attributes.WEIGHTS_1 == null,
  'Expected one uncompressed skinned triangle primitive with normals and UVs.');
  check(Array.isArray(names) && names.length === p.targets?.length && names.length <= 80 &&
    names.some(n => normalizeArkitKey(n) === 'jawopen') && p.targets.every(t => Number.isInteger(t.POSITION)),
  'Expected named position morphs including jawOpen.');

  // Keep the entire skin in joint order and the paths to its roots. Ancestors
  // contribute bind transforms, but never bring along another mesh or camera.
  const needed = new Set([g.nodes.indexOf(face), ...skin.joints]);
  if (skin.skeleton != null) needed.add(skin.skeleton);
  const nodes = [], ids = new Map(), seen = new Set();
  function visit(i) {
    const n = g.nodes[i];
    check(Number.isInteger(i) && n && !seen.has(i), 'Invalid actor node hierarchy.');
    seen.add(i);
    const children = (n.children ?? []).map(visit).filter(id => id !== undefined);
    if (!needed.has(i) && !children.length) return;
    const { name, matrix, rotation, translation, scale } = n;
    const node = { name, matrix, rotation, translation, scale };
    if (children.length) node.children = children;
    if (n === face) Object.assign(node, { mesh: 0, skin: 0 });
    ids.set(i, nodes.length);
    return nodes.push(node) - 1;
  }
  const roots = g.scenes?.[g.scene ?? 0]?.nodes?.map(visit).filter(id => id !== undefined);
  check(roots?.length && nodes.length <= 256 && [...needed].every(i => ids.has(i)),
    'The head and all its joints must share the active scene (maximum 256 retained nodes).');
  const out = { asset: { version: '2.0' }, scene: 0, scenes: [{ nodes: roots }], nodes, bufferViews: [] };

  // Reindex only reachable resources. Copy exact accessor ranges, including
  // sparse indices and deltas, so shared views cannot leak animation data.
  function remap(key, copy) {
    const indices = new Map();
    return i => {
      if (indices.has(i)) return indices.get(i);
      const item = g[key]?.[i];
      check(Number.isInteger(i) && item, `Missing ${key} entry ${i}.`);
      const index = (out[key] ??= []).push(copy(item)) - 1;
      indices.set(i, index);
      return index;
    };
  }
  const chunks = [];
  let size = 0;
  function view(ref, count, width) {
    const v = g.bufferViews?.[ref.bufferView];
    const offset = ref.byteOffset ?? 0, start = v?.byteOffset ?? 0;
    const stride = v?.byteStride ?? width;
    check(v?.buffer === 0 && !v.extensions && [offset, start, v.byteLength, count, width, stride].every(Number.isSafeInteger) &&
      offset >= 0 && start >= 0 && count > 0 && width > 0 && stride >= width &&
      offset + (count - 1) * stride + width <= v.byteLength && start + v.byteLength <= bin.length,
    `Invalid or compressed buffer view ${ref.bufferView}.`);
    const length = count * width;
    check(size + length <= 64 * 1024 * 1024, 'Head exceeds 64 MiB.');
    const data = bin.subarray(start + offset, start + v.byteLength);
    const packed = stride === width ? data.subarray(0, length) : Buffer.alloc(length);
    if (stride !== width) for (let i = 0; i < count; i++) data.copy(packed, i * width, i * stride, i * stride + width);
    chunks.push([size, packed]);
    const index = out.bufferViews.push({ buffer: 0, byteOffset: size, byteLength: length, target: v.target }) - 1;
    size += length + padding(length);
    return index;
  }
  const bytes = { 5120: 1, 5121: 1, 5122: 2, 5123: 2, 5125: 4, 5126: 4 };
  const accessor = remap('accessors', a => {
    const { componentType, count, type, normalized, min, max, sparse } = a;
    const width = bytes[componentType] * { SCALAR: 1, VEC2: 2, VEC3: 3, VEC4: 4, MAT4: 16 }[type];
    const result = { componentType, count, type, normalized, min, max };
    if (a.bufferView != null) result.bufferView = view(a, count, width);
    if (sparse) {
      const { count: n, indices, values } = sparse;
      check(n <= count && indices && values, 'Invalid sparse accessor.');
      result.sparse = { count: n,
        indices: { componentType: indices.componentType, bufferView: view(indices, n, bytes[indices.componentType]) },
        values: { bufferView: view(values, n, width) } };
    }
    return result;
  });
  const attributes = attrs => Object.fromEntries(Object.entries(attrs).map(([k, i]) => [k, accessor(i)]));
  out.skins = [{ name: skin.name, joints: skin.joints.map(i => ids.get(i)), skeleton: ids.get(skin.skeleton),
    inverseBindMatrices: accessor(skin.inverseBindMatrices) }];
  out.meshes = [{ name: mesh.name, extras: { targetNames: names, lipSeam: mesh.extras.lipSeam },
    weights: names.map(() => 0), primitives: [{ attributes: attributes(p.attributes), material: 0,
      indices: p.indices == null ? undefined : accessor(p.indices), targets: p.targets.map(attributes) }] }];

  const image = remap('images', i => {
    check(/^image\/(png|jpeg|webp)$/.test(i.mimeType), 'Expected embedded PNG, JPEG or WebP maps.');
    return { name: i.name, mimeType: i.mimeType, bufferView: view(i, 1, g.bufferViews?.[i.bufferView]?.byteLength) };
  });
  const sampler = remap('samplers', ({ magFilter, minFilter, wrapS, wrapT }) => ({ magFilter, minFilter, wrapS, wrapT }));
  const texture = remap('textures', t => {
    const result = { name: t.name };
    if (t.sampler != null) result.sampler = sampler(t.sampler);
    if (t.source != null) result.source = image(t.source);
    const webp = t.extensions?.EXT_texture_webp;
    if (webp) {
      result.extensions = { EXT_texture_webp: { source: image(webp.source) } };
      out.extensionsUsed = ['EXT_texture_webp'];
      if (t.source == null) out.extensionsRequired = ['EXT_texture_webp'];
    }
    check(webp || t.source != null, 'Missing supported head texture source.');
    return result;
  });
  const material = g.materials?.[p.material];
  check(material && !material.extensions, 'Expected a standard PBR head material.');
  delete material.extras;
  const pbr = material.pbrMetallicRoughness;
  for (const info of [pbr?.baseColorTexture, pbr?.metallicRoughnessTexture, material.normalTexture,
    material.occlusionTexture, material.emissiveTexture]) {
    if (!info) continue;
    check(!info.extensions, 'Unsupported head texture transform.');
    info.index = texture(info.index);
  }
  out.materials = [material];
  return { name: face.name, data: pack(out, chunks, size) };
}

try {
  const { values, positionals } = parseArgs({ allowPositionals: true,
    options: { out: { type: 'string', short: 'o' }, help: { type: 'boolean', short: 'h' } } });
  if (values.help) console.log(usage);
  else {
    const [input, output = values.out] = positionals;
    check(input && output && positionals.length === (values.out === undefined ? 2 : 1), usage);
    check(/\.glb$/i.test(output), 'Choose a new .glb output path.');
    const { name, data } = extract(unpack(readFileSync(input)));
    writeFileSync(output, data, { flag: 'wx' });
    console.log(`${name} → ${output} (${data.length} bytes)`);
  }
} catch (error) {
  console.error(error.code === 'EEXIST' ? `Refusing to overwrite ${error.path}. Choose a new output path.` : error.message);
  process.exitCode = 1;
}
