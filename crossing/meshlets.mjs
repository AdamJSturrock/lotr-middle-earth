// The GPU army's meshlets, worked out on the CPU at load. Each level of each
// part of a unit is split into meshlets of `meshletSize` triangles, and each
// meshlet gets a bounding sphere for every baked frame of the unit's clips,
// so the sort can cull one meshlet of one soldier as he moves. Plain arrays
// in and out: the tests run it in node.

/** Triangles a meshlet holds. Every meshlet is drawn with this many, the
 *  last of a level padded with empty ones. */
export const meshletSize = 64;

/**
 * Splits a triangle list into meshlets. Each grows from triangle to
 * neighbouring triangle, taking the one nearest its middle (then the one that
 * adds fewest new corners), so it stays compact and its sphere small. When a
 * meshlet has no unused neighbour left it carries on from the nearest unused
 * triangle, so every meshlet but the last is full.
 *
 * @param corners the triangles, three vertex numbers each
 * @param points the vertices' positions, xyz
 * @returns `corners`, meshletSize triangles a meshlet (the last padded with
 *  empty triangles on its first corner), `count` meshlets and `triangles`,
 *  the real triangles in each
 */
export function clusterise(corners, points) {
  const n = corners.length / 3;
  const middle = new Float32Array(n * 3);
  let vertices = 0;
  for (let t = 0; t < n; t++) {
    for (let j = 0; j < 3; j++) {
      const v = corners[t * 3 + j];
      vertices = Math.max(vertices, v + 1);
      for (let a = 0; a < 3; a++) middle[t * 3 + a] += points[v * 3 + a] / 3;
    }
  }
  // The triangles round each vertex.
  const start = new Uint32Array(vertices + 1);
  for (const v of corners) start[v + 1]++;
  for (let v = 0; v < vertices; v++) start[v + 1] += start[v];
  const around = new Uint32Array(corners.length), filled = start.slice(0, vertices);
  for (let t = 0; t < n; t++) for (let j = 0; j < 3; j++) around[filled[corners[t * 3 + j]]++] = t;

  const used = new Uint8Array(n);
  const members = [];
  let left = n;
  const centre = [0, 0, 0];
  const nearest = (x, y, z, among) => {
    let best = -1, bestScore = Infinity;
    for (const t of among) {
      if (used[t]) continue;
      const dx = middle[t * 3] - x, dy = middle[t * 3 + 1] - y, dz = middle[t * 3 + 2] - z;
      const d = dx * dx + dy * dy + dz * dz;
      if (d < bestScore) { best = t; bestScore = d; }
    }
    return best;
  };
  const allTriangles = { *[Symbol.iterator]() { for (let t = 0; t < n; t++) yield t; } };
  while (left > 0) {
    const meshlet = [], inside = new Set(), next = new Set(), sum = [0, 0, 0];
    const add = (t) => {
      used[t] = 1;
      left--;
      meshlet.push(t);
      for (let a = 0; a < 3; a++) sum[a] += middle[t * 3 + a];
      for (let j = 0; j < 3; j++) {
        const v = corners[t * 3 + j];
        inside.add(v);
        for (let k = start[v]; k < start[v + 1]; k++) if (!used[around[k]]) next.add(around[k]);
      }
      next.delete(t);
    };
    add(meshlet.length === 0 && members.length === 0 ? 0 : nearest(...centre, allTriangles));
    while (meshlet.length < meshletSize && left > 0) {
      const at = sum.map(s => s / meshlet.length);
      let best = -1, bestScore = Infinity;
      for (const t of next) {
        if (used[t]) { next.delete(t); continue; }
        let fresh = 0;
        for (let j = 0; j < 3; j++) if (!inside.has(corners[t * 3 + j])) fresh++;
        const dx = middle[t * 3] - at[0], dy = middle[t * 3 + 1] - at[1], dz = middle[t * 3 + 2] - at[2];
        const score = (dx * dx + dy * dy + dz * dz) * (1 + 0.5 * fresh);
        if (score < bestScore) { best = t; bestScore = score; }
      }
      add(best >= 0 ? best : nearest(...at, allTriangles));
    }
    for (let a = 0; a < 3; a++) centre[a] = sum[a] / meshlet.length;
    // In the order the source had them: the same triangles, wound the same way.
    members.push(meshlet.sort((a, b) => a - b));
  }

  const out = new Uint32Array(members.length * meshletSize * 3);
  members.forEach((meshlet, m) => {
    const base = m * meshletSize * 3;
    meshlet.forEach((t, i) => out.set(corners.subarray(t * 3, t * 3 + 3), base + i * 3));
    out.fill(corners[meshlet[0] * 3], base + meshlet.length * 3, base + meshletSize * 3);
  });
  return { corners: out, count: members.length, triangles: members.map(meshlet => meshlet.length) };
}

/**
 * Skins a part's vertices at one baked frame, as the army's shader does: four
 * bones a vertex, each a 3x4 row matrix in `rows` (army.mjs bakeBones).
 *
 * @param rows the unit's bone rows, xyzw
 * @param base the row matrix of bone 0 of this part at this frame
 * @param vertex position xyz, bones and weights four each
 * @param out skinned positions, xyz
 */
export function skinFrame(rows, base, { position, bones, weights }, out) {
  const count = position.length / 3;
  for (let v = 0; v < count; v++) {
    const x = position[v * 3], y = position[v * 3 + 1], z = position[v * 3 + 2];
    let ox = 0, oy = 0, oz = 0;
    for (let c = 0; c < 4; c++) {
      const w = weights[v * 4 + c];
      if (!w) continue;
      const r = (base + bones[v * 4 + c]) * 12;
      ox += w * (rows[r] * x + rows[r + 1] * y + rows[r + 2] * z + rows[r + 3]);
      oy += w * (rows[r + 4] * x + rows[r + 5] * y + rows[r + 6] * z + rows[r + 7]);
      oz += w * (rows[r + 8] * x + rows[r + 9] * y + rows[r + 10] * z + rows[r + 11]);
    }
    out[v * 3] = ox; out[v * 3 + 1] = oy; out[v * 3 + 2] = oz;
  }
  return out;
}

/** The sphere round one meshlet's real triangles: the middle of their box
 *  and the farthest corner from it, a hair larger. */
export function sphereOf(corners, first, triangles, points, out, at) {
  let x0 = Infinity, y0 = Infinity, z0 = Infinity, x1 = -Infinity, y1 = -Infinity, z1 = -Infinity;
  for (let i = first; i < first + triangles * 3; i++) {
    const v = corners[i] * 3, x = points[v], y = points[v + 1], z = points[v + 2];
    if (x < x0) x0 = x; if (x > x1) x1 = x;
    if (y < y0) y0 = y; if (y > y1) y1 = y;
    if (z < z0) z0 = z; if (z > z1) z1 = z;
  }
  const cx = (x0 + x1) / 2, cy = (y0 + y1) / 2, cz = (z0 + z1) / 2;
  let r = 0;
  for (let i = first; i < first + triangles * 3; i++) {
    const v = corners[i] * 3;
    r = Math.max(r, Math.hypot(points[v] - cx, points[v + 1] - cy, points[v + 2] - cz));
  }
  out[at] = cx; out[at + 1] = cy; out[at + 2] = cz; out[at + 3] = r * 1.001 + 1e-4;
}
