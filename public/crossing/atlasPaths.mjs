// Coordinates and heights are in km, including the 8.6 m carriageway.
import { THREE } from '../vendor/crossing-cf7c979f.mjs';

const { min, max, hypot, ceil, sqrt } = Math;
const { smoothstep } = THREE.MathUtils;
const HALF_WIDTH = .0043;
const MAX_ROWS = 3200;
const PROFILE = [1, .76, -.76, -1];

// Keep each route separate, including where two routes share a junction.
function routes(roads) {
  const paths = [];
  let length = 0;
  for (const { points } of roads) {
    const path = [];
    for (let i = 1; i < points.length; i++) {
      const [x, z] = points[i - 1], [endX, endZ] = points[i];
      const dx = endX - x, dz = endZ - z;
      const size = hypot(dx, dz);
      if (size < 1e-8) continue;
      path.push({ x, z, dx: dx / size, dz: dz / size, size });
      length += size;
    }
    if (path.length) paths.push(path);
  }
  return { paths, length };
}

function survey(paths, length, sample) {
  const positions = [], indices = [], out = {};
  const spacing = max(1.5, length / 12000);
  for (const path of paths) {
    let previous = -1;
    for (const s of path) {
      const count = ceil(s.size / spacing);
      for (let i = previous < 0 ? 0 : 1; i <= count; i++) {
        const d = s.size * i / count;
        const x = s.x + d * s.dx, z = s.z + d * s.dz;
        const index = positions.length / 3;
        positions.push(x, sample(x, z, out).y + .002, z);
        if (previous >= 0) indices.push(previous, index);
        previous = index;
      }
    }
  }
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geometry.setIndex(indices);
  // Like the river ink, this floats over coarse map triangles only while
  // looking down. Fade it away before distant ridges can show through.
  const lines = new THREE.LineSegments(geometry, new THREE.LineBasicMaterial({
    color: 0xe5c58b, transparent: true, depthWrite: false, depthTest: false, fog: false,
  }));
  lines.renderOrder = 2;
  lines.visible = false;
  return lines;
}

// Clip before subdividing. A single long segment can cross the whole view
// with both ends well outside it. Never join across a trip outside the disc.
function clip(paths, x, z, radius) {
  const runs = [];
  let length = 0, corners = 0;
  for (const path of paths) {
    let run;
    for (const s of path) {
      const px = x - s.x, pz = z - s.z;
      const along = px * s.dx + pz * s.dz;
      const across = px * s.dz - pz * s.dx;
      if (Math.abs(across) >= radius || along < -radius || along > s.size + radius) {
        run = null;
        continue;
      }
      const reach = sqrt(radius * radius - across * across);
      const a = max(0, along - reach), b = min(s.size, along + reach);
      if (b <= a) { run = null; continue; }
      if (!run || a > 0) {
        run = [[s.x + a * s.dx, s.z + a * s.dz]];
        runs.push(run);
        corners++;
      }
      run.push([s.x + b * s.dx, s.z + b * s.dz]);
      length += b - a;
      corners++;
      if (b < s.size) run = null;
    }
  }
  return { runs, length, corners };
}

function ribbon(paths, sample, x, z, scale) {
  const { runs, length, corners } = clip(paths, x, z, scale * 2.25);
  if (!runs.length) return null;
  const step = max(min(.032, scale * .006), length / max(1, MAX_ROWS - corners));
  const lift = min(.00055, .00009 + scale * .000055);
  const positions = [], colors = [], indices = [], out = {};
  for (const run of runs) {
    const rows = [];
    for (let i = 1; i < run.length; i++) {
      const [ax, az] = run[i - 1], [bx, bz] = run[i];
      const count = ceil(hypot(bx - ax, bz - az) / step);
      for (let j = i === 1 ? 0 : 1; j <= count; j++) {
        if (positions.length / 12 + rows.length >= MAX_ROWS) break;
        const px = ax + (bx - ax) * j / count, pz = az + (bz - az) * j / count;
        sample(px, pz, out);
        rows.push({ x: px, z: pz, y: out.y, water: out.isWater });
      }
    }
    // Keep each stone deck level across all its bends. The dry rows at
    // either end form the approaches, even on a sloping riverbank.
    for (let i = 0; i < rows.length;) {
      if (!rows[i].water) { i++; continue; }
      const start = i;
      let stage = rows[i].y;
      while (i < rows.length && rows[i].water) stage = max(stage, rows[i++].y);
      for (let j = start; j < i; j++) rows[j].y = stage + .00085;
    }
    for (let i = 0; i < rows.length; i++) {
      const p = rows[i], a = rows[i - 1] ?? p, b = rows[i + 1] ?? p;
      const dx = b.x - a.x, dz = b.z - a.z;
      const w = HALF_WIDTH / (hypot(dx, dz) || 1);
      const nx = -dz * w, nz = dx * w;
      // At map transition distances the whole width is about one pixel.
      // Only resolve cross-slope when the two verges can be distinguished.
      let left = p.water ? p.y : p.y + lift, right = left;
      if (!p.water && scale < 8) {
        left = sample(p.x + nx, p.z + nz, out).y + lift;
        right = sample(p.x - nx, p.z - nz, out).y + lift;
      }
      const base = positions.length / 3;
      // Darker verges soften the dirt into the meadow. Over water these
      // same two strips turn down into the stone sides of the causeway.
      const tone = 1 + .045 * Math.sin(p.x * 251 + p.z * 137);
      for (const k of PROFILE) {
        const edge = Math.abs(k) === 1;
        const t = p.water ? Math.sign(k) : k;
        const y = (left + right + (left - right) * t) * .5;
        positions.push(p.x + nx * t, y - (edge && p.water ? .0012 : 0), p.z + nz * t);
        const shade = tone * (edge ? .59 : 1);
        if (p.water) colors.push(.32 * shade, .285 * shade, .225 * shade);
        else colors.push(.39 * shade, .263 * shade, .136 * shade);
      }
      if (i) for (let j = base; j < base + 3; j++) {
        indices.push(j - 4, j, j - 3, j - 3, j, j + 1);
      }
    }
  }
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geometry.setAttribute('color', new THREE.Float32BufferAttribute(colors, 3));
  geometry.setIndex(indices);
  geometry.computeVertexNormals();
  return geometry;
}

export function createPaths(scene, roads, sample) {
  const { paths, length } = routes(roads);
  const ink = survey(paths, length, sample);
  const ground = new THREE.Mesh(new THREE.BufferGeometry(), new THREE.MeshStandardMaterial({
    vertexColors: true, roughness: 1, polygonOffset: true, polygonOffsetFactor: -1, polygonOffsetUnits: -1,
  }));
  ground.visible = false;
  ground.receiveShadow = true;
  scene.add(ink, ground);
  let cache, disposed = false;
  return {
    update(x, z, range, tilt = 0) {
      if (disposed) return;
      ink.material.opacity = .56 * smoothstep(range, 7, 13) * (1 - smoothstep(tilt, .58, 1.04));
      ink.visible = paths.length > 0 && ink.material.opacity > 0;
      ground.visible = false;
      if (range >= 12 || !paths.length) return;
      // Reuse the padded disc through small pans, zooms and changes of tilt.
      // Overlap adjacent zoom bands to avoid rebuilding on threshold jitter.
      const scale = min(12, max(.25, 2 ** ceil(Math.log2(range))));
      if (!cache || range > cache.scale * 1.1 || (scale < cache.scale && range < cache.scale * .46)
          || hypot(x - cache.x, z - cache.z) > cache.scale * .35) {
        const geometry = ribbon(paths, sample, x, z, scale);
        ground.geometry.dispose();
        ground.geometry = geometry ?? new THREE.BufferGeometry();
        cache = { x, z, scale, visible: !!geometry };
      }
      ground.visible = cache.visible;
    },
    dispose() {
      if (disposed) return;
      disposed = true;
      scene.remove(ink, ground);
      ink.geometry.dispose();
      ink.material.dispose();
      ground.geometry.dispose();
      ground.material.dispose();
    },
  };
}
