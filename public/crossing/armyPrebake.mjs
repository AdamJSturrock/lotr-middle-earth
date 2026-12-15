// Prebaked GPU army unit codec and loader.
//
// Plain ES module importing only sibling .mjs files so it runs identically in
// the browser and under Node (tsx --test). Packs and unpacks the deterministic
// per-unit bake outputs (bone rows, simplified LOD indices, meshlet clusters
// and per-frame bounding spheres, impostor/motion/shadow metadata) alongside
// KTX2-compressed atlases, with fingerprint validation and clean fallback to
// live baking on any version, layout, unit, or mesh mismatch.
import {
  atlasSize, azimuths, cellPx, elevations, fallPoses, levelErrors, levelShares,
  poseColumns, poses, shadowAtlasSize, shadowCellPx, strikePoses, sunTurns, viewColumns,
} from './armyLayout.mjs';
import { meshletSize } from './meshlets.mjs';

export const PREBAKE_FORMAT_VERSION = 1;

const LOCAL_PREBAKE_BASE = '/assets/crossing/army-bakes';
const CDN_PREBAKE_BASE = 'https://assets.shardsofstone.com/assets/crossing/army-bakes';

/** Default base URL for prebaked unit bundles: local path on localhost/Node,
 *  R2 CDN everywhere else. */
export function defaultPrebakeBase(loc = globalThis.location) {
  const host = loc?.hostname;
  if (!host || host === 'localhost' || host === '127.0.0.1') return LOCAL_PREBAKE_BASE;
  return CDN_PREBAKE_BASE;
}

/** Canonical JSON serialization with sorted keys and normalized -0. */
function stableJson(value) {
  if (value === null || value === undefined) return 'null';
  if (typeof value === 'number') {
    if (!Number.isFinite(value)) return 'null';
    return JSON.stringify(Object.is(value, -0) ? 0 : value);
  }
  if (typeof value !== 'object') return JSON.stringify(value);
  if (Array.isArray(value)) return `[${value.map((v) => stableJson(v)).join(',')}]`;
  const keys = Object.keys(value).sort();
  return `{${keys.map((k) => `${JSON.stringify(k)}:${stableJson(value[k])}`).join(',')}}`;
}

/** 64-bit FNV-1a hash over UTF-8 bytes, returned as 16 lowercase hex chars. */
function fnv1a64(str) {
  const bytes = new TextEncoder().encode(str);
  let hash = 0xcbf29ce484222325n;
  const prime = 0x100000001b3n;
  const mask = 0xffffffffffffffffn;
  for (let i = 0; i < bytes.length; i++) {
    hash ^= BigInt(bytes[i]);
    hash = (hash * prime) & mask;
  }
  return hash.toString(16).padStart(16, '0');
}

/**
 * Deterministic fingerprint covering the prebake format version, unit key and
 * configuration, all armyLayout/meshlets bake constants, and runtime bake
 * parameters (`boneRate`, `sun`). Any change invalidates stale bakes cleanly.
 */
export function prebakeFingerprint(key, unit, layoutMeta = {}) {
  const payload = {
    formatVersion: PREBAKE_FORMAT_VERSION,
    key: String(key),
    unit: {
      url: unit?.url ?? null,
      clipsUrl: unit?.clipsUrl ?? null,
      clips: unit?.clips ? {
        walk: unit.clips.walk ?? null,
        strike: unit.clips.strike ?? null,
        fall: unit.clips.fall ?? null,
      } : null,
      ...(unit?.variants ? {
        variants: {
          strike: Array.isArray(unit.variants.strike) ? unit.variants.strike : [],
          fall: Array.isArray(unit.variants.fall) ? unit.variants.fall : [],
        },
      } : {}),
      height: unit?.height ?? null,
      colour: unit?.colour ?? null,
      tint: Boolean(unit?.tint),
      yaw: unit?.yaw ?? 0,
      topple: unit?.topple ?? null,
    },
    layout: {
      poses: layoutMeta.poses ?? poses,
      strikePoses: layoutMeta.strikePoses ?? strikePoses,
      fallPoses: layoutMeta.fallPoses ?? fallPoses,
      azimuths: layoutMeta.azimuths ?? azimuths,
      elevations: layoutMeta.elevations ?? elevations,
      cellPx: layoutMeta.cellPx ?? cellPx,
      viewColumns: layoutMeta.viewColumns ?? viewColumns,
      poseColumns: layoutMeta.poseColumns ?? poseColumns,
      sunTurns: layoutMeta.sunTurns ?? sunTurns,
      shadowCellPx: layoutMeta.shadowCellPx ?? shadowCellPx,
      levelShares: layoutMeta.levelShares ?? levelShares,
      levelErrors: layoutMeta.levelErrors ?? levelErrors,
      meshletSize: layoutMeta.meshletSize ?? meshletSize,
      boneRate: layoutMeta.boneRate ?? null,
      sun: Array.isArray(layoutMeta.sun) ? layoutMeta.sun.map(Number) : null,
      ...(layoutMeta.strikes != null ? { strikes: layoutMeta.strikes } : {}),
      ...(layoutMeta.falls != null ? { falls: layoutMeta.falls } : {}),
      ...(layoutMeta.motionShare != null ? { motionShare: layoutMeta.motionShare } : {}),
    },
  };
  return `v${PREBAKE_FORMAT_VERSION}-${fnv1a64(stableJson(payload))}`;
}

function align4(n) {
  return (n + 3) & ~3;
}

/** Packs a baked unit's CPU/GPU geometry, bone, meshlet, and picture metadata
 *  into a plain JSON `manifest` and a single 4-byte-aligned binary `bin`. */
export function packPrebakeBundle({ key, unit, layoutMeta = {}, bones, levels, split = null, picturesMeta }) {
  const chunks = [];
  let cursor = 0;

  const pushTyped = (typed) => {
    cursor = align4(cursor);
    const bytes = new Uint8Array(typed.buffer, typed.byteOffset, typed.byteLength);
    const desc = { byteOffset: cursor, byteLength: bytes.byteLength, count: typed.length };
    chunks.push({ byteOffset: cursor, bytes });
    cursor = align4(cursor + bytes.byteLength);
    return desc;
  };

  const rowsArr = bones.rows instanceof Float32Array ? bones.rows : new Float32Array(bones.rows);
  const rowsDesc = pushTyped(rowsArr);

  const bonesParts = bones.parts.map((part) => {
    const vertexCount = part.vertexCount ?? part.geometry?.attributes?.position?.count;
    if (!Number.isInteger(vertexCount) || vertexCount < 0) {
      throw new Error(`Invalid vertexCount for unit "${key}"`);
    }
    return {
      offset: part.offset,
      bones: part.bones ?? bones.count,
      vertexCount,
    };
  });

  const levelDescs = levels.map((level) => {
    const rawIndex = level.index?.array ?? level.index;
    const indexArr = rawIndex instanceof Uint32Array ? rawIndex : Uint32Array.from(rawIndex);
    const indexDesc = pushTyped(indexArr);
    const meshlets = split ? (level.meshlets ?? []).map((m) => {
      const cornersArr = m.corners instanceof Uint32Array ? m.corners : Uint32Array.from(m.corners);
      const triLen = m.triangles.length;
      const triArr = new Uint8Array(triLen);
      for (let i = 0; i < triLen; i++) {
        const n = m.triangles[i];
        if (!Number.isInteger(n) || n < 0 || n > 255) {
          throw new RangeError(`Meshlet triangle count ${n} out of uint8 range [0, 255]`);
        }
        triArr[i] = n;
      }
      return {
        count: m.count,
        corners: pushTyped(cornersArr),
        triangles: pushTyped(triArr),
      };
    }) : [];
    return {
      index: indexDesc,
      ranges: level.ranges.map(({ start, count }) => ({ start, count })),
      meshlets,
    };
  });

  let meshletSplit = null;
  if (split) {
    const boundsArr = split.bounds instanceof Float32Array ? split.bounds : new Float32Array(split.bounds);
    const cornersArr = split.corners instanceof Uint32Array ? split.corners : Uint32Array.from(split.corners);
    const verticesArr = split.vertices instanceof Float32Array ? split.vertices : new Float32Array(split.vertices);
    meshletSplit = {
      frames: split.frames,
      vertexBase: Array.from(split.vertexBase),
      bounds: pushTyped(boundsArr),
      corners: pushTyped(cornersArr),
      vertices: pushTyped(verticesArr),
      groups: split.split.map((byLevel) => byLevel.map(({ count, cornerBase, unitFirst }) => ({
        count, cornerBase, unitFirst,
      }))),
    };
  }

  const bin = new Uint8Array(align4(cursor));
  for (const { byteOffset, bytes } of chunks) {
    bin.set(bytes, byteOffset);
  }

  const [defAtlasW, defAtlasH] = atlasSize();
  const [defShadowW, defShadowH] = shadowAtlasSize();
  const hasShadow = picturesMeta.shadow !== null && (picturesMeta.shadow != null || picturesMeta.shadowArea != null);
  const atlasWidth = picturesMeta.atlasWidth ?? picturesMeta.width ?? defAtlasW;
  const atlasHeight = picturesMeta.atlasHeight ?? picturesMeta.height ?? defAtlasH;
  const packSpan = (s) => ({
    start: s.start,
    frames: s.frames,
    duration: s.duration,
    loop: Boolean(s.loop),
  });

  const manifest = {
    formatVersion: PREBAKE_FORMAT_VERSION,
    key: String(key),
    fingerprint: prebakeFingerprint(key, unit, layoutMeta),
    bones: {
      count: bones.count,
      spans: Object.fromEntries(
        Object.entries(bones.spans).map(([name, s]) => [name, Array.isArray(s) ? s.map(packSpan) : packSpan(s)]),
      ),
      parts: bonesParts,
      rows: rowsDesc,
    },
    levels: levelDescs,
    meshletSplit,
    pictures: {
      atlas: picturesMeta.atlas ?? 'colour.ktx2',
      motion: picturesMeta.motion ?? 'motion.ktx2',
      shadow: hasShadow ? (picturesMeta.shadow ?? 'shadow.ktx2') : null,
      atlasWidth,
      atlasHeight,
      motionWidth: picturesMeta.motionWidth ?? atlasWidth / 2,
      motionHeight: picturesMeta.motionHeight ?? atlasHeight / 2,
      shadowWidth: hasShadow ? (picturesMeta.shadowWidth ?? defShadowW) : null,
      shadowHeight: hasShadow ? (picturesMeta.shadowHeight ?? defShadowH) : null,
      motionScale: picturesMeta.motionScale,
      falls: picturesMeta.falls.map(([x, z]) => [x, z]),
      tones: Array.from(picturesMeta.tones),
      shadowArea: picturesMeta.shadowArea ? Array.from(picturesMeta.shadowArea) : null,
      shadowBox: picturesMeta.shadowBox
        ? { min: Array.from(picturesMeta.shadowBox.min), max: Array.from(picturesMeta.shadowBox.max) }
        : null,
    },
  };

  return { manifest, bin };
}

function validateModelParts(manifest, modelParts) {
  if (!manifest?.bones || !Array.isArray(manifest.bones.parts) || !Array.isArray(modelParts)) return false;
  if (manifest.bones.parts.length !== modelParts.length) return false;
  for (let p = 0; p < modelParts.length; p++) {
    const pos = modelParts[p]?.geometry?.attributes?.position;
    if (!pos || pos.count !== manifest.bones.parts[p].vertexCount) return false;
  }
  return true;
}

function readSlice(bytes, desc, TypedCtor) {
  if (!desc || typeof desc !== 'object') return null;
  const { byteOffset, byteLength, count } = desc;
  const bpe = TypedCtor.BYTES_PER_ELEMENT;
  if (!Number.isInteger(byteOffset) || !Number.isInteger(byteLength) || !Number.isInteger(count)) return null;
  if (byteOffset < 0 || byteLength < 0 || count < 0) return null;
  if (byteLength !== count * bpe) return null;
  if (bpe > 1 && (byteOffset % bpe) !== 0) return null;
  if (byteOffset + byteLength > bytes.byteLength) return null;
  return new TypedCtor(bytes.buffer, bytes.byteOffset + byteOffset, count);
}

function wrapTexture(tex, colorSpace, THREE) {
  tex.flipY = false;
  tex.minFilter = THREE.LinearMipmapLinearFilter;
  tex.magFilter = THREE.LinearFilter;
  tex.colorSpace = colorSpace;
  tex.needsUpdate = true;
  return { texture: tex, dispose: () => tex.dispose() };
}

/**
 * Validates and unpacks a prebaked unit bundle into the exact structure
 * `army.mjs` expects from live baking. Returns `null` on any version,
 * fingerprint, model-part, binary-bounds, or missing-section mismatch so the
 * caller can cleanly fall back to live baking.
 */
export function unpackPrebakeBundle({
  manifest,
  bin,
  modelParts,
  textures,
  needMeshlets = false,
  needShadows = false,
  expectedFingerprint,
  THREE,
}) {
  if (!manifest || !bin || !THREE) return null;
  if (manifest.formatVersion !== PREBAKE_FORMAT_VERSION) return null;
  if (expectedFingerprint !== undefined && manifest.fingerprint !== expectedFingerprint) return null;
  if (!validateModelParts(manifest, modelParts)) return null;
  if (!Array.isArray(manifest.levels) || manifest.levels.length !== modelParts.length) return null;
  if (!manifest.pictures || !textures?.colour || !textures?.motion) return null;
  if (needMeshlets && !manifest.meshletSplit) return null;
  if (needShadows && (!manifest.pictures.shadow || !manifest.pictures.shadowArea || !manifest.pictures.shadowBox || !textures.shadow)) {
    return null;
  }

  let bytes = bin instanceof ArrayBuffer ? new Uint8Array(bin) : bin;
  if (!(bytes instanceof Uint8Array)) return null;
  if (bytes.byteOffset % 4 !== 0) {
    bytes = new Uint8Array(bytes);
  }

  const rows = readSlice(bytes, manifest.bones.rows, Float32Array);
  if (!rows) return null;

  const spans = {};
  const copySpan = (s) => ({ start: s.start, frames: s.frames, duration: s.duration, loop: Boolean(s.loop) });
  for (const [name, s] of Object.entries(manifest.bones.spans ?? {})) {
    spans[name] = Array.isArray(s) ? s.map(copySpan) : copySpan(s);
  }

  const bones = {
    spans,
    count: manifest.bones.count,
    rows,
    parts: modelParts.map((part, p) => ({
      geometry: part.geometry,
      material: part.material,
      offset: manifest.bones.parts[p].offset,
      bones: manifest.bones.parts[p].bones,
    })),
  };

  const levels = [];
  for (let p = 0; p < manifest.levels.length; p++) {
    const ld = manifest.levels[p];
    const indexArr = readSlice(bytes, ld.index, Uint32Array);
    if (!indexArr || !Array.isArray(ld.ranges) || !Array.isArray(ld.meshlets)) return null;
    const meshlets = [];
    for (let k = 0; k < ld.meshlets.length; k++) {
      const md = ld.meshlets[k];
      const cornersArr = readSlice(bytes, md.corners, Uint32Array);
      const triU8 = readSlice(bytes, md.triangles, Uint8Array);
      if (!cornersArr || !triU8) return null;
      meshlets.push({
        corners: cornersArr,
        count: md.count,
        triangles: Array.from(triU8),
      });
    }
    levels.push({
      index: new THREE.BufferAttribute(indexArr, 1),
      ranges: ld.ranges.map(({ start, count }) => ({ start, count })),
      meshlets,
    });
  }

  let splitData = null;
  if (needMeshlets) {
    const ms = manifest.meshletSplit;
    const bounds = readSlice(bytes, ms.bounds, Float32Array);
    const corners = readSlice(bytes, ms.corners, Uint32Array);
    const vertices = readSlice(bytes, ms.vertices, Float32Array);
    if (!bounds || !corners || !vertices || !Array.isArray(ms.vertexBase)) return null;

    let cornerAt = 0;
    let meshletAt = 0;
    const split = levels.map((level, p) => level.meshlets.map((m, k) => {
      const g = ms.groups?.[p]?.[k];
      const group = {
        count: g ? g.count : m.count,
        triangles: m.triangles,
        cornerBase: g ? g.cornerBase : cornerAt,
        unitFirst: g ? g.unitFirst : meshletAt,
      };
      cornerAt += m.corners.length;
      meshletAt += m.count;
      return group;
    }));

    splitData = {
      split,
      frames: ms.frames,
      corners,
      vertices,
      vertexBase: Array.from(ms.vertexBase),
      bounds,
    };
  }

  const atlas = wrapTexture(textures.colour, THREE.SRGBColorSpace, THREE);
  const motion = wrapTexture(textures.motion, THREE.NoColorSpace, THREE);
  const shadowExtras = needShadows ? {
    shadowAtlas: wrapTexture(textures.shadow, THREE.NoColorSpace, THREE),
    shadowArea: Array.from(manifest.pictures.shadowArea),
    shadowBox: {
      min: Array.from(manifest.pictures.shadowBox.min),
      max: Array.from(manifest.pictures.shadowBox.max),
    },
  } : {};

  return {
    bones,
    levels,
    atlas,
    motion,
    motionScale: manifest.pictures.motionScale,
    tones: new Float32Array(manifest.pictures.tones),
    falls: manifest.pictures.falls.map(([x, z]) => [x, z]),
    ...shadowExtras,
    ...(splitData ?? {}),
  };
}

function abortError(signal) {
  return signal?.reason instanceof Error
    ? signal.reason
    : Object.assign(new Error('Aborted'), { name: 'AbortError' });
}

function isSafeFilename(name) {
  return typeof name === 'string' && name.length > 0 && !name.includes('..') && !name.includes('/') && !name.includes('\\');
}

/**
 * Fetches and unpacks a prebaked unit bundle from `<baseUrl>/<key>/`.
 * Validates `manifest.json` (version, fingerprint, and model part vertex
 * counts) BEFORE downloading `data.bin` or KTX2 atlases. Returns `null` on
 * any 404, network, decode, or validation miss (never throws unless
 * `signal.aborted`).
 */
export async function loadPrebakedUnit({
  key,
  unit,
  model,
  layoutMeta = {},
  ktx2,
  baseUrl,
  needMeshlets = false,
  needShadows = false,
  signal,
  THREE,
  prepareModelParts,
}) {
  if (signal?.aborted) throw abortError(signal);

  const expectedFingerprint = prebakeFingerprint(key, unit, layoutMeta);
  const base = (baseUrl ?? defaultPrebakeBase()).replace(/\/+$/, '');
  const dir = `${base}/${encodeURIComponent(key)}`;

  let manifest;
  try {
    const res = await fetch(`${dir}/manifest.json`, { signal });
    if (!res.ok) return null;
    manifest = await res.json();
  } catch (err) {
    if (signal?.aborted) throw err;
    return null;
  }

  if (signal?.aborted) throw abortError(signal);
  if (!manifest || manifest.formatVersion !== PREBAKE_FORMAT_VERSION) return null;
  if (manifest.fingerprint !== expectedFingerprint) return null;
  if (needMeshlets && !manifest.meshletSplit) return null;
  if (!manifest.pictures || !isSafeFilename(manifest.pictures.atlas) || !isSafeFilename(manifest.pictures.motion)) {
    return null;
  }
  if (needShadows && (!isSafeFilename(manifest.pictures.shadow) || !manifest.pictures.shadowArea || !manifest.pictures.shadowBox)) {
    return null;
  }

  const resolvedModel = await model;
  if (signal?.aborted) throw abortError(signal);
  const modelParts = prepareModelParts(resolvedModel, unit);
  if (!validateModelParts(manifest, modelParts)) return null;

  const jobs = [
    fetch(`${dir}/data.bin`, { signal }).then(async (res) => {
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      return new Uint8Array(await res.arrayBuffer());
    }),
    ktx2.loadAsync(`${dir}/${manifest.pictures.atlas}`),
    ktx2.loadAsync(`${dir}/${manifest.pictures.motion}`),
  ];
  if (needShadows) {
    jobs.push(ktx2.loadAsync(`${dir}/${manifest.pictures.shadow}`));
  }

  const settled = await Promise.allSettled(jobs);
  const disposeLoaded = () => {
    for (let i = 1; i < settled.length; i++) {
      if (settled[i].status === 'fulfilled') settled[i].value?.dispose?.();
    }
  };

  if (signal?.aborted) {
    disposeLoaded();
    throw abortError(signal);
  }
  if (settled.some((r) => r.status === 'rejected')) {
    disposeLoaded();
    return null;
  }

  const bin = settled[0].value;
  const textures = {
    colour: settled[1].value,
    motion: settled[2].value,
    shadow: needShadows ? settled[3].value : null,
  };

  const unpacked = unpackPrebakeBundle({
    manifest,
    bin,
    modelParts,
    textures,
    needMeshlets,
    needShadows,
    expectedFingerprint,
    THREE,
  });
  if (!unpacked) {
    disposeLoaded();
    return null;
  }
  return unpacked;
}
