/**
 * tools/crossing/ktx2Pack.mjs
 *
 * Encodes raw top-down RGBA8 pixel buffers (such as WebGPU
 * `readRenderTargetPixelsAsync` readbacks from `public/crossing/army.mjs`)
 * into UASTC + Zstd-supercompressed KTX2 textures with full mipmaps via
 * `basisu`, and validates the resulting KTX2 container via `ktx-parse`.
 *
 * Row orientation:
 *   WebGPU `readRenderTargetPixelsAsync` returns row 0 = top. `pngjs` writes
 *   row 0 = top. `basisu` preserves top-down row order by default (no
 *   `-y_flip`, `KTXorientation = rd`), and Three.js `CompressedTexture` with
 *   `flipY = false` uploads row 0 = top to `v = 0` — matching `army.mjs`.
 */

import { execFile } from 'node:child_process';
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, statSync, writeFileSync } from 'node:fs';
import { homedir, tmpdir } from 'node:os';
import { delimiter, dirname, join, resolve } from 'node:path';
import { promisify } from 'node:util';
import {
  KHR_DF_TRANSFER_LINEAR,
  KHR_DF_TRANSFER_SRGB,
  KHR_SUPERCOMPRESSION_ZSTD,
  read as readKtx2,
} from 'ktx-parse';
import { PNG } from 'pngjs';

const execFileAsync = promisify(execFile);

export { KHR_DF_TRANSFER_LINEAR, KHR_DF_TRANSFER_SRGB, KHR_SUPERCOMPRESSION_ZSTD };

const FALLBACK_BASISU_PATHS = [
  '/opt/homebrew/bin/basisu',
  '/usr/local/bin/basisu',
];

const FALLBACK_KTX_PATHS = [
  join(homedir(), '.local', 'ktx-tools', 'bin', 'ktx'),
  '/opt/homebrew/bin/ktx',
  '/usr/local/bin/ktx',
];

function findOptionalBinary(name, envVar, fallbackPaths) {
  if (envVar && process.env[envVar] && existsSync(process.env[envVar])) {
    return process.env[envVar];
  }
  for (const dir of (process.env.PATH || '').split(delimiter)) {
    if (!dir) continue;
    const candidate = join(dir, name);
    if (existsSync(candidate)) return candidate;
  }
  for (const candidate of fallbackPaths) {
    if (existsSync(candidate)) return candidate;
  }
  return null;
}

/** Locate the `basisu` CLI binary. */
export function findBasisu(explicitPath) {
  if (explicitPath) {
    if (!existsSync(explicitPath)) {
      throw new Error(`ktx2Pack: basisu binary not found at ${explicitPath}`);
    }
    return explicitPath;
  }
  const found = findOptionalBinary('basisu', 'BASISU_BIN', FALLBACK_BASISU_PATHS);
  if (found) return found;
  throw new Error(
    'ktx2Pack: `basisu` not found on PATH, BASISU_BIN, or /opt/homebrew/bin/basisu. Install via `brew install basisu`.',
  );
}

/** Locate either `basisu` or KTX-Software 4.x `ktx` CLI binary. */
export function findKtxEncoder({ basisuPath, ktxPath } = {}) {
  if (basisuPath) return { kind: 'basisu', bin: findBasisu(basisuPath) };
  if (ktxPath) {
    if (!existsSync(ktxPath)) throw new Error(`ktx2Pack: ktx binary not found at ${ktxPath}`);
    return { kind: 'ktx', bin: ktxPath };
  }
  const basisu = findOptionalBinary('basisu', 'BASISU_BIN', FALLBACK_BASISU_PATHS);
  if (basisu) return { kind: 'basisu', bin: basisu };
  const ktx = findOptionalBinary('ktx', 'KTX_BIN', FALLBACK_KTX_PATHS);
  if (ktx) return { kind: 'ktx', bin: ktx };
  throw new Error(
    'ktx2Pack: neither `basisu` nor KTX-Software `ktx` was found (checked PATH, ~/.local/ktx-tools/bin/ktx, /opt/homebrew/bin/basisu).',
  );
}

/** Build KTX-Software 4.x `ktx create` args matching `buildBasisuArgs` semantics (top-down, UASTC+Zstd, full mips). */
export function buildKtxCreateArgs({
  inputPng,
  outputKtx2,
  srgb = true,
  uastcLevel = 2,
  uastcRdo = 1.0,
  zstdLevel = 18,
  mipmap = true,
  mipFilter = 'box',
}) {
  const args = [
    'create',
    '--format', srgb ? 'R8G8B8A8_SRGB' : 'R8G8B8A8_UNORM',
    '--assign-tf', srgb ? 'srgb' : 'linear',
    '--encode', 'uastc',
    '--uastc-quality', String(uastcLevel),
  ];
  if (typeof uastcRdo === 'number' && uastcRdo > 0) {
    args.push('--uastc-rdo', '--uastc-rdo-l', String(uastcRdo));
  }
  if (mipmap) {
    args.push('--generate-mipmap');
    if (mipFilter) args.push('--mipmap-filter', String(mipFilter));
  }
  if (typeof zstdLevel === 'number' && zstdLevel > 0) {
    args.push('--zstd', String(zstdLevel));
  }
  args.push(inputPng, outputKtx2);
  return args;
}

/** Expected full mipmap chain length for a 2D texture of size width × height. */
export function expectedMipCount(width, height) {
  return Math.floor(Math.log2(Math.max(width, height))) + 1;
}

/** Write a raw top-down RGBA8 buffer to an 8-bit RGBA PNG file (row 0 = top). */
export function writeRgbaPng(rgba, width, height, pngPath) {
  const expected = width * height * 4;
  if (!(rgba instanceof Uint8Array || rgba instanceof Uint8ClampedArray)) {
    throw new TypeError('ktx2Pack: rgba must be a Uint8Array, Uint8ClampedArray, or Buffer');
  }
  if (rgba.byteLength !== expected) {
    throw new Error(`ktx2Pack: rgba byteLength (${rgba.byteLength}) !== ${width}×${height}×4 (${expected})`);
  }
  const png = new PNG({ width, height, colorType: 6, bitDepth: 8, inputHasAlpha: true });
  // Copy into png.data so Buffer slices / Uint8ClampedArray views always work cleanly.
  png.data.set(rgba);
  const encoded = PNG.sync.write(png, { colorType: 6, bitDepth: 8 });
  writeFileSync(pngPath, encoded);
  return encoded.byteLength;
}

/**
 * Inspect a KTX2 buffer with `ktx-parse` and return its key header & DFD fields.
 *
 * @param {Uint8Array | Buffer} buffer
 * @returns {{
 *   pixelWidth: number,
 *   pixelHeight: number,
 *   levelCount: number,
 *   supercompressionScheme: number,
 *   vkFormat: number,
 *   transferFunction: number | null,
 *   colorModel: number | null,
 *   orientation: string | null,
 * }}
 */
export function inspectKtx2(buffer) {
  const bytes = buffer instanceof Uint8Array ? buffer : new Uint8Array(buffer);
  const container = readKtx2(bytes);
  const dfd = container.dataFormatDescriptor?.[0] ?? null;
  const rawOrientation = container.keyValue?.KTXorientation ?? null;
  const orientation = typeof rawOrientation === 'string'
    ? rawOrientation.replace(/\0+$/, '')
    : null;
  return {
    pixelWidth: container.pixelWidth,
    pixelHeight: container.pixelHeight,
    levelCount: container.levels.length,
    supercompressionScheme: container.supercompressionScheme,
    vkFormat: container.vkFormat,
    transferFunction: dfd?.transferFunction ?? null,
    colorModel: dfd?.colorModel ?? null,
    orientation,
  };
}

/**
 * Build the `basisu` argument list for encoding an RGBA8 PNG to UASTC+Zstd KTX2.
 * Preserves top-down row orientation (no `-y_flip`).
 */
export function buildBasisuArgs({
  inputPng,
  outputKtx2,
  srgb = true,
  uastcLevel = 2,
  uastcRdo = 1.0,
  zstdLevel = 18,
  mipmap = true,
  mipFilter = 'box',
  forceAlpha = true,
  quiet = true,
}) {
  const args = [
    '-ktx2',
    '-uastc',
    '-uastc_level', String(uastcLevel),
  ];
  if (typeof uastcRdo === 'number' && uastcRdo > 0) {
    args.push('-uastc_rdo_l', String(uastcRdo));
  }
  if (typeof zstdLevel === 'number' && zstdLevel > 0) {
    args.push('-ktx2_zstandard_level', String(zstdLevel));
  }
  if (mipmap) {
    args.push('-mipmap', '-mip_clamp');
    if (mipFilter) args.push('-mip_filter', String(mipFilter));
  }
  args.push(srgb ? '-srgb' : '-linear');
  if (forceAlpha) {
    args.push('-force_alpha');
  }
  if (quiet) {
    args.push('-quiet');
  }
  args.push('-output_file', outputKtx2, '-file', inputPng);
  return args;
}

/**
 * Encode a raw top-down RGBA8 buffer to a UASTC + Zstd-supercompressed KTX2
 * file with mipmaps using `basisu`, and validate the output with `ktx-parse`.
 *
 * @param {{
 *   rgba: Uint8Array | Uint8ClampedArray | Buffer,
 *   width: number,
 *   height: number,
 *   outPath: string,
 *   srgb?: boolean,
 *   uastcLevel?: number,
 *   uastcRdo?: number | null,
 *   zstdLevel?: number,
 *   mipmap?: boolean,
 *   mipFilter?: string | null,
 *   forceAlpha?: boolean,
 *   basisuPath?: string,
 * }} opts
 */
export async function encodeRgbaToKtx2(opts) {
  const {
    rgba,
    width,
    height,
    outPath,
    srgb = true,
    uastcLevel = 2,
    uastcRdo = 1.0,
    zstdLevel = 18,
    mipmap = true,
    mipFilter = 'box',
    forceAlpha = true,
    basisuPath,
    ktxPath,
  } = opts;

  if (!Number.isInteger(width) || !Number.isInteger(height) || width <= 0 || height <= 0) {
    throw new Error(`ktx2Pack: invalid dimensions ${width}×${height}`);
  }
  if (!outPath) {
    throw new Error('ktx2Pack: outPath is required');
  }

  const encoder = findKtxEncoder({ basisuPath, ktxPath });
  const absOut = resolve(outPath);
  mkdirSync(dirname(absOut), { recursive: true });

  const workDir = mkdtempSync(join(tmpdir(), 'crossing-ktx2-'));
  const tmpPng = join(workDir, 'source.png');
  const t0 = Date.now();
  try {
    writeRgbaPng(rgba, width, height, tmpPng);
    const args = encoder.kind === 'basisu'
      ? buildBasisuArgs({
          inputPng: tmpPng,
          outputKtx2: absOut,
          srgb,
          uastcLevel,
          uastcRdo,
          zstdLevel,
          mipmap,
          mipFilter,
          forceAlpha,
        })
      : buildKtxCreateArgs({
          inputPng: tmpPng,
          outputKtx2: absOut,
          srgb,
          uastcLevel,
          uastcRdo,
          zstdLevel,
          mipmap,
          mipFilter,
        });
    await execFileAsync(encoder.bin, args, { maxBuffer: 16 * 1024 * 1024 });

    if (!existsSync(absOut)) {
      throw new Error(`ktx2Pack: ${encoder.kind} completed without producing ${absOut}`);
    }
    const ktx2Buf = readFileSync(absOut);
    const info = inspectKtx2(ktx2Buf);

    if (info.pixelWidth !== width || info.pixelHeight !== height) {
      throw new Error(
        `ktx2Pack: output dimensions ${info.pixelWidth}×${info.pixelHeight} !== expected ${width}×${height}`,
      );
    }
    const wantLevels = mipmap ? expectedMipCount(width, height) : 1;
    if (info.levelCount !== wantLevels) {
      throw new Error(`ktx2Pack: output levelCount ${info.levelCount} !== expected ${wantLevels}`);
    }
    if (info.supercompressionScheme !== KHR_SUPERCOMPRESSION_ZSTD) {
      throw new Error(
        `ktx2Pack: expected Zstd supercompression (${KHR_SUPERCOMPRESSION_ZSTD}), got ${info.supercompressionScheme}`,
      );
    }
    const wantTf = srgb ? KHR_DF_TRANSFER_SRGB : KHR_DF_TRANSFER_LINEAR;
    if (info.transferFunction !== wantTf) {
      throw new Error(
        `ktx2Pack: expected transferFunction ${wantTf} (srgb=${srgb}), got ${info.transferFunction}`,
      );
    }

    return {
      outPath: absOut,
      rawBytes: rgba.byteLength,
      ktx2Bytes: statSync(absOut).size,
      encodeMs: Date.now() - t0,
      info,
    };
  } finally {
    rmSync(workDir, { recursive: true, force: true });
  }
}
