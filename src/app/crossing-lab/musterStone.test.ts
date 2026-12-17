import assert from 'node:assert/strict';
import { test } from 'node:test';
import { Group, Mesh, Texture, Vector3 } from 'three';
import { THREE as vendor } from '../../../public/vendor/crossing-cf7c979f.mjs';
import { dressTowerExterior } from '../../../public/crossing/musterTower.mjs';
import { buildOrthancChamber1to1 } from '../../../public/crossing/orthancChamber.mjs';

const { TSL } = vendor as { TSL: typeof import('three/tsl') };

interface StoneNode {
  getChildren(): Iterable<StoneNode>;
  isTextureNode?: boolean;
  value?: unknown;
}

// Visit each shared TSL expression once, without requiring a GPU device.
function inputs(root: Group, name: string) {
  const mesh = root.getObjectByName(name);
  assert.ok(mesh, name);
  const { colorNode } = (mesh as Mesh).material as unknown as { colorNode: StoneNode };
  const nodes = new Set<StoneNode>([colorNode]);
  for (const node of nodes) for (const child of node.getChildren()) nodes.add(child);
  const textures = [...nodes].filter(n => n.isTextureNode).map(n => n.value);
  return { nodes, textures };
}

test('stone across the tower and the balcony keeps the same light and texture inputs', () => {
  const root = new Group(), albedo = new Texture(), relief = new Texture();
  const nightU = TSL.uniform(0), sunDirU = TSL.uniform(new Vector3(-.34, .16, -.92));
  const ENV_U = { nightU, sunDirU };
  for (const name of ['Orthanc_Tower', 'Orthanc_Balcony']) {
    const mesh = new Mesh();
    mesh.name = name;
    root.add(mesh);
  }
  dressTowerExterior(root, albedo, relief, ENV_U);
  const chamber = buildOrthancChamber1to1({ obsidianAlb: albedo, obsidianNrm: relief, ENV_U });
  root.add(chamber.group);
  chamber.update(25, 25, 0);
  for (const name of ['Orthanc_Tower', 'Orthanc_Balcony', 'Orthanc_Exterior',
    'Orthanc_FlutedObsidianWalls', 'Orthanc_BalconyParapet', 'Orthanc_BalconyArchBlackout']) {
    const { nodes, textures } = inputs(root, name);
    assert.ok(nodes.has(nightU), name);
    assert.ok(textures.includes(albedo), name);
    if (name !== 'Orthanc_BalconyArchBlackout') assert.ok(textures.includes(relief), name);
    if (name === 'Orthanc_Exterior' || name === 'Orthanc_Tower') assert.ok(nodes.has(sunDirU), name);
    assert.ok(textures.length <= 5, 'preserve the exterior stone sampling budget');
  }
});
