import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, readdirSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { OUTPUT, buildSkyWgsl, hasReference } from './buildAllWeatherSky.mjs';
import { skyPasses } from '../../public/crossing/skyAllWeatherWgsl.mjs';
import { THREE } from '../../public/vendor/crossing-cf7c979f.mjs';
import { skyColours, skyUniforms, volumeLevels } from '../../public/crossing/skyAllWeather.mjs';

const CROSSING = resolve(import.meta.dirname, '../../public/crossing');

test('the committed WGSL is what the reviewed checkout gives', { skip: !hasReference() && 'no AllWeatherJS checkout' }, async () => {
  assert.equal(readFileSync(OUTPUT, 'utf8'), await buildSkyWgsl());
});

test('every input the shaders bind has a value here', () => {
  // Textures, the shade map's frame and the per-pass history values are added when the sky is built.
  const supplied = new Set([...Object.keys(skyUniforms()), 'cameraWorld', 'weatherFieldMap', 'cloudNoise', 'daylightAir',
    'cloudShadeMap', 'cloudAxisU', 'cloudAxisV', 'cloudCentre', 'cloudStrength', 'cloudAir', 'sunAcross', 'sunVertical', 'shadeTaps',
    'presentFrame', 'previousFrame', 'toPrevious', 'oldLens', 'oldOffset', 'moved', 'previousBasis', 'scaledView', 'retention', 'scale',
    'skyTexture', 'toSky', 'skyToWorld', 'correctView']);
  assert.deepEqual(Object.keys(skyPasses), ['shadow', 'trace', 'resolve', 'display']);
  const source = readFileSync(join(CROSSING, 'skyAllWeather.mjs'), 'utf8');
  for (const [pass, { controls, images, wgsl }] of Object.entries(skyPasses)) {
    assert.match(wgsl.trim(), new RegExp(`^fn weather_${pass}\\(`));
    for (const { name } of [...controls, ...images]) {
      assert.ok(supplied.has(name), `${pass} reads ${name}`);
      assert.match(source, new RegExp(`\\b${name}\\b`), `skyAllWeather.mjs supplies ${name}`);
    }
  }
});

test('no file of the sky imports Three.js or a transpiler by name', () => {
  const walk = (dir) => readdirSync(dir, { withFileTypes: true }).flatMap((e) => e.isDirectory() ? walk(join(dir, e.name)) : [join(dir, e.name)]);
  const files = [...walk(join(CROSSING, 'allweather')).filter((f) => f.endsWith('.js')), join(CROSSING, 'skyAllWeather.mjs'), join(CROSSING, 'skyAllWeatherWgsl.mjs')];
  assert.ok(files.length > 10);
  for (const file of files) {
    const text = readFileSync(file, 'utf8');
    assert.doesNotMatch(text, /(?:from|import)\s*\(?\s*['"]three(?:['"/])/, file);
    assert.doesNotMatch(text, /GLSLDecoder|WGSLEncoder/, file);
  }
});

test('the noise volume keeps its mean through every mipmap level', () => {
  const width = 12, data = new Uint8Array(2 * width ** 3).map((_, i) => (i * 73 + 11) % 256);
  const levels = volumeLevels({ data, width, height: width, depth: width });
  assert.deepEqual(levels.map((l) => l.width), [12, 6, 3, 1]);
  const mean = (l, c) => { let sum = 0; for (let i = c; i < l.data.length; i += 2) sum += l.data[i]; return sum / (l.data.length / 2); };
  for (const c of [0, 1]) assert.ok(Math.abs(mean(levels[0], c) - levels.at(-1).data[c]) < 1.5);
});

test("this world's sun and night drive the library's colours", () => {
  const colours = () => ({ horizon: new THREE.Color(), tint: new THREE.Color() });
  const at = (y, night, more = {}) => skyColours({ sun: { y }, moon: { y: night > 0.5 ? 0.4 : 0.3 }, night, clouds: 0.3, rain: 0, snow: 0, storm: 0, haze: 0, ...more }, colours());
  const light = ({ horizon: c }) => 0.21 * c.r + 0.72 * c.g + 0.07 * c.b;
  const noon = at(0.95, 0), low = at(0.12, 0), night = at(-0.42, 1), wet = at(0.95, 0, { rain: 1, storm: 1, clouds: 0.98 });
  assert.equal(noon.daylight, 1);
  assert.equal(night.daylight, 0);
  assert.equal(night.moonlight, 1);
  assert.ok(noon.horizon.b > noon.horizon.r && low.horizon.r > low.horizon.b, 'blue at noon, red when low');
  assert.ok(light(noon) > 8 * light(night) && light(wet) < light(noon));
  assert.ok(low.tint.b < 0.5 * noon.tint.b && low.sunset > 0.6 && noon.sunset === 0);
});
