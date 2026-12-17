import { THREE } from '../vendor/crossing-cf7c979f.mjs';

// Head-local millimetres. In the reaction close-up the wet glint pools
// below the left iris (screen right), then drifts towards the nose.
// Z is a fallback for a missing triangle on a replacement head.
const CHEEK = [
  [30, 39, 108.6], [30, 36, 109], [30.1, 33, 108.5], [30, 30, 108.2],
  [29.7, 27, 108.5], [29.5, 24, 110], [29.2, 20, 111.6], [29, 16, 113],
  [28.2, 12, 114.3], [27.4, 8, 115.6], [27, 4, 117], [26.3, 0, 118],
  [25.4, -5, 119], [24, -10, 119], [23.8, -15, 119],
];

// Fit once in bind space. A mirrored or hard-coded depth track can
// float several mm off the cheek or disappear through the lower lid.
export function fitTearPath(face, head) {
  const points = CHEEK.map(([x, y, z]) => new THREE.Vector3(x, y, z).multiplyScalar(0.001));
  const joint = face?.skeleton?.bones.indexOf(head) ?? -1;
  const positions = face?.geometry?.attributes.position;
  if (joint >= 0 && positions) {
    const bind = face.skeleton.boneInverses[joint].clone().multiply(face.bindMatrix);
    const index = face.geometry.index;
    const vertex = (out, i) => out.fromBufferAttribute(positions, index ? index.getX(i) : i).applyMatrix4(bind);
    const a = new THREE.Vector3(), b = a.clone(), c = a.clone(), hit = a.clone();
    const ray = new THREE.Ray(a.clone(), new THREE.Vector3(0, 0, -1));
    const depths = new Float32Array(points.length);
    for (let i = 0; i < (index?.count ?? positions.count); i += 3) {
      vertex(a, i);
      vertex(b, i + 1);
      vertex(c, i + 2);
      if (Math.max(a.x, b.x, c.x) < 0.023 || Math.min(a.x, b.x, c.x) > 0.031) continue;
      const minY = Math.min(a.y, b.y, c.y), maxY = Math.max(a.y, b.y, c.y);
      for (let k = 0; k < points.length; k++) {
        const p = points[k];
        if (p.y < minY || p.y > maxY) continue;
        ray.origin.set(p.x, p.y, 0.18);
        if (ray.intersectTriangle(a, b, c, false, hit) && hit.z > depths[k]) depths[k] = hit.z;
      }
    }
    points.forEach((p, k) => {
      if (Math.abs(depths[k] - p.z) < 0.015) {
        // The lower eyelid tightens as the reaction develops. Give the
        // upper cheek clearance for that expression on the fitted mesh.
        const lift = face.userData?.musterLipRig ? Math.exp(-(((p.y - 0.025) / 0.009) ** 2)) * 0.001 : 0;
        p.z = depths[k] + 0.00028 + lift;
      }
    });
  }
  return new THREE.CatmullRomCurve3(points);
}

// The lid holds the bead for a beat. It picks up speed past the cheekbone,
// reaching mouth height before the cut. Sampling never depends on playback order.
export function tearTravel(t) {
  const { smoothstep } = THREE.MathUtils;
  return 0.10 * smoothstep(t, 56.68, 57.39) + 0.9 * smoothstep(t, 57.35, 58.18);
}
