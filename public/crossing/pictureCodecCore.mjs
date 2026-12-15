// The sums behind pictureCodec.mjs: a baked atlas's mip chain, and BC3 (DXT5)
// blocks for each level. Plain functions over byte arrays with no imports, so
// the page, its workers and the node tests all run the same code.
//
// The atlas's pixels are premultiplied: each picture is drawn over
// transparent black, so a pixel half covered by a soldier holds half his
// colour. A plain average of premultiplied linear colour is the
// coverage-weighted average of his colour, which is what the GPU's own mip
// levels hold and what the picture shader undoes when it divides by alpha.

const toLinear = Float32Array.from({ length: 256 }, (_, i) => {
  const c = i / 255;
  return c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
});
const SRGB_STEPS = 4096;
const toSrgb = Uint8Array.from({ length: SRGB_STEPS + 1 }, (_, i) => {
  const c = i / SRGB_STEPS;
  return Math.round(255 * (c <= 0.0031308 ? c * 12.92 : 1.055 * c ** (1 / 2.4) - 0.055));
});
const plain = Float32Array.from({ length: 256 }, (_, i) => i / 255);

/** The size of mip level `level` of a `width` × `height` texture, as WebGPU
 *  counts it. */
export function levelSize(width, height, level) {
  return [Math.max(1, width >> level), Math.max(1, height >> level)];
}

/** Every mip level below `rgba` (rows top first, RGBA8, premultiplied), down
 *  to 1 × 1: each texel the average of the four above it, in linear light
 *  when `srgb` (the bytes stay sRGB-encoded). An odd edge's last row or
 *  column is dropped, as WebGPU's level sizes do. Level 0 is `rgba` itself. */
export function mipChain(rgba, width, height, srgb = true) {
  const decode = srgb ? toLinear : plain;
  const levels = [{ data: rgba, width, height }];
  let { data, width: w, height: h } = levels[0];
  while (w > 1 || h > 1) {
    const nw = Math.max(1, w >> 1), nh = Math.max(1, h >> 1);
    const out = new Uint8Array(nw * nh * 4);
    // A level one texel wide or tall averages two texels, not four.
    const dx = w > 1 ? 1 : 0, dy = h > 1 ? 1 : 0;
    for (let y = 0; y < nh; y++) {
      const r0 = (y << dy) * w, r1 = ((y << dy) + dy) * w;
      for (let x = 0; x < nw; x++) {
        const x0 = x << dx, x1 = x0 + dx;
        const a = (r0 + x0) * 4, b = (r0 + x1) * 4, c = (r1 + x0) * 4, d = (r1 + x1) * 4;
        const o = (y * nw + x) * 4;
        for (let k = 0; k < 3; k++) {
          const v = (decode[data[a + k]] + decode[data[b + k]] + decode[data[c + k]] + decode[data[d + k]]) * 0.25;
          out[o + k] = srgb ? toSrgb[Math.round(v * SRGB_STEPS)] : Math.round(v * 255);
        }
        out[o + 3] = (data[a + 3] + data[b + 3] + data[c + 3] + data[d + 3] + 2) >> 2;
      }
    }
    levels.push({ data: out, width: nw, height: nh });
    data = out; w = nw; h = nh;
  }
  return levels;
}

/** The bytes of a level's BC3 blocks: 16 a block, row by row of blocks. */
export function bc3Bytes(width, height) {
  return Math.ceil(width / 4) * Math.ceil(height / 4) * 16;
}

const px = new Float32Array(48), alphas = new Uint8Array(16), counts = new Uint8Array(16);

/** BC3-encodes block rows [rowFrom, rowTo) of a level whose texel rows start
 *  at `firstRow` of `rgba` (so a worker can be handed only its own rows).
 *  Texels past the level's edge repeat the edge, as a level under 4 × 4 needs.
 *  `premultiplied`: a texel of zero alpha is clear, its colour unimportant
 *  (false for data whose alpha is a number like any other).
 *  Returns the blocks, 16 bytes each: the alpha half, then the colour half. */
export function encodeRows(rgba, width, height, rowFrom, rowTo, firstRow = 0, premultiplied = true) {
  const across = Math.ceil(width / 4);
  const out = new Uint8Array((rowTo - rowFrom) * across * 16);
  let o = 0;
  for (let by = rowFrom; by < rowTo; by++) {
    for (let bx = 0; bx < across; bx++, o += 16) {
      let empty = true;
      for (let j = 0; j < 4; j++) {
        const y = Math.min(by * 4 + j, height - 1) - firstRow;
        for (let i = 0; i < 4; i++) {
          const x = Math.min(bx * 4 + i, width - 1);
          const s = (y * width + x) * 4, n = j * 4 + i;
          px[n * 3] = rgba[s]; px[n * 3 + 1] = rgba[s + 1]; px[n * 3 + 2] = rgba[s + 2];
          alphas[n] = rgba[s + 3];
          counts[n] = premultiplied ? rgba[s + 3] : 1;
          if (rgba[s] | rgba[s + 1] | rgba[s + 2] | rgba[s + 3]) empty = false;
        }
      }
      // Clear black: sixteen zero bytes already are that block.
      if (empty) continue;
      encodeAlpha(out, o);
      encodeColour(out, o + 8);
    }
  }
  return out;
}

/** The whole of one level, on this thread. */
export function encodeLevel(rgba, width, height, premultiplied = true) {
  return encodeRows(rgba, width, height, 0, Math.ceil(height / 4), 0, premultiplied);
}

// Alpha: the block's lowest and highest alpha as the two ends and six steps
// between them (the eight-value mode, a0 > a1). At a soldier's edge in the
// smaller mip levels a block holds clear, solid and part-covered texels; the
// six-value mode (a0 <= a1) keeps 0 and 255 exact and spends its four steps
// on the part-covered ones. Such a block tries both and keeps the nearer.
const alphaPalette = new Float32Array(8);
let alphaBits = [0, 0];
function encodeAlpha(out, o) {
  let lo = 255, hi = 0, partLo = 255, partHi = 0;
  for (let n = 0; n < 16; n++) {
    const a = alphas[n];
    if (a < lo) lo = a;
    if (a > hi) hi = a;
    if (a > 0 && a < 255) { if (a < partLo) partLo = a; if (a > partHi) partHi = a; }
  }
  out[o] = hi; out[o + 1] = lo;
  if (hi === lo) return; // every index 0: a0
  let error = alphaFit(hi, lo);
  let bits = alphaBits;
  if ((lo === 0 || hi === 255) && partLo <= partHi && (partLo !== lo || partHi !== hi)) {
    const six = alphaFit(partLo, partHi === partLo ? Math.min(255, partLo + 1) : partHi);
    if (six < error) {
      error = six; bits = alphaBits;
      out[o] = partLo; out[o + 1] = partHi === partLo ? Math.min(255, partLo + 1) : partHi;
    }
  }
  // 48 bits of indices, as two 24-bit halves.
  out[o + 2] = bits[0] & 255; out[o + 3] = (bits[0] >> 8) & 255; out[o + 4] = (bits[0] >> 16) & 255;
  out[o + 5] = bits[1] & 255; out[o + 6] = (bits[1] >> 8) & 255; out[o + 7] = (bits[1] >> 16) & 255;
}

/** Each texel's nearest alpha of the eight two ends give (in the mode their
 *  order picks): the squared error, with the indices in alphaBits. */
function alphaFit(a0, a1) {
  alphaPalette[0] = a0; alphaPalette[1] = a1;
  if (a0 > a1) {
    for (let i = 1; i <= 6; i++) alphaPalette[i + 1] = Math.floor(((7 - i) * a0 + i * a1) / 7);
  } else {
    for (let i = 1; i <= 4; i++) alphaPalette[i + 1] = Math.floor(((5 - i) * a0 + i * a1) / 5);
    alphaPalette[6] = 0; alphaPalette[7] = 255;
  }
  let low = 0, high = 0, error = 0;
  for (let n = 0; n < 16; n++) {
    let best = 0, least = Infinity;
    for (let e = 0; e < 8; e++) {
      const d = Math.abs(alphas[n] - alphaPalette[e]);
      if (d < least) { least = d; best = e; }
    }
    error += least * least;
    if (n < 8) low |= best << (n * 3);
    else high |= best << ((n - 8) * 3);
  }
  alphaBits = [low, high];
  return error;
}

// Colour: the ends along the principal axis of the block's texels (a few
// rounds of power iteration on their covariance), pulled in by a sixteenth
// of the spread so the two thirds between land on the colours, rounded to
// 5:6:5, then each texel the nearest of the four.
//
// At a soldier's edge, the clear texels of a premultiplied atlas are black.
// Fitting the ends to them too spends the block's colours on black; fitting
// to the soldier alone leaves the clear texels the darkest colour he has,
// which bleeds into his edge when the texture is filtered. Such a block is
// fitted both ways, and the one nearer every texel kept.
const scratch = new Uint8Array(8);
function encodeColour(out, o) {
  let covered = 0;
  for (let n = 0; n < 16; n++) if (counts[n]) covered++;
  if (covered === 16 || covered === 0) { fitColour(out, o, false); return; }
  const own = fitColour(scratch, 0, true);
  if (fitColour(out, o, false) > own) out.set(scratch, o);
}

/** Writes the colour half at out[o] and returns its squared error over all
 *  sixteen texels. `masked`: fit the ends to the covered texels only. */
function fitColour(out, o, masked) {
  let mr = 0, mg = 0, mb = 0, fitted = 0;
  for (let n = 0; n < 16; n++) {
    if (masked && !counts[n]) continue;
    mr += px[n * 3]; mg += px[n * 3 + 1]; mb += px[n * 3 + 2]; fitted++;
  }
  mr /= fitted; mg /= fitted; mb /= fitted;
  let rr = 0, rg = 0, rb = 0, gg = 0, gb = 0, bb = 0;
  for (let n = 0; n < 16; n++) {
    if (masked && !counts[n]) continue;
    const r = px[n * 3] - mr, g = px[n * 3 + 1] - mg, b = px[n * 3 + 2] - mb;
    rr += r * r; rg += r * g; rb += r * b; gg += g * g; gb += g * b; bb += b * b;
  }
  let ar = 1, ag = 1, ab = 1;
  for (let k = 0; k < 4; k++) {
    const nr = rr * ar + rg * ag + rb * ab, ng = rg * ar + gg * ag + gb * ab, nb = rb * ar + gb * ag + bb * ab;
    const len = Math.max(Math.abs(nr), Math.abs(ng), Math.abs(nb));
    if (len < 1e-6) { ar = ag = ab = 0; break; }
    ar = nr / len; ag = ng / len; ab = nb / len;
  }
  let lo = 0, hi = 0;
  const axisLength = ar * ar + ag * ag + ab * ab;
  if (axisLength > 0) {
    lo = Infinity; hi = -Infinity;
    for (let n = 0; n < 16; n++) {
      if (masked && !counts[n]) continue;
      const t = ((px[n * 3] - mr) * ar + (px[n * 3 + 1] - mg) * ag + (px[n * 3 + 2] - mb) * ab) / axisLength;
      if (t < lo) lo = t;
      if (t > hi) hi = t;
    }
    const inset = (hi - lo) / 16;
    lo += inset; hi -= inset;
  }
  let c0 = pack(mr + ar * hi, mg + ag * hi, mb + ab * hi);
  let c1 = pack(mr + ar * lo, mg + ag * lo, mb + ab * lo);
  // One colour over clear texels: that colour, and black for them.
  if (masked && c0 === c1 && c0) c1 = 0;
  let error = indexed(c0, c1);
  let bits = chosen;
  // Then once more with the ends that best fit the texels as they were
  // indexed (least squares), kept if they come out nearer.
  let a = 0, b = 0, c = 0, xr = 0, xg = 0, xb = 0, yr = 0, yg = 0, yb = 0;
  for (let n = 0; n < 16; n++) {
    if (masked && !counts[n]) continue;
    const w = share[(bits >>> (n * 2)) & 3], v = 1 - w;
    a += w * w; b += w * v; c += v * v;
    xr += w * px[n * 3]; xg += w * px[n * 3 + 1]; xb += w * px[n * 3 + 2];
    yr += v * px[n * 3]; yg += v * px[n * 3 + 1]; yb += v * px[n * 3 + 2];
  }
  const det = a * c - b * b;
  if (det > 1e-6) {
    const f0 = pack((c * xr - b * yr) / det, (c * xg - b * yg) / det, (c * xb - b * yb) / det);
    const f1 = pack((a * yr - b * xr) / det, (a * yg - b * xg) / det, (a * yb - b * xb) / det);
    if (f0 !== c1 || f1 !== c0) {
      const refined = indexed(f0, f1);
      if (refined < error) { error = refined; bits = chosen; c0 = orderedC0; c1 = orderedC1; }
      else indexed(c0, c1);
    }
  }
  c0 = orderedC0; c1 = orderedC1; bits = chosen;
  out[o] = c0 & 255; out[o + 1] = c0 >> 8; out[o + 2] = c1 & 255; out[o + 3] = c1 >> 8;
  out[o + 4] = bits & 255; out[o + 5] = (bits >>> 8) & 255; out[o + 6] = (bits >>> 16) & 255; out[o + 7] = bits >>> 24;
  return error;
}
// How much of c0 each index holds.
const share = [1, 0, 2 / 3, 1 / 3];
let chosen = 0, orderedC0 = 0, orderedC1 = 0;
/** Each texel the nearest of the four colours two ends give: the error, with
 *  the indices in `chosen` and the ends, c0 > c1, in orderedC0 and orderedC1.
 *  (BC3's colour half is always read as four colours, but c0 > c1 lets a
 *  decoder that follows BC1's rule read it the same way.) */
function indexed(c0, c1) {
  if (c0 < c1) { const t = c0; c0 = c1; c1 = t; }
  orderedC0 = c0; orderedC1 = c1;
  palette[0] = r5(c0); palette[1] = g6(c0); palette[2] = b5(c0);
  palette[3] = r5(c1); palette[4] = g6(c1); palette[5] = b5(c1);
  for (let k = 0; k < 3; k++) {
    palette[6 + k] = (2 * palette[k] + palette[3 + k]) / 3;
    palette[9 + k] = (palette[k] + 2 * palette[3 + k]) / 3;
  }
  let bits = 0, error = 0;
  for (let n = 0; n < 16; n++) {
    const r = px[n * 3], g = px[n * 3 + 1], b = px[n * 3 + 2];
    let best = 0, least = Infinity;
    for (let e = 0; e < 4; e++) {
      const dr = r - palette[e * 3], dg = g - palette[e * 3 + 1], db = b - palette[e * 3 + 2];
      const d = dr * dr + dg * dg + db * db;
      if (d < least) { least = d; best = e; }
    }
    bits |= best << (n * 2);
    error += least;
  }
  chosen = bits;
  return error;
}
const palette = new Float32Array(12);

const clamp255 = (v) => (v < 0 ? 0 : v > 255 ? 255 : v);
function pack(r, g, b) {
  return (Math.round(clamp255(r) * 31 / 255) << 11) | (Math.round(clamp255(g) * 63 / 255) << 5) | Math.round(clamp255(b) * 31 / 255);
}
function r5(c) { const v = (c >> 11) & 31; return (v << 3) | (v >> 2); }
function g6(c) { const v = (c >> 5) & 63; return (v << 2) | (v >> 4); }
function b5(c) { const v = c & 31; return (v << 3) | (v >> 2); }
