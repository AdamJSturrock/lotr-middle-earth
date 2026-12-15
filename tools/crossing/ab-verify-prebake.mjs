#!/usr/bin/env node
/**
 * tools/crossing/ab-verify-prebake.mjs
 *
 * Headless WebGPU A/B verification script comparing live bake (`?prebake=0`)
 * vs prebaked assets (`?prebake=1`) for `public/crossing/army.mjs`.
 *
 * Serves `public/` over an ephemeral local HTTP server alongside an embedded
 * minimal viewer page (`/__ab-viewer.html`) that mounts `/crossing/army.mjs`
 * with the requested query parameters (no Next.js dev server required).
 *
 * Usage:
 *   node tools/crossing/ab-verify-prebake.mjs [options]
 *
 * Options:
 *   --case <name>=<query>   Add a test case (repeatable). Defaults to:
 *                             soldiers-paint=units=soldiers&paint=1
 *                             stone-battle=units=stone&order=battle
 *   --query <query>         Shorthand for a single case (`custom=<query>`)
 *   --out <dir>             Directory for PNG screenshots & summary.json
 *                           (default: tools/crossing/results/ab-verify)
 *   --bakes-dir <dir>       Optional local dir mounted at /assets/crossing/army-bakes/
 *   --width <px>            Viewport width (default: 1280)
 *   --height <px>           Viewport height (default: 720)
 *   --frames <n>            Rendered frames to settle after ready (default: 20)
 *   --timeout <ms>          Per-run readiness timeout in ms (default: 300000)
 *   --chrome <path>         Chrome executable path
 *   -h, --help              Show this help
 */

import http from 'node:http';
import { createReadStream, existsSync, mkdirSync, readFileSync, statSync, writeFileSync } from 'node:fs';
import { extname, join, resolve } from 'node:path';
import puppeteer from 'puppeteer-core';
import { PNG } from 'pngjs';

const REPO_ROOT = resolve(import.meta.dirname, '../..');
const PUBLIC_ROOT = join(REPO_ROOT, 'public');

const MIME_TYPES = {
  '.html': 'text/html; charset=utf-8',
  '.mjs': 'text/javascript; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.wasm': 'application/wasm',
  '.ktx2': 'image/ktx2',
  '.glb': 'model/gltf-binary',
  '.png': 'image/png',
  '.bin': 'application/octet-stream',
};

const DEFAULT_CASES = [
  { name: 'soldiers-paint', query: 'units=soldiers&paint=1' },
  { name: 'stone-battle', query: 'units=stone&order=battle' },
];

const SHADER_ERROR_RE = /\b(WGSL|shader|WebGPU|GPUValidationError|GPUOutOfMemoryError|validation error|pipeline)\b/i;

function printUsage() {
  console.log(`Usage:
  node tools/crossing/ab-verify-prebake.mjs [options]

Options:
  --case <name>=<query>   Test case (repeatable). Defaults to:
                            soldiers-paint=units=soldiers&paint=1
                            stone-battle=units=stone&order=battle
  --query <query>         Test a single query string (named "custom")
  --out <dir>             Output directory (default: tools/crossing/results/ab-verify)
  --bakes-dir <dir>       Optional local dir to serve at /assets/crossing/army-bakes/
  --width <px>            Viewport width (default: 1280)
  --height <px>           Viewport height (default: 720)
  --frames <n>            Frames to render after ready before capture (default: 20)
  --timeout <ms>          Timeout per run in ms (default: 300000)
  --chrome <path>         Chrome executable path
  -h, --help              Show this help`);
}

function parseCli(argv) {
  const opts = {
    cases: [],
    out: resolve(REPO_ROOT, 'tools/crossing/results/ab-verify'),
    bakesDir: null,
    width: 1280,
    height: 720,
    frames: 20,
    timeout: 300000,
    chrome: process.env.CHROME_PATH || '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome',
    help: false,
  };

  for (let i = 0; i < argv.length; i++) {
    const arg = argv[i];
    if (arg === '-h' || arg === '--help') {
      opts.help = true;
    } else if (arg === '--case') {
      const raw = argv[++i];
      const eq = raw.indexOf('=');
      if (eq <= 0) throw new Error(`--case must be <name>=<query>, got: ${raw}`);
      opts.cases.push({ name: raw.slice(0, eq), query: raw.slice(eq + 1) });
    } else if (arg.startsWith('--case=')) {
      const raw = arg.slice('--case='.length);
      const eq = raw.indexOf('=');
      if (eq <= 0) throw new Error(`--case must be <name>=<query>, got: ${raw}`);
      opts.cases.push({ name: raw.slice(0, eq), query: raw.slice(eq + 1) });
    } else if (arg === '--query') {
      opts.cases.push({ name: 'custom', query: argv[++i] });
    } else if (arg.startsWith('--query=')) {
      opts.cases.push({ name: 'custom', query: arg.slice('--query='.length) });
    } else if (arg === '--out') {
      opts.out = resolve(argv[++i]);
    } else if (arg.startsWith('--out=')) {
      opts.out = resolve(arg.slice('--out='.length));
    } else if (arg === '--bakes-dir') {
      opts.bakesDir = resolve(argv[++i]);
    } else if (arg.startsWith('--bakes-dir=')) {
      opts.bakesDir = resolve(arg.slice('--bakes-dir='.length));
    } else if (arg === '--width') {
      opts.width = Number(argv[++i]);
    } else if (arg === '--height') {
      opts.height = Number(argv[++i]);
    } else if (arg === '--frames') {
      opts.frames = Number(argv[++i]);
    } else if (arg === '--timeout') {
      opts.timeout = Number(argv[++i]);
    } else if (arg === '--chrome') {
      opts.chrome = argv[++i];
    } else {
      throw new Error(`Unknown argument: ${arg}`);
    }
  }

  if (opts.cases.length === 0) {
    opts.cases = DEFAULT_CASES;
  }
  return opts;
}

/**
 * Minimal static HTML page that parses crossing-lab query params (mirroring
 * `src/app/crossing-lab/settings.ts`) and mounts `/crossing/army.mjs`.
 */
function buildViewerHtml(settleFrames) {
  return `<!doctype html>
<html lang="en">
<head>
  <meta charset="utf-8">
  <title>Crossing Prebake A/B Viewer</title>
  <style>
    html, body { margin: 0; padding: 0; width: 100%; height: 100%; overflow: hidden; background: #000; }
    #stage { position: fixed; inset: 0; width: 100vw; height: 100vh; display: block; }
  </style>
</head>
<body>
  <canvas id="stage"></canvas>
  <script type="module">
    import { mount } from '/crossing/army.mjs';

    const params = new URLSearchParams(location.search);
    const soldiers = params.get('units') !== 'stone';
    const requestedCount = Number(params.get('count'));
    const count = Number.isFinite(requestedCount) && requestedCount > 0 ? requestedCount : 1000000;
    const meshlets = params.get('baseline') !== '1'
      && (!soldiers ? params.get('meshlets') === '1' : params.get('meshlets') !== '0');
    const angle = params.get('angle')?.split(',').map(Number);
    const camera = angle?.length === 6
      && angle.every((n) => Number.isFinite(n) && Math.abs(n) < 100000)
      && Math.hypot(angle[0] - angle[3], angle[1] - angle[4], angle[2] - angle[5]) > 0.1
      ? angle
      : undefined;

    const settings = {
      scene: 'army',
      count,
      meshlets,
      colours: meshlets && params.get('paint') === '1',
      target: 0,
      battle: params.get('order') === 'battle',
      units: soldiers ? 'soldiers' : 'stone',
      size: params.get('size') || 'standard',
      shadows: params.get('shadows') === 'off' ? 'off' : 'full',
      motion: params.get('mode') === 'Adaptive' ? 'Adaptive' : 'Baked',
      view: params.get('view') === 'wide' ? 'wide' : 'close',
      hour: params.get('light') === 'dusk' ? 0.46 : params.get('light') === 'night' ? 0.7 : 0.22,
      prebake: params.get('prebake') !== '0',
      camera,
    };

    const state = {
      settings,
      ready: false,
      settled: false,
      error: null,
      mountMs: null,
      readyMs: null,
      settleMs: null,
      framesAfterReady: 0,
      lastStats: null,
      controls: null,
    };
    window.__abState = state;

    const abort = new AbortController();
    window.addEventListener('beforeunload', () => {
      abort.abort();
      try { state.controls?.dispose?.(); } catch {}
    });

    const t0 = performance.now();
    const fail = (message) => {
      if (!state.error) state.error = String(message);
    };

    function markReady() {
      if (state.ready) return;
      state.ready = true;
      state.readyMs = Math.round(performance.now() - t0);
      let remaining = ${Math.max(1, settleFrames)};
      const tick = () => {
        state.framesAfterReady++;
        if (--remaining <= 0) {
          state.settled = true;
          state.settleMs = Math.round(performance.now() - t0);
          // Freeze motion at the exact same settled frame for visual A/B comparison.
          try { state.controls?.pause?.(true); } catch {}
          return;
        }
        requestAnimationFrame(tick);
      };
      requestAnimationFrame(tick);
    }

    (async () => {
      try {
        const canvas = document.getElementById('stage');
        const handle = await mount(
          canvas,
          settings,
          (stats) => {
            state.lastStats = stats;
            if (!stats?.loading && (window.__crossingArmyDebug?.ready !== false)) {
              markReady();
            }
          },
          abort.signal,
          fail,
        );
        state.controls = handle ?? null;
        state.mountMs = Math.round(performance.now() - t0);
        // Poll briefly in case army.mjs signals readiness via __crossingArmyDebug.ready
        // without calling report() again.
        const checkDebug = () => {
          if (state.ready || state.error) return;
          if (window.__crossingArmyDebug?.ready) {
            markReady();
            return;
          }
          requestAnimationFrame(checkDebug);
        };
        requestAnimationFrame(checkDebug);
      } catch (err) {
        fail(err?.stack || err);
      }
    })();
  </script>
</body>
</html>`;
}

async function startStaticServer({ bakesDir, settleFrames }) {
  const viewerHtml = Buffer.from(buildViewerHtml(settleFrames), 'utf8');
  const bakesPrefix = '/assets/crossing/army-bakes/';

  const server = http.createServer((req, res) => {
    const url = new URL(req.url, 'http://127.0.0.1');
    const pathname = decodeURIComponent(url.pathname);

    if (pathname === '/__ab-viewer.html') {
      res.writeHead(200, { 'content-type': 'text/html; charset=utf-8' });
      res.end(viewerHtml);
      return;
    }

    let filePath = null;
    if (bakesDir && pathname.startsWith(bakesPrefix)) {
      const rel = pathname.slice(bakesPrefix.length);
      const candidate = resolve(bakesDir, rel);
      if (candidate.startsWith(bakesDir + '/') || candidate === bakesDir) {
        filePath = candidate;
      }
    } else {
      const rel = pathname.replace(/^\/+/, '');
      const candidate = resolve(PUBLIC_ROOT, rel);
      if (candidate.startsWith(PUBLIC_ROOT + '/') || candidate === PUBLIC_ROOT) {
        filePath = candidate;
      }
    }

    if (!filePath || !existsSync(filePath) || statSync(filePath).isDirectory()) {
      res.writeHead(404, { 'content-type': 'text/plain' });
      res.end('Not found');
      return;
    }

    const stat = statSync(filePath);
    const mime = MIME_TYPES[extname(filePath).toLowerCase()] ?? 'application/octet-stream';
    res.writeHead(200, {
      'content-type': mime,
      'content-length': stat.size,
      'cache-control': 'no-store',
    });
    createReadStream(filePath).pipe(res);
  });

  await new Promise((ok) => server.listen(0, '127.0.0.1', ok));
  return { server, port: server.address().port };
}

/**
 * Stitch two same-size PNG files side-by-side (`left | right`) and compute
 * per-pixel RGB diff metrics.
 */
function stitchSideBySide(leftPath, rightPath, outPath) {
  const left = PNG.sync.read(readFileSync(leftPath));
  const right = PNG.sync.read(readFileSync(rightPath));
  const w = Math.min(left.width, right.width);
  const h = Math.min(left.height, right.height);
  const gap = 4;

  const out = new PNG({ width: w * 2 + gap, height: h });
  let sumAbsDiff = 0;
  let maxDiff = 0;
  let diffPixelsGt8 = 0;

  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      const li = (y * left.width + x) * 4;
      const ri = (y * right.width + x) * 4;
      const ol = (y * out.width + x) * 4;
      const or = (y * out.width + (w + gap + x)) * 4;

      let pxMax = 0;
      for (let c = 0; c < 4; c++) {
        const lv = left.data[li + c];
        const rv = right.data[ri + c];
        out.data[ol + c] = lv;
        out.data[or + c] = rv;
        if (c < 3) {
          const d = Math.abs(lv - rv);
          sumAbsDiff += d;
          if (d > pxMax) pxMax = d;
        }
      }
      if (pxMax > maxDiff) maxDiff = pxMax;
      if (pxMax > 8) diffPixelsGt8++;
    }
    // 4px dark-amber divider bar
    for (let gx = 0; gx < gap; gx++) {
      const di = (y * out.width + (w + gx)) * 4;
      out.data[di] = 220;
      out.data[di + 1] = 160;
      out.data[di + 2] = 40;
      out.data[di + 3] = 255;
    }
  }

  writeFileSync(outPath, PNG.sync.write(out));
  const totalPixels = w * h;
  return {
    width: w,
    height: h,
    meanRgbDiff: +(sumAbsDiff / (totalPixels * 3)).toFixed(3),
    maxRgbDiff: maxDiff,
    pctPixelsDiffGt8: +((diffPixelsGt8 / totalPixels) * 100).toFixed(2),
  };
}

async function runSingleMode({ browser, port, caseDef, prebake, outPng, timeout }) {
  const page = await browser.newPage();
  const consoleErrors = [];
  const shaderErrors = [];
  const failedRequests = [];

  page.on('console', (msg) => {
    const text = msg.text();
    const type = msg.type();
    if (type === 'error') {
      consoleErrors.push(text);
    }
    if ((type === 'error' || type === 'warning') && SHADER_ERROR_RE.test(text)) {
      shaderErrors.push(`[${type}] ${text}`);
    }
  });
  page.on('pageerror', (err) => {
    const text = String(err?.stack || err);
    consoleErrors.push(`[pageerror] ${text}`);
    if (SHADER_ERROR_RE.test(text)) shaderErrors.push(`[pageerror] ${text}`);
  });
  page.on('response', (res) => {
    if (res.status() >= 400) {
      failedRequests.push(`${res.status()} ${res.url()}`);
    }
  });
  page.on('requestfailed', (req) => {
    failedRequests.push(`FAILED ${req.url()} (${req.failure()?.errorText || 'unknown'})`);
  });

  const url = new URL(`http://127.0.0.1:${port}/__ab-viewer.html`);
  const extra = new URLSearchParams(caseDef.query);
  for (const [k, v] of extra.entries()) url.searchParams.set(k, v);
  url.searchParams.set('prebake', prebake ? '1' : '0');

  const tNav0 = Date.now();
  try {
    await page.goto(url.toString(), { waitUntil: 'domcontentloaded', timeout });
    await page.waitForFunction(
      () => window.__abState && (window.__abState.settled || window.__abState.error),
      { timeout, polling: 100 },
    );

    const snapshot = await page.evaluate(() => ({
      ready: window.__abState.ready,
      settled: window.__abState.settled,
      error: window.__abState.error,
      mountMs: window.__abState.mountMs,
      readyMs: window.__abState.readyMs,
      settleMs: window.__abState.settleMs,
      lastStats: window.__abState.lastStats,
      debug: window.__crossingArmyDebug
        ? {
            ready: window.__crossingArmyDebug.ready ?? null,
            loadMs: window.__crossingArmyDebug.loadMs != null ? Math.round(window.__crossingArmyDebug.loadMs) : null,
            prebakedCount: window.__crossingArmyDebug.prebakedCount ?? null,
            totalKinds: window.__crossingArmyDebug.totalKinds ?? null,
            loadTimes: window.__crossingArmyDebug.loadTimes ?? null,
          }
        : null,
    }));

    await page.screenshot({ path: outPng, type: 'png' });

    return {
      mode: prebake ? 'prebake' : 'live',
      url: url.toString(),
      wallMs: Date.now() - tNav0,
      ...snapshot,
      screenshot: outPng,
      consoleErrors,
      shaderErrors,
      failedRequests,
    };
  } finally {
    await page.close().catch(() => {});
  }
}

async function main() {
  const opts = parseCli(process.argv.slice(2));
  if (opts.help) {
    printUsage();
    return;
  }

  mkdirSync(opts.out, { recursive: true });
  const { server, port } = await startStaticServer({
    bakesDir: opts.bakesDir,
    settleFrames: opts.frames,
  });

  let browser = null;
  let anyFailure = false;
  const results = [];

  try {
    browser = await puppeteer.launch({
      executablePath: opts.chrome,
      headless: 'new',
      pipe: true,
      protocolTimeout: Math.max(opts.timeout, 600000),
      args: [
        '--no-sandbox',
        '--mute-audio',
        '--enable-unsafe-webgpu',
        '--enable-features=Vulkan,WebGPUDeveloperFeatures',
        '--ignore-gpu-blocklist',
        '--use-angle=metal',
        `--window-size=${opts.width},${opts.height}`,
        '--disable-frame-rate-limit',
        '--disable-gpu-vsync',
      ],
      defaultViewport: { width: opts.width, height: opts.height },
    });

    for (const caseDef of opts.cases) {
      console.log(`\n=== Case: ${caseDef.name} (${caseDef.query}) ===`);
      const livePng = join(opts.out, `${caseDef.name}-live.png`);
      const prebakePng = join(opts.out, `${caseDef.name}-prebake.png`);
      const sideBySidePng = join(opts.out, `${caseDef.name}-side-by-side.png`);

      console.log('  Running prebake=0 (live bake)...');
      const live = await runSingleMode({
        browser,
        port,
        caseDef,
        prebake: false,
        outPng: livePng,
        timeout: opts.timeout,
      });
      console.log(
        `    loadMs=${live.debug?.loadMs ?? '—'}ms ready=${live.readyMs ?? '—'}ms `
        + `prebaked=${live.debug?.prebakedCount ?? '?'}/${live.debug?.totalKinds ?? '?'} `
        + `consoleErrors=${live.consoleErrors.length} shaderErrors=${live.shaderErrors.length}`
        + `${live.error ? ` ERROR=${live.error}` : ''}`,
      );

      console.log('  Running prebake=1 (prebaked)...');
      const prebake = await runSingleMode({
        browser,
        port,
        caseDef,
        prebake: true,
        outPng: prebakePng,
        timeout: opts.timeout,
      });
      console.log(
        `    loadMs=${prebake.debug?.loadMs ?? '—'}ms ready=${prebake.readyMs ?? '—'}ms `
        + `prebaked=${prebake.debug?.prebakedCount ?? '?'}/${prebake.debug?.totalKinds ?? '?'} `
        + `consoleErrors=${prebake.consoleErrors.length} shaderErrors=${prebake.shaderErrors.length}`
        + `${prebake.error ? ` ERROR=${prebake.error}` : ''}`,
      );

      let diff = null;
      if (existsSync(livePng) && existsSync(prebakePng)) {
        diff = stitchSideBySide(livePng, prebakePng, sideBySidePng);
        console.log(
          `    side-by-side: ${sideBySidePng} `
          + `(meanRgbDiff=${diff.meanRgbDiff}, maxRgbDiff=${diff.maxRgbDiff}, >8/255=${diff.pctPixelsDiffGt8}%)`,
        );
      }

      const liveLoadMs = live.debug?.loadMs ?? live.readyMs ?? live.mountMs;
      const preLoadMs = prebake.debug?.loadMs ?? prebake.readyMs ?? prebake.mountMs;
      const speedup = liveLoadMs && preLoadMs
        ? +(liveLoadMs / preLoadMs).toFixed(2)
        : null;

      const prebakeMissed = prebake.debug?.totalKinds != null
        && prebake.debug?.prebakedCount !== prebake.debug?.totalKinds;
      const liveUnexpectedPrebake = live.debug?.prebakedCount != null && live.debug.prebakedCount !== 0;

      const failed = Boolean(
        live.error
        || prebake.error
        || prebakeMissed
        || liveUnexpectedPrebake
        || live.consoleErrors.length > 0
        || prebake.consoleErrors.length > 0
        || live.shaderErrors.length > 0
        || prebake.shaderErrors.length > 0,
      );
      if (prebakeMissed) {
        console.error(
          `    FAIL: prebake=1 loaded only ${prebake.debug?.prebakedCount}/${prebake.debug?.totalKinds} prebaked units (fell back to live bake).`,
        );
      }
      if (liveUnexpectedPrebake) {
        console.error(
          `    FAIL: prebake=0 unexpectedly used ${live.debug?.prebakedCount} prebaked unit(s).`,
        );
      }
      if (failed) anyFailure = true;

      results.push({
        name: caseDef.name,
        query: caseDef.query,
        speedup,
        sideBySidePng,
        diff,
        live,
        prebake,
        prebakeMissed,
        ok: !failed,
      });
    }

    const summaryPath = join(opts.out, 'summary.json');
    writeFileSync(summaryPath, `${JSON.stringify({ generatedAt: new Date().toISOString(), results }, null, 2)}\n`);

    console.log('\n=== A/B Verification Summary ===');
    console.log('case              live(ms)  prebake(ms)  speedup  hits   meanDiff  errs(L/P)  status');
    console.log('-------------------------------------------------------------------------------------');
    for (const r of results) {
      const liveMs = r.live.debug?.loadMs ?? r.live.readyMs ?? r.live.mountMs ?? '—';
      const preMs = r.prebake.debug?.loadMs ?? r.prebake.readyMs ?? r.prebake.mountMs ?? '—';
      const sp = r.speedup != null ? `${r.speedup}x` : '—';
      const hits = r.prebake.debug?.totalKinds != null
        ? `${r.prebake.debug.prebakedCount}/${r.prebake.debug.totalKinds}`
        : '—';
      const md = r.diff ? String(r.diff.meanRgbDiff) : '—';
      const errs = `${r.live.consoleErrors.length}/${r.prebake.consoleErrors.length}`;
      console.log(
        `${r.name.padEnd(16)}  ${String(liveMs).padStart(8)}  ${String(preMs).padStart(11)}  `
        + `${sp.padStart(7)}  ${hits.padStart(5)}  ${md.padStart(8)}  ${errs.padStart(9)}  ${r.ok ? 'PASS' : 'FAIL'}`,
      );
    }
    console.log(`\nReport: ${summaryPath}`);
  } finally {
    if (browser) await browser.close().catch(() => {});
    server.close();
  }

  if (anyFailure) process.exit(1);
}

main().catch((err) => {
  console.error(err?.stack || err);
  process.exit(1);
});
