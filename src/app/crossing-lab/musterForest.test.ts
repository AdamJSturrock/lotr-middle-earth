import { test } from 'node:test';
import assert from 'node:assert/strict';
import { type InstancedMesh, PerspectiveCamera, WebGPUCoordinateSystem } from 'three';
import { buildFangornForestAndStumps } from '../../../public/crossing/isengardLandscape.mjs';

test('Fangorn uses one visible rung per tree, reuses stationary buffers and culls the reverse view', () => {
  const forest = buildFangornForestAndStumps();
  const { updateLod, stats } = forest.userData;
  const meshes = forest.getObjectByName('FangornProcTrees').children as InstancedMesh[];
  const camera = new PerspectiveCamera(38, 16 / 9, 0.1, 6000);
  camera.coordinateSystem = WebGPUCoordinateSystem;
  camera.updateProjectionMatrix();
  camera.position.set(760, 74, 960);
  camera.lookAt(120, 26, 180);
  camera.updateMatrixWorld();
  updateLod(camera, 1080);
  const counts: number[] = stats.drawnByRung.slice();
  assert.equal(counts.length, 3);
  assert.ok(counts.every((n) => n > 0));
  const positions = new Set<string>();
  for (const mesh of meshes) {
    assert.equal(mesh.visible, mesh.count > 0);
    const { position, aTreeTint, aTreeWind } = mesh.geometry.attributes;
    assert.ok(mesh.geometry.index!.array.every((i) => i < position.count));
    assert.ok(position.array.every(Number.isFinite));
    assert.ok(mesh.count <= mesh.instanceMatrix.count && mesh.count <= aTreeTint.count);
    if (aTreeWind) assert.ok(mesh.count <= aTreeWind.count);
    if (mesh.name.endsWith('Leaves')) continue;
    for (let i = 0; i < mesh.count; i++) {
      const offset = i * 16 + 12;
      const point = mesh.instanceMatrix.array.slice(offset, offset + 3).join(',');
      assert.ok(!positions.has(point), 'Tree drawn on multiple rungs');
      positions.add(point);
    }
  }
  assert.equal(positions.size, counts.reduce((sum, n) => sum + n, 0));
  assert.ok(positions.size < stats.livingTrees);
  const versions = meshes.map((mesh) => mesh.instanceMatrix.version);
  updateLod(camera, 1080);
  assert.deepEqual(meshes.map((mesh) => mesh.instanceMatrix.version), versions);

  updateLod(camera, 360);
  assert.ok(stats.drawnByRung[2] > counts[2]);
  assert.ok(stats.drawnByRung[0] < counts[0]);
  camera.position.set(4000, 20, 0);
  camera.lookAt(5000, 0, 0);
  camera.updateMatrixWorld();
  updateLod(camera, 1080);
  assert.ok(meshes.every((mesh) => !mesh.visible && mesh.count === 0));
  assert.deepEqual(stats.drawnByRung, [0, 0, 0]);
});
