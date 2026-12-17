import { THREE } from '../vendor/crossing-cf7c979f.mjs';
import { LEAD, FOLLOWER } from './musterLipRig.mjs';

// Split each indexed edge once. Position keys only identify cuts, never weld
// vertices: the closed lips share coordinates but have different jaw deltas.
function subdivide(source) {
  const { position, normal } = source.attributes;
  const count = position.count;
  const points = new Map(), edges = new Map(), spans = new Map();
  const ids = new Uint32Array(count);
  for (let i = 0; i < count; i++) {
    const key = [position.getX(i), position.getY(i), position.getZ(i)].join();
    if (!points.has(key)) points.set(key, i);
    ids[i] = points.get(key);
  }
  const pair = (a, b) => Math.min(a, b) * count + Math.max(a, b);
  function midpoint(a, b, height) {
    const key = pair(a, b);
    let edge = edges.get(key);
    if (!edge) {
      edge = { a, b, i: count + edges.size, faces: 0, height };
      edges.set(key, edge);
      const span = pair(ids[a], ids[b]);
      const other = spans.get(span);
      if (other) other.cut = edge.cut = true;
      else spans.set(span, edge);
    }
    edge.faces++;
    edge.height = Math.min(edge.height, height);
    return edge.i;
  }

  const index = source.index;
  const triangles = [];
  const p = new THREE.Vector3(), d = new THREE.Vector3(), offset = new THREE.Vector3();
  const ab0 = new THREE.Vector3(), ac0 = new THREE.Vector3(), cross = new THREE.Vector3();
  function altitude(ab, ac) {
    const longest = Math.max(ab.lengthSq(), ac.lengthSq(), ab.distanceToSquared(ac));
    return longest ? cross.crossVectors(ab, ac).length() / Math.sqrt(longest) : 0;
  }
  for (let i = 0; i < index.count; i += 3) {
    const a = index.getX(i), b = index.getX(i + 1), c = index.getX(i + 2);
    p.fromBufferAttribute(position, a);
    ab0.fromBufferAttribute(position, b).sub(p);
    ac0.fromBufferAttribute(position, c).sub(p);
    // A lip or lid triangle can become much thinner under an expression.
    let height = altitude(ab0, ac0);
    for (const delta of source.morphAttributes.position) {
      p.fromBufferAttribute(delta, a);
      d.fromBufferAttribute(delta, b).sub(p).add(ab0);
      offset.fromBufferAttribute(delta, c).sub(p).add(ac0);
      height = Math.min(height, altitude(d, offset));
    }
    const ab = midpoint(a, b, height), bc = midpoint(b, c, height), ca = midpoint(c, a, height);
    triangles.push(a, ab, ca, ab, b, bc, ca, bc, c, ab, bc, ca);
  }

  const result = new THREE.BufferGeometry();
  result.name = source.name;
  result.userData = { ...source.userData, originalVertexCount: count };
  result.setIndex(triangles);
  for (const group of source.groups) result.addGroup(group.start * 4, group.count * 4, group.materialIndex);
  result.setDrawRange(source.drawRange.start * 4, source.drawRange.count * 4);
  const list = [...edges.values()];
  function extend(attr) {
    const size = attr.itemSize;
    const out = new THREE.BufferAttribute(new attr.array.constructor((count + list.length) * size), size, attr.normalized);
    out.name = attr.name;
    for (let i = 0; i < count; i++) {
      for (let k = 0; k < size; k++) out.setComponent(i, k, attr.getComponent(i, k));
    }
    for (const { a, b, i } of list) {
      for (let k = 0; k < size; k++) out.setComponent(i, k, (attr.getComponent(a, k) + attr.getComponent(b, k)) * 0.5);
    }
    return out;
  }
  for (const [name, attr] of Object.entries(source.attributes)) result.setAttribute(name, extend(attr));
  result.morphTargetsRelative = true;
  for (const [name, targets] of Object.entries(source.morphAttributes)) {
    result.morphAttributes[name] = targets.map(extend);
  }

  // Cubic PN edge evaluated at t = 1/2. Keep cuts and open boundaries
  // linear in every pose. Bound the bulge by both incident triangle heights
  // and the edge length, with a hard 0.6 mm cap in these metre-scale GLBs.
  const na = new THREE.Vector3(), nb = new THREE.Vector3();
  for (const { a, b, i, cut, faces, height } of list) {
    na.fromBufferAttribute(normal, a);
    nb.fromBufferAttribute(normal, b);
    if (!cut && faces === 2 && height > 0 && na.dot(nb) > 0.5) {
      d.fromBufferAttribute(position, b).sub(p.fromBufferAttribute(position, a));
      const length = d.length();
      offset.copy(nb).multiplyScalar(d.dot(nb)).addScaledVector(na, -d.dot(na)).multiplyScalar(0.125);
      offset.clampLength(0, Math.min(0.0006, length * 0.05, height * 0.1));
      p.addScaledVector(d, 0.5).add(offset);
      result.attributes.position.setXYZ(i, p.x, p.y, p.z);
    }
    // Transport the bind offset with the averaged displacements. Normalize
    // each absolute target normal before encoding its relative delta again.
    p.addVectors(na, nb).multiplyScalar(0.5);
    d.copy(p).normalize();
    result.attributes.normal.setXYZ(i, d.x, d.y, d.z);
    for (const target of result.morphAttributes.normal) {
      offset.fromBufferAttribute(target, i);
      if (offset.lengthSq() === 0) continue;
      offset.add(p).normalize().sub(d);
      target.setXYZ(i, offset.x, offset.y, offset.z);
    }
  }
  return result;
}

/** Refine the cloned actor once, after binding source-index landmarks and before material setup. */
export function refineHeadGeometry(root, isSaruman) {
  const rig = isSaruman ? LEAD : FOLLOWER;
  const face = root.getObjectByName(rig.name);
  const source = face?.geometry;
  if (!face?.isSkinnedMesh || !source.index || !source.morphTargetsRelative ||
      source.attributes.position.count !== rig.count || !source.attributes.normal ||
      !source.morphAttributes.position?.length ||
      source.morphAttributes.normal?.length !== source.morphAttributes.position.length) return null;
  // Both supplied heads are rigidly weighted to Head. Never interpolate
  // joint IDs on a replacement rig with different influences.
  const { skinIndex, skinWeight } = source.attributes;
  if (!skinIndex || !skinWeight) return null;
  for (let i = 0; i < rig.count; i++) {
    if (skinIndex.getX(i) !== skinIndex.getX(0) || skinWeight.getX(i) !== 1) return null;
  }
  const owned = subdivide(source);
  face.geometry = owned;
  let released = false;
  return () => {
    if (released) return;
    released = true;
    if (face.geometry === owned) face.geometry = source;
    owned.dispose();
  };
}
