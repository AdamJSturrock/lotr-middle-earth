// The GPU army's pictures, worked out from a unit's baked atlas once it is
// read back: what a dot of him looks like from each view, and (compressed)
// the atlas as BC3 with its mip levels. Plain arrays in and out, so a worker
// can do it (armyBakeWorker.mjs) while the page bakes the next unit.
import { azimuths, elevations } from './armyLayout.mjs';
import { encodeLevel, mipChain } from './pictureCodecCore.mjs';

export /** Every view's mean colour (linear, weighted by coverage) and the share of
 *  a card the soldier covers: what a dot of that soldier looks like. Once
 *  standing (his walk and swings), once fallen (lying still). */
function tonesOf(bytes, layout, standing, fallen) {
  const { width, cell } = layout;
  const linear = Float32Array.from({ length: 256 }, (_, i) => i / 255 <= 0.04045 ? i / 255 / 12.92 : ((i / 255 + 0.055) / 1.055) ** 2.4);
  const views = azimuths * elevations.length;
  const tones = new Float32Array(views * 2 * 4);
  const mean = (v, cells) => {
    let r = 0, g = 0, b = 0, a = 0;
    for (const c of cells) {
      const [x0, y0] = layout.origin(v, c);
      for (let y = y0; y < y0 + cell; y++) {
        for (let i = (y * width + x0) * 4, end = i + cell * 4; i < end; i += 4) {
          const w = bytes[i + 3] / 255;
          if (!w) continue;
          r += linear[bytes[i]] * w; g += linear[bytes[i + 1]] * w; b += linear[bytes[i + 2]] * w; a += w;
        }
      }
    }
    return a ? [r / a, g / a, b / a, a / (cells.length * cell * cell)] : [0, 0, 0, 0];
  };
  for (let v = 0; v < views; v++) {
    tones.set(mean(v, standing), v * 4);
    tones.set(mean(v, fallen), (views + v) * 4);
  }
  return tones;
}

/** A baked atlas as BC3 (pictureCodec.mjs): every mip level, averaged in
 *  linear light when `srgb`, its colour fitted for premultiplied alpha when
 *  `premultiplied` (false for linear data textures such as motion vectors). */
export function encodeAtlas(rgba, width, height, srgb = true, premultiplied = true) {
  return mipChain(rgba, width, height, srgb).map(({ data, width: w, height: h }) => ({ data: encodeLevel(data, w, h, premultiplied), width: w, height: h }));
}
