import { test } from 'node:test';
import assert from 'node:assert/strict';
import * as THREE from 'three';
import { readSettings } from './settings';
import { units } from '../../../public/crossing/armyUnits.mjs';
import { azimuths, elevations, fallPoses } from '../../../public/crossing/armyLayout.mjs';
import {
  PREBAKE_FORMAT_VERSION,
  defaultPrebakeBase,
  loadPrebakedUnit,
  packPrebakeBundle,
  prebakeFingerprint,
  unpackPrebakeBundle,
} from '../../../public/crossing/armyPrebake.mjs';
import { gameAssetKey, hydrateCachedUnit, serializeUnitForCache } from '../../../public/crossing/armyCache.mjs';

const defaultMeta = {
  boneRate: 60,
  sun: new THREE.Vector3(-65, 29, 23).normalize().toArray(),
};

function makePart(vertexCount: number) {
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', new THREE.BufferAttribute(new Float32Array(vertexCount * 3), 3));
  const material = new THREE.MeshStandardMaterial({ color: 0x8899aa });
  return { geometry, material };
}

function makeFakeTexture(name: string) {
  let disposed = false;
  return {
    name,
    flipY: true,
    minFilter: THREE.NearestFilter,
    magFilter: THREE.NearestFilter,
    colorSpace: '',
    needsUpdate: false,
    get disposed() { return disposed; },
    dispose() { disposed = true; },
  };
}

function makeFixture(withSplit = true, withShadows = true) {
  const part0 = makePart(6);
  const part1 = makePart(4);
  const modelParts = [part0, part1];

  const spans = {
    walk: { start: 0, frames: 3, duration: 0.9, loop: true },
    strike: { start: 3, frames: 2, duration: 0.6, loop: true },
    fall: { start: 5, frames: 2, duration: 1.0, loop: false },
  };
  const totalFrames = 7;
  const boneCount = 2;
  const rows = new Float32Array(modelParts.length * totalFrames * boneCount * 12);
  for (let i = 0; i < rows.length; i++) rows[i] = (i % 17) * 0.25 - 2;

  const bones = {
    spans,
    count: boneCount,
    rows,
    parts: [
      { geometry: part0.geometry, material: part0.material, offset: 0, bones: 2 },
      { geometry: part1.geometry, material: part1.material, offset: totalFrames * boneCount, bones: 1 },
    ],
  };

  const makeLevel = (indexData: number[], meshlets: Array<{ corners: number[]; triangles: number[] }>) => {
    const ranges = [];
    let start = 0;
    for (const m of meshlets) {
      const count = m.triangles.reduce((a, b) => a + b, 0) * 3;
      ranges.push({ start, count });
      start += count;
    }
    return {
      index: new THREE.BufferAttribute(Uint32Array.from(indexData), 1),
      ranges,
      meshlets: meshlets.map((m) => ({
        corners: Uint32Array.from(m.corners),
        count: m.triangles.length,
        triangles: m.triangles,
      })),
    };
  };

  const levels = [
    makeLevel([0, 1, 2, 3, 4, 5, 0, 2, 4, 1, 3, 5], [
      { corners: [0, 1, 2, 3, 4, 5], triangles: [2] },
      { corners: [0, 2, 4], triangles: [1] },
      { corners: [1, 3, 5], triangles: [1] },
    ]),
    makeLevel([0, 1, 2, 0, 1, 2, 0, 1, 2], [
      { corners: [0, 1, 2], triangles: [1] },
      { corners: [0, 1, 2], triangles: [1] },
      { corners: [0, 1, 2], triangles: [1] },
    ]),
  ];

  const split = withSplit ? {
    frames: totalFrames,
    vertexBase: [0, 6],
    bounds: Float32Array.from({ length: 6 * totalFrames * 4 }, (_, i) => i * 0.125),
    corners: Uint32Array.from([0, 1, 2, 3, 4, 5, 0, 2, 4, 1, 3, 5, 0, 1, 2, 0, 1, 2, 0, 1, 2]),
    vertices: Float32Array.from({ length: 10 * 16 }, (_, i) => (i % 13) * 0.5),
    split: [
      [
        { count: 1, triangles: [2], cornerBase: 0, unitFirst: 0 },
        { count: 1, triangles: [1], cornerBase: 6, unitFirst: 1 },
        { count: 1, triangles: [1], cornerBase: 9, unitFirst: 2 },
      ],
      [
        { count: 1, triangles: [1], cornerBase: 12, unitFirst: 3 },
        { count: 1, triangles: [1], cornerBase: 15, unitFirst: 4 },
        { count: 1, triangles: [1], cornerBase: 18, unitFirst: 5 },
      ],
    ],
  } : null;

  const views = azimuths * elevations.length;
  const tones = Float32Array.from({ length: views * 2 * 4 }, (_, i) => ((i * 37) % 256) / 255);
  const falls = Array.from({ length: fallPoses }, (_, i) => [i * 0.1 - 0.15, i * 0.2]);

  const picturesMeta = {
    atlas: 'colour.ktx2',
    motion: 'motion.ktx2',
    shadow: withShadows ? 'shadow.ktx2' : null,
    motionScale: 2.75,
    falls,
    tones,
    shadowArea: withShadows ? [0.82, 1.34] : null,
    shadowBox: withShadows ? { min: [0.125, 0.0625], max: [0.875, 0.9375] } : null,
  };

  return { modelParts, bones, levels, split, picturesMeta };
}

test('prebakeFingerprint is deterministic and sensitive to unit and layout changes', () => {
  const a = prebakeFingerprint('goblin', units.goblin, defaultMeta);
  const b = prebakeFingerprint('goblin', {
    yaw: units.goblin.yaw,
    colour: units.goblin.colour,
    height: units.goblin.height,
    clips: { fall: units.goblin.clips.fall, strike: units.goblin.clips.strike, walk: units.goblin.clips.walk },
    url: units.goblin.url,
  }, { sun: [...defaultMeta.sun], boneRate: defaultMeta.boneRate });

  assert.equal(a, b);
  assert.ok(a.startsWith(`v${PREBAKE_FORMAT_VERSION}-`));

  // Unit field changes invalidate the fingerprint.
  assert.notEqual(a, prebakeFingerprint('troll', units.goblin, defaultMeta));
  assert.notEqual(a, prebakeFingerprint('goblin', { ...units.goblin, height: 1.5 }, defaultMeta));
  assert.notEqual(a, prebakeFingerprint('goblin', { ...units.goblin, colour: 0x112233 }, defaultMeta));
  assert.notEqual(a, prebakeFingerprint('goblin', { ...units.goblin, tint: true }, defaultMeta));
  assert.notEqual(a, prebakeFingerprint('goblin', { ...units.goblin, yaw: 0 }, defaultMeta));
  assert.notEqual(a, prebakeFingerprint('goblin', { ...units.goblin, topple: 'Root' }, defaultMeta));
  assert.notEqual(a, prebakeFingerprint('goblin', { ...units.goblin, clipsUrl: 'https://example.com/a.glb' }, defaultMeta));
  assert.notEqual(a, prebakeFingerprint('goblin', { ...units.goblin, clips: { ...units.goblin.clips, walk: 'run' } }, defaultMeta));

  // Layout and runtime bake parameter changes invalidate the fingerprint.
  assert.notEqual(a, prebakeFingerprint('goblin', units.goblin, { ...defaultMeta, boneRate: 30 }));
  assert.notEqual(a, prebakeFingerprint('goblin', units.goblin, { ...defaultMeta, sun: [0, 1, 0] }));
  assert.notEqual(a, prebakeFingerprint('goblin', units.goblin, { ...defaultMeta, cellPx: 128 }));
  assert.notEqual(a, prebakeFingerprint('goblin', units.goblin, { ...defaultMeta, poses: 8 }));
  assert.notEqual(a, prebakeFingerprint('goblin', units.goblin, { ...defaultMeta, meshletSize: 32 }));
  assert.notEqual(a, prebakeFingerprint('goblin', units.goblin, { ...defaultMeta, levelShares: [1, 0.5, 0.2] }));
});

test('defaultPrebakeBase picks local path on localhost/Node and R2 CDN in production', () => {
  assert.equal(defaultPrebakeBase(undefined), '/assets/crossing/army-bakes');
  assert.equal(defaultPrebakeBase({ hostname: 'localhost' }), '/assets/crossing/army-bakes');
  assert.equal(defaultPrebakeBase({ hostname: '127.0.0.1' }), '/assets/crossing/army-bakes');
  assert.equal(defaultPrebakeBase({ hostname: 'www.shardsofstone.com' }), 'https://assets.shardsofstone.com/assets/crossing/army-bakes');
});

test('packPrebakeBundle and unpackPrebakeBundle round-trip all binary buffers, metadata, and textures', () => {
  const { modelParts, bones, levels, split, picturesMeta } = makeFixture(true, true);
  const { manifest, bin } = packPrebakeBundle({
    key: 'goblin',
    unit: units.goblin,
    layoutMeta: defaultMeta,
    bones,
    levels,
    split,
    picturesMeta,
  });

  // Binary buffer and all 32-bit sections are 4-byte aligned.
  assert.equal(bin.byteLength % 4, 0);
  assert.equal(manifest.bones.rows.byteOffset % 4, 0);
  assert.equal(manifest.meshletSplit.bounds.byteOffset % 4, 0);
  assert.equal(manifest.meshletSplit.corners.byteOffset % 4, 0);
  assert.equal(manifest.meshletSplit.vertices.byteOffset % 4, 0);

  // Round-trip through JSON serialization to verify manifest is plain JSON.
  const parsedManifest = JSON.parse(JSON.stringify(manifest));
  const expectedFingerprint = prebakeFingerprint('goblin', units.goblin, defaultMeta);
  const colourTex = makeFakeTexture('colour');
  const motionTex = makeFakeTexture('motion');
  const shadowTex = makeFakeTexture('shadow');

  const unpacked = unpackPrebakeBundle({
    manifest: parsedManifest,
    bin,
    modelParts,
    textures: { colour: colourTex, motion: motionTex, shadow: shadowTex },
    needMeshlets: true,
    needShadows: true,
    expectedFingerprint,
    THREE,
  });

  assert.ok(unpacked);
  assert.deepEqual(unpacked.bones.spans, bones.spans);
  assert.equal(unpacked.bones.count, bones.count);
  assert.deepEqual(unpacked.bones.rows, bones.rows);
  assert.equal(unpacked.bones.parts.length, 2);
  assert.equal(unpacked.bones.parts[0].geometry, modelParts[0].geometry);
  assert.equal(unpacked.bones.parts[1].material, modelParts[1].material);
  assert.equal(unpacked.bones.parts[1].offset, bones.parts[1].offset);
  assert.equal(unpacked.bones.parts[1].bones, bones.parts[1].bones);

  for (let p = 0; p < levels.length; p++) {
    assert.ok(unpacked.levels[p].index instanceof THREE.BufferAttribute);
    assert.deepEqual(unpacked.levels[p].index.array, levels[p].index.array);
    assert.deepEqual(unpacked.levels[p].ranges, levels[p].ranges);
    for (let k = 0; k < levels[p].meshlets.length; k++) {
      assert.deepEqual(unpacked.levels[p].meshlets[k].corners, levels[p].meshlets[k].corners);
      assert.equal(unpacked.levels[p].meshlets[k].count, levels[p].meshlets[k].count);
      assert.deepEqual(unpacked.levels[p].meshlets[k].triangles, levels[p].meshlets[k].triangles);
    }
  }

  assert.equal(unpacked.frames, split!.frames);
  assert.deepEqual(unpacked.vertexBase, split!.vertexBase);
  assert.deepEqual(unpacked.bounds, split!.bounds);
  assert.deepEqual(unpacked.corners, split!.corners);
  assert.deepEqual(unpacked.vertices, split!.vertices);
  assert.deepEqual(unpacked.split, split!.split);

  assert.equal(unpacked.motionScale, picturesMeta.motionScale);
  assert.deepEqual(unpacked.falls, picturesMeta.falls);
  assert.ok(unpacked.tones instanceof Float32Array);
  assert.deepEqual(Array.from(unpacked.tones), Array.from(picturesMeta.tones));
  assert.deepEqual(unpacked.shadowArea, picturesMeta.shadowArea);
  assert.deepEqual(unpacked.shadowBox, picturesMeta.shadowBox);

  // Wrapped textures have exact WebGPU/shader filter and colorSpace settings.
  assert.equal(unpacked.atlas.texture, colourTex);
  assert.equal(colourTex.flipY, false);
  assert.equal(colourTex.minFilter, THREE.LinearMipmapLinearFilter);
  assert.equal(colourTex.magFilter, THREE.LinearFilter);
  assert.equal(colourTex.colorSpace, THREE.SRGBColorSpace);

  assert.equal(unpacked.motion.texture, motionTex);
  assert.equal(motionTex.flipY, false);
  assert.equal(motionTex.colorSpace, THREE.NoColorSpace);

  assert.equal(unpacked.shadowAtlas.texture, shadowTex);
  assert.equal(shadowTex.flipY, false);
  assert.equal(shadowTex.colorSpace, THREE.NoColorSpace);

  unpacked.atlas.dispose();
  unpacked.motion.dispose();
  unpacked.shadowAtlas.dispose();
  assert.equal(colourTex.disposed, true);
  assert.equal(motionTex.disposed, true);
  assert.equal(shadowTex.disposed, true);

  // Also works with needMeshlets: false, needShadows: false, and an unaligned bin view.
  const padded = new Uint8Array(bin.byteLength + 3);
  padded.set(bin, 1);
  const unalignedBin = padded.subarray(1, 1 + bin.byteLength);
  const minimal = unpackPrebakeBundle({
    manifest: parsedManifest,
    bin: unalignedBin,
    modelParts,
    textures: { colour: makeFakeTexture('c2'), motion: makeFakeTexture('m2') },
    needMeshlets: false,
    needShadows: false,
    expectedFingerprint,
    THREE,
  });
  assert.ok(minimal);
  assert.equal('split' in minimal, false);
  assert.equal('bounds' in minimal, false);
  assert.equal('shadowAtlas' in minimal, false);
  assert.deepEqual(minimal.bones.rows, bones.rows);
});

test('packPrebakeBundle and unpackPrebakeBundle round-trip multi-variant array spans and split: null for 158-unit bundles', () => {
  const { modelParts, bones, levels, picturesMeta } = makeFixture(false, true);
  bones.spans = {
    walk: { start: 0, frames: 3, duration: 0.9, loop: true },
    strike: [
      { start: 3, frames: 2, duration: 0.6, loop: true },
      { start: 5, frames: 2, duration: 0.65, loop: true },
    ],
    fall: [
      { start: 7, frames: 2, duration: 1.0, loop: false },
      { start: 9, frames: 2, duration: 1.1, loop: false },
    ],
  } as unknown as typeof bones.spans;
  const everyMeta = {
    ...defaultMeta,
    cellPx: 32,
    shadowCellPx: 16,
    strikes: 2,
    falls: 2,
    motionShare: 0.25,
  };
  const everyUnitDef = (units as Record<string, unknown>).human_man_at_arms;
  assert.ok(everyUnitDef);
  const { manifest, bin } = packPrebakeBundle({
    key: 'human_man_at_arms',
    unit: everyUnitDef,
    layoutMeta: everyMeta,
    bones,
    levels,
    split: null,
    picturesMeta: { ...picturesMeta, atlasWidth: 1024, atlasHeight: 2048, motionWidth: 256, motionHeight: 512, shadowWidth: 512, shadowHeight: 256 },
  });
  assert.equal(manifest.meshletSplit, null);
  assert.equal(manifest.levels.every((l: { meshlets: unknown[] }) => l.meshlets.length === 0), true);
  assert.equal(manifest.pictures.atlasWidth, 1024);
  assert.equal(manifest.pictures.atlasHeight, 2048);

  const unpacked = unpackPrebakeBundle({
    manifest: JSON.parse(JSON.stringify(manifest)),
    bin,
    modelParts,
    textures: { colour: makeFakeTexture('c'), motion: makeFakeTexture('m'), shadow: makeFakeTexture('s') },
    needMeshlets: false,
    needShadows: true,
    expectedFingerprint: prebakeFingerprint('human_man_at_arms', everyUnitDef, everyMeta),
    THREE,
  });
  assert.ok(unpacked);
  assert.deepEqual(unpacked.bones.spans, bones.spans);
  assert.equal(unpacked.levels[0].meshlets.length, 0);
});

test('packPrebakeBundle rejects meshlet triangle counts exceeding uint8 range', () => {
  const { bones, levels, split, picturesMeta } = makeFixture(true, true);
  levels[0].meshlets[0].triangles = [256];
  assert.throws(() => packPrebakeBundle({
    key: 'goblin',
    unit: units.goblin,
    layoutMeta: defaultMeta,
    bones,
    levels,
    split,
    picturesMeta,
  }), RangeError);
});

test('unpackPrebakeBundle returns null on version, fingerprint, part count, vertex count, or bounds mismatch', () => {
  const { modelParts, bones, levels, split, picturesMeta } = makeFixture(true, true);
  const { manifest, bin } = packPrebakeBundle({
    key: 'goblin',
    unit: units.goblin,
    layoutMeta: defaultMeta,
    bones,
    levels,
    split,
    picturesMeta,
  });
  const expectedFingerprint = manifest.fingerprint;
  const baseArgs = () => ({
    manifest: structuredClone(manifest),
    bin,
    modelParts,
    textures: { colour: makeFakeTexture('c'), motion: makeFakeTexture('m'), shadow: makeFakeTexture('s') },
    needMeshlets: true,
    needShadows: true,
    expectedFingerprint,
    THREE,
  });

  // Format version mismatch
  assert.equal(unpackPrebakeBundle({ ...baseArgs(), manifest: { ...structuredClone(manifest), formatVersion: PREBAKE_FORMAT_VERSION + 1 } }), null);
  // Fingerprint mismatch
  assert.equal(unpackPrebakeBundle({ ...baseArgs(), expectedFingerprint: 'v1-0000000000000000' }), null);
  // Part count mismatch
  assert.equal(unpackPrebakeBundle({ ...baseArgs(), modelParts: [modelParts[0]] }), null);
  // Vertex count mismatch on part 1
  assert.equal(unpackPrebakeBundle({ ...baseArgs(), modelParts: [modelParts[0], makePart(5)] }), null);
  // Truncated binary payload
  assert.equal(unpackPrebakeBundle({ ...baseArgs(), bin: bin.subarray(0, 8) }), null);
  // Meshlets requested when manifest has no meshletSplit
  assert.equal(unpackPrebakeBundle({ ...baseArgs(), manifest: { ...structuredClone(manifest), meshletSplit: null } }), null);
  // Shadows requested when shadow texture is absent
  assert.equal(unpackPrebakeBundle({ ...baseArgs(), textures: { colour: makeFakeTexture('c'), motion: makeFakeTexture('m') } }), null);
});

test('loadPrebakedUnit fast-fails before fetching data.bin/KTX2 on stale fingerprint or vertex mismatch, and cleans up on partial failure', async () => {
  const { modelParts, bones, levels, split, picturesMeta } = makeFixture(true, true);
  const { manifest, bin } = packPrebakeBundle({
    key: 'goblin',
    unit: units.goblin,
    layoutMeta: defaultMeta,
    bones,
    levels,
    split,
    picturesMeta,
  });

  const originalFetch = globalThis.fetch;
  try {
    // 1. Happy path
    const fetchedUrls: string[] = [];
    const ktx2Urls: string[] = [];
    globalThis.fetch = (async (url: string | URL) => {
      const s = String(url);
      fetchedUrls.push(s);
      if (s.endsWith('/manifest.json')) return new Response(JSON.stringify(manifest), { status: 200 });
      if (s.endsWith('/data.bin')) return new Response(bin, { status: 200 });
      return new Response(null, { status: 404 });
    }) as typeof fetch;
    const ktx2 = {
      async loadAsync(url: string) {
        ktx2Urls.push(url);
        return makeFakeTexture(url);
      },
    };
    const loaded = await loadPrebakedUnit({
      key: 'goblin',
      unit: units.goblin,
      model: {},
      layoutMeta: defaultMeta,
      ktx2,
      baseUrl: '/assets/crossing/army-bakes',
      needMeshlets: true,
      needShadows: true,
      THREE,
      prepareModelParts: () => modelParts,
    });
    assert.ok(loaded);
    assert.deepEqual(fetchedUrls, [
      '/assets/crossing/army-bakes/goblin/manifest.json',
      '/assets/crossing/army-bakes/goblin/data.bin',
    ]);
    assert.deepEqual(ktx2Urls, [
      '/assets/crossing/army-bakes/goblin/colour.ktx2',
      '/assets/crossing/army-bakes/goblin/motion.ktx2',
      '/assets/crossing/army-bakes/goblin/shadow.ktx2',
    ]);

    // 2. Stale fingerprint fast-fails before data.bin or KTX2
    fetchedUrls.length = 0;
    ktx2Urls.length = 0;
    const staleManifest = { ...structuredClone(manifest), fingerprint: 'v1-stale00000000000' };
    globalThis.fetch = (async (url: string | URL) => {
      fetchedUrls.push(String(url));
      return new Response(JSON.stringify(staleManifest), { status: 200 });
    }) as typeof fetch;
    const staleResult = await loadPrebakedUnit({
      key: 'goblin',
      unit: units.goblin,
      model: {},
      layoutMeta: defaultMeta,
      ktx2,
      baseUrl: '/assets/crossing/army-bakes',
      needMeshlets: true,
      needShadows: true,
      THREE,
      prepareModelParts: () => modelParts,
    });
    assert.equal(staleResult, null);
    assert.deepEqual(fetchedUrls, ['/assets/crossing/army-bakes/goblin/manifest.json']);
    assert.deepEqual(ktx2Urls, []);

    // 3. Vertex count mismatch fast-fails before data.bin or KTX2
    fetchedUrls.length = 0;
    ktx2Urls.length = 0;
    globalThis.fetch = (async (url: string | URL) => {
      fetchedUrls.push(String(url));
      return new Response(JSON.stringify(manifest), { status: 200 });
    }) as typeof fetch;
    const mismatchResult = await loadPrebakedUnit({
      key: 'goblin',
      unit: units.goblin,
      model: {},
      layoutMeta: defaultMeta,
      ktx2,
      baseUrl: '/assets/crossing/army-bakes',
      needMeshlets: true,
      needShadows: true,
      THREE,
      prepareModelParts: () => [modelParts[0], makePart(99)],
    });
    assert.equal(mismatchResult, null);
    assert.deepEqual(fetchedUrls, ['/assets/crossing/army-bakes/goblin/manifest.json']);
    assert.deepEqual(ktx2Urls, []);

    // 4. Partial KTX2 failure disposes already-loaded textures and returns null
    const createdTextures: Array<ReturnType<typeof makeFakeTexture>> = [];
    globalThis.fetch = (async (url: string | URL) => {
      const s = String(url);
      if (s.endsWith('/manifest.json')) return new Response(JSON.stringify(manifest), { status: 200 });
      if (s.endsWith('/data.bin')) return new Response(bin, { status: 200 });
      return new Response(null, { status: 404 });
    }) as typeof fetch;
    const failingKtx2 = {
      async loadAsync(url: string) {
        if (url.endsWith('shadow.ktx2')) throw new Error('404');
        const tex = makeFakeTexture(url);
        createdTextures.push(tex);
        return tex;
      },
    };
    const partialResult = await loadPrebakedUnit({
      key: 'goblin',
      unit: units.goblin,
      model: {},
      layoutMeta: defaultMeta,
      ktx2: failingKtx2,
      baseUrl: '/assets/crossing/army-bakes',
      needMeshlets: true,
      needShadows: true,
      THREE,
      prepareModelParts: () => modelParts,
    });
    assert.equal(partialResult, null);
    assert.equal(createdTextures.length, 2);
    assert.ok(createdTextures.every((t) => t.disposed));

    // 5. Aborted signal throws instead of returning null
    const controller = new AbortController();
    controller.abort(new Error('cancelled'));
    await assert.rejects(() => loadPrebakedUnit({
      key: 'goblin',
      unit: units.goblin,
      model: {},
      layoutMeta: defaultMeta,
      ktx2,
      baseUrl: '/assets/crossing/army-bakes',
      signal: controller.signal,
      THREE,
      prepareModelParts: () => modelParts,
    }), /cancelled/);
  } finally {
    globalThis.fetch = originalFetch;
  }
});

test('readSettings parses prebake flag and sanitizes prebakeBase to relative paths', () => {
  const defaults = readSettings('?scene=army');
  assert.equal(defaults.prebake, true);
  assert.equal(defaults.prebakeBase, undefined);

  assert.equal(readSettings('?scene=army&prebake=0').prebake, false);
  assert.equal(readSettings('?scene=army&prebake=1').prebake, true);

  // Valid relative paths
  assert.equal(readSettings('?scene=army&prebakeBase=/assets/crossing/army-bakes').prebakeBase, '/assets/crossing/army-bakes');
  assert.equal(readSettings('?scene=army&prebakeBase=/custom-bakes').prebakeBase, '/custom-bakes');

  // External origins, protocol-relative URLs, relative non-root paths, and traversal are rejected
  assert.equal(readSettings('?scene=army&prebakeBase=https://evil.example/bakes').prebakeBase, undefined);
  assert.equal(readSettings('?scene=army&prebakeBase=http://localhost:8080/bakes').prebakeBase, undefined);
  assert.equal(readSettings('?scene=army&prebakeBase=//evil.example/bakes').prebakeBase, undefined);
  assert.equal(readSettings('?scene=army&prebakeBase=assets/bakes').prebakeBase, undefined);
  assert.equal(readSettings('?scene=army&prebakeBase=/assets/../secret').prebakeBase, undefined);
  assert.equal(readSettings('?scene=army&prebakeBase=/assets\\bakes').prebakeBase, undefined);
  assert.equal(readSettings('?scene=army').cache, true);
  assert.equal(readSettings('?scene=army&cache=0').cache, false);
});

test('serializeUnitForCache and hydrateCachedUnit round-trip BC3 mipmaps, bones, levels, and shadows', () => {
  const { modelParts, bones, levels, picturesMeta } = makeFixture(false, true);
  const colourMipmaps = [{ data: new Uint8Array([1, 2, 3, 4]), width: 4, height: 4 }];
  const motionMipmaps = [{ data: new Uint8Array([5, 6, 7, 8]), width: 4, height: 4 }];
  const shadowMipmaps = [{ data: new Uint8Array([9, 10, 11, 12]), width: 4, height: 4 }];
  const fakeStorage = (attr: unknown) => ({ attr, toReadOnly() { return { attr, readOnly: true }; } });
  const entry = {
    kind: {
      key: 'goblin',
      unit: units.goblin,
      bones: { ...bones, frames: 7 },
      levels,
      motionScale: picturesMeta.motionScale,
      tones: picturesMeta.tones,
      falls: picturesMeta.falls,
      shadowArea: picturesMeta.shadowArea,
      shadowBox: picturesMeta.shadowBox,
    },
    colourMipmaps,
    motionMipmaps,
    shadowMipmaps,
  };
  const fakeThree = { ...THREE, StorageBufferAttribute: THREE.BufferAttribute };
  const record = serializeUnitForCache('fp-test:bc3:sh', entry);
  const hydrated = hydrateCachedUnit(record, {
    key: 'goblin',
    unit: units.goblin,
    modelParts,
    needShadows: true,
    THREE: fakeThree,
    storage: fakeStorage,
  });
  assert.ok(hydrated);
  assert.deepEqual(hydrated.colourMipmaps, colourMipmaps);
  assert.deepEqual(hydrated.motionMipmaps, motionMipmaps);
  assert.deepEqual(hydrated.shadowMipmaps, shadowMipmaps);
  assert.deepEqual(hydrated.kind.bones.rows, bones.rows);
  assert.deepEqual(hydrated.kind.levels[0].index.array, levels[0].index.array);
  assert.equal(hydrated.kind.bones.parts[0].geometry, modelParts[0].geometry);

  // Vertex count mismatch rejects stale cache entry cleanly.
  const stale = hydrateCachedUnit(record, {
    key: 'goblin',
    unit: units.goblin,
    modelParts: [modelParts[0], makePart(99)],
    needShadows: true,
    THREE: fakeThree,
    storage: fakeStorage,
  });
  assert.equal(stale, null);

  // Shared game AssetCache key extraction matches AssetCache.ts path-only keys.
  assert.equal(
    gameAssetKey('https://assets.shardsofstone.com/assets/models/human/units/human_man_at_arms/decimated-shared/character_5k.glb'),
    '/assets/models/human/units/human_man_at_arms/decimated-shared/character_5k.glb',
  );
  assert.equal(
    gameAssetKey('/assets/models/goblin/units/goblin_brawler/decimated-shared/character_5k.glb?v=abc&e=10'),
    '/assets/models/goblin/units/goblin_brawler/decimated-shared/character_5k.glb',
  );
  assert.equal(gameAssetKey('https://threejs.org/examples/models/gltf/Soldier.glb'), null);
});
