import { test } from 'node:test';
import assert from 'node:assert/strict';
import { EVERY_UNITS, armies, everyArmy, horde, roster, unitCounts, unitOf, units } from '../../../public/crossing/armyUnits.mjs';
import { crossingAssetUrl } from '../../../public/crossing/crossingAssets.mjs';
import { everyUnit } from '../../../public/crossing/everyUnit.mjs';

test('a march is the horde, mixed in its shares', () => {
  const count = 100_000, counts = unitCounts(count, count / 2, false);
  assert.deepEqual(roster(false), horde.map(([key]) => key));
  assert.equal(counts.reduce((a, b) => a + b, 0), count);
  horde.forEach(([key, share], k) => assert.ok(Math.abs(counts[k] / count * 100 - share) < 1, `${key}: ${counts[k]}`));
});

test('in a battle the north is the horde and the south the men at arms', () => {
  const count = 20_000, perSide = count / 2;
  const keys = roster(true);
  for (let id = 0; id < count; id++) {
    const unit = keys[unitOf(id, perSide, true)];
    assert.equal(unit === 'human', id >= perSide, `soldier ${id} is ${unit}`);
  }
  // A soldier of the horde is the same unit whether he marches or fights.
  for (let id = 0; id < perSide; id++) assert.equal(unitOf(id, perSide, true), unitOf(id, perSide, false));
  assert.deepEqual(unitCounts(count, perSide, true).slice(-1), [perSide]);
});

test('every unit names its file, its three clips, its height and its colour', () => {
  const musterFiles = new Map([
    ['uruk', 'uruk_pikeman'], ['uruk_banner', 'uruk_banner'],
    ['uruk_sword', 'uruk_swordsman'], ['uruk_torch', 'uruk_torchbearer'],
  ]);
  for (const [key, unit] of Object.entries(units)) {
    const musterFile = musterFiles.get(key);
    if (musterFile) assert.equal(unit.url, crossingAssetUrl(`models/${musterFile}.glb`), key);
    else assert.match(unit.url, /^https:\/\/(assets\.shardsofstone\.com\/assets|threejs\.org\/examples)\/models\/.+\.glb$/, key);
    assert.deepEqual(Object.keys(unit.clips).sort(), ['fall', 'strike', 'walk'], key);
    assert.ok(unit.height > 1 && unit.height < 3, key);
    assert.ok(unit.colour === null || Number.isInteger(unit.colour), key);
  }
});

test('the three.js soldiers march alone and fight soldiers in the host colour', () => {
  assert.deepEqual(roster(false, 'soldiers'), ['soldier']);
  assert.deepEqual(roster(true, 'soldiers'), ['soldier', 'soldierHost']);
  assert.deepEqual(unitCounts(1000, 500, true, 'soldiers'), [500, 500]);
  for (const set of Object.keys(armies) as Array<keyof typeof armies>) {
    for (const key of roster(true, set)) assert.ok(key in units, `${set}: ${key}`);
  }
});

test('the Every-unit army marches every unit it takes, in equal shares', () => {
  const count = 200_000, keys = roster(false, 'every'), counts = unitCounts(count, count / 2, false, 'every');
  assert.equal(keys.length, EVERY_UNITS);
  assert.equal(new Set(keys).size, keys.length);
  counts.forEach((n, k) => assert.ok(Math.abs(n / count * keys.length - 1) < 0.12, `${keys[k]}: ${n}`));
});

test('in an Every-unit battle each side is its own races, and every unit has a side', () => {
  const count = 40_000, perSide = count / 2, keys = roster(true, 'every');
  const { horde, host } = armies.every;
  assert.equal(horde.length + host.length, EVERY_UNITS);
  for (let id = 0; id < count; id++) {
    const k = unitOf(id, perSide, true, 'every');
    assert.equal(k >= horde.length, id >= perSide, `soldier ${id} is ${keys[k]}`);
  }
  const counts = unitCounts(count, perSide, true, 'every');
  assert.ok(counts.every((n) => n > 0));
  assert.equal(counts.slice(horde.length).reduce((a, b) => a + b, 0), perSide);
});

test('every listed unit is unique, and its variants are the clips it does not use first', () => {
  const ids = everyUnit.map(([path]) => path.split('/')[2]);
  assert.equal(new Set(ids).size, ids.length);
  for (const [path, , walk, strikes, falls, ownClips] of everyUnit) {
    const unit = units[path.split('/')[2]];
    assert.match(path, /^[a-z_]+\/units\/[a-z_0-9]+$/);
    assert.equal(unit.clips.walk, walk);
    assert.deepEqual([unit.clips.strike, ...unit.variants.strike], strikes);
    assert.deepEqual([unit.clips.fall, ...unit.variants.fall], falls);
    assert.equal(!!unit.clipsUrl, !!ownClips, path);
    assert.ok(strikes.length >= 1 && strikes.length <= 3 && falls.length >= 1 && falls.length <= 3, path);
  }
  // A smaller army takes the front of the list.
  assert.deepEqual(everyArmy(8).march.map(([id]) => id), ids.slice(0, 8));
});
