import { test } from 'node:test';
import assert from 'node:assert/strict';
import { existsSync, readFileSync } from 'node:fs';
import { Worker } from 'node:worker_threads';
import { cpus } from 'node:os';
import { bc3Bytes, encodeLevel, levelSize, mipChain } from '../../../public/crossing/pictureCodecCore.mjs';
import { atlasTexture, bcSupported, compressAtlas } from '../../../public/crossing/pictureCodec.mjs';

// A reference BC3 decoder, written from the format: 16 bytes a block, the
// alpha half (two 8-bit ends, sixteen 3-bit indices) then the colour half
// (two 5:6:5 ends, sixteen 2-bit indices, always four colours).
function decode(blocks: Uint8Array, width: number, height: number) {
  const out = new Uint8Array(width * height * 4);
  const across = Math.ceil(width / 4);
  for (let by = 0; by < Math.ceil(height / 4); by++) for (let bx = 0; bx < across; bx++) {
    const o = (by * across + bx) * 16;
    const a0 = blocks[o], a1 = blocks[o + 1];
    const alpha = a0 > a1
      ? [a0, a1, ...[1, 2, 3, 4, 5, 6].map(i => Math.floor(((7 - i) * a0 + i * a1) / 7))]
      : [a0, a1, ...[1, 2, 3, 4].map(i => Math.floor(((5 - i) * a0 + i * a1) / 5)), 0, 255];
    // The 48 index bits, as two 24-bit halves.
    const low = blocks[o + 2] | (blocks[o + 3] << 8) | (blocks[o + 4] << 16);
    const high = blocks[o + 5] | (blocks[o + 6] << 8) | (blocks[o + 7] << 16);
    const c0 = blocks[o + 8] | (blocks[o + 9] << 8), c1 = blocks[o + 10] | (blocks[o + 11] << 8);
    const rgb = (c: number) => [((c >> 11) & 31) * 255 / 31, ((c >> 5) & 63) * 255 / 63, (c & 31) * 255 / 31];
    const e0 = rgb(c0), e1 = rgb(c1);
    const palette = [e0, e1, e0.map((v, k) => (2 * v + e1[k]) / 3), e0.map((v, k) => (v + 2 * e1[k]) / 3)];
    const cbits = (blocks[o + 12] | (blocks[o + 13] << 8) | (blocks[o + 14] << 16) | (blocks[o + 15] << 24)) >>> 0;
    for (let n = 0; n < 16; n++) {
      const x = bx * 4 + (n & 3), y = by * 4 + (n >> 2);
      if (x >= width || y >= height) continue;
      const c = palette[(cbits >>> (2 * n)) & 3], p = (y * width + x) * 4;
      out[p] = Math.round(c[0]); out[p + 1] = Math.round(c[1]); out[p + 2] = Math.round(c[2]);
      out[p + 3] = alpha[((n < 8 ? low : high) >> (3 * (n & 7))) & 7];
    }
  }
  return out;
}

/** PSNR over the colour channels, and over alpha, in dB. */
function psnr(a: Uint8Array, b: Uint8Array) {
  let colour = 0, alpha = 0;
  for (let i = 0; i < a.length; i += 4) {
    for (let k = 0; k < 3; k++) colour += (a[i + k] - b[i + k]) ** 2;
    alpha += (a[i + 3] - b[i + 3]) ** 2;
  }
  const db = (sum: number, n: number) => (sum ? 10 * Math.log10(255 * 255 / (sum / n)) : Infinity);
  return { colour: db(colour, (a.length / 4) * 3), alpha: db(alpha, a.length / 4) };
}

const image = (w: number, h: number, f: (x: number, y: number) => number[]) => {
  const out = new Uint8Array(w * h * 4);
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) out.set(f(x, y), (y * w + x) * 4);
  return out;
};
const roundTrip = (rgba: Uint8Array, w: number, h: number) => psnr(rgba, decode(encodeLevel(rgba, w, h), w, h));

test('smooth gradients come back within the format\'s 5:6:5 steps', () => {
  const g = image(256, 128, (x, y) => [x, y * 2, (x + y) & 255, 255]);
  const { colour, alpha } = roundTrip(g, 256, 128);
  assert.ok(colour > 40, `colour ${colour.toFixed(1)} dB`);
  assert.equal(alpha, Infinity);
  // A soft alpha ramp keeps its steps too.
  const ramp = image(64, 64, (x) => [200, 120, 40, x * 4]);
  assert.ok(roundTrip(ramp, 64, 64).alpha > 44, `alpha ${roundTrip(ramp, 64, 64).alpha.toFixed(1)} dB`);
});

test('hard alpha edges are exact, and clear black stays zero bytes', () => {
  // A figure over transparent black, edges through the middle of blocks,
  // premultiplied as the bake draws it.
  const fig = image(64, 64, (x, y) => (Math.hypot(x - 30, y - 34) < 17 ? [180 - x, 90 + y, 60, 255] : [0, 0, 0, 0]));
  const blocks = encodeLevel(fig, 64, 64);
  const back = decode(blocks, 64, 64);
  for (let i = 3; i < fig.length; i += 4) assert.equal(back[i], fig[i]);
  // Off the figure: clear, and as dark as the block's colours allow (the
  // darker end of the block).
  for (let i = 0; i < fig.length; i += 4) if (!fig[i + 3]) assert.ok(back[i] + back[i + 1] + back[i + 2] <= 3 * 200, `${back.subarray(i, i + 4)}`);
  // A block off the figure altogether is sixteen zero bytes.
  assert.ok(blocks.subarray(0, 16).every(b => b === 0));
  // The figure's own colours, over its covered texels only.
  const covered = (img: Uint8Array) => img.filter((_, i) => fig[(i & ~3) + 3] > 0);
  assert.ok(psnr(covered(fig), covered(back)).colour > 38, `covered ${psnr(covered(fig), covered(back)).colour.toFixed(1)} dB`);
  assert.ok(psnr(fig, back).colour > 34, `colour ${psnr(fig, back).colour.toFixed(1)} dB`);
});

test('the mip chain averages in linear light, runs to 1 × 1 and pads the small levels\' blocks', () => {
  // Black and white texels average to linear mid grey, which is sRGB 188, not 128.
  const checks = image(4, 4, (x, y) => ((x + y) & 1 ? [255, 255, 255, 255] : [0, 0, 0, 255]));
  const levels = mipChain(checks, 4, 4, true);
  assert.deepEqual(levels.map(l => [l.width, l.height]), [[4, 4], [2, 2], [1, 1]]);
  assert.deepEqual([...levels[1].data.subarray(0, 4)], [188, 188, 188, 255]);
  // Data (srgb false) averages its bytes as they are.
  assert.deepEqual([...mipChain(checks, 4, 4, false)[1].data.subarray(0, 4)], [128, 128, 128, 255]);
  // Premultiplied: a covered texel beside three clear ones is a quarter of
  // him, at a quarter of the alpha, and dividing by alpha gives him back.
  const lone = image(2, 2, (x, y) => (x + y ? [0, 0, 0, 0] : [255, 0, 0, 255]));
  assert.deepEqual([...mipChain(lone, 2, 2, false)[1].data], [64, 0, 0, 64]);
  // The army atlas's shape: odd levels on the way down, and 16 bytes a block
  // even for the 2 × 1 and 1 × 1 tails.
  const sizes = mipChain(new Uint8Array(3072 * 4608 * 4), 3072, 4608).map(l => [l.width, l.height]);
  assert.deepEqual(sizes, Array.from({ length: 13 }, (_, k) => levelSize(3072, 4608, k)));
  assert.deepEqual(sizes.at(-1), [1, 1]);
  assert.equal(bc3Bytes(1, 1), 16);
  assert.equal(bc3Bytes(6, 9), 2 * 3 * 16);
  const tiny = image(2, 1, () => [10, 200, 30, 128]);
  assert.ok(roundTrip(tiny, 2, 1).colour > 40);
});

test('compressAtlas: a whole chain, the same bytes from a pool as on one thread', async () => {
  const w = 256, h = 512;
  const fig = image(w, h, (x, y) => ((x >> 5) + (y >> 5)) & 1 ? [x, y & 255, 90, 255] : [0, 0, 0, 0]);
  const alone = await compressAtlas(fig, w, h, { workers: 0 });
  const pooled = await compressAtlas(fig, w, h, { workers: 3, spawn: nodeWorker });
  assert.equal(alone.format, 33779); // THREE.RGBA_S3TC_DXT5_Format
  assert.equal(alone.mipmaps.length, 10);
  alone.mipmaps.forEach((m, k) => assert.deepEqual(pooled.mipmaps[k].data, m.data));
  const texture = atlasTexture(alone);
  assert.equal(texture.isCompressedTexture, true);
  assert.equal(texture.colorSpace, 'srgb');
  assert.equal(texture.generateMipmaps, false);
  assert.equal(bcSupported(undefined), false);
  assert.equal(bcSupported({ backend: { device: { features: new Set(['texture-compression-bc']) } } }), true);
  await assert.rejects(compressAtlas(new Uint8Array(6 * 4 * 4), 6, 4), /multiple of 4/);
});

// A baked crop of a real army atlas (a unit's walk from a few views), read
// back in the browser once and saved as raw RGBA: ATLAS_CROP=<file>, and
// ATLAS_CROP_SIZE=768x768 by default. Skipped without one.
const crop = process.env.ATLAS_CROP;
test('a real baked atlas crop round-trips cleanly', { skip: !crop || !existsSync(crop) }, () => {
  const [w, h] = (process.env.ATLAS_CROP_SIZE ?? '768x768').split('x').map(Number);
  const rgba = new Uint8Array(readFileSync(crop!));
  const levels = mipChain(rgba, w, h, true);
  for (const [k, level] of levels.slice(0, 4).entries()) {
    const { colour, alpha } = roundTrip(level.data, level.width, level.height);
    console.log(`level ${k}: colour ${colour.toFixed(1)} dB, alpha ${alpha.toFixed(1)} dB`);
    // Measured on two crops of the goblin's atlas: 38.4 and 38.5 dB of colour
    // at full size, 34.5 and 35.0 at a quarter; alpha 39 dB and up to there, 35 at an eighth.
    assert.ok(colour > [37.5, 35.5, 34, 33][k] && alpha > [38, 38, 38, 33][k], `level ${k}: colour ${colour.toFixed(1)}, alpha ${alpha.toFixed(1)}`);
  }
});

test('encode speed: blocks a second, one thread and a pool', async () => {
  // Half covered, as an atlas is: clear blocks cost almost nothing.
  const w = 1024, h = 1024;
  const fig = image(w, h, (x, y) => (Math.hypot((x % 96) - 48, (y % 96) - 48) < 36 ? [(x * 7) & 255, (y * 3) & 255, (x ^ y) & 255, 255] : [0, 0, 0, 0]));
  const blocks = (w / 4) * (h / 4);
  let t = performance.now();
  encodeLevel(fig, w, h);
  const single = blocks / ((performance.now() - t) / 1000);
  const busy = image(w, h, (x, y) => [(x * 7) & 255, (y * 3) & 255, (x ^ y) & 255, 255]);
  t = performance.now();
  encodeLevel(busy, w, h);
  const singleBusy = blocks / ((performance.now() - t) / 1000);
  const workers = Math.min(6, cpus().length - 1);
  // A 3072 × 4608 atlas, every block covered: the worst case.
  const big = new Uint8Array(3072 * 4608 * 4);
  for (let i = 0; i < big.length; i++) big[i] = (i * 2654435761) >>> 24;
  t = performance.now();
  await compressAtlas(big, 3072, 4608, { workers, spawn: nodeWorker });
  const poolSeconds = (performance.now() - t) / 1000;
  const chainBlocks = Array.from({ length: 13 }, (_, k) => levelSize(3072, 4608, k))
    .reduce((sum, [lw, lh]) => sum + Math.ceil(lw / 4) * Math.ceil(lh / 4), 0);
  console.log(`one thread: ${(single / 1e6).toFixed(2)} M blocks/s half covered, ${(singleBusy / 1e6).toFixed(2)} M blocks/s fully covered`);
  console.log(`pool of ${workers}: 3072 × 4608 atlas, full chain (${chainBlocks} blocks, mips included) in ${poolSeconds.toFixed(2)} s, ${(chainBlocks / poolSeconds / 1e6).toFixed(2)} M blocks/s`);
  assert.ok(singleBusy > 2e5, 'one thread under 200k blocks a second');
});

// pictureCodec's pool speaks the browser's Worker API; node's worker_threads
// stand in for it here, running the same encoder.
const core = new URL('../../../public/crossing/pictureCodecCore.mjs', import.meta.url).href;
function nodeWorker() {
  const worker = new Worker(`
    const { parentPort } = require('node:worker_threads');
    import(${JSON.stringify(core)}).then(({ encodeRows }) => parentPort.on('message', ({ job, rgba, width, height, rowFrom, rowTo, firstRow, premultiplied }) => {
      const blocks = encodeRows(rgba, width, height, rowFrom, rowTo, firstRow, premultiplied);
      parentPort.postMessage({ job, blocks }, [blocks.buffer]);
    }));`, { eval: true });
  const shim = {
    onmessage: null as null | ((e: { data: unknown }) => void),
    onerror: null as null | ((e: { message: string }) => void),
    postMessage: (message: unknown, transfer: ArrayBuffer[]) => worker.postMessage(message, transfer),
    terminate: () => { void worker.terminate(); },
  };
  worker.on('message', data => shim.onmessage?.({ data }));
  worker.on('error', e => shim.onerror?.(e));
  return shim as unknown as globalThis.Worker;
}
