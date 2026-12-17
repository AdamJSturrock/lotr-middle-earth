// The spacing rule is shared by the camera, draw range and shader.
export const company = 25;
export const gap = 1.75;
export const pitch = 1.34;
export function centre(i) { return i + 0.5 + gap * Math.floor(i / company); }

export function formation(count) {
  const columns = { 10000: 125, 50000: 250, 100000: 400, 250000: 625, 1000000: 1250, 2000000: 1600, 4000000: 2500, 10000000: 4000, 100000000: 12500 }[count];
  if (!columns) throw new Error('Unknown formation');
  const rows = count / columns;
  // The army marches down without stopping. A rank that leaves the bottom
  // re-enters at the top, so one lap is every rank plus one trailing gap.
  const lap = centre(rows - 1) + 0.5 + gap;
  return { columns, rows, lap, width: centre(columns - 1) + 0.5, height: (centre(rows - 1) + 0.5) * pitch };
}

// Rank slots over two laps, in row units. Index i and i + rows are the same
// rank one lap apart, so positions stay sorted across the wrap.
export function lapCentre(grid, i) {
  const lap = Math.floor(i / grid.rows);
  return centre(i - lap * grid.rows) + lap * grid.lap;
}

// Find the inclusive lower and exclusive upper index without scanning the army.
export function bounds(size, low, high, at = centre) {
  function lower(limit) {
    let start = 0, end = size;
    while (start < end) {
      const mid = (start + end) >>> 1;
      if (at(mid) < limit) start = mid + 1;
      else end = mid;
    }
    return start;
  }
  return [lower(low), lower(high)];
}

// march is how many rows the army has advanced. A rank drawn from slot i
// stands at lapCentre(i) + shift rows, inside [0, lap).
export function range(grid, x, y, w, h, march) {
  const left = x - w / 2, right = x + w / 2;
  const travelled = ((march % grid.lap) + grid.lap) % grid.lap;
  const shift = travelled - grid.lap;
  const top = Math.max(0, (y - h / 2) / pitch), bottom = Math.min(grid.lap, (y + h / 2) / pitch);
  const [x0, x1] = bounds(grid.columns, left, right);
  const [y0, y1] = bottom > top
    ? bounds(2 * grid.rows, top - shift, bottom - shift, i => lapCentre(grid, i))
    : [0, 0];
  // Extend the draw by one cell beyond each edge so partly visible sprites
  // survive. Only the centres contribute to the displayed in-view total.
  const startX = Math.max(0, x0 - 1);
  let startY = Math.max(0, y0 - 1);
  const nx = Math.min(grid.columns, x1 + 1) - startX;
  let ny = Math.min(2 * grid.rows, y1 + 1) - startY;
  // With the whole lap in view the margin rows would be ranks already drawn.
  if (ny > grid.rows) { startY = y0; ny = grid.rows; }
  return { startX, startY, nx, ny, shift, submitted: nx * ny, inFrame: (x1 - x0) * (y1 - y0) };
}
