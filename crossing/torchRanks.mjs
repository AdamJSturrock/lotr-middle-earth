import { THREE } from '../vendor/crossing-cf7c979f.mjs';
import { hash32 } from './battleRules.mjs';
import { FORMATION_CAPACITY, FORMATION_WIDTH } from './musterFormation.mjs';

const { ivec2, textureLoad, uint } = THREE.TSL;
const ROWS = Math.ceil(FORMATION_CAPACITY / FORMATION_WIDTH);
const HALF = ROWS * FORMATION_WIDTH;
const SEED = 0x7b1d9653;

// A prefix of one permutation lights exactly that many distinct bearers.
// Changing density only changes the cutoff. Only population changes upload
// data. Stack both directions in one R32Uint binding, sharing CPU storage.
export function createTorchRanks(count) {
  const data = new Uint32Array(2 * HALF);
  const ranks = data.subarray(0, HALF);
  const ids = data.subarray(HALF);
  const map = new THREE.DataTexture(data, FORMATION_WIDTH, 2 * ROWS, THREE.RedIntegerFormat, THREE.UnsignedIntType);
  map.name = 'Torch ranks and bearer IDs';
  let size = -1;

  function setCount(n) {
    if (!Number.isInteger(n) || n < 0 || n > FORMATION_CAPACITY) throw new RangeError('Invalid torch formation size');
    if (n === size) return;
    // Inside-out Fisher-Yates. The independent seed avoids correlation with
    // layout and model selection. Grow an existing prefix without replaying it.
    for (let id = n > size ? Math.max(0, size) : 0; id < n; id++) {
      const slot = Math.floor(hash32(id + SEED) * (id + 1) / 4294967296);
      if (slot !== id) {
        const moved = ids[slot];
        ids[id] = moved;
        ranks[moved] = id;
      }
      ids[slot] = id;
      ranks[id] = slot;
    }
    size = n;
    map.needsUpdate = true;
  }
  setCount(count);

  // Both shader calls take a live uint index. The texture returns scalar
  // uint, with no float conversion, filtering or storage-buffer binding.
  const width = uint(FORMATION_WIDTH);
  function lookup(i, row) {
    return textureLoad(map, ivec2(i.mod(width), i.div(width).add(uint(row))));
  }

  return {
    setCount,
    rank: id => lookup(id, 0),
    idNode: rank => lookup(rank, ROWS),
    rankCPU: id => Number.isInteger(id) && id >= 0 && id < size ? ranks[id] : -1,
    idAt: rank => Number.isInteger(rank) && rank >= 0 && rank < size ? ids[rank] : -1,
    dispose: () => map.dispose(),
  };
}
