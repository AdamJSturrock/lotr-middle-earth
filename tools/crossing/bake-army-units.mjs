#!/usr/bin/env node
/**
 * tools/crossing/bake-army-units.mjs
 *
 * Offline headless WebGPU baker & KTX2 packer for the Crossing GPU army
 * (`public/crossing/army.mjs` / `public/crossing/armyUnits.mjs`).
 *
 * Usage:
 *   node tools/crossing/bake-army-units.mjs \
 *     [--units soldier,goblin,...] \
 *     [--out public/assets/crossing/army-bakes] \
 *     [--chrome <path>] \
 *     [--uastc-level <0..4>] \
 *     [--zstd <1..22>] \
 *     [--no-shadows] \
 *     [--keep-raw]
 *
 * For each requested unit:
 *   1. Runs `bakeUnitForExport` inside headless Chrome (WebGPU) via
 *      `tools/crossing/bake-driver.html`.
 *   2. Streams `manifest.json`, `data.bin`, `colour.rgba`, `motion.rgba`, and
 *      `shadow.rgba` over local HTTP POST (`/__upload/:key/:name`) straight to
 *      disk (avoiding Puppeteer IPC serialization on 56 MB buffers).
 *   3. Encodes `colour.rgba`, `motion.rgba`, and `shadow.rgba` to UASTC + Zstd
 *      KTX2 with full mipmaps via `tools/crossing/ktx2Pack.mjs`:
 *        - `colour.ktx2`: sRGB, UASTC level 2, RDO lambda 1.0
 *        - `motion.ktx2`: linear, UASTC level 2, RDO disabled (data texture)
 *        - `shadow.ktx2`: linear, UASTC level 2, RDO lambda 1.0
 *   4. Writes `<out>/<key>/{manifest.json,data.bin,colour.ktx2,motion.ktx2,shadow.ktx2}`.
 */

import http from 'node:http';
import {
  copyFileSync,
  createReadStream,
  createWriteStream,
  existsSync,
  mkdirSync,
  mkdtempSync,
  readFileSync,
  rmSync,
  statSync,
} from 'node:fs';
import { tmpdir } from 'node:os';
import { extname, join, resolve } from 'node:path';
import { pipeline } from 'node:stream/promises';
import puppeteer from 'puppeteer-core';
import * as THREE from 'three';
import { units as allUnits } from '../../public/crossing/armyUnits.mjs';
import { everyUnit } from '../../public/crossing/everyUnit.mjs';
import { prebakeFingerprint } from '../../public/crossing/armyPrebake.mjs';
import { encodeRgbaToKtx2, findKtxEncoder } from './ktx2Pack.mjs';

const CORE_KEYS = ['goblin', 'troll', 'ogre', 'human', 'soldier', 'soldierHost'];
const EVERY_KEYS = everyUnit.map(([path]) => path.split('/')[2]);
// Must match EVERY_PREBAKE_CELL / EVERY_SHADOW_CELL / EVERY_SWINGS / EVERY_FALLS / EVERY_MOTION in army.mjs.
const EVERY_BAKE_OPTS = {
  cell: 32,
  shadowCell: 16,
  strikes: 2,
  falls: 2,
  motionShare: 0.25,
  meshlets: false,
};
// Must match boneRate and sun in public/crossing/army.mjs bit-for-bit.
const BONE_RATE = 60;
const SUN_DIR = new THREE.Vector3(-65, 29, 23).normalize().toArray();

const REPO_ROOT = resolve(import.meta.dirname, '../..');
const PUBLIC_ROOT = join(REPO_ROOT, 'public');
const DRIVER_HTML = join(import.meta.dirname, 'bake-driver.html');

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
  '.rgba': 'application/octet-stream',
};

const SAFE_SEGMENT = /^[a-zA-Z0-9._-]+$/;

function printUsage() {
  console.log(`Usage:
  node tools/crossing/bake-army-units.mjs [options]

Options:
  --every                Bake the 158-unit Shards of Stone roster (32 px cells, no meshlets)
  --units <list>         Comma-separated unit keys (default: core 6 units, or all 158 with --every)
  --out <dir>            Output directory (default: public/assets/crossing/army-bakes)
  --chrome <path>        Chrome executable path (default: $CHROME_PATH or macOS Google Chrome)
  --uastc-level <0..4>   UASTC encoding effort level (default: 2, or 1 with --every)
  --zstd <1..22>         Zstd supercompression level (default: 18, or 14 with --every)
  --pack-concurrency <n> Parallel KTX2 pack workers pipelined with Chrome (default: 4)
  --skip-existing        Skip units whose existing manifest fingerprint & files match
  --no-shadows           Skip baking shadow atlas
  --keep-raw             Retain raw RGBA buffers in <out>/<key>/raw/
  -h, --help             Show this help`);
}

function parseCli(argv) {
  const opts = {
    every: false,
    units: null,
    out: join(REPO_ROOT, 'public/assets/crossing/army-bakes'),
    chrome: process.env.CHROME_PATH || '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome',
    uastcLevel: null,
    zstdLevel: null,
    packConcurrency: 4,
    skipExisting: false,
    shadows: true,
    keepRaw: false,
    help: false,
  };

  for (let i = 0; i < argv.length; i++) {
    const arg = argv[i];
    if (arg === '-h' || arg === '--help') {
      opts.help = true;
    } else if (arg === '--every') {
      opts.every = true;
    } else if (arg === '--skip-existing') {
      opts.skipExisting = true;
    } else if (arg === '--units') {
      opts.units = argv[++i]?.split(',').map((s) => s.trim()).filter(Boolean) ?? [];
    } else if (arg.startsWith('--units=')) {
      opts.units = arg.slice('--units='.length).split(',').map((s) => s.trim()).filter(Boolean);
    } else if (arg === '--out') {
      opts.out = resolve(argv[++i]);
    } else if (arg.startsWith('--out=')) {
      opts.out = resolve(arg.slice('--out='.length));
    } else if (arg === '--chrome') {
      opts.chrome = argv[++i];
    } else if (arg.startsWith('--chrome=')) {
      opts.chrome = arg.slice('--chrome='.length);
    } else if (arg === '--uastc-level') {
      opts.uastcLevel = Number(argv[++i]);
    } else if (arg.startsWith('--uastc-level=')) {
      opts.uastcLevel = Number(arg.slice('--uastc-level='.length));
    } else if (arg === '--zstd') {
      opts.zstdLevel = Number(argv[++i]);
    } else if (arg.startsWith('--zstd=')) {
      opts.zstdLevel = Number(arg.slice('--zstd='.length));
    } else if (arg === '--pack-concurrency') {
      opts.packConcurrency = Math.max(1, Number(argv[++i]) || 1);
    } else if (arg.startsWith('--pack-concurrency=')) {
      opts.packConcurrency = Math.max(1, Number(arg.slice('--pack-concurrency='.length)) || 1);
    } else if (arg === '--no-shadows') {
      opts.shadows = false;
    } else if (arg === '--keep-raw') {
      opts.keepRaw = true;
    } else {
      throw new Error(`Unknown argument: ${arg}`);
    }
  }
  opts.uastcLevel ??= opts.every ? 1 : 2;
  opts.zstdLevel ??= opts.every ? 14 : 18;
  return opts;
}

function existingUnitMatches(outDir, key, unit, every, needShadows) {
  const unitDir = join(outDir, key);
  const manifestPath = join(unitDir, 'manifest.json');
  if (!existsSync(manifestPath)) return false;
  try {
    const manifest = JSON.parse(readFileSync(manifestPath, 'utf8'));
    const layoutMeta = every
      ? {
          boneRate: BONE_RATE,
          sun: SUN_DIR,
          cellPx: EVERY_BAKE_OPTS.cell,
          shadowCellPx: EVERY_BAKE_OPTS.shadowCell,
          strikes: EVERY_BAKE_OPTS.strikes,
          falls: EVERY_BAKE_OPTS.falls,
          motionShare: EVERY_BAKE_OPTS.motionShare,
        }
      : { boneRate: BONE_RATE, sun: SUN_DIR };
    const wantFp = prebakeFingerprint(key, unit, layoutMeta);
    if (manifest.fingerprint !== wantFp) return false;
    const files = ['data.bin', 'colour.ktx2', 'motion.ktx2'];
    if (needShadows) files.push('shadow.ktx2');
    for (const f of files) {
      const p = join(unitDir, f);
      if (!existsSync(p) || statSync(p).size <= 0) return false;
    }
    return true;
  } catch {
    return false;
  }
}

function formatBytes(bytes) {
  if (bytes == null) return '—';
  if (bytes >= 1024 * 1024) return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
  if (bytes >= 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${bytes} B`;
}

/**
 * Resolve texture dimensions from the driver's summary first, with fallback to
 * `manifest.pictures` so packing remains resilient to manifest layout changes.
 */
function resolveDimensions(driverDims, manifest, kind) {
  if (driverDims && Number.isInteger(driverDims.width) && Number.isInteger(driverDims.height)) {
    return { width: driverDims.width, height: driverDims.height };
  }
  const pics = manifest?.pictures;
  if (!pics) return null;
  if (pics[kind]?.width && pics[kind]?.height) {
    return { width: pics[kind].width, height: pics[kind].height };
  }
  if (kind === 'colour') {
    if (pics.atlasWidth && pics.atlasHeight) return { width: pics.atlasWidth, height: pics.atlasHeight };
    if (pics.width && pics.height) return { width: pics.width, height: pics.height };
  }
  if (kind === 'motion' && pics.motionWidth && pics.motionHeight) {
    return { width: pics.motionWidth, height: pics.motionHeight };
  }
  if (kind === 'shadow' && pics.shadowWidth && pics.shadowHeight) {
    return { width: pics.shadowWidth, height: pics.shadowHeight };
  }
  return null;
}

/**
 * Start an ephemeral local HTTP server serving `public/`, `bake-driver.html`,
 * and streaming binary uploads straight to `stagingDir`.
 */
async function startBakeServer(stagingDir) {
  const driverHtmlBuf = readFileSync(DRIVER_HTML);

  const server = http.createServer(async (req, res) => {
    try {
      const url = new URL(req.url, 'http://127.0.0.1');
      const pathname = decodeURIComponent(url.pathname);

      // Binary upload endpoint: POST /__upload/:key/:name (or /upload/:key/:name)
      if (req.method === 'POST') {
        const match = pathname.match(/^\/(?:__upload|upload)\/([^/]+)\/([^/]+)$/);
        if (!match) {
          res.writeHead(404, { 'content-type': 'text/plain' });
          res.end('Not found');
          return;
        }
        const [, key, name] = match;
        if (!SAFE_SEGMENT.test(key) || !SAFE_SEGMENT.test(name)) {
          res.writeHead(400, { 'content-type': 'text/plain' });
          res.end('Invalid upload path segment');
          return;
        }
        const unitStageDir = join(stagingDir, key);
        mkdirSync(unitStageDir, { recursive: true });
        const dest = join(unitStageDir, name);
        const ws = createWriteStream(dest);
        await pipeline(req, ws);
        const bytes = statSync(dest).size;
        res.writeHead(200, { 'content-type': 'application/json; charset=utf-8' });
        res.end(JSON.stringify({ ok: true, key, name, bytes }));
        return;
      }

      if (req.method !== 'GET' && req.method !== 'HEAD') {
        res.writeHead(405, { 'content-type': 'text/plain' });
        res.end('Method not allowed');
        return;
      }

      if (pathname === '/__bake-driver.html') {
        res.writeHead(200, { 'content-type': 'text/html; charset=utf-8' });
        res.end(req.method === 'HEAD' ? undefined : driverHtmlBuf);
        return;
      }

      const rel = pathname.replace(/^\/+/, '');
      const filePath = resolve(PUBLIC_ROOT, rel);
      if (!filePath.startsWith(PUBLIC_ROOT + '/') && filePath !== PUBLIC_ROOT) {
        res.writeHead(403, { 'content-type': 'text/plain' });
        res.end('Forbidden');
        return;
      }
      if (!existsSync(filePath) || statSync(filePath).isDirectory()) {
        res.writeHead(404, { 'content-type': 'text/plain' });
        res.end('Not found');
        return;
      }
      const stat = statSync(filePath);
      const mime = MIME_TYPES[extname(filePath).toLowerCase()] ?? 'application/octet-stream';
      res.writeHead(200, {
        'content-type': mime,
        'content-length': stat.size,
      });
      if (req.method === 'HEAD') {
        res.end();
        return;
      }
      createReadStream(filePath).pipe(res);
    } catch (err) {
      if (!res.headersSent) {
        res.writeHead(500, { 'content-type': 'text/plain' });
      }
      res.end(String(err?.stack || err));
    }
  });

  await new Promise((ok) => server.listen(0, '127.0.0.1', ok));
  const { port } = server.address();
  return { server, port };
}

async function packUnit({ key, bakeSummary, unitStageDir, unitOutDir, opts, encoder }) {
  const tPack0 = Date.now();
  mkdirSync(unitOutDir, { recursive: true });
  const encoderOpt = encoder.kind === 'basisu' ? { basisuPath: encoder.bin } : { ktxPath: encoder.bin };

  const manifestSrc = join(unitStageDir, 'manifest.json');
  const binSrc = join(unitStageDir, 'data.bin');
  const manifest = JSON.parse(readFileSync(manifestSrc, 'utf8'));

  copyFileSync(manifestSrc, join(unitOutDir, 'manifest.json'));
  copyFileSync(binSrc, join(unitOutDir, 'data.bin'));

  const colourDims = resolveDimensions(bakeSummary.colour, manifest, 'colour');
  const motionDims = resolveDimensions(bakeSummary.motion, manifest, 'motion');
  const shadowDims = resolveDimensions(bakeSummary.shadow, manifest, 'shadow');
  if (!colourDims || !motionDims) {
    throw new Error(`Missing colour/motion dimensions for unit "${key}"`);
  }

  const colourRaw = readFileSync(join(unitStageDir, 'colour.rgba'));
  const colourPack = await encodeRgbaToKtx2({
    rgba: colourRaw,
    width: colourDims.width,
    height: colourDims.height,
    outPath: join(unitOutDir, 'colour.ktx2'),
    srgb: true,
    uastcLevel: opts.uastcLevel,
    uastcRdo: 1.0,
    zstdLevel: opts.zstdLevel,
    ...encoderOpt,
  });

  const motionRaw = readFileSync(join(unitStageDir, 'motion.rgba'));
  const motionPack = await encodeRgbaToKtx2({
    rgba: motionRaw,
    width: motionDims.width,
    height: motionDims.height,
    outPath: join(unitOutDir, 'motion.ktx2'),
    srgb: false,
    uastcLevel: opts.uastcLevel,
    // Motion vectors are quantitative 2D displacement data: disable RDO for maximum fidelity.
    uastcRdo: 0,
    zstdLevel: opts.zstdLevel,
    ...encoderOpt,
  });

  let shadowPack = null;
  const shadowRawPath = join(unitStageDir, 'shadow.rgba');
  if (existsSync(shadowRawPath) && shadowDims) {
    const shadowRaw = readFileSync(shadowRawPath);
    shadowPack = await encodeRgbaToKtx2({
      rgba: shadowRaw,
      width: shadowDims.width,
      height: shadowDims.height,
      outPath: join(unitOutDir, 'shadow.ktx2'),
      srgb: false,
      uastcLevel: opts.uastcLevel,
      uastcRdo: 1.0,
      zstdLevel: opts.zstdLevel,
      ...encoderOpt,
    });
  }

  if (opts.keepRaw) {
    const rawOut = join(unitOutDir, 'raw');
    mkdirSync(rawOut, { recursive: true });
    copyFileSync(join(unitStageDir, 'colour.rgba'), join(rawOut, 'colour.rgba'));
    copyFileSync(join(unitStageDir, 'motion.rgba'), join(rawOut, 'motion.rgba'));
    if (existsSync(shadowRawPath)) {
      copyFileSync(shadowRawPath, join(rawOut, 'shadow.rgba'));
    }
  }

  // Delete staged raw files for this unit immediately to keep peak disk usage low.
  rmSync(unitStageDir, { recursive: true, force: true });

  return {
    key,
    bakeMs: bakeSummary.bakeMs,
    uploadMs: bakeSummary.uploadMs,
    packMs: Date.now() - tPack0,
    binBytes: statSync(join(unitOutDir, 'data.bin')).size,
    manifestBytes: statSync(join(unitOutDir, 'manifest.json')).size,
    colour: { raw: colourPack.rawBytes, ktx2: colourPack.ktx2Bytes, dims: colourDims },
    motion: { raw: motionPack.rawBytes, ktx2: motionPack.ktx2Bytes, dims: motionDims },
    shadow: shadowPack ? { raw: shadowPack.rawBytes, ktx2: shadowPack.ktx2Bytes, dims: shadowDims } : null,
  };
}

function printSummaryTable(rows, outDir, totalMs) {
  console.log('\n=== Crossing Army Prebake Summary ===');
  console.log(`Output: ${outDir}`);
  const header = [
    'unit'.padEnd(13),
    'bake'.padStart(7),
    'pack'.padStart(7),
    'data.bin'.padStart(10),
    'colour (raw->ktx2)'.padStart(23),
    'motion (raw->ktx2)'.padStart(23),
    'shadow (raw->ktx2)'.padStart(21),
    'total ktx2+bin'.padStart(15),
  ].join('  ');
  console.log(header);
  console.log('-'.repeat(header.length));

  let sumRaw = 0;
  let sumFinal = 0;
  for (const r of rows) {
    const cStr = `${formatBytes(r.colour.raw)}->${formatBytes(r.colour.ktx2)}`;
    const mStr = `${formatBytes(r.motion.raw)}->${formatBytes(r.motion.ktx2)}`;
    const sStr = r.shadow ? `${formatBytes(r.shadow.raw)}->${formatBytes(r.shadow.ktx2)}` : '—';
    const unitRaw = r.binBytes + r.colour.raw + r.motion.raw + (r.shadow?.raw ?? 0);
    const unitFinal = r.manifestBytes + r.binBytes + r.colour.ktx2 + r.motion.ktx2 + (r.shadow?.ktx2 ?? 0);
    sumRaw += unitRaw;
    sumFinal += unitFinal;
    console.log([
      r.key.padEnd(13),
      `${(r.bakeMs / 1000).toFixed(1)}s`.padStart(7),
      `${(r.packMs / 1000).toFixed(1)}s`.padStart(7),
      formatBytes(r.binBytes).padStart(10),
      cStr.padStart(23),
      mStr.padStart(23),
      sStr.padStart(21),
      formatBytes(unitFinal).padStart(15),
    ].join('  '));
  }
  console.log('-'.repeat(header.length));
  const ratio = sumRaw > 0 ? ((sumFinal / sumRaw) * 100).toFixed(1) : '0.0';
  console.log(
    `Total: ${rows.length} unit(s), ${formatBytes(sumRaw)} raw -> ${formatBytes(sumFinal)} packed (${ratio}%), ${(totalMs / 1000).toFixed(1)}s elapsed.`,
  );
}

async function main() {
  const opts = parseCli(process.argv.slice(2));
  if (opts.help) {
    printUsage();
    return;
  }

  const encoder = findKtxEncoder();
  const knownKeys = Object.keys(allUnits);
  const defaultKeys = opts.every ? EVERY_KEYS : CORE_KEYS;
  const requestedKeys = opts.units && opts.units.length > 0 ? opts.units : defaultKeys;
  for (const k of requestedKeys) {
    if (!knownKeys.includes(k)) {
      throw new Error(`Unknown unit "${k}". Valid keys: ${knownKeys.slice(0, 12).join(', ')}... (${knownKeys.length} total)`);
    }
  }

  const todoKeys = opts.skipExisting
    ? requestedKeys.filter((k) => !existingUnitMatches(opts.out, k, allUnits[k], opts.every, opts.shadows))
    : requestedKeys;
  const skippedCount = requestedKeys.length - todoKeys.length;
  if (skippedCount > 0) {
    console.log(`Skipping ${skippedCount}/${requestedKeys.length} already up-to-date unit(s).`);
  }
  if (todoKeys.length === 0) {
    console.log('All requested units are already baked and up to date.');
    return;
  }

  const tTotal0 = Date.now();
  const stagingDir = mkdtempSync(join(tmpdir(), 'crossing-bake-stage-'));
  const { server, port } = await startBakeServer(stagingDir);
  let browser = null;

  try {
    console.log(`Starting headless Chrome WebGPU baker (${encoder.kind}: ${encoder.bin})`);
    console.log(`Mode: ${opts.every ? 'every (32 px cells, no meshlets)' : 'core (96 px cells, meshlets)'}, uastc_level=${opts.uastcLevel}, zstd=${opts.zstdLevel}, pack_concurrency=${opts.packConcurrency}`);
    console.log(`Units (${todoKeys.length}): ${todoKeys.length <= 12 ? todoKeys.join(', ') : `${todoKeys.slice(0, 6).join(', ')} ... (${todoKeys.length} total)`}`);
    console.log(`Output: ${opts.out}`);

    browser = await puppeteer.launch({
      executablePath: opts.chrome,
      headless: 'new',
      pipe: true,
      protocolTimeout: 600000,
      args: [
        '--no-sandbox',
        '--mute-audio',
        '--enable-unsafe-webgpu',
        '--enable-features=Vulkan,WebGPUDeveloperFeatures',
        '--ignore-gpu-blocklist',
        '--use-angle=metal',
        '--window-size=1600,900',
        '--disable-frame-rate-limit',
        '--disable-gpu-vsync',
      ],
      defaultViewport: { width: 1600, height: 900 },
    });

    const page = await browser.newPage();
    const consoleErrors = [];
    page.on('console', (msg) => {
      const text = msg.text();
      if (msg.type() === 'error') {
        consoleErrors.push(text);
        console.error(`  [browser error] ${text}`);
      } else if (/WebGPU|WGSL|TSL|bake|error/i.test(text)) {
        console.log(`  [browser ${msg.type()}] ${text}`);
      }
    });
    page.on('pageerror', (err) => {
      const text = String(err?.stack || err);
      consoleErrors.push(text);
      console.error(`  [pageerror] ${text}`);
    });

    const driverUrl = `http://127.0.0.1:${port}/__bake-driver.html`;
    await page.goto(driverUrl, { waitUntil: 'domcontentloaded', timeout: 120000 });
    await page.waitForFunction(
      () => window.__bakeDriverReady === true || typeof window.__bakeDriverError === 'string',
      { timeout: 120000, polling: 200 },
    );

    const initError = await page.evaluate(() => window.__bakeDriverError || null);
    if (initError) {
      throw new Error(`Bake driver failed to initialize:\n${initError}`);
    }

    const adapterInfo = await page.evaluate(() => window.__bakeDriverInfo || {});
    console.log(
      `WebGPU adapter: ${adapterInfo.adapter || '(unspecified)'}${adapterInfo.fallback ? ' [fallback]' : ''}`,
    );

    const browserKeys = await page.evaluate(() => window.__getUnitKeys());
    for (const k of todoKeys) {
      if (!browserKeys.includes(k)) {
        throw new Error(`Unit "${k}" not present in browser armyUnits.mjs`);
      }
    }

    mkdirSync(opts.out, { recursive: true });
    const rows = [];
    const bakeOpts = opts.every
      ? { shadows: opts.shadows, ...EVERY_BAKE_OPTS }
      : { shadows: opts.shadows };

    // Bounded-concurrency KTX2 pack pool pipelined with sequential Chrome bakes.
    const packQueue = [];
    let activePacks = 0;
    let packError = null;
    const drainPackQueue = () => {
      while (activePacks < opts.packConcurrency && packQueue.length > 0 && !packError) {
        const job = packQueue.shift();
        activePacks++;
        packUnit(job.params).then(
          (packed) => {
            activePacks--;
            rows.push(packed);
            console.log(
              `  [packed ${rows.length}/${todoKeys.length}] ${packed.key} (${(packed.packMs / 1000).toFixed(2)}s): `
              + `colour=${formatBytes(packed.colour.ktx2)}, motion=${formatBytes(packed.motion.ktx2)}`
              + `${packed.shadow ? `, shadow=${formatBytes(packed.shadow.ktx2)}` : ''}, data.bin=${formatBytes(packed.binBytes)}`,
            );
            job.resolve(packed);
            drainPackQueue();
          },
          (err) => {
            activePacks--;
            packError = packError || err;
            job.reject(err);
            drainPackQueue();
          },
        );
      }
    };
    const packPromises = [];
    const enqueuePack = (params) => {
      const p = new Promise((resolve, reject) => {
        packQueue.push({ params, resolve, reject });
        drainPackQueue();
      });
      packPromises.push(p);
      return p;
    };

    for (const [idx, key] of todoKeys.entries()) {
      if (packError) throw packError;
      // Backpressure so staging disk never grows past ~2x concurrency units.
      while (packQueue.length + activePacks >= opts.packConcurrency * 2) {
        await new Promise((r) => setTimeout(r, 50));
        if (packError) throw packError;
      }
      const bakeSummary = await page.evaluate(
        (unitKey, options) => window.__bakeUnit(unitKey, options),
        key,
        bakeOpts,
      );
      console.log(
        `[baked ${idx + 1}/${todoKeys.length}] ${key} in ${(bakeSummary.bakeMs / 1000).toFixed(2)}s `
        + `(${bakeSummary.colour.width}×${bakeSummary.colour.height}, `
        + `m ${bakeSummary.motion.width}×${bakeSummary.motion.height}`
        + `${bakeSummary.shadow ? `, s ${bakeSummary.shadow.width}×${bakeSummary.shadow.height}` : ''})`,
      );
      enqueuePack({
        key,
        bakeSummary,
        unitStageDir: join(stagingDir, key),
        unitOutDir: join(opts.out, key),
        opts,
        encoder,
      });
    }

    await page.evaluate(() => window.__disposeBakeDriver?.());
    await Promise.all(packPromises);
    if (packError) throw packError;
    printSummaryTable(rows, opts.out, Date.now() - tTotal0);

    if (consoleErrors.length > 0) {
      console.warn(`\nWarning: ${consoleErrors.length} browser console/page error(s) occurred during baking.`);
    }
  } finally {
    if (browser) await browser.close().catch(() => {});
    server.close();
    rmSync(stagingDir, { recursive: true, force: true });
  }
}

main().catch((err) => {
  console.error(err?.stack || err);
  process.exit(1);
});
