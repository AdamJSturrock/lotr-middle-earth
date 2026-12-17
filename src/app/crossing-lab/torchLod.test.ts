import { test } from 'node:test';
import assert from 'node:assert/strict';
import { THREE } from '../../../public/vendor/crossing-cf7c979f.mjs';
import { createMuster } from '../../../public/crossing/muster.mjs';
import { createTorchLod } from '../../../public/crossing/torchLod.mjs';

test('ranked flames split into two grids and resolve to a compact indirect draw', () => {
  const canvas = { width: 640, height: 360, style: {}, addEventListener() {}, removeEventListener() {}, getContext() { return null; } };
  const renderer = new THREE.WebGPURenderer({ canvas });
  renderer._bindings = undefined;
  renderer.hasFeature = () => false;
  const plan = createMuster(50000);
  const lod = createTorchLod(plan.view.basinPlace, plan.view.travel, plan.time);
  const camera = new THREE.PerspectiveCamera();
  const shaders: string[] = [];
  const lengths: number[][] = [];
  renderer.compute = (passes: {count: number}[]) => {
    lengths.push(passes.map(p => p.count));
    if (shaders.length) return;
    for (const pass of passes) {
      const builder = new THREE.WGSLNodeBuilder(pass, renderer);
      builder.compute = pass;
      builder.build();
      shaders.push(builder.computeShader);
    }
  };
  camera.position.set(8, 120, 900);
  const ids = Float32Array.from({ length: 50000 }, (_, i) => 49999 - i);
  for (const limit of [-1, 0, 50_000, 50]) {
    lod.set(limit < 0 ? null : { count: limit, ids });
    lod.compute(renderer, camera, 13);
  }
  assert.deepEqual(lengths, [[1, 50000, 103680, 1], [1, 50, 103680, 1]]);
  assert.equal(lod.eye.value.z, 887);
  assert.deepEqual(Array.from(lod.args.array), [3, 0, 0, 0]);
  const [clear, split, resolve, finish] = shaders;
  assert.match(clear, /atomicStore/);
  assert.equal(split.match(/atomicAdd\(/g)?.length, 7);
  assert.match(split, /smoothstep/);
  assert.match(resolve, /atomicAdd/);
  assert.equal(resolve.match(/atomicStore\(/g)?.length, 3);
  assert.match(finish, /atomicLoad/);
  lod.dispose();
  plan.view.torchOrder.map.dispose();
  plan.view.torchField.map.dispose();
  plan.view.formationTexture.dispose();
});
