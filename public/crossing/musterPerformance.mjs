// Do not invent motion through a tracking dropout. Exact samples on
// either side of a gap still belong to the recorded performance.
const MAX_GAP_SECONDS = 0.25;

function isRecord(value) {
  return value !== null && typeof value === 'object' && !Array.isArray(value);
}

function unit(value, field) {
  if (!Number.isFinite(value) || value < 0 || value > 1) {
    throw new Error(field + ' must be a number between 0 and 1.');
  }
  return value;
}

/**
 * Parse a local capture once. Times are absolute film seconds. Apply each
 * sample to the fresh dialogue pose so seeking never depends on playback order.
 */
export function parsePerformance(json, allowedMorphNames) {
  if (!isRecord(json) || (json.actor !== 'saruman' && json.actor !== 'grima')) {
    throw new Error('Set actor to "saruman" or "grima".');
  }
  if (!Array.isArray(json.frames) || !json.frames.length) {
    throw new Error('Include at least one frame in the frames array.');
  }
  const actor = json.actor;
  const jawScale = actor === 'saruman' ? 0.16 : 0.14;
  const allowed = new Set(allowedMorphNames);
  const channels = new Set();
  const frames = [];
  let previous = -1;
  for (const frame of json.frames) {
    const label = 'Frame ' + (frames.length + 1);
    if (!isRecord(frame) || !isRecord(frame.weights)) {
      throw new Error(label + ' needs a weights object.');
    }
    const { t, confidence = 1 } = frame;
    if (!Number.isFinite(t) || t < 0 || t <= previous) {
      throw new Error(label + ' needs a nonnegative time t in seconds. Times must increase.');
    }
    previous = t;
    unit(confidence, label + ' confidence');
    const weights = Object.create(null);
    for (const [name, value] of Object.entries(frame.weights)) {
      unit(value, label + ' weight ' + name);
      if (!allowed.has(name) || Object.hasOwn(Object.prototype, name)) continue;
      channels.add(name);
      weights[name] = value;
    }
    frames.push({ t, confidence, weights });
  }
  if (!channels.size) throw new Error('Include at least one recognised facial shape.');

  const names = Array.from(channels);
  function apply(t, vis) {
    let left = 0;
    let right = frames.length - 1;
    if (!Number.isFinite(t) || t < frames[left].t || t > frames[right].t) return;
    // Lower bound leaves exact samples usable even beside a tracking gap.
    while (left < right) {
      const mid = Math.floor((left + right) / 2);
      if (frames[mid].t < t) left = mid + 1;
      else right = mid;
    }
    const b = frames[right];
    const a = b.t === t ? b : frames[right - 1];
    if (b.t - a.t > MAX_GAP_SECONDS) return;
    const u = a === b ? 0 : (t - a.t) / (b.t - a.t);
    const wa = (1 - u) * a.confidence;
    const wb = u * b.confidence;
    for (const name of names) {
      // Blend each endpoint onto the rig before interpolating. A missing
      // channel or zero confidence contributes only the original pose.
      const x = a.weights[name];
      const y = b.weights[name];
      const ax = x === undefined ? 0 : wa;
      const by = y === undefined ? 0 : wb;
      if (ax + by === 0) continue;
      const base = vis.weights[name] ?? 0;
      const value = base * (1 - ax - by) + (x ?? 0) * ax + (y ?? 0) * by;
      const weight = Math.max(0, Math.min(1, value));
      vis.weights[name] = weight;
      if (name === 'jawOpen') vis.jawAngle = weight * jawScale;
    }
  }
  return { actor, apply };
}
