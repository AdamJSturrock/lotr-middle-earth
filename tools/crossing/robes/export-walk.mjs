// Write the two walkers' leg motion for the offline robe bake.
//   node tools/crossing/robes/export-walk.mjs walk.json
// Same foot marks, swing and pelvis drop as holdStance in muster.mjs, in
// character-local metres (+Y up, +Z forward). The joint heights are the ones
// the shipped train solver already assumes, so no model file is needed.
import { writeFileSync } from 'node:fs';
import { heroYaw, sampleHeroWalk } from '../../../public/crossing/muster.mjs';

const HZ = 60, HIP = 0.975, HALF = 0.095, THIGH = 0.445, SHIN = 0.445;
const clamp = (v, lo, hi) => Math.min(hi, Math.max(lo, v));
const ramp = (t, a, b) => { const u = clamp((t - a) / (b - a), 0, 1); return u * u * (3 - 2 * u); };
const lerp = (a, b, t) => a + (b - a) * t;

function actor(lead) {
  const tEnd = lead ? 15 : 15.2;
  const scale = lead ? 1.044 : 1.057;
  const cycles = lead ? 10 : 15;
  const walk = t => sampleHeroWalk(t, lead);
  const stride = walk(tEnd).dist / (cycles + 1 / 33);
  const contact = (distance, side) => {
    let lo = 0, hi = tEnd;
    for (let i = 0; i < 24; i++) {
      const mid = (lo + hi) / 2;
      if (walk(mid).dist < distance) lo = mid; else hi = mid;
    }
    const w = walk(lo), yaw = heroYaw(lo, w, lead), d = side * HALF * scale;
    return { x: w.x + d * Math.cos(yaw), z: w.z - d * Math.sin(yaw) };
  };
  const legs = [[1, 1 / 33], [-1, 0.5 + 1 / 33]].map(([side, phase]) => ({
    side, phase,
    marks: Array.from({ length: cycles + 1 }, (_, k) => contact((k + phase) * stride, side)),
  }));
  const frames = [];
  for (let f = 0; f <= Math.ceil((tEnd + 1) * HZ); f++) {
    const t = f / HZ, w = walk(t), yaw = heroYaw(t, w, lead);
    const weight = 1 - (lead ? ramp(t, 14.32, 14.70) : ramp(t, 14.52, 14.95));
    const c = Math.cos(yaw), s = Math.sin(yaw);
    const feet = legs.map(({ side, phase, marks }) => {
      const cycle = w.dist / stride - phase, k = Math.round(cycle);
      const swing = ramp(Math.abs(cycle - k), 0.19, 0.44);
      const a = marks[clamp(k, 0, cycles)];
      const b = marks[k + (cycle >= k ? 1 : -1)];
      const u = ramp(Math.abs(cycle - k), 0.19, 0.81);
      const x = (b && k >= 0 ? lerp(a.x, b.x, u) : a.x) - w.x;
      const z = (b && k >= 0 ? lerp(a.z, b.z, u) : a.z) - w.z;
      return {
        side,
        x: lerp(side * HALF, (x * c - z * s) / scale, weight),
        z: lerp(0, (x * s + z * c) / scale, weight),
        y: HIP - THIGH - SHIN + 0.055 * swing * weight / scale,
      };
    });
    // Lower the pelvis until the farther foot can reach the floor.
    const reach = THIGH + SHIN;
    let hip = HIP;
    for (const p of feet) {
      const flat = (p.x - p.side * HALF) ** 2 + p.z ** 2;
      hip = Math.min(hip, p.y + Math.sqrt(Math.max(0, reach * reach - flat)));
    }
    const pose = feet.map(p => {
      const h = [p.side * HALF, hip, 0];
      const d = [p.x - h[0], p.y - hip, p.z];
      const len = Math.min(reach, Math.hypot(...d));
      // Bend the knee forwards in the sagittal plane.
      const bow = Math.sqrt(Math.max(0, THIGH * THIGH - len * len / 4));
      const n = Math.hypot(d[1], d[2]);
      const knee = [h[0] + d[0] / 2, h[1] + d[1] / 2 + bow * d[2] / n, h[2] + d[2] / 2 - bow * d[1] / n];
      return [h, knee, [p.x, p.y, p.z]];
    });
    const n = walk(Math.min(tEnd, t + 1 / HZ)), p = walk(Math.max(0, t - 1 / HZ));
    const span = Math.min(tEnd, t + 1 / HZ) - Math.max(0, t - 1 / HZ);
    const vx = span > 0 ? (n.x - p.x) / span : 0, vz = span > 0 ? (n.z - p.z) / span : 0;
    frames.push({ yaw, v: [vx / scale, 0, vz / scale], legs: pose });
  }
  return { hz: HZ, tEnd, stride, frames };
}

writeFileSync(process.argv[2], JSON.stringify({ saruman: actor(true), grima: actor(false) }));
