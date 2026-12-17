import { test } from 'node:test';
import assert from 'node:assert/strict';
import { type InstancedMesh, Matrix4, PerspectiveCamera, Vector3 } from 'three';
import {
  buildFangornForestAndStumps, damFrame, HEADWATER_M, isenFromPlungePool, upstreamProfile,
} from '../../../public/crossing/isengardLandscape.mjs';
import { FANGORN_REACH_M } from '../../../public/crossing/forestSpecies.mjs';
import { pitWalls, valleySampler } from '../../../public/crossing/muster.mjs';
import { sampleMiddleEarth } from '../../../public/crossing/middleEarthTerrain.mjs';
import { southRoadX } from '../../../public/crossing/musterRoad.mjs';

test('the Fangorn canopy follows the eastern saddles into the atlas and leaves the Isen and south road clear', () => {
  const valley = valleySampler(pitWalls().geometry);
  const sample = {};
  const ground = (x: number, z: number) => Math.max(valley(x, z), sampleMiddleEarth(x, z, sample).y);
  const river: Vector3[] = isenFromPlungePool().getPoints(200);
  const riverDistance = (x: number, z: number) => {
    let nearest = Infinity;
    for (let i = 1; i < river.length; i++) {
      const a = river[i - 1], b = river[i];
      const dx = b.x - a.x, dz = b.z - a.z;
      const t = Math.min(1, Math.max(0, ((x - a.x) * dx + (z - a.z) * dz) / (dx * dx + dz * dz)));
      nearest = Math.min(nearest, (x - a.x - t * dx) ** 2 + (z - a.z - t * dz) ** 2);
    }
    return Math.sqrt(nearest);
  };
  const forest = buildFangornForestAndStumps({
    getTerrainHeight: ground, riverIsenDist: riverDistance, roadX: southRoadX,
  });
  // One overhead frustum contains the complete local distribution at every LOD.
  const camera = new PerspectiveCamera(90, 1, .1, 20000);
  camera.position.set(0, 5500, 0);
  camera.lookAt(0, 0, 0);
  camera.updateMatrixWorld();
  forest.userData.updateLod(camera, 1080);
  const point = new Vector3(), matrix = new Matrix4();
  function clear(x: number, z: number) {
    assert.ok(riverDistance(x, z) > 56, 'wood in the river');
    if (z > 565) assert.ok(Math.abs(x - southRoadX(z)) > 12, 'wood on the road');
    const { along, across } = damFrame(x, z);
    if (along < 0 && along >= -HEADWATER_M) {
      const { center, halfWidth } = upstreamProfile(-along);
      assert.ok(Math.abs(across - center) > halfWidth, 'wood in the reservoir');
    }
  }
  let count = 0, outer = 0, hardwood = 0, seam = 0;
  const radialBands = [0, 0, 0, 0];
  const trees = forest.getObjectByName('FangornProcTrees').children as InstancedMesh[];
  for (const mesh of trees) {
    if (mesh.name.endsWith('Leaves')) continue;
    for (let i = 0; i < mesh.count; i++) {
      mesh.getMatrixAt(i, matrix);
      const { x, y, z } = point.setFromMatrixPosition(matrix);
      const depth = ground(x, z) - y, r = Math.hypot(x, z);
      assert.ok(depth > .35 && depth < .75, 'trunk missed the rendered slope');
      assert.ok(r > 700 && r < FANGORN_REACH_M, 'root in the ring or the streamed forest');
      assert.ok(Math.hypot(x - 760, z - 960) >= 46, 'blocked the logging overlook');
      clear(x, z);
      count++;
      if (r >= 2200) {
        assert.ok(x > 0, 'grove on the western side of the valley');
        radialBands[Math.floor((r - 2200) * radialBands.length / (FANGORN_REACH_M - 2200))]++;
        if (r > FANGORN_REACH_M - 100) {
          const surface = sampleMiddleEarth(x, z, sample);
          assert.ok(!surface.isWater, 'trunk in an atlas watercourse');
          if (surface.forest > .1) seam++;
        }
        outer++;
        if (!mesh.name.includes('Spruce')) hardwood++;
      }
    }
  }
  assert.equal(count, forest.userData.stats.livingTrees);
  assert.ok(radialBands.every((n) => n > 100), 'gap before the streamed forest');
  assert.ok(seam > 50, 'the last groves should meet the atlas canopy');
  assert.ok(hardwood > outer * .6, 'the eastern old growth should be predominantly deciduous');

  const logging = forest.getObjectByName('FangornExploreLoggingFront').children as InstancedMesh[];
  for (const mesh of logging) {
    for (let i = 0; i < mesh.count; i++) {
      mesh.getMatrixAt(i, matrix);
      point.setFromMatrixPosition(matrix);
      clear(point.x, point.z);
      if (mesh.name === 'DevastatedFelledLogs') {
        for (const end of [-6.5, 6.5]) {
          const { x, y, z } = point.set(end, 0, 0).applyMatrix4(matrix);
          clear(x, z);
          assert.ok(Math.abs(y - ground(x, z)) < .75, 'felled trunk missed the slope');
        }
      }
    }
  }
});
