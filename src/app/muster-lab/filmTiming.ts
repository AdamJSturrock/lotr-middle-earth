// The 1,617-frame HD clip starts 28 frames into the 85-second soundtrack.
// Keep the soundtrack timeline intact for the opening and extended finale.
export const FILM = 85;
export const FRAME = 1001 / 24000;
export const REFERENCE_START = 28 * FRAME;
export const REFERENCE_DURATION = 1617 * FRAME;
export const REFERENCE_END = REFERENCE_START + REFERENCE_DURATION;

// Only cuts in the local HD clip. The chamber move has internal camera
// marks and the extended sequence continues beyond the reference.
export const HD_CUTS = [
  { label: '2 Gríma CU', t: 18.60 },
  { label: '3 Balcony 2-Shot', t: 22.14 },
  { label: '4 Rear OTS', t: 30.75 },
  { label: '5 Saruman MCU', t: 35.99 },
  { label: '6 Crane Pull-Back', t: 39.79 },
  { label: '7 "TO WAR!"', t: 52.34 },
  { label: '8 Arms Wide', t: 53.84 },
  { label: '9 Gríma Tear', t: 55.71 },
  { label: '10 "No Dawn"', t: 58.84 },
  { label: '11 Uruk Ridge', t: 63.82 },
  { label: '12 Uruk Hero CU', t: 67.99 },
];

/** No picture outside the source. Paused seeks land inside a frame, away from decoder boundaries. */
export function referenceTime(t: number, playing: boolean, duration = REFERENCE_DURATION) {
  const end = Math.min(duration, REFERENCE_DURATION);
  if (t < REFERENCE_START || t >= REFERENCE_START + end) return null;
  const seconds = t - REFERENCE_START;
  if (playing) return seconds;
  // Camera cut times are rounded to hundredths. Choose the closest frame at each mark.
  const frame = Math.min(Math.round(seconds / FRAME), Math.ceil(end / FRAME) - 1);
  return Math.min((frame + 0.5) * FRAME, end - 0.001);
}

/** A notice replaces the entire comparison pane, including the wipe handle. */
export function referenceNotice(t: number, duration: number, failed: boolean) {
  if (failed) return 'HD unavailable';
  if (t < REFERENCE_START) return `HD starts at ${REFERENCE_START.toFixed(2)}s`;
  return referenceTime(t, false, duration) === null ? 'HD clip ended' : null;
}

export function stepFrame(t: number, direction: -1 | 1) {
  const frame = Math.round(t / FRAME) + direction;
  // A frame boundary can precede the camera's rounded cut by a few ms.
  // Returning to that frame must reproduce the same pose as jumping to the cut.
  const cut = HD_CUTS.find(mark => Math.round(mark.t / FRAME) === frame);
  return cut?.t ?? Math.max(0, Math.min(FILM, frame * FRAME));
}

// The host animation textures contain 60 samples per second. Interpolate the
// nearest models when the browser can present more frames between samples.
// This choice never gates rendering or changes the soundtrack clock.
export function crowdMotion(intervals: readonly number[]) {
  const good = intervals.filter(ms => Number.isFinite(ms) && ms > 0).sort((a, b) => a - b);
  return good.length >= 4 && good[Math.floor(good.length / 2)] < 15 ? 'Adaptive' : 'Baked';
}
