// Runs the GPU battle (battle.mjs) beside its whole-number JavaScript twin
// (battleRules.mjs) and says whether this machine's GPU computed every tick
// exactly as the twin did: the checksum and both armies' living counts after
// each tick, then every value of the final state. Shared by
// tools/perf/battleParity.mjs (headless Chrome) and the site's /gpu-check page
// (a player's own browser), so both run the same test.
import { THREE } from '../vendor/crossing-cf7c979f.mjs';
import { createBattle } from './battle.mjs';
import { step, deploy } from './battleRules.mjs';

/** The test's size: soldiers a side and ticks. Comparable between machines only at the same values. */
export const PARITY_SIDE = 2000;
export const PARITY_TICKS = 400;

/** What the browser says about its WebGPU adapter, as one readable line ('' if it says nothing). */
export async function describeAdapter() {
  try {
    const adapter = await navigator.gpu?.requestAdapter();
    if (!adapter) return { adapter: '', fallback: false };
    const info = adapter.info ?? (await adapter.requestAdapterInfo?.()) ?? {};
    const parts = [info.vendor, info.architecture, info.device, info.description].filter((s) => typeof s === 'string' && s.length > 0);
    return { adapter: [...new Set(parts)].join(' / '), fallback: !!(adapter.isFallbackAdapter ?? info.isFallbackAdapter) };
  } catch {
    return { adapter: '', fallback: false };
  }
}

/**
 * @param {{ canvas: HTMLCanvasElement, side?: number, ticks?: number, onProgress?: (tick: number, ticks: number) => void }} o
 * @returns {Promise<{ outcome: 'match' | 'mismatch', firstBadTick: number | null, valuesDiffer: number,
 *   soldiers: number, ticks: number, ms: number, adapter: string, fallback: boolean,
 *   mismatch: { t: number, gpu: number[], cpu: number[] } | null }>}
 */
export async function runParity({ canvas, side = PARITY_SIDE, ticks = PARITY_TICKS, onProgress }) {
  const { adapter, fallback } = await describeAdapter();
  const started = performance.now();
  const renderer = new THREE.WebGPURenderer({ canvas });
  await renderer.init();
  try {
    const battle = createBattle(renderer, side);
    let state = deploy(battle.field), mismatch = null;
    for (let t = 0; t < ticks; t++) {
      battle.step();
      const gpu = await battle.tally();
      const cpu = step(battle.field, state, t);
      state = cpu.state;
      if (gpu[0] !== cpu.sum || gpu[1] !== cpu.alive[0] || gpu[2] !== cpu.alive[1]) {
        mismatch = { t, gpu: [...gpu], cpu: [cpu.sum, ...cpu.alive] };
        break;
      }
      onProgress?.(t + 1, ticks);
    }
    let valuesDiffer = 0;
    if (!mismatch) {
      const final = await battle.state();
      for (let i = 0; i < final.length; i++) if (final[i] !== state[i]) valuesDiffer++;
    }
    return {
      outcome: mismatch || valuesDiffer ? 'mismatch' : 'match',
      firstBadTick: mismatch ? mismatch.t : null,
      valuesDiffer,
      soldiers: battle.field.count,
      ticks: battle.ticks,
      ms: Math.round(performance.now() - started),
      adapter,
      fallback,
      mismatch,
    };
  } finally {
    renderer.dispose?.();
  }
}
