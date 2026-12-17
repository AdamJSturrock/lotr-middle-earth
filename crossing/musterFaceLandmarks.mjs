import { THREE } from '../vendor/crossing-cf7c979f.mjs';
import { LEAD, FOLLOWER, normalizeArkitKey, verifyLipSeam } from './musterLipRig.mjs';

// Bind once, in the same metre-scale actor space enforced by the head
// importer. Follow the frontmost triangle at each anchor with barycentric
// weights. The stock skin is too coarse for nearest-vertex lid tracking.
function surfaceContours(face, rig, lead) {
  const { index, attributes: { position: p } } = face.geometry;
  const anchors = [];
  const add = (name, x, y) => anchors.push({ name, x, y, z: 0.065 });
  const [left, right] = rig.corners.map(i => p.getX(i));
  const half = (right - left) / 2;
  for (let j = -4; j <= 4; j++) {
    const u = j / 5;
    const x = left + (1 + u) * half;
    const y = p.getY(rig.upper[Math.round((1 + u) * (rig.upper.length - 1) / 2)]);
    const arch = half * (1 - u * u);
    add('upperOuter' + (j + 5), x, y + arch * (j ? 0.32 : 0.26));
    add('lowerOuter' + (j + 5), x, y - arch * 0.38);
  }

  const slots = new Map(Object.entries(face.morphTargetDictionary ?? {})
    .map(([name, slot]) => [normalizeArkitKey(name), slot]));
  const custom = !!face.userData.musterLipRig;
  for (const side of [-1, 1]) {
    const suffix = side > 0 ? 'Left' : 'Right';
    const blink = face.geometry.morphAttributes.position?.[slots.get('eyeblink' + suffix.toLowerCase())];
    if (!blink) continue;
    // Match the painted socket for stock heads. On a replacement, find
    // the upper lid from peak downward blink motion in the eye region.
    let cx = lead ? (side > 0 ? 0.02955 : -0.03075) : (side > 0 ? 0.0306 : -0.02915);
    let cy = lead ? 1.76525 : 1.54435;
    if (custom) {
      let best = -1;
      for (let i = 0; i < p.count; i++) {
        if (Math.abs(p.getX(i) - cx) < 0.008 && Math.abs(p.getY(i) - cy) < 0.014 &&
            p.getZ(i) > 0.065 && blink.getY(i) < 0 && (best < 0 || blink.getY(i) < blink.getY(best))) best = i;
      }
      if (best < 0) continue;
      cx = p.getX(best);
      cy = p.getY(best) + 0.5 * blink.getY(best);
    }
    for (let j = -3; j <= 3; j++) {
      const u = j / 3;
      const x = cx + u * (lead ? 0.0106 : 0.0114);
      const arch = 1 - u * u;
      const y = cy - (lead ? 0.00115 : 0.00145) * u * u;
      add('lidUpper' + suffix + (j + 4), x, y + (lead ? 0.0026 : 0.00314) * arch);
      if (arch) add('lidLower' + suffix + (j + 4), x, y - 0.00335 * arch);
      add('brow' + suffix + (j + 4), cx + side * u * 0.019, cy + 0.016 + 0.005 * arch);
    }
  }

  for (let i = 0; i < (index?.count ?? p.count); i += 3) {
    const a = index?.getX(i) ?? i, b = index?.getX(i + 1) ?? i + 1, c = index?.getX(i + 2) ?? i + 2;
    if (Math.max(p.getZ(a), p.getZ(b), p.getZ(c)) < 0.065) continue;
    const x = p.getX(a), y = p.getY(a);
    const dx = p.getX(b) - x, dy = p.getY(b) - y;
    const ex = p.getX(c) - x, ey = p.getY(c) - y;
    const det = dx * ey - dy * ex;
    if (Math.abs(det) < 1e-12) continue;
    for (const point of anchors) {
      const px = point.x - x, py = point.y - y;
      const u = (px * ey - py * ex) / det;
      if (u < 0 || u > 1) continue;
      const v = (dx * py - dy * px) / det;
      if (v < 0 || u + v > 1) continue;
      const z = (1 - u - v) * p.getZ(a) + u * p.getZ(b) + v * p.getZ(c);
      if (z <= point.z) continue;
      point.z = z;
      point.binding = [point.name, a, b, c, u, v];
    }
  }
  return anchors.filter(point => point.binding).map(point => point.binding);
}

/**
 * Sample after posing the actor. The original inner lip loop comes first,
 * followed by the outer lips, eyelids and brows when the skin covers them.
 * Coordinates span the full viewport from top left, including letterboxing.
 * visible only tests the camera frustum. Occlusion by hair, props or the
 * face itself is unknown, so these points can also trace a hidden mouth.
 */
export function createFaceLandmarks(root, isSaruman) {
  const stock = isSaruman ? LEAD : FOLLOWER;
  const face = root.getObjectByName(stock.name);
  const rig = face?.userData.musterLipRig ?? stock;
  const p = new THREE.Vector3();
  const q = new THREE.Vector3();
  // Avoid drawing unrelated vertices if a replacement head changes topology.
  if (!face?.isSkinnedMesh || face.geometry.attributes.position.count !== rig.count) return () => [];
  const position = face.geometry.attributes.position;
  const jawSlot = Object.entries(face.morphTargetDictionary ?? {})
    .find(([name]) => normalizeArkitKey(name) === 'jawopen')?.[1];
  const jaw = face.geometry.morphAttributes.position?.[jawSlot];
  if (!jaw || !verifyLipSeam(rig, (i, c) => position.getComponent(i, c),
    i => jaw.getY(i) - (face.geometry.morphTargetsRelative ? 0 : position.getY(i)))) return () => [];

  const contour = [
    ['cornerLeft', rig.corners[0]],
    ...rig.upper.map((index, i) => [`upper${i + 1}`, index]),
    ['cornerRight', rig.corners[1]],
    ...rig.lower.map((index, i) => [`lower${i + 1}`, index]).reverse(),
  ];
  let points;

  return camera => {
    // No anchor lookup during normal playback. The first inspection runs
    // after optional refinement, which preserves all source seam indices.
    points ??= contour.concat(surfaceContours(face, rig, isSaruman));
    // HUD sampling can happen before the renderer updates bone matrices.
    root.parent?.updateWorldMatrix(true, false);
    root.updateMatrixWorld(true);
    camera.updateWorldMatrix(true, false);
    const nearZ = camera.coordinateSystem === THREE.WebGPUCoordinateSystem ? 0 : -1;

    return points.map(([name, index, b, c, u, v]) => {
      // SkinnedMesh.getVertexPosition applies morphs, then bone transforms.
      face.getVertexPosition(index, p);
      if (b !== undefined) {
        p.multiplyScalar(1 - u - v);
        p.addScaledVector(face.getVertexPosition(b, q), u);
        p.addScaledVector(face.getVertexPosition(c, q), v);
      }
      p.applyMatrix4(face.matrixWorld).project(camera);
      if (!Number.isFinite(p.x) || !Number.isFinite(p.y)) return { name, x: 0, y: 0, visible: false };
      const visible = p.z >= nearZ && p.z <= 1 && Math.abs(p.x) <= 1 && Math.abs(p.y) <= 1;
      return {
        name,
        x: THREE.MathUtils.clamp(0.5 + p.x * 0.5, 0, 1),
        y: THREE.MathUtils.clamp(0.5 - p.y * 0.5, 0, 1),
        visible,
      };
    });
  };
}
