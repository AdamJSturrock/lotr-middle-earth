// Offline robe solves for the walk to the balcony, baked with ThreadFit by
// tools/crossing/robes. Playback is a lookup in film time, so a seek and
// uninterrupted playback agree and no cloth solver runs in the browser.
// Offsets are bind-space metres from the hanging robe, +Y up and +Z forward.
import { THREE } from '../vendor/crossing-cf7c979f.mjs';

const { smoothstep } = THREE.MathUtils;
const HEADER = 16;
const UNIT = 1 / 32767;

export function parseRobe(buffer) {
  if (!(buffer instanceof ArrayBuffer) || buffer.byteLength < HEADER) return null;
  const head = new DataView(buffer);
  if (head.getUint32(0) !== 0x524f4245 || head.getUint16(4, true) !== 1) return null;
  const [fps, frames, rows, cols] = [6, 8, 10, 12].map(at => head.getUint16(at, true));
  if (!fps || frames < 2 || rows < 2 || cols < 2
      || buffer.byteLength !== HEADER + frames * rows * cols * 6) return null;
  return { fps, frames, rows, cols, data: new Int16Array(buffer, HEADER) };
}

export async function loadRobe(name) {
  try {
    const res = await fetch(new URL(`robes/${name}.bin`, import.meta.url));
    if (!res.ok) throw Error(String(res.status));
    const track = parseRobe(await res.arrayBuffer());
    if (!track) throw Error('unexpected format');
    return track;
  } catch (err) {
    // The original procedural sway still covers the walk.
    console.warn(`[muster] No baked robe for ${name}:`, err);
    return null;
  }
}

export function sampleRobe({ fps, frames, rows, cols, data }, seconds, points) {
  const at = Math.min(frames - 1, Math.max(0, seconds * fps));
  const a = Math.min(frames - 2, Math.floor(at)), f = at - a;
  const size = rows * cols * 3, i = a * size, j = i + size;
  for (let k = 0; k < rows * cols; k++) {
    const n = 3 * k;
    points[k].set(
      (data[i + n] + (data[j + n] - data[i + n]) * f) * UNIT,
      (data[i + n + 1] + (data[j + n + 1] - data[i + n + 1]) * f) * UNIT,
      (data[i + n + 2] + (data[j + n + 2] - data[i + n + 2]) * f) * UNIT,
    );
  }
}

// Read an open panel at another density. The sleeves and the shaded folds
// still follow the coarse train, so both must describe the same cloth.
export function resamplePanel(from, rows, cols, to, outRows, outCols) {
  const top = new THREE.Vector3(), low = new THREE.Vector3();
  for (let r = 0; r < outRows; r++) {
    const y = r * (rows - 1) / (outRows - 1), i = Math.min(rows - 2, Math.floor(y));
    for (let c = 0; c < outCols; c++) {
      const x = c * (cols - 1) / (outCols - 1), j = Math.min(cols - 2, Math.floor(x));
      const k = i * cols + j;
      top.lerpVectors(from[k], from[k + 1], x - j);
      low.lerpVectors(from[k + cols], from[k + cols + 1], x - j);
      to[r * outCols + c].lerpVectors(top, low, y - i);
    }
  }
}

// Same closed skirt as rest() in tools/crossing/robes/bake.py.
export const SKIRT_TOP = 1.0;
export const SKIRT_BOTTOM = 0.05;
export function skirtRest(rows, cols) {
  return Array.from({ length: rows * cols }, (_, k) => {
    const drop = Math.floor(k / cols) / (rows - 1), a = k % cols * 2 * Math.PI / cols;
    const r = 0.185 + 0.125 * drop;
    return new THREE.Vector3(r * Math.sin(a), SKIRT_TOP + (SKIRT_BOTTOM - SKIRT_TOP) * drop, 0.88 * r * Math.cos(a));
  });
}

function skirtNormals(points, rows, cols, out) {
  const along = new THREE.Vector3(), down = new THREE.Vector3();
  for (let r = 0; r < rows; r++) {
    for (let c = 0; c < cols; c++) {
      const row = r * cols;
      along.subVectors(points[row + (c + 1) % cols], points[row + (c + cols - 1) % cols]);
      down.subVectors(points[Math.min(rows - 1, r + 1) * cols + c], points[Math.max(0, r - 1) * cols + c]);
      out[row + c].crossVectors(down, along).normalize();
    }
  }
}

// Where each costume vertex reads the skirt: turn around the body, drop from
// the hip, and how far it follows. The front stays on the skeleton with the
// leading shin. Hands, sleeves and boots share this mesh and must not move.
export function skirtMap(geometry, bones) {
  const { position, skinIndex, skinWeight } = geometry.attributes;
  const n = position.count, map = new Float32Array(n * 3);
  const weld = new Map(), parent = new Uint32Array(n);
  const find = (i) => {
    while (parent[i] !== i) i = parent[i] = parent[parent[i]];
    return i;
  };
  const armShare = (i) => {
    let arm = 0;
    for (let j = 0; j < 4; j++) {
      const name = bones[skinIndex.getComponent(i, j)]?.name ?? '';
      if (/Arm|Hand|Shoulder|Finger|Thumb/.test(name)) arm += skinWeight.getComponent(i, j);
    }
    return arm;
  };
  let front = -Infinity, back = Infinity;
  for (let i = 0; i < n; i++) {
    const x = position.getX(i), y = position.getY(i), z = position.getZ(i);
    const key = `${x},${y},${z}`;
    parent[i] = weld.get(key) ?? i;
    if (parent[i] === i) weld.set(key, i);
    if (y > 0.2 && y < 0.6 && armShare(i) < 0.02) {
      front = Math.max(front, z);
      back = Math.min(back, z);
    }
  }
  const index = geometry.index;
  for (let i = 0; i < (index?.count ?? 0); i += 3) {
    const a = find(index.getX(i));
    parent[find(index.getX(i + 1))] = a;
    parent[find(index.getX(i + 2))] = a;
  }
  // A boot is its own small island. The robe reaches the hip, so a hem that
  // brushes the floor is never mistaken for a sole.
  const tall = new Float32Array(n).fill(-Infinity);
  for (let i = 0; i < n; i++) tall[find(i)] = Math.max(tall[find(i)], position.getY(i));
  const middle = front > back ? (front + back) / 2 : 0;
  for (let i = 0; i < n; i++) {
    const x = position.getX(i), y = position.getY(i), z = position.getZ(i) - middle;
    const turn = Math.atan2(x, z / 0.88);
    map[3 * i] = (turn / (2 * Math.PI) + 1) % 1;
    map[3 * i + 1] = THREE.MathUtils.clamp((SKIRT_TOP - y) / (SKIRT_TOP - SKIRT_BOTTOM), 0, 1);
    map[3 * i + 2] = tall[find(i)] < 0.5 ? 0
      : (1 - smoothstep(y, 0.52, 0.96)) * (1 - smoothstep(Math.cos(turn), 0.10, 0.72))
        * (1 - smoothstep(armShare(i), 0.02, 0.30));
  }
  return map;
}

// Vertex nodes for the listener's robe. Replaces the skinned swing of the
// legs behind and beside him with the baked cloth, and turns the shading to
// match. `gain` hands the hem back to the balcony breeze after the walk.
export function bindSkirt(mesh, track, tEnd) {
  const { rows, cols } = track;
  const source = mesh.geometry;
  const geometry = mesh.geometry = source.clone();
  geometry.setAttribute('skirt', new THREE.BufferAttribute(skirtMap(geometry, mesh.skeleton.bones), 3));

  const {
    attribute, float, floor, min, mix, normalize, positionGeometry, positionLocal,
    transformNormalToView, uint, uniform, uniformArray, varying, vec3,
  } = THREE.TSL;
  const vectors = () => Array.from({ length: rows * cols }, () => new THREE.Vector3());
  const offsets = vectors(), tilts = vectors(), moved = vectors(), hanging = vectors();
  const rest = skirtRest(rows, cols);
  skirtNormals(rest, rows, cols, hanging);
  const gain = uniform(0);
  const at = attribute('skirt', 'vec3');
  const column = at.x.mul(cols), row = at.y.mul(rows - 1);
  // The last column runs round to the first at the centre front.
  const c = floor(column).mod(cols), d = c.add(1).mod(cols);
  const r = min(floor(row), float(rows - 2));
  const read = (table) => {
    const strip = base => mix(table.element(uint(base.add(c))), table.element(uint(base.add(d))), column.fract());
    return mix(strip(r.mul(cols)), strip(r.add(1).mul(cols)), row.sub(r));
  };
  const weight = at.z.mul(gain);
  const offset = positionGeometry.sub(positionLocal).mul(0.92).add(read(uniformArray(offsets))).mul(weight);
  const tilt = varying(read(uniformArray(tilts)).mul(weight));

  return {
    weight,
    offset,
    // The scan's own normal map stays on top of the moving folds.
    shade(normal) {
      const size = tilt.length();
      return normalize(normal.add(transformNormalToView(tilt.add(vec3(0, 1e-5, 0))).normalize().mul(size)));
    },
    update(t) {
      gain.value = 1 - smoothstep(t, tEnd, tEnd + 1);
      if (!gain.value) return;
      sampleRobe(track, t, offsets);
      for (let k = 0; k < rest.length; k++) moved[k].addVectors(rest[k], offsets[k]);
      skirtNormals(moved, rows, cols, tilts);
      for (let k = 0; k < rest.length; k++) tilts[k].sub(hanging[k]);
    },
    dispose() {
      mesh.geometry = source;
      geometry.dispose();
    },
  };
}
