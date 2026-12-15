// Local close-up head interchange. Await importMusterHead(clone, file, isSaruman)
// immediately after cloning, before scaling, material upgrades, rig or hair setup.
// Export one skinned triangle mesh named LEAD.name or FOLLOWER.name in the
// actor's metre bind space, with normals, UVs and a skin material. Eyes, oral
// cavity and hair stay on the actor. Only Head may carry positive weight.
// Supply mesh.extras.targetNames including jawOpen. With different topology,
// supply mesh.extras.lipSeam = { corners: [left,right], upper: [...], lower: [...] }
// in increasing X. Custom seams replace the stock landmark indices. No fitting, baking, retargeting or fetching.
import { GLTFLoader, THREE } from '../vendor/crossing-cf7c979f.mjs';
import { LEAD, FOLLOWER, normalizeArkitKey, verifyLipSeam } from './musterLipRig.mjs';
import { ARKIT_52_SHAPES } from './skinShader.mjs';

export const MAX_HEAD_BYTES = 64 * 1024 * 1024;
const check = (ok, reason) => { if (!ok) throw new Error(reason); };

async function localBytes(source, expectedNode) {
  const blob = source instanceof Blob;
  check(blob || source instanceof ArrayBuffer, 'Choose a local GLB file or ArrayBuffer.');
  const size = blob ? source.size : source.byteLength;
  check(size >= 32 && size <= MAX_HEAD_BYTES, 'Expected a GLB up to 64 MiB.');
  // Own the bytes so a caller cannot change the asset after preflight.
  const bytes = blob ? await source.arrayBuffer() : source.slice(0);
  const view = new DataView(bytes);
  const u32 = offset => view.getUint32(offset, true);
  const bin = 20 + u32(12);
  check(bytes.byteLength === size && u32(0) === 0x46546c67 && u32(4) === 2 &&
    u32(8) === size && u32(16) === 0x4e4f534a && bin % 4 === 0 && bin <= 2 ** 21 &&
    bin + 8 <= size && u32(bin + 4) === 0x004e4942 && bin + 8 + u32(bin) === size,
  'Expected GLB 2 with one JSON and one binary chunk.');
  const json = JSON.parse(new TextDecoder('utf-8', { fatal: true }).decode(new Uint8Array(bytes, 20, bin - 20)),
    (key, value) => {
      check(key !== 'uri' && key !== '__proto__', 'Use embedded GLB buffer views only.');
      return value;
    });
  const length = json.buffers?.[0]?.byteLength;
  const images = json.images ?? [];
  check(json.asset?.version === '2.0' && Array.isArray(json.buffers) && json.buffers.length === 1 &&
    Number.isSafeInteger(length) && length > 0 && length <= u32(bin) && u32(bin) - length < 4 &&
    u32(bin) % 4 === 0 && Array.isArray(json.scenes) && json.scenes.length === 1 &&
    !json.animations?.length && Array.isArray(json.nodes) && json.nodes.length <= 256 &&
    Array.isArray(json.extensionsUsed ?? []) && Array.isArray(json.extensionsRequired ?? []) &&
    Array.isArray(json.skins) && json.skins.length === 1 && Array.isArray(json.skins[0].joints) &&
    json.skins[0].joints.length <= 256 && Array.isArray(images) && images.length <= 12 &&
    Array.isArray(json.bufferViews) && Array.isArray(json.accessors) && Array.isArray(json.meshes),
  'Expected a single skinned head scene with embedded PNG, JPEG or WebP images.');
  const skin = json.skins[0];
  const seen = new Set();
  function visit(index) {
    check(Number.isInteger(index) && json.nodes[index] && !seen.has(index), 'Invalid head node hierarchy.');
    seen.add(index);
    for (const child of json.nodes[index].children ?? []) visit(child);
  }
  for (const root of json.scenes[0].nodes) visit(root);
  check(skin.joints.length > 0 && skin.joints.every(i => seen.has(i)), 'Invalid head joint reference.');
  const meshes = json.nodes.filter(n => n.mesh !== undefined);
  const mesh = json.meshes?.[meshes[0]?.mesh];
  const p = mesh?.primitives?.[0];
  check(meshes.length === 1 && meshes[0].name === expectedNode, 'Expected one mesh named ' + expectedNode + '.');
  check(seen.has(json.nodes.indexOf(meshes[0])) && meshes[0].skin === 0 && Number.isInteger(meshes[0].mesh) &&
    Array.isArray(mesh?.primitives) && mesh.primitives.length === 1 && (p.mode ?? 4) === 4 && !p.extensions &&
    Number.isInteger(p.attributes.JOINTS_0) && Number.isInteger(p.attributes.WEIGHTS_0) &&
    p.attributes.JOINTS_1 === undefined && p.attributes.WEIGHTS_1 === undefined &&
    !meshes[0].extensions && Array.isArray(mesh.extras?.targetNames) &&
    Array.isArray(p.targets) && p.targets.length > 0 && p.targets.length <= 80 &&
    mesh.extras.targetNames.length === p.targets.length &&
    [mesh.weights, meshes[0].weights].every(w => w === undefined || (Array.isArray(w) && w.length === p.targets.length)) &&
    p.targets.every(t => Number.isInteger(t.POSITION)), 'Export one skinned face with named position morphs.');
  const unsigned = n => Number.isSafeInteger(n) && n >= 0;
  let total = 0;
  const views = json.bufferViews.map(({ buffer, extensions, byteOffset = 0, byteLength, byteStride }) => {
    check(buffer === 0 && !extensions && unsigned(byteOffset) && unsigned(byteLength) && byteLength > 0 &&
      byteOffset <= length - byteLength && (byteStride === undefined ||
        (unsigned(byteStride) && byteStride >= 4 && byteStride <= 252 && byteStride % 4 === 0)),
    'Invalid or compressed buffer views.');
    total += byteLength;
    check(total <= MAX_HEAD_BYTES * 2, 'Oversized head buffer views.');
    return new DataView(bytes, bin + 8 + byteOffset, byteLength);
  });
  function data(index) {
    check(unsigned(index) && index < views.length, 'Invalid head buffer view reference.');
    return views[index];
  }

  // Read only within the image's own view. For extended WebP, verify the
  // actual frame as well as the canvas before handing it to the decoder.
  function dimensions({ bufferView, mimeType }) {
    const d = data(bufferView), end = d.byteLength;
    const invalid = 'Expected an embedded static PNG, JPEG or WebP texture.';
    check(!json.bufferViews[bufferView].byteStride && end >= 12, invalid);
    if (mimeType === 'image/png') {
      check(end >= 33 && d.getUint32(0) === 0x89504e47 && d.getUint32(4) === 0x0d0a1a0a &&
        d.getUint32(8) === 13 && d.getUint32(12) === 0x49484452, invalid);
      for (let i = 33; i + 12 <= end; i += 12 + d.getUint32(i)) {
        const tag = d.getUint32(i + 4);
        check(i + 12 + d.getUint32(i) <= end && tag !== 0x6163544c, invalid); // acTL
        if (tag === 0x49444154) return [d.getUint32(16), d.getUint32(20)]; // IDAT
      }
    } else if (mimeType === 'image/jpeg') {
      check(d.getUint16(0) === 0xffd8, invalid);
      for (let i = 2; i + 4 <= end;) {
        check(d.getUint8(i++) === 0xff, invalid);
        while (i < end && d.getUint8(i) === 0xff) i++;
        check(i + 3 <= end, invalid);
        const marker = d.getUint8(i++), size = d.getUint16(i);
        check(size >= 2 && i + size <= end && marker !== 0xda && marker !== 0xd9, invalid);
        if (marker >= 0xc0 && marker <= 0xc2) {
          check(size >= 11 && size === 8 + 3 * d.getUint8(i + 7), invalid);
          return [d.getUint16(i + 5), d.getUint16(i + 3)];
        }
        // Skip only tables, application metadata and comments before SOF.
        check(marker === 0xc4 || marker === 0xdb || marker === 0xdd ||
          (marker >= 0xe0 && marker <= 0xef) || marker === 0xfe, invalid);
        i += size;
      }
    } else if (mimeType === 'image/webp') {
      check(d.getUint32(0) === 0x52494646 && d.getUint32(4, true) + 8 === end &&
        d.getUint32(8) === 0x57454250, invalid);
      const le24 = i => d.getUint16(i, true) + 65536 * d.getUint8(i + 2);
      let canvas, frame;
      for (let i = 12; i < end;) {
        check(i + 8 <= end, invalid);
        const tag = d.getUint32(i), size = d.getUint32(i + 4, true), start = i + 8;
        i = start + size + (size % 2);
        check(i <= end && tag !== 0x414e494d && tag !== 0x414e4d46, invalid); // ANIM, ANMF
        if (tag === 0x56503858) { // VP8X
          check(start === 20 && size === 10 && !(d.getUint8(start) & 2), invalid);
          canvas = [1 + le24(start + 4), 1 + le24(start + 7)];
        } else if (tag === 0x56503820) { // VP8
          check(!frame && size >= 10 && !(d.getUint8(start) & 1) && le24(start + 3) === 0x2a019d, invalid);
          frame = [d.getUint16(start + 6, true) & 16383, d.getUint16(start + 8, true) & 16383];
        } else if (tag === 0x5650384c) { // VP8L
          check(!frame && size >= 5 && d.getUint8(start) === 0x2f, invalid);
          const bits = d.getUint32(start + 1, true);
          frame = [1 + (bits & 16383), 1 + ((bits >>> 14) & 16383)];
        }
      }
      check(frame && (!canvas || canvas.every((n, i) => n === frame[i])), invalid);
      return frame;
    }
    throw new Error(invalid);
  }
  let pixels = 0;
  for (const image of images) {
    const [w, h] = dimensions(image);
    pixels += w * h;
    check(w > 0 && h > 0 && w <= 4096 && h <= 4096 && pixels <= 64_000_000,
      'Head textures must be at most 4096 per side and 64 megapixels combined.');
  }

  const sizes = { 5120: 1, 5121: 1, 5122: 2, 5123: 2, 5125: 4, 5126: 4 };
  const widths = { SCALAR: 1, VEC2: 2, VEC3: 3, VEC4: 4, MAT4: 16 };
  const indexTypes = [5121, 5123, 5125];
  const limit = 48 * 1024 * 1024;
  function range({ bufferView, byteOffset = 0 }, count, size, width, packed) {
    const d = data(bufferView);
    const { byteStride } = json.bufferViews[bufferView];
    const element = size * width, stride = byteStride ?? element;
    check(unsigned(byteOffset) && byteOffset % size === 0 && d.byteOffset % size === 0 &&
      (!packed || byteStride === undefined) && stride >= element &&
      byteOffset + (count - 1) * stride + element <= d.byteLength, 'Invalid head accessor range.');
    if (stride !== element) {
      // GLTFLoader constructs a typed view of count complete interleaved rows.
      const column = byteOffset % stride;
      check(column + element <= stride && byteOffset - column + count * stride <= d.byteLength,
        'Invalid interleaved head accessor.');
    }
    return d;
  }
  let components = 0;
  for (const a of json.accessors) {
    const { type, componentType, count, sparse } = a;
    check(typeof type === 'string' && Object.hasOwn(widths, type) && unsigned(componentType) &&
      sizes[componentType] && unsigned(count) && count > 0, 'Invalid head accessor.');
    const width = widths[type], size = sizes[componentType];
    components += width * count;
    check(components <= limit, 'Oversized head accessors.');
    if (a.bufferView !== undefined) range(a, count, size, width, false);
    else check(a.byteOffset === undefined, 'Unexpected head accessor offset.');
    if (sparse === undefined) continue;
    const n = sparse?.count, indices = sparse?.indices;
    check(unsigned(n) && n > 0 && n <= count && width <= 4 && sparse.values &&
      indexTypes.includes(indices?.componentType) &&
      (json.bufferViews[a.bufferView]?.byteStride ?? width * size) === width * size,
    'Invalid sparse head accessor.');
    const step = sizes[indices.componentType];
    const d = range(indices, n, step, 1, true);
    range(sparse.values, n, size, width, true);
    let previous = -1;
    for (let i = 0, offset = indices.byteOffset ?? 0; i < n; i++, offset += step) {
      const index = step === 1 ? d.getUint8(offset) : step === 2 ? d.getUint16(offset, true) : d.getUint32(offset, true);
      check(index > previous && index < count, 'Invalid sparse head indices.');
      previous = index;
    }
  }

  // Charge every use, even if many morph slots share one sparse accessor.
  let referenced = 0;
  function reference(index) {
    check(unsigned(index) && index < json.accessors.length, 'Invalid head accessor reference.');
    const a = json.accessors[index];
    referenced += widths[a.type] * a.count;
    check(referenced <= limit, 'Oversized head attribute expansion.');
    return a;
  }
  const attrs = p.attributes;
  const vertices = json.accessors[attrs.POSITION]?.count;
  const required = { POSITION: 'VEC3', NORMAL: 'VEC3', TEXCOORD_0: 'VEC2', JOINTS_0: 'VEC4', WEIGHTS_0: 'VEC4' };
  check(vertices <= 250000 && Object.keys(required).every(key => Object.hasOwn(attrs, key)),
    'Invalid head vertex attributes.');
  function attributes(entries, types) {
    for (const [key, index] of Object.entries(entries)) {
      const a = reference(index);
      check(a.count === vertices && (!Object.hasOwn(types, key) || types[key] === a.type),
        'Mismatched head attribute count or type.');
    }
  }
  attributes(attrs, required);
  // The loader substitutes the base attribute for missing channels.
  const defaults = {};
  for (const key of ['NORMAL', 'COLOR_0']) {
    if (p.targets.some(t => t[key] !== undefined)) defaults[key] = attrs[key];
  }
  for (const target of p.targets) {
    attributes({ ...defaults, ...target }, { POSITION: 'VEC3', NORMAL: 'VEC3', TANGENT: 'VEC3' });
  }
  // Only vertex attributes can be interleaved. The loader reads inverse
  // bind matrices directly from the underlying array in groups of 16.
  const packed = a => json.bufferViews[a.bufferView]?.byteStride === undefined;
  const indices = p.indices === undefined ? null : reference(p.indices);
  check(indices ? packed(indices) && indices.type === 'SCALAR' && indexTypes.includes(indices.componentType) &&
    indices.count <= 1500000 && indices.count % 3 === 0 : vertices % 3 === 0, 'Invalid head triangle indices or count.');
  if (skin.inverseBindMatrices !== undefined) {
    const matrices = reference(skin.inverseBindMatrices);
    check(packed(matrices) && matrices.type === 'MAT4' && matrices.componentType === 5126 &&
      matrices.count === skin.joints.length, 'Invalid head inverse bind matrices.');
  }
  return bytes;
}

function inspect(actor, scene, isSaruman, report) {
  check(typeof isSaruman === 'boolean', 'Specify the target actor.');
  const rig = isSaruman ? LEAD : FOLLOWER;
  report.expectedNode = rig.name;
  const target = actor.getObjectByName(rig.name);
  const meshes = [];
  scene.traverse(o => { if (o.isMesh || o.isLine || o.isPoints) meshes.push(o); });
  const [face] = meshes;
  check(target?.isSkinnedMesh && meshes.length === 1 && face?.isSkinnedMesh && face.name === rig.name,
    'Expected one skinned ' + rig.name + ' mesh.');
  const { geometry: g, material, skeleton } = face;
  const { position, normal, uv, skinIndex, skinWeight } = g.attributes;
  const count = report.vertices = position?.count;
  check(count > 0 && count <= 250000 && position.itemSize === 3 &&
    normal?.itemSize === 3 && uv?.itemSize === 2 && skinIndex?.itemSize === 4 && skinWeight?.itemSize === 4 &&
    [normal, uv, skinIndex, skinWeight].every(a => a.count === count), 'Invalid head vertex attributes.');
  check(material?.isMeshStandardMaterial && [face.userData.role, material.userData.role]
    .every(role => role === undefined || role === 'skin'),
    'The replacement mesh must have the skin role.');
  report.roles = { replaced: ['skin'], retained: [] };
  const prefix = isSaruman ? 'Saruman_' : 'Grima_';
  for (const [role, suffix] of [['eyes', 'Eyes'], ['mouth', 'MouthInterior'], ['hair', isSaruman ? 'HairDrape' : 'HairStrands']]) {
    if (actor.getObjectByName(prefix + suffix)) report.roles.retained.push(role);
  }
  const names = face.userData.targetNames;
  const morphs = g.morphAttributes.position;
  check(Array.isArray(names) && names.length > 0 && names.length <= 80 && morphs?.length === names.length &&
    face.morphTargetInfluences?.length === names.length && g.morphTargetsRelative,
  'Supply relative morphs with mesh.extras.targetNames.');
  const slots = new Map();
  for (const [i, name] of names.entries()) {
    const key = normalizeArkitKey(name);
    check(typeof name === 'string' && key && !slots.has(key) && face.morphTargetDictionary?.[name] === i &&
      morphs[i].count === count && morphs[i].itemSize === 3, 'Invalid or duplicate morph target.');
    slots.set(key, i);
  }
  report.arkit = ARKIT_52_SHAPES.filter(name => name !== 'mouthOpen' && slots.has(normalizeArkitKey(name)));
  const jaw = morphs[slots.get('jawopen')];
  check(jaw, 'A named jawOpen morph is required.');
  const validSeam = seam => seam?.corners?.length === 2 && Array.isArray(seam.upper) &&
    Array.isArray(seam.lower) && seam.upper.length > 0 && seam.upper.length <= 128 &&
    verifyLipSeam({ ...seam, count }, (i, c) => position.getComponent(i, c), i => jaw.getY(i));
  report.landmarks = count === rig.count && validSeam(rig);
  const seam = report.landmarks ? rig : face.userData.lipSeam;
  report.seam = !!validSeam(seam);
  check(report.seam, 'Expected a closed lip seam that separates with jawOpen.');

  const head = target.skeleton.bones.findIndex(b => b.name === 'Head');
  const source = skeleton.bones.findIndex(b => b.name === 'Head');
  const near = (a, b) => a.elements.every((v, i) => Math.abs(v - b.elements[i]) < 1e-4);
  const transform = new THREE.Matrix4();
  for (let o = face; o; o = o.parent) transform.premultiply(o.matrix);
  check(head >= 0 && source >= 0 && near(transform, target.bindMatrix) &&
    near(face.bindMatrix, target.bindMatrix) && near(skeleton.boneInverses[source], target.skeleton.boneInverses[head]),
  'Head must use the actor bind space and inverse bind matrix.');
  const original = target.geometry.attributes.position;
  const bounds = new THREE.Box3().setFromBufferAttribute(position);
  const reference = new THREE.Box3().setFromBufferAttribute(original);
  check(['min', 'max'].every(k => bounds[k].distanceTo(reference[k]) < 0.04) &&
    seam.corners.every((v, i) => new THREE.Vector3().fromBufferAttribute(position, v)
      .distanceTo(new THREE.Vector3().fromBufferAttribute(original, rig.corners[i])) < 0.012),
  'Head bounds or lip corners do not fit the actor.');
  const triangles = g.index?.count ?? count;
  check(triangles > 0 && triangles % 3 === 0 && triangles <= 1500000, 'Invalid head triangle count.');
  if (g.index) for (let i = 0; i < triangles; i++) {
    const index = g.index.getX(i);
    check(Number.isInteger(index) && index >= 0 && index < count, 'Invalid head triangle index.');
  }
  for (const a of [position, normal, uv, ...Object.values(g.morphAttributes).flat()]) {
    check(a.count === count, 'Mismatched vertex count.');
    for (let i = 0; i < count; i++) for (let k = 0; k < a.itemSize; k++) {
      check(Number.isFinite(a.getComponent(i, k)), 'Nonfinite head attribute.');
    }
  }
  for (let i = 0; i < count; i++) {
    let sum = 0;
    for (let k = 0; k < 4; k++) {
      const w = skinWeight.getComponent(i, k);
      const j = skinIndex.getComponent(i, k);
      check(w >= 0 && w <= 1 && Number.isInteger(j) && skeleton.bones[j] && (!w || j === source),
        'Only the named Head joint may have weight.');
      sum += w;
    }
    check(Math.abs(sum - 1) < 0.001, 'Expected normalized skin weights.');
  }
  report.namedWeights = ['Head'];
  return { target, face, head };
}

/** Read-only inspection. The caller retains ownership of both scenes. */
export function validateMusterHead(actor, scene, isSaruman) {
  const report = {};
  try {
    inspect(actor, scene, isSaruman, report);
    return { ok: true, fallback: false, reason: null, report };
  } catch (error) {
    return { ok: false, fallback: true, reason: error.message, report };
  }
}

// Track dependencies as they resolve, including late arrivals after parse failure.
// No actor-owned geometry, materials, textures or skeleton enter this set.
function localLoader() {
  const manager = new THREE.LoadingManager();
  manager.setURLModifier(url => {
    check(url.startsWith('blob:'), 'External resources are disabled.');
    return url;
  });
  const loader = new GLTFLoader(manager);
  const owned = new Set();
  const seen = new WeakSet();
  const images = new WeakSet();
  let closed = false;
  let failedImage = false;
  manager.onError = url => { failedImage = true; URL.revokeObjectURL(url); };
  function own(resource) {
    if (!resource || seen.has(resource)) return;
    seen.add(resource);
    if (resource.isMaterial) {
      for (const value of Object.values(resource)) if (value?.isTexture) own(value);
    }
    if (closed) release(resource);
    else owned.add(resource);
  }
  function release(resource) {
    resource.dispose();
    const image = resource.isTexture && resource.image;
    if (image?.close && !images.has(image)) { images.add(image); image.close(); }
  }
  function trackMesh(mesh) {
    own(mesh.geometry);
    own(mesh.skeleton);
    for (const mat of [mesh.material].flat()) own(mat);
    return mesh;
  }
  loader.register(parser => ({
    name: 'MusterHeadResources',
    // GLTFLoader repairs zero weights to [1,0,0,0]. Reject those exports
    // before normalization can silently assign a vertex to the wrong joint.
    async beforeRoot() {
      const node = parser.json.nodes.find(n => n.mesh !== undefined);
      const attrs = parser.json.meshes[node.mesh].primitives[0].attributes;
      const weights = await parser.getDependency('accessor', attrs.WEIGHTS_0);
      check(weights.itemSize === 4 && weights.count <= 250000, 'Invalid head weight accessor.');
      for (let i = 0; i < weights.count; i++) {
        const sum = weights.getX(i) + weights.getY(i) + weights.getZ(i) + weights.getW(i);
        check(Math.abs(sum - 1) < 0.001, 'Expected normalized skin weights.');
      }
    },
    loadMaterial: i => parser.loadMaterial(i).then(m => { own(m); return m; }),
    loadMesh: i => parser.loadMesh(i).then(trackMesh),
  }));
  return {
    async parse(bytes) {
      const { scene } = await loader.parseAsync(bytes, '');
      scene.traverse(o => { if (o.isMesh) trackMesh(o); });
      check(!failedImage, 'Could not decode a head texture.');
      return scene;
    },
    dispose() {
      if (closed) return;
      closed = true;
      for (const resource of owned) release(resource);
      owned.clear();
    },
  };
}

/**
 * One import per fresh actor clone. Failure leaves the clone unchanged.
 * Call dispose() once the actor leaves the scene, after releasing downstream
 * shader/controller resources. It restores the original shared references.
 * On fallback dispose() is a no-op. The report lists recognized channels only.
 */
export async function importMusterHead(actor, source, isSaruman) {
  const report = {};
  const resources = localLoader();
  let restore;
  function dispose() {
    restore?.();
    restore = undefined;
    resources.dispose();
  }
  try {
    check(typeof isSaruman === 'boolean', 'Specify the target actor.');
    report.expectedNode = (isSaruman ? LEAD : FOLLOWER).name;
    const bytes = await localBytes(source, report.expectedNode);
    const scene = await resources.parse(bytes);
    const { target, face, head } = inspect(actor, scene, isSaruman, report);
    const { geometry, material, morphTargetDictionary } = face;
    // The source joint order can differ. Rebuild only the validated rigid
    // indices on imported geometry. Keep the actor's bind and animation node.
    const indices = new Uint16Array(report.vertices * 4);
    for (let i = 0; i < indices.length; i++) indices[i] = head;
    geometry.setAttribute('skinIndex', new THREE.BufferAttribute(indices, 4));
    material.name = target.material.name;
    const replacement = {
      geometry, material, morphTargetDictionary,
      morphTargetInfluences: face.morphTargetInfluences.map(() => 0),
      userData: { ...target.userData, ...face.userData,
        musterLipRig: report.landmarks ? undefined : { ...face.userData.lipSeam, count: report.vertices } },
      boundingBox: null, boundingSphere: null,
    };
    const original = Object.fromEntries(Object.keys(replacement).map(key => [key, target[key]]));
    restore = () => { if (target.geometry === geometry) Object.assign(target, original); };
    Object.assign(target, replacement);
    return { ok: true, fallback: false, reason: null, report, dispose };
  } catch (error) {
    dispose();
    return { ok: false, fallback: true, reason: error.message, report, dispose };
  }
}
