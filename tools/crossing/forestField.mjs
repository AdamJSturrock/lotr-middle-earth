#!/usr/bin/env node
/**
 * Pictures, timings and the parity check of the forest field in the real Middle-earth page.
 *
 *   PAGES_BUILD=1 npx next build     (once; only the React side is read from it)
 *   heavy run <name> gpu -- node tools/crossing/forestField.mjs --label after --out DIR [--check] [--time]
 *
 * Serves the Pages export in out/ with public/crossing and public/vendor read live (or `--crossing DIR` for another
 * copy of the engine), so a branch's engine runs without Next. The page's frames are held and stepped by hand for
 * the pictures; timings run on real frames with no frame cap.
 *
 *   --label NAME     file names end in -NAME.png
 *   --query "a=b"    added to every page address (for example forest=cards)
 *   --views a,b      a subset of: fangorn-500, fangorn-5km, mirkwood-500, mirkwood-5km, horizon, valley, muster
 *   --check          block search against every-tree search at each continent view
 *   --time           frame time, the field's GPU find time and the woods' CPU time at each continent view
 *   --diag           frame time with parts of the field turned off, at each continent view
 *   --merge4         also pictures and checks of the continent views with trees merging below 4 px
 */
import { createServer } from 'node:http';
import { createReadStream, existsSync, mkdirSync, readFileSync, statSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { extname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import puppeteer from 'puppeteer-core';
import { sampleMiddleEarth, WORLD_KM_TO_M } from '../../public/crossing/middleEarthTerrain.mjs';

const args = process.argv.slice(2);
const opt = (name, fallback) => { const i = args.indexOf('--' + name); return i >= 0 && args[i + 1] ? args[i + 1] : fallback; };
const repo = resolve(fileURLToPath(new URL('../..', import.meta.url)));
const label = opt('label', 'after');
const out = resolve(opt('out', join(repo, 'output/forest-field')));
const crossing = resolve(opt('crossing', join(repo, 'public/crossing')));
const site = resolve(opt('site', join(repo, 'out')));
const query = opt('query', '');
const [width, height] = opt('size', '1600x900').split('x').map(Number);
mkdirSync(out, { recursive: true });
if (!existsSync(join(site, 'index.html'))) throw new Error('Build the Pages export first: PAGES_BUILD=1 npx next build');

// ------------------------------------------------------------------ the views
const ground = (x, z) => sampleMiddleEarth(x, z, {}).y;
/** The heading with the most forest between 2 and 20 km, so the views look into the wood. */
function woodiest(x, z) {
  let best = 0, yaw = 0;
  for (let k = 0; k < 24; k++) {
    const a = k / 24 * Math.PI * 2;
    let f = 0;
    for (let d = 2000; d <= 20000; d += 1500) f += sampleMiddleEarth(x + Math.cos(a) * d, z + Math.sin(a) * d, {}).forest;
    if (f > best) { best = f; yaw = a; }
  }
  return yaw;
}
function overhead(ax, az, up, pitchDeg) {
  const x = ax * WORLD_KM_TO_M, z = az * WORLD_KM_TO_M, yaw = woodiest(x, z), y = ground(x, z) + up;
  const pitch = pitchDeg * Math.PI / 180, far = 1000;
  return { pos: [x, y, z], look: [x + Math.cos(yaw) * Math.cos(pitch) * far, y + Math.sin(pitch) * far, z + Math.sin(yaw) * Math.cos(pitch) * far] };
}
const VIEWS = {
  'fangorn-500': { camera: overhead(68, -79, 500, -12) },
  'fangorn-5km': { camera: overhead(68, -79, 5000, -32) },
  'mirkwood-500': { camera: overhead(402, -520, 500, -12) },
  'mirkwood-5km': { camera: overhead(402, -520, 5000, -32) },
  // A hilltop in the Mountains of Mirkwood, with wood on every side.
  horizon: { camera: overhead(426, -600, 45, -2.5) },
  valley: { place: 'isengard' },
  muster: { film: 47 },
};
const chosen = opt('views', Object.keys(VIEWS).join(',')).split(',');

// ----------------------------------------------------------------- the server
const types = { '.html': 'text/html', '.mjs': 'text/javascript', '.js': 'text/javascript', '.json': 'application/json',
  '.webp': 'image/webp', '.png': 'image/png', '.css': 'text/css', '.wasm': 'application/wasm', '.txt': 'text/plain', '.svg': 'image/svg+xml' };
const BASE = '/lotr-middle-earth';
const server = createServer((req, res) => {
  let name = decodeURIComponent(new URL(req.url, 'http://x').pathname);
  if (!name.startsWith(BASE)) { res.writeHead(302, { location: BASE + '/' }).end(); return; }
  name = name.slice(BASE.length) || '/';
  let file;
  if (name.startsWith('/crossing/')) file = join(crossing, name.slice('/crossing/'.length));
  else if (name.startsWith('/vendor/')) file = join(repo, 'public', name);
  else file = join(site, name.endsWith('/') ? name + 'index.html' : name);
  if (!existsSync(file) || statSync(file).isDirectory()) { res.writeHead(404).end(); return; }
  const headers = { 'content-type': types[extname(file)] ?? 'application/octet-stream', 'cache-control': 'no-store' };
  if (name === '/crossing/army.mjs') {
    // Hand the page's camera and renderer to the capture, as tools/crossing/captureWeather.mjs does.
    const hook = 'window.__crossingArmyDebug = debug;';
    const body = readFileSync(file, 'utf8').replace(hook,
      'window.__cam = camera; window.__renderer = renderer; window.__world = () => dressed?.getWorldState?.(); ' + hook);
    res.writeHead(200, headers).end(body);
    return;
  }
  res.writeHead(200, headers);
  createReadStream(file).pipe(res);
});
await new Promise((done) => server.listen(0, '127.0.0.1', done));
const origin = `http://127.0.0.1:${server.address().port}${BASE}/`;

/** Runs in the page before its scripts: frames wait until the capture steps them. */
function instrument() {
  const real = window.requestAnimationFrame.bind(window), cancel = window.cancelAnimationFrame.bind(window);
  const lab = window.__lab = { held: false, queue: new Map(), clock: 0, id: 1e6, frames: [], last: 0 };
  window.requestAnimationFrame = (cb) => {
    // Every loop on the page gets the same time in one frame: count frames, not callbacks.
    // While timing, the camera turns a little each frame, as in flight, so the
    // single trees' sweep runs every frame as it does when flying.
    if (!lab.held) return real((t) => {
      if (t !== lab.last) {
        if (lab.last) lab.frames.push(t - lab.last);
        lab.last = t;
        if (lab.spin && window.__cam) window.__cam.rotateOnWorldAxis(lab.axis ??= new window.__cam.up.constructor(0, 1, 0), lab.spin * (lab.frames.length % 240 < 120 ? 1 : -1));
      }
      lab.clock = t;
      cb(t);
    });
    lab.queue.set(++lab.id, cb);
    return lab.id;
  };
  window.cancelAnimationFrame = (id) => { if (!lab.queue.delete(id)) cancel(id); };
  let debug;
  Object.defineProperty(window, '__crossingArmyDebug', { configurable: true, get: () => debug, set(value) { debug = value; lab.held = true; } });
  lab.tick = (dt) => {
    lab.clock += dt * 1000;
    const due = [...lab.queue.values()];
    lab.queue.clear();
    for (const cb of due) cb(lab.clock);
  };
  lab.step = async (frames, dt, shoot) => {
    for (let i = 0; i < frames; i++) {
      lab.tick(dt);
      if (shoot && i === frames - 1) return document.querySelector('canvas').toDataURL('image/png');
      await new Promise((done) => setTimeout(done, 4));
    }
    return null;
  };
  lab.release = () => {
    lab.held = false;
    lab.frames.length = 0;
    lab.last = 0;
    const due = [...lab.queue.values()];
    lab.queue.clear();
    for (const cb of due) window.requestAnimationFrame(cb);
  };
  // The field times its passes with timestamps; make sure the device has them.
  const request = GPUAdapter.prototype.requestDevice;
  GPUAdapter.prototype.requestDevice = function (desc = {}) {
    const features = new Set(desc.requiredFeatures ?? []);
    if (this.features.has('timestamp-query')) features.add('timestamp-query');
    return request.call(this, { ...desc, requiredFeatures: [...features] });
  };
}

const median = (list) => { const s = [...list].sort((a, b) => a - b); return s.length ? s[s.length >> 1] : NaN; };
const mean = (list) => list.length ? list.reduce((a, b) => a + b, 0) / list.length : NaN;
const round = (x, d = 2) => Math.round(x * 10 ** d) / 10 ** d;

const browser = await puppeteer.launch({
  executablePath: process.env.CHROME_PATH || '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome',
  headless: true, userDataDir: join(tmpdir(), 'lotr-forest-field-profile'), protocolTimeout: 900000, timeout: 180000,
  defaultViewport: { width, height, deviceScaleFactor: 1 },
  args: ['--enable-unsafe-webgpu', '--enable-webgpu-developer-features', '--use-angle=metal', '--hide-scrollbars',
    '--disable-background-timer-throttling', '--disable-renderer-backgrounding', '--mute-audio',
    '--disable-gpu-vsync', '--disable-frame-rate-limit', '--disable-dawn-features=timestamp_quantization'],
});
const log = [];
const results = { label, query, views: {} };
let failed = false;
try {
  const page = await browser.newPage();
  page.on('console', (m) => { if (['error', 'warn', 'warning'].includes(m.type())) log.push(m.type() + ': ' + m.text().slice(0, 600)); });
  page.on('pageerror', (e) => { log.push('pageerror: ' + String(e.message).slice(0, 600)); });
  await page.evaluateOnNewDocument(instrument);
  const began = Date.now();
  await page.goto(origin + '?size=native&mode=world&place=isengard' + (query ? '&' + query : ''), { waitUntil: 'domcontentloaded', timeout: 120000 });
  await page.waitForFunction(() => window.__crossingArmyDebug && window.__musterEnv && window.__cam, { timeout: 300000, polling: 250 });
  await new Promise((r) => setTimeout(r, 3000));
  console.log('ready after', Math.round((Date.now() - began) / 1000), 's; adapter',
    await page.evaluate(async () => { const { info } = await navigator.gpu.requestAdapter(); return info.vendor + ' ' + info.architecture; }));
  await page.evaluate(() => { window.__musterEnv({ hour: 11, cycle: false }); window.__musterWeather?.({ mode: 'off' }); });

  const settle = async (rounds = 14, frames = 8) => {
    const half = Math.ceil(rounds / 2);
    for (let i = 0; i < half; i++) {
      await page.evaluate((n) => window.__lab.step(n, 1 / 60), frames);
      await new Promise((r) => setTimeout(r, 350));
    }
    for (let i = 0; i < 120; i++) {
      await page.evaluate(() => window.__lab.step(1, 0));
      if (i > 3 && !(await page.evaluate(() => window.__world?.()?.streaming))) break;
      await new Promise((r) => setTimeout(r, 500));
    }
    for (let i = half; i < rounds; i++) {
      await page.evaluate((n) => window.__lab.step(n, 1 / 60), frames);
      await new Promise((r) => setTimeout(r, 120));
    }
  };
  const pose = async ({ camera, place, film }) => {
    if (film !== undefined) await page.evaluate((t) => window.__musterSeek(t), film);
    if (place) await page.evaluate((id) => window.__musterWorldPlace(id), place);
    if (camera) await page.evaluate(({ pos, look }) => { const c = window.__cam; c.position.fromArray(pos); c.lookAt(...look); c.updateMatrixWorld(); }, camera);
  };
  const woods = () => page.evaluate(async () => {
    const f = window.__forestField;
    if (!f) return null;
    await f.field.counts();
    return f.stats();
  });

  // The muster film last: it leaves the free camera.
  const order = chosen.filter((v) => v !== 'muster').concat(chosen.includes('muster') ? ['muster'] : []);
  for (const name of order) {
    const view = VIEWS[name];
    await pose(view);
    // Pose again after the first frames: a place jump animates the camera.
    await settle(view.film !== undefined ? 4 : 10);
    if (view.camera) { await pose(view); await settle(6); }
    const shot = await page.evaluate(() => window.__lab.step(2, 1 / 60, true));
    const file = join(out, `${name}-${label}.png`);
    writeFileSync(file, Buffer.from(shot.slice(shot.indexOf(',') + 1), 'base64'));
    const entry = results.views[name] = { picture: file, camera: view.camera ?? null, field: await woods() };
    console.log('saved', file, entry.field ? JSON.stringify({ drawn: entry.field.drawn, inView: entry.field.inView, blocks: entry.field.blocks, full: entry.field.full }) : '');
    if (!view.camera) continue;
    if (args.includes('--check')) {
      const r = await page.evaluate(async () => {
        const f = window.__forestField;
        if (!f) return null;
        const c = await f.field.check();
        return c && { same: c.same, blocks: c.blocks.lists.join(','), every: c.every.lists.join(','), inView: [c.blocks.inView, c.every.inView] };
      });
      entry.check = r;
      if (r) { console.log('check', name, r.same ? 'same' : 'DIFFERENT', r.inView.join(' / '), '|', r.blocks); failed ||= !r.same; }
    }
    // Real frames with no frame cap, the camera turning a little each frame.
    const timeIt = async (setup) => {
      await page.evaluate((code) => {
        new Function(code)();
        window.__lab.spin = 0.0006;
        window.__lab.release();
      }, setup);
      await new Promise((r) => setTimeout(r, 3000));
      await page.evaluate(() => { window.__lab.frames.length = 0; window.__forestField?.field.clearTimes(); window.__regionalWoods?.clearTimes(); });
      await new Promise((r) => setTimeout(r, 5000));
      // Frame time as players get it; then the field's own passes, timed one by one.
      const frames = await page.evaluate(() => window.__lab.frames.slice());
      const timers = await page.evaluate(() => { const f = window.__forestField?.field; if (!f || f.timing) return false; f.timing = true; f.clearTimes(); return true; });
      if (timers) await new Promise((r) => setTimeout(r, 2500));
      const t = await page.evaluate(async (off) => {
        const f = window.__forestField;
        if (f) await f.field.counts();
        const field = f?.stats() ?? null;
        if (f && off) f.field.timing = false;
        const woods = window.__regionalWoods?.stats() ?? null;
        window.__lab.held = true;
        window.__lab.spin = 0;
        return { field, woods };
      }, timers);
      t.frames = frames;
      await new Promise((r) => setTimeout(r, 500));
      return {
        frames: t.frames.length, frameMs: round(mean(t.frames)), medianMs: round(median(t.frames)),
        fieldGpuMs: t.field ? round(t.field.computeMs, 3) : 0, fieldSamples: t.field?.samples ?? 0, fieldCpuMs: t.field ? round(t.field.cpuMs, 3) : 0,
        drawn: t.field?.drawn ?? 0, woodsCpuMs: t.woods ? round(t.woods.cpuMs, 3) : null, nearTrees: t.woods?.trees ?? null, groves: t.woods?.groves ?? null,
      };
    };
    if (args.includes('--time')) {
      // The field and the grove cards in the same page, in turn, so both are timed under the same load.
      const both = await page.evaluate(() => typeof window.__regionalWoods?.setMode === 'function' && !!window.__forestField);
      if (!both) {
        entry.time = await timeIt('');
        console.log('time', name, JSON.stringify(entry.time));
      } else {
        const runs = { field: [], cards: [] };
        for (const mode of ['field', 'cards', 'cards', 'field']) {
          await page.evaluate((m) => window.__regionalWoods.setMode(m), mode);
          await settle(6);
          const t = await timeIt('');
          runs[mode].push(t);
          console.log('time', name, mode, JSON.stringify(t));
        }
        await page.evaluate(() => window.__regionalWoods.setMode('field'));
        await settle(6);
        const mid = (list, key) => round(median(list.map((t) => t[key])), 3);
        entry.time = {
          fieldFrameMs: mid(runs.field, 'frameMs'), cardsFrameMs: mid(runs.cards, 'frameMs'),
          fieldGpuMs: mid(runs.field, 'fieldGpuMs'), drawn: mid(runs.field, 'drawn'),
          cardsWoodsCpuMs: mid(runs.cards, 'woodsCpuMs'), fieldWoodsCpuMs: mid(runs.field, 'woodsCpuMs'), runs,
        };
        console.log('time', name, 'both', JSON.stringify({ ...entry.time, runs: undefined }));
      }
    }
    if (args.includes('--diag') && (await page.evaluate(() => !!window.__forestField))) {
      const f = 'const f = window.__forestField; ';
      const all = 'for (let l = 0; l < 5; l++) f.field.showLevel(l, true); f.enable(true); f.field.timing = false; f.tune({ minPx: 2.6, reachM: 48000 }); ';
      const variants = {
        field: all, drawNone: all + 'for (let l = 0; l < 5; l++) f.field.showLevel(l, false);',
        noCone: all + 'f.field.showLevel(4, false);', noCrown: all + 'f.field.showLevel(3, false);',
        off: all + 'f.enable(false);', merge4px: all + 'f.tune({ minPx: 4 });',
      };
      entry.diag = {};
      for (const [key, code] of Object.entries(variants)) {
        entry.diag[key] = await timeIt(f + code);
        console.log('diag', name, key, JSON.stringify(entry.diag[key]));
      }
      await page.evaluate((code) => { new Function(code)(); }, f + variants.field);
    }
  }
  if (args.includes('--merge4') && (await page.evaluate(() => !!window.__forestField))) {
    await page.evaluate(() => window.__forestField.tune({ minPx: 4 }));
    for (const name of order.filter((v) => VIEWS[v].camera)) {
      await pose(VIEWS[name]);
      await settle(8);
      const shot = await page.evaluate(() => window.__lab.step(2, 1 / 60, true));
      const file = join(out, `${name}-${label}-merge4.png`);
      writeFileSync(file, Buffer.from(shot.slice(shot.indexOf(',') + 1), 'base64'));
      const c = await page.evaluate(async () => { const r = await window.__forestField.field.check(); return r && { same: r.same, inView: [r.blocks.inView, r.every.inView], drawn: r.blocks.drawn }; });
      results.views[name].merge4 = { picture: file, check: c };
      console.log('merge4', name, file, JSON.stringify(c));
      failed ||= c && !c.same;
    }
    await page.evaluate(() => window.__forestField.tune({ minPx: 2.6 }));
  }
} catch (error) {
  failed = true;
  console.error(error);
} finally {
  await browser.close();
  server.close();
}
const unique = [...new Set(log)];
results.console = unique;
writeFileSync(join(out, `forest-field-${label}.json`), JSON.stringify(results, null, 1));
console.log(unique.length ? 'console:\n' + unique.slice(0, 30).join('\n') : 'console clean');
process.exit(failed ? 1 : 0);
