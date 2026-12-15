// A worker that finishes a unit's baked atlas (armyBake.mjs): its dots'
// tones and, when asked, its BC3 levels.
import { pictureLayout } from './armyLayout.mjs';
import { encodeAtlas, tonesOf } from './armyBake.mjs';

self.onmessage = ({ data: { job, rgba, layout, standing, fallen, encode, motionRgba, motionSize, shadowRgba, shadowSize } }) => {
  try {
    const laid = pictureLayout(layout);
    const tones = tonesOf(rgba, laid, standing, fallen);
    const mipmaps = encode ? encodeAtlas(rgba, laid.width, laid.height, true, true) : null;
    const motionMipmaps = encode && motionRgba && motionSize
      ? encodeAtlas(motionRgba, motionSize[0], motionSize[1], false, false) : null;
    const shadowMipmaps = encode && shadowRgba && shadowSize
      ? encodeAtlas(shadowRgba, shadowSize[0], shadowSize[1], false, true) : null;
    const transfer = [
      tones.buffer,
      ...(mipmaps ?? []).map((m) => m.data.buffer),
      ...(motionMipmaps ?? []).map((m) => m.data.buffer),
      ...(shadowMipmaps ?? []).map((m) => m.data.buffer),
    ];
    self.postMessage({ job, tones, mipmaps, motionMipmaps, shadowMipmaps }, transfer);
  } catch (error) {
    self.postMessage({ job, error: String(error?.message || error || 'Finishing the pictures failed.') });
  }
};
