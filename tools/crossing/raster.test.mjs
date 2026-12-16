import assert from 'node:assert/strict';
import test from 'node:test';
import { rasterMode, staticMaterial, initRaster } from '../../public/crossing/raster.mjs';
import { THREE } from '../../public/vendor/crossing-cf7c979f.mjs';

test('existing drawing and debugging stay untouched unless a raster mode is requested', async () => {
  for (const mode of ['hybrid', 'atomic64', 'hardware']) assert.equal(rasterMode('?raster=' + mode),mode);
  let calls = 0;
  const renderer = { init() { calls++; } };
  await initRaster(renderer, {}, '');
  await initRaster(renderer, {}, '?raster=invalid');
  await initRaster(renderer, { debug: true }, '?raster=hybrid');
  assert.equal(calls, 3);
  assert.equal(renderer.drawingPipeline, undefined);
});

test('only opaque static standard surfaces enter the optional meshlet path', () => {
  assert.equal(staticMaterial(new THREE.MeshStandardMaterial()), true);
  for (const p of [{transparent:true}, {side:THREE.DoubleSide}, {flatShading:true}, {alphaTest:.4}]) {
    assert.equal(staticMaterial(new THREE.MeshStandardMaterial(p)), false);
  }
  assert.equal(staticMaterial(new THREE.MeshStandardNodeMaterial()), false);
});

test('both raster paths extend the Crossing renderer and preserve its scene', async () => {
  for (const mode of ['hybrid','hardware']) {
    const renderer = {backend:{isWebGPUBackend:true},init() {}};
    await initRaster(renderer, {}, '?raster=' + mode);
    assert.ok(renderer.drawingPipeline instanceof THREE.StandardDrawingPipeline);
    assert.equal(globalThis.__crossingRaster().active, mode);
  }
});
