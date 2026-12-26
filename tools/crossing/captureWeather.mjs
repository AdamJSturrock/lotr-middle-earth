#!/usr/bin/env node
/**
 * Repeatable stills, clips and GPU timings of the Middle-earth page.
 *
 *   node tools/crossing/captureWeather.mjs --base http://localhost:3061 --job job.json --out DIR
 *
 * The page's animation frames are held once the engine is ready and stepped by hand on a virtual clock,
 * so two builds given the same job draw the same frames. Timings run on the real clock instead and read
 * WebGPU timestamps around every pass. One page load runs every task in the job:
 *
 *   { "viewport": [1600, 900], "query": "mode=world&place=isengard", "tasks": [
 *     { "type": "still", "name": "shire", "place": "shire", "env": { "hour": 12 }, "weather": { "mode": "rain" } },
 *     { "type": "film", "name": "film-47", "t": 47 },
 *     { "type": "clip", "name": "front", "place": "edoras", "seconds": 20, "fps": 30, "weather": { "mode": "storm" } },
 *     { "type": "clip", "name": "flight", "camera": { "pos": [..], "look": [..] }, "to": { "pos": [..], "look": [..] }, "seconds": 8 },
 *     { "type": "time", "name": "shire", "place": "shire", "a": { "mode": "off" }, "b": { "mode": "rain" }, "pairs": 4 }
 *   ] }
 *
 * Timings need real frames, and those stop when the display sleeps: run them under `caffeinate -di`.
 * On a shared Mac run it through `heavy run <name> gpu -- node tools/crossing/captureWeather.mjs ...`.
 */
import { spawn } from 'node:child_process';
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import http from 'node:http';
import { loadavg, tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import puppeteer from 'puppeteer-core';

const option = (name, fallback) => {
  const i = process.argv.indexOf('--' + name);
  return i < 0 ? fallback : process.argv[i + 1];
};
const base = option('base', 'http://localhost:3055');
const out = resolve(option('out', 'output/weather'));
const job = JSON.parse(readFileSync(option('job'), 'utf8'));
const profile = option('profile', join(tmpdir(), 'lotr-weather-profile'));
const chrome = option('chrome', process.env.CHROME_PATH || '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome');
const [width, height] = job.viewport ?? [1600, 900];
mkdirSync(out, { recursive: true });

/** Runs in the page before any of its scripts. */
function instrument() {
  const real = window.requestAnimationFrame.bind(window), cancel = window.cancelAnimationFrame.bind(window);
  const lab = window.__lab = { held: false, queue: new Map(), clock: 0, id: 1e6, errors: [] };
  window.requestAnimationFrame = (cb) => {
    if (!lab.held) return real((t) => { lab.clock = t; lab.before?.(); cb(t); lab.after?.(); });
    lab.queue.set(++lab.id, cb);
    return lab.id;
  };
  window.cancelAnimationFrame = (id) => { if (!lab.queue.delete(id)) cancel(id); };
  // Hold from the very first animated frame, so the free camera's clock starts at the same place every time.
  let debug;
  Object.defineProperty(window, '__crossingArmyDebug', {
    configurable: true, get: () => debug, set(value) { debug = value; lab.held = true; },
  });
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
      // Give workers and loaders a turn. A timer, not a frame: frames stop when the Mac's display sleeps.
      await new Promise((done) => setTimeout(done, 4));
    }
    return null;
  };
  lab.release = () => {
    lab.held = false;
    const due = [...lab.queue.values()];
    lab.queue.clear();
    for (const cb of due) window.requestAnimationFrame(cb);
  };

  // Timestamps around every pass on the renderer's device.
  const size = 256;
  const request = GPUAdapter.prototype.requestDevice;
  GPUAdapter.prototype.requestDevice = async function (desc = {}) {
    const features = new Set(desc.requiredFeatures ?? []);
    if (this.features.has('timestamp-query')) features.add('timestamp-query');
    const device = await request.call(this, { ...desc, requiredFeatures: [...features] });
    device.addEventListener('uncapturederror', (e) => lab.errors.push(String(e.error?.message ?? e.error).slice(0, 600)));
    if (features.has('timestamp-query')) {
      const queries = device.createQuerySet({ type: 'timestamp', count: size * 2 });
      const resolved = device.createBuffer({ size: size * 16, usage: GPUBufferUsage.QUERY_RESOLVE | GPUBufferUsage.COPY_SRC });
      device.__timer = { device, queries, resolved, labels: [] };
      lab.timer = device.__timer;
    }
    return device;
  };
  const encoders = new WeakMap();
  const create = GPUDevice.prototype.createCommandEncoder;
  GPUDevice.prototype.createCommandEncoder = function (desc) {
    const encoder = create.call(this, desc);
    encoders.set(encoder, this.__timer);
    return encoder;
  };
  for (const method of ['beginRenderPass', 'beginComputePass']) {
    const begin = GPUCommandEncoder.prototype[method];
    GPUCommandEncoder.prototype[method] = function (desc = {}) {
      const timer = encoders.get(this);
      if (!lab.recording || !timer || desc.timestampWrites || timer.labels.length >= size) return begin.call(this, desc);
      const i = timer.labels.length;
      timer.labels.push((method === 'beginComputePass' ? 'compute:' : 'render:') + (desc.label ?? ''));
      return begin.call(this, { ...desc, timestampWrites: {
        querySet: timer.queries, beginningOfPassWriteIndex: 2 * i, endOfPassWriteIndex: 2 * i + 1,
      } });
    };
  }
  lab.record = (frames) => new Promise((done) => {
    const { timer } = lab, samples = [], cpu = [];
    let busyReading = false, start;
    lab.before = () => {
      timer.labels.length = 0;
      lab.recording = !busyReading;
      start = performance.now();
    };
    lab.after = () => {
      if (!lab.recording) return;
      lab.recording = false;
      const labels = timer.labels.slice(), n = labels.length;
      if (!n || samples.length >= frames) return;
      cpu.push(performance.now() - start);
      busyReading = true;
      void (async () => {
        // Metal does not order a timestamp read after the pass that writes it, so let the frame finish first.
        await timer.device.queue.onSubmittedWorkDone();
        const read = timer.device.createBuffer({ size: n * 16, usage: GPUBufferUsage.COPY_DST | GPUBufferUsage.MAP_READ });
        const encoder = create.call(timer.device);
        encoder.resolveQuerySet(timer.queries, 0, 2 * n, timer.resolved, 0);
        encoder.copyBufferToBuffer(timer.resolved, 0, read, 0, n * 16);
        timer.device.queue.submit([encoder.finish()]);
        await read.mapAsync(GPUMapMode.READ);
        const at = new BigInt64Array(read.getMappedRange());
        const spans = labels.map((label, i) => ({ label, from: Number(at[2 * i] - at[0]) / 1e6, to: Number(at[2 * i + 1] - at[0]) / 1e6 }));
        read.destroy();
        // A pass that draws nothing (the sun's shadow map away from Isengard) never writes its end time. Passes open in
        // nested order, so the first render pass is the final full-screen one and must always be readable.
        const drawn = spans.filter((s) => s.to >= s.from && Math.abs(s.from) < 1000 && s.to - s.from < 1000);
        const broken = !drawn.includes(spans.find((s) => s.label.startsWith('render')) ?? spans[0]);
        // Apple GPUs overlap the vertex and fragment work of neighbouring passes, so add up covered time once.
        let busy = 0, edge = -Infinity;
        for (const { from, to } of drawn.sort((x, y) => x.from - y.from)) {
          busy += Math.max(0, to - Math.max(from, edge));
          edge = Math.max(edge, to);
        }
        if (broken) lab.broken = (lab.broken ?? 0) + 1;
        else samples.push({ busy, passes: n, spans });
        busyReading = false;
        if (samples.length >= frames || lab.broken > 10 * frames) {
          lab.before = lab.after = null;
          done({ samples, cpu, broken: lab.broken ?? 0 });
        }
      })();
    };
  });
}

const median = (list) => {
  const s = list.slice().sort((a, b) => a - b);
  return s.length ? (s[(s.length - 1) >> 1] + s[s.length >> 1]) / 2 : NaN;
};
const round = (x, d = 3) => Math.round(x * 10 ** d) / 10 ** d;

// The engine keeps its camera to itself. Pass the site through a local proxy that exposes it to the capture only.
// (Request interception would do it too, but holds up the terrain worker's module imports.)
const proxy = http.createServer((req, res) => {
  http.get(new URL(req.url, base), { headers: { ...req.headers, host: new URL(base).host, 'accept-encoding': 'identity', 'if-none-match': '', 'if-modified-since': '' } }, (from) => {
    const headers = { ...from.headers, 'cache-control': 'no-store' };
    if (!req.url.startsWith('/crossing/army.mjs')) {
      res.writeHead(from.statusCode, headers);
      from.pipe(res);
      return;
    }
    const parts = [];
    from.on('data', (c) => parts.push(c)).on('end', () => {
      const hook = 'window.__crossingArmyDebug = debug;';
      const body = Buffer.concat(parts).toString().replace(hook,
        'window.__cam = camera; window.__renderer = renderer; window.__world = () => dressed?.getWorldState?.(); ' + hook);
      delete headers['content-length'];
      res.writeHead(from.statusCode, headers);
      res.end(body);
    });
  }).on('error', () => { res.writeHead(502); res.end(); });
});
await new Promise((done) => proxy.listen(0, '127.0.0.1', done));
const site = `http://localhost:${proxy.address().port}`;

const browser = await puppeteer.launch({
  executablePath: chrome, headless: true, userDataDir: profile, protocolTimeout: 900000, timeout: 180000,
  defaultViewport: { width, height, deviceScaleFactor: 1 },
  args: ['--enable-unsafe-webgpu', '--enable-webgpu-developer-features', '--use-angle=metal', '--hide-scrollbars',
    '--disable-dawn-features=timestamp_quantization', '--disable-background-timer-throttling',
    '--disable-renderer-backgrounding', '--mute-audio', '--autoplay-policy=no-user-gesture-required',
    ...(job.reducedMotion ? ['--force-prefers-reduced-motion'] : [])],
});
const log = [];
let failed = null;
try {
  const page = await browser.newPage();
  let lost = false;
  page.on('console', (m) => { if (/device lost/i.test(m.text())) lost = true; if (['error', 'warn', 'warning'].includes(m.type())) log.push(m.type() + ': ' + m.text().slice(0, 900)); });
  page.on('pageerror', (e) => log.push('pageerror: ' + String(e.message).slice(0, 900)));
  await page.evaluateOnNewDocument(instrument);
  const began = Date.now();
  await page.goto(site + '/?size=native&' + (job.query ?? 'mode=world&place=isengard'), { waitUntil: 'domcontentloaded', timeout: 120000 });
  await page.waitForFunction(() => window.__crossingArmyDebug && window.__musterEnv, { timeout: 180000, polling: 250 }).catch(async (error) => {
    console.error('The page did not start:', (await page.evaluate(() => document.body.innerText.slice(0, 400))).replace(/\s+/g, ' '));
    throw error;
  });
  await new Promise((r) => setTimeout(r, 4000));
  console.log('ready after', Math.round((Date.now() - began) / 1000), 's; adapter',
    await page.evaluate(async () => { const { info } = await navigator.gpu.requestAdapter(); return info.vendor + ' ' + info.architecture; }));
  const settle = async (rounds = 14, frames = 8, dt = 1 / 60) => {
    // A fixed number of frames on the virtual clock, with real time in between for the terrain worker and loaders.
    const half = Math.ceil(rounds / 2);
    for (let i = 0; i < half; i++) {
      await page.evaluate((n, d) => window.__lab.step(n, d), frames, dt);
      await new Promise((r) => setTimeout(r, 350));
    }
    // Streaming reports its state from the last frame drawn, so look again after one still frame (dt 0).
    for (let i = 0; i < 120; i++) {
      await page.evaluate(() => window.__lab.step(1, 0));
      if (i > 3 && !(await page.evaluate(() => window.__world?.()?.streaming))) break;
      await new Promise((r) => setTimeout(r, 500));
    }
    for (let i = half; i < rounds; i++) {
      await page.evaluate((n, d) => window.__lab.step(n, d), frames, dt);
      await new Promise((r) => setTimeout(r, 120));
    }
  };
  // Weather goes to the Weather control, `sky` to the comparison sky, which has to load first, and `clouds` ('fine' or
  // 'classic') to the daytime deck.
  const apply = async ({ sky, clouds, ...weather } = {}) => {
    if (clouds) {
      for (let i = 0; i < 80; i++) {
        const { ready } = (await page.evaluate((on) => window.__musterClouds?.(on), clouds === 'fine')) ?? { ready: true };
        if (ready || clouds !== 'fine') break;
        // Draw so that it loads, without moving the clock: two runs of a job must stay in step.
        await page.evaluate(() => window.__lab.held && window.__lab.step(1, 0));
        await new Promise((r) => setTimeout(r, 250));
      }
    }
    if (sky) {
      for (let i = 0; i < 120; i++) {
        if ((await page.evaluate((id) => window.__musterSky(id), sky))?.ready) break;
        await page.evaluate(() => window.__lab.held && window.__lab.step(1, 0));
        await new Promise((r) => setTimeout(r, 250));
      }
    }
    if (Object.keys(weather).length) await page.evaluate((opts) => window.__musterWeather?.(opts), weather);
  };
  const pose = async ({ t, place, camera, env, weather }) => {
    if (t !== undefined) await page.evaluate((at) => window.__musterSeek(at), t);
    if (place) await page.evaluate((id) => window.__musterWorldPlace(id), place);
    if (camera) {
      await page.evaluate(({ pos, look, fov }) => {
        const cam = window.__cam;
        cam.position.fromArray(pos);
        if (fov) { cam.fov = fov; cam.updateProjectionMatrix(); }
        cam.lookAt(...look);
      }, camera);
    }
    if (env) await page.evaluate((opts) => window.__musterEnv(opts), env);
    if (weather) await apply(weather);
  };
  const save = (name, url) => {
    writeFileSync(join(out, name + '.png'), Buffer.from(url.slice(url.indexOf(',') + 1), 'base64'));
    console.log('saved', name);
  };

  const results = {}, cameras = {};
  for (const task of job.tasks) {
    const { type, name } = task;
    if (lost) throw new Error('The GPU device was lost before ' + name);
    await pose(task);
    if (type === 'still' || type === 'film') {
      await settle(task.rounds ?? (type === 'film' ? 4 : 14), task.frames ?? 8, task.dt);
      if (task.eval) await page.evaluate(task.eval);
      save(name, await page.evaluate((n, d) => window.__lab.step(n, d, true), task.last ?? 2, task.dt ?? 1 / 60));
      // The drawn camera, so that film matching can turn picture offsets into engine moves.
      if (type === 'film') cameras[name] = await page.evaluate(() => {
        const cam = window.__cam;
        cam.updateMatrixWorld();
        return { matrix: cam.matrixWorld.toArray(), fov: cam.fov, aspect: cam.aspect, zoom: cam.zoom };
      });
      if (task.state) console.log(name, JSON.stringify(await page.evaluate(() => window.__musterWeather?.())));
    } else if (type === 'clip') {
      await settle(task.rounds);
      if (task.start) await pose({ weather: task.start });
      const fps = task.fps ?? 30, frames = Math.round(task.seconds * fps);
      const ff = spawn('ffmpeg', ['-y', '-loglevel', 'error', '-f', 'image2pipe', '-framerate', String(fps), '-i', '-',
        '-c:v', 'libx264', '-crf', '19', '-preset', 'medium', '-pix_fmt', 'yuv420p', '-movflags', '+faststart', join(out, name + '.mp4')],
      { stdio: ['pipe', 'inherit', 'inherit'] });
      const ended = new Promise((r) => ff.on('close', r));
      for (let i = 0; i < frames; i++) {
        const url = await page.evaluate((d, move) => {
          const { from, to, share } = move ?? {};
          if (move) {
            const at = (a, b) => a.map((v, k) => v + (b[k] - v) * share), cam = window.__cam;
            cam.position.fromArray(at(from.pos, to.pos));
            cam.lookAt(...at(from.look, to.look));
          }
          window.__lab.tick(d / 2);
          window.__lab.tick(d / 2);
          return document.querySelector('canvas').toDataURL('image/jpeg', 0.95);
        }, 1 / fps, task.to ? { from: task.camera, to: task.to, share: i / Math.max(1, frames - 1) } : null);
        const jpeg = Buffer.from(url.slice(url.indexOf(',') + 1), 'base64');
        if (!ff.stdin.write(jpeg)) await new Promise((r) => ff.stdin.once('drain', r));
        if (task.every && i % Math.round(task.every * fps) === 0) writeFileSync(join(out, `${name}-${String(Math.round(i / fps)).padStart(2, '0')}s.jpg`), jpeg);
      }
      ff.stdin.end();
      await ended;
      console.log('saved', name + '.mp4');
    } else if (type === 'time') {
      await settle(task.rounds);
      await page.evaluate(() => window.__lab.release());
      const sides = { a: task.a, b: task.b };
      const runs = { a: [], b: [] }, cpu = { a: [], b: [] }, passes = {}, load = loadavg()[0];
      const labels = {};
      for (let pair = 0; pair < (task.pairs ?? 4); pair++) {
        for (const side of pair % 2 ? ['b', 'a'] : ['a', 'b']) {
          if (!sides[side]) continue;
          await apply(sides[side]);
          await new Promise((r) => setTimeout(r, task.warm ?? 2500));
          const got = await page.evaluate(async (n) => {
            window.__lab.broken = 0;
            const { samples, cpu: spent, broken } = await window.__lab.record(n);
            if (!samples.length) return { broken };
            return { broken, busy: samples.map((s) => s.busy), passes: samples[0].passes, cpu: spent,
              spans: samples.map((s) => s.spans.map(({ label, from, to }) => [label, to - from])) };
          }, task.frames ?? 120);
          if (got.broken) console.log('unreadable frames skipped:', got.broken);
          if (!got.busy) throw new Error('No readable GPU timestamps for ' + name);
          runs[side].push(median(got.busy));
          cpu[side].push(median(got.cpu));
          passes[side] = got.passes;
          const count = got.spans[0].length;
          labels[side] = got.spans[0].map(([label], i) => [label, round(median(got.spans.filter((s) => s.length === count).map((s) => s[i][1])))]);
        }
      }
      await page.evaluate(() => { window.__lab.held = true; });
      const result = results[name] = {
        gpuMs: { a: round(median(runs.a)), b: sides.b ? round(median(runs.b)) : null },
        addedGpuMs: sides.b ? round(median(runs.b.map((x, i) => x - runs.a[i]))) : null,
        cpuMs: { a: round(median(cpu.a)), b: sides.b ? round(median(cpu.b)) : null },
        runs: { a: runs.a.map((x) => round(x)), b: runs.b.map((x) => round(x)) }, passes,
        loadAverage: [round(load, 1), round(loadavg()[0], 1)], a: task.a, b: task.b, labels,
      };
      console.log('timed', name, JSON.stringify({ ...result, labels: undefined }));
    }
  }
  if (Object.keys(results).length) writeFileSync(join(out, (job.name ?? 'timings') + '.json'), JSON.stringify(results, null, 1));
  if (Object.keys(cameras).length) writeFileSync(join(out, (job.name ?? 'job') + '-cameras.json'), JSON.stringify(cameras, null, 1));
  const errors = await page.evaluate(() => window.__lab.errors);
  for (const e of errors) log.push('gpu: ' + e);
} catch (error) {
  failed = error;
} finally {
  await browser.close();
  proxy.close();
}
const unique = [...new Set(log)];
writeFileSync(join(out, (job.name ?? 'job') + '-console.txt'), unique.join('\n') + '\n');
console.log(unique.length ? 'console:\n' + unique.slice(0, 20).join('\n') : 'console clean');
if (failed) { console.error(failed); process.exit(1); }
