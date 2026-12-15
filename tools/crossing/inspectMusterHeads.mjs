// node tools/crossing/inspectMusterHeads.mjs [candidate.glb ...]
// Read only embedded data. Never load a URI or execute the browser rig.
import { LEAD, FOLLOWER, normalizeArkitKey as key, verifyLipSeam } from '../../public/crossing/musterLipRig.mjs';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

const local = path => fileURLToPath(new URL('../../public/crossing/' + path, import.meta.url));
const list = values => values.join(', ') || 'none';
const shader = readFileSync(local('skinShader.mjs'), 'utf8');
const shapes = shader.match(/ARKIT_52_SHAPES\s*=\s*\[([^\]]+)\]/)?.[1].match(/(?<=['"])\w+(?=['"])/g);
const rigs = [LEAD, FOLLOWER];
if (!shapes?.length) throw Error('Check the Muster morph definitions');

function dimensions(b) {
  if (!b) return 'external/unknown';
  const size = (w, h) => w + 'x' + h;
  if (b.toString('ascii', 1, 4) === 'PNG') return size(b.readUInt32BE(16), b.readUInt32BE(20));
  if (b.toString('ascii', 1, 7) === 'KTX 20') return size(b.readUInt32LE(20), b.readUInt32LE(24));
  if (b.toString('ascii', 8, 12) === 'WEBP') {
    switch (b.toString('ascii', 12, 16)) {
      case 'VP8 ': return size(b.readUInt16LE(26) & 16383, b.readUInt16LE(28) & 16383);
      case 'VP8L': return size(1 + (b.readUInt32LE(21) & 16383), 1 + (b.readUInt32LE(21) >> 14 & 16383));
      case 'VP8X': return size(1 + b.readUIntLE(24, 3), 1 + b.readUIntLE(27, 3));
    }
  }
  if (b.readUInt16BE(0) === 0xffd8) {
    for (let i = 2; i + 9 < b.length && b[i] === 255; i += 2 + b.readUInt16BE(i + 2)) {
      if ([192, 193, 194, 195].includes(b[i + 1])) return size(b.readUInt16BE(i + 7), b.readUInt16BE(i + 5));
    }
  }
  return 'unknown';
}

function inspect(path) {
  const bytes = readFileSync(path);
  const end = 20 + bytes.readUInt32LE(12);
  if (bytes.toString('ascii', 0, 4) !== 'glTF' || bytes.readUInt32LE(4) !== 2 ||
      bytes.readUInt32LE(8) !== bytes.length || bytes.toString('ascii', 16, 20) !== 'JSON' ||
      end > bytes.length) throw Error('Invalid GLB 2 header');
  const g = JSON.parse(bytes.toString('utf8', 20, end));
  const bin = bytes.toString('ascii', end + 4, end + 8) === 'BIN\0'
    ? bytes.subarray(end + 8, end + 8 + bytes.readUInt32LE(end)) : null;
  function view(index) {
    const v = g.bufferViews[index], start = v.byteOffset ?? 0;
    if (v.buffer !== 0 || !bin || v.extensions?.EXT_meshopt_compression) return null;
    if (start + v.byteLength > bin.length) throw Error('Truncated buffer view ' + index);
    return bin.subarray(start, start + v.byteLength);
  }
  function texture({ index }) {
    const t = g.textures[index], ext = t.extensions;
    const image = g.images[ext?.KHR_texture_basisu?.source ?? ext?.EXT_texture_webp?.source ?? t.source];
    const data = image.uri?.match(/^data:.*?;base64,(.+)$/);
    return dimensions(data ? Buffer.from(data[1], 'base64') : image.bufferView != null && view(image.bufferView));
  }

  // Read strided base attributes and sparse morph overrides without expanding the whole mesh.
  function attribute(a, width, type = a.componentType) {
    const format = { 5121: [1, 'readUInt8'], 5123: [2, 'readUInt16LE'], 5125: [4, 'readUInt32LE'], 5126: [4, 'readFloatLE'] }[type];
    const b = a.bufferView != null && view(a.bufferView);
    if (!format || !b) return null;
    const [size, read] = format, stride = g.bufferViews[a.bufferView].byteStride ?? width * size;
    return (i, c) => b[read]((a.byteOffset ?? 0) + i * stride + c * size);
  }
  // Sparse morphs omit stationary vertices. Read the Y deltas only once.
  function jawDeltas(a) {
    if (!a || a.type !== 'VEC3') return null;
    const base = a.bufferView == null ? () => 0 : attribute(a, 3);
    if (!base) return null;
    if (!a.sparse) return i => base(i, 1);
    const index = attribute(a.sparse.indices, 1);
    const values = attribute(a.sparse.values, 3, a.componentType);
    if (!index || !values) return null;
    const overrides = new Map();
    for (let i = 0; i < a.sparse.count; i++) overrides.set(index(i, 0), values(i, 1));
    return i => overrides.get(i) ?? base(i, 1);
  }
  function moves(a) {
    if (!a) return false;
    const values = a.sparse?.values ?? a;
    if (a.sparse && a.bufferView != null) return undefined;
    const read = attribute(values, 3, a.componentType);
    if (!read) return undefined;
    for (let i = 0; i < (a.sparse?.count ?? a.count); i++) {
      if (read(i, 0) || read(i, 1) || read(i, 2)) return true;
    }
    return false;
  }

  const nodes = g.nodes ?? [], clips = g.animations ?? [];
  const joints = (g.skins ?? []).flatMap(s => s.joints.map(i => nodes[i].name));
  console.log('\n' + path);
  console.log('Clips:', list(clips.map((a, i) => (a.name ?? '#' + i) + ' (' + a.channels.length +
    ' tracks, ' + a.channels.filter(c => c.target.path === 'weights').length + ' morph tracks)')),
    '| Missing:', list(['idle', 'walk'].filter(name => !clips.some(a => a.name === name))));
  console.log('Head/Jaw joints:', list(['Head', 'Jaw'].filter(n => joints.includes(n))),
    '| Eye joints:', list(['LeftEye', 'RightEye', 'Eye_L', 'Eye_R', 'eye_L', 'eye_R'].filter(n => joints.includes(n))));
  const meshes = nodes.filter(n => n.mesh != null);
  const faces = meshes.filter(n => {
    const m = g.meshes[n.mesh];
    return /(?<!fore)head|face|eye|jaw|mouth|teeth|tongue/i.test([n.name, m.name].join(' ')) ||
      m.primitives.some(p => p.targets?.length);
  });
  const named = meshes.some(n => rigs.some(r => n.name === r.name));
  if (!named) console.log('Landmarks and painted eyes need a named head:', list(rigs.map(r => r.name)));
  for (const n of named ? faces : meshes) {
    const rig = rigs.find(r => r.name === n.name);
    const m = g.meshes[n.mesh], skin = g.skins?.[n.skin];
    console.log('Node', n.name ?? '#' + nodes.indexOf(n), '| mesh', m.name ?? '#' + n.mesh);
    for (const p of m.primitives) {
      const attr = p.attributes, pos = g.accessors[attr.POSITION], mode = p.mode ?? 4;
      const count = p.indices == null ? pos.count : g.accessors[p.indices].count;
      const tris = mode === 4 ? Math.floor(count / 3) : [5, 6].includes(mode) ? Math.max(0, count - 2) : 0;
      const mat = g.materials?.[p.material], pbr = mat?.pbrMetallicRoughness;
      const maps = { baseColor: pbr?.baseColorTexture, normal: mat?.normalTexture,
        metallicRoughness: pbr?.metallicRoughnessTexture, occlusion: mat?.occlusionTexture, emissive: mat?.emissiveTexture };
      console.log(' ', mat?.name ?? '', pos.count, 'vertices,', tris, 'triangles | maps:', list(Object.entries(maps)
        .filter(([, t]) => t).map(([role, t]) => role + ' ' + texture(t))));
      const targets = p.targets ?? [], names = m.extras?.targetNames ?? [];
      const slots = new Map(names.length === targets.length ? names.map((s, i) => [key(s), i]) : []);
      const bound = shapes.filter(s => slots.has(key(s)));
      const motion = new Map(bound.map(s => [s, moves(g.accessors[targets[slots.get(key(s))].POSITION])]));
      const zero = bound.filter(s => motion.get(s) === false);
      const unknown = bound.filter(s => motion.get(s) === undefined);
      console.log(' ', targets.length, 'morphs | rig bindings', bound.length + '/' + shapes.length,
        '| moving:', bound.length - zero.length - unknown.length,
        zero.length ? '| zero POSITION: ' + list(zero) : '', unknown.length ? '| unverified: ' + list(unknown) : '');
      if (targets.length && bound.length < shapes.length && p === m.primitives[0]) console.log(' ', bound.length > shapes.length / 2
        ? 'Missing: ' + list(shapes.filter(s => !motion.has(s))) : 'Bound: ' + list(bound));
      const ids = skin && attr.JOINTS_0 != null && attribute(g.accessors[attr.JOINTS_0], 4);
      const weights = skin && attr.WEIGHTS_0 != null && attribute(g.accessors[attr.WEIGHTS_0], 4);
      const used = new Set();
      if (ids && weights) for (let i = 0; i < pos.count; i++) {
        for (let c = 0; c < 4; c++) if (weights(i, c) > 0) used.add(nodes[skin.joints[ids(i, c)]].name);
      }
      console.log('  Weighted joints:', skin && !(ids && weights) ? 'unverified' : list([...used]));
      if (!rig) continue;
      const xyz = !pos.sparse && attribute(pos, 3);
      const jaw = g.accessors[targets[slots.get('jawopen')]?.POSITION];
      const jawY = jaw?.count === pos.count && jawDeltas(jaw);
      const seam = xyz && jawY && rig.count === pos.count && verifyLipSeam(rig, xyz, jawY);
      console.log('  Lip landmarks:', !skin || m.primitives.length !== 1 || rig.count !== pos.count
        ? 'need one skinned primitive with ' + rig.count + ' vertices'
        : !xyz || !jawY ? 'unverified' : seam ? 'match' : 'seam mismatch',
      '| Head colour map with UVs:', maps.baseColor && attr.TEXCOORD_0 != null ? 'present' : 'missing');
      if (seam) console.log('  Jaw-open lip gaps (mm):', list(rig.upper.map((u, i) =>
        (1000 * (jawY(u) - jawY(rig.lower[i]))).toFixed(1))));
    }
  }
}

const paths = process.argv.slice(2);
if (!paths.length) paths.push(local('models/saruman.glb'), local('models/grima.glb'));
for (const path of paths) {
  try { inspect(path); }
  catch (error) {
    console.error(path, error.message);
    process.exitCode = 1;
  }
}
