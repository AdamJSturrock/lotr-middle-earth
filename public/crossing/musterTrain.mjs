// Back of the outer robe, from the shoulder seam to the hem. The little
// simulation panel drives the textured mesh without inheriting its UV cuts.
// Sample the walk once so a cut or a backwards seek has the same inertia as
// uninterrupted playback. Coordinates are character-local metres, +Z forward.
import { clothBending } from './musterClothBending.mjs';

export const TRAIN_COLS = 5;
export const TRAIN_ROWS = 10;
export const TRAIN_TOP = 1.49;
export const TRAIN_BOTTOM = 0.05;
const HZ = 60;
const STEP = 1 / HZ;
const COUNT = TRAIN_COLS * TRAIN_ROWS;
const SIZE = COUNT * 3;
const clamp = (v, lo, hi) => Math.min(hi, Math.max(lo, v));
function ease(x) {
  const t = clamp(x, 0, 1);
  return t * t * (3 - 2 * t);
}

export function trainRestPositions() {
  const rest = new Float64Array(SIZE);
  for (let row = 0; row < TRAIN_ROWS; row++) {
    const drop = row / (TRAIN_ROWS - 1);
    for (let col = 0; col < TRAIN_COLS; col++) {
      const side = 2 * col / (TRAIN_COLS - 1) - 1;
      const i = 3 * (row * TRAIN_COLS + col);
      rest[i] = side * (0.18 + 0.13 * drop * drop);
      rest[i+1] = TRAIN_TOP + (TRAIN_BOTTOM - TRAIN_TOP) * drop;
      rest[i+2] = -0.13 - 0.08 * drop + side * side * 0.065;
    }
  }
  return rest;
}

// The pattern solver describes its cut in millimetres, the moving mesh
// in metres. Each bend patch fits a material frame spanning nine points.
export function panelBending(rest, cols) {
  return clothBending(rest.map(v => v * 1000), Uint32Array.from({length: rest.length / 3}, (_, i) => i * 3), cols);
}

export function makeTrainMotion(walk, strideLength) {
  const rest = trainRestPositions();
  const bend = panelBending(rest, TRAIN_COLS);
  const edges = [];
  function link(i, j, stiffness, compression = 1) {
    const length = Math.hypot(rest[i] - rest[j], rest[i+1] - rest[j+1], rest[i+2] - rest[j+2]);
    edges.push({ i, j, length, stiffness, compression, share: j < TRAIN_COLS * 3 ? 1 : 0.5 });
  }
  for (let row = 0; row < TRAIN_ROWS; row++) {
    for (let col = 0; col < TRAIN_COLS; col++) {
      const i = 3 * (row * TRAIN_COLS + col);
      if (!row) continue;
      const above = i - 3 * TRAIN_COLS;
      // Keep tension down the grain. Across it, a loose pleat can gather
      // without pushing the whole skirt sideways with the advancing leg.
      link(i, above, 0.96, 0.35);
      if (col) {
        link(i, i - 3, 0.72, 0.04);
        link(i, above - 3, 0.22, 0.04);
      }
      if (col + 1 < TRAIN_COLS) link(i, above + 3, 0.22, 0.04);
      // Softer two-edge constraints resist sharp bending along the grain.
      if (row > 1) link(i, above - 3 * TRAIN_COLS, 0.12);
    }
  }
  const position = rest.slice(), previous = rest.slice();
  const frames = Math.ceil((walk.tEnd + 1) * HZ);
  const cache = new Float32Array((frames + 1) * SIZE);
  const pinned = TRAIN_COLS * 3;
  const support = new Float64Array(COUNT).fill(TRAIN_BOTTOM);
  function catchStep(col, cycle, weight) {
    // Match holdStance in muster.mjs. A planted boot falls behind the hip
    // until the swing carries it to the next mark. Only the trailing calf
    // presses on the back panel, and the rising heel lifts its own fold.
    const u = cycle - Math.floor(cycle);
    const reach = Math.max(0, u - ease((u - 0.19) / 0.62)) * strideLength * weight;
    const hem = (TRAIN_ROWS - 1) * TRAIN_COLS + col;
    support[hem] = TRAIN_BOTTOM + 0.032 * ease((u - 0.19) / 0.25) * ease(reach / 0.18);
    if (!reach) return;
    // Taper the sweep from the ankle to the hip. The free hem responds
    // more slowly than the cloth against the calf and trails the heel.
    for (let i = hem * 3; i >= pinned; i -= TRAIN_COLS * 3) {
      const drop = (0.975 - rest[i+1]) / 0.90;
      if (drop <= 0) break;
      const overlap = Math.max(0, position[i+2] + 0.125 + reach * Math.min(1, drop) * 0.76);
      position[i+2] -= overlap * (i === hem * 3 ? 68 : 152) * STEP * STEP;
    }
  }
  function step(travel, cycle, turn) {
    const phase = cycle * 2 * Math.PI;
    const sway = (Math.sin(phase) * 1.25 - turn) * travel;
    for (let i = pinned; i < SIZE; i += 3) {
      const drop = (TRAIN_TOP - rest[i+1]) / (TRAIN_TOP - TRAIN_BOTTOM);
      const side = rest[i] / (0.18 + 0.13 * drop * drop);
      // Weight transfers from one foot to the other. Lower rows respond
      // through their neighbours and air drag, with a softer tether at the hem.
      const spring = 24 + 102 * (1 - drop) ** 2;
      const push = (1.05 + 0.66 * side * Math.cos(phase) + 0.66 * side * turn) * travel;
      for (let k = 0; k < 3; k++) {
        const j = i + k;
        const p = position[j];
        const force = k === 1 ? -9.81 : (k === 0 ? sway : -push) - spring * (p - rest[j]);
        position[j] = p + (p - previous[j]) * 0.899 + force * STEP * STEP;
        previous[j] = p;
      }
    }
    const weight = Math.min(1, travel) * ease(cycle / 0.20);
    const plant = cycle - 1 / 33;
    catchStep(TRAIN_COLS - 2, plant, weight);
    catchStep(1, plant - 0.5, weight);
    for (let pass = 0; pass < 4; pass++) {
      for (let e = 0; e < edges.length; e++) {
        const { i, j, length, stiffness, compression, share } = edges[pass % 2 ? edges.length - 1 - e : e];
        const x = position[j] - position[i], y = position[j+1] - position[i+1], z = position[j+2] - position[i+2];
        const distance = Math.sqrt(x*x + y*y + z*z);
        if (distance < 1e-6) continue;
        const scale = (1 - length / distance) * stiffness * (distance < length ? compression : 1);
        for (let k = 0; k < 3; k++) {
          const d = (position[j+k] - position[i+k]) * scale;
          position[i+k] += d * share;
          position[j+k] -= d * (1 - share);
        }
      }
      // Local bend resistance lets a calf lift a region of fabric without
      // kinking a single column. Apply before the final contact pass.
      if (pass === 3) bend(position, 1, 0.024);
      // Keep the panel outside the back of the body and off the floor.
      for (let i = pinned; i < SIZE; i += 3) {
        position[i+2] = Math.min(position[i+2], rest[i+2] + 0.008);
        position[i+1] = Math.max(position[i+1], support[i / 3]);
      }
    }
  }
  // The authored mesh already hangs. Settle the panel at a standstill before
  // the walk and measure from that hang, so the first frame does not drop,
  // the static sag never stretches the back and the end fade only removes
  // walk motion. Start the walk at rest.
  for (let frame = 0; frame < 4 * HZ; frame++) step(0, 0, 0);
  const hang = position.slice();
  previous.set(position);
  for (let frame = 1; frame <= frames; frame++) {
    const t = frame * STEP;
    const w = walk.sample(t);
    const travel = clamp(w.speed / 0.87, 0, 1.2);
    const cycle = w.dist / strideLength;
    const past = walk.sample(Math.max(0, t - 0.18));
    const turn = clamp(Math.sin(w.heading - past.heading) / 0.18, -1.4, 1.4);
    step(travel, cycle, turn);
    // Let the train settle after the last step, then release it to the
    // existing balcony wind without retaining the last walk displacement.
    const gain = ease(walk.tEnd + 1 - t);
    for (let i = pinned; i < SIZE; i += 3) {
      const j = frame * SIZE + i;
      cache[j] = (position[i] - hang[i]) * gain;
      // The floor and the back of the body bound the drawn panel too.
      cache[j+1] = Math.max((position[i+1] - hang[i+1]) * gain, TRAIN_BOTTOM - rest[i+1]);
      cache[j+2] = Math.min((position[i+2] - hang[i+2]) * gain, 0.008);
    }
  }
  return { version: 1, fps: HZ, frames: frames + 1, cols: TRAIN_COLS, rows: TRAIN_ROWS, start: 0, offsets: cache };
}

// Validate optional offline bakes at load time. Never feed a differently
// sampled panel, unanchored neckline or unstable solve to the draw.
function validMotion(data, duration) {
  if (data?.version !== 1 || data.cols !== TRAIN_COLS || data.rows !== TRAIN_ROWS
      || data.start !== 0 || data.fps !== HZ || data.frames !== Math.ceil((duration + 1) * HZ) + 1
      || data.offsets?.length !== data.frames * SIZE) return false;
  const rest = trainRestPositions();
  for (let i = 0; i < data.offsets.length; i++) {
    const d = data.offsets[i], k = i % SIZE;
    if (!Number.isFinite(d) || Math.abs(d) > 0.4 || (k < TRAIN_COLS * 3 && Math.abs(d) > 1e-6)
        || (k % 3 === 2 && d > .008001)
        || (k % 3 === 1 && rest[k] + d < TRAIN_BOTTOM - 1e-6)) return false;
  }
  return true;
}

export function bakeTrain(walk, strideLength, offline = null) {
  const track = validMotion(offline, walk.tEnd) ? offline : makeTrainMotion(walk, strideLength);
  const cache = track.offsets, frames = track.frames - 1;
  return function sample(seconds, vectors) {
    const frame = clamp(seconds * HZ, 0, frames);
    const a = Math.min(frames - 1, Math.floor(frame));
    const f = frame - a;
    for (let i = 0; i < COUNT; i++) {
      const j = a * SIZE + i * 3;
      vectors[i].set(
        cache[j] + (cache[j+SIZE] - cache[j]) * f,
        cache[j+1] + (cache[j+SIZE+1] - cache[j+1]) * f,
        cache[j+2] + (cache[j+SIZE+2] - cache[j+2]) * f,
      );
    }
  };
}
