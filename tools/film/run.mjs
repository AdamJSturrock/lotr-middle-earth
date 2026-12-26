#!/usr/bin/env node
/**
 * Scores the live scene against the film clip, shot by shot. See tools/film/README.md.
 *
 *   npm run dev                       # in another terminal
 *   npm run film:match                # every shot
 *   npm run film:match -- --shots 2,5 # some shots
 *
 * --out DIR (output/film)  --base URL (http://localhost:3055)  --clip FILE  --count 50000  --width 1920
 * --reuse  score the renders already in DIR     --faces  also compare faces with MediaPipe
 * --python python3         --chrome PATH
 */
import { spawnSync } from 'node:child_process';
import { existsSync, mkdirSync, renameSync, rmSync, writeFileSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { captureJob, samplePlan } from './plan.mjs';

const here = dirname(fileURLToPath(import.meta.url)), root = resolve(here, '../..');
const option = (name, fallback) => {
  const i = process.argv.indexOf('--' + name);
  return i < 0 ? fallback : process.argv[i + 1];
};
const flag = (name) => process.argv.includes('--' + name);
const run = (command, args) => {
  const { status, error } = spawnSync(command, args, { cwd: root, stdio: 'inherit' });
  if (error) throw error;
  if (status) process.exit(status);
};

const out = resolve(option('out', join(root, 'output/film')));
const only = option('shots')?.split(',').map(Number);
if (only?.some((n) => !Number.isInteger(n) || n < 1 || n > 12)) throw new Error('--shots takes numbers from 1 to 12, such as 2,5');
const python = option('python', 'python3');
mkdirSync(out, { recursive: true });

// The clip stays out of git. Use the local copy, or fetch the one the lab itself plays.
let clip = option('clip', join(root, 'public/crossing/lotr-compare-hd.mp4'));
if (!existsSync(clip)) {
  if (option('clip')) throw new Error('No film clip at ' + clip);
  clip = join(out, 'lotr-compare-hd.mp4');
  if (!existsSync(clip)) {
    const cdn = (process.env.NEXT_PUBLIC_ASSET_BASE_URL || 'https://assets.shardsofstone.com').replace(/\/+$/, '');
    console.log('fetching the comparison clip');
    const response = await fetch(cdn + '/crossing/lotr-compare-hd.mp4');
    if (!response.ok) throw new Error('Could not fetch the clip: HTTP ' + response.status);
    writeFileSync(clip + '.part', Buffer.from(await response.arrayBuffer()));
    renameSync(clip + '.part', clip);
  }
}

if (!flag('reuse')) {
  const plan = samplePlan({ only });
  // Never score a frame left over from another run, and never clear a folder this tool did not make.
  if (!existsSync(join(out, 'plan.json')) && ['renders', 'frames'].some((dir) => existsSync(join(out, dir)))) {
    throw new Error(out + ' has its own renders or frames folder. Choose another --out.');
  }
  for (const dir of ['renders', 'frames']) rmSync(join(out, dir), { recursive: true, force: true });
  rmSync(join(out, 'faces.json'), { force: true });
  writeFileSync(join(out, 'plan.json'), JSON.stringify(plan, null, 1));
  const job = join(out, 'job.json');
  writeFileSync(job, JSON.stringify(captureJob(plan, { width: Number(option('width', 1920)), count: Number(option('count', 50000)) }), null, 1));
  const chrome = option('chrome');
  run(process.execPath, ['tools/crossing/captureWeather.mjs', '--base', option('base', 'http://localhost:3055'),
    '--job', job, '--out', join(out, 'renders'), ...(chrome ? ['--chrome', chrome] : [])]);
} else if (!existsSync(join(out, 'plan.json'))) throw new Error('Nothing to reuse in ' + out);

run(python, [join(here, 'match.py'), 'frames', out, clip]);
if (flag('faces')) run(python, [join(here, 'faces.py'), 'compare', out]);
run(python, [join(here, 'match.py'), 'score', out]);
