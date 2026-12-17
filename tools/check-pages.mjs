// Next copies all of public/ into the export, including ignored local media.
// Never publish a local asset that is absent from the repository.
import { execFileSync } from 'node:child_process';
import { existsSync, readdirSync, readFileSync } from 'node:fs';
import assert from 'node:assert/strict';

const tracked = new Set(execFileSync('git', ['ls-files', '-z', 'public'], { encoding: 'utf8' }).split('\0'));
for (const name of readdirSync('public', { recursive: true, withFileTypes: true })) {
  const file = name.parentPath + '/' + name.name;
  if (name.isDirectory()) continue;
  assert(name.isFile() && tracked.has(file), 'Use a clean checkout without local assets for publishing: ' + file);
}
assert(!existsSync('out/api'), 'Local preview endpoints cannot be published');
for (const route of ['', 'atlas/', 'muster-lab/', 'muster-lab/atlas/']) {
  const html = readFileSync('out/' + route + 'index.html', 'utf8');
  assert(html.includes('/lotr-middle-earth/_next/'), 'Missing GitHub Pages path for /' + route);
}
for (const name of ['crossing/army.mjs', 'crossing/musterWorld.mjs', 'basis/basis_transcoder.wasm', 'asset-manifest.json']) {
  assert(existsSync('out/' + name), 'Missing runtime file: ' + name);
}
