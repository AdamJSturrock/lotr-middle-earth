import { readFileSync, writeFileSync } from 'node:fs';
import { parseArgs } from 'node:util';
import { parseFaceCaptureCsv } from '../../public/crossing/musterFaceCapture.mjs';

const usage = `Usage: node tools/crossing/convertMusterFace.mjs --actor <saruman|grima> [options] <capture.csv|->
  --fps <rate>       Non-drop timecode frame rate (default 60)
  --start <seconds>  Place the first sample here (default 0 for timecode, original time for seconds)
  --out <file>       Create a new JSON file (default stdout)
Use - to read CSV from stdin.`;

function numberOption(value, flag) {
  if (value === undefined) return undefined;
  if (!/^(?:\d+(?:\.\d*)?|\.\d+)$/.test(value.trim())) {
    throw new Error(flag + ' expects a nonnegative decimal number.');
  }
  return Number(value);
}

function main() {
  const { values, positionals } = parseArgs({
    allowPositionals: true,
    options: {
      actor: { type: 'string' },
      fps: { type: 'string' },
      start: { type: 'string' },
      out: { type: 'string', short: 'o' },
      help: { type: 'boolean', short: 'h' },
    },
  });
  if (values.help) return console.log(usage);
  if (!values.actor || positionals.length !== 1) throw new Error(usage);
  const fps = numberOption(values.fps, '--fps');
  const start = numberOption(values.start, '--start');

  // As in inspectMusterHeads, read the rig's allowlist without loading WebGPU.
  const shader = readFileSync(new URL('../../public/crossing/skinShader.mjs', import.meta.url), 'utf8');
  const allowedMorphNames = shader.match(/ARKIT_52_SHAPES\s*=\s*\[([^\]]+)\]/)?.[1].match(/(?<=['"])\w+(?=['"])/g);
  if (!allowedMorphNames?.length) throw new Error('Cannot read the Muster morph definitions.');

  const csv = readFileSync(positionals[0] === '-' ? 0 : positionals[0], 'utf8');
  const data = parseFaceCaptureCsv(csv, { actor: values.actor, allowedMorphNames, fps, start });
  const json = JSON.stringify(data) + '\n';
  if (values.out === undefined || values.out === '-') process.stdout.write(json);
  else writeFileSync(values.out, json, { flag: 'wx' });
}

try {
  main();
} catch (error) {
  console.error(error.message);
  process.exitCode = 1;
}
