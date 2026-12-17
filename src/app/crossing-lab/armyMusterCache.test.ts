import { test } from 'node:test';
import assert from 'node:assert/strict';
import * as THREE from 'three';
import { units } from '../../../public/crossing/armyUnits.mjs';
import {
  compressMusterLayers, musterFingerprint, packMusterBake, restoreMusterBake,
} from '../../../public/crossing/armyCache.mjs';

test('Muster restores the original colour, motion and shadow pixels with meshlet and bone data', async () => {
  const key = 'uruk';
  const unit = { ...units.uruk, url: 'https://example.com/uruk.glb?v=6fb2b677', iron: 0.9, pike: true, banner: false };
  const layoutMeta = {
    boneRate: 60, cellPx: 128, shadowCellPx: 32, strikes: 1, falls: 1, motionShare: 0.5,
    revision: THREE.REVISION, bakeScale: 4, atlasWidth: 8, atlasHeight: 8,
    motionWidth: 4, motionHeight: 4, shadowWidth: 2, shadowHeight: 2,
  };
  const fingerprint = musterFingerprint(key, unit, layoutMeta);
  assert.ok(fingerprint);
  assert.notEqual(fingerprint, musterFingerprint(key, { ...unit, url: unit.url + 'a' }, layoutMeta));
  assert.notEqual(fingerprint, musterFingerprint(key, { ...unit, iron: 0.4 }, layoutMeta));
  assert.notEqual(fingerprint, musterFingerprint(key, unit, { ...layoutMeta, motionShare: 0.375 }));
  assert.equal(musterFingerprint(key, { ...unit, url: '/crossing/uruk.glb' }, layoutMeta), null);

  const raw = {
    colour: Uint8Array.from({ length: 8 * 8 * 4 }, (_, i) => i),
    motion: new Uint8Array(4 * 4 * 4).fill(42),
    shadow: new Uint8Array(2 * 2 * 4).fill(28),
  };
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', new THREE.BufferAttribute(new Float32Array(9), 3));
  const modelParts = [{ geometry, material: new THREE.MeshStandardMaterial() }];
  const corners = new Uint32Array([0, 1, 2]);
  const bones = {
    count: 1, parts: [{ geometry, offset: 0 }], rows: Float32Array.from({ length: 12 }, (_, i) => i / 12),
    spans: { walk: { start: 0, frames: 1, duration: 1, loop: true }, strike: [], fall: [] },
  };
  const kind = {
    key, unit, bones, corners, frames: 1, vertexBase: [0], vertices: new Float32Array(48),
    bounds: new Float32Array([0, 1, 0, 2]), split: [[{ count: 1, cornerBase: 0, unitFirst: 0 }]],
    levels: [{
      index: corners, ranges: [{ start: 0, count: 3 }], meshlets: [{ corners, count: 1, triangles: [1] }],
    }],
    falls: [[0.5, 0]], tones: [0, 0, 0, 1], motionScale: 1,
    shadowArea: [1, 1], shadowBox: { min: [0, 0], max: [1, 1] },
  };
  const layers = await compressMusterLayers(raw.colour, raw.motion, raw.shadow);
  const record = structuredClone(packMusterBake(kind, layoutMeta, fingerprint, layers));
  assert.ok(record);
  const uploaded: Partial<typeof raw> = {};
  const opts = {
    key, unit, layoutMeta, modelParts, THREE, signal: new AbortController().signal,
    upload(name: keyof typeof raw, texture: THREE.DataTexture) {
      assert.equal(texture.generateMipmaps, true);
      uploaded[name] = new Uint8Array(texture.image.data as Uint8Array);
    },
  };
  const hit = await restoreMusterBake(record, opts);
  assert.ok(hit);
  assert.deepEqual(hit.bones.rows, bones.rows);
  assert.deepEqual(hit.bounds, kind.bounds);
  assert.equal(hit.bones.parts[0].geometry, modelParts[0].geometry);
  assert.deepEqual(hit.falls, kind.falls);
  assert.deepEqual(uploaded, raw);

  assert.equal(await restoreMusterBake({ ...record, fingerprint: 'stale' }, opts), null);
  assert.equal(await restoreMusterBake(record, { ...opts, signal: AbortSignal.abort() }), null);
  assert.equal(await restoreMusterBake(record, { ...opts, modelParts: [{ geometry: new THREE.BoxGeometry() }] }), null);
  for (const colour of [new Blob(['invalid']), layers.motion]) {
    assert.equal(await restoreMusterBake({ ...record, layers: { ...layers, colour } }, opts), null);
  }
  let oversize = new Blob([new Uint8Array(1024)]);
  for (let i = 0; i < 15; i++) oversize = new Blob([oversize, oversize]);
  assert.equal(packMusterBake(kind, layoutMeta, fingerprint, { ...layers, colour: oversize }), null);
});
