import assert from 'node:assert/strict';
import { test } from 'node:test';
import { PerspectiveCamera, Scene, Vector3 } from 'three';
import { MARCH_ANCHOR } from '../../../public/crossing/helmsDeepMarch.mjs';
import { atlasToWorld, sampleMiddleEarth } from '../../../public/crossing/middleEarthTerrain.mjs';
import { isenFromPlungePool } from '../../../public/crossing/isengardLandscape.mjs';
import { createIsenFord, fordHeight, rampFoot, southPassHeight, worldRoadPose } from '../../../public/crossing/musterRoad.mjs';
import { createHorizon, createTowerEye } from '../../../public/crossing/musterHorizon.mjs';
import { createHorizonFocus } from '../../../public/crossing/musterHorizonFocus.mjs';

test('the world route starts at the gate, passes through the live column and meets the ramp', () => {
  const start = worldRoadPose(0).road;
  assert.deepEqual([start.x, start.z, start.km], [0, 580, 0]);
  const column = worldRoadPose(MARCH_ANCHOR.fraction).road;
  assert.ok(Math.hypot(column.x - MARCH_ANCHOR.x, column.z - MARCH_ANCHOR.z) < .001);
  const end = worldRoadPose(1).road;
  const keep = atlasToWorld(5, 72);
  assert.ok(Math.hypot(end.x - keep.x - rampFoot.x, end.z - keep.z - rampFoot.z) < .001);
  const ground = { y: 0 };
  let previous = start;
  for (let i = 0; i <= 1000; i++) {
    const { road, pos, look } = worldRoadPose(i / 1000);
    assert.ok(Math.hypot(road.x - previous.x, road.z - previous.z) < 25);
    sampleMiddleEarth(pos.x, pos.z, ground);
    assert.ok(pos.y > ground.y);
    assert.ok(Number.isFinite(pos.distanceTo(look)));
    previous = road;
  }
});

test('the southern road stays clear of the detailed river and climbs gradually', () => {
  const river = isenFromPlungePool().getPoints(600);
  let previous = worldRoadPose(0).road;
  for (let i = 1; i <= 400; i++) {
    const { road } = worldRoadPose(i / 2500);
    assert.ok(road.z > previous.z);
    const clearance = Math.min(...river.map((p: Vector3) => Math.hypot(road.x - p.x, road.z - p.z)));
    assert.ok(clearance > 160, `road approaches the local river at km ${road.km}`);
    if (previous.z >= 590 && road.z < 3000) {
      const grade = (southPassHeight(road.x, road.z, 200) - southPassHeight(previous.x, previous.z, 200))
        / (road.z - previous.z);
      assert.ok(Math.abs(grade) < .06);
    }
    previous = road;
  }
});

test('only the stone ford crosses atlas water, with room for the column', () => {
  const ground = { isWater: false, waterY: 0 };
  const ford = createIsenFord();
  const next = worldRoadPose(.01).road;
  assert.equal(fordHeight(next.x, next.z), -Infinity);
  let wet = 0;
  try {
    for (let i = 0; i <= 5000; i++) {
      const { road } = worldRoadPose(i / 5000);
      sampleMiddleEarth(road.x, road.z, ground);
      if (!ground.isWater) continue;
      wet++;
      assert.ok(Math.abs(road.km - 38.5145) < .2, `unintended crossing at km ${road.km}`);
      for (const offset of [-9, 0, 9]) {
        const x = road.x + offset * Math.cos(ford.rotation.y);
        const z = road.z - offset * Math.sin(ford.rotation.y);
        assert.ok(fordHeight(x, z) > ground.waterY + .8);
      }
    }
    assert.ok(wet >= 5);
    assert.ok(ford.count > 0 && ford.count <= ford.instanceMatrix.count);
    assert.ok(fordHeight(ford.position.x, ford.position.z) > ford.position.y);
  } finally {
    ford.geometry.dispose();
    ford.material.dispose();
    ford.dispose();
  }
});

test('a streamed Eye owns the lens until the rush, then hands off exactly once', () => {
  const camera = new PerspectiveCamera(44, 2.4, .1, 144000);
  const scene = new Scene();
  const eye = createTowerEye(0);
  camera.position.set(146740, 1200, 62440);
  eye.position.set(146740, 1200, 59840);
  eye.scale.setScalar(1350 * 1.22);
  scene.add(eye);
  const horizon = createHorizon(scene, camera, 0, new Vector3(0, 0, -1));
  const sky = scene.getObjectByName('Muster horizon')!;
  const focus = createHorizonFocus(camera, horizon, { value: 0 }, () => 0);
  const advance = (frames: number) => {
    for (let i = 0; i < frames; i++) {
      focus.step(1 / 60, true, eye.position, eye);
      assert.notEqual(eye.visible, sky.visible);
      assert.equal(sky.children.length, 0, 'no proxy tower in Mordor');
    }
  };
  try {
    advance(72);
    assert.ok(camera.zoom > 1 && eye.visible);
    advance(2);
    assert.ok(sky.visible && !focus.immersed);
    advance(45);
    assert.ok(focus.immersed && sky.visible);
    camera.lookAt(146840, 1200, 62440);
    advance(40);
    assert.equal(camera.zoom, 1);
    assert.ok(eye.visible && !sky.visible);
    camera.lookAt(eye.position);
    advance(110);
    focus.reset();
    assert.ok(eye.visible && !sky.visible);

    // With the horizon set to 160 km the landmark can still be loaded
    // from Isengard. A raised gaze on that bearing must catch it too.
    camera.position.set(0, 35, 25);
    const horizontal = Math.hypot(eye.position.x, eye.position.z - 25);
    camera.lookAt(eye.position.x, 35 + horizontal * Math.tan(Math.PI / 18), eye.position.z);
    advance(110);
    assert.ok(focus.immersed);
    assert.ok(!eye.visible);
  } finally {
    horizon.dispose();
    assert.ok(eye.visible);
    eye.geometry.dispose();
    eye.material.dispose();
  }
});
