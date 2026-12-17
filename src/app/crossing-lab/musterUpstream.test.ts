import { test } from 'node:test';
import assert from 'node:assert/strict';
import { Vector3, type Mesh } from 'three';
import { pitWalls, valleySampler } from '../../../public/crossing/muster.mjs';
import { buildIsengardDamAndWater, damFrame } from '../../../public/crossing/isengardLandscape.mjs';

// Sample the actual stretched PlaneGeometry triangles. The analytic bed can
// be submerged while two coarse grid vertices bridge straight over a bend.
const valley = pitWalls().geometry;
const sample = valleySampler(valley);
const ground = valley.attributes.position;
const stride = Math.sqrt(ground.count);
function cell(value: number) {
  let i = 0;
  while (i + 1 < stride && ground.getX(i + 1) <= value) i++;
  assert.ok(value >= ground.getX(i) && i + 1 < stride, 'water outside the mountain grid');
  return [i, (value - ground.getX(i)) / (ground.getX(i + 1) - ground.getX(i))];
}
function groundAt(x: number, z: number) {
  const [i, u] = cell(x), [j, v] = cell(z);
  const k = j * stride + i;
  const shared = ground.getY(k + 1) * Math.min(u, 1 - v) + ground.getY(k + stride) * Math.min(v, 1 - u);
  return shared + (u + v <= 1 ? ground.getY(k) * (1 - u - v) : ground.getY(k + stride + 1) * (u + v - 1));
}

test('the dam, reservoir and rising headwaters share one continuous, banked surface', () => {
  const dam = buildIsengardDamAndWater({ getTerrainHeight: sample });
  const lake = dam.getObjectByName('IsengardAlpineReservoir') as Mesh;
  lake.updateWorldMatrix(true, false);
  const { position, aWaterMeta } = lake.geometry.attributes;
  const columns = Number(dam.userData.stats.reservoirSubdivisions.split('x')[0]) + 1;
  const point = new Vector3();
  let previousY = 104, lastWet = 0, widest = 0, closed = false;
  const bends: number[] = [];
  for (let start = 0; start < position.count; start += columns) {
    const mid = start + (columns - 1) / 2;
    point.fromBufferAttribute(position, mid).applyMatrix4(lake.matrixWorld);
    const { along, across } = damFrame(point.x, point.z);
    const d = -along;
    assert.ok(Math.abs(d + position.getZ(mid)) < 0.001 && Math.abs(across - position.getX(mid)) < 0.001);
    assert.ok(point.y >= previousY);
    if (d <= 1550) assert.equal(point.y, 104);
    previousY = point.y;
    if (d < 100) continue; // the arched masonry and abutments enclose the first rows
    let first = -1, last = -1;
    for (let i = start; i < start + columns; i++) {
      const depth = aWaterMeta.getX(i);
      point.fromBufferAttribute(position, i).applyMatrix4(lake.matrixWorld);
      const renderedDepth = Math.max(0, point.y - groundAt(point.x, point.z));
      assert.ok(Math.abs(renderedDepth - depth) < .002);
      assert.ok(Number.isFinite(depth));
      if (depth <= 0) continue;
      if (first < 0) first = i;
      else assert.equal(i, last + 1, 'disconnected water on a bank');
      last = i;
    }
    assert.ok(first > start || first === -1);
    assert.ok(last < start + columns - 1);
    if (first === -1) { closed = true; continue; }
    assert.ok(!closed, 'water reappeared beyond the spring');
    if (d < 3950) assert.ok(aWaterMeta.getX(mid) > 1, 'terrain blocks the channel');
    const width = position.getX(last) - position.getX(first);
    if (d < 1200) widest = Math.max(width, widest);
    if (d > 1550) {
      assert.ok(width < widest * 0.6);
      bends.push(across);
    }
    lastWet = d;
  }
  assert.ok(widest > 350 && lastWet > 3950 && closed);
  assert.ok(!Array.isArray(lake.material) && 'maskNode' in lake.material && lake.material.maskNode);
  assert.ok(Math.max(...bends) - Math.min(...bends) > 600);
  assert.ok(bends.some((x, i) => x > bends[i - 1] && x > bends[i + 1]));
});

test('the standalone cinematic dam retains one downstream Isen and a level plunge pool outlet', () => {
  const dam = buildIsengardDamAndWater();
  const river = dam.getObjectByName('RiverIsenWater') as Mesh;
  const p = river.geometry.attributes.position;
  // Skip the buried outer vertices, which sit 14 cm below the surface.
  assert.equal(p.getY(1), 54);
  assert.ok(Math.abs(p.getY(p.count - 2) + 0.35) < 0.001);
  assert.equal(dam.getObjectsByProperty('name', 'RiverIsenWater').length, 1);
  assert.equal(dam.getObjectsByProperty('name', 'IsengardAlpineReservoir').length, 1);
});
