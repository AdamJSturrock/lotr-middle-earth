import assert from 'node:assert/strict';
import test from 'node:test';
import { GROUND_WGSL, TOOLS_WGSL, closeGround, closeGroundOn, splitMetres } from '../../public/crossing/closeGround.mjs';

test('close ground is on unless the address asks for the maps alone', () => {
  assert.equal(closeGroundOn(''), true);
  assert.equal(closeGroundOn('?ground=classic&sky=night'), false);
});

test('the eye splits into whole metres and a rest, on both sides of the origin', () => {
  for (const v of [0, .25, -.25, -3, 146740.0078125, -146740.0078125]) {
    const [whole, rest] = splitMetres(v);
    assert.ok(Number.isInteger(whole) && rest >= 0 && rest < 1);
    assert.equal(whole + rest, v);
    // The whole part must survive a 32-bit float on its way to the shader.
    assert.equal(Math.fround(whole), whole);
  }
});

test('every scale divides a metre evenly, or the detail would jump as the eye crosses one', () => {
  const scales = [...GROUND_WGSL.matchAll(/cg_(?:stones|grains)\(b, rel, ([\d.]+)/g)].map(m => Number(m[1]));
  assert.ok(scales.length >= 4);
  for (const n of scales) assert.ok(Number.isInteger(n), `${n} cells to the metre`);
});

test('it calls only what it defines, and offers a tone and a bend', () => {
  const defined = new Set([...(TOOLS_WGSL + GROUND_WGSL).matchAll(/fn (cg_\w+)/g)].map(m => m[1]));
  for (const [, name] of (TOOLS_WGSL + GROUND_WGSL).matchAll(/\b(cg_\w+)\(/g)) assert.ok(defined.has(name), name);
  const made = closeGround({});
  assert.ok(made.tone.isNode);
  assert.equal(typeof made.bend, 'function');
});
