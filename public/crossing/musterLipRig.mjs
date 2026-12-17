// Each pair shares a position in the closed seam of the supplied head GLB.
// The upper and lower vertices separate with the jaw and lip morphs.
export const LEAD = {
  name: 'Tripo_Saruman_Head',
  count: 3237,
  corners: [2455, 3034],
  upper: [3087, 3117, 3113, 3150, 3098, 3103, 3153],
  lower: [3144, 3114, 3118, 3081, 3131, 3126, 1095],
};
export const FOLLOWER = {
  name: 'Tripo_Grima_Head',
  count: 3634,
  corners: [96, 3420],
  upper: [3440, 3464, 3476, 3477, 3504, 3515, 3492],
  lower: [3511, 3483, 3471, 3469, 3445, 3439, 3456],
};

/** Normalize ARKit / MetaHuman / Blender morph target names for seamless 52-FACS lookup. */
export function normalizeArkitKey(name) {
  return String(name)
    .replace(/^(?:CTRL_expressions_|ARKit[._-]|blendShape\d*[._-])/i, '')
    .replace(/_L$/i, 'Left')
    .replace(/_R$/i, 'Right')
    .replace(/[^a-z0-9]/gi, '')
    .toLowerCase();
}

// Vertex counts alone also match some custom exports. Check the authored
// corner pair before applying a calibration specific to the published cast.
export function isCastRig(rig, lead) {
  return lead
    ? rig?.count === 23729 && rig.corners?.[0] === 11981 && rig.corners[1] === 6137
    : rig?.count === 23498 && rig.corners?.[0] === 11870 && rig.corners[1] === 6082;
}

// These heads use increasing local X from the left corner to the right.
// A reversed upper/lower pair is undetectable in the neutral pose alone.
export function verifyLipSeam(rig, xyz, jawY) {
  const chain = [rig.corners[0], ...rig.upper, rig.corners[1]];
  const indices = [...chain, ...rig.lower];
  if (rig.upper.length !== rig.lower.length || new Set(indices).size !== indices.length ||
      indices.some(i => !Number.isInteger(i) || i < 0 || i >= rig.count)) return false;
  for (let i = 1; i < chain.length; i++) {
    if (!(xyz(chain[i], 0) > xyz(chain[i - 1], 0))) return false;
  }
  const width = xyz(chain.at(-1), 0) - xyz(chain[0], 0);
  if (!Number.isFinite(width)) return false;
  for (const [corner, adjacent] of [[chain[0], chain[1]], [chain.at(-1), chain.at(-2)]]) {
    const gap = Math.hypot(...[0, 1, 2].map(c => xyz(corner, c) - xyz(adjacent, c)));
    if (!(gap < width / 3)) return false;
  }
  return rig.upper.every((u, i) => {
    const l = rig.lower[i];
    return [0, 1, 2].every(c => xyz(u, c) === xyz(l, c)) && jawY(u) > jawY(l);
  });
}

/**
 * Measure how a head's own morphs change the lip aperture. Head-only skinning
 * makes the inner height and corner width linear in the active weights. Work
 * on the same source vertices that the lip overlay projects, even after
 * refinement. A replacement can have any number of verified seam pairs.
 */
export function createLipSolver(root, isSaruman) {
  const stock = isSaruman ? LEAD : FOLLOWER;
  const face = root.getObjectByName(stock.name);
  const rig = face?.userData?.musterLipRig ?? stock;
  const geometry = face?.geometry;
  const p = geometry?.attributes.position;
  if (!geometry?.morphTargetsRelative || !p || !rig.upper.length ||
      (geometry.userData?.originalVertexCount ?? p.count) !== rig.count) return null;

  const [left, right] = rig.corners;
  const width = p.getX(right) - p.getX(left);
  const mid = p.getX(left) + width / 2;
  let center = 0;
  for (let i = 1; i < rig.upper.length; i++) {
    if (Math.abs(p.getX(rig.upper[i]) - mid) < Math.abs(p.getX(rig.upper[center]) - mid)) center = i;
  }
  const shapes = new Map();
  for (const [name, slot] of Object.entries(face.morphTargetDictionary ?? {})) {
    const key = normalizeArkitKey(name);
    if (!/^(jaw|mouth|tongueout|cheek|nose)/.test(key)) continue;
    const delta = geometry.morphAttributes.position?.[slot];
    if (delta?.count !== p.count) return null;
    const gap = rig.upper.map((index, i) => delta.getY(index) - delta.getY(rig.lower[i]));
    const dx = delta.getX(right) - delta.getX(left);
    if (!Number.isFinite(dx) || !gap.every(Number.isFinite)) return null;
    // A contour transfer may leave micrometre-scale motion on a cheek or
    // nostril morph. Never erase that whole expression to close the lips.
    const changesGap = /^(jaw|mouth|tongueout)/.test(key) && gap.some(g => Math.abs(g) > 1e-8);
    shapes.set(key, { gap, dx, changesGap, lift: delta.getY(rig.upper[center]) });
  }
  const jaw = shapes.get('jawopen');
  if (!jaw || !(width > 0) || !jaw.gap.every(g => g > 0) ||
      !rig.upper.every((index, i) => p.getY(index) === p.getY(rig.lower[i]))) return null;

  function measure(weights) {
    let w = width, h = 0;
    for (const key in weights) {
      const shape = shapes.get(key.toLowerCase());
      if (!shape || !weights[key]) continue;
      w += shape.dx * weights[key];
      h += shape.gap[center] * weights[key];
    }
    return w > 0 ? Math.max(0, h / w) : 0;
  }

  const fixed = new Float64Array(rig.upper.length);
  const other = new Float64Array(rig.upper.length);
  function fit(weights, ratio) {
    let fixedWidth = width, coupledWidth = 0;
    fixed.fill(0);
    other.fill(0);
    for (const key in weights) {
      if (!weights[key] || key === 'jawOpen') continue;
      const shape = shapes.get(key.toLowerCase());
      if (!shape) continue;
      if (shape.changesGap) coupledWidth += shape.dx * weights[key];
      else fixedWidth += shape.dx * weights[key];
      const heights = shape.changesGap ? other : fixed;
      for (let i = 0; i < heights.length; i++) heights[i] += shape.gap[i] * weights[key];
    }

    // Solve gap = ratio * width for jawOpen. Keep all other expression
    // controls whenever possible. For a seal or asymmetric lip press,
    // reduce only the gap-changing deltas until every pair stays ordered.
    const response = jaw.gap[center] - ratio * jaw.dx;
    if (!(response > 0 && fixedWidth > 0)) return;
    // The jaw alone can need > 1 on a shout. Subtract the work of the
    // other morphs first, then clamp the final jaw weight.
    let opening = Math.max(0, (ratio * fixedWidth - fixed[center]) / response);
    for (let i = 0; i < fixed.length; i++) opening = Math.max(opening, -fixed[i] / jaw.gap[i]);
    const cost = (other[center] - ratio * coupledWidth) / response;
    let keep = ratio > 0 ? 1 : 0;
    if (cost > opening) keep = Math.min(keep, opening / cost);
    if (cost < 0) keep = Math.min(keep, Math.max(0, (1 - opening) / -cost));
    for (let i = 0; i < other.length; i++) {
      const loss = cost - other[i] / jaw.gap[i];
      const budget = opening + fixed[i] / jaw.gap[i];
      if (loss > budget) keep = Math.min(keep, budget / loss);
    }
    if (keep < 1) {
      for (const key in weights) {
        if (shapes.get(key.toLowerCase())?.changesGap) weights[key] *= keep;
      }
    }
    weights.jawOpen = Math.min(1, Math.max(0, opening - keep * cost));
  }

  // These two fitted skins retain the original oral cavity. Their central
  // seam is 8 / 6 mm ahead of the incisors. Solving only the gap can move
  // the entire opening below them, particularly with the tracked frown.
  const fitted = isCastRig(rig, isSaruman);
  const response = shapes.get('mouthupperupleft')?.lift + shapes.get('mouthupperupright')?.lift;
  if (!fitted || !(response > 0)) return { measure, fit };

  function fitCapture(w, gap, shot, confidence) {
    const active = isSaruman ? shot === 5 || shot === 7 : shot === 9;
    if (!active || !gap || !confidence || w.mouthUpperUpLeft === undefined ||
        w.mouthUpperUpRight === undefined) return fit(w, gap);
    const t = Math.min(1, Math.max(0, (gap - (isSaruman ? 0.12 : 0.015)) / (isSaruman ? 0.25 : 0.05)));
    const blend = t * t * (3 - 2 * t) * Math.min(1, confidence / 0.8);
    if (!blend) return fit(w, gap);

    if (isSaruman) {
      // The shout retains a rounded procedural vowel under the capture.
      // Spread the corners into a broad vowel and compress extreme gaps.
      if (w.mouthFunnel) w.mouthFunnel *= 1 - 0.8 * blend;
      if (w.mouthRollUpper) w.mouthRollUpper *= 1 - 0.8 * blend;
      for (const side of ['Left', 'Right']) {
        if (w['mouthFrown' + side]) w['mouthFrown' + side] *= 1 - 0.65 * blend;
        const key = 'mouthStretch' + side;
        if (w[key] !== undefined) w[key] += Math.max(0, 0.48 - w[key]) * blend;
      }
      gap -= (shot === 7 ? 0.4 : 0.22) * Math.max(0, gap - 0.15) * blend;
    } else {
      // A small intake of breath needs room for both the lip and teeth.
      gap += 0.05 * blend;
    }

    // Raise the lip above the neutral seam before solving the jaw again.
    // Preserve the captured asymmetry. Never add lift to a closed mouth.
    let lift = 0;
    for (const key in w) lift += (shapes.get(key.toLowerCase())?.lift ?? 0) * w[key];
    const extra = Math.max(0, ((isSaruman ? 0.004 : 0.0018) - lift) / response) * blend;
    w.mouthUpperUpLeft = Math.min(1, w.mouthUpperUpLeft + extra);
    w.mouthUpperUpRight = Math.min(1, w.mouthUpperUpRight + extra);
    fit(w, gap);
  }
  return { measure, fit, fitCapture, cast: isSaruman ? 'saruman' : 'grima' };
}
