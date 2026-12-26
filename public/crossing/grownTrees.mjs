// Middle-earth's trees, grown with ProcThreeTree and packed by
// tools/crossing/bake-grown-trees.mjs. buildGrownForest takes the same species
// lists as buildRecipeForest and returns the same handle, so the valley, the
// streamed continent and the test grove all plant them the same way.
import { THREE } from '../vendor/crossing-cf7c979f.mjs';
import { MeshoptDecoder } from '../vendor/crossing-loaders-d410a21c.mjs';
import { forestCardBatch, forestCardMaterial } from './forestImpostors.mjs';
import { muted } from './atlasWoodlands.mjs';
import { RECIPE_TONE } from './forestSpecies.mjs';
import { grownTreeFiles } from './grownTreeFiles.mjs';

const { abs, attribute, cameraPosition, cameraViewMatrix, clamp, color, cross, dot, float, frontFacing, fwidth, length, log2, max, mix, mx_noise_float, normalize,
  normalLocal, normalMap, normalWorldGeometry, positionLocal, positionWorld, pow, sin, smoothstep, texture, uv, varying, vec2, vec3, vec4 } = THREE.TSL;

// A tree's height on screen in pixels, where it drops to the next level:
// near, middle and far meshes, blended views, then one view.
export const SWITCH_PX = [560, 290, 170, 14];

// ---------------------------------------------------------------------------
// Files
// ---------------------------------------------------------------------------
const STRIDE = 20;

export function unpackPart(buffer, part, height) {
  const n = part.vertices, [at, size, indexAt, indexSize] = part.at;
  const bytes = new Uint8Array(n * STRIDE), index = new Uint8Array(part.count * 4);
  MeshoptDecoder.decodeVertexBuffer(bytes, n, STRIDE, buffer.subarray(at, at + size));
  MeshoptDecoder.decodeIndexBuffer(index, part.count, 4, buffer.subarray(indexAt, indexAt + indexSize));
  const shorts = new Int16Array(bytes.buffer), words = new Uint16Array(bytes.buffer), signed = new Int8Array(bytes.buffer);
  const position = new Float32Array(n * 3), normal = new Float32Array(n * 3), map = new Float32Array(n * 2), tone = new Float32Array(n * 3), meta = new Float32Array(n * 4);
  const [u0, du, v0, dv] = part.range;
  for (let i = 0; i < n; i++) {
    const b = i * STRIDE, s = b / 2;
    for (let k = 0; k < 3; k++) {
      position[i * 3 + k] = shorts[s + k] / 32767 * part.reach;
      tone[i * 3 + k] = (bytes[b + 16 + k] / 248) ** 2 * 2;
    }
    let x = signed[b + 8] / 124, y = signed[b + 9] / 124;
    const z = 1 - Math.abs(x) - Math.abs(y), fold = Math.max(0, -z);
    x -= Math.sign(x) * fold; y -= Math.sign(y) * fold;
    const len = Math.hypot(x, y, z) || 1;
    normal.set([x / len, y / len, z / len], i * 3);
    map[i * 2] = u0 + words[s + 6] / 65520 * du;
    map[i * 2 + 1] = v0 + words[s + 7] / 65520 * dv;
    // Share of the sky seen through the crown, height, gust phase, reach along the leaf.
    meta.set([bytes[b + 6] / 248, Math.min(1, Math.max(0, position[i * 3 + 1] / height)), bytes[b + 10] / 255, bytes[b + 7] / 255], i * 4);
  }
  const geo = new THREE.BufferGeometry();
  for (const [name, array, size] of [['position', position, 3], ['normal', normal, 3], ['uv', map, 2], ['color', tone, 3], ['aLeafMeta', meta, 4]])
    geo.setAttribute(name, new THREE.BufferAttribute(array, size));
  geo.setIndex(new THREE.BufferAttribute(new Uint32Array(index.buffer), 1));
  return geo;
}

export async function inflate(response) {
  return new Uint8Array(await new Response(response.body.pipeThrough(new DecompressionStream('gzip'))).arrayBuffer());
}

export function treeImage(loader, href, { srgb = false, repeat = false } = {}) {
  return loader.loadAsync(href).then(map => {
    map.flipY = false;
    map.colorSpace = srgb ? THREE.SRGBColorSpace : THREE.NoColorSpace;
    if (repeat) map.wrapS = map.wrapT = THREE.RepeatWrapping;
    map.anisotropy = 8;
    map.needsUpdate = true;
    return map;
  });
}
export async function treeMaps(loader, base, set) {
  const result = {}, jobs = [];
  for (const [part, files] of Object.entries(set)) for (const [name, file] of Object.entries(files)) {
    result[part] ??= {};
    jobs.push(treeImage(loader, new URL(file, base).href, { srgb: name === 'albedo', repeat: part === 'bark' }).then(map => { result[part][name] = map; }));
  }
  await Promise.all(jobs);
  return result;
}

// `?trees=classic` keeps the original trees, for comparison.
export const classicTrees = () => typeof document === 'undefined'
  || new URLSearchParams(globalThis.location?.search).get('trees') === 'classic';

export async function loadGrownTrees({ signal } = {}) {
  const base = new URL('./forest-trees/', import.meta.url), loader = new THREE.TextureLoader();
  const species = {}, kinds = {}, clumps = {};
  let beard;
  await MeshoptDecoder.ready;
  await Promise.all([
    treeImage(loader, new URL(grownTreeFiles.beard, base).href, { srgb: true }).then(map => { beard = map; }),
    ...Object.entries(grownTreeFiles.species).map(async ([id, item]) => { species[id] = { ...item, maps: await treeMaps(loader, base, item.maps) }; }),
    ...Object.entries(grownTreeFiles.clumps).map(async ([id, sheet]) => {
      const map = await loader.loadAsync(new URL(sheet.file, base).href);
      map.colorSpace = THREE.SRGBColorSpace;
      clumps[id] = { ...sheet, texture: map };
    }),
    ...Object.entries(grownTreeFiles.kinds).map(async ([kind, variants]) => {
      kinds[kind] = await Promise.all(variants.map(async v => {
        const [response, sheet] = await Promise.all([fetch(new URL(v.file, base), { signal }), loader.loadAsync(new URL(v.views.file, base).href)]);
        if (!response.ok) throw Error('Could not read ' + v.file);
        const buffer = await inflate(response);
        sheet.colorSpace = THREE.SRGBColorSpace;
        return { ...v, meshes: v.levels.map(l => Object.fromEntries(Object.entries(l).map(([name, part]) => [name, unpackPart(buffer, part, v.height)]))),
          sheet: { ...v.views, texture: sheet, ready: true } };
      }));
    }),
  ]);
  return { species, kinds, clumps, beard };
}

// ---------------------------------------------------------------------------
// Materials
// ---------------------------------------------------------------------------

// The valley's own travelling gusts, weighted by height and reach.
function sway(env, leaf) {
  const meta = attribute('aLeafMeta', 'vec4'), wind = attribute('aTreeWind', 'vec4');
  const slow = sin(env.clock.mul(1.12).sub(wind.z)).mul(.58).add(sin(env.clock.mul(2.18).sub(wind.z.mul(1.55))).mul(.24)).add(.22);
  const lean = pow(meta.y, 1.8).mul(slow).mul(wind.w).mul(env.gust).mul(.55);
  let moved = positionLocal.add(vec3(wind.x.mul(lean), abs(lean).mul(-.06), wind.y.mul(lean)));
  if (leaf) {
    const phase = meta.z.mul(6.283).add(wind.z.mul(2.3));
    const bough = sin(env.clock.mul(1.9).add(phase)).mul(meta.y).mul(.07);
    const flutter = sin(env.clock.mul(5.3).add(phase.mul(3.7))).mul(meta.w.mul(meta.w)).mul(.045);
    moved = moved.add(vec3(wind.x, .6, wind.y).mul(bough.add(flutter)).mul(env.gust));
  }
  return moved;
}

// Sunlight through the canopy without a shadow map. Everything along one ray
// of the sun shares a patch of the same noise, so a fleck that lights a bough
// also lights the trunk below it. How often the sun gets through follows the
// share of open sky baked into each vertex. Flecks even out with distance.
function dapple(env) {
  const meta = attribute('aLeafMeta', 'vec4');
  const open = meta.x.mul(mix(float(.62), float(1), meta.y));
  const side = normalize(cross(env.sun, vec3(.13, 1, .07))), up = cross(side, env.sun);
  const at = vec3(dot(positionWorld, side), dot(positionWorld, up), env.clock.mul(.05));
  const gaps = mx_noise_float(at.mul(vec3(.55, .55, 1))).mul(.62).add(mx_noise_float(at.mul(vec3(1.9, 1.9, 1.7))).mul(.38)).mul(.5).add(.5);
  const fleck = smoothstep(float(0), float(.11), gaps.sub(mix(float(.72), float(.2), smoothstep(float(0), float(.8), open))));
  const even = smoothstep(float(.1), float(.75), open);
  return mix(fleck, even, smoothstep(float(70), float(150), length(positionWorld.sub(cameraPosition))));
}

// Keep the leaf's coverage as it shrinks. Averaged alpha falls below the
// cut-off in the small mip levels and the crown would thin out with distance.
// Needles take less, or the gaps between them close into a solid blob.
export function cutout(map, size, fill = .24) {
  const step = uv().mul(size).fwidth();
  return map.a.mul(log2(max(max(step.x, step.y), 1)).mul(fill).add(1));
}
function cutLeaves(mat, map, size, fill) {
  const alpha = cutout(map, size, fill);
  mat.opacityNode = clamp(alpha.sub(.43).div(max(fwidth(alpha), .001)).add(.5), 0, 1);
  mat.maskNode = mat.opacityNode.greaterThan(.06);
}
// The shared air dims a tree through `cShad` and adds its own light here.
function hazed(mat, env) {
  if (!env.haze) return mat;
  mat.fog = false;
  mat.emissiveNode = env.haze;
  return mat;
}

// A realm's palette as a tint for the neutral crown.
const shade = new THREE.Color();
export function realmTint(out, at, hex, seed, conifer) {
  shade.setHex(hex).multiplyScalar(.82 + .36 * seed);
  const tone = conifer ? RECIPE_TONE.conifer : RECIPE_TONE.broadleaf;
  out[at] = shade.r / tone[0];
  out[at + 1] = shade.g / tone[1];
  out[at + 2] = shade.b / tone[2];
  out[at + 3] = seed;
}

// Groves beyond the single trees. Each is one card, placed by the terrain
// worker. Nothing is chosen per frame, so the count hardly matters to the CPU.
const CLUMPS = ['broadSmall', 'firSmall', 'broadLarge', 'firLarge'];
export function buildClumps(library, { haze, cShad }) {
  const root = new THREE.Group();
  root.name = 'GrownGroves';
  const batches = CLUMPS.map((id, kind) => {
    const sheet = library.clumps[id];
    return { sheet, tone: kind & 1 ? RECIPE_TONE.conifer : RECIPE_TONE.broadleaf, capacity: 0, count: 0, card: null,
      material: forestCardMaterial(sheet, false, { shade: cShad.mul(1.12), haze, clear: true }) };
  });
  const colour = new Float32Array(4);
  const groves = {
    root,
    get counts() { return batches.map(b => b.count); },
    // Start again with room for `sizes` groves of each kind.
    begin(sizes) {
      for (const [i, b] of batches.entries()) {
        b.count = 0;
        if (sizes[i] <= b.capacity) continue;
        b.card?.mesh.geometry.dispose();
        b.card?.mesh.removeFromParent();
        b.capacity = Math.max(4096, 2 ** Math.ceil(Math.log2(sizes[i])));
        b.card = forestCardBatch(root, b.sheet, b.capacity, false, null, b.material);
      }
    },
    add(kind, x, y, z, scale, yaw, hex, seed) {
      const b = batches[kind], slot = b.count++, tall = Math.min(scale, 1.3);
      realmTint(colour, 0, hex, .4 + .2 * seed, kind & 1);
      const tint = muted([0, 1, 2].map(k => colour[k] * b.tone[k]));
      for (let k = 0; k < 3; k++) b.card.tint.array[slot * 4 + k] = tint[k] / b.tone[k];
      b.card.tint.array[slot * 4 + 3] = seed;
      b.card.write(slot, x, y - 1.2 * tall, z, Math.cos(yaw), Math.sin(yaw), scale, tall);
    },
    end() { for (const b of batches) if (b.card) { b.card.finish(b.count, true); b.card.tint.needsUpdate = true; } },
    dispose() { for (const b of batches) { b.card?.mesh.geometry.dispose(); b.material.dispose(); } },
  };
  // One speck of each, so the shaders compile under the loading screen and not
  // in the first frame of a flight. The first real planting replaces them.
  groves.begin(batches.map(() => 16384));
  for (const kind of batches.keys()) groves.add(kind, 0, -500, 0, .001, 0, 0x2f4927, .5);
  groves.end();
  return groves;
}

function leafMaterial({ leaf }, env, fill) {
  const mat = new THREE.MeshSSSNodeMaterial({ side: THREE.DoubleSide, alphaToCoverage: true, metalness: 0 });
  const map = texture(leaf.albedo, uv()), meta = attribute('aLeafMeta', 'vec4');
  cutLeaves(mat, map, leaf.albedo.image.width, fill);
  const patch = mx_noise_float(positionWorld.mul(.21)).mul(.5).add(.5);
  const tone = map.rgb.mul(attribute('color', 'vec3')).mul(attribute('aTreeTint', 'vec4').rgb)
    .mul(mix(vec3(.82, .88, .86), vec3(1.14, 1.08, .92), patch)).mul(env.shade);
  const sunlit = env.shadows ? float(1) : dapple(env);
  // The paler underside shows as the canopy moves.
  const luma = dot(tone, vec3(.2126, .7152, .0722));
  mat.colorNode = frontFacing.select(tone, mix(tone, vec3(luma).mul(vec3(1.12, 1.2, .95)), .35)).mul(mix(float(env.shadows ? .5 : .74), float(1), sunlit));
  // With no shadow map, let the crown gather skylight from above as one mass.
  const faced = normalMap(texture(leaf.normal, uv()), vec2(.8));
  mat.normalNode = env.shadows ? faced : normalize(faced.mul(.5).add(cameraViewMatrix.mul(vec4(.07, .78, .1, 0)).xyz));
  mat.roughnessNode = mix(float(.82), float(.56), meta.x);
  mat.specularIntensityNode = mix(float(.12), float(env.shadows ? .6 : .3), meta.x).mul(sunlit);
  // Nor can the other trees block the sun. Less of it glows through each leaf.
  mat.aoNode = mix(float(env.shadows ? .34 : .7), float(1), pow(meta.x, .8));
  mat.positionNode = sway(env, true);
  mat.thicknessColorNode = tone.mul(vec3(1.5, 1.75, .62)).mul(env.shadows ? 1 : sunlit.mul(.34));
  mat.thicknessDistortionNode = float(.35);
  mat.thicknessAmbientNode = float(.1);
  mat.thicknessAttenuationNode = float(.8);
  mat.thicknessPowerNode = float(3.2);
  mat.thicknessScaleNode = float(2.4);
  return hazed(mat, env);
}

// The farthest meshes are a few hundred pixels tall. Flecks of sun, veins and
// moss are gone by then, so they only keep colour, sky and the mean sunlight.
// The forest field draws the same far meshes, placed and tinted from each
// tree's number instead of its instance attributes.
export function farMaterials({ bark, leaf }, env, fill, { tint = attribute('aTreeTint', 'vec4').rgb, position = null, normal = normalLocal } = {}) {
  const meta = attribute('aLeafMeta', 'vec4'), up = cameraViewMatrix.mul(vec4(.07, .78, .1, 0)).xyz;
  const open = smoothstep(float(.1), float(.75), meta.x.mul(mix(float(.62), float(1), meta.y)));
  const leaves = new THREE.MeshLambertNodeMaterial({ side: THREE.DoubleSide, alphaToCoverage: true });
  const map = texture(leaf.albedo, uv());
  cutLeaves(leaves, map, leaf.albedo.image.width, fill);
  leaves.colorNode = map.rgb.mul(attribute('color', 'vec3')).mul(tint).mul(env.shade)
    .mul(varying(mix(float(.74), float(1.06), open).mul(mix(float(.82), float(1), meta.x))));
  leaves.normalNode = normalize(varying(cameraViewMatrix.mul(vec4(normal.mul(.5), 0)).xyz.add(up)));
  const wood = new THREE.MeshLambertNodeMaterial();
  wood.colorNode = texture(bark.albedo, uv()).rgb.mul(attribute('color', 'vec3')).mul(env.shade)
    .mul(varying(mix(float(.38), float(.72), open)));
  for (const mat of [leaves, wood]) mat.positionNode = position ?? sway(env, false);
  return { leaf: hazed(leaves, env), bark: hazed(wood, env) };
}

export const MOSS = color(0x2f4024), MOSS_TIP = color(0x5f6c36);

export function barkMaterial({ bark }, env, { tree = true, moss = 1 } = {}) {
  const mat = new THREE.MeshStandardNodeMaterial({ metalness: 0, side: THREE.DoubleSide });
  const orm = texture(bark.orm, uv()), meta = attribute('aLeafMeta', 'vec4');
  const tuft = mx_noise_float(positionWorld.mul(13)).mul(.5).add(.5);
  // Moss settles on what faces up and creeps up the shaded foot of the trunk.
  const grain = mx_noise_float(positionWorld.mul(2.3)).mul(.5).add(.5), patch = mx_noise_float(positionWorld.mul(.47)).mul(.5).add(.5);
  const low = tree ? smoothstep(float(.2), float(0), meta.y).mul(.3) : float(.18);
  const shaded = dot(normalWorldGeometry.xz, vec2(.5, -.6)).mul(tree ? .16 : 0);
  const grown = smoothstep(float(.56), float(.8), normalWorldGeometry.y.mul(.52).add(low).add(shaded).add(patch.mul(.52)).add(grain.mul(.2)).sub(orm.r.oneMinus().mul(.25))).mul(moss);
  const bare = texture(bark.albedo, uv()).rgb.mul(attribute('color', 'vec3')).mul(tree ? vec3(env.shadows ? .82 : .56) : vec3(.30, .33, .31));
  const cushion = mix(MOSS, MOSS_TIP, tuft.mul(grain).mul(1.7)).mul(mix(float(.55), float(1.25), tuft));
  mat.colorNode = mix(bare, cushion, grown.mul(.9)).mul(env.shade).mul(!tree || env.shadows ? 1 : mix(float(.85), float(1.4), dapple(env)));
  mat.normalNode = normalMap(texture(bark.normal, uv()), vec2(mix(float(1), float(.6), grown)));
  mat.roughnessNode = mix(orm.g.mul(.92), float(.96), grown);
  mat.aoNode = mix(pow(orm.r, .6), float(1), grown.mul(.7)).mul(tree ? mix(float(env.shadows ? .5 : .66), float(1), meta.x) : float(1));
  if (tree) mat.positionNode = sway(env, false);
  return hazed(mat, env);
}

function beardMaterial(map, env) {
  const mat = new THREE.MeshStandardNodeMaterial({ side: THREE.DoubleSide, alphaToCoverage: true, metalness: 0, roughness: .95 });
  const texel = texture(map, uv()), alpha = cutout(texel, map.image.width), meta = attribute('aLeafMeta', 'vec4');
  mat.opacityNode = clamp(alpha.mul(1.25), 0, 1);
  mat.maskNode = alpha.greaterThan(.12);
  mat.colorNode = texel.rgb.mul(attribute('color', 'vec3')).mul(mix(float(.95), float(1.05), meta.x)).mul(env.shade).mul(env.shadows ? 1 : .68);
  mat.aoNode = mix(float(.4), float(1), meta.x);
  // The strands swing from their tops, a little behind the bough.
  const wind = attribute('aTreeWind', 'vec4');
  const swing = sin(env.clock.mul(1.35).add(meta.z.mul(6.283)).sub(wind.z)).mul(.16).add(.07).mul(meta.w.mul(meta.w)).mul(env.gust);
  mat.positionNode = sway(env, false).add(vec3(wind.x.mul(swing), swing.mul(.15), wind.y.mul(swing)));
  return hazed(mat, env);
}

// ---------------------------------------------------------------------------
// The forest
// ---------------------------------------------------------------------------
const HYSTERESIS = .12;

export function buildGrownForest(library, speciesList, { haze, timeU, gustStrengthU, sunU, cShad = float(1), shadows = false, materials = {}, cardEye }) {
  const root = new THREE.Group();
  root.name = 'GrownTrees';
  const env = { clock: timeU, gust: gustStrengthU, sun: sunU, shade: cShad, haze, shadows };
  const trees = [], buckets = [], planters = [], casters = [];
  // A forest that outgrows its buffers is rebuilt. Keep its compiled materials.
  const share = mat => { mat.userData.sharedMaterial = true; return mat; };
  const strands = materials.strands ??= share(beardMaterial(library.beard, env));
  const materialOf = id => materials[id] ??= { bark: share(barkMaterial(library.species[id].maps, env)), leaf: share(leafMaterial(library.species[id].maps, env, library.species[id].fill)), beard: strands };
  const farOf = id => {
    if (!materials[id + 'Far']) { const set = farMaterials(library.species[id].maps, env, library.species[id].fill); share(set.leaf); share(set.bark); materials[id + 'Far'] = set; }
    return materials[id + 'Far'];
  };

  for (const { name, height, conifer, matrices, tintData, windData, stands } of speciesList) {
    const variants = library.kinds[name], recipe = RECIPE_TONE[conifer ? 'conifer' : 'broadleaf'];
    variants.forEach((variant, v) => {
      const stand = stands?.[v];
      const capacity = stand ? stand.capacity : Math.ceil(matrices.length / variants.length);
      if (!capacity) return;
      const { tone } = library.species[variant.species];
      // A realm's tint was written for the original neutral crown, and the view
      // sheets keep that colour. Meshes carry it over from the species' own
      // green. Only the test grove shows the species as they are.
      const own = shadows ? 1 : 0;
      // Palette colours are purer than leaves ever look under a grey sky.
      function tinted(tints, at, out, slot, view) {
        const c = [0, 1, 2].map(k => tints[at + k] * recipe[k] * (1 - own) + (1 + (tints[at + k] * 1.08 - 1) * .55) * tone[k] * own);
        const worn = own ? c : muted(c), base = view ? recipe : tone;
        for (let k = 0; k < 3; k++) out[slot * 4 + k] = worn[k] / base[k];
        out[slot * 4 + 3] = tints[at + 3];
      }
      const levels = variant.meshes.map((level, i) => {
        const set = i < 2 || shadows ? materialOf(variant.species) : farOf(variant.species);
        const tint = new THREE.InstancedBufferAttribute(new Float32Array(capacity * 4), 4);
        const wind = new THREE.InstancedBufferAttribute(new Float32Array(capacity * 4), 4);
        const drawn = Object.entries(level).map(([part, source]) => {
          // Every forest reads one copy of the model. Only its own lists differ.
          const geo = new THREE.BufferGeometry();
          for (const [key, value] of Object.entries(source.attributes)) geo.setAttribute(key, value);
          geo.setIndex(source.index);
          geo.setAttribute('aTreeTint', tint);
          geo.setAttribute('aTreeWind', wind);
          const mesh = new THREE.InstancedMesh(geo, set[part], capacity);
          mesh.name = name + v + 'L' + i + part;
          mesh.frustumCulled = false;
          mesh.receiveShadow = shadows;
          mesh.count = 0;
          root.add(mesh);
          return mesh;
        });
        for (const mesh of drawn) mesh.instanceMatrix = drawn[0].instanceMatrix;
        const bucket = { meshes: drawn, tint, wind, ids: new Int32Array(capacity).fill(-1), count: 0, dirty: false,
          triangles: Object.values(level).reduce((sum, g) => sum + g.index.count / 3, 0) };
        buckets.push(bucket);
        return bucket;
      });
      for (const horizon of [false, true]) {
        const card = forestCardBatch(root, variant.sheet, capacity, horizon, { shade: cShad.mul(1.12), clock: timeU, haze, source: { eye: cardEye } });
        const bucket = { card, meshes: [], tint: card.tint, ids: new Int32Array(capacity).fill(-1), count: 0, dirty: false, triangles: 2 };
        buckets.push(bucket);
        levels.push(bucket);
      }
      const box = new THREE.Box3();
      for (const g of Object.values(variant.meshes[0])) { if (!g.boundingBox) g.computeBoundingBox(); box.union(g.boundingBox); }
      // Placement matrices scale a tree of the species' nominal height.
      const fit = height / variant.height, bound = box.getBoundingSphere(new THREE.Sphere());
      bound.center.multiplyScalar(fit);
      bound.radius = bound.radius * fit + 1.5;
      const pool = [], scratch = new THREE.Vector3();
      planters.push(() => {
        const list = stand ? stand.matrices : matrices, tints = stand ? stand.tintData : tintData, winds = stand ? stand.windData : windData;
        const count = stand ? stand.count : list.length;
        for (let id = stand ? 0 : v; id < count; id += stand ? 1 : variants.length) {
          const matrix = list[id];
          const tree = pool[id] ??= { id, fit, levels, tinted, bound: new THREE.Sphere() };
          Object.assign(tree, { matrix, tint: tints, wind: winds, previous: -1, stagger: .91 + tints[id * 4 + 3] * .18 });
          tree.bound.copy(bound).applyMatrix4(matrix);
          tree.height = height * scratch.setFromMatrixColumn(matrix, 1).length();
          trees.push(tree);
        }
      });
      casters.push({ fit, variant, matrices: matrices?.filter((_, id) => id % variants.length === v) });
    });
  }

  const frustum = new THREE.Frustum(), clip = new THREE.Matrix4(), previous = new THREE.Matrix4();
  const counts = [0, 0, 0, 0, 0];
  let lastHeight = -1;
  function replant() {
    lastHeight = -1;
    trees.length = 0;
    for (const b of buckets) b.ids.fill(-1);
    for (const plant of planters) plant();
  }
  replant();

  // One level per tree. Buffers change only when a tree moves between levels.
  function update(camera, viewport) {
    const view = camera.matrixWorldInverse, e = view.elements;
    clip.multiplyMatrices(camera.projectionMatrix, view);
    if (viewport === lastHeight && previous.equals(clip)) return;
    previous.copy(clip);
    lastHeight = viewport;
    frustum.setFromProjectionMatrix(clip, camera.coordinateSystem);
    const focal = viewport * camera.projectionMatrix.elements[5] * .5;
    counts.fill(0);
    for (const b of buckets) b.count = 0;
    for (const tree of trees) {
      if (!frustum.intersectsSphere(tree.bound)) { tree.previous = -1; continue; }
      // Distance, not depth. Turning the head must not change a tree's detail.
      const { x, y, z } = tree.bound.center;
      const px = tree.height * focal / Math.max(.1, Math.hypot(x * e[0] + y * e[4] + z * e[8] + e[12], x * e[1] + y * e[5] + z * e[9] + e[13], x * e[2] + y * e[6] + z * e[10] + e[14]));
      let level = 0;
      while (level < 4 && px < SWITCH_PX[level] * tree.stagger * (tree.previous >= 0 && tree.previous <= level ? 1 - HYSTERESIS : 1)) level++;
      tree.previous = level;
      counts[level]++;
      const b = tree.levels[level], slot = b.count++;
      if (b.ids[slot] === tree.id) continue;
      b.ids[slot] = tree.id;
      b.dirty = true;
      const k = tree.id * 4, m = tree.matrix.elements, f = tree.fit;
      tree.tinted(tree.tint, k, b.tint.array, slot, !!b.card);
      if (b.card) {
        const flat = Math.hypot(m[0], m[2]);
        b.card.write(slot, m[12], m[13], m[14], m[0] / flat, -m[2] / flat, .5 * f * (flat + Math.hypot(m[8], m[10])), f * Math.hypot(m[4], m[5], m[6]));
      } else {
        const out = b.meshes[0].instanceMatrix.array, at = slot * 16;
        for (let i = 0; i < 12; i++) out[at + i] = m[i] * f;
        for (let i = 12; i < 16; i++) out[at + i] = m[i];
        for (let i = 0; i < 4; i++) b.wind.array[slot * 4 + i] = tree.wind[k + i];
      }
    }
    for (const b of buckets) {
      b.card?.finish(b.count, b.dirty);
      for (const mesh of b.meshes) { mesh.count = b.count; mesh.visible = b.count > 0; }
      if (b.dirty) {
        if (b.meshes.length) b.meshes[0].instanceMatrix.needsUpdate = b.wind.needsUpdate = true;
        b.tint.needsUpdate = true;
        b.dirty = false;
      }
    }
  }
  return { root, counts, update, replant, casters, get triangles() { return buckets.reduce((s, b) => s + b.count * b.triangles, 0); } };
}
