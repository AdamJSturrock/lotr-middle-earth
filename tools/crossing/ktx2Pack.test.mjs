import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { mkdirSync, mkdtempSync, readdirSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { PNG } from 'pngjs';
import {
  KHR_DF_TRANSFER_LINEAR,
  KHR_DF_TRANSFER_SRGB,
  KHR_SUPERCOMPRESSION_ZSTD,
  encodeRgbaToKtx2,
  findKtxEncoder,
  inspectKtx2,
} from './ktx2Pack.mjs';

/**
 * Synthetic 32×32 top-down RGBA8 pattern:
 *   - Top half (y < 16): bright red (240, 20, 20, 255)
 *   - Bottom half (y >= 16): bright blue (20, 40, 240, 128)
 *   Asymmetric vertically so a y-flip bug is immediately caught on unpack.
 */
function makePattern(width, height) {
  const rgba = new Uint8Array(width * height * 4);
  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      const i = (y * width + x) * 4;
      if (y < height / 2) {
        rgba[i] = 240;
        rgba[i + 1] = 20 + ((x * 4) & 0x3f);
        rgba[i + 2] = 20;
        rgba[i + 3] = 255;
      } else {
        rgba[i] = 20;
        rgba[i + 1] = 40;
        rgba[i + 2] = 240;
        rgba[i + 3] = 128;
      }
    }
  }
  return rgba;
}

describe('ktx2Pack', () => {
  it('encodes 32×32 sRGB (colour) and linear (motion/shadow) UASTC+Zstd KTX2 with 6 mip levels and preserves top-down row order', async () => {
    const dir = mkdtempSync(join(tmpdir(), 'ktx2pack-test-'));
    try {
      const width = 32;
      const height = 32;
      const rgba = makePattern(width, height);

      // 1. sRGB colour encode
      const colourPath = join(dir, 'colour.ktx2');
      const colourRes = await encodeRgbaToKtx2({
        rgba,
        width,
        height,
        outPath: colourPath,
        srgb: true,
        uastcLevel: 2,
        uastcRdo: 1.0,
      });
      const colourInfo = inspectKtx2(readFileSync(colourPath));
      assert.equal(colourInfo.pixelWidth, 32);
      assert.equal(colourInfo.pixelHeight, 32);
      assert.equal(colourInfo.levelCount, 6);
      assert.equal(colourInfo.supercompressionScheme, KHR_SUPERCOMPRESSION_ZSTD);
      assert.equal(colourInfo.vkFormat, 0, 'UASTC KTX2 uses vkFormat=0 (VK_FORMAT_UNDEFINED)');
      assert.equal(colourInfo.transferFunction, KHR_DF_TRANSFER_SRGB);
      assert.ok(colourRes.ktx2Bytes > 0 && colourRes.ktx2Bytes < rgba.byteLength);

      // 2. Linear data encode (no RDO, as used for motion vectors)
      const linearPath = join(dir, 'motion.ktx2');
      const linearRes = await encodeRgbaToKtx2({
        rgba,
        width,
        height,
        outPath: linearPath,
        srgb: false,
        uastcLevel: 2,
        uastcRdo: 0,
      });
      const linearInfo = inspectKtx2(readFileSync(linearPath));
      assert.equal(linearInfo.pixelWidth, 32);
      assert.equal(linearInfo.pixelHeight, 32);
      assert.equal(linearInfo.levelCount, 6);
      assert.equal(linearInfo.supercompressionScheme, KHR_SUPERCOMPRESSION_ZSTD);
      assert.equal(linearInfo.vkFormat, 0);
      assert.equal(linearInfo.transferFunction, KHR_DF_TRANSFER_LINEAR);
      assert.ok(linearRes.ktx2Bytes > 0);

      // 3. Verify top-down row orientation by unpacking level 0 via basisu or ktx extract
      const unpackDir = join(dir, 'unpack');
      mkdirSync(unpackDir, { recursive: true });
      const encoder = findKtxEncoder();
      let level0PngPath;
      if (encoder.kind === 'basisu') {
        execFileSync(encoder.bin, [
          '-unpack',
          '-no_ktx',
          '-format_only', '6', // BC7_RGBA
          colourPath,
        ], { cwd: unpackDir, stdio: 'pipe' });
        const files = readdirSync(unpackDir);
        const level0Rgba = files.find((f) => f.includes('_rgba_') && f.includes('level_0') && f.endsWith('.png'));
        assert.ok(level0Rgba, `expected unpacked level 0 RGBA PNG in ${files.join(', ')}`);
        level0PngPath = join(unpackDir, level0Rgba);
      } else {
        level0PngPath = join(unpackDir, 'level0.png');
        execFileSync(encoder.bin, ['extract', '--level', '0', '--transcode', 'rgba8', colourPath, level0PngPath], {
          cwd: unpackDir,
          stdio: 'pipe',
        });
      }
      const decoded = PNG.sync.read(readFileSync(level0PngPath));
      assert.equal(decoded.width, 32);
      assert.equal(decoded.height, 32);
      // Top pixel (y=2, x=2) must still be opaque red (R >> B, A ~ 255)
      const topIdx = (2 * 32 + 2) * 4;
      assert.ok(
        decoded.data[topIdx] > 200 && decoded.data[topIdx + 2] < 60 && decoded.data[topIdx + 3] > 240,
        `expected top row opaque red, got RGBA=(${decoded.data[topIdx]}, ${decoded.data[topIdx + 1]}, ${decoded.data[topIdx + 2]}, ${decoded.data[topIdx + 3]})`,
      );
      // Bottom pixel (y=29, x=2) must still be translucent blue (B >> R, A ~ 128)
      const botIdx = (29 * 32 + 2) * 4;
      assert.ok(
        decoded.data[botIdx + 2] > 200 && decoded.data[botIdx] < 60 && Math.abs(decoded.data[botIdx + 3] - 128) < 20,
        `expected bottom row translucent blue, got RGBA=(${decoded.data[botIdx]}, ${decoded.data[botIdx + 1]}, ${decoded.data[botIdx + 2]}, ${decoded.data[botIdx + 3]})`,
      );
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
  });
});
