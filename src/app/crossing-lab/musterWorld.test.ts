import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';
import { readArchitecture } from '../../../public/crossing/atlasModels.mjs';
import { createPaths } from '../../../public/crossing/atlasPaths.mjs';
import { roads, roadDistance } from '../../../public/crossing/atlasRoads.mjs';
import { type Mesh, type InstancedMesh, Scene } from 'three';
import { createWoodland, forestDensity } from '../../../public/crossing/atlasForest.mjs';
import { bearing, distance, places } from '../../../public/crossing/atlasPlaces.mjs';
import { coastline, relief } from '../../../public/crossing/atlasRelief.mjs';
import { buildTerrain, sample } from '../../../public/crossing/atlasTerrain.mjs';
import { hydro, lakes, rivers } from '../../../public/crossing/atlasWaters.mjs';

function place(id: string) {
  const site = places.find(p => p.id === id);
  assert.ok(site, id);
  return site;
}

test('atlas distances are kilometres and bearings run clockwise from −Z', () => {
  assert.equal(new Set(places.map(p => p.id)).size, places.length);
  for (const { id, x, z, range } of places) {
    assert.ok([x, z, range].every(Number.isFinite) && range > 0, id);
    const { y, forest } = sample(x, z, {});
    assert.ok(Number.isFinite(y) && y >= 0 && forest >= 0 && forest <= 1, id);
  }
  const origin = place('isengard');
  assert.deepEqual([origin.x, origin.z], [0, 0]);
  assert.equal(bearing(origin, origin), 0);
  for (const [x, z, degrees] of [[0, -1, 0], [1, 0, 90], [0, 1, 180], [-1, 0, 270], [-1, -1, 315]]) {
    assert.equal(bearing(origin, { x, z }), degrees);
  }
  const city = place('minas-tirith'), tower = place('barad-dur');
  assert.equal(distance(city, tower), Math.hypot(203, 10));
  assert.ok(bearing(city, tower) > 87 && bearing(city, tower) < 88);
});

test('river beds stay submerged and water never climbs downstream', () => {
  const bed = { height: 0, water: 0, wet: 0 };
  for (const { name, points } of rivers) {
    assert.ok(points.length > 1, name);
    let previous = Infinity;
    for (const [x, z, level] of points) {
      assert.ok([x, z, level].every(Number.isFinite), name);
      assert.ok(level >= 0 && level <= previous, `${name} rises at ${x},${z}`);
      hydro(x, z, relief(x, z), bed);
      assert.ok(bed.height < bed.water && Math.abs(bed.water - level) < 1e-9,
        `${name} at ${x},${z} expected ${level}, got ${bed.water} over ${bed.height}`);
      previous = level;
    }
  }
});

test('every inland river mouth meets another channel or lake at the same elevation', () => {
  const downstream = new Set<string>();
  for (const { points } of rivers) {
    for (const point of points.slice(0, -1)) downstream.add(point.join(','));
  }
  let joins = 0;
  for (const { name, points } of rivers) {
    const mouth = points[points.length - 1];
    const [x, z, level] = mouth;
    if (level === 0) continue;
    if (downstream.has(mouth.join(','))) {
      joins++;
      continue;
    }
    const lake = lakes.find(l => Math.hypot((x - l.x) / l.rx, (z - l.z) / l.rz) <= 1);
    assert.ok(lake, `${name} ends inland at ${x},${z}`);
    assert.equal(level, sample(lake.x, lake.z, {}).water, name);
  }
  assert.ok(joins > 0);
  for (const [id, level] of [['tharbad', 0.044], ['anduin-vale', 0.252], ['anduin-delta', 0]] as const) {
    const { x, z } = place(id);
    const s = sample(x, z, {});
    assert.ok(s.isWater, id);
    assert.equal(s.y, level, id);
  }
});

test('shore and open sea sit at zero, with inland lakes above sea level', () => {
  assert.ok(coastline.length > 1 && lakes.length > 0);
  for (const [x, z] of coastline) assert.ok(Math.abs(relief(x, z)) < 1e-9, `${x},${z}`);
  const ocean = sample(-1200, 0, {});
  assert.ok(ocean.isWater && ocean.height < 0);
  assert.equal(ocean.y, 0);
  assert.ok(relief(40, -410) > 2, 'Misty Mountains');
  for (const { name, x, z } of lakes) {
    const s = sample(x, z, {});
    assert.ok(s.isWater && s.height < s.y && s.y === s.water && s.y > 0, name);
    assert.equal(s.forest, 0, name);
  }
});

test('landmark foundations are level, dry and clear of trees out to their edges', () => {
  for (const [id, radius, floor] of [
    ['helms-deep', .09, .37], ['edoras', .22, .32], ['weathertop', .06, .55],
    ['isengard', 0.6, 0.29], ['minas-tirith', 0.85, 0.135], ['barad-dur', 0.85, 0.55],
  ] as const) {
    const { x, z } = place(id);
    for (let i = 0; i <= 16; i++) {
      const angle = i * Math.PI / 8, r = i === 0 ? 0 : radius;
      const s = sample(x + r * Math.cos(angle), z + r * Math.sin(angle), {});
      assert.equal(s.isWater, false, id);
      assert.equal(s.height, floor, id);
      assert.equal(s.y, floor, id);
      assert.equal(s.forest, 0, id);
    }
  }
  assert.ok(sample(0.805, 0, {}).isWater, 'Isen still flows east of the ring wall');
});

for (const id of ['isengard', 'mouth-of-isen']) {
  test(`${id} terrain has bounded buffers and matching edges across adjacent LOD rings`, () => {
    const half = 8, stride = 2 * half + 1, area = stride ** 2;
    const { x, z, range } = place(id);
    const { positions, colors, cover, indices, rings, step } = buildTerrain({ x, z, range, half });
    assert.ok(rings > 1 && step > 0 && Number.isFinite(step));
    assert.equal(positions.length, 3 * area * rings);
    assert.ok(positions.every(Number.isFinite));
    assert.equal(colors.length, positions.length);
    assert.equal(cover.length, area * rings * 4);
    assert.ok(colors.every(c => c >= 0 && c <= 1) && colors.some(c => c > 0));
    assert.equal(indices.length, 6 * half ** 2 * (4 + 3 * (rings - 1)));
    let cursor = 0;
    for (let level = 0; level < rings; level++) {
      const base = level * area, spacing = step * 2 ** level;
      const count = 6 * half ** 2 * (level ? 3 : 4);
      const used = new Set(indices.subarray(cursor, cursor + count));
      assert.equal(used.size, area - (level ? (half - 1) ** 2 : 0));
      for (const index of used) {
        const local = index - base;
        assert.ok(local >= 0 && local < area, `ring ${level}, index ${index}`);
        const col = local % stride - half, row = Math.floor(local / stride) - half;
        const edge = Math.max(Math.abs(col), Math.abs(row));
        assert.ok(!level || edge >= half / 2);
        const px = x + col * spacing, pz = z + row * spacing;
        assert.equal(cover[4 * index], sample(px, pz, {}).isWater ? 255 : 0);
        assert.equal(positions[3 * index], px);
        assert.equal(positions[3 * index + 2], pz);
        if (edge < half || level + 1 === rings) {
          assert.equal(positions[3 * index + 1], Math.fround(sample(px, pz, {}).y));
        }
      }
      cursor += count;
      if (level + 1 === rings) break;
      // Fine edge vertices alternate between coarse vertices and their midpoints.
      const height = (ring: number, col: number, row: number) =>
        positions[3 * (ring * area + (row + half) * stride + col + half) + 1];
      for (const side of [-half, half]) for (let i = -half; i <= half; i++) {
        const a = Math.floor(i / 2), b = Math.ceil(i / 2), next = level + 1;
        assert.equal(height(level, i, side),
          Math.fround((height(next, a, side / 2) + height(next, b, side / 2)) / 2));
        assert.equal(height(level, side, i),
          Math.fround((height(next, side / 2, a) + height(next, side / 2, b)) / 2));
      }
    }
  });
}

test('Anduin woodland regrows deterministically on dry banks only', () => {
  const { x, z } = place('anduin-vale');
  const river = sample(x, z, {});
  assert.ok(river.isWater && forestDensity(x, z, river.y) > 0);
  assert.equal(river.forest, 0);
  const scene = new Scene();
  const woods = createWoodland(scene, sample);
  function populate(cx: number, cz: number) {
    // Streaming fills a limited number of cells per update.
    for (let i = 0; i < 40; i++) woods.update(cx, cz, 0.1);
    return (scene.children as InstancedMesh[]).map(mesh =>
      mesh.instanceMatrix.array.slice(0, mesh.count * 16));
  }
  try {
    const first = populate(x, z);
    assert.ok(first.some(batch => batch.length > 0));
    for (const batch of first) for (let i = 12; i < batch.length; i += 16) {
      assert.equal(sample(batch[i], batch[i + 2], {}).isWater, false);
    }
    populate(0, 0);
    assert.deepEqual(populate(x, z), first);
  } finally {
    woods.dispose();
  }
});

test('Blender architecture preserves scale, materials and valid bounds through packing', () => {
  for (const [name, width, height] of [
    ['helms-deep', .444, .090], ['edoras', .427, .082], ['weathertop', .096, .018],
  ] as const) {
    const bytes = readFileSync(new URL(`../../../public/crossing/atlas/${name}.dat`, import.meta.url));
    const data = Uint8Array.from(bytes).buffer;
    const mesh = readArchitecture(data);
    mesh.computeBoundingBox();
    const { min, max } = mesh.boundingBox!;
    assert.ok(Math.abs(max.x - min.x - width) < .003, name);
    assert.ok(Math.abs(max.y - min.y - height) < .003, name);
    assert.ok(min.y <= .001 && max.y > .01, name);
    const rgb = mesh.getAttribute('color');
    assert.equal(mesh.getAttribute('position').count, rgb.count);
    assert.ok(rgb.array.every((v: number) => v >= 0 && v <= 1));
    assert.ok(mesh.index!.count > 30000 && data.byteLength < 350000);
    mesh.dispose();
    assert.throws(() => readArchitecture(data.slice(0, -2)), /dimensions/);
    new DataView(data).setUint16(data.byteLength - 2, 65535, true);
    assert.throws(() => readArchitecture(data), /index/);
  }
});

for (const file of ['barad.dat', 'minas.dat']) {
  test(`${file} has a complete packed mesh and valid triangle indices`, () => {
    const data = readFileSync(new URL(`../../../public/crossing/atlas/${file}`, import.meta.url));
    const vertices = data.readUInt32LE(0), count = data.readUInt32LE(4);
    assert.ok(vertices > 0 && vertices <= 65535 && count > 0);
    assert.equal(count % 3, 0);
    const start = 8 + 6 * vertices; // Two uint32 counts, then uint16 XYZ per vertex.
    assert.equal(data.length, start + 2 * count);
    for (let i = 0; i < count; i++) {
      const index = data.readUInt16LE(start + 2 * i);
      if (index >= vertices) assert.fail(`index ${i} references vertex ${index} of ${vertices}`);
    }
  });
}

test('mapped roads form a single network, with a clear lane through woodland', () => {
  const at = new Map<string, Set<string>>();
  for (const road of roads) {
    assert.ok(road.points.length > 1);
    for (const [x, z] of road.points) {
      const key = x + ',' + z;
      if (!at.has(key)) at.set(key, new Set());
      at.get(key)!.add(road.name);
      assert.ok(roadDistance(x,z) < 1e-8, road.name);
      assert.equal(sample(x, z, {}).forest, 0);
    }
  }
  const reached = new Set(['Isengard Road']);
  for (let i = 0; i < roads.length; i++) {
    for (const junction of at.values()) {
      if ([...junction].some(name => reached.has(name))) {
        for (const name of junction) reached.add(name);
      }
    }
  }
  assert.ok(at.has('0,0.58'), 'the road meets the southern gate');
  assert.equal(reached.size, roads.length);
});

test('the Osgiliath causeway clears the river and joins both banks', () => {
  const scene = new Scene();
  const city = place('osgiliath');
  const paths = createPaths(scene, roads, sample);
  paths.update(city.x, city.z, .85, .7);
  const deck = scene.children.find(mesh => 'isMesh' in mesh) as Mesh;
  const {position} = deck.geometry.attributes;
  let banks = 0, spans = 0;
  // Four points across the road, with both middle vertices on the deck.
  for (let i = 1; i < position.count; i += 4) {
    const x = (position.getX(i) + position.getX(i+1)) * .5;
    const z = (position.getZ(i) + position.getZ(i+1)) * .5;
    const s = sample(x, z, {});
    if (s.isWater) {
      assert.ok(position.getY(i) >= s.y, 'submerged deck');
      spans++;
    } else if (!s.isWater) banks |= x < city.x ? 1 : 2;
  }
  assert.equal(banks, 3);
  assert.ok(spans > 0);
  paths.dispose();
  assert.equal(scene.children.length, 0);
});
