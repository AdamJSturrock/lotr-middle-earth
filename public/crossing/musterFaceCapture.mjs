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
