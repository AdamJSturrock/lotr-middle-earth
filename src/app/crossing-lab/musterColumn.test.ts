import assert from 'node:assert/strict';
import { test } from 'node:test';
import { PerspectiveCamera } from 'three';
import { THREE as vendor } from '../../../public/vendor/crossing-cf7c979f.mjs';
import { createMuster } from '../../../public/crossing/muster.mjs';
import { roster, unitOf } from '../../../public/crossing/armyUnits.mjs';
import {
  MARCH_COUNT, createHelmsDeepMarch, roadGround, roadHeading, roadHeadingJS, roadSoldier, roadSoldierJS,
} from '../../../public/crossing/helmsDeepMarch.mjs';

const { TSL } = vendor as { TSL: typeof import('three/tsl') };

test('the shared director builds the march expressions outside an active shader stack', t => {
  const plan = createMuster(50000);
  t.after(() => {
    plan.view.formationTexture.dispose();
    plan.view.torchField.map.dispose();
  });
  const id = TSL.uint(707);
  const soldier = plan.view.soldier(id);
  assert.equal(plan.roadCount, MARCH_COUNT);
  assert.ok(plan.view.facing(id, soldier.xy).isNode);
  assert.ok(plan.view.groundY(soldier.xy).isNode);
  assert.ok(plan.view.doing(id, soldier.xy).isNode);
});

test('the seeded column can seek and repeat a lap without accumulating drift', () => {
  assert.equal(MARCH_COUNT, 8000);
  const start = roadSoldierJS(314, 47);
  assert.equal(start.phaseOffset, 0.697576642036438);
  assert.ok(Math.abs(start.x + 65.951753) < 0.001 && Math.abs(start.z - 1495.691665) < 0.001);
  const phases = new Set<number>();
  for (let id = 0; id < MARCH_COUNT; id++) {
    const a = roadSoldierJS(id, 47), b = roadSoldierJS(id, 47 + 1010 / 1.7);
    assert.ok(a.phaseOffset >= 0 && a.phaseOffset < 1);
    phases.add(Math.floor(a.phaseOffset * 16));
    assert.ok(Math.hypot(a.x - b.x, a.z - b.z) < 1e-8);
    assert.equal(a.phaseOffset, b.phaseOffset);
  }
  assert.equal(phases.size, 16);
  assert.deepEqual(roadSoldierJS(314, 47), start);
});

test('all 20 cohorts stay inside the road with space between bodies and between cohorts', () => {
  for (const time of [0, 13.1, 165.2, 450.5]) {
    const grid = new Map<number, { x: number; z: number; cohort: number }[]>();
    for (let id = 0; id < MARCH_COUNT; id++) {
      const { x, z, lat } = roadSoldierJS(id, time);
      assert.ok(Math.abs(lat) < 10 && Math.abs(x) < 155 && z >= 1410 && z <= 2190);
      const cohort = Math.floor(id / 400);
      const cell = Math.floor(x / 3) + Math.floor(z / 3) * 1000;
      for (let i = -1; i <= 1; i++) {
        for (let j = -1; j <= 1; j++) {
          for (const p of grid.get(cell + i + j * 1000) ?? []) {
            const minimum = p.cohort === cohort ? 1.04 : 3;
            assert.ok(Math.hypot(p.x - x, p.z - z) >= minimum, 'clearance at ID ' + id);
          }
        }
      }
      if (!grid.has(cell)) grid.set(cell, []);
      grid.get(cell)!.push({ x, z, cohort });
    }
  }
});

test('inside and outside files follow their heading at walking speed through both bends', () => {
  const { uint, float } = TSL;
  const soldier = roadSoldier(uint(7999), float(47));
  assert.ok(soldier.isNode && roadHeading(soldier.xy).isNode && roadGround(soldier.xy).isNode);
  for (let id = 0; id < MARCH_COUNT; id++) {
    const a = roadSoldierJS(id, 0), b = roadSoldierJS(id, 0.02);
    const dx = b.x - a.x, dz = b.z - a.z;
    const distance = Math.hypot(dx, dz);
    assert.ok(distance / 0.02 > 1.65 && distance / 0.02 < 1.75);
    const [c, s] = roadHeadingJS(a.x, a.z);
    assert.ok(Math.abs(Math.hypot(c, s) - 1) < 1e-10);
    // turnedTo maps the baked model's local -Z to (-sin, -cos).
    assert.ok((-dx * s - dz * c) / distance > 0.99999);
    // Inside the road the bank term is zero, even at the tightest bend.
    const ground = 14.5 + (a.z - 1800) * 0.0055
      + Math.sin(a.x * 0.022 + a.z * 0.015) * 0.16
      + Math.cos(a.x * 0.041 - a.z * 0.027 + 1.2) * 0.09;
    assert.ok(Math.abs(a.y - ground) < 1e-8);
  }
});

test('only baked torchbearers emit flames and the light pool follows them after a seek', t => {
  const clock = TSL.uniform(0);
  const march = createHelmsDeepMarch({
    clock, soldierTorchPosNodeFn: () => TSL.vec4(0, 0, 0, 1),
    alpineAlb: null, alpineNrm: null, earthAlb: null, cloudShadowAt: null, ENV_U: null,
  });
  t.after(() => march.dispose());
  const { baseTorches, landmarkCount, lights } = march.torchSystem;
  const keys = roster(false, 'muster');
  const expected = Array.from({ length: MARCH_COUNT }, (_, id) => id)
    .filter(id => keys[unitOf(id, 0, false, 'muster')] === 'uruk_torch');
  assert.equal(landmarkCount, 0);
  assert.equal(expected.length, 950);
  assert.deepEqual(baseTorches.map(({ soldierId }: { soldierId: number }) => soldierId), expected);
  const camera = new PerspectiveCamera();
  march.setMode('night');
  for (const time of [0, 98, 15]) {
    const bearer = roadSoldierJS(expected[450], time);
    camera.position.set(bearer.x, bearer.y + 2, bearer.z);
    clock.value = time;
    march.update(time, camera, 1, 1);
    assert.ok(march.rain.mesh.visible);
    assert.equal(lights.length, 4);
    const positions = expected.map(id => roadSoldierJS(id, time));
    for (const light of lights) {
      const { x, y, z } = light.position;
      assert.ok(light.intensity > 0);
      assert.ok(positions.some(p => Math.hypot(p.x - x, p.z - z) < 0.7 && Math.abs(y - p.y - 3) < 0.1));
    }
  }
  march.setMode(null);
  assert.ok(!march.rain.mesh.visible);
  for (const light of lights) assert.equal(light.intensity, 0);
});
