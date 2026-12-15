import { test } from 'node:test';
import assert from 'node:assert/strict';
import { roster, unitOf } from '../../../public/crossing/armyUnits.mjs';
import { createMuster, forges, musterPlace } from '../../../public/crossing/muster.mjs';
import { createIsengardNightTorches } from '../../../public/crossing/nightTorches.mjs';

test('density adds real torch bearers without replacing the lit ranks', () => {
  const plan = createMuster(50_000);
  const lights = createIsengardNightTorches({ clock: plan.time, layout: plan.layout, forges });
  plan.attachBanners(lights);
  const { baseTorches, landmarkCount } = lights;
  const rosterKeys = roster(false, 'muster');
  const visuals = lights.group.getObjectByName('FireLabTorchVisuals');
  assert.ok(visuals);
  assert.equal(landmarkCount, 18);
  assert.equal(lights.torchDensity, 1);
  assert.equal(lights.torchCount, 220);

  for (const [population, base] of [[50_000, 220], [100_000, 480], [250_000, 480], [1_000_000, 700]]) {
    const layout = plan.setCount(population);
    // Population changes use the same mutable layout and keep the last setting.
    assert.equal(lights.torchCount, base * lights.torchDensity);
    const original = layout.positions.slice();
    let full: number[] = [];
    for (const density of [4, 2, 1, 4]) {
      lights.setTorchDensity(density);
      assert.equal(lights.torchDensity, density);
      assert.equal(lights.torchCount, base * density);
      assert.equal(lights.count, landmarkCount + base * density);

      const ids: number[] = [];
      for (let i = 0; i < baseTorches.length; i++) {
        const { soldierId, x, z } = baseTorches[i];
        if (i < landmarkCount || i >= lights.count) {
          assert.equal(soldierId, -1);
          continue;
        }
        assert.ok(Number.isInteger(soldierId) && soldierId >= 0 && soldierId < population);
        assert.equal(rosterKeys[unitOf(soldierId, 0, false, 'muster')], 'uruk_torch');
        assert.deepEqual({ x, z }, musterPlace(layout, soldierId));
        ids.push(soldierId);
      }
      assert.equal(new Set(ids).size, base * density);
      if (!full.length) full = ids;
      else assert.deepEqual(ids, full.slice(0, ids.length));

      // The flame, core and glow draw the active prefix of a fixed buffer.
      let matching = 0;
      for (const mesh of visuals.children) {
        if (mesh.count === lights.count) {
          assert.ok(mesh.instanceMatrix.count >= lights.count);
          matching++;
        }
      }
      assert.equal(matching, 3);
    }
    assert.deepEqual(layout.positions, original);
  }
  lights.setTorchDensity(3);
  assert.equal(lights.torchDensity, 4);
  assert.equal(lights.torchCount, 2800);
  lights.setLayout(null);
  assert.equal(lights.torchCount, 0);
  assert.equal(lights.count, landmarkCount);
  plan.view.formationTexture.dispose();
});
