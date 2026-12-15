// Atlas coordinates and heights are kilometres. Keep the continuous canopy
// field independent of camera position and of the resident tree cells.
import { THREE } from '../vendor/crossing-cf7c979f.mjs';

function smooth(t) {
  return t <= 0 ? 0 : t >= 1 ? 1 : t * t * (3 - 2 * t);
}

function hash(x, z, salt) {
  let h = Math.imul(x, 0x1f1f1f1f) ^ Math.imul(z, 0x6c8e9cf5) ^ salt;
  h = Math.imul(h ^ (h >>> 16), 0x7feb352d);
  h = Math.imul(h ^ (h >>> 15), 0x846ca68b);
  return ((h ^ (h >>> 16)) >>> 0) / 4294967296;
}

function noise(x, z) {
  const i = Math.floor(x), j = Math.floor(z);
  const u = smooth(x - i), v = smooth(z - j);
  return (1 - v) * ((1 - u) * hash(i, j, 1729) + u * hash(i + 1, j, 1729))
    + v * ((1 - u) * hash(i, j + 1, 1729) + u * hash(i + 1, j + 1, 1729));
}

const FIR = 0, LEAF = 1, GOLD = 2, MIRK = 3, OLD = 4;
const bins = Array.from({ length: 48 * 48 }, () => []);
function region(x, z, rx, rz, weight, kind = LEAF) {
  const patch = { x, z, ix: 1 / rx, iz: 1 / rz, weight, kind };
  for (let j = Math.floor((z - rz) / 64); j <= Math.floor((z + rz) / 64); j++)
    for (let i = Math.floor((x - rx) / 64); i <= Math.floor((x + rx) / 64); i++)
      bins[(j + 23) * 48 + i + 22].push(patch);
}

// Overlapping stands follow valleys. The outer belt of each stand is
// broken into fingers by the same noise field, including across bin edges.
region(60, -57, 57, 73, 1, OLD);
region(78, -111, 55, 62, .98, OLD);
region(32, -24, 27, 31, .95, OLD);
region(123, -279, 56, 56, 1, GOLD);
region(155, -258, 40, 37, .91, GOLD);
region(389, -671, 154, 126, 1, MIRK);
region(367, -531, 133, 204, 1, MIRK);
region(425, -416, 142, 178, 1, MIRK);
region(348, -337, 87, 95, .96, MIRK);
region(475, -611, 86, 115, .95, MIRK);
// Small windbreaks and streamside copses around the inhabited valleys.
region(150.69, 117.86, .24, .44, .82);
region(151.35, 118.07, .17, .58, .75);
region(151.03, 118.44, .68, .13, .62);
region(4.78, 71.68, .12, .29, .76, FIR);
region(5.24, 71.58, .14, .32, .79, FIR);
region(-368.21, -549.87, .18, .4, .72);
// Northern uplands, Anduin valley and western foothills.
region(156, -844, 108, 87, .75, FIR);
region(169, -640, 67, 191, .64, FIR);
region(85, -478, 52, 145, .77, FIR);
region(-16, -687, 93, 151, .88, FIR);
region(-41, -432, 89, 216, .76, FIR);
region(-86, -232, 67, 118, .61);
region(560, -870, 183, 62, .61, FIR);
region(679, -684, 81, 102, .44, FIR);
// Lindon, Eriador, Shire, Old Forest, Chetwood and southern woods.
region(-975, -597, 86, 253, .88);
region(-858, -668, 69, 187, .8, FIR);
region(-850, -392, 73, 129, .75);
region(-694, -554, 103, 78, .56);
region(-566, -500, 39, 44, .93);
region(-454, -542, 29, 36, .86);
region(-380, -706, 111, 78, .58, FIR);
region(-278, -418, 91, 57, .48);
region(-258, -126, 92, 99, .64);
region(-243, 197, 101, 70, .88);
region(-96, 164, 96, 49, .69);
region(76, 194, 123, 46, .63);
region(262, 255, 109, 57, .7);
region(387, 269, 51, 31, .86);
region(462, 240, 29, 27, .93);
region(513, 321, 24, 112, .84);
region(479, 441, 37, 73, .59);
region(270, 391, 87, 64, .72);
region(134, 343, 76, 77, .6);

// Negative weights are settlement clearings with a soft outer margin.
for (const [x, z, r] of [
  [0, 0, 5], [5, 72, .32], [151, 118, .25], [55, -310, 3], [5, -641, 2],
  [100, -921, 4], [-651, -521, 2], [-473, -520, 3], [-368, -550, .09],
  [-923, -517, 4], [-490, -690, 4], [-263, -176, 3], [476, -831, 4],
  [477, -803, 3], [480, -779, 4], [464, 282, 6], [491, 274, 5],
  [548, 290, 4], [551, 185, 5], [667, 272, 5], [161, 902, 5],
]) region(x, z, r, r, -1);

function localBin(x, z) {
  return bins[(Math.floor(z / 64) + 23) * 48 + Math.floor(x / 64) + 22];
}

function distance2(p, x, z) {
  const u = (x - p.x) * p.ix, v = (z - p.z) * p.iz;
  return u * u + v * v;
}

function habitat(x, z, y) {
  if (y <= .001 || y >= 1.85 || x < -1350 || x > 1550 || z < -1460 || z > 1250
    || (x >= 525 && z >= 158 && z <= 508)) return 0;
  const line = 1.85 - .7 * smooth((-z - 260) / 710);
  return smooth((line - y) / .52) * smooth((y - .001) / .012);
}

export function forestDensity(x, z, y) {
  const climate = habitat(x, z, y);
  if (!climate) return 0;
  const patches = localBin(x, z);
  let edge = 0, clearing = 1;
  for (let i = 0; i < patches.length; i++) {
    const p = patches[i], d = distance2(p, x, z);
    if (d >= 1) continue;
    if (p.weight < 0) clearing = Math.min(clearing, smooth((d - .4) / .6));
    else edge = Math.max(edge, p.weight * smooth((1 - d) * 1.8));
  }
  if (!edge || !clearing) return 0;
  const breaks = .46 * noise(x * .077, z * .077) + .34 * noise(x * .43, z * .43)
    + .2 * noise(x * 3.8, z * 3.8);
  return climate * clearing * smooth((edge + breaks * .76 - .46) * 1.32)
    * (.64 + .36 * smooth((breaks - .24) * 2.6));
}

function biome(x, z) {
  const patches = localBin(x, z);
  let best = 0, kind = LEAF;
  for (let i = 0; i < patches.length; i++) {
    const p = patches[i], strength = p.weight * (1 - distance2(p, x, z));
    if (p.weight > 0 && strength > best) {
      best = strength;
      kind = p.kind;
    }
  }
  return kind;
}

// A single indexed tree combines bark, roots, forks and overlapping leaf
// masses. The trunk runs below the sample point so its base bites into slopes.
function treeGeometry(fir, veteran, near) {
  const positions = [], colors = [], indices = [];
  let seed = fir ? 675 : veteran ? 339 : 92;
  const rand = () => (seed = Math.imul(seed, 1664525) + 1013904223 >>> 0) / 4294967296;
  function point(x, y, z, shade, wood) {
    positions.push(x, y, z);
    if (wood) colors.push(shade * .84, shade * .31, shade * .24);
    else colors.push(shade, shade, shade);
    return positions.length / 3 - 1;
  }
  // Rings advance from bottom to top, clockwise when viewed from above.
  function join(a, b, n) {
    for (let i = 0; i < n; i++) {
      const j = (i + 1) % n;
      indices.push(a + i, b + i, a + j, a + j, b + i, b + j);
    }
  }
  function limb(x, y, z, u, v, w, r, tip, n) {
    const a = positions.length / 3;
    const dx = u - x, dz = w - z, dy = v - y;
    const angle = Math.atan2(dz, dx), c = Math.cos(angle), s = Math.sin(angle);
    const len = Math.hypot(dx, dy, dz), slope = Math.hypot(dx, dz) / len;
    for (let k = 0; k < 2; k++) for (let i = 0; i < n; i++) {
      const t = i * 2 * Math.PI / n, radius = k ? tip : r;
      const h = radius * Math.cos(t), f = radius * Math.sin(t);
      point((k ? u : x) + c * h * dy / len - s * f, (k ? v : y) - h * slope,
        (k ? w : z) + s * h * dy / len + c * f, (.46 + .29 * rand()) * (k ? 1 : .67), true);
    }
    join(a, a + n, n);
  }
  function crown(x, y, z, radius, height, n, light) {
    const base = point(x, y - height * .82, z, .34 * light);
    const rings = near || !fir ? 2 : 1;
    for (let k = 0; k < rings; k++) {
      const start = positions.length / 3;
      for (let i = 0; i < n; i++) {
        const t = (i + .24 * k) * Math.PI * 2 / n;
        const r = radius * (.82 + .31 * rand()) * (k ? (fir ? .49 : .88) : 1);
        const h = (k ? .41 : fir ? -.48 : -.19) + (rand() - .5) * .35;
        point(x + r * Math.cos(t), y + h * height, z + r * Math.sin(t),
          light * (.78 + h * .54) * (.79 + rand() * .4));
      }
      if (k) join(start - n, start, n);
    }
    const top = point(x + radius * .09, y + height, z - radius * .07, light * 1.28);
    for (let i = 0; i < n; i++) {
      const j = (i + 1) % n;
      indices.push(base, base + 1 + i, base + 1 + j, top, top - n + j, top - n + i);
    }
  }
  const girth = veteran ? .047 : fir ? .021 : .03;
  limb(0, -.105, 0, .013, fir ? .9 : .72, -.006, girth, .009, near ? 8 : 4);
  if (near) {
    for (let i = 0; i < 6; i++) {
      const t = i * 2.4, reach = girth * (2.6 + rand());
      limb(Math.cos(t) * reach, -.035, Math.sin(t) * reach, 0, .12 + .12 * rand(), 0, girth * .38, girth * .68, 4);
    }
  }
  if (fir) {
    const tiers = near ? 7 : 4;
    for (let i = 0; i < tiers; i++) {
      const t = i / (tiers - 1), r = .204 - .125 * t, y = .32 + .53 * t;
      crown(.012 * t, y, 0, r, .25 - .1 * t, near ? 10 : 6, .64 + .36 * t);
      if (near) for (let j = 0; j < 3; j++) {
        const a = i * 2.4 + j * 2.094;
        crown(r * .73 * Math.cos(a), y - .05, r * .73 * Math.sin(a), r * .45, .1, 5, .73 + .3 * t);
      }
    }
  } else {
    const lobes = near ? 9 : 5;
    for (let i = 0; i < lobes; i++) {
      const a = i * 2.4, h = i / lobes, reach = (.215 - h * .09) * (.8 + .3 * rand());
      const x = reach * Math.cos(a), z = reach * Math.sin(a), y = .57 + .22 * h + .04 * rand();
      if (near) {
        limb(.004, .21 + .25 * h, 0, x * .66, y - .18, z * .66, girth * .61, .014, 5);
        limb(x * .66, y - .18, z * .66, x, y, z, .015, .006, 4);
      }
      crown(x, y, z, near ? .155 : .21, .185, near ? 7 : 5, .7 + .34 * h);
      if (near) crown(x * 1.51, y - .046, z * 1.51, .092, .098, 5, .8 + .24 * h);
    }
    crown(.01, .79, 0, .231, .21, near ? 9 : 6, 1);
  }
  const geometry = new THREE.BufferGeometry();
  geometry.setIndex(indices);
  geometry.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geometry.setAttribute('color', new THREE.Float32BufferAttribute(colors, 3));
  geometry.computeVertexNormals();
  geometry.setDrawRange(0, indices.length);
  return geometry;
}

const PALETTES = [
  [0x254839, 0x375947, 0x365645, 0x496348],
  [0x47622f, 0x62803c, 0x788842, 0x487044],
  [0xc88029, 0xeaae3c, 0xefca63, 0xb59639],
  [0x203f35, 0x304d3a, 0x435d3a, 0x354c2c],
  [0x354728, 0x48602f, 0x5a682f, 0x3a5637],
];
// Three uneven treetops share a scalloped skirt and one buried root. Unlike
// crossed cards this stays solid when the camera goes directly overhead.
// Horizontal units are stand spacing, vertical units are local tree height.
function standGeometry() {
  const positions = [], colors = [], indices = [];
  function point(x, y, z, shade) {
    positions.push(x, y, z);
    colors.push(shade, shade, shade);
    return positions.length / 3 - 1;
  }
  const root = point(0, -.22, 0, .18), fork = point(.03, .64, -.04, .53);
  const rim = [];
  for (let i = 0; i < 12; i++) {
    const angle = (i + .32 * hash(i, 0, 213)) * Math.PI / 6;
    const r = (i % 4 ? .56 : .38) + .15 * hash(i, 1, 55);
    const y = .38 + .23 * hash(i, 3, 66);
    rim.push(point(r * Math.cos(angle), y, r * Math.sin(angle), y * (i % 4 ? 1.32 : .8)));
  }
  for (let k = 0; k < 3; k++) {
    const angle = (k + .5) * Math.PI * 2 / 3;
    const peak = point(.31 * Math.cos(angle), [1, .82, .94][k], .31 * Math.sin(angle), [1.4, .91, 1.18][k]);
    const start = k * 4;
    indices.push(peak, rim[start], fork, peak, fork, rim[(start + 4) % 12]);
    for (let j = start; j < start + 4; j++) {
      const a = rim[j], b = rim[(j + 1) % 12];
      indices.push(peak, b, a, root, a, b);
    }
  }
  const geometry = new THREE.BufferGeometry();
  geometry.setIndex(indices);
  geometry.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geometry.setAttribute('color', new THREE.Float32BufferAttribute(colors, 3));
  geometry.computeVertexNormals();
  geometry.setDrawRange(0, indices.length);
  return geometry;
}

// Separate rolling grids keep the fine samples local. A stand replaces about
// twelve individual sites. Both grids use the same terrain and clearing masks.
function grid(side, spacing, radius, budget) {
  const offsets = [];
  for (let z = -radius; z <= radius; z++) for (let x = -radius; x <= radius; x++) {
    const d2 = x * x + z * z;
    // Interleave outlying cells so the streaming front isn't a growing disc.
    if (d2 <= radius * radius) offsets.push({ x, z, order: d2 * (.4 + hash(x, z, 621)) });
  }
  offsets.sort((a, b) => a.order - b.order);
  return { side, spacing, width: radius * 2 + 1, budget, offsets, capacity: offsets.length * side * side };
}
const TREES = grid(6, .011, 7, 5);
const STANDS = grid(5, .038, 14, 16);
const STRIDE = 10;
function wrap(i, width) {
  return ((i % width) + width) % width;
}

export function createWoodland(scene, sample) {
  const material = new THREE.MeshLambertNodeMaterial({ vertexColors: true });
  // Dapple overlapping crowns in world metres. Filter the detail as the
  // canopy recedes so the far cells read as continuous groups of trees.
  const { mx_noise_float, positionWorld, positionView, smoothstep, vec3 } = THREE.TSL;
  const p = positionWorld.mul(1000);
  const fade = smoothstep(.18, .75, positionView.length()).oneMinus();
  const needles = mx_noise_float(p.mul(1.68)).mul(.4).add(mx_noise_float(p.mul(.41)).mul(.56));
  material.colorNode = vec3(1).add(needles.mul(fade));
  const matrix = new THREE.Matrix4(), tint = new THREE.Color();
  const surface = { y: 0, forest: 0, isWater: false };
  function batch(name, geometry, capacity) {
    const mesh = new THREE.InstancedMesh(geometry, material, capacity);
    mesh.name = 'Atlas ' + name;
    mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    mesh.instanceColor = new THREE.InstancedBufferAttribute(new Float32Array(capacity * 3), 3);
    mesh.instanceColor.setUsage(THREE.DynamicDrawUsage);
    mesh.count = 0;
    mesh.visible = false;
    mesh.frustumCulled = false;
    mesh.receiveShadow = true;
    mesh.castShadow = true;
    scene.add(mesh);
    return mesh;
  }
  // At most seven fine cells across can touch the detailed 170 m core.
  const core = (7 * TREES.side) ** 2;
  const meshes = [
    batch('fir far', treeGeometry(true, false, false), TREES.capacity),
    batch('broadleaf far', treeGeometry(false, false, false), TREES.capacity),
    batch('fir near', treeGeometry(true, false, true), core),
    batch('broadleaf near', treeGeometry(false, false, true), core),
    batch('old growth near', treeGeometry(false, true, true), core),
    batch('canopy', standGeometry(), STANDS.capacity),
  ];

  function populate(cell, cx, cz, grid) {
    cell.x = cx;
    cell.z = cz;
    cell.count = 0;
    const data = cell.trees;
    const { side, spacing } = grid;
    for (let j = 0; j < side; j++) for (let i = 0; i < side; i++) {
      const u = cx * side + i, v = cz * side + j;
      const x = (u + .1 + .8 * hash(u, v, 71)) * spacing;
      const z = (v + .1 + .8 * hash(u, v, 301)) * spacing;
      const roll = hash(u, v, 872);
      // Full-climate density is an upper bound. Reject open country and
      // gaps before asking the terrain for a precise height and water mask.
      if (roll >= forestDensity(x, z, .1)) continue;
      sample(x, z, surface);
      if (surface.isWater || !(surface.forest > roll) || !habitat(x, z, surface.y)) continue;
      let kind = biome(x, z);
      const mix = hash(u, v, 197);
      if (kind === FIR && mix < .13 && surface.y < .8) kind = LEAF;
      else if (kind !== GOLD && (mix > .94 || surface.y > 1.1)) kind = FIR;
      const giant = kind === OLD || kind === MIRK;
      const height = (giant ? 23 + 15 * hash(u, v, 533) : 13 + 16 * hash(u, v, 533)) * .001;
      const at = cell.count++ * STRIDE;
      data[at] = x;
      data[at + 1] = surface.y;
      data[at + 2] = z;
      data[at + 3] = height;
      const width = grid === STANDS ? spacing * (.89 + .32 * hash(u, v, 122))
        : height * (.71 + .42 * hash(u, v, 122)) * (kind === MIRK ? .84 : 1);
      const angle = hash(u, v, 818) * Math.PI * 2;
      data[at + 4] = Math.cos(angle) * width;
      data[at + 5] = Math.sin(angle) * width;
      data[at + 6] = PALETTES[kind][Math.floor(hash(u, v, 6) * 4)];
      data[at + 7] = kind;
      data[at + 8] = hash(u, v, 107);
      data[at + 9] = hash(u, v, 942);
    }
  }

  function emit(cell, stands, x, z, altitude) {
    const data = cell.trees;
    for (let i = 0; i < cell.count * STRIDE; i += STRIDE) {
      const dx = data[i] - x, dz = data[i + 2] - z;
      const distance = Math.sqrt(dx * dx + dz * dz);
      const fine = (1 - smooth((distance - .27) / .2)) * (1 - smooth((altitude - .32) / .56));
      const kind = data[i + 7];
      let mesh, height = data[i + 3];
      if (stands) {
        if (data[i + 8] < fine) continue;
        // Break the horizon into irregular fingers, then lose both relief
        // and colour contrast in the continuous forest tint under the crowns.
        const edge = distance + .56 * (noise(data[i] * 1.7, data[i + 2] * 1.7) - .5);
        const fade = (1 - smooth((edge - 1.24) / 1.19)) * (1 - smooth((altitude - 1.55) / 1.65));
        if (data[i + 9] >= fade) continue;
        height *= .36 + .76 * fade;
        mesh = meshes[5];
        tint.setHex(data[i + 6]);
        const blend = .78 * (1 - fade);
        tint.r += ((kind === GOLD ? .34 : .034) - tint.r) * blend;
        tint.g += ((kind === GOLD ? .21 : .079) - tint.g) * blend;
        tint.b += (.024 - tint.b) * blend;
      } else {
        if (data[i + 8] >= fine) continue;
        // Stagger the expensive branch geometry per tree through a zoom.
        const reach = .092 + .078 * data[i + 9];
        const near = dx * dx + dz * dz + .64 * altitude * altitude < reach * reach;
        mesh = meshes[near ? (kind === FIR ? 2 : kind >= MIRK ? 4 : 3) : kind === FIR ? 0 : 1];
        tint.setHex(data[i + 6]);
      }
      const c = data[i + 4], s = data[i + 5];
      matrix.set(c, 0, s, data[i], 0, height, 0, data[i + 1],
        -s, 0, c, data[i + 2], 0, 0, 0, 1);
      mesh.setMatrixAt(mesh.count, matrix);
      mesh.setColorAt(mesh.count++, tint);
    }
  }

  function stream(grid, batches) {
    const { width, side, spacing, offsets, budget } = grid;
    const cells = Array.from({ length: width * width }, () => ({
      x: NaN, z: NaN, count: 0, trees: new Float64Array(side * side * STRIDE),
    }));
    let lastX = NaN, lastZ = NaN, lastAltitude = NaN, cursor = 0, unordered = false;
    return (x, z, altitude) => {
      const reset = x !== lastX || z !== lastZ || altitude !== lastAltitude;
      if (!reset && cursor === offsets.length) return;
      if (reset) {
        unordered = false;
        lastX = x;
        lastZ = z;
        lastAltitude = altitude;
        cursor = altitude >= (grid === STANDS ? 3.2 : .88) ? offsets.length : 0;
        for (const mesh of batches) mesh.count = 0;
      }
      const cx = Math.floor(x / (side * spacing)), cz = Math.floor(z / (side * spacing));
      // Re-emit every resident cell on a move, even after the sampling
      // budget runs out. On stationary frames only append newly filled cells.
      let filled = 0, pending = offsets.length;
      for (let i = cursor; i < offsets.length; i++) {
        const tx = cx + offsets[i].x, tz = cz + offsets[i].z;
        const cell = cells[wrap(tz, width) * width + wrap(tx, width)];
        if (cell.x !== tx || cell.z !== tz) {
          if (filled === budget) {
            pending = Math.min(pending, i);
            if (!reset) break;
            continue;
          }
          populate(cell, tx, tz, grid);
          filled++;
        } else if (!reset) continue;
        else if (pending < i) unordered = true;
        emit(cell, grid === STANDS, x, z, altitude);
      }
      cursor = pending;
      // Cached cells can arrive ahead of missing neighbours during a pan.
      // Once settled, restore the same order as a cold visit.
      if (unordered && cursor === offsets.length) {
        for (const mesh of batches) mesh.count = 0;
        for (const offset of offsets) {
          const cell = cells[wrap(cz + offset.z, width) * width + wrap(cx + offset.x, width)];
          emit(cell, grid === STANDS, x, z, altitude);
        }
        unordered = false;
      }
      for (const mesh of batches) {
        mesh.visible = mesh.count > 0;
        if (!mesh.visible) continue;
        for (const attr of [mesh.instanceMatrix, mesh.instanceColor]) {
          attr.clearUpdateRanges();
          attr.addUpdateRange(0, mesh.count * attr.itemSize);
          attr.needsUpdate = true;
        }
      }
    };
  }

  const trees = stream(TREES, meshes.slice(0, 5)), canopy = stream(STANDS, meshes.slice(5));
  function update(x, z, altitude) {
    const step = TREES.side * TREES.spacing;
    const px = (Math.floor(x / step) + .5) * step, pz = (Math.floor(z / step) + .5) * step;
    const h = Math.max(0, Math.round(altitude * 40) / 40);
    trees(px, pz, Math.min(.9, h));
    // The stand mix is constant through the middle stretch of an orbit.
    canopy(px, pz, h >= .88 && h <= 1.55 ? 1 : Math.min(3.2, Math.max(.32, h)));
  }

  function dispose() {
    for (const mesh of meshes) {
      mesh.removeFromParent();
      mesh.dispose();
      mesh.geometry.dispose();
    }
    material.dispose();
  }
  return { update, dispose };
}
