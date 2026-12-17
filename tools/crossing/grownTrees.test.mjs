import test from 'node:test';
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { readFileSync, readdirSync } from 'node:fs';
import { THREE } from '../../public/vendor/crossing-cf7c979f.mjs';
import { MeshoptDecoder } from '../../public/vendor/crossing-loaders-d410a21c.mjs';
import { FANGORN_SPECIES } from '../../public/crossing/forestSpecies.mjs';
import { grownTreeFiles } from '../../public/crossing/grownTreeFiles.mjs';
import { buildGrownForest, inflate, unpackPart } from '../../public/crossing/grownTrees.mjs';

const dir = new URL('../../public/crossing/forest-trees/', import.meta.url);
const named = [grownTreeFiles.beard, ...Object.values(grownTreeFiles.species).flatMap(s => Object.values(s.maps).flatMap(m => Object.values(m))),
  ...Object.values(grownTreeFiles.kinds).flat().flatMap(v => [v.file, v.views.file]), ...Object.values(grownTreeFiles.clumps).map(c => c.file)];

async function library() {
  await MeshoptDecoder.ready;
  const blank = () => { const t = new THREE.Texture(); t.image = { width: 1024, height: 1024 }; return t; };
  const maps = set => Object.fromEntries(Object.entries(set).map(([part, files]) => [part, Object.fromEntries(Object.keys(files).map(k => [k, blank()]))]));
  const kinds = {};
  for (const [kind, variants] of Object.entries(grownTreeFiles.kinds)) kinds[kind] = await Promise.all(variants.map(async v => {
    const buffer = await inflate(new Response(readFileSync(new URL(v.file, dir))));
    return { ...v, sheet: { ...v.views, texture: blank(), ready: true },
      meshes: v.levels.map(l => Object.fromEntries(Object.entries(l).map(([name, part]) => [name, unpackPart(buffer, part, v.height)]))) };
  }));
  return { kinds, beard: blank(), species: Object.fromEntries(Object.entries(grownTreeFiles.species).map(([id, s]) => [id, { ...s, maps: maps(s.maps) }])) };
}
const grown = await library();

test('every tree file is listed, hashed and within the download budget', () => {
  assert.deepEqual(readdirSync(dir).sort(), [...new Set(named)].sort());
  let total = 0;
  for (const file of named) {
    const data = readFileSync(new URL(file, dir));
    total += data.length;
    assert.ok(file.includes('-' + createHash('sha256').update(data).digest('hex').slice(0, 10) + '.'), file);
  }
  assert.ok(total < 8.5 * 1048576, (total / 1048576).toFixed(1) + ' MB');
});

test('models unpack to sound geometry that shrinks with distance', () => {
  for (const { name } of FANGORN_SPECIES) {
    assert.equal(grown.kinds[name].length, 2);
    for (const { meshes, height, levels } of grown.kinds[name]) {
      const size = meshes.map(m => Object.values(m).reduce((s, g) => s + g.index.count / 3, 0));
      assert.ok(size[0] > 2 * size[1] && size[1] > 2 * size[2] && size[2] < 4000, size.join());
      for (const [i, mesh] of meshes.entries()) for (const [part, geo] of Object.entries(mesh)) {
        const { position, normal, uv, aLeafMeta } = geo.attributes;
        assert.equal(position.count, levels[i][part].vertices);
        assert.ok(geo.index.array.every(v => v < position.count));
        for (const a of [position, uv, aLeafMeta]) assert.ok(a.array.every(Number.isFinite));
        for (let v = 0; v < normal.count; v += 97) assert.ok(Math.abs(Math.hypot(normal.getX(v), normal.getY(v), normal.getZ(v)) - 1) < 1e-4);
      }
      const { position } = meshes[0].leaf.attributes;
      let top = 0;
      for (let v = 0; v < position.count; v++) top = Math.max(top, position.getY(v));
      assert.ok(Math.abs(top - height) < 1, `${name} ${top} of ${height}`);
    }
  }
});

test('each visible tree is drawn once, at its planted height, and idle frames upload nothing', () => {
  const { uniform } = THREE.TSL, spot = new THREE.Vector3(), step = 24;
  const species = FANGORN_SPECIES.map((item, kind) => {
    const matrices = Array.from({ length: 80 }, (_, i) => new THREE.Matrix4().makeScale(1.2, 1.2, 1.2).setPosition((i % 10 - 5) * step + kind * 8, 0, -(i / 10 | 0) * step * 3));
    return { ...item, matrices, tintData: new Float32Array(320).fill(1), windData: new Float32Array(320) };
  });
  const forest = buildGrownForest(grown, species, { timeU: uniform(0), gustStrengthU: uniform(1), sunU: uniform(new THREE.Vector3(0, 1, 0)) });
  const camera = new THREE.PerspectiveCamera(60, 16 / 9, .1, 5000);
  camera.coordinateSystem = THREE.WebGPUCoordinateSystem;
  camera.updateProjectionMatrix();
  camera.position.set(0, 8, 60);
  camera.updateMatrixWorld();
  forest.update(camera, 1080);
  const drawn = forest.counts.reduce((a, b) => a + b), roots = new Set();
  assert.ok(drawn > 60 && forest.counts.filter(Boolean).length >= 3, forest.counts.join());
  const trunks = forest.root.children.filter(m => m.name.endsWith('bark'));
  for (const mesh of trunks) for (let i = 0; i < mesh.count; i++) {
    const m = new THREE.Matrix4();
    mesh.getMatrixAt(i, m);
    roots.add(spot.setFromMatrixPosition(m).toArray().join());
    const variant = grown.kinds[mesh.name.replace(/\dL\dbark$/, '')][+mesh.name.match(/(\d)L\d/)[1]];
    const planted = FANGORN_SPECIES.find(s => mesh.name.startsWith(s.name)).height * 1.2;
    assert.ok(Math.abs(spot.setFromMatrixColumn(m, 1).length() * variant.height - planted) < 1e-3);
  }
  assert.equal(roots.size, forest.counts.slice(0, 3).reduce((a, b) => a + b));
  const versions = trunks.map(m => m.instanceMatrix.version);
  forest.update(camera, 1080);
  assert.deepEqual(trunks.map(m => m.instanceMatrix.version), versions);
  camera.rotation.y = Math.PI;
  camera.updateMatrixWorld();
  forest.update(camera, 1080);
  assert.deepEqual(forest.counts, [0, 0, 0, 0, 0]);
});
