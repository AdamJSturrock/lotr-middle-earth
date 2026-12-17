// Sew a small pressed panel into the loose underside of each sleeve. Bake
// only residual movement, since the posed sleeve already follows the arm.
import { panelBending } from './musterTrain.mjs';

const COLS = 5, ROWS = 9, STRIDE = COLS * 3, SIZE = STRIDE * ROWS;
const HZ = 60;
const clamp = (v, lo, hi) => Math.min(hi, Math.max(lo, v));
function ramp(t, a, b) {
  const u = clamp((t - a) / (b - a), 0, 1);
  return u * u * (3 - 2 * u);
}

export function bakeSleeveMotion(walk, stride, lift, sign) {
  const rest = new Float64Array(SIZE);
  const links = [];
  function sew(a, b, stiffness) {
    const d = Math.hypot(rest[a]-rest[b], rest[a+1]-rest[b+1], rest[a+2]-rest[b+2]);
    links.push({ a, b, d, stiffness, share: b < STRIDE ? 1 : .5 });
  }
  for (let row = 0; row < ROWS; row++) {
    for (let col = 0; col < COLS; col++) {
      const i = row * STRIDE + col * 3;
      rest[i] = .05 * (col - 2);
      rest[i+1] = -.069 * row;
      rest[i+2] = .011 * Math.sin(2.6 * col + .33 * row + sign);
      if (!row) continue;
      sew(i, i - STRIDE, .86);
      if (col) {
        sew(i, i - 3, .54);
        sew(i, i - STRIDE - 3, .22);
      }
      if (col < COLS - 1) sew(i, i - STRIDE + 3, .22);
    }
  }
  const bend = panelBending(rest, COLS);
  const p = rest.slice(), prev = rest.slice();
  // In the moving seam frame, gravity and the opposite of the seam's
  // acceleration are the only external forces. The sewn row stays fixed.
  function step(x, y, z) {
    for (let i = STRIDE; i < SIZE; i++) {
      const q = p[i];
      const force = i % 3 === 0 ? x : i % 3 === 1 ? y - 9.81 : z;
      p[i] += .926 * (q - prev[i]) + (force + 38 * (rest[i] - q)) / (HZ * HZ);
      prev[i] = q;
    }
    for (let pass = 0; pass < 3; pass++) {
      for (let k = 0; k < links.length; k++) {
        const { a, b, d, stiffness, share } = links[pass === 1 ? links.length - k - 1 : k];
        const dx = p[a]-p[b], dy = p[a+1]-p[b+1], dz = p[a+2]-p[b+2];
        const len = Math.sqrt(dx*dx + dy*dy + dz*dz);
        const pull = (1 - d / Math.max(len, .0001)) * stiffness;
        for (let j = 0; j < 3; j++) {
          const shift = (p[b+j] - p[a+j]) * pull;
          p[a+j] += shift * share;
          p[b+j] -= shift * (1 - share);
        }
      }
    }
    bend(p, 1, .16);
  }
  for (let i = 0; i < 120; i++) step(0, 0, 0);
  const hang = p.slice();
  // Separate continuous gestures, with lead-in and decay. Avoid integrating
  // across an editorial cut or allocating a frame for a long still pose.
  function support(t) {
    const w = walk.sample(t);
    const phase = 2 * Math.PI * w.dist / stride;
    const up = lift(t, sign < 0);
    const free = sign > 0 ? 1 : .35;
    // The free palm rolls down and reaches forward onto the rail.
    const present = sign > 0 ? ramp(t, 21.55, 22.86) : 0;
    const reach = sign > 0 ? ramp(t, 23.4, 24.5) - ramp(t, 30.75, 31.45) : 0;
    return [
      sign * (.019 * Math.sin(phase) + .26 * up) + .046 * Math.sin(w.heading),
      .009 * Math.sin(phase * 2) + .69 * up + .15 * (present - reach),
      sign * free * .079 * Math.sin(phase) + .14 * Math.sin(up * Math.PI) + .09 * present + .12 * reach,
    ];
  }
  function bake(start, end) {
    p.set(hang);
    prev.set(hang);
    const frames = Math.ceil((end - start) * HZ);
    const data = new Float32Array((frames + 1) * SIZE);
    const h = .05;
    for (let frame = 1; frame < frames; frame++) {
      const t = start + frame / HZ;
      const a = support(t - h), b = support(t), c = support(t + h);
      const accel = j => clamp((2*b[j] - a[j] - c[j]) / (h*h), -12, 12);
      step(accel(0), accel(1), accel(2));
      const gain = ramp(t, start, start + .15) * (1 - ramp(t, end - .4, end));
      for (let i = STRIDE; i < SIZE; i++) {
        data[frame * SIZE + i] = .066 * Math.tanh((p[i] - hang[i]) / .097) * gain;
      }
    }
    return { start, end, data };
  }
  const clips = [bake(0, walk.tEnd + 1), bake(21, 26), bake(30, 33), bake(53, 58)];
  const delta = new Float32Array(SIZE);
  return function sample(t) {
    const clip = clips.find(c => t >= c.start && t < c.end);
    if (!clip) return null;
    const frame = Math.min((t - clip.start) * HZ, clip.data.length / SIZE - 1);
    const left = Math.min(Math.floor(frame), clip.data.length / SIZE - 2);
    const f = frame - left, k = left * SIZE;
    for (let i = 0; i < SIZE; i++) delta[i] = clip.data[k+i] * (1-f) + clip.data[k+i+SIZE] * f;
    return delta;
  };
}

// Sample residuals on the stencil of the same sewn panel each time.
// The underside hangs freely when raised. Its two ends and the fitted
// upper seam are pinned. At rest keep the palm and the rail clear.
export function fitSleeveMotion(rows, sides) {
  const stitches = [];
  for (let i = 1; i < rows; i++) {
    const u = i / rows;
    for (let j = 0; j < sides; j++) {
      const a = j * 2 * Math.PI / sides;
      const edge = (1 + Math.cos(a)) / 2;
      const row = u * (ROWS - 1), col = (1 + Math.sin(a)) * .5 * (COLS - 1);
      const y = Math.floor(row), x = Math.min(COLS - 2, Math.floor(col));
      const fade = ramp(u, 0, .22) * (1 - ramp(u, .77, 1));
      stitches.push({ index: 3 * (i*sides + j), k: y*STRIDE + 3*x, f: col - x, g: row - y,
        raised: fade * edge, down: fade * (1 - ramp(Math.sin(a), .05, .75)) });
    }
  }
  return function apply(pos, delta, lift, walk) {
    if (!delta) return;
    for (const {index,k,f,g,raised,down} of stitches) {
      const gain = down * (1 - lift) * (.54 + .14 * walk) + raised * lift;
      for (let i = 0; i < 3; i++) {
        const j = k+i;
        const a = delta[j]*(1-f) + delta[j+3]*f;
        const b = delta[j+STRIDE]*(1-f) + delta[j+STRIDE+3]*f;
        pos[index+i] += (a*(1-g) + b*g) * gain;
      }
    }
  };
}
