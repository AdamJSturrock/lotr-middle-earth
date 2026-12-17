// Persistent IndexedDB + OPFS cache for the Crossing and Muster armies.
//
// Shares the main game's exact `songs-of-stone-assets` (v3) IndexedDB store
// and OPFS `asset_blobs/<hash>.bin` directory (see `src/game/core/AssetCache.ts`)
// for all Shards of Stone `.glb` assets, keyed by `/assets/...` path and
// validated against `/asset-manifest.json` content hashes. Visiting
// /crossing-lab warms the main game's 158 unit GLB cache and vice versa, with
// zero duplicate `.glb` storage on disk.
//
// Lab-specific BC3 prebake/live-bake outputs (`units` store: transcoded BC3
// mipmap chains + baked bone matrices + simplified LOD indices) and non-game
// GLBs (e.g. threejs.org Soldier.glb) live in `crossing-army-cache`. Muster
// keeps lossless colour, motion and shadow layers with each meshlet bundle.
//
// Every operation degrades silently on private browsing, missing IndexedDB/OPFS,
// or QuotaExceededError — caching is purely an accelerator.

import { packPrebakeBundle, prebakeFingerprint, unpackPrebakeBundle } from './armyPrebake.mjs';

const LAB_DB_NAME = 'crossing-army-cache';
const LAB_DB_VERSION = 1;
const UNITS_STORE = 'units';
const GLBS_STORE = 'glbs';

// Must match `src/game/core/AssetCache.ts` bit-for-bit so both apps share one store.
const GAME_DB_NAME = 'songs-of-stone-assets';
const GAME_DB_VERSION = 3;
const GAME_ASSETS_STORE = 'assets';
const GAME_META_STORE = 'meta';
const GAME_LRU_INDEX = 'lru';
const GAME_MAX_ENTRY_BYTES = 64 * 1024 * 1024;
const OPFS_DIR_NAME = 'asset_blobs';

function reqToPromise(req) {
  return new Promise((resolve, reject) => {
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
  });
}

function txDone(tx) {
  return new Promise((resolve, reject) => {
    tx.oncomplete = () => resolve();
    tx.onerror = () => reject(tx.error);
    tx.onabort = () => reject(tx.error);
  });
}

/** Extract the `/assets/...` manifest key for a Shards of Stone asset URL, or null for external URLs. */
export function gameAssetKey(url) {
  if (typeof url !== 'string' || !url) return null;
  if (url.startsWith('/assets/')) {
    const q = url.indexOf('?');
    return q >= 0 ? url.slice(0, q) : url;
  }
  try {
    const parsed = new URL(url);
    if (parsed.pathname.startsWith('/assets/')) return parsed.pathname;
  } catch {}
  return null;
}

async function openLabDb() {
  if (typeof indexedDB === 'undefined') return null;
  try {
    return await new Promise((resolve, reject) => {
      const req = indexedDB.open(LAB_DB_NAME, LAB_DB_VERSION);
      req.onupgradeneeded = () => {
        const d = req.result;
        if (!d.objectStoreNames.contains(UNITS_STORE)) d.createObjectStore(UNITS_STORE);
        if (!d.objectStoreNames.contains(GLBS_STORE)) d.createObjectStore(GLBS_STORE);
      };
      req.onsuccess = () => resolve(req.result);
      req.onerror = () => reject(req.error);
      req.onblocked = () => resolve(null);
    });
  } catch {
    return null;
  }
}

async function openGameDb() {
  if (typeof indexedDB === 'undefined') return null;
  try {
    return await new Promise((resolve, reject) => {
      const req = indexedDB.open(GAME_DB_NAME, GAME_DB_VERSION);
      req.onupgradeneeded = (event) => {
        const d = req.result;
        const oldVersion = event.oldVersion;
        if (!d.objectStoreNames.contains(GAME_ASSETS_STORE)) {
          d.createObjectStore(GAME_ASSETS_STORE, { keyPath: 'url' });
        }
        if (!d.objectStoreNames.contains(GAME_META_STORE)) {
          d.createObjectStore(GAME_META_STORE, { keyPath: 'key' });
        }
        const assets = req.transaction?.objectStore(GAME_ASSETS_STORE);
        if (oldVersion > 0 && oldVersion < 3) assets?.clear();
        if (assets && !assets.indexNames.contains(GAME_LRU_INDEX)) {
          assets.createIndex(GAME_LRU_INDEX, ['lastUsed', 'size']);
        }
      };
      req.onsuccess = () => resolve(req.result);
      req.onerror = () => reject(req.error);
      req.onblocked = () => resolve(null);
    });
  } catch {
    return null;
  }
}

async function openOpfsDir() {
  if (typeof navigator === 'undefined' || !navigator.storage?.getDirectory) return null;
  try {
    const root = await navigator.storage.getDirectory();
    return await root.getDirectoryHandle(OPFS_DIR_NAME, { create: true });
  } catch {
    return null;
  }
}

async function fetchAssetManifest() {
  if (typeof fetch !== 'function') return null;
  try {
    const res = await fetch(new URL('../asset-manifest.json', import.meta.url));
    if (!res.ok) return null;
    const data = await res.json();
    if (!data || typeof data !== 'object') return null;
    delete data._version;
    return data;
  } catch {
    return null;
  }
}

/** Open the persistent cache (lab BC3 store + shared game GLB store). Returns null when unavailable. */
export async function openArmyCache() {
  const [labDb, gameDb, opfsDir, manifest] = await Promise.all([
    openLabDb(),
    openGameDb(),
    openOpfsDir(),
    fetchAssetManifest(),
  ]);
  if (!labDb && !gameDb && !opfsDir) return null;

  let closed = false;
  const pendingWrites = new Set();
  const trackWrite = (promise) => {
    pendingWrites.add(promise);
    promise.finally(() => pendingWrites.delete(promise));
    return promise;
  };

  return {
    hasUnitStore: !!labDb,
    async getUnit(key, expectedFingerprint) {
      if (closed || !labDb) return null;
      try {
        const tx = labDb.transaction(UNITS_STORE, 'readonly');
        const rec = await reqToPromise(tx.objectStore(UNITS_STORE).get(key));
        if (!rec || rec.fingerprint !== expectedFingerprint) return null;
        return rec;
      } catch {
        return null;
      }
    },
    putUnit(key, record) {
      if (closed || !labDb) return Promise.resolve(false);
      const p = (async () => {
        try {
          const tx = labDb.transaction(UNITS_STORE, 'readwrite');
          tx.objectStore(UNITS_STORE).put(record, key);
          await txDone(tx);
          return true;
        } catch {
          return false;
        }
      })();
      return trackWrite(p);
    },
    async getGlb(url) {
      if (closed) return null;
      const assetKey = gameAssetKey(url);
      const expectedHash = assetKey && manifest ? manifest[assetKey] || '' : '';

      // 1) Shared game store (OPFS zero-copy SSD first, then `songs-of-stone-assets` IDB).
      if (assetKey && expectedHash) {
        if (opfsDir) {
          try {
            const fh = await opfsDir.getFileHandle(`${expectedHash}.bin`);
            const file = await fh.getFile();
            return await file.arrayBuffer();
          } catch {}
        }
        if (gameDb) {
          try {
            const tx = gameDb.transaction(GAME_ASSETS_STORE, 'readonly');
            const entry = await reqToPromise(tx.objectStore(GAME_ASSETS_STORE).get(assetKey));
            if (entry && entry.hash === expectedHash && entry.data instanceof ArrayBuffer) {
              return entry.data;
            }
          } catch {}
        }
      }

      // 2) Lab fallback store (external URLs like threejs.org Soldier.glb, or offline/test without manifest).
      if (labDb) {
        try {
          const tx = labDb.transaction(GLBS_STORE, 'readonly');
          const rec = await reqToPromise(tx.objectStore(GLBS_STORE).get(url));
          if (rec instanceof ArrayBuffer) return rec;
        } catch {}
      }
      return null;
    },
    putGlb(url, buffer) {
      if (closed || !(buffer instanceof ArrayBuffer)) return Promise.resolve(false);
      const assetKey = gameAssetKey(url);
      const expectedHash = assetKey && manifest ? manifest[assetKey] || '' : '';
      const p = (async () => {
        // Share Shards of Stone GLBs directly in the main game's OPFS + IDB store
        // (matching `AssetCache.ts` entry schema) so neither app duplicates bytes.
        if (assetKey && expectedHash && buffer.byteLength <= GAME_MAX_ENTRY_BYTES && (opfsDir || gameDb)) {
          let ok = false;
          if (opfsDir) {
            try {
              const fh = await opfsDir.getFileHandle(`${expectedHash}.bin`, { create: true });
              const writable = await fh.createWritable();
              await writable.write(buffer);
              await writable.close();
              ok = true;
            } catch {}
          }
          if (gameDb) {
            try {
              const tx = gameDb.transaction(GAME_ASSETS_STORE, 'readwrite');
              tx.objectStore(GAME_ASSETS_STORE).put({
                url: assetKey,
                hash: expectedHash,
                data: buffer,
                size: buffer.byteLength,
                lastUsed: Date.now(),
              });
              await txDone(tx);
              ok = true;
            } catch {}
          }
          if (ok) return true;
        }

        // Fallback to lab store for non-game URLs or when manifest isn't available.
        if (!labDb) return false;
        try {
          const tx = labDb.transaction(GLBS_STORE, 'readwrite');
          tx.objectStore(GLBS_STORE).put(buffer, url);
          await txDone(tx);
          return true;
        } catch {
          return false;
        }
      })();
      return trackWrite(p);
    },
    async flush() {
      await Promise.allSettled([...pendingWrites]);
    },
    close() {
      if (closed) return;
      closed = true;
      Promise.allSettled([...pendingWrites]).finally(() => {
        try { labDb?.close(); } catch {}
        try { gameDb?.close(); } catch {}
      });
    },
  };
}

/** Extract a compact structured-cloneable cache record from a ready hybrid unit entry. */
export function serializeUnitForCache(fingerprint, entry) {
  const { kind, colourMipmaps, motionMipmaps, shadowMipmaps } = entry;
  const { bones, levels } = kind;
  return {
    fingerprint,
    partVertexCounts: bones.parts.map((p) => p.geometry.attributes.position.count),
    bones: {
      count: bones.count,
      frames: bones.frames,
      spans: bones.spans,
      parts: bones.parts.map(({ offset, bones: boneCount }) => ({ offset, bones: boneCount })),
      rows: bones.rows,
    },
    levels: levels.map((l) => ({
      index: l.index.array instanceof Uint32Array ? l.index.array : Uint32Array.from(l.index.array),
      ranges: l.ranges.map(({ start, count }) => ({ start, count })),
    })),
    motionScale: kind.motionScale,
    tones: kind.tones,
    falls: kind.falls,
    shadowArea: kind.shadowArea ?? null,
    shadowBox: kind.shadowBox ?? null,
    colourMipmaps,
    motionMipmaps,
    shadowMipmaps: shadowMipmaps ?? null,
  };
}

/** Rehydrate a cached IndexedDB unit record with its prepared model parts. Returns null on mismatch. */
export function hydrateCachedUnit(record, { key, unit, modelParts, needShadows, THREE, storage }) {
  if (!record || !Array.isArray(record.partVertexCounts) || record.partVertexCounts.length !== modelParts.length) {
    return null;
  }
  for (let p = 0; p < modelParts.length; p++) {
    if (modelParts[p].geometry.attributes.position.count !== record.partVertexCounts[p]) return null;
  }
  if (!Array.isArray(record.colourMipmaps) || !Array.isArray(record.motionMipmaps)) return null;
  if (needShadows && (!Array.isArray(record.shadowMipmaps) || !record.shadowArea || !record.shadowBox)) {
    return null;
  }
  const bones = {
    count: record.bones.count,
    frames: record.bones.frames,
    spans: record.bones.spans,
    rows: record.bones.rows,
    parts: record.bones.parts.map((meta, p) => ({
      geometry: modelParts[p].geometry,
      material: modelParts[p].material,
      offset: meta.offset,
      bones: meta.bones,
    })),
  };
  const levels = record.levels.map((l) => ({
    index: new THREE.BufferAttribute(l.index, 1),
    ranges: l.ranges,
    meshlets: [],
  }));
  const boneRows = storage(new THREE.StorageBufferAttribute(bones.rows, 4), 'vec4', bones.rows.length / 4).toReadOnly();
  const kind = {
    key,
    unit,
    bones,
    boneRows,
    levels,
    motionScale: record.motionScale,
    tones: record.tones,
    falls: record.falls,
    ...(needShadows ? { shadowArea: record.shadowArea, shadowBox: record.shadowBox } : {}),
  };
  return {
    kind,
    colourMipmaps: record.colourMipmaps,
    motionMipmaps: record.motionMipmaps,
    shadowMipmaps: needShadows ? record.shadowMipmaps : null,
  };
}

/** Load a GLB via GLTFLoader, caching its raw ArrayBuffer in the shared game cache so repeat loads avoid network fetches. */
export async function loadGlbCached(loader, cache, url, signal) {
  if (!cache || typeof loader.parseAsync !== 'function') {
    return loader.loadAsync(url);
  }
  const dir = url.slice(0, url.lastIndexOf('/') + 1);
  const cachedBuf = await cache.getGlb(url);
  if (signal?.aborted) throw Object.assign(new Error('Aborted'), { name: 'AbortError' });
  if (cachedBuf) {
    // Pass a copy in case meshopt workers detach the ArrayBuffer during parsing.
    return loader.parseAsync(cachedBuf.slice(0), dir);
  }
  const res = await fetch(url, { signal });
  if (!res.ok) throw new Error(`HTTP ${res.status} loading ${url}`);
  const buf = await res.arrayBuffer();
  if (signal?.aborted) throw Object.assign(new Error('Aborted'), { name: 'AbortError' });
  // Store a clean copy before parseAsync touches the buffer.
  cache.putGlb(url, buf.slice(0));
  return loader.parseAsync(buf, dir);
}

// Muster uses the full-resolution, uncompressed live atlas. Persist the
// original RGBA bytes losslessly and regenerate its mips on the active GPU.
// One slot per loadout, irrespective of army size or camera. Bump the recipe
// when changing the neutral lighting, armour/cloth shading or clip preparation.
const MUSTER_RECIPE = 'muster-rgba-1';
const MAX_MUSTER_BYTES = 32 * 1024 * 1024;
const LAYERS = ['colour', 'motion', 'shadow'];

export function musterFingerprint(key, unit, layoutMeta) {
  // Local art overrides can change without a new CDN content hash.
  if (!/^https?:\/\/.+[?&]v=[a-f0-9]+(?:&|$)/i.test(unit.url)) return null;
  return [MUSTER_RECIPE, prebakeFingerprint(key, unit, layoutMeta),
    unit.iron, unit.pike, unit.banner, layoutMeta.revision, layoutMeta.bakeScale].join(':');
}

// The bake worker already owns the GPU readbacks. Stream chunks directly
// from those arrays instead of cloning a 96 MiB colour atlas on the UI thread.
export async function compressMusterLayers(colour, motion, shadow) {
  /** @type {Record<string, Blob>} */
  const layers = {};
  for (const [name, bytes] of Object.entries({ colour, motion, shadow })) {
    let cursor = 0;
    const stream = new ReadableStream({
      pull(controller) {
        if (cursor >= bytes.byteLength) return controller.close();
        const chunk = bytes.subarray(cursor, cursor + 1024 * 1024);
        cursor += chunk.byteLength;
        controller.enqueue(chunk);
      },
    });
    layers[name] = await new Response(stream.pipeThrough(new CompressionStream('gzip'))).blob();
  }
  return layers;
}

function withinBudget(bin, layers) {
  if (!bin || !LAYERS.every(name => layers?.[name] instanceof Blob)) return false;
  return LAYERS.reduce((total, name) => total + layers[name].size, bin.byteLength) <= MAX_MUSTER_BYTES;
}

export function packMusterBake(kind, layoutMeta, fingerprint, layers) {
  const { key, unit, bones, levels } = kind;
  const { bin, manifest } = packPrebakeBundle({
    key, unit, bones, levels, split: kind, layoutMeta, picturesMeta: { ...layoutMeta, ...kind },
  });
  return withinBudget(bin, layers) ? { fingerprint, manifest, bin, layers } : null;
}

// Inflate only one layer at a time and bound the output by the actual GPU
// target size. Truncated, corrupt and old records all fall back to a live bake.
async function inflateLayer(blob, length, signal) {
  const bytes = new Uint8Array(length);
  let at = 0;
  await blob.stream().pipeThrough(new DecompressionStream('gzip')).pipeTo(new WritableStream({
    write(chunk) {
      bytes.set(chunk, at);
      at += chunk.byteLength;
    },
  }), { signal });
  if (at !== length) throw new Error('Incomplete atlas layer');
  return bytes;
}

export async function restoreMusterBake(record, { key, unit, modelParts, layoutMeta, THREE, signal, upload }) {
  if (!record || signal?.aborted) return null;
  const textures = {};
  try {
    const { bin, manifest, layers } = record;
    const fingerprint = musterFingerprint(key, unit, layoutMeta);
    if (!fingerprint || record.fingerprint !== fingerprint || !withinBudget(bin, layers)) return null;
    for (const name of LAYERS) {
      const prefix = name === 'colour' ? 'atlas' : name;
      const width = layoutMeta[prefix + 'Width'], height = layoutMeta[prefix + 'Height'];
      if (width !== manifest.pictures[prefix + 'Width'] || height !== manifest.pictures[prefix + 'Height']) return null;
      textures[name] = new THREE.DataTexture(null, width, height);
      textures[name].generateMipmaps = true;
    }
    const hit = unpackPrebakeBundle({
      bin, manifest, modelParts, textures, needMeshlets: true, needShadows: true,
      expectedFingerprint: prebakeFingerprint(key, unit, layoutMeta), THREE,
    });
    if (!hit) return null;
    for (const name of LAYERS) {
      const texture = textures[name], { width, height } = texture.image;
      texture.image.data = await inflateLayer(layers[name], width * height * 4, signal);
      if (signal?.aborted) return null;
      upload(name, texture);
      texture.image.data = null;
      texture.dispose();
      delete textures[name];
    }
    delete hit.atlas;
    delete hit.motion;
    delete hit.shadowAtlas;
    hit.bones.frames = hit.frames;
    return hit;
  } catch {
    return null;
  } finally {
    for (const texture of Object.values(textures)) texture.dispose();
  }
}
