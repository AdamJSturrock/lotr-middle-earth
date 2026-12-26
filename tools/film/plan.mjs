/** Which film frames to compare. Times come from the lab's own film timeline, so the two never drift apart. */
import { FRAME, HD_CUTS, REFERENCE_DURATION, REFERENCE_END, REFERENCE_START } from '../../src/app/muster-lab/filmTiming.ts';

// Who a face belongs to, for shots that show one of the two leads alone. Other shots stay unnamed.
const ACTORS = { 2: 'grima', 5: 'saruman', 7: 'saruman', 9: 'grima', 10: 'saruman' };

export function filmShots() {
  const starts = [{ label: '1 Chamber to balcony', t: REFERENCE_START }, ...HD_CUTS];
  return starts.map(({ label, t }, i) => ({
    shot: i + 1, label, from: t, to: starts[i + 1]?.t ?? REFERENCE_END, actor: ACTORS[i + 1] ?? null,
  }));
}

/** Evenly spaced frames inside each shot, kept off the cuts. `seconds` is the widest gap wanted. */
export function samplePlan({ seconds = 1.5, least = 3, most = 10, only } = {}) {
  const last = Math.round(REFERENCE_DURATION / FRAME) - 1;
  const samples = [];
  const shots = filmShots().filter((s) => !only?.length || only.includes(s.shot));
  for (const { shot, from, to } of shots) {
    // Cut times are rounded to hundredths, so stay two frames inside both ends.
    const a = Math.max(0, Math.round((from - REFERENCE_START) / FRAME) + 2);
    const b = Math.min(last, Math.round((to - REFERENCE_START) / FRAME) - 3);
    const count = Math.max(least, Math.min(most, Math.ceil((to - from) / seconds) + 1));
    const frames = new Set(Array.from({ length: count }, (_, i) => Math.round(a + (b - a) * i / (count - 1))));
    for (const frame of frames) {
      const id = samples.length + 1;
      samples.push({ id, shot, frame, t: REFERENCE_START + (frame + 0.5) * FRAME });
    }
  }
  return { frameSeconds: FRAME, referenceStart: REFERENCE_START, shots, samples };
}

/** The job for captureWeather.mjs: one paused film frame per sample, drawn at the film's own 12:5. */
export function captureJob(plan, { width = 1920, count = 50000 } = {}) {
  const pad = (n) => String(n).padStart(3, '0');
  return {
    name: 'film', viewport: [width, Math.round(width / 2.4)], query: `t=${plan.samples[0].t.toFixed(3)}&count=${count}`,
    tasks: plan.samples.map(({ id, t }) => ({ type: 'film', name: 'r_' + pad(id), t })),
  };
}
