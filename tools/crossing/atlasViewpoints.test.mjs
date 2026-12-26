import assert from 'node:assert/strict';
import test from 'node:test';
import { places, extraPlaces } from '../../public/crossing/atlasPlaces.mjs';
import { sample } from '../../public/crossing/atlasTerrain.mjs';
import { viewpoints } from '../../public/crossing/atlasViewpoints.mjs';

const sites = new Map([...places, ...extraPlaces].map(p => [p.id, p]));
const rad = Math.PI / 180;

test('landscape cameras clear the ground and see the named feature, including in portrait', () => {
  for (const [id, [radius, pitch, azimuth, lift]] of Object.entries(viewpoints)) {
    assert.ok(sites.has(id), id);
    const {x, z} = sites.get(id);
    const y = sample(x, z, {}).y;
    const a = azimuth * rad, b = pitch * rad;
    assert.ok(radius >= .055 && b > Math.PI / 2 - 1.51 && b < Math.PI / 2, id);
    assert.ok(lift >= 0 && lift < radius * Math.tan(10 * rad), id);
    // The atlas backs the camera away on narrow screens. Trace the ray to
    // the actual feature on the ground, not just the raised orbit centre.
    for (const zoom of [1, 1.3, 2.5]) {
      const d = radius * zoom;
      const dx = d * Math.sin(a) * Math.cos(b);
      const dz = d * Math.cos(a) * Math.cos(b);
      const rise = d * Math.sin(b) + lift;
      for (let step = 1; step <= 64; step++) {
        const t = step / 64;
        const ground = sample(x + dx * t, z + dz * t, {}).y;
        assert.ok(y + rise * t > ground + (step === 64 ? .014 : 0), id + ' at ' + t);
      }
    }
  }
});
