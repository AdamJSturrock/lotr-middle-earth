/**
 * Stone gates opens behind its loading screen only once it has drawn from every
 * distance the camera can reach. On WebGPU each new program, and the first draw
 * of each pipeline, costs its first frame tens to hundreds of milliseconds: drawn
 * cold, the soldiers' finer outline compiled on the first zoom in and the far tree
 * rungs on the first zoom out, mid-drag.
 *
 * The warm-up is gentle on purpose. Compiling the whole 4,096-man scene at once
 * lost the device on a 16 GB Mac (1f6a73e9e), so shaders compile with a small
 * sample of the crowd, and the hidden frames are drawn one at a time, each waiting
 * for the GPU, at a coarse meshlet error: the same programs at a fraction of the
 * triangles.
 */

/** The orbit camera: target in map px (Y down), yaw 0 looking north. */
export type Orbit = { tx: number; ty: number; yaw: number; pitch: number; dist: number };

/** The loading screen's steps, in order. */
export const WARM_STEPS = ['Loading buildings and infantry', 'Building meshlets', 'Compiling shaders', 'Drawing the views'] as const;

/** Soldiers submitted while shaders compile: every batch exists, its buffers stay small. */
export const WARM_SAMPLE = 64;

/** The meshlet error, in pixels, of the hidden frames. Full detail is 1. */
export const WARM_ERROR = 4;

/** Hidden frames per view: the second has the first's occlusion and shadow to test against. */
export const WARM_FRAMES = 2;

/** How long one hidden frame may keep the GPU before the warm-up moves on, ms. */
export const WARM_FRAME_TIMEOUT_MS = 5000;

/**
 * The views the warm-up draws: fully zoomed out, the wide view, the close view,
 * close enough that a soldier draws its finer outline, and last the view the page
 * opens on, so its shadow and occlusion are the current ones.
 */
export function warmPoses(close: Orbit, wide: Orbit, opening: Orbit, minDist: number, maxDist: number): Orbit[] {
  return [
    { ...wide, dist: maxDist },
    { ...wide },
    { ...close },
    { ...close, dist: Math.max(minDist, close.dist / 4) },
    { ...opening },
  ];
}

/** Resolves with `work`, or with undefined once `ms` have passed without it (a hidden frame the GPU never reports done). */
export function within<T>(work: Promise<T>, ms: number): Promise<T | undefined> {
  let timer: ReturnType<typeof setTimeout> | undefined;
  const late = new Promise<undefined>((resolve) => { timer = setTimeout(() => resolve(undefined), ms); });
  return Promise.race([work, late]).finally(() => clearTimeout(timer));
}
