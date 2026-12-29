import { cleared } from './atlasDistricts.mjs';
// Atlas coordinates and heights are kilometres. Keep the continuous canopy
// field independent of camera position and of the resident tree cells.
import { THREE } from '../vendor/crossing-cf7c979f.mjs';
import { forestCardBatch } from './forestImpostors.mjs';
import { RECIPE_TONE } from './forestSpecies.mjs';
import { buildGrownForest, realmTint } from './grownTrees.mjs';
import { disposeForestMaterials, disposeLocalForest, readAtlasTrees, updateLocalForest } from './atlasSettlementTrees.mjs';
import {
  FIR, LEAF, FOREST_GOLD as GOLD, MIRK, OLD, hash, noise, smooth, forestDensity, forestPalette,
} from './atlasWoodlands.mjs';
export { forestDensity, forestBiome, forestPalette, FOREST_GOLD } from './atlasWoodlands.mjs';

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
  [0x47622f, 0x57743b, 0x6e7a3c, 0x5c7440],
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
// Two neighbouring ground heights let the trees in a distant stand
// follow steep slopes independently instead of balancing on a flat card.
const STRIDE = 12;
function wrap(i, width) {
  return ((i % width) + width) % width;
}

// Feed the same resident cells to the detailed models and their baked views.
// Keeping a pair of fixed-capacity lists per species lets a moving camera refill
// the buffers without creating geometries or recompiling materials.
function growAtlas(scene, library) {
  const { uniform } = THREE.TSL;
  const timeU = uniform(0), cardEye = uniform(new THREE.Vector3()), materials = {};
  const species = ['MethedrasSpruce', 'FangornOak', 'FangornBeech'].map((name, k) => {
    const capacity = TREES.capacity;
    const stands = library.kinds[name].map(() => ({
      capacity, count: 0, matrices: [],
      tintData: new Float32Array(4 * capacity), windData: new Float32Array(4 * capacity),
    }));
    return { name, stands, height: 1, conifer: k === 0 };
  });
  const forest = buildGrownForest(library, species, {
    timeU, cardEye, materials, gustStrengthU: uniform(.35),
    sunU: uniform(new THREE.Vector3(.35, .51, .78).normalize()),
  });
  forest.root.scale.setScalar(.001);
  for (const mesh of forest.root.children) if (mesh.isInstancedMesh) {
    mesh.castShadow = mesh.receiveShadow = true;
  }
  scene.add(forest.root);

  // At the edge of the fine grid, a single card carries an entire copse.
  // The card's positions are already in world kilometres.
  const groves = ['broadSmall', 'firSmall'].map(id => {
    const sheet = library.clumps[id];
    const card = forestCardBatch(scene, sheet, STANDS.capacity, false, { clear: true });
    // Each distant card already has a cutout mask. Partial sample coverage
    // along its edge lets the bright sky show through the forest behind it.
    card.mesh.material.alphaToCoverage = false;
    card.mesh.material.opacityNode = null;
    return { sheet, card, count: 0 };
  });
  const scale = new THREE.Vector3();
  return {
    reset(coarse) {
      if (coarse) for (const g of groves) g.count = 0;
      else for (const s of species) {
        for (const stand of s.stands) stand.count = 0;
      }
    },
    add(data, i, coarse, height, tint) {
      const x = data[i], y = data[i+1], z = data[i+2], c = data[i+4], s = data[i+5];
      const kind = data[i+7], seed = data[i+9], width = Math.sqrt(c*c + s*s);
      if (coarse) {
        const fir = kind === FIR;
        const g = groves[fir ? 1 : 0], slot = g.count++;
        const tone = fir ? RECIPE_TONE.conifer : RECIPE_TONE.broadleaf;
        g.card.write(slot, x, y - height * .05, z, c / width, s / width,
          .62 * width / g.sheet.radiusM, height / g.sheet.height);
        g.card.tint.setXYZW(slot, tint.r / tone[0], tint.g / tone[1], tint.b / tone[2], seed);
        return;
      }
      const beech = kind === GOLD ? .82 : kind === OLD ? .43 : kind === MIRK ? .24 : .55;
      const group = species[kind === FIR ? 0 : seed < beech ? 2 : 1];
      // Keep the silhouette fixed even when a neighbouring cell streams out.
      const variant = hash(Math.floor(x / TREES.spacing), Math.floor(z / TREES.spacing), 613) < .5 ? 0 : 1;
      const stand = group.stands[variant], slot = stand.count++;
      const matrix = stand.matrices[slot] ??= new THREE.Matrix4();
      const spread = width * (kind === FIR ? 940 : 720);
      matrix.makeRotationY(Math.atan2(s, c)).scale(scale.set(spread, height * 1000, spread))
        .setPosition((x - forest.root.position.x) * 1000, y * 1000, (z - forest.root.position.z) * 1000);
      realmTint(stand.tintData, slot * 4, data[i+6], data[i+8], kind === FIR);
      const wind = stand.windData;
      wind[slot*4] = .81; wind[slot*4+1] = .59;
      wind[slot*4+2] = seed * 6.28; wind[slot*4+3] = .6 + .25 * seed;
    },
    finish(coarse) {
      if (coarse) for (const g of groves) {
        g.card.finish(g.count, true);
        g.card.tint.needsUpdate = true;
      }
      else forest.replant();
    },
    anchor(x, z) {
      forest.root.position.set(x, 0, z);
    },
    update(camera) {
      timeU.value = performance.now() * .001;
      updateLocalForest(forest, cardEye, camera, globalThis.innerHeight || 900);
    },
    dispose() {
      disposeLocalForest(forest);
      disposeForestMaterials(materials);
      for (const { card } of groves) {
        card.mesh.removeFromParent();
        card.mesh.geometry.dispose();
        card.mesh.material.dispose();
      }
    },
  };
}

export function createWoodland(scene, sample, library) {
  let source, grown, loading = false, dead = false;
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
    batch('valley firs', treeGeometry(true, false, false), 3*STANDS.capacity),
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
      if (roll >= forestDensity(x, z, .1) || cleared(x,z,1000,roll)) continue;
      sample(x, z, surface);
      if (surface.isWater || !(surface.forest > roll)) continue;
      const mix = hash(u, v, 197);
      // The atlas uses absolute km, the cinema view exaggerated metres.
      const palette = forestPalette(x, z, hash(u, v, 131), (surface.y - .29) * 650);
      const kind = mix < palette.coniferBias ? FIR : palette.kind === FIR ? LEAF : palette.kind;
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
      if (grid === STANDS && Math.abs(x)<4.25 && Math.abs(z)<4.25) {
        for (const side of [-1,1]) {
          const neighbour = sample(x+side*data[at+4]*.31,z-side*data[at+5]*.31,surface);
          data[at+(side<0 ? 10 : 11)] = neighbour.forest > roll*.42 && !neighbour.isWater ? neighbour.y : 0;
        }
      }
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
        const detailed = kind === FIR ? 2 : (kind === OLD || kind === MIRK) ? 4 : 3;
        mesh = meshes[near ? detailed : kind === FIR ? 0 : 1];
        tint.setHex(data[i + 6]);
      }
      if (stands && Math.abs(data[i])<4.25 && Math.abs(data[i+2])<4.25) {
        const firs=meshes[6], c=data[i+4], s=data[i+5];
        tint.setHex(PALETTES[FIR][Math.floor(data[i+9]*4)]).multiplyScalar(.64 + data[i+8]*.43);
        for (const side of [-1,0,1]) {
          const ground = data[i+(side<0 ? 10 : side>0 ? 11 : 1)];
          if (!ground) continue;
          const h = height * (side ? .46 + .32*data[i+(side<0?8:9)] : .84);
          const spread = h / Math.hypot(c,s);
          matrix.set(c*spread,0,s*spread,data[i]+side*c*.31,
            0,h,0,ground-.002,
            -s*spread,0,c*spread,data[i+2]-side*s*.31,
            0,0,0,1);
          firs.setMatrixAt(firs.count,matrix);
          firs.setColorAt(firs.count++,tint);
        }
        continue;
      }
      if (grown) {
        grown.add(data, i, stands, height, tint);
        continue;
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
    let lastX = NaN, lastZ = NaN, lastAltitude = NaN, cursor = 0, unordered = false, current;
    const coarse = grid === STANDS;
    return (x, z, altitude) => {
      const reset = current !== grown || x !== lastX || z !== lastZ || altitude !== lastAltitude;
      if (!reset && cursor === offsets.length) return;
      if (reset) {
        current = grown;
        grown?.reset(coarse);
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
        grown?.reset(coarse);
        for (const mesh of batches) mesh.count = 0;
        for (const offset of offsets) {
          const cell = cells[wrap(cz + offset.z, width) * width + wrap(cx + offset.x, width)];
          emit(cell, grid === STANDS, x, z, altitude);
        }
        unordered = false;
      }
      grown?.finish(coarse);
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
  function update(x, z, altitude, camera) {
    const step = TREES.side * TREES.spacing;
    const px = (Math.floor(x / step) + .5) * step, pz = (Math.floor(z / step) + .5) * step;
    const h = Math.max(0, Math.round(altitude * 40) / 40);
    if (camera?.matrixWorldInverse && h < 3.2 && !grown) {
      if (library) grown = growAtlas(scene, library);
      else if (!source) {
        source = readAtlasTrees(scene);
        loading = true;
        source.ready.then(models => {
          loading = false;
          if (!dead) library = models;
        });
      }
    }
    // Only fall back to the simple silhouettes after a failed load. Avoid
    // flashing a different set of crowns before detailed trees arrive.
    if (loading) return;
    grown?.anchor(px, pz);
    trees(px, pz, Math.min(.9, h));
    // The stand mix is constant through the middle stretch of an orbit.
    canopy(px, pz, h >= .88 && h <= 1.55 ? 1 : Math.min(3.2, Math.max(.32, h)));
    if (grown && camera?.matrixWorldInverse) grown.update(camera);
  }

  function dispose() {
    dead = true;
    grown?.dispose();
    source?.dispose();
    library = null;
    for (const mesh of meshes) {
      mesh.removeFromParent();
      mesh.dispose();
      mesh.geometry.dispose();
    }
    material.dispose();
  }
  return { update, dispose };
}
