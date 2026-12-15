import { FOLLOWER, normalizeArkitKey } from './musterLipRig.mjs';

function isEmpty(target, count) {
  if (target?.count !== count || target.itemSize !== 3) return false;
  for (let i = 0; i < count; i++) {
    if (target.getX(i) !== 0 || target.getY(i) !== 0 || target.getZ(i) !== 0) return false;
  }
  return true;
}

// Bind-space measurements in millimetres. The nose tip is the most forward
// point on this skin. Each alar wing is ~14 mm lateral, 4 down and 20 back.
// The authored cheek and lip targets use +X for the character's left.
function liftWing(geometry, slot, side, tip) {
  const { position, normal } = geometry.attributes;
  const delta = geometry.morphAttributes.position[slot];
  const normalDelta = geometry.morphAttributes.normal?.[slot];
  const dx = side, dy = 3.2, dz = 1.1;
  // Stop above the nearly collinear triangles at the top of the lip patch
  // (Y <= 1499.2 mm). Even a small bend there can invert a triangle.
  const rx = 14, ry = 14, rz = 25;
  for (let i = 0; i < position.count; i++) {
    const x = (position.getX(i) * 1000 - tip.x - side * 14) / rx;
    const y = (position.getY(i) * 1000 - tip.y + 4) / ry;
    const z = (position.getZ(i) * 1000 - tip.z + 20) / rz;
    const q = 1 - x * x - y * y - z * z;
    if (q <= 0) continue;

    // Squaring gives zero slope at the boundary. The two supports meet
    // only at the midline, and coincident UV splits move together.
    const weight = q * q / 1000;
    delta.setXYZ(i, dx * weight, dy * weight, dz * weight);
    if (!normal || !normalDelta) continue;

    // Transform the authored normal by the cofactor of I + d ⊗ grad(q²).
    // This preserves split normals without rebuilding the neutral mesh.
    const gx = -4 * q * x / rx, gy = -4 * q * y / ry, gz = -4 * q * z / rz;
    const nx = normal.getX(i), ny = normal.getY(i), nz = normal.getZ(i);
    const det = 1 + dx * gx + dy * gy + dz * gz;
    const dot = dx * nx + dy * ny + dz * nz;
    const a = det * nx - dot * gx, b = det * ny - dot * gy, c = det * nz - dot * gz;
    const length = Math.hypot(a, b, c);
    if (length > 0) normalDelta.setXYZ(i, a / length - nx, b / length - ny, c / length - nz);
  }
}

/** Repair only empty relative targets on the supplied secondary head, before refinement. */
export function calibrateHead(root, isSaruman) {
  if (isSaruman) return false;
  const head = root.getObjectByName(FOLLOWER.name);
  const source = head?.geometry;
  const position = source?.attributes.position;
  if (!head?.isSkinnedMesh || !source?.morphTargetsRelative || position?.count !== FOLLOWER.count) return false;

  const repairs = [];
  for (const [name, slot] of Object.entries(head.morphTargetDictionary ?? {})) {
    const key = normalizeArkitKey(name);
    if (key !== 'nosesneerleft' && key !== 'nosesneerright') continue;
    if (isEmpty(source.morphAttributes.position?.[slot], position.count)) {
      repairs.push([slot, key === 'nosesneerleft' ? 1 : -1]);
    }
  }
  if (!repairs.length) return false;

  let front = 0;
  for (let i = 1; i < position.count; i++) {
    if (position.getZ(i) > position.getZ(front)) front = i;
  }
  const tip = {
    x: position.getX(front) * 1000,
    y: position.getY(front) * 1000,
    z: position.getZ(front) * 1000,
  };
  if (!(Math.hypot(tip.x - 1.23, tip.y - 1517.63, tip.z - 146.99) < 2)) return false;

  const geometry = source.clone();
  geometry.userData = { ...source.userData };
  for (const [slot, side] of repairs) liftWing(geometry, slot, side, tip);
  head.geometry = geometry;
  return true;
}
