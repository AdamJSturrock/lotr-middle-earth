// Orthographic, Y-up hemisphere. The diamond is rotated onto a square so
// every texel can be used. Keep the same basis in the runtime shaders.
export function forestView(col, row, grid) {
  const a = 2 * col / (grid - 1) - 1, b = 2 * row / (grid - 1) - 1;
  const x = (a + b) / 2, z = (a - b) / 2, y = 1 - Math.max(Math.abs(a), Math.abs(b));
  const len = Math.hypot(x, y, z), h = Math.hypot(x, z);
  const dir = [x / len, y / len, z / len];
  const right = h ? [z / h, 0, -x / h] : [1, 0, 0];
  const up = [dir[1] * right[2], h / len, -dir[1] * right[0]];
  return { dir, right, up };
}

const linear = Float32Array.from({ length: 256 }, (_, i) =>
  i <= 10 ? i / 3294.6 : ((i / 255 + .055) / 1.055) ** 2.4);

// One depth buffer per view, reused for all parts. Texture data comes from
// the original leaf cards, including real gaps between individual leaves.
export function bakeForestAtlas(parts, { size, grid, center, radius }) {
  if (!(radius > 0 && Number.isInteger(size) && size >= 2 && Number.isInteger(grid) &&
      grid >= 2 && grid * size <= 4096)) throw new RangeError('Invalid forest atlas extent');
  const width = grid * size, atlas = new Uint8ClampedArray(width * width * 4);
  const depth = new Float32Array(size * size);
  const coords = new Float32Array(Math.max(...parts.map(p => p.position.length)));
  const scale = size / (2 * radius);
  for (let row = 0; row < grid; row++) for (let col = 0; col < grid; col++) {
    const { dir, right, up } = forestView(col, row, grid);
    depth.fill(-Infinity);
    for (const { position, color, index, uv, map, alphaTest = .3 } of parts) {
      for (let i = 0; i < position.length; i += 3) {
        const x = position[i] - center[0], y = position[i+1] - center[1], z = position[i+2] - center[2];
        coords[i] = (x * right[0] + z * right[2]) * scale + (size - 1) / 2;
        coords[i+1] = (x * up[0] + y * up[1] + z * up[2]) * scale + (size - 1) / 2;
        coords[i+2] = x * dir[0] + y * dir[1] + z * dir[2];
      }
      const n = index ? index.length : position.length / 3;
      for (let j = 0; j < n; j += 3) {
        const ia = index ? index[j] : j, ib = index ? index[j+1] : j+1, ic = index ? index[j+2] : j+2;
        const a = ia * 3, b = ib * 3, c = ic * 3;
        const x0 = coords[a], y0 = coords[a+1];
        const bx = coords[b] - x0, by = coords[b+1] - y0, cx = coords[c] - x0, cy = coords[c+1] - y0;
        const det = bx * cy - by * cx;
        if (Math.abs(det) < 1e-8) continue;
        const left = Math.max(0, Math.ceil(Math.min(x0, coords[b], coords[c])));
        const rightEdge = Math.min(size-1, Math.floor(Math.max(x0, coords[b], coords[c])));
        const bottom = Math.max(0, Math.ceil(Math.min(y0, coords[b+1], coords[c+1])));
        const top = Math.min(size-1, Math.floor(Math.max(y0, coords[b+1], coords[c+1])));
        for (let y = bottom; y <= top; y++) for (let x = left; x <= rightEdge; x++) {
          const v = ((x-x0) * cy - (y-y0) * cx) / det;
          const w = (bx * (y-y0) - by * (x-x0)) / det;
          const u = 1 - v - w;
          if (u < 0 || v < 0 || w < 0) continue;
          const d = u * coords[a+2] + v * coords[b+2] + w * coords[c+2];
          if (d <= depth[y * size + x]) continue;
          let pixel = 0;
          if (map && uv) {
            const s = u * uv[ia*2] + v * uv[ib*2] + w * uv[ic*2];
            const t = u * uv[ia*2+1] + v * uv[ib*2+1] + w * uv[ic*2+1];
            const tx = Math.min(map.width-1, Math.max(0, Math.floor(s * map.width)));
            const ty = Math.min(map.height-1, Math.max(0, Math.floor((map.flipY ? 1-t : t) * map.height)));
            pixel = 4 * (ty * map.width + tx);
            if (map.data[pixel+3] <= alphaTest * 255) continue;
          }
          depth[y * size + x] = d;
          const offset = 4 * ((row * size + y) * width + col * size + x);
          for (let k = 0; k < 3; k++) {
            const tint = color ? u * color[a+k] + v * color[b+k] + w * color[c+k] : 1;
            atlas[offset+k] = 255 * tint * (map && uv ? linear[map.data[pixel+k]] : 1);
          }
          atlas[offset+3] = 255;
        }
      }
    }
  }
  return atlas;
}
