export type Scene = 'crossing' | 'game' | 'army' | 'million';
export type RendererOverride = 'auto' | 'webgpu' | 'webgl';
export type View = 'close' | 'wide';
export type RenderSize = 'standard' | 'insane' | 'ultra' | 'native' | '1440' | '1080' | '720' | 'half' | 'quarter' | 'sixteenth';
export type InsaneFpsTarget = 0 | 30 | 60;
export type InsaneGovernorStatus = 'calibrating' | 'holding' | 'ceiling' | 'floor';
export type ArmyOrder = 'march' | 'stand' | 'battle';
export type ArmyAnim = 'walk' | 'strike' | 'fall' | 'random';
export type Settings = {
  scene: Scene;
  /** Optional backend override for Stone gates (`?renderer=auto|webgpu|webgl`). */
  renderer?: RendererOverride;
  count: number;
  /** Unsanctioned GPU stress mode (`?insane=1`): raises caps, shadow maps and resolution. */
  insane?: boolean;
  /** Rolling-average FPS target for Insane mode auto-dialing (`?fps=60` or `?fps=30`, `0` = uncapped). */
  insaneFps?: InsaneFpsTarget;
  meshlets: boolean;
  colours: boolean;
  /** Meshlets to aim for in the camera's view. 0 is the scene's own detail. */
  target: number;
  /** The GPU army fights instead of marching (`?order=battle`). */
  battle: boolean;
  /** The GPU army's formation order (`?order=march|stand|battle`). */
  order?: ArmyOrder;
  /** The GPU army's animation pose while marching or standing (`?anim=walk|strike|fall|random`). */
  anim?: ArmyAnim;
  /** Who the GPU army is: four of the game's own units, three.js's Soldier
   *  (`?units=soldiers`), or as many of the game's units as it holds (`?units=every`). */
  units: 'stone' | 'soldiers' | 'every';
  /** The GPU army marches and swings in step (`?step=1`). Flips live. */
  inStep: boolean;
  /** The GPU army's soldiers each recoloured round the colour wheel (`?hue=1`). Flips live. */
  hues: boolean;
  size: RenderSize;
  motion: 'Adaptive' | 'Baked' | 'Independent';
  shadows: 'full' | 'adaptive' | 'single' | 'split' | 'off';
  view: View;
  hour: number;
  camera?: number[];
  /** Start with the interface minimized (`?ui=0`). Flips live with H or the Hide UI button. */
  uiHidden?: boolean;
  /** Use persistent IndexedDB cache for GPU army units and GLBs (`?cache=0` bypasses). */
  cache?: boolean;
  /** Use prebaked GPU army bundles when available (`?prebake=0` forces live bake). */
  prebake?: boolean;
  /** Optional relative base path override for prebaked bundles (`?prebakeBase=/...`). */
  prebakeBase?: string;
};

export type Readout = {
  fps: number;
  backend: string;
  meshlets: boolean;
  clusters?: number;
  triangles?: number;
  count: number;
  live: number;
  sampled: number;
  inFrame?: number;
  simplifiedShadows?: number;
  /** The drawing buffer, in pixels. */
  width?: number;
  height?: number;
  /** The error the meshlets' level of detail allows, in rendered pixels. */
  error?: number;
  /** The target is below what the simplest models add up to. */
  atFloor?: boolean;
  /** The GPU army's soldiers in view by how they are drawn, and its shadow silhouettes. */
  models?: number;
  pictures?: number;
  dots?: number;
  casters?: number;
  /** The GPU battle: ticks run, each army's living soldiers and the state's checksum. */
  battle?: { tick: number; alive: [number, number]; sum: number };
  /** Milliseconds of JavaScript a frame. */
  cpu?: number;
  note?: string;
  /** The GPU army: how many units it is drawn from, and their pictures' GPU memory in bytes. */
  units?: number;
  pictureBytes?: number;
  /** Set while the scene loads and warms up behind the loading screen. */
  loading?: { stage: string; step: number; steps: number };
  /** Insane FPS governor: active pixel-count share (e.g. 4.8 = 4.8x native pixels) and lock state. */
  insaneShare?: number;
  insaneStatus?: InsaneGovernorStatus;
};

export interface Controls {
  view: (v: View) => void;
  camera: () => number[];
  pause: (paused: boolean) => void;
  size: (size: RenderSize) => void;
  target: (meshlets: number) => void;
  /** Live Insane mode rolling-average FPS target (`0` disables auto-dialing). */
  fps?: (target: InsaneFpsTarget) => void;
  /** Live toggles that apply without reloading or re-baking (return false if reload is needed). */
  step?: (on: boolean) => void;
  hue?: (on: boolean) => void;
  anim?: (pose: ArmyAnim) => boolean;
  order?: (next: ArmyOrder) => boolean;
  shadows?: (on: boolean) => boolean;
  paint?: (on: boolean) => boolean;
  light?: (hour: number) => boolean;
  dispose: () => void;
}

export type Mount = (
  canvas: HTMLCanvasElement,
  settings: Settings,
  report: (stats: Readout) => void,
  signal: AbortSignal,
  fail: (message: string) => void,
) => Promise<Controls | undefined>;
