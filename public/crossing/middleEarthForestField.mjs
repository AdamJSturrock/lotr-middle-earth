// Middle-earth's woods past the single trees: the forest field (forestField.mjs)
// fed by the streamed continent. The terrain worker's rings become one texture
// of ground height, forest cover, realm and water, read in the shaders exactly
// as the drawn ground's triangles are, so trees stand on the ground everyone
// sees. Oak, beech and Norway spruce come from the grown-tree bake: its far mesh
// near, its views in the middle distance, then cheap shapes, merged far off.
// Colour follows the realm palettes and the shared air, as the near trees do.
//
// `?forest=cards` keeps the woods as single trees and grove cards instead.
import { THREE } from '../vendor/crossing-cf7c979f.mjs';
import { createForestField, LEVELS } from './forestField.mjs';
import { farMaterials } from './grownTrees.mjs';
import { forestCardMaterial } from './forestImpostors.mjs';
import { FANGORN_SPECIES, RECIPE_TONE } from './forestSpecies.mjs';
import { FIR, FOREST_GOLD, MIRK, OLD, forestPalette, muted } from './atlasWoodlands.mjs';
import { FIELD_NEAR_M, VALLEY_M } from './regionalTrees.mjs';
import { sampleMiddleEarth } from './middleEarthTerrain.mjs';

const {
  uniform, uniformArray, textureLoad, attribute, varying, positionGeometry, normalGeometry, cameraViewMatrix,
  float, int, uint, vec2, vec3, vec4, ivec2, hash, select, mix, max, min, abs, floor, log2, exp2, clamp, cos, sin, normalize,
} = THREE.TSL;

/** 'field' unless the page asks for `?forest=cards`. */
export function forestMode() {
  if (typeof location === 'undefined') return 'cards';
  return new URLSearchParams(location.search).get('forest') === 'cards' ? 'cards' : 'field';
}

/** Metres between neighbouring trees, close to the single trees' 17 m. */
const SPACING = 16;
/** Typical and greatest tree heights, from the species' heights and scales. */
const TREE = 20;
const TALLEST = 38;
/** Pixel heights where the far mesh, blended views, one view and the cheap
 *  crown take over. Below the last a tree is a cone; merged trees are always
 *  below it, since they merge under 2.6 px at the typical height. */
const LEVEL_PX = [170, 34, 12, 6];
/** Room per ladder for each level, in units of 1,024 trees: about twice the
 *  most seen in any view. */
const ROOM = [1, 8, 24, 48, 192];
const MAX_HALF = 72, MAX_STRIDE = 2 * MAX_HALF + 1, MAX_RINGS = 8;
// Isengard plants its own trees. Its ground and woods are known on this side.
const VALLEY_CELL = 32, VALLEY_N = 336, VALLEY_BOX = VALLEY_CELL * VALLEY_N / 2;
const KINDS = 6;

// Unit-height shapes for the smallest trees. Ring-built, counter-clockwise from
// outside, with a grey shade per vertex that the tint colours.
function shapeGeometry(rings, sides) {
  const position = [], normal = [], color = [], index = [];
  const [ty, , tshade] = rings[rings.length - 1];
  rings = rings.slice(0, -1);
  rings.forEach(([y, r, shade, slope = 0], j) => {
    for (let i = 0; i < sides; i++) {
      const a = (i + (j % 2) * 0.5) / sides * Math.PI * 2;
      const n = new THREE.Vector3(Math.cos(a), slope, Math.sin(a)).normalize();
      position.push(Math.cos(a) * r, y, Math.sin(a) * r);
      normal.push(n.x, n.y, n.z);
      color.push(shade, shade, shade);
    }
  });
  for (let j = 0; j + 1 < rings.length; j++) for (let i = 0; i < sides; i++) {
    const a = j * sides + i, b = j * sides + (i + 1) % sides, c = a + sides, d = b + sides;
    index.push(a, c, b, b, c, d);
  }
  // The last ring is one point: the tip.
  const tip = position.length / 3, top = (rings.length - 1) * sides;
  position.push(0, ty, 0);
  normal.push(0, 1, 0);
  color.push(tshade, tshade, tshade);
  for (let i = 0; i < sides; i++) index.push(top + i, tip, top + (i + 1) % sides);
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(position, 3));
  g.setAttribute('normal', new THREE.Float32BufferAttribute(normal, 3));
  g.setAttribute('color', new THREE.Float32BufferAttribute(color, 3));
  g.setIndex(index);
  return g;
}
/** Crown shapes fitted to a baked tree: its crown's base, width and height. */
function shapesOf(conifer, { base, radius }) {
  const r = radius, b = base;
  if (conifer) return [
    // Two tiers of spire on a short trunk, then one cone.
    shapeGeometry([[0, r * 0.08, 0.4, 0], [b * 0.9, r * 0.08, 0.45, 0], [b, r, 0.76, 0.4], [b + (1 - b) * 0.45, r * 0.55, 0.96, 0.5], [1, 0.01, 1.14, 1]], 6),
    shapeGeometry([[b * 0.6, r * 0.95, 0.8, 0.35], [1, 0, 1.12, 1]], 4),
  ];
  return [
    shapeGeometry([[0, r * 0.07, 0.4, 0], [b, r * 0.07, 0.45, 0], [b, r * 0.62, 0.74, -0.6], [b + (1 - b) * 0.38, r, 0.92, 0],
      [b + (1 - b) * 0.78, r * 0.78, 1.04, 0.6], [1, 0.02, 1.14, 1]], 6),
    shapeGeometry([[b * 0.7, r * 0.92, 0.82, 0.3], [1, 0, 1.1, 1]], 5),
  ];
}

/** The mean colour of a tree's sheet of views against the tone it was baked
 *  to, so the cheapest crowns take the colour the views show from afar. */
function sheetShade(sheet, tone) {
  const fallback = [0.85, 0.85, 0.85];
  const image = sheet?.texture?.image;
  if (!image || typeof document === 'undefined') return fallback;
  try {
    const canvas = document.createElement('canvas');
    canvas.width = canvas.height = 64;
    const ctx = canvas.getContext('2d', { willReadFrequently: true });
    ctx.imageSmoothingQuality = 'high';
    ctx.drawImage(image, 0, 0, 64, 64);
    const { data } = ctx.getImageData(0, 0, 64, 64);
    const linear = (v) => { v /= 255; return v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4; };
    const sum = [0, 0, 0];
    let weight = 0;
    for (let i = 0; i < data.length; i += 4) {
      const a = data[i + 3] / 255;
      if (a < 0.05) continue;
      for (let k = 0; k < 3; k++) sum[k] += linear(data[i + k]) * a;
      weight += a;
    }
    return weight > 0 ? sum.map((v, k) => v / weight / tone[k]) : fallback;
  } catch {
    return fallback;
  }
}

export function createMiddleEarthForestField({ renderer, parent, library, lighting, valleySurface, valleyWooded, riverIsenDist, reach = 48000 }) {
  // ---------------------------------------------------------- the ground's data
  const ringData = new Float32Array(MAX_STRIDE * MAX_STRIDE * MAX_RINGS * 4);
  const ringTex = new THREE.DataTexture(ringData, MAX_STRIDE, MAX_STRIDE * MAX_RINGS, THREE.RGBAFormat, THREE.FloatType);
  const valleyData = new Float32Array(VALLEY_N * VALLEY_N * 4);
  const valleyTex = new THREE.DataTexture(valleyData, VALLEY_N, VALLEY_N, THREE.RGBAFormat, THREE.FloatType);
  for (const tex of [ringTex, valleyTex]) {
    tex.minFilter = tex.magFilter = THREE.NearestFilter;
    tex.generateMipmaps = false;
    tex.needsUpdate = true;
  }
  const h = {
    ring: uniform(new THREE.Vector4(64, 24, 1, 0)), // half, step, rings
    shift: uniform(new THREE.Vector2()),            // camera cell corner minus the ground's centre
    origin: uniform(new THREE.Vector2()),           // camera cell corner, world metres
    valley: uniform(0),
    near: uniform(new THREE.Vector4()),
    slopes: uniformArray(new Array(MAX_RINGS).fill(1), 'float'),
  };

  /** Ground height, chance of a tree, and realm at a point relative to the
   *  camera's cell: the drawn triangle, as rootHeight in regionalTrees.mjs. */
  const ringOf = (d) => {
    const half = h.ring.x, step = h.ring.y;
    const q = max(abs(d.x), abs(d.y)).div(half.mul(step));
    return clamp(select(q.lessThan(1), float(0), floor(log2(q)).add(1)), 0, h.ring.z.sub(1));
  };
  // Every value read more than once is held in a variable, so each texel is
  // fetched once per call.
  const site = (p) => {
    const d = p.add(h.shift).toVar();
    const half = h.ring.x, step = h.ring.y;
    const span = max(abs(d.x), abs(d.y));
    const level = ringOf(d).toVar();
    const spacing = step.mul(exp2(level)).toVar();
    const g = d.div(spacing).add(half);
    const ij = clamp(floor(g), 0, half.mul(2).sub(1)).toVar();
    const f = g.sub(ij).toVar();
    const row = int(level).mul(MAX_STRIDE).toVar();
    const at = (dx, dz) => textureLoad(ringTex, ivec2(int(ij.x).add(dx), int(ij.y).add(dz).add(row))).toVar();
    const A = at(0, 0), B = at(1, 0), C = at(0, 1), D = at(1, 1);
    const lower = f.x.add(f.y).lessThanEqual(1).toVar();
    const K = select(lower, A, D).toVar();
    const wb = select(lower, f.x, f.y.oneMinus()), wc = select(lower, f.y, f.x.oneMinus());
    const v = K.add(B.sub(K).mul(wb)).add(C.sub(K).mul(wc)).toVar();
    const sx = B.x.sub(K.x), sz = C.x.sub(K.x);
    const steep = sx.mul(sx).add(sz.mul(sz)).greaterThan(spacing.mul(spacing).mul(0.64));
    const wet = B.w.add(C.w).add(K.w).greaterThan(0);
    const within = span.lessThan(half.mul(step).mul(exp2(h.ring.z.sub(1))));
    const realm = select(f.x.lessThan(0.5), select(f.y.lessThan(0.5), A.z, C.z), select(f.y.lessThan(0.5), B.z, D.z));
    let height = v.x;
    let cover = select(within.and(steep.not()).and(wet.not()), v.y, float(0));
    // Near Isengard the valley's own ground and trees win. Until its mask is
    // ready the field leaves the valley alone.
    const w = p.add(h.origin).toVar();
    const inBox = max(abs(w.x), abs(w.y)).lessThan(VALLEY_BOX - VALLEY_CELL).toVar();
    const gv = clamp(w.add(VALLEY_BOX).div(VALLEY_CELL).sub(0.5), 0, VALLEY_N - 2).toVar();
    const vij = floor(gv).toVar(), vf = gv.sub(vij).toVar();
    const vat = (dx, dz) => textureLoad(valleyTex, ivec2(int(vij.x).add(dx), int(vij.y).add(dz)));
    const valley = mix(mix(vat(0, 0), vat(1, 0), vf.x), mix(vat(0, 1), vat(1, 1), vf.x), vf.y).toVar();
    const nearer = vec3(p.x, 0, p.y).distance(h.near.xyz).lessThan(17000);
    const circle = w.dot(w).lessThan(VALLEY_M * VALLEY_M).and(nearer);
    const ready = h.valley.greaterThan(0);
    height = select(inBox.and(ready), max(height, valley.x), height).toVar();
    cover = select(inBox, select(circle.or(ready.not()), float(0), cover.mul(valley.y)), cover).toVar();
    return { height, cover, realm: realm.toVar() };
  };
  /** The steepest the ground climbs on any ring a block's square reaches. */
  const slope = (c, halfM) => {
    const d = c.add(h.shift);
    const a = ringOf(d.sub(vec2(halfM).mul(d.sign()))), b = ringOf(d.add(vec2(halfM).mul(d.sign())));
    return max(h.slopes.element(int(a)), h.slopes.element(int(b)));
  };

  // ------------------------------------------------------- species and colour
  // The realm palettes as the single trees use them (atlasWoodlands.mjs): four
  // shades each, how many firs, and how many of the broadleaves are beech.
  const colour = new THREE.Color();
  const shades = [], realms = [];
  for (let k = 0; k < KINDS; k++) {
    for (let i = 0; i < 4; i++) {
      const { hex } = forestPalette(0, 0, (i + 0.5) / 4, 0, k);
      colour.setHex(hex);
      const [r, g, b] = muted([colour.r, colour.g, colour.b]);
      shades.push(new THREE.Vector4(r, g, b, 1));
    }
    const beech = k === FOREST_GOLD ? 0.82 : k === OLD ? 0.43 : k === MIRK ? 0.24 : 0.55;
    realms.push(new THREE.Vector4(forestPalette(0, 0, 0.5, 0, k).coniferBias, beech, 0, 0));
  }
  const shadesU = uniformArray(shades, 'vec4'), realmsU = uniformArray(realms, 'vec4');
  const kind = (t) => {
    const salt = (n) => hash(t.id.bitXor(uint(n)));
    const seed = salt(0x2545f491).toVar();
    const realm = uint(clamp(t.site.realm.add(0.5), 0, KINDS - 1)).toVar();
    // Firs take over up the slopes, each tree at its own height.
    const high = realm.notEqual(uint(FOREST_GOLD)).and(t.ground.greaterThan(seed.mul(450).add(300)));
    const own = select(high, uint(FIR), realm).toVar();
    const fir = salt(0x68e31da4).lessThan(realmsU.element(own).x).toVar();
    // Firs stay dark among oaks and beeches. In Mirkwood everything already is.
    const palette = select(fir.and(realm.notEqual(uint(MIRK))), uint(FIR), own);
    const shade = shadesU.element(palette.mul(uint(4)).add(uint(min(floor(seed.mul(4)), 3)))).xyz;
    const beech = salt(0xb5297a4d).lessThan(realmsU.element(own).y).toVar();
    const species = select(fir, uint(1), select(beech, uint(2), uint(0)));
    const ladder = species.mul(uint(2)).add(select(salt(0x1b56c4e9).lessThan(0.5), uint(0), uint(1)));
    const nominal = select(fir, float(FANGORN_SPECIES[1].height), select(beech, float(FANGORN_SPECIES[2].height), float(FANGORN_SPECIES[0].height)));
    const tall = nominal.mul(t.r[3].mul(0.68).add(0.79)).mul(mix(0.9, 1.1, t.age)).mul(mix(0.82, 1, t.growth)).toVar();
    const tint = shade.mul(seed.mul(0.36).add(0.82)).toVar();
    return { ladder: ladder.toVar(), tall, tint, carry: tint, seed };
  };

  // ------------------------------------------------------------- the ladders
  const env = { shade: lighting.cShad, haze: lighting.haze, clock: lighting.timeU };
  const plane = new THREE.PlaneGeometry(2, 2);
  const variants = FANGORN_SPECIES.flatMap((s) => library.kinds[s.name].map((v) => ({ ...v, conifer: s.conifer })));
  const shapes = variants.map((v) => {
    // Fit the cheap crowns to the far mesh's leaves.
    const box = new THREE.Box3().setFromBufferAttribute(v.meshes[2].leaf.attributes.position);
    const radius = Math.max(-box.min.x, box.max.x, -box.min.z, box.max.z) / v.height * 0.82;
    return shapesOf(v.conifer, { base: Math.max(0.05, box.min.y / v.height), radius });
  });
  const hazed = (mat) => { mat.fog = false; mat.emissiveNode = env.haze; return mat; };
  // Lit from above as the view cards are, with a little of the crown's form.
  const up = cameraViewMatrix.mul(vec4(0.08, 1, 0.12, 0)).xyz;
  const tones = variants.map((v) => sheetShade(v.sheet, v.conifer ? RECIPE_TONE.conifer : RECIPE_TONE.broadleaf));
  // Cloud shadow and air, worked out at the corners: a far tree is a few pixels.
  const shadeV = varying(env.shade.mul(1.12));
  const build = (ladder, level, t) => {
    // With the payload the tint comes back as what the search carried.
    t.tint ??= t.carry;
    t.seed ??= t.turn.mul(0.159);
    const v = variants[ladder], species = library.species[v.species];
    const recipe = v.conifer ? RECIPE_TONE.conifer : RECIPE_TONE.broadleaf;
    if (level === 0) {
      const meshes = v.meshes[2];
      const mats = farMaterials(species.maps, env, species.fill, {
        tint: varying(t.tint.div(vec3(...species.tone))),
        position: t.place(positionGeometry, 1 / v.height),
        normal: t.rotate(normalGeometry),
      });
      return [{ geometry: meshes.bark, material: mats.bark }, { geometry: meshes.leaf, material: mats.leaf }];
    }
    if (level < 3) {
      const sheet = v.sheet, s = t.tall.div(sheet.height);
      const material = forestCardMaterial(sheet, level === 2, {
        shade: shadeV, haze: env.haze, clock: level === 1 ? env.clock : null,
        source: {
          center: vec3(t.at.x, t.ground.add(t.tall.mul(0.5)), t.at.y),
          frame: vec4(cos(t.turn), sin(t.turn), s.mul(sheet.radius), s.mul(sheet.radius)),
          tint: varying(vec4(t.tint.div(vec3(...recipe)), t.seed)),
          eye: t.eye,
        },
      });
      return [{ geometry: plane, material }];
    }
    // The cheapest crowns have their own plain material.
    // Matched by eye and by mean colour to the woods they replace: the cones a
    // little lighter, the crowns a little darker.
    const gain = level === 3 ? 0.94 : 1.12;
    const material = hazed(new THREE.MeshLambertNodeMaterial());
    material.positionNode = t.place(positionGeometry);
    material.normalNode = normalize(varying(cameraViewMatrix.mul(vec4(t.rotate(normalGeometry).mul(0.3), 0)).xyz.add(up)));
    material.colorNode = varying(t.tint.mul(vec3(...tones[ladder])).mul(attribute('color', 'vec3')).mul(gain)).mul(shadeV);
    return [{ geometry: shapes[ladder][level - 3], material }];
  };

  const field = createForestField({
    renderer, spacing: SPACING, tree: TREE, tallest: TALLEST, ladders: variants.length, room: ROOM, reach,
    // The ground under a clearing is painted as canopy, so keep the field's own
    // clearings rare and let the forest cover make the glades.
    levelPx: LEVEL_PX, open: [0.04, 0.2], site, kind, build, near: h.near, slope,
    // Drawing reads each visible tree as the search filed it (`?forestPayload=0`
    // works every tree out again at each vertex instead, for comparison).
    payload: typeof location === 'undefined' || new URLSearchParams(location.search).get('forestPayload') !== '0',
  });
  field.root.name = 'MiddleEarth_ForestField';
  parent.add(field.root);

  // ----------------------------------------------------------- the valley mask
  // The higher of the valley's ground and the continent's, and whether a
  // valley tree or the Isen is already there. Built a few rows a frame.
  let valleyRow = 0, valleyMs = 0, valleySlope = 0, valleySteepest = 0;
  const sample = {};
  function buildValley(budgetMs) {
    const t0 = performance.now();
    while (valleyRow < VALLEY_N && performance.now() - t0 < budgetMs) {
      const j = valleyRow++;
      for (let i = 0; i < VALLEY_N; i++) {
        const x = -VALLEY_BOX + (i + 0.5) * VALLEY_CELL, z = -VALLEY_BOX + (j + 0.5) * VALLEY_CELL, k = (j * VALLEY_N + i) * 4;
        const own = valleySurface ? valleySurface(x, z) : -Infinity;
        const y = Math.max(sampleMiddleEarth(x, z, sample).y, Number.isFinite(own) ? own : -Infinity);
        valleyData[k] = y;
        const river = riverIsenDist ? riverIsenDist(x, z) < 52 + 9 + VALLEY_CELL * 0.5 : false;
        valleyData[k + 1] = river || valleyWooded?.(x, z, 14) ? 0 : 1;
        if (i) valleySteepest = Math.max(valleySteepest, Math.abs(y - valleyData[k - 4]));
        if (j) valleySteepest = Math.max(valleySteepest, Math.abs(y - valleyData[k - VALLEY_N * 4]));
      }
    }
    valleyMs += performance.now() - t0;
    if (valleyRow < VALLEY_N) return false;
    valleySlope = valleySteepest * Math.SQRT2 / VALLEY_CELL;
    valleyTex.needsUpdate = true;
    h.valley.value = 1;
    return true;
  }

  // ---------------------------------------------------------- each new ground
  let ground = null, ringSlopes = null;
  // The valley's ground is drawn over the rings that reach it.
  function valleyOnRings() {
    if (!ground || !ringSlopes || !h.valley.value) return;
    for (let L = 0; L < MAX_RINGS; L++) {
      const reachM = ground.half * ground.step * 2 ** L;
      h.slopes.array[L] = Math.max(ringSlopes[L], Math.max(Math.abs(ground.cx), Math.abs(ground.cz)) - reachM < VALLEY_BOX ? valleySlope : 0);
    }
  }
  function applyTerrain(data) {
    const { positions, biomes, field: cover, step, rings, request } = data;
    const half = data.half ?? request.half;
    if (!cover || !positions || half > MAX_HALF || rings > MAX_RINGS) { ground = null; return; }
    const stride = 2 * half + 1;
    const slopes = h.slopes.array;
    for (let L = 0; L < rings; L++) {
      const dx = step * 2 ** L, mid = L ? half >> 1 : 0;
      let steepest = 0;
      for (let j = 0; j < stride; j++) for (let i = 0; i < stride; i++) {
        const a = (L * stride + j) * stride + i, t = ((L * MAX_STRIDE + j) * MAX_STRIDE + i) * 4;
        ringData[t] = positions[a * 3 + 1];
        ringData[t + 1] = cover[a * 2];
        ringData[t + 2] = cover[a * 2 + 1];
        ringData[t + 3] = biomes ? biomes[a * 4 + 3] : 0;
        // Only cells the ground draws: a coarser ring's middle is never filled in.
        const row = j - half, col = i - half;
        if (i === stride - 1 || j === stride - 1 || (L && row >= -mid && row < mid && col >= -mid && col < mid)) continue;
        const ya = positions[a * 3 + 1], yb = positions[(a + 1) * 3 + 1], yc = positions[(a + stride) * 3 + 1], yd = positions[(a + stride + 1) * 3 + 1];
        steepest = Math.max(steepest, (yb - ya) ** 2 + (yc - ya) ** 2, (yb - yd) ** 2 + (yc - yd) ** 2);
      }
      slopes[L] = Math.sqrt(steepest) / dx;
    }
    for (let L = rings; L < MAX_RINGS; L++) slopes[L] = slopes[rings - 1];
    ringSlopes = slopes.slice();
    ringTex.needsUpdate = true;
    h.ring.value.set(half, step, rings, 0);
    ground = { cx: request.cx, cz: request.cz, extent: half * step * 2 ** (rings - 1), half, step };
    valleyOnRings();
    field.setNear(request.cx, request.cz, request.alt, FIELD_NEAR_M);
  }

  let enabled = true, reachNow = reach;
  function update(camera, viewportHeight) {
    if (!h.valley.value && buildValley(3)) valleyOnRings();
    const origin = field.aim(camera, viewportHeight, !!ground && enabled);
    if (!origin) return;
    h.origin.value.set(origin.ox, origin.oz);
    h.shift.value.set(origin.ox - ground.cx, origin.oz - ground.cz);
    // Stay inside the ground that is drawn.
    const off = Math.max(Math.abs(camera.position.x - ground.cx), Math.abs(camera.position.z - ground.cz));
    const below = sampleMiddleEarth(camera.position.x, camera.position.z, sample).y;
    if (enabled) field.run({ far: Math.max(0, Math.min(reachNow, ground.extent - off - 2 * SPACING * 16)), below });
  }

  return {
    field, applyTerrain, update,
    /** Turn the whole field off and on, to compare frame times. */
    enable(on) { enabled = on; },
    /** How small a tree gets before trees merge, and how far the field reaches. */
    tune({ minPx = field.uniforms.minPx.value, reachM = reachNow } = {}) {
      field.uniforms.minPx.value = minPx;
      reachNow = Math.min(reach, reachM);
    },
    stats: () => ({ ...field.stats(), valleyMs }),
    dispose() {
      field.dispose();
      ringTex.dispose();
      valleyTex.dispose();
      plane.dispose();
      for (const pair of shapes) for (const g of pair) g.dispose();
    },
  };
}

export { LEVELS };
