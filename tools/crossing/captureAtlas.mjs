#!/usr/bin/env node
// After npm run build:pages, hold the GPU slot and run:
// node tools/crossing/captureAtlas.mjs output/review grey-havens erebor isengard
// Add --flight after the directory for the full world and a second frame
// of each flight stop to check motion. Prefixes keep the two views together.
// With no place arguments, visit every district through the public search UI.
import assert from 'node:assert/strict';
import { createReadStream, mkdirSync, statSync } from 'node:fs';
import { createServer } from 'node:http';
import { extname, join, resolve, sep } from 'node:path';
import { setTimeout as pause } from 'node:timers/promises';
import puppeteer from 'puppeteer-core';
import { sites } from '../../public/crossing/atlasDistricts.mjs';

const [dir = 'output/atlas', ...ids] = process.argv.slice(2);
const flight = ids[0] === '--flight';
if (flight) ids.shift();
if (!ids.length) ids.push(...sites.map(site => site.id));
for (const id of ids) assert.match(id, /^[a-z0-9-]+$/);
mkdirSync(dir, { recursive: true });

const root = resolve('out');
const prefix = '/lotr-middle-earth/';
const types = {
  '.html':'text/html', '.css':'text/css', '.mjs':'text/javascript', '.js':'text/javascript',
  '.woff2':'font/woff2', '.svg':'image/svg+xml', '.wasm':'application/wasm',
};
const server = createServer((req, res) => {
  const url = new URL(req.url, 'http://localhost');
  const path = url.pathname;
  const file = resolve(root, path.slice(prefix.length) + (path.endsWith('/') ? 'index.html' : ''));
  if (!path.startsWith(prefix) || !file.startsWith(root + sep) || !statSync(file, {throwIfNoEntry:false})?.isFile()) {
    res.writeHead(404).end();
    return;
  }
  res.setHeader('Content-Type', types[extname(file)] ?? 'application/octet-stream');
  createReadStream(file).on('error', () => res.destroy()).pipe(res);
});
await new Promise(done => server.listen(0, '127.0.0.1', done));
let browser;
try {
  browser = await puppeteer.launch({
    executablePath: process.env.CHROME_PATH || '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome',
    headless:true,
    args:['--enable-unsafe-webgpu', '--enable-features=Metal', '--ignore-gpu-blocklist'],
  });
  const page = await browser.newPage();
  const errors = [];
  page.on('pageerror', error => errors.push(error.message));
  page.on('console', msg => { if (msg.type() === 'error') errors.push(msg.text()); });
  await page.setViewport({width:1440, height:900});
  const base = 'http://127.0.0.1:' + server.address().port + prefix;
  if (flight) {
    await page.goto(base + 'muster-lab/?mode=fly&place=isengard&count=1000', {waitUntil:'domcontentloaded'});
    try {
      await page.waitForFunction(() => typeof window.__musterWorldPlace === 'function', {timeout:160000});
    } catch (error) {
      // A failed asset or shader can leave the HUD showing a useful error
      // long before the flight controller becomes available.
      const hud = await page.evaluate(() => document.body.innerText.slice(0, 600)).catch(() => '');
      console.error('Flight startup failed', hud, errors.slice(0,6));
      throw error;
    }
    for (const [index,id] of ids.entries()) {
      await page.evaluate(place => window.__musterWorldPlace(place), id);
      await pause(index === 0 ? 7800 : 3200);
      if (!await page.evaluate(() => document.body.innerText.includes('Show HUD'))) await page.keyboard.press('h');
      await pause(1600);
      for (const suffix of ['', '-later']) {
        if (suffix) await pause(1200);
        await page.screenshot({path:join(dir, 'flight-' + id + suffix + '.jpg'), quality:93});
        assert.deepEqual(errors, []);
      }
      console.log(id, await page.evaluate(() => document.body.innerText.slice(0, 95)));
    }
  } else {
    await page.goto(base + 'atlas/');
    await page.waitForSelector('[aria-label="Overview"]');
    for (const [index, id] of ids.entries()) {
      await page.keyboard.press('/');
      await page.waitForSelector('dialog input', {visible:true});
      if (index === 0) {
        await page.click('dialog [aria-pressed="false"]');
        const count = await page.$$eval('dialog [data-row]', rows => rows.length);
        assert.ok(count >= sites.length);
      }
      await page.type('dialog input', id);
      await page.keyboard.press('Enter');
      await page.waitForFunction(target => {
        const params = new URLSearchParams(location.search);
        return params.get('place') === target && params.get('map') !== 'illustrated';
      }, {}, id);
      await pause(index === 0 ? 6200 : 2600);
      await page.keyboard.press('h');
      await pause(420);
      await page.screenshot({path:join(dir, id + '.jpg'), quality:93});
      console.log(id);
      assert.deepEqual(errors, []);
      await page.keyboard.press('h');
      await pause(100);
    }
  }
} finally {
  await browser?.close();
  server.close();
}
