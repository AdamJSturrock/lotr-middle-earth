import { THREE } from '../vendor/crossing-cf7c979f.mjs';
import { roads } from './atlasRoads.mjs';
import { sample } from './atlasTerrain.mjs';

const road = name => roads.find(r => r.name === name).points;
const west = road('Great West Road');
const deeping = road('Deeping Road');
const junction = west.findIndex(([x, z]) => x === deeping[0][0] && z === deeping[0][1]);
if (junction < 0) throw new Error('Deeping Road does not meet the Great West Road');
// Keep shared junctions once. Finish at the foot of the causeway.
const route = [
  ...road('Isengard Road').slice().reverse(),
  ...west.slice(1, junction),
  ...deeping,
];
const distances = [0];
for (let i = 1; i < route.length; i++) {
  const [x, z] = route[i - 1], [u, v] = route[i];
  distances.push(distances[i - 1] + Math.hypot(u - x, v - z));
}
const total = distances[distances.length - 1];

function pointAt(km) {
  if (km <= 0) return route[0];
  if (km >= total) return route[route.length - 1];
  let lo = 0, hi = route.length - 1;
  while (hi - lo > 1) {
    const mid = (lo + hi) >> 1;
    if (distances[mid] <= km) lo = mid;
    else hi = mid;
  }
  const t = (km - distances[lo]) / (distances[hi] - distances[lo]);
  const [x, z] = route[lo], [u, v] = route[hi];
  return [x + (u - x) * t, z + (v - z) * t];
}

/** Atlas kilometres east and south, with a unit heading in the same axes. */
export function deepingJourney(fraction) {
  const km = Math.max(0, Math.min(1, fraction)) * total;
  const [x, z] = pointAt(km);
  // Smooth the camera heading across bends without cutting the corners.
  const [ax, az] = pointAt(km - .6), [bx, bz] = pointAt(km + .6);
  const span = Math.hypot(bx - ax, bz - az);
  return { x, z, dx: (bx - ax) / span, dz: (bz - az) / span, km, total };
}

export function createJourneyLine(scene) {
  const positions = [], surface = {};
  // Keep every bend and sample at most 25 m apart. Surface y follows the
  // water across the ford, while height alone would trace the riverbed.
  for (let i = 1; i < route.length; i++) {
    const [ax, az] = route[i - 1], [bx, bz] = route[i];
    // Resolve the steep bluff on the approach to the keep more closely.
    const spacing = total - distances[i] < 1.5 ? .002 : .025;
    const steps = Math.ceil((distances[i] - distances[i - 1]) / spacing);
    for (let j = i === 1 ? 0 : 1; j <= steps; j++) {
      // Sample at the exact coordinates that the Float32 buffer will store.
      const x = Math.fround(ax + (bx - ax) * j / steps);
      const z = Math.fround(az + (bz - az) * j / steps);
      positions.push(x, sample(x, z, surface).y + .002, z);
    }
  }
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  const line = new THREE.Line(geometry, new THREE.LineBasicMaterial({
    color: 0xffb52e, blending: THREE.AdditiveBlending, transparent: true,
    depthTest: false, depthWrite: false, fog: false, toneMapped: false,
  }));
  line.renderOrder = 3; // Above the river and road strokes.
  line.visible = false;
  scene.add(line);
  return line;
}
