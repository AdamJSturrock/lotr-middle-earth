// Module Web Worker for cinema-scale Middle-earth concentric terrain chunk streaming.
// Listens for { seq, cx, cz, alt, renderDistM, half } and posts back zero-copy
// Transferable Float32Array/Uint32Array buffers.

import { regionalTreeSites } from './regionalTrees.mjs';
import { buildMiddleEarthTerrain } from './middleEarthTerrain.mjs';

self.onmessage = ({ data }) => {
  if (!data) return;
  const {
    seq,
    cx = 0,
    cz = 0,
    alt = 400,
    renderDistM = 60000,
    half = 52,
  } = data;

  const request = { cx, cz, alt, renderDistM, half };
  const mesh = buildMiddleEarthTerrain(request);

  const trees = regionalTreeSites(request, mesh);
  self.postMessage(
    {
      seq,
      request, trees,
      positions: mesh.positions,
      colors: mesh.colors,
      biomes: mesh.biomes,
      canopy: mesh.canopy,
      indices: mesh.indices,
      step: mesh.step,
      rings: mesh.rings,
      vertexCount: mesh.vertexCount,
      triangleCount: mesh.triangleCount,
      buildMs: mesh.buildMs,
    },
    [
      mesh.positions.buffer,
      mesh.colors.buffer,
      mesh.biomes.buffer, mesh.canopy.buffer,
      mesh.indices.buffer, trees.buffer,
    ],
  );
};
