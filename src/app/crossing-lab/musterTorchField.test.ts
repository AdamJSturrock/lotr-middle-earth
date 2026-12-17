import { test } from 'node:test';
import assert from 'node:assert/strict';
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
