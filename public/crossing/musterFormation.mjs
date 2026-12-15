// Bake only the static part of the formation. Every index is a valid soldier ID,
// including at the end of the march. The GPU still poses, lights and culls each ID.
import { hash32 } from './battleRules.mjs';
import { mixes, pick } from './armyUnits.mjs';
import { CAVERN_PITS, computeSpoilHeapFootprints, pitParamToWorldJS } from './isengardCaverns.mjs';

export const FORMATION_WIDTH = 1024;
export const FORMATION_CAPACITY = 1_000_000;
// The 1.1 s walk retreats about 1.98 m per cycle during planted stance.
// Match travel to the authored cadence so feet do not surf down the road.
export const MARCH_SPEED = 1.80;
export const TICKS_PER_METRE = 56;
const RADIUS = 552;
const SIDE = 2 * RADIUS;
const OFFSET = 32768;

// A one-metre raster only for solid obstacles. Sweep them backwards by the
// entire shot travel, so all soldiers can move together without appearing,
// disappearing, crossing a pit, or piling up against the person ahead.
function obstacleMask(travel) {
  const blocked = new Uint8Array(SIDE * SIDE);
  const fill = (x, low, high) => {
    const start = Math.max(0, Math.floor(low + RADIUS - travel - 1));
    const end = Math.min(SIDE, Math.ceil(high + RADIUS + 1));
    for (let z = start; z < end; z++) blocked[z * SIDE + x] = 1;
  };
  // Rasterise the exact parametric cavern outlines. Take the full vertical
  // span per column and pad to include the short arc between contour samples.
  for (const pit of CAVERN_PITS) {
    const low = new Float32Array(SIDE).fill(Infinity);
    const high = new Float32Array(SIDE).fill(-Infinity);
    const u = Math.max(2.02, 1.58 + 18 / Math.max(14, pit.r));
    for (let k = 0; k < 2048; k++) {
      const { wx, wz } = pitParamToWorldJS(pit, k * Math.PI / 1024, u);
      const col = Math.floor(wx + RADIUS);
      for (let x = Math.max(col - 2, 0); x <= Math.min(col + 2, SIDE - 1); x++) {
        low[x] = Math.min(low[x], wz);
        high[x] = Math.max(high[x], wz);
      }
    }
    for (let x = 0; x < SIDE; x++) if (low[x] <= high[x]) fill(x, low[x], high[x]);
  }
  for (const { x, z, r } of [...computeSpoilHeapFootprints(), { x: 0, z: 9.5, r: 22.5 }]) {
    const radius = 1.28 * r + 1; // include the whole talus skirt, down to flat ground
    for (let col = 0; col < SIDE; col++) {
      const dx = col - RADIUS + 0.5 - x;
      if (Math.abs(dx) > radius) continue;
      const half = Math.sqrt(radius * radius - dx * dx);
      fill(col, z - half, z + half);
    }
  }
  for (let col = RADIUS - 7; col < RADIUS + 7; col++) fill(col, 16, 38);
  return blocked;
}

// Keep the low dolly just off the front axis so one facet stays in
// profile. Camera and crowd share the same arc through the centre block.
export function craneX(z) {
  const t = Math.min(1, Math.max(0, (z - 40) / 116));
  return 3.75 + 10.5 * t * t * (3 - 2 * t)
    + 1.5 * (Math.cos(Math.max(0, z - 101) * Math.PI / 52) - 1);
}

// The camera passes over helmets and between the taller silhouettes. Trade
// places with nearby swordsmen once at layout time so the ground stays full.
// The packed words are opaque here. All IDs, spacing and march paths survive.
function fillCraneTrack(positions) {
  const mix = mixes('muster').march;
  const low = (id) => mix[pick(id, mix)][0] === 'uruk_sword';
  const slots = new Uint32Array(positions.buffer);
  const layout = { positions };
  const underCamera = (id) => {
    const { x, z } = formationAnchor(layout, id);
    return z > 115 && z < 230 && Math.abs(x) < 16 && Math.abs(x - craneX(z)) < 1.55;
  };
  const pending = [];
  const exchange = (id) => {
    const other = pending.pop();
    [slots[id], slots[other]] = [slots[other], slots[id]];
  };
  // IDs follow rank order. Pair tall models with the next available low
  // model, usually in the same rank. Never search the whole army per slot.
  for (let id = 0; id < slots.length; id++) {
    if (underCamera(id)) {
      if (!low(id)) pending.push(id);
    } else if (pending.length && low(id)) exchange(id);
  }
  // Tiny custom groups may have only earlier donors.
  for (let id = 0; pending.length && id < slots.length; id++) {
    if (low(id) && !underCamera(id)) exchange(id);
  }
}

// Each edge wanders over a few metres at a time. Occasional deeper
// recesses leave a small pocket of ground without thinning whole ranks.
function insideEdge(clearance, key, distance) {
  // Only the fringe can change sides. Skip the hashes for the interior.
  if (clearance >= 2.55) return true;
  if (clearance < -1.05) return false;
  const u = distance / 5 + (key >>> 24) / 256;
  const i = Math.floor(u), t = u - i;
  const a = edgeSample(hash32(key + i));
  const b = edgeSample(hash32(key + i + 1));
  return clearance >= a + (b - a) * t * t * (3 - 2 * t);
}

function edgeSample(bits) {
  // One in eight samples pulls back another two metres. Centre the
  // variation around zero to keep the occupied area roughly constant.
  return (bits & 255) / 160 - 1.05 + (((bits >>> 8) & 7) === 0 ? 2 : 0);
}

function inCourtyardBlock(x, z) {
  // The two centre files close ranks across the cross-aisles. The ends
  // taper into the neighbouring companies, out of sight under the crane.
  const centre = Math.min(18 + 3 * Math.sin(z * 0.09), (z - 87) * 0.8, (242 - z) * 0.9);
  if (Math.abs(x) < centre) return true;

  const depth = 44;
  const along = z - 29 + 0.08 * x + 4.2 * Math.sin(x * 0.033 + z * 0.013);
  if (along < 0) return false;
  const band = Math.floor(along / depth);
  const local = along - band * depth;
  const seed = hash32(band + 733);
  const breadth = 39 + seed % 13;
  // Stagger adjoining ranks sideways and cant the outer companies so
  // the lanes break up in perspective as seen from the balcony.
  const skew = ((seed & 1) ? 1 : -1) * (0.12 + (seed >>> 6 & 7) * 0.022);
  const lateral = x + skew * (local - depth / 2) + ((seed >>> 11 & 15) - 7.5) * 1.85;
  const file = Math.round(lateral / breadth);
  const across = lateral - file * breadth;
  const key = hash32((band + 1) * 128 + file);
  const fringe = Math.sin(x * 1.73 + z * 2.19) * 0.32;
  const sideGap = 2.6 + (key & 7) * 0.4;
  const side = breadth / 2 - sideGap - Math.abs(across) - fringe;
  if (!insideEdge(side, across < 0 ? key : ~key, local)) return false;
  const setback = band === 0 ? 6 : 5 + Math.min(6, band * 1.1);
  const leadingEdge = setback + (key >>> 5 & 7) + across * ((key & 16) ? 0.15 : -0.15);
  const lead = local + fringe - leadingEdge;
  if (!insideEdge(lead, key ^ 0x5142, across)) return false;
  // The flanks and rear finish in steps instead of clipping to a rectangle.
  return z < 350 - (key >>> 9 & 7) * 2.8 - Math.abs(x) * 0.11;
}

// Build each rank of companies outwards from the main axis. At the gate
// the road replaces the centre company, so both flanks start with a full
// company instead of whatever files a road cut through a random grid leaves.
function inBasinBlock(x, z) {
  const bandDepth = 32;
  const band = Math.floor((z + RADIUS) / bandDepth);
  const along = z + RADIUS - band * bandDepth;
  const seed = hash32(band + 127);
  const breadth = 32 + (seed % 23);
  const gate = z >= 440;
  // One deeper body of ranks under the entire low camera pass (z 129–222).
  // Its side lanes run uninterrupted from one cross-lane to the next.
  const guard = z >= 120 && z < 248;
  // Switch the side files at a cross-lane, never partway down a row.
  const centre = band >= Math.floor((RADIUS + 35) / bandDepth) && !gate;
  const axis = centre ? (guard ? 4 : ((seed >>> 8) & 7) - 3.5) : 0;
  const half = centre ? (guard ? 24 : 18 + ((seed >>> 12) & 7)) : gate ? 5.5 : 4.2;
  const out = Math.abs(x - axis) - half;
  if (out < 0) return centre && (guard ? z - 120 : along) >= 3.2;

  const file = Math.floor(out / breadth);
  const key = hash32(band * 1024 + (x < axis ? -file - 1 : file + 1));
  // Always separate the centre from its neighbours. On a road its open
  // width already separates the two flanks, with no additional side lane.
  const across = out - file * breadth;
  const side = across - (2.6 + (key & 7) * 0.22);
  const lead = along - (2.4 + ((key >>> 8) & 7) * 0.20);
  if (file === 0) return (!centre || side >= 0) && lead >= 0;
  // Let the outer edges wander, keeping the minimum lane widths clear.
  if ((key & 24) !== 0 && (across < 2.6 || !insideEdge(side, key, along))) return false;
  return (key & 96) === 0 || (along >= 2.4 && insideEdge(lead, ~key, across));
}

// Give consecutive ranks and files independent seeded shifts. Limit the
// excursion so neither edge loses ranks, reversing a step at the boundary.
function rankOffsets(length, pitch, seed) {
  const offsets = new Float32Array(length);
  let offset = 0, direction = 1;
  for (let i = 0; i < length; i++) {
    const bits = hash32(seed + i);
    // Retain the preceding direction one time in four to discourage
    // alternating left/right steps that put every other rank back in line.
    if (bits & 6) direction = bits & 1 ? 1 : -1;
    const step = direction * (0.16 + 0.11 * (bits >>> 3) / 0x20000000);
    offset += Math.abs(offset + step) > 1.25 ? -step : step;
    offsets[i] = offset * pitch;
  }
  return offsets;
}

function candidateSites(layout, travel, blocked, pitch) {
  const { width, front, depth, filmCompact, fullCircle } = layout;
  const rows = Math.floor(depth / pitch);
  const cols = Math.floor(width / pitch);
  const candidates = new Uint32Array(rows * cols);
  let n = 0;
  // Bilinear drift of +/-0.16 pitch over 32 slots changes either component
  // by at most 0.01 per step. Axial neighbours retain >= (0.99, 0.15)
  // pitches, diagonals >= 1 - 0.27 - 2 * 0.01 = 0.71 on both axes.
  // Both lengths exceed one pitch, leaving the full GPU scatter margin.
  const shifts = rankOffsets(rows, pitch, 0x3714);
  const offsets = rankOffsets(cols, pitch, 0xa652);
  const driftX = new Float32Array(Math.ceil(cols / 32) + 1);
  const driftZ = new Float32Array(driftX.length);
  const scale = 0.32 * pitch / 65535;
  for (let row = 0; row < rows; row++) {
    // Interpolate the coarse grid once per rank, reusing both rows of seeds.
    const band = (row >>> 5) * 1024, v = (row & 31) / 32;
    for (let k = 0; k < driftX.length; k++) {
      const a = hash32(band + k), b = hash32(band + k + 1024);
      driftX[k] = ((a & 65535) * (1 - v) + (b & 65535) * v - 32767.5) * scale;
      driftZ[k] = ((a >>> 16) * (1 - v) + (b >>> 16) * v - 32767.5) * scale;
    }
    const rawZ = front + (row + 0.5) * pitch;
    const left = (0.5 - cols / 2) * pitch + shifts[row];
    const half = filmCompact ? 120 + 24 * (rawZ - front) / depth + Math.sin(rawZ * 0.04) * 7 : width / 2;
    for (let col = 0; col < cols; col++) {
      const k = col >>> 5, u = (col & 31) / 32;
      const x = left + col * pitch + driftX[k] * (1 - u) + driftX[k + 1] * u;
      const z = rawZ + offsets[col] + driftZ[k] * (1 - u) + driftZ[k + 1] * u;
      const ax = Math.abs(x), az = Math.abs(z);
      const r2 = x * x + z * z;
      if (ax >= half || r2 >= (RADIUS - 1) ** 2 || x * x + (z + travel) ** 2 >= (RADIUS - 1) ** 2) continue;
      if (!fullCircle && (z < 35 || r2 > (filmCompact ? 367 : 522) ** 2)) continue;
      if (blocked[Math.floor(z + RADIUS) * SIDE + Math.floor(x + RADIUS)]) continue;
      if (filmCompact) {
        if (!inCourtyardBlock(x, z)) continue;
      } else {
        // Keep the other spokes and ring clear through the company grid.
        if (az < 4.2 || Math.abs(ax - az) < 6 || (r2 > 503 ** 2 && r2 < 513 ** 2)) continue;
        // Test the exact packed row. Rounding across a band boundary
        // would otherwise strand a file in the next company's cross-lane.
        if (!inBasinBlock(x, Math.round(z * TICKS_PER_METRE) / TICKS_PER_METRE)) continue;
      }
      const ix = Math.round(x * TICKS_PER_METRE) + OFFSET;
      const iz = Math.round(z * TICKS_PER_METRE) + OFFSET;
      candidates[n++] = ix | (iz << 16);
    }
  }
  return candidates.subarray(0, n);
}

// RGBA8, two 16-bit coordinates. One unfiltered load per placement, no
// extra storage-buffer slot in the WebGPU sort, no per-frame CPU uploads.
export function packFormation(layout, travel) {
  const { count, filmCompact, fullCircle } = layout;
  if (!Number.isInteger(count) || count < 1 || count > FORMATION_CAPACITY) throw new RangeError('Invalid muster size');
  const blocked = obstacleMask(travel);
  const area = filmCompact ? 62500 : fullCircle ? 520000 : 215000;
  // The public controls can also request tiny groups. Keep enough rows
  // and columns to survive obstacle rejection even for single-digit counts.
  let pitch = Math.min(12, Math.sqrt(area / count));
  let sites = candidateSites(layout, travel, blocked, pitch);
  if (sites.length < count && sites.length > 0) {
    pitch *= Math.sqrt(sites.length / count) * 0.985;
    sites = candidateSites(layout, travel, blocked, pitch);
  }
  // Leave 60 cm between centres plus rounding and scatter margins.
  if (sites.length < count || pitch < 0.65) throw new Error('Insufficient room for this muster');
  // Deterministic sampling without replacement, preserving spatial order
  // for nearby GPU invocations. Never truncate one end of the basin.
  const positions = new Uint8Array(4 * count);
  for (let i = 0, id = 0; id < count; i++) {
    if (hash32(i) / 4294967296 * (sites.length - i) >= count - id) continue;
    const packed = sites[i];
    positions[id * 4] = packed >>> 8;
    positions[id * 4 + 1] = packed;
    positions[id * 4 + 2] = packed >>> 24;
    positions[id * 4 + 3] = packed >>> 16;
    id++;
  }
  fillCraneTrack(positions);
  return { positions, pitch };
}

export function formationAnchor({ positions }, id) {
  const i = id * 4;
  return {
    x: (positions[i] * 256 + positions[i + 1] - OFFSET) / TICKS_PER_METRE,
    z: (positions[i + 2] * 256 + positions[i + 3] - OFFSET) / TICKS_PER_METRE,
  };
}
