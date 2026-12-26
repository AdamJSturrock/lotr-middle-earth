'use client';

import { useCallback, useEffect, useEffectEvent, useRef, useState } from 'react';
import type { CSSProperties, KeyboardEvent as ReactKeyboardEvent } from 'react';
import type { Controls, Mount, Readout, RenderSize, Settings } from '../crossing-lab/types';
import { readTorchParams } from '../../../public/crossing/torchDensity.mjs';
import IsengardMinimap from './IsengardMinimap';
import type { MinimapCameraState } from './IsengardMinimap';
import styles from './muster.module.css';
import { crowdMotion, FILM, FRAME, HD_CUTS, REFERENCE_DURATION, REFERENCE_START, referenceTime, referenceNotice, stepFrame } from './filmTiming';
import {
  DEFAULT_WATER, WATER_CLARITY_PCT, WATER_STYLE_OPTIONS, WATER_WIND_PCT,
  clarityPct, readWaterParams, windPct, withWater, writeWaterParams,
} from './waterSettings';
import type { NavigationMode } from './IsengardMinimap';
import type { WaterSettings, WaterStyle } from './waterSettings';
import { DEFAULT_WEATHER, WEATHER_OPTIONS, readWeatherParam, writeWeatherParam } from './weatherSettings';
import type { WeatherMode } from './weatherSettings';
import { createWeatherSound } from './weatherSound';
import type { WeatherReport, WeatherStrike } from './weatherSound';

const basePath = process.env.NEXT_PUBLIC_BASE_PATH || '';
const ASSET_CDN_BASE = (process.env.NEXT_PUBLIC_ASSET_BASE_URL || 'https://assets.shardsofstone.com').replace(/\/+$/, '');
const mediaUrl = (localPath: string) => {
  if (typeof window !== 'undefined' && new URLSearchParams(window.location.search).get('localAssets') === '1') {
    return basePath + localPath;
  }
  return `${ASSET_CDN_BASE}${localPath}`;
};
const SOUNDTRACK_PATH = '/crossing/lotr-preview.mp3?v=19s';
const COMPARE_VIDEO_PATH = '/crossing/lotr-compare-hd.mp4';
const LOGO_PATH = '/crossing/textures/isengard_logo.webp';
const LOADING_BG_PATH = '/crossing/textures/isengard_loading_bg.webp';
const LOCAL_LOGO_URL = basePath + LOGO_PATH;
const CDN_LOGO_URL = ASSET_CDN_BASE + LOGO_PATH;
const LOCAL_LOADING_BG_URL = basePath + LOADING_BG_PATH;
const CDN_LOADING_BG_URL = ASSET_CDN_BASE + LOADING_BG_PATH;
const counts = [50000, 100000, 250000, 1000000];
const number = new Intl.NumberFormat('en-US');

const CHANT_PATHS = [
  '/crossing/chants/chant_1.mp3',
  '/crossing/chants/chant_2.mp3',
  '/crossing/chants/chant_3.mp3',
  '/crossing/chants/chant_4.mp3',
  '/crossing/chants/chant_5.mp3',
] as const;

// Continuous Isengard theme bed for Free Fly / Walk mode (seamless fade-in/out loop).
const ISENGARD_THEME_PATH = '/crossing/chants/isengard_theme_loop.mp3';

// Default Free-Fly Balcony Over-The-Shoulder view (matches canonical 33m Orthanc balcony:
// behind Saruman & Gríma clearing the Orthanc parapet out over the Uruk-hai phalanx & Gatehouse).
const BALCONY_OTS = {
  pos: [0.02, 35.14, 24.75] as [number, number, number],
  look: [0.0, 12.0, 195.0] as [number, number, number],
  speed: 5,
  t: 33.2,
};

const CROW_FLIGHTS = [
  { label: 'Orthanc', pos: [-43, 44, 174], look: [-38, 32, 0] },
  { label: 'The host', pos: [0, 38, 35], look: [0, 18, 155] },
  { label: 'South gate', pos: [0, 5, 514], look: [0, 5, 600] },
  { label: 'The dam', pos: [490, 155, -395], look: [690, 92, -610] },
];

type ChantWavePayload = {
  waveId?: number;
  active: boolean;
  camDist?: number;
};

type ActiveChantVoice = {
  source: AudioBufferSourceNode;
  filter: BiquadFilterNode;
  distGain: GainNode;
  envGain: GainNode;
  fadingOut: boolean;
  waveId: number | null;
};

type ChantEngineHandle = {
  unlock: () => void;
  onWave: (payload: ChantWavePayload) => void;
  onWeather: (report: WeatherReport | null, strikes: WeatherStrike[]) => void;
  fadeOutAll: (durationSec?: number) => void;
  syncState: () => void;
  dispose: () => void;
};

function computeChantParams(camDist = 120) {
  const d = Number.isFinite(camDist) ? Math.max(0, camDist) : 120;
  // Close to army (<= 40m) = loud & bright; Orthanc balcony (~120m) = rich full;
  // high aerial (750m+) = deeper, muffled distant war-rumble.
  const t = Math.max(0, Math.min(1, (d - 40) / 710));
  const prox = 1 - t;
  const gain = 0.14 + 0.48 * Math.pow(prox, 1.35);
  const cutoffHz = 950 + 5850 * Math.pow(prox, 1.6);
  return { gain, cutoffHz };
}

// Probe concurrently with the module import. Background tabs can suspend
// animation callbacks indefinitely, so never wait for them beyond startup.
function sampleCadence(signal: AbortSignal) {
  return new Promise<'Adaptive' | 'Baked'>(resolve => {
    const intervals: number[] = [];
    let last = 0;
    let frame = requestAnimationFrame(tick);
    const timeout = window.setTimeout(finish, 300);
    signal.addEventListener('abort', finish, { once: true });
    function finish() {
      window.clearTimeout(timeout);
      cancelAnimationFrame(frame);
      signal.removeEventListener('abort', finish);
      resolve(crowdMotion(intervals));
    }
    function tick(now: number) {
      if (last) intervals.push(now - last);
      last = now;
      if (intervals.length >= 8) finish();
      else frame = requestAnimationFrame(tick);
    }
  });
}

function fmtCountBtn(n: number) {
  return n === 50000 ? '50k Film' : fmtCount(n);
}

const RENDER_SIZES: Array<{ value: RenderSize; label: string }> = [
  { value: '720', label: '720p' },
  { value: '1080', label: '1080p' },
  { value: 'standard', label: 'Std' },
  { value: 'native', label: 'Native' },
];
const VALID_SIZES = new Set<string>(RENDER_SIZES.map((s) => s.value));

type SkyPreset = 'lotr' | 'dawn' | 'noon' | 'dusk' | 'night' | 'cycle' | 'custom';
type CommandTab = 'cinema' | 'world' | 'host';

const COMMAND_TABS: Array<{ id: CommandTab; label: string }> = [
  { id: 'cinema', label: 'Cinema' },
  { id: 'world', label: 'World' },
  { id: 'host', label: 'Host & GPU' },
];

const SKY_PRESETS: Array<{ id: Exclude<SkyPreset, 'custom'>; label: string; hour?: number }> = [
  { id: 'lotr', label: 'LOTR' },
  { id: 'dawn', label: 'Dawn', hour: 6.2 },
  { id: 'noon', label: 'Noon', hour: 12.5 },
  { id: 'dusk', label: 'Dusk', hour: 18.8 },
  { id: 'night', label: 'Night', hour: 23.0 },
  { id: 'cycle', label: 'Cycle' },
];

const FORMATION_PRESETS: Array<{ label: string; value: number; title: string }> = [
  { label: 'Parade', value: 0, title: 'Crisp parade-ground legion blocks (0% scatter)' },
  { label: 'Film', value: 0.42, title: 'Grouped ranks with 42% scatter' },
  { label: 'Ragged', value: 0.72, title: 'Loosely frayed war-bands (72% scatter)' },
  { label: 'Horde', value: 1.0, title: 'Maximum variation within the ranks' },
];

function fmtFormationLabel(scatter: number) {
  const pct = Math.round(Math.max(0, Math.min(1, scatter)) * 100);
  if (pct <= 15) return `Parade ${pct}%`;
  if (pct <= 56) return `Film Cohorts ${pct}%`;
  if (pct <= 86) return `Ragged ${pct}%`;
  return `Horde ${pct}%`;
}

const SHOT_MARKERS = [
  { label: '1a Chamber', t: 0 },
  { label: '1b Doorway', t: 4.20 },
  { label: '1c Vista', t: 14.0 },
  ...HD_CUTS,
  { label: '13 Pikes & Banner', t: 69.72 },
  { label: '14 Finale Crane', t: 72.50 },
  { label: '15 Isengard Aerial', t: 79.00 },
];

const LOCATIONS: Array<{
  id: string;
  label: string;
  pos: [number, number, number];
  look: [number, number, number];
  speed: number;
  t: number;
  markManual?: boolean;
}> = [
  { id: 'balcony', label: 'Balcony', pos: BALCONY_OTS.pos, look: BALCONY_OTS.look, speed: BALCONY_OTS.speed, t: BALCONY_OTS.t, markManual: false },
  { id: 'chamber', label: 'Chamber', pos: [0.96, 34.56, 14.04], look: [-0.18, 34.56, 23.29], speed: 3.5, t: 6.3 },
  { id: 'saruman', label: 'Saruman', pos: [0.24, 34.81, 28.03], look: [0.35, 34.86, 26.51], speed: 2.5, t: 53.3 },
  { id: 'grima', label: 'Gríma', pos: [-0.70, 34.58, 27.16], look: [-0.44, 34.59, 26.26], speed: 2.5, t: 57.5 },
  { id: 'army', label: 'Army', pos: [-12.0, 15.5, 190.0], look: [-1.5, 14.0, 45.0], speed: 35, t: 47.0 },
  { id: 'mines', label: 'Mines', pos: [265, 26, 205], look: [315, -8, 265], speed: 25, t: 47 },
  { id: 'dam', label: 'Dam', pos: [510, 148, -445], look: [690, 92, -610], speed: 45, t: 47 },
  { id: 'fangorn', label: 'Fangorn', pos: [1110, 336, -240], look: [1400, 302, -340], speed: 55, t: 81.5 },
  { id: 'logging', label: 'Logging', pos: [760, 74, 960], look: [120, 26, 180], speed: 55, t: 81.5 },
  { id: 'ridge', label: 'Ridge', pos: [2, 85.5, -5340], look: [0, 87.2, -5350], speed: 8, t: 66.0 },
  { id: 'aerial', label: 'Aerial', pos: [-35, 190, 910], look: [0, 50, 30], speed: 85, t: 81.5 },
];

type TorchMode = 'auto' | 'on' | 'off';
type MarchPreset = 'valley' | 'pikes' | 'night' | null;
type EntsPreset = 'march' | 'siege' | 'flood' | null;

const MARCH_CARDS: Array<{ id: Exclude<MarchPreset, null>; label: string; title: string }> = [
  { id: 'valley', label: 'Valley column', title: 'Follow the ranks south through the valley' },
  { id: 'pikes', label: 'Pike Forest', title: 'Watch the column from the edge of the road' },
  { id: 'night', label: 'Night March', title: 'Torchlit night column marching under storm clouds' },
];

const ENTS_CARDS: Array<{ id: Exclude<EntsPreset, null>; label: string; title: string }> = [
  { id: 'march', label: 'Last March', title: 'Treebeard & 60 Ents emerging from Fangorn Forest' },
  { id: 'siege', label: 'Ent Siege', title: 'Ents hurling granite boulders across the Ring Wall & Dam' },
  { id: 'flood', label: 'Release the River!', title: 'Ents breach the Great Dam and flood the caverns of Isengard' },
];

type MusterEnvOpts = {
  mode?: 'lotr' | 'custom' | 'dawn' | 'noon' | 'dusk' | 'night';
  hour?: number;
  clouds?: number;
  cycle?: boolean;
  cycleSpeed?: number;
  torches?: TorchMode;
  torchDensity?: number;
  torchPercent?: number;
  march?: MarchPreset;
  ents?: EntsPreset;
};

type MusterEnvState = {
  mode: 'lotr' | 'custom' | 'dawn' | 'noon' | 'dusk' | 'night';
  hour: number;
  clouds: number;
  cycle: boolean;
  torches: TorchMode;
  armyTorchCount: number;
  armyTorchCapacity: number;
  torchesLit: boolean;
  march?: MarchPreset;
  ents?: EntsPreset;
};

type FacePoint = { name: string; x: number; y: number; visible: boolean };
type FaceDraw = (lead: FacePoint[], follower: FacePoint[]) => void;
type Contour = [number, number][];
type ReferenceFace = { inner: Contour; outer: Contour; eyes: Contour[]; brows: Contour[] };
const markerColors = { upper: '#7eeaff', lower: '#ffd171', lid: '#86ffc3', brow: '#ffa3d8', corner: '#ffffff' };

function markerLayer(ink: CanvasRenderingContext2D) {
  const layer = ink.canvas;
  const width = layer.clientWidth, height = layer.clientHeight;
  const ratio = window.devicePixelRatio || 1;
  if (layer.width !== Math.round(width * ratio)) layer.width = Math.round(width * ratio);
  if (layer.height !== Math.round(height * ratio)) layer.height = Math.round(height * ratio);
  ink.setTransform(ratio, 0, 0, ratio, 0, 0);
  ink.clearRect(0, 0, width, height);
  ink.strokeStyle = '#07101e';
  return (x: number, y: number, color: string, span: number) => {
    const radius = Math.min(2.1, Math.max(0.7, span * width / 32));
    ink.lineWidth = Math.min(1, radius / 2);
    ink.fillStyle = color;
    ink.beginPath();
    ink.arc(x * width, y * height, radius, 0, 2 * Math.PI);
    ink.fill();
    ink.stroke();
  };
}

function drawReference(ink: CanvasRenderingContext2D, faces: ReferenceFace[]) {
  const mark = markerLayer(ink);
  for (const { inner, outer, eyes, brows } of faces) {
    const span = (outer[7][0] - outer[0][0]) / 1920;
    function plot(line: Contour, color: (index: number) => string) {
      line.forEach(([x, y], i) => mark(x / 1920, y / 800, color(i), span));
    }
    plot(outer, i => i === 0 || i === 7 ? markerColors.corner : i < 7 ? markerColors.upper : markerColors.lower);
    plot(inner, i => i < 3 ? markerColors.upper : markerColors.lower);
    for (const eye of eyes) plot(eye, () => markerColors.lid);
    for (const brow of brows) plot(brow, () => markerColors.brow);
  }
}
const FACE_ACTORS = ['saruman', 'grima'] as const;
type FaceActor = typeof FACE_ACTORS[number];
// Immutable CDN objects. Only the two fitted browser heads and their
// processed controls ship. Comparison markers stay on localhost.
const CAST_VERSIONS = {
  saruman: { glb: '3f5328f1b9e9', json: '249ed68d1e5c' },
  grima: { glb: 'b58eb57bbd76', json: '7c10990fe305' },
} as const;
const FACE_NAMES = { saruman: 'Saruman', grima: 'Gríma' };
const disabledFaceButton: CSSProperties = { opacity: 0.5, cursor: 'default' };
type HeadReport = { vertices: number; arkit: string[] };
type HeadStatus = { report?: HeadReport; busy?: boolean; message?: string };

const RENDER_DIST_MIN_KM = 25;
const RENDER_DIST_MAX_KM = 160;
const RENDER_DIST_DEFAULT_KM = 60;
const RENDER_DIST_PRESETS = [25, 60, 100, 160] as const;

const WORLD_REALM_GRID: ReadonlyArray<{
  id: string;
  label: string;
  title: string;
  span?: 2;
  ember?: boolean;
}> = [
  { id: 'isengard', label: 'Isengard (HD)', title: 'Return to high-detail Orthanc & Ring of Isengard', span: 2 },
  { id: 'minas-tirith', label: 'Minas Tirith', title: 'The White City of Gondor beneath Mount Mindolluin' },
  { id: 'osgiliath', label: 'Osgiliath', title: 'Ruined ancient capital straddling the River Anduin' },
  { id: 'minas-morgul', label: 'Minas Morgul', title: 'Dead City in the Morgul Vale at the Ephel Dúath pass' },
  { id: 'mount-doom', label: 'Mount Doom', title: 'Orodruin volcanic cone rising over Gorgoroth', ember: true },
  { id: 'barad-dur', label: 'Barad-dûr', title: 'The Dark Tower of Sauron east of Mount Doom', ember: true },
  { id: 'helms-deep', label: "Helm's Deep", title: 'Hornburg fortress carved into the White Mountains' },
  { id: 'edoras', label: 'Edoras', title: 'Golden Hall of Meduseld on the plains of Rohan' },
  { id: 'black-gate', label: 'Black Gate', title: 'The Morannon guarding the northern pass into Mordor', ember: true },
  { id: 'misty-mountains', label: 'Misty Mtns', title: 'Snow-crowned spine of Hithaeglir' },
  { id: 'erebor', label: 'Erebor', title: 'The Lonely Mountain rising above Dale & Long Lake' },
  { id: 'fangorn', label: 'Fangorn', title: 'Primeval forest on the eastern flank of the Misty Mountains' },
  { id: 'lorien', label: 'Lothlórien', title: 'Golden woodland west of the Anduin' },
  { id: 'mirkwood', label: 'Mirkwood', title: 'Dark forest east of the Anduin' },
  { id: 'rivendell', label: 'Rivendell', title: 'Hidden elven valley of Imladris along the Bruinen' },
  { id: 'shire', label: 'The Shire', title: 'Rolling green hills of Hobbiton in western Eriador' },
];

const WORLD_PLACE_LABELS: Record<string, string> = {
  isengard: 'Isengard (HD)',
  'minas-tirith-mordor': 'Minas Tirith → Mordor',
  'minas-tirith': 'Minas Tirith',
  osgiliath: 'Osgiliath',
  'minas-morgul': 'Minas Morgul',
  'mount-doom': 'Mount Doom',
  beacons: 'Amon Dîn',
  'barad-dur': 'Barad-dûr',
  'helms-deep': "Helm's Deep",
  edoras: 'Edoras',
  'black-gate': 'Black Gate',
  fangorn: 'Fangorn Forest',
  lorien: 'Lothlórien',
  mirkwood: 'Mirkwood',
  'misty-mountains': 'Misty Mountains',
  'white-mountains': 'White Mountains',
  rivendell: 'Rivendell',
  shire: 'The Shire',
  erebor: 'Erebor',
};

type RoadProgress = { km: number; total: number; fraction: number };

type WorldState = {
  crow?: { speed: number; perched: boolean; aboveArmy: boolean } | null;
  places?: ReadonlyArray<{ id: string; name: string }>;
  isInIsengardHD: boolean;
  columnCount: number;
  mordorAsh: number;
  activePlace: string | null;
  nearestPlace: string | { id?: string; name?: string } | null;
  distFromIsengardM: number;
  altitudeM: number;
  streaming?: boolean;
  renderDistM?: number;
};

function formatNearestPlace(nearest: WorldState['nearestPlace']): string {
  if (!nearest) return 'Middle-earth';
  if (typeof nearest === 'string') {
    return WORLD_PLACE_LABELS[nearest] ?? nearest;
  }
  if (nearest.name) return nearest.name;
  if (nearest.id) return WORLD_PLACE_LABELS[nearest.id] ?? nearest.id;
  return 'Middle-earth';
}

type MusterControls = Controls & {
  inspectFaces?: (hideBeard: boolean, draw: FaceDraw | null) => void;
  setPerformance?: (data: unknown) => FaceActor | undefined;
  setVoice?: (bytes: Uint8Array, actor: FaceActor, start: number) => FaceActor;
  setFaceCsv?: (csv: string, actor: FaceActor, fps: number, start: number) => FaceActor;
  setHead?: (actor: FaceActor, file: File | null) => Promise<HeadReport | null>;
  film?: (on: boolean) => void;
  free?: (on: boolean) => void;
  nav?: (mode: NavigationMode) => void;
  teleport?: (pos: number[] | string, look?: number[], speed?: number, mode?: NavigationMode) => void;
  setFov?: (fovDeg: number) => number;
  getCamera?: () => MinimapCameraState;
  env?: (opts: MusterEnvOpts) => MusterEnvState | void;
  getEnv?: () => MusterEnvState | null;
  setFineClouds?: (on: boolean) => { fine: boolean; ready: boolean } | null;
  setCount?: (n: number) => void;
  setFormationScatter?: (scatter: number) => number | void;
  setShadows?: (on: boolean) => void;
  setTier?: (mode: 'off' | 'meshlets' | 'clusters') => boolean;
  goWorldPlace?: (placeId: string, fraction?: number) => { road?: RoadProgress } | null;
  setRenderDistance?: (km: number) => number | void;
  getWorldState?: () => WorldState | null;
  setWater?: (opts: Partial<WaterSettings>) => WaterSettings | null;
  getWater?: () => WaterSettings | null;
  setWeather?: (opts: WeatherOpts) => WeatherOpts | null;
  getWeather?: () => WeatherOpts | null;
  setSky?: (id: string) => { sky: string; ready: boolean } | null;
};

/** `mode` is the control. The rest pin a storm in place for captures and timings. */
type WeatherOpts = {
  mode?: WeatherMode; seed?: number; seconds?: number; calm?: number; hold?: number | null; instant?: boolean;
  strike?: { age?: number; strength?: number; target?: 'orthanc' | 'peak' } | null;
};

type WaterPatch = { style?: WaterStyle; clarityPct?: number; windPct?: number };

type Phase = 'loading' | 'ready' | 'playing' | 'ended';

function fmtCount(n: number) {
  return n >= 1_000_000 ? `${(n / 1_000_000).toFixed(1)}M` : `${Math.round(n / 1000)}k`;
}

function fmtShort(n: number) {
  if (n >= 1_000_000) return `${(n / 1_000_000).toFixed(1)}M`;
  if (n >= 10_000) return `${Math.round(n / 1_000)}k`;
  if (n >= 1_000) return `${(n / 1_000).toFixed(1)}k`;
  return String(Math.round(n));
}

function fmtHour(h: number) {
  if (h >= 23.995) return '24:00';
  const clamped = Math.max(0, h);
  const totalMin = Math.round(clamped * 60);
  const hh = Math.floor(totalMin / 60);
  const mm = totalMin % 60;
  return `${String(hh).padStart(2, '0')}:${String(mm).padStart(2, '0')}`;
}

function sliderFillStyle(pct: number): CSSProperties {
  const clamped = Math.max(0, Math.min(100, pct));
  return { '--pct': `${clamped}%` } as CSSProperties;
}

function RuneDivider() {
  return (
    <div className={styles.runeDivider} aria-hidden="true">
      <span className={styles.runePip}>◆</span>
    </div>
  );
}

function PlayGlyph({ paused }: { paused: boolean }) {
  return paused ? (
    <svg width="10" height="11" viewBox="0 0 10 11" fill="currentColor" aria-hidden="true">
      <path d="M1.2 0.8L9.4 5.5L1.2 10.2V0.8Z" />
    </svg>
  ) : (
    <svg width="10" height="11" viewBox="0 0 10 11" fill="currentColor" aria-hidden="true">
      <rect x="1.2" y="1" width="2.8" height="9" rx="0.6" />
      <rect x="6" y="1" width="2.8" height="9" rx="0.6" />
    </svg>
  );
}

export default function MusterLab() {
  return <MusterCinema />;
}

function MusterCinema() {
  const stageHostRef = useRef<HTMLDivElement>(null);
  const canvas = useRef<HTMLCanvasElement>(null);
  const controls = useRef<MusterControls | undefined>(undefined);
  const audio = useRef<HTMLAudioElement | null>(null);
  const silentFrom = useRef<number | null>(null);
  const scrubAt = useRef<number | null>(null);
  const skyPresetRef = useRef<SkyPreset>('lotr');
  const freeRef = useRef(false);
  const hasManuallyFlownRef = useRef(false);
  const chantsEnabledRef = useRef(true);
  const chantEngineRef = useRef<ChantEngineHandle | null>(null);
  const compareVideoRef = useRef<HTMLVideoElement | null>(null);
  const draggingWipeRef = useRef(false);
  const tabRefs = useRef<Array<HTMLButtonElement | null>>([]);

  const [phase, setPhase] = useState<Phase>('loading');
  const [compareMode, setCompareMode] = useState<'off' | 'side' | 'wipe'>('off');
  const [referenceDuration, setReferenceDuration] = useState(REFERENCE_DURATION);
  const [referenceError, setReferenceError] = useState(false);
  const [wipePct, setWipePct] = useState(50);
  const [count, setCount] = useState(counts[0]);
  const [formationScatter, setFormationScatter] = useState(0.42);
  const [meshletsOn, setMeshletsOn] = useState(true);
  const [clusterPaint, setClusterPaint] = useState(false);
  const [shadowsMode, setShadowsMode] = useState<'full' | 'off'>('full');
  const [renderSize, setRenderSize] = useState<RenderSize>('standard');
  const [skyPreset, setSkyPreset] = useState<SkyPreset>('lotr');
  const [lensMm, setLensMm] = useState(35);
  const [skyHour, setSkyHour] = useState(14.0);
  const [cloudsPct, setCloudsPct] = useState(80);
  const [torchMode, setTorchMode] = useState<TorchMode>('auto');
  const [torchCapacity, setTorchCapacity] = useState(0);
  const [torchCount, setTorchCount] = useState<number | null>(null);
  const [torchesLit, setTorchesLit] = useState(false);
  const [marchPreset, setMarchPreset] = useState<MarchPreset>(null);
  const [entsPreset, setEntsPreset] = useState<EntsPreset>(null);
  const [activeLoc, setActiveLoc] = useState<string | null>(null);
  const [activeWorldPlace, setActiveWorldPlace] = useState<string | null>(null);
  const [road, setRoad] = useState<RoadProgress | null>(null);
  const [renderDistKm, setRenderDistKm] = useState(RENDER_DIST_DEFAULT_KM);
  const [waterLook, setWaterLook] = useState<WaterSettings>(DEFAULT_WATER);
  const [weatherMode, setWeatherMode] = useState<WeatherMode>(DEFAULT_WEATHER);
  const waterRef = useRef<WaterSettings>(DEFAULT_WATER);
  const [worldState, setWorldState] = useState<WorldState | null>(null);
  const worldPollTickRef = useRef(0);
  const [stats, setStats] = useState<Readout>();
  const [free, setFree] = useState(false);
  const [navMode, setNavMode] = useState<NavigationMode>('fly');
  const [chantsEnabled, setChantsEnabled] = useState(true);
  const [chantWaveActive, setChantWaveActive] = useState(false);
  const [paused, setPaused] = useState(false);
  const [hudOpen, setHudOpen] = useState(true);
  const [drawerOpen, setDrawerOpen] = useState(true);
  const [activeTab, setActiveTab] = useState<CommandTab>('cinema');
  const [nowT, setNowT] = useState(0);
  const [logoUrl, setLogoUrl] = useState(CDN_LOGO_URL);
  const [loadingBgUrl, setLoadingBgUrl] = useState(CDN_LOADING_BG_URL);
  const [error, setError] = useState('');

  const lipOverlay = useRef<HTMLCanvasElement>(null);
  const referenceOverlay = useRef<HTMLCanvasElement>(null);
  const faceFile = useRef<HTMLInputElement>(null);
  const headFiles = useRef<Partial<Record<FaceActor, HTMLInputElement | null>>>({});
  const [heads, setHeads] = useState<Partial<Record<FaceActor, HeadStatus>>>({});
  const [showLips, setShowLips] = useState(false);
  const [hideBeard, setHideBeard] = useState(false);
  const [faceTracks, setFaceTracks] = useState<Partial<Record<FaceActor, string>>>({});
  const [placementFile, setPlacementFile] = useState<File | null>(null);
  const placingVoice = placementFile && /\.uhv1?$/i.test(placementFile.name);
  const [faceError, setFaceError] = useState('');
  const [readingTrack, setReadingTrack] = useState(false);
  const loadedTracks = Object.values(faceTracks);

  async function changeHead(actor: FaceActor, file: File | null) {
    const previous = heads[actor]?.report;
    const update = (status: HeadStatus) => setHeads(list => ({ ...list, [actor]: status }));
    update({ report: previous, busy: true, message: file ? 'Importing head…' : 'Restoring head…' });
    try {
      const engine = controls.current;
      if (!engine?.setHead) throw new Error('Reload the lab to enable head imports.');
      const report = await engine.setHead(actor, file);
      if (file && !report) throw new Error('Could not load this head.');
      update(report ? { report } : { message: 'Original head restored.' });
    } catch (err) {
      const reason = err instanceof Error ? err.message : 'Could not change the head.';
      update({ report: previous, message: `Head unchanged. ${reason}` });
    }
  }

  function chooseFaceTrack(file: File) {
    setFaceError('');
    if (file.size > 16 * 1024 * 1024) {
      setFaceError('Choose a JSON, CSV or UHV file up to 16 MiB.');
    } else if (/\.(csv|uhv1?)$/i.test(file.name) || file.type === 'text/csv') {
      if (!paused && !freeRef.current) togglePause();
      setPlacementFile(file);
    } else {
      void importFaceTrack(file);
    }
  }

  async function importFaceTrack(file: File, placement?: { actor: FaceActor; fps: number }) {
    setReadingTrack(true);
    setFaceError('');
    try {
      const start = scrubAt.current;
      let actor: FaceActor | undefined;
      if (placement) {
        if (start === null) throw new Error('Pause where the track should start.');
        actor = /\.uhv1?$/i.test(file.name)
          ? controls.current?.setVoice?.(new Uint8Array(await file.arrayBuffer()), placement.actor, start)
          : controls.current?.setFaceCsv?.(await file.text(), placement.actor, placement.fps, start);
      } else {
        const data: unknown = JSON.parse(await file.text());
        if (data === null) throw new Error('Choose a face track with an actor and frames.');
        actor = controls.current?.setPerformance?.(data);
      }
      if (!actor) throw new Error('Reload the lab to enable face tracks.');
      const label = placement && start !== null ? `${FACE_NAMES[actor]} at ${start.toFixed(3)}s` : FACE_NAMES[actor];
      setFaceTracks(list => ({ ...list, [actor]: label }));
      setPlacementFile(null);
    } catch (err) {
      setFaceError(!placement && err instanceof SyntaxError ? 'Choose a valid face track JSON file.'
        : err instanceof Error ? err.message : 'Could not read face track.');
    } finally {
      setReadingTrack(false);
    }
  }

  // Draw after each WebGPU frame. The inspection layer shares the canvas
  // bounds in full, side-by-side and wipe modes, including any black bars.
  useEffect(() => {
    const engine = controls.current;
    if (!engine || phase !== 'playing') return;
    const layer = lipOverlay.current;
    const ink = layer?.getContext('2d');
    let draw: FaceDraw | null = null;
    if (showLips && layer && ink) {
      draw = (lead, follower) => {
        const mark = markerLayer(ink);
        for (const face of [lead, follower]) {
          const left = face.find(p => p.name === 'cornerLeft');
          const right = face.find(p => p.name === 'cornerRight');
          const span = left && right ? Math.abs(right.x - left.x) : 0;
          for (const point of face) {
            if (!point.visible) continue;
            const color = point.name.startsWith('upper') ? markerColors.upper
              : point.name.startsWith('lower') ? markerColors.lower
              : point.name.startsWith('lid') ? markerColors.lid
              : point.name.startsWith('brow') ? markerColors.brow : markerColors.corner;
            mark(point.x, point.y, color, span);
          }
        }
      };
    }
    engine.inspectFaces?.(hideBeard, draw);
    return () => engine.inspectFaces?.(false, null);
  }, [showLips, hideBeard, phase]);

  // Mark the frame the browser actually presented, including paused seeks.
  // The overlay shares the HD video's 12:5 contain bounds in both layouts.
  useEffect(() => {
    const video = compareVideoRef.current;
    const ink = referenceOverlay.current?.getContext('2d');
    if (!video || !ink || !showLips || phase !== 'playing' || compareMode === 'off' || referenceError ||
        process.env.NODE_ENV !== 'development' || new URLSearchParams(location.search).get('heads') === 'stock' ||
        !['localhost', '127.0.0.1', '[::1]'].includes(location.hostname)) return;
    const abort = new AbortController();
    let callback = 0;
    let frames: Record<number, ReferenceFace[]> = {};
    const show = (frame: number) => drawReference(ink, frames[frame] ?? []);
    const refresh = () => show(Math.floor(video.currentTime / FRAME));
    const presented: VideoFrameRequestCallback = (_, metadata) => {
      show(Math.round(metadata.mediaTime / FRAME));
      callback = video.requestVideoFrameCallback(presented);
    };
    const resize = new ResizeObserver(refresh);
    void fetch('/api/muster-preview?file=contours.json', { signal: abort.signal, cache: 'no-store' })
      .then(async response => {
        if (!response.ok || response.status === 204) return;
        frames = await response.json();
        if (abort.signal.aborted) return;
        resize.observe(ink.canvas);
        video.addEventListener('seeked', refresh, { signal: abort.signal });
        if (typeof video.requestVideoFrameCallback === 'function') callback = video.requestVideoFrameCallback(presented);
        else video.addEventListener('timeupdate', refresh, { signal: abort.signal });
        refresh();
      }).catch(() => {
        if (!abort.signal.aborted) setFaceError('Could not read the HD face markers.');
      });
    return () => {
      abort.abort();
      resize.disconnect();
      if (callback) video.cancelVideoFrameCallback(callback);
      drawReference(ink, []);
    };
  }, [showLips, phase, compareMode, referenceError]);

  const syncTorches = useCallback((env: MusterEnvState | null | undefined) => {
    if (!env) return;
    setTorchMode(env.torches);
    setTorchCapacity(env.armyTorchCapacity);
    setTorchCount(env.armyTorchCount);
    setTorchesLit(env.torchesLit);
  }, []);

  // Read back the actual army allocation and lighting, including changes from the sky presets.
  const applyEnv = useCallback((opts: MusterEnvOpts) => {
    const current = controls.current?.env?.(opts) ?? controls.current?.getEnv?.();
    syncTorches(current);
    if (opts.torchPercent !== undefined && current) {
      const url = new URL(location.href);
      url.searchParams.delete('torchDensity');
      url.searchParams.set('torchPercent', String(opts.torchPercent));
      history.replaceState(history.state, '', url);
    }
    return current;
  }, [syncTorches]);

  const readCameraLens = useCallback(() => {
    const fov = controls.current?.getCamera?.().fov;
    if (fov && Number.isFinite(fov)) {
      setLensMm(Math.max(18, Math.min(135, Math.round(12 / Math.tan(fov * Math.PI / 360)))));
    }
  }, []);

  // The nearest landmark can change while tracing the road. Keep the camera's
  // last route sample independent of the periodic world-state readout.
  const goWorldPlace = useCallback((id: string, fraction?: number) => {
    setNavMode('fly');
    const engine = controls.current;
    const progress = fraction !== undefined && Number.isFinite(fraction) ? Math.max(0, Math.min(1, fraction)) : undefined;
    const pose = engine?.goWorldPlace?.(id, progress);
    setRoad(pose?.road ?? null);
    if (!engine?.goWorldPlace) engine?.teleport?.([-35, 260, 1080], [0, 45, 0], 120, 'fly');
    readCameraLens();
  }, [readCameraLens]);

  const toggleCrow = useEffectEvent(() => {
    if (freeRef.current) enterFree(navMode === 'crow' ? 'fly' : 'crow');
  });
  const startMarch = useEffectEvent((preset: Exclude<MarchPreset, null>) => enterMarch(preset, true));
  const seekFromLab = useEffectEvent((t: number) => seekTo(t));
  const handleFilmSpace = useEffectEvent((e: KeyboardEvent) => {
    if (phase !== 'playing' || freeRef.current || error || e.defaultPrevented ||
        e.metaKey || e.ctrlKey || e.altKey || e.shiftKey || e.isComposing) return;
    if (e.target instanceof HTMLElement && (e.target.isContentEditable ||
        e.target.closest('input, select, textarea, a, button:not([data-film-play])'))) return;
    // Swallow auto-repeat and native button activation on keyup as well.
    e.preventDefault();
    if (!e.repeat) togglePause();
  });
  const worldPlaceFromLab = useEffectEvent((id: string, fraction?: number) =>
    jumpToWorldPlace(id, { openWorldTab: true, shouldBlur: false, fraction }));
  const renderDistFromLab = useEffectEvent((km: number) => applyRenderDistance(km, false));
  // Engine settings back to HUD state (the engine clamps; fractions stay in sync with the sliders).
  const syncWater = useCallback((applied: WaterSettings | null | undefined, fallback: WaterSettings) => {
    const src = applied ?? fallback;
    const next = withWater(DEFAULT_WATER, { style: src.style, clarityPct: src.clarity * 100, windPct: src.wind * 100 });
    waterRef.current = next;
    setWaterLook(next);
    return next;
  }, []);
  const commitWater = useCallback((patch: WaterPatch) => {
    const wanted = withWater(waterRef.current, patch);
    const next = syncWater(controls.current?.setWater?.(wanted), wanted);
    const url = new URL(location.href);
    writeWaterParams(url, next);
    history.replaceState(history.state, '', url);
    return next;
  }, [syncWater]);
  const commitWeather = useCallback((opts: WeatherOpts) => {
    const applied = controls.current?.setWeather?.(opts);
    const mode = applied?.mode ?? opts.mode ?? DEFAULT_WEATHER;
    setWeatherMode(mode);
    history.replaceState(history.state, '', writeWeatherParam(new URL(location.href), mode));
    return applied;
  }, []);
  const clock = useCallback(() => {
    if (scrubAt.current !== null) return scrubAt.current;
    if (silentFrom.current !== null) return Math.min(FILM, (performance.now() - silentFrom.current) / 1000);
    const sound = audio.current;
    return sound?.ended ? FILM : sound?.currentTime ?? 0;
  }, []);

  useEffect(() => {
    const abort = new AbortController();
    const { signal } = abort;
    const params = new URLSearchParams(location.search);
    if (params.get('localAssets') === '1') {
      setLogoUrl(LOCAL_LOGO_URL);
      setLoadingBgUrl(LOCAL_LOADING_BG_URL);
    } else if (CDN_LOADING_BG_URL !== LOCAL_LOADING_BG_URL) {
      const bgProbe = new Image();
      bgProbe.onerror = () => {
        if (!signal.aborted) setLoadingBgUrl(LOCAL_LOADING_BG_URL);
      };
      bgProbe.src = CDN_LOADING_BG_URL;
    }
    const requested = Number(params.get('count'));
    const chosen = counts.includes(requested) ? requested : counts[0];
    const paintParam = params.get('paint') === '1';
    const meshletsParam = paintParam || params.get('meshlets') !== '0';
    const shadowsParam: 'full' | 'off' = params.get('shadows') === 'off' ? 'off' : 'full';
    const rawSize = params.get('size');
    const sizeParam: RenderSize = rawSize && VALID_SIZES.has(rawSize) ? (rawSize as RenderSize) : 'standard';
    const rawMode = params.get('mode');
    const rawPlace = params.get('place')?.trim() || '';
    const startWorld = rawMode === 'world' || rawPlace.length > 0;
    const startMode: NavigationMode | null = rawMode === 'fly' || rawMode === 'walk' || rawMode === 'crow' ? rawMode : null;
    const startT = params.has('t') ? Number(params.get('t')) : null;
    if (startT !== null && Number.isFinite(startT)) {
      scrubAt.current = Math.max(0, Math.min(FILM, startT));
    }
    setCount(chosen);
    setMeshletsOn(meshletsParam);
    setClusterPaint(paintParam);
    setShadowsMode(shadowsParam);
    setRenderSize(sizeParam);

    const sound = new Audio();
    sound.preload = 'auto';
    sound.crossOrigin = 'anonymous';
    sound.src = mediaUrl(SOUNDTRACK_PATH);
    sound.addEventListener('ended', () => { if (!signal.aborted) setPhase('ended'); });
    sound.addEventListener('play', () => { chantEngineRef.current?.fadeOutAll(0.5); }, { signal });
    audio.current = sound;

    // Zero-leak Web Audio API non-repeating Uruk-hai chant engine for Free Fly / Walk mode.
    const chantEngine: ChantEngineHandle = (() => {
      let ctx: AudioContext | null = null;
      let disposed = false;
      let loadStarted = false;
      const buffers: Array<AudioBuffer | null> = new Array(CHANT_PATHS.length).fill(null);
      const recent: number[] = []; // tracks last 2 played indices (most recent first)
      let bag: number[] = [];
      const activeVoices = new Set<ActiveChantVoice>();
      let waveActive = false;
      let lastWave: { waveId: number | null; camDist?: number } | null = null;
      let playedWaveId: number | null = null;
      let themeBuffer: AudioBuffer | null = null;
      let themeSource: AudioBufferSourceNode | null = null;
      let themeGain: GainNode | null = null;
      let themeStopping = false;

      const THEME_IDLE_GAIN = 0.44;
      const THEME_CHANT_GAIN = 0.30; // gentle cinema ducking so roaring Uruk-hai chants punch through!

      const stopTheme = (durationSec = 0.65) => {
        if (!ctx || !themeSource || !themeGain || themeStopping) return;
        themeStopping = true;
        const src = themeSource;
        const g = themeGain;
        themeSource = null;
        themeGain = null;
        const now = ctx.currentTime;
        try {
          if (typeof g.gain.cancelAndHoldAtTime === 'function') {
            g.gain.cancelAndHoldAtTime(now);
          } else {
            g.gain.cancelScheduledValues(now);
            g.gain.setValueAtTime(Math.max(0.0001, g.gain.value), now);
          }
          g.gain.linearRampToValueAtTime(0.0001, now + durationSec);
          src.stop(now + durationSec + 0.04);
        } catch {
          try { src.stop(); } catch {}
        }
        src.onended = () => {
          themeStopping = false;
          try { src.disconnect(); } catch {}
          try { g.disconnect(); } catch {}
        };
      };

      // Rain, wind and thunder share this context, and follow the same switch and mute as the chants.
      const weatherSound = createWeatherSound({
        soundUrl: basePath + '/crossing/allweather/sound.js',
        allowed: () => isAllowed(),
      });

      const ensureThemeRunning = () => {
        if (!ctx || ctx.state !== 'running' || !themeBuffer || !isAllowed()) return;
        const targetGain = waveActive ? THEME_CHANT_GAIN : THEME_IDLE_GAIN;
        const now = ctx.currentTime;
        if (themeSource && themeGain) {
          themeGain.gain.setTargetAtTime(targetGain, now, 0.35);
          return;
        }
        themeStopping = false;
        const src = ctx.createBufferSource();
        src.buffer = themeBuffer;
        src.loop = true;
        src.loopStart = 0;
        src.loopEnd = themeBuffer.duration;

        const g = ctx.createGain();
        g.gain.setValueAtTime(0.0001, now);
        g.gain.linearRampToValueAtTime(targetGain, now + 1.6);

        src.connect(g);
        g.connect(ctx.destination);
        themeSource = src;
        themeGain = g;
        src.onended = () => {
          if (themeSource === src) {
            themeSource = null;
            themeGain = null;
          }
          try { src.disconnect(); } catch {}
          try { g.disconnect(); } catch {}
        };
        try {
          src.start(now);
        } catch {
          themeSource = null;
          themeGain = null;
        }
      };

      const isFilmSoundPlaying = () => Boolean(audio.current && !audio.current.paused && !audio.current.ended);
      const isAllowed = () => !disposed && freeRef.current && chantsEnabledRef.current && !isFilmSoundPlaying() && !audio.current?.muted;

      const pickNextStemIndex = (): number | null => {
        const available = buffers.map((b, i) => (b ? i : -1)).filter((i) => i >= 0);
        if (available.length === 0) return null;

        bag = bag.filter((i) => available.includes(i));
        if (bag.length === 0) {
          bag = [...available];
          for (let i = bag.length - 1; i > 0; i--) {
            const j = Math.floor(Math.random() * (i + 1));
            [bag[i], bag[j]] = [bag[j], bag[i]];
          }
        }

        let pickPos = bag.findIndex((i) => !recent.includes(i));
        if (pickPos === -1) {
          const fresh = available.filter((i) => !recent.includes(i));
          if (fresh.length > 0) {
            const chosenIdx = fresh[Math.floor(Math.random() * fresh.length)];
            bag = bag.filter((i) => i !== chosenIdx);
            recent.unshift(chosenIdx);
            if (recent.length > 2) recent.length = 2;
            return chosenIdx;
          }
          pickPos = bag.findIndex((i) => i !== recent[0]);
          if (pickPos === -1) pickPos = 0;
        }

        const [chosenIdx] = bag.splice(pickPos, 1);
        recent.unshift(chosenIdx);
        if (recent.length > 2) recent.length = 2;
        return chosenIdx;
      };

      const fadeOutAll = (durationSec = 0.5) => {
        if (!ctx) return;
        const now = ctx.currentTime;
        for (const voice of activeVoices) {
          if (voice.fadingOut) continue;
          voice.fadingOut = true;
          const param = voice.envGain.gain;
          try {
            if (typeof param.cancelAndHoldAtTime === 'function') {
              param.cancelAndHoldAtTime(now);
            } else {
              param.cancelScheduledValues(now);
              param.setValueAtTime(Math.max(0.0001, param.value), now);
            }
            param.linearRampToValueAtTime(0.0001, now + durationSec);
            voice.source.stop(now + durationSec + 0.03);
          } catch {
            try { voice.source.stop(); } catch {}
          }
        }
        if (!isAllowed()) stopTheme(durationSec);
      };

      const updateDistance = (camDist?: number) => {
        if (!ctx || activeVoices.size === 0) return;
        const { gain, cutoffHz } = computeChantParams(camDist);
        const now = ctx.currentTime;
        for (const voice of activeVoices) {
          if (voice.fadingOut) continue;
          voice.distGain.gain.setTargetAtTime(gain, now, 0.12);
          voice.filter.frequency.setTargetAtTime(cutoffHz, now, 0.12);
        }
      };

      const startVoice = (waveId: number | null, camDist?: number) => {
        if (!ctx || ctx.state !== 'running' || !isAllowed()) return;
        const idx = pickNextStemIndex();
        if (idx === null) return;
        const buffer = buffers[idx];
        if (!buffer) return;

        fadeOutAll(0.5);

        const now = ctx.currentTime;
        const { gain, cutoffHz } = computeChantParams(camDist);
        const rate = 0.95 + Math.random() * 0.10;
        const effectiveDur = buffer.duration / rate;
        const fadeIn = Math.min(0.25, effectiveDur * 0.25);
        const fadeOut = Math.min(0.65, effectiveDur * 0.4);
        const fadeOutStart = Math.max(fadeIn, effectiveDur - fadeOut);

        const source = ctx.createBufferSource();
        source.buffer = buffer;
        source.playbackRate.setValueAtTime(rate, now);

        const filter = ctx.createBiquadFilter();
        filter.type = 'lowpass';
        filter.frequency.setValueAtTime(cutoffHz, now);
        filter.Q.setValueAtTime(0.7, now);

        const distGain = ctx.createGain();
        distGain.gain.setValueAtTime(gain, now);

        const envGain = ctx.createGain();
        envGain.gain.setValueAtTime(0.0001, now);
        envGain.gain.linearRampToValueAtTime(1.0, now + fadeIn);
        envGain.gain.setValueAtTime(1.0, now + fadeOutStart);
        envGain.gain.linearRampToValueAtTime(0.0001, now + effectiveDur);

        source.connect(filter);
        filter.connect(distGain);
        distGain.connect(envGain);
        envGain.connect(ctx.destination);

        const voice: ActiveChantVoice = {
          source,
          filter,
          distGain,
          envGain,
          fadingOut: false,
          waveId,
        };
        activeVoices.add(voice);
        playedWaveId = waveId ?? -1;

        source.onended = () => {
          activeVoices.delete(voice);
          try { source.disconnect(); } catch {}
          try { filter.disconnect(); } catch {}
          try { distGain.disconnect(); } catch {}
          try { envGain.disconnect(); } catch {}
        };

        try {
          source.start(now);
        } catch {
          activeVoices.delete(voice);
        }
      };

      const maybeStartPending = () => {
        ensureThemeRunning();
        if (!waveActive || !lastWave || !isAllowed() || !ctx || ctx.state !== 'running') return;
        const targetId = lastWave.waveId ?? -1;
        if (playedWaveId === targetId) return;
        startVoice(lastWave.waveId, lastWave.camDist);
      };

      const unlock = () => {
        if (disposed) return;
        const AudioCtx = window.AudioContext || (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
        if (!AudioCtx) return;
        if (!ctx) {
          try {
            ctx = new AudioCtx();
          } catch {
            return;
          }
        }
        weatherSound.attach(ctx);
        if (ctx.state === 'suspended') {
          void ctx.resume().then(() => { maybeStartPending(); weatherSound.sync(); }).catch(() => {});
        } else {
          maybeStartPending();
        }
        if (!loadStarted) {
          loadStarted = true;
          CHANT_PATHS.forEach((relPath, idx) => {
            void fetch(mediaUrl(relPath), { signal })
              .then((res) => {
                if (!res.ok) return null;
                const ct = res.headers.get('content-type') || '';
                if (ct.includes('text/html')) return null;
                return res.arrayBuffer();
              })
              .then((arr) => (arr && !disposed && ctx ? ctx.decodeAudioData(arr) : null))
              .then((decoded) => {
                if (!decoded || disposed) return;
                buffers[idx] = decoded;
                maybeStartPending();
              })
              .catch(() => {
                // Silent fallback if chant stem fails to load.
              });
          });
          // Load seamless looping Isengard theme bed for Free Fly / Walk mode (silent fallback if absent).
          void fetch(mediaUrl(ISENGARD_THEME_PATH), { signal })
            .then((res) => {
              if (!res.ok) return null;
              const ct = res.headers.get('content-type') || '';
              if (ct.includes('text/html')) return null;
              return res.arrayBuffer();
            })
            .then((arr) => (arr && !disposed && ctx ? ctx.decodeAudioData(arr) : null))
            .then((decoded) => {
              if (!decoded || disposed) return;
              themeBuffer = decoded;
              ensureThemeRunning();
            })
            .catch(() => {});
        }
      };

      const onWave = (payload: ChantWavePayload) => {
        if (disposed || !payload) return;
        const nextActive = Boolean(payload.active);
        const waveId = typeof payload.waveId === 'number' && Number.isFinite(payload.waveId) ? payload.waveId : null;
        const camDist = typeof payload.camDist === 'number' && Number.isFinite(payload.camDist) ? payload.camDist : undefined;

        const wasActive = waveActive;
        waveActive = nextActive;
        if (wasActive !== nextActive && !signal.aborted) {
          setChantWaveActive(nextActive);
        }

        if (!nextActive) {
          lastWave = null;
          playedWaveId = null;
          fadeOutAll(0.5);
          ensureThemeRunning(); // swell Isengard theme smoothly back up during idle interval!
          return;
        }

        lastWave = { waveId, camDist };
        if (!isAllowed()) {
          fadeOutAll(0.5);
          stopTheme(0.5);
          return;
        }

        ensureThemeRunning(); // duck Isengard theme gently while chant roars!

        const effectiveId = waveId ?? -1;
        if (playedWaveId === effectiveId) {
          updateDistance(camDist);
          return;
        }

        if (ctx && ctx.state === 'running') {
          startVoice(waveId, camDist);
        }
      };

      const syncState = () => {
        weatherSound.sync();
        if (!isAllowed()) {
          fadeOutAll(0.5);
          stopTheme(0.6);
          return;
        }
        ensureThemeRunning();
        maybeStartPending();
      };

      const onWeather = (report: WeatherReport | null, strikes: WeatherStrike[]) => {
        if (disposed) return;
        weatherSound.report(report);
        for (const strike of strikes) weatherSound.strike(strike);
      };

      const dispose = () => {
        disposed = true;
        weatherSound.dispose();
        lastWave = null;
        playedWaveId = null;
        if (themeSource) {
          try { themeSource.onended = null; } catch {}
          try { themeSource.stop(); } catch {}
          try { themeSource.disconnect(); } catch {}
          themeSource = null;
        }
        if (themeGain) {
          try { themeGain.disconnect(); } catch {}
          themeGain = null;
        }
        for (const voice of activeVoices) {
          try { voice.source.onended = null; } catch {}
          try { voice.source.stop(); } catch {}
          try { voice.source.disconnect(); } catch {}
          try { voice.filter.disconnect(); } catch {}
          try { voice.distGain.disconnect(); } catch {}
          try { voice.envGain.disconnect(); } catch {}
        }
        activeVoices.clear();
        if (ctx) {
          const closing = ctx;
          ctx = null;
          void closing.close().catch(() => {});
        }
      };

      return { unlock, onWave, onWeather, fadeOutAll, syncState, dispose };
    })();
    chantEngineRef.current = chantEngine;

    const winGlobal = window as unknown as Record<string, unknown>;
    winGlobal.__onMusterChantWave = (payload: ChantWavePayload) => {
      chantEngine.onWave(payload);
    };
    winGlobal.__onMusterWeather = (report: WeatherReport | null, strikes: WeatherStrike[]) => {
      chantEngine.onWeather(report, strikes);
    };

    const onGesture = () => { chantEngine.unlock(); };
    window.addEventListener('pointerdown', onGesture, { signal, passive: true });
    window.addEventListener('keydown', onGesture, { signal, passive: true });

    // Track whether the user has manually flown/orbited in Free mode.
    const markManualFlyKey = (e: KeyboardEvent) => {
      if (!freeRef.current || e.metaKey || e.ctrlKey) return;
      if (e.target instanceof HTMLInputElement || e.target instanceof HTMLSelectElement || e.target instanceof HTMLTextAreaElement) return;
      if (['KeyW', 'KeyA', 'KeyS', 'KeyD', 'KeyQ', 'KeyE', 'KeyC', 'Space', 'ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight'].includes(e.code)) {
        hasManuallyFlownRef.current = true;
      }
    };
    window.addEventListener('keydown', markManualFlyKey, { signal });

    const canvasEl = canvas.current;
    let draggingCanvas = false;
    if (canvasEl) {
      canvasEl.addEventListener('pointerdown', () => {
        if (freeRef.current) draggingCanvas = true;
      }, { signal, passive: true });
      canvasEl.addEventListener('pointermove', (e) => {
        if (freeRef.current && draggingCanvas && (Math.abs(e.movementX) > 1 || Math.abs(e.movementY) > 1)) {
          hasManuallyFlownRef.current = true;
        }
      }, { signal, passive: true });
      canvasEl.addEventListener('pointerup', () => { draggingCanvas = false; }, { signal, passive: true });
      canvasEl.addEventListener('pointercancel', () => { draggingCanvas = false; }, { signal, passive: true });
      canvasEl.addEventListener('wheel', () => {
        if (freeRef.current) hasManuallyFlownRef.current = true;
      }, { signal, passive: true });
    }

    const onKey = (e: KeyboardEvent) => {
      if (e.code === 'Space') return handleFilmSpace(e);
      if (e.code === 'KeyF' && !e.repeat && !e.metaKey && !e.ctrlKey && !e.altKey &&
          !(e.target instanceof HTMLElement && (e.target.closest('input, select, textarea') || e.target.isContentEditable))) {
        toggleCrow();
      }
      if (e.code === 'KeyH' && !e.metaKey && !e.ctrlKey && !(e.target instanceof HTMLInputElement || e.target instanceof HTMLSelectElement)) {
        setHudOpen((v) => !v);
      }
    };
    window.addEventListener('keydown', onKey, { signal });

    const fail = (message: string) => { if (!signal.aborted) setError(message); };
    async function start() {
      if (!('gpu' in navigator)) {
        fail('The Muster needs WebGPU. Try a recent desktop Chrome or Edge.');
        return;
      }
      const path = basePath + '/crossing/army.mjs';
      const motion = params.get('motion');
      const [engine, cadence] = await Promise.all([
        import(/* webpackIgnore: true */ /* turbopackIgnore: true */ path) as Promise<{ mount: Mount }>,
        sampleCadence(signal),
      ]);
      const settings: Settings & { muster: boolean; clock: () => number } = {
        scene: 'army', count: chosen, meshlets: meshletsParam, colours: paintParam, target: 0, battle: false, units: 'stone',
        size: sizeParam, motion: motion === 'adaptive' ? 'Adaptive' : motion === 'baked' ? 'Baked' : cadence,
        shadows: shadowsParam, view: 'close', hour: 0.22,
        inStep: false, hues: false,
        muster: true, clock,
      };
      const { mount } = engine;
      if (signal.aborted || !canvas.current) return;
      const handle = await mount(canvas.current, settings, (next) => { if (!signal.aborted) setStats(next); }, signal, fail);
      if (signal.aborted) handle?.dispose();
      else {
        const musterHandle = handle as MusterControls;
        controls.current = musterHandle;
        // Install independently so a rejected mesh never discards a valid track.
        if (params.get('heads') !== 'stock') {
          const local = process.env.NODE_ENV === 'development' && params.get('heads') !== 'published'
            && ['localhost', '127.0.0.1', '[::1]'].includes(location.hostname);
          const loadCast = async (actor: FaceActor, kind: 'glb' | 'json') => {
            const file = actor + '.' + kind;
            try {
              const version = CAST_VERSIONS[actor][kind];
              const url = `${ASSET_CDN_BASE}/crossing/models/muster/${actor}-${version}.${kind}`;
              const preview = local && await fetch('/api/muster-preview?file=' + file, { signal, cache: 'no-store' });
              const res = preview && preview.status !== 204 ? preview : await fetch(url, { signal });
              if (signal.aborted) return;
              if (!res.ok) throw new Error('Could not read ' + file);
              if (kind === 'glb') {
                const data = await res.blob();
                if (signal.aborted) return;
                const report = await musterHandle.setHead?.(actor, new File([data], file));
                if (!report) throw new Error('Head import unavailable.');
                if (!signal.aborted) setHeads(list => ({ ...list, [actor]: { report } }));
              } else {
                const track = await res.json();
                if (signal.aborted) return;
                if (track?.actor !== actor || musterHandle.setPerformance?.(track) !== actor) {
                  throw new Error('Face track does not match ' + FACE_NAMES[actor]);
                }
                setFaceTracks(list => ({ ...list, [actor]: FACE_NAMES[actor] }));
              }
            } catch (err) {
              if (signal.aborted) return;
              const message = err instanceof Error ? err.message : 'Could not load ' + file;
              if (kind === 'glb') setHeads(list => ({ ...list, [actor]: { message } }));
              else setFaceError(message);
            }
          };
          await Promise.all(FACE_ACTORS.flatMap(actor => [loadCast(actor, 'glb'), loadCast(actor, 'json')]));
          if (signal.aborted) return;
        }
        const restoreDensity = () => {
          const env = musterHandle.env?.(readTorchParams(location.search)) ?? musterHandle.getEnv?.();
          syncTorches(env);
          return env;
        };
        if (params.get('sky') === 'night') musterHandle.env?.({ mode: 'night', cycle: false });
        if (params.get('sky') === 'allweather') musterHandle.setSky?.('allweather');
        const initialEnv = restoreDensity();
        window.addEventListener('popstate', restoreDensity, { signal });
        if (params.get('clouds') === 'classic') musterHandle.setFineClouds?.(false);
        const restoreWater = () => {
          const wanted = readWaterParams(location.search);
          syncWater(musterHandle.setWater?.(wanted) ?? musterHandle.getWater?.(), wanted);
        };
        restoreWater();
        window.addEventListener('popstate', restoreWater, { signal });
        const restoreWeather = () => {
          const mode = readWeatherParam(location.search);
          if (mode !== DEFAULT_WEATHER || musterHandle.getWeather?.()?.mode !== DEFAULT_WEATHER) musterHandle.setWeather?.({ mode });
          setWeatherMode(mode);
        };
        restoreWeather();
        window.addEventListener('popstate', restoreWeather, { signal });
        if (initialEnv) {
          if (typeof initialEnv.hour === 'number') setSkyHour(initialEnv.hour);
          if (typeof initialEnv.clouds === 'number') setCloudsPct(Math.round(initialEnv.clouds * 100));
          if (initialEnv.cycle) { skyPresetRef.current = 'cycle'; setSkyPreset('cycle'); }
          else if (initialEnv.mode === 'lotr' || initialEnv.mode === 'night') {
            skyPresetRef.current = initialEnv.mode;
            setSkyPreset(initialEnv.mode);
          }
          if (initialEnv.march !== undefined) setMarchPreset(initialEnv.march);
        }
        const win = window as unknown as Record<string, unknown>;
        win.__musterSeek = (t: number) => seekFromLab(t);
        win.__musterEnv = (opts?: MusterEnvOpts) => {
          if (!opts) return controls.current?.getEnv?.();
          const cur = applyEnv(opts);
          if (cur && (opts.mode !== undefined || opts.hour !== undefined || opts.cycle !== undefined || opts.clouds !== undefined)) {
            if (typeof cur.hour === 'number') setSkyHour(cur.hour);
            if (typeof cur.clouds === 'number') setCloudsPct(Math.round(cur.clouds * 100));
            const nextPreset: SkyPreset = cur.cycle
              ? 'cycle'
              : (cur.mode === 'lotr' || cur.mode === 'dawn' || cur.mode === 'noon' || cur.mode === 'dusk' || cur.mode === 'night')
                ? cur.mode
                : 'custom';
            skyPresetRef.current = nextPreset;
            setSkyPreset(nextPreset);
          }
          if (cur?.march !== undefined) setMarchPreset(cur.march);
          if (cur?.ents !== undefined) setEntsPreset(cur.ents);
          return cur;
        };
        win.__musterClouds = (fine: boolean) => controls.current?.setFineClouds?.(fine) ?? null;
        win.__musterFormation = (v: number) => {
          const numeric = Number(v);
          const clamped = Math.max(0, Math.min(1, Number.isFinite(numeric) ? numeric : 0.42));
          setFormationScatter(clamped);
          controls.current?.setFormationScatter?.(clamped);
          return clamped;
        };
        win.__musterWorldPlace = (id: string, fraction?: number) => {
          const targetId = typeof id === 'string' && id.trim().length > 0 ? id.trim() : 'isengard';
          worldPlaceFromLab(targetId, fraction);
          return targetId;
        };
        win.__musterRenderDist = (km: number) => renderDistFromLab(Number(km));
        win.__musterWater = (opts?: Partial<WaterSettings>) => {
          if (!opts) return { ...waterRef.current };
          return commitWater({
            style: opts.style,
            clarityPct: typeof opts.clarity === 'number' ? opts.clarity * 100 : undefined,
            windPct: typeof opts.wind === 'number' ? opts.wind * 100 : undefined,
          });
        };

        win.__musterSky = (id: string) => controls.current?.setSky?.(id) ?? null;
        win.__musterWeather = (opts?: WeatherOpts) => opts ? commitWeather(opts) : controls.current?.getWeather?.() ?? null;

        const initialWorldState = musterHandle.getWorldState?.();
        if (initialWorldState) {
          setWorldState({ ...initialWorldState });
          if (typeof initialWorldState.renderDistM === 'number' && Number.isFinite(initialWorldState.renderDistM)) {
            const km = Math.max(RENDER_DIST_MIN_KM, Math.min(RENDER_DIST_MAX_KM, Math.round(initialWorldState.renderDistM / 1000)));
            setRenderDistKm(km);
          }
        }

        if (startWorld) {
          const targetPlace = rawPlace || 'isengard';
          const targetT = scrubAt.current ?? 81.5;
          scrubAt.current = targetT;
          setNowT(targetT);
          setPaused(true);
          freeRef.current = true;
          hasManuallyFlownRef.current = true;
          setFree(true);
          setActiveTab(targetPlace === 'deeping-road' ? 'cinema' : 'world');
          setActiveLoc(null);
          setActiveWorldPlace(targetPlace);
          setPhase('playing');
          musterHandle.film?.(false);
          musterHandle.nav?.('fly');
          const fraction = params.get('fraction')?.trim();
          goWorldPlace(targetPlace, fraction ? Number(fraction) : undefined);
          if (startMode === 'crow') {
            musterHandle.nav?.('crow');
            setNavMode('crow');
            setDrawerOpen(false);
            setActiveTab('cinema');
          }
          chantEngine.syncState();
        } else if (startMode) {
          const targetT = scrubAt.current ?? BALCONY_OTS.t;
          scrubAt.current = targetT;
          setNowT(targetT);
          setPaused(true);
          freeRef.current = true;
          setFree(true);
          setNavMode(startMode);
          setPhase('playing');
          const march = MARCH_CARDS.find(card => card.id === params.get('march'));
          if (startMode === 'crow') {
            const flight = CROW_FLIGHTS[0];
            setActiveLoc(null);
            setDrawerOpen(false);
            musterHandle.teleport?.(flight.pos, flight.look, 24, 'crow');
            chantEngine.syncState();
          } else if (march && startMode === 'fly') {
            startMarch(march.id);
          } else {
            setActiveLoc('balcony');
            const look: [number, number, number] = params.get('look') === 'ese'
              ? [91, 52.50, 62.44] : [...BALCONY_OTS.look];
            musterHandle.teleport?.(BALCONY_OTS.pos, look, BALCONY_OTS.speed, startMode);
            chantEngine.syncState();
          }
        } else if (scrubAt.current !== null) {
          setNowT(scrubAt.current);
          setPaused(true);
          setPhase('playing');
        } else {
          setPhase('ready');
        }
      }
    }
    void start().catch((e) => fail(e instanceof Error ? e.message : 'Unable to start the renderer.'));
    return () => {
      abort.abort();
      sound.pause();
      chantEngine.dispose();
      chantEngineRef.current = null;
      delete winGlobal.__onMusterChantWave;
      delete winGlobal.__musterSeek;
      delete winGlobal.__musterEnv;
      delete winGlobal.__musterFormation;
      delete winGlobal.__musterClouds;
      delete winGlobal.__musterWorldPlace;
      delete winGlobal.__musterRenderDist;
      delete winGlobal.__musterWater;
      delete winGlobal.__musterWeather;
      delete winGlobal.__musterSky;
      delete winGlobal.__onMusterWeather;
      controls.current?.dispose();
      controls.current = undefined;
    };
  }, [clock, applyEnv, commitWeather, goWorldPlace, syncTorches, syncWater]);

  // React only needs coarse HUD updates. The renderer and the HD clip read the
  // same soundtrack clock independently of that timer, including silent playback.
  useEffect(() => {
    const timer = setInterval(() => {
      if (skyPresetRef.current === 'cycle') {
        const cur = controls.current?.getEnv?.();
        if (cur) {
          setSkyHour(cur.hour);
          setTorchesLit(cur.torchesLit);
        }
      }
      if (phase !== 'playing') return;
      const t = clock();
      setNowT(t);
      if (silentFrom.current !== null && t >= FILM) setPhase('ended');
      worldPollTickRef.current = (worldPollTickRef.current + 1) % 4;
      if (worldPollTickRef.current === 0) {
        const ws = controls.current?.getWorldState?.();
        if (ws) {
          setWorldState({ ...ws });
          if (freeRef.current) syncTorches(controls.current?.getEnv?.());
          if (ws.activePlace) {
            setActiveWorldPlace(ws.activePlace);
          }
        }
      }
    }, 60);
    return () => clearInterval(timer);
  }, [phase, clock, syncTorches]);

  useEffect(() => {
    const video = compareVideoRef.current;
    if (!video || compareMode === 'off' || referenceError) return;
    let raf = 0;
    let pending = false;
    let disposed = false;
    const sync = () => {
      const playing = phase === 'playing' && scrubAt.current === null &&
        (silentFrom.current !== null || !!(audio.current && !audio.current.paused));
      const target = referenceTime(clock(), playing, referenceDuration);
      if (target === null || !playing) {
        if (!video.paused) video.pause();
        if (video.playbackRate !== 1) video.playbackRate = 1;
      }
      if (target !== null && video.readyState >= HTMLMediaElement.HAVE_METADATA && !video.seeking) {
        const drift = target - video.currentTime;
        if (!playing) {
          if (Math.abs(drift) > 0.001) video.currentTime = target;
        } else {
          // Correct small drift smoothly. Seek only on discontinuities or a full frame of drift.
          if (Math.abs(drift) >= FRAME) video.currentTime = target;
          const rate = Math.abs(drift) < FRAME / 4 || Math.abs(drift) >= FRAME ? 1 : 1 + drift;
          if (Math.abs(rate - video.playbackRate) > 0.005) video.playbackRate = rate;
          if (video.paused && !pending && !video.ended) {
            pending = true;
            void video.play().catch((error: DOMException) => {
              if (!disposed && error.name !== 'AbortError') setReferenceError(true);
            }).finally(() => { pending = false; });
          }
        }
      }
      raf = requestAnimationFrame(sync);
    };
    sync();
    return () => {
      disposed = true;
      cancelAnimationFrame(raf);
      video.pause();
    };
  }, [clock, compareMode, phase, referenceDuration, referenceError]);

  useEffect(() => {
    // Observe the WebGPU stage host & canvas so Three.js always updates camera.aspect & renderer.setSize
    // cleanly whenever Side-by-Side vs Fullscreen layout changes!
    if (typeof ResizeObserver === 'undefined') return;
    let rafId = 0;
    const scheduleResize = () => {
      if (rafId) cancelAnimationFrame(rafId);
      rafId = requestAnimationFrame(() => {
        rafId = 0;
        window.dispatchEvent(new Event('resize'));
      });
    };
    const ro = new ResizeObserver(scheduleResize);
    if (stageHostRef.current) ro.observe(stageHostRef.current);
    if (canvas.current) ro.observe(canvas.current);
    return () => {
      if (rafId) cancelAnimationFrame(rafId);
      ro.disconnect();
    };
  }, []);

  useEffect(() => {
    // Notify WebGPU canvas to resize cleanly whenever Side-by-Side vs Fullscreen toggles!
    window.dispatchEvent(new Event('resize'));
    let id2 = 0;
    const id1 = requestAnimationFrame(() => {
      window.dispatchEvent(new Event('resize'));
      id2 = requestAnimationFrame(() => window.dispatchEvent(new Event('resize')));
    });
    return () => {
      cancelAnimationFrame(id1);
      if (id2) cancelAnimationFrame(id2);
    };
  }, [compareMode]);

  function exitFreeToFilm() {
    freeRef.current = false;
    setFree(false);
    setRoad(null);
    setActiveLoc(null);
    setActiveWorldPlace(null);
    setMarchPreset(null);
    setEntsPreset(null);
    applyEnv({ march: null, ents: null });
    chantEngineRef.current?.fadeOutAll(0.5);
    controls.current?.free?.(false);
    controls.current?.film?.(true);
  }

  function chooseCompare(next: 'off' | 'side' | 'wipe') {
    if (compareMode === 'off') {
      setReferenceDuration(REFERENCE_DURATION);
      setReferenceError(false);
    }
    setCompareMode(next);
    if (next !== 'off') {
      setHudOpen(false);
      exitFreeToFilm();
      if (phase !== 'playing') setPhase('playing');
    } else {
      setHudOpen(true);
    }
    blurActive();
  }

  function blurActive() {
    if (document.activeElement instanceof HTMLElement) document.activeElement.blur();
  }

  async function play(fromTime = 0) {
    const sound = audio.current;
    scrubAt.current = null;
    setNowT(fromTime);
    setPaused(false);
    exitFreeToFilm();
    setPhase('playing');
    blurActive();
    if (!sound) return;
    sound.currentTime = fromTime;
    silentFrom.current = null;
    try {
      await sound.play();
    } catch (error) {
      if (scrubAt.current === null && !(error instanceof DOMException && error.name === 'AbortError')) {
        silentFrom.current = performance.now() - fromTime * 1000;
      }
    }
  }

  function togglePause() {
    const sound = audio.current;
    blurActive();
    if (paused || freeRef.current) {
      void play(scrubAt.current ?? nowT);
    } else {
      const t = clock();
      setNowT(t);
      sound?.pause();
      silentFrom.current = null;
      scrubAt.current = t;
      setPaused(true);
    }
  }

  function seekTo(t: number, resume = false) {
    if (!Number.isFinite(t)) return;
    const clamped = Math.max(0, Math.min(FILM, t));
    if (resume) {
      void play(clamped);
      return;
    }
    setNowT(clamped);
    exitFreeToFilm();
    setPhase('playing');
    blurActive();
    audio.current?.pause();
    compareVideoRef.current?.pause();
    silentFrom.current = null;
    scrubAt.current = clamped;
    setPaused(true);
  }

  function startCrow(flight = CROW_FLIGHTS[0]) {
    setActiveLoc(null);
    setActiveWorldPlace(null);
    setCompareMode('off');
    setDrawerOpen(false);
    teleportTo(flight.pos, flight.look, 24, 'crow', 47);
  }

  function enterFree(mode: NavigationMode) {
    if (mode === 'crow') {
      if (!freeRef.current) return startCrow();
      setCompareMode('off');
      setDrawerOpen(false);
    }
    chantEngineRef.current?.unlock();
    if (!freeRef.current && mode === 'fly' && !hasManuallyFlownRef.current) {
      setActiveLoc('balcony');
      teleportTo(BALCONY_OTS.pos, BALCONY_OTS.look, BALCONY_OTS.speed, 'fly', BALCONY_OTS.t, false);
      return;
    }
    freeRef.current = true;
    setFree(true);
    setNavMode(mode);
    if (phase === 'ready' || phase === 'ended') setPhase('playing');
    if (!paused) {
      const t = clock();
      audio.current?.pause();
      silentFrom.current = null;
      scrubAt.current = t;
      setPaused(true);
    }
    controls.current?.film?.(false);
    controls.current?.nav?.(mode);
    readCameraLens();
    chantEngineRef.current?.syncState();
    blurActive();
  }

  function enterFilm() {
    exitFreeToFilm();
    blurActive();
  }

  function toggleChants() {
    const next = !chantsEnabledRef.current;
    chantsEnabledRef.current = next;
    setChantsEnabled(next);
    if (next) {
      chantEngineRef.current?.unlock();
      chantEngineRef.current?.syncState();
    } else {
      chantEngineRef.current?.fadeOutAll(0.5);
    }
    blurActive();
  }

  const getMinimapCamera = useCallback(() => controls.current?.getCamera?.() ?? null, []);
  function applyLensMm(mm: number) {
    const clampedMm = Math.max(18, Math.min(135, Math.round(mm)));
    setLensMm(clampedMm);
    // 35mm full-frame cinema vertical sensor (24mm): vFov = 2 * atan(12 / f)
    const vFovDeg = (2 * Math.atan(12 / clampedMm) * 180) / Math.PI;
    controls.current?.setFov?.(vFovDeg);
  }
  const minimapNightFactor = skyPreset === 'night'
    ? 1
    : skyPreset === 'dusk'
      ? 0.45
      : skyPreset === 'lotr'
        ? 0
        : (skyHour < 5.5 || skyHour > 20.5 ? 0.9 : (skyHour < 6.8 || skyHour > 18.8 ? 0.4 : 0));

  function teleportTo(pos: number[], look: number[], speed: number, mode: NavigationMode = 'fly', atTime?: number, markManual = true) {
    chantEngineRef.current?.unlock();
    if (markManual) hasManuallyFlownRef.current = true;
    freeRef.current = true;
    setFree(true);
    setNavMode(mode);
    setRoad(null);
    setMarchPreset(null);
    setEntsPreset(null);
    applyEnv({ march: null, ents: null });
    if (phase === 'ready' || phase === 'ended') setPhase('playing');
    audio.current?.pause();
    silentFrom.current = null;
    if (atTime !== undefined) { scrubAt.current = atTime; setNowT(atTime); }
    else if (scrubAt.current === null) scrubAt.current = nowT;
    setPaused(true);
    controls.current?.teleport?.(pos, look, speed, mode);
    readCameraLens();
    chantEngineRef.current?.syncState();
    blurActive();
  }

  function enterMarch(preset: Exclude<MarchPreset, null>, initial = false) {
    if (!initial) chantEngineRef.current?.unlock();
    hasManuallyFlownRef.current = true;
    freeRef.current = true;
    setFree(true);
    setNavMode('fly');
    setActiveLoc(null);
    setActiveWorldPlace(null);
    setRoad(null);
    setMarchPreset(preset);
    setEntsPreset(null);
    if (phase === 'ready' || phase === 'ended') setPhase('playing');
    audio.current?.pause();
    silentFrom.current = null;
    if (scrubAt.current === null) scrubAt.current = 47.0;
    setPaused(true);

    if (preset === 'night') {
      skyPresetRef.current = 'night';
      setSkyPreset('night');
      setSkyHour(22.8);
      setCloudsPct(86);
      applyEnv({ march: 'night', mode: 'night', hour: 22.8, clouds: 0.86, cycle: false });
      controls.current?.teleport?.('MarchNight');
    } else if (preset === 'pikes') {
      skyPresetRef.current = 'lotr';
      setSkyPreset('lotr');
      setCloudsPct(76);
      applyEnv({ march: 'pikes', mode: 'lotr', clouds: 0.76, cycle: false });
      controls.current?.teleport?.('MarchPikes');
    } else {
      skyPresetRef.current = 'lotr';
      setSkyPreset('lotr');
      setCloudsPct(78);
      applyEnv({ march: 'valley', mode: 'lotr', clouds: 0.78, cycle: false });
      controls.current?.teleport?.('MarchValley');
    }
    readCameraLens();
    chantEngineRef.current?.syncState();
    if (!initial) blurActive();
  }

  function enterEnts(preset: Exclude<EntsPreset, null>) {
    chantEngineRef.current?.unlock();
    hasManuallyFlownRef.current = true;
    freeRef.current = true;
    setFree(true);
    setNavMode('fly');
    setActiveLoc(null);
    setActiveWorldPlace(null);
    setRoad(null);
    setMarchPreset(null);
    setEntsPreset(preset);
    if (phase === 'ready' || phase === 'ended') setPhase('playing');
    audio.current?.pause();
    silentFrom.current = null;
    if (scrubAt.current === null) scrubAt.current = preset === 'march' ? 81.5 : 47.0;
    setPaused(true);

    skyPresetRef.current = 'lotr';
    setSkyPreset('lotr');
    setCloudsPct(74);
    applyEnv({ march: null, ents: preset, mode: 'lotr', clouds: 0.74, cycle: false });
    if (preset === 'march') {
      controls.current?.teleport?.('EntsMarch');
    } else if (preset === 'siege') {
      controls.current?.teleport?.('EntsSiege');
    } else {
      controls.current?.teleport?.('DamBreach');
    }
    chantEngineRef.current?.syncState();
    blurActive();
  }

  function jumpToWorldPlace(placeId: string, opts?: { openWorldTab?: boolean; shouldBlur?: boolean; fraction?: number }) {
    const targetId = placeId.trim() || 'isengard';
    chantEngineRef.current?.unlock();
    hasManuallyFlownRef.current = true;
    freeRef.current = true;
    setFree(true);
    setActiveLoc(null);
    setActiveWorldPlace(targetId);
    setMarchPreset(null);
    setEntsPreset(null);
    applyEnv({ march: null, ents: null });
    if (targetId === 'deeping-road') setCompareMode('off');
    if (opts?.openWorldTab) {
      setActiveTab(targetId === 'deeping-road' ? 'cinema' : 'world');
      setHudOpen(true);
      setDrawerOpen(true);
    }
    if (phase === 'ready' || phase === 'ended') setPhase('playing');
    audio.current?.pause();
    silentFrom.current = null;
    if (scrubAt.current === null) {
      const targetT = 81.5;
      scrubAt.current = targetT;
      setNowT(targetT);
    }
    setPaused(true);
    controls.current?.film?.(false);
    controls.current?.nav?.('fly');
    goWorldPlace(targetId, opts?.fraction);
    const ws = controls.current?.getWorldState?.();
    if (ws) setWorldState({ ...ws });
    chantEngineRef.current?.syncState();
    if (opts?.shouldBlur !== false) blurActive();
  }

  function applyRenderDistance(km: number, shouldBlur = false): number {
    const numeric = Number(km);
    const clamped = Math.max(
      RENDER_DIST_MIN_KM,
      Math.min(RENDER_DIST_MAX_KM, Math.round(Number.isFinite(numeric) ? numeric : RENDER_DIST_DEFAULT_KM)),
    );
    setRenderDistKm(clamped);
    controls.current?.setRenderDistance?.(clamped);
    if (shouldBlur) blurActive();
    return clamped;
  }

  function applyWater(patch: WaterPatch, shouldBlur = false): WaterSettings {
    const next = commitWater(patch);
    if (shouldBlur) blurActive();
    return next;
  }

  function enterMiddleEarthFromHud() {
    setActiveTab('world');
    setHudOpen(true);
    setDrawerOpen(true);
    if (!freeRef.current) {
      jumpToWorldPlace('isengard', { openWorldTab: true, shouldBlur: true });
      return;
    }
    controls.current?.film?.(false);
    controls.current?.nav?.('fly');
    setNavMode('fly');
    blurActive();
  }

  function reloadWith(patch: Record<string, string>) {
    const url = new URL(location.href);
    url.searchParams.set('count', String(count));
    url.searchParams.set('meshlets', meshletsOn ? '1' : '0');
    url.searchParams.set('paint', clusterPaint ? '1' : '0');
    url.searchParams.set('shadows', shadowsMode);
    url.searchParams.set('size', renderSize);
    if (freeRef.current) {
      url.searchParams.set('mode', navMode);
    } else {
      url.searchParams.delete('mode');
    }
    if (url.searchParams.has('t') || scrubAt.current !== null || phase === 'playing') {
      const curT = scrubAt.current ?? nowT;
      if (curT > 0 || url.searchParams.has('t')) {
        url.searchParams.set('t', curT.toFixed(1));
      }
    }
    for (const [k, v] of Object.entries(patch)) {
      url.searchParams.set(k, v);
    }
    location.assign(url);
  }

  function choose(next: number) {
    if (controls.current?.setCount) {
      controls.current.setCount(next);
      syncTorches(controls.current.getEnv?.());
      setCount(next);
      const url = new URL(location.href);
      url.searchParams.set('count', String(next));
      history.replaceState(null, '', url);
      blurActive();
      return;
    }
    reloadWith({ count: String(next) });
  }

  function applyFormationScatter(val: number, shouldBlur = false) {
    const clamped = Math.max(0, Math.min(1, Number.isFinite(val) ? val : 0.42));
    setFormationScatter(clamped);
    controls.current?.setFormationScatter?.(clamped);
    if (shouldBlur) blurActive();
  }

  function chooseTier(mode: 'off' | 'meshlets' | 'clusters') {
    if (controls.current?.setTier?.(mode)) {
      setMeshletsOn(mode !== 'off');
      setClusterPaint(mode === 'clusters');
      const url = new URL(location.href);
      url.searchParams.set('meshlets', mode === 'off' ? '0' : '1');
      url.searchParams.set('paint', mode === 'clusters' ? '1' : '0');
      history.replaceState(null, '', url);
      blurActive();
      return;
    }
    reloadWith({
      meshlets: mode === 'off' ? '0' : '1',
      paint: mode === 'clusters' ? '1' : '0',
    });
  }

  function chooseShadows(next: 'full' | 'off') {
    if (controls.current?.setShadows) {
      controls.current.setShadows(next === 'full');
      setShadowsMode(next);
      const url = new URL(location.href);
      url.searchParams.set('shadows', next);
      history.replaceState(null, '', url);
      blurActive();
      return;
    }
    reloadWith({ shadows: next });
  }

  function chooseRenderSize(next: RenderSize) {
    setRenderSize(next);
    controls.current?.size(next);
    const url = new URL(location.href);
    url.searchParams.set('size', next);
    history.replaceState(null, '', url);
    blurActive();
  }

  function chooseSky(preset: Exclude<SkyPreset, 'custom'>) {
    const url = new URL(location.href);
    // The comparison sky is a lab link of its own and stays in the address while its hour changes.
    if (url.searchParams.get('sky') !== 'allweather') {
      if (preset === 'night') url.searchParams.set('sky', 'night');
      else url.searchParams.delete('sky');
      history.replaceState(history.state, '', url);
    }
    skyPresetRef.current = preset;
    setSkyPreset(preset);
    if (preset === 'lotr') {
      applyEnv({ mode: 'lotr', cycle: false });
    } else if (preset === 'cycle') {
      applyEnv({ mode: 'custom', cycle: true });
    } else {
      const entry = SKY_PRESETS.find((p) => p.id === preset);
      const hour = entry?.hour ?? 12.0;
      setSkyHour(hour);
      applyEnv({ mode: 'custom', hour, cycle: false });
    }
    blurActive();
  }

  function changeHour(hour: number) {
    const url = new URL(location.href);
    if (url.searchParams.get('sky') === 'night') {
      url.searchParams.delete('sky');
      history.replaceState(history.state, '', url);
    }
    skyPresetRef.current = 'custom';
    setSkyPreset('custom');
    setSkyHour(hour);
    applyEnv({ mode: 'custom', hour, cycle: false });
  }

  function changeClouds(val: number) {
    setCloudsPct(val);
    applyEnv({ clouds: val / 100 });
  }

  function onTabKeyDown(e: ReactKeyboardEvent<HTMLDivElement>) {
    const idx = COMMAND_TABS.findIndex((t) => t.id === activeTab);
    if (idx < 0) return;
    let nextIdx: number | null = null;
    if (e.key === 'ArrowRight') nextIdx = (idx + 1) % COMMAND_TABS.length;
    else if (e.key === 'ArrowLeft') nextIdx = (idx - 1 + COMMAND_TABS.length) % COMMAND_TABS.length;
    else if (e.key === 'Home') nextIdx = 0;
    else if (e.key === 'End') nextIdx = COMMAND_TABS.length - 1;
    if (nextIdx !== null) {
      e.preventDefault();
      setActiveTab(COMMAND_TABS[nextIdx].id);
      tabRefs.current[nextIdx]?.focus();
    }
  }

  const fpsVal = Number.isFinite(stats?.fps) ? Math.round(stats!.fps) : '--';
  const cpuVal = Number.isFinite(stats?.cpu) ? `${stats!.cpu!.toFixed(1)}` : '--';
  const tierMode: 'off' | 'meshlets' | 'clusters' = clusterPaint ? 'clusters' : meshletsOn ? 'meshlets' : 'off';
  const referenceStatus = referenceNotice(nowT, referenceDuration, referenceError);
  const previousCut = HD_CUTS.findLast(({ t }) =>
    t < nowT - FRAME / 2 && referenceTime(t, false, referenceDuration) !== null);
  const nextCut = HD_CUTS.find(({ t }) =>
    t > nowT + FRAME / 2 && referenceTime(t, false, referenceDuration) !== null);
  const timelinePct = (nowT / FILM) * 100;
  const crow = free && navMode === 'crow';
  const columnCount = free ? worldState?.columnCount ?? 0 : 0;
  const placed = entsPreset ? 0 : columnCount || (free && worldState?.isInIsengardHD === false ? 0 : count);
  const roadDistance = road ? `${road.km.toFixed(1)} of ${road.total.toFixed(1)} km` : undefined;
  const hourPct = (skyHour / 24) * 100;
  const torchPercent = Number(((torchCount ?? 0) * 100 / count).toFixed(4));
  const isInGame = phase === 'playing' && !error;
  const showTitleOverlay = phase === 'loading' || phase === 'ready' || phase === 'ended' || Boolean(error);
  const loadingInfo = stats?.loading;
  const loadingTotal = loadingInfo?.steps ?? 4;
  const loadingStep = loadingInfo?.step ?? 0;
  const loadingStage = loadingInfo?.stage ?? 'Initializing WebGPU engine';
  const hasLoadingProgress = Boolean(loadingInfo && loadingTotal > 0);
  const loadingPct = hasLoadingProgress
    ? Math.min(96, Math.max(12, Math.round((loadingStep / loadingTotal) * 95)))
    : 0;
  const onLogoError = () => {
    setLogoUrl((cur) => (cur === LOCAL_LOGO_URL ? cur : LOCAL_LOGO_URL));
  };

  return (
    <main className={styles.lab}>
      <div ref={stageHostRef} className={compareMode === 'side' ? styles.stagePaneSide : styles.stagePane}>
        <canvas
          ref={canvas}
          className={`${styles.stage} ${compareMode === 'side' ? styles.stageSide : ''}`}
          aria-label="Isengard Tower Muster"
        />
        {showLips && isInGame && (
          <canvas ref={lipOverlay} aria-hidden="true"
            className={`${styles.lipOverlay} ${compareMode === 'side' ? styles.stageSide : ''}`} />
        )}
      </div>

      {/* Live Movie Comparison Panes (Side-by-Side 50/50 or Wipe Split) */}
      {compareMode !== 'off' && (
        <>
          <div
            className={compareMode === 'side' ? styles.comparePane : styles.compareOverlay}
            style={{
              visibility: referenceStatus ? 'hidden' : 'visible',
              clipPath: compareMode === 'wipe' ? `inset(0 0 0 ${wipePct}%)` : undefined,
            }}
          >
            <video
              ref={compareVideoRef}
              onError={() => setReferenceError(true)}
              onLoadedMetadata={(event) => {
                const duration = event.currentTarget.duration;
                if (duration > 0 && Number.isFinite(duration)) setReferenceDuration(duration);
              }}
              src={mediaUrl(COMPARE_VIDEO_PATH)}
              crossOrigin="anonymous"
              className={`${styles.compareVideo} ${compareMode === 'side' ? styles.compareVideoSide : styles.compareVideoWipe}`}
              muted
              playsInline
              preload="auto"
            />
            {showLips && isInGame && (
              <canvas ref={referenceOverlay} aria-hidden="true" className={`${styles.lipOverlay} ${styles.stageSide}`} />
            )}
          </div>
          <div className={styles.compareBadgeLeft}>Three.js WebGPU · Live</div>
          <div className={styles.compareBadgeRight}>{referenceStatus ?? 'The Two Towers · HD'}</div>
          {compareMode === 'wipe' && !referenceStatus && (
            <div
              className={styles.wipeHandle}
              style={{ left: `${wipePct}%` }}
              onPointerDown={(e) => {
                draggingWipeRef.current = true;
                (e.currentTarget as HTMLElement).setPointerCapture(e.pointerId);
              }}
              onPointerMove={(e) => {
                if (!draggingWipeRef.current) return;
                const pct = Math.max(4, Math.min(96, (e.clientX / Math.max(1, window.innerWidth)) * 100));
                setWipePct(pct);
              }}
              onPointerUp={() => { draggingWipeRef.current = false; }}
              onPointerCancel={() => { draggingWipeRef.current = false; }}
              title="Drag to compare the render and HD reference"
            >
              <div className={styles.wipeLine} />
              <div className={styles.wipeKnob}>↔</div>
            </div>
          )}
        </>
      )}

      {/* Full-Bleed AAA Isengard Loading, Title & Error Overlay */}
      {showTitleOverlay && (
        <div className={styles.titleScreen}>
          <div
            className={styles.titleBackdrop}
            style={{ backgroundImage: `url('${loadingBgUrl}')` }}
            aria-hidden="true"
          />
          <div className={styles.titleVignette} aria-hidden="true" />
          <div className={styles.titleEmberGlow} aria-hidden="true" />

          <div className={styles.titleContent}>
            <img
              src={logoUrl}
              onError={onLogoError}
              alt="Isengard: The Muster of Saruman"
              className={styles.titleLogo}
              draggable={false}
            />

            {error ? (
              <div className={styles.errorPlate} role="alert">
                {error}
              </div>
            ) : phase === 'loading' ? (
              <div className={styles.loadingBlock} role="status" aria-live="polite">
                <div
                  className={styles.forgeTrack}
                  role="progressbar"
                  aria-valuemin={0}
                  aria-valuemax={loadingTotal}
                  aria-valuenow={loadingStep}
                  aria-label={loadingStage}
                >
                  {hasLoadingProgress ? (
                    <div className={styles.forgeFill} style={{ width: `${loadingPct}%` }} />
                  ) : (
                    <div className={styles.forgeBar} />
                  )}
                </div>
                <p className={styles.loadingText}>
                  {loadingStage}
                </p>
                <p className={styles.loadingSub}>
                  Mustering {number.format(count)} Uruk-hai · WebGPU
                  {hasLoadingProgress ? ` · Step ${loadingStep}/${loadingTotal}` : ''}
                </p>
              </div>
            ) : (
              <>
                <div className={styles.titleActions}>
                  <button type="button" className={styles.ctaPrimary} onClick={() => play(0)}>
                    <PlayGlyph paused />
                    {phase === 'ended' ? 'Watch Again' : 'Play Film'}
                  </button>
                  <button
                    type="button"
                    className={styles.ctaSecondary}
                    onClick={() => {
                      setActiveLoc('balcony');
                      setActiveWorldPlace(null);
                      teleportTo(BALCONY_OTS.pos, BALCONY_OTS.look, BALCONY_OTS.speed, 'fly', BALCONY_OTS.t, false);
                    }}
                  >
                    Explore Isengard
                  </button>
                  <button type="button" className={styles.ctaSecondary} onClick={() => startCrow()}>
                    Fly as a Crow
                  </button>
                  <button
                    type="button"
                    className={styles.ctaSecondary}
                    onClick={() => jumpToWorldPlace('isengard', { openWorldTab: true })}
                  >
                    Explore Middle-earth
                  </button>
                </div>

                <div className={styles.titlePresets} role="group" aria-label="Army scale preset">
                  {counts.map((n) => (
                    <button
                      type="button"
                      key={n}
                      className={`${styles.presetPill} ${count === n ? styles.presetPillOn : ''}`}
                      onClick={() => choose(n)}
                    >
                      {n === 1000000 ? '1.0M Uruk-hai' : fmtCountBtn(n)}
                    </button>
                  ))}
                </div>

                <p className={styles.titleSubtitle}>
                  Compare the film in Cinema · Press H to toggle the HUD
                </p>
              </>
            )}
          </div>

          {!error && phase === 'loading' && (
            <div className={styles.titleFooterTip}>
              In Explore, drag to look around and use WASD to move
            </div>
          )}
        </div>
      )}

      {/* Unobstructed Top-Center Floating Compare Bar */}
      {isInGame && compareMode !== 'off' && (
        <div className={`${styles.compareBar} ${styles.obsidianPanel}`} role="toolbar" aria-label="Comparison controls">
          <button type="button" className={styles.playPauseBtn} data-film-play="" aria-keyshortcuts={free ? undefined : 'Space'} onClick={togglePause}>
            <PlayGlyph paused={paused} />
            {paused ? 'Play' : 'Pause'}
          </button>
          <input
            type="range"
            min={0}
            max={FILM}
            step={0.001}
            value={nowT}
            onChange={(e) => seekTo(Number(e.target.value), false)}
            className={`${styles.slider} ${styles.compareSlider}`}
            style={sliderFillStyle(timelinePct)}
            aria-label="Timeline scrubber"
          />
          <button type="button" className={styles.btn} aria-label="Previous HD cut"
            disabled={!previousCut || referenceError} onClick={() => previousCut && seekTo(previousCut.t, !paused)}>
            ‹ Cut
          </button>
          <button className={styles.btn} type="button" title="Previous frame" aria-label="Previous frame" onClick={() => seekTo(stepFrame(clock(), -1))}>‹</button>
          <span className={styles.timeReadout}>
            <span className={styles.timeCurrent}>{nowT.toFixed(3)}s</span>
          </span>
          <button className={styles.btn} type="button" title="Next frame" aria-label="Next frame" onClick={() => seekTo(stepFrame(clock(), 1))}>›</button>
          <button type="button" className={styles.btn} aria-label="Next HD cut"
            disabled={!nextCut || referenceError} onClick={() => nextCut && seekTo(nextCut.t, !paused)}>
            Cut ›
          </button>
          <select
            className={`${styles.select} ${styles.compareShotSelect}`}
            value=""
            onChange={(e) => { if (e.target.value !== '') seekTo(Number(e.target.value), !paused); }}
            aria-label="Jump to shot"
          >
            <option value="">Jump to shot…</option>
            <option value={REFERENCE_START}>HD start ({REFERENCE_START.toFixed(3)}s)</option>
            {SHOT_MARKERS.map((m) => (
              <option key={m.label} value={m.t}>{m.label} ({m.t.toFixed(2)}s)</option>
            ))}
          </select>
          <span className={styles.compareSep} aria-hidden="true" />
          <div className={styles.compareGroup}>
            <button
              type="button"
              className={`${styles.btn} ${styles.btnCompact} ${compareMode === 'side' ? styles.btnOn : ''}`}
              onClick={() => chooseCompare('side')}
            >
              Side-by-Side
            </button>
            <button
              type="button"
              className={`${styles.btn} ${styles.btnCompact} ${compareMode === 'wipe' ? styles.btnOn : ''}`}
              onClick={() => chooseCompare('wipe')}
            >
              Wipe Split
            </button>
            <button
              type="button"
              className={`${styles.btn} ${styles.btnCompact}`}
              onClick={() => chooseCompare('off')}
            >
              Off
            </button>
          </div>
          <span className={styles.compareSep} aria-hidden="true" />
          <button
            type="button"
            className={`${styles.btn} ${styles.btnCompact} ${hudOpen ? styles.btnOn : ''}`}
            onClick={() => setHudOpen((v) => !v)}
          >
            HUD (H)
          </button>
        </div>
      )}

      {/* Minimized Top-Left HUD Pill (only when HUD hidden & not in compare mode) */}
      {isInGame && !hudOpen && compareMode === 'off' && (
        <button
          type="button"
          className={`${styles.hudRestorePill} ${styles.obsidianPanel}`}
          onClick={() => setHudOpen(true)}
        >
          <span className={styles.restoreBrand}>
            {worldState && !worldState.isInIsengardHD ? formatNearestPlace(worldState.nearestPlace) : 'Isengard'}
          </span>
          <span className={styles.restoreSep} aria-hidden="true">·</span>
          <span className={styles.restoreFps}>{fpsVal} FPS</span>
          <span className={styles.restoreSep} aria-hidden="true">·</span>
          <span className={styles.restoreHint}>Show HUD (H)</span>
        </button>
      )}

      {/* Top-Left Compact Telemetry Bar + Tabbed Obsidian Command Drawer */}
      {isInGame && hudOpen && (
        <aside
          className={`${styles.hudStack} ${compareMode !== 'off' ? styles.hudStackBelowCompare : ''}`}
          aria-label="Isengard Command HUD"
        >
          <div className={`${styles.telemetryBar} ${styles.obsidianPanel}`}>
            <div className={styles.brandBadge}>
              <img src={logoUrl} onError={onLogoError} alt="Isengard" className={styles.miniLogo} draggable={false} />
            </div>

            <div className={styles.telemetryStats}>
              <div className={styles.statItem}>
                <span className={`${styles.statVal} ${styles.statValFps}`}>{fpsVal}</span>
                <span className={styles.statLbl}>FPS</span>
              </div>
              <div className={styles.statItem}>
                <span className={styles.statVal}>{entsPreset ? '61' : placed ? fmtCount(placed) : '0'}</span>
                <span className={styles.statLbl}>{entsPreset ? 'Ents' : 'Uruk-hai'}</span>
              </div>
              <div className={styles.statItem}>
                <span className={`${styles.statVal} ${styles.statValSteel}`}>{cpuVal}</span>
                <span className={styles.statLbl}>CPU ms</span>
              </div>
            </div>

            <div className={styles.telemetryActions}>
              <button
                type="button"
                className={`${styles.btn} ${styles.btnCompact}`}
                onClick={() => setDrawerOpen((v) => !v)}
                aria-expanded={drawerOpen}
                title={drawerOpen ? 'Collapse command drawer' : 'Expand command drawer'}
              >
                {drawerOpen ? 'Command ▴' : 'Command ▾'}
              </button>
              <button
                type="button"
                className={`${styles.btn} ${styles.btnCompact}`}
                onClick={() => setHudOpen(false)}
              >
                Hide (H)
              </button>
            </div>
          </div>

          {drawerOpen && (
            <div className={`${styles.drawer} ${free && compareMode === 'off' ? styles.drawerWithMinimap : ''} ${styles.obsidianPanel}`}>
              <div
                className={styles.tablist}
                role="tablist"
                aria-label="Command categories"
                onKeyDown={onTabKeyDown}
              >
                {COMMAND_TABS.map((tab, idx) => (
                  <button
                    key={tab.id}
                    ref={(el) => { tabRefs.current[idx] = el; }}
                    type="button"
                    role="tab"
                    id={`tab-${tab.id}`}
                    aria-selected={activeTab === tab.id}
                    tabIndex={activeTab === tab.id ? 0 : -1}
                    className={styles.tabBtn}
                    onClick={() => setActiveTab(tab.id)}
                  >
                    {tab.label}
                  </button>
                ))}
              </div>

              {/* TAB 1: CINEMA */}
              <div
                role="tabpanel"
                id="panel-cinema"
                aria-labelledby="tab-cinema"
                hidden={activeTab !== 'cinema'}
                className={styles.tabPanel}
              >
                <div className={styles.tabBody}>
                  <section className={styles.section}>
                    <div className={styles.sectionHead}>
                      <span className={styles.sectionTitle}>Camera Mode</span>
                      <span className={styles.sectionMeta}>{crow ? 'Crow Flight' : free ? (navMode === 'walk' ? 'Ground 1.8m' : 'Free Flight') : '85s Film'}</span>
                    </div>
                    <div className={styles.modeRow}>
                      <div className={styles.segmented}>
                        <button type="button" className={`${styles.btn} ${!free ? styles.btnOn : ''}`} onClick={enterFilm}>
                          Film Script
                        </button>
                        <button type="button" className={`${styles.btn} ${free && navMode === 'fly' ? styles.btnOn : ''}`} onClick={() => enterFree('fly')}>
                          Free Fly
                        </button>
                        <button
                          type="button"
                          className={`${styles.btn} ${free && navMode === 'walk' ? styles.btnOn : ''}`}
                          onClick={() => enterFree('walk')}
                          title="Walk at 1.8m ground eye height"
                        >
                          Walk
                        </button>
                        <button
                          type="button"
                          className={`${styles.btn} ${crow ? styles.btnOn : ''}`}
                          onClick={() => enterFree('crow')}
                          title="Fly as a crow from here"
                        >
                          Crow
                        </button>
                        <button
                          type="button"
                          className={`${styles.btn} ${activeTab === 'world' && free ? styles.btnOn : ''}`}
                          style={{ gridColumn: '1 / -1' }}
                          onClick={enterMiddleEarthFromHud}
                          title="Open Middle-earth destinations & continental free-flight in the unified HD world"
                        >
                          ◆ Middle-earth
                        </button>
                      </div>
                      <button
                        type="button"
                        className={`${styles.btn} ${styles.btnChant} ${chantsEnabled ? (free && chantWaveActive ? styles.btnChantWave : styles.btnChantArmed) : ''}`}
                        onClick={toggleChants}
                        title={chantsEnabled ? 'Free-fly chants and weather sound on (click to mute)' : 'Free-fly chants and weather sound muted (click to enable)'}
                      >
                        <span
                          className={`${styles.chantDot} ${chantsEnabled ? (free && chantWaveActive ? styles.chantDotLive : styles.chantDotOn) : ''}`}
                          aria-hidden="true"
                        />
                        {chantsEnabled ? 'Chants: On' : 'Chants: Off'}
                      </button>
                    </div>
                  </section>

                  {crow && (
                    <section className={styles.section}>
                      <div className={styles.sectionHead}>
                        <span className={styles.sectionTitle}>Take flight</span>
                      </div>
                      <div className={styles.segmented}>
                        {CROW_FLIGHTS.map((flight) => (
                          <button key={flight.label} type="button" className={styles.btn} onClick={() => startCrow(flight)}>
                            {flight.label}
                          </button>
                        ))}
                      </div>
                      <p className={styles.sectionCaption}>Hold E to land on open ground. Press Space to take off. Drag to look around and release to face forward.</p>
                    </section>
                  )}
                  {free && !crow && (
                    <section className={styles.section}>
                      <div className={styles.sectionHead}>
                        <span className={styles.sectionTitle}>Cinema Lens</span>
                        <span className={styles.sectionMeta}>{lensMm}mm · {Math.round((2 * Math.atan(12 / lensMm) * 180) / Math.PI)}° FOV</span>
                      </div>
                      <div className={styles.grid5}>
                        {[24, 35, 50, 85, 135].map((mm) => (
                          <button
                            key={mm}
                            type="button"
                            className={`${styles.btn} ${lensMm === mm ? styles.btnOn : ''}`}
                            onClick={() => applyLensMm(mm)}
                          >
                            {mm}mm
                          </button>
                        ))}
                      </div>
                      <div className={styles.sliderRow}>
                        <input
                          type="range"
                          min={18}
                          max={135}
                          step={1}
                          value={lensMm}
                          onChange={(e) => applyLensMm(Number(e.target.value))}
                          className={styles.slider}
                          style={sliderFillStyle(((lensMm - 18) / (135 - 18)) * 100)}
                          aria-label="35mm cinema focal length"
                        />
                        <span className={styles.mono}>{lensMm}mm</span>
                      </div>
                    </section>
                  )}

                  <RuneDivider />

                  <section className={styles.section}>
                    <div className={styles.sectionHead}>
                      <span className={styles.sectionTitle}>Compare to Film</span>
                      <span className={styles.sectionMeta}>HD reference</span>
                    </div>
                    <div className={styles.grid3}>
                      <button type="button" className={`${styles.btn} ${compareMode === 'off' ? styles.btnOn : ''}`} onClick={() => chooseCompare('off')}>
                        Off
                      </button>
                      <button type="button" className={`${styles.btn} ${compareMode === 'side' ? styles.btnOn : ''}`} onClick={() => chooseCompare('side')}>
                        Side-by-Side
                      </button>
                      <button type="button" className={`${styles.btn} ${compareMode === 'wipe' ? styles.btnOn : ''}`} onClick={() => chooseCompare('wipe')}>
                        Wipe Split
                      </button>
                    </div>
                  </section>

                  <section className={styles.section}>
                    <div className={styles.sectionHead}>
                      <span className={styles.sectionTitle}>Facial animation</span>
                    </div>
                    <div className={styles.grid2}>
                      <button type="button" aria-pressed={hideBeard}
                        className={`${styles.btn} ${hideBeard ? styles.btnOn : ''}`}
                        onClick={() => setHideBeard(value => !value)}>Hide beard</button>
                      <button type="button" aria-pressed={showLips}
                        className={`${styles.btn} ${showLips ? styles.btnOn : ''}`}
                        onClick={() => setShowLips(value => !value)}>Face markers</button>
                    </div>
                    {showLips && <p className={styles.faceNote}>Blue marks the upper lip, gold the lower lip, green the eyelids and pink the brows. Model markers show through hair.</p>}
                    {FACE_ACTORS.map(actor => {
                      const name = FACE_NAMES[actor];
                      const head = heads[actor];
                      const report = head?.report;
                      return (
                        <div key={actor} role="group" aria-label={`${name} head`}>
                          <input hidden type="file" accept=".glb,model/gltf-binary"
                            ref={input => { headFiles.current[actor] = input; }}
                            onChange={event => {
                              const file = event.target.files?.[0];
                              event.target.value = '';
                              if (file) void changeHead(actor, file);
                            }} />
                          <div className={styles.grid3} aria-busy={head?.busy}>
                            <span className={styles.faceNote}>{name}</span>
                            <button type="button" className={styles.btn} disabled={head?.busy}
                              style={head?.busy ? disabledFaceButton : undefined}
                              aria-label={`Load head GLB for ${name}`}
                              onClick={() => headFiles.current[actor]?.click()}>Load head GLB</button>
                            <button type="button" className={styles.btn} disabled={!report || head?.busy}
                              style={!report || head?.busy ? disabledFaceButton : undefined}
                              aria-label={`Restore original head for ${name}`}
                              onClick={() => void changeHead(actor, null)}>Restore</button>
                          </div>
                          <div role="status" aria-label={`${name} head status`} style={{ overflowWrap: 'anywhere' }}>
                            {head?.message && <p className={styles.faceNote}>{head.message}</p>}
                            {report && <p className={styles.faceNote}>
                              Loaded · {report.vertices.toLocaleString()} vertices · {report.arkit.length} ARKit shapes
                            </p>}
                          </div>
                        </div>
                      );
                    })}
                    <input hidden ref={faceFile} type="file" accept=".json,application/json,.csv,text/csv,.uhv,.uhv1"
                      onChange={event => {
                        const file = event.target.files?.[0];
                        event.target.value = '';
                        if (file) chooseFaceTrack(file);
                      }} />
                    {placementFile ? (
                      <form className={styles.section} aria-label={placingVoice ? 'Place Humanoit speech' : 'Place CSV face track'} onSubmit={event => {
                        event.preventDefault();
                        const fields = new FormData(event.currentTarget);
                        const actor = FACE_ACTORS.find(value => value === fields.get('actor'));
                        if (actor && paused && !readingTrack) {
                          void importFaceTrack(placementFile, { actor, fps: Number(fields.get('fps')) });
                        }
                      }}>
                        <div className={styles.grid2}>
                          <select className={styles.select} name="actor" aria-label={placingVoice ? 'Speech actor' : 'CSV actor'} required
                            defaultValue="" disabled={readingTrack}>
                            <option value="" disabled>Choose actor…</option>
                            {FACE_ACTORS.map(actor => <option key={actor} value={actor}>{FACE_NAMES[actor]}</option>)}
                          </select>
                          {placingVoice ? (
                            <span className={styles.faceNote}>Humanoit speech · 50 fps</span>
                          ) : (
                            <label className={styles.sectionHead}>
                              <span className={styles.faceNote}>Capture fps</span>
                              <input className={styles.select} type="number" name="fps" min={1} step="any"
                                required placeholder="e.g. 60" disabled={readingTrack} style={{ width: 72 }} />
                            </label>
                          )}
                        </div>
                        <div className={styles.grid2}>
                          <button type="submit" className={styles.btn} disabled={!paused || readingTrack}
                            style={!paused || readingTrack ? disabledFaceButton : undefined}>
                            {paused ? `Place ${placingVoice ? 'speech' : 'CSV'} at ${nowT.toFixed(3)}s` : 'Pause to place track'}
                          </button>
                          <button type="button" className={styles.btn} disabled={readingTrack}
                            onClick={() => { setPlacementFile(null); setFaceError(''); }}>Cancel</button>
                        </div>
                      </form>
                    ) : (
                      <div className={styles.grid2}>
                        <button type="button" className={styles.btn} disabled={readingTrack}
                          onClick={() => faceFile.current?.click()}>Load face track</button>
                        <button type="button" className={styles.btn} disabled={!loadedTracks.length || readingTrack}
                          style={!loadedTracks.length || readingTrack ? disabledFaceButton : undefined}
                          onClick={() => {
                            controls.current?.setPerformance?.(null);
                            setFaceTracks({});
                            setFaceError('');
                          }}>Clear tracks</button>
                      </div>
                    )}
                    <p className={styles.faceNote} role="status" style={{ overflowWrap: 'anywhere' }}>
                      {faceError || (readingTrack ? 'Reading face track…'
                        : placementFile ? `${placementFile.name} · Drag the timeline to set the start.`
                        : loadedTracks.length ? 'Loaded tracks for ' + loadedTracks.join(' and ')
                        : 'Load a JSON, CSV or Humanoit UHV track. Files stay on this device.')}
                    </p>
                  </section>

                  <RuneDivider />

                  <section className={styles.section}>
                    <div className={styles.sectionHead}>
                      <span className={styles.sectionTitle}>Isengard Locations</span>
                      <span className={styles.sectionMeta}>Instant Warp</span>
                    </div>
                    <div className={styles.grid5}>
                      {LOCATIONS.map((loc) => (
                        <button
                          key={loc.id}
                          type="button"
                          className={`${styles.btn} ${styles.locBtn} ${free && !marchPreset && !entsPreset && activeLoc === loc.id ? styles.btnOn : ''}`}
                          onClick={() => {
                            setActiveLoc(loc.id);
                            setActiveWorldPlace(null);
                            teleportTo(loc.pos, loc.look, loc.speed, 'fly', loc.t, loc.markManual ?? true);
                          }}
                        >
                          {loc.label}
                        </button>
                      ))}
                    </div>
                  </section>

                  <RuneDivider />

                  <section className={styles.section}>
                    <div className={styles.sectionHead}>
                      <span className={styles.sectionTitle}>March to Helm’s Deep</span>
                      <span className={styles.sectionMeta}>Live Column</span>
                    </div>
                    <div className={styles.marchStack}>
                      <button
                        type="button"
                        className={`${styles.marchCard} ${road ? styles.marchCardOn : ''}`}
                        aria-pressed={road !== null}
                        onClick={() => jumpToWorldPlace('deeping-road')}
                      >
                        <span className={styles.marchName}>Trace the route to Helm’s Deep</span>
                        <svg width="14" height="14" viewBox="0 0 14 14" fill="none" stroke="currentColor" strokeWidth="1.6" aria-hidden="true">
                          <path d="M5 3L9.5 7L5 11" strokeLinecap="round" strokeLinejoin="round" />
                        </svg>
                      </button>
                      {MARCH_CARDS.map((card) => (
                        <button
                          key={card.id}
                          type="button"
                          title={card.title}
                          className={`${styles.marchCard} ${marchPreset === card.id ? styles.marchCardOn : ''}`}
                          onClick={() => enterMarch(card.id)}
                        >
                          <span className={styles.marchName}>{card.label}</span>
                          <svg width="14" height="14" viewBox="0 0 14 14" fill="none" stroke="currentColor" strokeWidth="1.6" aria-hidden="true">
                            <path d="M5 3L9.5 7L5 11" strokeLinecap="round" strokeLinejoin="round" />
                          </svg>
                        </button>
                      ))}
                    </div>
                  </section>

                  <RuneDivider />

                  <section className={styles.section}>
                    <div className={styles.sectionHead}>
                      <span className={styles.sectionTitle}>Last March of the Ents</span>
                      <span className={styles.sectionMeta}>61 Ents + Flood</span>
                    </div>
                    <div className={styles.marchStack}>
                      {ENTS_CARDS.map((card) => (
                        <button
                          key={card.id}
                          type="button"
                          title={card.title}
                          className={`${styles.marchCard} ${entsPreset === card.id ? styles.marchCardOn : ''}`}
                          onClick={() => enterEnts(card.id)}
                        >
                          <span className={styles.marchName}>{card.label}</span>
                          <svg width="14" height="14" viewBox="0 0 14 14" fill="none" stroke="currentColor" strokeWidth="1.6" aria-hidden="true">
                            <path d="M5 3L9.5 7L5 11" strokeLinecap="round" strokeLinejoin="round" />
                          </svg>
                        </button>
                      ))}
                    </div>
                    {entsPreset && (
                      <p className={styles.sectionCaption}>Drag or use WASD to take the camera. Select the scene again to replay.</p>
                    )}
                  </section>
                </div>
              </div>

              {/* TAB 2: WORLD */}
              <div
                role="tabpanel"
                id="panel-world"
                aria-labelledby="tab-world"
                hidden={activeTab !== 'world'}
                className={styles.tabPanel}
              >
                <div className={styles.tabBody}>
                  <section className={styles.section}>
                    <div className={styles.sectionHead}>
                      <span className={styles.sectionTitle}>Middle-earth Realms</span>
                      <a className={styles.sectionMeta}
                        href={basePath + '/atlas/?map=illustrated&place=' + encodeURIComponent(activeWorldPlace === 'minas-tirith-mordor'
                          ? 'minas-tirith' : activeWorldPlace || 'overview')}>
                        Explore the atlas ↗
                      </a>
                    </div>

                    {worldState && (!worldState.isInIsengardHD || worldState.distFromIsengardM > 2200) && (
                      <div
                        className={styles.statsGrid}
                        style={{ gridTemplateColumns: '1.35fr 0.85fr 0.8fr', padding: '7px 9px' }}
                        role="status"
                        aria-live="polite"
                      >
                        <div className={styles.statsCell}>
                          <span className={styles.statsKey}>Nearest Realm</span>
                          <span className={styles.statsVal} style={{ color: '#f0cf85', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                            {formatNearestPlace(worldState.nearestPlace)}
                          </span>
                        </div>
                        <div className={styles.statsCell}>
                          <span className={styles.statsKey}>Isengard</span>
                          <span className={styles.statsVal}>
                            {(Math.max(0, worldState.distFromIsengardM) / 1000).toFixed(1)} km
                          </span>
                        </div>
                        <div className={styles.statsCell}>
                          <span className={styles.statsKey}>Altitude</span>
                          <span className={styles.statsVal}>
                            {Math.round(worldState.altitudeM)} m
                          </span>
                        </div>
                      </div>
                    )}

                    <button
                      type="button"
                      title="Look east across the Anduin from Minas Tirith"
                      className={`${styles.marchCard} ${activeWorldPlace === 'minas-tirith-mordor' ? styles.marchCardOn : ''}`}
                      style={activeWorldPlace !== 'minas-tirith-mordor' ? { borderColor: 'rgba(240, 207, 133, 0.56)' } : undefined}
                      onClick={() => jumpToWorldPlace('minas-tirith-mordor')}
                    >
                      <span style={{ display: 'flex', flexDirection: 'column', gap: '1px', minWidth: 0 }}>
                        <span className={styles.marchName}>Minas Tirith → Mordor</span>
                        <span className={styles.marchSub}>Hold your gaze to see the Eye</span>
                      </span>
                      <svg width="14" height="14" viewBox="0 0 14 14" fill="none" stroke="currentColor" strokeWidth="1.6" aria-hidden="true">
                        <path d="M5 3L9.5 7L5 11" strokeLinecap="round" strokeLinejoin="round" />
                      </svg>
                    </button>

                    <select
                      aria-label="Beacons of Gondor"
                      className={styles.select}
                      value={activeWorldPlace?.startsWith('beacon') ? activeWorldPlace : ''}
                      onChange={e => jumpToWorldPlace(e.target.value)}
                    >
                      <option value="" disabled>Beacons of Gondor</option>
                      {worldState?.places?.filter(site => site.id.startsWith('beacon')).map(site =>
                        <option key={site.id} value={site.id}>{site.name}</option>
                      )}
                    </select>
                    <div className={styles.grid3} role="group" aria-label="Middle-earth destinations">
                      {WORLD_REALM_GRID.map((realm) => {
                        const isActive = activeWorldPlace === realm.id;
                        const activeCls = isActive ? (realm.ember ? styles.btnEmberOn : styles.btnOn) : '';
                        return (
                          <button
                            key={realm.id}
                            type="button"
                            title={realm.title}
                            className={`${styles.btn} ${styles.locBtn} ${activeCls}`}
                            style={realm.span === 2 ? { gridColumn: 'span 2' } : undefined}
                            onClick={() => jumpToWorldPlace(realm.id)}
                          >
                            {realm.label}
                          </button>
                        );
                      })}
                    </div>
                  </section>

                  <RuneDivider />

                  <section className={styles.section}>
                    <div className={styles.sectionHead}>
                      <span className={styles.sectionTitle}>Render Distance (Chunks)</span>
                      <span className={styles.mono}>
                        {renderDistKm} km{worldState?.streaming ? ' · …' : ''}
                      </span>
                    </div>
                    <div className={styles.grid4} role="group" aria-label="Render distance presets">
                      {RENDER_DIST_PRESETS.map((km) => (
                        <button
                          key={km}
                          type="button"
                          className={`${styles.btn} ${renderDistKm === km ? styles.btnOn : ''}`}
                          onClick={() => applyRenderDistance(km, true)}
                        >
                          {km} km
                        </button>
                      ))}
                    </div>
                    <div className={styles.sliderRow}>
                      <input
                        type="range"
                        min={RENDER_DIST_MIN_KM}
                        max={RENDER_DIST_MAX_KM}
                        step={5}
                        value={renderDistKm}
                        onChange={(e) => applyRenderDistance(Number(e.target.value))}
                        className={styles.slider}
                        style={sliderFillStyle(((renderDistKm - RENDER_DIST_MIN_KM) / (RENDER_DIST_MAX_KM - RENDER_DIST_MIN_KM)) * 100)}
                        aria-label="Chunk streaming render distance in kilometres"
                      />
                    </div>
                  </section>

                  <RuneDivider />

                  <section className={styles.section}>
                    <div className={styles.sectionHead}>
                      <span className={styles.sectionTitle}>Sky &amp; Atmosphere</span>
                      <span className={styles.sectionMeta}>Lighting presets</span>
                    </div>
                    <div className={styles.grid3}>
                      {SKY_PRESETS.map((p) => (
                        <button
                          key={p.id}
                          type="button"
                          className={`${styles.btn} ${skyPreset === p.id ? styles.btnOn : ''}`}
                          onClick={() => chooseSky(p.id)}
                        >
                          {p.label}
                        </button>
                      ))}
                    </div>
                  </section>

                  <section className={styles.section}>
                    <div className={styles.sectionHead}>
                      <span className={styles.sectionTitle} id="world-weather">Weather</span>
                      <span className={styles.sectionMeta}>While exploring</span>
                    </div>
                    <div className={styles.grid2} role="group" aria-labelledby="world-weather">
                      {WEATHER_OPTIONS.map((opt) => (
                        <button
                          key={opt.id}
                          type="button"
                          title={opt.title}
                          className={`${styles.btn} ${weatherMode === opt.id ? styles.btnOn : ''}`}
                          aria-pressed={weatherMode === opt.id}
                          onClick={() => { commitWeather({ mode: opt.id }); blurActive(); }}
                        >
                          {opt.label}
                        </button>
                      ))}
                    </div>
                  </section>

                  <RuneDivider />

                  <section className={styles.section}>
                    <div className={styles.sectionHead}>
                      <span className={styles.sectionTitle}>Time of Day</span>
                      <span className={styles.mono}>{fmtHour(skyHour)}</span>
                    </div>
                    <div className={styles.sliderRow}>
                      <input
                        type="range"
                        min={0}
                        max={24}
                        step={0.1}
                        value={skyHour}
                        onChange={(e) => changeHour(Number(e.target.value))}
                        className={styles.slider}
                        style={sliderFillStyle(hourPct)}
                        aria-label="Time of day"
                      />
                    </div>
                  </section>

                  <section className={styles.section}>
                    <div className={styles.sectionHead}>
                      <span className={styles.sectionTitle}>Volumetric Clouds</span>
                      <span className={styles.mono}>{cloudsPct}%</span>
                    </div>
                    <div className={styles.sliderRow}>
                      <input
                        type="range"
                        min={0}
                        max={100}
                        step={1}
                        value={cloudsPct}
                        onChange={(e) => changeClouds(Number(e.target.value))}
                        className={styles.slider}
                        style={sliderFillStyle(cloudsPct)}
                        aria-label="Cloud cover"
                      />
                    </div>
                  </section>

                  <RuneDivider />

                  <section className={styles.section}>
                    <div className={styles.sectionHead}>
                      <span className={styles.sectionTitle} id="water-look">Water</span>
                      <span className={styles.sectionMeta}>Lakes &amp; rivers</span>
                    </div>
                    <div className={styles.grid2} role="group" aria-labelledby="water-look">
                      {WATER_STYLE_OPTIONS.map((opt) => (
                        <button
                          key={opt.id}
                          type="button"
                          title={opt.title}
                          className={`${styles.btn} ${waterLook.style === opt.id ? styles.btnOn : ''}`}
                          aria-pressed={waterLook.style === opt.id}
                          onClick={() => applyWater({ style: opt.id }, true)}
                        >
                          {opt.label}
                        </button>
                      ))}
                    </div>
                  </section>

                  {waterLook.style === 'sierra' && (
                    <>
                      <section className={styles.section}>
                        <div className={styles.sectionHead}>
                          <span className={styles.sectionTitle}>Water Clarity</span>
                          <span className={styles.mono}>{clarityPct(waterLook)}%</span>
                        </div>
                        <div className={styles.sliderRow}>
                          <input
                            type="range"
                            min={WATER_CLARITY_PCT.min}
                            max={WATER_CLARITY_PCT.max}
                            step={WATER_CLARITY_PCT.step}
                            value={clarityPct(waterLook)}
                            onChange={(e) => applyWater({ clarityPct: Number(e.target.value) })}
                            className={styles.slider}
                            style={sliderFillStyle(((clarityPct(waterLook) - WATER_CLARITY_PCT.min) / (WATER_CLARITY_PCT.max - WATER_CLARITY_PCT.min)) * 100)}
                            aria-label="Water clarity"
                          />
                        </div>
                      </section>

                      <section className={styles.section}>
                        <div className={styles.sectionHead}>
                          <span className={styles.sectionTitle}>Wind on Water</span>
                          <span className={styles.mono}>{windPct(waterLook)}%</span>
                        </div>
                        <div className={styles.sliderRow}>
                          <input
                            type="range"
                            min={WATER_WIND_PCT.min}
                            max={WATER_WIND_PCT.max}
                            step={WATER_WIND_PCT.step}
                            value={windPct(waterLook)}
                            onChange={(e) => applyWater({ windPct: Number(e.target.value) })}
                            className={styles.slider}
                            style={sliderFillStyle(((windPct(waterLook) - WATER_WIND_PCT.min) / (WATER_WIND_PCT.max - WATER_WIND_PCT.min)) * 100)}
                            aria-label="Wind on water"
                          />
                        </div>
                        <p className={styles.sectionCaption}>
                          Clarity sets how far you see into the water. Wind sets ripples, sun glitter and lapping.{' '}
                          Based on{' '}
                          <a href="https://patch.gg/rehan/sierra-water" target="_blank" rel="noopener noreferrer" style={{ color: 'inherit' }}>
                            Sierra Water by Rehan
                          </a>{' '}
                          (MIT).
                        </p>
                      </section>
                    </>
                  )}

                  <RuneDivider />

                  <section className={styles.section}>
                    <div className={styles.sectionHead}>
                      <span className={styles.sectionTitle}>Night Torches</span>
                      <span className={styles.sectionMeta}>Army lights</span>
                    </div>
                    <div className={styles.grid3} role="group" aria-label="Night Torches">
                      {(['auto', 'on', 'off'] as const).map((m) => (
                        <button
                          key={m}
                          type="button"
                          className={`${styles.btn} ${torchMode === m ? (m === 'on' ? styles.btnEmberOn : styles.btnOn) : ''}`}
                          aria-pressed={torchMode === m}
                          onClick={() => applyEnv({ torches: m })}
                        >
                          {m === 'auto' ? 'Auto' : m === 'on' ? 'On' : 'Off'}
                        </button>
                      ))}
                    </div>
                    <p className={styles.sectionCaption}>Auto turns torches on at dusk and off at dawn.</p>
                  </section>

                  <section className={styles.section}>
                    <div className={styles.sectionHead}>
                      <span className={styles.sectionTitle} id="torch-density">Torch bearers</span>
                      <span className={styles.mono} aria-live="polite" aria-atomic="true">
                        {torchCount == null ? '—' : `${torchPercent}% · ${number.format(torchCount)}`}
                      </span>
                    </div>
                    <div className={styles.sliderRow}>
                      <input
                        type="range"
                        min={0}
                        max={100}
                        step={100 / count}
                        disabled={!torchCapacity}
                        value={torchPercent}
                        onChange={(e) => applyEnv({ torchPercent: e.currentTarget.valueAsNumber })}
                        className={styles.slider}
                        style={sliderFillStyle(torchPercent)}
                        aria-labelledby="torch-density"
                        aria-describedby="torch-status"
                        aria-valuetext={`${torchPercent}% of the army, ${number.format(torchCount ?? 0)} ${torchCount === 1 ? 'torch bearer' : 'torch bearers'}`}
                      />
                    </div>
                    <p id="torch-status" className={styles.sectionCaption}>
                      {columnCount > 0
                        ? 'This sets the share of torch bearers in Isengard.'
                        : entsPreset
                          ? 'Return to the army in Isengard to see torchbearers.'
                        : torchCount === 0
                          ? 'Move the slider to give soldiers torches.'
                        : torchMode === 'off'
                          ? 'Torches are off. Choose On to light them.'
                          : torchesLit
                            ? 'Torches are lit across the selected ranks.'
                            : 'Unlit in daylight. Choose On or switch to Night.'}
                    </p>
                  </section>
                </div>
              </div>

              {/* TAB 3: HOST & GPU */}
              <div
                role="tabpanel"
                id="panel-host"
                aria-labelledby="tab-host"
                hidden={activeTab !== 'host'}
                className={styles.tabPanel}
              >
                <div className={styles.tabBody}>
                  <section className={styles.section}>
                    <div className={styles.sectionHead}>
                      <span className={styles.sectionTitle}>Army Scale</span>
                      <span className={styles.sectionMeta}>Live</span>
                    </div>
                    <div className={styles.grid4}>
                      {counts.map((n) => (
                        <button
                          key={n}
                          type="button"
                          className={`${styles.btn} ${count === n ? styles.btnOn : ''}`}
                          onClick={() => choose(n)}
                        >
                          {fmtCountBtn(n)}
                        </button>
                      ))}
                    </div>
                    <p className={styles.sectionCaption}>1.0M deploys full 360° Ring of Isengard</p>
                  </section>

                  <RuneDivider />

                  <section className={styles.section}>
                    <div className={styles.sectionHead}>
                      <span className={styles.sectionTitle}>Formation</span>
                      <span className={styles.mono}>{fmtFormationLabel(formationScatter)}</span>
                    </div>
                    <div className={styles.grid4} role="group" aria-label="Formation grouping presets">
                      {FORMATION_PRESETS.map((p) => (
                        <button
                          key={p.label}
                          type="button"
                          title={p.title}
                          className={`${styles.btn} ${Math.abs(formationScatter - p.value) < 0.015 ? styles.btnOn : ''}`}
                          onClick={() => applyFormationScatter(p.value, true)}
                        >
                          {p.label}
                        </button>
                      ))}
                    </div>
                    <div className={styles.sliderRow}>
                      <input
                        type="range"
                        min={0}
                        max={1}
                        step={0.01}
                        value={formationScatter}
                        onChange={(e) => applyFormationScatter(Number(e.target.value))}
                        className={styles.slider}
                        style={sliderFillStyle(formationScatter * 100)}
                        aria-label="Formation grouping scatter"
                      />
                    </div>
                  </section>

                  <RuneDivider />

                  <section className={styles.section}>
                    <div className={styles.sectionHead}>
                      <span className={styles.sectionTitle}>GPU Meshlet Tiers</span>
                      <span className={styles.sectionMeta}>Live</span>
                    </div>
                    <div className={styles.grid3}>
                      <button type="button" className={`${styles.btn} ${tierMode === 'off' ? styles.btnOn : ''}`} onClick={() => chooseTier('off')}>
                        Off
                      </button>
                      <button type="button" className={`${styles.btn} ${tierMode === 'meshlets' ? styles.btnOn : ''}`} onClick={() => chooseTier('meshlets')}>
                        Meshlets
                      </button>
                      <button type="button" className={`${styles.btn} ${tierMode === 'clusters' ? styles.btnOn : ''}`} onClick={() => chooseTier('clusters')}>
                        Clusters
                      </button>
                    </div>
                  </section>

                  <RuneDivider />

                  <section className={styles.section}>
                    <div className={styles.sectionHead}>
                      <span className={styles.sectionTitle}>Shadows</span>
                      <span className={styles.sectionMeta}>Army</span>
                    </div>
                    <div className={styles.grid2}>
                      <button type="button" className={`${styles.btn} ${shadowsMode === 'full' ? styles.btnOn : ''}`} onClick={() => chooseShadows('full')}>
                        Full
                      </button>
                      <button type="button" className={`${styles.btn} ${shadowsMode === 'off' ? styles.btnOn : ''}`} onClick={() => chooseShadows('off')}>
                        Off
                      </button>
                    </div>
                  </section>

                  <section className={styles.section}>
                    <div className={styles.sectionHead}>
                      <span className={styles.sectionTitle}>Render Scale</span>
                      <span className={styles.sectionMeta}>Canvas Target</span>
                    </div>
                    <div className={styles.grid4}>
                      {RENDER_SIZES.map((s) => (
                        <button
                          key={s.value}
                          type="button"
                          className={`${styles.btn} ${renderSize === s.value ? styles.btnOn : ''}`}
                          onClick={() => chooseRenderSize(s.value)}
                        >
                          {s.label}
                        </button>
                      ))}
                    </div>
                  </section>

                  <RuneDivider />

                  <section className={styles.section}>
                    <div className={styles.sectionHead}>
                      <span className={styles.sectionTitle}>{columnCount ? 'Marching column' : 'Army stats'}</span>
                      <span className={styles.sectionMeta}>Three.js r187</span>
                    </div>
                    <div className={styles.statsGrid}>
                      <div className={styles.statsCell}>
                        <span className={styles.statsKey}>Placed</span>
                        <span className={styles.statsVal}>{number.format(placed)}</span>
                      </div>
                      <div className={styles.statsCell} title="Unique soldiers inside the camera bounds before depth occlusion. Detail levels can overlap during fades.">
                        <span className={styles.statsKey}>In frustum</span>
                        <span className={styles.statsVal}>{stats?.inFrame == null ? '--' : number.format(stats.inFrame)}</span>
                      </div>
                      <div className={styles.statsCell}>
                        <span className={styles.statsKey}>3D Models</span>
                        <span className={styles.statsVal}>{stats ? number.format(stats.models ?? 0) : '--'}</span>
                      </div>
                      <div className={styles.statsCell}>
                        <span className={styles.statsKey}>Impostors</span>
                        <span className={styles.statsVal}>{stats ? number.format(stats.pictures ?? 0) : '--'}</span>
                      </div>
                      <div className={styles.statsCell}>
                        <span className={styles.statsKey}>Dots</span>
                        <span className={styles.statsVal}>{stats ? number.format(stats.dots ?? 0) : '--'}</span>
                      </div>
                      <div className={styles.statsCell}>
                        <span className={styles.statsKey}>Meshlets</span>
                        <span className={styles.statsVal}>{stats?.meshlets ? number.format(stats.clusters ?? 0) : '—'}</span>
                      </div>
                      <div className={styles.statsCell}>
                        <span className={styles.statsKey}>Army triangles</span>
                        <span className={styles.statsVal}>{stats ? fmtShort(stats.triangles ?? 0) : '--'}</span>
                      </div>
                      <div className={styles.statsCell}>
                        <span className={styles.statsKey}>Resolution</span>
                        <span className={styles.statsVal}>{stats ? `${stats.width ?? 0}×${stats.height ?? 0}` : '--'}</span>
                      </div>
                    </div>
                  </section>
                </div>
              </div>
            </div>
          )}
        </aside>
      )}

      {/* Epic RTS Tactical Minimap in Bottom-Left Corner (Explore Mode: Fly / Walk) */}
      {isInGame && free && hudOpen && compareMode === 'off' && (
        <IsengardMinimap
          getCamera={getMinimapCamera}
          onTeleport={(pos, look, speed = 24, mode = navMode) => teleportTo(pos, look, speed, mode)}
          onWorldPlace={(placeId) => jumpToWorldPlace(placeId, { openWorldTab: false })}
          navMode={navMode}
          armyCount={count}
          entsActive={entsPreset !== null}
          nightFactor={minimapNightFactor}
        />
      )}

      {/* Floating Bottom Cinema Transport Bar (when HUD open & Compare Off) */}
      {isInGame && hudOpen && compareMode === 'off' && (
        <div className={`${styles.transportWrap} ${free ? styles.transportWithMinimap : ''}`}>
          {road && !crow && (
            <div className={`${styles.transportBar} ${styles.obsidianPanel}`} role="group" aria-label="Road to Helm’s Deep">
              <button type="button" className={styles.btn} onClick={() => jumpToWorldPlace('isengard')}>
                Isengard
              </button>
              <div className={styles.roadScrubber}>
                <span className={styles.timeReadout}>{roadDistance}</span>
                <input
                  type="range"
                  min={0}
                  max={1}
                  step={0.001}
                  value={road.fraction}
                  onChange={(e) => goWorldPlace('deeping-road', e.currentTarget.valueAsNumber)}
                  onPointerUp={(e) => e.currentTarget.blur()}
                  className={styles.slider}
                  style={sliderFillStyle(road.fraction * 100)}
                  aria-label="Distance along the road from Isengard"
                  aria-valuetext={roadDistance}
                />
              </div>
              <button type="button" className={styles.btn} onClick={() => jumpToWorldPlace('helms-deep')}>
                Helm’s Deep
              </button>
            </div>
          )}
          {crow ? (
            <div className={`${styles.crowBar} ${styles.obsidianPanel}`} role="region" aria-label="Crow flight">
              <span className={styles.sectionTitle}>Crow</span>
              <span className={styles.timeReadout}>
                {worldState?.crow?.perched ? 'Perched · Space to take off' : `${Math.round((worldState?.crow?.speed ?? 0) * 3.6)} km/h`}
              </span>
              <button type="button" className={styles.btn} onClick={() => enterFree('fly')}>Free Fly · F</button>
              <button type="button" className={styles.btn} onClick={() => { setActiveTab('cinema'); setDrawerOpen(true); blurActive(); }}>Flights</button>
              <div className={styles.crowKeys}>
                A/D bank · W dive · S climb · Space flap · Shift tuck · Q brake · {worldState?.crow?.aboveArmy ? 'Land beyond the ranks' : 'Hold E to land'} · R restart · Drag to look · H hide
              </div>
            </div>
          ) : (
            <>
              <div className={`${styles.transportBar} ${styles.obsidianPanel}`} role="region" aria-label="Cinema transport">
                <button type="button" className={styles.playPauseBtn} data-film-play="" aria-keyshortcuts={free ? undefined : 'Space'} onClick={togglePause}>
                  <PlayGlyph paused={paused} />
                  {paused ? 'Play' : 'Pause'}
                </button>
                <input
                  type="range"
                  min={0}
                  max={FILM}
                  step={0.001}
                  value={nowT}
                  onChange={(e) => seekTo(Number(e.target.value), false)}
                  className={styles.slider}
                  style={sliderFillStyle(timelinePct)}
                  aria-label="Timeline scrubber"
                />
                <span className={styles.timeReadout}>
                  <span className={styles.timeCurrent}>{nowT.toFixed(1)}s</span> / {FILM.toFixed(1)}s
                </span>
                <select
                  className={`${styles.select} ${styles.shotSelect}`}
                  value=""
                  onChange={(e) => { if (e.target.value !== '') seekTo(Number(e.target.value), !paused); }}
                  aria-label="Jump to shot"
                >
                  <option value="">Jump to shot…</option>
                  {SHOT_MARKERS.map((m) => (
                    <option key={m.label} value={m.t}>{m.label} ({m.t.toFixed(2)}s)</option>
                  ))}
                </select>
              </div>
              <div className={styles.hotkeyLegend}>
                {free ? <>F: Crow · Drag: Look · WASD: {navMode === 'walk' ? 'Walk' : 'Move'} · Shift: 4× Sprint · Q/E: Altitude · M: Map</> : 'Space to play or pause'} · H: Toggle HUD
              </div>
            </>
          )}
        </div>
      )}
    </main>
  );
}
