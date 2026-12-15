#!/usr/bin/env node
/**
 * Optimize, pre-gzip, and sync `/crossing/` binary assets (models/*.glb, textures/*,
 * chants/*.mp3, lotr-preview.mp3, lotr-compare-hd.mp4) to Cloudflare R2
 * (`r2:shards-assets/crossing/`), updating `CROSSING_ASSET_HASHES` in
 * `public/crossing/crossingAssets.mjs` for immutable 1-year edge caching.
 *
 * Usage:
 *   node tools/sync-crossing-r2.mjs            # optimize textures + pre-gzip GLBs + upload to R2
 *   node tools/sync-crossing-r2.mjs --dry-run  # preview sizes & hashes without uploading
 */
import crypto from 'node:crypto';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import zlib from 'node:zlib';
import { execFileSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(__dirname, '..');
const CROSSING_DIR = path.join(ROOT, 'public', 'crossing');
const ASSETS_JS = path.join(CROSSING_DIR, 'crossingAssets.mjs');
const DRY_RUN = process.argv.includes('--dry-run');
const R2_REMOTE = 'r2:shards-assets/crossing';

const PRIVATE_EXCLUDE = (rel) =>
  rel.endsWith('.bak') ||
  rel.includes('.DS_Store');

const MIME_BY_EXT = {
  '.glb': 'model/gltf-binary',
  '.webp': 'image/webp',
  '.avif': 'image/avif',
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.png': 'image/png',
  '.mp3': 'audio/mpeg',
  '.mp4': 'video/mp4',
  '.m4a': 'audio/mp4',
  '.wav': 'audio/wav',
  '.json': 'application/json; charset=utf-8',
};

function walkFiles(dir, prefix = '') {
  const out = [];
  if (!fs.existsSync(dir)) return out;
  for (const ent of fs.readdirSync(dir, { withFileTypes: true })) {
    if (ent.name.startsWith('.')) continue;
    const full = path.join(dir, ent.name);
    const rel = prefix ? `${prefix}/${ent.name}` : ent.name;
    if (ent.isDirectory()) out.push(...walkFiles(full, rel));
    else out.push({ full, rel });
  }
  return out;
}

function sha8(buf) {
  return crypto.createHash('sha256').update(buf).digest('hex').slice(0, 8);
}

// 1. Collect all publishable models/*, textures/*, chants/*, and root audio/video tracks
const rootMedia = ['lotr-preview.mp3', 'lotr-compare-hd.mp4']
  .map((rel) => ({ full: path.join(CROSSING_DIR, rel), rel }))
  .filter(({ full }) => fs.existsSync(full));

const candidates = [
  ...walkFiles(path.join(CROSSING_DIR, 'models'), 'models'),
  ...walkFiles(path.join(CROSSING_DIR, 'textures'), 'textures'),
  ...walkFiles(path.join(CROSSING_DIR, 'chants'), 'chants'),
  ...rootMedia,
].filter(({ full, rel }) => {
  if (PRIVATE_EXCLUDE(rel)) return false;
  const ext = path.extname(rel).toLowerCase();
  if ((ext === '.jpg' || ext === '.jpeg' || ext === '.png') && fs.existsSync(full.slice(0, -ext.length) + '.webp')) {
    return false;
  }
  return true;
});

if (!candidates.length) {
  console.error('No publishable files found under public/crossing/{models,textures}');
  process.exit(1);
}

const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'crossing-r2-'));
const hashes = {};
let totalRaw = 0;
let totalWire = 0;

try {
  for (const { full, rel } of candidates) {
    const ext = path.extname(rel).toLowerCase();
    const mime = MIME_BY_EXT[ext] || 'application/octet-stream';
    const raw = fs.readFileSync(full);
    const hash = sha8(raw);
    hashes[rel] = hash;
    totalRaw += raw.length;

    // Pre-gzip GLBs & JSONs (images like WebP/AVIF/JPG/PNG are already entropy-coded).
    const shouldGzip = ext === '.glb' || ext === '.json';
    let uploadPath = full;
    let wireBytes = raw.length;
    const args = [
      'copyto',
      '',
      `${R2_REMOTE}/${rel}`,
      '--checksum',
      '--header-upload', 'Cache-Control: public, max-age=31536000, immutable',
      '--header-upload', `Content-Type: ${mime}`,
    ];

    if (shouldGzip) {
      const gz = zlib.gzipSync(raw, { level: 9 });
      if (gz.length < raw.length * 0.96) {
        uploadPath = path.join(tmpDir, rel.replace(/\//g, '__') + '.gz');
        fs.writeFileSync(uploadPath, gz);
        wireBytes = gz.length;
        args.push('--header-upload', 'Content-Encoding: gzip');
      }
    }
    args[1] = uploadPath;
    totalWire += wireBytes;

    const pct = ((1 - wireBytes / Math.max(1, raw.length)) * 100).toFixed(1);
    const tag = args.includes('Content-Encoding: gzip') ? `gzip -${pct}%` : 'direct';
    console.log(
      `${DRY_RUN ? '[DRY]' : '[R2] '} ${rel.padEnd(46)} ${(raw.length / 1024).toFixed(0).padStart(6)} KB -> ${(wireBytes / 1024).toFixed(0).padStart(6)} KB  (${tag}, v=${hash})`
    );

    if (!DRY_RUN) {
      execFileSync('rclone', args, { stdio: 'pipe' });
    }
  }
} finally {
  fs.rmSync(tmpDir, { recursive: true, force: true });
}

// 2. Stamp CROSSING_ASSET_HASHES into public/crossing/crossingAssets.mjs
const sortedHashes = Object.fromEntries(Object.entries(hashes).sort(([a], [b]) => a.localeCompare(b)));
const jsSrc = fs.readFileSync(ASSETS_JS, 'utf8');
const replacement = `export const CROSSING_ASSET_HASHES = ${JSON.stringify(sortedHashes, null, 2)};`;
const nextJs = jsSrc.replace(/export const CROSSING_ASSET_HASHES = \{[\s\S]*?\};/, replacement);
if (nextJs === jsSrc && !jsSrc.includes(replacement)) {
  console.error('Failed to update CROSSING_ASSET_HASHES in crossingAssets.mjs');
  process.exit(1);
}
if (!DRY_RUN) {
  fs.writeFileSync(ASSETS_JS, nextJs, 'utf8');
}

console.log(
  `\n${DRY_RUN ? 'Dry run' : 'Synced'} ${candidates.length} assets: ${(totalRaw / 1048576).toFixed(2)} MB raw -> ${(totalWire / 1048576).toFixed(2)} MB wire (-${((1 - totalWire / Math.max(1, totalRaw)) * 100).toFixed(1)}%).`
);
