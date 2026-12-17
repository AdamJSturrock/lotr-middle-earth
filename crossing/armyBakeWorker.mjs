// A worker that finishes a unit's baked atlas (armyBake.mjs): its dots'
// tones and, when asked, its BC3 levels or lossless Muster cache layers.
import { pictureLayout } from './armyLayout.mjs';
import { encodeAtlas, tonesOf } from './armyBake.mjs';
import { compressMusterLayers } from './armyCache.mjs';

self.onmessage = async ({ data: { job, cacheMuster, rgba, layout, standing, fallen, encode, motionRgba, motionSize, shadowRgba, shadowSize } }) => {
  try {
    const laid = pictureLayout(layout);
    const tones = tonesOf(rgba, laid, standing, fallen);
    const mipmaps = encode ? encodeAtlas(rgba, laid.width, laid.height, true, true) : null;
    const motionMipmaps = encode && motionRgba && motionSize
      ? encodeAtlas(motionRgba, motionSize[0], motionSize[1], false, false) : null;
    const shadowMipmaps = encode && shadowRgba && shadowSize
      ? encodeAtlas(shadowRgba, shadowSize[0], shadowSize[1], false, true) : null;
    const layers = cacheMuster && motionRgba && shadowRgba
      ? await compressMusterLayers(rgba, motionRgba, shadowRgba).catch(() => null)
      : null;
    const transfer = [
      tones.buffer,
      ...(mipmaps ?? []).map((m) => m.data.buffer),
      ...(motionMipmaps ?? []).map((m) => m.data.buffer),
      ...(shadowMipmaps ?? []).map((m) => m.data.buffer),
    ];
    self.postMessage({ job, layers, tones, mipmaps, motionMipmaps, shadowMipmaps }, transfer);
  } catch (error) {
    self.postMessage({ job, error: String(error?.message || error || 'Finishing the pictures failed.') });
  }
};
