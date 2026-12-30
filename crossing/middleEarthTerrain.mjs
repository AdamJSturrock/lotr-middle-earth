// Pure-JS cinema-scale Middle-earth terrain evaluator, destination registry,
// and T-junction-free concentric clipmap chunk builder.
// Horizontal compression: 1 atlas km = 220 meters (~4.55x cinema scale),
// paired with extreme alpine amplification (2,400m - 4,200m ranges) so
// Isengard, Helm's Deep, Minas Tirith, Osgiliath, Ephel Duath, Mount Doom,
// and Barad-dur compose into authentic Peter Jackson establishing vistas.

import { lowlandTint } from './atlasLowlands.mjs';
import { relief, noise } from './atlasRelief.mjs';
import { FOREST_GOLD, MIRK, forestBiome, canopyTone } from './atlasWoodlands.mjs';
import { sample as atlasSample } from './atlasTerrain.mjs';
import { places as corePlaces, extraPlaces } from './atlasPlaces.mjs';
import { rivers, lakes } from './atlasWaters.mjs';
import { roads } from './atlasRoads.mjs';

const atlasPlaces = [...corePlaces, ...extraPlaces];
const { abs, min, max, hypot, sqrt, pow, floor, ceil, log2, exp } = Math;

export const WORLD_KM_TO_M = 220;
export const NEAR_TERRAIN_STEP = 24;
export const SEA_LEVEL_M = -135.0;
export const ISENGARD_ATLAS_Y = 0.29;

// Re-export atlas geography data for downstream waterways/road/label overlays.
export { relief, noise, atlasPlaces, rivers, lakes, roads };

function clamp(v, lo = 0, hi = 1) {
  return v < lo ? lo : v > hi ? hi : v;
}

function smooth(a, b, t) {
  const u = clamp((t - a) / (b - a), 0, 1);
  return u * u * (3 - 2 * u);
}

function lerp(a, b, t) {
  return a + (b - a) * t;
}

export function atlasToWorld(ax, az) {
  return { x: ax * WORLD_KM_TO_M, z: az * WORLD_KM_TO_M };
}

export function worldToAtlas(wx, wz) {
  return { ax: wx / WORLD_KM_TO_M, az: wz / WORLD_KM_TO_M };
}

// Calibrated lowland datum:
// - Ocean surface (atlas 0.00 km) -> EXACT -135.0 m
// - Isengard basin (atlas 0.29 km) -> EXACT 0.0 m
// - Inland plains (Pelennor, Rohan, Shire, Eriador) sit gently in -60m .. +120m
//   with C^1 continuity across all land elevations >= 0.
const LOWLAND_UPPER_SLOPE = 0.55 * (-SEA_LEVEL_M / ISENGARD_ATLAS_Y); // ~256.0345 m / atlas_km

export function lowlandToMeters(km) {
  if (km <= 0) {
    return SEA_LEVEL_M + max(-420, km * 145.0);
  }
  if (km <= ISENGARD_ATLAS_Y) {
    const u = km / ISENGARD_ATLAS_Y;
    return SEA_LEVEL_M * (1 - (1.45 * u - 0.45 * u * u));
  }
  return (km - ISENGARD_ATLAS_Y) * LOWLAND_UPPER_SLOPE;
}

// Landmark coordinates in unified world meters and calibrated dry terrace heights.
const MT_X = 464 * WORLD_KM_TO_M;   // 102,080 m
const MT_Z = 282 * WORLD_KM_TO_M;   //  62,040 m
const Y_MINAS_TIRITH = -55.0;

const OSG_X = 491 * WORLD_KM_TO_M;  // 108,020 m
const OSG_Z = 274 * WORLD_KM_TO_M;  //  60,280 m
const Y_OSG_WATER = lowlandToMeters(0.048); // ~ -104.3 m
const Y_OSG_BANK = Y_OSG_WATER + 7.0;       // ~  -97.3 m
// Measured local Anduin unit normal at Osgiliath (tangent = [0.6345, 0.7729]).
const OSG_RIVER_NX = -0.7729;
const OSG_RIVER_NZ = 0.6345;
const OSG_HALF_WIDTH = 160.0; // 320 m full Anduin water channel

const DOOM_X = 620 * WORLD_KM_TO_M; // 136,400 m
const DOOM_Z = 259 * WORLD_KM_TO_M; //  56,980 m

const BD_X = 667 * WORLD_KM_TO_M;   // 146,740 m
const BD_Z = 272 * WORLD_KM_TO_M;   //  59,840 m
const Y_BARAD_DUR = 680.0;

const HD_X = 5 * WORLD_KM_TO_M;     //   1,100 m
const HD_Z = 72 * WORLD_KM_TO_M;    //  15,840 m
const Y_HELMS_DEEP = 24.0;

const ED_X = 151 * WORLD_KM_TO_M;   //  33,220 m
const ED_Z = 118 * WORLD_KM_TO_M;   //  25,960 m
const Y_EDORAS_BASE = lowlandToMeters(0.32); // ~ +7.7 m
const Y_EDORAS_CREST = 74.0;

const EREBOR_X = 476 * WORLD_KM_TO_M;  //  104,720 m
const EREBOR_Z = -831 * WORLD_KM_TO_M; // -182,820 m

export const LANDMARK_TERRACES = Object.freeze({
  isengard: { x: 0, z: 0, y: 0.0, radius: 1900 },
  minasTirith: { x: MT_X, z: MT_Z, y: Y_MINAS_TIRITH, radius: 480 },
  osgiliath: { x: OSG_X, z: OSG_Z, y: Y_OSG_BANK, waterY: Y_OSG_WATER, radius: 550, channelWidth: OSG_HALF_WIDTH * 2, eastX: -OSG_RIVER_NX, eastZ: -OSG_RIVER_NZ },
  baradDur: { x: BD_X, z: BD_Z, y: Y_BARAD_DUR, radius: 480 },
  helmsDeep: { x: HD_X, z: HD_Z, y: Y_HELMS_DEEP, radius: 420 },
  edoras: { x: ED_X, z: ED_Z, y: Y_EDORAS_CREST, baseY: Y_EDORAS_BASE, radius: 320 },
  mountDoom: { x: DOOM_X, z: DOOM_Z, peakY: 3150, rimRadius: 310, baseRadius: 3900 },
  erebor: { x: EREBOR_X, z: EREBOR_Z, peakY: 3420, baseRadius: 4600 },
});

// Multi-octave ridged knife-edge alpine crag generator (zero allocations).
function ridgedCrags(ax, az) {
  const r1 = 1 - abs(noise(ax * 0.22 + 17.3, az * 0.22 - 41.7));
  const r2 = 1 - abs(noise(ax * 0.62 - 33.1 + 0.42 * r1, az * 0.62 + 19.4));
  const r3 = 1 - abs(noise(ax * 1.72 + 7.2, az * 1.72 - 28.9 + 0.36 * r2));
  const r4 = 1 - abs(noise(ax * 4.10 - 19.8 + 0.28 * r3, az * 4.10 + 31.5));
  return r1 * r1 * 0.44 + r2 * r2 * 0.29 + r3 * r3 * 0.18 + r4 * r4 * 0.09;
}

/** Height where lying snow begins, in metres, at atlas latitude `az`. Sharp crags hold it lower. */
export function snowLineAt(az, crag = 0.35) {
  return 1520 + az * 0.45 - (crag - 0.35) * 340 - 880 * smooth(-950, -1350, az);
}

// Reusable scratch struct for single-threaded terrain sampling.
const _atlasTmp = { height: 0, water: -1, wet: 0, isWater: false, y: 0, forest: 0 };

/**
 * Sample cinema-scale Middle-earth terrain at world-meter coordinates (wx, wz).
 * Populates and returns `out`:
 *   { y, height, waterY, isWater, forest, ash, snow, rock, meadow, wet }
 */
export function sampleMiddleEarth(wx, wz, out = {}) {
  const ax = wx / WORLD_KM_TO_M;
  const az = wz / WORLD_KM_TO_M;

  atlasSample(ax, az, _atlasTmp);

  const rawH = _atlasTmp.height;
  const rawY = _atlasTmp.y;
  const rawWater = _atlasTmp.water;
  let isWater = _atlasTmp.isWater;
  let wet = _atlasTmp.wet;
  let forest = _atlasTmp.forest;

  // 1. Base lowland datum + extreme alpine amplification for rawY > 0.32 km.
  let h = lowlandToMeters(rawH);
  let waterY = rawWater > -1 ? lowlandToMeters(rawWater) : SEA_LEVEL_M;

  const rawAbove = max(0, rawH - 0.32);
  let cragVal = 0.22;
  let cragWeight = 0;

  if (rawAbove > 0) {
    const onset = smooth(0.06, 0.58, rawAbove);
    // Soft saturation above rawAbove = 1.9 keeps Misty Mountains in 2,800..4,200 m,
    // White Mountains in 2,600..3,600 m, and Ephel Duath in 2,400..3,200 m.
    const alpineGain = 675 - 110 * smooth(1.8, 3.8, rawAbove);
    let alpineM = rawAbove * alpineGain * onset;

    // Dramatic sheer Mindolluin cliff shoulder directly west of Minas Tirith.
    if (ax > 442 && ax < 464 && az > 270 && az < 294) {
      const mWin = smooth(442, 452, ax) * (1 - smooth(461.2, 463.8, ax))
        * smooth(270, 277, az) * (1 - smooth(287, 294, az));
      alpineM *= 1 + 0.45 * mWin;
    }

    // Crisp multi-octave ridged knife-edge crags on mountain flanks and spines.
    cragWeight = smooth(0.08, 1.15, rawAbove);
    let cragM = 0;
    if (cragWeight > 0) {
      cragVal = ridgedCrags(ax, az);
      cragM = (cragVal - 0.24) * 485 * cragWeight;
    }

    h += alpineM + cragM;

    // If a mountain river sits above 0.32, lift its water stage smoothly with terrain
    // so alpine tarns (Mirrormere, Bruinen, etc.) remain seated in their valleys.
    if (rawWater > 0.32) {
      const wAbove = rawWater - 0.32;
      const wOnset = smooth(0.06, 0.58, wAbove);
      const wGain = 675 - 110 * smooth(1.8, 3.8, wAbove);
      waterY += wAbove * wGain * wOnset;
    }
  }

  // 2. Ephel Duath serrated obsidian wall + dramatic Minas Morgul / Cirith Ungol pass
  //    so Mount Doom looms unmistakably above the black mountain wall from Minas Tirith!
  if (ax > 512 && ax < 572 && az > 208 && az < 362) {
    const passCenterZ = 277.5 + (ax - 538) * 0.42;
    const dzPass = abs(az - passCenterZ);
    const passX = smooth(514, 526, ax) * (1 - smooth(554, 568, ax));
    const passZ = 1 - smooth(5.5, 19.5, dzPass);
    const passMask = passX * passZ;
    if (passMask > 0 && h > 420) {
      // Compress the Ephel Duath ridge inside the Morgul Pass down to a rugged
      // 720-1,050m saddle so Mount Doom (3,150m) rises prominently above it.
      const saddleTarget = 560 + (h - 420) * 0.22;
      h = lerp(h, saddleTarget, passMask * 0.92);
    } else if (rawAbove > 0.55) {
      // Crisp serrated obsidian teeth along the northern and southern black walls.
      const wallMask = smooth(516, 530, ax) * (1 - smooth(558, 570, ax))
        * smooth(14, 24, dzPass);
      h += wallMask * (cragVal - 0.22) * 210;
    }
  }

  // 3. Southern Misty Mountains / Methedras dramatic steep backdrop behind Isengard.
  if (wx > -14000 && wx < 12000 && wz < -1800 && wz > -26000) {
    const backMask = (1 - smooth(5000, 13000, abs(wx + 1200)))
      * smooth(-1900, -5200, wz) * (1 - smooth(-21000, -25500, wz));
    if (backMask > 0 && rawAbove > 0.2) {
      h += backMask * smooth(0.2, 1.4, rawAbove) * (260 + 180 * cragVal);
    }
  }

  // 3b. Mount Mindolluin towering vertical cliff buttress directly behind Minas Tirith
  //     (dx = wx - 102080 < -180m, rising steeply over dx in [-180..-2600m], |dz| < 2400m
  //      into jagged rocky snow-dusted peaks +1,600..+2,650m while keeping the flat city
  //      pad r < 340m and eastern Pelennor dx > 0 completely clean).
  let mindolluinMask = 0;
  let mindolluinSnow = 0;
  if (wx < MT_X - 180 && wx > MT_X - 5400 && abs(wz - MT_Z) < 3100) {
    const dx = wx - MT_X; // negative west of Minas Tirith
    const dz = wz - MT_Z;
    const westDist = -dx;
    const r = sqrt(dx * dx + dz * dz);

    const padClear = smooth(335, 455, r);
    const eastFace = smooth(180, 1180, westDist);
    const steepProfile = pow(eastFace, 0.72);
    const westFade = 1 - smooth(2450, 5200, westDist);
    // Broad alpine buttress spanning |dz| < 2400m with subtle NW ridge framing the 3/4 vista.
    const zShift = dz + 140 * smooth(400, 2000, westDist);
    const zSpread = 1 - smooth(1250, 2950, abs(zShift));
    const coreZ = 1 - smooth(420, 2250, abs(dz));

    const envelope = padClear * westFade * zSpread;
    if (envelope > 0) {
      const mCrag1 = 1 - abs(noise(wx * 0.00082 + 11.7, wz * 0.00082 - 23.4));
      const mCrag2 = 1 - abs(noise(wx * 0.00215 - 7.3 + 0.35 * mCrag1, wz * 0.00215 + 14.8));
      const mCrag3 = 1 - abs(noise(wx * 0.00520 + 29.1, wz * 0.00520 - 18.6));
      const ridgeCrease = mCrag1 * mCrag1 * 0.48 + mCrag2 * mCrag2 * 0.34 + mCrag3 * mCrag3 * 0.18;

      // Iconic Mindolluin summit spire directly behind the Citadel + flanking alpine horns.
      const mainSpire = exp(-((westDist - 1550) * (westDist - 1550) / (950 * 950)
        + (dz + 160) * (dz + 160) / (1050 * 1050)));
      const northHorn = exp(-((westDist - 2100) * (westDist - 2100) / (1100 * 1100)
        + (dz + 1150) * (dz + 1150) / (920 * 920)));
      const southHorn = exp(-((westDist - 1850) * (westDist - 1850) / (1000 * 1000)
        + (dz - 980) * (dz - 980) / (920 * 920)));
      const peakShape = clamp(mainSpire + northHorn * 0.88 + southHorn * 0.78, 0, 1.25);

      const baseCliff = (1280 + 420 * coreZ) * steepProfile;
      const spireRise = 560 * peakShape * smooth(360, 1100, westDist);
      const jaggedDetail = (ridgeCrease - 0.24) * 520 * smooth(280, 900, westDist);
      const mindolluinH = Y_MINAS_TIRITH + envelope * (baseCliff + spireRise + jaggedDetail);

      // Blend cleanly to mindolluinH in the core buttress so peaks stay in +1,600..+2,650m
      // and merge organically into the White Mountains to the west.
      const lift = lerp(max(h, mindolluinH), mindolluinH, smooth(340, 850, westDist) * (1 - smooth(2100, 3400, westDist)) * 0.72);
      h = lerp(h, lift, clamp(envelope * 1.15, 0, 1));
      cragVal = max(cragVal, ridgeCrease * envelope);

      mindolluinMask = clamp(envelope * smooth(180, 520, westDist), 0, 1);
      mindolluinSnow = clamp(envelope * smooth(1520, 2240, h) * (0.65 + 0.35 * ridgeCrease), 0, 1);
      if (mindolluinMask > 0.15) {
        isWater = false;
        wet = 0;
        forest *= 1 - mindolluinMask * 0.92;
      }
    }
  }

  // 3c. Helm's Deep dramatic steep White Mountains rocky horseshoe canyon
  //     (Helm's Dike & Deeping-coomb) wrapping closely around West, South, and East
  //     flanks (r in [260..2200m]), leaving the narrow North approach gorge open.
  let helmsCanyonMask = 0;
  if (abs(wx - HD_X) < 2900 && abs(wz - HD_Z) < 2900) {
    const dx = wx - HD_X;
    const dz = wz - HD_Z;
    const r = sqrt(dx * dx + dz * dz);
    if (r > 235 && r < 2850) {
      const invR = 1 / r;
      const ux = dx * invR;
      const uz = dz * invR;
      // Leave North approach gorge (uz < -0.66, including camera at (-480, -920)) completely open.
      const canyonArc = smooth(-0.66, -0.10, uz);
      const southBoost = smooth(0.10, 0.88, uz);
      const wallRise = pow(smooth(245, 860, r), 0.56);
      const outerFade = 1 - smooth(1950, 2820, r);
      const mask = canyonArc * outerFade * smooth(240, 310, r);

      if (mask > 0) {
        const hCrag1 = 1 - abs(noise(wx * 0.00145 + 5.2, wz * 0.00145 - 11.8));
        const hCrag2 = 1 - abs(noise(wx * 0.00360 - 17.4 + 0.35 * hCrag1, wz * 0.00360 + 8.9));
        const hCrag3 = 1 - abs(noise(ux * 6.5 + 3.1, uz * 6.5 - 4.7));
        const canyonCrag = hCrag1 * hCrag1 * 0.48 + hCrag2 * hCrag2 * 0.34 + hCrag3 * hCrag3 * 0.18;

        // Flanking West/East walls rise sharply +650..+1,180m; southern Deeping-coomb
        // backwall soars +1,100..+1,450m in craggy alpine limestone/slate cliffs.
        // Flute the limestone apron as well as the crest. With a circular
        // rim and constant climb the north face read as a smooth retaining wall.
        const ribs = 1 - abs(noise(wx * .0031 + 3.7, wz * .0013 + hCrag1 * .36));
        const flutes = (ribs * ribs - .55) * 190 + (hCrag3 - .6) * 95;
        const cliffHeight = (940 + 360 * southBoost) * wallRise
          + ((canyonCrag - 0.42) * 415 + flutes) * smooth(280, 680, r);
        const gorgeH = Y_HELMS_DEEP + cliffHeight * canyonArc * outerFade;
        const lifted = max(h, gorgeH);
        h = lerp(h, lifted, clamp(mask * 1.15, 0, 1));
        cragVal = max(cragVal, canyonCrag * mask);

        helmsCanyonMask = clamp(mask * smooth(255, 420, r), 0, 1);
        if (helmsCanyonMask > 0.15) {
          isWater = false;
          wet = 0;
          forest *= 1 - helmsCanyonMask * 0.94;
        }
      } else if (uz < -0.66 && r < 1650) {
        // Keep the narrow North approach gorge floor (Helm's Dike) gently incised
        // so the establishing camera looks cleanly down the valley into the chasm.
        const valleyW = (1 - smooth(-0.82, -0.66, uz)) * (1 - smooth(1050, 1650, r));
        const floorCap = Y_HELMS_DEEP + 78 * smooth(360, 1250, r);
        if (h > floorCap) {
          h = lerp(h, floorCap, valleyW * 0.72);
        }
      }
    }
  }

  // 4. Mount Doom (Orodruin at ax=620, az=259): steep fluted ~3,150m volcanic cone
  //    with a real sunken molten crater caldera at the summit.
  let doomCaldera = 0;
  let doomMask = 0;
  if (abs(wx - DOOM_X) < 4600 && abs(wz - DOOM_Z) < 4600) {
    const dx = wx - DOOM_X;
    const dz = wz - DOOM_Z;
    const d = sqrt(dx * dx + dz * dz);
    if (d < 4500) {
      doomMask = 1 - smooth(3400, 4500, d);
      const invR = 1 / max(90, d);
      const nx = dx * invR;
      const nz = dz * invR;
      const flute = noise(nx * 5.2 + 12.1, nz * 5.2 - 7.3) * 0.52
        + noise(nx * 11.4 - 4.7, nz * 11.4 + 19.2) * 0.30
        + (1 - abs(noise(nx * 15.8 + 3.7, nz * 15.8 - 12.1)) - 0.5) * 0.36;
      const fluteMask = smooth(180, 780, d) * (1 - smooth(2500, 4200, d));
      const detail = noise(wx * 0.0028 + 5, wz * 0.0028 - 9) * 0.60
        + (1 - abs(noise(wx * 0.0085 - 11, wz * 0.0085 + 14)) - 0.5) * 0.55;
      const rimR = 310 + 36 * noise(nx * 2.8 + 6.0, nz * 2.8 - 3.0);
      const outerSpan = 3950 - rimR;
      const u = clamp(1 - max(0, d - rimR) / outerSpan, 0, 1);
      // Steep concave-fluted stratovolcano profile reaching ~3,150 m at the rim.
      const gorgorothBase = 115 + 22 * detail;
      const coneRise = pow(u, 1.48) * (3045 + 220 * flute * fluteMask + 95 * detail);
      // Deep sunken molten crater caldera dropping ~560 m inside the rim.
      const craterDrop = 560 * smooth(rimR * 1.05, rimR * 0.24, d);
      const volcanoH = gorgorothBase + coneRise - craterDrop;
      h = lerp(h, volcanoH, doomMask);
      doomCaldera = smooth(rimR * 0.92, rimR * 0.35, d);
      if (doomMask > 0.15) {
        isWater = false;
        wet = 0;
        forest = 0;
      }
    }
  }

  // 5. Barad-dur spur (ax=667, az=272): dramatic jagged ~680m dark obsidian crag
  //    topped by a level r < 480m foundation plateau.
  let baradMask = 0;
  if (abs(wx - BD_X) < 2800 && abs(wz - BD_Z) < 2800) {
    const dx = wx - BD_X;
    const dz = wz - BD_Z;
    const d = sqrt(dx * dx + dz * dz);
    if (d < 2700) {
      baradMask = 1 - smooth(1750, 2700, d);
      const invR = 1 / max(80, d);
      const nx = dx * invR;
      const nz = dz * invR;
      const tooth = (1 - abs(noise(nx * 4.5 + 3.1, nz * 4.5 - 8.4))) * 0.65
        + (1 - abs(noise(wx * 0.0032 - 7, wz * 0.0032 + 11))) * 0.35;
      const shoulder = 1 - smooth(480, 2150, d);
      const cragH = 120 + (Y_BARAD_DUR - 120) * pow(shoulder, 1.25)
        + (tooth - 0.35) * 165 * smooth(480, 950, d) * (1 - smooth(1650, 2400, d));
      // Blend crag pedestal onto surrounding terrain, keeping higher eastern fins intact.
      const pedestalH = max(h, cragH);
      h = lerp(h, pedestalH, baradMask);
      // Level foundation plateau inside r <= 480 m.
      const flat = 1 - smooth(480, 820, d);
      h = lerp(h, Y_BARAD_DUR, flat);
      if (flat > 0.25 || d < 700) {
        isWater = false;
        wet = 0;
        forest = 0;
      }
    }
  }

  // 6. Lonely Mountain / Erebor (ax=476, az=-831): iconic ~3,400m solitary peak.
  if (abs(wx - EREBOR_X) < 5600 && abs(wz - EREBOR_Z) < 5600) {
    const dx = wx - EREBOR_X;
    const dz = wz - EREBOR_Z;
    const d = sqrt(dx * dx + dz * dz);
    if (d < 5400) {
      const invR = 1 / max(100, d);
      const nx = dx * invR;
      const nz = dz * invR;
      // Six dramatic radiating mountain arms like the classic Lonely Mountain silhouette.
      const spurs = 0.5 + 0.5 * noise(nx * 3.8 + 9.4, nz * 3.8 - 14.2);
      const fine = 1 - abs(noise(wx * 0.0019 + 4.1, wz * 0.0019 - 6.7));
      const u = clamp(1 - d / (4300 + 850 * spurs), 0, 1);
      const ereborH = 95 + pow(u, 1.38) * (3310 + 140 * (fine - 0.4) * smooth(200, 1200, d));
      const blend = 1 - smooth(3200, 5400, d);
      h = lerp(h, ereborH, blend);
      if (d < 2200) {
        isWater = false;
        wet = 0;
        forest *= smooth(1400, 2600, d);
      }
    }
  }

  // 7. Flat landmark foundation terraces (level & dry at exact meter elevations).

  // A continuous bed sits below the detailed valley. Keep all its triangles
  // at every LOD, including when a coarse ring spans the entire basin.
  let isengardBasin = 0;
  const localEdge = max(abs(wx), abs(wz));
  if (localEdge < 5450) {
    // The headwater spring is at (2733, -4162). Leave room for its banks
    // before the northern slopes join the Methedras ridge.
    const north = smooth(2950, 4250, -wz) * (1 - smooth(800, 2050, abs(wx - 2600)));
    const apron = smooth(2450 + north * 1900, 5330, localEdge);
    const floor = -48 + 36 * smooth(625, 2100, localEdge);
    h = lerp(floor, h, apron);
    isengardBasin = 1 - smooth(900, 2450, localEdge);
    if (apron < .99) {
      isWater = false;
      wet = 0;
      // The detailed grove ends on a radius. A square terrain mask left
      // diagonal valleys bare long after the local trees stopped.
      forest *= smooth(2700, 3800, hypot(wx, wz));
    }
  }

  // 7b. Minas Tirith (102,080, 62,040): r < 340m level dry city pad at Y_MINAS_TIRITH;
  //     eastern Pelennor side (dx > 0) stays cleanly level out to r = 1050m, while the
  //     western Mindolluin cliff buttress rises steeply right behind r = 340m.
  if (abs(wx - MT_X) < 1100 && abs(wz - MT_Z) < 1100) {
    const dx = wx - MT_X;
    const dz = wz - MT_Z;
    const r = sqrt(dx * dx + dz * dz);
    const eastW = smooth(-180, 120, dx);
    const innerR = lerp(340, 480, eastW);
    const outerR = lerp(640, 1050, eastW);
    if (r < outerR) {
      const flat = 1 - smooth(innerR, outerR, r);
      h = lerp(h, Y_MINAS_TIRITH, flat);
      if (r < innerR + 60) {
        isWater = false;
        wet = 0;
        forest = 0;
      }
    }
  }

  // 7c. Osgiliath (108,020, 60,280): r < 550m gently terraced river banks flanking
  //     a 320m-wide Anduin water channel.
  if (abs(wx - OSG_X) < 1200 && abs(wz - OSG_Z) < 1200) {
    const dx = wx - OSG_X;
    const dz = wz - OSG_Z;
    const r = sqrt(dx * dx + dz * dz);
    if (r < 1150) {
      const w = 1 - smooth(550, 1150, r);
      const perp = abs(dx * OSG_RIVER_NX + dz * OSG_RIVER_NZ);
      let chanBed;
      let chanIsWater;
      let chanWet;
      if (perp < OSG_HALF_WIDTH) {
        const u = perp / OSG_HALF_WIDTH;
        chanBed = Y_OSG_WATER - 8.5 * (1 - u * u);
        chanIsWater = true;
        chanWet = 1.0;
      } else {
        const bankRise = smooth(OSG_HALF_WIDTH, OSG_HALF_WIDTH + 55, perp);
        chanBed = Y_OSG_WATER + 7.0 * bankRise + 2.5 * smooth(240, 550, perp);
        chanIsWater = false;
        chanWet = 1.0 - bankRise;
      }
      h = lerp(h, chanBed, w);
      if (w > 0.35) {
        isWater = chanIsWater;
        if (chanIsWater) waterY = Y_OSG_WATER;
        wet = max(wet, chanWet * w);
        forest *= 1 - w;
      }
    }
  }

  // 7d. Helm's Deep (1,100, 15,840): r < 240m flat fortress gorge floor; keeps the
  //     open North approach valley gentle while letting the West/South/East rocky
  //     canyon walls rise steeply right outside r = 245m.
  if (abs(wx - HD_X) < 1150 && abs(wz - HD_Z) < 1150) {
    const dx = wx - HD_X;
    const dz = wz - HD_Z;
    const r = sqrt(dx * dx + dz * dz);
    const uz = r > 1 ? dz / r : 0;
    const northOpen = 1 - smooth(-0.72, -0.20, uz);
    const innerR = lerp(240, 440, northOpen);
    const outerR = lerp(310, 1050, northOpen);
    if (r < outerR) {
      const flat = 1 - smooth(innerR, outerR, r);
      h = lerp(h, Y_HELMS_DEEP, flat);
      if (r < innerR + 60) {
        isWater = false;
        wet = 0;
        forest *= 1 - flat;
      }
    }
  }

  // 7e. Edoras (33,220, 25,960): r < 320m golden hill knoll for Meduseld.
  let edorasKnoll = 0;
  if (abs(wx - ED_X) < 700 && abs(wz - ED_Z) < 700) {
    const r = sqrt((wx - ED_X) * (wx - ED_X) + (wz - ED_Z) * (wz - ED_Z));
    if (r < 650) {
      const w = 1 - smooth(320, 650, r);
      const knollH = Y_EDORAS_BASE + (Y_EDORAS_CREST - Y_EDORAS_BASE) * (1 - smooth(85, 320, r));
      h = lerp(h, knollH, w);
      edorasKnoll = w;
      if (r < 420) {
        isWater = false;
        wet = 0;
        forest = 0;
      }
    }
  }

  // Keep the five linked courts on the same shelf in the compressed
  // Bruinen gorge. The open river channel and slopes beyond stay intact.
  if (abs(ax - 5) < 1.4 && abs(az + 641) < 1.4 && !isWater) {
    const r = hypot(ax - 5, az + 641) * WORLD_KM_TO_M;
    h = lerp(235 - (az + 641) * 4, h, smooth(160, 305, r));
  }

  // Trim only the peaks poking through the Second Hall. The far corners
  // of the galleries are 84 m from the pin. Allow another two terrain
  // cells for interpolation, keeping the natural chasm below the bridge.
  if (abs(ax - 55) < 1 && abs(az + 310) < 1) {
    const r = hypot(ax - 55, az + 310) * WORLD_KM_TO_M;
    h = lerp(min(h,1764), h, smooth(135,213,r));
  }

  // After horizontal compression the eastern shoulder rises nearly
  // a metre per metre. Blend beyond the hill plus a terrain cell.
  if (abs(ax-36)<1.4 && abs(az-176)<1.4 && !isWater) {
    const r = hypot(ax-36,az-176) * WORLD_KM_TO_M;
    h = lerp(244, h, smooth(90,292,r));
  }

  // Reconcile water state after all sculpting.
  if (isWater && h >= waterY) {
    isWater = false;
  }
  const y = isWater ? waterY : h;

  // 8. Biome weights (0..1) for WebGPU TSL triplanar shader (single monomorphic exit).
  let ash = 0;
  let rock = 0;
  let snow = 0;
  let forestWeight = 0;
  let meadow = 0;
  let wetOut = isWater ? 1 : clamp(wet, 0, 1);

  if (!isWater) {
    // Mordor volcanic ash region + Mount Doom + Barad-dur + Isengard industrial ring.
    const mordorAsh = ax > 508 && ax < 1160 && az > 150 && az < 535
      ? smooth(508, 558, ax) * smooth(150, 212, az)
        * (1 - smooth(455, 535, az)) * (1 - smooth(880, 1160, ax))
      : 0;
    ash = clamp(max(mordorAsh, doomMask, baradMask * 0.95, isengardBasin * 0.72), 0, 1);

    // Alpine rock exposure (elevated ridges, crags, Mindolluin cliffs, Helm's Deep gorge, Mordor basalt).
    const rockElev = y > 360 ? smooth(360, 1380, y) : 0;
    const rockCrag = cragWeight > 0 ? cragWeight * smooth(0.20, 0.72, cragVal) : 0;
    rock = clamp(
      max(
        rockElev * 0.90 + rockCrag * 0.42,
        mindolluinMask * 0.96,
        helmsCanyonMask * 0.96,
        doomMask * 0.95,
        baradMask * 0.96,
        mordorAsh * 0.42,
      ) * (1 - edorasKnoll * 0.90),
      0,
      1,
    );

    // Alpine snowpack: high altitude modulated by latitude (-az) and ridge noise,
    // suppressed in volcanic Mordor / Mount Doom / Barad-dur.
    if (y > 900 && ash < 0.92) {
      const snowLine = snowLineAt(az, cragVal);
      const baseSnow = smooth(snowLine, snowLine + 620, y);
      snow = clamp(
        max(baseSnow, mindolluinSnow) * (1 - clamp(ash * 1.15, 0, 1)) * (1 - doomCaldera),
        0,
        1,
      );
    }

    // Woodland density attenuated by snow, high rock, and volcanic ash.
    if (forest > 0) {
      forestWeight = clamp(forest * (1 - snow * 0.92) * (1 - ash * 0.95) * (1 - rock * 0.65), 0, 1);
    }

    // Lush grassland / golden plains (Pelennor, Rohan, Shire, Eriador, Edoras).
    const dryArid = max(
      ash,
      az > 460 && ax > 122 ? smooth(460, 810, az) * smooth(122, 328, ax) : 0,
      ax > 620 ? smooth(620, 1240, ax) : 0,
    );
    const meadowNoise = 0.55 + 0.45 * noise(ax * 0.045 + 9.2, az * 0.045 - 13.7);
    meadow = clamp(
      max(
        (0.65 + 0.35 * meadowNoise) * (1 - rock * 0.85) * (1 - snow) * (1 - dryArid * 0.92) * (1 - forestWeight * 0.55),
        edorasKnoll * 0.92,
      ),
      0,
      1,
    );
  }

  out.y = y;
  out.height = h;
  out.waterY = waterY;
  out.isWater = isWater;
  out.forest = forestWeight;
  out.ash = ash;
  out.snow = snow;
  out.rock = rock;
  out.meadow = meadow;
  out.wet = wetOut;
  return out;
}

// Curated cinema framing presets for iconic Middle-earth destinations.
// Coordinates are in unified world meters (+X east, +Y up, +Z south).
function buildCinemaPresets(byId) {
  const mt = byId.get('minas-tirith');
  const osg = byId.get('osgiliath');
  const morgul = byId.get('minas-morgul');
  const doom = byId.get('mount-doom');
  const bd = byId.get('barad-dur');
  const bg = byId.get('black-gate');
  const hd = byId.get('helms-deep');
  const ed = byId.get('edoras');
  // Keep the camera over the crowns. The generic regional overview
  // starts kilometres above these large, low-lying woods.
  function forestView(id, alt, dx, dz) {
    const { wx, wy, wz } = byId.get(id);
    const tx = wx + dx, tz = wz + dz;
    return {
      eye: [wx, wy + alt, wz],
      target: [tx, sampleMiddleEarth(tx, tz).y + 10, tz],
      fov: 48, alt, rangeM: 1450,
    };
  }
  const mm = byId.get('misty-mountains');
  const riv = byId.get('rivendell');
  const sh = byId.get('shire');
  const er = byId.get('erebor');

  return {
    'minas-tirith-mordor': {
      eye: [mt.wx - 300, mt.wy + 410, mt.wz + 70],
      target: [doom.wx, 1450, doom.wz + 1200],
      fov: 42,
      alt: 410,
      rangeM: 650,
    },
    isengard: {
      eye: [620, 420, 1450],
      target: [0, 120, 0],
      fov: 45,
      alt: 420,
      rangeM: 1600,
    },
    'helms-deep': {
      eye: [hd.wx - 450, hd.wy + 340, hd.wz - 1350],
      target: [hd.wx, hd.wy + 120, hd.wz + 200],
      fov: 45,
      alt: 340,
      rangeM: 1400,
    },
    edoras: {
      eye: [ed.wx - 950, ed.wy + 260, ed.wz - 1100],
      target: [ed.wx, ed.wy + 40, ed.wz],
      fov: 44,
      alt: 260,
      rangeM: 1500,
    },
    'minas-tirith': {
      eye: [mt.wx + 1750, mt.wy + 520, mt.wz + 650],
      target: [mt.wx - 120, mt.wy + 190, mt.wz],
      fov: 44,
      alt: 520,
      rangeM: 1850,
    },
    osgiliath: {
      eye: [osg.wx - 1150, osg.wy + 310, osg.wz + 750],
      target: [osg.wx + 200, osg.wy + 30, osg.wz - 100],
      fov: 45,
      alt: 310,
      rangeM: 1400,
    },
    'minas-morgul': {
      eye: [morgul.wx - 2200, morgul.wy + 680, morgul.wz + 420],
      target: [morgul.wx + 800, morgul.wy + 320, morgul.wz - 300],
      fov: 45,
      alt: 680,
      rangeM: 2400,
    },
    'mount-doom': {
      eye: [doom.wx - 6200, 2950, doom.wz + 3800],
      target: [doom.wx, 2350, doom.wz],
      fov: 44,
      alt: 2800,
      rangeM: 7200,
    },
    'barad-dur': {
      eye: [bd.wx - 3400, bd.wy + 920, bd.wz + 1900],
      target: [bd.wx, bd.wy + 560, bd.wz],
      fov: 44,
      alt: 920,
      rangeM: 3900,
    },
    'black-gate': {
      eye: [bg.wx - 1900, bg.wy + 520, bg.wz - 2200],
      target: [bg.wx + 400, bg.wy + 180, bg.wz + 400],
      fov: 45,
      alt: 520,
      rangeM: 2900,
    },
    fangorn: forestView('fangorn', 135, 440, -820),
    lorien: forestView('lorien', 150, 600, -480),
    mirkwood: forestView('mirkwood', 120, 210, -600),
    'misty-mountains': {
      eye: [mm.wx - 6800, 4400, mm.wz + 4200],
      target: [mm.wx + 800, 2900, mm.wz - 1200],
      fov: 46,
      alt: 2200,
      rangeM: 8200,
    },
    rivendell: {
      eye: [riv.wx - 2200, riv.wy + 650, riv.wz + 1400],
      target: [riv.wx + 600, riv.wy + 180, riv.wz - 200],
      fov: 45,
      alt: 650,
      rangeM: 2600,
    },
    shire: {
      eye: [sh.wx + 1400, sh.wy + 320, sh.wz + 1600],
      target: [sh.wx, sh.wy + 20, sh.wz],
      fov: 46,
      alt: 320,
      rangeM: 2200,
    },
    erebor: {
      eye: [er.wx - 2400, 1450, er.wz + 7600],
      target: [er.wx, 1850, er.wz],
      fov: 44,
      alt: 1350,
      rangeM: 8000,
    },
  };
}

const FEATURED_IDS = new Set([
  'minas-tirith-mordor',
  'isengard',
  'helms-deep',
  'edoras',
  'minas-tirith',
  'osgiliath',
  'minas-morgul',
  'mount-doom',
  'barad-dur',
  'black-gate',
  'fangorn',
  'lorien',
  'mirkwood',
  'misty-mountains',
  'rivendell',
  'shire',
  'erebor',
]);

// All atlas destinations in world metres, plus the Minas Tirith lookout.
const _placeList = [];
const _placeById = new Map();
const _initSample = {};

for (const p of atlasPlaces) {
  const wx = p.x * WORLD_KM_TO_M;
  const wz = p.z * WORLD_KM_TO_M;
  sampleMiddleEarth(wx, wz, _initSample);
  // Isengard's playable ground plane in HD Isengard sits at exact y = 0.0 m
  // (the chunk terrain is depressed underneath the active core to prevent overlap).
  const wy = p.id === 'isengard'
    ? 0.0
    : p.id === 'osgiliath'
      ? Y_OSG_BANK
      : _initSample.y;

  const entry = {
    id: p.id,
    name: p.name,
    region: p.region,
    description: p.description,
    ax: p.x,
    az: p.z,
    wx,
    wy,
    wz,
    x: wx,
    y: wy,
    z: wz,
    rangeM: max(600, p.range * WORLD_KM_TO_M),
    featured: FEATURED_IDS.has(p.id),
    preset: null,
  };
  _placeList.push(entry);
  _placeById.set(entry.id, entry);
}

// Prepend the iconic Return of the King establishing vista: Minas Tirith -> Mordor.
const _mtRef = _placeById.get('minas-tirith');
const _mtMordorEntry = {
  id: 'minas-tirith-mordor',
  name: 'Minas Tirith → Mordor',
  region: 'Gondor',
  description:
    'Perched above the Citadel prow looking straight east across the Pelennor Fields and Osgiliath toward the Ephel Dúath, Mount Doom, and Barad-dûr.',
  ax: _mtRef.ax,
  az: _mtRef.az,
  wx: _mtRef.wx,
  wy: _mtRef.wy + 360,
  wz: _mtRef.wz,
  x: _mtRef.wx,
  y: _mtRef.wy + 360,
  z: _mtRef.wz,
  rangeM: 650,
  featured: true,
  preset: null,
};
_placeList.unshift(_mtMordorEntry);
_placeById.set(_mtMordorEntry.id, _mtMordorEntry);

// Attach cinema framing presets to all featured destinations.
const _presets = buildCinemaPresets(_placeById);
for (const [id, preset] of Object.entries(_presets)) {
  const entry = _placeById.get(id);
  if (entry) {
    entry.preset = preset;
    if (preset.rangeM) entry.rangeM = preset.rangeM;
  }
}

export const WORLD_PLACES = Object.freeze(_placeList);

export function getWorldPlace(id) {
  return _placeById.get(id) ?? null;
}

// Compute linear-space vertex base biome albedo & vec4 biome weights.
export function shadeVertex(colors, j, biomes, b, wx, wz, s, slope, spacingM = NEAR_TERRAIN_STEP) {
  const ax = wx / WORLD_KM_TO_M;
  const az = wz / WORLD_KM_TO_M;

  if (s.isWater) {
    const depthM = max(0, s.waterY - s.height);
    const shoal = 1 - smooth(1.5, 42, depthM);
    // Deep glacial teal-indigo oceans & rivers with turquoise shallows.
    colors[j]     = 0.016 + 0.048 * shoal;
    colors[j + 1] = 0.072 + 0.162 * shoal;
    colors[j + 2] = 0.138 + 0.148 * shoal;
    biomes[b]     = 0.0;
    biomes[b + 1] = 0.0;
    biomes[b + 2] = 0.0;
    biomes[b + 3] = 1.0;
    return;
  }

  // Non-periodic macro variation avoids tiling or moire at altitude.
  const patch = 0.65 * noise(ax * 0.068 + 11.4, az * 0.068 + 45.2) + 0.35 * (s.meadow * 2 - 1);

  const ash = s.ash;
  // Boost rock exposure on all steep slopes (> 0.28) so mountain flanks, gorges,
  // and cliff buttresses read as rugged dark rocky crags rather than smooth green hills.
  const slopeRock = smooth(0.28, 0.74, slope + max(0, s.y) * 0.00022);
  const rock = clamp(max(s.rock, slopeRock), 0, 1);
  // Shed snow from near-vertical cliff faces (> ~48 deg) so dark alpine crags pierce snowfields.
  const snow = s.snow > 0 ? clamp(s.snow * (1 - smooth(0.92, 1.78, slope)), 0, 1) : 0;
  const woods = s.forest > 0 ? clamp(s.forest * (1 - rock * 0.65) * (1 - snow * 0.9), 0, 1) : 0;
  const meadow = clamp(s.meadow * (1 - rock * 0.85) * (1 - snow), 0, 1);

  // Subtle regional hue variation: golden Lothlorien, white limestone Gondor/White Mtns,
  // warm Rohan/Pelennor straw-green, dark obsidian Mordor.
  const kind = woods > 0 ? forestBiome(ax, az) : -1;
  const lorienGold = kind === FOREST_GOLD ? 1 : 0;
  const whiteStone = rock > 0 && ax > -200 && ax < 510 && az > 70 && az < 375
    ? smooth(-200, 80, ax) * (1 - smooth(475, 510, ax))
      * smooth(70, 145, az) * (1 - smooth(315, 375, az))
    : 0;
  const arid = max(
    ash,
    az > 460 && ax > 122 ? smooth(460, 810, az) * smooth(122, 328, ax) : 0,
    ax > 620 ? smooth(620, 1250, ax) : 0,
  );
  const beach = s.y < SEA_LEVEL_M + 16 ? (1 - smooth(SEA_LEVEL_M + 1.5, SEA_LEVEL_M + 16, s.y)) * (1 - rock) : 0;

  // Grass / steppe / forest base.
  let r = (0.095 + 0.105 * meadow + 0.12 * arid) * (1 - woods) + (0.024 + lorienGold * 0.28) * woods;
  let g = ((0.145 + 0.068 * meadow + s.wet * 0.025) * (1 - arid) + 0.145 * arid) * (1 - woods)
    + (0.072 + lorienGold * 0.13) * woods;
  let bCol = 0.052 + 0.024 * arid - 0.032 * woods;
  if (kind === MIRK) {
    r *= 1 - .41 * woods;
    g *= 1 - .32 * woods;
    bCol += .008 * woods;
  }

  const land = lowlandTint(colors, j, ax, az, s.wet, spacingM / WORLD_KM_TO_M) * (1 - woods) * (1 - arid) * (1 - beach);
  if (land > 0) {
    r = lerp(r, colors[j], land);
    g = lerp(g, colors[j + 1], land);
    bCol = lerp(bCol, colors[j + 2], land);
  }

  // Exposed alpine rock: cool pale granite/limestone in White Mtns, dark slate in Misty Mtns &
  // Helm's Deep chasm, charred obsidian basalt in Mordor/Ephel Duath/Mount Doom.
  const cragCrease = 1 - abs(noise(ax * 2.15 + 13.7, az * 2.15 - 29.4));
  const cliffShade = 1 - 0.24 * smooth(0.28, 1.15, slope) - 0.14 * (1 - cragCrease);
  const rockR = lerp(0.155 + 0.068 * whiteStone, 0.048, ash) * cliffShade;
  const rockG = lerp(0.152 + 0.064 * whiteStone, 0.045, ash) * cliffShade;
  const rockB = lerp(0.150 + 0.060 * whiteStone, 0.047, ash) * cliffShade;

  r = lerp(r, rockR, rock) + 0.18 * beach;
  g = lerp(g, rockG, rock) + 0.14 * beach;
  bCol = lerp(bCol, rockB, rock) + 0.09 * beach;

  // Darken Mordor ash wastelands & apply macro tonal modulation.
  const dark = (1 - 0.72 * ash) * (0.86 + 0.22 * patch);
  r *= dark;
  g *= dark;
  bCol *= dark;

  // Incandescent volcanic ember hint inside Mount Doom's deep crater floor.
  if (abs(wx - DOOM_X) < 360 && abs(wz - DOOM_Z) < 360) {
    const ddx = wx - DOOM_X;
    const ddz = wz - DOOM_Z;
    const dDoom = sqrt(ddx * ddx + ddz * ddz);
    const magma = 1 - smooth(120, 260, dDoom);
    r += magma * 0.52;
    g += magma * 0.11;
    bCol += magma * 0.02;
  }

  // Glacial alpine snow blend.
  colors[j]     = clamp(r * (1 - snow) + snow * 0.82, 0, 1);
  colors[j + 1] = clamp(g * (1 - snow) + snow * 0.86, 0, 1);
  colors[j + 2] = clamp(bCol * (1 - snow) + snow * 0.92, 0, 1);

  biomes[b]     = rock;
  biomes[b + 1] = snow;
  biomes[b + 2] = ash;
  biomes[b + 3] = 0.0;
}

// Crown colour weighted by how much of the ground the wood covers, then the
// cover itself. Weighting keeps the edge of a wood from fading through black.
export function shadeCanopy(canopy, c, wx, wz, s) {
  canopy[c + 3] = s.forest;
  if (s.forest > 0) canopyTone(wx / WORLD_KM_TO_M, wz / WORLD_KM_TO_M, s.y, canopy, c, s.forest);
}

// From Orthanc the White Mountains span hundreds of pixels but the ordinary
// 384 m grid misses even the entrance to the coomb. Sample the same surface
// at 96 m there without multiplying the cost of every ring on the continent.
// Keep the original vertices and the near ring indexing used for foot contact.
function refineWhiteMountains(positions, colors, biomes, canopy, indices, stride, step) {
  const spacing = 96, maxCuts = 8;
  const cells = new Map();
  let extra = 0;
  const area = stride * stride;
  for (let i = 0; i < indices.length; i += 6) {
    const a = indices[i];
    const dx = step * 2 ** floor(a / area);
    if (dx < 2 * spacing || dx > maxCuts * spacing) continue;
    const x = positions[3 * a] + dx / 2, z = positions[3 * a + 2] + dx / 2;
    if (abs(x - HD_X) > 11000 || z < HD_Z - 2250 || z > HD_Z + 9100) continue;
    const n = Math.round(dx / spacing);
    cells.set(a, n);
    extra += n * n - 1;
  }
  if (!extra) return { positions, colors, biomes, canopy, indices };

  const count = positions.length / 3;
  // Upper bound including separate edge vertices on all four sides.
  const capacity = count + 3 * extra;
  const pos = new Float32Array(3 * capacity), col = new Float32Array(3 * capacity);
  const bio = new Float32Array(4 * capacity), tris = new Uint32Array(indices.length + 6 * extra);
  pos.set(positions);
  col.set(colors);
  bio.set(biomes);
  const crowns = new Float32Array(4 * capacity);
  crowns.set(canopy);
  const sample = {}, shared = new Map();
  let next = count, k = 0;
  const grid = new Uint32Array((maxCuts + 1) ** 2);
  for (let i = 0; i < indices.length; i += 6) {
    const a = indices[i], n = cells.get(a);
    if (!n) {
      for (let t = 0; t < 6; t++) tris[k++] = indices[i + t];
      continue;
    }
    const pitch = n + 1;
    const d = (positions[3 * (a + 1)] - positions[3 * a]) / n;
    for (let v = 0; v <= n; v++) for (let u = 0; u <= n; u++) {
      const j = v * pitch + u;
      const edgeX = u === 0 || u === n, edgeZ = v === 0 || v === n;
      const start = a + (u === n ? 1 : 0) + (v === n ? stride : 0);
      if (edgeX && edgeZ) { grid[j] = start; continue; }
      if (edgeX || edgeZ) {
        const key = start * 2 * maxCuts + (edgeX ? v : maxCuts + u);
        const existing = shared.get(key);
        if (existing !== undefined) { grid[j] = existing; continue; }
        shared.set(key, next);
      }
      const id = grid[j] = next++;
      const x = positions[3 * a] + u * d, z = positions[3 * a + 2] + v * d;
      pos[id * 3] = x;
      pos[id * 3 + 2] = z;
      if ((edgeX && !cells.has(a + (u ? 1 : -1))) || (edgeZ && !cells.has(a + (v ? stride : -stride)))) {
        // Pin the perimeter to the already stitched edges of the clipmap.
        const end = start + (edgeX ? stride : 1), t = (edgeX ? v : u) / n;
        pos[id * 3 + 1] = lerp(pos[start * 3 + 1], pos[end * 3 + 1], t);
        for (let c = 0; c < 3; c++) col[id * 3 + c] = lerp(col[start * 3 + c], col[end * 3 + c], t);
        for (let c = 0; c < 4; c++) crowns[id * 4 + c] = lerp(crowns[start * 4 + c], crowns[end * 4 + c], t);
        for (let c = 0; c < 4; c++) bio[id * 4 + c] = lerp(bio[start * 4 + c], bio[end * 4 + c], t);
      } else {
        sampleMiddleEarth(x, z, sample);
        pos[id * 3 + 1] = sample.y;
        const sx = u ? sample.y - pos[grid[j - 1] * 3 + 1] : 0;
        const sz = v ? sample.y - pos[grid[j - pitch] * 3 + 1] : 0;
        shadeCanopy(crowns, id * 4, x, z, sample);
        shadeVertex(col, id * 3, bio, id * 4, x, z, sample, sqrt(sx * sx + sz * sz) / d, d);
      }
    }
    for (let v = 0; v < n; v++) for (let u = 0; u < n; u++) {
      const j = v * pitch + u;
      tris[k++] = grid[j]; tris[k++] = grid[j + pitch]; tris[k++] = grid[j + 1];
      tris[k++] = grid[j + 1]; tris[k++] = grid[j + pitch]; tris[k++] = grid[j + pitch + 1];
    }
  }
  return { positions: pos.slice(0, next * 3), colors: col.slice(0, next * 3),
    biomes: bio.slice(0, next * 4), canopy: crowns.slice(0, next * 4), indices: tris };
}

/**
 * Build camera-centered concentric nested LOD terrain rings in unified world meters.
 * The inner grid is always closed. Biomes store rock, snow, ash and water.
 */
export function buildMiddleEarthTerrain({
  cx = 0,
  cz = 0,
  alt = 400,
  renderDistM = 60000,
  half = 52,
} = {}) {
  const t0 = typeof performance !== 'undefined' ? performance.now() : Date.now();

  const safeAlt = Number.isFinite(alt) ? max(0, alt) : 400;
  const safeDist = Number.isFinite(renderDistM) ? clamp(renderDistM, 10000, 240000) : 60000;
  // Force even half so inner hole [-half/2, +half/2] aligns 1:1 with previous ring.
  const hHalf = max(8, Math.round(half / 2) * 2);

  // Retain the shape of high ridges when zooming out. Raise the spacing
  // gradually, so rebuilding an adjacent ring does not rescale every peak.
  const requestedStep = max(NEAR_TERRAIN_STEP, min(160, safeAlt * .032));
  const minStep = NEAR_TERRAIN_STEP * 2 ** Math.floor(log2(requestedStep / NEAR_TERRAIN_STEP));
  const rawRings = 1 + ceil(log2(max(1, safeDist / (minStep * hHalf))));
  // Keep the near lattice fixed even with a 160 km horizon.
  const rings = min(8, max(1, rawRings));
  const step = max(minStep, safeDist / (hHalf * (1 << (rings - 1))));

  const stride = hHalf * 2 + 1;
  const ringVerts = stride * stride;
  const vertexCount = ringVerts * rings;

  const positions = new Float32Array(vertexCount * 3);
  const colors = new Float32Array(vertexCount * 3);
  const biomes = new Float32Array(vertexCount * 4);
  const canopy = new Float32Array(vertexCount * 4);
  const maxIndices = hHalf * hHalf * (1 + 3 * rings) * 6;
  const rawIndices = new Uint32Array(maxIndices);

  const s = {
    y: 0,
    height: 0,
    waterY: SEA_LEVEL_M,
    isWater: false,
    forest: 0,
    ash: 0,
    snow: 0,
    rock: 0,
    meadow: 0,
    wet: 0,
  };
  let k = 0;

  for (let level = 0; level < rings; level++) {
    const dx = step * (1 << level);
    const mid = level ? hHalf >> 1 : 0;
    const off = ringVerts * level;

    for (let row = -hHalf; row <= hHalf; row++) {
      const pz = cz + row * dx;
      const rowOff = (row + hHalf) * stride + off;

      for (let col = -hHalf; col <= hHalf; col++) {
        if (max(abs(col), abs(row)) < mid) continue;

        const a = rowOff + col + hHalf;
        const px = cx + col * dx;
        sampleMiddleEarth(px, pz, s);

        const j = a * 3;
        positions[j]     = px;
        positions[j + 1] = s.y;
        positions[j + 2] = pz;

        // Backward finite differences with one-sided boundary fallback.
        const left = col === -hHalf || (col === mid && abs(row) < mid)
          ? s.y
          : positions[j - 2];
        const up = row === -hHalf || (row === mid && abs(col) < mid)
          ? s.y
          : positions[j - stride * 3 + 1];
        const dyx = s.y - left;
        const dyz = s.y - up;
        const slope = sqrt(dyx * dyx + dyz * dyz) / dx;

        shadeCanopy(canopy, a * 4, px, pz, s);
        shadeVertex(colors, j, biomes, a * 4, px, pz, s, slope, dx);

        // Subtle macro directional relief shading on distant coarse rings so
        // 30-100km mountain ranges retain crisp ridge legibility.
        if (dx > 90 && !s.isWater) {
          const side = ((s.y - left) * 0.65 + (s.y - up) * 0.35) / dx;
          const shade = 1 - smooth(90, 900, dx) * clamp(side * 1.45 + 0.04, -0.14, 0.42);
          colors[j]     = clamp(colors[j] * shade, 0, 1);
          colors[j + 1] = clamp(colors[j + 1] * shade, 0, 1);
          colors[j + 2] = clamp(colors[j + 2] * shade, 0, 1);
        }

        if (
          row === hHalf ||
          col === hHalf ||
          (row >= -mid && row < mid && col >= -mid && col < mid)
        ) {
          continue;
        }

        rawIndices[k++] = a;
        rawIndices[k++] = a + stride;
        rawIndices[k++] = a + 1;
        rawIndices[k++] = a + 1;
        rawIndices[k++] = a + stride;
        rawIndices[k++] = a + stride + 1;
      }
    }

    // Close T-junctions on the outer boundary of every ring that meets a coarser ring:
    // collapse odd boundary vertex height, color, and biomes to the midpoint of its
    // two adjacent even (coincident) vertices.
    if (level + 1 < rings) {
      const align = (idx, d) => {
        const p = idx * 3;
        const p0 = (idx - d) * 3;
        const p1 = (idx + d) * 3;
        positions[p + 1] = 0.5 * (positions[p0 + 1] + positions[p1 + 1]);
        colors[p]     = 0.5 * (colors[p0]     + colors[p1]);
        colors[p + 1] = 0.5 * (colors[p0 + 1] + colors[p1 + 1]);
        colors[p + 2] = 0.5 * (colors[p0 + 2] + colors[p1 + 2]);
        const b = idx * 4;
        const b0 = (idx - d) * 4;
        const b1 = (idx + d) * 4;
        for (let c = 0; c < 4; c++) canopy[b + c] = 0.5 * (canopy[b0 + c] + canopy[b1 + c]);
        biomes[b]     = 0.5 * (biomes[b0]     + biomes[b1]);
        biomes[b + 1] = 0.5 * (biomes[b0 + 1] + biomes[b1 + 1]);
        biomes[b + 2] = 0.5 * (biomes[b0 + 2] + biomes[b1 + 2]);
        biomes[b + 3] = 0.5 * (biomes[b0 + 3] + biomes[b1 + 3]);
      };

      const lastRowOff = (stride - 1) * stride;
      for (let i = 1; i < stride - 1; i += 2) {
        align(off + i, 1);
        align(off + i + lastRowOff, 1);
        align(off + i * stride, stride);
        align(off + i * stride + stride - 1, stride);
      }
    }
  }

  // Slice indices to exact emitted triangle count so there are zero degenerate
  // trailing triangles and Transferable ArrayBuffer has exact tight byteLength.
  const indices = k === rawIndices.length ? rawIndices : rawIndices.slice(0, k);
  const buffers = hHalf >= 48 && safeAlt < 5000 && abs(cx - HD_X) < 30000 && abs(cz - HD_Z) < 30000
    ? refineWhiteMountains(positions, colors, biomes, canopy, indices, stride, step)
    : { positions, colors, biomes, canopy, indices };
  const t1 = typeof performance !== 'undefined' ? performance.now() : Date.now();

  return {
    ...buffers,
    step,
    rings,
    half: hHalf,
    vertexCount: buffers.positions.length / 3,
    triangleCount: buffers.indices.length / 3,
    buildMs: t1 - t0,
  };
}
