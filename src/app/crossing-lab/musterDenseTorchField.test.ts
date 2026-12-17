import { test } from 'node:test';
import assert from 'node:assert/strict';
import { TICKS_PER_METRE, formationAnchor } from '../../../public/crossing/musterFormation.mjs';
import { createMusterTorchField } from '../../../public/crossing/musterTorchField.mjs';

test('dense torch cells retain combined power and centroid without rebaking for camera or travel', t => {
  const { map, powerRange, update } = createMusterTorchField();
  t.after(() => map.dispose());
  const { data, width } = map.image;
  const anchors = [[77.5, -34], [-410, -290], [78.25, -33.25], [79.25, -34]];
  const positions = new Uint8Array(anchors.length * 4);
  const packed = new DataView(positions.buffer);
  anchors.flat().forEach((x, i) => packed.setUint16(2 * i, 32768 + x * TICKS_PER_METRE));
  const layout = { positions };
  const ids = new Float32Array([0, 2, 3, 1]);
  const dense = { ids, count: 3, layout };
  const bearers = [{ x: -200, z: 120 }];
  const sample = (x: number, z: number) => data[
    Math.floor((z / 1152 + .5) * width) * width + Math.floor((x / 1152 + .5) * width)
  ];

  update(bearers, 1, 0, undefined, dense);
  assert.ok(powerRange.value > 2, 'nearby sources accumulate before filtering');
  assert.ok(sample(-200, 120) > 0, 'detailed lights are still included');
  assert.equal(sample(-410, -290), 0, 'unlit tail is excluded');
  let power = 0, mx = 0, mz = 0;
  const step = 1152 / width;
  for (let row = 0; row < width; row++) {
    for (let col = width / 2; col < width; col++) {
      const value = data[row * width + col] * powerRange.value / 255;
      power += value;
      mx += ((col + .5) * step - 576) * value;
      mz += ((row + .5) * step - 576) * value;
    }
  }
  const active = Array.from(ids.subarray(0, dense.count), id => formationAnchor(layout, id));
  assert.ok(Math.abs(power / dense.count - 13.53) < .12, 'matches the sparse 6 m kernel');
  assert.ok(Math.abs(mx / power - active.reduce((sum, a) => sum + a.x, 0) / active.length) < .015);
  assert.ok(Math.abs(mz / power - active.reduce((sum, a) => sum + a.z, 0) / active.length) < .015);

  const version = map.version;
  update(bearers, .6, 12, undefined, dense);
  assert.equal(map.version, version);
  update(bearers, 1, 0, undefined, { ...dense, count: 4 });
  assert.equal(map.version, version + 1);
  assert.ok(sample(-410, -290) > 0);
  update(bearers, 1);
  assert.equal(powerRange.value, 1);
  assert.equal(sample(78.25, -33.25), 0);
  assert.ok(sample(-200, 120) > 0);
});
