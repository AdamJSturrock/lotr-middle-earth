import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  DEFAULT_WATER, WATER_CLARITY_PCT, WATER_STYLE_OPTIONS, WATER_WIND_PCT,
  clarityPct, isDefaultWater, readWaterParams, windPct, withWater, writeWaterParams,
} from './waterSettings';
import { WATER_DEFAULTS, WATER_LIMITS, WATER_STYLES } from '../../../public/crossing/sierraWater.mjs';

test('HUD water ranges mirror the engine', () => {
  assert.deepEqual(WATER_STYLE_OPTIONS.map((o) => o.id), [...WATER_STYLES]);
  assert.deepEqual([WATER_CLARITY_PCT.min / 100, WATER_CLARITY_PCT.max / 100], [...WATER_LIMITS.clarity]);
  assert.deepEqual([WATER_WIND_PCT.min / 100, WATER_WIND_PCT.max / 100], [...WATER_LIMITS.wind]);
  assert.deepEqual(DEFAULT_WATER, { ...WATER_DEFAULTS });
  assert.equal(WATER_STYLE_OPTIONS.find((o) => o.id === 'sierra')?.label, 'Sierra');
});

test('water settings restore from the URL with safe fallbacks', () => {
  assert.deepEqual(readWaterParams(''), DEFAULT_WATER);
  assert.deepEqual(readWaterParams('?water=sierra&clarity=120&wind=60'), { style: 'sierra', clarity: 1.2, wind: 0.6 });
  assert.deepEqual(readWaterParams('?water=lava&clarity=abc&wind=900'), { style: 'original', clarity: 1, wind: 1.5 });
  assert.deepEqual(readWaterParams('?water=sierra&clarity=&wind=-5'), { style: 'sierra', clarity: 1, wind: 0 });
  assert.deepEqual(readWaterParams(new URLSearchParams('clarity=10')), { style: 'original', clarity: 0.4, wind: 1 });
});

test('water settings persist alongside other parameters and round-trip', () => {
  const url = new URL('https://example.test/muster-lab?count=250000&torchDensity=2');
  const look = withWater(DEFAULT_WATER, { style: 'sierra', clarityPct: 135, windPct: 40 });
  writeWaterParams(url, look);
  assert.equal(url.searchParams.get('water'), 'sierra');
  assert.equal(url.searchParams.get('clarity'), '135');
  assert.equal(url.searchParams.get('wind'), '40');
  assert.equal(url.searchParams.get('count'), '250000');
  assert.equal(url.searchParams.get('torchDensity'), '2');
  assert.deepEqual(readWaterParams(url.search), look);

  writeWaterParams(url, withWater(look, { style: 'original', clarityPct: 100, windPct: 100 }));
  assert.equal(url.searchParams.has('water'), false, 'restoring the original look cleans the URL');
  assert.equal(url.searchParams.has('clarity'), false);
  assert.equal(url.searchParams.has('wind'), false);
  assert.equal(url.searchParams.get('count'), '250000');
});

test('partial water updates keep the other values', () => {
  const base = { style: 'sierra' as const, clarity: 1.25, wind: 0.5 };
  assert.deepEqual(withWater(base, { windPct: 80 }), { style: 'sierra', clarity: 1.25, wind: 0.8 });
  assert.deepEqual(withWater(base, { clarityPct: 999 }), { style: 'sierra', clarity: 1.6, wind: 0.5 });
  assert.deepEqual(withWater(base, { style: 'original' }), { style: 'original', clarity: 1.25, wind: 0.5 });
  assert.equal(clarityPct(base), 125);
  assert.equal(windPct(base), 50);
  assert.equal(isDefaultWater(DEFAULT_WATER), true);
  assert.equal(isDefaultWater({ ...DEFAULT_WATER, wind: 0.95 }), false);
});
