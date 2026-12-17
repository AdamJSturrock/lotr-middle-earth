// The GPU army's model levels, worked out at load: each part's triangles at
// every level (armyLayout levelShares and levelErrors), each level split into
// meshlets, in one index list. Plain arrays in and out, so a worker can do it
// (armyLevelsWorker.mjs) while the page bakes the units' pictures.
import { MeshoptSimplifier } from '../vendor/meshopt-simplifier-1.1.mjs';
import { levelErrors, levelShares } from './armyLayout.mjs';
import { clusterise, meshletSize } from './meshlets.mjs';

/** One part's levels: `index` holds every level's triangles, each in its
 *  meshlets' order, and `ranges` where each level starts and how many corners
 *  it has. The units are double-sided, so where a surface folds over, its
 *  front and back meet at the same depth and the one drawn first shows. In
 *  the meshlets' order, meshlets on or off draw the same one. */
export async function partLevels(source, points) {
  await MeshoptSimplifier.ready;
  const lists = levelShares.map((share, k) => {
    // Small parts (the visor) stay whole at every level.
    if (k === 0 || source.length < 3000) return source;
    const target = Math.max(3, Math.floor(source.length * share / 3) * 3);
    return MeshoptSimplifier.simplify(source, points, 3, target, levelErrors[k])[0];
  });
  const meshlets = lists.map((list) => clusterise(list, points));
  const index = new Uint32Array(lists.reduce((sum, list) => sum + list.length, 0));
  const ranges = [];
  let at = 0;
  for (const { corners, triangles } of meshlets) {
    const start = at;
    triangles.forEach((n, m) => {
      index.set(corners.subarray(m * meshletSize * 3, (m * meshletSize + n) * 3), at);
      at += n * 3;
    });
    ranges.push({ start, count: at - start });
  }
  return { index, ranges, meshlets };
}
