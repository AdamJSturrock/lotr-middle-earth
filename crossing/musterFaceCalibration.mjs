import { FOLLOWER, isCastRig, normalizeArkitKey } from './musterLipRig.mjs';

function ease(x) {
  const t = Math.max(0, Math.min(1, x));
  return t * t * (3 - 2 * t);
}

// Repeat measurements in the two reaction shots after removing eye-line
// roll and scaling to the 63.4 mm eye span. The jaw is about 65–68 mm
// from the midline at mouth height. The original bind is 57–58 mm.
// Move the side planes out, soften the taper and bring the corners in.
// Leave the eyelids, oral cavity depth, ears and neck attachment alone.
function lateral(x, down, z) {
  const side = ease((Math.abs(x) - 26) / 26);
  const jaw = ease((down - 7) / 45) * (1 - ease((down - 84) / 45));
  const lip = (1 - ease((Math.abs(down - 64) - 4) / 22)) * ease((z - 91) / 23);
  return x * (0.125 * jaw * side * ease((z - 3) / 51) - 0.14 * lip * (1 - side));
}

// This neutral correction belongs only to the published follower topology.
// The importer owns this geometry, so the adjustment cannot affect the
// cached actor or another mount. Preserve UV splits and relative expressions.
export function fitReactionProfile(face) {
  return widenJaw(face) && finishProfile(face.geometry);
}

function widenJaw(face) {
  const seam = face?.userData.musterLipRig;
  if (!isCastRig(seam, false)) return false;
  const geometry = face.geometry;
  const { position, normal } = geometry.attributes;
  if (position.count !== seam.count || geometry.userData.reactionFitted) return false;
  geometry.userData.reactionFitted = true;
  for (let i = 0; i < position.count; ++i) {
    const x = 1000 * position.getX(i), y = 1545 - 1000 * position.getY(i), z = 1000 * position.getZ(i);
    if (y <= 7 || y >= 129 || z <= 3) continue;
    const dx = lateral(x, y, z);
    const chin = ease((y - 72) / 28) * (1 - ease((y - 104) / 25));
    const dy = 4 * chin * ease((z - 50) / 55);
    position.setXYZ(i, (x + dx) / 1000, (1545 - y - dy) / 1000, z / 1000);
    // Inverse transpose of the bind-space warp, sampled over 0.1 mm.
    const nx = normal.getX(i) / (1 + 10 * (lateral(x + 0.1, y, z) - dx));
    const y1 = y + 0.1;
    const dy1 = 4 * ease((y1 - 72) / 28) * (1 - ease((y1 - 104) / 25)) * ease((z - 50) / 55);
    const ny = (normal.getY(i) + nx * 10 * (lateral(x, y1, z) - dx)) / (1 + 10 * (dy1 - dy));
    const nz = normal.getZ(i) - nx * 10 * (lateral(x, y, z + 0.1) - dx)
      + ny * 10 * (4 * chin * ease((z - 49.9) / 55) - dy);
    const length = Math.hypot(nx, ny, nz) || 1;
    normal.setXYZ(i, nx / length, ny / length, nz / length);
  }
  return true;
}

function finishProfile(geometry) {
  geometry.attributes.position.needsUpdate = true;
  geometry.attributes.normal.needsUpdate = true;
  geometry.computeBoundingBox();
  geometry.computeBoundingSphere();
  return true;
}

// Paired, compact cheek and temple adjustments in bind-space millimetres.
// Each handle is [centre x, distance below eyes, z, radii x/y/z, travel x/y/z].
// The lead needs more breadth above the cheekbones. On the listener the
// jaw already has its lateral fit, so push the hollow forward instead.
// Keep the eyelid and mouth loops, ear attachments and neck boundary fixed.
const LEAD_PLANES = [
  [69, 2, 47, 26, 62, 65, 5.8, 0, 0.5],
  [52, 47, 75, 29, 40, 52, 2.5, 0, 5.5],
  [37, 25, 87, 23, 19, 37, 0.3, 0, 1.6],
];
const FOLLOWER_PLANES = [
  [69, 0, 68, 24, 52, 56, 3, 0, 0.5],
  [46, 52, 102, 29, 44, 54, 0.5, 0, 5.2],
  [35, 23, 106, 25, 17, 38, 0, 0, 1.8],
  [0, 103, 111, 42, 23, 48, 0, -3.4, 0.9],
];

// Apply only to the importer's owned mesh, before sampling the tear,
// hair roots and landmarks. Keep relative expression offsets in metres.
export function fitCastProfile(face, lead) {
  const rig = face?.userData?.musterLipRig;
  const geometry = face?.geometry;
  if (!isCastRig(rig, lead) || !geometry?.morphTargetsRelative || geometry.userData.castFitted) return false;
  const { position, normal } = geometry.attributes;
  if (position?.count !== rig.count || normal?.count !== rig.count) return false;
  if (!lead) widenJaw(face);
  const eyeY = lead ? 1762.51 : 1545.55;
  const planes = lead ? LEAD_PLANES : FOLLOWER_PLANES;
  for (let i = 0; i < position.count; i++) {
    let x = position.getX(i) * 1000, y = position.getY(i) * 1000, z = position.getZ(i) * 1000;
    if (y < eyeY - 126 || y > eyeY + 60 || z < -18) continue;
    const side = x < 0 ? -1 : 1;
    let nx = normal.getX(i), ny = normal.getY(i), nz = normal.getZ(i);
    let moved = false;
    for (const [cx, down, cz, rx, ry, rz, out, dy, dz] of planes) {
      const u = (x - side * cx) / rx, v = (y - eyeY + down) / ry, w = (z - cz) / rz;
      const q = 1 - u * u - v * v - w * w;
      if (q <= 0) continue;
      moved = true;
      const dx = side * out;
      x += dx * q * q;
      y += dy * q * q;
      z += dz * q * q;
      // Inverse-transpose up to scale for this rank-one deformation.
      // Carry the authored shading across split vertices and UV seams.
      const gx = -4 * q * u / rx, gy = -4 * q * v / ry, gz = -4 * q * w / rz;
      const det = 1 + dx * gx + dy * gy + dz * gz;
      const dot = dx * nx + dy * ny + dz * nz;
      nx = nx * det - gx * dot;
      ny = ny * det - gy * dot;
      nz = nz * det - gz * dot;
    }
    if (!moved) continue;
    position.setXYZ(i, x / 1000, y / 1000, z / 1000);
    const length = Math.hypot(nx, ny, nz) || 1;
    normal.setXYZ(i, nx / length, ny / length, nz / length);
  }
  geometry.userData.castFitted = true;
  return finishProfile(geometry);
}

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
