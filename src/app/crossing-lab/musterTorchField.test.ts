import { test } from 'node:test';
import assert from 'node:assert/strict';
import { THREE } from '../../../public/vendor/crossing-cf7c979f.mjs';
import { createTorchRanks } from '../../../public/crossing/torchRanks.mjs';
import { createMusterTorchField } from '../../../public/crossing/musterTorchField.mjs';

test('distant torchlight is local, accumulates and only uploads for new active assignments', () => {
  const { map, update, intensity } = createMusterTorchField();
  const { data, width, height } = map.image;
  assert.equal(data.length, width * height);
  const sample = (x: number, z: number) => data[
    Math.floor((z / 1152 + 0.5) * height) * width + Math.floor((x / 1152 + 0.5) * width)
  ];
  const original = [{ x: 450, z: -420 }];
  const expanded = [...original, { x: 454, z: -420 }, { x: -350, z: 200 }];
  const empty = map.version;

  update(original, 0);
  assert.equal(map.version, empty);
  assert.equal(sample(450, -420), 0);
  update(original, 1);
  assert.equal(map.version, empty + 1);
  const neighbour = sample(452, -420);
  assert.ok(sample(450, -420) > neighbour && neighbour > 0);
  assert.equal(sample(450, 420), 0);
  assert.equal(sample(457, -420), 0);

  update(original, 0.25);
  assert.equal(intensity.value, 0.25);
  assert.equal(map.version, empty + 1);
  update(expanded, 0);
  assert.equal(intensity.value, 0);
  assert.equal(map.version, empty + 1);
  update(expanded, 1);
  assert.equal(map.version, empty + 2);
  assert.ok(sample(452, -420) > neighbour);
  assert.ok(sample(-350, 200) > 0);

  update(original, 1);
  assert.equal(sample(452, -420), neighbour);
  assert.equal(sample(-350, 200), 0);
  update([], 1);
  assert.equal(sample(450, -420), 0);
  map.dispose();
});

test('percentage mode bins only active ranks and reuses a fixed grid without baking CPU bearers', () => {
  const field = createMusterTorchField();
  const { uniform, vec2 } = THREE.TSL;
  const limit = uniform(-1, 'int');
  const travel = uniform(5);
  field.setup({ idNode: (i: unknown) => i, place: () => vec2(0, travel), travel, clock: uniform(0), limit });
  const passes: { count: number }[][] = [];
  const renderer = { compute: (batch: { count: number }[]) => passes.push(batch) };
  const classic = [{ x: 0, z: 0 }];
  field.update(classic, 1);
  const original = field.map.version;
  const forbidden = { [Symbol.iterator]() { throw new Error('Traversed the CPU array'); } };
  for (const [count, strength] of [[0, 1], [1_000_000, 0], [20, 0.002]]) {
    limit.value = count;
    field.update(forbidden, strength);
    field.compute(renderer);
  }
  assert.equal(passes.length, 0, 'no work for dark scenes or zero torches');
  for (const count of [1, 1_000_000, 59]) {
    limit.value = count;
    field.update(forbidden, 1);
    field.compute(renderer);
    assert.deepEqual(passes[0].map(p => p.count), [count, 768 ** 2, 768 ** 2]);
    assert.equal(passes[passes.length - 1], passes[0]);
  }
  assert.equal(field.map.version, original);
  limit.value = -1;
  field.update(classic, 1);
  field.compute(renderer);
  assert.equal(passes.length, 3, 'classic mode stops GPU binning');
  assert.equal(field.map.version, original, 'classic bake still valid');
  field.update([], 1);
  assert.equal(field.map.version, original + 1);
  field.dispose();
});

test('vendor WGSL bins four neighbors per rank, clears after blurring and samples without vertex storage', () => {
  const canvas = { width: 640, height: 360, style: {}, addEventListener() {}, removeEventListener() {}, getContext() { return null; } };
  const renderer = new THREE.WebGPURenderer({ canvas });
  renderer._bindings = undefined;
  renderer.hasFeature = () => false;
  const { uniform, vec2, vec3 } = THREE.TSL;
  const ranks = createTorchRanks(200);
  const travel = uniform(4.75);
  const field = createMusterTorchField();
  field.setup({
    idNode: ranks.idNode, place: (id: unknown) => vec2(id, travel),
    travel, clock: uniform(1.5), limit: uniform(200, 'int'),
  });
  field.update([], 1);
  const shaders: string[] = [];
  field.compute({ compute: (passes: unknown[]) => {
    for (const pass of passes) {
      const builder = new THREE.WGSLNodeBuilder(pass, renderer);
      builder.compute = pass;
      builder.build();
      shaders.push(builder.computeShader);
    }
  } });
  const [inject, horizontal, vertical] = shaders;
  assert.match(inject, /texture_2d<u32>/);
  assert.equal(inject.match(/atomicAdd\(/g)?.length, 4);
  assert.match(horizontal, /array< u32 >/);
  assert.match(vertical, /textureStore\(/);
  assert.match(vertical, /atomicStore\(/);
  for (const shader of shaders) assert.ok((shader.match(/var<storage,/g)?.length ?? 0) <= 2);

  const material = new THREE.MeshBasicNodeMaterial();
  material.positionNode = vec3(field.at(vec2(1, 0)), 0, 0);
  const mesh = new THREE.Mesh(new THREE.PlaneGeometry(), material);
  const builder = new THREE.WGSLNodeBuilder(mesh, renderer);
  builder.camera = new THREE.PerspectiveCamera();
  builder.scene = new THREE.Scene();
  builder.build();
  assert.doesNotMatch(builder.vertexShader, /var<storage,/);
  assert.equal(builder.vertexShader.match(/textureSampleLevel\(/g)?.length, 2, 'classic and GPU paths');
  material.dispose();
  mesh.geometry.dispose();
  field.dispose();
  ranks.dispose();
});
