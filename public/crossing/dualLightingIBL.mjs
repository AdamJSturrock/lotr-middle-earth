// WebGPU Dual-IBL & Interior/Exterior Hero Lighting Rig for Orthanc Chamber & Isengard Balcony
// Compatible with Three.js r182+ WebGPU (PMREMGenerator + EquirectangularReflectionMapping).
//
// Pairs two Blender 5.1.1 Cycles-baked 360° equirectangular environment maps:
//   - Chamber IBL  (`orthanc_chamber_env.webp`): dark fluted obsidian enclosure, two cool-cyan
//     arched Gothic diamond-lattice rear windows, glowing balcony doorway, 4 warm golden
//     5-arm candelabras & 2 overhead armillary candle rings.
//   - Exterior IBL (`isengard_overcast_env.webp`): soft NZ Glenorchy overcast sky with subtle
//     warm-cream cloud break, warm olive/umber valley floor bounce, cool slate mountains &
//     dark glossy obsidian Orthanc tower negative-fill behind the balcony.
//
// Export:
//   createDualEnvironmentRig(renderer, scene, { chamberUrl, exteriorUrl, fallbackEnvTex })
//     -> Promise<{ chamberEnv, exteriorEnv, apply(inChamberWeight, envIntensity), dispose() }>

import { THREE } from '../vendor/crossing-cf7c979f.mjs';

export const DEFAULT_CHAMBER_ENV_URL = new URL('./textures/orthanc_chamber_env.webp', import.meta.url).pathname;
export const DEFAULT_EXTERIOR_ENV_URL = new URL('./textures/isengard_overcast_env.webp', import.meta.url).pathname;

function clamp01(v) {
  return v <= 0 ? 0 : v >= 1 ? 1 : v;
}

function smoothstep01(edge0, edge1, x) {
  const t = clamp01((x - edge0) / (edge1 - edge0));
  return t * t * (3 - 2 * t);
}

/**
 * Derive a local `/crossing/...` fallback URL if a CDN URL fails before R2 sync.
 * Returns null if `url` is already local or not under `/crossing/`.
 */
function toLocalCrossingFallback(url) {
  if (typeof url !== 'string' || !/^https?:\/\//i.test(url)) return null;
  const idx = url.indexOf('/crossing/');
  if (idx < 0) return null;
  const localPart = new URL(url.slice(idx + '/crossing/'.length), import.meta.url).pathname;
  return localPart;
}

async function loadEquirectTexture(loader, url) {
  if (!url) return null;
  const configure = (tex) => {
    tex.colorSpace = THREE.SRGBColorSpace;
    tex.mapping = THREE.EquirectangularReflectionMapping;
    tex.minFilter = THREE.LinearFilter;
    tex.magFilter = THREE.LinearFilter;
    tex.wrapS = THREE.RepeatWrapping;
    tex.wrapT = THREE.ClampToEdgeWrapping;
    tex.needsUpdate = true;
    return tex;
  };
  try {
    return configure(await loader.loadAsync(url));
  } catch (primaryErr) {
    const localUrl = toLocalCrossingFallback(url);
    if (!localUrl || localUrl === url) {
      console.warn('[dualLightingIBL] Failed to load environment map:', url, primaryErr);
      return null;
    }
    try {
      return configure(await loader.loadAsync(localUrl));
    } catch (fallbackErr) {
      console.warn('[dualLightingIBL] Failed to load fallback environment map:', localUrl, fallbackErr);
      return null;
    }
  }
}

/**
 * Load and prefilter dual interior (Orthanc chamber) and exterior (Isengard overcast)
 * 360° equirectangular environment maps for Three.js WebGPU r182+.
 *
 * @param {THREE.WebGPURenderer} renderer
 * @param {THREE.Scene} scene
 * @param {{
 *   chamberUrl?: string,
 *   exteriorUrl?: string,
 *   fallbackEnvTex?: THREE.Texture | null,
 * }} [options]
 * @returns {Promise<{
 *   chamberEnv: THREE.Texture | null,
 *   exteriorEnv: THREE.Texture | null,
 *   apply: (inChamberWeight: number, envIntensity?: number) => void,
 *   dispose: () => void,
 * }>}
 */
export async function createDualEnvironmentRig(renderer, scene, {
  chamberUrl = DEFAULT_CHAMBER_ENV_URL,
  exteriorUrl = DEFAULT_EXTERIOR_ENV_URL,
  fallbackEnvTex = null,
} = {}) {
  const loader = new THREE.TextureLoader();
  loader.setCrossOrigin('anonymous');

  const [chamberSrc, exteriorSrc] = await Promise.all([
    loadEquirectTexture(loader, chamberUrl),
    loadEquirectTexture(loader, exteriorUrl),
  ]);

  const sourceTextures = [];
  if (chamberSrc) sourceTextures.push(chamberSrc);
  if (exteriorSrc) sourceTextures.push(exteriorSrc);

  const renderTargets = [];
  let chamberEnv = fallbackEnvTex ?? scene?.environment ?? null;
  let exteriorEnv = fallbackEnvTex ?? scene?.environment ?? null;

  // Prefilter both equirectangular maps with WebGPU PMREMGenerator when renderer is ready.
  // Keep render targets and source textures tracked until dispose() to avoid WebGPU
  // use-after-destroy hazards during deferred command submission.
  if (renderer && (chamberSrc || exteriorSrc)) {
    let pmrem = null;
    try {
      if (typeof renderer.hasInitialized === 'function' && renderer.hasInitialized() === false && typeof renderer.init === 'function') {
        await renderer.init();
      }
      pmrem = new THREE.PMREMGenerator(renderer);
      if (typeof pmrem.compileEquirectangularShader === 'function') {
        await pmrem.compileEquirectangularShader();
      }
      if (chamberSrc) {
        const rt = pmrem.fromEquirectangular(chamberSrc);
        renderTargets.push(rt);
        chamberEnv = rt.texture;
      }
      if (exteriorSrc) {
        const rt = pmrem.fromEquirectangular(exteriorSrc);
        renderTargets.push(rt);
        exteriorEnv = rt.texture;
      }
    } catch (err) {
      console.warn('[dualLightingIBL] PMREMGenerator prefilter failed; using equirectangular textures directly:', err);
      if (chamberSrc) chamberEnv = chamberSrc;
      if (exteriorSrc) exteriorEnv = exteriorSrc;
    } finally {
      if (pmrem) {
        try { pmrem.dispose(); } catch { /* ignore */ }
      }
    }
  } else {
    if (chamberSrc) chamberEnv = chamberSrc;
    if (exteriorSrc) exteriorEnv = exteriorSrc;
  }

  // Keep the environment node's identity across the threshold. Assigning a
  // different scene.environment invalidates the lighting graph for every
  // visible material, even if both PMREMs have already been rendered.
  const reflections = chamberEnv && exteriorEnv && scene && !scene.environmentNode
    ? THREE.TSL.pmremTexture(chamberEnv) : null;
  if (reflections) scene.environmentNode = reflections;
  let disposed = false;

  /**
   * Switch `scene.environment` cleanly between Orthanc chamber IBL and Isengard exterior IBL
   * with a smooth intensity curve across the balcony doorway threshold (`inChamberWeight = 0.5`).
   *
   * @param {number} inChamberWeight 1 = full Orthanc chamber interior, 0 = full exterior balcony
   * @param {number} [envIntensity]  target environment intensity (defaults to smooth interior/exterior curve)
   */
  function apply(inChamberWeight, envIntensity) {
    if (disposed || !scene) return;
    const w = clamp01(Number.isFinite(inChamberWeight) ? inChamberWeight : 0);
    const targetEnv = w > 0.5 ? chamberEnv : exteriorEnv;
    if (reflections) {
      if (reflections.value !== targetEnv) reflections.value = targetEnv;
    } else if (targetEnv && scene.environment !== targetEnv) {
      scene.environment = targetEnv;
    }

    // Smoothly soften intensity across the narrow doorway threshold band (w in [0.32..0.68])
    // so swapping between interior and exterior PMREM maps never produces a visual pop.
    const distFromThreshold = Math.abs(w - 0.5) * 2.0; // 0 at doorway seam, 1 well inside/outside
    const seamEase = 0.86 + 0.14 * smoothstep01(0.0, 0.36, distFromThreshold);

    const baseIntensity = Number.isFinite(envIntensity)
      ? envIntensity
      : (0.88 * (1.0 - w) + 0.42 * w);
    scene.environmentIntensity = Math.max(0, baseIntensity * seamEase);
  }

  function dispose() {
    if (disposed) return;
    disposed = true;
    if (reflections && scene.environmentNode === reflections) scene.environmentNode = null;
    if (scene && (scene.environment === chamberEnv || scene.environment === exteriorEnv)) {
      scene.environment = fallbackEnvTex ?? null;
    }
    for (const rt of renderTargets) {
      try { rt.dispose(); } catch { /* ignore */ }
    }
    renderTargets.length = 0;
    for (const tex of sourceTextures) {
      try { tex.dispose(); } catch { /* ignore */ }
    }
    sourceTextures.length = 0;
  }

  return {
    chamberEnv,
    exteriorEnv,
    apply,
    dispose,
  };
}
