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

// Eye midpoint and span use the active picture, excluding the black bars.
// Roll is clockwise on screen. Yaw (right) and pitch (down) are offsets
// from this actor's neutral orientation in the current shot, in radians.
function readHead(head, label) {
  if (head === undefined) return null;
  if (!isRecord(head)) throw new Error(label + ' head must be an object.');
  const { x, y, span, roll, yaw, pitch, confidence } = head;
  for (const [key, value] of Object.entries({ x, y, span, confidence })) {
    unit(value, label + ' head.' + key);
  }
  if (span === 0) throw new Error(label + ' head.span must be positive.');
  for (const [key, value] of Object.entries({ roll, yaw, pitch })) {
    if (!Number.isFinite(value) || Math.abs(value) > Math.PI) {
      throw new Error(label + ' head.' + key + ' must be in radians between -π and π.');
    }
  }
  return { x, y, span, roll, yaw, pitch, confidence };
}

// Keep eye span usable for framing diagnostics and fade in-shot dropouts
// without delaying the eye midpoint or the spoken performance.
function stabilizeHeadCapture(frames) {
  const radius = 0.25;
  for (let start = 0; start < frames.length;) {
    const first = frames[start];
    if (!first.head) { start++; continue; }
    let stop = start + 1;
    while (stop < frames.length && frames[stop].head && frames[stop].shot === first.shot &&
        frames[stop - 1].end === undefined && frames[stop].t - frames[stop - 1].t <= MAX_GAP_SECONDS) stop++;
    const last = frames[stop - 1];
    // The opening walk is tracked only while faces are visible. Ease into
    // and out of that partial shot and any in-shot holes. Never fade a cut.
    const fadeIn = first.t > 0 && (first.shot === 1 || start > 0 && frames[start - 1].shot === first.shot);
    const fadeOut = last.end === undefined && (last.shot === 1 || stop < frames.length && frames[stop].shot === last.shot);
    const filtered = [];
    for (let i = start; i < stop; i++) {
      const { t, head } = frames[i];
      // Local linear regression preserves constant camera pushes at both
      // edges of a cut, where a symmetric average would slow the move.
      let w = 0, x = 0, y = 0, xx = 0, xy = 0;
      let lo = head.span, hi = head.span;
      for (let j = Math.max(start, i - 6); j <= Math.min(stop - 1, i + 6); j++) {
        const other = frames[j].head, dt = frames[j].t - t;
        if (Math.abs(dt) >= radius) continue;
        const k = other.confidence * (1 - (dt / radius) ** 2) ** 3;
        w += k;
        x += k * dt;
        y += k * other.span;
        xx += k * dt * dt;
        xy += k * dt * other.span;
        lo = Math.min(lo, other.span);
        hi = Math.max(hi, other.span);
      }
      const det = w * xx - x * x;
      const span = det > 1e-10 ? Math.max(lo, Math.min(hi, (y * xx - xy * x) / det)) : head.span;
      const confidence = head.confidence * Math.min(1,
        fadeIn ? (t - first.t) / 0.14 : 1, fadeOut ? (last.t - t) / 0.14 : 1);
      filtered.push({ ...head, span, confidence });
    }
    for (let i = start; i < stop; i++) frames[i].head = filtered[i - start];
    start = stop;
  }
}

export function sampleHeadTracking(track, t) {
  return track?.sampleHead?.(t) ?? null;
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
  const vision = json.source === 'vision-landmarks';
  const speech = json.source === 'humanoit-speech-v1';
  if (json.speech !== undefined && (speech || json.speech?.source !== 'humanoit-speech-v1' ||
      json.speech.actor !== actor)) throw new Error('Speech must match the performance actor.');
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
    const { t, confidence = 1, shot, lipGapRatio, end } = frame;
    if (!Number.isFinite(t) || t < 0 || t <= previous) {
      throw new Error(label + ' needs a nonnegative time t in seconds. Times must increase.');
    }
    previous = t;
    if (end !== undefined && (!Number.isFinite(end) || end <= t || end - t > MAX_GAP_SECONDS)) {
      throw new Error(label + ' end must be a short, exclusive frame boundary after t.');
    }
    if (frames.at(-1)?.end > t) throw new Error(label + ' overlaps the previous frame end.');
    unit(confidence, label + ' confidence');
    if (shot !== undefined && !Number.isSafeInteger(shot) && typeof shot !== 'string') {
      throw new Error(label + ' shot must be a number or string.');
    }
    if (vision && lipGapRatio !== undefined) unit(lipGapRatio, label + ' lipGapRatio');
    const weights = Object.create(null);
    for (const [name, value] of Object.entries(frame.weights)) {
      unit(value, label + ' weight ' + name);
      if (!allowed.has(name) || Object.hasOwn(Object.prototype, name)) continue;
      if (speech && !/^(jaw|mouth|tongueOut|cheekPuff)/.test(name)) continue;
      channels.add(name);
      weights[name] = value;
    }
    frames.push({ t, end, confidence, weights, shot, lipGapRatio, head: speech ? null : readHead(frame.head, label) });
  }
  const hasHead = frames.some(frame => frame.head);
  if (vision && hasHead) stabilizeHeadCapture(frames);
  if (!channels.size && !hasHead) throw new Error('Include at least one recognised facial shape.');

  const names = Array.from(channels);
  function interval(t) {
    let left = 0;
    let right = frames.length - 1;
    if (!Number.isFinite(t) || t < frames[left].t) return;
    // Lower bound leaves exact samples usable even beside a tracking gap.
    while (left < right) {
      const mid = Math.floor((left + right) / 2);
      if (frames[mid].t < t) left = mid + 1;
      else right = mid;
    }
    const b = frames[right];
    const a = b.t <= t ? b : frames[right - 1];
    // At high refresh rates the final exposure can span several renders.
    // Hold only to an explicit cut, never into the incoming camera angle.
    if (t < a.end) return { a, b: a, u: 0 };
    if (t > b.t || a.end !== undefined && t >= a.end) return;
    // Adjacent video frames can belong to completely different cameras.
    if (a.shot !== b.shot || b.t - a.t > MAX_GAP_SECONDS) return;
    const u = a === b ? 0 : (t - a.t) / (b.t - a.t);
    return { a, b, u };
  }

  // The capture is already smoothed in the time domain. Interpolate in
  // absolute seconds so slow playback, a pause and a direct seek agree.
  // The eye line remains measurable even when lip confidence is poor.
  function sampleHead(t) {
    const pair = interval(t);
    const left = pair?.a.head, right = pair?.b.head;
    if (!left || !right) return null;
    const wa = (1 - pair.u) * left.confidence, wb = pair.u * right.confidence;
    const confidence = wa + wb;
    if (!confidence) return null;
    const u = wb / confidence;
    const mix = key => left[key] + (right[key] - left[key]) * u;
    const dr = right.roll - left.roll;
    const roll = left.roll + Math.atan2(Math.sin(dr), Math.cos(dr)) * u;
    return { x: mix('x'), y: mix('y'), span: mix('span'), roll,
      yaw: mix('yaw'), pitch: mix('pitch'), confidence };
  }

  function apply(t, vis, lipSolver = null) {
    const pair = interval(t);
    if (!pair) return;
    const { a, b, u } = pair;
    const wa = (1 - u) * a.confidence;
    const wb = u * b.confidence;
    if (wa + wb === 0) return;
    // Vision measures the inner opening / outer width. Mix the observation
    // with the current unmodified dialogue aperture, then solve once after
    // all expression channels have changed the corners and lip edges.
    let gap, gapConfidence;
    if (vision && lipSolver && allowed.has('jawOpen')) {
      const ga = a.lipGapRatio === undefined ? 0 : wa;
      const gb = b.lipGapRatio === undefined ? 0 : wb;
      if (ga + gb > 0) {
        const observed = (a.lipGapRatio ?? 0) * ga + (b.lipGapRatio ?? 0) * gb;
        // A confident seal must not leak the procedural inhale through
        // the lip seam. Retain the normal blend for uncertain samples.
        const confidence = ga + gb;
        gapConfidence = confidence;
        const seal = Math.max(0, 1 - observed / (confidence * 0.025))
          * Math.min(1, Math.max(0, (confidence - 0.6) / 0.2));
        const residual = Math.max(0, 1 - confidence) * (1 - seal);
        gap = observed + lipSolver.measure(vis.weights) * residual;
      }
    }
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
    if (speech && lipSolver && allowed.has('jawOpen')) {
      // Keep the actual aperture of the blended shapes, enforcing the
      // fitted head's seam constraints on every opposing vertex pair.
      // A full bilabial seal takes precedence over any residual jaw travel.
      gap = vis.weights.mouthClose >= 0.999 ? 0 : lipSolver.measure(vis.weights);
    }
    if (gap !== undefined) {
      if (vision && lipSolver.cast === actor && lipSolver.fitCapture) lipSolver.fitCapture(vis.weights, gap, a.shot, gapConfidence);
      else lipSolver.fit(vis.weights, gap);
      vis.jawAngle = vis.weights.jawOpen * jawScale;
    }
    if (vision) {
      // The iris material reads these shapes, but optional eyeball bones
      // and the small head turn read the signed pair. Follow the same
      // confidence-blended binocular observation on both paths. Do this
      // before blink limits so closing a lid never steers the head.
      const w = vis.weights;
      if ((wa > 0 && a.weights.eyeLookOutLeft !== undefined) ||
          (wb > 0 && b.weights.eyeLookOutLeft !== undefined)) {
        const x = w.eyeLookOutLeft - w.eyeLookInLeft + w.eyeLookInRight - w.eyeLookOutRight;
        const y = w.eyeLookUpLeft - w.eyeLookDownLeft + w.eyeLookUpRight - w.eyeLookDownRight;
        if (Number.isFinite(x)) vis.gazeX = x * 0.5;
        if (Number.isFinite(y)) vis.gazeY = y * 0.5;
      }
      // Captured blinks replace the procedural blink after the stock pose
      // has already been composed. Reapply its collision limits per eye
      // without suppressing the opposite lid or doubling the attenuation.
      for (const side of ['Left', 'Right']) {
        const blink = 'eyeBlink' + side;
        const tracked = (wa > 0 && a.weights[blink] !== undefined) || (wb > 0 && b.weights[blink] !== undefined);
        if (!tracked) continue;
        // The final close-up has a much smaller lid aperture than the
        // shout. Let a measured squint engage the upper lid as well as
        // the cheek. Scale by remaining travel so a blink still closes.
        if (lipSolver?.cast === actor) {
          const squint = w['eyeSquint' + side] ?? 0;
          const wide = w['eyeWide' + side] ?? 0;
          const squeeze = actor === 'saruman' && a.shot === 10
            ? Math.min(0.32, 0.08 + 0.80 * squint)
            : actor === 'grima' && (a.shot === 2 || a.shot === 9) ? 0.09 : 0;
          w[blink] += (1 - w[blink]) * squeeze * (1 - wide) * (wa + wb);
          if (actor === 'saruman' && a.shot === 7) {
            // Retain the captured asymmetry as the outer brow lifts.
            for (const key of ['browOuterUp' + side, 'eyeWide' + side]) {
              const captured = (wa > 0 && a.weights[key] !== undefined) || (wb > 0 && b.weights[key] !== undefined);
              if (captured && w[key] > 0) w[key] += (1 - w[key]) * Math.min(0.64, 2.6 * w[key]) * (wa + wb);
            }
          }
        }
        const open = 1 - vis.weights[blink];
        for (const prefix of ['eyeWide', 'eyeSquint', 'eyeLookUp', 'eyeLookDown']) {
          const key = prefix + side;
          if (vis.weights[key] > open) vis.weights[key] = open;
        }
      }
    }
  }
  const track = hasHead ? { actor, apply, sampleHead, rotationOnly: vision } : { actor, apply };
  return json.speech ? layerSpeechTrack(track, parsePerformance(json.speech, allowed)) : track;
}

// An imported speech solve replaces a previous solve, never the camera,
// body or blink tracks. Keep the independent clocks for arbitrary seeks
// and cuts that land between 50 Hz speech samples.
export function layerSpeechTrack(base, speech) {
  if (base && base.actor !== speech.actor) throw new Error('Speech must match the performance actor.');
  const original = base?.originalFaceApply ?? base?.apply ?? (() => {});
  return {
    ...base,
    actor: speech.actor,
    originalFaceApply: original,
    apply(t, vis, lipSolver) {
      original(t, vis, lipSolver);
      speech.apply(t, vis, lipSolver);
    },
  };
}
