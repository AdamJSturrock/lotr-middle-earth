import { THREE } from '../vendor/crossing-cf7c979f.mjs';
import { sample } from './atlasTerrain.mjs';
import { journeyPath, sampleJourney } from './atlasItineraries.mjs';
export { journeys, journeyPath, sampleJourney } from './atlasItineraries.mjs';

// The march in the full-scale world uses this same track.
export function deepingJourney(fraction) {
  return sampleJourney('deeping-road', fraction);
}

export function createJourneyLine(scene, id = 'deeping-road') {
  const route = journeyPath(id);
  const local = id === 'deeping-road';
  const positions = [], surface = {};
  // Keep every bend. Continental journeys use a higher orbit, so drape
  // those lines less densely than the close view along the Deeping Road.
  let remaining = sampleJourney(id, 1).total;
  for (let i = 1; i < route.length; i++) {
    const [ax, az] = route[i - 1], [bx, bz] = route[i];
    const length = Math.hypot(bx - ax, bz - az);
    remaining -= length;
    // Resolve the steep bluff on the approach to the keep more closely.
    const spacing = !local ? .3 : remaining < 1.5 ? .002 : .025;
    const steps = Math.ceil(length / spacing);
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
