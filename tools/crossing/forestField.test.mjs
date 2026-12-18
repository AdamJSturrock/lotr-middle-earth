import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { THREE } from '../../public/vendor/crossing-cf7c979f.mjs';
import { MeshoptDecoder } from '../../public/vendor/crossing-loaders-d410a21c.mjs';
import { grownTreeFiles } from '../../public/crossing/grownTreeFiles.mjs';
import { inflate, unpackPart } from '../../public/crossing/grownTrees.mjs';
import { buildMiddleEarthTerrain, sampleMiddleEarth, WORLD_KM_TO_M } from '../../public/crossing/middleEarthTerrain.mjs';
import { roadDistance } from '../../public/crossing/atlasRoads.mjs';
import { FIELD_NEAR_M, forestFieldCover, regionalTreeSites, TREE_STRIDE } from '../../public/crossing/regionalTrees.mjs';
import { createMiddleEarthForestField, forestMode } from '../../public/crossing/middleEarthForestField.mjs';
import { LEVELS } from '../../public/crossing/forestField.mjs';

const fangorn = { cx: 14976, cz: -17280, alt: 500, half: 64, renderDistM: 60000 };
const mesh = buildMiddleEarthTerrain(fangorn);

test('with the field on, the worker keeps the near single trees as they are and plants nothing else', () => {
  const key = (r, i) => Array.from(r.slice(i, i + TREE_STRIDE)).join();
  const cards = regionalTreeSites({ ...fangorn, field: 0 }, mesh), field = regionalTreeSites({ ...fangorn, field: 2 }, mesh);
  const near = new Set();
  for (let i = 0; i < cards.length; i += TREE_STRIDE) {
    const far = Math.hypot(cards[i] - fangorn.cx, cards[i + 2] - fangorn.cz, fangorn.alt);
    if (cards[i + 3] < 6 && far < FIELD_NEAR_M * .86) near.add(key(cards, i));
  }
  const kept = new Set();
  for (let i = 0; i < field.length; i += TREE_STRIDE) {
    assert.ok(field[i + 3] < 6, 'no grove cards');
    assert.ok(Math.hypot(field[i] - fangorn.cx, field[i + 2] - fangorn.cz, fangorn.alt) <= FIELD_NEAR_M);
    kept.add(key(field, i));
  }
  assert.ok(near.size > 3000);
  for (const k of near) assert.ok(kept.has(k));
  // From high up there are no single trees at all.
  assert.equal(regionalTreeSites({ ...fangorn, alt: 1500, field: 2 }, mesh).length, 0);
});

test('the field\'s cover follows the forest and leaves water, roads, ash and snow bare', () => {
  const cover = forestFieldCover(mesh);
  const stride = 2 * mesh.half + 1, count = mesh.rings * stride * stride;
  assert.equal(cover.length, count * 2);
  let wooded = 0;
  for (let a = 0; a < count; a++) {
    const c = cover[a * 2];
    assert.ok(c >= 0 && c <= 1);
    if (!c) continue;
    wooded++;
    assert.ok(c <= mesh.canopy[a * 4 + 3] + 1e-6);
    assert.equal(mesh.biomes[a * 4 + 3], 0);
    assert.ok(mesh.biomes[a * 4 + 2] <= .6 && mesh.biomes[a * 4 + 1] <= .4);
    assert.ok(roadDistance(mesh.positions[a * 3] / WORLD_KM_TO_M, mesh.positions[a * 3 + 2] / WORLD_KM_TO_M) >= .02);
    assert.ok(Number.isInteger(cover[a * 2 + 1]) && cover[a * 2 + 1] >= 0 && cover[a * 2 + 1] < 6);
  }
  assert.ok(wooded > count * .2, `${wooded} of ${count}`);
});

async function library() {
  await MeshoptDecoder.ready;
  const dir = new URL('../../public/crossing/forest-trees/', import.meta.url);
  const blank = () => { const t = new THREE.Texture(); t.image = { width: 1024, height: 1024 }; return t; };
  const maps = set => Object.fromEntries(Object.entries(set).map(([part, files]) => [part, Object.fromEntries(Object.keys(files).map(k => [k, blank()]))]));
  const kinds = {};
  for (const [kind, variants] of Object.entries(grownTreeFiles.kinds)) kinds[kind] = await Promise.all(variants.map(async v => {
    const buffer = await inflate(new Response(readFileSync(new URL(v.file, dir))));
    return { ...v, sheet: { ...v.views, texture: blank(), ready: true },
      meshes: v.levels.map(l => Object.fromEntries(Object.entries(l).map(([name, part]) => [name, unpackPart(buffer, part, v.height)]))) };
  }));
  return { kinds, species: Object.fromEntries(Object.entries(grownTreeFiles.species).map(([id, s]) => [id, { ...s, maps: maps(s.maps) }])) };
}

test('the field draws five levels for each baked tree and reads the ground the worker built', async () => {
  assert.equal(forestMode(), 'cards', 'no page, no field');
  const { float, vec3, uniform } = THREE.TSL;
  const parent = new THREE.Group();
  const made = createMiddleEarthForestField({
    renderer: {}, parent, library: await library(), lighting: { cShad: float(1), haze: vec3(0), timeU: uniform(0) },
  });
  const { root } = made.field;
  assert.equal(root.parent, parent);
  // Six baked trees; the far mesh has bark and leaves, every other level one part.
  assert.equal(root.children.length, 6 * (LEVELS + 1));
  for (const m of root.children) {
    assert.ok(m.geometry.indirect && m.geometry.index.count > 0 && !m.frustumCulled);
    assert.ok(m.material.positionNode, m.name);
  }
  const request = { ...fangorn, field: 2 };
  made.applyTerrain({ ...mesh, field: forestFieldCover(mesh), request });
  const camera = new THREE.PerspectiveCamera(48, 16 / 9, 1, 1e6);
  const y = sampleMiddleEarth(fangorn.cx, fangorn.cz).y + 500;
  camera.position.set(fangorn.cx + 30, y, fangorn.cz - 40);
  camera.lookAt(fangorn.cx + 3000, y - 600, fangorn.cz);
  const u = made.field.uniforms;
  const origin = made.field.aim(camera, 900);
  // Positions are whole cells from the camera's cell, so they stay small.
  assert.ok(Math.abs(u.eye.value.x) < 16 && Math.abs(u.eye.value.z) < 16);
  assert.equal(origin.ox % 16, 0);
  assert.ok(Math.abs(u.near.value.x + origin.ox - fangorn.cx) < 1e-6 && u.near.value.w === FIELD_NEAR_M);
  assert.ok(Math.abs(u.focal.value - 450 / Math.tan(24 * Math.PI / 180)) < 1e-6);
});

test('merged trees are always drawn by the level that widens them', () => {
  const src = readFileSync(new URL('../../public/crossing/middleEarthForestField.mjs', import.meta.url), 'utf8');
  const num = (name) => Number(src.match(new RegExp(`const ${name} = ([0-9.]+)`))[1]);
  const levelPx = JSON.parse(src.match(/const LEVEL_PX = (\[[^\]]+\])/)[1]);
  // A block merges once a typical tree is under MIN_PX; the tallest is then this big.
  assert.ok(num('MIN_PX') * num('TALLEST') / num('TREE') < levelPx[3] * 0.9);
});
