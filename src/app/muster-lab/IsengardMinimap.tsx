'use client';

import { useCallback, useEffect, useRef, useState } from 'react';
import { forestBiome, forestDensity, FOREST_GOLD, MIRK } from '../../../public/crossing/atlasWoodlands.mjs';
import { FANGORN_BELTS } from '../../../public/crossing/forestSpecies.mjs';
import styles from './muster.module.css';

export type MinimapCameraState = {
  x: number;
  y: number;
  z: number;
  dx: number;
  dy: number;
  dz: number;
  fov: number;
  aspect: number;
};

export type NavigationMode = 'fly' | 'walk' | 'crow';

type MinimapProps = {
  getCamera: () => MinimapCameraState | null;
  onTeleport: (pos: number[], look: number[], speed?: number, mode?: NavigationMode) => void;
  onWorldPlace?: (placeId: string) => void;
  navMode: NavigationMode;
  armyCount: number;
  entsActive: boolean;
  nightFactor: number;
};

type ZoomScope = 'ring' | 'valley' | 'world';

type Landmark = {
  id: string;
  label: string;
  short: string;
  x: number;
  z: number;
  kind: 'tower' | 'gate' | 'dam' | 'lake' | 'forest' | 'pit' | 'army' | 'portcullis';
  camPos: [number, number, number];
  camLook: [number, number, number];
  speed: number;
};

// Unified Middle-earth continental scale (1 atlas km = 220 3D scene meters)
const WORLD_KM_TO_M = 220;
const WORLD_CENTER_KM_X = 0;
const WORLD_CENTER_KM_Z = -180;
const WORLD_HALF_KM = 980;
const WORLD_CENTER_M_X = WORLD_CENTER_KM_X * WORLD_KM_TO_M;
const WORLD_CENTER_M_Z = WORLD_CENTER_KM_Z * WORLD_KM_TO_M;
const WORLD_HALF_M = WORLD_HALF_KM * WORLD_KM_TO_M;
const AUTO_WORLD_THRESHOLD_M = 3500;

type WorldRealmPin = {
  id: string;
  label: string;
  short: string;
  kmX: number;
  kmZ: number;
  x: number;
  z: number;
  kind: 'capital' | 'volcano' | 'dark-tower' | 'fortress' | 'morgul' | 'forest' | 'mountain' | 'haven';
  showLabel: boolean;
};

const WORLD_REALM_PINS: readonly WorldRealmPin[] = ([
  { id: 'isengard', label: 'Isengard (HD)', short: 'Isengard', kmX: 0, kmZ: 0, kind: 'capital', showLabel: true },
  { id: 'helms-deep', label: "Helm's Deep", short: "Helm's Deep", kmX: 5, kmZ: 72, kind: 'fortress', showLabel: false },
  { id: 'edoras', label: 'Edoras', short: 'Edoras', kmX: 151, kmZ: 118, kind: 'fortress', showLabel: true },
  { id: 'fangorn', label: 'Fangorn Forest', short: 'Fangorn', kmX: 68, kmZ: -79, kind: 'forest', showLabel: false },
  { id: 'lorien', label: 'Lothlórien', short: 'Lórien', kmX: 120, kmZ: -279, kind: 'forest', showLabel: false },
  { id: 'mirkwood', label: 'Mirkwood', short: 'Mirkwood', kmX: 402, kmZ: -520, kind: 'forest', showLabel: true },
  { id: 'misty-mountains', label: 'Misty Mountains', short: 'Misty Mtns', kmX: 40, kmZ: -410, kind: 'mountain', showLabel: false },
  { id: 'white-mountains', label: 'White Mountains', short: 'White Mtns', kmX: 150, kmZ: 159, kind: 'mountain', showLabel: false },
  { id: 'minas-tirith', label: 'Minas Tirith', short: 'Minas Tirith', kmX: 464, kmZ: 282, kind: 'capital', showLabel: true },
  { id: 'osgiliath', label: 'Osgiliath', short: 'Osgiliath', kmX: 491, kmZ: 274, kind: 'fortress', showLabel: false },
  { id: 'minas-morgul', label: 'Minas Morgul', short: 'Minas Morgul', kmX: 548, kmZ: 290, kind: 'morgul', showLabel: false },
  { id: 'black-gate', label: 'Black Gate', short: 'Black Gate', kmX: 551, kmZ: 185, kind: 'fortress', showLabel: false },
  { id: 'mount-doom', label: 'Mount Doom', short: 'Mt Doom', kmX: 620, kmZ: 259, kind: 'volcano', showLabel: true },
  { id: 'barad-dur', label: 'Barad-dûr', short: 'Barad-dûr', kmX: 667, kmZ: 272, kind: 'dark-tower', showLabel: true },
  { id: 'rivendell', label: 'Rivendell', short: 'Rivendell', kmX: 5, kmZ: -641, kind: 'haven', showLabel: true },
  { id: 'shire', label: 'The Shire', short: 'Shire', kmX: -651, kmZ: -521, kind: 'haven', showLabel: true },
  { id: 'erebor', label: 'Erebor', short: 'Erebor', kmX: 476, kmZ: -831, kind: 'mountain', showLabel: true },
] as const).map((p) => ({
  ...p,
  x: p.kmX * WORLD_KM_TO_M,
  z: p.kmZ * WORLD_KM_TO_M,
}));

// Western Middle-earth coastline polygon in atlas km (matching atlasRelief.mjs shore)
const WORLD_COAST_KM: readonly [number, number][] = [
  [-1160, -1200], [-1082, -1140], [-985, -1028], [-912, -951], [-934, -863],
  [-993, -776], [-1042, -702], [-1112, -632], [-1046, -572], [-949, -533],
  [-899, -570], [-919, -520], [-996, -478], [-1072, -435], [-1023, -369],
  [-947, -294], [-911, -228], [-853, -249], [-781, -188], [-711, -164],
  [-650, -96], [-559, -48], [-488, -16], [-496, 19], [-434, 56],
  [-371, 88], [-295, 119], [-261, 131], [-288, 167], [-322, 212],
  [-363, 239], [-295, 232], [-223, 249], [-153, 260], [-83, 278],
  [-2, 303], [65, 316], [95, 352], [94, 391], [144, 471],
  [173, 419], [238, 409], [270, 489], [232, 534], [288, 562],
  [353, 562], [387, 594], [337, 651], [284, 695], [201, 767],
  [117, 844], [72, 888], [169, 896], [80, 910], [65, 988],
];

// Canonical mountain spines in atlas km (matching atlasRelief.mjs chains)
const WORLD_MOUNTAIN_CHAINS_KM: readonly (readonly [number, number][])[] = [
  // Misty Mountains
  [[100, -921], [75, -815], [83, -730], [53, -632], [67, -586], [54, -499], [40, -410], [50, -344], [39, -301], [24, -253], [12, -166], [13, -93], [-13, -31], [0, 0]],
  // Grey Mountains
  [[98, -922], [208, -932], [320, -915], [407, -906], [502, -899], [601, -851]],
  // Iron Hills
  [[659, -723], [748, -733], [789, -752], [897, -787]],
  // Blue Mountains (Ered Luin)
  [[-961, -1061], [-841, -947], [-883, -777], [-898, -666], [-889, -565]],
  [[-886, -509], [-878, -433], [-866, -333]],
  // White Mountains (Ered Nimrais)
  [[-259, 180], [-143, 143], [-58, 101], [0, 101], [73, 115], [150, 159], [224, 187], [305, 217], [383, 255], [437, 276], [464, 282]],
  // Ephel Dúath (West & South Mordor Wall)
  [[551, 185], [536, 199], [544, 227], [526, 255], [553, 290], [559, 340], [554, 413], [544, 453], [581, 478], [668, 491], [774, 481], [892, 447]],
  // Ered Lithui (Ash Mountains, North Mordor Wall)
  [[551, 185], [606, 195], [685, 159], [793, 149], [914, 165]],
];

// River Anduin & major rivers in atlas km (matching atlasWaters.mjs)
const WORLD_ANDUIN_KM: readonly [number, number][] = [
  [116, -849], [128, -822], [131, -748], [163, -692], [153, -588],
  [173, -455], [188, -376], [202, -283], [232, -187], [255, -120],
  [313, -75], [376, -51], [365, 6], [330, 65], [353, 122],
  [385, 215], [446, 244], [491, 274], [495, 299], [503, 338],
  [486, 400], [462, 468], [389, 524], [330, 525], [232, 534],
];

const WORLD_MINOR_RIVERS_KM: readonly (readonly [number, number][])[] = [
  // River Isen
  [[-5, -58], [0, 0], [-8, 36], [-58, 55], [-187, 89], [-261, 131]],
  // Brandywine
  [[-595, -706], [-562, -600], [-574, -499], [-581, -388], [-626, -292], [-711, -164]],
  // Greyflood & Hoarwell
  [[31, -758], [-89, -614], [-120, -377], [-263, -176], [-393, -106], [-488, -16]],
  // River Running (Celduin)
  [[476, -831], [480, -779], [542, -643], [614, -549], [724, -358], [827, -248]],
];

// Exact 1:1 world coordinates matching muster.mjs, isengardCaverns.mjs & isengardLandscape.mjs
const RING_R = 575;
const RING_ROAD_R = 508;
const DAM_X = 690;
const DAM_Z = -610;
const DAM_YAW = -0.72;

const CAVERN_PITS = [
  { id: 'west_great_rift', x: -365, z: 188, rx: 56, rz: 26, rot: 0.62 },
  { id: 'se_kidney_smelter', x: 386, z: 262, rx: 43, rz: 28, rot: -0.46 },
  { id: 'east_inner_trench', x: 276, z: 68, rx: 36, rz: 19, rot: -0.24 },
  { id: 'sw_cinder_quarry', x: -248, z: 416, rx: 32, rz: 19, rot: 0.96 },
  { id: 'wnw_foundry_pit', x: -386, z: -136, rx: 45, rz: 30, rot: -0.44 },
  { id: 'west_inner_slag', x: -228, z: -58, rx: 27, rz: 17, rot: 0.18 },
  { id: 'ene_crescent_forge', x: 368, z: -214, rx: 46, rz: 25, rot: 0.74 },
  { id: 'nnw_deep_shaft', x: -136, z: -268, rx: 38, rz: 24, rot: 0.88 },
  { id: 'nne_outer_fissure', x: 195, z: -362, rx: 35, rz: 18, rot: -0.92 },
] as const;

// Exact River Isen path matching muster.mjs RIVER_ISEN_FULL_CURVE (NE Dam -> East flank -> South)
const RIVER_PTS: readonly [number, number][] = [
  [678, -596],
  [656, -571],
  [630, -542],
  [622, -495],
  [646, -305],
  [668, -65],
  [652, 205],
  [555, 465],
  [405, 740],
  [255, 1095],
  [420, 1540],
  [295, 2100],
];

/** Interpolate River Isen centerline X at world Z for canonical East-Fangorn vs West-Wasteland shading. */
function riverXAtZ(wz: number): number {
  const n = RIVER_PTS.length;
  if (wz <= RIVER_PTS[0][1]) return RIVER_PTS[0][0];
  if (wz >= RIVER_PTS[n - 1][1]) return RIVER_PTS[n - 1][0];
  for (let i = 0; i < n - 1; i++) {
    const [x0, z0] = RIVER_PTS[i];
    const [x1, z1] = RIVER_PTS[i + 1];
    if (wz <= z1) {
      const t = z1 > z0 + 1e-4 ? (wz - z0) / (z1 - z0) : 0;
      return x0 + (x1 - x0) * t;
    }
  }
  return RIVER_PTS[n - 1][0];
}

// Upstream 1.55km Alpine Reservoir basin centerline (behind Great Dam along -along axis)
const DAM_SIN = Math.sin(DAM_YAW);
const DAM_COS = Math.cos(DAM_YAW);
function damLocalToWorld(lx: number, lz: number): [number, number] {
  return [DAM_X + lx * DAM_COS + lz * DAM_SIN, DAM_Z - lx * DAM_SIN + lz * DAM_COS];
}

const LANDMARKS: readonly Landmark[] = [
  {
    id: 'orthanc',
    label: 'Tower of Orthanc',
    short: 'Orthanc',
    x: 0,
    z: 0,
    kind: 'tower',
    camPos: [0, 38.5, 58],
    camLook: [0, 34, 0],
    speed: 14,
  },
  {
    id: 'south_gate',
    label: 'Gate of Isengard',
    short: 'Gate',
    x: 0,
    z: 575,
    kind: 'gate',
    camPos: [38, 34, 658],
    camLook: [0, 8, 555],
    speed: 24,
  },
  {
    id: 'uruk_host',
    label: 'Uruk-hai Legions',
    short: 'Army',
    x: 0,
    z: 220,
    kind: 'army',
    camPos: [52, 26, 295],
    camLook: [0, 4, 150],
    speed: 18,
  },
  {
    id: 'forge_pits',
    label: 'Great Forge Caverns',
    short: 'Mines',
    x: -365,
    z: 188,
    kind: 'pit',
    camPos: [-255, 54, 290],
    camLook: [-365, -8, 188],
    speed: 26,
  },
  {
    id: 'great_dam',
    label: 'Great Dam of Isengard',
    short: 'Dam',
    x: DAM_X,
    z: DAM_Z,
    kind: 'dam',
    camPos: [525, 118, -420],
    camLook: [DAM_X, 66, DAM_Z],
    speed: 36,
  },
  {
    id: 'reservoir',
    label: 'Alpine Reservoir',
    short: 'Lake',
    x: 1150,
    z: -1020,
    kind: 'lake',
    camPos: [820, 215, -720],
    camLook: [1250, 96, -1100],
    speed: 48,
  },
  {
    id: 'fangorn',
    label: 'Fangorn Forest',
    short: 'Fangorn',
    x: 1370,
    z: -245,
    kind: 'forest',
    camPos: [1110, 336, -240],
    camLook: [1400, 302, -340],
    speed: 55,
  },
  {
    id: 'logging',
    label: 'Logging front',
    short: 'Logging',
    x: 720,
    z: 860,
    kind: 'forest',
    camPos: [760, 74, 960],
    camLook: [120, 26, 180],
    speed: 36,
  },
  {
    id: 'river_portcullis',
    label: 'NE River Portcullis',
    short: 'NE Sluice',
    x: Math.sin((10 / 24) * Math.PI * 2) * RING_R,
    z: Math.cos((10 / 24) * Math.PI * 2) * RING_R,
    kind: 'portcullis',
    camPos: [360, 40, -585],
    camLook: [287, 8, -498],
    speed: 24,
  },
];

// Deterministic relief height proxy for subtle Middle-earth cartographic shading
function approxRelief(x: number, z: number): number {
  const r = Math.hypot(x, z);
  if (r < 580) return 0;
  const d = r - 580;
  const leftCliff = Math.exp(-(((x + 920) / 520) ** 2) - (((z + 60) / 720) ** 2)) * 270 * Math.min(1, d / 160);
  const backFoothill = Math.exp(-(((x + 40) / 480) ** 2) - (((z + 1150) / 420) ** 2)) * 180;
  const rightAlps = Math.exp(-(((x - 1950) / 1150) ** 2) - (((z + 1500) / 1350) ** 2)) * 560;
  const leftAlps = Math.exp(-(((x + 1750) / 1050) ** 2) - (((z + 1750) / 1150) ** 2)) * 520;
  const centerPeak = Math.exp(-(((x + 180) / 620) ** 2) - (((z + 2550) / 700) ** 2)) * 490;
  const southWall = Math.exp(-(((x + 1500) / 1050) ** 2) - (((z - 1950) / 980) ** 2)) * 420;
  const ridge = (Math.sin(x * 0.0042 + z * 0.0029) * 0.5 + 0.5) * 48;
  return Math.max(leftCliff + backFoothill + rightAlps + leftAlps + centerPeak, southWall) + ridge * Math.min(1, d / 500);
}

function compassHeading(dx: number, dz: number): string {
  // North = -Z, East = +X, South = +Z, West = -X
  const deg = ((Math.atan2(dx, -dz) * 180) / Math.PI + 360) % 360;
  const dirs = ['N', 'NE', 'E', 'SE', 'S', 'SW', 'W', 'NW'];
  const idx = Math.round(deg / 45) % 8;
  return `${dirs[idx]} ${String(Math.round(deg)).padStart(3, '0')}°`;
}

function paintStaticCartography(
  canvas: HTMLCanvasElement,
  size: number,
  worldHalf: number,
  armyCount: number,
) {
  const ctx = canvas.getContext('2d');
  if (!ctx) return;
  const w = canvas.width;
  const h = canvas.height;
  const scale = w / (worldHalf * 2);
  const cx = w * 0.5;
  const cy = h * 0.5;
  const wxToPx = (wx: number) => cx + wx * scale;
  const wzToPx = (wz: number) => cy + wz * scale;

  // Rasterize the same grove corridors as the valley before painting its
  // relief. Widths are in metres and the river still cuts through the mask.
  ctx.clearRect(0, 0, w, h);
  ctx.save();
  ctx.lineCap = 'round';
  for (const path of Object.values(FANGORN_BELTS)) {
    for (let i = 1; i < path.length; i++) {
      const [x, z, width] = path[i], [prevX, prevZ, prevWidth] = path[i - 1];
      ctx.lineWidth = (prevWidth + width) * scale;
      ctx.beginPath();
      ctx.moveTo(wxToPx(prevX), wzToPx(prevZ));
      ctx.lineTo(wxToPx(x), wzToPx(z));
      ctx.stroke();
    }
  }
  ctx.restore();
  const canopyMask = ctx.getImageData(0, 0, w, h).data;

  // 1. Base shaded relief terrain & elevation contours (pixel-sampled offscreen grid)
  const img = ctx.createImageData(w, h);
  const data = img.data;
  for (let py = 0; py < h; py++) {
    const wz = (py - cy) / scale;
    for (let px = 0; px < w; px++) {
      const wx = (px - cx) / scale;
      const r = Math.hypot(wx, wz);
      const elev = approxRelief(wx, wz);

      let cr: number;
      let cg: number;
      let cb: number;
      if (r < RING_R) {
        // Inside Ring of Isengard: dark charred volcanic slate-ash floor
        const grain = Math.sin(wx * 0.043) * Math.cos(wz * 0.039) * 5;
        cr = 26 + grain;
        cg = 28 + grain;
        cb = 31 + grain;
      } else {
        // Outside Ring Wall: NZ dark olive-pine foothills -> slate mountain crags -> snow-dusted alpine peaks
        const slopeDx = approxRelief(wx + 24, wz) - elev;
        const slopeDz = approxRelief(wx, wz + 24) - elev;
        // NW sun hillshading for dramatic 3D relief readability
        const hill = Math.max(-0.35, Math.min(0.45, (-slopeDx * 0.0085 - slopeDz * 0.0085)));
        const rx = riverXAtZ(wz);
        const isEastFangorn = wx > rx + 60 && r > 660 && canopyMask[(py * w + px) * 4 + 3] > 100;
        const isOuterWallRim = r > 596 && r < 785 && wz > -100 && elev < 120 && Math.abs(wx - rx) > 42;
        const isWestClearCut = wx < rx - 35 && wz > 120 && r >= 785 && r < 1800 && elev < 95;
        if (elev > 340 && !isEastFangorn) {
          // Snow-dusted Southern Alps crests
          const s = Math.min(1, (elev - 340) / 220);
          cr = 58 + s * 64 + hill * 44;
          cg = 64 + s * 66 + hill * 44;
          cb = 68 + s * 68 + hill * 48;
        } else if (elev > 140 && !isEastFangorn) {
          // Dark basalt/slate mountain shoulders
          const s = (elev - 140) / 200;
          cr = 34 + s * 24 + hill * 38;
          cg = 41 + s * 23 + hill * 38;
          cb = 42 + s * 26 + hill * 40;
        } else if (isEastFangorn) {
          // Dense dark-emerald primeval Fangorn Forest canopy stipple east & SE of River Isen
          const canopy = (Math.sin(wx * 0.095 + wz * 0.062) * Math.cos(wx * 0.071 - wz * 0.11) + 1) * 0.5;
          const loggingEdge = wx < rx + 180 ? 0.55 : 1.0;
          cr = 20 + canopy * 9 * loggingEdge + (1 - loggingEdge) * 14 + hill * 22;
          cg = 37 + canopy * 22 * loggingEdge + hill * 26;
          cb = 22 + canopy * 9 * loggingEdge + hill * 18;
        } else if (isOuterWallRim) {
          // Compact low dark-green woodland rim hugging outer Ring Wall perimeter
          const canopy = (Math.sin(wx * 0.095 + wz * 0.062) * Math.cos(wx * 0.071 - wz * 0.11) + 1) * 0.5;
          cr = 23 + canopy * 8 + hill * 22;
          cg = 35 + canopy * 16 + hill * 26;
          cb = 25 + canopy * 7 + hill * 18;
        } else if (isWestClearCut) {
          // Warmer scarred earth & devastated clear-cut stump wasteland west/SW of River Isen
          const scar = (Math.sin(wx * 0.13 - wz * 0.09) * Math.cos(wx * 0.08 + wz * 0.12) + 1) * 0.5;
          cr = 44 + scar * 12 + hill * 26;
          cg = 38 + scar * 9 + hill * 24;
          cb = 30 + scar * 6 + hill * 20;
        } else {
          // Scoured valley plain & foothill scrub
          cr = 30 + hill * 26;
          cg = 36 + hill * 26;
          cb = 32 + hill * 24;
        }
        // Subtle cartographic topographic contour lines every 85m
        if (elev > 40) {
          const band = (elev % 85) / 85;
          if (band < 0.075) {
            cr += 10;
            cg += 11;
            cb += 10;
          }
        }
      }

      const idx = (py * w + px) * 4;
      data[idx] = Math.max(8, Math.min(220, cr));
      data[idx + 1] = Math.max(10, Math.min(225, cg));
      data[idx + 2] = Math.max(12, Math.min(230, cb));
      data[idx + 3] = 255;
    }
  }
  ctx.putImageData(img, 0, 0);

  // 2. Massive 1.55km Glacial Alpine Reservoir behind the Great Dam (NE)
  ctx.save();
  ctx.beginPath();
  const resProfile: [number, number][] = [
    [-125, -8],
    [-250, -240],
    [-335, -520],
    [-310, -860],
    [-215, -1240],
    [-110, -1580],
    [0, -1660],
    [110, -1580],
    [205, -1240],
    [295, -860],
    [325, -520],
    [240, -240],
    [125, -8],
  ];
  resProfile.forEach(([lx, lz], idx) => {
    const [wx, wz] = damLocalToWorld(lx, lz);
    if (idx === 0) ctx.moveTo(wxToPx(wx), wzToPx(wz));
    else ctx.lineTo(wxToPx(wx), wzToPx(wz));
  });
  ctx.closePath();
  const lakeGrad = ctx.createRadialGradient(
    wxToPx(1120),
    wzToPx(-1000),
    10 * scale,
    wxToPx(1120),
    wzToPx(-1000),
    780 * scale,
  );
  lakeGrad.addColorStop(0, 'rgba(38, 96, 126, 0.94)');
  lakeGrad.addColorStop(0.65, 'rgba(22, 62, 86, 0.92)');
  lakeGrad.addColorStop(1, 'rgba(14, 38, 54, 0.88)');
  ctx.fillStyle = lakeGrad;
  ctx.fill();
  ctx.strokeStyle = 'rgba(128, 194, 224, 0.42)';
  ctx.lineWidth = Math.max(1, 1.3 * (w / size));
  ctx.stroke();

  // 3. Incised River Isen winding from NE Dam Plunge Pool around East Wall past Fangorn
  ctx.beginPath();
  RIVER_PTS.forEach(([rx, rz], idx) => {
    if (idx === 0) ctx.moveTo(wxToPx(rx), wzToPx(rz));
    else ctx.lineTo(wxToPx(rx), wzToPx(rz));
  });
  ctx.lineCap = 'round';
  ctx.lineJoin = 'round';
  ctx.strokeStyle = 'rgba(16, 46, 66, 0.92)';
  ctx.lineWidth = Math.max(3.2, 68 * scale);
  ctx.stroke();
  ctx.strokeStyle = 'rgba(66, 146, 182, 0.82)';
  ctx.lineWidth = Math.max(1.8, 36 * scale);
  ctx.stroke();

  // Great Dam Stone Wall Bar across Gorge
  const [dL_x, dL_z] = damLocalToWorld(-145, 0);
  const [dR_x, dR_z] = damLocalToWorld(145, 0);
  ctx.beginPath();
  ctx.moveTo(wxToPx(dL_x), wzToPx(dL_z));
  ctx.lineTo(wxToPx(dR_x), wzToPx(dR_z));
  ctx.strokeStyle = '#c8b282';
  ctx.lineWidth = Math.max(3, 24 * scale);
  ctx.stroke();
  ctx.restore();

  // 4. Uruk-hai Army Legions Footprint (100k-250k front basin vs 1.0M full 360° circle!)
  ctx.save();
  ctx.beginPath();
  const isFullCircle = armyCount >= 900_000;
  if (isFullCircle) {
    ctx.arc(cx, cy, 544 * scale, 0, Math.PI * 2);
  } else {
    ctx.arc(cx, cy, 512 * scale, 0.08, Math.PI - 0.08);
    ctx.lineTo(wxToPx(-508), wzToPx(32));
    ctx.lineTo(wxToPx(508), wzToPx(32));
    ctx.closePath();
  }
  ctx.clip();

  // Soft iron-steel / warm-amber tactical host density tint
  const hostGrad = ctx.createRadialGradient(cx, cy, 35 * scale, cx, cy, 540 * scale);
  hostGrad.addColorStop(0, 'rgba(182, 142, 76, 0.40)');
  hostGrad.addColorStop(0.55, 'rgba(154, 114, 62, 0.28)');
  hostGrad.addColorStop(1, 'rgba(116, 84, 48, 0.16)');
  ctx.fillStyle = hostGrad;
  ctx.fillRect(0, 0, w, h);

  // Subtle legion block grid lines matching armyLayout 44m × 28m formations
  ctx.strokeStyle = 'rgba(232, 198, 128, 0.22)';
  ctx.lineWidth = Math.max(0.7, 1.0 * (w / size));
  const stepX = 50.2 * scale;
  const stepZ = 33.2 * scale;
  for (let gx = -550; gx <= 550; gx += 50.2) {
    const px = wxToPx(gx);
    ctx.beginPath();
    ctx.moveTo(px, wzToPx(isFullCircle ? -550 : 28));
    ctx.lineTo(px, wzToPx(550));
    ctx.stroke();
  }
  for (let gz = isFullCircle ? -540 : 35; gz <= 540; gz += 33.2) {
    const py = wzToPx(gz);
    ctx.beginPath();
    ctx.moveTo(wxToPx(-550), py);
    ctx.lineTo(wxToPx(550), py);
    ctx.stroke();
  }
  void stepX;
  void stepZ;
  ctx.restore();

  // 5. 8 Natural Pale-Grey Radial Causeway Spokes + Concentric Outer Ring Road (r = 508m) + Orthanc Plaza
  //    Drawn ABOVE army footprint because Uruk-hai keep cleanly clear of all grey stone roads!
  ctx.save();
  ctx.strokeStyle = 'rgba(154, 162, 168, 0.56)';
  ctx.lineCap = 'round';
  for (let k = 0; k < 8; k++) {
    const a = (k * Math.PI) / 4;
    const isSouth = k === 0;
    ctx.lineWidth = Math.max(1.2, (isSouth ? 11.5 : 7.8) * scale);
    ctx.beginPath();
    ctx.moveTo(wxToPx(Math.sin(a) * 32), wzToPx(Math.cos(a) * 32));
    ctx.lineTo(wxToPx(Math.sin(a) * (isSouth ? 740 : RING_R - 4)), wzToPx(Math.cos(a) * (isSouth ? 740 : RING_R - 4)));
    ctx.stroke();
  }
  // Concentric outer ring road (r = 508m)
  ctx.lineWidth = Math.max(1.2, 9.0 * scale);
  ctx.beginPath();
  ctx.arc(cx, cy, RING_ROAD_R * scale, 0, Math.PI * 2);
  ctx.stroke();
  // Orthanc central obsidian plaza
  ctx.fillStyle = 'rgba(128, 136, 142, 0.55)';
  ctx.beginPath();
  ctx.arc(cx, cy, 36 * scale, 0, Math.PI * 2);
  ctx.fill();
  ctx.restore();

  // 6. All 9 Asymmetric Smoldering Excavated Forge Caverns (dark chasm body)
  ctx.save();
  for (const pit of CAVERN_PITS) {
    ctx.save();
    ctx.translate(wxToPx(pit.x), wzToPx(pit.z));
    ctx.rotate(pit.rot);
    ctx.beginPath();
    ctx.ellipse(0, 0, Math.max(2.6, pit.rx * scale), Math.max(1.8, pit.rz * scale), 0, 0, Math.PI * 2);
    ctx.fillStyle = '#0c0807';
    ctx.fill();
    ctx.strokeStyle = 'rgba(235, 118, 42, 0.72)';
    ctx.lineWidth = Math.max(1.0, 1.3 * (w / size));
    ctx.stroke();
    ctx.restore();
  }
  ctx.restore();

  // 7. 24-Sided Cyclopean Ring Wall of Isengard + Outward V-Bastions + Single South Gate + NE Portcullis
  ctx.save();
  const sides = 24;
  ctx.beginPath();
  for (let i = 0; i <= sides; i++) {
    const a = ((i + 0.5) / sides) * Math.PI * 2;
    const x = wxToPx(Math.sin(a) * RING_R);
    const y = wzToPx(Math.cos(a) * RING_R);
    if (i === 0) ctx.moveTo(x, y);
    else ctx.lineTo(x, y);
  }
  ctx.closePath();
  ctx.strokeStyle = 'rgba(18, 22, 26, 0.96)';
  ctx.lineWidth = Math.max(3.6, 22 * scale);
  ctx.stroke();
  ctx.strokeStyle = 'rgba(196, 174, 128, 0.72)';
  ctx.lineWidth = Math.max(1.4, 7.5 * scale);
  ctx.stroke();

  // Outward V-bastion notches at each polygon vertex
  ctx.fillStyle = 'rgba(206, 182, 132, 0.76)';
  for (let i = 0; i < sides; i++) {
    const a = ((i + 0.5) / sides) * Math.PI * 2;
    const bx = wxToPx(Math.sin(a) * (RING_R + 14));
    const by = wzToPx(Math.cos(a) * (RING_R + 14));
    ctx.fillRect(bx - 1.5, by - 1.5, 3, 3);
  }

  // Highlight Single South Gate breach (x = 0, z = +575m)
  ctx.fillStyle = '#f0cf85';
  ctx.fillRect(wxToPx(-16), wzToPx(RING_R - 14), Math.max(6, 32 * scale), Math.max(4, 28 * scale));
  ctx.fillStyle = '#141009';
  ctx.fillRect(wxToPx(-9), wzToPx(RING_R - 16), Math.max(3, 18 * scale), Math.max(5, 32 * scale));

  // Subtle NE River Angren portcullis marker (i = 10 -> 150°)
  const neA = (10 / 24) * Math.PI * 2;
  ctx.fillStyle = '#7ac6e8';
  ctx.beginPath();
  ctx.arc(wxToPx(Math.sin(neA) * RING_R), wzToPx(Math.cos(neA) * RING_R), Math.max(2.2, 11 * scale), 0, Math.PI * 2);
  ctx.fill();
  ctx.restore();

  // 8. Subtle Cartographic Grid & Compass Ring Vignette
  ctx.save();
  ctx.strokeStyle = 'rgba(214, 178, 103, 0.08)';
  ctx.lineWidth = 1;
  ctx.beginPath();
  ctx.moveTo(cx, 0);
  ctx.lineTo(cx, h);
  ctx.moveTo(0, cy);
  ctx.lineTo(w, cy);
  ctx.stroke();

  const vig = ctx.createRadialGradient(cx, cy, w * 0.34, cx, cy, w * 0.68);
  vig.addColorStop(0, 'rgba(0, 0, 0, 0)');
  vig.addColorStop(1, 'rgba(4, 6, 9, 0.55)');
  ctx.fillStyle = vig;
  ctx.fillRect(0, 0, w, h);
  ctx.restore();
}

function paintWorldCartography(canvas: HTMLCanvasElement, size: number) {
  const ctx = canvas.getContext('2d');
  if (!ctx) return;
  const w = canvas.width;
  const h = canvas.height;
  const dpr = w / size;
  const scaleKm = w / (WORLD_HALF_KM * 2);
  const cx = w * 0.5;
  const cy = h * 0.5;
  const kmXToPx = (kx: number) => cx + (kx - WORLD_CENTER_KM_X) * scaleKm;
  const kmZToPx = (kz: number) => cy + (kz - WORLD_CENTER_KM_Z) * scaleKm;

  // 1. Great Sea (Belegaer) deep slate-navy ocean gradient
  const seaGrad = ctx.createLinearGradient(0, 0, w, h);
  seaGrad.addColorStop(0, '#07131e');
  seaGrad.addColorStop(0.5, '#0b1b29');
  seaGrad.addColorStop(1, '#061019');
  ctx.fillStyle = seaGrad;
  ctx.fillRect(0, 0, w, h);

  // Subtle oceanic bathymetry & cartographic compass grid
  ctx.save();
  ctx.strokeStyle = 'rgba(130, 178, 210, 0.08)';
  ctx.lineWidth = Math.max(0.7, 0.8 * dpr);
  for (let km = -800; km <= 800; km += 400) {
    const gx = kmXToPx(km);
    ctx.beginPath();
    ctx.moveTo(gx, 0);
    ctx.lineTo(gx, h);
    ctx.stroke();
    const gy = kmZToPx(km - 200);
    ctx.beginPath();
    ctx.moveTo(0, gy);
    ctx.lineTo(w, gy);
    ctx.stroke();
  }
  ctx.restore();

  // 2. Continental Landmass Silhouette (east of the western coastline)
  ctx.save();
  ctx.beginPath();
  WORLD_COAST_KM.forEach(([kx, kz], idx) => {
    if (idx === 0) ctx.moveTo(kmXToPx(kx), kmZToPx(kz));
    else ctx.lineTo(kmXToPx(kx), kmZToPx(kz));
  });
  ctx.lineTo(w + 20, h + 20);
  ctx.lineTo(w + 20, -20);
  ctx.closePath();

  const landGrad = ctx.createLinearGradient(0, 0, w, h);
  landGrad.addColorStop(0, '#202822');
  landGrad.addColorStop(0.42, '#283024');
  landGrad.addColorStop(0.75, '#2b2820');
  landGrad.addColorStop(1, '#261f1a');
  ctx.fillStyle = landGrad;
  ctx.fill();

  // Clip interior biomes, forests, Mordor ash & rivers cleanly to landmass
  ctx.save();
  ctx.clip();

  // Background grasslands and volcanic regions.
  const drawBiomeWash = (kx: number, kz: number, rxKm: number, rzKm: number, inner: string, outer: string) => {
    const px = kmXToPx(kx);
    const py = kmZToPx(kz);
    const r = Math.max(rxKm, rzKm) * scaleKm;
    ctx.save();
    ctx.translate(px, py);
    ctx.scale(rxKm / Math.max(rxKm, rzKm), rzKm / Math.max(rxKm, rzKm));
    const g = ctx.createRadialGradient(0, 0, r * 0.1, 0, 0, r);
    g.addColorStop(0, inner);
    g.addColorStop(1, outer);
    ctx.fillStyle = g;
    ctx.beginPath();
    ctx.arc(0, 0, r, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();
  };

  // The Shire lush green rolling hills
  drawBiomeWash(-635, -520, 145, 115, 'rgba(48, 86, 44, 0.56)', 'rgba(48, 86, 44, 0)');
  // Rohan sweeping golden-olive plains
  drawBiomeWash(155, 55, 210, 115, 'rgba(88, 84, 48, 0.34)', 'rgba(88, 84, 48, 0)');
  // Mordor scorched obsidian-volcanic plateau (Gorgoroth + Lithlad)
  drawBiomeWash(690, 315, 210, 175, 'rgba(18, 12, 12, 0.88)', 'rgba(28, 16, 12, 0)');
  drawBiomeWash(640, 265, 115, 92, 'rgba(130, 36, 16, 0.44)', 'rgba(130, 36, 16, 0)');

  // Sample the atlas footprint once per static map at this resolution.
  // Mountain relief and waterways are drawn over it below.
  ctx.save();
  for (let py = 0; py < h; py++) {
    const z = WORLD_CENTER_KM_Z + (py + .5 - cy) / scaleKm;
    for (let px = 0; px < w; px++) {
      const x = WORLD_CENTER_KM_X + (px + .5 - cx) / scaleKm;
      const cover = forestDensity(x, z, .1);
      if (cover < .04) continue;
      const kind = forestBiome(x, z);
      ctx.fillStyle = kind === FOREST_GOLD ? '#b49743' : kind === MIRK ? '#105039' : '#397043';
      ctx.globalAlpha = cover * .82;
      ctx.fillRect(px, py, 1, 1);
    }
  }
  ctx.restore();

  // Inland Seas: Sea of Rhûn & Sea of Núrnen
  const drawInlandSea = (kx: number, kz: number, rxKm: number, rzKm: number) => {
    ctx.beginPath();
    ctx.ellipse(kmXToPx(kx), kmZToPx(kz), Math.max(3, rxKm * scaleKm), Math.max(2, rzKm * scaleKm), 0, 0, Math.PI * 2);
    ctx.fillStyle = 'rgba(18, 52, 74, 0.92)';
    ctx.fill();
    ctx.strokeStyle = 'rgba(116, 176, 208, 0.45)';
    ctx.lineWidth = Math.max(0.7, 0.9 * dpr);
    ctx.stroke();
  };
  drawInlandSea(886, -205, 96, 74);
  drawInlandSea(741, 391, 86, 36);

  // Minor Rivers (Isen, Brandywine, Greyflood, River Running)
  ctx.lineCap = 'round';
  ctx.lineJoin = 'round';
  for (const pts of WORLD_MINOR_RIVERS_KM) {
    ctx.beginPath();
    pts.forEach(([kx, kz], idx) => {
      if (idx === 0) ctx.moveTo(kmXToPx(kx), kmZToPx(kz));
      else ctx.lineTo(kmXToPx(kx), kmZToPx(kz));
    });
    ctx.strokeStyle = 'rgba(82, 152, 192, 0.56)';
    ctx.lineWidth = Math.max(0.9, 1.15 * dpr);
    ctx.stroke();
  }

  // Great River Anduin (highlighted iconic silver-blue artery!)
  ctx.beginPath();
  WORLD_ANDUIN_KM.forEach(([kx, kz], idx) => {
    if (idx === 0) ctx.moveTo(kmXToPx(kx), kmZToPx(kz));
    else ctx.lineTo(kmXToPx(kx), kmZToPx(kz));
  });
  ctx.strokeStyle = 'rgba(14, 42, 62, 0.92)';
  ctx.lineWidth = Math.max(2.6, 3.2 * dpr);
  ctx.stroke();
  ctx.strokeStyle = 'rgba(104, 186, 224, 0.88)';
  ctx.lineWidth = Math.max(1.3, 1.65 * dpr);
  ctx.stroke();

  // Mountain Chains (dark alpine shadow base + crisp snow-lit NW ridgeline crests)
  for (let c = 0; c < WORLD_MOUNTAIN_CHAINS_KM.length; c++) {
    const chain = WORLD_MOUNTAIN_CHAINS_KM[c];
    const isMordorWall = c >= 6;
    ctx.beginPath();
    chain.forEach(([kx, kz], idx) => {
      if (idx === 0) ctx.moveTo(kmXToPx(kx), kmZToPx(kz));
      else ctx.lineTo(kmXToPx(kx), kmZToPx(kz));
    });
    ctx.strokeStyle = isMordorWall ? 'rgba(16, 10, 10, 0.92)' : 'rgba(20, 22, 26, 0.85)';
    ctx.lineWidth = Math.max(3.4, (isMordorWall ? 4.2 : 5.4) * dpr);
    ctx.stroke();

    ctx.strokeStyle = isMordorWall ? 'rgba(132, 74, 54, 0.72)' : 'rgba(176, 172, 158, 0.62)';
    ctx.lineWidth = Math.max(1.2, (isMordorWall ? 1.4 : 1.8) * dpr);
    ctx.stroke();
  }

  ctx.restore(); // end landmass clip

  // Crisp Gilded-Parchment Coastline Stroke
  ctx.beginPath();
  WORLD_COAST_KM.forEach(([kx, kz], idx) => {
    if (idx === 0) ctx.moveTo(kmXToPx(kx), kmZToPx(kz));
    else ctx.lineTo(kmXToPx(kx), kmZToPx(kz));
  });
  ctx.strokeStyle = 'rgba(206, 184, 134, 0.56)';
  ctx.lineWidth = Math.max(1.0, 1.25 * dpr);
  ctx.stroke();
  ctx.restore();

  // Subtle radial obsidian vignette
  const vig = ctx.createRadialGradient(cx, cy, w * 0.36, cx, cy, w * 0.70);
  vig.addColorStop(0, 'rgba(0, 0, 0, 0)');
  vig.addColorStop(1, 'rgba(4, 6, 9, 0.52)');
  ctx.fillStyle = vig;
  ctx.fillRect(0, 0, w, h);
}

export default function IsengardMinimap({
  getCamera,
  onTeleport,
  onWorldPlace,
  navMode,
  armyCount,
  entsActive,
  nightFactor,
}: MinimapProps) {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const baseLayerRef = useRef<HTMLCanvasElement | null>(null);
  const draggingRef = useRef(false);
  const camRef = useRef<MinimapCameraState | null>(null);
  const wasOutsideIsengardRef = useRef(false);

  const [collapsed, setCollapsed] = useState(false);
  const [scope, setScope] = useState<ZoomScope>('valley');
  const [hoverInfo, setHoverInfo] = useState<{ text: string; landmark: Landmark | null; worldPin: WorldRealmPin | null } | null>(null);
  const [telemetry, setTelemetry] = useState({ x: 0, z: 0, alt: 0, hdg: 'S 180°' });

  const MAP_CSS_SIZE = 212;
  const worldHalf = scope === 'ring' ? 840 : scope === 'valley' ? 1780 : WORLD_HALF_M;
  const worldCenterX = scope === 'world' ? WORLD_CENTER_M_X : 0;
  const worldCenterZ = scope === 'world' ? WORLD_CENTER_M_Z : 0;

  // Toggle minimap with 'M' key in Explore Mode
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.code !== 'KeyM' || e.metaKey || e.ctrlKey || e.altKey) return;
      const tag = (e.target as HTMLElement | null)?.tagName;
      if (tag === 'INPUT' || tag === 'SELECT' || tag === 'TEXTAREA') return;
      setCollapsed((v) => !v);
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, []);

  // Pre-bake static terrain/world cartography whenever zoom scope or army count changes
  useEffect(() => {
    if (collapsed) return;
    const dpr = Math.min(2, window.devicePixelRatio || 1);
    const pxSize = Math.round(MAP_CSS_SIZE * dpr);
    let off = baseLayerRef.current;
    if (!off) {
      off = document.createElement('canvas');
      baseLayerRef.current = off;
    }
    off.width = pxSize;
    off.height = pxSize;
    if (scope === 'world') {
      paintWorldCartography(off, MAP_CSS_SIZE);
    } else {
      paintStaticCartography(off, MAP_CSS_SIZE, worldHalf, armyCount);
    }
  }, [collapsed, scope, worldHalf, armyCount]);

  const screenToWorld = useCallback(
    (clientX: number, clientY: number): [number, number] | null => {
      const el = canvasRef.current;
      if (!el) return null;
      const rect = el.getBoundingClientRect();
      const nx = (clientX - rect.left) / rect.width - 0.5;
      const ny = (clientY - rect.top) / rect.height - 0.5;
      return [worldCenterX + nx * worldHalf * 2, worldCenterZ + ny * worldHalf * 2];
    },
    [worldCenterX, worldCenterZ, worldHalf],
  );

  const findLandmarkAt = useCallback(
    (wx: number, wz: number): Landmark | null => {
      if (scope === 'world') return null;
      const hitWorldR = worldHalf * 0.088;
      let best: Landmark | null = null;
      let bestD = hitWorldR;
      for (const lm of LANDMARKS) {
        if (Math.abs(lm.x) > worldHalf * 0.96 || Math.abs(lm.z) > worldHalf * 0.96) continue;
        const d = Math.hypot(lm.x - wx, lm.z - wz);
        if (d < bestD) {
          bestD = d;
          best = lm;
        }
      }
      return best;
    },
    [scope, worldHalf],
  );

  const findWorldPinAt = useCallback(
    (wx: number, wz: number): WorldRealmPin | null => {
      if (scope !== 'world') return null;
      const hitWorldR = WORLD_HALF_M * 0.095;
      let best: WorldRealmPin | null = null;
      let bestD = hitWorldR;
      for (const pin of WORLD_REALM_PINS) {
        const d = Math.hypot(pin.x - wx, pin.z - wz);
        if (d < bestD) {
          bestD = d;
          best = pin;
        }
      }
      return best;
    },
    [scope],
  );

  const flyToWorldXZ = useCallback(
    (wx: number, wz: number, pivotOnly = false) => {
      const cur = camRef.current ?? getCamera();
      if (pivotOnly && cur) {
        onTeleport([cur.x, cur.y, cur.z], [wx, Math.max(4, cur.y * 0.25), wz], navMode === 'walk' ? 8 : (scope === 'world' ? 180 : 26), navMode);
        return;
      }
      if (scope === 'world') {
        const alt = Math.max(480, Math.min(2600, cur && cur.y > 220 ? cur.y : 1150));
        const fwdX = cur ? cur.dx : 0.4;
        const fwdY = cur ? Math.min(-0.18, cur.dy) : -0.32;
        const fwdZ = cur ? cur.dz : 0.6;
        const lookDist = Math.max(1200, alt * 2.4);
        onTeleport(
          [wx, alt, wz],
          [wx + fwdX * lookDist, Math.max(80, alt + fwdY * lookDist), wz + fwdZ * lookDist],
          Math.max(220, alt * 0.45),
          navMode === 'crow' ? 'crow' : 'fly',
        );
        return;
      }
      const alt = navMode === 'walk'
        ? 1.85
        : Math.max(22, Math.min(340, cur ? cur.y : 85));
      const fwdX = cur ? cur.dx : 0;
      const fwdY = cur ? cur.dy : -0.25;
      const fwdZ = cur ? cur.dz : -1;
      const lookDist = Math.max(40, alt * 1.4);
      const lx = wx + fwdX * lookDist;
      const ly = Math.max(2, alt + fwdY * lookDist);
      const lz = wz + fwdZ * lookDist;
      onTeleport([wx, alt, wz], [lx, ly, lz], navMode === 'walk' ? 8 : Math.max(20, alt * 0.35), navMode);
    },
    [getCamera, navMode, onTeleport, scope],
  );

  const handlePointerDown = useCallback(
    (e: React.PointerEvent<HTMLCanvasElement>) => {
      e.preventDefault();
      e.stopPropagation();
      const hit = screenToWorld(e.clientX, e.clientY);
      if (!hit) return;
      const [wx, wz] = hit;
      if (e.button === 2 || e.shiftKey) {
        flyToWorldXZ(wx, wz, true);
        return;
      }
      if (scope === 'world') {
        const pin = findWorldPinAt(wx, wz);
        if (pin) {
          if (onWorldPlace) {
            onWorldPlace(pin.id);
          } else {
            flyToWorldXZ(pin.x, pin.z, false);
          }
          return;
        }
        draggingRef.current = true;
        e.currentTarget.setPointerCapture(e.pointerId);
        flyToWorldXZ(wx, wz, false);
        return;
      }
      const lm = findLandmarkAt(wx, wz);
      if (lm) {
        onTeleport(lm.camPos, lm.camLook, lm.speed, navMode === 'crow' ? 'crow' : 'fly');
        return;
      }
      draggingRef.current = true;
      e.currentTarget.setPointerCapture(e.pointerId);
      flyToWorldXZ(wx, wz, false);
    },
    [findLandmarkAt, findWorldPinAt, flyToWorldXZ, navMode, onTeleport, onWorldPlace, scope, screenToWorld],
  );

  const handlePointerMove = useCallback(
    (e: React.PointerEvent<HTMLCanvasElement>) => {
      const hit = screenToWorld(e.clientX, e.clientY);
      if (!hit) return;
      const [wx, wz] = hit;
      if (draggingRef.current) {
        flyToWorldXZ(wx, wz, false);
      }
      if (scope === 'world') {
        const pin = findWorldPinAt(wx, wz);
        if (pin) {
          setHoverInfo({ text: `${pin.label} — Click to travel`, landmark: null, worldPin: pin });
        } else {
          const kmX = Math.round(wx / WORLD_KM_TO_M);
          const kmZ = Math.round(wz / WORLD_KM_TO_M);
          const ew = kmX >= 0 ? `${kmX}E` : `${Math.abs(kmX)}W`;
          const ns = kmZ >= 0 ? `${kmZ}S` : `${Math.abs(kmZ)}N`;
          setHoverInfo({ text: `${ew} · ${ns} km — Click to fly`, landmark: null, worldPin: null });
        }
        return;
      }
      const lm = findLandmarkAt(wx, wz);
      if (lm) {
        setHoverInfo({ text: `${lm.label} — Click to warp`, landmark: lm, worldPin: null });
      } else {
        setHoverInfo({ text: `X ${Math.round(wx)}m · Z ${Math.round(wz)}m`, landmark: null, worldPin: null });
      }
    },
    [findLandmarkAt, findWorldPinAt, flyToWorldXZ, scope, screenToWorld],
  );

  const handlePointerUp = useCallback((e: React.PointerEvent<HTMLCanvasElement>) => {
    if (draggingRef.current) {
      draggingRef.current = false;
      try { e.currentTarget.releasePointerCapture(e.pointerId); } catch { /* ignore */ }
    }
  }, []);

  // 60 FPS live overlay render loop (camera FOV frustum, pulsing furnace cores, landmark beacons)
  useEffect(() => {
    if (collapsed) return;
    let raf = 0;
    let lastTelemetryMs = 0;

    const drawFrame = (nowMs: number) => {
      raf = requestAnimationFrame(drawFrame);
      const canvas = canvasRef.current;
      const base = baseLayerRef.current;
      if (!canvas || !base) return;

      const dpr = Math.min(2, window.devicePixelRatio || 1);
      const pxSize = Math.round(MAP_CSS_SIZE * dpr);
      if (canvas.width !== pxSize || canvas.height !== pxSize) {
        canvas.width = pxSize;
        canvas.height = pxSize;
      }
      const ctx = canvas.getContext('2d');
      if (!ctx) return;

      const scale = pxSize / (worldHalf * 2);
      const cx = pxSize * 0.5;
      const cy = pxSize * 0.5;
      const wxToPx = (wx: number) => cx + (wx - worldCenterX) * scale;
      const wzToPx = (wz: number) => cy + (wz - worldCenterZ) * scale;

      ctx.clearRect(0, 0, pxSize, pxSize);
      ctx.drawImage(base, 0, 0, pxSize, pxSize);

      // Slight night tint wash when exploring at dusk/night
      if (nightFactor > 0.08) {
        ctx.fillStyle = `rgba(6, 12, 26, ${(nightFactor * 0.34).toFixed(3)})`;
        ctx.fillRect(0, 0, pxSize, pxSize);
      }

      const t = nowMs * 0.001;

      if (scope === 'world') {
        // Middle-earth continental pins: pulsing Mount Doom & Barad-dûr + glowing gold Minas Tirith & Isengard
        ctx.font = `600 ${Math.round(7.8 * dpr)}px ui-sans-serif, system-ui, sans-serif`;
        ctx.textAlign = 'center';
        ctx.textBaseline = 'top';

        for (let i = 0; i < WORLD_REALM_PINS.length; i++) {
          const pin = WORLD_REALM_PINS[i];
          const px = wxToPx(pin.x);
          const py = wzToPx(pin.z);
          if (px < 4 || px > pxSize - 4 || py < 4 || py > pxSize - 4) continue;
          const isHovered = hoverInfo?.worldPin?.id === pin.id;

          if (pin.kind === 'volcano' || pin.kind === 'dark-tower') {
            // Pulsing orange/red Mount Doom & Barad-dûr volcanic/Eye beacons
            const pulse = 0.55 + 0.45 * Math.sin(t * 3.2 + (pin.kind === 'dark-tower' ? 1.4 : 0));
            const glowR = (isHovered ? 13.5 : 10.5) * dpr;
            const g = ctx.createRadialGradient(px, py, 0, px, py, glowR);
            g.addColorStop(0, pin.kind === 'volcano' ? `rgba(255, 134, 42, ${0.88 * pulse})` : `rgba(255, 72, 34, ${0.85 * pulse})`);
            g.addColorStop(0.5, `rgba(220, 44, 16, ${0.38 * pulse})`);
            g.addColorStop(1, 'rgba(220, 44, 16, 0)');
            ctx.fillStyle = g;
            ctx.beginPath();
            ctx.arc(px, py, glowR, 0, Math.PI * 2);
            ctx.fill();

            ctx.fillStyle = '#180604';
            ctx.beginPath();
            ctx.arc(px, py, (isHovered ? 4.4 : 3.4) * dpr, 0, Math.PI * 2);
            ctx.fill();
            ctx.fillStyle = pin.kind === 'volcano' ? '#ff9c3b' : '#ff4d2e';
            ctx.beginPath();
            ctx.arc(px, py, (isHovered ? 3.2 : 2.3) * dpr, 0, Math.PI * 2);
            ctx.fill();
          } else if (pin.kind === 'capital') {
            // Glowing gold 4-pointed star markers for Isengard & Minas Tirith
            const pulse = 0.65 + 0.35 * Math.sin(t * 2.2 + i);
            const haloR = (isHovered ? 12.5 : 9.5) * dpr;
            const g = ctx.createRadialGradient(px, py, 0, px, py, haloR);
            g.addColorStop(0, `rgba(248, 214, 130, ${0.65 * pulse})`);
            g.addColorStop(1, 'rgba(248, 214, 130, 0)');
            ctx.fillStyle = g;
            ctx.beginPath();
            ctx.arc(px, py, haloR, 0, Math.PI * 2);
            ctx.fill();

            const rOut = (isHovered ? 6.8 : 5.4) * dpr;
            const rIn = rOut * 0.4;
            ctx.save();
            ctx.translate(px, py);
            ctx.beginPath();
            for (let k = 0; k < 8; k++) {
              const ang = (k * Math.PI) / 4;
              const rad = k % 2 === 0 ? rOut : rIn;
              if (k === 0) ctx.moveTo(Math.cos(ang) * rad, Math.sin(ang) * rad);
              else ctx.lineTo(Math.cos(ang) * rad, Math.sin(ang) * rad);
            }
            ctx.closePath();
            ctx.fillStyle = '#120f08';
            ctx.fill();
            ctx.strokeStyle = isHovered ? '#fff6d6' : '#f4d382';
            ctx.lineWidth = 1.4 * dpr;
            ctx.stroke();
            ctx.restore();
          } else {
            const pinR = (isHovered ? 3.8 : 2.5) * dpr;
            const pinCol =
              pin.kind === 'morgul'
                ? '#98e89e'
                : pin.kind === 'forest'
                  ? '#7ad484'
                  : pin.kind === 'mountain'
                    ? '#c6d2dc'
                    : pin.kind === 'haven'
                      ? '#9ed4f0'
                      : '#dfc07c';
            ctx.fillStyle = '#0a0d12';
            ctx.beginPath();
            ctx.arc(px, py, pinR + 1.0 * dpr, 0, Math.PI * 2);
            ctx.fill();
            ctx.fillStyle = isHovered ? '#fff6d8' : pinCol;
            ctx.beginPath();
            ctx.arc(px, py, pinR, 0, Math.PI * 2);
            ctx.fill();
          }

          if (pin.showLabel || isHovered) {
            const yOff = pin.kind === 'capital' ? 6.2 * dpr : pin.id === 'barad-dur' ? 4.8 * dpr : pin.id === 'mount-doom' ? -11.5 * dpr : 4.2 * dpr;
            ctx.fillStyle = 'rgba(4, 6, 9, 0.90)';
            ctx.fillText(pin.short, px + 0.7 * dpr, py + yOff + 0.6 * dpr);
            ctx.fillStyle = isHovered
              ? '#fff6d8'
              : pin.kind === 'volcano' || pin.kind === 'dark-tower'
                ? '#ffb48a'
                : pin.kind === 'capital'
                  ? '#f5dc99'
                  : 'rgba(226, 218, 198, 0.84)';
            ctx.fillText(pin.short, px, py + yOff);
          }
        }
      } else {
        // 1. Live pulsing forge ember glow inside all 9 excavated cavern pits
        for (let i = 0; i < CAVERN_PITS.length; i++) {
          const pit = CAVERN_PITS[i];
          const px = wxToPx(pit.x);
          const py = wzToPx(pit.z);
          const pulse = 0.62 + 0.38 * Math.sin(t * 2.4 + i * 1.37);
          const glowR = Math.max(4.5 * dpr, pit.rx * scale * 0.95);
          const g = ctx.createRadialGradient(px, py, 0, px, py, glowR);
          g.addColorStop(0, `rgba(255, 146, 52, ${(0.58 + nightFactor * 0.32) * pulse})`);
          g.addColorStop(0.55, `rgba(214, 72, 18, ${(0.24 + nightFactor * 0.22) * pulse})`);
          g.addColorStop(1, 'rgba(214, 72, 18, 0)');
          ctx.fillStyle = g;
          ctx.beginPath();
          ctx.arc(px, py, glowR, 0, Math.PI * 2);
          ctx.fill();
        }

        // 2. Active Ent Siege indicator pulsing near NE Dam & Southern Ring when Ents mode is active
        if (entsActive) {
          const pulse = 0.5 + 0.5 * Math.sin(t * 3.6);
          for (const [ex, ez] of [[DAM_X - 70, DAM_Z + 85], [0, 740]]) {
            const px = wxToPx(ex);
            const py = wzToPx(ez);
            ctx.strokeStyle = `rgba(118, 224, 134, ${0.45 + 0.45 * pulse})`;
            ctx.lineWidth = 1.6 * dpr;
            ctx.beginPath();
            ctx.arc(px, py, (7 + 5 * pulse) * dpr, 0, Math.PI * 2);
            ctx.stroke();
          }
        }

        // 3. Landmark Beacons (Tower of Orthanc diamond star + clickable POI pips)
        ctx.font = `600 ${Math.round(8.5 * dpr)}px ui-sans-serif, system-ui, sans-serif`;
        ctx.textAlign = 'center';
        ctx.textBaseline = 'top';
        for (const lm of LANDMARKS) {
          if (Math.abs(lm.x) > worldHalf * 0.94 || Math.abs(lm.z) > worldHalf * 0.94) continue;
          const px = wxToPx(lm.x);
          const py = wzToPx(lm.z);
          const isHovered = hoverInfo?.landmark?.id === lm.id;

          if (lm.kind === 'tower') {
            // Iconic 4-pointed obsidian/gold Orthanc star emblem at (0, 0)
            const rOut = (isHovered ? 8.5 : 6.8) * dpr;
            const rIn = rOut * 0.38;
            ctx.save();
            ctx.translate(px, py);
            ctx.beginPath();
            for (let k = 0; k < 8; k++) {
              const ang = (k * Math.PI) / 4;
              const rad = k % 2 === 0 ? rOut : rIn;
              if (k === 0) ctx.moveTo(Math.cos(ang) * rad, Math.sin(ang) * rad);
              else ctx.lineTo(Math.cos(ang) * rad, Math.sin(ang) * rad);
            }
            ctx.closePath();
            ctx.fillStyle = '#090b0f';
            ctx.fill();
            ctx.strokeStyle = isHovered ? '#fff0c2' : '#f0cf85';
            ctx.lineWidth = 1.5 * dpr;
            ctx.stroke();
            ctx.restore();
          } else {
            const pinR = (isHovered ? 4.4 : 3.0) * dpr;
            const pinCol =
              lm.kind === 'dam' || lm.kind === 'lake' || lm.kind === 'portcullis'
                ? '#86d2f5'
                : lm.kind === 'pit'
                  ? '#ff9d47'
                  : lm.kind === 'forest'
                    ? '#82d488'
                    : '#f0cf85';
            ctx.fillStyle = '#0c0f14';
            ctx.beginPath();
            ctx.arc(px, py, pinR + 1.2 * dpr, 0, Math.PI * 2);
            ctx.fill();
            ctx.fillStyle = isHovered ? '#fff4d4' : pinCol;
            ctx.beginPath();
            ctx.arc(px, py, pinR, 0, Math.PI * 2);
            ctx.fill();
          }

          // Crisp subtle micro-label under key landmarks (uncluttered per zoom scope!)
          const showLabel =
            isHovered ||
            lm.kind === 'tower' ||
            lm.kind === 'gate' ||
            lm.kind === 'dam' ||
            lm.kind === 'lake' ||
            lm.kind === 'forest' ||
            (scope === 'ring' && (lm.kind === 'pit' || lm.kind === 'army' || lm.kind === 'portcullis'));
          if (showLabel) {
            ctx.fillStyle = 'rgba(5, 7, 10, 0.88)';
            ctx.fillText(lm.short, px + dpr * 0.7, py + (lm.kind === 'tower' ? 8.5 : 5.2) * dpr);
            ctx.fillStyle = isHovered ? '#fff4d4' : 'rgba(232, 220, 194, 0.86)';
            ctx.fillText(lm.short, px, py + (lm.kind === 'tower' ? 8.0 : 4.6) * dpr);
          }
        }
      }

      // 4. Live Camera Position + Exact FOV Frustum Cone + Ground Sightline Target
      const cam = getCamera();
      camRef.current = cam;
      if (cam && Number.isFinite(cam.x) && Number.isFinite(cam.y) && Number.isFinite(cam.z)) {
        const relX = cam.x - worldCenterX;
        const relZ = cam.z - worldCenterZ;
        const clampedX = worldCenterX + Math.max(-worldHalf * 0.96, Math.min(worldHalf * 0.96, relX));
        const clampedZ = worldCenterZ + Math.max(-worldHalf * 0.96, Math.min(worldHalf * 0.96, relZ));
        const camPx = wxToPx(clampedX);
        const camPy = wzToPx(clampedZ);
        const outOfBounds = Math.abs(relX) > worldHalf * 0.96 || Math.abs(relZ) > worldHalf * 0.96;

        const horizLen = Math.hypot(cam.dx, cam.dz);
        const yaw = horizLen > 1e-4 ? Math.atan2(cam.dz, cam.dx) : -Math.PI * 0.5;
        const vFovRad = (cam.fov * Math.PI) / 180;
        const hFovRad = 2 * Math.atan(Math.tan(vFovRad * 0.5) * cam.aspect);
        const halfFov = Math.max(0.24, Math.min(1.05, hFovRad * 0.5));

        // Frustum cone reach scales naturally with altitude (and stays crisp on continental World view)
        const conePx = scope === 'world'
          ? Math.max(24 * dpr, Math.min(54 * dpr, (26 + Math.min(Math.max(0, cam.y), 4000) * 0.0065) * dpr))
          : Math.max(145, Math.min(worldHalf * 0.62, 165 + cam.y * 2.15)) * scale;

        ctx.save();
        ctx.translate(camPx, camPy);
        ctx.rotate(yaw);

        // Translucent gilded-gold RTS vision wedge
        const coneGrad = ctx.createRadialGradient(0, 0, 2 * dpr, 0, 0, conePx);
        coneGrad.addColorStop(0, 'rgba(255, 224, 142, 0.54)');
        coneGrad.addColorStop(0.52, 'rgba(226, 182, 92, 0.24)');
        coneGrad.addColorStop(1, 'rgba(226, 182, 92, 0.02)');
        ctx.beginPath();
        ctx.moveTo(0, 0);
        ctx.arc(0, 0, conePx, -halfFov, halfFov);
        ctx.closePath();
        ctx.fillStyle = coneGrad;
        ctx.fill();

        // Crisp frustum edge rays
        ctx.strokeStyle = 'rgba(255, 232, 164, 0.62)';
        ctx.lineWidth = 1.15 * dpr;
        ctx.beginPath();
        ctx.moveTo(0, 0);
        ctx.lineTo(Math.cos(-halfFov) * conePx, Math.sin(-halfFov) * conePx);
        ctx.moveTo(0, 0);
        ctx.lineTo(Math.cos(halfFov) * conePx, Math.sin(halfFov) * conePx);
        ctx.stroke();

        // Glowing outer ring around camera dot
        const ringPulse = 0.5 + 0.5 * Math.sin(t * 4.2);
        ctx.strokeStyle = `rgba(255, 232, 162, ${0.4 + 0.45 * ringPulse})`;
        ctx.lineWidth = 1.3 * dpr;
        ctx.beginPath();
        ctx.arc(0, 0, (6.2 + ringPulse * 2.4) * dpr, 0, Math.PI * 2);
        ctx.stroke();

        // Forged gold directional camera arrowhead
        ctx.beginPath();
        ctx.moveTo(7.4 * dpr, 0);
        ctx.lineTo(-4.8 * dpr, -4.4 * dpr);
        ctx.lineTo(-2.2 * dpr, 0);
        ctx.lineTo(-4.8 * dpr, 4.4 * dpr);
        ctx.closePath();
        ctx.fillStyle = outOfBounds ? '#ff8b5c' : '#fff2c2';
        ctx.fill();
        ctx.strokeStyle = '#181105';
        ctx.lineWidth = 1.3 * dpr;
        ctx.stroke();
        ctx.restore();

        // Ground-plane sightline target pip when camera looks downward at local terrain
        if (scope !== 'world' && cam.dy < -0.05 && cam.y > 4) {
          const hitT = Math.min(worldHalf * 1.4, cam.y / -cam.dy);
          const gx = cam.x + cam.dx * hitT;
          const gz = cam.z + cam.dz * hitT;
          if (Math.abs(gx - worldCenterX) < worldHalf * 0.96 && Math.abs(gz - worldCenterZ) < worldHalf * 0.96) {
            const gpx = wxToPx(gx);
            const gpy = wzToPx(gz);
            ctx.strokeStyle = 'rgba(255, 240, 190, 0.72)';
            ctx.lineWidth = 1.1 * dpr;
            const cr = 3.6 * dpr;
            ctx.beginPath();
            ctx.moveTo(gpx - cr, gpy);
            ctx.lineTo(gpx + cr, gpy);
            ctx.moveTo(gpx, gpy - cr);
            ctx.lineTo(gpx, gpy + cr);
            ctx.stroke();
          }
        }

        // Throttle React HUD coordinate text updates & auto-scope transitions to ~10 Hz
        if (nowMs - lastTelemetryMs > 100) {
          lastTelemetryMs = nowMs;
          const distFromIsengard = Math.hypot(cam.x, cam.z);
          if (distFromIsengard > AUTO_WORLD_THRESHOLD_M && !wasOutsideIsengardRef.current) {
            wasOutsideIsengardRef.current = true;
            setScope('world');
          } else if (distFromIsengard < 2200 && wasOutsideIsengardRef.current) {
            wasOutsideIsengardRef.current = false;
          }
          setTelemetry({
            x: Math.round(cam.x),
            z: Math.round(cam.z),
            alt: Math.round(cam.y),
            hdg: compassHeading(cam.dx, cam.dz),
          });
        }
      }
    };

    raf = requestAnimationFrame(drawFrame);
    return () => cancelAnimationFrame(raf);
  }, [collapsed, entsActive, getCamera, hoverInfo, nightFactor, scope, worldCenterX, worldCenterZ, worldHalf]);

  if (collapsed) {
    return (
      <button
        type="button"
        className={`${styles.minimapCollapsedBtn} ${styles.obsidianPanel}`}
        onClick={() => setCollapsed(false)}
        title="Show Isengard Tactical Map (M)"
      >
        <span className={styles.minimapDiamond} aria-hidden="true">◆</span>
        <span>Map (M)</span>
      </button>
    );
  }

  return (
    <aside className={`${styles.minimapDock} ${styles.obsidianPanel}`} aria-label={scope === 'world' ? 'Middle-earth continental tactical minimap' : 'Isengard tactical minimap'}>
      <div className={styles.minimapHeader}>
        <div className={styles.minimapTitleRow}>
          <span className={styles.minimapDiamond} aria-hidden="true">◆</span>
          <span className={styles.minimapTitle}>{scope === 'world' ? 'WORLD' : 'ISENGARD'}</span>
        </div>
        <div className={styles.minimapControls}>
          <button
            type="button"
            className={`${styles.minimapPill} ${scope === 'ring' ? styles.minimapPillOn : ''}`}
            style={{ padding: '2px 5px', fontSize: '9px' }}
            onClick={() => setScope('ring')}
            title="Zoom to Ring of Isengard"
          >
            Ring
          </button>
          <button
            type="button"
            className={`${styles.minimapPill} ${scope === 'valley' ? styles.minimapPillOn : ''}`}
            style={{ padding: '2px 5px', fontSize: '9px' }}
            onClick={() => setScope('valley')}
            title="Zoom to full Nan Curunír Valley & Dam"
          >
            Valley
          </button>
          <button
            type="button"
            className={`${styles.minimapPill} ${scope === 'world' ? styles.minimapPillOn : ''}`}
            style={{ padding: '2px 5px', fontSize: '9px' }}
            onClick={() => setScope('world')}
            title="Middle-earth continental tactical map"
          >
            World
          </button>
          <button
            type="button"
            className={styles.minimapIconBtn}
            onClick={() => setCollapsed(true)}
            title="Minimize Map (M)"
            aria-label="Minimize Map"
          >
            −
          </button>
        </div>
      </div>

      <div className={styles.minimapFrame}>
        <span className={`${styles.compassCardinal} ${styles.compassN}`}>N</span>
        <span className={`${styles.compassCardinal} ${styles.compassS}`}>S</span>
        <span className={`${styles.compassCardinal} ${styles.compassW}`}>W</span>
        <span className={`${styles.compassCardinal} ${styles.compassE}`}>E</span>

        <canvas
          ref={canvasRef}
          className={styles.minimapCanvas}
          width={MAP_CSS_SIZE * 2}
          height={MAP_CSS_SIZE * 2}
          onPointerDown={handlePointerDown}
          onPointerMove={handlePointerMove}
          onPointerUp={handlePointerUp}
          onPointerCancel={handlePointerUp}
          onPointerLeave={() => {
            draggingRef.current = false;
            setHoverInfo(null);
          }}
          onContextMenu={(e) => e.preventDefault()}
        />

        {hoverInfo && <div className={styles.minimapTooltip}>{hoverInfo.text}</div>}
      </div>

      <div className={styles.minimapFooter}>
        <span className={styles.minimapCoord}>
          {scope === 'world'
            ? (() => {
                const kmX = Math.round(telemetry.x / WORLD_KM_TO_M);
                const kmZ = Math.round(telemetry.z / WORLD_KM_TO_M);
                return `${Math.abs(kmX)}${kmX >= 0 ? 'E' : 'W'}, ${Math.abs(kmZ)}${kmZ >= 0 ? 'S' : 'N'} km`;
              })()
            : `${telemetry.x}, ${telemetry.z}`}
        </span>
        <span className={styles.minimapMeta}>
          ALT {telemetry.alt >= 2000 ? `${(telemetry.alt / 1000).toFixed(1)}km` : `${telemetry.alt}m`} · {telemetry.hdg}
        </span>
      </div>
      <div className={styles.minimapHint}>
        {scope === 'world'
          ? 'Click Pin/Map: Travel · Shift/R-Click: Look · M: Hide'
          : 'Click/Drag: Move · Shift/R-Click: Look · M: Hide'}
      </div>
    </aside>
  );
}
