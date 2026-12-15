import { test } from 'node:test';
import assert from 'node:assert/strict';
import { battleField, deploy } from '../../public/crossing/battleRules.mjs';
import { motionHeat, rankLinks } from './battleHeat.mjs';

test('opposing but coherent translations stay cold even in a shared cell', () => {
  const f = battleField(16), a = deploy(f);
  for (let i = 0; i < a.length; i += 4) { a[i] += 30000; a[i+1] += 60000; }
  const b = a.slice();
  for (let i = 0; i < b.length; i += 4) b[i+1] += i < f.perSide * 4 ? -85 : 85;
  assert.deepEqual(motionHeat(f, a, b, 120000), { samples: 32, heat: 0 });
  assert.deepEqual(rankLinks(f, a, b), { links: 44, broken: 0, missing: 0 });
});

test('the 35% link boundary is inclusive in both directions', () => {
  const f = battleField(2), a = deploy(f);
  a[0] = 0;
  a[4] = 1100;
  for (const [length, expected] of [[714, 1], [715, 0], [1485, 0], [1486, 1]]) {
    const b = a.slice();
    b[4] = length;
    assert.equal(rankLinks(f, a, b).broken, expected);
  }
});

test('motion variance and damage to the original formation are independent', () => {
  const f = battleField(4), a = deploy(f);
  for (let i = 0; i < a.length; i += 4) { a[i] += 3000; a[i+1] += 30000; }
  const b = a.slice();
  for (let i = 0; i < b.length; i += 4) b[i] += i % 8 ? 50 : -50;
  assert.deepEqual(motionHeat(f, a, b), { samples: 8, heat: 0.5 });
  b[2] = 0;
  b[4] -= 1000;
  assert.deepEqual(motionHeat(f, b, b), { samples: 4, heat: 0 });
  assert.deepEqual(rankLinks(f, a, b), { links: 5, broken: 1, missing: 1 });
  assert.equal(motionHeat(f, b, b, 100).heat, null);
});
