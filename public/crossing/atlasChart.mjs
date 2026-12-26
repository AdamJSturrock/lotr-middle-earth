import { createIllustration } from './atlasIllustration.mjs';
import { journeyPath } from './atlasJourney.mjs';

const clamp = (n, low, high) => Math.max(low, Math.min(n, high));

// The chart shares the relief atlas's kilometre grid, selected place and clock.
// Cache the painted sheet while the route marker is moving.
export function createChart(canvas, go, changed, signal) {
  const art = createIllustration();
  const ctx = canvas.getContext('2d', { alpha: false });
  const sheet = document.createElement('canvas');
  const ink = sheet.getContext('2d', { alpha: false });
  let width, height, dpr, overview, x, z, kmPerPixel, selected, route, hits = [];
  let redraw = true;
  function resize(w, h) {
    width = w;
    height = h;
    overview = Math.max(2500 / w, 2250 / h);
    dpr = Math.min(devicePixelRatio, 2, 4096 / Math.max(width, height));
    for (const layer of [canvas, sheet]) {
      layer.width = Math.round(width * dpr);
      layer.height = Math.round(height * dpr);
    }
    for (const layer of [ctx, ink]) layer.setTransform(dpr, 0, 0, dpr, 0, 0);
    redraw = true;
  }
  function focus(id, point, isJourney, scale) {
    selected = id;
    route = isJourney ? journeyPath(id) : null;
    if (route) {
      let left = Infinity, right = -Infinity, top = Infinity, bottom = -Infinity;
      for (const [u, v] of route) {
        left = Math.min(u, left);
        right = Math.max(u, right);
        top = Math.min(v, top);
        bottom = Math.max(v, bottom);
      }
      kmPerPixel = Math.max(.065, (right - left) / (width * .8), (bottom - top) / (height * .58));
      x = (left + right) / 2;
      z = (top + bottom) / 2 + height * .055 * kmPerPixel;
    } else {
      x = point?.x ?? -35;
      z = point?.z ?? -120;
      kmPerPixel = point ? clamp(scale ?? 230 / Math.min(width, height), .055, overview) : overview;
    }
    redraw = true;
  }
  function drag(dx, dy, factor = 1, px = width / 2, py = height / 2) {
    const next = clamp(kmPerPixel * factor, .055, overview * 1.4);
    x = clamp(x - dx * kmPerPixel + (px - width / 2) * (kmPerPixel - next), -1350, 1550);
    z = clamp(z - dy * kmPerPixel + (py - height / 2) * (kmPerPixel - next), -1460, 1250);
    kmPerPixel = next;
    redraw = true;
    changed();
  }
  const sx = u => (u - x) / kmPerPixel + width / 2;
  const sy = v => (v - z) / kmPerPixel + height / 2;
  function draw(point, follow) {
    if (point && follow && (Math.abs(sx(point.x) - width / 2) > width * .43 ||
        sy(point.z) < height * .11 || sy(point.z) > height * .83)) {
      x = point.x;
      z = point.z;
      redraw = true;
    }
    if (redraw) {
      ink.save();
      hits = art.draw(ink, { width, height, x, z, kmPerPixel, selected, route });
      ink.restore();
      redraw = false;
    }
    ctx.drawImage(sheet, 0, 0, width, height);
    if (point) {
      ctx.save();
      ctx.translate(sx(point.x), sy(point.z));
      for (const [radius, color] of [[9, '#56221b'], [7, '#ffe79e'], [4.5, '#a4381f']]) {
        ctx.fillStyle = color;
        ctx.beginPath();
        ctx.arc(0, 0, radius, 0, Math.PI * 2);
        ctx.fill();
      }
      ctx.restore();
    }
  }
  const pointers = new Map();
  let down, lastTap;
  const hit = (px, py) => hits.find(b => px >= b.x && px <= b.x + b.width && py >= b.y && py <= b.y + b.height);
  function fingers() {
    const [a, b = a] = pointers.values();
    return { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2, span: Math.hypot(a.x - b.x, a.y - b.y) };
  }
  const opts = { signal };
  canvas.addEventListener('wheel', e => {
    e.preventDefault();
    drag(0, 0, Math.exp(clamp(e.deltaY * (e.deltaMode ? .045 : .0016), -1, 1)), e.offsetX, e.offsetY);
  }, { ...opts, passive: false });
  canvas.addEventListener('pointerdown', e => {
    if (e.button !== 0) return;
    canvas.setPointerCapture(e.pointerId);
    pointers.set(e.pointerId, e);
    down = pointers.size === 1 ? e : null;
  }, opts);
  canvas.addEventListener('pointermove', e => {
    if (!pointers.has(e.pointerId)) {
      canvas.style.cursor = hit(e.offsetX, e.offsetY) ? 'pointer' : '';
      return;
    }
    if (down && Math.hypot(e.x - down.x, e.y - down.y) < 4) return;
    down = null;
    const before = fingers();
    pointers.set(e.pointerId, e);
    const after = fingers();
    drag(after.x - before.x, after.y - before.y, before.span && after.span ? before.span / after.span : 1, after.x, after.y);
  }, opts);
  canvas.addEventListener('pointerup', e => {
    if (!pointers.delete(e.pointerId) || !down) return;
    down = null;
    const target = hit(e.offsetX, e.offsetY);
    if (target) go(target.id);
    else if (lastTap && e.timeStamp - lastTap.timeStamp < 350 && Math.hypot(e.x - lastTap.x, e.y - lastTap.y) < 22) {
      drag(0, 0, .5, e.offsetX, e.offsetY);
      lastTap = null;
    } else lastTap = e;
  }, opts);
  canvas.addEventListener('lostpointercapture', e => pointers.delete(e.pointerId), opts);
  return {
    resize, focus, draw, drag,
    clearSelection() { selected = ''; redraw = true; },
    view: () => ({ x, z, kmPerPixel }),
    dispose() { art.dispose(); sheet.width = sheet.height = 0; },
  };
}
