import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  CAVERN_PITS, pitGroundRadiusSquared, pitParamToWorldJS, pitShapeEvalJS,
} from '../../../public/crossing/isengardCaverns.mjs';

test('the ground shader keeps every cavern lip, scorched rim and visible glow inside its bound', () => {
  for (const pit of CAVERN_PITS) {
    const limit = pitGroundRadiusSquared(pit);
    for (let i = 0; i < 512; i++) {
      const theta = i * 2 * Math.PI / 512;
      for (const u of [0.992, 2.05, 3.2]) {
        const { wx, wz } = pitParamToWorldJS(pit, theta, u);
        const { ex, ez } = pitShapeEvalJS(pit, wx, wz);
        assert.ok(ex * ex + ez * ez < limit, pit.id);
      }
      // At the cutoff the angular radius is unchanged along this ray.
      const { wx, wz } = pitParamToWorldJS(pit, theta, 1);
      const { mouthR } = pitShapeEvalJS(pit, wx, wz);
      const cutoffU = Math.sqrt(limit) / mouthR;
      assert.ok(Math.exp(-4.2 * (cutoffU - 0.92) ** 2) < 4e-10, pit.id);
    }
  }
});

test('the low camera and centre of the muster skip all nine cavern outlines', () => {
  for (const [x, z] of [[12, 56], [12, 84], [0, 150]]) {
    for (const pit of CAVERN_PITS) {
      const { ex, ez } = pitShapeEvalJS(pit, x, z);
      assert.ok(ex * ex + ez * ez >= pitGroundRadiusSquared(pit), pit.id);
    }
  }
});
