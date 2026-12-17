import assert from 'node:assert/strict';
import { test } from 'node:test';
import { LinearMipmapLinearFilter, MeshStandardMaterial, RepeatWrapping, Texture, type DataTexture } from 'three';
import { buildSkinMaterial } from '../../../public/crossing/skinShader.mjs';

interface SkinNode {
  getChildren(): Iterable<SkinNode>;
  isTextureNode?: boolean;
  value?: unknown;
}

function inputs(...roots: SkinNode[]) {
  const nodes = new Set(roots);
  for (const node of nodes) for (const child of node.getChildren()) nodes.add(child);
  const maps = new Map<string, DataTexture>();
  for (const node of nodes) {
    if (!node.isTextureNode) continue;
    const texture = node.value as DataTexture;
    if (texture.isDataTexture) maps.set(texture.name, texture);
  }
  return { maps, nodes };
}

function skin(isSaruman: boolean, separateEyes = true) {
  const source = new MeshStandardMaterial({ map: new Texture() });
  return buildSkinMaterial(source, { isSaruman, separateEyes });
}

test('both animated heads share one filtered complexion tied to the expression controls', () => {
  const lead = skin(true), follower = skin(false), stock = skin(true, false);
  const { maps } = inputs(lead.colorNode);
  const relief = maps.get('Dermal relief and pigment');
  const brows = maps.get('Swept brow fibres');
  assert.ok(relief && brows);
  assert.equal(relief.wrapS, RepeatWrapping);
  assert.equal(relief.wrapT, RepeatWrapping);
  for (const map of [relief, brows]) {
    assert.equal(map.generateMipmaps, true);
    assert.equal(map.minFilter, LinearMipmapLinearFilter);
  }
  for (const head of [lead, follower]) {
    for (const channel of [head.colorNode, head.roughnessNode, head.normalNode]) {
      const graph = inputs(channel);
      assert.equal(graph.maps.get(relief.name), relief);
      assert.ok(graph.nodes.has(head.userData.wrinkleUniforms.uBrowRaise));
      assert.ok(graph.nodes.has(head.userData.wrinkleUniforms.uBrowFurrow));
    }
  }
  assert.equal(inputs(follower.colorNode).maps.has(brows.name), false);
  assert.equal(inputs(stock.colorNode, stock.normalNode).maps.size, 0);

  let releases = 0, browReleases = 0;
  relief.addEventListener('dispose', () => releases++);
  brows.addEventListener('dispose', () => browReleases++);
  lead.dispose();
  lead.dispose();
  assert.equal(releases, 0);
  assert.equal(browReleases, 1);
  follower.dispose();
  stock.dispose();
  assert.equal(releases, 1);
});

test('brow strands are staggered independently on either side, with no coverage at the texture edges', () => {
  const head = skin(true);
  const map = inputs(head.colorNode).maps.get('Swept brow fibres');
  assert.ok(map);
  const { width, height, data } = map.image;
  assert.ok(data instanceof Uint8Array);
  const coverage = (x: number, y: number) => data[4 * (width * y + x) + 3];
  let left = 0, right = 0, asymmetry = 0;
  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width / 2; x++) {
      const a = coverage(x, y), b = coverage(width - 1 - x, y);
      if (x === 0 || x === width / 2 - 1 || y === 0 || y === height - 1) assert.equal(a + b, 0);
      left += a;
      right += b;
      asymmetry += Math.abs(a - b);
    }
  }
  assert.ok(left > 0 && right > 0 && asymmetry > 0);
  head.dispose();
  const reload = skin(true);
  const replay = inputs(reload.colorNode).maps.get(map.name);
  assert.notEqual(replay, map);
  assert.deepEqual(replay?.image.data, data);
  reload.dispose();
});
