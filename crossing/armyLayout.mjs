// The GPU army's rules, written once for the CPU. army.mjs builds the same
// arithmetic as shader nodes from these constants, and the tests pin them.
import { formation, centre } from './formation.mjs';

// Metres between files. Ranks are `pitch` files apart, as in the sprite army.
export const spacing = 1.1;
export const walkSpeed = 1.7;

// No two soldiers are alike, so a march never looks stamped out.
// - Each is his own height, up to sizeSpread either way, and steps in
//   proportion: a taller man takes longer strides, so fewer of them, and the
//   army never falls into step. A battle's soldiers take their heights too.
// - Marching, he stands up to fileJitter off his file and rankJitter off his
//   rank, and walks up to headingSpread off due south.
// - He also surges ahead and drops back by up to surgeM, once every
//   surgePeriod seconds or so, quickening his step as he gains and slowing it
//   as he falls back.
// The muster keeps the film's own placing.
export const sizeSpread = 0.06;
export const fileJitter = 0.145;
export const rankJitter = 0.135;
export const headingSpread = 3.5 * Math.PI / 180;
export const surgeM = 0.1;
export const surgePeriod = [5, 9];

// Muster formation & distant pike-impostor constants (shared with army.mjs).
// - Organic per-soldier XZ jitter + alternating row stagger (~1.9x–2.1x spread)
//   eliminates parallel cornrow grid stripes without overlapping neighbouring bodies.
// - Distinct Weta Massive rectangular Uruk-hai battalion blocks (~44m × 28m) separated
//   by bold dark muddy marching avenues (6.2m X × 5.2m Z) plus a 7.5m central radial
//   command avenue past z > 65m so disciplined legions read crisply from Orthanc's
//   balcony, Shot 8, and Aerial views while keeping foreground ranks menacing.
// - Minimum world distance (m) pikemen & banner-bearers stay in full 2D impostor cards
//   before crossfading into distant dots.
export const musterJitterX = 0.44;
export const musterJitterZ = 0.46;
export const musterRowStagger = 0.42;
export const musterBattalionBlockW = 44.0;
export const musterBattalionBlockD = 28.0;
export const musterBattalionAlleyW = 6.2;
export const musterBattalionAlleyD = 5.2;
export const musterCentralAvenueW = 7.5;
export const musterCentralAvenueStartZ = 65.0;
export const musterPikeImpostorDistM = 285;
export const musterBannerImpostorDistM = 660;

// Projected soldier height, in device pixels, at which each kind of drawing
// takes over: the animated model, a baked picture (impostor), then a dot. A
// picture's soldier is about 80 pixels tall in its cell, so it is never shown
// larger than it was baked.
export const modelPx = 72;
// The animated model comes in three levels, simplified at load: the full mesh
// from this many pixels, then shares of its triangles, at most this error
// (a fraction of the soldier's size).
export const levelPx = [240, 130, modelPx];
export const levelShares = [1, 0.3, 0.1];
export const levelErrors = [0, 0.02, 0.06];
export const dotPx = 3;
// From this height down to modelPx a soldier dissolves from his model into
// his picture: both are drawn, each covering the pixels the other leaves, so
// no soldier ever pops from one to the other.
export const dissolvePx = modelPx * 1.3;

/** How far a soldier `heightPx` tall has dissolved into his picture: 0 as his
 *  model, 1 as his picture. */
export function dissolved(heightPx) {
  return Math.min(1, Math.max(0, (heightPx - dissolvePx) / (modelPx - dissolvePx)));
}

// Shadows. Only the animated models use the shadow map. A picture casts his
// pose as the sun sees it, baked at load from sunTurns directions round him
// (he may face any way in a battle) in cells shadowCellPx square, and laid on
// the ground along the sun's rays. A dot's shadow is summed with the others
// into a grid of shadowCellM cells fixed to the ground. Both cut the sun's
// light on the ground, through the factor the shadow map sets.
export const sunTurns = 16;
export const shadowCellPx = 32;
export const shadowCellM = 2;

/** The sun's view of a soldier standing at the origin, as the bake shoots
 *  it: `right` level with the ground and `up` towards the sky, both across
 *  the sun's rays. `ground(p)` carries a point down the rays to the ground:
 *  laid there, the sun's view of a soldier is his shadow. */
export function sunFrame(sun) {
  const [x, y, z] = sun;
  const right = normalise([z, 0, -x]);
  const up = normalise(cross([x, y, z], right));
  const ground = ([px, py, pz]) => [px - x * py / y, 0, pz - z * py / y];
  return { right, up, ground };
}
const cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
const normalise = (v) => { const l = Math.hypot(...v); return v.map(c => c / l); };

/** The cells of the dots' shadow grid over ground from `from` [x, z], `widthM`
 *  by `depthM` metres. */
export function shadowGrid(from, widthM, depthM) {
  return { from, columns: Math.ceil(widthM / shadowCellM), rows: Math.ceil(depthM / shadowCellM) };
}

// The baked pictures: sixteen walk poses, seen from sixteen directions round
// the soldier at four heights.
export const poses = 16;
// After the walk, each view holds the swing (looped) and the fall (played
// once, its last pose, lying on the ground, held for good).
export const strikePoses = 4;
export const fallPoses = 4;
export const cellsPerView = poses + strikePoses + fallPoses;
// Each view's poses fill a block this many cells wide.
export const poseColumns = 4;
export const azimuths = 16;
export const elevations = [10, 30, 50, 72].map(d => d * Math.PI / 180);
export const cellPx = 96;
export const viewColumns = 8;

export function armyGrid(count, rowPitch, fileSpacing = spacing) {
  const grid = formation(count);
  return {
    ...grid, count,
    spacing: fileSpacing,
    rowSpacing: fileSpacing * rowPitch,
    widthM: grid.width * fileSpacing,
    lapM: grid.lap * fileSpacing * rowPitch,
  };
}

/** Where soldier `i` stands, `travelled` rows into the march, and how far he
 *  has faded in at the back or out at the front (0 to 1). */
export function soldierAt(grid, i, travelled) {
  const step = grid.spacing ?? spacing;
  const column = i % grid.columns;
  const row = Math.floor(i / grid.columns);
  const y = (centre(row) + travelled) % grid.lap;
  return {
    x: centre(column) * step - grid.widthM / 2,
    z: grid.lapM / 2 - y * grid.rowSpacing,
    fade: Math.min(1, Math.max(0, Math.min(y, grid.lap - y))),
  };
}

/** Which level of the model a soldier this tall uses. */
export function modelLevel(heightPx) {
  return heightPx >= levelPx[0] ? 0 : heightPx >= levelPx[1] ? 1 : 2;
}

/** 0: animated model, 1: picture, 2: dot. `seed` in [0, 1) is the
 *  soldier's own: he turns into a dot between dotPx and twice that. */
export function drawingFor(heightPx, seed = 0) {
  return heightPx >= modelPx ? 0 : heightPx >= dotPx * (1 + seed) ? 1 : 2;
}

/** Where looking along `d` (camera to soldier) falls among the baked views:
 *  `turn` in [0, azimuths) and `height` in [0, elevations.length - 1], both
 *  fractional. The shader picks or blends the views on either side. */
export function viewAt(dx, dy, dz) {
  const step = 2 * Math.PI / azimuths;
  const turn = ((Math.atan2(dx, dz) / step) % azimuths + azimuths) % azimuths;
  const lift = Math.asin(Math.min(1, Math.max(0, -dy / Math.hypot(dx, dy, dz))));
  let height = 0;
  for (let i = 1; i < elevations.length; i++) {
    height += Math.min(1, Math.max(0, (lift - elevations[i - 1]) / (elevations[i] - elevations[i - 1])));
  }
  return { turn, height };
}

/** The shadow map covers only the ground the animated models can stand on:
 *  where a soldier `heightM` tall is still `modelPx` tall on screen, seen from
 *  `cameraY` metres up with `focal` pixels per unit of view depth. `reach` is
 *  that distance along the ground from under the camera (0 when the camera is
 *  too high for any model).
 *
 *  Models are picked by view depth, not distance, so at the sides of the view
 *  they stand further out: as far as `reach` ahead and `reach` x `spread` to
 *  either side, `spread` being the tangent of half the horizontal field of
 *  view. The map is centred `ahead` of the camera on the smallest circle
 *  round that wedge, with 6 m more for the soldiers and their shadows. `half`
 *  is the map's half-width; it moves in steps of a quarter, so a zoom doesn't
 *  rescale the map's texels every frame. */
export function modelShadowFrame(heightM, focal, cameraY, spread = 1, minPx = modelPx) {
  const slant = heightM * focal / minPx;
  const reach = Math.sqrt(Math.max(0, slant * slant - cameraY * cameraY));
  // Narrower than a right angle, the circle passes through the camera and the
  // two far corners; wider, the far corners alone span it.
  const ahead = spread < 1 ? reach * (1 + spread * spread) / 2 : reach;
  const radius = spread < 1 ? ahead : reach * spread;
  const wanted = Math.min(400, Math.max(12, radius + 6));
  const half = Math.min(400, 12 * 1.25 ** Math.ceil(Math.log(wanted / 12) / Math.log(1.25) - 1e-9));
  return { reach, ahead, half };
}

/** One view's block of poses, in pixels: `poseColumns` cells wide. */
export function blockSize() {
  return [poseColumns * cellPx, Math.ceil(cellsPerView / poseColumns) * cellPx];
}

/** Which baked cells a picture shows for a soldier doing `action` (battleRules
 *  MARCH, STRIKE or FALLEN), and how far he is from the first to the second.
 *  The walk and the swing loop (`phase` in [0, 1)); the fall steps through
 *  its poses once, `phase` being the share of it played, and holds the last.
 *  Fall poses are baked each centred on his body, so they are never blended. */
export function pictureCells(action, phase) {
  if (action === 2) {
    const k = poses + strikePoses + Math.min(fallPoses - 1, Math.max(0, Math.floor(phase * fallPoses)));
    return { from: k, to: k, blend: 0 };
  }
  const [first, n] = action === 1 ? [poses, strikePoses] : [0, poses];
  const f = (((phase % 1) + 1) % 1) * n, k = Math.floor(f);
  return { from: first + k % n, to: first + (k + 1) % n, blend: f - k };
}

/** Top-left pixel of a pose in the atlas. Views fill rows of `viewColumns`
 *  blocks. */
export function cellOrigin(view, pose) {
  const [bw, bh] = blockSize();
  return [
    (view % viewColumns) * bw + (pose % poseColumns) * cellPx,
    Math.floor(view / viewColumns) * bh + Math.floor(pose / poseColumns) * cellPx,
  ];
}

export function atlasSize(views = azimuths * elevations.length, scale = 1) {
  const [bw, bh] = blockSize();
  return [viewColumns * bw * scale, Math.ceil(views / viewColumns) * bh * scale];
}

/** The shadow atlas: the same poses, one view per sun direction, in cells
 *  shadowCellPx square (cellOrigin scaled by shadowCellPx / cellPx). */
export function shadowAtlasSize() {
  return atlasSize(sunTurns, shadowCellPx / cellPx);
}

// Random colours: each soldier's linear colour turned round the grey axis,
// normalize(1, 1, 1), by his own angle (Rodrigues), then the colour round the
// grey scaled by his saturation and the whole by his lightness. The shader's
// `recoloured` in army.mjs is the same sum. Angle 0 with both at 1 is no change.
/** @param {number[]} colour linear RGB */
export function recolour(colour, angle, saturation = 1, lightness = 1) {
  const [r, g, b] = colour;
  const grey = (r + g + b) / 3;
  const a = [r - grey, g - grey, b - grey];
  const k = 1 / Math.sqrt(3);
  const across = [k * (a[2] - a[1]), k * (a[0] - a[2]), k * (a[1] - a[0])];
  const c = Math.cos(angle), s = Math.sin(angle);
  return a.map((v, i) => Math.max(0, (grey + (v * c + across[i] * s) * saturation) * lightness));
}

/** A roster's pictures, laid out. `cell` is a cell's side in pixels (and
 *  `shadowCell` a shadow's); a unit
 *  may have up to `strikes` swings and `falls` falls, each with its own
 *  cells after the walk. A march (`acting` false) bakes only the walk. Every
 *  unit of a roster shares the layout, one layer of the atlas each. */
export function pictureLayout({ cell = cellPx, strikes = 1, falls = 1, acting = true, shadowCell = shadowCellPx } = {}) {
  const swings = acting ? strikes : 0, drops = acting ? falls : 0;
  const cells = poses + (swings * strikePoses) + (drops * fallPoses);
  const rows = Math.ceil(cells / poseColumns);
  const blockW = poseColumns * cell, blockH = rows * cell;
  const views = azimuths * elevations.length;
  return {
    cell, strikes: swings, falls: drops, cells, rows, blockW, blockH, shadowCell,
    // What it was made from, to make it again (in a worker).
    options: { cell, strikes, falls, acting, shadowCell },
    width: viewColumns * blockW, height: Math.ceil(views / viewColumns) * blockH,
    /** The first cell of swing `a` and of fall `f`. */
    strikeFrom: (a) => poses + a * strikePoses,
    fallFrom: (f) => poses + swings * strikePoses + f * fallPoses,
    /** Top-left pixel of a pose in a view's block, `scale` times the atlas. */
    origin: (view, pose, scale = 1) => [
      ((view % viewColumns) * blockW + (pose % poseColumns) * cell) * scale,
      (Math.floor(view / viewColumns) * blockH + Math.floor(pose / poseColumns) * cell) * scale,
    ],
  };
}

/** pictureCells for a layout, a soldier using swing or fall `variant`. */
export function layoutCells(layout, action, phase, variant = 0) {
  if (action === 2) {
    const k = layout.fallFrom(variant) + Math.min(fallPoses - 1, Math.max(0, Math.floor(phase * fallPoses)));
    return { from: k, to: k, blend: 0 };
  }
  const [first, n] = action === 1 ? [layout.strikeFrom(variant), strikePoses] : [0, poses];
  const f = (((phase % 1) + 1) % 1) * n, k = Math.floor(f);
  return { from: first + k % n, to: first + (k + 1) % n, blend: f - k };
}

/** Bytes of a `width` x `height` texture with its whole mip chain, at
 *  `perPixel` bytes a pixel (BC3 is one; it stores 4x4 blocks). */
export function mipBytes(width, height, perPixel = 4) {
  let bytes = 0;
  for (let w = width, h = height; ; w = Math.max(1, w >> 1), h = Math.max(1, h >> 1)) {
    bytes += perPixel === 1 ? Math.ceil(w / 4) * Math.ceil(h / 4) * 16 : w * h * perPixel;
    if (w === 1 && h === 1) return bytes;
  }
}

/** What one unit's pictures cost on the GPU, in bytes: its colour (RGBA8,
 *  or BC3 when `compressed`), its motion at `motion` times the colour's
 *  size, and its shadows (sunTurns views of shadowCellPx cells). */
export function pictureBytes(layout, { compressed = false, motion = 0.5, shadows = true } = {}) {
  const colour = mipBytes(layout.width, layout.height, compressed ? 1 : 4);
  const moved = mipBytes(layout.width * motion, layout.height * motion, 4);
  const scale = layout.shadowCell / layout.cell;
  const shadow = shadows ? mipBytes(layout.blockW * viewColumns * scale, Math.ceil(sunTurns / viewColumns) * layout.blockH * scale, 4) : 0;
  return { colour, motion: moved, shadow, total: colour + moved + shadow };
}
