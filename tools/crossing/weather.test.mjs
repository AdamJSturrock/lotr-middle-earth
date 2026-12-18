import test from 'node:test';
import assert from 'node:assert/strict';
import { existsSync, readFileSync, readdirSync } from 'node:fs';
import { homedir } from 'node:os';
import { join } from 'node:path';
import { THREE } from '../../public/vendor/crossing-cf7c979f.mjs';
import { createPrecipitationField } from '../../public/crossing/allweather/precipitation-core.js';
import { pinnacleTips } from '../../public/crossing/weather.mjs';
import { STRIKE_GAP, createWeatherDirector, flashAt, weatherRandom } from '../../public/crossing/weatherDirector.mjs';
import { NOWHERE, createWeatherGround, snowShareAt } from '../../public/crossing/weatherGround.mjs';
import { CAVERN_PITS, isPointClearOfCaverns } from '../../public/crossing/isengardCaverns.mjs';
import { buildMiddleEarthTerrain, getWorldPlace, sampleMiddleEarth } from '../../public/crossing/middleEarthTerrain.mjs';

const EYE = { x: 0, y: 100, z: 0 }, NORTH = { x: 0, z: -1 };
const far = (strike) => { strike.distance = 2000; };

/** Plays `seconds` of weather and hands every frame to `look(state, t)`. */
function play(director, seconds, look, { hz = 60, eye = EYE, facing = NORTH } = {}) {
  for (let i = 1; i <= Math.round(seconds * hz); i++) {
    const state = director.advance(1 / hz, eye, facing);
    look?.(state, i / hz);
  }
  return director.state;
}

// ── Vendored files ───────────────────────────────────────────────────────

test('files marked verbatim match AllWeatherJS below their two header lines', { skip: !existsSync(join(homedir(), 'allweather-ref/src')) }, () => {
  const root = new URL('../../public/crossing/allweather/', import.meta.url), marked = [];
  for (const entry of readdirSync(root, { recursive: true })) {
    if (!/\.m?js$/.test(entry)) continue;
    const text = readFileSync(new URL(entry, root), 'utf8');
    if (!text.startsWith('// Copied verbatim from AllWeatherJS')) continue;
    marked.push(entry);
    const [, source, commit] = text.match(/, src\/(\S+) at commit (\w+)\.\n/) ?? [];
    assert.equal(commit, '4876307', entry);
    assert.match(text.split('\n')[1], /MIT License/);
    assert.equal(text.split('\n').slice(2).join('\n'), readFileSync(join(homedir(), 'allweather-ref/src', source), 'utf8'), entry);
  }
  for (const needed of ['weather/channel.js', 'weather/lightning.js', 'storm-front.js', 'precipitation-core.js', 'sound-dsp.js', 'sound.js']) {
    assert.ok(marked.includes(needed), needed);
  }
});

// ── Strikes ──────────────────────────────────────────────────────────────

function storm({ seed = 4, seconds = 60, passes = 2, ...options } = {}) {
  const misty = getWorldPlace('misty-mountains'), ground = createWeatherGround();
  const eye = { x: misty.x - 6800, y: 4400, z: misty.z + 4200 }, facing = { x: 0.8, z: -0.6 };
  const strikes = [];
  const director = createWeatherDirector({ seed, ...options, aim(strike, at, towards, random) {
    ground.move(at.x, at.y, at.z);
    Object.assign(strike, ground.peakAhead(towards, random), { distance: 3000 });
  } });
  director.set({ mode: 'storm', seconds, calm: 3 });
  play(director, passes * (seconds + 3), (s) => {
    for (const { time, x, y, z } of s.struck) strikes.push({ time, x, y, z });
  }, { eye, facing });
  return strikes;
}

test('a seed repeats its strikes exactly, and another seed does not', () => {
  const first = storm(), again = storm(), other = storm({ seed: 5 });
  assert.ok(first.length >= 8, `${first.length} strikes in two storms`);
  assert.deepEqual(again, first);
  assert.notDeepEqual(other, first);
  for (let i = 1; i < first.length; i++) {
    assert.ok(first[i].time - first[i - 1].time >= STRIKE_GAP - 1e-6, `${first[i].time - first[i - 1].time} s apart`);
  }
});

test('no second of any storm holds more than two flashes, and the sky lights once per strike', () => {
  for (const seed of [4, 11, 23]) for (const seconds of [24, 90]) {
    const hz = 240, peaks = { bolt: [], glow: [] };
    const director = createWeatherDirector({ seed, aim: far });
    director.set({ mode: 'storm', seconds, calm: 1 });
    const tracks = { bolt: { low: 0, high: 0, rising: false }, glow: { low: 0, high: 0, rising: false } };
    let count = 0;
    play(director, 2 * (seconds + 1), (s, t) => {
      count += s.struck.length;
      const light = { bolt: s.strike?.bolt ?? 0, glow: s.glow };
      for (const [name, track] of Object.entries(tracks)) {
        const value = light[name];
        // A flash is a rise of a twentieth of full light after a fall of as much.
        if (track.rising) {
          if (value > track.high) track.high = value;
          else if (value < track.high - 0.05) { peaks[name].push(t); track.rising = false; track.low = value; }
        } else if (value < track.low) track.low = value;
        else if (value > track.low + 0.05) { track.rising = true; track.high = value; }
      }
    }, { hz });
    const label = `seed ${seed}, ${seconds} s`;
    assert.ok(count >= 6, label);
    for (const times of Object.values(peaks)) for (const t of times) {
      assert.ok(times.filter((u) => u >= t && u < t + 1).length <= 2, `${label}: more than two flashes after ${t.toFixed(2)} s`);
    }
    assert.ok(peaks.glow.length <= count, `${label}: ${peaks.glow.length} rises for ${count} strikes`);
    assert.ok(peaks.glow.length >= count * 0.8, label);
  }
});

test('the light on sky and land rises once and then only falls', () => {
  let last = 0, falling = false;
  for (let age = -0.1; age < 2.5; age += 1 / 480) {
    const { glow, bolt, returnStroke } = flashAt(age, 1);
    assert.ok(glow >= 0 && glow <= 1 && bolt <= 1 && returnStroke <= 1);
    if (glow < last - 1e-9) falling = true;
    else if (falling) assert.ok(glow <= last + 1e-9, `rose again at ${age}`);
    last = glow;
  }
  assert.equal(flashAt(2.4, 1).glow, 0);
});

test('calm light draws no flash at all, while the thunder still knows when to sound', () => {
  const director = createWeatherDirector({ calmLight: true, aim: far });
  director.set({ mode: 'storm', seconds: 24 });
  let heard = 0;
  play(director, 26, (s) => {
    heard += s.struck.length;
    assert.equal(s.strike, null);
    assert.equal(s.glow, 0);
  });
  assert.ok(heard >= 4);
});

// ── The front ────────────────────────────────────────────────────────────

test('a front gusts, falls quiet, pours, clears and leaves the sky as it was', () => {
  const director = createWeatherDirector({ aim: far });
  director.set({ mode: 'storm', seconds: 60, calm: 10 });
  const frames = [];
  play(director, 64, (s, t) => frames.push({ t, gust: s.gust, speed: s.speed, rain: s.rain, cover: s.cover, mist: s.mist, dark: s.dark }));
  const gust = frames.find((f) => f.gust > 0.5), pour = frames.find((f) => f.rain > 0.3);
  assert.ok(gust && pour && gust.t < pour.t);
  assert.equal(gust.rain, 0, 'the wind arrives dry');
  const between = frames.filter((f) => f.t > gust.t && f.t < pour.t);
  const lull = between.reduce((a, b) => (b.speed < a.speed ? b : a));
  assert.ok(lull.speed < gust.speed * 0.5 && lull.rain < 0.05, 'a lull before the rain');
  const heaviest = Math.max(...frames.map((f) => f.rain));
  assert.ok(heaviest > 0.8);
  const ended = frames.findLast((f) => f.rain > 0.05);
  assert.ok(ended.t < 55, 'the rain passes before the front does');
  assert.ok(frames.some((f) => f.t > ended.t && f.mist > 0.2), 'mist follows the rain');
  const last = frames.at(-1);
  assert.ok(last.cover < 0.02 && last.dark < 0.02 && last.rain === 0, 'the sky is handed back');
  for (let i = 1; i < frames.length; i++) {
    assert.ok(Math.abs(frames[i].cover - frames[i - 1].cover) < 0.05, 'and nothing in it jumps');
  }
  play(director, 16);
  assert.ok(director.state.front, 'another front follows the pause');
});

test('the rain crosses the land: upwind ground is soaked before the viewer, downwind ground after', () => {
  const director = createWeatherDirector({ aim: far });
  director.set({ mode: 'storm', seconds: 60 });
  const first = {};
  play(director, 60, (s, t) => {
    const front = director.passage;
    if (!front || !s.front) return;
    const { axisX, axisZ } = s.front;
    for (const [name, d] of [['upwind', -2000], ['here', 0], ['downwind', 2000]]) {
      if (first[name] === undefined && front.sample(t, EYE.x + d * axisX, EYE.z + d * axisZ).rain > 0.3) first[name] = t;
    }
    // It comes from ahead of the viewer.
    assert.ok(axisX * NORTH.x + axisZ * NORTH.z < -0.6);
  });
  assert.ok(first.upwind < first.here && first.here < first.downwind, JSON.stringify(first));
});

test('a held front stays where it was put, and instant weather needs no build-up', () => {
  const director = createWeatherDirector({ aim: far });
  director.set({ mode: 'storm', hold: 14, instant: true });
  play(director, 1);
  const { rain } = director.state;
  assert.ok(rain > 0.8);
  let struck = 0;
  play(director, 20, (s) => { struck += s.struck.length; assert.ok(Math.abs(s.front.phase - 14) < 1e-6); });
  assert.equal(struck, 0, 'a held storm does not fire by itself');
  assert.ok(Math.abs(director.state.rain - rain) < 0.05);
  director.set({ strike: { target: 'peak', age: 0.02 } });
  play(director, 0.5, (s) => assert.ok(s.strike.bolt > 0.5 && s.glow > 0));
  director.set({ mode: 'snow', hold: null, strike: null, instant: true });
  director.advance(1 / 60, EYE, NORTH);
  assert.ok(director.state.snow > 0.7 && director.state.rain < 0.01);
});

test('Off costs nothing and stays Off', () => {
  const director = createWeatherDirector({ aim: far });
  for (const mode of ['rain', 'snow', 'storm']) {
    director.set({ mode, seconds: 24 });
    play(director, 12);
    assert.ok(director.state.live);
    director.set({ mode: 'off' });
    play(director, 20);
    const s = director.state;
    assert.equal(s.live, false, mode);
    assert.deepEqual([s.rain, s.snow, s.glow, s.mist, s.wetness, s.front, s.strike], [0, 0, 0, 0, 0, null, null], mode);
    const { time } = s;
    play(director, 1);
    assert.equal(s.time, time, 'nothing runs');
  }
  assert.equal(createWeatherDirector().state.live, false);
});

test('changing from one weather to another eases across without a jump', () => {
  for (const [from, next] of [['storm', 'off'], ['storm', 'rain'], ['storm', 'snow'], ['rain', 'storm'], ['snow', 'storm'], ['snow', 'rain']]) {
    const director = createWeatherDirector({ aim: far });
    director.set({ mode: from, seconds: 40 });
    play(director, 20);
    const before = director.state;
    assert.ok(before.cover > 0.9);
    let last = { cover: before.cover, cloud: before.cloud, dark: before.dark, rain: before.rain, windX: before.windX };
    director.set({ mode: next });
    play(director, 14, (s) => {
      for (const key of Object.keys(last)) {
        // Cloud is a target that only matters where there is cover.
        if (key === 'cloud' && s.cover < 0.05) continue;
        assert.ok(Math.abs(s[key] - last[key]) < (key === 'windX' ? 1.2 : 0.06), `${from} to ${next}: ${key} jumped from ${last[key].toFixed(2)} to ${s[key].toFixed(2)}`);
      }
      last = { cover: s.cover, cloud: s.cloud, dark: s.dark, rain: s.rain, windX: s.windX };
    });
    assert.equal(!!director.state.front, next === 'storm', next);
  }
});

// ── Ground ───────────────────────────────────────────────────────────────

const PLACES = ['edoras', 'shire', 'misty-mountains', 'helms-deep'];

test('weather ground is the near terrain mesh, triangle for triangle', () => {
  for (const id of PLACES) {
    const place = getWorldPlace(id), cx = Math.round(place.x / 384) * 384, cz = Math.round(place.z / 384) * 384;
    const { positions, indices, step, half } = buildMiddleEarthTerrain({ cx, cz, alt: 60, half: 16, renderDistM: 12000 });
    assert.equal(step, 24);
    const ground = createWeatherGround(), random = weatherRandom(7);
    ground.move(cx, sampleMiddleEarth(cx, cz).y + 2, cz);
    let checked = 0;
    for (let t = 0; t < indices.length && checked < 500; t += 3) {
      if (random() > 0.4) continue;
      const [a, b, c] = [indices[t], indices[t + 1], indices[t + 2]].map((i) => positions.subarray(3 * i, 3 * i + 3));
      // Only whole cells of the innermost ring: the outer rim is stitched to coarser ground.
      if ([a, b, c].some((p) => Math.max(Math.abs(p[0] - cx), Math.abs(p[2] - cz)) > (half - 1) * step)) continue;
      let u = random(), v = random();
      if (u + v > 1) { u = 1 - u; v = 1 - v; }
      const at = [0, 1, 2].map((k) => a[k] + (b[k] - a[k]) * u + (c[k] - a[k]) * v);
      assert.ok(Math.abs(ground.groundAt(at[0], at[2]) - at[1]) < 0.01, `${id}: ${ground.groundAt(at[0], at[2])} against ${at[1]}`);
      checked++;
    }
    assert.ok(checked > 300, `${id}: ${checked}`);
  }
});

/** Runs the falling field over real ground and returns where drops landed. */
function fall(ground, eye, weather, seconds = 2.5) {
  ground.move(eye.x, eye.y, eye.z);
  const field = createPrecipitationField({ quality: 'high', seed: 3, groundAt: ground.groundAt, roofAt: ground.roofAt });
  const hits = [];
  let airborne = 0;
  for (let i = 0; i < seconds * 60; i++) {
    const stats = field.update(eye, { time: i / 60, rain: 0, snow: 0, windX: 2, windZ: -1, wind: 0.6, wetness: 0.6, season: 2, ...weather }, 1 / 60);
    for (const layer of [field.rain, field.snow]) for (const p of layer.slots) {
      if (!p.alpha) continue;
      airborne++;
      const floor = Math.max(ground.groundAt(p.x, p.z), ground.roofAt(p.x, p.z) ?? -Infinity);
      assert.ok(p.y >= floor - 1e-6, `a drop is ${(floor - p.y).toFixed(2)} m under the surface`);
    }
    for (let k = 0; k < stats.impacts; k++) hits.push({ ...field.impacts[k] });
  }
  return { hits, airborne };
}

/** A standing place near a landmark where the ground climbs between `low` and `high` metres per metre. */
function slope(ground, id, low, high) {
  const place = getWorldPlace(id), random = weatherRandom(2);
  for (let i = 0; i < 4000; i++) {
    const x = place.x + 4000 * (random() - 0.5), z = place.z + 4000 * (random() - 0.5);
    const steep = Math.hypot(ground.surface(x + 14, z) - ground.surface(x - 14, z), ground.surface(x, z + 14) - ground.surface(x, z - 14)) / 28;
    if (steep >= low && steep <= high) return { x, y: ground.surface(x, z) + 1.8, z };
  }
  assert.fail(`no such slope near ${id}`);
}

test('rain and snow land on real ground in Rohan, the Shire and on a mountainside', () => {
  for (const [id, low, high] of [['edoras', 0, 0.1], ['shire', 0, 0.2], ['misty-mountains', 0.3, 0.6], ['helms-deep', 0.25, 0.5]]) {
    const ground = createWeatherGround(), eye = slope(ground, id, low, high);
    for (const weather of [{ rain: 0.8 }, { snow: 0.8 }]) {
      const { hits, airborne } = fall(ground, eye, weather);
      assert.ok(airborne > 1000 && hits.length > 100, `${id}: ${hits.length} contacts`);
      for (const hit of hits) {
        assert.ok(Math.abs(hit.y - ground.surface(hit.x, hit.z)) < 0.03, id);
        assert.equal(hit.snow, 'snow' in weather);
      }
    }
  }
});

test('high over the land there is falling water and nothing to hit', () => {
  const { x, z } = getWorldPlace('shire'), ground = createWeatherGround();
  const { hits, airborne } = fall(ground, { x, y: ground.surface(x, z) + 300, z }, { rain: 0.8 }, 1);
  assert.equal(ground.groundAt(x, z), NOWHERE);
  assert.ok(airborne > 1000);
  assert.equal(hits.length, 0);
});

test('rain turns to snow on the Misty Mountains and stays rain in the Shire', () => {
  const peak = getWorldPlace('misty-mountains'), shire = getWorldPlace('shire'), rohan = getWorldPlace('edoras');
  assert.equal(snowShareAt(peak.x, 4400, peak.z), 1);
  assert.equal(snowShareAt(shire.x, shire.y + 300, shire.z), 0);
  assert.equal(snowShareAt(rohan.x, rohan.y, rohan.z), 0);
  let last = 0;
  for (let y = 0; y <= 3000; y += 50) {
    const share = snowShareAt(peak.x, y, peak.z);
    assert.ok(share >= last);
    last = share;
  }
  const director = createWeatherDirector({ snowShare: snowShareAt });
  director.set({ mode: 'rain', instant: true });
  director.advance(1 / 60, { x: shire.x, y: 300, z: shire.z }, NORTH);
  assert.ok(director.state.rain > 0.4 && director.state.snow === 0);
  director.advance(1 / 60, { x: peak.x, y: 4400, z: peak.z }, NORTH);
  assert.ok(director.state.rain === 0 && director.state.snow > 0.4);
});

const TOWER = { half: 22.99, height: 165, ledgeY: 33, balconyZ: 27.29, balconyHalf: 8 };

test('nothing falls inside the tower, and the balcony catches its own rain', () => {
  const ground = createWeatherGround({ tower: TOWER, sample: (x, z, out = {}) => Object.assign(out, { y: -30, isWater: false }) });
  const door = { x: 0, y: TOWER.ledgeY + 1.7, z: 21.5 };
  assert.equal(ground.indoors(door.x, door.y, door.z), 1);
  assert.equal(ground.indoors(0, TOWER.ledgeY + 1.7, 25.5), 0);
  assert.equal(ground.indoors(0, 1.7, 80), 0);
  ground.move(door.x, door.y, door.z);
  const field = createPrecipitationField({ quality: 'high', seed: 3, groundAt: ground.groundAt, roofAt: ground.roofAt });
  let outside = 0, splashes = 0;
  for (let i = 0; i < 150; i++) {
    const stats = field.update(door, { time: i / 60, rain: 1, windX: 1, windZ: -3, wind: 0.8, wetness: 0.8, season: 2 }, 1 / 60);
    for (const p of field.rain.slots) if (p.alpha) {
      const inside = Math.max(Math.abs(p.x), Math.abs(p.z)) < TOWER.half;
      assert.ok(!inside || p.y > TOWER.ledgeY + 20, `a drop at ${p.x.toFixed(1)}, ${p.y.toFixed(1)}, ${p.z.toFixed(1)} is in the chamber`);
      if (!inside) outside++;
    }
    for (let k = 0; k < stats.impacts; k++) {
      const hit = field.impacts[k];
      if (Math.abs(hit.x) < TOWER.balconyHalf && hit.z < TOWER.balconyZ) { assert.equal(hit.y, TOWER.ledgeY); splashes++; }
    }
  }
  assert.ok(outside > 1000, 'it can be seen falling beyond the door');
  assert.ok(splashes > 20, 'and lands on the balcony');
});

test('the caverns are dry and their open shafts swallow the rain', () => {
  const pit = CAVERN_PITS[0];
  const ground = createWeatherGround({ openAt: (x, z) => !isPointClearOfCaverns(x, z, 0) });
  assert.equal(ground.indoors(pit.x, -12, pit.z), 2);
  assert.equal(ground.indoors(pit.x, 2, pit.z), 0);
  ground.move(pit.x, 3, pit.z);
  assert.equal(ground.groundAt(pit.x, pit.z), NOWHERE);
  assert.equal(ground.groundAt(pit.x + 160, pit.z - 110) === NOWHERE, !isPointClearOfCaverns(pit.x + 160, pit.z - 110, 0));
  const { hits } = fall(ground, { x: pit.x, y: 3, z: pit.z }, { rain: 1 }, 1.5);
  for (const hit of hits) assert.ok(isPointClearOfCaverns(hit.x, hit.z, 0), 'a splash hangs over a shaft');
});

// ── Targets ──────────────────────────────────────────────────────────────

test('strikes seek summits ahead of the viewer', () => {
  for (const id of ['misty-mountains', 'helms-deep', 'edoras']) {
    const { x, z } = getWorldPlace(id), ground = createWeatherGround(), random = weatherRandom(21);
    ground.move(x, ground.surface(x, z) + 200, z);
    for (let i = 0; i < 12; i++) {
      const facing = { x: Math.sin(i), z: Math.cos(i) };
      const peak = ground.peakAhead(facing, random, { near: 800, far: 5000, spread: 1.2 });
      assert.ok(Math.abs(peak.y - ground.surface(peak.x, peak.z)) < 1e-6);
      // On the plains a rise of a few metres is all there is. In the mountains it must be a real summit.
      let around = 0;
      const heading = Math.atan2(facing.x, facing.z);
      for (let k = 0; k < 40; k++) {
        const a = id === 'edoras' ? heading + 1.2 * (random() - 0.5) : k, d = id === 'edoras' ? 800 + 4200 * Math.sqrt(random()) : 300;
        const [ox, oz] = id === 'edoras' ? [x, z] : [peak.x, peak.z];
        around += ground.surface(ox + d * Math.sin(a), oz + d * Math.cos(a)) / 40;
      }
      assert.ok(peak.y > around, `${id}: ${peak.y.toFixed(0)} m beside ${around.toFixed(0)} m`);
      const dx = peak.x - x, dz = peak.z - z, d = Math.hypot(dx, dz);
      assert.ok(d > 500 && d < 5400);
      assert.ok((dx * facing.x + dz * facing.z) / d > 0.7, 'ahead');
    }
  }
});

test('Orthanc offers the tips of its four pinnacles', () => {
  const tower = new THREE.Group(), material = new THREE.MeshBasicMaterial();
  const shaft = new THREE.Mesh(new THREE.BoxGeometry(40, 120, 40), material);
  shaft.position.y = 60;
  tower.add(shaft);
  const wanted = [[-9, 161, -8], [10, 165, -9], [-8, 163, 9], [9, 158, 10]];
  for (const [x, y, z] of wanted) {
    const spike = new THREE.Mesh(new THREE.ConeGeometry(2, 40, 8), material);
    spike.position.set(x, y - 20, z);
    tower.add(spike);
  }
  const hidden = new THREE.Mesh(new THREE.BoxGeometry(2, 400, 2), material);
  hidden.position.set(5, 200, 5);
  hidden.visible = false;
  tower.add(hidden);
  const tips = pinnacleTips(tower);
  assert.equal(tips.length, 4);
  for (const [x, y, z] of wanted) {
    assert.ok(tips.some((tip) => Math.hypot(tip.x - x, tip.y - y, tip.z - z) < 0.01), `${x}, ${y}, ${z}`);
  }
});

test('hollows are lower than the land around them', () => {
  const { x, z } = getWorldPlace('edoras'), ground = createWeatherGround();
  const found = ground.hollows(x, z, 2700, weatherRandom(5), 60);
  assert.equal(found.length, 60);
  const mean = found.reduce((sum, h) => sum + h.depth, 0) / found.length;
  assert.ok(mean > 0 && found[0].depth >= found.at(-1).depth);
  for (const h of found) assert.ok(Math.hypot(h.x - x, h.z - z) <= 2700);
});

test('sharing the snow line left the painted snow where it was', () => {
  // Sampled before snowLineAt() was split out of sampleMiddleEarth().
  for (const [x, z, snow] of [
    [-198857.4, -154377.9, 0.488302], [-149154.3, -242016.5, 0.703748], [-117732.8, -229390.6, 0.827383],
    [-65744.5, -228647.9, 0.258696], [-37179.5, -242759.2, 0.772839], [-4615.4, 21642, 0.081026],
    [5668, -63768.5, 0.588824], [9095.8, -130611.5, 0.228855], [14237.5, -63768.5, 0.81126],
    [22807, -164033, 0.324581], [74224, 56548.9, 0.449505], [122213.2, -195226.4, 0.696652],
  ]) assert.ok(Math.abs(sampleMiddleEarth(x, z, {}).snow - snow) < 1e-6, `${x}, ${z}`);
});
