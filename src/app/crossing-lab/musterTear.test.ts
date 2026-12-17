import assert from 'node:assert/strict';
import { test } from 'node:test';
import { Matrix4, Object3D, PlaneGeometry } from 'three';
import { fitTearPath, tearTravel } from '../../../public/crossing/musterTear.mjs';

test('reaction drop fits the screen-right cheek of the loaded head and flows inward', () => {
  const head = new Object3D();
  const geometry = new PlaneGeometry(0.16, 0.2).translate(0, 1.5, 0.112);
  const face = {
    geometry, bindMatrix: new Matrix4(),
    skeleton: { bones: [head], boneInverses: [new Matrix4().makeTranslation(0, -1.5, 0)] },
  };
  const path = fitTearPath(face, head);
  const top = path.getPointAt(0), bottom = path.getPointAt(1);
  assert.ok(top.x > 0.028 && top.y > 0.038 && bottom.x > 0 && bottom.x < top.x && bottom.y < 0);
  for (let k = 0; k <= 20; k++) assert.ok(Math.abs(path.getPointAt(k / 20).z - 0.11228) < 1e-6);
  assert.equal(tearTravel(56.6), 0);
  assert.equal(tearTravel(58.6), 1);
  assert.ok(tearTravel(57.3) < 0.11 && tearTravel(57.9) > 0.7);
});
