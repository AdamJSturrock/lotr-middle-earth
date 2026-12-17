import { normalizeArkitKey } from './musterLipRig.mjs';
import { parsePerformance } from './musterPerformance.mjs';

const TIME_COLUMNS = new Set([
  't', 'time', 'timestamp', 'timecode', 'seconds', 'sec',
  'times', 'timesec', 'timeseconds', 'timestamps', 'timestampseconds',
]);

// Read a record at a time. Quoted metadata can contain commas, doubled
// quotes and line breaks, even though we only keep the numeric channels.
function* csvRows(csv) {
  const text = csv.replace(/^\uFEFF/, '').replace(/\r\n?/g, '\n');
  let i = 0;
  while (i < text.length) {
    const row = [];
    const begin = i;
    for (;;) {
      while (text[i] === ' ' || text[i] === '\t') i++;
      let value = '';
      if (text[i] === '"') {
        i++;
        for (;;) {
          const end = text.indexOf('"', i);
          if (end < 0) throw new Error('Unclosed quoted CSV field at offset ' + i);
          value += text.slice(i, end);
          i = end + 1;
          if (text[i] !== '"') break;
          value += '"';
          i++;
        }
        while (text[i] === ' ' || text[i] === '\t') i++;
        if (i < text.length && text[i] !== ',' && text[i] !== '\n') {
          throw new Error('Unexpected text after quoted CSV field at offset ' + i);
        }
      } else {
        const start = i;
        while (i < text.length && text[i] !== ',' && text[i] !== '\n') {
          if (text[i] === '"') throw new Error('Unexpected CSV quote at offset ' + i);
          i++;
        }
        value = text.slice(start, i);
      }
      row.push(value.trim());
      if (text[i] !== ',') break;
      i++;
    }
    if (row.length > 1 || text.slice(begin, i).trim()) yield row;
    i++;
  }
}

function decimal(value, label) {
  if (!/^[+-]?(?:\d+(?:\.\d*)?|\.\d+)(?:e[+-]?\d+)?$/i.test(value) || !Number.isFinite(Number(value))) {
    throw new Error(label + ' must be a finite decimal number.');
  }
  return Number(value);
}

// Non-drop timecode uses nominal frame labels even at rates like 29.97.
// Subtract frame numbers before dividing to avoid cancellation at large hours.
function frameNumber(value, fps, label) {
  const match = /^(\d{2}):([0-5]\d):([0-5]\d):(\d{2}(?:\.\d+)?)$/.exec(value);
  const rate = Math.round(fps);
  if (!match || Number(match[1]) > 23 || Number(match[4]) >= rate) {
    throw new Error(label + ' needs HH:mm:ss:ff timecode at ' + fps + ' fps.');
  }
  const [h, m, s, f] = match.slice(1).map(Number);
  return ((h * 60 + m) * 60 + s) * rate + f;
}

/**
 * Convert local ARKit / Live Link Face CSV to serializable performance data.
 * Pass the same allowedMorphNames as parsePerformance. Numeric seconds are
 * absolute, timecodes start at zero, and start places either first sample.
 * @param {string} csv
 * @param {{actor: string, allowedMorphNames: Iterable<string>, fps?: number, start?: number}} options
 */
export function parseFaceCaptureCsv(csv, { actor, allowedMorphNames, fps = 60, start }) {
  if (!Number.isFinite(fps) || fps < 1) throw new Error('FPS must be at least 1.');
  if (start !== undefined && (!Number.isFinite(start) || start < 0)) {
    throw new Error('Start must be a nonnegative time in seconds.');
  }
  const names = new Map();
  for (const name of allowedMorphNames) {
    if (!Object.hasOwn(Object.prototype, name)) names.set(normalizeArkitKey(name), name);
  }
  const rows = csvRows(csv);
  const header = rows.next().value;
  if (!header) throw new Error('Missing CSV header.');
  const columns = new Map();
  for (const [index, field] of header.entries()) {
    const key = normalizeArkitKey(field);
    let name = names.get(key);
    if (TIME_COLUMNS.has(key)) name = 't';
    if (key === 'confidence' || key === 'trackingconfidence') name = 'confidence';
    if (!name) continue;
    if (columns.has(name)) throw new Error('Duplicate CSV column for ' + name);
    columns.set(name, index);
  }
  const time = columns.get('t');
  const confidence = columns.get('confidence');
  if (time === undefined) throw new Error('Include a timecode or seconds column.');
  columns.delete('t');
  columns.delete('confidence');
  if (!columns.size) throw new Error('Include a recognised facial shape column.');

  const frames = [];
  let timecode, first;
  for (const row of rows) {
    const label = 'Frame ' + (frames.length + 1);
    if (row.length !== header.length) throw new Error(label + ' needs ' + header.length + ' CSV fields.');
    const stamp = row[time];
    timecode ??= stamp.includes(':');
    const raw = timecode ? frameNumber(stamp, fps, label) : decimal(stamp, label + ' time');
    if (raw < 0) throw new Error(label + ' needs a nonnegative time.');
    first ??= raw;
    const t = timecode ? (start ?? 0) + (raw - first) / fps
      : start === undefined ? raw : start + (raw - first);
    const weights = {};
    for (const [name, index] of columns) {
      // Blank means untracked. Explicit zero must override the dialogue pose.
      if (row[index] !== '') weights[name] = decimal(row[index], label + ' weight ' + name);
    }
    frames.push({
      t,
      weights,
      confidence: confidence === undefined ? 1 : decimal(row[confidence], label + ' confidence'),
    });
  }

  // The playback contract owns actor, ordering, range and channel checks.
  const data = { actor, frames };
  parsePerformance(data, names.values());
  return data;
}

const clamp = x => Math.max(0, Math.min(1, x));
const round = x => Math.round(x * 10000) / 10000;
const distance = (a, b) => Math.hypot(a[0] - b[0], a[1] - b[1]);
const midpoint = (a, b) => [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2];
const sides = ['Right', 'Left']; // unmirrored image order, actor's own sides

// Vision's yaw in this clip is quantised in 45-degree steps. Estimate
// continuous motion from the nose and temples in the unrolled eye frame.
// The two temple endpoints stay above the moving jaw. Eye centres come
// from the canthi, so neither a blink nor a glance rotates the head.
function measureHead({ face, width, height }, a, b, span) {
  const { jaw, nose, confidence } = face;
  if (jaw?.length !== 17 || ![width, height, confidence].every(Number.isFinite) ||
      width <= 0 || height <= 0 || confidence <= 0 || confidence > 1 ||
      ![jaw[0], jaw[16]].every(p => Array.isArray(p) && p.length === 2 && p.every(Number.isFinite))) return;
  const [x, y] = midpoint(a, b);
  const temple = midpoint(jaw[0], jaw[16]);
  const base = midpoint(nose[2], nose[6]);
  const dx = (base[0] + nose[4][0]) / 2 - temple[0];
  const dy = (base[1] + nose[4][1]) / 2 - temple[1];
  const roll = Math.atan2(b[1] - a[1], b[0] - a[0]);
  // Weak perspective. Approximate nose-to-temple depth in eye spans.
  // The projected span shortens on turns. Correct for that before
  // measuring a nod so a sideways glance does not lower the head.
  const depth = 1.4 * span;
  const yaw = Math.atan((dx * Math.cos(roll) + dy * Math.sin(roll)) / depth);
  const pitch = (dy * Math.cos(roll) - dx * Math.sin(roll)) * Math.cos(yaw) / depth;
  const breadth = distance(jaw[0], jaw[16]) / span;
  if (x < 0 || x > width || y < 0 || y > height || span > width ||
      breadth < 1.5 || breadth > 3.5 || Math.abs(roll) > 0.8) return;
  // Use the original detector confidence. Distant lips are hard to read
  // even when both eyes are well resolved. Strong profiles are less stable.
  const quality = confidence * clamp(span / 42) * clamp(1.6 - Math.abs(yaw));
  return { x, y, span, roll, yaw, pitch, confidence: quality };
}

function median(values) {
  values.sort((a, b) => a - b);
  const i = values.length >> 1;
  return values.length % 2 ? values[i] : (values[i - 1] + values[i]) / 2;
}

// Robust local linear fit. A median pairwise slope preserves a camera pan
// even at the ends of a shot. Suppress isolated detector jumps relative
// to the fitted line. A missing detection breaks the window in both directions.
function headTrack(group) {
  const smooth = group.map(({ pose, frame }, index) => {
    if (!pose) return;
    const window = [[0, pose]];
    for (const sign of [-1, 1]) {
      for (let n = 1; n <= 3; n++) {
        const k = n * sign, item = group[index + k];
        if (!item?.pose || item.frame !== frame + k) break;
        window.push([k, item.pose]);
      }
    }
    function fit(key, tolerance, radius = 3) {
      const points = window.filter(([k]) => Math.abs(k) <= radius);
      if (points.length < 3) return pose[key];
      const slopes = [];
      for (const [t, a] of points) {
        for (const [u, b] of points) {
          if (t < u) slopes.push((b[key] - a[key]) / (u - t));
        }
      }
      const slope = median(slopes);
      const centre = median(points.map(([t, p]) => p[key] - t * slope));
      let total = 0, sum = 0;
      for (const [t, p] of points) {
        const value = p[key] - t * slope;
        const residual = (value - centre) / tolerance;
        const weight = (radius + 1 - Math.abs(t)) * p.confidence / (1 + residual * residual);
        total += weight;
        sum += weight * value;
      }
      return total ? sum / total : centre;
    }
    const tolerance = Math.max(1, 0.018 * pose.span);
    const x = fit('x', tolerance, 2), y = fit('y', tolerance, 2);
    const span = fit('span', tolerance), roll = fit('roll', 0.025);
    return {
      x, y, span, roll, yaw: fit('yaw', 0.04), pitch: fit('pitch', 0.04),
      jitter: Math.max(Math.hypot(x - pose.x, y - pose.y) / pose.span,
        Math.abs(span / pose.span - 1), Math.abs(roll - pose.roll)),
      confidence: fit('confidence', 0.15),
    };
  });
  const valid = smooth.filter(Boolean);
  if (!valid.length) return [];
  const yaw = median(valid.map(p => p.yaw)), pitch = median(valid.map(p => p.pitch));
  // Lower the entire shot's influence when tracking is unstable, without
  // pulsing on individual frames or penalising a clean sustained turn.
  const stability = 1 / (1 + (median(valid.map(p => p.jitter)) / 0.04) ** 2);
  // Absolute top-left source coordinates, eye distance in fractions of
  // frame width. Radians: absolute clockwise roll, shot-relative yaw to
  // screen-right and pitch down. Keep sub-pixel precision for close-ups.
  const unit = n => Math.round(n * 1e6) / 1e6;
  return smooth.map((p, i) => p && ({
    x: unit(p.x / group[i].width), y: unit(p.y / group[i].height), span: unit(p.span / group[i].width),
    roll: unit(p.roll), yaw: unit(p.yaw - yaw), pitch: unit(p.pitch - pitch),
    confidence: round(stability * p.confidence),
  }));
}

// Express both pupils in the same unrolled image axes, in fractions of
// their respective eye widths. The inner-to-outer vectors point in opposite
// directions on the two sides, so do not use those vectors as the axes.
function measurePupils({ eyes, pupils }, a, b, span) {
  const cos = (b[0] - a[0]) / span, sin = (b[1] - a[1]) / span;
  const pair = [];
  for (const [j, centre] of [a, b].entries()) {
    const eye = eyes[j], pupil = pupils?.[j]?.[0];
    if (!Array.isArray(pupil) || pupil.length !== 2 || !pupil.every(Number.isFinite)) return;
    const w = distance(eye[0], eye[3]);
    const down = ([x, y]) => (y - centre[1]) * cos - (x - centre[0]) * sin;
    const top = down(midpoint(eye[1], eye[2])), bottom = down(midpoint(eye[4], eye[5]));
    const px = ((pupil[0] - centre[0]) * cos + (pupil[1] - centre[1]) * sin) / w;
    const py = down(pupil);
    // A blink or partly occluded pupil invalidates the binocular sample.
    if (w < 14 || bottom - top < Math.max(2.5, w * 0.12) || Math.abs(px) > 0.28 ||
        py < top || py > bottom) return;
    pair.push([px, -py / w]);
  }
  const [x, y] = midpoint(pair[0], pair[1]);
  const dx = pair[0][0] - pair[1][0], dy = pair[0][1] - pair[1][1];
  if (Math.abs(dx) > 0.18 || Math.abs(dy) > 0.08) return;
  return { x, y, dx, dy };
}

function gazeTrack(group, heads, lead) {
  const pairs = group.map(({ pupils }, i) => heads[i]?.confidence >= 0.55 ? pupils : undefined);
  const valid = pairs.filter(Boolean);
  if (valid.length < 3) return [];
  // Remove the persistent vertical offset between canthi and pupil height.
  // Keep sustained horizontal looks. Reject deviations from each shot's
  // usual left/right disparity rather than forcing the eyes to be symmetric.
  const y0 = median(valid.map(p => p.y));
  const dx = median(valid.map(p => p.dx)), dy = median(valid.map(p => p.dy));
  const reliable = pairs.map(p => p && Math.abs(p.dx - dx) < 0.05 && Math.abs(p.dy - dy) < 0.03 ? p : undefined);
  return reliable.map((p, i) => {
    if (!p) return;
    let x = 2 * p.x, y = 2 * p.y, total = 2;
    for (const k of [-1, 1]) {
      const q = reliable[i + k];
      if (!q || group[i + k].frame !== group[i].frame + k) continue;
      x += q.x;
      y += q.y;
      total++;
    }
    if (total === 2) return;
    // Match the 5 mm horizontal and 3.5 mm vertical iris travel. Positive
    // x moves both pupils screen-right. Emit both opposing controls,
    // including zeroes, so a procedural look cannot reverse the capture.
    const mm = lead ? 21.2 : 22.8;
    const h = Math.max(-0.6, Math.min(0.6, x / total * mm / 5));
    const v = Math.max(-0.45, Math.min(0.45, (y / total - y0) * mm / 3.5));
    return {
      eyeLookOutLeft: h, eyeLookInRight: h, eyeLookInLeft: -h, eyeLookOutRight: -h,
      eyeLookUpLeft: v, eyeLookUpRight: v, eyeLookDownLeft: -v, eyeLookDownRight: -v,
    };
  });
}

// Vision's 76-point constellation. Each eye and eyebrow starts at the temple.
// Use the two canthi, not the pupil, so looking aside cannot drive the jaw.
function measureFace(sample) {
  const { eyes, brows, outer, inner, nose } = sample.face;
  const valid = (p, count) => Array.isArray(p) && p.length === count &&
    p.every(xy => Array.isArray(xy) && xy.length === 2 && xy.every(Number.isFinite));
  if (!valid(outer, 14) || !valid(inner, 6) || !valid(nose, 8) ||
      !Array.isArray(eyes) || !Array.isArray(brows) || eyes.length !== 2 || brows.length !== 2 ||
      ![...eyes, ...brows].every(group => valid(group, 6))) return null;
  const [a, b] = eyes.map(eye => midpoint(eye[0], eye[3]));
  const scale = distance(a, b);
  const width = distance(outer[0], outer[7]);
  if (scale < 30 || a[0] >= b[0] || width < 20 || width / scale > 1.2 ||
      width / scale < 0.4 || eyes.some(e => distance(e[0], e[3]) < 10)) return null;

  // Project onto the normal to the eye line to remove camera roll. Use
  // the middle opposing vertices, with less weight towards the corners.
  const height = ([x, y]) => ((y - a[1]) * (b[0] - a[0]) - (x - a[0]) * (b[1] - a[1])) / scale;
  const o = outer.map(height), i = inner.map(height);
  const gap = (0.7 * (i[4] - i[1]) + 0.15 * (i[5] - i[0] + i[3] - i[2])) / width;
  const m = { width: width / scale, gap: clamp(gap) };
  for (const [j, side] of sides.entries()) {
    const e = eyes[j].map(height), b = brows[j].map(height);
    const span = distance(eyes[j][0], eyes[j][3]);
    m['lid' + side] = (e[4] + e[5] - e[1] - e[2]) / (2 * span);
    m['inner' + side] = (e[3] - b[3]) / span;
    m['outer' + side] = (e[0] - b[5]) / span;
    const k = j ? 1 : -1;
    m['corner' + side] = (o[3] - o[7 * j]) / scale;
    m['upper' + side] = (height(nose[4]) - o[3 + k]) / scale;
    m['lower' + side] = (o[10 - k] - o[3]) / scale;
  }
  return { values: m, pose: measureHead(sample, a, b, scale), pupils: measurePupils(sample.face, a, b, scale) };
}

/**
 * Retarget one actor's time-ordered, unmirrored Vision observations to the
 * existing local performance format. Each camera gets its own neutral scale.
 * Keep gaps sparse so the playback contract can fall back to dialogue.
 */
export function retargetFaceLandmarks(samples, { actor, allowedMorphNames }) {
  const frames = [], shots = new Map();
  for (const sample of samples) {
    const measured = measureFace(sample);
    if (!measured) continue;
    if (!shots.has(sample.shot)) shots.set(sample.shot, []);
    shots.get(sample.shot).push({ ...sample, ...measured });
  }
  const lead = actor === 'saruman';
  for (const group of shots.values()) {
    const heads = headTrack(group);
    const gaze = gazeTrack(group, heads, lead);
    // Only smooth adjacent detections. A symmetric kernel avoids a one-frame
    // timing shift, with extra weight on closures and fast jaw motion.
    const neutral = {};
    for (const key of Object.keys(group[0].values)) {
      const ordered = group.map(s => s.values[key]).sort((a, b) => a - b);
      neutral[key] = ordered[ordered.length >> 1];
    }
    for (const [index, { t, shot, frame, confidence, values: v }] of group.entries()) {
      const get = key => {
        let sum = 0, n = 0;
        for (const offset of [-1, 1]) {
          const other = group[index + offset];
          if (other?.frame === frame + offset) {
            sum += other.values[key];
            n++;
          }
        }
        const weight = key === 'gap' || key.startsWith('lid') ? 4 : 2;
        return (v[key] * weight + sum) / (weight + n);
      };
      const delta = key => get(key) - neutral[key];
      /** @type {Record<string, number>} */
      const w = {};
      const gap = get('gap');
      // Ignore sub-pixel seams in a closed mouth. Width / max central
      // jaw displacement comes from the two supplied heads, in mm.
      const lipGapRatio = gap < 0.016 ? 0 : round(gap);
      w.jawOpen = lipGapRatio * (lead ? 43.35 / 27.58 : 48.81 / 29.56);
      w.mouthClose = 1 - lipGapRatio / 0.03;
      w.mouthPucker = -delta('width') / 0.23;
      w.browInnerUp = (delta('innerLeft') + delta('innerRight')) / 0.55;
      for (const side of sides) {
        // Retain the difference between the lead's heavy lids and the
        // follower's wide eyes without normalising away an entire reaction.
        const open = 0.5 * (neutral['lid' + side] + (lead ? 0.235 : 0.305));
        const lid = get('lid' + side);
        w['eyeBlink' + side] = (0.75 * open - lid) / (0.60 * open);
        w['eyeWide' + side] = (lid - open) / 0.12;
        w['eyeSquint' + side] = (open - lid) / 0.16;
        w['browDown' + side] = -delta('inner' + side) / 0.25;
        w['browOuterUp' + side] = delta('outer' + side) / 0.27;
        w['mouthStretch' + side] = delta('width') / 0.26;
        w['mouthSmile' + side] = delta('corner' + side) / 0.18;
        w['mouthFrown' + side] = -delta('corner' + side) / 0.18;
        w['mouthUpperUp' + side] = delta('upper' + side) / 0.16;
        w['mouthLowerDown' + side] = (delta('lower' + side) - 0.65 * delta('gap')) / 0.2;
      }
      if (gaze[index] && w.eyeBlinkLeft < 0.15 && w.eyeBlinkRight < 0.15) Object.assign(w, gaze[index]);
      for (const key in w) w[key] = round(clamp(w[key]));
      const head = heads[index];
      frames.push({ t, shot, confidence: round(confidence), lipGapRatio, weights: w, ...(head && { head }) });
    }
  }
  const data = { actor, source: 'vision-landmarks', frames };
  parsePerformance(data, allowedMorphNames);
  return data;
}

// Humanoit's UHV1 producer stores only controls that move somewhere in the
// take. L/R are anatomical. A bilateral ARKit shape spans both sides, so
// average its source regions (including the silent ones), never add them.
const speechControls = new Map();
function mapControl(target, ...sources) {
  for (const source of sources) speechControls.set(source, [target, 1 / sources.length]);
}
for (const name of ['jawOpen', 'jawLeft', 'jawRight', 'mouthLeft', 'mouthRight', 'tongueOut']) {
  mapControl(name, name);
}
mapControl('jawForward', 'jawFwd');
mapControl('cheekPuff', 'mouthCheekBlowL', 'mouthCheekBlowR');
for (const [target, stem] of [['mouthPucker', 'mouthLipsPurse'], ['mouthFunnel', 'mouthFunnel'],
  ['mouthClose', 'mouthLipsTogether']]) {
  mapControl(target, stem + 'UL', stem + 'UR', stem + 'DL', stem + 'DR');
  mapControl(target, stem + 'U', stem + 'D');
}
for (const [lip, region] of [['Upper', 'U'], ['Lower', 'D']]) {
  const stem = 'mouth' + lip + 'LipRollIn';
  mapControl('mouthRoll' + lip, stem + 'L', stem + 'R');
  mapControl('mouthRoll' + lip, 'mouthLipsRollIn' + region + 'L', 'mouthLipsRollIn' + region + 'R');
}
for (const side of ['Left', 'Right']) {
  const s = side[0];
  for (const [target, stem] of [
    ['mouthSmile', 'mouthCornerPull'], ['mouthFrown', 'mouthCornerDepress'],
    ['mouthUpperUp', 'mouthUpperLipRaise'], ['mouthLowerDown', 'mouthLowerLipDepress'],
    ['mouthStretch', 'mouthStretch'], ['mouthDimple', 'mouthDimple'], ['mouthPress', 'mouthPress'],
  ]) mapControl(target + side, stem + s);
  // Sticky corners are local contact. Driving full mouthClose with them
  // would close an open vowel. Restrict them to the corresponding lip press.
  mapControl('mouthPress' + side, 'mouthLipsSticky' + s + 'Ph1', 'mouthLipsSticky' + s + 'Ph2');
}

/**
 * Decode a local Humanoit speech solve or saved voice attachment. Only facial
 * curves cross the import boundary. The optional appended recording never
 * appears in the exported performance, including in its metadata.
 * @param {Uint8Array} bytes
 * @param {{actor:string, start?:number, blend?:number, allowedMorphNames:Iterable<string>}} options
 */
export function parseHumanoitVoice(bytes, { actor, start = 0, blend = 1, allowedMorphNames }) {
  if (!['saruman', 'grima'].includes(actor)) throw new Error('Choose saruman or grima.');
  if (!Number.isFinite(start) || start < 0) throw new Error('Start must be nonnegative seconds.');
  if (!Number.isFinite(blend) || blend < 0 || blend > 1) throw new Error('Blend must be between 0 and 1.');
  if (!(bytes instanceof Uint8Array) || bytes.length < 16) throw new Error('Incomplete UHV1 header.');
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  const samples = view.getUint32(4, true), headerBytes = view.getUint32(8, true), count = view.getUint32(12, true);
  const n = Math.floor(samples / 320); // 16 kHz mono, one control row every 20 ms
  const offset = 16 + headerBytes, end = offset + 2 * n * count;
  if (view.getUint32(0) !== 0x55485631 || !n || samples > 600 * 16000 || headerBytes > 16384 ||
      !count || count > 251 || end > bytes.length || bytes.length - end > 64 * 1024 * 1024) {
    throw new Error('Invalid or truncated UHV1 speech data.');
  }
  const names = JSON.parse(new TextDecoder('utf-8', { fatal: true }).decode(bytes.subarray(16, offset)));
  if (!Array.isArray(names) || names.length !== count || names.some(name => typeof name !== 'string' || !name)) {
    throw new Error('Invalid UHV1 controls.');
  }
  const keys = names.map(name => name.replace(/^CTRL_expressions[._]/, ''));
  if (new Set(keys).size !== count) throw new Error('Duplicate UHV1 control.');
  const allowed = new Set(allowedMorphNames);
  const columns = [];
  for (const [index, key] of keys.entries()) {
    const mapping = speechControls.get(key);
    if (mapping && allowed.has(mapping[0])) columns.push([index, ...mapping]);
  }
  if (!columns.length) throw new Error('No supported UHV1 jaw or lip controls.');
  const frames = [];
  for (let i = 0; i < n; i++) {
    // The dialogue alias mouthOpen would otherwise add a second opening
    // on top of the measured jaw. Clear procedural articulation during a
    // take, but retain untracked expression controls such as a frown.
    const weights = { jawOpen: 0, mouthOpen: 0, mouthClose: 0, mouthPucker: 0, mouthFunnel: 0,
      mouthUpperUpLeft: 0, mouthUpperUpRight: 0, mouthLowerDownLeft: 0, mouthLowerDownRight: 0 };
    for (const [index, name, gain] of columns) {
      const raw = view.getUint16(offset + 2 * (i * count + index), true);
      weights[name] = clamp((weights[name] ?? 0) + gain * raw / 65535);
    }
    // Preserve the last partial 20 ms of audio, then restore the film
    // immediately, even if the player seeks directly over the boundary.
    frames.push({ t: start + i / 50, confidence: blend, weights,
      ...(i === n - 1 && { end: start + samples / 16000 }) });
  }
  return { actor, source: 'humanoit-speech-v1', frames };
}
