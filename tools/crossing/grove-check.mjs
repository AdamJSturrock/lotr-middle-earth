// Photograph the Fangorn grove and time both sets of trees on the real GPU.
//   node tools/crossing/grove-check.mjs <out dir> [--shots-only | --time-only]
import { spawn } from 'node:child_process';
import { mkdirSync, writeFileSync, existsSync } from 'node:fs';
import puppeteer from 'puppeteer-core';

const [out = 'output/grove', mode] = process.argv.slice(2), port = 3078;
mkdirSync(out, { recursive: true });
const server = spawn(process.execPath, ['tools/crossing/serve-grove.mjs', port], { stdio: 'inherit' });
await new Promise(r => setTimeout(r, 600));
const executablePath = process.env.CHROME_BIN ?? '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome';
const browser = await puppeteer.launch({ executablePath: existsSync(executablePath) ? executablePath : undefined, headless: 'new',
  args: ['--enable-unsafe-webgpu', '--use-angle=metal', '--disable-gpu-vsync', '--disable-frame-rate-limit'], defaultViewport: { width: 1920, height: 1080 } });
const VIEWS = ['path', 'roots', 'canopy', 'edge', 'above'];
const open = async query => {
  const page = await browser.newPage();
  page.on('console', m => { if (['error', 'warn'].includes(m.type())) console.log(m.type(), m.text().slice(0, 400)); });
  page.on('pageerror', e => console.log('page error', e.message));
  await page.goto('http://127.0.0.1:' + port + '/crossing/fangorn-grove.html?hud=0&dpr=1&t=12&loop=0&' + query);
  await page.waitForFunction('window.__grove?.ready || window.__grove?.failed', { timeout: 120000 });
  const failed = await page.evaluate('window.__grove.failed');
  if (failed) throw Error(failed);
  return page;
};
try {
  if (mode !== '--time-only') for (const mood of ['film', 'twilight']) {
    const page = await open('mood=' + mood);
    for (const view of VIEWS) for (const trees of ['today', 'grown', 'split']) {
      await page.evaluate(async (view, trees) => {
        const g = window.__grove;
        g.state.trees = trees; g.aim(view);
        for (let i = 0; i < 3; i++) { await new Promise(requestAnimationFrame); g.draw(); }
      }, view, trees);
      await page.screenshot({ path: `${out}/${mood}-${view}-${trees}.png` });
    }
    await page.close();
  }
  if (mode !== '--shots-only') {
    const page = await open('mood=film');
    const result = await page.evaluate(async views => {
      const g = window.__grove, { renderer } = g, timer = new g.THREE.GPUTimer(renderer), info = await navigator.gpu.requestAdapter(), table = [];
      const median = a => a.sort((x, y) => x - y)[a.length >> 1];
      async function sample(view, trees, count) {
        g.state.trees = trees; g.aim(view);
        const gpu = [], cpu = [];
        for (let i = 0; i < count + 8; i++) {
          const started = performance.now();
          timer.begin();
          g.draw();
          const result = timer.end(), spent = performance.now() - started, time = await result;
          if (!(time?.delta > 0)) throw Error('No GPU timing for ' + view + ' ' + trees);
          if (i >= 8) { gpu.push(time.delta); cpu.push(spent); }
        }
        return { gpu: median(gpu), cpu: median(cpu), calls: renderer.info.render.drawCalls, triangles: renderer.info.render.triangles, trees: Math.round(g.worlds[trees].forest.triangles), counts: [...g.worlds[trees].forest.counts] };
      }
      // Alternate, so a slow spell on the machine falls on both sides.
      for (const view of views) {
        const runs = { today: [], grown: [] };
        for (let round = 0; round < 4; round++) for (const trees of round % 2 ? ['grown', 'today'] : ['today', 'grown']) runs[trees].push(await sample(view, trees, 40));
        for (const trees of ['today', 'grown']) table.push({ view, set: trees, gpuMs: +median(runs[trees].map(r => r.gpu)).toFixed(2), spread: runs[trees].map(r => +r.gpu.toFixed(2)), cpuMs: +median(runs[trees].map(r => r.cpu)).toFixed(2), calls: runs[trees][0].calls, sceneTriangles: runs[trees][0].triangles, treeTriangles: runs[trees][0].trees, levels: runs[trees][0].counts });
      }
      return { adapter: info.info.vendor + ' ' + info.info.architecture, table };
    }, VIEWS);
    console.log(result.adapter);
    for (const r of result.table) console.log(JSON.stringify(r));
    writeFileSync(out + '/timing.json', JSON.stringify(result, null, 2));
  }
} finally {
  await browser.close();
  server.kill();
}
