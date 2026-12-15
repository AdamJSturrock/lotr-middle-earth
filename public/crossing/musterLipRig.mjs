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
