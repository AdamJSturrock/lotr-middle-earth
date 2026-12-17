// The two detail controls, shared by every scene in the lab: how many pixels
// are drawn, and how many meshlets the detail level aims for.

// Shares are of the pixel count, not of the width.
const shares = { insane: 4, ultra: 2, native: 1, half: 1 / 2, quarter: 1 / 4, sixteenth: 1 / 16 };

/** Device pixels per CSS pixel. `standard` is the scene's own ratio. A line
 *  count (1080) never asks for more than the display can show. `maxDim` is
 *  the GPU's maxTextureDimension2D (8192 is WebGPU's guaranteed floor). */
export function pixelRatio(size, standard, dpr, width, height, maxDim = 8192) {
  const ratio = shares[size] ? dpr * Math.sqrt(shares[size])
    : Number(size) > 0 ? Math.min(dpr, Number(size) / Math.max(1, height))
      : standard;
  return Math.min(ratio, maxDim / Math.max(1, width, height));
}

/** Device pixels per CSS pixel for a continuous pixel-count share (1 = native, 4 = 2x2). */
export function pixelRatioForShare(share, dpr, width, height, maxDim = 8192) {
  return Math.min(dpr * Math.sqrt(Math.max(0.0625, share)), maxDim / Math.max(1, width, height));
}

/** Highest pixel-count share the GPU's maxTextureDimension2D can draw at this viewport. */
export function maxPixelShare(dpr, width, height, maxDim = 8192) {
  const maxRatio = maxDim / Math.max(1, width, height);
  return (maxRatio / Math.max(0.01, dpr)) ** 2;
}

/**
 * Rolling-average FPS governor for Insane mode. Continuously dials pixel-count
 * share (and optional 3D LOD reach) to hold `targetFps` (e.g. 60 or 30),
 * including gentle upward probing on vsync-capped displays until the GPU knee
 * or texture ceiling is found, then locks without resize thrashing.
 */
export function createInsaneGovernor({
  targetFps = 0,
  initialShare = 4,
  minShare = 0.5,
  maxShare = 16,
  warmupMs = 1400,
  windowMs = 950,
} = {}) {
  const clamp = (v, lo, hi) => Math.min(hi, Math.max(lo, v));
  let target = targetFps > 0 ? targetFps : 0;
  let ceiling = Math.max(minShare, maxShare);
  let share = clamp(initialShare, minShare, ceiling);
  let warmup = 0, frames = 0, elapsed = 0, direction = 0, stepGain = 0.28;
  let kneeFound = false, settled = false, drift = 0;
  let status = 'calibrating';
  let lastAvgFps = 0;

  function lodFactorOf(s) {
    if (!target) return 1;
    if (s >= 4) return Math.max(0.7, 1 - Math.log2(s / 4) * 0.14);
    return Math.min(1.35, 1 + Math.log2(4 / s) * 0.12);
  }

  function resetState() {
    warmup = 0; frames = 0; elapsed = 0; direction = 0; stepGain = 0.28;
    kneeFound = false; settled = false; drift = 0;
    status = 'calibrating';
  }

  return {
    get active() { return target > 0; },
    get target() { return target; },
    get share() { return share; },
    get lodFactor() { return lodFactorOf(share); },
    get status() { return status; },
    get settled() { return settled; },
    get avgFps() { return lastAvgFps; },
    setTarget(nextFps, nextShare) {
      target = nextFps > 0 ? nextFps : 0;
      if (typeof nextShare === 'number' && Number.isFinite(nextShare)) {
        share = clamp(nextShare, minShare, ceiling);
      }
      resetState();
    },
    setCeiling(value) {
      if (!(value > 0)) return;
      ceiling = Math.max(minShare, Math.min(maxShare, value));
      share = clamp(share, minShare, ceiling);
    },
    restart() { resetState(); },
    tick(ms, paused = false, hidden = false) {
      if (!target || paused || hidden || !(ms > 0)) return null;
      const dt = Math.min(ms, 250);
      if (warmup < warmupMs) {
        warmup += dt;
        return null;
      }
      frames++;
      elapsed += dt;
      if ((elapsed < windowMs || frames < 10) && elapsed < windowMs * 2) return null;
      const avgFps = (1000 * frames) / elapsed;
      lastAvgFps = avgFps;
      frames = 0;
      elapsed = 0;

      if (settled) {
        const steady = (status === 'ceiling' && avgFps >= target * 0.92)
          || (status === 'floor' && avgFps <= target * 1.12)
          || (status === 'holding' && avgFps >= target * 0.90 && avgFps <= target * 1.12);
        if (steady) {
          drift = 0;
          return { changed: false, share, lodFactor: lodFactorOf(share), status, settled, avgFps };
        }
        drift++;
        if (drift < 2) {
          return { changed: false, share, lodFactor: lodFactorOf(share), status, settled, avgFps };
        }
        settled = false;
        drift = 0;
        stepGain = 0.2;
        status = 'calibrating';
      }

      const prev = share;
      if (avgFps < target * 0.94) {
        if (direction === 1) {
          kneeFound = true;
          stepGain = Math.max(0.06, stepGain / 2);
        }
        direction = -1;
        if (kneeFound) {
          share = clamp(share / (1 + stepGain * 1.1), minShare, ceiling);
          if (stepGain <= 0.08) {
            settled = true;
            status = 'holding';
          }
        } else {
          const factor = Math.max(0.45, Math.min(0.92, (avgFps / target) ** 0.75));
          share = clamp(share * factor, minShare, ceiling);
        }
        if (share <= minShare * 1.01) {
          share = minShare;
          status = 'floor';
          settled = true;
        }
      } else if (avgFps > target * 1.08) {
        if (direction === -1) {
          kneeFound = true;
          stepGain = Math.max(0.06, stepGain / 2);
        }
        direction = 1;
        if (kneeFound && stepGain <= 0.08) {
          settled = true;
          status = 'holding';
        } else {
          const mult = kneeFound ? 1 + stepGain : Math.min(1.85, Math.max(1.15, (avgFps / target) ** 0.65));
          share = clamp(share * mult, minShare, ceiling);
        }
        if (share >= ceiling * 0.99) {
          share = ceiling;
          status = 'ceiling';
          settled = true;
        }
      } else if (kneeFound) {
        settled = true;
        status = 'holding';
      } else if (share >= ceiling * 0.99) {
        share = ceiling;
        settled = true;
        status = 'ceiling';
      } else if (avgFps >= target * 0.96) {
        // Likely vsync-capped at target (e.g. 60 Hz display holding 60 FPS):
        // probe upward until the GPU knee or texture ceiling is found.
        direction = 1;
        share = clamp(share * (1 + stepGain), minShare, ceiling);
      } else {
        settled = true;
        status = 'holding';
      }

      const changed = Math.abs(share - prev) / Math.max(0.01, prev) > 0.015;
      return { changed, share, lodFactor: lodFactorOf(share), status, settled, avgFps };
    },
  };
}

const coarsest = 32;
// The pipeline reads its counters back every 30 frames and the answer takes a
// frame or two more. A step that came sooner would judge the old detail.
const stepFrames = 34;
const stepMs = 300;
// Between full detail and the floor, the count falls as roughly the error to
// the power 1.2, so this lands near the target in two steps.
const stride = 0.8;

/**
 * Aims at a number of meshlets in the camera's view by moving the pipeline's
 * one detail knob: the error, in rendered pixels, a simpler model may have.
 * The simplest model of every soldier is a floor the count can't go below.
 *
 * @param {{ lodThreshold: number, shadowLodThreshold: number, info: { clusters: number } }} pipeline
 */
export function createMeshletTarget(pipeline) {
  const full = pipeline.lodThreshold;
  const shadowFull = pipeline.shadowLodThreshold;
  let target = 0, error = full, frames = 0, elapsed = 0, gain = stride, direction = 0;
  let before = 0, errorBefore = full, enough = full, wasted = 0, floor = 0;
  function apply(value) {
    error = Math.min(coarsest, Math.max(full, value));
    pipeline.lodThreshold = error;
    // Shadow texels are already coarse. Past a few times the base error the
    // silhouettes fall apart and nothing more is saved.
    pipeline.shadowLodThreshold = shadowFull * Math.min(4, error / full);
  }
  function restart() { frames = elapsed = direction = before = wasted = floor = 0; gain = stride; }
  return {
    get error() { return error; },
    /** True when the simplest models still add up to more than the target. */
    get atFloor() { return floor > 0; },
    /** 0 gives full detail back. */
    set(value) { target = value; restart(); if (!target) apply(full); },
    /** The same target in a new view or at a new render size. */
    restart,
    update(ms) {
      if (!target) return;
      frames++;
      elapsed += ms;
      const drawn = pipeline.info.clusters;
      if (frames < stepFrames || elapsed < stepMs || drawn <= 0) return;
      frames = elapsed = 0;
      if (floor) {
        if (drawn > target && drawn < floor * 1.25) return;
        restart();
      }
      // Two coarser steps in a row that removed nothing: this is the floor.
      // Go back to the error that first reached it. Anything coarser only
      // costs the scenery its shape.
      if (before) {
        wasted = drawn > before * 0.97 ? wasted + 1 : 0;
        if (wasted === 1) enough = errorBefore;
        if (wasted === 2) { floor = drawn; before = 0; apply(enough); return; }
      }
      before = 0;
      const ratio = drawn / target;
      if (Math.abs(ratio - 1) < 0.06) return;
      const next = ratio > 1 ? 1 : -1;
      // Levels of detail are steps, so a target between two of them would
      // swing for ever. Every reversal halves the stride.
      if (direction && next !== direction) gain = Math.max(0.05, gain / 2);
      else if (Math.abs(Math.log(ratio)) > 0.5) gain = stride;
      direction = next;
      const wanted = error * Math.min(4, Math.max(0.25, ratio ** gain));
      if (next > 0) { before = drawn; errorBefore = error; }
      if (next < 0 && error === full) return;
      apply(wanted);
    },
  };
}
