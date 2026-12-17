// BC3 (DXT5) for the army's baked atlases. A 3072 × 4608 RGBA8 atlas with
// its mip levels is 75 MB on the GPU; as BC3 it is a quarter of that. The
// atlas is read back once it is baked, its mip levels are built here on the
// CPU, and a small pool of workers encodes them.
//
// Row order: `renderer.readRenderTargetPixelsAsync` hands back a WebGPU
// render target's rows top first, row 0 being the texture's row 0, which the
// pictures sample at v = 0. A CompressedTexture's data is written to the
// texture as it stands (three never flips compressed data), so its first row
// of blocks is row 0 too, and the readback goes in unflipped: the compressed
// atlas samples exactly where the baked one did.
import { THREE } from '../vendor/crossing-cf7c979f.mjs';
import { bc3Bytes, encodeRows, mipChain } from './pictureCodecCore.mjs';

/** Whether this WebGPU device can sample BC textures. */
export function bcSupported(renderer) {
  return !!renderer?.backend?.device?.features?.has('texture-compression-bc');
}

// Block rows a worker is sent at a time: 128 texel rows of a 3072-wide level
// is 1.5 MB, small enough to keep every worker busy to the end.
const ROWS_PER_JOB = 32;
// Levels smaller than this many block rows are encoded on this thread: the
// round trip would cost more than the work.
const SMALL_LEVEL = 16;

// Up to six workers, leaving a core for the page.
const autoWorkers = () => Math.min(6, Math.max(1, (globalThis.navigator?.hardwareConcurrency ?? 4) - 1));
const spawnWorker = () => new Worker(new URL('./pictureCodecWorker.mjs', import.meta.url), { type: 'module' });

/**
 * BC3-encode a baked atlas and its full mip chain.
 * @param {Uint8Array} rgba width × height RGBA8 texels, rows top first,
 *   premultiplied (as readRenderTargetPixelsAsync returns a baked atlas)
 * @param {{ srgb?: boolean, premultiplied?: boolean, workers?: number, spawn?: () => Worker }} options
 *   srgb: the bytes are sRGB-encoded and the mip levels average in linear
 *   light (true for colour, false for data such as the motion atlas).
 *   premultiplied: a texel of zero alpha is clear and its colour is
 *   fitted to black, not to the block (false for data in the alpha).
 *   workers: how many to encode with (0 encodes on this thread).
 * @returns {Promise<{ mipmaps: { data: Uint8Array, width: number, height: number }[],
 *   format: number, width: number, height: number, srgb: boolean }>}
 */
export async function compressAtlas(rgba, width, height, { srgb = true, premultiplied = true, workers = autoWorkers(), spawn = spawnWorker } = {}) {
  if (width % 4 || height % 4) throw new Error(`BC3 needs an atlas a multiple of 4 each way, not ${width} × ${height}.`);
  if (rgba.length < width * height * 4) throw new Error('The atlas has fewer bytes than its size.');
  const levels = mipChain(rgba, width, height, srgb);
  const mipmaps = levels.map(({ width: w, height: h }) => ({ data: new Uint8Array(bc3Bytes(w, h)), width: w, height: h }));
  // The jobs: each level's block rows, a stretch at a time. Small levels
  // are done here and now.
  const jobs = [];
  levels.forEach(({ data, width: w, height: h }, level) => {
    const rows = Math.ceil(h / 4);
    if (rows < SMALL_LEVEL || workers === 0) {
      mipmaps[level].data.set(encodeRows(data, w, h, 0, rows, 0, premultiplied));
      return;
    }
    for (let from = 0; from < rows; from += ROWS_PER_JOB) jobs.push({ level, from, to: Math.min(rows, from + ROWS_PER_JOB) });
  });
  if (!jobs.length) return { mipmaps, format: THREE.RGBA_S3TC_DXT5_Format, width, height, srgb };
  const size = Math.max(1, Math.min(workers, jobs.length));
  const pool = Array.from({ length: size }, spawn);
  try {
    let next = 0;
    await Promise.all(pool.map((worker) => new Promise((resolve, reject) => {
      const send = () => {
        if (next >= jobs.length) { resolve(); return; }
        const job = next++, { level, from, to } = jobs[job];
        const { data, width: w, height: h } = levels[level];
        // Only the texel rows this stretch of blocks covers, copied so it can
        // be handed over without copying again.
        const firstRow = from * 4, lastRow = Math.min(h, to * 4);
        const rows = data.slice(firstRow * w * 4, lastRow * w * 4);
        worker.postMessage({ job, rgba: rows, width: w, height: h, rowFrom: from, rowTo: to, firstRow, premultiplied }, [rows.buffer]);
      };
      worker.onmessage = ({ data: { job, blocks } }) => {
        const { level, from } = jobs[job];
        mipmaps[level].data.set(blocks, from * Math.ceil(levels[level].width / 4) * 16);
        send();
      };
      worker.onerror = (event) => reject(new Error(event.message || 'A picture codec worker failed to load.'));
      send();
    })));
  } finally {
    for (const worker of pool) worker.terminate();
  }
  return { mipmaps, format: THREE.RGBA_S3TC_DXT5_Format, width, height, srgb };
}

/** A sampled CompressedTexture of compressAtlas's result, filtered as the
 *  baked atlas is (trilinear). */
export function atlasTexture({ mipmaps, format, width, height, srgb }) {
  const texture = new THREE.CompressedTexture(mipmaps, width, height, format, THREE.UnsignedByteType);
  texture.colorSpace = srgb ? THREE.SRGBColorSpace : THREE.NoColorSpace;
  texture.minFilter = THREE.LinearMipmapLinearFilter;
  texture.magFilter = THREE.LinearFilter;
  texture.generateMipmaps = false;
  texture.needsUpdate = true;
  return texture;
}
