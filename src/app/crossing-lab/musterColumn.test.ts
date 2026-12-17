import assert from 'node:assert/strict';
import { test } from 'node:test';
import { PerspectiveCamera } from 'three';
import { THREE as vendor } from '../../../public/vendor/crossing-cf7c979f.mjs';
import { deepingJourney } from '../../../public/crossing/atlasJourney.mjs';
import {
  buildMiddleEarthTerrain, sampleMiddleEarth, WORLD_KM_TO_M,
} from '../../../public/crossing/middleEarthTerrain.mjs';
import { createMuster } from '../../../public/crossing/muster.mjs';
import { roster, unitOf } from '../../../public/crossing/armyUnits.mjs';
import {
  MARCH_ANCHOR, MARCH_COUNT, MARCH_PRESETS, createHelmsDeepMarch,
  roadGround, roadGroundJS, roadHeading, roadHeadingJS, roadSoldier, roadSoldierJS,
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

test('all three camera presets frame the same stretch of the Deeping Journey', () => {
  const { x, z, fraction, dx, dz } = MARCH_ANCHOR;
  const p = deepingJourney(fraction);
  assert.ok(Math.hypot(p.x * WORLD_KM_TO_M - x, p.z * WORLD_KM_TO_M - z) < 1e-6);
  assert.ok(dx * p.dx + dz * p.dz > .9999, 'column faces the keep');
  for (const [id, preset] of Object.entries(MARCH_PRESETS)) {
    const [px, py, pz] = preset.pos, [lx, ly, lz] = preset.look;
    const surface = { y: 0 };
    sampleMiddleEarth(px, pz, surface);
    const lift = py - surface.y;
    assert.ok(id === 'valley' ? lift > 100 : lift > 3 && lift < 5);
    assert.ok(Math.abs((lx - x) * dz - (lz - z) * dx) < 3);
    assert.ok(Math.hypot(lx - x, lz - z) < 100);
    assert.ok(ly > roadGroundJS(lx, lz) && ly < py);
    assert.ok((px - lx) * dx + (pz - lz) * dz > 0, 'looks up the column');
  }
});

test('the seeded column can seek and repeat a lap without accumulating drift', () => {
  assert.equal(MARCH_COUNT, 8000);
  const start = roadSoldierJS(314, 47);
  assert.equal(start.phaseOffset, 0.697576642036438);
  assert.ok(Math.abs(start.x - 2229.115932) < 0.001 && Math.abs(start.z - 10767.346217) < 0.001);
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
  const surface = { isWater: false };
  const anchor = MARCH_ANCHOR;
  for (const time of [0, 13.1, 165.2, 450.5]) {
    const grid = new Map<number, { x: number; z: number; cohort: number }[]>();
    for (let id = 0; id < MARCH_COUNT; id++) {
      const { x, z, lat } = roadSoldierJS(id, time);
      const station = (x - anchor.x) * anchor.dx + (z - anchor.z) * anchor.dz;
      const p = deepingJourney((anchor.km + station / WORLD_KM_TO_M) / anchor.total);
      const dist = Math.hypot(x - p.x * WORLD_KM_TO_M, z - p.z * WORLD_KM_TO_M);
      assert.ok(Math.abs(lat) < 10 && dist < 11.1, 'off road at ID ' + id);
      sampleMiddleEarth(x, z, surface);
      assert.ok(!surface.isWater);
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

test('inside and outside files follow their heading at walking speed on the rendered terrain', () => {
  // Use the streamed mesh itself as an independent reference for boot height.
  const half = 24, stride = half * 2 + 1;
  const { x, z } = MARCH_ANCHOR;
  const cx = Math.round(x / 384) * 384, cz = Math.round(z / 384) * 384;
  const { positions, step, indices } = buildMiddleEarthTerrain({ cx, cz, half, alt: 40, renderDistM: 20000 });
  const { uint, float } = TSL;
  const soldier = roadSoldier(uint(7999), float(47));
  assert.ok(soldier.isNode && roadHeading(soldier.xy).isNode && roadGround(soldier.xy).isNode);
  for (let id = 0; id < MARCH_COUNT; id++) {
    const a = roadSoldierJS(id, 0), b = roadSoldierJS(id, 0.02);
    const dx = b.x - a.x, dz = b.z - a.z;
    const distance = Math.hypot(dx, dz);
    assert.ok(distance / 0.02 > 1.65 && distance / 0.02 < 1.75);
    const [c, s] = roadHeadingJS();
    assert.ok(Math.abs(Math.hypot(c, s) - 1) < 1e-10);
    // turnedTo maps the baked model's local -Z to (-sin, -cos).
    assert.ok((-dx * s - dz * c) / distance > 0.99999);
    const col = (a.x - cx) / step + half, row = (a.z - cz) / step + half;
    const j = Math.floor(row), i = Math.floor(col);
    assert.ok(j > 0 && j < stride - 2 && i > 0 && i < stride - 2);
    const u = col - i, v = row - j;
    const first = (j * (stride - 1) + i) * 6;
    const height = (index: number) => positions[indices[first + index] * 3 + 1];
    const ground = u + v <= 1
      ? height(0) * (1 - u - v) + height(1) * v + height(2) * u
      : height(3) * (1 - v) + height(4) * (1 - u) + height(5) * (u + v - 1);
    assert.ok(Math.abs(a.y - ground) < 1e-6, 'boot height at ID ' + id);
  }
});

test('only baked torchbearers emit flames and the light pool follows them after a seek', t => {
  const clock = TSL.uniform(0);
  const march = createHelmsDeepMarch({
    clock, soldierTorchPosNodeFn: () => TSL.vec4(0, 0, 0, 1),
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
  march.setMode('valley');
  march.update(15, camera, 1, 0);
  assert.ok(!march.rain.mesh.visible);
  assert.ok(lights.some((light: { intensity: number }) => light.intensity > 0));
  march.setMode(null);
  assert.ok(!march.rain.mesh.visible);
  for (const light of lights) assert.equal(light.intensity, 0);
});
