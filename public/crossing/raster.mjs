import { MeshletDrawingPipeline } from '../vendor/crossing-cf7c979f.mjs';

const feature = 'atomic-vec2u-min-max';

export function rasterMode(search) {
  const mode = new URLSearchParams(search).get('raster');
  return ['hardware', 'hybrid', 'atomic64'].includes(mode) ? mode : null;
}

// Use the same features and limits as the pinned renderer, plus one optional feature.
async function makeDevice(renderer, features) {
  const params = renderer.backend.parameters;
  const adapter = await navigator.gpu?.requestAdapter({
    powerPreference: params.powerPreference, featureLevel: 'compatibility', xrCompatible: renderer.xr.enabled,
  });
  if (!adapter?.features.has(feature)) return null;
  return adapter.requestDevice({
    requiredFeatures: [...new Set([...Object.values(features), feature])].filter(name => adapter.features.has(name)),
    requiredLimits: params.requiredLimits,
  });
}

// Keep custom GPU-driven draws (indirect geometry, animated characters, sky,
// node shaders and GPU-written instance buffers) on their existing render path.
export function staticMaterial(material) {
  return material?.isMeshStandardMaterial === true && !material.isNodeMaterial &&
    !material.transparent && !material.alphaTest && !material.flatShading && material.side === 0;
}

export async function initRaster(renderer, options = {}, search = location.search) {
  const requested = rasterMode(search);
  if (!requested || options.debug || renderer.backend.isWebGPUBackend !== true) return renderer.init();
  let addon, device, reason = '';
  if (requested !== 'hardware') {
    try {
      addon = await import('../vendor/visibility-cf7c979f.mjs');
      if (requested === 'atomic64') {
        device = await makeDevice(renderer, addon.GPUFeatureName);
        if (!device) reason = '64-bit atomics unavailable';
        else renderer.backend.parameters.device = device;
      }
    } catch (error) {
      reason = String(error);
    }
  }
  const backend = renderer.backend;
  try {
    await renderer.init();
  } catch (error) {
    device?.destroy();
    throw error;
  } finally {
    // We own the optional device. Let the backend destroy it with the renderer.
    if (device) delete backend.parameters.device;
  }
  if (renderer.backend.isWebGPUBackend !== true) return;
  const active = reason ? 'hardware' : requested;
  const Parent = active === 'hardware' ? MeshletDrawingPipeline : addon.VisibilityBufferDrawingPipeline;
  const stats = { requested, active, reason, createdBatches: 0, visibilityBatches: 0 };
  class CrossingPipeline extends Parent {
    _isSupportedMaterial(material) {
      return staticMaterial(material) && super._isSupportedMaterial(material);
    }
    _isMeshlet(object, geometry, material, group) {
      return !geometry.indirect && !object.isSkinnedMesh && !object.morphTargetInfluences &&
        super._isMeshlet(object, geometry, material, group);
    }
    createBatch(entry, capacity, view, culling) {
      const batch = super.createBatch(entry, capacity, view, culling);
      if (!this._shadowPass) {
        stats.createdBatches++;
        if (batch.instanceOffset !== undefined) stats.visibilityBatches++;
      }
      return batch;
    }
  }
  const pipeline = new CrossingPipeline({ ...options, atomic64: active === 'atomic64' });
  renderer.drawingPipeline = pipeline;
  const ref = new WeakRef(pipeline);
  globalThis.__crossingRaster = () => ({ ...stats, triangleSlots: ref.deref()?.info.triangles });
}
