import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  FILM, balconyLift, cameraAt, closeWalkCycle, createMuster, cues, musterLayout, musterPlace, sampleHeroWalk, shots,
} from '../../../public/crossing/muster.mjs';
import { CAVERN_PITS, computeSpoilHeapFootprints, pitShapeEvalJS } from '../../../public/crossing/isengardCaverns.mjs';
import { mixes, pick } from '../../../public/crossing/armyUnits.mjs';
import { AnimationClip, PerspectiveCamera, Vector3, VectorKeyframeTrack } from 'three';
import { palantirCenter } from '../../../public/crossing/orthancChamber.mjs';
import { MARCH_SPEED } from '../../../public/crossing/musterFormation.mjs';

test('every active ID has a distinct, separated, walkable anchor in the GPU upload', () => {
  const plan = createMuster(50_000);
  const texture = plan.view.formationTexture;
  const initial = plan.layout.positions.slice();
  const travel = (FILM - cues.march) * MARCH_SPEED;
  const heaps = computeSpoilHeapFootprints();
  for (const count of [50_000, 100_000, 250_000, 1_000_000]) {
    const layout = plan.setCount(count);
    assert.equal(layout.count, count);
    assert.equal(layout.positions.length, count * 4);
    assert.equal(texture, plan.view.formationTexture);
    assert.deepEqual(texture.image.data.subarray(0, count * 4), layout.positions);
    const { jitter } = layout;
    const separation = 0.60 + Math.SQRT2 * 2 * jitter;
    // A cell diagonal is smaller than the required spacing. Thus one ID per
    // cell, and testing the surrounding 5x5 cells covers every possible pair.
    const cell = separation / 2;
    const stride = Math.ceil(1104 / cell) + 6;
    const seen = new Uint32Array(stride * stride);
    const track = [];
    const list = shots();
    for (let frame = 0; frame < 753; frame++) {
      const { pos } = cameraAt(list, 39.79 + frame / 60);
      if (pos[1] < 6.3) track.push(pos);
    }
    const ranks = mixes('muster').march;
    const gateRoad = new Uint16Array(10);
    const centreRanks = new Uint16Array(6);
    // Inspect both flanks in 4 m strips, including the short body past the ring road.
    const flanks = [[445, 470], [477, 500], [514, 520]].map(([front, back]) =>
      ({ front, back, strips: new Uint16Array(12) }));
    let underLens = 0;
    let behind = 0;
    for (let id = 0; id < count; id++) {
      const { x, z } = musterPlace(layout, id);
      if (z < 0) behind++;
      const ax = Math.abs(x), az = Math.abs(z);
      if (ax < 5.5 && z >= 45 && z < 245) gateRoad[Math.floor((z - 45) / 20)]++;
      if (!layout.filmCompact) {
        // Allow the two 1/56 m anchor roundings at the edges.
        const r2 = x*x + z*z;
        if ((z >= 440 && ax < 5.49) || (z < 0 && ax < 4.19) || az < 4.19 ||
            Math.abs(ax - az) < 5.98 || (r2 > 503.02 ** 2 && r2 < 512.98 ** 2)) {
          assert.fail('Blocked gate, spoke or ring at ID ' + id);
        }
        if (z >= 248 && z < 440 && ax < 12) {
          const along = (z - 248) % 32;
          if (along > 0.02 && along < 3.18) assert.fail('Missing cross-lane at z=' + z);
          if (ax < 2 && along >= 4) centreRanks[Math.floor((z - 248) / 32)]++;
        }
        if (z >= 445 && ax >= 5.5 && ax < 29.5) {
          for (const { front, back, strips } of flanks) {
            if (z >= front && z < back) strips[Math.floor((ax - 5.5) / 4) + (x < 0 ? 6 : 0)]++;
          }
        }
      }
      // A 3.5 m lens can pass over the shorter models. Keep taller parts
      // clear of the low camera path, including a margin for vertex sway.
      if (Math.abs(x) < 16 && z > 110 && z < 230 && track.some(
        ([cx, , cz]) => (x - cx) ** 2 + (z - cz) ** 2 < 1.45 ** 2,
      )) {
        assert.equal(ranks[pick(id, ranks)][0], 'uruk_sword');
        underLens++;
      }
      if (!(x*x + z*z < 551.1 ** 2 && x*x + (z + travel) ** 2 < 551.1 ** 2)) {
        assert.fail('Invalid anchor or march outside the wall at ID ' + id);
      }
      const nearest = Math.max(z, Math.min(9.5, z + travel));
      if (x*x + (nearest - 9.5) ** 2 < 28 ** 2 || (Math.abs(x) < 6 && z < 38 && z + travel > 16)) {
        assert.fail('Tower or staircase collision at ID ' + id);
      }
      const index = (Math.floor((z + 552) / cell) + 3) * stride + Math.floor((x + 552) / cell) + 3;
      for (let row = index - 2 * stride; row <= index + 2 * stride; row += stride) {
        for (let k = row - 2; k <= row + 2; k++) {
          if (!seen[k]) continue;
          const other = musterPlace(layout, seen[k] - 1);
          if ((x - other.x) ** 2 + (z - other.z) ** 2 < separation ** 2) {
            assert.fail('Overlapping anchors ' + id + ' and ' + (seen[k] - 1));
          }
        }
      }
      seen[index] = id + 1;
      // Independently sample the geometric pit and heap functions rather than
      // reading the baker's own eligibility mask as the expected answer.
      if (id % 521 === 0) {
        for (const dz of [0, travel / 2, travel]) {
          for (const pit of CAVERN_PITS) {
            assert.ok(pitShapeEvalJS(pit, x, z + dz).u > 1.98, 'Crossed a cavern skirt');
          }
          for (const heap of heaps) {
            assert.ok(Math.hypot(x - heap.x, z + dz - heap.z) > 1.28 * heap.r, 'Crossed a spoil heap');
          }
        }
      }
    }
    assert.ok(underLens > 100, 'The crane must pass over a populated company');
    // Test each stretch separately so a road left empty in front of the
    // lens cannot be hidden by extra density near the tower.
    for (const occupants of gateRoad) {
      assert.ok(occupants > 0.5 * 11 * 20 / layout.pitch ** 2, 'Empty stretch on the approach');
    }
    if (!layout.filmCompact) {
      // Companies span the main road up to a single full-width opening.
      for (const occupants of centreRanks) {
        assert.ok(occupants > 0.6 * 4 * 28 / layout.pitch ** 2, 'Road tapers through a company');
      }
      for (const { front, back, strips } of flanks) {
        for (const occupants of strips) {
          assert.ok(occupants > 0.6 * 4 * (back - front) / layout.pitch ** 2, 'Isolated files along the gate road');
        }
      }
    }
    if (layout.fullCircle) assert.ok(behind > count * 0.35 && behind < count * 0.65);
    else assert.equal(behind, 0);
  }
  assert.equal(plan.setCount(5).positions.length, 20);
  plan.setCount(50_000);
  assert.deepEqual(plan.layout.positions, initial);
  assert.deepEqual(texture.image.data.subarray(0, initial.length), initial);
  texture.dispose();
});

test('shallow views through the central company do not expose long lanes of ground', () => {
  const layout = musterLayout(50_000);
  const centre = [];
  for (let id = 0; id < layout.count; id++) {
    const { x, z } = musterPlace(layout, id);
    if (Math.abs(x) < 12 && z >= 105 && z < 213) centre.push({ x, z });
  }
  // Keep the existing density. Packing more soldiers into this patch would
  // hide the alignment defect at the expense of the other companies.
  assert.ok(centre.length > 2500 && centre.length < 2750);

  // Project a 32 cm body core through 10 m of ranks onto a 16 m line.
  // Sweep 12 directions in the solid centre, clear of intentional roads.
  const line = new Uint8Array(640);
  const scale = line.length / 16;
  for (let angle = 0; angle < 180; angle += 15) {
    const sin = Math.sin(angle * Math.PI / 180), cos = Math.cos(angle * Math.PI / 180);
    let open = 0;
    for (let section = 0; section < 10; section++) {
      line.fill(0);
      for (const { x, z } of centre) {
        const dz = z - (113 + section * 10);
        if (Math.abs(x * sin + dz * cos) >= 5) continue;
        const across = x * cos - dz * sin;
        if (Math.abs(across) >= 8.16) continue;
        const mid = 8 + across;
        line.fill(1, Math.max(0, Math.round((mid - 0.16) * scale)), Math.round((mid + 0.16) * scale));
      }
      for (const covered of line) if (!covered) open++;
    }
    assert.ok(open / (line.length * 10) < 0.15, 'Repeated gaps at ' + angle + ' degrees');
  }
});

test('both actors keep a steady cadence past the orb and through the doorway', () => {
  const lead = sampleHeroWalk(10.5, true);
  assert.ok(Math.hypot(lead.x - 0.04, lead.z - 22.93) < 0.01);
  for (const leader of [false, true]) {
    let previous = sampleHeroWalk(0, leader);
    for (let frame = 1; frame <= 912; frame++) {
      const current = sampleHeroWalk(frame / 60, leader);
      const speed = Math.hypot(current.x - previous.x, current.z - previous.z) * 60;
      assert.ok(current.speed >= 0 && current.speed <= 1.45);
      assert.ok(Math.abs(speed - current.speed) < 0.005);
      if (frame <= 13.9 * 60) {
        assert.ok(speed > 0.62, 'unexpected stop at ' + frame / 60);
        assert.ok(Math.abs(current.speed - previous.speed) * 60 < 0.65, 'pace change at ' + frame / 60);
      }
      assert.ok(current.dist >= previous.dist);
      previous = current;
    }
  }
});

test('a walk repeats without a bind-frame hitch or edits to the shared costume', () => {
  const times = Array.from({ length: 34 }, (_, i) => i / 24);
  const track = new VectorKeyframeTrack('Hips.position', times, times.flatMap(t => [0, t, 0]));
  const clip = new AnimationClip('walk', -1, [track]);
  const loop = closeWalkCycle(clip);
  const samples = loop.tracks[0].values;
  assert.deepEqual(samples.slice(0, 3), samples.slice(-3));
  assert.deepEqual(samples.slice(3), track.values.slice(3));
  assert.equal(track.values[1], 0);
  assert.equal(loop.duration, clip.duration);
});

test('the doorway approach keeps walking speed through the last turn and eases into the rail', () => {
  for (const lead of [true, false]) {
    const arrival = lead ? 14.7 : 14.95;
    const limit = lead ? 1.12 : 1.45;
    for (let t = 10.5; t < arrival; t += 1 / 120) {
      const walk = sampleHeroWalk(t, lead);
      assert.ok(walk.speed < limit, 'sprint at ' + t);
      if (t < arrival - 0.8) assert.ok(walk.speed > 0.65, 'pause at ' + t);
    }
    assert.equal(sampleHeroWalk(arrival + 0.05, lead).speed, 0);
  }
});

test('the orb enters at the lower left, then crosses in front of the robe', () => {
  const list = shots();
  const orb = new Vector3().fromArray(palantirCenter());
  const camera = new PerspectiveCamera(25, 2.4, 0.1, 100);
  function frameAt(t: number) {
    const lead = sampleHeroWalk(t, true);
    const follower = sampleHeroWalk(t, false);
    const { pos, look, fov, roll } = cameraAt(list, t);
    camera.position.fromArray(pos);
    camera.lookAt(new Vector3().fromArray(look));
    camera.rotateZ(roll ?? 0);
    camera.fov = fov;
    camera.updateProjectionMatrix();
    camera.updateMatrixWorld();
    // Fractions of the active 12:5 picture, measured from the upper left.
    function project(point: Vector3) {
      const { x, y, z } = point.project(camera);
      return { x: (1 + x) / 2, y: (1 - y) / 2, z };
    }
    return {
      project,
      crown: project(new Vector3(lead.x, 33 + 1.96, lead.z)),
      listener: project(new Vector3(follower.x, 33 + 1.75, follower.z)),
      robe: project(new Vector3(lead.x, orb.y, lead.z)),
      orb: project(orb.clone()),
    };
  }
  const profile = frameAt(3.781);
  assert.ok(Math.abs(profile.crown.x - 0.35) < 0.04 && Math.abs(profile.crown.y - 0.10) < 0.05);
  assert.ok(Math.abs(profile.listener.x - 0.86) < 0.04 && Math.abs(profile.listener.y - 0.25) < 0.05);
  assert.ok(profile.orb.x < -0.2, 'The table stays outside the profile shot');

  // World-space samples from the two posed stock meshes. Standing heights
  // alone miss the tilt of the heads and the depth of the facing eye line.
  // Compare on the active 1512 × 630 picture, excluding the black bars.
  function nearMark(point: { x: number; y: number }, x: number, y: number, tolerance: number) {
    const dx = point.x * 1512 - x, dy = point.y * 630 - y;
    assert.ok(Math.hypot(dx, dy) < tolerance, `Missed (${x}, ${y}) by (${dx}, ${dy}) px`);
  }
  nearMark(profile.project(new Vector3(-0.738, 34.788, 17.027)), 435, 216, 16); // nose
  nearMark(profile.project(new Vector3(-1.701, 34.620, 15.946)), 1300, 200, 30); // eyes

  const turn = frameAt(5.739);
  assert.ok(Math.abs(turn.crown.x - 0.28) < 0.04 && Math.abs(turn.crown.y - 0.17) < 0.05);
  assert.ok(Math.abs(turn.listener.x - 0.71) < 0.04 && Math.abs(turn.listener.y - 0.22) < 0.05);
  nearMark(turn.project(new Vector3(-1.063, 34.919, 18.872)), 413, 110, 17); // crown
  nearMark(turn.project(new Vector3(-2.091, 34.577, 17.834)), 1044, 200, 15); // eyes
  nearMark(turn.orb, 180, 510, 12);
  assert.ok(turn.orb.z < turn.robe.z);

  let overlap = 0;
  for (let frame = 0; frame <= 9 * 60; frame++) {
    const t = frame / 60;
    const lead = sampleHeroWalk(t, true);
    const follower = sampleHeroWalk(t, false);
    for (const actor of [lead, follower]) {
      assert.ok(Math.hypot(actor.x - orb.x, actor.z - orb.z) > 1.05);
      if (Math.abs(actor.z - orb.z) < 0.5) assert.ok(actor.x < orb.x, 'Stay behind the table');
    }
    assert.ok(Math.hypot(lead.x - follower.x, lead.z - follower.z) > 1.1);
    if (t < 5.74 || t > 6.6) continue;
    const { orb: front, robe: back } = frameAt(t);
    assert.ok(front.z < back.z, 'Orb must be in the foreground');
    if (Math.abs(front.x - back.x) < 0.05 && front.y < 0.925) overlap++;
  }
  assert.ok(overlap >= 10, 'Hold the orb in front of the robe as the camera moves past');
  assert.ok(frameAt(7).orb.x > 0.65, 'Clear the robe to the right');
});

test('the balcony lift starts before the reverse angle and lowers continuously through the reaction', () => {
  assert.ok(balconyLift(53.35, false) > balconyLift(53.35, true));
  assert.ok(balconyLift(56.15, false) > balconyLift(56.15, true));
  for (const staff of [false, true]) {
    let previous = balconyLift(53, staff);
    assert.equal(previous, 0);
    for (let frame = 1; frame <= 240; ++frame) {
      const weight = balconyLift(53 + frame / 60, staff);
      assert.ok(weight >= 0 && weight <= 1);
      assert.ok(Math.abs(weight - previous) < .03);
      previous = weight;
    }
    assert.equal(previous, 0);
    assert.ok(balconyLift(53.84, staff) > .75);
    assert.equal(balconyLift(55.70, staff), 1);
  }
});

test('camera cuts cover the film and the crane clears the crowd', () => {
  const list = shots();
  assert.equal(list[0].from, 0);
  assert.equal(list.at(-1)!.to, FILM);
  for (let k = 0; k < list.length; k++) {
    const shot = list[k];
    assert.ok(shot.to > shot.from);
    if (k > 0) assert.equal(shot.from, list[k - 1].to);
    for (let t = shot.from; t < shot.to; t += 1 / 60) {
      const { pos, look, fov } = cameraAt(list, t);
      assert.ok([...pos, ...look, fov].every(Number.isFinite));
      assert.ok(pos[1] > 0.5 && fov > 2 && fov < 90);
      if (shot.name === 'epic_crane_pullback') {
        assert.ok(pos[1] >= 3.4 && Math.hypot(pos[0], pos[2]) > 28);
      }
    }
  }
  for (const [at] of [...cues.lightning, ...cues.gestures]) assert.ok(Number(at) > 0 && Number(at) < FILM);
  for (const [k, [a, b]] of cues.roars.entries()) {
    assert.ok(a > 0 && b > a && b < FILM);
    if (k) assert.ok(a > cues.roars[k - 1][1]);
  }
  assert.ok(cues.toWar < cues.hush[0] && cues.hush[1] < cues.march);
  assert.equal(cues.march, cues.beat);
  assert.ok(list.some((shot: { from: number }) => shot.from === cues.march));
});

test('the opening camera key is continuous and the scripted poses are seekable', () => {
  const list = shots();
  const before = cameraAt(list, 4.2 - 1e-6);
  const after = cameraAt(list, 4.2);
  assert.ok(Math.abs(before.fov - after.fov) < 1e-4);
  for (const key of ['pos', 'look']) {
    for (let i = 0; i < 3; i++) assert.ok(Math.abs(before[key][i] - after[key][i]) < 1e-4);
  }
  assert.ok(Math.abs((before.roll ?? 0) - (after.roll ?? 0)) < 1e-5);
  assert.deepEqual(before.leadExposure, after.leadExposure);
  assert.ok(before.key.every((value: number, i: number) => Math.abs(value - after.key[i]) < 1e-5));
  assert.deepEqual(cameraAt(list, 6.2).leadExposure, [1, 1, 1, 1]);
  const throughDoor = cameraAt(list, 13);
  assert.ok(throughDoor.pos[2] < 22.99 && throughDoor.indoor > 0.2);
  assert.ok(cameraAt(list, 14.5).pos[2] > 22.99);
  assert.ok(cameraAt(list, 49).pos[1] < 4);
  const doorway = cameraAt(list, 11);
  cameraAt(list, 53);
  assert.deepEqual(cameraAt(list, 11), doorway);
});
