import type { ArmyAnim, ArmyOrder, InsaneFpsTarget, RendererOverride, RenderSize, Scene, Settings } from './types';

export const sizes = {
  crossing: [128, 512, 1024, 2048, 4096, 8192],
  game: [128, 512, 1024, 2048, 4096, 8192, 16384],
  army: [10000, 100000, 250000, 1000000],
  million: [10000, 100000, 250000, 1000000, 10000000, 100000000],
};

/** Extra populations unlocked only while `?insane=1` is active. */
export const insaneSizes: Record<Scene, number[]> = {
  crossing: [16384],
  game: [],
  army: [2000000, 4000000],
  million: [],
};

export function sizesFor(scene: Scene, insane: boolean): number[] {
  return insane ? [...sizes[scene], ...insaneSizes[scene]] : sizes[scene];
}

export const renderSizes: Array<[RenderSize, string]> = [
  ['standard', 'Standard'], ['insane', 'Insane · 4× pixels'], ['ultra', 'Ultra · 2× pixels'], ['native', 'Native'],
  ['1440', '1440p'], ['1080', '1080p'], ['720', '720p'],
  ['half', '½ pixels'], ['quarter', '¼ pixels'], ['sixteenth', '1⁄16 pixels'],
];

export const insaneFpsTargets: Array<[InsaneFpsTarget, string]> = [
  [60, '60 FPS'],
  [30, '30 FPS'],
  [0, 'No limit'],
];

export const armyAnims: Array<[ArmyAnim, string]> = [
  ['walk', 'Walk'],
  ['strike', 'Attack'],
  ['fall', 'Fall'],
  ['random', 'Random'],
];

export const meshletTargets = [40000, 30000, 20000, 15000, 10000, 5000];

export function readSettings(search: string): Settings {
  const params = new URLSearchParams(search);
  const named = params.get('scene');
  const scene: Scene = named === 'game' || named === 'million' || named === 'army' ? named : 'crossing';
  const rawRenderer = params.get('renderer');
  const renderer: RendererOverride | undefined = scene === 'game'
    && (rawRenderer === 'webgl' || rawRenderer === 'webgpu' || rawRenderer === 'auto')
    ? rawRenderer
    : undefined;
  const insane = params.get('insane') === '1';
  const rawFps = Number(params.get('fps'));
  const insaneFps: InsaneFpsTarget = insane && (rawFps === 30 || rawFps === 60) ? rawFps : 0;
  const requested = Number(params.get('count'));
  const allowed = sizesFor(scene, insane);
  const count = allowed.includes(requested) ? requested : scene === 'game' ? 512 : scene === 'crossing' ? 2048 : 1000000;
  const shadows = params.get('shadows');
  const motion = params.get('mode');
  const baseline = params.get('baseline') === '1';
  // The army opens on three.js's Soldier (owner, 2026-12-13); units=every (and
  // legacy units=stone links) switches to all 158 Shards of Stone units from R2.
  const every = scene === 'army' && (params.get('units') === 'every' || params.get('units') === 'stone');
  const soldiers = scene === 'army' && !every;
  // The army's Soldiers are drawn as meshlets unless asked not to: they cost
  // the same as whole models at a million and look the same. Every unit (158)
  // draws whole models because the meshlet pass has a branch per unit.
  const meshlets = scene !== 'million' && renderer !== 'webgl' && !baseline && !every && params.get('meshlets') !== '0';
  const target = Number(params.get('target'));
  const angle = params.get('angle')?.split(',').map(Number);
  const rawPrebakeBase = params.get('prebakeBase');
  const prebakeBase = rawPrebakeBase
    && rawPrebakeBase.startsWith('/')
    && !rawPrebakeBase.startsWith('//')
    && !rawPrebakeBase.includes('\\')
    && !rawPrebakeBase.includes('..')
    ? rawPrebakeBase
    : undefined;
  const rawOrder = params.get('order');
  const order: ArmyOrder = scene === 'army'
    ? (rawOrder === 'battle' ? 'battle' : rawOrder === 'stand' ? 'stand' : 'march')
    : 'march';
  const rawAnim = params.get('anim');
  const anim: ArmyAnim = scene === 'army' && order !== 'battle'
    && (rawAnim === 'strike' || rawAnim === 'fall' || rawAnim === 'random')
    ? rawAnim : 'walk';
  return {
    scene,
    ...(renderer ? { renderer } : {}),
    count,
    insane,
    insaneFps,
    meshlets, colours: meshlets && params.get('paint') === '1',
    target: meshlets && scene !== 'army' && meshletTargets.includes(target) ? target : 0,
    battle: order === 'battle',
    order,
    anim,
    units: soldiers ? 'soldiers' : every ? 'every' : 'stone',
    inStep: scene === 'army' && params.get('step') === '1',
    // Random colours start on for Every unit (hue=0 turns them off), off for the rest.
    hues: scene === 'army' && (every ? params.get('hue') !== '0' : params.get('hue') === '1'),
    size: renderSizes.find(([id]) => id === params.get('size'))?.[0] ?? 'standard',
    shadows: scene === 'million' || shadows === 'off' ? 'off'
      : shadows === 'adaptive' && scene !== 'army' ? 'adaptive'
      : scene === 'crossing' && (shadows === 'single' || shadows === 'split') ? shadows : 'full',
    // The army samples its baked frames, or blends them when asked (that
    // costs about a tenth of a frame with shadows); it never runs live rigs.
    motion: scene === 'army' ? (motion === 'Adaptive' ? 'Adaptive' : 'Baked')
      : scene === 'crossing' && count <= 2048 && (motion === 'Baked' || motion === 'Independent') ? motion : 'Adaptive',
    // The army opens low beside its flank; the wide carpet is the view button.
    view: params.get('view') === 'wide' || ((scene === 'million' || (scene !== 'army' && count > 2048)) && params.get('view') !== 'close') ? 'wide' : 'close',
    hour: params.get('light') === 'dusk' ? 0.46 : params.get('light') === 'night' ? 0.7 : 0.22,
    camera: angle?.length === 6 && angle.every(n => Number.isFinite(n) && Math.abs(n) < 100000)
      && Math.hypot(angle[0]-angle[3], angle[1]-angle[4], angle[2]-angle[5]) > 0.1 ? angle : undefined,
    uiHidden: params.get('ui') === '0',
    cache: params.get('cache') !== '0',
    prebake: params.get('prebake') !== '0',
    prebakeBase,
  };
}

export const WEBGL_FALLBACK_HREF = '/crossing-lab?scene=game&renderer=webgl&count=128&meshlets=0&shadows=off';

/**
 * Query string passed to `createTownsGpu` for Stone gates (`?scene=game`).
 * Leaves `renderer` unset unless the user explicitly passed `?renderer=…` so
 * `labRenderer.ts` runs its hardware check (`recommendedBackend`) and falls
 * back to WebGL on fallback or under-spec WebGPU adapters.
 */
export function gateGpuQuery(settings: Pick<Settings, 'meshlets' | 'renderer'>, search = ''): string {
  const params = new URLSearchParams();
  if (settings.renderer) params.set('renderer', settings.renderer);
  params.set('meshlets', settings.meshlets ? '1' : '0');
  if (new URLSearchParams(search).get('parallelOwners') === '1') params.set('parallelOwners', '1');
  return `?${params.toString()}`;
}

/** Human-readable message for a WebGPU `device.lost` event (avoiding Three.js's opaque "Unknown reason"). */
export function formatGateDeviceLoss(info: { message?: string; reason?: string | null }): string {
  const trimmed = info.message?.trim();
  const specific = trimmed && trimmed.toLowerCase() !== 'unknown reason' ? trimmed : '';
  const detail = specific || 'WebGPU device lost: likely a driver reset, timeout, or GPU memory limit';
  return `The graphics card stopped drawing (${detail}). Try WebGL, fewer men-at-arms, or Shadows: Off.`;
}

export type RecoveryLink = { href: string; label: string };

/** Recovery actions shown on the error notice, always providing a WebGL path that cannot loop back into WebGPU. */
export function errorRecoveryLinks(settings: Settings | undefined, error: string): RecoveryLink[] {
  const webgpuMissing = /needs WebGPU|WebGPU could not start/i.test(error);
  const webglLink: RecoveryLink = {
    href: WEBGL_FALLBACK_HREF,
    label: settings?.scene === 'game' && settings.renderer === 'webgl' && settings.count === 128 && settings.shadows === 'off'
      ? 'Reload 128 footmen'
      : 'Try 128 footmen (WebGL)',
  };
  if (!settings || webgpuMissing) return [webglLink];
  if (settings.scene === 'army' && (settings.count > 10000 || settings.shadows !== 'off' || settings.insane || settings.units === 'every')) {
    return [
      { href: '/crossing-lab?scene=army&count=10000&shadows=off', label: 'Try 10,000 soldiers (no shadows)' },
      webglLink,
    ];
  }
  if (settings.scene === 'crossing' && (settings.count > 128 || settings.shadows !== 'off' || settings.insane || settings.meshlets)) {
    return [
      { href: '/crossing-lab?scene=crossing&count=128&meshlets=0&shadows=off', label: 'Try 128 soldiers (no shadows)' },
      webglLink,
    ];
  }
  return [webglLink];
}
