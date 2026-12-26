// Ink and watercolour atlas. Coordinates are kilometres east and south of Isengard.
// All geography is sampled from the same modules as the relief view.
import { coastline, relief, noise } from './atlasRelief.mjs';
import { forestDensity, forestBiome, hash, FIR, FOREST_GOLD, MIRK } from './atlasWoodlands.mjs';
import { lakes, rivers } from './atlasWaters.mjs';
import { roads } from './atlasRoads.mjs';
import { places, extraPlaces } from './atlasPlaces.mjs';

const TAU = Math.PI * 2;
const serif = 'Georgia, "Palatino Linotype", serif';
const ink = '#432d20';
const paper = '#f4e2b9';
const water = '#95b5b0';
const clamp = t => Math.min(1, Math.max(0, t));

function sheet(size) {
  const canvas = document.createElement('canvas');
  canvas.width = canvas.height = size;
  return canvas.getContext('2d');
}

function stroke(c, path, colour, width) {
  c.lineWidth = width;
  c.strokeStyle = colour;
  c.stroke(path);
}

function paint(c, path, colour) {
  c.fillStyle = colour;
  c.fill(path);
}

function circle(x, y, r) {
  const p = new Path2D();
  p.arc(x, y, r, 0, TAU);
  return p;
}

function trace(path, points) {
  path.moveTo(points[0][0], points[0][1]);
  for (let i = 1; i < points.length; i++) path.lineTo(points[i][0], points[i][1]);
}

// Lay a fine, seamless fibre pattern over the scenery. Keep it out of the ink lettering.
function grain() {
  const size = 384, c = sheet(size);
  const image = c.createImageData(size, size);
  for (let i = 0; i < size * size; i++) {
    const x = i % size, y = Math.floor(i / size);
    const t = hash(x, y, 91) + hash(x >> 1, y >> 1, 57) * .55 + hash(x >> 3, y >> 1, 5) * .32;
    image.data[4 * i] = image.data[4 * i + 1] = image.data[4 * i + 2] = t > .935 ? 255 : 47;
    image.data[4 * i + 3] = Math.abs(t - .935) * 36;
  }
  c.putImageData(image, 0, 0);
  return c.canvas;
}

function mountain(c, x, y, size, seed, snow) {
  c.save();
  c.translate(x, y);
  c.scale(size * (.86 + .36 * seed), size);
  const peak = new Path2D('M-12 0 L-8 -3 -7 -5 -5 -6 -1 -13 1 -12 4 -7 7 -5 8 -2 13 1');
  paint(c, peak, '#dfc398');
  paint(c, new Path2D('M-1 -13 L1 -12 4 -7 7 -5 8 -2 13 1 4 -1 1 -4 -1 -5 0 -8 Z'), '#977956');
  if (snow) paint(c, new Path2D('M-5 -6 L-1 -13 1 -12 4 -7 1 -8 0 -7 -1 -9 -3 -6 -3 -8 Z'), '#fff3d9');
  stroke(c, peak, '#62492f', .83);
  stroke(c, new Path2D('M-1 -11 L-2 -7 -5 -4 -7 -1 M-1 -7 L-2 -5 -3 -4 M2 -9 L6 -3 M2 -6 L5 -2 M6 -5 L9 -1'), '#755738', .56);
  c.restore();
}

function wood(c, x, y, size, kind) {
  c.save();
  c.translate(x, y);
  c.scale(size, size);
  const pine = kind === FIR || kind === MIRK;
  const crown = new Path2D(pine
    ? 'M0 -13 L-3 -7 -2 -7 -4 -4 -2 -4 -5 -1 0 -2 5 -1 2 -5 4 -4 2 -8 3 -7 Z'
    : 'M-2 -2 Q-7 -3 -4 -7 Q-4 -11 -1 -10 Q2 -13 4 -8 Q7 -5 4 -4 Q4 -1 0 -2 Z');
  paint(c, crown, kind === FOREST_GOLD ? '#d4a444' : pine ? '#65745a' : '#97a069');
  stroke(c, crown, '#414e38', .78);
  stroke(c, new Path2D('M0 1 L0 -6 M0 -3 L2 -5 M0 -4 L-2 -6 M-3 1 L2 1'), '#444832', .72);
  c.restore();
}

// A 256 px patch has 24 sample intervals. Its extra margin supplies both
// the bilinear wash and the same neighbouring symbols on either side of a seam.
const cells = 24;
const step = 256 / cells;
function landscape(i, j, span, wash) {
  const c = sheet(384);
  c.scale(1.5, 1.5);
  c.lineJoin = c.lineCap = 'round';
  const image = wash.createImageData(cells + 2, cells + 2);
  const symbols = [];
  for (let b = -2; b < cells + 3; b++) for (let a = -3; a < cells + 3; a++) {
    const u = i * cells + a, v = j * cells + b;
    const seed = hash(u, v, 23), jitter = hash(u, v, 47);
    const x = (u + .5) * span / cells, z = (v + .5) * span / cells;
    const h = x < -1350 || x > 1550 || z < -1460 || z > 1250 ? .16 : relief(x, z);
    const trees = forestDensity(x, z, h);
    if (a >= -1 && b >= -1 && a <= cells && b <= cells) {
      const k = ((b + 1) * image.width + a + 1) * 4;
      const shade = 9 * noise(x / 94, z / 94) + 6 * noise(x / 26, z / 26)
        + seed * 7 - Math.min(37, Math.max(0, h - .38) * 24);
      const dry = clamp((z - 480) / 430) + clamp((x - 630) / 420) * .55;
      image.data[k] = 239 + shade - 79 * trees;
      image.data[k + 1] = 220 + shade - 49 * trees - 18 * dry;
      image.data[k + 2] = 177 + shade - 53 * trees - 27 * dry;
      image.data[k + 3] = 255;
    }
    const px = (a + .12 + .76 * seed) * step, py = (b + .15 + .7 * jitter) * step;
    if (h > .64 && seed < .4 + h * .16) {
      symbols.push([mountain, px, py, Math.min(1.57, .45 + h * .37) * (.86 + jitter * .3), seed, h > 1.7]);
    } else if (trees > .09 && hash(u, v, 103) < trees * 1.37) {
      symbols.push([wood, px, py, .7 + jitter * .44, forestBiome(x, z)]);
    } else if (h > 0 && jitter < .065) {
      symbols.push([null, px, py]);
    }
  }
  wash.putImageData(image, 0, 0);
  c.drawImage(wash.canvas, -step, -step, 256 + 2 * step, 256 + 2 * step);
  const tuft = new Path2D('M-4 0 L-6 -2 M-2 0 L-2 -3 M0 0 L2 -2 M4 1 L7 1');
  for (const [draw, x, y, size, seed, snow] of symbols) {
    if (draw) draw(c, x, y, size, seed, snow);
    else {
      c.save();
      c.translate(x, y);
      stroke(c, tuft, '#85613585', .85);
      c.restore();
    }
  }
  return c.canvas;
}

function geography() {
  const coast = new Path2D(), paths = new Path2D(), streams = new Path2D(), great = new Path2D();
  trace(coast, [[coastline[0][0], -50000], ...coastline, [coastline.at(-1)[0], 50000]]);
  const sea = new Path2D(coast);
  sea.lineTo(-50000, 50000);
  sea.lineTo(-50000, -50000);
  sea.closePath();
  for (const river of rivers) trace(river.name === 'Anduin' ? great : streams, river.points);
  for (const road of roads) trace(paths, road.points);
  const pools = new Path2D();
  for (const { x, z, rx, rz } of lakes) {
    pools.moveTo(x + rx, z);
    pools.ellipse(x, z, rx, rz, 0, 0, TAU);
  }
  return { sea, coast, pools, streams, great, paths };
}

function waterways(c, {sea, coast, pools, streams, great, paths}, km, waves) {
  c.save();
  paint(c, sea, water);
  c.save();
  c.clip(sea);
  stroke(c, coast, '#bcd0bb', 20 * km);
  stroke(c, coast, '#dbd9b9', 10 * km);
  stroke(c, coast, '#f5e2b7', 4 * km);
  c.scale(km, km);
  c.fillStyle = waves;
  // Use the clip bounds even if the viewer has zoomed far in.
  const m = c.getTransform();
  c.fillRect(-m.e / m.a, -m.f / m.d, c.canvas.width / m.a, c.canvas.height / m.d);
  c.restore();
  stroke(c, coast, '#42584a', 1.4 * km);
  stroke(c, streams, '#4d7b80', Math.max(.12, 1.22 * km));
  stroke(c, great, '#356b77', Math.max(.4, 2 * km));
  paint(c, pools, water);
  stroke(c, pools, '#476e6d', km);
  c.setLineDash([4 * km, 3 * km]);
  stroke(c, paths, '#995131', 1.35 * km);
  c.restore();
}

function waveTile() {
  const c = sheet(150);
  const waves = new Path2D('M13 15 q4 4 8 0 q4 4 8 0 M19 20 q4 3 8 0 M90 75 q4 4 8 0 q4 4 8 0 q4 4 8 0 M95 80 q4 3 8 0 M44 127 q4 4 8 0 q4 4 8 0 M110 27 q4 3 8 0 M18 59 q4 3 8 0');
  stroke(c, waves, '#39585466', 1);
  return c.canvas;
}

function compass(c, x, y, radius) {
  c.save();
  c.translate(x, y);
  c.scale(radius / 40, radius / 40);
  c.globalAlpha = .88;
  paint(c, circle(0, 0, 28), '#f3dfb3de');
  for (const r of [19, 25, 28]) stroke(c, circle(0, 0, r), ink, .8);
  const tick = new Path2D('M0 -26 V-28');
  for (let i = 0; i < 48; i++) {
    stroke(c, tick, ink, 1);
    c.rotate(TAU / 48);
  }
  for (let i = 0; i < 8; i++) {
    const length = i % 2 ? 24 : 40;
    const point = new Path2D(`M-5 0 L0 -${length} L5 0 Z`);
    paint(c, point, paper);
    paint(c, new Path2D(`M0 0 L0 -${length} L5 0 Z`), i ? ink : '#a8331c');
    stroke(c, point, ink, .8);
    c.rotate(TAU / 8);
  }
  paint(c, circle(0, 0, 5), ink);
  paint(c, circle(0, 0, 3), '#c28b3a');
  c.fillStyle = ink;
  c.font = 'bold 16px ' + serif;
  c.textAlign = 'center';
  c.fillText('N', 0, -45);
  c.restore();
}

// Engraved tall ship in the Great Sea.
function ship(c, x, y, scale) {
  c.save();
  c.translate(x, y);
  c.scale(scale, scale);
  const hull = new Path2D('M-34 1 Q-26 6 1 6 Q25 6 37 0 L26 10 Q21 14 13 14 L-20 14 Q-27 13 -34 1Z');
  paint(c, hull, '#74482e');
  stroke(c, hull, ink, 1);
  stroke(c, new Path2D('M-28 6 Q0 11 29 6 M-22 10 Q0 13 21 10'), '#d9b779', 1);
  stroke(c, new Path2D('M-25 3 L-4 -44 28 3 M-4 -44 V7 M16 -34 V6 M16 -32 L38 1 M21 5 L44 -4'), ink, 1.1);
  for (const [u, v, s] of [[-4, -36, 1], [16, -27, .73]]) {
    c.save();
    c.translate(u, v);
    c.scale(s, s);
    const sail = new Path2D('M-11 0 L10 0 Q19 14 11 33 Q0 30 -12 33 Q-3 15 -11 0Z');
    paint(c, sail, '#f3e6c5');
    stroke(c, sail, ink, 1.1);
    stroke(c, new Path2D('M-13 0 H12 M-9 4 Q-4 20 -10 31 M-6 4 Q-2 20 -7 31'), '#967954', .9);
    paint(c, new Path2D('M0 -8 Q-6 -11 -16 -6 L0 -4 Z'), '#a73d2c');
    c.restore();
  }
  stroke(c, new Path2D('M-44 14 q6 -2 12 0 t12 0 t12 0 t12 0 t12 0 t12 0 t12 0 M-32 18 Q-12 16 7 18 T35 18 M-9 21 H18'), '#405b57', .9);
  c.restore();
}

const seats = new Set(['minas-tirith', 'edoras', 'rivendell', 'helms-deep', 'grey-havens', 'osgiliath', 'fornost', 'dale', 'umbar']);
const towers = new Set(['isengard', 'barad-dur', 'minas-morgul', 'black-gate', 'dol-guldur', 'weathertop']);
const principal = ['shire', 'rivendell', 'isengard', 'minas-tirith', 'mount-doom', 'erebor', 'mirkwood', 'moria', 'grey-havens', 'lorien', 'helms-deep', 'edoras', 'barad-dur', 'bree'];
const realms = [
  ['ERIADOR', -427, -320], ['ROHAN', 176, 27], ['GONDOR', 230, 332], ['MORDOR', 730, 318],
  ['RHÛN', 889, -429], ['FORODWAITH', -395, -1180], ['ENEDWAITH', -202, 5], ['RHOVANION', 602, -470],
  ['BELEGAER', -800, 317], ['BAY OF BELFALAS', -133, 611],
];

function labels(c, targets, {width, height, x, z, selected, kmPerPixel: km}) {
  const X = u => width * .5 + (u - x) / km;
  const Y = v => height * .5 + (v - z) / km;
  const small = width < 710;
  const radius = small ? 26 : 38;
  const cx = width - (small ? 40 : 75), cy = small ? 160 : 145;
  const occupied = [];
  const hit = [];
  if (height > 380) {
    compass(c, cx, cy, radius);
    occupied.push({x: cx - radius, y: cy - radius * 1.55, width: 2 * radius, height: 2.55 * radius});
  }
  const fits = b => b.x >= 4 && b.x + b.width < width - 4 && b.y >= 8 && b.y + b.height < height - 4 &&
    !occupied.some(a => a.x < b.x + b.width + 3 && a.x + a.width + 3 > b.x &&
      a.y < b.y + b.height + 3 && a.y + a.height + 3 > b.y);
  const castle = new Path2D('M-8 5 V-6 L-6 -10 -4 -6 V-2 H-3 V-9 L0 -14 3 -9 V-2 H4 V-6 L6 -10 8 -6 V5 H2 V2 Q0 -2 -2 2 V5 Z');
  const spire = new Path2D('M-6 5 L-4 1 -4 -11 -6 -15 -3 -14 -1 -12 0 -18 1 -12 3 -14 6 -15 4 -11 4 1 6 5 Z');
  c.textBaseline = 'middle';
  c.textAlign = 'left';
  function mark(p, major) {
    const active = p.id === selected;
    const px = X(p.x), py = Y(p.z);
    if (px < 0 || py < 0 || px > width || py > height) return;
    const symbol = towers.has(p.id) ? spire : seats.has(p.id) ? castle : null;
    const size = active ? 19 : major ? 16 : km > .9 ? 12 : 14;
    c.font = (major || active ? 'bold ' : '') + size + 'px ' + serif;
    const w = Math.ceil(c.measureText(p.name).width) + 9;
    const h = size + 7;
    const r = active ? 16 : symbol ? 11 : 6;
    const pin = {x:px - r, y:py - (symbol ? 18 : r), width:2 * r, height:r + (symbol ? 18 : r)};
    if (!active && !fits(pin)) return;
    const options = [
      {x:px + r, y:py - h / 2}, {x:px - w - r, y:py - h / 2},
      {x:px - w / 2, y:py + r}, {x:px - w / 2, y:pin.y - h},
    ];
    const rect = options.map(pos => ({ ...pos, width:w, height:h })).find(fits);
    if (!rect && !active) return;
    occupied.push(pin);
    hit.push({...pin, id:p.id});
    const colour = active ? '#9a2619' : ink;
    if (active) {
      paint(c, circle(px, py, 13), paper);
      stroke(c, circle(px, py, 13), colour, 2);
      stroke(c, circle(px, py, 10), colour, .8);
    }
    if (symbol) {
      c.save();
      c.translate(px, py);
      if (active) { c.translate(0, 3); c.scale(.73, .73); }
      stroke(c, symbol, paper, 2.6);
      paint(c, symbol, colour);
      c.restore();
    } else {
      paint(c, circle(px, py, major ? 5 : 3.5), paper);
      stroke(c, circle(px, py, major ? 5 : 3.5), colour, 1.5);
      if (major || active) paint(c, circle(px, py, 2.3), colour);
    }
    if (!rect) return;
    occupied.push(rect);
    hit.push({...rect, id:p.id});
    c.strokeStyle = paper;
    c.lineWidth = 4;
    c.strokeText(p.name, rect.x + 4, rect.y + h / 2);
    c.fillStyle = colour;
    c.fillText(p.name, rect.x + 4, rect.y + h / 2);
  }
  const current = targets.find(p => p.id === selected);
  if (current) mark(current, true);
  for (const p of targets) if (p !== current && principal.includes(p.id) && (p.id !== 'shire' || km > .45)) mark(p, true);
  if (km > .38) {
    c.save();
    const size = 14 + 7 * clamp(1.8 / km);
    c.font = size + 'px ' + serif;
    c.letterSpacing = '3px';
    for (const [name, u, v] of realms) {
      const w = c.measureText(name).width;
      const rect = {x:X(u) - w / 2, y:Y(v) - size / 2, width:w, height:size};
      if (!fits(rect)) continue;
      occupied.push(rect);
      const sea = v === 317 || v === 611;
      c.strokeStyle = sea ? '#b8c9bb' : '#efdcb3b8';
      c.lineWidth = 3;
      c.strokeText(name, rect.x, Y(v));
      c.fillStyle = sea ? '#30505a' : '#874328';
      c.fillText(name, rect.x, Y(v));
    }
    c.restore();
  }
  if (km < 4.5) for (const p of targets) {
    if (p === current || principal.includes(p.id)) continue;
    if (km > 1.1 && (p.id.startsWith('beacon') || !places.includes(p))) continue;
    mark(p, false);
  }
  return hit;
}

export function createIllustration() {
  const geographyPaths = geography();
  const targets = [...places, ...extraPlaces].sort((a,b) =>
    (principal.indexOf(a.id) + 1 || 99) - (principal.indexOf(b.id) + 1 || 99));
  const tiles = new Map();
  const wash = sheet(cells + 2);
  let fibres, waves;
  function draw(c, view) {
    const {width, height, x, z, kmPerPixel: km} = view;
    if (!(width > 0 && height > 0 && km > 0 && Number.isFinite(km))) return [];
    fibres ??= c.createPattern(grain(), 'repeat');
    waves ??= c.createPattern(waveTile(), 'repeat');
    c.save();
    c.lineJoin = c.lineCap = 'round';
    const left = x - width * .5 * km, top = z - height * .5 * km;
    const span = 256 * 2 ** Math.round(Math.log2(km));
    const size = span / km;
    // Round shared edges in device pixels to avoid hairlines on fractional DPR.
    const dpr = c.getTransform().a;
    const snap = n => Math.round(n * dpr) / dpr;
    for (let j = Math.floor(top / span); j < (top + height * km) / span; j++) {
      for (let i = Math.floor(left / span); i < (left + width * km) / span; i++) {
        const key = [i, j, span].join('/');
        const tile = tiles.get(key) ?? landscape(i, j, span, wash);
        tiles.delete(key);
        tiles.set(key, tile);
        const px = (i * span - left) / km, py = (j * span - top) / km;
        c.drawImage(tile, snap(px), snap(py), snap(px + size) - snap(px), snap(py + size) - snap(py));
      }
    }
    while (tiles.size > 120) tiles.delete(tiles.keys().next().value);
    c.save();
    c.scale(1 / km, 1 / km);
    c.translate(-left, -top);
    waterways(c, geographyPaths, km, waves);
    c.restore();
    const sx = (-800 - left) / km, sy = (317 - top) / km - 57;
    if (sx > -80 && sx < width + 80 && sy > -80 && sy < height + 80) ship(c, sx, sy, Math.min(1.4, 2.4 / km));
    c.fillStyle = fibres;
    c.fillRect(0, 0, width, height);
    const radius = Math.hypot(width, height) * .5;
    const patina = c.createRadialGradient(width / 2, height / 2, radius * .4, width / 2, height / 2, radius);
    patina.addColorStop(0, '#703a1000');
    patina.addColorStop(.82, '#703a101e');
    patina.addColorStop(1, '#44200b62');
    c.fillStyle = patina;
    c.fillRect(0, 0, width, height);
    if (view.route?.length) {
      c.save();
      const trail = new Path2D();
      for (const [u, v] of view.route) trail.lineTo((u - left) / km, (v - top) / km);
      stroke(c, trail, '#fff2c3b0', 4.4);
      c.setLineDash([6, 4]);
      stroke(c, trail, '#942e20', 2.4);
      c.restore();
    }
    const hit = labels(c, targets, view);
    c.restore();
    return hit;
  }
  return { draw, dispose() { tiles.clear(); fibres = waves = null; } };
}
