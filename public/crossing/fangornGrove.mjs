// A test grove for Fangorn. Trees grown with ProcThreeTree stand on exactly the
// same roots, at the same heights, as the original trees. fangorn-grove.html
// mounts it. `node tools/crossing/bake-grown-trees.mjs <ProcThreeTree> --floor` grows it.
import { THREE } from '../vendor/crossing-cf7c979f.mjs';
import { MeshoptDecoder } from '../vendor/crossing-loaders-d410a21c.mjs';
import { crossingAssetUrl } from './crossingAssets.mjs';
import { FANGORN_SPECIES } from './forestSpecies.mjs';
import { fangornTemplates } from './fangornTemplates.mjs';
import { loadForestSheets } from './forestImpostors.mjs';
import { barkMaterial, buildGrownForest, cutout, inflate, loadGrownTrees, MOSS, MOSS_TIP, treeImage, treeMaps, unpackPart } from './grownTrees.mjs';
import { buildRecipeForest, buildLeafyTree, recipeGeometry, buildBroadleafFoliageTexture, buildConiferNeedleTexture } from './isengardLandscape.mjs';

const { attribute, cameraViewMatrix, clamp, color, dot, float, fog, mix, mx_noise_float, normalize, normalMap,
  normalWorldGeometry, positionView, positionWorld, pow, max, smoothstep, texture, uniform, uv, vec2, vec3, vec4 } = THREE.TSL;

const WIND = [.78, .62];
export const CORE_M = 135;
const EDGE_M = 330;

export function random(seed) {
  return () => {
    seed = seed + 0x6d2b79f5 | 0;
    let t = Math.imul(seed ^ seed >>> 15, 1 | seed);
    t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t;
    return ((t ^ t >>> 14) >>> 0) / 4294967296;
  };
}

function lattice(i, j) {
  let h = Math.imul(i, 374761393) + Math.imul(j, 668265263) | 0;
  h = Math.imul(h ^ h >>> 13, 1274126177);
  return ((h ^ h >>> 16) >>> 0) / 4294967296;
}
export function noise(x, z) {
  const i = Math.floor(x), j = Math.floor(z), u = x - i, v = z - j;
  const a = u * u * (3 - 2 * u), b = v * v * (3 - 2 * v);
  return 2 * ((lattice(i, j) * (1 - a) + lattice(i + 1, j) * a) * (1 - b) + (lattice(i, j + 1) * (1 - a) + lattice(i + 1, j + 1) * a) * b) - 1;
}

// A shallow hollow among hummocks, rising into the foothills at the edge.
export function groundY(x, z) {
  const r = Math.hypot(x, z), rise = Math.max(0, r - 120);
  return 3.4 * noise(x / 46 + 7, z / 46) + 1.1 * noise(x / 13, z / 13 + 3) + .26 * noise(x / 3.1, z / 3.1)
    - 2.6 * Math.exp(-((r / 24) ** 2)) + (z < 0 ? .0013 : .0003) * rise * rise;
}

// The path wanders north to south through the hollow. Keep roots off it.
export const pathX = z => 7 * Math.sin(z / 23) + 3 * Math.sin(z / 9.7 + 1);

// Sites in the valley's own proportions: oak and beech on the low ground,
// conifers on the rise. Every draw is stored so both groves share it.
export function plantSites(seed = 31337) {
  const rand = random(seed), sites = [], cells = new Map();
  const near = (x, z, gap) => {
    const i = Math.floor(x / 14), j = Math.floor(z / 14);
    for (let a = -1; a <= 1; a++) for (let b = -1; b <= 1; b++)
      for (const s of cells.get((i + a) + ',' + (j + b)) ?? []) if ((s.x - x) ** 2 + (s.z - z) ** 2 < gap * gap) return true;
    return false;
  };
  for (let i = 0; i < 26000; i++) {
    const core = i < 9000, angle = rand() * 2 * Math.PI;
    const r = core ? CORE_M * Math.sqrt(rand()) : Math.sqrt(CORE_M ** 2 + rand() * (EDGE_M ** 2 - CORE_M ** 2));
    const x = r * Math.cos(angle), z = r * Math.sin(angle), draws = Array.from({ length: 12 }, rand);
    if (Math.hypot(x, z) < 12 || core && Math.abs(x - pathX(z)) < 4.6) continue;
    // A meadow opens to the south, for a look at the forest's edge.
    if (z > 112 + 5 * noise(x / 9, 3) && Math.abs(x) < 34 + (z - 112) * .7) continue;
    if (near(x, z, core ? 7.2 + 4.6 * draws[0] : 9 + 4 * draws[0])) continue;
    if (!core && noise(x / 55, z / 55) < -.38) continue;
    const high = Math.min(1, Math.max(0, (r - 130) / 130)) * (z < 0 ? .62 : .25);
    const kind = draws[1] < .17 + high ? 1 : draws[2] < .42 ? 2 : 0;
    const site = { x, z, y: groundY(x, z), kind, draws, core };
    sites.push(site);
    const key = Math.floor(x / 14) + ',' + Math.floor(z / 14);
    if (cells.has(key)) cells.get(key).push(site); else cells.set(key, [site]);
  }
  for (const site of sites) {
    const d = site.draws, height = FANGORN_SPECIES[site.kind].height;
    const grow = [.98 + d[3] * .92, .94 + d[3] * .90, .96 + d[3] * .88][site.kind];
    site.scale = grow;
    site.height = height * grow * (.88 + d[4] * .34);
    site.yaw = d[5] * 2 * Math.PI;
    site.pitch = (d[6] - .5) * .09;
    site.roll = (d[7] - .5) * .09;
    site.gust = (site.x * WIND[0] + site.z * WIND[1]) * .018 + (d[8] - .5) * .45;
  }
  return sites;
}

const PALETTES = [
  [[.98, .98, .72], [.86, .88, .68], [1.12, 1, .66], [.9, .94, .74], [1.18, .96, .62], [.94, .94, .72]],
  [[.76, .98, .9], [.64, .86, .82], [.82, 1.02, 1.02], [.72, .94, .82], [.88, .98, .84], [.66, .84, .88]],
  [[1, .99, .72], [1.14, .99, .66], [.92, .95, .74], [1.18, .95, .6], [.94, .96, .76], [1.02, .96, .68]],
];
const FLEX = [.85, .72, .92];

// Matrices, tints and local wind for one kind of tree.
function poses(sites, kind, scaleOf) {
  const own = sites.filter(s => s.kind === kind);
  const tintData = new Float32Array(own.length * 4), windData = new Float32Array(own.length * 4);
  const euler = new THREE.Euler(), turn = new THREE.Quaternion(), at = new THREE.Vector3(), size = new THREE.Vector3();
  const matrices = own.map((s, i) => {
    const [sx, sy, sz, sink] = scaleOf(s, i);
    const light = .78 + s.draws[9] * .32, tint = PALETTES[kind][s.draws[10] * 6 | 0];
    for (let k = 0; k < 3; k++) tintData[i * 4 + k] = tint[k] * light;
    tintData[i * 4 + 3] = s.draws[11];
    const c = Math.cos(s.yaw), q = Math.sin(s.yaw);
    windData.set([WIND[0] * c - WIND[1] * q, WIND[0] * q + WIND[1] * c, s.gust, FLEX[kind] * (.85 + s.draws[8] * .3)], i * 4);
    turn.setFromEuler(euler.set(s.pitch, s.yaw, s.roll, 'YXZ'));
    return new THREE.Matrix4().compose(at.set(s.x, s.y - sink, s.z), turn, size.set(sx, sy, sz));
  });
  return { matrices, tintData, windData, sites: own };
}

// Both groves are planted through the same lists the valley uses.
function plantings(sites) {
  return FANGORN_SPECIES.map((item, kind) => ({ ...item, ...poses(sites, kind, s => {
    const d = s.draws;
    return [s.scale * (.94 + d[8] * .3), s.scale * (.88 + d[4] * .34), s.scale * (.94 + d[9] * .3), .38];
  }) }));
}

async function loadGrove() {
  const base = new URL('./grove/', import.meta.url), loader = new THREE.TextureLoader();
  await MeshoptDecoder.ready;
  const files = await (await fetch(new URL('floor.json', base))).json(), floor = {};
  const [trees, litter, litterNormal] = await Promise.all([loadGrownTrees(), treeImage(loader, new URL('litter.webp', base).href, { srgb: true, repeat: true }),
    treeImage(loader, new URL('litter-normal.webp', base).href, { repeat: true }), ...Object.entries(files).map(async ([id, item]) => {
      const [maps, response] = await Promise.all([treeMaps(loader, base, item.maps), fetch(new URL(item.file, base))]);
      const buffer = await inflate(response);
      floor[id] = { maps, meshes: item.levels.map(l => Object.fromEntries(Object.entries(l).map(([name, part]) => [name, unpackPart(buffer, part, item.height)]))) };
    })]);
  return { trees, floor, litter, litterNormal };
}

// A fern is a few crossed cards. One upward lobe keeps them from lighting as flat panels.
function fernMaterial({ leaf }, env) {
  const mat = new THREE.MeshSSSNodeMaterial({ side: THREE.DoubleSide, alphaToCoverage: true, metalness: 0, roughness: .8 });
  const map = texture(leaf.albedo, uv()), alpha = cutout(map, leaf.albedo.image.width), meta = attribute('aLeafMeta', 'vec4');
  mat.opacityNode = clamp(alpha.sub(.43).mul(6).add(.5), 0, 1);
  mat.maskNode = mat.opacityNode.greaterThan(.06);
  const patch = mx_noise_float(positionWorld.mul(.21)).mul(.5).add(.5);
  const tone = map.rgb.mul(attribute('color', 'vec3')).mul(mix(vec3(.82, .88, .86), vec3(1.14, 1.08, .92), patch)).mul(vec3(.42, .56, .36)).mul(env.shade);
  mat.colorNode = tone;
  mat.normalNode = normalize(cameraViewMatrix.mul(vec4(.1, 1, .06, 0)).xyz);
  mat.specularIntensityNode = float(.08);
  mat.aoNode = mix(float(.4), float(1), meta.w);
  mat.thicknessColorNode = tone.mul(vec3(1.5, 1.75, .62));
  mat.thicknessDistortionNode = float(.35);
  mat.thicknessAmbientNode = float(.1);
  mat.thicknessAttenuationNode = float(.8);
  mat.thicknessPowerNode = float(3.2);
  mat.thicknessScaleNode = float(2.4);
  return mat;
}

function buildGroveForest(library, sites, env) {
  const species = plantings(sites);
  const forest = buildGrownForest(library, species, { timeU: env.clock, gustStrengthU: env.gust, sunU: env.sun, shadows: true });
  const casters = forest.casters.map(({ fit, variant, matrices }) => ({
    matrices: matrices.filter(m => Math.hypot(m.elements[12], m.elements[14]) <= CORE_M).map(m => m.clone().scale(new THREE.Vector3(fit, fit, fit))),
    parts: [[variant.meshes[2].bark, null], [variant.meshes[1].leaf, library.species[variant.species].maps.leaf.albedo]],
  }));
  return { root: forest.root, counts: forest.counts, update: forest.update, casters, get triangles() { return forest.triangles; } };
}

// The valley's current trees, through its own builder and materials.
export function buildTodaysForest(sites, env, barkTex) {
  const broad = buildBroadleafFoliageTexture(), needle = buildConiferNeedleTexture();
  const casters = [], sheets = loadForestSheets();
  const species = plantings(sites).map(item => {
    const leafTex = item.conifer ? needle : broad;
    (item.conifer ? fangornTemplates.spruce : fangornTemplates.broadleaf).forEach((ladder, v) => {
      const geo = recipeGeometry(ladder[0], item.height, item.widths[v], item.conifer);
      const { wood, leaves } = buildLeafyTree(geo, ladder[0].barkEnd, 4541 + v, item.height, item.conifer, false);
      casters.push({ matrices: item.matrices.filter((_, i) => i % 2 === v && item.sites[i].core), parts: [[wood, null], [leaves, leafTex]] });
    });
    return { ...item, leafTex };
  });
  const forest = buildRecipeForest(species, { sheets, timeU: env.clock, gustStrengthU: env.gust, sunU: env.sun, nightUniform: float(0), cShad: float(1), barkTex });
  for (const mesh of forest.root.children) mesh.receiveShadow = true;
  return { ...forest, casters, get triangles() {
    let total = 0;
    for (const m of forest.root.children) if (m.visible) total += (m.count ?? m.geometry.instanceCount) * (m.geometry.index ? m.geometry.index.count : m.geometry.attributes.position.count) / 3;
    return total;
  } };
}

// Still copies that only the sun sees. The whole hollow fits one shadow map,
// drawn once, so turning the camera never drops a shadow.
export const SHADOW_LAYER = 3;
function castersFor(list) {
  const group = new THREE.Group();
  for (const { matrices, parts } of list) for (const [geo, map] of parts) {
    if (!matrices.length) continue;
    const mat = new THREE.MeshBasicNodeMaterial({ side: THREE.DoubleSide });
    if (map) mat.maskNode = texture(map, uv()).a.greaterThan(.4);
    const mesh = new THREE.InstancedMesh(geo, mat, matrices.length);
    matrices.forEach((m, i) => mesh.setMatrixAt(i, m));
    mesh.castShadow = true;
    mesh.frustumCulled = false;
    mesh.layers.set(SHADOW_LAYER);
    group.add(mesh);
  }
  return group;
}

// ---------------------------------------------------------------------------
// Ground, floor and light, the same for both groves
// ---------------------------------------------------------------------------
function buildGround(sites, library, albedo) {
  const steps = 300, size = EDGE_M * 2.3, geo = new THREE.PlaneGeometry(2, 2, steps, steps).rotateX(-Math.PI / 2);
  const p = geo.attributes.position, sky = new Float32Array(p.count);
  const core = sites.filter(s => s.core);
  for (let i = 0; i < p.count; i++) {
    // Squeeze the grid towards the hollow, about 25 cm apart at its centre.
    const a = p.getX(i), b = p.getZ(i), x = size / 2 * (.12 * a + .88 * a ** 3), z = size / 2 * (.12 * b + .88 * b ** 3);
    p.setXYZ(i, x, groundY(x, z), z);
    let light = 1;
    if (Math.hypot(x, z) < CORE_M + 20) for (const s of core) {
      const q = ((s.x - x) ** 2 + (s.z - z) ** 2) / 34;
      if (q < 5) light *= 1 - .4 * Math.exp(-q) - .42 * Math.exp(-q * 14);
    } else light = .42;
    sky[i] = Math.max(.34, light);
  }
  geo.computeVertexNormals();
  geo.setAttribute('aSky', new THREE.BufferAttribute(sky, 1));
  const mat = new THREE.MeshStandardNodeMaterial({ metalness: 0 });
  const at = positionWorld.xz;
  const soil = texture(albedo, at.mul(.083)).rgb;
  // Two scales of the same fallen leaves, turned against each other, hide the tile.
  const spun = vec2(at.x.mul(.8).sub(at.y.mul(.6)), at.x.mul(.6).add(at.y.mul(.8)));
  const broad = mx_noise_float(vec3(at.x.mul(.17), 0, at.y.mul(.17))).mul(.5).add(.5);
  const fine = mx_noise_float(vec3(at.x.mul(1.9), 1, at.y.mul(1.9))).mul(.5).add(.5), tuft = mx_noise_float(vec3(at.x.mul(17), 2, at.y.mul(17))).mul(.5).add(.5);
  const fallen = mix(texture(library.litter, at.mul(.36)).rgb, texture(library.litter, spun.mul(.23)).rgb, smoothstep(float(.35), float(.65), fine));
  const moss = smoothstep(float(.5), float(.64), broad.mul(.8).add(fine.mul(.22)).add(tuft.mul(.1)).add(normalWorldGeometry.y.sub(.9).mul(.6)).sub(dot(fallen, vec3(.5))));
  const cushion = mix(MOSS, MOSS_TIP, tuft.mul(fine).mul(1.5)).mul(mix(float(.7), float(1.2), tuft));
  mat.colorNode = mix(fallen.mul(mix(float(.75), float(1.3), soil.g.mul(2.4))), cushion, moss.mul(.92));
  mat.normalNode = normalMap(mix(texture(library.litterNormal, at.mul(.36)), vec4(.5, .5, 1, 1), moss.mul(.75)), vec2(.9));
  mat.roughnessNode = mix(float(.86), float(.97), moss);
  mat.aoNode = attribute('aSky', 'float');
  const ground = new THREE.Mesh(geo, mat);
  ground.receiveShadow = true;
  return ground;
}

// Ferns crowd the moist roots. Sunken boulders lie where nothing grows.
function buildFloor(library, sites, env) {
  const root = new THREE.Group(), rand = random(7), core = sites.filter(s => s.core);
  const sets = { fern: [], ladyfern: [], boulder: [] };
  const euler = new THREE.Euler(), turn = new THREE.Quaternion(), at = new THREE.Vector3(), size = new THREE.Vector3();
  const lie = (id, x, z, scale, sink, tip = 0, flat = 1) => {
    const e = .6, yaw = rand() * 2 * Math.PI;
    const up = new THREE.Vector3(groundY(x - e, z) - groundY(x + e, z), 2 * e, groundY(x, z - e) - groundY(x, z + e)).normalize();
    turn.setFromUnitVectors(new THREE.Vector3(0, 1, 0), up).multiply(new THREE.Quaternion().setFromEuler(euler.set(tip * (rand() - .5), yaw, tip * (rand() - .5), 'YXZ')));
    sets[id].push(new THREE.Matrix4().compose(at.set(x, groundY(x, z) - sink, z), turn, size.set(scale * (2 - flat), scale * flat, scale)));
  };
  for (const s of core) {
    if (Math.hypot(s.x, s.z) > 105) continue;
    const n = 4 + rand() * 13 | 0;
    for (let i = 0; i < n; i++) {
      const a = rand() * 2 * Math.PI, r = 1.5 + 4.6 * rand(), x = s.x + r * Math.cos(a), z = s.z + r * Math.sin(a);
      if (Math.abs(x - pathX(z)) < 1.5 || noise(x / 9, z / 9 + 20) < -.25) continue;
      lie(rand() < .55 ? 'fern' : 'ladyfern', x, z, .62 + rand() * .75, .04, .35);
    }
  }
  for (let i = 0; i < 110; i++) {
    const x = (rand() - .5) * 200, z = (rand() - .5) * 200, scale = .3 + rand() ** 2 * 1.1;
    if (Math.abs(x - pathX(z)) < 3.4 || core.some(s => (s.x - x) ** 2 + (s.z - z) ** 2 < 9)) continue;
    lie('boulder', x, z, scale, scale * .55, .5, .55 + rand() * .25);
  }
  const casters = [];
  let triangles = 0;
  for (const [id, matrices] of Object.entries(sets)) {
    const item = library.floor[id];
    for (const [part, geo] of Object.entries(item.meshes[0])) {
      const mat = part === 'bark' ? barkMaterial(item.maps, env, { tree: false, moss: .95 }) : fernMaterial(item.maps, env);
      const mesh = new THREE.InstancedMesh(geo, mat, matrices.length);
      matrices.forEach((m, i) => mesh.setMatrixAt(i, m));
      mesh.receiveShadow = true;
      mesh.frustumCulled = false;
      mesh.name = 'Floor' + id;
      root.add(mesh);
      triangles += matrices.length * geo.index.count / 3;
      if (!id.includes('fern')) casters.push({ matrices, parts: [[(item.meshes[1] ?? item.meshes[0])[part], part === 'leaf' ? item.maps.leaf.albedo : null]] });
    }
  }
  return { root, casters, triangles };
}

export const MOODS = {
  // The valley's own "Two Towers" light.
  film: { sun: [-.45, .65, .62], key: 0xe8e6dc, power: 3.4, sky: 0xb2c0be, ground: 0x585344, fill: 1.5, zenith: 0x3b4d56, horizon: 0xb8c6c4, haze: 0x9fb0ab, mist: .0027, low: 1.5, env: 1.1, exposure: 1.35 },
  // Green twilight with the sun breaking through.
  twilight: { sun: [-.62, .42, -.66], key: 0xffe2b0, power: 8.5, sky: 0x8fb0a4, ground: 0x3c4630, fill: .9, zenith: 0x2c4440, horizon: 0xa9bfa6, haze: 0x7f9a86, mist: .0044, low: 1.8, env: .7, exposure: 1.45 },
};

function buildSky(mood) {
  const geo = new THREE.SphereGeometry(900, 48, 32), mat = new THREE.MeshBasicNodeMaterial({ side: THREE.BackSide, depthWrite: false, fog: false });
  const up = positionWorld.normalize(), sun = vec3(...mood.sun).normalize();
  const height = clamp(up.y, 0, 1);
  const cloud = mx_noise_float(vec3(up.x.div(height.add(.18)).mul(1.7), 3, up.z.div(height.add(.18)).mul(1.7))).mul(.5).add(.5);
  const base = mix(color(mood.horizon), color(mood.zenith), pow(height, .55));
  mat.colorNode = mix(base, color(mood.horizon).mul(1.12), cloud.mul(.4).mul(height.oneMinus())).add(color(mood.key).mul(pow(max(dot(up, sun), 0), 9).mul(.55)));
  const mesh = new THREE.Mesh(geo, mat);
  mesh.frustumCulled = false;
  return mesh;
}

function buildWorld(name, forest, floor, ground, mood, environment) {
  const scene = new THREE.Scene();
  scene.name = name;
  const haze = mix(color(mood.haze), color(mood.horizon), clamp(positionView.z.negate().div(420), 0, 1)).mul(.86);
  const far = positionView.z.negate();
  const pooled = clamp(float(3).sub(positionWorld.y).mul(.09), 0, 1).mul(mood.low);
  scene.fogNode = fog(haze, far.mul(pooled.add(1)).mul(mood.mist).pow(1.35).negate().exp().oneMinus());
  const light = new THREE.DirectionalLight(mood.key, mood.power);
  light.position.set(...mood.sun).normalize().multiplyScalar(300);
  light.castShadow = true;
  light.shadow.mapSize.setScalar(4096);
  Object.assign(light.shadow.camera, { left: -150, right: 150, top: 150, bottom: -150, near: 60, far: 560 });
  light.shadow.camera.layers.set(SHADOW_LAYER);
  light.shadow.bias = -.0006;
  light.shadow.normalBias = .12;
  light.shadow.radius = 1.2;
  light.shadow.autoUpdate = false;
  light.shadow.needsUpdate = true;
  scene.add(light, light.target, new THREE.HemisphereLight(mood.sky, mood.ground, mood.fill), buildSky(mood), ground.clone(), forest.root, floor.root, castersFor([...forest.casters, ...floor.casters]));
  scene.environment = environment;
  scene.environmentIntensity = mood.env;
  return { name, scene, forest, floor, light };
}

function skyLight(renderer, mood) {
  const scene = new THREE.Scene(), geo = new THREE.SphereGeometry(50, 32, 16), p = geo.attributes.position, tones = new Float32Array(p.count * 3);
  const zenith = new THREE.Color(mood.zenith), horizon = new THREE.Color(mood.horizon), below = new THREE.Color(0x1c1f16), c = new THREE.Color(), v = new THREE.Vector3();
  for (let i = 0; i < p.count; i++) {
    v.fromBufferAttribute(p, i).normalize();
    c.copy(horizon).lerp(v.y > 0 ? zenith : below, Math.abs(v.y) ** .5).toArray(tones, i * 3);
  }
  geo.setAttribute('color', new THREE.BufferAttribute(tones, 3));
  scene.add(new THREE.Mesh(geo, new THREE.MeshBasicMaterial({ side: THREE.BackSide, vertexColors: true })));
  const pmrem = new THREE.PMREMGenerator(renderer);
  const map = pmrem.fromScene(scene, .04).texture;
  pmrem.dispose();
  return map;
}

// Two complete scenes on the same ground, each with its own trees.
export async function buildGroves(renderer, moodName = 'film') {
  const mood = MOODS[moodName] ?? MOODS.film;
  const env = { clock: uniform(0), gust: uniform(.72), sun: uniform(new THREE.Vector3(...mood.sun).normalize()), shade: float(1), shadows: true };
  const loader = new THREE.TextureLoader();
  const tile = async (path, srgb) => {
    const map = await loader.loadAsync(crossingAssetUrl(path));
    map.wrapS = map.wrapT = THREE.RepeatWrapping;
    map.anisotropy = 8;
    if (srgb) map.colorSpace = THREE.SRGBColorSpace;
    return map;
  };
  const [library, soil, timber] = await Promise.all([loadGrove(), tile('textures/isengard_ground_albedo.webp', true),
    tile('textures/dark_timber_albedo.webp', true)]);
  const sites = plantSites(), environment = skyLight(renderer, mood), ground = buildGround(sites, library, soil);
  const worlds = {
    today: buildWorld('today', buildTodaysForest(sites, env, timber), buildFloor(library, sites, env), ground, mood, environment),
    grown: buildWorld('grown', buildGroveForest(library.trees, sites, env), buildFloor(library, sites, env), ground, mood, environment),
  };
  return { worlds, env, sites };
}
