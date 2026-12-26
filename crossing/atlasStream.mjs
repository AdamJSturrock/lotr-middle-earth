import { buildTerrain } from './atlasTerrain.mjs';

self.onmessage = ({data}) => {
  const mesh = buildTerrain({ ...data, interpolateBanks: true });
  self.postMessage({ ...mesh, request: data }, [
    mesh.positions.buffer, mesh.colors.buffer, mesh.cover.buffer, mesh.indices.buffer,
  ]);
};
