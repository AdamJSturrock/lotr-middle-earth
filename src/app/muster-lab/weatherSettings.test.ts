import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  DEFAULT_WEATHER, WEATHER_OPTIONS, isWeatherMode, readWeatherParam, writeWeatherParam,
} from './weatherSettings';
import { WEATHER_MODES } from '../../../public/crossing/weatherDirector.mjs';

test('HUD weather choices mirror the engine and start Off', () => {
  assert.deepEqual(WEATHER_OPTIONS.map((o) => o.id), [...WEATHER_MODES]);
  assert.equal(DEFAULT_WEATHER, 'off');
  assert.equal(WEATHER_OPTIONS[0].id, DEFAULT_WEATHER);
  for (const { id, label, title } of WEATHER_OPTIONS) assert.ok(isWeatherMode(id) && label && title);
});

test('weather restores from the URL with a safe fallback', () => {
  assert.equal(readWeatherParam(''), 'off');
  assert.equal(readWeatherParam('?weather=storm'), 'storm');
  assert.equal(readWeatherParam('?place=shire&weather=Snow'), 'snow');
  assert.equal(readWeatherParam(new URLSearchParams('weather=rain')), 'rain');
  for (const bad of ['?weather=', '?weather=hail', '?weather=constructor', '?Weather=rain']) {
    assert.equal(readWeatherParam(bad), 'off', bad);
  }
});

test('weather persists beside other parameters, round-trips, and Off leaves a clean link', () => {
  const url = new URL('https://example.test/muster-lab?place=edoras&sky=night&water=sierra');
  for (const { id } of WEATHER_OPTIONS) {
    writeWeatherParam(url, id);
    assert.equal(readWeatherParam(url.search), id);
    assert.equal(url.searchParams.get('place'), 'edoras');
    assert.equal(url.searchParams.get('sky'), 'night');
    assert.equal(url.searchParams.get('water'), 'sierra');
  }
  writeWeatherParam(url, 'storm');
  writeWeatherParam(url, 'off');
  assert.equal(url.search, '?place=edoras&sky=night&water=sierra');
});
