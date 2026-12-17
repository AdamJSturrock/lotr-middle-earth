import { THREE } from '../vendor/crossing-cf7c979f.mjs';

const { Vector3, Quaternion, MathUtils: { smoothstep } } = THREE;
// HD_CUTS from filmTiming.ts. The move at 4.20 stays in the opening shot.
const CUTS = [0, 18.60, 22.14, 30.75, 35.99, 39.79, 52.34, 53.84, 55.71, 58.84, 63.82];
const FRAME = 1001 / 24000;
const JOINTS = ['leftShoulder', 'rightShoulder', 'leftElbow', 'rightElbow', 'leftHand', 'rightHand'];

/** Only copy anatomical marks inside the active 12:5 picture. */
export function parseBodyTrack(body) {
  if (body === undefined) return undefined;
  if (!Array.isArray(body)) throw new Error('Body track must be an array.');
  let previous = -1;
  return body.map((frame, i) => {
    const { t, shot } = frame ?? {};
    const label = 'Body frame ' + (i + 1);
    if (!Number.isFinite(t) || t <= previous || !Number.isInteger(shot) ||
        shot < 1 || shot >= CUTS.length || t < CUTS[shot - 1] || t >= CUTS[shot]) {
      throw new Error(label + ' needs an increasing time within its shot.');
    }
    previous = t;
    const result = { t, shot };
    for (const key of JOINTS) {
      const mark = frame[key];
      if (mark === undefined) continue;
      if (!Array.isArray(mark) || mark.length !== 3 ||
          ![...mark].every(n => Number.isFinite(n) && n >= 0 && n <= 1)) {
        throw new Error(label + ' ' + key + ' needs [x, y, confidence] between 0 and 1.');
      }
      result[key] = [...mark];
    }
    return result;
  });
}

// Longest span between two measurements of one joint that is bridged: two
// dropped frames plus rounding in the supplied timestamps. Longer gaps fade.
const BRIDGE = 3.5 * FRAME;

function shotAt(t) {
  for (let s = 1; s < CUTS.length; s++) if (t >= CUTS[s - 1] && t < CUTS[s]) return s;
}

// Blend the nearest measurements of one joint either side of t. Bridged
// spans interpolate linearly; otherwise each measurement fades to nothing
// one frame away, so a long dropout never holds a hand. Position is
// confidence-weighted and confidence is interpolated, both bounded by the
// two samples, and a sample time returns its measurement exactly.
function blend(a, b, key, t) {
  const ma = a?.[key], mb = b?.[key];
  if (ma && t < a.end) return [...ma];
  let wa = 0, wb = 0;
  if (ma && mb && b.t - a.t <= BRIDGE) {
    wb = (t - a.t) / (b.t - a.t);
    wa = 1 - wb;
  } else {
    if (ma) wa = Math.max(0, 1 - (t - a.t) / FRAME);
    if (mb) wb = Math.max(0, 1 - (b.t - t) / FRAME);
  }
  const ca = ma ? wa * ma[2] : 0, cb = mb ? wb * mb[2] : 0, c = ca + cb;
  if (!(c > 0)) return;
  if (!cb) return [ma[0], ma[1], c];
  if (!ca) return [mb[0], mb[1], c];
  return [(ca * ma[0] + cb * mb[0]) / c, (ca * ma[1] + cb * mb[1]) / c, c];
}

/**
 * Continuous, stateless sample of the body track at t. Only frames of the
 * shot that contains t take part, so nothing bleeds across a cut, and the
 * same t always gives the same marks, so random seeks are deterministic.
 */
export function sampleBodyTrack(frames, t) {
  if (!frames?.length || !Number.isFinite(t)) return;
  const shot = shotAt(t);
  if (!shot) return;
  let lo = 0, hi = frames.length;
  while (lo < hi) {
    const mid = (lo + hi) >> 1;
    if (frames[mid].t <= t) lo = mid + 1;
    else hi = mid;
  }
  const result = { t, shot };
  let found = false;
  for (const key of JOINTS) {
    let a, b;
    for (let i = lo - 1; i >= 0 && frames[i].shot === shot && t - frames[i].t <= BRIDGE; i--) {
      if (frames[i][key]) { a = frames[i]; break; }
    }
    for (let i = lo; i < frames.length && frames[i].shot === shot && frames[i].t - t <= BRIDGE; i++) {
      if (frames[i][key]) { b = frames[i]; break; }
    }
    const mark = blend(a, b, key, t);
    if (mark) { result[key] = mark; found = true; }
  }
  return found ? result : undefined;
}

// Filter detector confidence before solving. At a sleeve occlusion the
// measured elbow can disappear for several frames, then return at full
// strength. A centred window eases the correction both ways without adding
// playback lag. Do this once on import, never using the previous render.
export function smoothBodyCapture(frames) {
  if (!frames?.length) return frames;
  const filtered = [];
  const kernel = [12, 11, 8, 5, 2, 1];
  for (let shot = 1; shot < CUTS.length; shot++) {
    const marks = frames.filter(f => f.shot === shot);
    if (!marks.length) continue;
    const start = Math.max(CUTS[shot - 1], marks[0].t - 5 * FRAME);
    const stop = Math.min(CUTS[shot], marks.at(-1).t + 5 * FRAME);
    const samples = [];
    for (let i = 0; start + i * FRAME < stop; i++) {
      samples.push(sampleBodyTrack(marks, start + i * FRAME));
    }
    for (let i = 0; i < samples.length; i++) {
      const frame = { t: start + i * FRAME, shot };
      let any = false;
      for (const key of JOINTS) {
        let sum = 0, confidence = 0, x = 0, y = 0;
        for (let j = Math.max(0, i - 5); j <= Math.min(i + 5, samples.length - 1); j++) {
          const w = kernel[Math.abs(j - i)];
          sum += w;
          const mark = samples[j]?.[key];
          if (!mark) continue;
          const weight = w * mark[2];
          confidence += weight;
          x += weight * mark[0];
          y += weight * mark[1];
        }
        if (!confidence) continue;
        frame[key] = [x / confidence, y / confidence, confidence / sum];
        any = true;
      }
      // A cut can split the last exposure. Hold its filtered marks until
      // the cut so the grip does not snap back during that partial frame.
      if (i === samples.length - 1 && stop === CUTS[shot]) frame.end = stop;
      if (any) filtered.push(frame);
    }
  }
  return filtered;
}

// Grips measured in the local space of each supplied Hand joint. The
// palm and prop axis sit well beyond the wrist pivot on both rigs.
function armChain(root, lead, side) {
  const prefix = side === 'left' ? 'Left' : 'Right';
  const arm = root.getObjectByName(prefix + 'Arm');
  const fore = root.getObjectByName(prefix + 'ForeArm');
  const hand = root.getObjectByName(prefix + 'Hand');
  if (!arm?.parent || fore?.parent !== arm || hand?.parent !== fore) return null;
  const shoulder = arm.parent.name === prefix + 'Shoulder' && arm.parent.parent ? arm.parent : null;
  const grip = side === 'left'
    ? (lead ? new Vector3(-0.023, 0.127, 0.019) : new Vector3(-0.036, 0.198, 0.068))
    : (lead ? new Vector3(0.038, 0.055, -0.036) : new Vector3(-0.013, 0.137, -0.065));
  const qArm = new Quaternion(), qFore = new Quaternion(), qHand = new Quaternion();
  const qShoulder = new Quaternion(), upper = new Quaternion(), baseArm = new Quaternion();
  const worldGrip = new Quaternion(), inverse = new Quaternion(), delta = new Quaternion();
  const pivot = new Vector3(), from = new Vector3(), to = new Vector3();
  const wrist = new Vector3(), elbow = new Vector3(), palm = new Vector3();
  let active = false;

  function reset() {
    if (!active) return;
    if (shoulder) shoulder.quaternion.copy(qShoulder);
    arm.quaternion.copy(qArm);
    fore.quaternion.copy(qFore);
    hand.quaternion.copy(qHand);
    active = false;
  }

  // Swing in the parent frame. Limit the total excursion from the mixer
  // pose, including all iterations, without ever stretching a bone.
  function aim(joint, original, endpoint, target, limit, gain = 1) {
    joint.getWorldPosition(pivot);
    endpoint.getWorldPosition(from).sub(pivot);
    to.copy(target).sub(pivot);
    if (from.lengthSq() < 1e-8 || to.lengthSq() < 1e-8) return;
    joint.parent.getWorldQuaternion(inverse).invert();
    from.normalize().applyQuaternion(inverse);
    to.normalize().applyQuaternion(inverse);
    delta.setFromUnitVectors(from, to).multiply(joint.quaternion);
    joint.quaternion.slerp(delta, gain);
    const angle = original.angleTo(joint.quaternion);
    if (angle > limit) joint.quaternion.slerp(original, 1 - limit / angle);
  }

  function apply(frame, t, camera) {
    // The existing fingertip solver takes over when the hand lands.
    const rail = lead && side === 'left' && frame.shot === 3;
    const influence = rail ? 1 - smoothstep(t, 24.10, 24.35) : 1;
    const h = frame[side + 'Hand'], e = frame[side + 'Elbow'], s = frame[side + 'Shoulder'];
    const handW = h ? influence * smoothstep(h[2], 0.18, 0.82) : 0;
    // The listener's free hand drops below the parapet. While it is
    // hidden, require a reliable elbow rather than following his sleeve.
    const hidden = !lead && side === 'left' && frame.shot === 3;
    const elbowFloor = hidden ? 0.40 - 0.22 * handW : 0.18;
    const elbowW = e ? influence * smoothstep(e[2], elbowFloor, 0.82) : 0;
    const shoulderW = s && shoulder ? influence * smoothstep(s[2], 0.30, 0.82) : 0;
    if (!handW && !elbowW && !shoulderW) return;
    if (shoulder) qShoulder.copy(shoulder.quaternion);
    qArm.copy(arm.quaternion);
    qFore.copy(fore.quaternion);
    qHand.copy(hand.quaternion);
    hand.getWorldQuaternion(worldGrip);
    active = true;

    // Vision often sees a draped sleeve rather than the joint itself.
    // Allow a small clavicle arc and cancel its rotation down the chain.
    if (shoulderW) {
      arm.getWorldQuaternion(upper);
      arm.getWorldPosition(pivot);
      atDepth(pivot, s, camera, elbow);
      aim(shoulder, qShoulder, arm, elbow, 0.075 * shoulderW);
      shoulder.getWorldQuaternion(inverse).invert();
      arm.quaternion.multiplyQuaternions(inverse, upper);
      hand.updateWorldMatrix(true, false);
    }

    // Bound both solves around the compensated pose. Clamping around the
    // pre-shoulder rotation would delete the entire counter-turn as soon
    // as a barely visible elbow or hand first crossed its confidence gate.
    baseArm.copy(arm.quaternion);

    // Convert a tracked palm to a wrist target by keeping the original
    // grip offset in world space. Counter-rotate the wrist after the solve.
    if (handW) {
      palm.copy(grip).applyMatrix4(hand.matrixWorld);
      atDepth(palm, h, camera, wrist).sub(palm).add(from.setFromMatrixPosition(hand.matrixWorld));
    }
    if (elbowW) {
      fore.getWorldPosition(pivot);
      atDepth(pivot, e, camera, elbow).lerp(pivot, 1 - elbowW);
      aim(arm, baseArm, fore, elbow, 0.32 * elbowW);
    }
    if (handW) {
      // Weight from where the elbow solve left the wrist, so a faint hand
      // cannot drag a tracked elbow back toward the mixer pose.
      hand.getWorldPosition(palm);
      wrist.sub(palm).multiplyScalar(handW).add(palm);
      for (let i = 0; i < 3; i++) {
        aim(fore, qFore, hand, wrist, 0.48 * handW);
        aim(arm, baseArm, hand, wrist, 0.34 * Math.max(handW, elbowW), 1 - 0.65 * elbowW);
      }
    }
    fore.getWorldQuaternion(inverse).invert();
    hand.quaternion.multiplyQuaternions(inverse, worldGrip);
    hand.updateWorldMatrix(false, false);
  }
  return { reset, apply };
}

function atDepth(point, mark, camera, out) {
  const gateX = Math.min(1, 2.4 / camera.aspect), gateY = Math.min(1, camera.aspect / 2.4);
  out.copy(point).applyMatrix4(camera.matrixWorldInverse);
  if (out.z >= -camera.near) return out.copy(point);
  const z = out.applyMatrix4(camera.projectionMatrix).z;
  return out.set((2 * mark[0] - 1) * gateX, (1 - 2 * mark[1]) * gateY, z).unproject(camera);
}

/** Reset before the mixer, then apply after the head and camera are posed. */
export function createBodyTracking(root, isSaruman) {
  const chains = ['left', 'right'].map(side => armChain(root, isSaruman, side)).filter(Boolean);
  function reset() {
    for (const chain of chains) chain.reset();
  }
  function apply(track, t, camera) {
    reset();
    const frame = sampleBodyTrack(track?.body, t);
    if (!frame || !camera?.isPerspectiveCamera) return;
    camera.updateWorldMatrix(true, false);
    for (const chain of chains) chain.apply(frame, t, camera);
  }
  return { reset, apply };
}
