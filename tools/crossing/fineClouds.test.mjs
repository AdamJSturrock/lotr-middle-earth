import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { hasReference } from './buildAllWeatherSky.mjs';
import { OUTPUT, buildFineClouds } from './buildFineClouds.mjs';
import { finePasses } from '../../public/crossing/fineCloudsWgsl.mjs';
import { fineInputs, fineShare } from '../../public/crossing/fineClouds.mjs';

const root = resolve(import.meta.dirname, '../../public/crossing');
const muster = readFileSync(join(root, 'muster.mjs'), 'utf8');

/** The night value of the sky key at an hour in ENV_TOD_KEYS. */
function nightAt(hour) {
  const key = muster.slice(muster.indexOf(`h: ${hour.toFixed(1)},`));
  return Number(/night: ([\d.]+)/.exec(key)[1]);
}

test('the committed cloud shaders match a fresh build', { skip: !hasReference() && 'no AllWeatherJS checkout' }, async () => {
  assert.equal(await buildFineClouds(), readFileSync(OUTPUT, 'utf8'));
});

test('every shader input has a value and nothing is left over', () => {
  const supplied = new Set(Object.keys(fineInputs()));
  const images = new Set(['cloudNoise', 'weatherFieldMap', 'presentFrame', 'previousFrame']);
  const read = new Set();
  for (const [name, pass] of Object.entries(finePasses)) {
    assert.ok(pass.wgsl.trim().startsWith(`fn weather_${name}(`), name);
    for (const { name: key } of pass.controls) { read.add(key); assert.ok(supplied.has(key), `${name} reads ${key}`); }
    for (const { name: key } of pass.images) assert.ok(images.has(key), `${name} samples ${key}`);
  }
  assert.deepEqual([...supplied].filter((key) => !read.has(key)), []);
});

test('the finer deck belongs to dawn, noon and dusk, and the night keeps its own', () => {
  for (const hour of [6.2, 8.5, 12.5, 16.4, 18.6]) assert.equal(fineShare(nightAt(hour)), 1, `${hour}h`);
  for (const hour of [4.8, 20.1, 22.5]) assert.equal(fineShare(nightAt(hour)), 0, `${hour}h`);
  let last = 1;
  for (let night = 0; night <= 1.0001; night += 0.05) {
    assert.ok(fineShare(night) <= last, 'fades one way');
    last = fineShare(night);
  }
});

test('the LOTR sky and the film never reach the finer clouds', () => {
  const body = muster.slice(muster.indexOf('function drawFineClouds('), muster.indexOf('// Live Environment state: defaults to exact'));
  assert.match(body, /exploring && fineWanted && !\(envState\.mode === 'lotr' && !envState\.cycle\)/);
  assert.match(muster, /drawFineClouds\(!filmed, frameDt\)/);
  // Only a lazy import, so a page that never leaves the LOTR sky never fetches them.
  assert.equal(muster.match(/fineClouds\.mjs/g).length, 1);
  assert.match(muster, /import\('\.\/fineClouds\.mjs'\)/);
});

test('Three.js comes only from the vendored bundle', () => {
  const source = readFileSync(join(root, 'fineClouds.mjs'), 'utf8');
  for (const [, from] of source.matchAll(/from '([^']+)'/g)) assert.ok(from.startsWith('.'), from);
});
