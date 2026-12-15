// A worker that works out a part's model levels (armyLevels.mjs).
import { partLevels } from './armyLevels.mjs';

// A failure goes back with its job, so the army stops loading with the
// reason rather than waiting for ever.
self.onmessage = async ({ data: { job, source, points } }) => {
  try {
    const levels = await partLevels(source, points);
    const buffers = [levels.index.buffer, ...levels.meshlets.map((m) => m.corners.buffer)];
    self.postMessage({ job, levels }, [...new Set(buffers)]);
  } catch (error) {
    self.postMessage({ job, error: String(error?.message || error || 'The model levels failed.') });
  }
};
