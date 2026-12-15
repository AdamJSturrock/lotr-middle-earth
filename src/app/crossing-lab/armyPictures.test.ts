import { test } from 'node:test';
import assert from 'node:assert/strict';
// @ts-expect-error plain ES module from public/
import { azimuths, cellPx, cellsPerView, elevations, fallPoses, layoutCells, mipBytes, pictureBytes, pictureCells, pictureLayout, poses, strikePoses, cellOrigin, atlasSize } from '../../../public/crossing/armyLayout.mjs';
// @ts-expect-error plain ES module from public/
import { armies, everyArmy, mixTable, mixes, unitOf, unitRoll } from '../../../public/crossing/armyUnits.mjs';

test('the default picture layout is the one the army always had', () => {
  const layout = pictureLayout();
  assert.equal(layout.cells, cellsPerView);
  assert.deepEqual([layout.width, layout.height], atlasSize());
  for (const [view, pose] of [[0, 0], [5, 17], [63, 23], [9, 4]]) assert.deepEqual(layout.origin(view, pose), cellOrigin(view, pose));
  for (const [action, phase] of [[0, 0.3], [1, 0.6], [2, 0.5], [2, 3]]) assert.deepEqual(layoutCells(layout, action, phase), pictureCells(action, phase));
});

test('a march bakes only the walk; each swing and fall has its own cells after it', () => {
  const march = pictureLayout({ acting: false, strikes: 2, falls: 2 });
  assert.equal(march.cells, poses);
  assert.equal(march.strikes, 0);
  const battle = pictureLayout({ cell: 64, strikes: 2, falls: 2 });
  assert.equal(battle.cells, poses + 2 * strikePoses + 2 * fallPoses);
  assert.equal(battle.strikeFrom(1), poses + strikePoses);
  assert.equal(battle.fallFrom(0), poses + 2 * strikePoses);
  assert.equal(battle.fallFrom(1), poses + 2 * strikePoses + fallPoses);
  // Every view's block holds every cell, and the views tile the atlas.
  const views = azimuths * elevations.length;
  assert.equal(battle.width * battle.height, views * battle.blockW * battle.blockH);
  const last = battle.origin(views - 1, battle.cells - 1);
  assert.equal(last[0] + 64, battle.width);
  assert.equal(last[1] + 64, battle.height);
  // The second swing and the second fall.
  assert.deepEqual(layoutCells(battle, 1, 0, 1), { from: poses + strikePoses, to: poses + strikePoses + 1, blend: 0 });
  assert.deepEqual(layoutCells(battle, 2, 0.99, 1), { from: battle.cells - 1, to: battle.cells - 1, blend: 0 });
});

test('picture memory: a full mip chain is a third more, BC3 a quarter of RGBA8', () => {
  assert.equal(mipBytes(4, 4), 4 * 4 * 4 + 2 * 2 * 4 + 4);
  assert.equal(mipBytes(8, 8, 1), 64 + 16 + 16 + 16);
  const layout = pictureLayout();
  const bytes = pictureBytes(layout);
  assert.ok(Math.abs(bytes.colour / (layout.width * layout.height * 4) - 4 / 3) < 0.01);
  assert.ok(Math.abs(bytes.motion / bytes.colour - 0.25) < 0.01);
  assert.ok(pictureBytes(layout, { compressed: true }).colour < bytes.colour / 3.9);
  assert.equal(pictureBytes(layout, { shadows: false }).shadow, 0);
  assert.equal(layout.cell, cellPx);
});

test('a mix\'s table draws the same unit as unitOf, for every set, marching and in battle', () => {
  for (const set of ['stone', 'soldiers', 'every', everyArmy(7)]) {
    const { horde, host, march } = mixes(set);
    const total = (mixed: Array<[string, number]>) => mixed.reduce((sum, [, share]) => sum + share, 0);
    const marching = mixTable(march), north = mixTable(horde), south = mixTable(host, horde.length);
    assert.equal(marching.length, total(march));
    for (let id = 0; id < 3000; id += 7) {
      assert.equal(marching[unitRoll(id, marching.length)], unitOf(id, 1500, false, set));
      const side = id < 1500 ? north : south;
      assert.equal(side[unitRoll(id, side.length)], unitOf(id, 1500, true, set));
    }
  }
  assert.ok(armies.every.march.length >= 40);
});

test('a dot\'s tone is the mean colour of the cells it covers, weighted by coverage, and the share it covers', async () => {
  // @ts-expect-error plain ES module from public/
  const { tonesOf } = await import('../../../public/crossing/armyBake.mjs');
  const layout = pictureLayout({ cell: 4, acting: false });
  const rgba = new Uint8Array(layout.width * layout.height * 4);
  // View 0, pose 0: the top half of the cell mid grey and solid; the rest clear.
  const [x0, y0] = layout.origin(0, 0);
  for (let y = y0; y < y0 + 2; y++) for (let x = x0; x < x0 + 4; x++) rgba.set([188, 188, 188, 255], (y * layout.width + x) * 4);
  const tones = tonesOf(rgba, layout, [0], [0]);
  assert.ok(Math.abs(tones[0] - 0.5) < 0.01);
  assert.equal(tones[3], 0.5);
  // Another view sees nothing.
  assert.deepEqual([...tones.slice(4, 8)], [0, 0, 0, 0]);
});
