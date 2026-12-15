// Offline diagnostic for the deterministic Crossing battle. No GPU readback
// or changes to the simulation. Run node tools/crossing/battleHeat.mjs.
import { pathToFileURL } from 'node:url';
import { battleField, deploy, step, teamOf, TICK_HZ } from '../../public/crossing/battleRules.mjs';

// Mean squared residual speed per axis, in m²/s². Average within each
// local patch and side first, so two orderly opposing flows both stay cold.
// State.w is facing, not velocity. Use actual differences between ticks.
export function motionHeat(field, prev, state, cellMM = 6000) {
  const groups = new Map();
  for (let id = 0; id < field.count; id++) {
    const k = 4 * id;
    if (state[k + 2] <= 0 || prev[k + 2] <= 0) continue;
    const x = Math.floor(state[k] / cellMM), z = Math.floor(state[k + 1] / cellMM);
    const key = [teamOf(field, id), x, z].join(',');
    let g = groups.get(key);
    if (!g) groups.set(key, g = { n: 0, x: 0, z: 0, ss: 0 });
    const dx = state[k] - prev[k], dz = state[k + 1] - prev[k + 1];
    const rx = dx - g.x, rz = dz - g.z;
    g.n++;
    g.x += rx / g.n;
    g.z += rz / g.n;
    g.ss += rx * (dx - g.x) + rz * (dz - g.z);
  }
  let samples = 0, ss = 0;
  for (const g of groups.values()) {
    if (g.n < 4) continue;
    samples += g.n;
    ss += g.ss;
  }
  return { samples, heat: samples ? ss * (TICK_HZ / 1000) ** 2 / (2 * samples) : null };
}

// A structural proxy for this rectangular deployment. Check the original
// file and rank links once each. A lost neighbour and a stretched link
// are different events. Exclude the outer edges and inter-team boundaries.
export function rankLinks(field, initial, state) {
  let links = 0, broken = 0, missing = 0;
  for (let id = 0; id < field.count; id++) {
    const col = (id % field.perSide) % field.columns;
    for (const stride of [1, field.columns]) {
      if (stride === 1 && col + 1 === field.columns) continue;
      const other = id + stride;
      if (other >= field.count || teamOf(field, id) !== teamOf(field, other)) continue;
      const k = 4 * id, j = 4 * other;
      if (state[k + 2] <= 0 || state[j + 2] <= 0) {
        missing++;
        continue;
      }
      const squared = s => (s[k] - s[j]) ** 2 + (s[k + 1] - s[j + 1]) ** 2;
      links++;
      // Squared integer ratios keep both endpoints (13/20, 27/20) inclusive.
      const now = 400 * squared(state), before = squared(initial);
      if (now > 729 * before || now < 169 * before) broken++;
    }
  }
  return { links, broken, missing };
}

export function measureBattle(perSide = 400, seconds = 24) {
  const field = battleField(perSide);
  const initial = deploy(field);
  let previous = initial;
  const rows = [];
  for (let tick = 0; tick < seconds * TICK_HZ; tick++) {
    const { state, alive } = step(field, previous, tick);
    rows.push({ t: (tick + 1) / TICK_HZ, alive: alive[0] + alive[1],
      ...motionHeat(field, previous, state), ...rankLinks(field, initial, state) });
    previous = state;
  }
  return rows;
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const rows = measureBattle();
  if (process.argv.includes('--json')) console.log(JSON.stringify(rows));
  else console.table(rows.filter(r => Number.isInteger(r.t)).map(r => ({
    ...r, heat: r.heat === null ? null : r.heat.toFixed(5),
  })));
}
