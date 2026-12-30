// Muster Lab uses the local soundtrack clock for the 85-second extended
// sequence. See filmTiming.ts for the shorter HD comparison's frame offset.
// The film and the free camera share the 50k–1M WebGPU army.
import { THREE, clone } from '../vendor/crossing-cf7c979f.mjs';
import { crossingAssetUrl } from './crossingAssets.mjs';
import { createMusterCrow, crowContacts } from './musterCrow.mjs';
import { createMusterTorchField } from './musterTorchField.mjs';
import { upgradeCharacterMaterials, createArkitDriver, ARKIT_52_SHAPES } from './skinShader.mjs';
import { createLipSolver, normalizeArkitKey, LEAD, FOLLOWER } from './musterLipRig.mjs';
import { calibrateHead, fitCastProfile } from './musterFaceCalibration.mjs';
import { refineHeadGeometry } from './musterHeadGeometry.mjs';
import { bindRobe } from './musterDrape.mjs';
import { bindCandleGrip, bindCostumeHands } from './musterHands.mjs';
import { bindSkirt, loadRobe, resamplePanel, sampleRobe } from './musterRobeMotion.mjs';
import { bakeTrain, TRAIN_COLS, TRAIN_ROWS, TRAIN_TOP, TRAIN_BOTTOM } from './musterTrain.mjs';
import { bindGaze, isStockMusterHead, paintedEyeRegion } from './musterGaze.mjs';
import { fitTearPath, tearTravel } from './musterTear.mjs';
import { bindOralRig } from './musterOralRig.mjs';
import { importMusterHead } from './musterHeadImport.mjs';
import { parseFaceCaptureCsv, parseHumanoitVoice } from './musterFaceCapture.mjs';
import { createHorizonFocus, horizonDirection } from './musterHorizonFocus.mjs';
import { createHorizon } from './musterHorizon.mjs';
import { createFaceLandmarks } from './musterFaceLandmarks.mjs';
import { parsePerformance, layerSpeechTrack } from './musterPerformance.mjs';
import { createBodyTracking, parseBodyTrack, smoothBodyCapture } from './musterBodyTracking.mjs';
import { createHeadTracking } from './musterHeadTracking.mjs';
import { buildHeroStrandHair } from './strandHair.mjs';
import { upgradeOrthancLookDev, upgradeStaffAndCandle, applyTwoTowersFilmGrade } from './cinemaLookDev.mjs';
import { buildOrthancChamber1to1, legacyFrontRailPart } from './orthancChamber.mjs';
import { dressTowerExterior } from './musterTower.mjs';
import { createDualEnvironmentRig } from './dualLightingIBL.mjs';
import { buildCinemaRingWall, buildCinemaHeroUrukRidge } from './isengardArchitecture.mjs';
import { createIsengardNightTorches, createMusterTorchOrder } from './nightTorches.mjs';
import { createHelmsDeepMarch, MARCH_ANCHOR, MARCH_COUNT, MARCH_PRESETS, roadSoldier, roadHeading, roadGround } from './helmsDeepMarch.mjs';
import { createWorks } from './isengardWorks.mjs';
import { buildIsengardDamAndWater, buildFangornForestAndStumps } from './isengardLandscape.mjs';
import { createEntsMarch, ENTS_CAMERA_PRESETS } from './entsMarch.mjs';
import { buildVolumetricCloudSky, volumetricCloudShadowAt } from './volumetricClouds.mjs';
import { contactShadowsOn, createSunContact } from './contactShadows.mjs';
import { fordHeight, southPassHeight, southRoadX, worldRoadPose } from './musterRoad.mjs';
import { loadForestSheets } from './forestImpostors.mjs';
import { classicTrees, loadGrownTrees } from './grownTrees.mjs';
import { createUnifiedMiddleEarth, forestAtmosphere } from './middleEarthWorld.mjs';
import { createSierraWater } from './sierraWater.mjs';
import { WORLD_PLACES, sampleMiddleEarth, shadeCanopy, shadeVertex } from './middleEarthTerrain.mjs';
import * as isengardCaverns from './isengardCaverns.mjs';
import {
  FORMATION_CAPACITY, FORMATION_WIDTH, MARCH_SPEED, TICKS_PER_METRE, craneX, formationAnchor, packFormation,
} from './musterFormation.mjs';
const {
  CAVERN_PITS,
  createCavernGroundScorchAndGlow,
  buildIsengardCaverns,
  createFurnaceCooling,
  isPointClearOfCaverns,
} = isengardCaverns;

const {
  Fn, If, uniform, uniformArray, uint, float, vec2, vec3, vec4, hash, mod, fract, clamp, max, min, mix, select, smoothstep, dot, length,
  mx_noise_float, mx_fractal_noise_float, positionWorld, positionWorldDirection, color, normalWorld, pass, renderOutput,
  screenUV, screenCoordinate, abs, sin, exp, uv, instancedBufferAttribute, positionLocal, positionView,
  perspectiveDepthToViewZ, fog, cameraPosition, sqrt, cos, atan, floor, texture, varying,
} = THREE.TSL;

/** Exact overcast stormy-olive daylight atmosphere calibrated to The Two Towers film frames. */
const HAZE = 0x7c8b8e;
const HORIZON = 0xb8c6c4;
const ZENITH = 0x3b4d56;
/** Shared sun / sky-break direction sitting low behind Orthanc & Misty Mountains (matches 1:01–1:06!). */
const SUN_DIR_V = new THREE.Vector3(-0.34, 0.16, -0.92).normalize();

/** Shared live TSL environment uniforms (created at module scope so createMuster().shade
 *  and dress() sky/fog/clouds/mountains/ring-wall/smelters/grade all animate in lockstep!). */
const ENV_U = {
  sunDirU: uniform(SUN_DIR_V.clone()),
  cloudCoverU: uniform(0.72),
  zenithU: uniform(new THREE.Color(0x283544)),
  horizonU: uniform(new THREE.Color(0x9aa8b4)),
  belowU: uniform(new THREE.Color(0x4c5864)),
  hazeU: uniform(new THREE.Color(HAZE)),
  sunGlowU: uniform(new THREE.Color().setRGB(0.92, 0.89, 0.80)),
  cloudLitU: uniform(new THREE.Color().setRGB(0.86, 0.86, 0.82)),
  cloudAmbLowU: uniform(new THREE.Color().setRGB(0.11, 0.15, 0.20)),
  cloudAmbHighU: uniform(new THREE.Color().setRGB(0.44, 0.51, 0.58)),
  rayleighU: uniform(new THREE.Color(0x526476)),
  mieU: uniform(new THREE.Color(0xc2c7c4)),
  nightU: uniform(0.0),
  photoMixU: uniform(0.35),
  discStrengthU: uniform(0.0),
  eyeCatchlightU: uniform(0.30),
  wallClockU: uniform(0.0),
  gradeTintU: uniform(new THREE.Vector3(0.78, 0.94, 1.09)),
  gradeSatU: uniform(0.78),
  rayBoost: 1.0,
};

/** Named Sky Mood presets and their canonical hours & cloud covers. */
const ENV_PRESETS = {
  lotr:  { hour: 15.0, clouds: 0.72 },
  dawn:  { hour: 6.2,  clouds: 0.42 },
  noon:  { hour: 12.5, clouds: 0.35 },
  dusk:  { hour: 18.6, clouds: 0.48 },
  night: { hour: 22.5, clouds: 0.22 },
};

const mkHex = (hex) => new THREE.Color(hex);
const mkLin = (r, g, b) => new THREE.Color().setRGB(r, g, b);

/** Exact Two Towers luminous stormy overcast daylight recipe (sky ~115 > mountains ~78 > mud alleys ~105 > iron cohorts ~32!). */
const ENV_LOTR_KEY = {
  zenith: mkHex(0x3b4d56), horizon: mkHex(0xb8c6c4), below: mkHex(0x556262), haze: mkHex(HAZE),
  sunGlow: mkLin(1.04, 1.03, 0.96),
  cloudLit: mkLin(1.02, 1.03, 0.98), cloudAmbLow: mkLin(0.20, 0.24, 0.25), cloudAmbHigh: mkLin(0.62, 0.68, 0.68),
  rayleigh: mkHex(0x7b8a8e), mie: mkHex(0xb4c2c0), night: 0.0,
  keyCol: mkHex(0xe8e6dc), keyInt: 1.06,
  hemiSky: mkHex(0xb2c0be), hemiGnd: mkHex(0x585344), hemiInt: 0.92,
  rimCol: mkHex(0xeae6dc), rimInt: 1.15,
  armyLight: [0.92, 0.93, 0.88], envInt: 0.80, photoMix: 0.35,
  gradeTint: [0.95, 1.00, 0.94], gradeSat: 0.93, rayBoost: 0.95, disc: 0.0,
};

/** Smooth 24-hour cyclic sky/atmosphere/lighting keyframes (0h..24h). */
const ENV_TOD_KEYS = [
  {
    h: 0.0,
    zenith: mkHex(0x050914), horizon: mkHex(0x101c30), below: mkHex(0x080d18), haze: mkHex(0x0d1728),
    sunGlow: mkLin(0.32, 0.45, 0.72),
    cloudLit: mkLin(0.16, 0.24, 0.38), cloudAmbLow: mkLin(0.02, 0.03, 0.06), cloudAmbHigh: mkLin(0.06, 0.10, 0.17),
    rayleigh: mkHex(0x0b1322), mie: mkHex(0x20324d), night: 1.0,
    keyCol: mkHex(0x7aa4d8), keyInt: 0.42,
    hemiSky: mkHex(0x263b5c), hemiGnd: mkHex(0x121014), hemiInt: 0.45,
    rimCol: mkHex(0x8cb8eb), rimInt: 0.75,
    armyLight: [0.24, 0.30, 0.44], envInt: 0.18, photoMix: 0.02,
    gradeTint: [0.74, 0.86, 1.15], gradeSat: 0.90, rayBoost: 0.45, disc: 1.0,
  },
  {
    h: 4.8,
    zenith: mkHex(0x0b1428), horizon: mkHex(0x2a2e48), below: mkHex(0x121524), haze: mkHex(0x22263c),
    sunGlow: mkLin(0.55, 0.42, 0.46),
    cloudLit: mkLin(0.34, 0.28, 0.36), cloudAmbLow: mkLin(0.04, 0.05, 0.09), cloudAmbHigh: mkLin(0.14, 0.15, 0.24),
    rayleigh: mkHex(0x1a2238), mie: mkHex(0x4b4254), night: 0.78,
    keyCol: mkHex(0x9aa8cc), keyInt: 0.48,
    hemiSky: mkHex(0x3b4868), hemiGnd: mkHex(0x1a181c), hemiInt: 0.55,
    rimCol: mkHex(0xa4b4d8), rimInt: 0.78,
    armyLight: [0.34, 0.36, 0.48], envInt: 0.32, photoMix: 0.06,
    gradeTint: [0.80, 0.88, 1.10], gradeSat: 0.90, rayBoost: 0.55, disc: 0.45,
  },
  {
    h: 6.2, // 'dawn' — warm rose-amber alpine sunrise
    zenith: mkHex(0x28385c), horizon: mkHex(0xf09b6c), below: mkHex(0x5c3e3c), haze: mkHex(0xc97e64),
    sunGlow: mkLin(1.55, 0.88, 0.46),
    cloudLit: mkLin(1.35, 0.84, 0.56), cloudAmbLow: mkLin(0.16, 0.12, 0.18), cloudAmbHigh: mkLin(0.58, 0.40, 0.42),
    rayleigh: mkHex(0x585c7a), mie: mkHex(0xeba172), night: 0.12,
    keyCol: mkHex(0xffb478), keyInt: 1.05,
    hemiSky: mkHex(0xd69b88), hemiGnd: mkHex(0x4f3a2e), hemiInt: 0.88,
    rimCol: mkHex(0xffcca0), rimInt: 1.25,
    armyLight: [0.84, 0.66, 0.56], envInt: 0.68, photoMix: 0.12,
    gradeTint: [0.96, 0.90, 0.96], gradeSat: 0.94, rayBoost: 1.35, disc: 0.85,
  },
  {
    h: 8.5,
    zenith: mkHex(0x29568a), horizon: mkHex(0xcfdce6), below: mkHex(0x5c686e), haze: mkHex(0x9ab0c0),
    sunGlow: mkLin(1.22, 1.06, 0.82),
    cloudLit: mkLin(1.08, 1.00, 0.90), cloudAmbLow: mkLin(0.18, 0.22, 0.28), cloudAmbHigh: mkLin(0.58, 0.64, 0.72),
    rayleigh: mkHex(0x5a7c9e), mie: mkHex(0xdccbb8), night: 0.0,
    keyCol: mkHex(0xffe4c2), keyInt: 1.22,
    hemiSky: mkHex(0x9ec0e0), hemiGnd: mkHex(0x585244), hemiInt: 1.02,
    rimCol: mkHex(0xfff0d8), rimInt: 1.15,
    armyLight: [0.82, 0.79, 0.74], envInt: 0.95, photoMix: 0.12,
    gradeTint: [0.92, 0.97, 1.04], gradeSat: 0.92, rayBoost: 1.05, disc: 0.90,
  },
  {
    h: 12.5, // 'noon' — crisp New Zealand alpine daylight
    zenith: mkHex(0x1d4e89), horizon: mkHex(0xc2d8eb), below: mkHex(0x526470), haze: mkHex(0x8fb0c8),
    sunGlow: mkLin(1.18, 1.15, 1.04),
    cloudLit: mkLin(1.12, 1.12, 1.08), cloudAmbLow: mkLin(0.22, 0.27, 0.34), cloudAmbHigh: mkLin(0.68, 0.74, 0.82),
    rayleigh: mkHex(0x4f7ca8), mie: mkHex(0xd6e2ec), night: 0.0,
    keyCol: mkHex(0xfff6e8), keyInt: 1.38,
    hemiSky: mkHex(0x9cc8f0), hemiGnd: mkHex(0x5c5848), hemiInt: 1.15,
    rimCol: mkHex(0xe6f2ff), rimInt: 1.10,
    armyLight: [0.84, 0.86, 0.88], envInt: 1.05, photoMix: 0.10,
    gradeTint: [0.92, 0.98, 1.05], gradeSat: 0.94, rayBoost: 0.85, disc: 0.95,
  },
  {
    h: 16.4,
    zenith: mkHex(0x264873), horizon: mkHex(0xd8c8b4), below: mkHex(0x585858), haze: mkHex(0x9fa6ac),
    sunGlow: mkLin(1.30, 1.04, 0.72),
    cloudLit: mkLin(1.12, 0.96, 0.78), cloudAmbLow: mkLin(0.17, 0.19, 0.24), cloudAmbHigh: mkLin(0.55, 0.56, 0.62),
    rayleigh: mkHex(0x536b88), mie: mkHex(0xdec6a8), night: 0.0,
    keyCol: mkHex(0xffd9a8), keyInt: 1.18,
    hemiSky: mkHex(0xa0b4cc), hemiGnd: mkHex(0x544c40), hemiInt: 0.98,
    rimCol: mkHex(0xffe2be), rimInt: 1.20,
    armyLight: [0.82, 0.76, 0.68], envInt: 0.90, photoMix: 0.14,
    gradeTint: [0.94, 0.95, 1.01], gradeSat: 0.92, rayBoost: 1.15, disc: 0.90,
  },
  {
    h: 18.6, // 'dusk' — dramatic crimson-gold sunset behind Orthanc
    zenith: mkHex(0x1c203c), horizon: mkHex(0xe86c3a), below: mkHex(0x442224), haze: mkHex(0xa64e36),
    sunGlow: mkLin(1.75, 0.68, 0.24),
    cloudLit: mkLin(1.48, 0.58, 0.28), cloudAmbLow: mkLin(0.13, 0.07, 0.12), cloudAmbHigh: mkLin(0.52, 0.24, 0.26),
    rayleigh: mkHex(0x443652), mie: mkHex(0xe26e3c), night: 0.22,
    keyCol: mkHex(0xff7e3e), keyInt: 1.02,
    hemiSky: mkHex(0xc2685a), hemiGnd: mkHex(0x3e241c), hemiInt: 0.80,
    rimCol: mkHex(0xff9854), rimInt: 1.38,
    armyLight: [0.84, 0.54, 0.40], envInt: 0.58, photoMix: 0.10,
    gradeTint: [1.00, 0.86, 0.92], gradeSat: 0.98, rayBoost: 1.50, disc: 0.90,
  },
  {
    h: 20.1,
    zenith: mkHex(0x0b1024), horizon: mkHex(0x3a283c), below: mkHex(0x16121e), haze: mkHex(0x262034),
    sunGlow: mkLin(0.68, 0.34, 0.30),
    cloudLit: mkLin(0.36, 0.22, 0.28), cloudAmbLow: mkLin(0.03, 0.04, 0.08), cloudAmbHigh: mkLin(0.13, 0.12, 0.20),
    rayleigh: mkHex(0x181c30), mie: mkHex(0x4d3444), night: 0.78,
    keyCol: mkHex(0x8e9ec4), keyInt: 0.50,
    hemiSky: mkHex(0x364060), hemiGnd: mkHex(0x18141a), hemiInt: 0.54,
    rimCol: mkHex(0x9eb2da), rimInt: 0.82,
    armyLight: [0.34, 0.34, 0.46], envInt: 0.30, photoMix: 0.04,
    gradeTint: [0.78, 0.86, 1.12], gradeSat: 0.92, rayBoost: 0.55, disc: 0.50,
  },
  {
    h: 22.5, // 'night' — moonlit dark indigo with twinkling stars & blazing orange smelter pits
    zenith: mkHex(0x060b18), horizon: mkHex(0x132038), below: mkHex(0x090f1c), haze: mkHex(0x0f1a2e),
    sunGlow: mkLin(0.36, 0.50, 0.78),
    cloudLit: mkLin(0.20, 0.30, 0.46), cloudAmbLow: mkLin(0.02, 0.035, 0.065), cloudAmbHigh: mkLin(0.075, 0.12, 0.21),
    rayleigh: mkHex(0x0d1628), mie: mkHex(0x263b5c), night: 1.0,
    keyCol: mkHex(0x82aee2), keyInt: 0.46,
    hemiSky: mkHex(0x2b4266), hemiGnd: mkHex(0x141218), hemiInt: 0.48,
    rimCol: mkHex(0x94c2f4), rimInt: 0.85,
    armyLight: [0.26, 0.33, 0.48], envInt: 0.22, photoMix: 0.02,
    gradeTint: [0.74, 0.87, 1.16], gradeSat: 0.90, rayBoost: 0.50, disc: 1.0,
  },
  {
    h: 24.0, // seamless wrap back to 0.0h
    zenith: mkHex(0x050914), horizon: mkHex(0x101c30), below: mkHex(0x080d18), haze: mkHex(0x0d1728),
    sunGlow: mkLin(0.32, 0.45, 0.72),
    cloudLit: mkLin(0.16, 0.24, 0.38), cloudAmbLow: mkLin(0.02, 0.03, 0.06), cloudAmbHigh: mkLin(0.06, 0.10, 0.17),
    rayleigh: mkHex(0x0b1322), mie: mkHex(0x20324d), night: 1.0,
    keyCol: mkHex(0x7aa4d8), keyInt: 0.42,
    hemiSky: mkHex(0x263b5c), hemiGnd: mkHex(0x121014), hemiInt: 0.45,
    rimCol: mkHex(0x8cb8eb), rimInt: 0.75,
    armyLight: [0.24, 0.30, 0.44], envInt: 0.18, photoMix: 0.02,
    gradeTint: [0.74, 0.86, 1.15], gradeSat: 0.90, rayBoost: 0.45, disc: 1.0,
  },
];

const _daySunV = new THREE.Vector3();
const _moonV = new THREE.Vector3();
function computeSkyArcDir(hour, out) {
  const h = ((hour % 24) + 24) % 24;
  // Daytime sun arc: rises East behind Alps (5.5h), high overhead at noon (12.5h), sets West behind Orthanc (19.5h)
  const dayPhase = Math.min(1, Math.max(0, (h - 5.5) / 14.0));
  const phi = dayPhase * Math.PI;
  const sx = Math.cos(phi) * 0.86 - Math.sin(phi) * 0.16;
  const sy = Math.max(0.06, Math.sin(phi) * 0.88 + 0.04);
  const sz = -0.62 * Math.cos(phi * 2.0) - 0.10;
  _daySunV.set(sx, sy, sz).normalize();

  // Night moon arc: glides behind Orthanc & Southern Alps across 19.5h..5.5h
  const nh = h >= 19.5 ? h - 19.5 : h + 4.5;
  const mPhi = Math.min(1, Math.max(0, nh / 10.0)) * Math.PI;
  _moonV.set(Math.cos(mPhi) * 0.65, Math.max(0.14, Math.sin(mPhi) * 0.56 + 0.08), -0.78).normalize();

  // Smooth twilight handoff between sun & moon when direct intensity is low
  let moonW = 0.0;
  if (h >= 19.3) {
    const u = Math.min(1, Math.max(0, (h - 19.3) / 1.3));
    moonW = u * u * (3 - 2 * u);
  } else if (h < 5.7) {
    const u = Math.min(1, Math.max(0, (h - 4.4) / 1.3));
    moonW = 1.0 - u * u * (3 - 2 * u);
  }
  return out.copy(_daySunV).lerp(_moonV, moonW).normalize();
}

const MIST = 72;
const worldFogScaleU = uniform(1.0);
const mist = (d, y) => {
  const sd = d.mul(worldFogScaleU);
  const a = y.max(0), b = cameraPosition.y.max(0);
  const span = b.sub(a);
  const average = select(abs(span).lessThan(0.5), exp(a.div(-MIST)),
    exp(a.div(-MIST)).sub(exp(b.div(-MIST))).mul(MIST).div(span));
  // Height-thinned fog keeps Orthanc dark & razor-sharp at mid/long range while capping distant haze cleanly (0.16 max)!
  const heightThin = exp(a.div(-68.0));
  const farHaze = smoothstep(float(380.0), float(1600.0), sd).mul(0.16).mul(mix(float(0.32), float(1.0), heightThin));
  return exp(
    sd.mul(0.00028).pow(2).mul(mix(float(0.32), float(1.0), heightThin))
      .add(sd.mul(0.00042).mul(average))
      .add(farHaze)
      .negate(),
  );
};

/** Total film length: 72.50s exact LOTR shot-for-shot (0:19..1:31.5) + 12.50s epic big-army finale. */
export const FILM = 85.0;

/** Orthanc geometry constants exported by build_orthanc.py (exact 20% canonical movie scale & balcony height!). */
const TOWER_H = 165.0;
const LEDGE_Y = 33.0;
const FACE_Z = 22.99;
const BALC_FRONT_Z = 27.29;

/** Balcony hero marks (facing +Z out over the army).
 *  Viewed from behind (+Z): +X is screen-LEFT (Saruman), -X is screen-RIGHT (Grima).
 *  Viewed from outside balcony (-Z): -X is screen-LEFT (Grima), +X is screen-RIGHT (Saruman).
 *  The listener steps up to the same rail. Keep the lateral separation
 *  as the camera moves from the doorway to the reverse two-shot. */
const SARUMAN_BALC = [0.50, LEDGE_Y, FACE_Z + 3.55];
const GRIMA_BALC = [-0.32, LEDGE_Y, FACE_Z + 3.50];
/** True movie standing heights: Christopher Lee (1.96m / 1.8776m = 1.044) & Brad Dourif (1.75m / 1.6550m = 1.057, exact chin-level shoulder difference matching f_23.jpg!). */
const SARUMAN_SCALE = 1.044;
const GRIMA_SCALE = 1.057;

/**
 * Exact 16-sample staged-space Forward Kinematics trajectories for the burlap torch crown
 * (`Isengard_Torch_Spear` top crown) measured directly from `uruk_torchbearer.glb` under
 * `army.mjs` `stage()` normalization (`height = 2.02`, `yaw = Math.PI` facing `-Z`).
 * Clips match `army.mjs` exact durations & looping:
 *   - `idle` (`fall`, 2.00s clamped): breathing sway
 *   - `walk` (`walk`, 1.10s looped): marching stride bob
 *   - `roar` (`raise_spear`, 1.60s looped): wind-up dip -> skyward thrust -> wide sweep
 */
export const TORCH_BOWL_FK = Object.freeze({
  durations: Object.freeze({ idle: 2.00, walk: 1.10, roar: 1.60 }),
  idle: Object.freeze([
    [0.4438, 2.1304, -0.4552], [0.4440, 2.1346, -0.4555],
    [0.4445, 2.1437, -0.4559], [0.4449, 2.1525, -0.4557],
    [0.4450, 2.1550, -0.4555], [0.4446, 2.1493, -0.4558],
    [0.4440, 2.1405, -0.4557], [0.4435, 2.1340, -0.4552],
    [0.4435, 2.1339, -0.4552], [0.4440, 2.1397, -0.4556],
    [0.4445, 2.1475, -0.4557], [0.4448, 2.1525, -0.4555],
    [0.4448, 2.1503, -0.4556], [0.4444, 2.1424, -0.4558],
    [0.4440, 2.1342, -0.4555], [0.4438, 2.1304, -0.4552],
  ]),
  walk: Object.freeze([
    [0.3598, 2.1787, -0.5070], [0.3555, 2.1655, -0.5197],
    [0.3452, 2.1611, -0.5445], [0.3409, 2.1313, -0.5617],
    [0.3399, 2.1192, -0.5723], [0.3413, 2.1231, -0.5772],
    [0.3469, 2.1399, -0.5736], [0.3537, 2.1651, -0.5620],
    [0.3609, 2.1673, -0.5483], [0.3673, 2.1484, -0.5342],
    [0.3723, 2.1538, -0.5183], [0.3756, 2.1365, -0.5011],
    [0.3788, 2.1175, -0.4882], [0.3805, 2.1221, -0.4815],
    [0.3744, 2.1389, -0.4832], [0.3648, 2.1713, -0.4974],
  ]),
  roar: Object.freeze([
    [0.3546, 2.1329, -0.4752], [0.3729, 2.1042, -0.4734],
    [0.3951, 2.0495, -0.4722], [0.4003, 2.0107, -0.4763],
    [0.3955, 2.0233, -0.4742], [0.3691, 2.1053, -0.4724],
    [0.3041, 2.2546, -0.4597], [0.2171, 2.4006, -0.3871],
    [0.1724, 2.4567, -0.3428], [0.2705, 2.4561, -0.3642],
    [0.4508, 2.4318, -0.3685], [0.5485, 2.3773, -0.3922],
    [0.5072, 2.3085, -0.4714], [0.4461, 2.2379, -0.5135],
    [0.3954, 2.1810, -0.5116], [0.3649, 2.1454, -0.4886],
  ]),
});

/** Dedicated open-sky rocky ridge for Shots 11–13 hero Uruk-hai march (0° mountain obstruction, backlit by overcast sky break!). */
const RIDGE_ORIGIN = [0, 85.0, -5350];

/** Audio and action cues on the local soundtrack timeline. */
export const cues = {
  march: 72.50,
  dawn: [0, 0.01], // Overcast daylight throughout!
  reveal: 12.5,
  // Army pike-thrusting roars: Shot 4 OTS surge + Shot 6 crane eruption + Shot 8 "TO WAR!" eruption
  roars: [[31.5, 36.4], [39.6, 52.34], [53.4, 58.8]],
  toWar: 53.70,
  hush: [58.84, 63.82],
  beat: 72.50,
  coil: [52.34, 53.6],
  lightning: [], // No lightning — authentic overcast daylight!
  gestures: [
    [22.3, 'gestureLeft', 2.4],
    [36.2, 'speak', 3.4],
    [52.34, 'shout', 1.5],
  ],
};

export const stills = { wide: 47.0, close: 33.2 };

/** Canonical Free-Fly camera presets (Balcony is the dramatic Rear-OTS over Saruman & Gríma overlooking the army & Gatehouse!). */
export const CAMERA_PRESETS = {
  Balcony: { pos: [0.06, LEDGE_Y + 1.86, FACE_Z + 1.62], look: [0.04, LEDGE_Y - 0.04, FACE_Z + 22.0], fov: 35.5, speed: 5, mode: 'fly', t: 14.2 },
  Chamber: { pos: [1.72, LEDGE_Y + 1.24, FACE_Z - 6.82], look: [-1.28, LEDGE_Y + 1.26, FACE_Z - 3.30], fov: 28, speed: 3.5, mode: 'fly', t: 6.0 },
  Saruman: { pos: [0.54, LEDGE_Y + 1.80, FACE_Z + 4.71], look: [0.48, LEDGE_Y + 1.79, FACE_Z + 3.55], fov: 18.2, speed: 2.5, mode: 'fly', t: 53.6 },
  Grima:   { pos: [-0.28, LEDGE_Y + 1.60, GRIMA_BALC[2] + 1.37], look: [-0.28, LEDGE_Y + 1.59, GRIMA_BALC[2]], fov: 18.5, speed: 2.5, mode: 'fly', t: 57.5 },
  Army:    { pos: [-12.0, 5.6, 150.0], look: [-2.0, 18.0, 9.5], fov: 36, speed: 35, mode: 'fly', t: 47.0 },
  Mines:   { pos: [298, 30, 178], look: [386, -12, 262], fov: 40, speed: 25, mode: 'fly', t: 47.0 },
  Dam:     { pos: [510, 148, -445], look: [690, 92, -610], fov: 40, speed: 45, mode: 'fly', t: 47.0 },
  Fangorn: { pos: [1110, 336, -240], look: [1400, 302, -340], fov: 48, speed: 55, mode: 'fly', t: 81.5 },
  Logging: { pos: [760, 74, 960], look: [120, 26, 180], fov: 38, speed: 55, mode: 'fly', t: 81.5 },
  Ridge:   { pos: [2, 85.5, -5340], look: [0, 87.2, -5350], fov: 31, speed: 8, mode: 'fly', t: 66.0 },
  Aerial:  { pos: [-35, 190, 910], look: [0, 50, 30], fov: 40, speed: 85, mode: 'fly', t: 81.5 },
  MarchValley: { ...MARCH_PRESETS.valley, t: 47.0 },
  MarchPikes:  { ...MARCH_PRESETS.pikes,  t: 47.0 },
  MarchNight:  { ...MARCH_PRESETS.night,  t: 47.0 },
  EntsMarch:   { ...ENTS_CAMERA_PRESETS.EntsMarch, mode: 'fly', t: 81.5 },
  EntsSiege:   { ...ENTS_CAMERA_PRESETS.EntsSiege, mode: 'fly', t: 47.0 },
  DamBreach:   { ...ENTS_CAMERA_PRESETS.DamBreach, mode: 'fly', t: 47.0 },
};

const RIPPLE = 290;
const PUNCH = 0.95;

// Organic staggered battalion parameters matching Two Towers Weta Massive formations!
export const muster = {
  fileSpacing: 0.88,
  rankSpacing: 0.98,
  clear: 28.0,
  blockW: 58.0,
  blockD: 38.0,
  laneW: 3.4,
};

// Kept exported for backwards test compatibility
export const SPOKES = { count: 7, first: 0.25, wide: 5.2, from: 72, every: 22 };
const SPOKE = 2 * Math.PI / SPOKES.count;
export const spokeAngle = (i, r) => SPOKES.first + i * SPOKE + 0.16 * Math.sin(r / 120 + i);
export function acrossAisle(x, z) {
  const zOrg = z + Math.sin(x * 0.018) * 3.0;
  const bandZ = Math.floor(zOrg / muster.blockD);
  const hBand = Math.abs(Math.sin((bandZ + 100) * 12.9898) * 43758.5453) % 1;
  const bandW = 46.0 + hBand * 30.0;
  const stagger = (((Math.abs(Math.sin((bandZ + 137) * 78.233) * 43758.5453) % 1) * 22.0) + ((bandZ & 1) * bandW * 0.38));
  const xBand = x + stagger + Math.sin(z * 0.015) * 3.5;
  const bx = Math.abs((((xBand % bandW) + bandW) % bandW) - bandW * 0.5);
  const bz = Math.abs((((zOrg % muster.blockD) + muster.blockD) % muster.blockD) - muster.blockD * 0.5);
  return Math.min(bandW * 0.5 - bx, muster.blockD * 0.5 - bz);
}

/** 9 strictly asymmetric radial-sector Caverns & Forge Pits of Isengard (derived from CAVERN_PITS
 *  in isengardCaverns.mjs — matching Weta's aerial Isengard map while keeping the southern Uruk-hai
 *  mustering corridor clear!). */
export const forges = CAVERN_PITS.map((p) => [p.x, p.z, Math.max(1.5, (p.r / 20) ** 2)]);

// Preserve the compact courtyard, front semicircle and full-circle footprints.
// Rows/columns index the IDs for torch sampling, never the unclipped terrain.
export function musterLayout(count) {
  const filmCompact = count <= 60000, fullCircle = count >= 500000;
  const width = filmCompact ? 295 : fullCircle ? 1104 : 860;
  const front = fullCircle ? -552 : 28;
  const back = filmCompact ? 355 : fullCircle ? 552 : 532;
  const depth = back - front;
  const cols = Math.max(1, Math.round(Math.sqrt(count * width / depth)));
  const rows = Math.ceil(count / cols);
  const layout = {
    count, cols, rows, width, depth, front, back, filmCompact, fullCircle,
    radius: filmCompact ? 370 : fullCircle ? 555 : 535,
    stepX: width / cols, stepZ: depth / rows,
  };
  const { positions, pitch } = packFormation(layout, (FILM - cues.march) * MARCH_SPEED);
  // Neighbours start at least one pitch apart. Allow 3 cm for rounding
  // both positions to 1/56 m and keep 60 cm even at maximum GPU scatter.
  const jitter = Math.max(0, Math.min(0.40, (pitch - 0.63) / Math.sqrt(8)));
  return { ...layout, positions, pitch, jitter };
}

export const musterPlace = formationAnchor;

export function towerHeight() {
  return TOWER_H;
}

const smooth = (t) => t * t * (3 - 2 * t);
const clamp01 = (t) => Math.min(1, Math.max(0, t));
const lerp = (a, b, t) => a + (b - a) * t;
const ramp = (t, a, b) => smooth(clamp01((t - a) / (b - a)));

// Keep the staff beside the face until the last part of the close-up.
const raiseStaff = t => ramp(t, 53.25, 54.08);

// One continuous gesture across both cameras. The free arm leads the
// lift, then the staff comes down first during the reaction shot.
export function balconyLift(t, staffSide) {
  const up = staffSide ? raiseStaff(t) : ramp(t, 53.15, 54.04);
  const settle = staffSide ? 0.975 + 0.025 * ramp(t, 54.08, 54.78) : 0.96 + 0.04 * ramp(t, 54.10, 54.80);
  const down = staffSide ? ramp(t, 55.71, 56.82) : ramp(t, 55.76, 56.94);
  return up * settle * (1 - down);
}

// Monotone Cubic Hermite (Fritsch-Carlson) interpolation: C1-smooth and mathematically
// guaranteed NEVER to overshoot/ring between unevenly spaced camera keyframes!
function hermiteMonotone(keys, e) {
  const n = keys.length;
  if (n === 1) return [...keys[0][1]];
  if (e <= keys[0][0]) return [...keys[0][1]];
  if (e >= keys[n - 1][0]) return [...keys[n - 1][1]];
  let i = 0;
  while (i < n - 2 && e > keys[i + 1][0]) i++;
  const t0 = keys[i][0], t1 = keys[i + 1][0];
  const h = Math.max(1e-6, t1 - t0);
  const u = clamp01((e - t0) / h);
  const u2 = u * u, u3 = u2 * u;
  const h00 = 2 * u3 - 3 * u2 + 1;
  const h10 = u3 - 2 * u2 + u;
  const h01 = -2 * u3 + 3 * u2;
  const h11 = u3 - u2;
  const dims = keys[0][1].length;
  const out = new Array(dims);
  for (let k = 0; k < dims; k++) {
    const slope = (idx) => (keys[idx + 1][1][k] - keys[idx][1][k]) / Math.max(1e-6, keys[idx + 1][0] - keys[idx][0]);
    const tangent = (idx) => {
      if (idx === 0) return slope(0);
      if (idx === n - 1) return slope(n - 2);
      const d0 = slope(idx - 1), d1 = slope(idx);
      if (d0 * d1 <= 0) return 0; // local extremum -> zero slope (NO overshoot!)
      // Harmonic mean weighted by interval lengths (exact Fritsch-Carlson monotonicity)
      const h0 = keys[idx][0] - keys[idx - 1][0];
      const h1 = keys[idx + 1][0] - keys[idx][0];
      const w0 = 2 * h1 + h0, w1 = h1 + 2 * h0;
      return (w0 + w1) / (w0 / d0 + w1 / d1);
    };
    const m0 = tangent(i), m1 = tangent(i + 1);
    out[k] = h00 * keys[i][1][k] + h10 * h * m0 + h01 * keys[i + 1][1][k] + h11 * h * m1;
  }
  return out;
}

function through(keys, p, eased = true) {
  const e = eased ? smooth(clamp01(p)) : clamp01(p);
  return hermiteMonotone(keys, e);
}

const glide = (a, b, p, ease = true) => a.map((v, i) => lerp(v, b[i], ease ? smooth(clamp01(p)) : clamp01(p)));

// =====================================================================
// One uninterrupted dolly. Coordinates are relative to the chamber threshold.
// Time, [camera X/Y/Z, vertical FOV, crown X/Y on the 528 × 220 gate, roll°].
// Frame the walk path, leaving all stride, breathing and head motion on the rig.
const chamberTrack = [
  [0,    [0.21, 1.69, -7.08, 15.2, 246,  9,  0]],
  [1.2,  [0.56, 1.72, -6.52, 15.6, 227,  8,  0]],
  [2,    [0.86, 1.69, -5.87, 16.4, 227,  5, -0.4]],
  [3,    [1.51, 1.89, -6.18, 16.8, 213, 12, -1.0]],
  // Rise over the near shoulder to lift the listener in the background,
  // then descend to the orb. The gate marks follow the walk path, so the
  // animated heads retain their movement relative to these points.
  [3.78, [1.61, 2.03, -6.67, 17.2, 193, 18, -2.4]],
  [4.2,  [1.54, 1.94, -6.74, 18.8, 183, 22, -3.2]],
  [5,    [1.24, 1.55, -6.59, 23.1, 157, 29, -5.0]],
  [5.74, [1.14, 1.28, -6.40, 26.2, 151, 33, -6.4]],
  [6.22, [1.46, 1.26, -6.18, 28.8, 166, 35, -6.0]],
  [7,    [2.58, 1.27, -5.51, 31.5, 222, 35, -5.2]],
  [8,    [2.12, 1.25, -5.33, 31.5, 207, 36, -5.1]],
  [9,    [1.58, 1.26, -4.93, 31.6, 193, 38, -4.8]],
  [10,   [1.05, 1.38, -4.16, 32.7, 193, 41, -4.6]],
  [11,   [0.35, 1.48, -3.68, 31.2, 202, 44, -4.1]],
  [12,   [0.21, 1.51, -3.08, 23.0, 189, 41, -3.1]],
  [13,   [0.08, 1.47, -2.00, 15.8, 154, 34, -2.1]],
  [13.8, [0.02, 1.66, -0.24, 17.7, 139, 25, -1.4]],
  [14.5, [0.13, 1.84,  1.20, 18.4, 140, 11, -2.9]],
  [15,   [0.27, 1.91,  1.87, 20.7, 151,  5, -4.9]],
  [16,   [0.43, 1.925, 2.23, 25.5, 204,  1, -2.0]],
  [17.5, [0.50, 1.94,  2.42, 29.0, 335, -3,  0]],
  [18.6, [0.61, 1.97,  2.52, 30.5, 435, -7,  0]],
];

function chamberDolly(t) {
  const [x, y, z, fov, u, v, tilt] = hermiteMonotone(chamberTrack, t);
  const lead = sampleHeroWalk(t, true);
  const pos = [x, LEDGE_Y + y, FACE_Z + z];
  const dx = x - lead.x, dz = pos[2] - lead.z;
  const focus = Math.hypot(dx, dz);
  // Undo the gate rotation, then solve the pan and tilt of the ray through
  // the desired point. Normalising by focal length keeps the arc continuous
  // through the long lens at the door and the wider view over the rail.
  const roll = tilt * Math.PI / 180;
  const focal = 110 / Math.tan(fov * Math.PI / 360);
  const right = ((u - 264) * Math.cos(roll) + (v - 110) * Math.sin(roll)) / focal;
  const up = ((110 - v) * Math.cos(roll) + (u - 264) * Math.sin(roll)) / focal;
  const elevation = Math.atan2(1.96 - y, focus);
  const pitch = Math.asin(Math.sin(elevation) * Math.hypot(1, right, up) / Math.hypot(1, up)) - Math.atan(up);
  const yaw = Math.atan2(dx, dz) + Math.atan2(right, Math.cos(pitch) - up * Math.sin(pitch));
  const look = [x - focus * Math.sin(yaw), pos[1] + focus * Math.tan(pitch), pos[2] - focus * Math.cos(yaw)];
  return { pos, look, fov, roll, focus, still: true };
}

// Times are in lab seconds. The extra camera key at 4.2 s is part of the
// same continuous move and does not mark a cut in the HD reference.
export function shots({ layout } = {}) {
  const [sx, sy, sz] = SARUMAN_BALC;
  const [gx, gy, gz] = GRIMA_BALC;
  // Exact true eye heights for scaled 1.96m Saruman (1.8776 * 1.044) & 1.75m Gríma (1.6550 * 1.057)!
  const sHead = [sx, sy + 1.84, sz];
  const gHead = [gx, gy + 1.63, gz];
  const [rx, ry, rz] = RIDGE_ORIGIN;

  // The balcony key comes across the faces from screen right. Keep it
  // below the brows' shadow line, especially in the low-angle two-shot.
  const chamberLight = { key: [0.58, 0.36, 0.72], keyColour: 0xcfd9f1, keyPower: 0.28, fill: 0.24, fillColour: 0x59677e, sky: 1.12, envMul: 0.44, indoor: 1.0, balcFacade: 0.0 };
  // One continuous pool of soft light through the cut into the walk.
  const chamberExposure = [0.78, 0.96, 0.86, 1.06];
  const balcFront = { key: [0.71, 0.24, 0.66], keyColour: 0xdadfe2, keyPower: 0.64, fill: 0.81, fillColour: 0x92aab9, sky: 1.08, balcFill: 0.94, envMul: 0.48, balcFacade: 1.0 };
  const balcClose = { key: [0.83, 0.16, 0.54], keyColour: 0xe8ebee, keyPower: 0.93, fill: 0.43, fillColour: 0x93abbc, sky: 1.02, balcFill: 0.17, envMul: 0.29, balcFacade: 1.0 };
  const grimaClose = { key: [0.87, 0.18, 0.46], keyColour: 0xe2e4e2, keyPower: 0.86, fill: 0.49, fillColour: 0x92aab9, sky: 0.98, balcFill: 0.15, envMul: 0.29, balcFacade: 1.0 };
  const exterior = { key: [-0.42, 0.68, 0.60], keyColour: 0xe8e6dc, keyPower: 1.02, fill: 0.78, sky: 1.30, envMul: 0.76, balcFacade: 0.0 };
  const ridgeLight = { key: [0.35, 0.72, 0.60], keyColour: 0xe8e6dc, keyPower: 0.98, fill: 0.72, sky: 2.15, envMul: 0.58, balcFacade: 0.0 };

  return [
    {
      name: 'chamber_walk', from: 0.00, to: 4.20,
      pose: (p) => ({
        ...chamberDolly(4.2 * p),
        blur: lerp(0.004, 0.002, smooth(p)),
        ...chamberLight,
        leadExposure: chamberExposure,
      }),
    },
    {
      name: 'chamber_to_balcony', from: 4.20, to: 18.60,
      pose: (p) => {
        const t = 4.2 + 14.4 * p;
        const indoor = 1.0 - ramp(t, 12.2, 14.4);
        return {
          ...chamberDolly(t),
          blur: lerp(0.002, 0.0005, ramp(t, 8.6, 10.2)),
          ...chamberLight,
          leadExposure: chamberExposure.map(gain => lerp(gain, 1, ramp(t, 4.2, 6.2))),
          key: [
            lerp(-0.42, chamberLight.key[0], indoor),
            lerp(0.68, chamberLight.key[1], indoor),
            lerp(0.60, chamberLight.key[2], indoor),
          ],
          keyColour: exterior.keyColour,
          keyPower: lerp(1.02, 0.28, indoor),
          fill: lerp(0.78, 0.24, indoor),
          // Blend exterior light into the chamber continuously in linear RGB.
          fillColour: undefined,
          envMul: lerp(0.76, 0.44, indoor),
          sky: lerp(1.30, 1.12, indoor),
          indoor,
        };
      },
    },

    // Frame the close-ups from the planted marks. The lens and aim
    // carry the shot offsets so the actors stay on the balcony floor.
    // Meet the listener's gaze while the candle drops below the frame.
    {
      name: 'grima_shock', from: 18.60, to: 22.14,
      pose: (p) => ({
        pos: glide([gx + 0.225, gHead[1] - 0.014, gz + 1.54], [gx + 0.185, gHead[1] - 0.009, gz + 1.48], p, false),
        look: [gx + 0.054, gHead[1] - 0.027, gz + 0.12],
        fov: 12.7, focus: 1.52, blur: 0.0055, still: true, ...grimaClose,
        followerExposure: [0.70, 1.27, 0.70, 0.81],
        followerYaw: 0.181, followerPitch: -0.058,
      }),
    },

    // Push in below the parapet, rising enough to see the hand settle.
    {
      name: 'balcony_twoshot', from: 22.14, to: 30.75,
      pose: (p) => ({
        pos: glide([-0.18, LEDGE_Y + 0.41, FACE_Z + 7.04], [0.02, LEDGE_Y + 0.51, FACE_Z + 6.48], p, false),
        look: glide([0.378, LEDGE_Y + 1.565, FACE_Z + 3.55], [0.487, LEDGE_Y + 1.666, FACE_Z + 3.55], p, false),
        fov: lerp(20.2, 19.0, p), focus: lerp(3.62, 3.12, p), blur: 0.0028, still: true, ...balcFront,
        leadExposure: [0.43, 1.30, 0.64, 1.04],
        followerExposure: [0.71, 1.26, 0.78, 1.02],
      }),
    },

    // Move across the shoulders to open up the central ranks.
    {
      name: 'rear_ots', from: 30.75, to: 35.99,
      pose: (p) => ({
        pos: glide([0.00, LEDGE_Y + 1.985, FACE_Z + 2.42], [-0.29, LEDGE_Y + 2.03, FACE_Z + 2.49], p, false),
        look: glide([2.93, LEDGE_Y - 3.84, FACE_Z + 22], [2.15, LEDGE_Y - 4.13, FACE_Z + 22], p, false),
        fov: 31.0, focus: 1.24, blur: 0.0005, still: true, ...exterior,
      }),
    },

    {
      name: 'saruman_mcu', from: 35.99, to: 39.79,
      pose: (p) => ({
        pos: glide([sHead[0] - 0.06, LEDGE_Y + 1.24, sHead[2] + 2.42], [sHead[0] - 0.05, LEDGE_Y + 1.26, sHead[2] + 2.34], p, false),
        look: [sHead[0], LEDGE_Y + 1.79, sHead[2]],
        fov: 11.9, focus: 2.43, blur: 0.0044, still: true, ...balcClose,
        leadPitch: 0.112,
        leadExposure: [0.49, 1.36, 0.86, 1.10],
      }),
    },

    // SHOT 6 (0:58.79 – 1:11.34 | 39.79s – 52.34s)
    // Descend past the balcony, then skim between the raised standards.
    // Keep pulling back through the cut. A shallow bend gives the near
    // ranks lateral motion while the tower holds the centre of the frame.
    {
      name: 'epic_crane_pullback', from: 39.79, to: 52.34,
      pose: (p) => {
        // Height, distance along the track, look height, look depth, vertical FOV.
        const [y, z, aimY, aimZ, fov] = through([
          [0.000, [32.5,  40, 34.5, 25.8, 27.0]],
          [0.160, [19.8,  73, 29.5, 22.0, 27.8]],
          [0.256, [11.8,  99, 21.9, 20.0, 28.8]],
          [0.335, [ 7.8, 119, 15.8, 17.0, 29.3]],
          [0.415, [ 5.2, 138, 10.7, 15.0, 29.8]],
          [0.495, [ 3.8, 155,  8.8, 14.0, 30.3]],
          [0.734, [ 3.5, 192,  8.5, 13.0, 31.5]],
          [1.000, [ 3.7, 222,  9.2, 12.0, 32.0]],
        ], p, false);
        // Start oblique to the balcony and settle onto the track before descending.
        const opening = 1 - ramp(p, 0, 0.119);
        const x = craneX(z) + 4.5 * (1 - ramp(p, 0, 0.256)) - 3.0 * opening;
        return {
          pos: [x, y, z], look: [3.3 * ramp(p, 0.25, 0.60) - 0.11 * opening, aimY - 0.62 * opening, aimZ], fov,
          focus: z - aimZ, blur: 0.0, ...exterior,
        };
      },
    },

    // Slightly below eye level to keep the raised staff beside the face.
    {
      name: 'to_war_cu', from: 52.34, to: 53.84,
      pose: (p) => ({
        pos: glide([sx - 0.34, sy + 1.60, sz + 1.18], [sx - 0.30, sy + 1.60, sz + 1.14], p, false),
        look: [sx - 0.008, sy + 1.786, sz + 0.04],
        fov: 13.7, focus: 1.20, blur: 0.006, still: true, ...balcClose,
        leadExposure: [0.73, 1.50, 0.98, 1.08],
        leadYaw: -0.193, leadPitch: 0.105,
      }),
    },

    // SHOT 8 (1:12.84 – 1:14.71 | 53.84s – 55.71s)
    // A raking key across the left sleeve. Keep the sky return low so
    // folds on the back and the weight of the right bell stay visible.
    {
      name: 'arms_wide_rear', from: 53.84, to: 55.71,
      pose: (p) => ({
        pos: glide([0.26, LEDGE_Y + 2.26, FACE_Z + 1.80], [0.26, LEDGE_Y + 2.26, FACE_Z + 1.86], p, false),
        look: [0.18, LEDGE_Y + 0.32, FACE_Z + 6.50],
        fov: 32.0, focus: 1.65, blur: 0.0008, ...exterior,
        key: [0.76, 0.18, 0.63], keyPower: 0.68, fill: 0.62,
        fillColour: 0xb6ccce, envMul: 0.50, balcFill: 0.29,
      }),
    },

    // Leave space on the listener's eyeline, with the candle below his chin.
    {
      name: 'grima_tear', from: 55.71, to: 58.84,
      pose: (p) => ({
        pos: glide([gx - 0.146, gHead[1] - 0.09, gz + 1.51], [gx - 0.116, gHead[1] - 0.08, gz + 1.45], p, false),
        look: [gx + 0.081, gHead[1] - 0.035, gz + 0.11],
        fov: 12.8, focus: 1.47, blur: 0.0072, still: true, ...grimaClose,
        followerExposure: [0.78, 1.30, 0.70, 0.79],
        followerYaw: -0.08, followerPitch: -0.024,
      }),
    },

    // Hold the eye line through the slow push on the last phrase.
    {
      name: 'no_dawn_cu', from: 58.84, to: 63.82,
      pose: (p) => ({
        pos: glide([sx - 0.235, sHead[1] - 0.15, sz + 1.44], [sx - 0.214, sHead[1] - 0.124, sz + 1.34], p, false),
        look: glide([sx + 0.026, sHead[1] - 0.030, sz], [sx + 0.031, sHead[1] - 0.026, sz + 0.02], p, false),
        fov: 10.8, focus: 1.40, blur: 0.008, still: true, ...balcClose,
        leadPitch: 0.055,
        leadExposure: [0.56, 1.35, 1.00, 1.0],
      }),
    },

    // Approach the column from the downhill side, closing on the bearer.
    // He starts at x = 2.85 and travels toward -X at 1.15 m/s throughout.
    {
      name: 'uruk_ridge_march', from: 63.82, to: 67.99,
      pose: (p) => ({
        pos: glide([rx - 5.5, ry + 0.82, rz + 9.0], [rx - 6.8, ry + 0.69, rz + 6.2], p, false),
        look: glide([rx + 3.4, ry + 1.58, rz + 1.12], [rx - 2.13, ry + 1.53, rz + 1.33], p, false),
        fov: 19.8, focus: lerp(11.5, 6.9, p), blur: 0.001, ...ridgeLight,
      }),
    },

    // Move alongside the bearer. His step stays in the shot instead of
    // being cancelled by the camera following every rise of the helmet.
    {
      name: 'uruk_hero_cu', from: 67.99, to: 69.72,
      pose: (p) => ({
        pos: glide([rx - 5.18, ry + 0.97, rz + 3.65], [rx - 6.81, ry + 1.02, rz + 3.73], p, false),
        look: glide([rx - 2.39, ry + 1.70, rz + 1.21], [rx - 4.06, ry + 1.61, rz + 1.32], p, false),
        fov: 12.9, focus: 3.8, blur: 0.0025, ...ridgeLight,
      }),
    },

    // Open out on the same cloth and pick up the heads under its hem.
    {
      name: 'pikes_and_banner', from: 69.72, to: 72.50,
      pose: (p) => ({
        pos: glide([rx - 6.0, ry + 1.10, rz + 8.65], [rx - 8.1, ry + 1.20, rz + 8.35], p, false),
        look: glide([rx - 5.45, ry + 2.47, rz + 1.0], [rx - 7.73, ry + 2.38, rz + 1.0], p, false),
        fov: 28.5, focus: 7.5, blur: 0.002, ...ridgeLight,
      }),
    },

    // Cross the marching files at an angle on the way up. Keep the top
    // of the tower inside the gate from the start of the crane.
    {
      name: 'finale_crane_army', from: 72.50, to: 79.00,
      pose: (p) => ({
        pos: through([
          [0.0, [-68,  6.8, 296]],
          [0.5, [-115, 34.0, 356]],
          [1.0, [-175, 82.0, 435]],
        ], p, false),
        look: glide([0, 40, 94], [0, 54, 89], p, false),
        fov: lerp(43, 40, smooth(p)),
        focus: 240, blur: 0.0,
        ...exterior,
      }),
    },

    // The courtyard occupies a fraction of the full ring. Read the live
    // layout here so changing population mid-shot reframes immediately.
    {
      name: 'finale_isengard_aerial', from: 79.00, to: FILM,
      pose: (p) => layout?.filmCompact ? {
        pos: glide([-138, 175, 646], [-52, 151, 596], p),
        look: glide([0, 48, 123], [0, 46, 140], p),
        fov: 36, focus: 480, blur: 0.0,
        ...exterior,
      } : {
        pos: glide([-45, 195, 920], [25, 175, 830], p),
        look: glide([0, 45, 35], [0, 55, 0], p),
        fov: 40, focus: 720, blur: 0.0,
        ...exterior,
      },
    },
  ];
}

export function cameraAt(list, t) {
  const shot = list.find((s) => t < s.to) ?? list.at(-1);
  const pose = shot.pose(Math.min(1, Math.max(0, (t - shot.from) / (shot.to - shot.from))));
  const near = Math.min(1, Math.hypot(...pose.pos.map((v, i) => v - pose.look[i])) / 60);
  let shake = 0.03;
  for (const [a, b] of cues.roars) shake += 0.22 * ramp(t, a, a + 0.4) * (1 - ramp(t, b, b + 0.8));
  const k = pose.still ? 0 : shake * (0.2 + near) * (pose.fov / 40);
  const wobble = (f, s) => Math.sin(t * f + s) * 0.6 + Math.sin(t * f * 2.31 + s * 1.7) * 0.4;
  pose.look = [pose.look[0] + wobble(1.3, 0.2) * k, pose.look[1] + wobble(1.7, 1.1) * k, pose.look[2] + wobble(1.1, 2.3) * k];
  pose.pos[1] = Math.max(1.2, pose.pos[1]);
  return pose;
}

export function musterUnit(unit) {
  const isPikeman = Boolean(unit?.url?.includes('uruk_pikeman'));
  const isBanner = Boolean(unit?.url?.includes('uruk_banner'));
  return {
    ...unit,
    clips: { ...(unit?.clips ?? {}), walk: 'walk', strike: 'roar', fall: 'idle' },
    pike: isPikeman || isBanner,
    banner: isBanner,
  };
}

export const roarStyles = {
  uruk: { at: 0.24, reach: 1.0, forward: 0.14, arch: 0.16, fist: 0.45, lean: 0.72 },
  gateguard: { at: 0.26, reach: 1, forward: 0.12, arch: 0.14, fist: 0.1, lean: 0.75 },
  shadow: { at: 0.2, reach: 0.92, forward: 0.22, arch: 0.22, fist: 0.75, lean: 0.95 },
  skeleton: { at: 0.32, reach: 0.85, forward: 0.05, arch: 0.1, fist: 0.15, lean: 0.6 },
};

export function addRoar(model, key) {
  const customRaise = THREE.AnimationClip.findByName(model.animations, 'raise_spear');
  if (customRaise) {
    model.animations = model.animations.filter((c) => c.name !== 'roar');
    const cloned = customRaise.clone();
    cloned.name = 'roar';
    model.animations.push(cloned);
    return;
  }
  const style = roarStyles[key] ?? roarStyles.uruk;
  if (model.animations.some((c) => c.name === 'roar')) return;
  const idle = THREE.AnimationClip.findByName(model.animations, 'idle');
  const walk = THREE.AnimationClip.findByName(model.animations, 'walk');
  const actor = clone(model.scene);
  const bone = (name) => actor.getObjectByName(name);
  const arm = bone('RightArm'), fore = bone('RightForeArm'), hand = bone('RightHand');
  const spine = bone('Spine01') ?? bone('Spine'), head = bone('Head'), hips = bone('Hips');
  const otherArm = bone('LeftArm'), otherFore = bone('LeftForeArm');
  if (!idle || !walk || !arm || !fore || !hand || !spine || !head || !hips) return;
  const rest = [];
  actor.traverse((o) => { if (o.isBone) rest.push([o, o.quaternion.clone()]); });
  const mixer = new THREE.AnimationMixer(actor);
  const first = mixer.clipAction(walk);
  first.play(); mixer.setTime(0); actor.updateMatrixWorld(true);
  const gripped = hand.getWorldQuaternion(new THREE.Quaternion());
  mixer.stopAllAction();
  const breathe = mixer.clipAction(idle);
  breathe.play();
  const at = (o) => o.getWorldPosition(new THREE.Vector3());
  mixer.setTime(0); actor.updateMatrixWorld(true);
  const out = Math.sign(at(arm).x - at(hips).x) || -1;
  const q = new THREE.Quaternion(), parent = new THREE.Quaternion(), world = new THREE.Quaternion();
  const turnWorld = (node, turn) => {
    node.getWorldQuaternion(world); node.parent.getWorldQuaternion(parent);
    node.quaternion.copy(parent.invert().multiply(turn.multiply(world))); node.updateMatrixWorld(true);
  };
  const aim = (node, child, dir) => {
    const now = at(child).sub(at(node)).normalize();
    turnWorld(node, q.clone().setFromUnitVectors(now, dir.clone().normalize()));
  };
  const hold = (node, target) => {
    node.parent.getWorldQuaternion(parent); node.quaternion.copy(parent.invert().multiply(target.clone())); node.updateMatrixWorld(true);
  };
  const across = new THREE.Vector3(1, 0, 0);
  const frames = 31, times = [], keys = new Map();
  const record = (node) => { if (!keys.has(node.name)) keys.set(node.name, []); keys.get(node.name).push(...node.quaternion.toArray()); };
  for (let f = 0; f < frames; f++) {
    const s = f / (frames - 1);
    times.push(s * PUNCH);
    for (const [o, turn] of rest) o.quaternion.copy(turn);
    mixer.setTime(s * idle.duration); actor.updateMatrixWorld(true);
    const hit = style.at, top = hit + 0.25;
    const up = s < hit ? smooth(s / hit) : s < top ? 1 : 1 - smooth((s - top) / (1 - top)) * 0.75;
    turnWorld(spine, new THREE.Quaternion().setFromAxisAngle(across, -0.1 - style.arch * up));
    turnWorld(head, new THREE.Quaternion().setFromAxisAngle(across, -0.3 - 0.3 * up));
    const reach = new THREE.Vector3(0.22 * out, lerp(0.35, style.reach, up), lerp(0.85, style.forward, up));
    aim(arm, fore, reach);
    aim(fore, hand, reach.clone().add(new THREE.Vector3(0, 0.35 * (1 - up), 0.2)));
    hold(hand, new THREE.Quaternion().setFromAxisAngle(across, style.lean * (1 - up)).multiply(gripped));
    if (otherArm && otherFore) {
      const lift = s < 0.4 ? smooth(Math.max(0, s - 0.08) / 0.32) : 1 - smooth((s - 0.4) / 0.6) * 0.8;
      aim(otherArm, otherFore, new THREE.Vector3(-0.35 * out, lerp(-0.1, lerp(-0.1, 0.8, style.fist), lift), 0.55));
    }
    for (const node of [spine, head, arm, fore, hand, otherArm, otherFore]) if (node) record(node);
  }
  const replaced = new Set([...keys.keys()].map((name) => `${name}.quaternion`));
  const stretch = PUNCH / idle.duration;
  const tracks = idle.tracks.filter((t) => !replaced.has(t.name)).map((t) => {
    const copy = t.clone(); copy.times = t.times.map((v) => v * stretch); return copy;
  });
  for (const [name, values] of keys) tracks.push(new THREE.QuaternionKeyframeTrack(`${name}.quaternion`, times, values));
  model.animations.push(new THREE.AnimationClip('roar', PUNCH, tracks));
}

// =====================================================================
// GPU PHALANX ARMY (100k–1M live Uruk-hai in organic staggered battalions!)
// =====================================================================
const _musterBannerBinders = new WeakMap();

export function createMuster(count) {
  const layout = musterLayout(count);
  const H = TOWER_H;
  const time = uniform(0);
  // Dedicated Free-Fly / Walk live animation uniforms (film script mode keeps freeMode = 0.0!)
  const freeMode = uniform(0);
  const liveClock = uniform(0);
  // A uniform branch keeps one army pipeline across the valley and basin.
  // All LODs and torch sockets address the same soldier ID and walk phase.
  const onRoad = uniform(0);
  const rolling = onRoad.greaterThan(.5);
  const chantElapsed = uniform(-10);
  const chantDuration = uniform(5.4);
  const chantSeed = uniform(0);
  const envTime = select(freeMode.greaterThan(0.5), liveClock, time);
  // Reserve upload capacity once. Generate only the active population, then
  // reuse this same texture and all compiled shader bindings across switches.
  const height = Math.ceil(FORMATION_CAPACITY / FORMATION_WIDTH);
  const data = new Uint8Array(FORMATION_WIDTH * height * 4);
  const formationTexture = new THREE.DataTexture(data, FORMATION_WIDTH, height, THREE.RGBAFormat);
  data.set(layout.positions);
  formationTexture.needsUpdate = true;
  const jitterU = uniform(layout.jitter);
  const fullCircleU = uniform(layout.fullCircle ? 1 : 0);
  // Live GPU formation cohesion dial: 0.0 = Rigid Parade Grid, 0.42 = Two Towers Film Default, 1.0 = Wild Surging Horde
  const formationScatterU = uniform(0.42);
  const setFormationScatter = (val) => {
    const v = Number(val);
    if (Number.isFinite(v)) formationScatterU.value = clamp01(v);
    return formationScatterU.value;
  };
  const compactTargets = [];
  const attachBanners = (g) => {
    if (!g) return;
    compactTargets.push(g);
    if (g.setLayout) g.setLayout(layout);
    else if (g.setLayoutMode) g.setLayoutMode(layout.filmCompact ? 'compact' : layout.fullCircle ? 'circle' : 'front');
    else g.setCompact?.(!!layout.filmCompact);
  };
  _musterBannerBinders.set(layout, attachBanners);
  const setCount = (nextCount) => {
    if (nextCount === layout.count) return layout;
    const nextLayout = musterLayout(nextCount);
    Object.assign(layout, nextLayout);
    data.set(nextLayout.positions);
    formationTexture.needsUpdate = true;
    jitterU.value = nextLayout.jitter;
    fullCircleU.value = nextLayout.fullCircle ? 1 : 0;
    const mode = nextLayout.filmCompact ? 'compact' : nextLayout.fullCircle ? 'circle' : 'front';
    for (const target of compactTargets) {
      if (target.setLayout) target.setLayout(nextLayout);
      else if (target.setLayoutMode) target.setLayoutMode(mode);
      else target.setCompact?.(!!nextLayout.filmCompact);
    }
    return layout;
  };

  const speaker = vec2(0, BALC_FRONT_Z);

  // The GPU sort, skinned meshes, impostors, shadows and torch attachments
  // all resolve the same ID. The packed map has no rejected or duplicate IDs.
  const travel = select(freeMode.greaterThan(0.5), float(0), time.sub(cues.march).max(0).mul(MARCH_SPEED));
  const place = Fn(([id]) => {
    const coord = THREE.TSL.ivec2(id.mod(uint(FORMATION_WIDTH)), id.div(uint(FORMATION_WIDTH)));
    const bytes = THREE.TSL.textureLoad(formationTexture, coord).mul(255).round().toVar();
    const anchor = bytes.xz.mul(256).add(bytes.yw).sub(32768).div(TICKS_PER_METRE);
    const jitter = vec2(hash(id.add(uint(17))), hash(id.add(uint(29)))).mul(2).sub(1);
    return anchor.add(jitter.mul(jitterU).mul(formationScatterU)).add(vec2(0, travel));
  });

  const roaring = (delay) => {
    let at = float(-1);
    cues.roars.forEach(([a, b]) => {
      const since = time.sub(a).sub(delay);
      at = select(since.greaterThanEqual(0).and(since.lessThan(b - a)), since, at);
    });
    return at;
  };

  const torchField = createMusterTorchField();
  const view = {
    formationTexture,
    torchOrder: createMusterTorchOrder(),
    basinPlace: place, travel,
    torchField,
    torchAt: torchField.at,
    soldier: Fn(([id]) => {
      const result = vec4(0).toVar();
      If(rolling, () => { result.assign(roadSoldier(id, liveClock)); })
        .Else(() => { result.assign(vec4(place(id), 1, hash(id.add(uint(7919))).mul(.22))); });
      return result;
    }),
    // The swept exclusion mask keeps every boot on the flat basin throughout
    // playback, beyond the entire talus skirt and inside the outer embankment.
    groundY: Fn(([xz]) => {
      const y = float(0).toVar();
      If(rolling, () => { y.assign(roadGround(xz)); });
      return y;
    }),
    // Face Orthanc (-Z) during speech, roars & Free Fly; turn +Z toward Gate of Isengard during finale march (Film t >= 72.5s)!
    // Organic per-soldier heading variance scales live with formationScatterU: ±2° Parade -> ±9° Film -> ±22° Horde!
    facing: Fn(([id, p = place(id)]) => {
      const marching = freeMode.lessThan(0.5).and(time.greaterThanEqual(cues.march));
      const toTower = select(fullCircleU.greaterThan(0.5), vec2(p.y, p.x), vec2(p.y.sub(speaker.y), p.x));
      const fTower = toTower.div(length(toTower).max(1e-3));
      // +Z facing in army.mjs convention (where south = -Z is (1, 0), so +Z is (-1, 0))
      const fBase = select(marching, vec2(float(-1), float(0)), fTower).toVar();
      If(rolling, () => { fBase.assign(roadHeading(p)); });
      const s = clamp(formationScatterU, float(0.0), float(1.0));
      const uFilm = clamp(s.div(0.42), float(0.0), float(1.0));
      const uHorde = clamp(s.sub(0.42).div(0.58), float(0.0), float(1.0));
      const yawSpan = mix(mix(float(0.0698), float(0.3142), uFilm), float(0.7680), uHorde);
      const w = hash(id.add(uint(101))).sub(0.5).mul(select(rolling, float(.12), yawSpan));
      const c = w.cos(), sn = w.sin();
      return vec2(fBase.x.mul(c).sub(fBase.y.mul(sn)), fBase.y.mul(c).add(fBase.x.mul(sn)));
    }),
    // Subtle realistic 1–5 inch Uruk-hai height variation (~±3.4% / ±6.3cm around 1.85m, natural bell curve!)
    size: (id) => hash(id.add(uint(4099))).add(hash(id.add(uint(7919)))).mul(0.5).sub(0.5).mul(0.068).add(1.0),
    // Organic pike-lean variance scales live with formationScatterU so pikes feel like living warriors, not cloned needles!
    lean: (id) => {
      const s = clamp(formationScatterU, float(0.0), float(1.0));
      const uFilm = clamp(s.div(0.42), float(0.0), float(1.0));
      const uHorde = clamp(s.sub(0.42).div(0.58), float(0.0), float(1.0));
      const isOut = hash(id.add(uint(5113))).lessThan(0.30);
      const leanSpan = mix(mix(float(0.052), select(isOut, float(0.22), float(0.16)), uFilm), float(0.33), uHorde);
      return hash(id.add(uint(6007))).sub(0.5).mul(leanSpan);
    },
    // action: 0 = walk (Shots 14–15 finale march), 1 = roar (pike thrust wave), 2 = idle (tense breathing/shifting)
    doing: (id, p = place(id)) => {
      const rDist = length(p.sub(speaker)).sub(muster.clear);

      // Film Script mode (freeMode == 0): exact scripted timestamps & roar cues with zero regression!
      const marching = time.greaterThanEqual(cues.march);
      const filmDelay = rDist.max(0).div(RIPPLE).add(hash(id.add(uint(577))).mul(0.14));
      const filmSince = roaring(filmDelay).toVar();
      const filmStandOrRoar = select(filmSince.greaterThanEqual(0), vec2(1, filmSince), vec2(2, time));
      const filmDoing = select(marching, vec2(0, time), filmStandOrRoar);

      // Free Fly / Walk mode (freeMode == 1): continuous liveClock + organic domain-warped alternating chant waves!
      const warp1 = sin(p.x.mul(0.022).add(p.y.mul(0.017)).add(chantSeed)).mul(42.0);
      const warp2 = cos(p.x.mul(0.039).sub(p.y.mul(0.028)).sub(chantSeed.mul(1.37))).mul(26.0);
      const freeDelay = rDist.add(warp1).add(warp2).max(0.0).div(float(RIPPLE)).add(hash(id.add(uint(577))).mul(1.1));
      const freeSince = chantElapsed.sub(freeDelay).toVar();
      const soldierDur = chantDuration.add(hash(id.add(uint(919))).sub(0.5).mul(0.65));
      const freeRoaring = freeSince.greaterThanEqual(0.0).and(freeSince.lessThan(soldierDur));
      // Continuous monotonic liveClock so army.mjs fallShare loops smoothly with varied per-soldier tempo!
      const freeDoing = select(freeRoaring, vec2(1, freeSince), vec2(2, liveClock));

      return select(rolling, vec2(0, liveClock), select(freeMode.greaterThan(0.5), freeDoing, filmDoing));
    },
  };

  // Analytical Beer Shadow Map equivalent (@takram/three-clouds style): sweeping 3D cloud shadows synced to overcastSky wind!
  const cShadow = cloudShadowAt(positionWorld.xz, envTime);

  // The curtain is centred on 575 m and its outer footing reaches 585 m.
  // Terminate the upper floor inside the wall, except under the south arch.
  const { mask, scorch, pitGlow } = createCavernGroundScorchAndGlow(positionWorld.xz, envTime, ENV_U, CAVERN_PITS);
  const gate = positionWorld.z.greaterThan(0).and(abs(positionWorld.x).lessThan(9));
  const groundMask = mask.and(length(positionWorld.xz).lessThan(gate.select(float(593),float(578))));
  // Pale dry ash-dusted churned shale & crushed quarry earth band between the rear of the army
  // (z ~ 285..565m) and the Ring Wall (matches f_19.jpg!), plus subtle pale radial ash causeway
  // spokes & concentric inner ring road for the Weta aerial vista while keeping the army zone dark wet mud!
  const gRad = length(positionWorld.xz);
  const insideRing = smoothstep(float(572.0), float(548.0), gRad);
  const quarryNoise = mx_noise_float(positionWorld.xz.mul(0.014).add(vec2(5.2, -3.8))).mul(0.5).add(0.5);
  const shaleDetail = mx_noise_float(positionWorld.xz.mul(0.062).add(vec2(-9.4, 11.7))).mul(0.5).add(0.5);
  const rearAshEdge = float(288.0).add(quarryNoise.sub(0.5).mul(54.0));
  const rearAshMask = smoothstep(rearAshEdge, rearAshEdge.add(78.0), positionWorld.z)
    .mul(insideRing)
    .mul(smoothstep(float(0.18), float(0.75), scorch));
  const rearAshLift = mix(float(1.45), float(1.95), shaleDetail.mul(0.62).add(quarryNoise.mul(0.38)));

  // Natural weathered pale-stone radial spokes (8 spokes, true metric perpendicular distance!)
  // & concentric outer ring road (r = 508m) matching the iconic Two Towers aerial establishing shot!
  // Organic multi-octave edge warp + dusty weathering mottling + natural crater-soot attenuation
  // (ZERO laser-straight neon white stripes and ZERO boxy rectangular cutoffs!).
  const gAng = atan(positionWorld.x, positionWorld.z);
  const gEdgeWarp = mx_noise_float(positionWorld.xz.mul(0.044).add(vec2(7.3, -11.9))).mul(2.4)
    .add(mx_noise_float(positionWorld.xz.mul(0.155).add(vec2(-4.1, 16.2))).mul(0.85));
  const spokePerp = abs(sin(gAng.mul(4.0))).mul(gRad).mul(0.25);
  const southMain = smoothstep(float(14.0), float(34.0), positionWorld.z)
    .mul(smoothstep(float(28.0), float(12.0), abs(positionWorld.x)));
  const spokeHalfW = mix(float(3.3), float(4.5), southMain);
  const onSpokeAsh = smoothstep(spokeHalfW.add(2.4), spokeHalfW.sub(0.8), spokePerp.add(gEdgeWarp.mul(0.55)))
    .mul(smoothstep(float(574.0), float(554.0), gRad))
    .mul(smoothstep(float(29.0), float(39.0), gRad));
  const onRingAsh = smoothstep(float(6.2), float(2.0), abs(gRad.sub(508.0)).add(gEdgeWarp.mul(0.58))).mul(insideRing);
  const onPlazaAsh = smoothstep(float(41.0), float(29.0), gRad.add(gEdgeWarp.mul(0.85)));
  const pathWeather = mx_noise_float(positionWorld.xz.mul(0.032).add(vec2(19.4, -7.2))).mul(0.5).add(0.5);
  const pathGrit = mx_noise_float(positionWorld.xz.mul(0.28).add(vec2(-11.2, 5.6))).mul(0.5).add(0.5);
  const aerialSpokeMask = max(max(onSpokeAsh, onPlazaAsh), onRingAsh)
    .mul(mix(float(0.52), float(1.0), pathWeather.mul(0.68).add(pathGrit.mul(0.32))))
    .mul(smoothstep(float(0.16), float(0.82), scorch));
  // Cap radial road brightening to ~20% max (worn churned mud roads, NOT bright graph paper!)
  const spokeLift = mix(float(1.12), float(1.22), pathGrit.mul(0.5).add(pathWeather.mul(0.5)));
  const groundLift = max(
    mix(float(1.0), rearAshLift, rearAshMask),
    mix(float(1.0), spokeLift, aerialSpokeMask),
  );
  const ashTint = mix(vec3(1.0, 1.0, 1.0), vec3(0.95, 0.96, 0.97), max(rearAshMask, aerialSpokeMask));

  const cooling = createFurnaceCooling();
  const nightPitBoost = float(1.25).add(ENV_U.nightU.mul(1.75)).mul(cooling.heatAt(positionWorld.xz));
  // Restore contrast on the aerial approach. Keep the cinematic ground
  // treatment and the close-up boot-level textures unchanged.
  const aerial = smoothstep(410, 970, length(cameraPosition.sub(positionWorld))).mul(freeMode);
  const soot = mix(vec3(.2,.158,.125), vec3(.51,.41,.32), quarryNoise)
    .mul(shaleDetail.mul(.62).add(.69));
  const worn = mix(soot, vec3(.79,.7,.56), aerialSpokeMask.mul(.88));
  const tint = mix(ashTint, worn.mul(mix(1,.48,rearAshMask)), aerial);
  const shade = vec3(cShadow.mul(scorch).mul(groundLift)).mul(tint).add(vec3(1.4, 0.35, 0.05).mul(pitGlow.min(1.25).mul(nightPitBoost)));

  return {
    layout, H, time, freeMode, liveClock, onRoad, roadCount: MARCH_COUNT, chantElapsed, chantDuration, chantSeed,
    formationScatterU, setFormationScatter,
    view, shade, armyShade: cShadow, groundMask, setCount, attachBanners, cooling,
    unit: musterUnit, prepare: (model, key) => addRoar(model, key),
  };
}

// =====================================================================
// SCENE DRESSING: ORTHANC, SARUMAN, GRIMA, RING WALL, CRANES, SMOKE,
// MISTY MOUNTAINS, AND SHOTS 11–13 HERO URUK-HAI RIDGE!
// =====================================================================
export async function dress({ scene, camera, light, hemisphere, renderer, loader, layout, H, plan, loadGlb: cachedLoadGlb, ridgeModel, setArmyActive }) {
  const clock = uniform(0), skyGain = uniform(1);
  const texLoader = new THREE.TextureLoader();
  texLoader.setCrossOrigin('anonymous');
  const loadTex = (relPath, srgb = true, repeat = true) => {
    const clean = relPath.replace(/^\/+/, '').replace(/^crossing\//, '');
    const url = crossingAssetUrl(clean);
    const localUrl = new URL(clean, import.meta.url).pathname;
    const t = texLoader.load(url, undefined, undefined, () => {
      if (url === localUrl) return;
      texLoader.load(localUrl, (fb) => {
        t.image = fb.image;
        t.needsUpdate = true;
      });
    });
    if (srgb) t.colorSpace = THREE.SRGBColorSpace;
    if (repeat) {
      t.wrapS = t.wrapT = THREE.RepeatWrapping;
      t.anisotropy = 4;
    }
    return t;
  };
  const loadTile = (relPath, srgb = true) => loadTex(relPath, srgb, true);
  const fetchGlb = cachedLoadGlb ?? ((u) => loader.loadAsync(u));
  const loadGlb = async (relPath) => {
    const clean = relPath.replace(/^\/+/, '').replace(/^crossing\//, '');
    const url = crossingAssetUrl(clean);
    const localUrl = new URL(clean, import.meta.url).pathname;
    try {
      return await fetchGlb(url);
    } catch (err) {
      if (url === localUrl) throw err;
      return fetchGlb(localUrl);
    }
  };
  // Local artist previews use the same development-only route as head
  // overrides. Only data crosses this boundary. Each consumer validates
  // its own dimensions and keeps the authored motion when a fit is absent.
  const preview = typeof location !== 'undefined'
    && ['localhost', '127.0.0.1', '[::1]'].includes(location.hostname)
    && new URLSearchParams(location.search).get('fittings') === 'local';
  async function readFit(file) {
    if (!preview) return null;
    try {
      const res = await fetch('/api/muster-preview?file=' + file, { cache: 'no-store' });
      if (res.status === 204) return null;
      if (!res.ok) throw Error(String(res.status));
      return await res.json();
    } catch (err) {
      console.warn('[muster] Could not load ' + file, err);
      return null;
    }
  }
  // Kick off all 4 hero GLBs immediately in parallel through the shared IDB/OPFS cache
  // while textures & PMREM storm IBL initialize concurrently!
  const heroGlbsPromise = Promise.all([
    loadGlb('models/orthanc.glb'),
    loadGlb('models/saruman.glb'),
    loadGlb('models/grima.glb'),
    ridgeModel ?? loadGlb('models/uruk_hero.glb'),
  ]);
  heroGlbsPromise.catch(() => {});
  // The forests load alongside. Without them the original trees still stand.
  const grownTreesPromise = classicTrees() ? null : loadGrownTrees().catch((err) => {
    console.warn('[muster] Planting the original trees:', err);
    return null;
  });
  const skyTex = loadTile('textures/overcast_sky.webp', true);
  const stoneAlb = loadTile('textures/obsidian_stone_albedo.webp', true);
  const stoneNrm = loadTile('textures/obsidian_stone_normal.webp', false);
  const wallSlateAlb = loadTile('textures/ring_wall_slate_albedo.webp', true);
  const wallSlateNrm = loadTile('textures/ring_wall_slate_normal.webp', false);
  const damStoneAlb = loadTile('textures/dam_stone_albedo.webp', true);
  const damStoneNrm = loadTile('textures/dam_stone_normal.webp', false);
  const timberAlb = loadTile('textures/dark_timber_albedo.webp', true);
  const timberNrm = loadTile('textures/dark_timber_normal.webp', false);
  const earthAlb = loadTile('textures/isengard_ground_albedo.webp', true);
  const earthNrm = loadTile('textures/isengard_ground_normal.webp', false);
  const alpineAlb = loadTile('textures/alpine_rock_albedo.webp', true);
  const alpineNrm = loadTile('textures/alpine_rock_normal.webp', false);
  const robeAlb = loadTile('textures/saruman_robe_albedo.webp', true);
  const robeNrm = loadTile('textures/saruman_robe_normal.webp', false);
  const velvetAlb = loadTile('textures/grima_velvet_albedo.webp', true);
  const velvetNrm = loadTile('textures/grima_velvet_normal.webp', false);
  const smokeTex = loadTex('textures/smoke_puff.webp', true, false);

  scene.backgroundNode = overcastSky(clock, skyTex).mul(skyGain);

  // Procedural Overcast Storm Sky IBL (PMREMGenerator) so obsidian, iron armor, halberds & orbs catch real sky reflections!
  try {
    const pmrem = new THREE.PMREMGenerator(renderer);
    const envScene = new THREE.Scene();
    const envGeo = new THREE.SphereGeometry(20, 24, 16);
    const envMat = new THREE.MeshBasicMaterial({ side: THREE.BackSide, vertexColors: true });
    const ep = envGeo.attributes.position;
    const cols = new Float32Array(ep.count * 3);
    const cZen = new THREE.Color(0x2c3a48), cHor = new THREE.Color(0xc5cdd2), cGnd = new THREE.Color(0x1f1e1b), cSun = new THREE.Color(0xf0ece0);
    const vTmp = new THREE.Vector3(), cTmp = new THREE.Color();
    for (let i = 0; i < ep.count; i++) {
      vTmp.fromBufferAttribute(ep, i).normalize();
      if (vTmp.y >= 0) cTmp.copy(cHor).lerp(cZen, Math.pow(vTmp.y, 0.55));
      else cTmp.copy(cHor).lerp(cGnd, Math.pow(-vTmp.y, 0.45));
      const sd = Math.max(0, vTmp.dot(SUN_DIR_V));
      cTmp.lerp(cSun, Math.pow(sd, 6.0) * 0.65);
      cols[i * 3] = cTmp.r; cols[i * 3 + 1] = cTmp.g; cols[i * 3 + 2] = cTmp.b;
    }
    envGeo.setAttribute('color', new THREE.BufferAttribute(cols, 3));
    envScene.add(new THREE.Mesh(envGeo, envMat));
    scene.environment = pmrem.fromScene(envScene, 0.04).texture;
    scene.environmentIntensity = 0.88;
    pmrem.dispose();
  } catch { /* fallback to directional + hemisphere lighting */ }

  // Dual Cycles-Baked 360° HDRI IBL (`orthanc_chamber_env.webp` + `isengard_overcast_env.webp`):
  // Loads & prefilters cleanly in parallel with hero GLBs so interior obsidian flutes reflect real
  // Gothic windows/candelabras and exterior shots reflect real NZ overcast sky + Orthanc negative-fill!
  let dualEnv = null;
  const dualEnvPromise = createDualEnvironmentRig(renderer, scene, {
    chamberUrl: crossingAssetUrl('textures/orthanc_chamber_env.webp'),
    exteriorUrl: crossingAssetUrl('textures/isengard_overcast_env.webp'),
    fallbackEnvTex: scene.environment,
  }).then((rig) => {
    dualEnv = rig;
    return rig;
  }).catch((err) => {
    console.warn('[muster] Dual-IBL fallback to procedural PMREM:', err);
    return null;
  });

  // Vertex-interpolated Directional Aerial Perspective matched strictly to overcast sky horizon
  // (capped slightly darker than horizon so fogged terrain can NEVER be brighter than the sky!)
  const viewDirW = positionWorld.sub(cameraPosition).normalize();
  const scatterMu = dot(viewDirW, ENV_U.sunDirU).max(0);
  const aerialCol = varying(mix(ENV_U.hazeU, ENV_U.horizonU, scatterMu.pow(3.2).mul(0.35).add(0.25)).mul(0.86));
  const mistFactor = varying(mist(positionView.z.negate(), positionWorld.y).oneMinus());
  scene.fog = null;
  scene.fogNode = fog(aerialCol, mistFactor);

  // Cool overcast daylight sun & hemisphere fill (NO night!)
  light.color.setHex(0xdae6f2);
  hemisphere.color.setHex(0xa8bacb);
  hemisphere.groundColor.setHex(0x524c42);
  const sun = new THREE.Vector3(-0.45, 0.65, 0.62).normalize();

  // Rim directional light catching silver hair, obsidian edges, and Uruk-hai steel crests
  const rim = new THREE.DirectionalLight(0xd0e2f5, 1.3);
  rim.position.set(180, 280, -450);
  scene.add(rim, rim.target);

  // 1. Await our parallel-cached 1:1 Weta Bigature Orthanc + Heroes GLBs alongside Dual-IBL!
  const [[orthancFile, sarumanFile, grimaFile, urukHeroFile], , guidePaths, offlineTrain, leadRobe, followerRobe] = await Promise.all([
    heroGlbsPromise,
    dualEnvPromise,
    readFit('guides.json'),
    readFit('train.json'),
    loadRobe('saruman'),
    loadRobe('grima'),
  ]);

  const orthanc = orthancFile.scene;
  const { windowGlowMats, candleFlameMats } = upgradeOrthancLookDev(orthanc, {
    clock,
    sunDirU: ENV_U.sunDirU,
    obsidianAlb: stoneAlb,
    obsidianNrm: stoneNrm,
  });
  dressTowerExterior(orthanc, stoneAlb, stoneNrm, ENV_U);
  scene.add(orthanc);

  // Replace only the old pedestal and the front rail, keeping both
  // side returns and the balcony slab in the original model.
  orthanc.updateMatrixWorld(true);
  const balconyPoint = new THREE.Vector3();
  const legacyBalconyPart = (posAttr, idx, matWorld) => {
    const { x, y, z } = balconyPoint.fromBufferAttribute(posAttr, idx).applyMatrix4(matWorld);
    if (x > .10 && x < 2.80 && y > 32.95 && y < 34.55 && z > 15.80 && z < 18.55) return 'pedestal';
    return legacyFrontRailPart(x, y, z);
  };
  orthanc.traverse((o) => {
    if (!o.isMesh) return;
    const name = o.name || '';
    if (/^(Orthanc_Palantir|Orthanc_Balcony_TableTop|Orthanc_ChamberWindows|Orthanc_CandleWax|Orthanc_CandleFlame)$/i.test(name)) {
      o.visible = false;
      return;
    }
    if (/^Orthanc_Balcony$/i.test(name) && o.geometry?.index && o.geometry.attributes?.position) {
      const geo = o.geometry;
      const posAttr = geo.attributes.position;
      const idxAttr = geo.index;
      const arr = idxAttr.array;
      const kept = [];
      for (let i = 0; i < arr.length; i += 3) {
        const a = arr[i], b = arr[i + 1], c = arr[i + 2];
        const part = legacyBalconyPart(posAttr, a, o.matrixWorld);
        if (part && legacyBalconyPart(posAttr, b, o.matrixWorld) === part &&
            legacyBalconyPart(posAttr, c, o.matrixWorld) === part) continue;
        kept.push(a, b, c);
      }
      if (kept.length < arr.length) {
        const Typed = arr instanceof Uint32Array ? Uint32Array : Uint16Array;
        geo.setIndex(new THREE.BufferAttribute(new Typed(kept), 1));
      }
    }
  });
  const chamber1to1 = buildOrthancChamber1to1({
    clock,
    obsidianAlb: stoneAlb,
    obsidianNrm: stoneNrm,
    ledgeY: LEDGE_Y,
    faceZ: FACE_Z,
    ENV_U,
  });
  scene.add(chamber1to1.group);

  // 2. Interior chamber: cold moonlit cyan-slate key/bounce (matches f_13.jpg & f_15.jpg)
  //    plus tightly attenuated warm candelabra accents that never wash Saruman's white robe orange!
  const chamberLights = [];
  for (const [cx, cz, col] of [[-3.2, FACE_Z - 10.40, 0xffb060], [3.2, FACE_Z - 10.40, 0xffb060], [0.0, FACE_Z - 4.65, 0xa8c8dc]]) {
    const cl = new THREE.PointLight(col, 4, 4.8, 2.2);
    cl.position.set(cx, LEDGE_Y + 2.2, cz);
    scene.add(cl);
    chamberLights.push(cl);
  }
  const hairKey = uniform(new THREE.Vector4());
  const chamberMoonKey = new THREE.SpotLight(0xa8d4ec, 26, 18, 0.85, 0.88, 1.4);
  chamberMoonKey.position.set(0.8, LEDGE_Y + 2.65, FACE_Z - 4.80);
  chamberMoonKey.target.position.set(-0.35, LEDGE_Y + 1.72, FACE_Z - 7.40);
  scene.add(chamberMoonKey, chamberMoonKey.target);

  const doorBounce = new THREE.SpotLight(0x6c9eb8, 18, 22, 0.78, 0.88, 1.4);
  doorBounce.position.set(0, LEDGE_Y + 2.4, FACE_Z + 1.5);
  doorBounce.target.position.set(0, LEDGE_Y + 1.0, FACE_Z - 8.40);
  scene.add(doorBounce, doorBounce.target);

  // This local spot doubles as the low sky bounce in the balcony portraits.
  const balcKey = new THREE.SpotLight(0xe8e4dc, 4.4, 12.0, 0.68, 0.86, 1.35);
  const highKeyPosition = new THREE.Vector3(3.10, LEDGE_Y + 4.10, FACE_Z + 5.65);
  const skyBouncePosition = new THREE.Vector3(-1.85, LEDGE_Y + 1.34, FACE_Z + 7.30);
  balcKey.position.copy(highKeyPosition);
  balcKey.target.position.set(0.10, LEDGE_Y + 1.72, FACE_Z + 3.42);
  scene.add(balcKey, balcKey.target);

  // Strong luminous warm-silver rear-left rim SpotLight (+X, +Y, +Z behind Saruman's left shoulder):
  // Active strictly in rear Shots 1c (f_19.jpg), 4 (f_28.jpg), and 8 (p3_04.jpg) so Saruman's silver hair
  // & ivory cloak edge glow brightly against the dark valley army!
  const rearRimSpot = new THREE.SpotLight(0xf0ece2, 0.0, 12.0, 0.68, 0.78, 1.20);
  rearRimSpot.position.set(2.55, LEDGE_Y + 3.45, FACE_Z + 5.75);
  rearRimSpot.target.position.set(0.28, LEDGE_Y + 1.74, FACE_Z + 3.45);
  scene.add(rearRimSpot, rearRimSpot.target);

  // Dedicated cool slate-teal atmospheric balcony-facade bounce lights positioned STRICTLY BEHIND Saruman & Gríma
  // (z = FACE_Z + 2.45 & FACE_Z + 1.35) aimed back at the carved Orthanc Gothic archway, fluted jamb piers & doors!
  // Active strictly on exterior balcony Shots 2/3/5/7/9/10 -> richly models the Orthanc stonework (f_23.jpg, f_30.jpg, p3_03.jpg!)
  // without washing out Saruman's or Gríma's chiaroscuro faces!
  const balcFacadeBounce = new THREE.SpotLight(0x74aac0, 0.0, 11.5, 1.14, 0.94, 1.32);
  balcFacadeBounce.position.set(0.0, LEDGE_Y + 3.10, FACE_Z + 2.45);
  balcFacadeBounce.target.position.set(0.0, LEDGE_Y + 1.95, FACE_Z + 0.12);
  scene.add(balcFacadeBounce, balcFacadeBounce.target);

  const balcArchFill = new THREE.PointLight(0x52889e, 0.0, 7.5, 1.8);
  balcArchFill.position.set(0.0, LEDGE_Y + 2.15, FACE_Z + 1.35);
  scene.add(balcArchFill);

  // Dedicated warm hand-held wax candle fill PointLight (#ffaa55, radius 2.2m) right near Gríma's candle tip:
  // casts subtle living golden candle glow onto Gríma's right cheek & nose while keeping the Gothic arch dark behind him!
  const grimaCandleLight = new THREE.PointLight(0xffaa55, 1.8, 2.2, 2.0);
  grimaCandleLight.position.set(GRIMA_BALC[0] - 0.17, LEDGE_Y + 1.62, GRIMA_BALC[2] + 0.28);
  scene.add(grimaCandleLight);
  const eyeLighting = { ...ENV_U, eyeKey: light, eyeBounce: balcKey, eyeRoom: chamberMoonKey };

  // Fiery smelter pit glow on left industrial flank of Isengard yard (matches balcony still!)
  const forgeLight = new THREE.PointLight(0xff6218, 850, 115, 1.5);
  forgeLight.position.set(315, 9, 265);
  scene.add(forgeLight);

  // Assemble a complete actor before replacing a live one. Cached GLBs are
  // shared by other mounts. Only release resources owned by this instance.
  const versions = { saruman: 0, grima: 0 };
  const performances = { saruman: null, grima: null };
  let hiddenBeard = false, drawLips = null, castDisposed = false;
  function buildActor(root, lead, imported = null) {
    const file = lead ? sarumanFile : grimaFile;
    const original = new Set(), skeletons = new Set(), geometries = new Set();
    const head = root.getObjectByName(lead ? LEAD.name : FOLLOWER.name);
    root.scale.setScalar(lead ? SARUMAN_SCALE : GRIMA_SCALE);
    root.traverse(o => {
      if (!o.isMesh) return;
      o.castShadow = o.receiveShadow = true;
      o.frustumCulled = false;
      original.add(o.geometry);
      if (o.skeleton) skeletons.add(o.skeleton);
      for (const mat of [o.material].flat()) original.add(mat);
    });
    const opts = { isSaruman: lead, sunDirU: ENV_U.sunDirU, nightU: ENV_U.nightU, clock };
    const corrected = !imported && calibrateHead(root, lead) ? head.geometry : null;
    if (imported) fitCastProfile(head, lead);
    const landmarks = createFaceLandmarks(root, lead);
    const release = !imported && refineHeadGeometry(root, lead);
    upgradeCharacterMaterials(root, { ...opts, sssStrength: 0.30 });
    const costume = lead ? { robeAlb, robeNrm } : { velvetAlb, velvetNrm };
    upgradeStaffAndCandle(root, lead, { ...costume, sunDirU: ENV_U.sunDirU, nightU: ENV_U.nightU });
    const materials = new Set();
    root.traverse(o => {
      if (!o.isMesh) return;
      if (o !== head && !original.has(o.geometry)) geometries.add(o.geometry);
      for (const m of [o.material].flat()) if (!original.has(m)) materials.add(m);
    });
    let hair = null;
    try {
      // The groom uses film time during playback and live time in free view.
      hair = buildHeroStrandHair(root, { ...opts, guidePaths, clock: null, hairKey, writeHairTransmittance: true });
    } catch (err) {
      console.warn('[muster] Strand fallback', err);
    }
    const controller = createCharacterController(root, file.animations, lead, costume, eyeLighting,
      offlineTrain, lead ? leadRobe : followerRobe);
    const beard = hair?.group.getObjectByName('Saruman_StrandBeard');
    if (beard) beard.visible = !hiddenBeard;
    return {
      root, hair, controller, landmarks, beard, headTracking: createHeadTracking(root, lead),
      bodyTracking: createBodyTracking(root, lead),
      expose(gains) {
        const exposure = head?.material?.userData.portraitExposure;
        if (!exposure) return;
        if (gains) exposure.value.fromArray(gains);
        else exposure.value.setScalar(1);
      },
      dispose() {
        root.removeFromParent();
        controller.dispose();
        hair?.dispose();
        if (release) release();
        corrected?.dispose();
        for (const m of materials) m.dispose();
        for (const g of geometries) g.dispose();
        for (const s of skeletons) s.dispose();
        imported?.dispose();
      },
    };
  }
  let leadActor = buildActor(clone(sarumanFile.scene), true);
  let otherActor = buildActor(clone(grimaFile.scene), false);
  let saruman = leadActor.root, grima = otherActor.root;
  scene.add(saruman, grima);

  function inspectFaces(hideBeard, draw) {
    hiddenBeard = hideBeard;
    if (leadActor.beard) leadActor.beard.visible = !hideBeard;
    drawLips = draw;
  }
  function setFaceCsv(csv, actor, fps, start) {
    return setPerformance(parseFaceCaptureCsv(csv, { actor, fps, start, allowedMorphNames: GLB_ARKIT_MORPH_NAMES }));
  }
  function setVoice(bytes, actor, start) {
    return setPerformance(parseHumanoitVoice(bytes, { actor, start, allowedMorphNames: GLB_ARKIT_MORPH_NAMES }));
  }
  function setPerformance(data) {
    if (data === null) {
      performances.saruman = performances.grima = null;
      return;
    }
    const track = parsePerformance(data, GLB_ARKIT_MORPH_NAMES);
    if (data.source === 'humanoit-speech-v1') {
      performances[track.actor] = layerSpeechTrack(performances[track.actor], track);
      return track.actor;
    }
    const body = parseBodyTrack(data.body);
    track.body = data.source === 'vision-landmarks' ? smoothBodyCapture(body) : body;
    performances[track.actor] = track;
    return track.actor;
  }

  // Shot 1a deep-shadow dim key multiplier (0.25x on Gríma during Shot 1a so he reads as a small,
  // mysterious dark hooded silhouette in background right, NOT a bright white chalk face!).
  const grimaKeyMulU = uniform(1.0);
  const grimaMatBases = [];
  function bindGrimaKey() {
    grimaMatBases.length = 0;
    const seenGrimaMats = new Set();
    grima.traverse((obj) => {
      if (!obj.isMesh || !obj.material) return;
      const mats = Array.isArray(obj.material) ? obj.material : [obj.material];
      for (let i = 0; i < mats.length; i++) {
        const m = mats[i];
        if (!m || seenGrimaMats.has(m)) continue;
        seenGrimaMats.add(m);
        grimaMatBases.push({ mat: m, env: m.envMapIntensity ?? 1.0 });
        if (m.colorNode) {
          m.colorNode = (m.transparent || m.alphaTest > 0)
            ? vec4(m.colorNode.rgb.mul(grimaKeyMulU), m.colorNode.a)
            : m.colorNode.mul(grimaKeyMulU);
          m.needsUpdate = true;
        }
        if (m.emissiveNode) {
          m.emissiveNode = m.emissiveNode.mul(grimaKeyMulU);
          m.needsUpdate = true;
        }
      }
    });
  }
  bindGrimaKey();

  // 4. Iconic Movie Isengard Landmarks: Weta-Miniature Dry-Stacked Slate Ring Wall & Monumental Gatehouse,
  //    Outer -20m 3D Excavated Mine Shafts/Cranes/Winch Wheels/Kilns, AAA Curved Cyclopean Great Dam of the River Isen
  //    + Animated Fresnel/Beer-Lambert Alpine Reservoir & River Isen, Ancient Multi-Branched Fangorn Forest + Devastated Stumps,
  //    and Glenorchy Southern Alps!
  const mountainsGroup = isengardMountains(earthAlb, alpineAlb, clock, alpineNrm);
  const valleySurface = valleySampler(mountainsGroup.geometry);
  const filmMountainMaterial = mountainsGroup.material;
  // One water state for Isengard and the continent (Original by default, Sierra on request).
  const water = createSierraWater({ clock });
  const damAndWaterGroup = buildIsengardDamAndWater({
    damStoneAlb,
    damStoneNrm,
    timberAlb,
    smokeTex,
    clock,
    sunDirU: ENV_U.sunDirU,
    nightU: ENV_U.nightU,
    cloudShadowNode: cloudShadowAt,
    getTerrainHeight: (x, z) => damFrame(x, z).along < -100 ? valleySurface(x, z) : groundYAt(x, z),
    riverCurve: RIVER_ISEN_CURVE,
    water,
    env: ENV_U,
  });
  const grown = await grownTreesPromise;
  const sheets = grown ? null : loadForestSheets();
  const renderDistU = uniform(60000);
  const atmosphere = grown ? forestAtmosphere({ renderDistU, ENV_U, clock, cloudShadow: cloudShadowAt,
    film: { color: aerialCol, amount: mistFactor } }) : null;
  const forestSurface = {};
  const forestGroup = buildFangornForestAndStumps({
    grown, atmosphere,
    sheets,
    barkAlb: timberAlb,
    timberAlb,
    smokeTex,
    clock,
    sunDirU: ENV_U.sunDirU,
    nightU: ENV_U.nightU,
    cloudShadowNode: cloudShadowAt,
    getTerrainHeight: (x, z) => Math.max(Math.abs(x), Math.abs(z)) < 2450 ? valleySurface(x, z)
      : Math.max(valleySurface(x, z), sampleMiddleEarth(x, z, forestSurface).y),
    roadX: southRoadX,
    riverIsenDist,
  });
  const caverns = buildIsengardCaverns({
    cooling: plan?.cooling,
    clock,
    cloudShadowAt,
    ENV_U,
    rockAlb: earthAlb,
    rockNrm: earthNrm,
    timberAlb,
    timberNrm,
    smokeTex,
  });
  const valley = new THREE.Group();
  // Keep geographic features independent of the much shorter crowd draw distance.
  const landscape = new THREE.Group();
  const distantFloor = new THREE.Mesh(
    new THREE.CylinderGeometry(576, 588, 42, 96),
    new THREE.MeshStandardNodeMaterial({ color: 0x46443a, roughness: .95 }),
  );
  distantFloor.position.y = -21;
  if (plan) {
    // Retain the roads, scorched rims and excavations without any crowd passes.
    distantFloor.material.colorNode = color(0x514f43).mul(plan.shade);
    distantFloor.material.maskNode = plan.groundMask;
  }
  const works = createWorks(clock);
  if (plan) plan.attachBanners(works);
  else if (layout) _musterBannerBinders.get(layout)?.(works);
  landscape.add(works);
  scene.add(valley, landscape);
  landscape.add(
    buildCinemaRingWall(575, wallSlateAlb, wallSlateNrm, clock, cloudShadowAt, ENV_U),
    damAndWaterGroup, forestGroup, mountainsGroup, distantFloor, caverns.group,
  );
  valley.add(isengardRearCourtyardProps(clock, timberAlb, timberNrm, earthAlb));

  // 5. Real halberds/pikes are baked natively on ALL 100k–1M Uruk-hai in army.mjs.
  // Pit and stack smoke is drawn together inside the cavern group.
  valley.add(smelterFlames(clock, forges, caverns.heatAt), valleyMistLayer(clock, smokeTex), airborneAsh(clock), furnaceEmbers(clock, caverns.heatAt));

  // 7. Real White-Hand battle standards are now carried in two clenched fists by live animated
  //    `uruk_banner` Uruk-hai Standard-Bearers baked natively into army.mjs (ZERO ground-planted poles!).

  // 7b. Nighttime /fire-lab Flaming Torches locked DEAD-CENTER into LIVE animated `uruk_torch`
  //     soldiers' burlap torch bowls via exact 16-sample Three.js FK tables (`TORCH_BOWL_FK`)
  //     matching `army.mjs` `walkPhase`, `strikePhase` (+ `s.w`), `fallShare`, `lean`, `size` & `turnedTo`!
  const torchIdleFkU = uniformArray(TORCH_BOWL_FK.idle.map(([x, y, z]) => new THREE.Vector3(x, y, z)));
  const torchWalkFkU = uniformArray(TORCH_BOWL_FK.walk.map(([x, y, z]) => new THREE.Vector3(x, y, z)));
  const torchRoarFkU = uniformArray(TORCH_BOWL_FK.roar.map(([x, y, z]) => new THREE.Vector3(x, y, z)));
  const sampleTorchFk = (arrU, phase, looped) => {
    const scaled = looped ? fract(phase).mul(16.0) : clamp(phase, float(0.0), float(1.0)).mul(15.0);
    const fIdx = floor(scaled);
    const frac = fract(scaled);
    const i0 = uint(fIdx).min(uint(15));
    const i1 = looped ? i0.add(uint(1)).mod(uint(16)) : i0.add(uint(1)).min(uint(15));
    return mix(arrU.element(i0), arrU.element(i1), frac);
  };

  const soldierTorchPosNodeFn = plan?.view
    ? (aSoldierId, aRoot, clk) => {
        const sid = uint(max(aSoldierId, float(0.0))).toVar();
        const s = plan.view.soldier(sid).toVar(); // vec4(x, z, keep, phaseOffset s.w in [0..0.22])
        const f = plan.view.facing(sid, s.xy).toVar();  // vec2(cos, sin) where (1,0) faces -Z
        const sc = plan.view.size(sid).toVar();
        const leanA = plan.view.lean(sid).toVar();
        const d = plan.view.doing(sid, s.xy).toVar();   // vec2(action: 0=walk, 1=roar, 2=idle, since)

        const isWalk = d.x.lessThan(0.5);
        const isRoar = d.x.greaterThanEqual(0.5).and(d.x.lessThan(1.5));

        // Exact `army.mjs` clip phase formulas (including per-soldier `s.w` & looping idle tempo!)
        const walkShare = fract(clk.sub(float(cues.march)).div(float(TORCH_BOWL_FK.durations.walk)).add(s.w));
        const roarShare = fract(d.y.div(float(TORCH_BOWL_FK.durations.roar)).add(s.w));
        const idleSpeed = hash(sid.add(uint(3137))).mul(0.48).add(0.76);
        const idleShare = fract(d.y.mul(idleSpeed).div(float(TORCH_BOWL_FK.durations.idle)).add(hash(sid.add(uint(313)))));

        const pWalk = sampleTorchFk(torchWalkFkU, walkShare, true);
        const pRoar = sampleTorchFk(torchRoarFkU, roarShare, true);
        const pIdle = sampleTorchFk(torchIdleFkU, idleShare, true);
        const localPos = select(isWalk, pWalk, select(isRoar, pRoar, pIdle)).toVar();

        // Exact `army.mjs` lean -> scale -> turnedTo(facing) -> world (s.x, 0, s.y)
        const lc = leanA.cos().toVar();
        const ls = leanA.sin().toVar();
        const leanY = localPos.y.mul(lc).sub(localPos.z.mul(ls));
        const leanZ = localPos.y.mul(ls).add(localPos.z.mul(lc));
        const sx = localPos.x.mul(sc).toVar();
        const sy = leanY.mul(sc);
        const sz = leanZ.mul(sc).toVar();

        const gy = plan.view.groundY ? plan.view.groundY(vec2(s.x, s.y)).toVar() : float(0.0);
        const wx = s.x.add(sx.mul(f.x).add(sz.mul(f.y)));
        const wy = gy.add(sy);
        const wz = s.y.add(sx.mul(f.y).negate().add(sz.mul(f.x)));
        const vis = smoothstep(float(0.4), float(0.6), s.z);
        return vec4(wx, wy, wz, vis);
      }
    : null;

  const nightTorches = createIsengardNightTorches({
    clock,
    forges,
    layout,
    soldierTorchPosNodeFn,
    torchOrder: plan?.view.torchOrder,
    basinPlace: plan?.view.basinPlace,
    travel: plan?.view.travel,
    soldierGroundYNodeFn: plan?.view?.groundY ?? null,
    soldierNodeFn: plan?.view?.soldier ?? null,
    shadowsEnabled: plan?.shadowsEnabled ?? null,
  });
  scene.add(nightTorches.group);
  if (plan?.attachBanners) plan.attachBanners(nightTorches);
  else if (layout) _musterBannerBinders.get(layout)?.(nightTorches);

  // Keep the scene light count stable by sharing the four torch slots.
  let helmsDeepMarch = null, entsMarch = null, columnMode = null;
  function ensureMarch() {
    if (helmsDeepMarch) return;
    helmsDeepMarch = createHelmsDeepMarch({ clock, soldierTorchPosNodeFn, torchField: plan?.view.torchField });
    for (const source of helmsDeepMarch.torchSystem.lights) source.layers.set(31);
    scene.add(helmsDeepMarch.group);
  }
  function ensureEnts() {
    entsMarch ??= createEntsMarch({
      scene, sunDirU: ENV_U.sunDirU, nightU: ENV_U.nightU,
      smokeTex, getTerrainHeight: groundYAt, riverCurve: RIVER_ISEN_CURVE,
    });
  }

  // 8. Dedicated Shots 11–13 Rocky Ridge + 64 dense shoulder-to-shoulder steel-armored Hero Uruk-hai marchers!
  const ridgeCtrl = buildCinemaHeroUrukRidge(scene, urukHeroFile, clock, earthAlb, earthNrm, smokeTex, RIDGE_ORIGIN, ENV_U);

  // 9. Unified HD Middle-earth World (seamless continental terrain, landmarks, ocean & Mordor volcano
  //    mounted directly in the single HD WebGPU scene — completely hidden during Film Script mode!)
  const middleEarth = createUnifiedMiddleEarth({
    grown, atmosphere, renderDistU, sheets, valleySurface, valleyWooded: forestGroup.userData.wooded, riverIsenDist,
    scene, renderer, clock, alpineAlb, alpineNrm, earthAlb, earthNrm, smokeTex, ENV_U, water,
  });
  let latestWorldInfo = null;
  let inIsengardHD = true;
  let middleEarthDisposed = false;

  // Zero-intensity lights still add work to every lit fragment. Exclude the
  // short-range interior lights from the global list, keeping their transforms
  // live and their shader set stable on both sides of the door.
  const localLights = chamberLights.slice();
  chamber1to1.group.traverse(o => { if (o.isLight) localLights.push(o); });
  for (const source of [...localLights, chamberMoonKey, doorBounce, balcKey, rearRimSpot,
    grimaCandleLight, balcFacadeBounce, balcArchFill]) source.layers.set(31);
  const daylight = [light, hemisphere, rim];
  const stageLights = [...daylight, chamberMoonKey, doorBounce, balcKey, rearRimSpot, grimaCandleLight];
  const bindLights = (root, sources) => {
    const rig = THREE.TSL.lights(sources);
    root.traverse(o => {
      if (!o.isMesh) return;
      for (const mat of Array.isArray(o.material) ? o.material : [o.material]) {
        if (mat?.isNodeMaterial && mat.lights && !mat.lightsNode) mat.lightsNode = rig;
      }
    });
    return rig;
  };
  bindLights(chamber1to1.group, [...daylight, ...localLights, chamberMoonKey, doorBounce,
    balcFacadeBounce, balcArchFill]);
  bindLights(orthanc, [...daylight, balcFacadeBounce, balcArchFill, doorBounce, chamberMoonKey]);
  const groundLights = bindLights(valley, [...daylight, forgeLight]);
  bindLights(saruman, stageLights);
  bindLights(grima, stageLights);

  async function setHead(actor, file) {
    if (!Object.hasOwn(versions, actor) || castDisposed) throw new Error('Choose a live actor.');
    const ticket = ++versions[actor];
    const lead = actor === 'saruman';
    const root = clone((lead ? sarumanFile : grimaFile).scene);
    const imported = file ? await importMusterHead(root, file, lead) : null;
    if (castDisposed || ticket !== versions[actor]) {
      imported?.dispose();
      throw new Error('The scene changed during the import.');
    }
    if (imported && !imported.ok) throw new Error(imported.reason);
    let next;
    try {
      next = buildActor(root, lead, imported);
      bindLights(root, stageLights);
    } catch (error) {
      if (next) next.dispose();
      else imported?.dispose();
      throw error;
    }
    const previous = lead ? leadActor : otherActor;
    root.visible = previous.root.visible;
    if (lead) {
      leadActor = next;
      saruman = root;
    } else {
      otherActor = next;
      grima = root;
      bindGrimaKey();
    }
    scene.add(root);
    previous.dispose();
    return imported?.report ?? null;
  }


  const armyLight = [0.68, 0.72, 0.78]; // Live time-of-day tinted daylight for the 250k–1M GPU army!
  const ending = uniform(0);
  const edge = uniform(0);
  const grade = graded(renderer, scene, camera, clock, ending, edge,
    contactShadowsOn() ? createSunContact(scene, camera, light, hemisphere) : null);
  const horizon = createHorizon(scene, camera, clock, horizonDirection);
  const focus = createHorizonFocus(camera, horizon, edge, mountainHeightAt,
    globalThis.matchMedia?.('(prefers-reduced-motion: reduce)').matches);
  const script = shots({ layout });

  // Finer clouds for the daytime sky presets and the hour slider while exploring. Fetched the first time one is chosen. The
  // LOTR sky, the night and the film always draw `plainSky`.
  const plainSky = scene.backgroundNode, fineShareU = uniform(0);
  let fineClouds = null, fineLoad = null, fineSky = null, fineWanted = true, fineArrival = 0, fineGone = false;
  function setFineClouds(on) {
    fineWanted = !!on;
    return { fine: fineWanted, ready: !!fineClouds, ...fineClouds?.stats };
  }
  function drawFineClouds(exploring, dt) {
    const daytime = exploring && fineWanted && !(envState.mode === 'lotr' && !envState.cycle);
    const share = daytime ? 1 - smooth(clamp01((ENV_U.nightU.value - 0.35) / 0.35)) : 0;
    if (share > 0) {
      fineLoad ??= import('./fineClouds.mjs').then(({ createFineClouds }) => createFineClouds({ renderer, camera })).then((made) => {
        if (fineGone) return made.dispose();
        fineClouds = made;
        fineSky = overcastSky(clock, skyTex, { layer: made.layer, share: fineShareU }).mul(skyGain);
      }).catch((error) => console.error('[muster] The finer clouds could not load', error));
    }
    const on = share > 0 && !!fineClouds;
    if (on) {
      fineArrival = Math.min(1, fineArrival + dt);
      fineShareU.value = share * smooth(fineArrival);
      fineClouds.update(ENV_U, clock.value);
    } else if (fineShareU.value > 0) {
      fineShareU.value = 0;
      fineClouds.reset();
    }
    if (fineClouds) scene.backgroundNode = on ? fineSky : plainSky;
  }

  // Live Environment state: defaults to exact Peter Jackson Two Towers overcast steel-slate (`clouds = 0.72`)!
  const envState = { mode: 'lotr', hour: 15.0, clouds: 0.72, cycle: false, torches: 'auto', march: null, ents: null };
  let lastCycleMs = 0;
  const evalEnv = {
    keyCol: new THREE.Color(0xdae6f2),
    hemiSky: new THREE.Color(0xa8bacb),
    hemiGnd: new THREE.Color(0x524c42),
    rimCol: new THREE.Color(0xd0e2f5),
    balcBase: new THREE.Color(0xd4e2f0),
    keyInt: 1.0,
    hemiInt: 1.0,
    rimInt: 1.0,
    envInt: 0.88,
    armyLight: [0.68, 0.72, 0.78],
  };

  const wrapHour = (h) => ((h % 24) + 24) % 24;

  function applyEnvUniforms() {
    const clouds = clamp01(envState.clouds);
    ENV_U.cloudCoverU.value = clouds;

    const isExactLotr = envState.mode === 'lotr' && !envState.cycle;
    if (isExactLotr) {
      const k = ENV_LOTR_KEY;
      ENV_U.sunDirU.value.copy(SUN_DIR_V);
      ENV_U.zenithU.value.copy(k.zenith);
      ENV_U.horizonU.value.copy(k.horizon);
      ENV_U.belowU.value.copy(k.below);
      ENV_U.hazeU.value.copy(k.haze);
      ENV_U.sunGlowU.value.copy(k.sunGlow);
      ENV_U.cloudLitU.value.copy(k.cloudLit);
      ENV_U.cloudAmbLowU.value.copy(k.cloudAmbLow);
      ENV_U.cloudAmbHighU.value.copy(k.cloudAmbHigh);
      ENV_U.rayleighU.value.copy(k.rayleigh);
      ENV_U.mieU.value.copy(k.mie);
      ENV_U.nightU.value = k.night;
      ENV_U.photoMixU.value = k.photoMix * clamp01(clouds / 0.72);
      // Reveal subtle clear-sky sun disc only if user drags clouds way below LOTR overcast
      ENV_U.discStrengthU.value = clouds < 0.55 ? (0.55 - clouds) * 0.9 : 0.0;
      ENV_U.gradeTintU.value.set(k.gradeTint[0], k.gradeTint[1], k.gradeTint[2]);
      ENV_U.gradeSatU.value = k.gradeSat;
      ENV_U.rayBoost = k.rayBoost;

      evalEnv.keyCol.copy(k.keyCol);
      evalEnv.hemiSky.copy(k.hemiSky);
      evalEnv.hemiGnd.copy(k.hemiGnd);
      evalEnv.rimCol.copy(k.rimCol);
      evalEnv.keyInt = k.keyInt;
      evalEnv.hemiInt = k.hemiInt;
      evalEnv.rimInt = k.rimInt;
      evalEnv.envInt = k.envInt;
      evalEnv.armyLight[0] = k.armyLight[0];
      evalEnv.armyLight[1] = k.armyLight[1];
      evalEnv.armyLight[2] = k.armyLight[2];
      return isExactLotr;
    }

    const h = wrapHour(envState.hour);
    let idx = 0;
    while (idx < ENV_TOD_KEYS.length - 2 && h > ENV_TOD_KEYS[idx + 1].h) idx++;
    const a = ENV_TOD_KEYS[idx];
    const b = ENV_TOD_KEYS[idx + 1];
    const u = clamp01((h - a.h) / Math.max(1e-6, b.h - a.h));

    computeSkyArcDir(h, ENV_U.sunDirU.value);
    ENV_U.zenithU.value.lerpColors(a.zenith, b.zenith, u);
    ENV_U.horizonU.value.lerpColors(a.horizon, b.horizon, u);
    ENV_U.belowU.value.lerpColors(a.below, b.below, u);
    ENV_U.hazeU.value.lerpColors(a.haze, b.haze, u);
    ENV_U.sunGlowU.value.lerpColors(a.sunGlow, b.sunGlow, u);
    ENV_U.cloudLitU.value.lerpColors(a.cloudLit, b.cloudLit, u);
    ENV_U.cloudAmbLowU.value.lerpColors(a.cloudAmbLow, b.cloudAmbLow, u);
    ENV_U.cloudAmbHighU.value.lerpColors(a.cloudAmbHigh, b.cloudAmbHigh, u);
    ENV_U.rayleighU.value.lerpColors(a.rayleigh, b.rayleigh, u);
    ENV_U.mieU.value.lerpColors(a.mie, b.mie, u);
    ENV_U.nightU.value = lerp(a.night, b.night, u);
    ENV_U.photoMixU.value = lerp(a.photoMix, b.photoMix, u) * clamp01(clouds / 0.72);
    ENV_U.discStrengthU.value = lerp(a.disc, b.disc, u) * clamp01(1.0 - Math.max(0, clouds - 0.35) * 1.45);
    ENV_U.gradeTintU.value.set(
      lerp(a.gradeTint[0], b.gradeTint[0], u),
      lerp(a.gradeTint[1], b.gradeTint[1], u),
      lerp(a.gradeTint[2], b.gradeTint[2], u),
    );
    ENV_U.gradeSatU.value = lerp(a.gradeSat, b.gradeSat, u);
    ENV_U.rayBoost = lerp(a.rayBoost, b.rayBoost, u);

    evalEnv.keyCol.lerpColors(a.keyCol, b.keyCol, u);
    evalEnv.hemiSky.lerpColors(a.hemiSky, b.hemiSky, u);
    evalEnv.hemiGnd.lerpColors(a.hemiGnd, b.hemiGnd, u);
    evalEnv.rimCol.lerpColors(a.rimCol, b.rimCol, u);
    evalEnv.keyInt = lerp(a.keyInt, b.keyInt, u);
    evalEnv.hemiInt = lerp(a.hemiInt, b.hemiInt, u);
    evalEnv.rimInt = lerp(a.rimInt, b.rimInt, u);
    evalEnv.envInt = lerp(a.envInt, b.envInt, u);
    evalEnv.armyLight[0] = lerp(a.armyLight[0], b.armyLight[0], u);
    evalEnv.armyLight[1] = lerp(a.armyLight[1], b.armyLight[1], u);
    evalEnv.armyLight[2] = lerp(a.armyLight[2], b.armyLight[2], u);
    return isExactLotr;
  }

  // Share dusk and dawn fades with the controls, including a live cycle.
  function torchIntensity() {
    if (envState.torches === 'off') return 0;
    if (envState.torches === 'on') return 1;
    if (envState.mode === 'lotr' && !envState.cycle) return 0;
    const hour = wrapHour(envState.hour);
    if (hour >= 19 || hour < 4.4) return 1;
    if (hour >= 17.2) return smooth((hour - 17.2) / 1.8);
    if (hour < 5.1) return 1 - smooth((hour - 4.4) / 0.7);
    return 0;
  }

  function corridorIntensity() {
    return envState.torches === 'auto' && envState.march === 'night' ? 1 : torchIntensity();
  }

  function getEnv() {
    return {
      mode: envState.mode,
      hour: envState.hour,
      clouds: envState.clouds,
      cycle: envState.cycle,
      torches: envState.torches,
      torchesLit: !envState.ents && (envState.march ? corridorIntensity() : torchIntensity()) > 0.005,
      torchDensity: nightTorches.torchDensity,
      armyTorchCount: nightTorches.torchCount,
      armyTorchCapacity: nightTorches.torchCapacity,
      torchCount: columnMode ? helmsDeepMarch.torchSystem.count : envState.ents ? 0 : nightTorches.torchCount,
      march: envState.march,
      ents: envState.ents,
    };
  }

  function setEnv(opts) {
    if (!opts || typeof opts !== 'object') return getEnv();
    const prevMode = envState.mode;
    const hasHour = typeof opts.hour === 'number' && Number.isFinite(opts.hour);
    const hasClouds = typeof opts.clouds === 'number' && Number.isFinite(opts.clouds);

    if (typeof opts.mode === 'string') {
      if (opts.mode in ENV_PRESETS) {
        envState.mode = opts.mode;
        const preset = ENV_PRESETS[opts.mode];
        envState.hour = hasHour ? wrapHour(opts.hour) : preset.hour;
        if (hasClouds) envState.clouds = clamp01(opts.clouds);
        else if (opts.mode !== prevMode) envState.clouds = preset.clouds;
      } else if (opts.mode === 'custom') {
        envState.mode = 'custom';
        if (hasHour) envState.hour = wrapHour(opts.hour);
        if (hasClouds) envState.clouds = clamp01(opts.clouds);
      }
    } else {
      if (hasHour) {
        envState.hour = wrapHour(opts.hour);
        envState.mode = 'custom';
      }
      if (hasClouds) envState.clouds = clamp01(opts.clouds);
    }

    if (typeof opts.cycle === 'boolean') {
      envState.cycle = opts.cycle;
      lastCycleMs = opts.cycle ? performance.now() : 0;
    }

    if (opts.torches === 'auto' || opts.torches === 'on' || opts.torches === 'off') {
      envState.torches = opts.torches;
    }
    if ('torchPercent' in opts) nightTorches.setTorchPercent(opts.torchPercent);
    else if ('torchDensity' in opts) nightTorches.setTorchDensity(opts.torchDensity);

    if ('march' in opts) {
      const nextMarch = opts.march === 'valley' || opts.march === 'pikes' || opts.march === 'night' ? opts.march : null;
      envState.march = nextMarch;
      if (nextMarch) ensureMarch();
      if (nextMarch && envState.ents !== null) {
        envState.ents = null;
        entsMarch.setActive(false);
      }
    }

    if ('ents' in opts) {
      const nextEnts = opts.ents === 'march' || opts.ents === 'siege' || opts.ents === 'flood' ? opts.ents : null;
      envState.ents = nextEnts;
      if (nextEnts !== null) {
        if (envState.march !== null) {
          envState.march = null;
        }
        ensureEnts();
        entsMarch.setActive(true);
        entsMarch.setMode(nextEnts);
      } else {
        entsMarch?.setActive(false);
      }
    }

    applyEnvUniforms();
    return getEnv();
  }

  // Initialize shared environment uniforms cleanly to default LOTR state on dress()
  applyEnvUniforms();

  // Live weather for exploring. Its modules are fetched the first time it is switched on. Until then, and
  // whenever the film is playing, this is a null check.
  let worldWeather = null, weatherLoad = null, weatherDisposed = false;
  const weatherWanted = { mode: 'off' };
  function setWeather(opts = {}) {
    if (typeof opts.mode === 'string') weatherWanted.mode = opts.mode;
    if (worldWeather) worldWeather.set(opts);
    else if (weatherWanted.mode !== 'off') {
      Object.assign(weatherWanted, opts);
      weatherLoad ??= import('./weather.mjs').then(({ createWorldWeather }) => {
        if (weatherDisposed) return;
        worldWeather = createWorldWeather({
          scene, camera, grade, tower: orthanc,
          calmLight: !!globalThis.matchMedia?.('(prefers-reduced-motion: reduce)').matches,
          surfaces: {
            valley: valleySurface, road: fordHeight,
            tower: { half: FACE_Z, height: TOWER_H, ledgeY: LEDGE_Y, balconyZ: BALC_FRONT_Z, balconyHalf: 8 },
            openAt: (x, z) => !isPointClearOfCaverns(x, z, 0),
          },
        });
        worldWeather.set(weatherWanted);
      }).catch((error) => {
        weatherLoad = null;
        console.error('[muster] Weather could not load', error);
      });
    }
    return getWeather();
  }
  function getWeather() {
    return worldWeather ? worldWeather.director.settings() : { ...weatherWanted, live: false };
  }

  // Lab only (?sky=allweather): AllWeatherJS's whole sky in place of ours, at the same camera, hour and weather.
  const ownSky = scene.backgroundNode;
  let otherSky = null, otherSkyLoad = null, skyChoice = 'ours';
  function setSky(id) {
    skyChoice = id === 'allweather' ? id : 'ours';
    if (skyChoice === 'allweather') {
      otherSkyLoad ??= import('./skyAllWeather.mjs')
        .then(({ createAllWeatherSky }) => createAllWeatherSky({ scene, camera, renderer }))
        .then((made) => {
          if (weatherDisposed) made.dispose();
          else otherSky = made;
        }).catch((error) => {
          otherSkyLoad = null;
          console.error('[muster] The comparison sky could not load', error);
        });
    }
    return { sky: skyChoice, ready: skyChoice === 'ours' || !!otherSky };
  }
  function drawOtherSky(exploring) {
    const on = exploring && skyChoice === 'allweather';
    if (otherSky.enabled !== on) otherSky.setEnabled(on);
    scene.backgroundNode = on ? null : ownSky;
    if (!on) return;
    const w = worldWeather?.shown ? worldWeather.state : null;
    otherSky.update({
      time: clock.value, sunDir: ENV_U.sunDirU.value, night: ENV_U.nightU.value, clouds: ENV_U.cloudCoverU.value,
      rain: w?.rain, snow: w?.snow, storm: w?.storm, haze: w ? 0.1 * w.haze : 0, wind: w?.speed,
      windX: w?.windX, windZ: w?.windZ,
      // The LOTR preset lights a 15:00 scene from 9 degrees up. Their colours need the height that hour really has.
      elevation: envState.mode === 'lotr' && !envState.cycle ? 0.79 : undefined,
      eyeY: latestWorldInfo?.altitudeM ?? camera.position.y, front: w?.front ?? null, strike: w?.strike ?? null,
    });
  }

  const _chamberHemiSky = new THREE.Color(0x59677e);
  const _chamberKey = new THREE.Color(0xcfd9f1);
  const _chamberHemiGnd = new THREE.Color(0x162229);
  const _doorwaySkyCol = new THREE.Color(0xcce2ec);
  const _rearRimCol = new THREE.Color(0xeeeae0);
  const _mordorHorizon = new THREE.Color(0x6e3222);
  const _mordorZenith = new THREE.Color(0x1b1218);
  const _mordorHaze = new THREE.Color(0x4a241c);
  const _mordorBelow = new THREE.Color(0x241312);
  const _mordorCloudLit = new THREE.Color().setRGB(0.68, 0.28, 0.16);
  const _mordorCloudAmb = new THREE.Color().setRGB(0.22, 0.10, 0.11);
  const _mordorKey = new THREE.Color(0xd8683a);
  const _mordorHemi = new THREE.Color(0x6e3828);
  const _walkSample = {};
  let crow = null;
  const crowSurface = {};
  function flightSurface(x, z) {
    if (columnMode) return helmsDeepMarch.groundHeight(x, z);
    const valleyY = valleySurface(x, z);
    if (Number.isFinite(valleyY)) {
      const { along, across } = damFrame(x, z);
      if (Math.abs(along) < 18 && Math.abs(across) < 165) return Math.max(valleyY, 112);
      if (along < 0 && along > -HEADWATER_M) {
        const stream = upstreamProfile(-along);
        if (Math.abs(across - stream.center) < stream.halfWidth) return Math.max(valleyY, stream.waterY);
      }
      return Math.max(0, valleyY);
    }
    const sample = sampleMiddleEarth(x, z, crowSurface);
    return Math.max(sample.y, sample.isWater ? sample.waterY : -Infinity, fordHeight(x, z), middleEarth.settlementFloor(x, z));
  }
  function launchCrow(yaw) {
    focus.reset();
    crow ??= createMusterCrow(scene, camera, crowContacts(flightSurface, TOWER_H, () => layout),
      root => bindLights(root, daylight));
    crow.start(yaw);
  }
  let lastHairTime = null, frameDt = 0;

  function update(t, pose, animT) {
    const envT = animT ?? t;
    clock.value = envT;
    const nowMs = performance.now();
    const sceneDt = lastHairTime === null ? 0 : Math.min(0.1, Math.max(0, envT - lastHairTime));
    const hairDt = Math.min(0.05, sceneDt);
    frameDt = sceneDt;
    lastHairTime = envT;
    ENV_U.wallClockU.value = envT;
    if (envState.cycle) {
      if (lastCycleMs > 0) {
        const dtSec = Math.min(0.25, Math.max(0, (nowMs - lastCycleMs) * 0.001));
        // 1 full 24h day/night cycle every ~48s -> 0.5 hours/sec (runs even when film clock `t` is paused!)
        envState.hour = wrapHour(envState.hour + dtSec * 0.5);
      }
      lastCycleMs = nowMs;
    } else {
      lastCycleMs = 0;
    }

    const isExactLotr = applyEnvUniforms();

    // Scripted cuts hide continental overlays. Flight selects the visible
    // roster separately from the continuous terrain and landmarks.
    const isFreeMode = (plan?.freeMode?.value ?? 0) > 0.5;
    const isFilmMode = !isFreeMode;
    // The film has no weather of its own: overcast daylight, by design.
    const weather = worldWeather ? worldWeather.advance(sceneDt, isFreeMode && !focus.immersed) : null;
    if (weather) worldWeather.paintSky(ENV_U);
    // Select the roster spatially. A camera following the road and a
    // manual flight through the same pass see the very same march.
    const inMarch = !isFilmMode && !envState.ents &&
      Math.hypot(camera.position.x - MARCH_ANCHOR.x, camera.position.z - MARCH_ANCHOR.z) < 4000;
    const mode = inMarch ? envState.march ?? 'valley' : null;
    if (columnMode !== mode) {
      if (mode) ensureMarch();
      helmsDeepMarch?.setMode(mode);
      columnMode = mode;
    }
    if (plan) plan.onRoad.value = inMarch ? 1 : 0;
    const sideScene = inMarch || !!envState.ents;
    const worldInfo = middleEarth.update(camera, sceneDt, isFilmMode, renderer.domElement.height);
    latestWorldInfo = worldInfo;
    const inIsengard = isFilmMode || (worldInfo?.isInIsengardHD ?? (camera.position.length() < 6200));
    inIsengardHD = inIsengard;
    (setArmyActive ?? plan?.setArmyActive)?.(inIsengard || inMarch);

    // Dynamic Camera near/far for 60–160 km continental sightlines without Z-fighting
    // (restores exact Film Script near = 0.08, far = 12000 whenever filming!)
    if (isFilmMode) {
      if (camera.near !== 0.08 || camera.far !== 12000) {
        camera.near = 0.08;
        camera.far = 12000;
        camera.updateProjectionMatrix();
      }
      worldFogScaleU.value = 1.0;
      if (atmosphere) atmosphere.mistU.value = 0;
    } else {
      const renderDistM = worldInfo?.renderDistM ?? 60000;
      const localGroundY = inIsengard
        ? groundYAt(camera.position.x, camera.position.z)
        : (Number.isFinite(worldInfo?.altitudeM) ? camera.position.y - worldInfo.altitudeM : 0);
      if (atmosphere) atmosphere.mistU.value = 1 - ramp(camera.position.y - localGroundY, 26, 90);
      const targetFar = Math.max(12000, renderDistM * 2.4);
      const targetNear = crow?.active ? 0.12 : Math.max(0.15, Math.min(18.0, Math.max(0, camera.position.y - localGroundY) * 0.0022));
      if (
        Math.abs(targetFar - camera.far) > camera.far * 0.05 ||
        Math.abs(targetNear - camera.near) > camera.near * 0.05
      ) {
        camera.near = targetNear;
        camera.far = targetFar;
        camera.updateProjectionMatrix();
      }
      // Dissipate the local inversion as the camera leaves the valley.
      worldFogScaleU.value = lerp(1, Math.min(.05, 2600 / renderDistM), ramp(camera.position.length(), 850, 5200));
    }

    // Smooth Mordor fiery-ash atmosphere blend near Osgiliath / Minas Morgul / Mount Doom / Barad-dûr
    // (strictly Free-Fly outside Isengard; Isengard LOTR steel-slate stays 100% untouched!)
    const mordorAsh = isFreeMode ? clamp01(worldInfo?.mordorAsh ?? 0) : 0;
    if (mordorAsh > 0.01) {
      ENV_U.horizonU.value.lerp(_mordorHorizon, mordorAsh);
      ENV_U.zenithU.value.lerp(_mordorZenith, mordorAsh);
      ENV_U.hazeU.value.lerp(_mordorHaze, mordorAsh);
      ENV_U.belowU.value.lerp(_mordorBelow, mordorAsh);
      ENV_U.cloudLitU.value.lerp(_mordorCloudLit, mordorAsh * 0.85);
      ENV_U.cloudAmbHighU.value.lerp(_mordorCloudAmb, mordorAsh * 0.85);
      ENV_U.mieU.value.lerp(_mordorHorizon, mordorAsh * 0.75);
      if (scene.fog?.color) scene.fog.color.lerp(_mordorHaze, mordorAsh);
    }

    // Only use authored visibility for the film. A custom pose or free
    // camera can see the basin from anywhere, regardless of transport time.
    const film = plan?.freeMode.value === 0 && !customPose;
    const ridge = film && t >= 63.82 && t < 72.5;
    const portraits = film && pose.balcFacade === 1;
    valley.visible = inIsengard && (!film || (!ridge && !portraits && t >= 4.2));
    const farBasin = !envState.ents && !film && !inIsengard && camera.position.length() < 45000;
    landscape.visible = valley.visible || farBasin;
    // Both sides of the seam use the exact same textures, normals and airlight.
    // Preserve authored cinematic lighting.
    if (landscape.visible && !envState.ents && !film) {
      if (!mountainsGroup.geometry.hasAttribute('aBiome')) prepareValleyBiomes(mountainsGroup.geometry);
      mountainsGroup.material = middleEarth.terrainMesh.material;
    } else {
      mountainsGroup.material = filmMountainMaterial;
    }
    works.visible = !film && !envState.ents;
    distantFloor.visible = farBasin;
    chamber1to1.group.visible = inIsengard && !sideScene;
    forestGroup.userData.setCinema?.(film);
    if (atmosphere) atmosphere.filmU.value = film ? 1 : 0;
    orthanc.visible = (inIsengard || farBasin) && !ridge;
    // Isolated faces are shot on long lenses. The other actor and their
    // non-frustum-culled groom are completely outside the camera gate.
    const castVisible = inIsengard && !sideScene && (!film || t < 63.82);
    saruman.visible = castVisible && !(film && ((t >= 18.60 && t < 22.14) || (t >= 55.71 && t < 58.84)));
    grima.visible = castVisible && !(film && ((t >= 52.34 && t < 53.84) || (t >= 58.84 && t < 63.82)));
    leadActor.bodyTracking.reset();
    otherActor.bodyTracking.reset();
    leadActor.headTracking.reset();
    otherActor.headTracking.reset();
    const sarumanState = saruman.visible && leadActor.controller.update(t, envT, performances.saruman, film ? t : envT);
    const grimaState = grima.visible && otherActor.controller.update(t, envT, performances.grima);
    if (film) {
      if (saruman.visible) leadActor.headTracking.apply(performances.saruman, t, camera, 0, pose.leadYaw, pose.leadPitch);
      if (grima.visible) otherActor.headTracking.apply(performances.grima, t, camera, grimaState.followYaw, pose.followerYaw, pose.followerPitch);
      if (saruman.visible) leadActor.bodyTracking.apply(performances.saruman, t, camera);
      if (grima.visible) otherActor.bodyTracking.apply(performances.grima, t, camera);
    }
    if (saruman.visible) leadActor.controller.finishPose(t);

    // Let gusts build and subside over the cut instead of snapping the
    // free lengths to a different position on the first frame of a shot.
    const outside = ramp(t, 12.20, 13.00);
    const surge = ramp(t, 53.65, 54.18) * (1 - ramp(t, 55.46, 55.94));
    const exposed = Math.max(
      1 - ramp(t, 18.22, 18.95),
      ramp(t, 30.40, 31.16) * (1 - ramp(t, 35.65, 36.30)),
      ramp(t, 39.42, 40.10) * (1 - ramp(t, 52.00, 52.68)),
      surge,
    );
    const groomTime = film ? t : envT;
    const windGust = 0.08 * Math.sin(groomTime * 1.15) + 0.05 * Math.sin(groomTime * 2.65 + 0.7);
    const crosswind = ramp(t, 18.2, 19.3) * (1 - ramp(t, 39.4, 40.1))
      + ramp(t, 55.6, 56.5) * (1 - ramp(t, 63.4, 64.1));
    const sarumanWind = outside * (0.36 + 0.32 * exposed + 0.28 * surge + 0.20 * crosswind + windGust);
    const grimaWind = outside * (0.23 + 0.26 * exposed + 0.17 * surge + windGust * 0.80);
    if (saruman.visible && leadActor.hair && typeof leadActor.hair.update === 'function') {
      leadActor.hair.update(hairDt, groomTime, sarumanWind, sarumanState?.jawOpen ?? 0, camera);
    }
    if (grima.visible && otherActor.hair && typeof otherActor.hair.update === 'function') {
      otherActor.hair.update(hairDt, groomTime, grimaWind, grimaState?.jawOpen ?? 0, camera);
    }

    ridgeCtrl.update(sideScene || !inIsengard ? 0 : t);
    if (ridgeCtrl.group) ridgeCtrl.group.visible = inIsengard && ridgeCtrl.group.visible;
    if (envState.ents) entsMarch.update(sceneDt);
    if (landscape.visible) {
      if (envState.ents === 'flood') caverns.setFlood(entsMarch.floodProgress, entsMarch.floodLevel);
      else caverns.setFlood(0, 0);
      caverns.update(envT);
      damAndWaterGroup.userData.update?.(hairDt, envT);
      forestGroup.userData.update?.(hairDt, envT);
    }

    const ind = film ? pose.indoor ?? 0 : 0;
    const clouds = weather ? worldWeather.clouds(envState.clouds) : envState.clouds;
    // Cloud attenuation equals exact 1.0 at LOTR default 0.72; brighter under clear skies, dimmer under storm deck
    const cloudSunMul = clouds <= 0.72
      ? lerp(1.16, 1.0, clouds / 0.72)
      : lerp(1.0, 0.65, (clouds - 0.72) / 0.28);
    const armyCloudMul = clouds <= 0.72
      ? lerp(1.09, 1.0, clouds / 0.72)
      : lerp(1.0, 0.80, (clouds - 0.72) / 0.28);

    let targetEnvIntensity = (pose.envMul ?? 0.74) * armyCloudMul;
    // A broad unshadowed return from across the parapet reaches the sockets,
    // raised palm and folds under the sleeves. Restore the high spot on cuts
    // and seeks, including a switch to a free camera or time-of-day lighting.
    const skyBounce = portraits && isExactLotr;
    leadActor.expose(film && isExactLotr && pose.leadExposure);
    otherActor.expose(film && isExactLotr && pose.followerExposure);
    balcKey.position.copy(skyBounce ? skyBouncePosition : highKeyPosition);
    ENV_U.eyeCatchlightU.value = skyBounce ? 0.13 : 0.30;
    if (isExactLotr) {
      light.color.setHex(pose.keyColour ?? 0xe8e6dc);
      if (ind) light.color.lerp(_chamberKey, ind);
      if (pose.key) sun.set(...pose.key).normalize();
      else sun.set(-0.42, 0.68, 0.60).normalize();
      light.position.copy(sun).multiplyScalar(600).add(light.target.position);
      light.intensity = 2.65 * (pose.keyPower ?? 1.02) * cloudSunMul;

      if (pose.fillColour) {
        hemisphere.color.setHex(pose.fillColour);
        hemisphere.groundColor.setHex(skyBounce ? 0x647787 : 0x1e282e);
      } else {
        hemisphere.color.setHex(0xb2c0be);
        hemisphere.groundColor.setHex(0x585344);
      }
      if (ind > 0.001) {
        hemisphere.color.lerp(_chamberHemiSky, ind);
        hemisphere.groundColor.lerp(_chamberHemiGnd, ind);
      }
      hemisphere.intensity = (pose.fillColour ? 0.90 : lerp(1.12, 0.90, ind)) * (pose.fill ?? 0.78);

      rim.color.setHex(skyBounce ? 0xc1d3df : 0xe8e4dc);
      rim.position.set(180, 280, -450);
      rim.intensity = (skyBounce ? 0.73 : 1.35) * (1 - ind * 0.88);
      balcKey.color.setHex(skyBounce ? 0xbcd2e2 : 0xe8e4dc);
      balcKey.intensity = (skyBounce ? 6.5 : 3.5) * (pose.balcFill ?? 0.88) * (1 - ind * 0.88);
      targetEnvIntensity = (pose.envMul ?? 0.76) * armyCloudMul;

      // Luminous stormy warm-olive overcast daylight for the 50k–1M Uruk-hai army (0.72 -> ~0.90 warm-olive)!
      armyLight[0] = 0.92 * armyCloudMul;
      armyLight[1] = 0.93 * armyCloudMul;
      armyLight[2] = 0.88 * armyCloudMul;
    } else {
      // Live dynamic Time-of-Day lighting following sunDirU sky arc!
      sun.copy(ENV_U.sunDirU.value);
      light.position.copy(sun).multiplyScalar(600).add(light.target.position);
      light.color.copy(evalEnv.keyCol);
      light.intensity = 2.65 * evalEnv.keyInt * (pose.keyPower ?? 1) * cloudSunMul;

      hemisphere.color.copy(evalEnv.hemiSky);
      hemisphere.groundColor.copy(evalEnv.hemiGnd);
      hemisphere.intensity = 1.15 * evalEnv.hemiInt * (pose.fill ?? 1);

      rim.color.copy(evalEnv.rimCol);
      rim.position.set(-sun.x * 380 + 120, Math.max(140, sun.y * 360 + 120), -sun.z * 380);
      rim.intensity = 1.25 * evalEnv.rimInt * (1 - ind * 0.7);

      balcKey.color.copy(evalEnv.balcBase).lerp(evalEnv.keyCol, 0.65);
      balcKey.intensity = 4.4 * (0.45 + 0.55 * evalEnv.keyInt) * (pose.balcFill ?? 1.0) * (1 - ind * 0.70);
      targetEnvIntensity = evalEnv.envInt * armyCloudMul;

      armyLight[0] = evalEnv.armyLight[0] * armyCloudMul;
      armyLight[1] = evalEnv.armyLight[1] * armyCloudMul;
      armyLight[2] = evalEnv.armyLight[2] * armyCloudMul;
    }
    if (mordorAsh > 0.01) {
      light.color.lerp(_mordorKey, mordorAsh * 0.55);
      hemisphere.color.lerp(_mordorHemi, mordorAsh * 0.55);
    }
    if (weather) {
      worldWeather.paintLight({ light, hemisphere, rim, armyLight });
      targetEnvIntensity *= worldWeather.ambient;
    }
    skyGain.value = (pose.sky ?? 1) * (1 + 1.8 * ramp(t, 4.7, 7.2) * (1 - ramp(t, 10.8, 14)));

    // Keep chamber geometry, the reflection handover and the actor lights on
    // the camera's clock. A custom pose can omit the cinematic lighting data.
    const inChamber = pose.indoor ?? (1 - ramp(t, 12.2, 14.4));
    if (dualEnv) {
      dualEnv.apply(inChamber, targetEnvIntensity);
    } else {
      scene.environmentIntensity = targetEnvIntensity;
    }
    chamber1to1.update(t, envT, inChamber);
    // Cool slate-teal atmospheric balcony-facade bounce strictly active on exterior balcony Shots 2/3/5/7/9/10
    // so the carved Gothic Orthanc stonework & archway behind Saruman & Gríma read richly out of the dark!
    const balcFacadeW = (pose.balcFacade ?? 0) * (1 - inChamber) * (1 - ENV_U.nightU.value * 0.65);
    balcFacadeBounce.intensity = 14.0 * balcFacadeW;
    balcArchFill.intensity = 4.6 * balcFacadeW;
    const candleFlick = 0.92 + 0.08 * Math.sin(t * 11.3);
    // Keep Shot 1b free of warm ginger candle wash on Saruman's cool white robe & hair!
    const turn = ramp(t, 3.2, 4.3);
    // A camera exposing for the unlit hall sees a bright exterior until it
    // passes through the arch. Depth keeps both actors and the rail in front.
    const threshold = film ? ramp(t, 5.2, 6.8) * (1 - ramp(t, 10.0, 13.55)) : 0;
    grade.expose(threshold * (1 - ENV_U.nightU.value), film ? inChamber : 0, turn, t);
    const shot1CandMul = lerp(0.38, 0.24, turn);
    for (const cl of chamberLights) cl.intensity = (2.0 * shot1CandMul * inChamber) * candleFlick;
    // Shot 1a (t < 4.2s): dim Gríma cleanly to 0.25x key so he reads as a dark hooded silhouette in background right!
    const grimaMul = lerp(0.12, 1.0, ramp(t, 3.0, 3.95));
    grimaKeyMulU.value = grimaMul;
    for (let i = 0; i < grimaMatBases.length; i++) {
      grimaMatBases[i].mat.envMapIntensity = grimaMatBases[i].env * grimaMul;
    }

    // The room key follows the turn. A fixed target behind the table
    // left the walking figures outside its cone on the way to the door.
    const crossing = ramp(t, 4.0, 6.1) * (1 - ramp(t, 12.2, 14.4));
    // Keep the diffuse return on the back of the robe until daylight has
    // taken over. Otherwise only the orange candle reaches it in the arch.
    const follow = ramp(t, 4.0, 6.1);
    chamberMoonKey.color.setHex(0xc4cfee).lerp(_chamberHemiSky, turn * 0.18)
      .lerp(_doorwaySkyCol, crossing * 0.76);
    chamberMoonKey.angle = lerp(0.52, 0.96, turn);
    chamberMoonKey.distance = lerp(4.6, 18, turn);
    chamberMoonKey.position.set(
      lerp(saruman.position.x + 1.65, 0.85, turn), LEDGE_Y + lerp(2.40, 2.85, turn),
      lerp(saruman.position.z + 1.65, lerp(FACE_Z - 2.60, saruman.position.z - 1.8, follow), turn),
    );
    chamberMoonKey.target.position.set(
      lerp(saruman.position.x, (saruman.position.x + grima.position.x) * 0.5, turn), LEDGE_Y + lerp(1.72, 1.52, turn),
      lerp(saruman.position.z, lerp(FACE_Z - 3.60, saruman.position.z, follow), turn),
    );
    // The arch lights the edges. Keep the return from the dark chamber
    // low so the deep folds don't fill with frontal light at the threshold.
    chamberMoonKey.intensity = lerp(7.5, 14.8, turn) * (1 - 0.64 * crossing) * inChamber;
    chamberMoonKey.target.updateMatrixWorld();
    const moon = chamberMoonKey.position;
    hairKey.value.set(moon.x, moon.y, moon.z, film ? inChamber : 0);

    // Strong luminous warm-silver rear-left rim light (+X, +Y, +Z behind Saruman's left shoulder)
    // in rear balcony Shots 1c (12.2..18.6s), 4 (30.75..35.99s), and 8 (53.84..55.71s) so Saruman's
    // silver hair & ivory cloak edge glow brightly against the dark valley army (f_19, f_28, p3_04)!
    const rearRim1c = ramp(t, 13.2, 14.25) * (1.0 - ramp(t, 18.4, 18.6));
    const rearRim4  = ramp(t, 30.7, 31.0) * (1.0 - ramp(t, 35.8, 36.0));
    const rearRim8  = t >= 53.84 && t < 55.71 ? 0.61 : 0;
    const rearRimW  = Math.max(rearRim1c, rearRim4, rearRim8) * (1.0 - ENV_U.nightU.value * 0.65);
    if (rearRimW > 0.005) {
      rim.color.lerp(_rearRimCol, rearRimW);
      rim.position.set(
        lerp(rim.position.x, 280, rearRimW),
        lerp(rim.position.y, 260, rearRimW),
        lerp(rim.position.z, 420, rearRimW),
      );
      rim.intensity = lerp(rim.intensity, 2.45, rearRimW);
    }
    rearRimSpot.intensity = 18.0 * rearRimW;
    rearRimSpot.target.updateMatrixWorld();
    // Shot 1c-mid (9.0..12.2s, peak 10.5s Doorway Exit): cool pale silver-cyan overcast backlight
    // grazing Saruman's ivory robe & silver hair as he crosses the rounded balcony doorway!
    const doorwayExitW = ramp(t, 8.8, 9.8) * (1.0 - ramp(t, 12.1, 13.6)) * (1.0 - ENV_U.nightU.value * 0.75);
    if (doorwayExitW > 0.005) {
      rim.color.lerp(_doorwaySkyCol, doorwayExitW * 0.65);
      rim.position.set(
        lerp(rim.position.x, 28, doorwayExitW),
        lerp(rim.position.y, 195, doorwayExitW),
        lerp(rim.position.z, 420, doorwayExitW),
      );
      rim.intensity += 0.55 * doorwayExitW;
    }
    doorBounce.color.setHex(0x6c9eb8).lerp(_doorwaySkyCol, doorwayExitW * 0.72);
    doorBounce.intensity = (9.5 + 11.5 * doorwayExitW) * inChamber;
    for (const wm of windowGlowMats) {
      wm.emissiveIntensity = 0.04 + 0.34 * inChamber;
    }
    for (const cm of candleFlameMats) {
      cm.emissiveIntensity = 3.6 * inChamber;
    }
    // Gríma's candle is extinguished on the windy balcony (p3_06.jpg & f_23.jpg) so keep zero warm orange
    // light outside on the balcony (eliminates warm stain on Gríma's pale alabaster cheek in Shot 9!).
    const gyaw = grima.rotation.y;
    const gcx = -0.15 * Math.cos(gyaw) + 0.28 * Math.sin(gyaw);
    const gcz = 0.15 * Math.sin(gyaw) + 0.28 * Math.cos(gyaw);
    grimaCandleLight.position.set(grima.position.x + gcx, grima.position.y + 1.50, grima.position.z + gcz);
    grimaCandleLight.intensity = (0.22 + 0.25 * crossing * (1 - ramp(t, 8.8, 10.2))) * inChamber
      * (0.94 + 0.06 * Math.sin(envT * 13.7));
    // Boost burning smelter pit light dramatically at dusk & night (zero out outside Isengard without toggling visibility)!
    const nightForgeBoost = 1.0 + ENV_U.nightU.value * 1.55;
    const forgeFlick = 0.88 + 0.12 * Math.sin(envT * 9.585);
    forgeLight.intensity = inIsengard ? 820 * nightForgeBoost * forgeFlick : 0;

    // Nighttime /fire-lab torches + Helm's Deep March corridor (smooth day/night activation, 0ms toggle!)
    forestGroup.visible = !farBasin || camera.position.length() < 18000;
    const isengardTorchInt = torchIntensity();
    const armyMarchDist = (plan?.freeMode?.value > 0.5) ? 0.0 : Math.max(0, t - cues.march) * MARCH_SPEED;
    const lmCount = nightTorches.landmarkCount;
    const baseTorches = nightTorches.baseTorches;
    const evalTorchPos = baseTorches
      ? (i, outX, outY, outZ) => {
          const bt = baseTorches[i];
          outX[i] = bt.x;
          outY[i] = bt.y;
          outZ[i] = bt.z + (i >= lmCount ? armyMarchDist : 0.0);
        }
      : null;
    // Keep nightTorches lights permanently visible = true with intensity = 0 outside Isengard so WebGPU LightsNode NEVER recompiles!
    nightTorches.update((sideScene || !inIsengard) ? 0 : isengardTorchInt, camera, envT, !sideScene && inIsengard, evalTorchPos);
    if (!inMarch) nightTorches.computeFlames(renderer, camera, armyMarchDist);
    if (!inMarch) plan?.view.torchField.update(nightTorches.torchBearers, nightTorches.intensityU.value, armyMarchDist, undefined, nightTorches.denseSources);

    if (inMarch) {
      // The Night March has its own torchlit rain. Weather drives those streaks there instead of adding a second set.
      helmsDeepMarch.update(envT, camera, corridorIntensity(), envState.march === 'night' ? (weather ? worldWeather.marchRain : 1) : 0);
      const marchLights = helmsDeepMarch.torchSystem.lights;
      for (let i = 0; i < marchLights.length; i++) {
        const source = marchLights[i], active = nightTorches.lights[i];
        active.position.copy(source.position);
        active.intensity = source.intensity;
      }
    }

    ending.value = film ? ramp(t, FILM - 1.2, FILM - 0.05) : 0;
    return weather ? worldWeather.flash : 0;
  }

  let pose = null, customPose = false;
  const render = () => {
    // Reuse the same camera and grading pass. Skip everything behind the
    // pupil only after the vision has expanded across the whole viewport.
    if (focus.immersed) return horizon.drawImmersed(grade.renderFast);
    if (landscape.visible && forestGroup.visible) {
      // The forest is a backdrop behind the moving roster on the approach.
      forestGroup.userData.updateLod(camera, renderer.domElement.height * (envState.ents === 'march' ? 0.5 : 1));
    }
    const filmed = pose && plan?.freeMode.value !== 1;
    if (otherSky) drawOtherSky(!filmed);
    if (scene.backgroundNode) drawFineClouds(!filmed, frameDt);
    if (filmed) {
      grade.lens(pose.focus ?? Math.hypot(...pose.pos.map((v, i) => v - pose.look[i])),
        pose.blur ?? 0, pose.indoor ?? pose.balcFacade ?? 0);
      grade.render();
    } else {
      // Free Camera: ultra-lean 1-sample zero-depth cinema grade (gives the exact Two Towers HDR teal mood at ~55 FPS!)
      if (worldWeather?.shown) worldWeather.render({ streaks: !(columnMode && envState.march === 'night') });
      else grade.renderFast();
    }
    if (drawLips) {
      const sample = read => {
        const points = read(camera);
        // The 12:5 cinema gate also clips projections inside the frustum.
        if (filmed) {
          const aspect = renderer.domElement.width / renderer.domElement.height;
          for (const p of points) {
            p.visible &&= Math.abs(p.y - 0.5) < aspect / 4.8 && Math.abs(p.x - 0.5) < 1.2 / aspect;
          }
        }
        return points;
      };
      drawLips(saruman.visible ? sample(leadActor.landmarks) : [], grima.visible ? sample(otherActor.landmarks) : []);
    }
  };

  return {
    H, balcony: SARUMAN_BALC, figure: [SARUMAN_BALC[0], SARUMAN_BALC[1] + 1.84, SARUMAN_BALC[2]],
    grey: 0.25, sun,
    get showArmy() { return !focus.immersed && ((inIsengardHD && valley.visible) || !!columnMode) && !envState.ents; },
    get inIsengardHD() { return inIsengardHD; },
    middleEarth,
    getWorldPlacePose(placeId, fraction = MARCH_ANCHOR.fraction) {
      return placeId === 'deeping-road' ? worldRoadPose(fraction, valleySurface) : middleEarth.getPlacePose(placeId);
    },
    traceRoad(active) { middleEarth.traceRoad(active); },
    setRenderDistance(meters) { return middleEarth.setRenderDistance(meters); },
    /** Water look for Isengard and the continent: { style: 'original' | 'sierra', clarity, wind }. */
    setWater(opts) { return water.set(opts); },
    getWater() { return water.get(); },
    /** Weather for exploring: { mode: 'off' | 'rain' | 'storm' | 'snow' }. The film never has any. */
    setWeather, getWeather, setSky,
    /** Sound cues: the state now, and the strikes whose light reached the viewer this frame. */
    get weatherSound() { return worldWeather?.shown ? worldWeather : null; },
    getWorldState() {
      return {
        ...(latestWorldInfo ?? {
          isInIsengardHD: inIsengardHD,
          mordorAsh: 0,
          activePlace: null,
          nearestPlace: null,
          distFromIsengardM: Math.hypot(camera.position.x, camera.position.z),
          altitudeM: Math.max(0, camera.position.y - groundYAt(camera.position.x, camera.position.z)),
          streaming: false,
          renderDistM: 60000,
        }),
        crow: crow?.status,
        columnCount: columnMode ? MARCH_COUNT : 0,
        places: typeof middleEarth.getPlaces === 'function' ? middleEarth.getPlaces() : WORLD_PLACES,
      };
    },
    followScene(camera) {
      if (envState.ents) entsMarch.frameCamera(camera);
    },
    launchCrow,
    get crow() { return crow; },
    walkHeight(x, y, z) {
      if (columnMode) return helmsDeepMarch.groundHeight(x, z) + 1.85;
      if (inIsengardHD) {
        if (y > LEDGE_Y - 5 && Math.abs(x) < 8 && z >= 5 && z < FACE_Z + 5) return LEDGE_Y + 1.85;
        return Math.max(0, valleySurface(x, z), sampleMiddleEarth(x, z, _walkSample).y) + 1.85;
      }
      const sampled = sampleMiddleEarth(x, z, _walkSample);
      if (Number.isFinite(sampled?.y)) return Math.max(sampled.y, fordHeight(x, z), middleEarth.settlementFloor(x, z)) + 1.85;
      if (Number.isFinite(latestWorldInfo?.altitudeM)) return (camera.position.y - latestWorldInfo.altitudeM) + 1.85;
      return groundYAt(x, z) + 1.85;
    },
    dispose() {
      weatherDisposed = true;
      worldWeather?.dispose();
      worldWeather = null;
      otherSky?.dispose();
      otherSky = null;
      if (!middleEarthDisposed) {
        middleEarthDisposed = true;
        mountainsGroup.material = filmMountainMaterial;
        middleEarth.dispose();
        sheets.dispose();
      }
      crow?.dispose();
      water.dispose();
      focus.reset();
      horizon.dispose();
      fineGone = true;
      fineClouds?.dispose();
      grade.dispose();
      entsMarch?.dispose();
      helmsDeepMarch?.dispose();
      nightTorches.dispose();
      castDisposed = true;
      leadActor.dispose();
      otherActor.dispose();
    },
    update: (t, given, animT) => {
      // Entering a side scene from a paused interior must use the exterior
      // key and reflection settings. Keep the live environment clock separate.
      const exterior = !!(envState.ents || envState.march);
      customPose = exterior || !!given;
      const lightingTime = exterior ? 47 : t;
      pose = exterior ? cameraAt(script, lightingTime) : given ?? cameraAt(script, t);
      return update(lightingTime, pose, animT ?? t);
    },
    updateHorizon(dt, free) { focus.step(dt, free && !envState.ents, middleEarth.eyeTarget, middleEarth.visibleTowerEye); },
    resetHorizon: focus.reset,
    setEnv, getEnv,
    /** Lab: false goes back to the original daytime clouds. */
    setFineClouds,
    layout, armyLight, groundLights, render, inspectFaces, setPerformance, setHead, setFaceCsv, setVoice,
  };
}

// =====================================================================
// EXACT AUDIO-LOCKED 52-ARKIT FACS PHONEME / VISEME + EMOTION ENGINE
// Measured at 50ms FFT vocal-formant resolution directly from lotr-preview.mp3!
// Maps cleanly by normalized name onto all 52 ARKit FACS morph targets
// (plus `mouthOpen` compatibility alias) & drives dynamic TSL facial wrinkles!
// =====================================================================
export const GLB_ARKIT_MORPH_NAMES = ARKIT_52_SHAPES;

// Full coordinated FACS muscle groups per viseme class:
//   MBP  -> Bilabials (mouthClose + mouthPress + mouthRollUpper/Lower)
//   FV   -> Labiodentals (mouthRollLower + mouthUpperUp + jawOpen 0.15)
//   TH   -> Dentals (tongueOut + jawOpen + mouthStretch)
//   SZ   -> Sibilants (mouthStretch + mouthDimple + jawOpen 0.22)
//   EE   -> Wide vowels (mouthStretch + mouthDimple + mouthSmile + jawOpen 0.28)
//   EH/AA-> Mid/open vowels
//   AW/OH/OO -> Rounded vowels (mouthFunnel + mouthPucker + jawForward + jawOpen)
//   ROAR -> Open shouts ("TO WAR!!", "NO DAWN FOR MEN!!": jawOpen 0.84 + upper/lower lip pull + noseSneer + browDown + cheekSquint)
const VISEME_POSES = {
  SIL:  { jawOpen: 0.00, mouthOpen: 0.00, mouthClose: 0.00, mouthPress: 0.00, mouthRollUpper: 0.00, mouthRollLower: 0.00, mouthFunnel: 0.00, mouthPucker: 0.00, mouthStretch: 0.00, mouthDimple: 0.00, mouthSmile: 0.00, mouthFrown: 0.00, mouthUpperUp: 0.00, mouthLowerDown: 0.00, mouthShrugLower: 0.00, jawForward: 0.00, tongueOut: 0.00, cheekPuff: 0.00 },
  MBP:  { jawOpen: 0.02, mouthOpen: 0.00, mouthClose: 0.78, mouthPress: 0.64, mouthRollUpper: 0.36, mouthRollLower: 0.44, mouthFunnel: 0.04, mouthPucker: 0.24, mouthStretch: 0.00, mouthDimple: 0.08, mouthSmile: 0.00, mouthFrown: 0.22, mouthUpperUp: 0.00, mouthLowerDown: 0.00, mouthShrugLower: 0.18, jawForward: 0.00, tongueOut: 0.00, cheekPuff: 0.08 },
  FV:   { jawOpen: 0.15, mouthOpen: 0.10, mouthClose: 0.12, mouthPress: 0.14, mouthRollUpper: 0.04, mouthRollLower: 0.66, mouthFunnel: 0.10, mouthPucker: 0.12, mouthStretch: 0.18, mouthDimple: 0.10, mouthSmile: 0.04, mouthFrown: 0.08, mouthUpperUp: 0.38, mouthLowerDown: 0.08, mouthShrugLower: 0.20, jawForward: 0.02, tongueOut: 0.00, cheekPuff: 0.00 },
  TH:   { jawOpen: 0.24, mouthOpen: 0.21, mouthClose: 0.00, mouthPress: 0.00, mouthRollUpper: 0.00, mouthRollLower: 0.08, mouthFunnel: 0.08, mouthPucker: 0.04, mouthStretch: 0.22, mouthDimple: 0.12, mouthSmile: 0.06, mouthFrown: 0.05, mouthUpperUp: 0.18, mouthLowerDown: 0.18, mouthShrugLower: 0.06, jawForward: 0.06, tongueOut: 0.28, cheekPuff: 0.00 },
  SZ:   { jawOpen: 0.20, mouthOpen: 0.18, mouthClose: 0.00, mouthPress: 0.00, mouthRollUpper: 0.00, mouthRollLower: 0.04, mouthFunnel: 0.14, mouthPucker: 0.06, mouthStretch: 0.46, mouthDimple: 0.30, mouthSmile: 0.16, mouthFrown: 0.06, mouthUpperUp: 0.28, mouthLowerDown: 0.22, mouthShrugLower: 0.08, jawForward: 0.08, tongueOut: 0.04, cheekPuff: 0.00 },
  EE:   { jawOpen: 0.28, mouthOpen: 0.25, mouthClose: 0.00, mouthPress: 0.00, mouthRollUpper: 0.00, mouthRollLower: 0.00, mouthFunnel: 0.04, mouthPucker: 0.00, mouthStretch: 0.64, mouthDimple: 0.38, mouthSmile: 0.24, mouthFrown: 0.02, mouthUpperUp: 0.24, mouthLowerDown: 0.26, mouthShrugLower: 0.04, jawForward: 0.04, tongueOut: 0.00, cheekPuff: 0.00 },
  EH:   { jawOpen: 0.46, mouthOpen: 0.42, mouthClose: 0.00, mouthPress: 0.00, mouthRollUpper: 0.00, mouthRollLower: 0.00, mouthFunnel: 0.14, mouthPucker: 0.04, mouthStretch: 0.38, mouthDimple: 0.18, mouthSmile: 0.10, mouthFrown: 0.04, mouthUpperUp: 0.20, mouthLowerDown: 0.38, mouthShrugLower: 0.02, jawForward: 0.04, tongueOut: 0.00, cheekPuff: 0.00 },
  AA:   { jawOpen: 0.68, mouthOpen: 0.64, mouthClose: 0.00, mouthPress: 0.00, mouthRollUpper: 0.00, mouthRollLower: 0.00, mouthFunnel: 0.18, mouthPucker: 0.04, mouthStretch: 0.16, mouthDimple: 0.08, mouthSmile: 0.04, mouthFrown: 0.06, mouthUpperUp: 0.26, mouthLowerDown: 0.56, mouthShrugLower: 0.00, jawForward: 0.04, tongueOut: 0.00, cheekPuff: 0.00 },
  AW:   { jawOpen: 0.62, mouthOpen: 0.58, mouthClose: 0.00, mouthPress: 0.00, mouthRollUpper: 0.00, mouthRollLower: 0.00, mouthFunnel: 0.58, mouthPucker: 0.28, mouthStretch: 0.08, mouthDimple: 0.04, mouthSmile: 0.00, mouthFrown: 0.08, mouthUpperUp: 0.18, mouthLowerDown: 0.48, mouthShrugLower: 0.00, jawForward: 0.12, tongueOut: 0.00, cheekPuff: 0.04 },
  OH:   { jawOpen: 0.44, mouthOpen: 0.40, mouthClose: 0.00, mouthPress: 0.00, mouthRollUpper: 0.00, mouthRollLower: 0.00, mouthFunnel: 0.74, mouthPucker: 0.56, mouthStretch: 0.02, mouthDimple: 0.00, mouthSmile: 0.00, mouthFrown: 0.08, mouthUpperUp: 0.10, mouthLowerDown: 0.28, mouthShrugLower: 0.04, jawForward: 0.16, tongueOut: 0.00, cheekPuff: 0.06 },
  OO:   { jawOpen: 0.28, mouthOpen: 0.24, mouthClose: 0.00, mouthPress: 0.04, mouthRollUpper: 0.00, mouthRollLower: 0.00, mouthFunnel: 0.80, mouthPucker: 0.88, mouthStretch: 0.00, mouthDimple: 0.00, mouthSmile: 0.00, mouthFrown: 0.06, mouthUpperUp: 0.06, mouthLowerDown: 0.14, mouthShrugLower: 0.08, jawForward: 0.20, tongueOut: 0.00, cheekPuff: 0.06 },
  ROAR: { jawOpen: 0.30, mouthOpen: 0.28, mouthClose: 0.00, mouthPress: 0.00, mouthRollUpper: 0.28, mouthRollLower: 0.20, mouthFunnel: 0.62, mouthPucker: 0.30, mouthStretch: 0.00, mouthDimple: 0.00, mouthSmile: 0.00, mouthFrown: 0.05, mouthUpperUp: 0.00, mouthLowerDown: 0.04, mouthShrugLower: 0.00, jawForward: 0.10, tongueOut: 0.00, cheekPuff: 0.02 },
};

// Audio-locked syllable segments [tStart, tEnd, visemeKey, intensity]
const SARUMAN_VISEMES = [
  // "Tens of thousands." (7.20..8.54s)
  [7.20, 7.26, 'TH', 0.85], [7.26, 7.38, 'EH', 0.95], [7.38, 7.48, 'SZ', 0.80],
  [7.70, 7.78, 'AA', 0.65], [7.78, 7.86, 'FV', 0.75],
  [7.96, 8.04, 'TH', 0.85], [8.04, 8.24, 'AA', 0.95], [8.24, 8.34, 'SZ', 0.80], [8.34, 8.52, 'AA', 0.82],
  // "A new power is rising!" (24.80..26.88s — Shot 3 Balcony 2-Shot!)
  [24.80, 24.96, 'AA', 0.75],
  [25.02, 25.10, 'TH', 0.75], [25.10, 25.38, 'OO', 0.96],
  [25.48, 25.54, 'MBP', 0.95], [25.54, 25.82, 'AA', 1.00], [25.82, 26.06, 'EH', 0.82],
  [26.34, 26.46, 'EE', 0.78], [26.46, 26.56, 'SZ', 0.80],
  [26.64, 26.78, 'AA', 0.92], [26.78, 26.88, 'EE', 0.80],
  // "Its victory is at hand!" (28.08..30.36s — Shot 3 Balcony 2-Shot!)
  [28.08, 28.18, 'EE', 0.75], [28.18, 28.26, 'SZ', 0.82],
  [28.34, 28.42, 'FV', 0.88], [28.42, 28.56, 'EE', 0.95], [28.64, 28.78, 'OH', 0.85], [28.80, 29.14, 'EE', 0.88],
  [29.52, 29.64, 'EE', 0.75], [29.66, 29.82, 'EH', 0.82],
  [29.88, 30.26, 'AA', 1.00], [30.26, 30.36, 'TH', 0.72],
  // "This night... the land will be stained with the blood of Rohan!" (36.74..37.40s + 39.18..42.56s — Shot 5 MCU + Shot 6!)
  [36.74, 36.82, 'TH', 0.88], [36.82, 36.92, 'EE', 0.92], [36.92, 37.00, 'SZ', 0.88],
  [37.08, 37.32, 'AA', 1.00], [37.32, 37.40, 'TH', 0.75],
  [39.18, 39.32, 'TH', 0.82],
  [39.38, 39.68, 'AA', 1.00],
  [39.80, 39.96, 'OO', 0.85], [39.98, 40.06, 'MBP', 0.90], [40.06, 40.28, 'EE', 0.88],
  [40.32, 40.40, 'SZ', 0.90], [40.40, 40.66, 'EH', 1.00], [40.66, 40.76, 'TH', 0.75],
  [40.82, 41.00, 'OO', 0.82], [41.00, 41.16, 'TH', 0.80],
  [41.20, 41.26, 'MBP', 0.95], [41.26, 41.48, 'AA', 1.00], [41.48, 41.62, 'FV', 0.82],
  [41.72, 42.08, 'OH', 1.00], [42.12, 42.54, 'AA', 1.00],
  // "March to Helm's Deep!" (43.70..46.04s — over Shot 6)
  [43.70, 43.78, 'MBP', 0.95], [43.78, 44.04, 'AA', 1.00], [44.04, 44.14, 'SZ', 0.85],
  [44.42, 44.62, 'OO', 0.90],
  [44.68, 45.10, 'EH', 0.96], [45.10, 45.22, 'SZ', 0.82],
  [45.46, 45.92, 'EE', 0.98], [45.92, 46.04, 'MBP', 0.90],
  // "Leave none alive!" (47.36..49.44s — over Shot 6)
  [47.36, 47.66, 'EE', 0.95], [47.66, 47.78, 'FV', 0.88],
  [47.96, 48.30, 'AA', 0.96],
  [48.70, 48.84, 'AA', 0.82], [48.88, 49.30, 'AA', 1.00], [49.30, 49.44, 'FV', 0.88],
  // "TO WAR!!" (53.26..54.38s — Shot 7 CU + Shot 8 Arms Wide!)
  [53.26, 53.34, 'TH', 0.95], [53.34, 53.54, 'OO', 1.00],
  [53.54, 53.62, 'OO', 0.92], [53.62, 54.36, 'ROAR', 1.00],
  // "There will be no dawn... for Men." (59.65..61.08s + 62.08..62.92s — Shot 10 CU!)
  [59.65, 59.73, 'TH', 0.78], [59.73, 59.90, 'EH', 0.82],
  [59.94, 60.06, 'OO', 0.78], [60.06, 60.12, 'MBP', 0.88], [60.12, 60.20, 'EE', 0.78],
  [60.20, 60.48, 'OH', 0.92],
  [60.54, 61.06, 'AW', 0.95],
  [62.08, 62.18, 'FV', 0.82], [62.18, 62.36, 'AW', 0.85],
  [62.46, 62.54, 'MBP', 0.92], [62.54, 62.90, 'EH', 0.82],
];

const GRIMA_VISEMES = [
  // "Even if it is breached, it would take a number beyond reckoning — thousands — to storm the keep." (0.42..6.56s)
  [0.42, 0.52, 'EE', 0.85], [0.52, 0.60, 'FV', 0.80], [0.60, 0.68, 'EH', 0.75],
  [0.72, 0.80, 'EE', 0.78], [0.80, 0.86, 'FV', 0.78], [0.86, 0.96, 'EE', 0.78],
  [1.04, 1.14, 'SZ', 0.80], [1.14, 1.20, 'MBP', 0.90], [1.20, 1.34, 'EE', 0.88],
  [1.44, 1.52, 'OO', 0.78], [1.52, 1.66, 'EH', 0.88], [1.66, 1.80, 'AA', 0.78],
  [1.98, 2.06, 'TH', 0.75], [2.06, 2.18, 'AA', 0.85], [2.18, 2.24, 'MBP', 0.90], [2.24, 2.36, 'EH', 0.78],
  [2.70, 2.76, 'MBP', 0.88], [2.76, 2.88, 'EE', 0.82], [2.88, 3.08, 'AW', 0.86],
  [3.18, 3.30, 'EH', 0.88], [3.30, 3.44, 'AA', 0.80], [3.44, 3.56, 'EE', 0.82],
  [4.54, 4.60, 'TH', 0.85], [4.60, 4.76, 'AA', 1.00], [4.76, 4.86, 'SZ', 0.88],
  [5.16, 5.28, 'OO', 0.82],
  [5.56, 5.68, 'SZ', 0.86], [5.68, 5.98, 'AW', 0.95], [5.98, 6.08, 'MBP', 0.92],
  [6.32, 6.40, 'TH', 0.78], [6.40, 6.55, 'EE', 0.88], [6.55, 6.63, 'MBP', 0.72],
  // "But my lord, there is no such force!" (8.76..11.18s)
  [8.76, 8.82, 'MBP', 0.95], [8.82, 8.96, 'AA', 0.95],
  [9.04, 9.10, 'MBP', 0.92], [9.10, 9.26, 'AA', 0.96],
  [9.30, 9.58, 'AW', 0.96],
  [9.68, 9.76, 'TH', 0.82], [9.76, 9.92, 'EH', 0.88],
  [10.02, 10.16, 'EE', 0.85], [10.16, 10.28, 'SZ', 0.88],
  [10.33, 10.50, 'OH', 0.95],
  [10.52, 10.62, 'SZ', 0.88], [10.62, 10.75, 'AA', 0.90],
  [10.78, 10.88, 'FV', 0.90], [10.88, 11.08, 'AW', 0.92], [11.08, 11.18, 'SZ', 0.85],
];

/** Deterministic non-uniform natural blink envelope (3.1..4.9s interval with subtle L/R asymmetry). */
function evalNaturalBlink(clockT, seedOffset, suppress) {
  const basePeriod = 3.85;
  const cycleIdx = Math.floor((clockT + seedOffset) / basePeriod);
  const jitter = Math.sin(cycleIdx * 12.9898 + seedOffset * 4.1) * 0.72;
  const localT = (clockT + seedOffset) - cycleIdx * basePeriod - (1.15 + jitter);
  const evalOne = (dt) => {
    if (dt < 0 || dt > 0.208) return 0;
    if (dt < 0.058) return smooth(dt / 0.058);
    // The lids briefly meet before the slower reopening. Even with the
    // offset below, both eyes reach closure together for one film frame.
    if (dt < 0.110) return 1;
    return 1.0 - smooth((dt - 0.110) / 0.098);
  };
  const gate = 1.0 - clamp01(suppress);
  return [
    clamp01(evalOne(localT) * gate),
    clamp01(evalOne(localT - 0.008) * gate),
  ];
}

/** Smooth micro-saccade step function (quick 90ms eye flick every ~1.7..2.6s, never robotic sine drift). */
function evalSaccadePair(clockT, seed) {
  const stepDur = 1.85;
  const u = (clockT + seed) / stepDur;
  const idx = Math.floor(u);
  const frac = u - idx;
  const blend = smooth(clamp01(frac / 0.08));
  const h = (n, k) => {
    const s = Math.sin(n * 127.1 + k * 311.7 + seed * 74.7) * 43758.5453;
    return (s - Math.floor(s)) * 2.0 - 1.0;
  };
  const sx = lerp(h(idx, 1), h(idx + 1, 1), blend);
  const sy = lerp(h(idx, 2), h(idx + 1, 2), blend);
  return [sx, sy];
}

/**
 * Deterministic audio-locked 52-ARKit FACS viseme + emotional performance + micro-expression evaluator.
 * Returns all 52 ARKit morph weights (plus `mouthOpen`) in [0, 1], synced skeletal `jawAngle`, `headNod`,
 * `gazeX`, `gazeY`, `breathRise`, `speaking`, `shoutW`, `preShoutW`, `shockW`, and `tearDreadW`.
 */
export function evalDialogueVisemes(t, isSaruman, animT) {
  const safeT = Number.isFinite(t) ? t : 0;
  const liveT = Number.isFinite(animT) ? animT : safeT;
  const track = isSaruman ? SARUMAN_VISEMES : GRIMA_VISEMES;
  const blendPad = 0.045;

  let jawOpen = 0, mouthOpen = 0, mouthClose = 0, mouthPress = 0;
  let mouthRollUpper = 0, mouthRollLower = 0, mouthFunnel = 0, mouthPucker = 0;
  let mouthStretch = 0, mouthDimple = 0, mouthSmile = 0, mouthFrown = 0;
  let mouthUpperUp = 0, mouthLowerDown = 0, mouthShrugLower = 0;
  let jawForward = 0, tongueOut = 0, cheekPuff = 0;
  let seal = 0;

  // Co-articulated smooth bell weighting across active & adjacent syllable windows
  let wSum = 0;
  for (let i = 0; i < track.length; i++) {
    const [a, b, key, amp] = track[i];
    if (safeT < a - blendPad || safeT > b + blendPad) continue;
    const dur = Math.max(0.03, b - a);
    const inW = smooth(clamp01((safeT - (a - blendPad)) / (blendPad + Math.min(0.04, dur * 0.45))));
    const outW = 1.0 - smooth(clamp01((safeT - (b - Math.min(0.04, dur * 0.45))) / (blendPad + Math.min(0.04, dur * 0.45))));
    // The longer vowels carry the consonant that follows. Ease the jaw
    // back during the sustain instead of holding a single pose for 0.5 s.
    const release = key === 'ROAR' ? 0
      : 0.20 * ramp(dur, 0.18, 0.36) * ramp(safeT, a + dur * 0.32, b);
    const w = inW * outW * amp * (1 - release);
    if (w <= 1e-4) continue;
    // A bilabial needs a short hold. Neighbouring vowel envelopes otherwise
    // leave the lips open even at the centre of a 60 ms consonant.
    if (key === 'MBP') {
      seal = Math.max(seal, ramp(safeT, a - 0.035, a + 0.005) * (1 - ramp(safeT, b - 0.01, b + 0.035)));
    }
    // Both supplied heads have coincident upper/lower seam vertices at
    // rest. The generic MBP squeeze pushes them through one another.
    const pose = key === 'MBP' ? VISEME_POSES.SIL : (VISEME_POSES[key] || VISEME_POSES.SIL);
    jawOpen += pose.jawOpen * w;
    mouthOpen += pose.mouthOpen * w;
    mouthClose += pose.mouthClose * w;
    mouthPress += pose.mouthPress * w;
    mouthRollUpper += pose.mouthRollUpper * w;
    mouthRollLower += pose.mouthRollLower * w;
    mouthFunnel += pose.mouthFunnel * w;
    mouthPucker += pose.mouthPucker * w;
    mouthStretch += pose.mouthStretch * w;
    mouthDimple += pose.mouthDimple * w;
    mouthSmile += pose.mouthSmile * w;
    mouthFrown += pose.mouthFrown * w;
    mouthUpperUp += pose.mouthUpperUp * w;
    mouthLowerDown += pose.mouthLowerDown * w;
    mouthShrugLower += pose.mouthShrugLower * w;
    jawForward += pose.jawForward * w;
    tongueOut += pose.tongueOut * w;
    cheekPuff += pose.cheekPuff * w;
    wSum += w;
  }
  // Carry brow and cheek tension across a phoneme change. Taking the
  // stronger pose alone made the face relax halfway through each blend.
  const speaking = clamp01(wSum);
  if (wSum > 1.0) {
    const inv = 1.0 / wSum;
    jawOpen *= inv; mouthOpen *= inv; mouthClose *= inv; mouthPress *= inv;
    mouthRollUpper *= inv; mouthRollLower *= inv; mouthFunnel *= inv; mouthPucker *= inv;
    mouthStretch *= inv; mouthDimple *= inv; mouthSmile *= inv; mouthFrown *= inv;
    mouthUpperUp *= inv; mouthLowerDown *= inv; mouthShrugLower *= inv;
    jawForward *= inv; tongueOut *= inv; cheekPuff *= inv;
  }

  // Dramatic emotional arcs synced to exact Two Towers shot windows
  const shoutW = isSaruman ? ramp(safeT, 53.24, 53.56) * (1 - ramp(safeT, 54.18, 54.55)) : 0;
  const preShoutW = isSaruman
    ? ramp(safeT, 52.45, 52.98) * (1 - ramp(safeT, 53.28, 53.52))
      + 0.48 * ramp(safeT, 36.05, 36.48) * (1 - ramp(safeT, 36.70, 36.92))
    : 0;
  const solemnW = isSaruman ? ramp(safeT, 58.85, 59.50) * (1 - ramp(safeT, 63.40, 63.90)) : 0;
  const shockW = !isSaruman
    ? ramp(safeT, 18.6, 19.2) * (1 - ramp(safeT, 22.0, 22.4))
      + ramp(safeT, 55.7, 56.1) * (1 - ramp(safeT, 58.8, 59.2))
    : 0;
  const tearDreadW = !isSaruman ? ramp(safeT, 55.7, 56.2) * (1 - ramp(safeT, 58.7, 59.2)) : 0;
  const balcWatchW = !isSaruman ? ramp(safeT, 22.1, 23.0) * (1 - ramp(safeT, 30.5, 31.2)) : 0;

  // The eyes acquire a second point of attention before the head follows.
  // Keep these short shifts distinct from the slower change in facial tension.
  const focusShift = isSaruman
    ? ramp(safeT, 36.82, 36.96) * (1 - ramp(safeT, 38.32, 38.50))
      + ramp(safeT, 59.43, 59.56) * (1 - ramp(safeT, 61.72, 61.93))
    : ramp(safeT, 19.37, 19.51) * (1 - ramp(safeT, 21.23, 21.45))
      + ramp(safeT, 57.05, 57.23) * (1 - ramp(safeT, 58.52, 58.81));
  const settle = isSaruman
    ? ramp(safeT, 37.0, 37.54) * (1 - ramp(safeT, 38.45, 39.03))
      + ramp(safeT, 59.59, 60.23) * (1 - ramp(safeT, 61.75, 62.44))
    : ramp(safeT, 19.56, 20.29) * (1 - ramp(safeT, 21.54, 22.17))
      + ramp(safeT, 57.23, 57.97) * (1 - ramp(safeT, 58.67, 59.07));
  const [blinkL, blinkR] = evalNaturalBlink(
    liveT, isSaruman ? 0.95 : 1.75,
    shoutW * 0.96 + shockW * 0.55 + preShoutW * 0.40,
  );

  // Living eye gaze choreography + micro-saccades (horizontal +X = character's left, vertical +Y = up)
  const [sacX, sacY] = evalSaccadePair(liveT, isSaruman ? 1.3 : 4.7);
  let gazeX = sacX * 0.14;
  let gazeY = sacY * 0.10;
  if (isSaruman) {
    // Shot 3: imperious sweep down over the army with brief glance right toward Gríma on "A new power is rising!"
    const glanceGrima = ramp(safeT, 24.4, 24.9) * (1 - ramp(safeT, 26.2, 26.9));
    const lookArmy = ramp(safeT, 22.0, 23.0) * (1 - ramp(safeT, 52.0, 52.6));
    gazeX = clampNum(gazeX - glanceGrima * 0.34 + Math.sin(safeT * 0.55) * 0.12 * lookArmy, -0.55, 0.55);
    gazeY = clampNum(gazeY - lookArmy * 0.18 - shoutW * 0.20 - solemnW * 0.08, -0.45, 0.35);
  } else {
    // Ease into the new fixation before the head starts to turn.
    // The eyes find the speaker before the two chamber head turns, then
    // ease back towards centre as the head reaches the same sightline.
    const chamberGlance = ramp(safeT, 6.61, 6.73) * (1 - ramp(safeT, 6.85, 7.50))
      + ramp(safeT, 13.97, 14.10) * (1 - ramp(safeT, 14.22, 14.94));
    const glanceSaruman = chamberGlance
      + ramp(safeT, 23.2, 23.8) * (1 - ramp(safeT, 25.4, 26.2))
      + ramp(safeT, 28.0, 28.6) * (1 - ramp(safeT, 29.8, 30.5));
    const dreadDown = (balcWatchW + shockW * 0.5) * (1 - tearDreadW * 0.65);
    gazeX = clampNum(
      lerp(gazeX, 0.18 + gazeX * 0.35, shockW) + glanceSaruman * 0.38 + tearDreadW * 0.14,
      -0.55,
      0.55,
    );
    gazeY = clampNum(gazeY + chamberGlance * 0.16 - dreadDown * 0.18 + tearDreadW * 0.06, -0.45, 0.35);
  }

  gazeX = clampNum(gazeX - focusShift * (isSaruman ? 0.28 : 0.36), -0.60, 0.60);
  gazeY = clampNum(gazeY - focusShift * 0.12 - preShoutW * 0.12, -0.55, 0.42);

  // Initialize all 52 canonical ARKit FACS targets + mouthOpen cleanly to 0
  const w = {};
  for (let i = 0; i < GLB_ARKIT_MORPH_NAMES.length; i++) w[GLB_ARKIT_MORPH_NAMES[i]] = 0;

  w.eyeBlinkLeft = blinkL;
  w.eyeBlinkRight = blinkR;
  // Map gazeX (+ = look toward character's left, - = look toward character's right) into ARKit eyeLook*
  w.eyeLookOutLeft = clamp01(gazeX);
  w.eyeLookInRight = clamp01(gazeX);
  w.eyeLookInLeft = clamp01(-gazeX);
  w.eyeLookOutRight = clamp01(-gazeX);
  w.eyeLookUpLeft = clamp01(gazeY);
  w.eyeLookUpRight = clamp01(gazeY);
  w.eyeLookDownLeft = clamp01(-gazeY);
  w.eyeLookDownRight = clamp01(-gazeY);

  // Subtle organic human asymmetry (±4–7% so faces never read as mirror-copied robots)
  const asymL = 1.0 + 0.05 * Math.sin(liveT * 0.7 + (isSaruman ? 0.3 : 2.1));
  const asymR = 2.0 - asymL;

  let jawAngle = 0;
  let headNod = 0;
  let breathRise = 0;

  if (isSaruman) {
    // Deep pre-shout inhale right before "TO WAR!!" (52.45..53.30s) & "This night...";
    // keep breathRise restrained during Shot 7 so chest/collar never separates from neck bust!
    const breathCycle = 0.5 + 0.5 * Math.sin(liveT * 1.45);
    breathRise = 0.009 * breathCycle + preShoutW * 0.018 + shoutW * 0.008;
    const breathJaw = preShoutW * 0.055;
    // Keep articulation under the expression envelope. A constant override
    // froze the entire stressed vowel, including its attack and release.
    const stress = ramp(safeT, 53.55, 53.76) * (1 - ramp(safeT, 53.8, 54.35));
    const baseJaw = jawOpen / (1 + 0.72 * jawOpen) + breathJaw;
    // The rounded vowel already opens the lip seam in these meshes.
    // Avoid stacking the jaw, mouth-open and funnel deltas at full strength.
    const rounding = Math.max(mouthPucker, mouthFunnel);
    const jaw = clamp01(baseJaw * (1 - 0.38 * rounding - 0.19 * solemnW)
      + shoutW * (0.035 + 0.34 * stress));
    const browDown = clamp01((0.05 + speaking * 0.12 + preShoutW * 0.14 + solemnW * 0.12) * (1.0 - shoutW));
    const browInner = clamp01(speaking * 0.12 * (1.0 - shoutW) + preShoutW * 0.22 + shoutW * 0.72 + solemnW * 0.18);
    const browOuter = clamp01(speaking * 0.08 * (1.0 - shoutW) + preShoutW * 0.16 + shoutW * 0.62 + solemnW * 0.10);
    const frown = clamp01((0.08 + mouthFrown * 0.45 + speaking * 0.08 + solemnW * 0.14) * (1.0 - shoutW * 0.80));
    const eyeSq = clamp01((0.04 + speaking * 0.08 + preShoutW * 0.06 + solemnW * 0.08) * (1.0 - shoutW));
    const eyeWide = clamp01(0.085 + preShoutW * 0.25 + shoutW * 0.44);
    const cheekSq = clamp01(speaking * 0.14 * (1.0 - shoutW));
    const sneer = clamp01((speaking * 0.06 + preShoutW * 0.10) * (1.0 - shoutW));

    w.jawOpen = jaw;
    w.jawForward = clamp01(jawForward + shoutW * 0.06);
    w.jawLeft = clamp01(0.03 * speaking * Math.max(0, Math.sin(safeT * 3.1)));
    w.jawRight = clamp01(0.03 * speaking * Math.max(0, -Math.sin(safeT * 3.1)));
    w.mouthOpen = clamp01((0.32 * mouthOpen + 0.29 * jaw) * (1 - 0.50 * rounding));
    w.mouthClose = clamp01(mouthClose * (1.0 - shoutW));
    w.mouthPressLeft = clamp01(mouthPress * asymL * (1.0 - shoutW));
    w.mouthPressRight = clamp01(mouthPress * asymR * (1.0 - shoutW));
    w.mouthRollUpper = clamp01(lerp(mouthRollUpper, 0.28, shoutW));
    w.mouthRollLower = clamp01(lerp(mouthRollLower, 0.20, shoutW));
    w.mouthShrugUpper = clamp01(preShoutW * 0.06 * (1.0 - shoutW));
    // At rest the lip edges coincide. A sustained lower shrug crosses them.
    w.mouthShrugLower = clamp01((mouthShrugLower + solemnW * 0.25 * jawOpen) * (1.0 - shoutW));
    w.mouthFunnel = clamp01(mouthFunnel * 0.60 + 0.10 * preShoutW);
    w.mouthPucker = clamp01(mouthPucker * (0.75 - 0.25 * stress) + 0.14 * preShoutW);
    w.mouthStretchLeft = clamp01(mouthStretch * (1.0 - shoutW) * asymL);
    w.mouthStretchRight = clamp01(mouthStretch * (1.0 - shoutW) * asymR);
    w.mouthDimpleLeft = clamp01(mouthDimple * (1.0 - shoutW) * asymL);
    w.mouthDimpleRight = clamp01(mouthDimple * (1.0 - shoutW) * asymR);
    w.mouthSmileLeft = clamp01(mouthSmile * (1.0 - shoutW) * asymL);
    w.mouthSmileRight = clamp01(mouthSmile * (1.0 - shoutW) * asymR);
    w.mouthFrownLeft = clamp01(frown * asymL);
    w.mouthFrownRight = clamp01(frown * asymR);
    w.mouthUpperUpLeft = clamp01(mouthUpperUp * (1.0 - shoutW) * asymL);
    w.mouthUpperUpRight = clamp01(mouthUpperUp * (1.0 - shoutW) * asymR);
    w.mouthLowerDownLeft = clamp01(lerp(mouthLowerDown, 0.04, shoutW) * asymL);
    w.mouthLowerDownRight = clamp01(lerp(mouthLowerDown, 0.04, shoutW) * asymR);
    w.browDownLeft = clamp01(browDown * asymL);
    w.browDownRight = clamp01(browDown * asymR);
    w.browInnerUp = browInner;
    w.browOuterUpLeft = clamp01(browOuter * lerp(1.06, 1.0, shoutW));
    w.browOuterUpRight = clamp01(browOuter * lerp(0.94, 1.0, shoutW));
    w.eyeWideLeft = eyeWide;
    w.eyeWideRight = eyeWide;
    w.eyeSquintLeft = clamp01(eyeSq * asymL);
    w.eyeSquintRight = clamp01(eyeSq * asymR);
    w.cheekSquintLeft = clamp01(cheekSq * asymL);
    w.cheekSquintRight = clamp01(cheekSq * asymR);
    w.cheekPuff = clamp01(cheekPuff + preShoutW * 0.08);
    w.noseSneerLeft = clamp01(sneer * asymL);
    w.noseSneerRight = clamp01(sneer * asymR);
    w.tongueOut = clamp01(tongueOut * (1.0 - shoutW));

    jawAngle = jaw * 0.16;
    headNod = Math.sin(safeT * 5.2) * 0.025 * speaking
      + preShoutW * 0.057 + shoutW * 0.018;
  } else {
    // Gríma Wormtongue: audio-locked chamber dialogue (0..11.2s), horrified awe on balcony (Shots 2–3),
    // and subtle trembling slightly-parted lower lip + furrowed inner brow + delicate tear in Shot 9 (p3_06.jpg)!
    const breathWave = 0.5 + 0.5 * Math.sin(liveT * 1.9 + tearDreadW * 0.75);
    breathRise = (0.012 + tearDreadW * 0.010) * breathWave;

    // Authentic lower-lip & chin micro-tremor in Shot 9 (p3_06.jpg)
    const lipTremor = tearDreadW
      * (0.5 + 0.5 * Math.sin(liveT * 19.4))
      * (0.55 + 0.45 * Math.sin(liveT * 10.7 + 0.9));

    const breathJaw = 0.008 * breathWave * (1.0 - shockW * 0.75);
    // Keep a slight air gap at rest, narrowing as the chin settles.
    const targetShockJaw = lerp(0.11, 0.079, tearDreadW) - 0.015 * settle;
    const shockJaw = shockW * targetShockJaw + balcWatchW * 0.040 + lipTremor * 0.012;
    // At the centre of this seam the jaw contributes 29.6 mm, mouthOpen
    // adds 7.3 mm and funnel another 9.1 mm. Budget those contributions
    // together so a conversational vowel cannot open wider than a shout.
    const rounding = Math.max(mouthPucker, mouthFunnel);
    const speechJaw = jawOpen / (1 + 1.10 * jawOpen) * (1 - 0.38 * rounding);
    const jaw = clamp01(Math.max(speechJaw, shockJaw + breathJaw));
    const browInner = clamp01(0.24 + speaking * 0.24 + balcWatchW * 0.28 + shockW * 0.50 + tearDreadW * 0.22);
    const frown = clamp01(0.14 + mouthFrown * 0.55 + balcWatchW * 0.14 + shockW * 0.18 + tearDreadW * 0.12);
    const eyeWide = clamp01(shockW * 0.52 + balcWatchW * 0.08 + tearDreadW * 0.08 - settle * 0.11);

    w.jawOpen = jaw;
    w.jawForward = clamp01(jawForward);
    w.mouthOpen = clamp01(Math.max((0.38 * mouthOpen + 0.28 * jaw) * (1 - 0.45 * rounding), jaw * 0.72));
    w.mouthClose = clamp01(mouthClose);
    w.mouthPressLeft = clamp01(mouthPress * asymL);
    w.mouthPressRight = clamp01(mouthPress * asymR);
    w.mouthRollUpper = clamp01(mouthRollUpper + shockW * 0.06);
    w.mouthRollLower = clamp01(mouthRollLower + tearDreadW * 0.06);
    w.mouthShrugLower = clamp01(mouthShrugLower + tearDreadW * (0.10 + lipTremor * 0.10));
    w.mouthFunnel = clamp01(Math.max(mouthFunnel * 0.60, shockW * 0.06));
    w.mouthPucker = clamp01(mouthPucker * 0.75);
    w.mouthStretchLeft = clamp01(lerp(mouthStretch, 0.02, shockW) * asymL);
    w.mouthStretchRight = clamp01(lerp(mouthStretch, 0.02, shockW) * asymR);
    w.mouthDimpleLeft = clamp01(mouthDimple * (1.0 - shockW * 0.85) * asymL);
    w.mouthDimpleRight = clamp01(mouthDimple * (1.0 - shockW * 0.85) * asymR);
    w.mouthSmileLeft = clamp01(mouthSmile * (1.0 - shockW) * asymL);
    w.mouthSmileRight = clamp01(mouthSmile * (1.0 - shockW) * asymR);
    w.mouthFrownLeft = clamp01(frown * asymL);
    w.mouthFrownRight = clamp01(frown * asymR);
    w.mouthUpperUpLeft = clamp01(mouthUpperUp * (1.0 - shockW) * asymL);
    w.mouthUpperUpRight = clamp01(mouthUpperUp * (1.0 - shockW) * asymR);
    w.mouthLowerDownLeft = clamp01((Math.max(mouthLowerDown * (1.0 - shockW * 0.8), shockW * 0.04) + lipTremor * 0.025) * asymL);
    w.mouthLowerDownRight = clamp01((Math.max(mouthLowerDown * (1.0 - shockW * 0.8), shockW * 0.04) + lipTremor * 0.025) * asymR);
    w.browDownLeft = clamp01((0.10 * (1.0 - shockW) + speaking * 0.14) * asymL);
    w.browDownRight = clamp01((0.10 * (1.0 - shockW) + speaking * 0.14) * asymR);
    w.browInnerUp = browInner;
    w.browOuterUpLeft = clamp01((shockW * 0.28 + balcWatchW * 0.12) * asymL);
    w.browOuterUpRight = clamp01((shockW * 0.28 + balcWatchW * 0.12) * asymR);
    w.eyeWideLeft = eyeWide;
    w.eyeWideRight = eyeWide;
    w.eyeSquintLeft = clamp01((0.08 * (1.0 - shockW) + tearDreadW * 0.10) * asymL);
    w.eyeSquintRight = clamp01((0.08 * (1.0 - shockW) + tearDreadW * 0.10) * asymR);
    w.cheekSquintLeft = clamp01((shockW * 0.10 + tearDreadW * 0.10) * asymL);
    w.cheekSquintRight = clamp01((shockW * 0.10 + tearDreadW * 0.10) * asymR);
    w.cheekPuff = clamp01(cheekPuff);
    w.noseSneerLeft = clamp01(tearDreadW * 0.04);
    w.noseSneerRight = clamp01(tearDreadW * 0.04);
    w.tongueOut = clamp01(tongueOut);

    jawAngle = jaw * 0.14;
    headNod = (speaking > 0.05 ? Math.sin(safeT * 6.0) * 0.03 * speaking : 0)
      + tearDreadW * 0.018 * Math.sin(liveT * 2.4);
  }

  // Keep lower-lid pressure asymmetric as the gaze drops. The slight chin
  // dip trails the eye movement and releases before the next phrase.
  const tension = settle * 0.12 + solemnW * 0.055;
  w.eyeSquintLeft = clamp01(w.eyeSquintLeft + tension);
  w.eyeSquintRight = clamp01(w.eyeSquintRight + tension * 0.74);
  w.cheekSquintLeft = clamp01(w.cheekSquintLeft + tension * 0.49);
  w.cheekSquintRight = clamp01(w.cheekSquintRight + tension * 0.58);
  w.browDownLeft = clamp01(w.browDownLeft + tension * 0.69);
  w.browOuterUpRight = clamp01(w.browOuterUpRight + shockW * 0.15 + preShoutW * 0.14);
  headNod += settle * 0.072 - shockW * 0.026;

  // Fade to the mesh's closed seam while keeping cheek and brow expression.
  if (seal > 0) {
    const release = 1 - seal;
    for (const key of GLB_ARKIT_MORPH_NAMES) {
      if (key.startsWith('mouth') || key.startsWith('jaw') || key === 'tongueOut') w[key] *= release;
    }
    jawAngle *= release;
  }
  // The painted irises share vertices with the lids. Stacking the
  // squint and vertical gaze onto a blink folds the upper lid through
  // the lower one, especially during a downward glance.
  w.eyeWideLeft *= 1 - blinkL;
  w.eyeWideRight *= 1 - blinkR;
  w.eyeSquintLeft *= 1 - blinkL;
  w.eyeSquintRight *= 1 - blinkR;
  w.eyeLookDownLeft *= 1 - blinkL;
  w.eyeLookDownRight *= 1 - blinkR;
  w.eyeLookUpLeft *= 1 - blinkL;
  w.eyeLookUpRight *= 1 - blinkR;

  return {
    weights: w,
    headTurn: -settle * (isSaruman ? 0.065 : 0.17),
    jawAngle,
    headNod,
    gazeX,
    gazeY,
    breathRise,
    speaking,
    shoutW,
    preShoutW,
    shockW,
    tearDreadW,
  };
}

// The path bends around the table independently of the actor's pace.
// Only framing marks constrain the distance clock. Timing every bend
// separately used to brake and accelerate both actors on the same turn.
function buildWalkArcTable(keys, marks) {
  const tStart = keys[0][0];
  const tEnd = keys.at(-1)[0];
  const samples = Math.round((tEnd - tStart) * 60);
  const dt = (tEnd - tStart) / samples;
  const arc = [];
  const xs = new Float64Array(samples + 1);
  const zs = new Float64Array(samples + 1);
  const dists = new Float64Array(samples + 1);
  const speeds = new Float32Array(samples + 1);
  const headings = new Float32Array(samples + 1);

  for (let i = 0; i <= samples; i++) {
    const pos = hermiteMonotone(keys, tStart + i * dt);
    const last = arc[i - 1];
    const dist = last ? last.dist + Math.hypot(pos[0] - last.x, pos[2] - last.z) : 0;
    arc.push({ x: pos[0], z: pos[2], dist });
  }
  // The actor's position, stride, foot contacts and cloth share one
  // distance clock. Brake only during the final step at the rail.
  const arrival = keys.at(-2)[0];
  const brake = 0.72;
  const clock = [tStart, ...marks].map(t => {
    const f = (t - tStart) / dt;
    const i = Math.min(samples - 1, Math.floor(f));
    return [t, [lerp(arc[i].dist, arc[i + 1].dist, f - i)]];
  });
  clock.push([arrival - brake / 2, [arc.at(-1).dist]]);
  let j = 0;
  for (let i = 0; i <= samples; i++) {
    const t = Math.min(arrival, tStart + i * dt);
    const slowing = Math.max(0, t - (arrival - brake));
    const [dist] = hermiteMonotone(clock, t - slowing * slowing / (2 * brake));
    while (j < samples - 1 && arc[j + 1].dist < dist) j++;
    const a = arc[j], b = arc[j + 1];
    const u = clamp01((dist - a.dist) / Math.max(1e-9, b.dist - a.dist));
    xs[i] = lerp(a.x, b.x, u);
    zs[i] = lerp(a.z, b.z, u);
    dists[i] = dist;
    if (i > 0) speeds[i] = (dist - dists[i - 1]) / dt;
  }
  // Face along a short section of the path to round the tightest
  // turns. Use symmetric samples so a seek and playback agree.
  const reach = Math.round(0.26 / dt);
  for (let i = 0; i <= samples; i++) {
    const a = Math.max(0, i - reach), b = Math.min(samples, i + reach);
    headings[i] = dists[b] - dists[a] > 1e-6 ? Math.atan2(xs[b] - xs[a], zs[b] - zs[a]) : headings[i - 1];
  }
  speeds[0] = speeds[1];

  return {
    tStart,
    tEnd,
    sample(t) {
      if (t <= tStart) return { x: xs[0], z: zs[0], dist: 0, speed: speeds[0], heading: headings[0] };
      if (t >= tEnd) return { x: xs[samples], z: zs[samples], dist: dists[samples], speed: 0, heading: headings[samples] };
      const f = ((t - tStart) / (tEnd - tStart)) * samples;
      const i0 = Math.min(samples - 1, Math.floor(f));
      const u = f - i0;
      return {
        x: lerp(xs[i0], xs[i0 + 1], u),
        z: lerp(zs[i0], zs[i0 + 1], u),
        dist: lerp(dists[i0], dists[i0 + 1], u),
        speed: lerp(speeds[i0], speeds[i0 + 1], u),
        heading: lerp(headings[i0], headings[i0 + 1], u),
      };
    },
  };
}

// Both walkers pass on the far (−X) side of the table in a single take.
const leadWalk = buildWalkArcTable([
  [0, [-0.36, LEDGE_Y, FACE_Z - 8.70]],
  [1, [-0.25, LEDGE_Y, FACE_Z - 8.24]],
  [2, [-0.50, LEDGE_Y, FACE_Z - 7.45]],
  [3.78, [-0.78, LEDGE_Y, FACE_Z - 6.10]],
  [5.18, [-1.14, LEDGE_Y, FACE_Z - 4.71]],
  [5.74, [-1.08, LEDGE_Y, FACE_Z - 4.13]],
  [6.24, [-0.77, LEDGE_Y, FACE_Z - 3.61]],
  [7, [-0.09, LEDGE_Y, FACE_Z - 2.92]],
  [9, [-0.06, LEDGE_Y, FACE_Z - 1.41]],
  [10.5, [0.04, LEDGE_Y, FACE_Z - 0.06]],
  // Carry the doorway pace onto the balcony, then ease out on the last
  // step. Saving two metres for the final step made the gait accelerate.
  [11, [0.075, LEDGE_Y, FACE_Z + 0.40]],
  [12, [0.19, LEDGE_Y, FACE_Z + 1.34]],
  [13, [0.33, LEDGE_Y, FACE_Z + 2.30]],
  [14, [0.46, LEDGE_Y, FACE_Z + 3.21]],
  [14.70, SARUMAN_BALC],
  [15, SARUMAN_BALC],
], [3.78, 5.74, 10.5]);
const followerWalk = buildWalkArcTable([
  [0, [-0.35, LEDGE_Y, FACE_Z - 11.75]],
  [2, [-1.29, LEDGE_Y, FACE_Z - 9.72]],
  [3.78, [-1.84, LEDGE_Y, FACE_Z - 7.15]],
  [5.74, [-2.17, LEDGE_Y, FACE_Z - 5.33]],
  [6.4, [-1.72, LEDGE_Y, FACE_Z - 4.66]],
  [7.20, [-1.17, LEDGE_Y, FACE_Z - 3.81]],
  [9, [-0.92, LEDGE_Y, FACE_Z - 2.44]],
  [10.5, [-0.50, LEDGE_Y, FACE_Z - 1.20]],
  [11, [-0.36, LEDGE_Y, FACE_Z - 0.69]],
  [11.65, [-0.24, LEDGE_Y, FACE_Z - 0.01]],
  [12.65, [-0.24, LEDGE_Y, FACE_Z + 1.22]],
  [13.40, [-0.28, LEDGE_Y, FACE_Z + 2.22]],
  [14.25, [-0.31, LEDGE_Y, FACE_Z + 3.20]],
  [14.95, GRIMA_BALC],
  [15.20, GRIMA_BALC],
], [3.78, 5.74, 10.5]);
export function sampleHeroWalk(t, isSaruman) {
  return (isSaruman ? leadWalk : followerWalk).sample(t);
}

// =====================================================================
// CHARACTER ACTING CONTROLLERS (STRIDE-LOCKED WALK, 52-ARKIT FACS +
// LIVE WRINKLE UNIFORMS, PALM-DOWN ORATOR POSE, "TO WAR!" ARMS, TEAR)
// =====================================================================
// Shared by the offline garment bake and the live root pose.
export function trainYaw(t, w) {
  // Turn out of the opening three-quarter view, hold a profile past
  // the table, then follow the curve all the way to the rail.
  const profile = lerp(-0.14, 0.36, ramp(t, 1.9, 3.8));
  const heading = clampNum(w.heading, -0.36, 0.36);
  return lerp(lerp(profile, heading, ramp(t, 4.95, 6.5)), 0.03, ramp(t, 13.5, 14.7));
}

// The listener holds his own profile past the table. The offline robe bake
// reads the same facing as the live pose.
export function heroYaw(t, w, isSaruman) {
  if (isSaruman) return trainYaw(t, w);
  const profileHold = ramp(t, 2.50, 3.90) * (1.0 - ramp(t, 4.3, 8.1));
  const baseYaw = lerp(lerp(-0.10, -0.05, ramp(t, 7.0, 13.8)), 0.92, profileHold);
  const moveBlend = smooth(clamp01((w.speed - 0.15) / 0.55))
    * (1.0 - profileHold)
    * (1.0 - ramp(t, 13.7, 15.1));
  return lerp(baseYaw, clampNum(w.heading, -0.45, 0.55), moveBlend * 0.65);
}

// Keep the fallback catchlight inside the same aperture that bindGaze
// replaces. Otherwise a second glint can survive on the skin during a blink.
function bindPaintedEyes(root, isSaruman) {
  const face = root.getObjectByName(isSaruman ? 'Tripo_Saruman_Head' : 'Tripo_Grima_Head');
  const mat = face?.material;
  if (!isStockMusterHead(face, isSaruman) || !mat?.isNodeMaterial || !mat.map || !mat.userData.wrinkleUniforms) return null;

  const lids = uniform(new THREE.Vector2(1, 1));
  const { xy, positive, front, inside } = paintedEyeRegion(isSaruman);
  const offset = xy.div(vec2(14, 6));
  const socket = smoothstep(1.1, 3.1, dot(offset, offset)).oneMinus().mul(front);
  const open = select(positive, lids.x, lids.y);
  const iris = xy.div(vec2(6, 5));
  const irisMask = smoothstep(0.60, 1.35, dot(iris, iris)).oneMinus().mul(inside);
  const albedo = mat.colorNode.rgb;
  const catchlight = smoothstep(0.18, 0.54, dot(albedo, vec3(0.21, 0.72, 0.07)));
  mat.roughnessNode = max(mat.roughnessNode, mix(0.39, 0.53, socket));
  mat.clearcoatNode = mat.clearcoatNode.mul(float(1).sub(socket));
  mat.specularIntensity = 0.48;
  mat.emissiveNode = mat.emissiveNode.mul(float(1).sub(socket))
    .add(albedo.mul(0.09).mul(socket).add(vec3(0.92, 0.97, 1.0).mul(catchlight).mul(irisMask).mul(ENV_U.eyeCatchlightU)).mul(open));
  return lids.value;
}

// Both costume exports start the walk with a bind sample, followed by
// 33 distinct steps of the loop. The last sample precedes step one.
// Close the seam on a private clip so the cached GLB stays untouched.
export function closeWalkCycle(source) {
  if (!source) return source;
  const clip = source.clone();
  for (const track of clip.tracks) {
    if (track.times.length !== 34 || track.times[0] !== 0) continue;
    const size = track.getValueSize();
    track.values.copyWithin(0, track.values.length - size);
  }
  return clip;
}

function createCharacterController(root, animations, isSaruman, fabric, eyeLighting = ENV_U, offlineTrain = null, robeTrack = null) {
  const mixer = new THREE.AnimationMixer(root);
  const idleClip = THREE.AnimationClip.findByName(animations, 'idle');
  const walkClip = closeWalkCycle(THREE.AnimationClip.findByName(animations, 'walk'));
  const idleAct = idleClip ? mixer.clipAction(idleClip) : null;
  const walkAct = walkClip ? mixer.clipAction(walkClip) : null;

  const bone = (n) => root.getObjectByName(n);
  const head = bone('Head');
  const jaw = bone('Jaw');
  const lidOpening = bindPaintedEyes(root, isSaruman);
  const gaze = bindGaze(root, isSaruman, eyeLighting);
  // The recessed incisors have no cast shadow from the lips. Open up
  // the cavity light with the jaw and the upper lip on speech sounds.
  const teeth = bone(isSaruman ? 'Saruman_MouthInterior_2' : 'Grima_MouthInterior_2')?.material;
  const mouthLight = uniform(1);
  if (teeth?.isNodeMaterial && teeth.colorNode) {
    teeth.colorNode = teeth.colorNode.mul(mouthLight);
    teeth.specularIntensity = 0.11;
    teeth.clearcoat = 0.008;
  }
  const mouth = bindOralRig(root, isSaruman);
  const lipSolver = createLipSolver(root, isSaruman);
  // The hands and robe share one skinned mesh. Use bind coordinates to
  // leave the hands and collar fixed as the fabric moves with the stride.
  const costume = bone(isSaruman ? 'Saruman_Costume_Mesh' : 'Grima_Costume_Mesh');
  const drape = uniform(new THREE.Vector4()); // sway, depth, clock, movement
  const shoulderPull = uniform(new THREE.Vector2());
  const trainPoints = isSaruman ? Array.from({ length: TRAIN_COLS * TRAIN_ROWS }, () => new THREE.Vector3()) : null;
  // The baked back panel at its own density. The coarse train still drives
  // the sleeves and the drawn folds, read from the same solve.
  const panelRows = isSaruman && robeTrack ? robeTrack.rows : TRAIN_ROWS;
  const panelCols = isSaruman && robeTrack ? robeTrack.cols : TRAIN_COLS;
  const panelPoints = isSaruman ? Array.from({ length: panelCols * panelRows }, () => new THREE.Vector3()) : null;
  let robe, skirt;
  if (costume?.material?.isNodeMaterial && !costume.material.positionNode) {
    const bind = THREE.TSL.positionGeometry;
    const cloth = float(1).sub(smoothstep(0.02, 0.085, bind.z));
    const drop = float(1).sub(smoothstep(0.45, isSaruman ? 1.52 : 1.35, bind.y));
    const shoulder = float(1).sub(smoothstep(isSaruman ? 1.44 : 1.27, isSaruman ? 1.62 : 1.48, bind.y));
    const free = cloth.mul(drop.mul(0.78).add(shoulder.mul(0.22)));
    const pulse = sin(drape.z.mul(2.1).add(bind.y.mul(4.7)).add(bind.x.mul(6.8)));
    const pleats = sin(bind.x.mul(24).add(bind.y.mul(2.6)).add(pulse.mul(0.63)));
    const billow = free.mul(drape.w).mul(pulse.mul(0.69).add(pleats.mul(0.31)));
    let dx, dz, dy = billow.mul(billow).mul(0.009);
    if (isSaruman) {
      robe = bindRobe(costume, fabric);
      costume.material.side = THREE.DoubleSide;
      // Blend the skirt back towards its hanging shape on all three axes.
      // Keep the leading shin free to push through the front folds.
      const side = abs(bind.x);
      const hem = float(1).sub(smoothstep(0.05, 1.03, bind.y));
      const lower = float(1).sub(smoothstep(0.50, 0.99, bind.y));
      const back = float(1).sub(smoothstep(-0.115, 0.046, bind.z));
      const panel = smoothstep(0.12, 0.25, side).mul(float(1).sub(smoothstep(0.05, 0.21, bind.z)));
      const train = max(panel, back).mul(lower);
      const inset = max(side.sub(hem.mul(0.12).add(0.19)), 0).mul(train).mul(0.80);
      const direction = select(bind.x.lessThan(0), float(-1), float(1));
      // Bind each back vertex to four points of a coarse shoulder-to-hem
      // simulation. Using the original local coordinates keeps both sides
      // of every texture seam on the same patch when a leg bends.
      const drop = clamp(float(TRAIN_TOP).sub(bind.y).div(TRAIN_TOP - TRAIN_BOTTOM), 0, 1);
      const across = bind.x.div(drop.mul(drop).mul(0.13).add(0.18));
      const patch = (points, rows, cols) => {
        const table = uniformArray(points);
        const row = drop.mul(rows - 1);
        const col = clamp(across.mul(0.5).add(0.5), 0, 1).mul(cols - 1);
        const r = min(floor(row), float(rows - 2));
        const c = min(floor(col), float(cols - 2));
        const i = r.mul(cols).add(c);
        const strip = (base) => mix(table.element(uint(base)), table.element(uint(base.add(1))), col.sub(c));
        return mix(strip(i), strip(i.add(cols)), row.sub(r));
      };
      const wave = patch(trainPoints, TRAIN_ROWS, TRAIN_COLS);
      const cloak = patch(panelPoints, panelRows, panelCols);
      // Keep the original broad train at rest. The walk now drives its
      // movement through the cloth instead of swinging both legs' pleats
      // through the same sine curve. Keep cuffs clear of the moving panel.
      const outer = float(1).sub(smoothstep(1.0, 1.32, abs(across)));
      const weight = max(train, back.mul(outer));
      const lag = bind.sub(positionLocal).mul(train);
      dx = lag.x.mul(0.89).sub(direction.mul(inset)).add(cloak.x.mul(weight));
      dy = dy.add(lag.y.mul(0.91)).add(cloak.y.mul(weight));
      dz = lag.z.mul(0.94).sub(hem.mul(0.068).add(0.018).mul(train))
        .sub(inset.mul(0.20)).add(cloak.z.mul(weight));

      // Shape broad folds around the moving calf. As the lower edge is
      // swept back, the fold opens towards that foot and gathers above it.
      // Carry the same profile's slope into shading, leaving the scan's
      // small wrinkles and weave visible through it.
      const apron = smoothstep(0.045, 0.126, bind.z.negate()).mul(outer)
        .mul(smoothstep(0.05, 0.27, bind.y)).mul(smoothstep(1.24, 1.50, bind.y).oneMinus());
      // Lifting the sleeve takes up slack diagonally from the ribs to
      // the corresponding shoulder. Keep the neck and centre seam fixed.
      const pull = select(bind.x.greaterThan(0), shoulderPull.x, shoulderPull.y);
      const gathered = pull.mul(smoothstep(0.02, 0.14, side)).mul(smoothstep(0.067, 0.13, bind.z.negate()))
        .mul(smoothstep(0.74, 1.20, bind.y)).mul(smoothstep(1.31, 1.44, bind.y).oneMinus())
        .mul(smoothstep(0.14, 0.20, side).oneMinus());
      const bias = bind.y.mul(38).add(side.mul(28)).add(sin(bind.y.mul(12)).mul(1.3));
      dy = dy.add(gathered.mul(0.032));
      dz = dz.add(gathered.mul(sin(bias).mul(0.011).sub(0.016)));
      const tension = wave.z.mul(13).add(wave.x.mul(22));
      const freq = float(52).sub(drop.mul(17));
      const fold = bind.x.mul(freq).add(tension).add(sin(drop.mul(8).add(tension)).mul(0.63));
      const tuck = fold.mul(1.62).add(hem.mul(5)).sub(tension);
      const relief = sin(fold).mul(0.015).add(sin(tuck).mul(0.005));
      dz = dz.add(relief.mul(apron));
      const slope = cos(fold).mul(0.015).add(cos(tuck).mul(0.0081)).mul(freq);
      const crease = cos(bias).mul(gathered);
      const shaped = varying(vec3(slope.add(bind.x.mul(2.5)).add(crease.mul(direction).mul(0.48)),
        slope.mul(-0.10).add(crease.mul(0.65)), max(apron, gathered)));
      const folds = THREE.TSL.transformNormalToView(vec3(shaped.xy, -1));
      const mat = costume.material;
      mat.normalNode = THREE.TSL.normalize(mix(mat.normalNode, folds, shaped.z.mul(0.80)));
      // The scan joins the left cuff to the skirt in a crumpled strip.
      // Round the skirt underneath the moving cuff, blending out before
      // either the embroidered front or the trailing back panel.
      const hip = smoothstep(0.12, 0.21, bind.x).mul(smoothstep(0.12, 0.30, bind.y))
        .mul(smoothstep(0.71, 0.91, bind.y).oneMinus())
        .mul(smoothstep(0.10, 0.20, abs(bind.z)).oneMinus());
      const radius = hem.mul(0.071).add(0.19).sub(bind.z.mul(bind.z).mul(1.3));
      const flute = bind.z.mul(47).sub(bind.y.mul(4.8)).add(tension);
      const skirt = radius.add(sin(flute).mul(0.011)).add(wave.x);
      dx = mix(dx, skirt.sub(positionLocal.x), hip.mul(0.90));
      const round = varying(vec2(bind.z.mul(2.6).sub(cos(flute).mul(0.52)), hip));
      const sideNormal = THREE.TSL.transformNormalToView(vec3(1, 0.06, round.x));
      mat.normalNode = THREE.TSL.normalize(mix(mat.normalNode, sideNormal, round.y.mul(0.90)));
      if (mat.colorNode) mat.colorNode = mix(mat.colorNode, vec3(0.42, 0.41, 0.39),
        max(shaped.z.mul(0.48), round.y.mul(0.83)));
    } else {
      dx = bind.x.mul(shoulder.mul(0.23).add(drop.mul(0.12))).mul(cloth);
      dz = float(0);
      if (robeTrack) {
        skirt = bindSkirt(costume, robeTrack, followerWalk.tEnd);
        dx = dx.mul(skirt.weight.oneMinus()).add(skirt.offset.x);
        dy = dy.add(skirt.offset.y);
        dz = skirt.offset.z;
        costume.material.normalNode = skirt.shade(costume.material.normalNode ?? THREE.TSL.normalView);
      }
    }
    const motion = vec3(
      dx.add(drape.x.mul(free)).add(billow.mul(0.011)),
      dy,
      dz.add(drape.y.mul(free)).sub(billow.mul(isSaruman ? 0.021 : 0.014)),
    );
    costume.material.positionNode = positionLocal.add(robe
      ? motion.mul(robe.offset.w).add(robe.offset.xyz)
      : motion);
  }
  const lShoulder = bone('LeftShoulder'), rShoulder = bone('RightShoulder');
  const lArm = bone('LeftArm'), lFore = bone('LeftForeArm'), lHand = bone('LeftHand');
  const rArm = bone('RightArm'), rFore = bone('RightForeArm'), rHand = bone('RightHand');
  const rShoulderBindQ = rShoulder ? rShoulder.quaternion.clone() : null;
  const rArmBindQ = rArm ? rArm.quaternion.clone() : null;
  const rForeBindQ = rFore ? rFore.quaternion.clone() : null;
  const rHandBindQ = rHand ? rHand.quaternion.clone() : null;
  const leftEyeBone = bone('LeftEye') || bone('Eye_L') || bone('eye_L');
  const rightEyeBone = bone('RightEye') || bone('Eye_R') || bone('eye_R');
  const spine = bone('Spine');
  const spine01 = bone('Spine01');
  const tearBone = bone('Tear');
  const tearMesh = root.getObjectByName('Grima_Tear');
  let tearTrailMesh = null;
  let tearPath = null;
  let tearOffset = null;
  const trailSegments = 32;
  const trailSides = 5;
  if (tearMesh?.isMesh && tearBone && head) {
    // The GLB tear is offset from its pivot. Compensate for that offset
    // as it grows, so the centre stays on the same cheek contour.
    if (!tearMesh.geometry.boundingBox) tearMesh.geometry.computeBoundingBox();
    tearOffset = tearMesh.geometry.boundingBox.getCenter(new THREE.Vector3());
    head.worldToLocal(tearMesh.localToWorld(tearOffset)).sub(tearBone.position);
    tearMesh.castShadow = false;
    tearMesh.material = new THREE.MeshPhysicalMaterial({
      color: 0x92a0aa,
      emissive: 0xb6c8cf,
      emissiveIntensity: 0.115,
      roughness: 0.085,
      metalness: 0.0,
      ior: 1.333,
      specularIntensity: 1.5,
      clearcoat: 1.0,
      clearcoatRoughness: 0.07,
      envMapIntensity: 1.45,
      transparent: true,
      opacity: 0.56,
      depthWrite: false,
    });
    tearPath = fitTearPath(bone(FOLLOWER.name), head);
    const trailGeo = new THREE.TubeGeometry(tearPath, trailSegments, 0.00054, trailSides, false);
    const trailMat = new THREE.MeshPhysicalMaterial({
      color: 0xdcebf6,
      emissive: 0xc2ddf0,
      emissiveIntensity: 0.085,
      roughness: 0.04,
      metalness: 0.0,
      ior: 1.333,
      specularIntensity: 0.9,
      clearcoat: 0.85,
      clearcoatRoughness: 0.06,
      envMapIntensity: 1.4,
      transparent: true,
      opacity: 0.36,
      depthWrite: false,
    });
    tearTrailMesh = new THREE.Mesh(trailGeo, trailMat);
    tearTrailMesh.name = 'Grima_TearTrail';
    tearTrailMesh.visible = false;
    tearTrailMesh.renderOrder = 4;
    head.add(tearTrailMesh);
  }

  // Bind all available 52-ARKit FACS morph targets cleanly by normalized name (works on 27-target & 52-target GLBs!)
  const arkitFallback = createArkitDriver(root, isSaruman);
  const morphBindings = [];
  const wrinkleTargets = [];
  const seenWrinkle = new Set();

  root.traverse((obj) => {
    if (!obj.isMesh) return;
    // Collect reactive TSL wrinkleUniforms attached by skinShader.mjs
    const mats = Array.isArray(obj.material) ? obj.material : [obj.material];
    for (let m = 0; m < mats.length; m++) {
      const wu = mats[m]?.userData?.wrinkleUniforms;
      if (wu && !seenWrinkle.has(wu)) {
        seenWrinkle.add(wu);
        wrinkleTargets.push(wu);
      }
    }
    if (!obj.morphTargetDictionary || !obj.morphTargetInfluences) return;
    const dict = obj.morphTargetDictionary;
    const normMap = new Map();
    for (const [rawKey, idx] of Object.entries(dict)) {
      normMap.set(normalizeArkitKey(rawKey), idx);
    }
    const slots = [];
    for (const key of GLB_ARKIT_MORPH_NAMES) {
      let idx = dict[key];
      if (idx === undefined) idx = normMap.get(key.toLowerCase());
      if (idx !== undefined) slots.push([key, idx]);
    }
    if (slots.length > 0) morphBindings.push({ influences: obj.morphTargetInfluences, slots });
  });

  // End on a planted foot, with continuous phase up to the rail.
  const walk = isSaruman ? leadWalk : followerWalk;
  const cycles = isSaruman ? 10 : 15;
  const firstPlant = 1 / 33;
  const strideLen = walk.sample(walk.tEnd).dist / (cycles + firstPlant);
  // A local preview train still wins over the shipped solve.
  const trackTrain = robe && (offlineTrain || !robeTrack) ? bakeTrain(walk, strideLen, offlineTrain) : null;
  const sampleTrain = robe && ((t) => {
    if (trackTrain) {
      trackTrain(t, trainPoints);
      resamplePanel(trainPoints, TRAIN_ROWS, TRAIN_COLS, panelPoints, panelRows, panelCols);
    } else {
      sampleRobe(robeTrack, t, panelPoints);
      resamplePanel(panelPoints, panelRows, panelCols, trainPoints, TRAIN_ROWS, TRAIN_COLS);
    }
  });
  robe?.bakeSleeves(walk, strideLen, balconyLift);

  const walkYaw = (t, w) => heroYaw(t, w, isSaruman);

  // Both walk clips begin with a bind sample. The ankle passes under the
  // hip on frames 1 and 17.5 of the 33-frame cycle. Pin that central stance
  // to an authored path position, independent of playback speed or seeks.
  function contactAt(distance, side) {
    let lo = walk.tStart, hi = walk.tEnd;
    for (let i = 0; i < 16; i++) {
      const mid = (lo + hi) * 0.5;
      if (walk.sample(mid).dist < distance) lo = mid;
      else hi = mid;
    }
    const t = (lo + hi) * 0.5;
    const mark = walk.sample(t);
    const yaw = walkYaw(t, mark);
    const offset = side * root.scale.x;
    return { x: mark.x + offset * Math.cos(yaw), z: mark.z - offset * Math.sin(yaw), yaw };
  }
  const stanceFeet = [];
  const thighPose = new THREE.Quaternion();
  const kneePose = new THREE.Quaternion();
  const hips = bone('Hips');
  const hipRestY = hips?.position.y;
  // Land at z = 26.88, within bent-elbow reach of the coping. The old
  // shorter step relied on the face tracker to pull him the rest of the way.
  const railStep = 0.34;
  const down = new THREE.Vector3(0, -1, 0);
  const hipPoint = new THREE.Vector3();
  const targetLeg = new THREE.Vector3();
  const parentInv = new THREE.Quaternion();
  for (const side of ['Left', 'Right']) {
    const thigh = bone(side + 'UpLeg'), knee = bone(side + 'Leg'), foot = bone(side + 'Foot');
    if (!hips || !thigh || !knee || !foot) continue;
    const phase = side === 'Left' ? firstPlant : 0.5 + firstPlant;
    const anchors = [];
    for (let k = 0; k <= cycles; k++) {
      anchors.push(contactAt((k + phase) * strideLen, thigh.position.x));
    }
    const upper = knee.position.length() * root.scale.x;
    const lower = foot.position.length() * root.scale.x;
    stanceFeet.push({
      thigh, knee, foot, phase, anchors, upper, lower,
      rest: thigh.quaternion.clone(),
      sole: foot.getWorldQuaternion(new THREE.Quaternion()),
      goal: new THREE.Vector3(),
      rotation: new THREE.Quaternion(),
    });
  }

  // The film can jump to any frame. Both foot placements and their lift
  // are functions of travel, independent of the previous pose or frame rate.
  function holdStance(distance, weight, approach) {
    if (!hips || !stanceFeet.length) return;
    // Fade the IK result as well as the targets. Even at zero pin weight
    // the solver would otherwise replace the idle knee and ankle pose.
    const solve = ramp(Math.max(weight, approach), 0, 0.48);
    let lowerBy = 0;
    for (const { thigh, foot, phase, anchors, upper, lower, goal, rotation, sole } of stanceFeet) {
      thigh.getWorldPosition(hipPoint);
      foot.getWorldPosition(goal);
      foot.getWorldQuaternion(rotation);
      let lift;
      if (approach > 0) {
        // The near foot steps up to the rail first. Reverse the weight
        // transfer on the way out so the supporting foot stays put.
        const step = phase < 0.5 ? ramp(approach, 0, 0.5) : ramp(approach, 0.5, 1);
        goal.z += (step - approach) * railStep;
        lift = 0.112 * step * (1 - step);
      } else {
        const cycle = distance / strideLen - phase;
        const k = Math.round(cycle);
        const swing = ramp(Math.abs(cycle - k), 0.19, 0.44);
        const pin = (1 - swing) * weight;
        const anchor = anchors[Math.max(0, k)];
        const next = anchors[k + (cycle >= k ? 1 : -1)];
        // Follow the clip into and out of idle. During the stride the
        // swinging foot follows the curve between its two contact marks.
        goal.x = lerp(goal.x, anchor.x, pin);
        goal.z = lerp(goal.z, anchor.z, pin);
        if (next && k >= 0) {
          const travel = ramp(Math.abs(cycle - k), 0.19, 0.81);
          goal.x = lerp(goal.x, lerp(anchor.x, next.x, travel), weight);
          goal.z = lerp(goal.z, lerp(anchor.z, next.z, travel), weight);
        }
        rotation.slerp(qTmp.setFromAxisAngle(Y_AXIS, anchor.yaw).multiply(sole), pin);
        lift = 0.055 * swing * weight;
      }
      const reach = upper + lower;
      const dx = hipPoint.x - goal.x, dz = hipPoint.z - goal.z;
      goal.y = LEDGE_Y + hipRestY * root.scale.x - reach + lift;
      lowerBy = Math.max(lowerBy, hipPoint.y - goal.y - Math.sqrt(Math.max(0, reach * reach - dx * dx - dz * dz)));
    }
    // Lower the pelvis just enough for the supporting leg to reach the
    // floor. Bend both knees in the rig's sagittal plane, preserving lengths.
    hips.position.y -= lowerBy * solve / root.scale.x;
    hips.getWorldQuaternion(parentInv).invert();
    for (const { thigh, knee, foot, upper, lower, goal, rotation, rest } of stanceFeet) {
      thigh.getWorldPosition(hipPoint);
      targetLeg.subVectors(goal, hipPoint).applyQuaternion(parentInv);
      const bend = Math.acos(clampNum((targetLeg.lengthSq() - upper * upper - lower * lower) / (2 * upper * lower), -1, 1));
      const tilt = Math.atan2(lower * Math.sin(bend), upper + lower * Math.cos(bend));
      thighPose.setFromUnitVectors(down, targetLeg.normalize()).multiply(rest);
      thighPose.multiply(qTmp.setFromAxisAngle(X_AXIS, -tilt));
      thigh.quaternion.slerp(thighPose, solve);
      knee.quaternion.slerp(kneePose.setFromAxisAngle(X_AXIS, bend), solve);
      knee.getWorldQuaternion(qTmp).invert();
      foot.quaternion.slerp(qTmp.multiply(rotation), solve);
    }
  }

  const groomTravel = new THREE.Vector3();
  root.userData.groomTravel = groomTravel;

  // Base rotations for the reverse angle. Preserve twist when fitting the
  // elbow bend below so the fabric still wraps around the forearms.
  const SHOT8_Q_LSH   = new THREE.Quaternion( 0.290309,  0.021095, -0.027513, 0.956305);
  const SHOT8_Q_RSH   = new THREE.Quaternion( 0.290309, -0.021095,  0.027513, 0.956305);
  const SHOT8_Q_LARM  = new THREE.Quaternion(-0.042469,  0.000000, -0.792342, 0.608597);
  const SHOT8_Q_RARM  = new THREE.Quaternion( 0.013972,  0.000000,  0.770247, 0.637593);
  const SHOT8_Q_LFORE = new THREE.Quaternion( 0.174246,  0.000000, -0.310423, 0.934492);
  const SHOT8_Q_RFORE = new THREE.Quaternion( 0.849950,  0.000000, -0.118378, 0.513392);
  const SHOT8_Q_LHAND = new THREE.Quaternion( 0.033566,  0.000000, -0.205008, 0.978185);
  const SHOT8_Q_RHAND = new THREE.Quaternion( 0.209372,  0.000000, -0.069184, 0.975385);

  const hands = robe && bindCostumeHands(costume);
  const releaseCandleGrip = isSaruman ? null : bindCandleGrip(costume);
  const neutralPose = new THREE.Quaternion();
  const gripRotation = new THREE.Quaternion();
  // In the supplied model the hand pivot sits near the fingers. Rotate
  // around the visible sleeve seam so the wrist stays inside the cuff.
  const seam = new THREE.Vector3(0.007, 0.033, -0.109);
  // Axis from the foot to the pearl in the supplied RightHand's local frame.
  // All three pieces (fingers, shaft, pearl) follow that same joint.
  const staffUp = new THREE.Vector3(-0.166, 0.930, -0.328).normalize();
  const staffFoot = new THREE.Vector3(0.27438, -1.26710, 0.43011);
  const foot = new THREE.Vector3(), lever = new THREE.Vector3();
  const gripAxis = new THREE.Vector3(), handAxis = new THREE.Vector3();
  const pivot = new THREE.Vector3(), handRest = rHand?.position.clone();
  const alignHand = new THREE.Quaternion();
  function aimSegment(joint, end, x, y, z, weight) {
    if (!joint?.parent || end?.parent !== joint) return;
    // Both directions in the parent's frame. Rotating about the shortest
    // arc preserves the segment length and the animated twist of the wrist.
    joint.parent.getWorldQuaternion(parentInv).invert();
    root.getWorldQuaternion(gripRotation);
    handAxis.set(x, y, z).normalize().applyQuaternion(gripRotation).applyQuaternion(parentInv);
    gripAxis.copy(end.position).normalize().applyQuaternion(joint.quaternion);
    alignHand.setFromUnitVectors(gripAxis, handAxis);
    joint.quaternion.premultiply(qTmp.identity().slerp(alignHand, weight));
  }
  const leftRest = lHand?.position.clone();
  let repositioned = false;

  // Exact FK-verified Shot 2 (`20.0s`, f_22.jpg) Gríma right-arm drop: lowers candle cleanly BELOW Shot 2 frame (y > 105%)!
  const SHOT2_Q_RARM  = new THREE.Quaternion(-0.001552,  0.000000, -0.009064, 0.999958);
  const SHOT2_Q_RFORE = new THREE.Quaternion(-0.017504, -0.000001, -0.448805, 0.893458);
  const SHOT2_Q_RHAND = new THREE.Quaternion( 0.104121, -0.005627, -0.120455, 0.987227);

  // Exact FK-verified Shot 9 (`57.5s`, p3_06.jpg) Gríma candle poise: keeps small candle tip neatly beside chin (x~26%, y~70%)!
  const SHOT9_Q_RSH   = new THREE.Quaternion(-0.004889,  0.000511,  0.000912, 0.999988);
  const SHOT9_Q_RARM  = new THREE.Quaternion(-0.021476,  0.000000,  0.113716, 0.993281);
  const SHOT9_Q_RFORE = new THREE.Quaternion( 0.089559,  0.000000, -0.090552, 0.991857);
  const SHOT9_Q_RHAND = new THREE.Quaternion( 0.024895, -0.002507, -0.031195, 0.999200);

  const qTmp = new THREE.Quaternion();
  const X_AXIS = new THREE.Vector3(1, 0, 0);
  const Y_AXIS = new THREE.Vector3(0, 1, 0);
  const Z_AXIS = new THREE.Vector3(0, 0, 1);

  let armsW = 0, rightW = 0;
  return {
    // Solve contact after the body and arm tracks have set the final
    // elbow height, then fit cloth to the corrected wrists.
    finishPose(t) {
      // Tracking can bring the ferrule a few cm below the floor. Lift the
      // whole arm around the shoulder and preserve the hand's world rotation,
      // so neither the staff nor the wrist slides through the closed fist.
      if (rArm?.parent && rFore && rHand && hands) {
        rHand.updateWorldMatrix(true, false);
        foot.copy(staffFoot).applyMatrix4(rHand.matrixWorld);
        // Ease onto the floor over the last 14 mm of clearance. Both
        // value and slope meet the free and planted cases at the endpoints.
        const depth = LEDGE_Y + 0.001 - foot.y;
        const raise = Math.abs(depth) < 0.014 ? (depth + 0.014) ** 2 / 0.056 : depth;
        if (raise > 0) {
          rHand.getWorldQuaternion(gripRotation);
          rArm.getWorldPosition(pivot);
          lever.setFromMatrixPosition(rHand.matrixWorld).sub(pivot);
          const reach = Math.hypot(lever.x, lever.z);
          const turn = Math.min(0.24, raise / Math.max(0.05, reach));
          rArm.parent.getWorldQuaternion(parentInv).invert();
          handAxis.crossVectors(lever, Y_AXIS).normalize().applyQuaternion(parentInv);
          rArm.quaternion.premultiply(alignHand.setFromAxisAngle(handAxis, turn));
          rFore.getWorldQuaternion(parentInv).invert();
          rHand.quaternion.multiplyQuaternions(parentInv, gripRotation);
        }
      }
      releaseCandleGrip?.pose?.(t);
      hands?.placeHand?.(t, LEDGE_Y, 27.24);
      const walkDrape = 1 - ramp(t, 14.25, 15.0);
      shoulderPull.value.set(armsW, rightW);
      robe?.update(root, armsW, rightW, walkDrape, t - 53.84, trainPoints);
    },
    dispose() {
      mixer.stopAllAction();
      mixer.uncacheRoot(root);
      if (tearTrailMesh) {
        tearTrailMesh.removeFromParent();
        tearTrailMesh.geometry.dispose();
        tearTrailMesh.material.dispose();
        tearMesh.material.dispose();
      }
      releaseCandleGrip?.();
      hands?.dispose();
      robe?.dispose();
      skirt?.dispose();
      gaze?.dispose();
      mouth?.dispose();
    },
    update(t, animT, performanceTrack, clothTime = animT ?? t) {
      const liveT = animT ?? t;
      // Both paths taper to zero speed at their own balcony marks.
      let walkW = 0;
      let distTraveled = 0;
      let torsoTurn = 0;
      let followYaw = 0;
      let grimaHeadRightTurn = 0;
      let grimaShot2W = 0;
      let grimaShot9W = 0;
      if (isSaruman) {
        if (t < leadWalk.tEnd) {
          const w = sampleHeroWalk(t, isSaruman);
          root.position.set(w.x, LEDGE_Y, w.z);
          root.rotation.y = walkYaw(t, w);
          walkW = 1 - ramp(t, 14.32, 14.70);
          distTraveled = w.dist;
        } else {
          root.position.set(...SARUMAN_BALC);
          root.rotation.y = 0.03;
          walkW = 0;
        }
      } else {
        // The listener turns at the waist and then lifts his gaze.
        grimaShot2W = ramp(t, 18.55, 18.85) * (1.0 - ramp(t, 21.84, 22.14));
        grimaShot9W = ramp(t, 55.55, 55.90) * (1.0 - ramp(t, 58.65, 59.05));
        const cuRightTurn = Math.max(grimaShot2W, grimaShot9W);
        // Eyes lead the head as the listener turns towards the speaker.
        const follow = ramp(t, 28.35, 29.12) * (1 - ramp(t, 30.30, 30.85));
        followYaw = follow * (0.60 + 0.14);
        grimaHeadRightTurn = grimaShot2W * 0.18 + grimaShot9W * 0.20 + follow * 0.60;

        if (t < followerWalk.tEnd) {
          const w = sampleHeroWalk(t, isSaruman);
          root.position.set(w.x, LEDGE_Y, w.z);
          root.rotation.y = walkYaw(t, w);
          walkW = 1 - ramp(t, 14.52, 14.95);
          distTraveled = w.dist;
        } else {
          root.position.set(...GRIMA_BALC);
          root.rotation.y = -0.05;
          torsoTurn = 0.17 * cuRightTurn + follow * 0.14;
          walkW = 0;
        }
      }

      // Derive hair inertia from film time even on the first frame after a seek.
      if (walkW > 0) {
        const prior = sampleHeroWalk(t - 0.10, isSaruman);
        groomTravel.set(root.position.x - prior.x, 0, root.position.z - prior.z);
        // Small lateral inertia from shifting weight onto each foot.
        const lag = 0.088 * Math.sin(distTraveled * 2 * Math.PI / strideLen - 0.72) * walkW;
        groomTravel.x += Math.cos(root.rotation.y) * lag;
        groomTravel.z -= Math.sin(root.rotation.y) * lag;
      } else {
        groomTravel.set(0, 0, 0);
      }

      if (repositioned) {
        rHand.position.copy(handRest);
        repositioned = false;
      }
      if (hands && lHand) lHand.position.copy(leftRest);
      // Sample both clips before applying the stance correction.
      mixer.stopAllAction();
      if (idleAct && idleClip) {
        idleAct.enabled = true;
        idleAct.play();
        idleAct.time = (liveT * 0.75) % idleClip.duration;
        idleAct.setEffectiveWeight(1.0 - walkW);
      }
      if (walkAct && walkClip && walkW > 0) {
        walkAct.enabled = true;
        walkAct.play();
        const stridePhase = ((distTraveled / strideLen) % 1.0 + 1.0) % 1.0;
        walkAct.time = stridePhase * walkClip.duration;
        walkAct.setEffectiveWeight(walkW);
      }
      mixer.update(0);
      // Turn from the waist once both feet have settled at the rail.
      if (spine && torsoTurn) spine.quaternion.premultiply(qTmp.setFromAxisAngle(Y_AXIS, torsoTurn));
      const approach = isSaruman ? ramp(t, 21.48, 22.14) * (1 - ramp(t, 30.75, 31.45)) : 0;
      root.position.z += railStep * approach;
      if (hips) hips.position.y = hipRestY;
      if ((walkAct && walkW > 0) || approach > 0) holdStance(distTraveled, walkW, approach);

      // The replacement groom is attached to Head. The old HairBack
      // track only drove hidden cards. Delay the cloth behind the shoulders.
      const stride = distTraveled * (2 * Math.PI / strideLen);
      const sway = Math.sin(stride) * walkW;
      const breeze = ramp(t, 11.8, 13.8);
      sampleTrain?.(t);
      skirt?.update(t);
      drape.value.set(
        (robe || skirt ? 0.009 : 0.038) * Math.sin(stride - 1.15) * walkW - breeze * (0.024 + 0.015 * Math.sin(clothTime * 2.1)),
        (robe || skirt ? -0.009 : -0.033) * walkW - breeze * (0.021 + 0.010 * Math.sin(clothTime * 3.1 + 0.5)),
        clothTime + (isSaruman ? 0 : 0.43),
        Math.min(1, walkW * 0.86 + breeze * (0.71 + 0.24 * Math.sin(clothTime * 1.15))),
      );
      if (spine01 && walkW > 0) {
        spine01.rotateY(0.045 * sway);
        spine01.rotateZ(0.023 * Math.cos(stride) * walkW);
        if (head) head.rotateY(-0.03 * sway);
      }
      if (!isSaruman && head) {
        const glance = ramp(t, 6.75, 7.48) * (1 - ramp(t, 8.6, 9.65));
        // Look to the speaker at the threshold before taking in the ranks.
        const turn = ramp(t, 14.12, 14.93) * (1 - ramp(t, 15.33, 16.25));
        if (spine01) spine01.rotateY(0.29 * turn);
        head.rotateY(0.28 * glance + 0.87 * turn);
      }

      // 3. Exact Audio-Locked 52-ARKit FACS Lip-Sync + Living Micro-Expressions + Skeletal Articulation!
      const vis = evalDialogueVisemes(t, isSaruman, liveT);
      performanceTrack?.apply(t, vis, lipSolver);
      if (spine01 && vis.breathRise > 0.0005) {
        // Subtle living breathing chest rise (deepening on pre-shout inhale!)
        spine01.quaternion.multiply(qTmp.setFromAxisAngle(X_AXIS, -vis.breathRise));
      }
      if (jaw && vis.jawAngle > 0.001) {
        jaw.quaternion.multiply(qTmp.setFromAxisAngle(X_AXIS, vis.jawAngle));
      }
      if (head) {
        // Tracked pitch is relative to the shot median. The balcony
        // camera is below the rail and both actors look down at the ranks.
        const twoShot = ramp(t, 21.91, 22.14) * (1 - ramp(t, 30.75, 31.16));
        head.rotateX(twoShot * (isSaruman ? 0.21 : 0.145));
        head.rotateX(vis.headNod);
        // Fade out the gaze contribution as the listener turns. Cutting
        // it on the first frame of the turn produced a visible yaw snap.
        const gazeTurn = vis.gazeX * 0.09 * (1 - ramp(grimaHeadRightTurn, 0, 0.08));
        head.rotateY(grimaHeadRightTurn + vis.headTurn + gazeTurn);
      }
      // Drive optional eyeball bones cleanly if present on upgraded GLBs
      if (!gaze && leftEyeBone && rightEyeBone) {
        const eyeYaw = vis.gazeX * 0.22;
        const eyePitch = -vis.gazeY * 0.16;
        leftEyeBone.quaternion.multiply(qTmp.setFromAxisAngle(Y_AXIS, eyeYaw));
        leftEyeBone.quaternion.multiply(qTmp.setFromAxisAngle(X_AXIS, eyePitch));
        rightEyeBone.quaternion.multiply(qTmp.setFromAxisAngle(Y_AXIS, eyeYaw));
        rightEyeBone.quaternion.multiply(qTmp.setFromAxisAngle(X_AXIS, eyePitch));
      }

      if (isSaruman) {
        // The free arm settles first as he reaches the rail.
        const relaxArmW = 1.0 - ramp(t, 13.4, 14.7);
        if (relaxArmW > 0 && lArm && lFore) {
          lArm.rotateX((0.10 + 0.16 * sway) * relaxArmW);
          lArm.quaternion.multiply(qTmp.setFromAxisAngle(Z_AXIS, -0.06 * relaxArmW));
          lFore.quaternion.multiply(qTmp.setFromAxisAngle(X_AXIS, 0.60 * relaxArmW));
          lFore.quaternion.multiply(qTmp.setFromAxisAngle(Z_AXIS, -0.16 * relaxArmW));
          if (lHand) lHand.quaternion.multiply(qTmp.setFromAxisAngle(X_AXIS, 0.35 * relaxArmW));
        }
        // Keep the staff upright for the entire walk, releasing into idle on arrival.
        const gripW = 1.0 - ramp(t, 14.45, 14.95);
        if (gripW > 0) {
          if (rShoulder && rShoulderBindQ) rShoulder.quaternion.slerp(rShoulderBindQ, gripW);
          if (rArm && rArmBindQ) rArm.quaternion.slerp(rArmBindQ, gripW);
          if (rFore && rForeBindQ) rFore.quaternion.slerp(rForeBindQ, gripW);
          if (rHand && rHandBindQ) rHand.quaternion.slerp(rHandBindQ, gripW);
        }

        // The staff is skinned to the palm. Counter-rotate the wrist so
        // the shaft stays steady as the elbow lifts on the spoken accents.
        if (rArm && rFore && rHand) {
          const carry = 1 - raiseStaff(t);
          const lift = (0.5 - 0.5 * Math.cos(stride)) * walkW;
          const accent = 1.20 * ramp(t, 1.18, 1.92) * (1 - ramp(t, 2.25, 3.28))
            + 0.63 * ramp(t, 52.14, 52.85) * (1 - ramp(t, 53.55, 53.84))
            + 0.87 * ramp(t, 58.60, 59.46) * (1 - ramp(t, 62.94, 63.86));
          rHand.getWorldQuaternion(gripRotation);
          rArm.rotateY(0.057 * carry);
          rArm.rotateX(-0.20 * accent);
          rArm.rotateZ(0.105 * accent);
          rArm.rotateY(0.06 * accent);
          rFore.rotateX(0.129 * carry - 0.24 * lift - 0.175 * accent);
          rFore.getWorldQuaternion(parentInv).invert();
          rHand.quaternion.multiplyQuaternions(parentInv, gripRotation);
          rHand.rotateX(-0.064 * sway);
          rHand.rotateZ(-0.056 * ramp(t, 34.3, 35.86) * (1 - ramp(t, 38.42, 39.8)));
        }

        // The clavicle rolls forward as the palm reaches the coping.
        // Keep some bend in the elbow as the head moves on the last line.
        const reachRail = ramp(t, 23.4, 24.5) * (1 - ramp(t, 30.75, 31.45));
        if (lShoulder && reachRail) {
          lShoulder.rotateZ(-0.36 * reachRail);
          lShoulder.rotateX(-0.12 * reachRail);
        }

        armsW = balconyLift(t, false);
        rightW = balconyLift(t, true);
        if (armsW > 0) {
          if (spine01) spine01.quaternion.multiply(qTmp.setFromAxisAngle(X_AXIS, -0.10 * armsW));
          if (lShoulder) lShoulder.quaternion.multiply(qTmp.identity().slerp(SHOT8_Q_LSH, armsW));
          if (rShoulder) rShoulder.quaternion.multiply(qTmp.identity().slerp(SHOT8_Q_RSH, rightW));
          if (lArm) lArm.quaternion.multiply(qTmp.identity().slerp(SHOT8_Q_LARM, armsW));
          if (lFore) lFore.quaternion.multiply(qTmp.identity().slerp(SHOT8_Q_LFORE, armsW));
          if (rArm) rArm.quaternion.multiply(qTmp.identity().slerp(SHOT8_Q_RARM, rightW));
          // The right elbow starts bent around a vertical grip. Straighten
          // it early so the hand follows the outward arc of the sleeve.
          const release = rightW * (1.35 - 0.35 * rightW);
          if (rFore) rFore.quaternion.multiply(qTmp.identity().slerp(SHOT8_Q_RFORE, release));
          // The elbows lead the lift, with the wrists drawing back in
          // above them. The right, loaded side opens a little later.
          const rise = ramp(t, 53.84, 54.26);
          const reach = ramp(t, 53.90, 54.54);
          const leftFit = ramp(armsW, 0.08, 0.94);
          const rightFit = ramp(rightW, 0.08, 0.94);
          aimSegment(lArm, lFore, 0.72 - 0.14 * rise, 0.48 + 0.16 * rise, 0.20, leftFit);
          aimSegment(lFore, lHand, -0.33 + 0.19 * rise, 0.92, 0.25, leftFit);
          aimSegment(rArm, rFore, -0.88 + 0.09 * reach, 0.54 + 0.06 * reach, 0.09, rightFit);
          aimSegment(rFore, rHand, 0.035 - 0.12 * reach, 0.96, 0.06, rightFit);
          if (lHand) lHand.quaternion.multiply(qTmp.identity().slerp(SHOT8_Q_LHAND, armsW));
          if (rHand) {
            rHand.quaternion.multiply(qTmp.identity().slerp(SHOT8_Q_RHAND, release));
            if (rightW && rFore && rHand.parent === rFore) {
              // As the fist clears the shoulder the shaft sweeps out above
              // the hanging sleeve. Aim in actor space so a turn of the
              // whole character carries both ends of the staff with him.
              const tilt = 0.42 * rightW + 0.98 * ramp(rightW, 0.27, 1);
              handAxis.set(Math.sin(tilt), Math.cos(tilt), -0.16 * rightW).normalize();
              root.getWorldQuaternion(gripRotation);
              rFore.getWorldQuaternion(parentInv).invert();
              handAxis.applyQuaternion(gripRotation).applyQuaternion(parentInv);
              gripAxis.copy(staffUp).applyQuaternion(rHand.quaternion);
              alignHand.setFromUnitVectors(gripAxis, handAxis);
              pivot.copy(seam).applyQuaternion(rHand.quaternion).add(rHand.position);
              rHand.quaternion.premultiply(qTmp.identity().slerp(alignHand, ramp(rightW, 0, 0.10)));
              rHand.position.copy(pivot).sub(gripAxis.copy(seam).applyQuaternion(rHand.quaternion));
              repositioned = true;
            }
          }
        }
      } else {
        // Gríma balcony posture (f_22.jpg, f_23.jpg & p3_06.jpg): hunched slightly forward peering past Saruman;
        // Shot 2 (`20.0s`): lowers right candle hand cleanly BELOW frame (y > 105%, invisible in Shot 2!);
        // Shot 3 (`25.5s`): holds candle naturally at chest height;
        // Shot 9 (`57.5s`): keeps small candle tip neatly raised right beside his chin (x~26%, y~70%)!
        const balcHunchW = ramp(t, 14.25, 15.05);
        if (balcHunchW > 0) {
          if (spine01) spine01.quaternion.multiply(qTmp.setFromAxisAngle(X_AXIS, 0.08 * balcHunchW));
          if (head) head.quaternion.multiply(qTmp.setFromAxisAngle(X_AXIS, -0.05 * balcHunchW));
          // The idle clip folds the free hand across the chest. No
          // palm is visible to track here, so let the sleeve hang beside
          // the waist, keeping the candle arm independent.
          if (lFore && lHand) {
            aimSegment(lFore, lHand, 0.21, -1, 0.10, balcHunchW);
            lHand.quaternion.slerp(neutralPose, 0.5 * balcHunchW);
          }
          const restArmW = balcHunchW * (1.0 - Math.max(grimaShot2W, grimaShot9W));
          if (restArmW > 0) {
            if (rArm) rArm.quaternion.multiply(qTmp.setFromAxisAngle(Z_AXIS, -0.10 * restArmW));
            if (rFore) rFore.quaternion.multiply(qTmp.setFromAxisAngle(X_AXIS, 0.06 * restArmW));
          }
        }
        if (grimaShot2W > 0) {
          if (rArm) rArm.quaternion.multiply(qTmp.identity().slerp(SHOT2_Q_RARM, grimaShot2W));
          if (rFore) rFore.quaternion.multiply(qTmp.identity().slerp(SHOT2_Q_RFORE, grimaShot2W));
          if (rHand) rHand.quaternion.multiply(qTmp.identity().slerp(SHOT2_Q_RHAND, grimaShot2W));
        }
        if (grimaShot9W > 0) {
          if (rShoulder) rShoulder.quaternion.multiply(qTmp.identity().slerp(SHOT9_Q_RSH, grimaShot9W));
          if (rArm) rArm.quaternion.multiply(qTmp.identity().slerp(SHOT9_Q_RARM, grimaShot9W));
          if (rFore) rFore.quaternion.multiply(qTmp.identity().slerp(SHOT9_Q_RFORE, grimaShot9W));
          if (rHand) rHand.quaternion.multiply(qTmp.identity().slerp(SHOT9_Q_RHAND, grimaShot9W));
          if (rFore) {
            rFore.rotateX(-0.10 * grimaShot9W);
            rFore.rotateZ(0.203 * grimaShot9W);
          }
        }
        if (head && vis.shockW > 0.01) {
          head.quaternion.multiply(qTmp.setFromAxisAngle(Y_AXIS, Math.sin(liveT * 2.1) * 0.018 * vis.shockW));
        }
        if (tearPath) {
          const visible = t >= 55.71 && t < 58.84;
          tearMesh.visible = visible;
          tearTrailMesh.visible = visible && t > 56.68;
          if (visible) {
            // Pool against the lower lid before the drop breaks free.
            // Derive both the drop and the wet track from the same seek.
            const travel = tearTravel(t);
            const scale = 0.53 * ramp(t, 56.32, 57.13);
            tearPath.getPointAt(travel, tearBone.position);
            tearBone.position.addScaledVector(tearOffset, -scale);
            tearBone.scale.setScalar(Math.max(0.001, scale));
            tearTrailMesh.geometry.setDrawRange(0, Math.floor(travel * trailSegments) * trailSides * 6);
          }
        }
      }

      // 4. Apply all 52 ARKit FACS morph target weights onto GLB meshes!
      const w = vis.weights;
      gaze?.update(w);
      mouth?.update(w);
      lidOpening?.set(1 - w.eyeBlinkLeft, 1 - w.eyeBlinkRight);
      mouthLight.value = lerp(0.46, 1, ramp(w.jawOpen + w.mouthUpperUpLeft * 0.55, 0.04, 0.28));
      if (morphBindings.length > 0) {
        for (let b = 0; b < morphBindings.length; b++) {
          const { influences, slots } = morphBindings[b];
          for (let s = 0; s < slots.length; s++) {
            influences[slots[s][1]] = w[slots[s][0]] ?? 0;
          }
        }
      } else {
        arkitFallback.update(t, { talk: vis.jawAngle * 0.5, shoutW: vis.shoutW, shockW: vis.shockW });
      }

      // 5. Drive dynamic TSL facial muscle wrinkle & tension uniforms live from active FACS weights!
      if (wrinkleTargets.length > 0) {
        const uFurrow = clamp01(0.5 * ((w.browDownLeft ?? 0) + (w.browDownRight ?? 0)));
        const uRaise = clamp01(Math.max(
          w.browInnerUp ?? 0,
          0.75 * 0.5 * ((w.browOuterUpLeft ?? 0) + (w.browOuterUpRight ?? 0)),
        ));
        const uSnarl = clamp01(0.5 * ((w.noseSneerLeft ?? 0) + (w.noseSneerRight ?? 0)));
        const uSquint = clamp01(
          0.5 * ((w.cheekSquintLeft ?? 0) + (w.cheekSquintRight ?? 0))
          + 0.35 * 0.5 * ((w.eyeSquintLeft ?? 0) + (w.eyeSquintRight ?? 0)),
        );
        const uStrain = clamp01((w.jawOpen ?? 0) * 0.85 + vis.shoutW * 0.25);

        for (let i = 0; i < wrinkleTargets.length; i++) {
          const wu = wrinkleTargets[i];
          wu.uBrowFurrow.value = uFurrow;
          wu.uBrowRaise.value = uRaise;
          wu.uSnarl.value = uSnarl;
          wu.uSmileSquint.value = uSquint;
          wu.uJawStrain.value = uStrain;
        }
      }

      return {
        jawOpen: w.jawOpen ?? 0,
        shoutW: vis.shoutW,
        shockW: vis.shockW,
        followYaw,
      };
    },
  };
}

function clampNum(v, lo, hi) {
  return v < lo ? lo : v > hi ? hi : v;
}

// =====================================================================
// SHARED ANALYTICAL CLOUD SHADOW FIELD + 3D VOLUMETRIC RAYMARCHED CLOUDS
// Powered by public/crossing/volumetricClouds.mjs (lovisdotio/cloud-lab style
// 64^3 tileable Perlin-Worley Data3DTexture + 18-step curved-planet raymarch +
// 4-step sun-ray Beer-Lambert / Beer-Powder + Henyey-Greenstein silver rims!)
// =====================================================================
function cloudShadowAt(xz, clock) {
  return volumetricCloudShadowAt(xz, clock, ENV_U);
}

function overcastSky(clock, skyTex, fine) {
  const finalSky = buildVolumetricCloudSky(clock, skyTex, ENV_U, fine);
  return mix(ENV_U.hazeU, finalSky, smoothstep(-0.04, 0.02, positionWorldDirection.y));
}

// =====================================================================
// RING OF ISENGARD: MOVIE-ACCURATE 24-SIDED POLYGONAL WALL WITH ICONIC
// DRY-STACKED DARK SLATE MASONRY, V-SHAPED CORNER BASTIONS & PARAPET WALK!
// =====================================================================
function isengardRingWall(R, wallSlateAlb, wallSlateNrm, clock) {
  const group = new THREE.Group();
  const cShad = clock ? cloudShadowAt(positionWorld.xz, clock) : float(1.0);
  const wallMat = new THREE.MeshStandardNodeMaterial({ roughness: 0.88, metalness: 0.08 });
  if (wallSlateAlb) {
    // Horizontally-layered rough dry-stacked dark slate stonework (distinct from Orthanc's obsidian!)
    const texCol = texture(wallSlateAlb, vec2(positionWorld.x.add(positionWorld.z).mul(0.035), positionWorld.y.mul(0.065))).rgb;
    // Catch cool overcast silver-grey light on flat top parapet walks (matches Images 2 & 4!)
    const topWalk = smoothstep(0.65, 0.92, normalWorld.y);
    wallMat.colorNode = mix(texCol.mul(0.46), texCol.mul(0.95).add(vec3(0.08, 0.10, 0.11)), topWalk).mul(cShad);
  }
  if (wallSlateNrm) {
    wallSlateNrm.repeat.set(4, 2.2);
    wallMat.normalMap = wallSlateNrm;
    wallMat.normalScale = new THREE.Vector2(1.05, 1.05);
  }

  const sides = 24; // Exact iconic polygonal facets of the Ring of Isengard!
  const wallH = 24, wallThick = 15;
  const chordLen = 2 * R * Math.sin(Math.PI / sides) + 4.0;
  const segGeo = new THREE.BoxGeometry(chordLen, wallH, wallThick);
  // Iconic V-shaped outward-flaring obsidian bastion wings at every polygon vertex!
  const wingGeo = new THREE.BoxGeometry(6.5, wallH + 6, 30);

  const wallMats = [], wingMats = [];
  const m = new THREE.Matrix4();
  const q = new THREE.Quaternion(), s = new THREE.Vector3(1, 1, 1), pos = new THREE.Vector3();
  const eul = new THREE.Euler();
  for (let i = 0; i < sides; i++) {
    const aMid = ((i + 0.5) / sides) * Math.PI * 2;
    const x = Math.sin(aMid) * R, z = Math.cos(aMid) * R;
    // Southern Gate opening at +Z (i === 0 or i === sides - 1 straddles angle 0 -> put gap on the exact south face!)
    if (z > R * 0.95 && Math.abs(x) < 95) {
      // Split south face cleanly around the 36m central Gate opening!
      for (const sgn of [-1, 1]) {
        const halfW = chordLen * 0.42;
        const gx = x + sgn * (halfW * 0.5 + 18);
        eul.set(0, aMid, 0); q.setFromEuler(eul); pos.set(gx, wallH * 0.5 - 1, z);
        wallMats.push(m.clone().compose(pos, q, new THREE.Vector3(0.42, 1, 1)));
      }
    } else {
      eul.set(0, aMid, 0); q.setFromEuler(eul); pos.set(x, wallH * 0.5 - 1, z);
      wallMats.push(m.clone().compose(pos, q, s));
    }
    // Iconic outward V-buttress pair at every polygon corner!
    const aV = (i / sides) * Math.PI * 2;
    const vx = Math.sin(aV) * (R + 4), vz = Math.cos(aV) * (R + 4);
    if (vz > R * 0.96 && Math.abs(vx) < 28) continue;
    for (const sgn of [-1, 1]) {
      eul.set(0, aV + sgn * 0.46, 0);
      q.setFromEuler(eul);
      pos.set(vx + Math.cos(aV) * sgn * 5.5, (wallH + 6) * 0.5 - 1, vz - Math.sin(aV) * sgn * 5.5);
      wingMats.push(m.clone().compose(pos, q, s));
    }
  }
  const wallInst = new THREE.InstancedMesh(segGeo, wallMat, wallMats.length);
  wallMats.forEach((mt, i) => wallInst.setMatrixAt(i, mt));
  const wingInst = new THREE.InstancedMesh(wingGeo, wallMat, wingMats.length);
  wingMats.forEach((mt, i) => wingInst.setMatrixAt(i, mt));
  wallInst.receiveShadow = wingInst.receiveShadow = true;
  wallInst.frustumCulled = wingInst.frustumCulled = false;
  group.add(wallInst, wingInst);

  // Grand Southern Gate Archway & Twin Angled Gate Towers at (0, 0, R)
  for (const sgn of [-1, 1]) {
    const gt = new THREE.Mesh(new THREE.BoxGeometry(16, 40, 22), wallMat);
    gt.position.set(sgn * 25, 19, R);
    gt.receiveShadow = true;
    group.add(gt);
  }
  const arch = new THREE.Mesh(new THREE.BoxGeometry(44, 12, 16), wallMat);
  arch.position.set(0, 32, R);
  group.add(arch);
  return group;
}

// =====================================================================
// SELF-CONTAINED BUFFER GEOMETRY MERGER (ZERO EXTRA DEPENDENCIES)
// =====================================================================
function mergeGeos(geos) {
  let totalVerts = 0;
  let totalIdx = 0;
  for (const g of geos) {
    if (!g.attributes.normal) g.computeVertexNormals();
    totalVerts += g.attributes.position.count;
    totalIdx += g.index ? g.index.count : g.attributes.position.count;
  }
  const pos = new Float32Array(totalVerts * 3);
  const nrm = new Float32Array(totalVerts * 3);
  const uvs = new Float32Array(totalVerts * 2);
  const idx = totalVerts > 65535 ? new Uint32Array(totalIdx) : new Uint16Array(totalIdx);
  let vOff = 0, iOff = 0;
  for (const g of geos) {
    const gp = g.attributes.position;
    const gn = g.attributes.normal;
    const gu = g.attributes.uv;
    const vc = gp.count;
    for (let i = 0; i < vc; i++) {
      const k3 = (vOff + i) * 3;
      pos[k3] = gp.getX(i); pos[k3 + 1] = gp.getY(i); pos[k3 + 2] = gp.getZ(i);
      nrm[k3] = gn.getX(i); nrm[k3 + 1] = gn.getY(i); nrm[k3 + 2] = gn.getZ(i);
      if (gu) {
        const k2 = (vOff + i) * 2;
        uvs[k2] = gu.getX(i); uvs[k2 + 1] = gu.getY(i);
      }
    }
    if (g.index) {
      const gi = g.index;
      for (let i = 0; i < gi.count; i++) idx[iOff++] = gi.getX(i) + vOff;
    } else {
      for (let i = 0; i < vc; i++) idx[iOff++] = vOff + i;
    }
    vOff += vc;
    g.dispose();
  }
  const merged = new THREE.BufferGeometry();
  merged.setAttribute('position', new THREE.BufferAttribute(pos, 3));
  merged.setAttribute('normal', new THREE.BufferAttribute(nrm, 3));
  merged.setAttribute('uv', new THREE.BufferAttribute(uvs, 2));
  merged.setIndex(new THREE.BufferAttribute(idx, 1));
  return merged;
}

function addBoxBeam(parts, sx, sy, sz, px, py, pz, rx = 0, ry = 0, rz = 0) {
  const g = new THREE.BoxGeometry(sx, sy, sz);
  if (rx) g.rotateX(rx);
  if (ry) g.rotateY(ry);
  if (rz) g.rotateZ(rz);
  g.translate(px, py, pz);
  parts.push(g);
}

const _limbUp = new THREE.Vector3(0, 1, 0);
const _limbDir = new THREE.Vector3();
const _limbQ = new THREE.Quaternion();
const _limbM = new THREE.Matrix4();
const _limbOne = new THREE.Vector3(1, 1, 1);
function addTaperedLimb(parts, p0, p1, r0, r1, segs = 6) {
  _limbDir.subVectors(p1, p0);
  const len = _limbDir.length();
  if (len < 1e-4) return;
  const g = new THREE.CylinderGeometry(r1, r0, len, segs, 1);
  g.translate(0, len * 0.5, 0);
  _limbDir.divideScalar(len);
  if (_limbDir.y < -0.999) _limbQ.setFromAxisAngle(new THREE.Vector3(1, 0, 0), Math.PI);
  else _limbQ.setFromUnitVectors(_limbUp, _limbDir);
  _limbM.compose(p0, _limbQ, _limbOne);
  g.applyMatrix4(_limbM);
  parts.push(g);
}

// =====================================================================
// INDUSTRIAL MINE SHAFTS, TIMBER HOIST CRANES, ROTATING SPOKED WINCH
// WHEELS, SCAFFOLDING WALKWAYS, ASH SPOIL MOUNDS & BEEHIVE DOME KILNS
// (5 ultra-lean InstancedMesh draw calls total around all 8 outer pits!)
// =====================================================================
function isengardMinesAndCranes(clock, timberAlb, timberNrm, earthAlb) {
  const group = new THREE.Group();
  const cShad = clock ? cloudShadowAt(positionWorld.xz, clock) : float(1.0);

  // Shared weathered charred timber material
  const timberMat = new THREE.MeshStandardNodeMaterial({ roughness: 0.90, metalness: 0.06 });
  if (timberAlb) {
    const tCol = texture(timberAlb, vec2(positionWorld.x.add(positionWorld.z).mul(0.28), positionWorld.y.mul(0.28))).rgb;
    timberMat.colorNode = tCol.mul(0.56).mul(cShad);
  } else {
    timberMat.colorNode = color(0x28211b).mul(cShad);
  }
  if (timberNrm) {
    timberNrm.repeat.set(2, 2);
    timberMat.normalMap = timberNrm;
    timberMat.normalScale = new THREE.Vector2(0.85, 0.85);
  }

  // 1. Reusable Timber Hoist Tower + Leaning A-Frame Derrick Crane Boom (~17.5m base -> 14..22m scaled)
  const craneParts = [];
  // Four battered main timber posts (slight inward taper toward top deck)
  for (const sx of [-1, 1]) {
    for (const sz of [-1, 1]) {
      addBoxBeam(craneParts, 0.46, 15.8, 0.46, sx * 1.95, 7.6, sz * 1.95, sz * -0.045, 0, sx * 0.045);
    }
  }
  // Three collar tie-beam levels + diagonal X-bracing struts
  for (const ty of [4.2, 9.2, 14.2]) {
    const span = 4.2 - ty * 0.06;
    addBoxBeam(craneParts, span, 0.36, 0.36, 0, ty, span * 0.45);
    addBoxBeam(craneParts, span, 0.36, 0.36, 0, ty, -span * 0.45);
    addBoxBeam(craneParts, 0.36, 0.36, span, span * 0.45, ty, 0);
    addBoxBeam(craneParts, 0.36, 0.36, span, -span * 0.45, ty, 0);
  }
  for (const sgn of [-1, 1]) {
    addBoxBeam(craneParts, 0.26, 6.4, 0.26, sgn * 1.78, 6.7, 0, 0.62, 0, 0);
    addBoxBeam(craneParts, 0.26, 6.4, 0.26, sgn * 1.78, 6.7, 0, -0.62, 0, 0);
    addBoxBeam(craneParts, 0.26, 5.8, 0.26, 0, 11.7, sgn * 1.55, 0, 0, 0.62);
    addBoxBeam(craneParts, 0.26, 5.8, 0.26, 0, 11.7, sgn * 1.55, 0, 0, -0.62);
  }
  // Top timber platform cap & counterweight sill
  addBoxBeam(craneParts, 4.4, 0.48, 4.4, 0, 15.2, 0);
  addBoxBeam(craneParts, 3.6, 1.35, 1.9, 0, 0.65, -4.8);
  // Leaning A-frame derrick crane jib leaning forward (+Z) directly over the fiery chasm!
  for (const sgn of [-1, 1]) {
    addBoxBeam(craneParts, 0.36, 13.8, 0.36, sgn * 1.05, 17.8, 4.6, 0.92, 0, sgn * 0.09);
    // Rear anchor backstay spar from boom crown down to rear counterweight base
    addBoxBeam(craneParts, 0.28, 19.6, 0.28, sgn * 1.15, 10.6, -2.5, -0.34, 0, 0);
  }
  // Boom cross-spreader, pulley headblock, and vertical hanging hoist chain/cradle beam
  addBoxBeam(craneParts, 2.2, 0.42, 0.55, 0, 21.8, 9.6);
  addBoxBeam(craneParts, 0.65, 0.95, 0.95, 0, 21.2, 9.6);
  addBoxBeam(craneParts, 0.16, 13.8, 0.16, 0, 14.1, 9.6);
  addBoxBeam(craneParts, 1.9, 0.45, 1.4, 0, 7.1, 9.6);
  const craneGeo = mergeGeos(craneParts);

  // 2. Reusable Spoked Wooden Winch / Gear Wheel (radius 3.2m, centered at local origin in XY plane)
  const wheelParts = [];
  const wheelR = 3.2;
  const rimSegs = 12;
  const segLen = (2 * Math.PI * wheelR) / rimSegs + 0.18;
  for (let i = 0; i < rimSegs; i++) {
    const a = (i / rimSegs) * Math.PI * 2;
    // Outer heavy timber rim segment
    addBoxBeam(wheelParts, 0.42, segLen, 0.48, Math.cos(a) * wheelR, Math.sin(a) * wheelR, 0, 0, 0, a);
    // Inner structural brace ring segment
    addBoxBeam(wheelParts, 0.26, segLen * 0.56, 0.34, Math.cos(a) * (wheelR * 0.54), Math.sin(a) * (wheelR * 0.54), 0, 0, 0, a);
    // Protruding wooden winch gear teeth around outer perimeter
    addBoxBeam(wheelParts, 0.52, 0.28, 0.34, Math.cos(a) * (wheelR + 0.34), Math.sin(a) * (wheelR + 0.34), 0, 0, 0, a);
  }
  // 8 radial heavy timber spokes (4 diametric beams)
  for (let k = 0; k < 4; k++) {
    addBoxBeam(wheelParts, 0.26, wheelR * 1.96, 0.30, 0, 0, 0, 0, 0, (k * Math.PI) / 4);
  }
  // Central wooden/iron winch axle drum
  const hubGeo = new THREE.CylinderGeometry(0.58, 0.58, 1.45, 8);
  hubGeo.rotateX(Math.PI / 2);
  wheelParts.push(hubGeo);
  const wheelGeo = mergeGeos(wheelParts);

  // 3. Reusable Timber Scaffolding Walkway & Descending Ladder toward the fiery chasm
  const walkParts = [];
  // Inclined wooden plank ramp (slopes downward along +Z toward the pit rim)
  addBoxBeam(walkParts, 2.8, 0.30, 12.5, 0, 2.2, 0, 0.30, 0, 0);
  for (const sgn of [-1, 1]) {
    // Handrail stringers
    addBoxBeam(walkParts, 0.20, 0.22, 12.5, sgn * 1.32, 3.35, 0, 0.30, 0, 0);
    // Supporting trestle posts
    for (const [tz, th] of [[-4.8, 4.4], [-0.4, 3.1], [4.0, 1.9]]) {
      addBoxBeam(walkParts, 0.30, th, 0.30, sgn * 1.28, th * 0.5 - 0.6, tz);
    }
    // Descending pit-side ladder rails
    addBoxBeam(walkParts, 0.16, 8.6, 0.16, sgn * 0.58, -1.2, 6.8, -0.26, 0, 0);
  }
  // Ladder rungs
  for (let r = 0; r < 8; r++) {
    const ry = -4.2 + r * 0.95;
    const rz = 7.6 - r * 0.25;
    addBoxBeam(walkParts, 1.22, 0.12, 0.12, 0, ry, rz);
  }
  const walkGeo = mergeGeos(walkParts);

  // 4. Reusable Rough Deformed Dark-Ash Conical Spoil Mound
  const spoilGeo = new THREE.ConeGeometry(12.8, 9.8, 14, 5);
  const spPos = spoilGeo.attributes.position;
  for (let i = 0; i < spPos.count; i++) {
    const vx = spPos.getX(i), vy = spPos.getY(i), vz = spPos.getZ(i);
    const hNorm = (vy + 4.9) / 9.8; // 0 at base, 1 at peak
    const ang = Math.atan2(vz, vx);
    const lobe = 1.0 + 0.24 * Math.sin(ang * 3.0 + 0.8) + 0.16 * noise2(vx * 0.22, vz * 0.22);
    const slump = hNorm > 0.78 ? (1.0 - (hNorm - 0.78) * 0.85) : 1.0;
    const bumpY = noise2(vx * 0.18 + 3.1, vz * 0.18 - 1.7) * 1.15 * (1.0 - Math.abs(hNorm - 0.45));
    spPos.setXYZ(i, vx * lobe, (vy + 4.3) * slump + bumpY, vz * lobe);
  }
  spoilGeo.computeVertexNormals();
  const spoilMat = new THREE.MeshStandardNodeMaterial({ roughness: 0.96, metalness: 0.04 });
  if (earthAlb) {
    const sTex = texture(earthAlb, positionWorld.xz.mul(0.055)).rgb;
    const ashDust = smoothstep(0.65, 0.96, normalWorld.y);
    spoilMat.colorNode = mix(sTex.mul(0.28), sTex.mul(0.52).add(vec3(0.05, 0.055, 0.06)), ashDust).mul(cShad);
  } else {
    spoilMat.colorNode = color(0x1e2022).mul(cShad);
  }

  // 5. Reusable Iconic Dark Brick / Ash Beehive Dome Kiln (matches left-flank furnace dome in balcony still!)
  const kilnParts = [];
  const dome = new THREE.SphereGeometry(8.6, 16, 10, 0, Math.PI * 2, 0, Math.PI * 0.56);
  dome.scale(1.0, 1.06, 1.0);
  dome.translate(0, 0.5, 0);
  kilnParts.push(dome);
  const baseRing = new THREE.CylinderGeometry(8.8, 9.6, 2.4, 16);
  baseRing.translate(0, 0.7, 0);
  kilnParts.push(baseRing);
  const chimney = new THREE.CylinderGeometry(2.1, 2.9, 2.6, 10);
  chimney.translate(0, 9.2, 0);
  kilnParts.push(chimney);
  addBoxBeam(kilnParts, 3.8, 4.4, 3.4, 0, 2.0, 8.1);
  const kilnGeo = mergeGeos(kilnParts);

  const kilnMat = new THREE.MeshStandardNodeMaterial({ roughness: 0.93, metalness: 0.06 });
  const kilnBaseCol = earthAlb
    ? texture(earthAlb, vec2(positionWorld.x.add(positionWorld.z).mul(0.08), positionWorld.y.mul(0.08))).rgb.mul(0.30).add(vec3(0.025, 0.022, 0.02))
    : color(0x1b1918);
  // Subtle fiery furnace mouth glow peeking from the front arch (+Z local)
  const mouthMask = smoothstep(3.6, 0.6, positionLocal.y).mul(smoothstep(7.2, 9.4, positionLocal.z)).mul(smoothstep(1.6, 0.2, abs(positionLocal.x)));
  const mouthGlow = vec3(1.65, 0.42, 0.06).mul(mouthMask).mul(float(0.65).add(ENV_U.nightU.mul(1.25)));
  kilnMat.colorNode = kilnBaseCol.mul(cShad).add(mouthGlow);

  // Build deterministic placements around all 8 outer industrial smelter pits!
  const craneMats = [];
  const wheelMats = [];
  const wheelPhases = [];
  const walkMats = [];
  const spoilMats = [];
  const kilnMats = [];

  let seed = 88421;
  const rand = () => ((seed = (seed * 16807) % 2147483647) / 2147483647);
  const m = new THREE.Matrix4(), q = new THREE.Quaternion(), vPos = new THREE.Vector3(), vSc = new THREE.Vector3();
  const eul = new THREE.Euler();

  forges.forEach(([fx, fz, sz], k) => {
    const pitR = 20.5 * Math.sqrt(sz);

    // 2 Tall Hoist Cranes + 2 Rotating Spoked Winch Wheels per pit (16 cranes + 16 wheels!)
    for (let c = 0; c < 2; c++) {
      const a = k * 1.15 + c * Math.PI + (rand() - 0.5) * 0.65;
      const rad = pitR + 4.0 + rand() * 4.5;
      const cx = fx + Math.cos(a) * rad;
      const cz = fz + Math.sin(a) * rad;
      // Aim crane boom (+Z local) directly INWARD over the fiery chasm!
      const yaw = Math.atan2(fx - cx, fz - cz) + (rand() - 0.5) * 0.22;
      const sc = 0.84 + rand() * 0.34; // ~14.7m to ~21.8m crane height!
      eul.set(0, yaw, 0); q.setFromEuler(eul);
      vPos.set(cx, -0.35, cz); vSc.set(sc, sc, sc);
      craneMats.push(m.clone().compose(vPos, q, vSc));

      // Mount rotating spoked wooden winch wheel right beside the crane tower platform!
      const side = (c % 2 === 0) ? 1 : -1;
      const rightX = Math.cos(yaw), rightZ = -Math.sin(yaw);
      const fwdX = Math.sin(yaw), fwdZ = Math.cos(yaw);
      const wx = cx + rightX * side * (2.65 * sc) - fwdX * (0.4 * sc);
      const wz = cz + rightZ * side * (2.65 * sc) - fwdZ * (0.4 * sc);
      const wy = 4.6 * sc;
      // Rotate wheel +90° around Y so the wheel plane stands flush beside the crane side face!
      eul.set(0, yaw + Math.PI * 0.5, 0); q.setFromEuler(eul);
      vPos.set(wx, wy, wz); vSc.set(sc, sc, sc);
      wheelMats.push(m.clone().compose(vPos, q, vSc));
      wheelPhases.push(rand() * Math.PI * 2, (side * (0.34 + rand() * 0.28)));
    }

    // 3 Timber Scaffolding Walkways & Ladders descending toward each chasm (24 total!)
    for (let w = 0; w < 3; w++) {
      const a = k * 0.8 + (w / 3) * Math.PI * 2 + 0.55 + (rand() - 0.5) * 0.35;
      const rad = pitR + 6.5 + rand() * 3.5;
      const wx = fx + Math.cos(a) * rad;
      const wz = fz + Math.sin(a) * rad;
      const yaw = Math.atan2(fx - wx, fz - wz);
      const sc = 0.88 + rand() * 0.32;
      eul.set(0, yaw, 0); q.setFromEuler(eul);
      vPos.set(wx, 0.0, wz); vSc.set(sc, sc, sc);
      walkMats.push(m.clone().compose(vPos, q, vSc));
    }

    // 3 Rough Dark-Ash Conical Spoil Heaps near each pit (24 total!)
    for (let s = 0; s < 3; s++) {
      const a = k * 1.7 + (s / 3) * Math.PI * 2 + 0.25 + (rand() - 0.5) * 0.45;
      const rad = pitR + 14.0 + rand() * 20.0;
      let sx = fx + Math.cos(a) * rad;
      let sz = fz + Math.sin(a) * rad;
      // Keep inside Ring Wall (r < 548m) and clear of the central stone causeway
      const sr = Math.hypot(sx, sz);
      if (sr > 542) { sx *= 542 / sr; sz *= 542 / sr; }
      if (sz > 35 && Math.abs(sx) < 22) sx += Math.sign(sx || 1) * 26;
      eul.set(0, rand() * Math.PI * 2, 0); q.setFromEuler(eul);
      vPos.set(sx, -0.4, sz);
      vSc.set(0.75 + rand() * 0.72, 0.65 + rand() * 0.75, 0.75 + rand() * 0.72);
      spoilMats.push(m.clone().compose(vPos, q, vSc));
    }

    // 2 Iconic Beehive Dome Kilns alongside each of the 6 flank quarry pits (12 total!)
    if (k < 6) {
      for (let d = 0; d < 2; d++) {
        const a = k * 1.3 + d * 2.4 + 0.6;
        const rad = pitR + 18.0 + d * 12.0 + rand() * 8.0;
        let kx = fx + Math.cos(a) * rad;
        let kz = fz + Math.sin(a) * rad;
        const kr = Math.hypot(kx, kz);
        if (kr > 535) { kx *= 535 / kr; kz *= 535 / kr; }
        const sc = 0.85 + rand() * 0.42;
        const yaw = Math.atan2(-kx, -kz) + (rand() - 0.5) * 0.8;
        eul.set(0, yaw, 0); q.setFromEuler(eul);
        vPos.set(kx, -0.3, kz); vSc.set(sc, sc * (0.9 + rand() * 0.22), sc);
        kilnMats.push(m.clone().compose(vPos, q, vSc));
      }
    }
  });

  // Bolt every spoked wooden winch wheel firmly onto its timber crane platform (no world-space TSL rotation!)
  const wheelMat = new THREE.MeshStandardNodeMaterial({ roughness: 0.90, metalness: 0.08 });
  if (timberAlb) {
    const wtCol = texture(timberAlb, vec2(positionWorld.x.add(positionWorld.z).mul(0.28), positionWorld.y.mul(0.28))).rgb;
    wheelMat.colorNode = wtCol.mul(0.58).mul(cShad);
  } else {
    wheelMat.colorNode = color(0x2d241d).mul(cShad);
  }
  if (timberNrm) {
    wheelMat.normalMap = timberNrm;
    wheelMat.normalScale = new THREE.Vector2(0.85, 0.85);
  }

  // ===================================================================
  // REAL 3D RECESSED EXCAVATED MINE SHAFTS (-20m DEEP!), MOLTEN CAVERN
  // FLOORS, UNDERGROUND TIMBER SHORING, LADDERS & SPANNING TRESTLE BRIDGES!
  // ===================================================================
  // 1. Craggy recessed 3D volcanic cavern walls descending from y=+0.8m rim collar down to y=-20m!
  const shaftSegs = 32, shaftRings = 10;
  const shaftGeo = new THREE.CylinderGeometry(1.0, 0.58, 20.8, shaftSegs, shaftRings, true);
  const sp = shaftGeo.attributes.position;
  for (let i = 0; i < sp.count; i++) {
    const vx = sp.getX(i), vy = sp.getY(i), vz = sp.getZ(i);
    const a = Math.atan2(vz, vx);
    const tDown = (10.4 - vy) / 20.8; // 0 at outer rim lip (+0.8m), 1 at -20m floor
    // Wide flared rocky collar lip at top so it seats cleanly past the jagged ground cutout with ZERO sky seam!
    const lipFlare = tDown < 0.16 ? (1.0 + ((0.16 - tDown) / 0.16) * 0.58) : 1.0;
    // Stepped quarry excavation benches + craggy volcanic wall displacement
    const bench = 0.08 * Math.sin(tDown * Math.PI * 5.0);
    const crag = 0.14 * noise2(Math.cos(a) * 3.2 + tDown * 2.5, Math.sin(a) * 3.2 - tDown * 1.8)
      + 0.07 * noise2(Math.cos(a) * 7.5, tDown * 8.0);
    const radScale = Math.max(0.45, lipFlare + bench + crag);
    // Tuck flared collar cleanly right beneath the jagged y=0 ground edge so ZERO lip pokes above the earth!
    const yOut = -0.14 - tDown * 19.86;
    sp.setXYZ(i, vx * radScale, yOut, vz * radScale);
  }
  shaftGeo.computeVertexNormals();

  // 3D Cavern Wall Material: dark wet basalt rock lit from below by fiery molten underground smelter glow!
  const shaftMat = new THREE.MeshStandardNodeMaterial({ side: THREE.DoubleSide, roughness: 0.96, metalness: 0.04 });
  const depthGlow = smoothstep(float(-2.8), float(-18.5), positionWorld.y);
  const wallFlick = sin(clock.mul(4.2).add(positionWorld.x.mul(0.08))).mul(0.15).add(0.85);
  const wallNoise = mx_noise_float(vec3(positionWorld.x.mul(0.16), positionWorld.y.mul(0.24), positionWorld.z.mul(0.16))).mul(0.5).add(0.5);
  const baseShaftRock = earthAlb
    ? texture(earthAlb, vec2(positionWorld.x.add(positionWorld.z).mul(0.06), positionWorld.y.mul(0.08))).rgb.mul(0.14)
    : color(0x101215);
  const fireUnderWall = vec3(1.85, 0.36, 0.04).mul(depthGlow.pow(1.65)).mul(wallNoise.mul(0.60).add(0.40)).mul(wallFlick).mul(float(1.0).add(ENV_U.nightU.mul(1.2)));
  shaftMat.colorNode = baseShaftRock.add(fireUnderWall);

  // 2. Dark craggy subterranean forge floor with glowing molten slag veins at y = -18.5m!
  const floorGeo = new THREE.CircleGeometry(1.15, 24).rotateX(-Math.PI * 0.5);
  const floorMat = new THREE.MeshBasicNodeMaterial({ fog: true });
  const flCrack = mx_noise_float(positionWorld.xz.mul(0.22).add(vec2(clock.mul(0.06), 0))).mul(0.5).add(0.5).pow(2.55);
  const flPulse = sin(clock.mul(3.6).add(positionWorld.z.mul(0.05))).mul(0.18).add(0.82);
  floorMat.colorNode = mix(vec3(0.045, 0.025, 0.018), vec3(2.35, 0.56, 0.08).mul(flPulse).mul(float(1.0).add(ENV_U.nightU.mul(1.3))), flCrack);

  // 3. Spanning 3D Slatted Wooden Trestle Bridge + Underground Timber Shoring + Descending Mine Ladders!
  const bridgeParts = [];
  // Two heavy timber stringer beams spanning right across the 38m chasm at y = -0.35m!
  for (const sgn of [-1, 1]) {
    addBoxBeam(bridgeParts, 40.0, 0.65, 0.55, 0, -0.35, sgn * 1.45);
    // Side handrail posts + top rail
    addBoxBeam(bridgeParts, 40.0, 0.22, 0.22, 0, 1.05, sgn * 1.72);
    for (let px = -16; px <= 16; px += 4.0) {
      addBoxBeam(bridgeParts, 0.24, 1.55, 0.24, px, 0.35, sgn * 1.72);
    }
    // Deep diagonal timber trestle legs wedging into the -10m cavern walls!
    addBoxBeam(bridgeParts, 0.55, 13.5, 0.55, -13.0, -6.5, sgn * 1.5, 0, 0, -0.32);
    addBoxBeam(bridgeParts, 0.55, 13.5, 0.55,  13.0, -6.5, sgn * 1.5, 0, 0,  0.32);
  }
  // Rough slatted deck planks across the bridge
  for (let px = -18.5; px <= 18.5; px += 1.45) {
    addBoxBeam(bridgeParts, 0.85, 0.20, 3.3, px, 0.05, 0);
  }
  // Two steep wooden mine ladders descending straight down from lip (y=0.5m) into the -17m glowing abyss!
  for (const lSgn of [-1, 1]) {
    const lx = lSgn * 13.5;
    for (const rSgn of [-1, 1]) {
      addBoxBeam(bridgeParts, 0.22, 18.5, 0.22, lx, -8.5, 2.8 + rSgn * 0.55, 0, 0, lSgn * 0.16);
    }
    for (let ly = -16.5; ly <= -0.5; ly += 1.25) {
      addBoxBeam(bridgeParts, 0.16, 0.16, 1.2, lx + (ly + 8.5) * (-lSgn * 0.16), ly, 2.8);
    }
  }
  // Horizontal dark timber shoring collar ledges bolted around the -5m & -11m rock benches!
  for (const shY of [-5.2, -10.8]) {
    const shR = shY > -8 ? 14.5 : 11.5;
    for (let s = 0; s < 6; s++) {
      const a = (s / 6) * Math.PI * 2;
      addBoxBeam(bridgeParts, shR * 1.05, 0.65, 0.75, Math.sin(a) * shR, shY, Math.cos(a) * shR, 0, a, 0);
    }
  }
  const bridgeGeo = mergeGeos(bridgeParts);

  const shaftMats = [], floorMats = [], bridgeMats = [];
  forges.forEach(([fx, fz, sz], k) => {
    const clearR = 23.0 * Math.sqrt(sz);
    const stretchX = 1.0 / (0.85 + ((k * 37) % 10) * 0.032);
    const stretchZ = 1.0 / (1.15 - ((k * 23) % 10) * 0.030);
    const rx = clearR * 0.80 * stretchX;
    const rz = clearR * 0.80 * stretchZ;
    eul.set(0, 0, 0); q.setFromEuler(eul);
    vPos.set(fx, 0, fz); vSc.set(rx, 1.0, rz);
    shaftMats.push(m.clone().compose(vPos, q, vSc));
    vPos.set(fx, -18.5, fz); vSc.set(rx * 0.72, 1.0, rz * 0.72);
    floorMats.push(m.clone().compose(vPos, q, vSc));
    // Rotate each spanning trestle bridge & shoring rig organically over its pit
    const byaw = k * 1.18 + 0.4;
    eul.set(0, byaw, 0); q.setFromEuler(eul);
    vPos.set(fx, 0.0, fz); vSc.set(Math.sqrt(sz) * 0.78, 1.0, Math.sqrt(sz) * 0.78);
    bridgeMats.push(m.clone().compose(vPos, q, vSc));
  });

  const mkInst = (geo, mat, mats) => {
    const im = new THREE.InstancedMesh(geo, mat, mats.length);
    mats.forEach((mt, i) => im.setMatrixAt(i, mt));
    im.frustumCulled = false;
    im.receiveShadow = true;
    return im;
  };

  group.add(
    mkInst(shaftGeo, shaftMat, shaftMats),
    mkInst(floorGeo, floorMat, floorMats),
    mkInst(bridgeGeo, timberMat, bridgeMats),
    mkInst(craneGeo, timberMat, craneMats),
    mkInst(wheelGeo, wheelMat, wheelMats),
    mkInst(walkGeo, timberMat, walkMats),
    mkInst(spoilGeo, spoilMat, spoilMats),
    mkInst(kilnGeo, kilnMat, kilnMats),
  );
  return group;
}

// =====================================================================
// REAR COURTYARD QUARRY DETAIL (z = 355..548m, MATCHES f_19.jpg 1:1!):
// Low pale-ash-dusted slag mounds, dark timber excavation trestle fences,
// lone dark quarry derrick silhouette by the wall, and charred stumps!
// =====================================================================
function isengardRearCourtyardProps(clock, timberAlb, timberNrm, earthAlb) {
  const group = new THREE.Group();
  const cShad = clock ? cloudShadowAt(positionWorld.xz, clock) : float(1.0);

  const timberMat = new THREE.MeshStandardNodeMaterial({ roughness: 0.92, metalness: 0.05 });
  if (timberAlb) {
    timberMat.colorNode = texture(timberAlb, vec2(positionWorld.x.add(positionWorld.z).mul(0.28), positionWorld.y.mul(0.28))).rgb.mul(0.46).mul(cShad);
  } else {
    timberMat.colorNode = color(0x221c18).mul(cShad);
  }
  if (timberNrm) {
    timberMat.normalMap = timberNrm;
    timberMat.normalScale = new THREE.Vector2(0.8, 0.8);
  }

  // Pale dry ash-dusted crushed shale slag mounds matching the scarred quarry band in f_19.jpg!
  const moundGeo = new THREE.ConeGeometry(10.5, 5.4, 12, 4);
  const mp = moundGeo.attributes.position;
  for (let i = 0; i < mp.count; i++) {
    const vx = mp.getX(i), vy = mp.getY(i), vz = mp.getZ(i);
    const hNorm = (vy + 2.7) / 5.4;
    const ang = Math.atan2(vz, vx);
    const lobe = 1.0 + 0.25 * Math.sin(ang * 3.0 + 1.1) + 0.16 * noise2(vx * 0.24, vz * 0.24);
    const flatTop = hNorm > 0.72 ? (1.0 - (hNorm - 0.72) * 0.65) : 1.0;
    mp.setXYZ(i, vx * lobe, (vy + 2.3) * flatTop, vz * lobe);
  }
  moundGeo.computeVertexNormals();
  const moundMat = new THREE.MeshStandardNodeMaterial({ roughness: 0.96, metalness: 0.03 });
  const mDust = smoothstep(float(0.55), float(0.95), normalWorld.y);
  if (earthAlb) {
    const mTex = texture(earthAlb, positionWorld.xz.mul(0.05)).rgb;
    moundMat.colorNode = mix(mTex.mul(0.42), mTex.mul(0.76).add(vec3(0.08, 0.09, 0.095)), mDust).mul(cShad);
  } else {
    moundMat.colorNode = mix(color(0x303438), color(0x555c60), mDust).mul(cShad);
  }

  // At flight distance the light dust averaged out into white islands.
  // Carry the courtyard's soot over the low ridges of the slag heaps.
  const soot = smoothstep(340,710,length(cameraPosition.sub(positionWorld)));
  moundMat.colorNode = moundMat.colorNode.mul(mix(vec3(1),vec3(.21,.173,.13),soot));

  // Dark weathered timber excavation trestle / quarry fence section (14m long, 2.2m tall)
  const fenceParts = [];
  addBoxBeam(fenceParts, 14.0, 0.24, 0.22, 0, 1.95, 0);
  addBoxBeam(fenceParts, 14.0, 0.20, 0.18, 0, 1.15, 0);
  for (const fx of [-6.2, -2.1, 2.1, 6.2]) {
    addBoxBeam(fenceParts, 0.28, 2.5, 0.28, fx, 1.1, 0);
    addBoxBeam(fenceParts, 0.22, 2.4, 0.22, fx, 0.95, 0.55, -0.45, 0, 0);
  }
  const fenceGeo = mergeGeos(fenceParts);

  // Scattered jagged burnt tree stumps across the scarred rear quarry band (f_19.jpg right/left!)
  const stumpGeo = new THREE.CylinderGeometry(0.42, 0.78, 2.4, 7, 3);
  const stP = stumpGeo.attributes.position;
  for (let i = 0; i < stP.count; i++) {
    const vx = stP.getX(i), vy = stP.getY(i), vz = stP.getZ(i);
    const hN = (vy + 1.2) / 2.4;
    const ang = Math.atan2(vz, vx);
    const flare = hN < 0.35 ? (1.0 + (0.35 - hN) * 1.4) : 1.0;
    const jag = hN > 0.75 ? Math.sin(ang * 4.0 + 0.5) * 0.35 : 0.0;
    stP.setXYZ(i, vx * flare, vy + 0.95 + jag, vz * flare);
  }
  stumpGeo.computeVertexNormals();

  // Lone tall dark timber quarry A-frame derrick inside the South-West wall (seen just left of Gríma in f_19.jpg!)
  const derrickParts = [];
  for (const sgn of [-1, 1]) {
    addBoxBeam(derrickParts, 0.55, 22.0, 0.55, sgn * 3.2, 10.5, 0, 0, 0, sgn * 0.14);
    addBoxBeam(derrickParts, 0.45, 19.5, 0.45, sgn * 2.2, 9.2, -5.0, 0.28, 0, sgn * 0.08);
  }
  for (const hy of [5.5, 11.5, 17.5]) {
    addBoxBeam(derrickParts, 7.2 - hy * 0.24, 0.38, 0.38, 0, hy, 0);
  }
  addBoxBeam(derrickParts, 0.42, 12.5, 0.42, 0, 19.5, 3.8, 0.72, 0, 0);
  addBoxBeam(derrickParts, 0.16, 15.0, 0.16, 0, 15.0, 7.4);
  const derrickGeo = mergeGeos(derrickParts);
  const derrickMesh = new THREE.Mesh(derrickGeo, timberMat);
  derrickMesh.position.set(-44, -0.4, 514);
  derrickMesh.rotation.y = 0.22;
  derrickMesh.frustumCulled = false;
  group.add(derrickMesh);

  let seed = 44291;
  const rand = () => ((seed = (seed * 16807) % 2147483647) / 2147483647);
  const m = new THREE.Matrix4(), q = new THREE.Quaternion(), vP = new THREE.Vector3(), vS = new THREE.Vector3();
  const eul = new THREE.Euler();

  const clearForProp = (x, z) => {
    const r = Math.hypot(x, z);
    if (r > 546 || z < 355 || z > 548) return false;
    // Keep central Gate causeway & culvert approach clear
    if (Math.abs(x) < 18) return false;
    if (forges.some(([fx, fz, sz]) => Math.hypot(x - fx, z - fz) < 34 * Math.sqrt(sz))) return false;
    return true;
  };

  // 1. 22 pale-ash-dusted quarry slag mounds across the rear band (z = 365..540m)
  const moundMats = [];
  const heroMounds = [
    [-210, 510, 1.55, 1.35], [-160, 488, 1.35, 1.10], [-115, 472, 1.20, 0.95],
    [-42, 465, 1.15, 0.85], [48, 492, 1.25, 0.95], [135, 485, 1.45, 1.20], [215, 495, 1.50, 1.30],
  ];
  for (const [hx, hz, hsx, hsy] of heroMounds) {
    eul.set(0, rand() * Math.PI * 2, 0); q.setFromEuler(eul);
    vP.set(hx, -0.3, hz); vS.set(hsx, hsy, hsx * (0.85 + rand() * 0.3));
    moundMats.push(m.clone().compose(vP, q, vS));
  }
  for (let i = 0; i < 60 && moundMats.length < 22; i++) {
    const x = (rand() * 2 - 1) * 380;
    const z = 368 + rand() * 172;
    if (!clearForProp(x, z)) continue;
    const sx = 0.75 + rand() * 0.95;
    eul.set(0, rand() * Math.PI * 2, 0); q.setFromEuler(eul);
    vP.set(x, -0.35, z); vS.set(sx, 0.55 + rand() * 0.75, sx * (0.8 + rand() * 0.4));
    moundMats.push(m.clone().compose(vP, q, vS));
  }

  // 2. 28 dark timber excavation trestle fence segments along rear quarry ridges (f_19.jpg right/mid!)
  const fenceMats = [];
  // Sweeping jagged fence line behind Gríma on the right-midground (-X, z ~ 440..515m)
  for (let k = 0; k < 14; k++) {
    const fx = -55 - k * 17.5 + (rand() - 0.5) * 4.0;
    const fz = 472 + Math.sin(k * 0.55) * 26.0 + (rand() - 0.5) * 6.0;
    if (!clearForProp(fx, fz)) continue;
    eul.set(0, (rand() - 0.5) * 0.35, 0); q.setFromEuler(eul);
    vP.set(fx, -0.1, fz); vS.set(1.0 + rand() * 0.3, 0.9 + rand() * 0.35, 1.0);
    fenceMats.push(m.clone().compose(vP, q, vS));
  }
  // Secondary quarry trestle fence segments on left-midground (+X, z ~ 435..510m)
  for (let k = 0; k < 10; k++) {
    const fx = 36 + k * 21.0 + (rand() - 0.5) * 6.0;
    const fz = 468 + Math.cos(k * 0.6) * 24.0;
    if (!clearForProp(fx, fz)) continue;
    eul.set(0, (rand() - 0.5) * 0.4, 0); q.setFromEuler(eul);
    vP.set(fx, -0.1, fz); vS.set(0.95 + rand() * 0.3, 0.85 + rand() * 0.3, 1.0);
    fenceMats.push(m.clone().compose(vP, q, vS));
  }

  // 3. 75 scattered charred dark tree stumps across the pale rear ash band (f_19.jpg!)
  const stumpMats = [];
  for (let i = 0; i < 240 && stumpMats.length < 75; i++) {
    const x = (rand() * 2 - 1) * 390;
    const z = 360 + rand() * 182;
    if (!clearForProp(x, z)) continue;
    const rSc = 0.65 + rand() * 0.85;
    const hSc = 0.45 + rand() * 0.95;
    eul.set((rand() - 0.5) * 0.14, rand() * Math.PI * 2, (rand() - 0.5) * 0.14); q.setFromEuler(eul);
    vP.set(x, -0.15, z); vS.set(rSc, hSc, rSc);
    stumpMats.push(m.clone().compose(vP, q, vS));
  }

  const mkInst = (geo, mat, mats) => {
    const im = new THREE.InstancedMesh(geo, mat, mats.length);
    mats.forEach((mt, i) => im.setMatrixAt(i, mt));
    im.frustumCulled = false;
    im.receiveShadow = true;
    return im;
  };
  if (moundMats.length) group.add(mkInst(moundGeo, moundMat, moundMats));
  if (fenceMats.length) group.add(mkInst(fenceGeo, timberMat, fenceMats));
  if (stumpMats.length) group.add(mkInst(stumpGeo, timberMat, stumpMats));
  return group;
}

// =====================================================================
// THE GREAT DAM OF THE RIVER ISEN + SHIMMERING ALPINE RESERVOIR LAKE
// + FOAMING WHITEWATER SLUICE TRICKLE & WATERFALL SPRAY MIST
// (Nestled in the carved NE canyon gorge at x=+690, y=48, z=-610, yaw=-0.72!)
// =====================================================================
function isengardDam(damStoneAlb, damStoneNrm, timberAlb, smokeTex, clock) {
  const group = new THREE.Group();
  group.position.set(690, 48, -610);
  group.rotation.y = -0.72;

  const cShad = clock ? cloudShadowAt(positionWorld.xz, clock) : float(1.0);

  // 1. Massive Stepped Cyclopean Cut-Stone Dam Wall (140m wide × 68m tall × 28m deep) + 7 Heavy Battered Buttress Piers
  const stoneParts = [];
  // Deep-footed lower masonry base tier (extends down to y = -16 so piers embed cleanly into canyon rock!)
  addBoxBeam(stoneParts, 152, 42, 30, 0, 5, 0);
  // Middle battered masonry step tier
  addBoxBeam(stoneParts, 146, 24, 24, 0, 36, -3);
  // Upper masonry body + split crest parapets framing the central 14m sluice spillway notch (y = 58..68)
  addBoxBeam(stoneParts, 142, 12, 19, 0, 53, -5.5);
  addBoxBeam(stoneParts, 63, 10, 16, -39.5, 63, -6.5);
  addBoxBeam(stoneParts, 63, 10, 16, 39.5, 63, -6.5);
  // Stepped crest coping ledges
  addBoxBeam(stoneParts, 64, 2.2, 17.5, -39.5, 67.5, -6.5);
  addBoxBeam(stoneParts, 64, 2.2, 17.5, 39.5, 67.5, -6.5);
  // 7 Heavy Battered Cyclopean Stone Buttress Piers across the dam face
  for (let i = 0; i < 7; i++) {
    const px = (i - 3) * 18.5; // -55.5 .. +55.5m
    const isCenter = (i === 3);
    // Lower massive pier base jutting forward (+Z)
    addBoxBeam(stoneParts, 7.6, 34, 14, px, 7, 13.5);
    // Mid battered pier step
    addBoxBeam(stoneParts, 6.4, 24, 10, px, 35, 9.5);
    // Upper buttress crown (shortened slightly at center sluice notch)
    if (!isCenter) addBoxBeam(stoneParts, 5.4, 20, 7.5, px, 56, 5.2);
    // Sloped forward buttress spine rib for brutalist Saruman masonry silhouette
    addBoxBeam(stoneParts, 4.4, isCenter ? 46 : 64, 6.2, px, isCenter ? 22 : 30, 13.2, -0.22, 0, 0);
  }
  const damGeo = mergeGeos(stoneParts);

  const damMat = new THREE.MeshStandardNodeMaterial({ roughness: 0.88, metalness: 0.08 });
  if (damStoneAlb) {
    const dTex = texture(damStoneAlb, vec2(positionWorld.x.add(positionWorld.z).mul(0.032), positionWorld.y.mul(0.048))).rgb;
    const dampBase = smoothstep(86.0, 48.0, positionWorld.y);
    const wetDark = mix(float(0.68), float(0.36), dampBase);
    damMat.colorNode = dTex.mul(wetDark).mul(cShad);
  } else {
    damMat.colorNode = color(0x3a3e42).mul(cShad);
  }
  if (damStoneNrm) {
    damStoneNrm.repeat.set(5, 3);
    damMat.normalMap = damStoneNrm;
    damMat.normalScale = new THREE.Vector2(1.0, 1.0);
  }
  const damMesh = new THREE.Mesh(damGeo, damMat);
  damMesh.frustumCulled = false;
  damMesh.receiveShadow = true;
  group.add(damMesh);

  // 2. Heavy Dark Timber Scaffolding Towers & Sluice-Gate Walkways clinging to the dam's front face
  const scafParts = [];
  // 3 stepped horizontal timber catwalk galleries spanning between piers
  for (const [wy, wz] of [[18, 18.8], [36, 13.8], [54, 7.8]]) {
    addBoxBeam(scafParts, 114, 0.55, 3.2, 0, wy, wz);
    addBoxBeam(scafParts, 114, 0.30, 0.30, 0, wy + 1.35, wz + 1.45);
  }
  // 6 vertical timber scaffolding bents clinging to the face
  for (const sx of [-46, -28, -9.5, 9.5, 28, 46]) {
    addBoxBeam(scafParts, 0.55, 58, 0.55, sx - 1.3, 27, 17.5, -0.18, 0, 0);
    addBoxBeam(scafParts, 0.55, 58, 0.55, sx + 1.3, 27, 17.5, -0.18, 0, 0);
    for (const cy of [12, 26, 40, 52]) {
      const cz = 19.8 - cy * 0.19;
      addBoxBeam(scafParts, 3.2, 0.36, 0.36, sx, cy, cz);
      addBoxBeam(scafParts, 0.28, 8.2, 0.28, sx, cy + 4.5, cz - 0.6, 0, 0, 0.48);
    }
  }
  // Central wooden sluice-gate timber frame & overhead hoist gantry spanning the notch
  addBoxBeam(scafParts, 16.5, 0.85, 1.1, 0, 66.5, -1.0);
  addBoxBeam(scafParts, 15.0, 6.2, 0.75, 0, 59.5, -1.0);
  for (const gx of [-7.2, 7.2]) addBoxBeam(scafParts, 0.9, 13.0, 0.9, gx, 61.5, -1.0);
  const scafGeo = mergeGeos(scafParts);

  const scafMat = new THREE.MeshStandardNodeMaterial({ roughness: 0.92, metalness: 0.05 });
  if (timberAlb) {
    scafMat.colorNode = texture(timberAlb, vec2(positionWorld.x.add(positionWorld.z).mul(0.22), positionWorld.y.mul(0.22))).rgb.mul(0.46).mul(cShad);
  } else {
    scafMat.colorNode = color(0x231d17).mul(cShad);
  }
  const scafMesh = new THREE.Mesh(scafGeo, scafMat);
  scafMesh.frustumCulled = false;
  group.add(scafMesh);

  // 3. Dark Glossy Alpine Reservoir Lake held behind the dam wall (world y = 48 + 56 = 104m!)
  const lakeGeo = new THREE.PlaneGeometry(250, 300, 18, 18).rotateX(-Math.PI / 2);
  const lakeMat = new THREE.MeshStandardNodeMaterial({ roughness: 0.12, metalness: 0.25 });
  const lp = positionLocal;
  const waveY = sin(lp.x.mul(0.08).add(clock.mul(1.3))).mul(0.16).add(cos(lp.z.mul(0.07).sub(clock.mul(1.0))).mul(0.14));
  lakeMat.positionNode = vec3(lp.x, lp.y.add(waveY), lp.z);
  const rip1 = mx_noise_float(vec3(positionWorld.x.mul(0.045).add(clock.mul(0.16)), positionWorld.z.mul(0.045).sub(clock.mul(0.12)), clock.mul(0.25))).mul(0.5).add(0.5);
  const rip2 = mx_noise_float(vec3(positionWorld.x.mul(0.11).sub(clock.mul(0.22)), positionWorld.z.mul(0.11).add(clock.mul(0.18)), clock.mul(0.35))).mul(0.5).add(0.5);
  const rip = rip1.mul(0.6).add(rip2.mul(0.4));
  const vDirL = cameraPosition.sub(positionWorld).normalize();
  const fresL = float(1.0).sub(max(float(0.0), vDirL.y)).pow(3.2);
  const deepWater = color(0x0f1b22);
  const skyRefl = mix(ENV_U.horizonU, ENV_U.mieU, rip.mul(0.5)).mul(mix(float(0.85), float(0.38), ENV_U.nightU));
  const glint = ENV_U.sunGlowU.mul(smoothstep(0.66, 0.94, rip).mul(0.28).mul(float(1.0).sub(ENV_U.nightU.mul(0.75))));
  lakeMat.colorNode = mix(deepWater, skyRefl, clamp(fresL.mul(0.82).add(0.18), 0.15, 0.92)).add(glint).mul(cShad);
  const lakeMesh = new THREE.Mesh(lakeGeo, lakeMat);
  lakeMesh.position.set(0, 56.0, -154); // world y = 48 + 56 = 104m!
  lakeMesh.frustumCulled = false;
  group.add(lakeMesh);

  // 4. Foaming Whitewater Sluice Trickle spilling down the lower dam notch
  const fallGeo = new THREE.PlaneGeometry(11.5, 62, 6, 16);
  const fp = fallGeo.attributes.position;
  for (let i = 0; i < fp.count; i++) {
    const lx = fp.getX(i);
    const t = 0.5 - fp.getY(i) / 62; // 0 at top notch, 1 at base pool
    const y = 58.0 * (1.0 - t) - 1.0;
    const z = 4.0 + Math.pow(t, 1.35) * 24.0 + Math.sin(t * Math.PI) * 2.5;
    fp.setXYZ(i, lx * (0.78 + t * 0.55), y, z);
  }
  fallGeo.computeVertexNormals();
  const fallMat = new THREE.MeshStandardNodeMaterial({ transparent: true, depthWrite: false, roughness: 0.35, side: THREE.DoubleSide });
  const fUv = uv();
  const streak1 = mx_noise_float(vec3(fUv.x.mul(7.5), fUv.y.mul(5.0).add(clock.mul(2.4)), clock.mul(0.5))).mul(0.5).add(0.5);
  const streak2 = mx_noise_float(vec3(fUv.x.mul(14.0), fUv.y.mul(9.0).add(clock.mul(3.8)), 3.1)).mul(0.5).add(0.5);
  const edgeFade = smoothstep(0.0, 0.22, fUv.x).mul(smoothstep(1.0, 0.78, fUv.x));
  const vFade = smoothstep(0.0, 0.14, fUv.y).mul(smoothstep(1.0, 0.88, fUv.y));
  const foam = smoothstep(0.28, 0.78, streak1.mul(0.6).add(streak2.mul(0.4)));
  const foamCol = mix(color(0x88a2b2), color(0xdce6ec), foam).mul(mix(float(1.0), float(0.40), ENV_U.nightU));
  fallMat.colorNode = vec4(foamCol, edgeFade.mul(vFade).mul(foam.mul(0.55).add(0.28)));
  const fallMesh = new THREE.Mesh(fallGeo, fallMat);
  fallMesh.frustumCulled = false;
  fallMesh.renderOrder = 2;
  group.add(fallMesh);

  // 5. Subtle Waterfall Spray Mist at the foot of the dam spillway (10 soft sprites)
  if (smokeTex) {
    const nMist = 10;
    const mData = new Float32Array(nMist * 4);
    for (let i = 0; i < nMist; i++) {
      const f = i / nMist;
      mData[i * 4 + 0] = (Math.sin(i * 4.7) * 9.5);
      mData[i * 4 + 1] = 2.0 + (i % 3) * 3.8;
      mData[i * 4 + 2] = 22.0 + (i % 4) * 5.0;
      mData[i * 4 + 3] = f;
    }
    const mAttr = instancedBufferAttribute(new THREE.InstancedBufferAttribute(mData, 4));
    const sprayMat = new THREE.SpriteNodeMaterial({ transparent: true, depthWrite: false, fog: true });
    const age = clock.mul(0.18).add(mAttr.w).fract();
    sprayMat.positionNode = vec3(mAttr.x.add(sin(clock.mul(0.7).add(mAttr.w.mul(20))).mul(3.0)), mAttr.y.add(age.mul(16.0)), mAttr.z.add(age.mul(10.0)));
    const sz = mix(float(12.0), float(28.0), age);
    sprayMat.scaleNode = vec2(sz, sz.mul(0.85));
    sprayMat.rotationNode = mAttr.w.mul(6.28).add(age.mul(0.8));
    const sTex = texture(smokeTex, uv());
    const sFade = smoothstep(0.0, 0.20, age).mul(age.oneMinus().pow(0.85));
    const sprayCol = mix(color(0xb0c2cc), ENV_U.horizonU, float(0.45)).mul(mix(float(1.0), float(0.35), ENV_U.nightU));
    sprayMat.colorNode = vec4(sTex.rgb.mul(sprayCol), sTex.a.mul(sFade).mul(0.34));
    const sprayMesh = new THREE.Mesh(new THREE.PlaneGeometry(1, 1), sprayMat);
    sprayMesh.count = nMist;
    sprayMesh.frustumCulled = false;
    sprayMesh.renderOrder = 2;
    group.add(sprayMesh);
  }

  return group;
}

// =====================================================================
// RIVER ISEN CENTERLINE + DETERMINISTIC TERRAIN HEIGHT HELPER
// Shared 1:1 by isengardMountains(), isengardDam() & isengardForestAndStumps()
// so ZERO trees, stumps, fallen logs, or dam piers ever float!
// =====================================================================
import {
  DEFAULT_RIVER_ISEN_CURVE as RIVER_ISEN_CURVE, damFrame, HEADWATER_M,
  isenFromPlungePool, riverWaterYAtDist, upstreamProfile,
} from './isengardLandscape.mjs';

const RIVER_ISEN_FULL_CURVE = isenFromPlungePool();
const _RIVER_FULL_PTS = RIVER_ISEN_FULL_CURVE.getPoints(200);
const RIVER_ISEN_SAMPLES = [];
let RIVER_ISEN_TOTAL_LEN = 0;
for (let i = 0; i < _RIVER_FULL_PTS.length; i++) {
  if (i > 0) {
    RIVER_ISEN_TOTAL_LEN += Math.hypot(
      _RIVER_FULL_PTS[i].x - _RIVER_FULL_PTS[i - 1].x,
      _RIVER_FULL_PTS[i].z - _RIVER_FULL_PTS[i - 1].z,
    );
  }
  RIVER_ISEN_SAMPLES.push([_RIVER_FULL_PTS[i].x, _RIVER_FULL_PTS[i].z, RIVER_ISEN_TOTAL_LEN]);
}
// Extend terrain-carve valley polyline 140m past horizon vanish point along exit tangent so no abrupt end-wall forms at z=2650m
{
  const endTan = RIVER_ISEN_FULL_CURVE.getTangentAt(1.0);
  const endInv = 1 / Math.max(1e-5, Math.hypot(endTan.x, endTan.z));
  const lastPt = _RIVER_FULL_PTS[_RIVER_FULL_PTS.length - 1];
  RIVER_ISEN_SAMPLES.push([
    lastPt.x + endTan.x * endInv * 140,
    lastPt.z + endTan.z * endInv * 140,
    RIVER_ISEN_TOTAL_LEN + 140,
  ]);
}

function riverIsenQuery(x, z) {
  let minD2 = 1e12;
  let bestS = 0;
  for (let i = 0; i < RIVER_ISEN_SAMPLES.length - 1; i++) {
    const [ax, az, as] = RIVER_ISEN_SAMPLES[i];
    const [bx, bz, bs] = RIVER_ISEN_SAMPLES[i + 1];
    const vx = bx - ax, vz = bz - az;
    const len2 = vx * vx + vz * vz;
    const t = len2 > 1e-6 ? clamp01(((x - ax) * vx + (z - az) * vz) / len2) : 0;
    const dx = x - (ax + vx * t), dz = z - (az + vz * t);
    const d2 = dx * dx + dz * dz;
    if (d2 < minD2) {
      minD2 = d2;
      bestS = as + (bs - as) * t;
    }
  }
  return { dist: Math.sqrt(minD2), s: bestS };
}

function riverIsenDist(x, z) {
  return riverIsenQuery(x, z).dist;
}

function mountainHeightAt(x, z) {
  const r = Math.hypot(x, z);
  // Drop mountain base mesh cleanly down to -28m inside the Ring Wall so all 8 excavated -20m 3D mine shafts open wide with ZERO flat lid blocking them!
  if (r <= 560) return -28.0;
  if (r <= 590) return lerp(-28, -1.5, smooth(Math.min(1,(r-560)/15)));
  const d = r - 590;
  const k = Math.min(1, d / 2100);
  const peak = ridged(x * 0.00058, z * 0.00058, 5);
  const crag = ridged(x * 0.00145, z * 0.00145, 5);
  // Iconic Glenorchy / Isengard valley topography (exact match to movie stills!):
  // 1. Steep craggy rocky shoulder hugging LEFT side (-X) near Ring Wall!
  const leftCliff = Math.exp(-(((x + 920) / 520) ** 2) - (((z + 60) / 720) ** 2)) * (210 + 220 * crag) * Math.min(1, d / 140);
  // 2. Iconic rounded dark-green foothill directly behind Orthanc (-Z, z ~ -1150m)!
  const backFoothill = Math.exp(-(((x + 40) / 480) ** 2) - (((z + 1150) / 420) ** 2)) * (155 + 55 * crag);
  // 3. Towering jagged snow-capped Southern Alps peaks behind Orthanc (Shot 6 & Shot 15 Aerial!)
  const rightAlps = Math.exp(-(((x - 1950) / 1150) ** 2) - (((z + 1500) / 1350) ** 2)) * (340 + 680 * peak + 190 * crag);
  const leftAlps = Math.exp(-(((x + 1750) / 1050) ** 2) - (((z + 1750) / 1150) ** 2)) * (320 + 620 * peak + 180 * crag);
  const centerPeak = Math.exp(-(((x + 180) / 620) ** 2) - (((z + 2550) / 700) ** 2)) * (340 + 560 * peak + 160 * crag);

  // 4. SHOT 1c (f_19.jpg) BALCONY HORIZON LOOKING +Z (+X = screen-LEFT, -X = screen-RIGHT!):
  //    Located cleanly past z > 1050m so Shot 15 aerial camera (z = 920m looking -Z) & Fangorn preset stay 100% unobstructed!
  //    4a. Screen-LEFT (+X, +Z): low sweeping warm-olive / russet-brown alpine foothill ridge sloping down toward center-left
  //        (leaves a low open valley pass right behind Saruman's head!).
  const foothillZ = z + ramp(x, 650, 1900) * (215 * Math.sin(x * .0021) + 190 * (crag - .5));
  const leftRussetGate = ramp(x, 420, 1280) * ramp(foothillZ, 920, 1380) * (1 - ramp(foothillZ, 2350, 3200));
  const leftRussetRidge = leftRussetGate * (165 + 135 * Math.pow(clamp01((x - 520) / 1400), 1.15) + 75 * crag + 45 * peak);

  //    4b. Screen-RIGHT & CENTER-RIGHT (-X, +Z): MASSIVE dramatic misty blue-grey snow-dusted Methedras mountain slope
  //        sweeping diagonally UP from center-left (x ~ +220, z ~ 2800) all the way to the upper-right corner (x ~ -2200, z ~ 1600..3000)!
  const diagCoord = (-x * 0.72 + (z - 2200) * 0.44);
  const methedrasSlope = Math.pow(clamp01((diagCoord + 220) / 1950), 1.28);
  const methedrasZGate = ramp(z, 1220, 1950) * (1.0 - ramp(z, 3800, 4700));
  const methedrasXGate = 1.0 - ramp(x, 120, 720);
  const methedrasWall = methedrasSlope * methedrasZGate * methedrasXGate * (540 + 380 * peak + 180 * crag);
  // Sweeping upper-right massif shoulder rising cleanly off the right edge of Shot 1c (behind Gríma!)
  const methedrasRightShoulder = Math.exp(-(((x + 1650) / 1050) ** 2) - (((z - 1950) / 980) ** 2))
    * ramp(z, 1080, 1520)
    * (480 + 340 * peak + 150 * crag);

  // Blend into the southern pass continuously. Abrupt world-axis gates
  // left straight cliffs across the foothills in the moving balcony view.
  const southPass = ramp(z, 420, 850) * (1 - ramp(Math.abs(x), 920, 1550));
  const eastPlain = ramp(foothillZ, 500, 950) * ramp(x, 200, 720);
  const southOpen = 1 - Math.max(eastPlain * 0.78, southPass * (0.90 - 0.08 * ramp(z, 1100, 1500)));
  const baseRange = (k ** 1.25) * (95 + 580 * peak + 140 * crag) * southOpen;
  const balconyMountains = Math.max(leftRussetRidge, methedrasWall, methedrasRightShoulder);
  const erosion = ridged(x * 0.0036, z * 0.0036, 3);
  let y = -1.2 + Math.max(baseRange, leftCliff + backFoothill + rightAlps + leftAlps + centerPeak, balconyMountains)
    + erosion * 32 * Math.min(1, d / 240);

  // Leave a saddle beside the tower. The nearer west spur crosses in
  // front of the pale high range and falls away before the dam gorge.
  if (z < -590) {
    const bearing = Math.abs(x / z);
    const pass = ramp(-z, 590, 990) * (1 - ramp(bearing, 0.60, 0.92));
    const saddle = Math.exp(-(((x - z * 0.28) / 280) ** 2));
    const spine = z + 1040 + x * 0.28 + 104 * crag;
    const spur = Math.exp(-((spine / 260) ** 2)) * ramp(-x, 160, 670)
      * (169 + 80 * peak + 54 * erosion);
    const range = y * (0.54 - 0.13 * saddle + 0.21 * ramp(bearing, 0.32, 0.63));
    y = lerp(y, Math.max(range, spur), pass);
  }

  // Feather the first terrain row beyond the wall into the plain. The
  // mountain lobes can already be 70 m tall at the inner edge of the mesh.
  y = lerp(-1.5, y, ramp(d, 0, 230));

  // Preserve the dam abutments and plunge pool. Upstream runs along local -Z.
  const { along, across } = damFrame(x, z);
  if (along > -620 && along < 480 && Math.abs(across) < 580) {
    const basinW = along < 0 ? lerp(125, 340, ramp(along, -10, -480)) : lerp(58, 86, ramp(along, 0, 260));
    const gorgeFloor = along < -12
      ? lerp(72, 48, ramp(along, -90, -12))
      : lerp(48.0, 18.0, ramp(along, 18, 280));
    const lat = Math.exp(-((across / basinW) ** 2) * 1.55);
    y = lerp(y, Math.min(y, gorgeFloor), lat * ramp(along, -620, -420) * (1 - ramp(along, 340, 470)));
  }

  const upstream = -along;
  if (upstream > 140 && upstream < HEADWATER_M + 240 && Math.abs(across) < 1300) {
    const { center, halfWidth, waterY } = upstreamProfile(upstream);
    const bank = Math.abs(across - center) - halfWidth;
    // A broad submerged bed spans the outer grid cells. Raise both banks even
    // where the valley crosses a low saddle, then blend back into the ridges.
    const depth = lerp(32, 16, ramp(upstream, 900, 1950));
    // Continue the glacial valley walls up to the saddle on both sides.
    const shoulder = ramp(upstream, 1450, 3200) * ramp(bank, 36, 220);
    const rim = waterY + depth - 3 + erosion * 8 + shoulder * (68 + 95 * crag);
    const bed = waterY - depth + 36 * ramp(upstream, HEADWATER_M - 280, HEADWATER_M - 60);
    const channel = lerp(bed, rim, ramp(bank, -64, 64));
    const cut = ramp(upstream, 140, 420) * (1 - ramp(upstream, HEADWATER_M, HEADWATER_M + 240))
      * (1 - ramp(bank, 65, 310));
    y = lerp(y, channel, cut);
  }

  // Carve a continuous two-tier U-shaped River Isen valley & incised riverbed channel
  // all the way from the NE Great Dam plunge pool gorge down the East Ring Wall flank & Fangorn (z = -600..+2650m)!
  if (x > -20 && x < 960 && z > -640 && z < 2920) {
    const q = riverIsenQuery(x, z);
    const damGate = ramp(along, -6, 12);
    if (q.dist < 235 && damGate > 0.001) {
      const wY = riverWaterYAtDist(q.s);
      // Deep riverbed floor: 4.8m below waterY across the open valley (+4.6m deeper in the steep gorge cascade)
      const gorgeExtra = lerp(4.6, 0.0, ramp(q.s, 220, 380));
      const bedY = wY - (4.8 + gorgeExtra);

      // Tier 1: Broad U-shaped river valley carving towering mountain spurs cleanly into realistic riverbank terraces
      const valleyW = (1.0 - ramp(q.dist, 50, 215)) * damGate;
      const terraceLift = lerp(22.0, 8.2, ramp(q.s, 180, 360));
      const terraceTarget = wY + terraceLift + ridged(x * 0.012, z * 0.012, 2) * 3.5;
      y = lerp(y, Math.min(y, terraceTarget), valleyW);

      // Tier 2: Crisp incised U-shaped riverbed channel (±24m deep bed -> sloped earthen/rocky banks across 24..58m)
      const farWiden = lerp(0.0, 8.0, ramp(z, 1300, 2600));
      const bedHalfW = 24.0 + farWiden;
      const bankOuterW = 58.0 + farWiden;
      if (q.dist < bankOuterW) {
        const bankT = ramp(q.dist, bedHalfW, bankOuterW);
        const chanW = (1.0 - bankT) * damGate;
        const minBankAbove = lerp(18.0, 5.2, ramp(q.s, 180, 360));
        const bankY = Math.max(y, wY + minBankAbove);
        y = lerp(bankY, bedY, chanW);
      }
    }
  }
  return y;
}

const groundYAt = (x, z) => Math.max(0.0, mountainHeightAt(x, z));

// =====================================================================
// DEVASTATED CLEAR-CUT BURNT STUMP WASTELAND (r = 595..940m)
// + DISTANT PROCTHREETREE-STYLE MULTI-BRANCHED FANGORN FOREST (r = 960..2150m)
// + FANGORN MIST SHEETS + WINDING SILVER RIVER ISEN!
// =====================================================================
function buildFangornTreeGeos() {
  const woodParts = [];
  const leafParts = [];
  let s = 51923;
  const rand = () => ((s = (s * 16807) % 2147483647) / 2147483647);

  // Tapered gnarled main trunk (3 crooked segments + 3 flared root buttresses)
  const p0 = new THREE.Vector3(0, -1.4, 0);
  const p1 = new THREE.Vector3(0.25, 3.6, -0.18);
  const p2 = new THREE.Vector3(-0.18, 8.0, 0.22);
  const p3 = new THREE.Vector3(0.15, 11.8, -0.10);
  addTaperedLimb(woodParts, p0, p1, 0.88, 0.56, 6);
  addTaperedLimb(woodParts, p1, p2, 0.56, 0.36, 6);
  addTaperedLimb(woodParts, p2, p3, 0.36, 0.18, 5);
  for (let r = 0; r < 3; r++) {
    const ra = (r / 3) * Math.PI * 2 + 0.4;
    addTaperedLimb(woodParts, new THREE.Vector3(Math.cos(ra) * 1.35, -1.2, Math.sin(ra) * 1.35), new THREE.Vector3(Math.cos(ra) * 0.2, 2.2, Math.sin(ra) * 0.2), 0.38, 0.22, 5);
  }

  // Helper to build a ruffled organic billowing foliage bough cluster (NOT a cone!)
  const addFoliageLobe = (cx, cy, cz, rx, ry, rz, phase) => {
    const g = new THREE.IcosahedronGeometry(1.0, 1);
    const gp = g.attributes.position;
    for (let i = 0; i < gp.count; i++) {
      const vx = gp.getX(i), vy = gp.getY(i), vz = gp.getZ(i);
      const ruff = 0.80 + 0.34 * noise2(vx * 2.1 + phase, vz * 2.1 - phase + vy * 1.3);
      const droop = vy < 0 ? 0.78 : 1.05;
      gp.setXYZ(i, vx * rx * ruff, vy * ry * ruff * droop, vz * rz * ruff);
    }
    g.computeVertexNormals();
    g.translate(cx, cy, cz);
    leafParts.push(g);
  };

  // 5 recursive forked primary boughs + 2 secondary forked limbs each + 8 billowing foliage canopy clusters!
  const boughSpecs = [
    { h: 5.6, az: 0.25, elev: 0.48, len: 5.2, r: 0.28 },
    { h: 6.8, az: 1.52, elev: 0.54, len: 5.0, r: 0.26 },
    { h: 7.7, az: 2.78, elev: 0.58, len: 4.8, r: 0.25 },
    { h: 8.8, az: 4.08, elev: 0.64, len: 4.4, r: 0.23 },
    { h: 9.8, az: 5.32, elev: 0.72, len: 4.1, r: 0.21 },
  ];
  boughSpecs.forEach((b, idx) => {
    const start = new THREE.Vector3(
      lerp(p1.x, p3.x, (b.h - 3.6) / 8.2),
      b.h,
      lerp(p1.z, p3.z, (b.h - 3.6) / 8.2),
    );
    const mid = start.clone().add(new THREE.Vector3(
      Math.cos(b.az) * Math.cos(b.elev) * b.len * 0.58,
      Math.sin(b.elev) * b.len * 0.58,
      Math.sin(b.az) * Math.cos(b.elev) * b.len * 0.58,
    ));
    const tip = start.clone().add(new THREE.Vector3(
      Math.cos(b.az) * Math.cos(b.elev - 0.12) * b.len,
      Math.sin(b.elev - 0.05) * b.len,
      Math.sin(b.az) * Math.cos(b.elev - 0.12) * b.len,
    ));
    addTaperedLimb(woodParts, start, mid, b.r, b.r * 0.62, 5);
    addTaperedLimb(woodParts, mid, tip, b.r * 0.62, b.r * 0.28, 4);

    // 2 recursive secondary forked twigs off each primary bough
    for (const forkSgn of [-1, 1]) {
      const fAz = b.az + forkSgn * (0.48 + rand() * 0.25);
      const fElev = b.elev + 0.16 + rand() * 0.18;
      const fLen = b.len * (0.46 + rand() * 0.16);
      const fTip = mid.clone().add(new THREE.Vector3(
        Math.cos(fAz) * Math.cos(fElev) * fLen,
        Math.sin(fElev) * fLen,
        Math.sin(fAz) * Math.cos(fElev) * fLen,
      ));
      addTaperedLimb(woodParts, mid, fTip, b.r * 0.45, 0.07, 4);
    }

    // Layered billowing bough foliage cluster around each primary bough tip (5 outer clusters)
    const lr = 3.1 + (idx % 2) * 0.75;
    addFoliageLobe(tip.x, tip.y + 0.7, tip.z, lr * 1.15, lr * 0.72, lr * 1.10, idx * 4.3);
  });

  // 3 upper interlocking crown bough clusters (8 billowing canopy lobes total per Fangorn tree!)
  addFoliageLobe(0.15, 13.8, -0.1, 4.4, 2.8, 4.2, 27.1);
  addFoliageLobe(-1.6, 12.1, 1.3, 3.6, 2.4, 3.5, 33.7);
  addFoliageLobe(1.7, 12.4, -1.2, 3.5, 2.3, 3.6, 41.2);

  return { woodGeo: mergeGeos(woodParts), leafGeo: mergeGeos(leafParts) };
}

function isengardForestAndStumps(timberAlb, smokeTex, clock) {
  const group = new THREE.Group();
  const cShad = clock ? cloudShadowAt(positionWorld.xz, clock) : float(1.0);

  let s = 31337;
  const rand = () => ((s = (s * 16807) % 2147483647) / 2147483647);
  const m = new THREE.Matrix4(), q = new THREE.Quaternion(), vPos = new THREE.Vector3(), vSc = new THREE.Vector3();
  const eul = new THREE.Euler();

  // Shared charred dark-grey bark material for stumps & fallen logs
  const charredMat = new THREE.MeshStandardNodeMaterial({ roughness: 0.95, metalness: 0.02 });
  if (timberAlb) {
    const bTex = texture(timberAlb, vec2(positionWorld.x.add(positionWorld.z).mul(0.32), positionWorld.y.mul(0.32))).rgb;
    const charTop = smoothstep(0.6, 2.8, positionLocal.y);
    charredMat.colorNode = mix(bTex.mul(0.36), color(0x111214), charTop.mul(0.65)).mul(cShad);
  } else {
    charredMat.colorNode = color(0x191817).mul(cShad);
  }

  // -----------------------------------------------------------------
  // 1. CLEAR-CUT DEVASTATED BURNT TREE STUMPS (650 instances, r = 595..940m)
  // -----------------------------------------------------------------
  const stumpGeo = new THREE.CylinderGeometry(0.46, 0.82, 3.4, 9, 5);
  const stPos = stumpGeo.attributes.position;
  for (let i = 0; i < stPos.count; i++) {
    const vx = stPos.getX(i), vy = stPos.getY(i), vz = stPos.getZ(i);
    const ang = Math.atan2(vz, vx);
    const hNorm = (vy + 1.7) / 3.4; // 0 bottom .. 1 top
    // Flared buttress roots at base + jagged ragged snapped splinters at top!
    const rootFlare = hNorm < 0.35 ? (1.0 + (0.35 - hNorm) * 1.45 * (0.5 + 0.5 * Math.sin(ang * 5.0))) : 1.0;
    const splinter = hNorm > 0.72 ? (Math.sin(ang * 4.0 + 0.7) * 0.55 + Math.cos(ang * 7.0) * 0.38) * ((hNorm - 0.72) / 0.28) : 0.0;
    stPos.setXYZ(i, vx * rootFlare, vy + 1.15 + splinter, vz * rootFlare);
  }
  stumpGeo.computeVertexNormals();

  const STUMP_N = 650;
  const stumpInst = new THREE.InstancedMesh(stumpGeo, charredMat, STUMP_N);
  let stPlaced = 0;
  for (let i = 0; i < STUMP_N * 4 && stPlaced < STUMP_N; i++) {
    const a = rand() * Math.PI * 2;
    const rad = 595 + Math.pow(rand(), 0.92) * 345; // r = 595..940m
    const x = Math.sin(a) * rad, z = Math.cos(a) * rad;
    // Keep southern causeway road & River Isen channel clear
    if (z > 570 && Math.abs(x) < 19) continue;
    if (riverIsenDist(x, z) < 30) continue;
    const ty = groundYAt(x, z);
    if (ty > 92) continue;
    const slope = Math.hypot(groundYAt(x + 8, z) - groundYAt(x - 8, z), groundYAt(x, z + 8) - groundYAt(x, z - 8)) / 16;
    if (slope > 0.58) continue;
    const hSc = 0.55 + rand() * 1.05; // 1.5m .. 4.5m tall jagged stumps!
    const rSc = 0.72 + rand() * 0.78;
    eul.set((rand() - 0.5) * 0.16, rand() * Math.PI * 2, (rand() - 0.5) * 0.16);
    q.setFromEuler(eul);
    vPos.set(x, ty - 0.22, z);
    vSc.set(rSc, hSc, rSc);
    stumpInst.setMatrixAt(stPlaced++, m.compose(vPos, q, vSc));
  }
  stumpInst.count = stPlaced;
  stumpInst.frustumCulled = false;

  // -----------------------------------------------------------------
  // 2. FALLEN FELLED / BURNT TREE TRUNKS (320 instances, r = 595..940m)
  // -----------------------------------------------------------------
  const logParts = [];
  addTaperedLimb(logParts, new THREE.Vector3(-6.2, 0.35, 0), new THREE.Vector3(0.4, 0.42, 0.28), 0.58, 0.38, 6);
  addTaperedLimb(logParts, new THREE.Vector3(0.4, 0.42, 0.28), new THREE.Vector3(6.4, 0.26, -0.18), 0.38, 0.20, 6);
  // Broken snapped branch snags jutting off the fallen trunk
  addTaperedLimb(logParts, new THREE.Vector3(1.4, 0.40, 0.22), new THREE.Vector3(3.1, 1.35, 1.15), 0.20, 0.08, 4);
  addTaperedLimb(logParts, new THREE.Vector3(-1.8, 0.40, 0.10), new THREE.Vector3(-0.3, 1.15, -1.05), 0.22, 0.09, 4);
  const logGeo = mergeGeos(logParts);

  const LOG_N = 320;
  const logInst = new THREE.InstancedMesh(logGeo, charredMat, LOG_N);
  let lgPlaced = 0;
  for (let i = 0; i < LOG_N * 4 && lgPlaced < LOG_N; i++) {
    const a = rand() * Math.PI * 2;
    const rad = 602 + rand() * 336;
    const x = Math.sin(a) * rad, z = Math.cos(a) * rad;
    if (z > 570 && Math.abs(x) < 22) continue;
    if (riverIsenDist(x, z) < 32) continue;
    const ty = groundYAt(x, z);
    if (ty > 82) continue;
    const yaw = rand() * Math.PI * 2;
    const dx = Math.cos(yaw) * 5.0, dz = Math.sin(yaw) * 5.0;
    const tyF = groundYAt(x + dx, z + dz), tyB = groundYAt(x - dx, z - dz);
    const pitch = Math.atan2(tyF - tyB, 10.0);
    if (Math.abs(pitch) > 0.45) continue;
    const sc = 0.72 + rand() * 0.72;
    eul.set(0, yaw, pitch, 'YXZ');
    q.setFromEuler(eul);
    vPos.set(x, Math.min(ty, (tyF + tyB) * 0.5) - 0.12, z);
    vSc.set(sc, sc * (0.85 + rand() * 0.35), sc * (0.85 + rand() * 0.35));
    logInst.setMatrixAt(lgPlaced++, m.compose(vPos, q, vSc));
  }
  logInst.count = lgPlaced;
  logInst.frustumCulled = false;

  // -----------------------------------------------------------------
  // 3. DISTANT PROCTHREETREE-STYLE MULTI-BRANCHED FANGORN FOREST (1,500 trees, r = 960..2150m)
  // -----------------------------------------------------------------
  const { woodGeo, leafGeo } = buildFangornTreeGeos();

  const barkMat = new THREE.MeshStandardNodeMaterial({ roughness: 0.94, metalness: 0.0 });
  if (timberAlb) {
    barkMat.colorNode = texture(timberAlb, vec2(positionWorld.x.add(positionWorld.z).mul(0.24), positionWorld.y.mul(0.24))).rgb.mul(0.42).mul(cShad);
  } else {
    barkMat.colorNode = color(0x221d17).mul(cShad);
  }

  const leafMat = new THREE.MeshStandardNodeMaterial({ roughness: 0.92, metalness: 0.0 });
  const canopyVar = mx_noise_float(positionWorld.xz.mul(0.018)).mul(0.5).add(0.5);
  const topCrown = smoothstep(5.5, 16.5, positionLocal.y).mul(smoothstep(0.15, 0.85, normalWorld.y));
  const deepFangorn = mix(color(0x0c1911), color(0x1f321e), canopyVar);
  leafMat.colorNode = mix(deepFangorn, color(0x314635), topCrown.mul(0.55)).mul(cShad);

  const TREE_N = 1500;
  const trunkInst = new THREE.InstancedMesh(woodGeo, barkMat, TREE_N);
  const leafInst = new THREE.InstancedMesh(leafGeo, leafMat, TREE_N);
  let trPlaced = 0;
  for (let i = 0; i < TREE_N * 5 && trPlaced < TREE_N; i++) {
    // Richly frame the southern approach valley, eastern/western foothills & distant valley rim!
    const a = rand() * Math.PI * 2;
    const rad = 960 + Math.pow(rand(), 0.88) * 1190; // r = 960..2150m
    const x = Math.sin(a) * rad, z = Math.cos(a) * rad;
    // Keep southern stone causeway & River Isen clear!
    if (z > 575 && Math.abs(x) < 24) continue;
    if (riverIsenDist(x, z) < 34) continue;
    const ty = groundYAt(x, z);
    // Strictly keep Fangorn forest on valley floor & lower green foothills (y < 140m) so zero trees float or cling to cliffs!
    if (ty >= 140) continue;
    const slope = Math.hypot(groundYAt(x + 12, z) - groundYAt(x - 12, z), groundYAt(x, z + 12) - groundYAt(x, z - 12)) / 24;
    if (slope > 0.62) continue;

    const sc = 0.90 + rand() * 0.95; // ~15m .. 31m tall ancient Fangorn giants!
    eul.set((rand() - 0.5) * 0.10, rand() * Math.PI * 2, (rand() - 0.5) * 0.10);
    q.setFromEuler(eul);
    vPos.set(x, ty - 0.45, z);
    vSc.set(sc * (0.88 + rand() * 0.30), sc * (0.85 + rand() * 0.38), sc * (0.88 + rand() * 0.30));
    m.compose(vPos, q, vSc);
    trunkInst.setMatrixAt(trPlaced, m);
    leafInst.setMatrixAt(trPlaced, m);
    trPlaced++;
  }
  trunkInst.count = trPlaced;
  leafInst.count = trPlaced;
  trunkInst.frustumCulled = leafInst.frustumCulled = false;

  group.add(stumpInst, logInst, trunkInst, leafInst);

  // -----------------------------------------------------------------
  // 4. 18 SOFT LOW-LYING PALE TEAL-WHITE FANGORN FOREST MIST SHEETS
  // -----------------------------------------------------------------
  if (smokeTex) {
    const MIST_N = 18;
    const mData = new Float32Array(MIST_N * 4);
    let mPlaced = 0;
    for (let i = 0; i < MIST_N * 14 && mPlaced < MIST_N; i++) {
      const a = rand() * Math.PI * 2;
      const rad = 1040 + rand() * 920;
      const mx = Math.sin(a) * rad, mz = Math.cos(a) * rad;
      const ty = groundYAt(mx, mz);
      if (ty > 132) continue;
      mData[mPlaced * 4 + 0] = mx;
      mData[mPlaced * 4 + 1] = ty + 20 + rand() * 18;
      mData[mPlaced * 4 + 2] = mz;
      mData[mPlaced * 4 + 3] = rand();
      mPlaced++;
    }
    const mAt = instancedBufferAttribute(new THREE.InstancedBufferAttribute(mData, 4));
    const mistMat = new THREE.SpriteNodeMaterial({ transparent: true, depthWrite: false, fog: false });
    const driftX = sin(clock.mul(0.045).add(mAt.w.mul(25))).mul(48);
    mistMat.positionNode = vec3(mAt.x.add(driftX), mAt.y, mAt.z);
    const sz = mAt.w.mul(160).add(230);
    mistMat.scaleNode = vec2(sz.mul(1.85), sz.mul(0.42));
    mistMat.rotationNode = mAt.w.mul(0.4).sub(0.2);
    const sTex = texture(smokeTex, uv());
    const mRadSoft = smoothstep(0.47, 0.06, length(uv().sub(0.5))).pow(1.5);
    const away = smoothstep(40, 180, length(vec3(mAt.x, mAt.y, mAt.z).sub(cameraPosition)));
    const mistCol = mix(color(0x9fb8c0), ENV_U.mieU, float(0.42)).mul(mix(float(1.0), float(0.36), ENV_U.nightU));
    mistMat.colorNode = vec4(sTex.rgb.mul(mistCol), sTex.a.mul(mRadSoft).mul(0.26).mul(away));
    const mistMesh = new THREE.Mesh(new THREE.PlaneGeometry(1, 1), mistMat);
    mistMesh.count = mPlaced;
    mistMesh.frustumCulled = false;
    mistMesh.renderOrder = 2;
    group.add(mistMesh);
  }

  // -----------------------------------------------------------------
  // 5. WINDING SILVER RIVER ISEN (sleek curved ribbon at y = 0.15m!)
  // -----------------------------------------------------------------
  const R_SEGS = 96;
  const rPos = new Float32Array((R_SEGS + 1) * 2 * 3);
  const rNrm = new Float32Array((R_SEGS + 1) * 2 * 3);
  const rUvs = new Float32Array((R_SEGS + 1) * 2 * 2);
  const rIdx = new Uint16Array(R_SEGS * 6);
  const pt = new THREE.Vector3(), tan = new THREE.Vector3();
  for (let i = 0; i <= R_SEGS; i++) {
    const u = i / R_SEGS;
    RIVER_ISEN_CURVE.getPointAt(u, pt);
    RIVER_ISEN_CURVE.getTangentAt(u, tan);
    const nx = -tan.z, nz = tan.x;
    const inv = 1 / Math.max(1e-5, Math.hypot(nx, nz));
    const rx = nx * inv, rz = nz * inv;
    const halfW = lerp(11.5, 22.0, smooth(u)) + Math.sin(u * 19.0) * 2.5;
    // Sleek valley river at y = 0.15m (rising smoothly at the very head u < 0.04 to meet the dam spillway!)
    const headDrop = u < 0.04 ? Math.max(0.15, mountainHeightAt(pt.x, pt.z) + 0.35) : 0.15;
    const y = u < 0.04 ? lerp(headDrop, 0.15, smooth(u / 0.04)) : 0.15;
    for (let side = 0; side < 2; side++) {
      const sgn = side === 0 ? -1 : 1;
      const vi = i * 2 + side;
      rPos[vi * 3 + 0] = pt.x + rx * sgn * halfW;
      rPos[vi * 3 + 1] = y;
      rPos[vi * 3 + 2] = pt.z + rz * sgn * halfW;
      rNrm[vi * 3 + 0] = 0; rNrm[vi * 3 + 1] = 1; rNrm[vi * 3 + 2] = 0;
      rUvs[vi * 2 + 0] = side;
      rUvs[vi * 2 + 1] = u * 45.0;
    }
    if (i < R_SEGS) {
      const a = i * 2, b = a + 1, c = a + 2, d = a + 3;
      const k = i * 6;
      rIdx[k] = a; rIdx[k + 1] = b; rIdx[k + 2] = c;
      rIdx[k + 3] = b; rIdx[k + 4] = d; rIdx[k + 5] = c;
    }
  }
  const riverGeo = new THREE.BufferGeometry();
  riverGeo.setAttribute('position', new THREE.BufferAttribute(rPos, 3));
  riverGeo.setAttribute('normal', new THREE.BufferAttribute(rNrm, 3));
  riverGeo.setAttribute('uv', new THREE.BufferAttribute(rUvs, 2));
  riverGeo.setIndex(new THREE.BufferAttribute(rIdx, 1));

  const riverMat = new THREE.MeshStandardNodeMaterial({ roughness: 0.10, metalness: 0.28, transparent: true, depthWrite: false });
  const rUv = uv();
  const rFlow1 = mx_noise_float(vec3(rUv.x.mul(3.5), rUv.y.mul(1.8).sub(clock.mul(0.85)), clock.mul(0.2))).mul(0.5).add(0.5);
  const rFlow2 = mx_noise_float(vec3(rUv.x.mul(7.0), rUv.y.mul(3.6).sub(clock.mul(1.35)), 2.4)).mul(0.5).add(0.5);
  const rRip = rFlow1.mul(0.6).add(rFlow2.mul(0.4));
  const vDirR = cameraPosition.sub(positionWorld).normalize();
  const fresR = float(1.0).sub(max(float(0.0), vDirR.y)).pow(2.6);
  const riverBase = color(0x18252d);
  const silverSky = mix(ENV_U.horizonU, ENV_U.mieU, rRip.mul(0.55)).mul(mix(float(0.95), float(0.42), ENV_U.nightU));
  const bankSoft = smoothstep(0.0, 0.16, rUv.x).mul(smoothstep(1.0, 0.84, rUv.x));
  const bankFoam = smoothstep(0.22, 0.04, abs(rUv.x.sub(0.5)).mul(2.0).oneMinus()).mul(rRip).mul(0.22);
  const rCol = mix(riverBase, silverSky, clamp(fresR.mul(0.84).add(0.22), 0.20, 0.94)).add(vec3(bankFoam)).mul(cShad);
  riverMat.colorNode = vec4(rCol, bankSoft.mul(0.92));

  const riverMesh = new THREE.Mesh(riverGeo, riverMat);
  riverMesh.frustumCulled = false;
  riverMesh.renderOrder = 1;
  group.add(riverMesh);

  return group;
}

// =====================================================================
// GLENORCHY / MOUNT EARNSLAW NEW ZEALAND SOUTHERN ALPS SURROUNDING ISENGARD!
// Steep rocky left cliff, rounded green foothill behind Orthanc, snowy glacial peaks!
// =====================================================================
function noise2(x, y) {
  const xi = Math.floor(x), yi = Math.floor(y), fx = x - xi, fy = y - yi;
  const h = (a, b) => {
    let n = (a * 374761393 + b * 668265263) | 0;
    n = Math.imul(n ^ (n >>> 13), 1274126177);
    return ((n ^ (n >>> 16)) >>> 0) / 4294967295 * 2 - 1;
  };
  const u = fx * fx * (3 - 2 * fx), v = fy * fy * (3 - 2 * fy);
  return lerp(lerp(h(xi, yi), h(xi + 1, yi), u), lerp(h(xi, yi + 1), h(xi + 1, yi + 1), u), v);
}
function ridged(x, y, octaves) {
  let sum = 0, amp = 0.5, f = 1, weight = 1;
  for (let o = 0; o < octaves; o++) {
    const r = 1 - Math.abs(noise2(x * f + o * 17.3, y * f - o * 9.1));
    const v = r * r * weight;
    weight = Math.min(1, v * 2);
    sum += v * amp;
    amp *= 0.5; f *= 2.03;
  }
  return sum;
}

export function pitWalls() { return isengardMountains(); }

// Blend into the continent, preserving the upper river on the northeast ridge.
function valleyHeight(x, z, apron) {
  const radius = Math.hypot(x, z);
  let y = mountainHeightAt(x, z);
  // Break the high faces into oblique ribs and cut gullies along them.
  // Fade out before meeting the continental mesh and around the dam.
  if (y > 216 && z < -470) {
    const weight = ramp(y,216,810) * (1-ramp(radius,2950,4320)) * ramp(-z,470,1020);
    const fold = x+.21*z+58*noise2(x*.0021,z*.0018);
    y += weight*(128*(ridged(fold*.0065,z*.0026,3)-.38)+22*noise2(fold*.018,z*.012));
  }
  if (radius < 2280) return southPassHeight(x, z, y);
  // Follow the bends, including the banks. A radial blend alone pulls the
  // banks below the waterline where the river crosses the outer apron.
  const { along, across } = damFrame(x, z);
  const upstream = -along;
  let preserve = 0;
  if (upstream > 600 && upstream < HEADWATER_M + 620) {
    const { center, halfWidth } = upstreamProfile(upstream);
    preserve = (1 - ramp(Math.abs(across - center) - halfWidth, 230, 780))
      * ramp(upstream, 600, 1080) * (1 - ramp(upstream, HEADWATER_M + 120, HEADWATER_M + 620));
  }
  const edge = ramp(radius, 2280, 4900) * (1 - preserve);
  const surface = edge > 0 ? lerp(y, sampleMiddleEarth(x, z, apron).y - 36 * edge, edge) : y;
  return southPassHeight(x, z, surface);
}

// The stretched mountain grid spans tens of metres per cell upstream.
// Interpolate the actual PlaneGeometry triangles, including their diagonal.
export function valleySampler(geometry) {
  const p = geometry.attributes.position;
  const stride = geometry.parameters.widthSegments + 1;
  function cell(value) {
    let lo = 0, hi = stride - 1;
    while (hi - lo > 1) {
      const mid = (lo + hi) >> 1;
      if (value < p.getX(mid)) hi = mid;
      else lo = mid;
    }
    return lo;
  }
  return (x, z) => {
    if (Math.max(Math.abs(x), Math.abs(z)) > p.getX(stride - 1)) return -Infinity;
    const i = cell(x), j = cell(z), k = j * stride + i;
    const u = (x - p.getX(i)) / (p.getX(i + 1) - p.getX(i));
    const v = (z - p.getX(j)) / (p.getX(j + 1) - p.getX(j));
    if (u + v <= 1) return p.getY(k) * (1 - u - v) + p.getY(k + 1) * u + p.getY(k + stride) * v;
    return p.getY(k + stride + 1) * (u + v - 1)
      + p.getY(k + 1) * (1 - v) + p.getY(k + stride) * (1 - u);
  };
}

// Prepare once on entry to free flight. Keep the local riverbed and detailed
// relief, but sample the same regional palette as the surrounding clipmap.
function prepareValleyBiomes(geometry) {
  const { position, normal } = geometry.attributes;
  const colors = new Float32Array(position.count * 3);
  const biomes = new Float32Array(position.count * 4);
  const canopy = new Float32Array(position.count * 4);
  const sample = {};
  for (let i = 0; i < position.count; i++) {
    const x = position.getX(i), z = position.getZ(i);
    sampleMiddleEarth(x, z, sample);
    sample.y = position.getY(i);
    sample.isWater = false; // Water follows the carved channel on its own mesh.
    // The compressed continental sample and the detailed valley have
    // different summit heights. Re-evaluate snow on the actual shoulders.
    if (sample.y > 420 && z<0) {
      const high = ramp(sample.y,420,880)*(1-ramp(Math.hypot(x,z),3100,4700));
      const line = 870+156*noise2(x*.003,z*.004)+53*noise2(x*.017,z*.014);
      sample.snow = lerp(sample.snow,ramp(sample.y,line-70,line+155),high);
      sample.rock = Math.max(sample.rock,high);
    }
    const ny = normal.getY(i);
    const slope = Math.hypot(normal.getX(i), normal.getZ(i)) / Math.max(.001, ny);
    shadeCanopy(canopy, i * 4, x, z, sample);
    shadeVertex(colors, i * 3, biomes, i * 4, x, z, sample, slope);
  }
  geometry.setAttribute('color', new THREE.BufferAttribute(colors, 3));
  geometry.setAttribute('aBiome', new THREE.BufferAttribute(biomes, 4));
  geometry.setAttribute('aCanopy', new THREE.BufferAttribute(canopy, 4));
}

function isengardMountains(earthAlb, alpineAlb, clock, alpineNrm) {
  const N = 320;
  const reach = 5200;
  const apron = {};
  const geometry = new THREE.PlaneGeometry(2, 2, N, N).rotateX(-Math.PI / 2);
  const p = geometry.attributes.position;
  const spread = (u) => Math.sign(u) * (Math.abs(u) * 0.45 + Math.abs(u) ** 2.6 * 3.5) / 3.95 * reach;

  for (let i = 0; i < p.count; i++) {
    const x = spread(p.getX(i)), z = spread(p.getZ(i));
    const y = valleyHeight(x, z, apron);
    p.setXYZ(i, x, y, z);
  }
  geometry.computeVertexNormals();
  // Keep the macro lighting tied to the real ridge normals. The alpine
  // normal texture already contributes fine relief in the triplanar pass.
  const rock = new THREE.MeshStandardNodeMaterial({ roughness: 0.96, fog: false });
  const nW = normalWorld.normalize();
  const steep = smoothstep(0.76, 0.44, nW.y);
  const cShad = clock ? cloudShadowAt(positionWorld.xz, clock) : float(1.0);

  // Full 3-axis world-space triplanar blend weights so steep alpine cliff walls have ZERO UV stretching!
  const nAbs = abs(nW);
  const triW0 = max(nAbs.sub(0.22), float(0.001)).pow(4.0);
  const triW = triW0.div(triW0.x.add(triW0.y).add(triW0.z));

  // Deep multi-octave ridged crevice AO + finer 20–60m alpine erosion gullies/ridges + horizontal basalt strata!
  const ridgeA = float(1.0).sub(abs(mx_noise_float(positionWorld.mul(vec3(0.0048, 0.0068, 0.0048)))));
  const ridgeB = float(1.0).sub(abs(mx_noise_float(positionWorld.mul(vec3(0.0145, 0.0195, 0.0145)))));
  const gully60 = float(1.0).sub(abs(mx_noise_float(positionWorld.mul(vec3(0.017, 0.0095, 0.017)).add(vec3(3.1, 0.0, -5.4)))));
  const gully32 = float(1.0).sub(abs(mx_noise_float(positionWorld.mul(vec3(0.031, 0.018, 0.031)).add(vec3(-7.4, 2.1, 4.2)))));
  const gully20 = float(1.0).sub(abs(mx_noise_float(positionWorld.mul(vec3(0.050, 0.030, 0.050)).add(vec3(11.2, -3.5, 8.7)))));
  const erosionGullies = gully60.pow(1.8).mul(0.48).add(gully32.pow(1.9).mul(0.32)).add(gully20.pow(2.0).mul(0.20));
  const strataWave = sin(positionWorld.y.mul(0.062).add(mx_noise_float(positionWorld.xz.mul(0.0038)).mul(5.8))).mul(0.5).add(0.5);
  const creviceAO = clamp(
    mix(float(0.38), float(1.12), ridgeA.pow(1.8).mul(0.42).add(ridgeB.pow(1.6).mul(0.24)).add(erosionGullies.mul(0.34)))
      .mul(mix(float(0.84), float(1.06), strataWave)),
    0.34,
    1.14,
  );
  // Subtle directional overcast cliff relief so craggy ridges & 20–60m erosion gullies pop sharply against shadowed couloirs!
  const sunRelief = clamp(dot(nW, ENV_U.sunDirU).mul(0.35).add(0.82), 0.56, 1.16);

  // Natural NZ multi-elevation biome transitions:
  //   y < 145m     -> dark wet NZ moss/pine-olive foothills (#192718..#2a3623) + southern russet tussock (f_19.jpg)
  //   145..260m    -> weathered grey-brown scree slopes
  //   260..850m    -> dark jagged wet charcoal-slate alpine basalt/granite (#1c2329..#323c44)
  //   y > 850m AND normalWorld.y > 0.68 -> muted overcast snow ONLY on highest gentle alpine peaks (ZERO white flanks!)
  const screeZone = smoothstep(float(125.0), float(215.0), positionWorld.y);
  const graniteZone = smoothstep(float(230.0), float(330.0), positionWorld.y);
  const russetZone = smoothstep(float(320.0), float(1050.0), positionWorld.x)
    .mul(smoothstep(float(820.0), float(1350.0), positionWorld.z));
  const methedrasZone = smoothstep(float(1180.0), float(1750.0), positionWorld.z)
    .mul(smoothstep(float(520.0), float(-180.0), positionWorld.x));

  const snowNoise = mx_noise_float(positionWorld.xz.mul(0.0055)).mul(28.0)
    .add(mx_noise_float(positionWorld.xz.mul(0.018)).mul(14.0));
  // Strict hard gate at y > 850m AND nW.y > 0.68 so ZERO lower mountain flanks turn into white paper sheets!
  const snowElev = smoothstep(float(850.0), float(985.0), positionWorld.y)
    .mul(smoothstep(float(840.0), float(965.0), positionWorld.y.add(snowNoise)));
  const snowShelf = smoothstep(float(0.68), float(0.86), nW.y);
  const snowVein = smoothstep(float(0.30), float(0.82), erosionGullies.mul(0.62).add(strataWave.mul(0.38)));
  const snowMask = snowElev.mul(snowShelf).mul(mix(float(0.45), float(1.0), snowVein));

  let mtnRgb;
  if (earthAlb && alpineAlb) {
    const texG = texture(earthAlb, positionWorld.xz.mul(0.005)).rgb;
    const biomePatch = mx_noise_float(positionWorld.xz.mul(0.0024)).mul(0.5).add(0.5);

    // 3-axis world-space triplanar alpine granite detail (macro + micro scales!)
    const uvX = positionWorld.zy.mul(0.0042);
    const uvY = positionWorld.xz.mul(0.0042);
    const uvZ = positionWorld.xy.mul(0.0042);
    const albMacro = texture(alpineAlb, uvX).rgb.mul(triW.x)
      .add(texture(alpineAlb, uvY).rgb.mul(triW.y))
      .add(texture(alpineAlb, uvZ).rgb.mul(triW.z));
    const albMicro = texture(alpineAlb, uvX.mul(3.6)).rgb.mul(triW.x)
      .add(texture(alpineAlb, uvY.mul(3.6)).rgb.mul(triW.y))
      .add(texture(alpineAlb, uvZ.mul(3.6)).rgb.mul(triW.z));
    const triAlbLuma = clamp(albMacro.r.mul(0.58).add(albMicro.r.mul(0.42)), 0.08, 1.0);

    // 3-axis world-space triplanar normal micro-contrast (carves crisp jagged basalt crags into steep cliff walls!)
    let triNrmRelief = float(1.0);
    if (alpineNrm) {
      const nX = texture(alpineNrm, uvX.mul(2.4)).rgb.mul(2.0).sub(1.0);
      const nY = texture(alpineNrm, uvY.mul(2.4)).rgb.mul(2.0).sub(1.0);
      const nZ = texture(alpineNrm, uvZ.mul(2.4)).rgb.mul(2.0).sub(1.0);
      const triN = nX.mul(triW.x).add(nY.mul(triW.y)).add(nZ.mul(triW.z));
      triNrmRelief = clamp(triN.x.mul(0.42).add(triN.y.mul(0.38)).add(0.96), 0.64, 1.26);
    }

    // 1. Dark wet NZ moss/pine-olive foothills (y < 145m) + warm russet tussock on southern screen-left ridge
    const nzFoothill = mix(color(0x16252a), color(0x283a37), clamp(texG.g.mul(1.25).mul(biomePatch.mul(0.5).add(0.5)), 0.0, 1.0));
    const earthyMoss = mix(nzFoothill, color(0x343827), biomePatch.mul(0.29));
    const russetTussock = mix(color(0x463f26), color(0x665638), texG.r.mul(1.25));
    const foothillCol = mix(earthyMoss, russetTussock, russetZone.mul(0.88));

    // 2. Weathered grey-brown alpine scree slopes (145..260m)
    const screeBase = mix(color(0x2a2f32), color(0x43443e), triAlbLuma);
    const screeCol = mix(screeBase, albMacro.mul(0.46), float(0.34));

    // 3. Dark wet jagged charcoal-slate alpine basalt cliff rock (steep faces & 260..420m)
    const basaltRaw = mix(color(0x1c2329), color(0x323c44), triAlbLuma);
    const methedrasSlate = mix(color(0x222d34), color(0x3a4852), triAlbLuma);
    const cliffRock = mix(basaltRaw, methedrasSlate, methedrasZone.mul(0.55))
      .mul(mix(float(0.76), float(1.16), albMicro.g))
      .mul(triNrmRelief);

    const elevCol = mix(mix(foothillCol, screeCol, screeZone), cliffRock, max(graniteZone, steep));
    const sculptedRock = elevCol.mul(creviceAO).mul(sunRelief);

    // 4. Muted overcast snow strictly on highest alpine shelves (y > 850m & normalWorld.y > 0.68, albedo 0x8f989c)
    const snowCol = mix(color(0x747e84), color(0x8f989c), triAlbLuma).mul(sunRelief);
    mtnRgb = mix(sculptedRock, snowCol, snowMask.mul(0.68)).mul(cShad);
  } else {
    const baseGrass = mix(color(0x192718), color(0x463f26), russetZone);
    const baseScree = color(0x34383a);
    const baseRock = mix(color(0x1c2329), color(0x323c44), methedrasZone);
    const elevCol = mix(mix(baseGrass, baseScree, screeZone), baseRock, max(graniteZone, steep)).mul(creviceAO).mul(sunRelief);
    mtnRgb = mix(elevCol, color(0x8f989c), snowMask.mul(0.68)).mul(cShad);
  }

  // Airlight is added after surface lighting, so shadows behind one crest
  // cannot turn the next ridge black. Haze settles between the lower spurs.
  const camDist = length(positionWorld.sub(cameraPosition));
  const valleyAir = smoothstep(280, 32, positionWorld.y).mul(smoothstep(550, 1650, camDist));
  const mtnFogAmt = varying(smoothstep(480, 3850, camDist).mul(0.52).add(valleyAir.mul(0.10)));
  const mtnAerialCol = mix(ENV_U.hazeU, ENV_U.horizonU, float(0.18)).mul(vec3(0.60, 0.70, 0.74));
  rock.colorNode = mtnRgb.mul(mtnFogAmt.oneMinus());
  rock.emissiveNode = mtnAerialCol.mul(mtnFogAmt);
  const mesh = new THREE.Mesh(geometry, rock);
  mesh.receiveShadow = false;
  return mesh;
}

// =====================================================================
// /fire-lab STYLE ANIMATED FLUID FLAMES INSIDE ALL 8 SMELTER PITS!
// Turbulent TSL fluid-flame tongues casting fiery orange glow into smoke!
// =====================================================================
function smelterFlames(clock, sources, heatAt) {
  const CARDS = 4;
  const data = [];
  sources.forEach(([x, z, sz], k) => {
    for (let i = 0; i < CARDS; i++) {
      const a = (i / CARDS) * Math.PI * 2 + k * 1.1;
      const rad = 3.5 + (i % 2) * 3.0 * sz;
      // Compact low smoldering smelter tongues nestled deep inside the dark quarry pits (NOT giant campfires!)
      data.push(x + Math.cos(a) * rad, z + Math.sin(a) * rad, sz * (4.2 + (i % 3) * 1.6), k * 3.7 + i * 1.9);
    }
  });
  const n = data.length / 4;
  const attr = instancedBufferAttribute(new THREE.InstancedBufferAttribute(new Float32Array(data), 4));
  const mat = new THREE.SpriteNodeMaterial({ transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, fog: true });
  // Tuck turbulent fluid flames cleanly DOWN INSIDE the -20m 3D recessed mine shafts so firelight boils up from underground!
  mat.positionNode = vec3(attr.x, float(-8.5).add(attr.z.mul(0.32)), attr.y);
  mat.scaleNode = vec2(attr.z.mul(1.65), attr.z.mul(1.55));

  // Turbulent rising fluid-flame noise with soft radial falloff (ZERO hard rectangle edges!)
  const pUv = uv();
  const flow = vec3(pUv.x.mul(4.2).add(attr.w), pUv.y.mul(3.2).sub(clock.mul(2.8)), clock.mul(0.7).add(attr.w));
  const turb = mx_noise_float(flow).mul(0.5).add(0.5);
  const turb2 = mx_noise_float(flow.mul(2.2).add(vec3(turb, 0, 0))).mul(0.5).add(0.5);
  const radFade = smoothstep(0.5, 0.08, length(pUv.sub(0.5)));
  const dx = abs(pUv.x.sub(0.5)).mul(2.0);
  const shape = smoothstep(1.0, 0.12, dx.add(pUv.y.mul(0.55)).sub(turb.mul(0.38)));
  const vFade = smoothstep(0.0, 0.24, pUv.y).mul(smoothstep(1.0, 0.20, pUv.y));
  const flameMask = shape.mul(vFade).mul(radFade).mul(turb2.mul(0.65).add(0.35));
  // Deep smoldering furnace ember-orange (blazes brighter & richer at dusk & night!)
  const nightFire = float(1.0).add(ENV_U.nightU.mul(1.65));
  const fireCol = mix(vec3(0.85, 0.14, 0.02), vec3(1.55, 0.62, 0.12), flameMask.pow(1.6)).mul(nightFire);
  mat.colorNode = vec4(fireCol, flameMask.mul(heatAt(attr.xy)).mul(mix(float(0.42), float(0.82), ENV_U.nightU)));
  const mesh = new THREE.Mesh(new THREE.PlaneGeometry(1, 1), mat);
  mesh.count = n;
  mesh.frustumCulled = false;
  mesh.renderOrder = 2;
  return mesh;
}

// =====================================================================
// RISING GLOWING SMELTER EMBERS & SPARKS AROUND ISENGARD FORGE PITS
// =====================================================================
function furnaceEmbers(clock, heatAt) {
  const n = 180;
  const seeds = new Float32Array(n * 4);
  let k = 211;
  const rand = () => ((k = (k * 16807) % 2147483647) / 2147483647);
  // Concentrate sparks around all 8 outer flank quarry pits & behind-Orthanc smokestacks
  const pits = forges.map(([fx, fz]) => [fx, fz]);
  for (let i = 0; i < n; i++) {
    const [px, pz] = pits[i % pits.length];
    seeds[i * 4 + 0] = px + (rand() - 0.5) * 44;
    seeds[i * 4 + 1] = pz + (rand() - 0.5) * 44;
    seeds[i * 4 + 2] = rand();
    seeds[i * 4 + 3] = rand();
  }
  const sd = instancedBufferAttribute(new THREE.InstancedBufferAttribute(seeds, 4));
  const age = clock.mul(0.14).add(sd.z).fract();
  const rise = age.mul(52.0);
  const swayX = sin(clock.mul(1.8).add(sd.w.mul(40))).mul(6.5).sub(age.mul(22.0));
  const swayZ = cos(clock.mul(1.5).add(sd.z.mul(40))).mul(5.5).add(age.mul(8.0));
  const mat = new THREE.SpriteNodeMaterial({ transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, fog: true });
  mat.positionNode = vec3(sd.x.add(swayX), rise.add(2.0), sd.y.add(swayZ));
  const sz = sd.w.mul(0.28).add(0.14).mul(age.oneMinus().pow(0.5));
  mat.scaleNode = vec2(sz, sz);
  const disc = smoothstep(0.5, 0.08, length(uv().sub(0.5)));
  const fade = smoothstep(0.0, 0.10, age).mul(age.oneMinus().pow(1.2));
  const hot = mix(vec3(1.8, 0.42, 0.06), vec3(2.4, 1.35, 0.35), sd.w).mul(float(1.0).add(ENV_U.nightU.mul(0.85)));
  mat.colorNode = vec4(hot, disc.mul(fade).mul(0.85).mul(heatAt(sd.xy)));
  const mesh = new THREE.Mesh(new THREE.PlaneGeometry(1, 1), mat);
  mesh.count = n;
  mesh.frustumCulled = false;
  mesh.renderOrder = 3;
  return mesh;
}

// =====================================================================
// Low banks catch the light over the rear ranks, then wrap the slopes at
// different heights. Their long axes stay level as the camera descends.
// =====================================================================
function valleyMistLayer(clock, smokeTex) {
  // Stagger short pockets along the foothills. Gaps between them keep the
  // spurs visible and let the pockets separate as the camera moves past.
  const banks = [
    // x, y, z, width, height, amount
    [-550, 82, -984, 420, 162, 0.26], [-294, 60, -864, 475, 130, 0.24],
    [-44, 46, -788, 316, 121, 0.19], [232, 71, -904, 453, 145, 0.23],
    [531, 121, -1320, 554, 194, 0.25], [-183, 158, -1490, 580, 176, 0.20],
    [-540, 139, -1370, 458, 187, 0.18],
    [-366, 56, 830, 436, 151, 0.26], [-87, 38, 728, 335, 116, 0.18],
    [245, 54, 878, 469, 143, 0.24], [513, 85, 1060, 376, 161, 0.22],
    [-356, 147, 1510, 544, 186, 0.22], [60, 113, 1650, 586, 166, 0.18],
    [-264, 23, -513, 332, 110, 0.24], [-61, 16, -444, 228, 92, 0.15],
    [240, 36, -557, 348, 125, 0.20],
    [-131, 6, -204, 116, 41, 0.16], [148, 9, -170, 169, 59, 0.19],
    [-93, 12, 308, 176, 58, 0.19], [94, 8, 224, 115, 38, 0.14],
    [-32, 11, 175, 121, 39, 0.11], [115, 19, 452, 240, 79, 0.21],
  ];
  const anchors = new Float32Array(banks.flatMap(([x, y, z], i) => [x, y, z, i * 2.4]));
  const sizes = new Float32Array(banks.flatMap((bank) => bank.slice(3)));
  const at = instancedBufferAttribute(new THREE.InstancedBufferAttribute(anchors, 4));
  const size = instancedBufferAttribute(new THREE.InstancedBufferAttribute(sizes, 3));
  const mat = new THREE.SpriteNodeMaterial({ transparent: true, depthWrite: false, fog: false });
  const drift = sin(clock.mul(0.046).add(at.w)).mul(size.x).mul(0.083);
  mat.positionNode = vec3(at.x.add(drift), at.y, at.z);
  // Fade through banks in proportion to their footprint. The wide banks used
  // to fill the screen on fly-throughs even when the camera was inside them.
  const distance = length(mat.positionNode.sub(cameraPosition)).max(1);
  const clearance = max(float(165), size.x.mul(0.46));
  const away = smoothstep(clearance.mul(0.45), clearance, distance);
  mat.scaleNode = select(away.greaterThan(0), size.xy, vec2(0));
  mat.rotationNode = sin(at.w).mul(0.105);

  // Resolve only the broad lobes of the smoke texture. A soft core fills
  // gaps in the wisps so they read as a continuous volume from a distance.
  const projection = THREE.TSL.viewportSize.y.mul(THREE.TSL.cameraProjectionMatrix.element(1).y);
  const pixels = projection.mul(0.5).mul(size.x).div(distance).max(1);
  const mip = varying(clamp(float(1024).div(pixels).log2(), 3.65, 5.0));
  const u = select(cos(at.w).lessThan(0), uv().x.oneMinus(), uv().x);
  const coords = varying(vec2(u, uv().y));
  const wisp = texture(smokeTex, coords).level(mip).a;
  const offset = coords.sub(0.5);
  const core = dot(offset, offset).mul(-4).add(1).max(0);
  const density = core.mul(core).mul(0.21).add(wisp.mul(0.65));

  // Feather the lower edge of low-lying banks before it intersects the
  // valley floor. Carry per-bank colour and opacity from the vertex stage.
  const height = varying(uv().y.sub(0.5).add(at.y.div(size.y)));
  const groundFade = smoothstep(0.0, 0.19, height);
  const tint = mix(ENV_U.hazeU, ENV_U.mieU, float(0.39));
  const bank = varying(vec4(tint.mul(0.80), size.z.mul(away)));
  mat.colorNode = vec4(bank.rgb, density.mul(bank.a).mul(groundFade));
  const mesh = new THREE.Mesh(new THREE.PlaneGeometry(1, 1), mat);
  mesh.count = banks.length;
  mesh.frustumCulled = false;
  mesh.renderOrder = 3;
  return mesh;
}

// =====================================================================
// FLOATING AIRBORNE ASH & SOOT MOTES (Tactile 35mm depth & parallax!)
// =====================================================================
function airborneAsh(clock) {
  const n = 500;
  const seeds = new Float32Array(n * 4);
  let k = 71;
  for (let i = 0; i < seeds.length; i++) { k = (k * 16807) % 2147483647; seeds[i] = k / 2147483647; }
  const sd = instancedBufferAttribute(new THREE.InstancedBufferAttribute(seeds, 4));
  const box = vec3(48, 28, 48);
  const corner = cameraPosition.sub(box.mul(0.5));
  const motion = vec3(
    clock.mul(sd.w.mul(1.8).add(1.4)).negate(),
    sin(clock.mul(0.6).add(sd.x.mul(30))).mul(1.2).sub(clock.mul(0.25)),
    sin(clock.mul(0.5).add(sd.y.mul(30))).mul(1.5)
  );
  const at = mod(sd.xyz.mul(box).add(motion).sub(corner), box).add(corner);
  const mat = new THREE.SpriteNodeMaterial({ transparent: true, depthWrite: false, fog: false });
  mat.positionNode = at;
  mat.scaleNode = vec2(sd.w.mul(0.055).add(0.025));
  const d = length(at.sub(cameraPosition));
  const fade = smoothstep(2.5, 7.0, d).mul(smoothstep(24.0, 14.0, d));
  const circle = smoothstep(0.5, 0.12, length(uv().sub(0.5)));
  // Hide inside dark chamber (t < 12.5s in film, or camera inside chamber z < FACE_Z + 0.3m in Free Fly)
  const ext = max(smoothstep(12.2, 13.5, clock), smoothstep(FACE_Z - 0.2, FACE_Z + 1.8, cameraPosition.z));
  mat.colorNode = vec4(color(0x98a4b0), circle.mul(fade).mul(ext).mul(0.32));
  const mesh = new THREE.Mesh(new THREE.PlaneGeometry(1, 1), mat);
  mesh.count = n;
  mesh.frustumCulled = false;
  mesh.renderOrder = 3;
  return mesh;
}

// =====================================================================
// AUTHENTIC TWO TOWERS WHITE-HAND OF SARUMAN IRON WAR STANDARDS
// Tall forged iron T-standards (12.5..17.5m) + spiked spear finials +
// long narrow vertical hanging tattered charcoal pennants painted with
// the weathered 5-fingered White Hand of Saruman (plus 2 Shot-6 heroes!)
// =====================================================================
// =====================================================================
// BAKED 256×512 WHITE-HAND OF SARUMAN BANNER TEXTURE (painted ONCE!)
// Replaces 9 capsule SDFs + 7 3D simplex noises/fragment across 182 banners!
// =====================================================================
let _whiteHandBannerTex = null;
function createWhiteHandBannerTexture(w, h) {
  if (_whiteHandBannerTex) return _whiteHandBannerTex;
  const W = 256, H = 512;
  const aspect = (h / w) * 2.0;
  const sdSeg2 = (px, py, ax, ay, bx, by, rA, rB) => {
    const pax = px - ax, pay = py - ay;
    const bax = bx - ax, bay = by - ay;
    const tSeg = clamp01((pax * bax + pay * bay) / (bax * bax + bay * bay));
    return Math.hypot(pax - bax * tSeg, pay - bay * tSeg) - (rA + (rB - rA) * tSeg);
  };

  if (typeof document === 'undefined') {
    const data = new Uint8Array(W * H * 4);
    const dt = new THREE.DataTexture(data, W, H, THREE.RGBAFormat);
    dt.colorSpace = THREE.SRGBColorSpace;
    dt.needsUpdate = true;
    _whiteHandBannerTex = dt;
    return dt;
  }

  const canvas = document.createElement('canvas');
  canvas.width = W;
  canvas.height = H;
  const ctx = canvas.getContext('2d');
  const img = ctx.createImageData(W, H);
  const buf = img.data;

  for (let py = 0; py < H; py++) {
    const v = 1.0 - (py + 0.5) / H; // 1.0 = top pinned edge on crossbar, 0.0 = bottom shredded hem
    const sideMask = smooth(clamp01((0.65 - v) / (0.65 - 0.08)));
    const hy = (v - 0.62) * aspect;
    const weaveV = Math.sin(v * 260.0) * 0.016;
    for (let px = 0; px < W; px++) {
      const u = (px + 0.5) / W;
      const idx = (py * W + px) * 4;

      // Ragged shredded fibrous bottom ribbon tails (lower 35%) + battle-frayed side edges
      const strip1 = noise2(u * 18.0 + 2.1, v * 1.8) * 0.5 + 0.5;
      const strip2 = noise2(u * 38.0 + 5.7, v * 2.6) * 0.5 + 0.5;
      const tailCut = strip1 * 0.65 + strip2 * 0.35;
      const vNotch = (1.0 - Math.abs(u - 0.5) * 2.0) * 0.10;
      const bottomCut = tailCut * 0.34 + vNotch - 0.02;
      const edgeDist = Math.min(u, 1.0 - u);
      const sideFray = noise2(u * 12.0 + 8.4, v * 28.0) * 0.5 + 0.5;
      const sideCut = sideFray * 0.060 * sideMask;
      const alpha = clamp01((v - bottomCut) / 0.008) * clamp01((edgeDist - sideCut) / 0.012);

      // Iconic splayed 5-fingered WHITE HAND OF SARUMAN SDF (upper-mid pennant body)
      const hx = (u - 0.50) * 2.0;
      let dHand = sdSeg2(hx, hy, 0.00, -0.42, 0.02, 0.06, 0.28, 0.31);          // Central palm
      dHand = Math.min(dHand, sdSeg2(hx, hy, -0.10, -0.56, 0.14, -0.50, 0.16, 0.20)); // Heel / wrist smear
      dHand = Math.min(dHand, sdSeg2(hx, hy, -0.28, 0.04, 0.28, 0.08, 0.13, 0.13));   // Knuckle ridge
      dHand = Math.min(dHand, sdSeg2(hx, hy, 0.14, -0.42, 0.35, -0.18, 0.16, 0.13));  // Thumb palm pad
      dHand = Math.min(dHand, sdSeg2(hx, hy, 0.32, -0.20, 0.66, 0.08, 0.102, 0.064)); // Thumb (splayed right)
      dHand = Math.min(dHand, sdSeg2(hx, hy, 0.22, 0.10, 0.42, 0.80, 0.078, 0.048));  // Index finger
      dHand = Math.min(dHand, sdSeg2(hx, hy, 0.05, 0.14, 0.08, 0.96, 0.082, 0.048));  // Middle finger (tallest)
      dHand = Math.min(dHand, sdSeg2(hx, hy, -0.13, 0.12, -0.26, 0.86, 0.076, 0.046));// Ring finger
      dHand = Math.min(dHand, sdSeg2(hx, hy, -0.28, 0.04, -0.56, 0.58, 0.068, 0.042));// Pinky finger

      // Painterly smeared hand-stamped war-paint roughness & dry-brush cloth grain
      const paintSmear = noise2(u * 14.0 + 4.2, v * 36.0) * 0.036 + noise2(u * 34.0 + 9.1, v * 82.0) * 0.016;
      const paintWear = noise2(u * 22.0 + 7.3, v * 54.0) * 0.5 + 0.5;
      const handEdge = smooth(clamp01((0.030 - (dHand + paintSmear)) / 0.056));
      const handMask = handEdge * lerp(0.68, 1.0, smooth(clamp01((paintWear - 0.16) / 0.48)));

      // Coarse weathered dark charcoal linen + rain grime + cross-weave
      const grime = noise2(u * 6.0 + 1.3, v * 14.0) * 0.5 + 0.5;
      const weave = 1.0 + Math.sin(u * 130.0) * 0.022 + weaveV;
      const darkR = lerp(0x11, 0x28, grime) * weave;
      const darkG = lerp(0x13, 0x2d, grime) * weave;
      const darkB = lerp(0x17, 0x34, grime) * weave;
      const handR = lerp(0xb4, 0xe0, paintWear);
      const handG = lerp(0xae, 0xdb, paintWear);
      const handB = lerp(0xa0, 0xd0, paintWear);

      buf[idx + 0] = Math.min(255, Math.max(0, Math.round(lerp(darkR, handR, handMask))));
      buf[idx + 1] = Math.min(255, Math.max(0, Math.round(lerp(darkG, handG, handMask))));
      buf[idx + 2] = Math.min(255, Math.max(0, Math.round(lerp(darkB, handB, handMask))));
      buf[idx + 3] = Math.min(255, Math.max(0, Math.round(alpha * 255)));
    }
  }
  ctx.putImageData(img, 0, 0);

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 4;
  tex.needsUpdate = true;
  _whiteHandBannerTex = tex;
  return tex;
}

function urukBanners(layout, clock) {
  const spots = [];
  let bs = 997;
  const br = () => ((bs = (bs * 16807) % 2147483647) / 2147483647);

  // Flank accent White-Hand standards parked strictly OUTSIDE the Shot 6 crane sightline (|x| >= 34m for z < 260m!)
  const heroInner = [-44.0, 154.0, 1.06, 0.28];
  const heroOuter = [46.0, 218.0, 1.08, -0.24];
  const heroSpots = [heroInner, heroOuter];

  const isClearCompact = (x, z) => {
    if (z < 36 || z > 192 || Math.abs(x) > 84) return false;
    const r = Math.hypot(x, z);
    if (r < 36 || r > 198) return false;
    // Clear the central Shot 6 crane sightline completely (ZERO banners blocking Orthanc!)
    if (z < 260 && Math.abs(x) < 34.0) return false;
    if (forges.some(([fx, fz, sz]) => Math.hypot(x - fx, z - fz) < 44.0 * Math.sqrt(sz))) return false;
    if (heroSpots.some(([hx, hz]) => Math.hypot(x - hx, z - hz) < 9.5)) return false;
    for (let k = 0; k < spots.length; k++) {
      if (Math.hypot(x - spots[k][0], z - spots[k][1]) < 8.0) return false;
    }
    return true;
  };

  const isClearFull = (x, z) => {
    if (z < 42 || z > 505 || Math.abs(x) > 340) return false;
    const r = Math.hypot(x, z);
    if (r < 42 || r > 515) return false;
    // Clear the central Shot 6 crane sightline completely (|x| < 34m for z < 260m has ZERO banners!)
    if (z < 260 && Math.abs(x) < 34.0) return false;
    if (Math.abs(x) < 6.0) return false;
    // Keep cleanly outside all 8 outer industrial quarry pits & cranes
    if (forges.some(([fx, fz, sz]) => Math.hypot(x - fx, z - fz) < 44.0 * Math.sqrt(sz))) return false;
    // Avoid crowding the 2 flank hero banners or intersecting neighboring banners
    if (heroSpots.some(([hx, hz]) => Math.hypot(x - hx, z - hz) < 11.0)) return false;
    for (let k = 0; k < spots.length; k++) {
      if (Math.hypot(x - spots[k][0], z - spots[k][1]) < 9.0) return false;
    }
    return true;
  };

  // Phase 1: ALWAYS generate the ~40 compact flank inner-throng spots (z in [36..192], |x| in [34..84]) FIRST
  // so toggling 50k Film <-> 100k/250k/1.0M simply updates InstancedMesh.count in 0ms!
  spots.push(heroInner);
  const compactClusters = [];
  for (let c = 0; c < 14; c++) {
    const cz = 42 + Math.pow(br(), 0.90) * 144;
    const sgn = br() < 0.5 ? -1 : 1;
    const cx = sgn * (36 + br() * 44);
    compactClusters.push([cx, cz]);
  }
  let attempts = 0;
  while (spots.length < 40 && attempts < 4000) {
    attempts++;
    let x, z;
    if (spots.length < 32 && compactClusters.length > 0) {
      const [cx, cz] = compactClusters[attempts % compactClusters.length];
      const ang = br() * Math.PI * 2;
      const dist = 5 + Math.sqrt(br()) * 16;
      x = cx + Math.cos(ang) * dist;
      z = cz + Math.sin(ang) * dist;
    } else {
      z = 36 + br() * 156;
      x = (br() < 0.5 ? -1 : 1) * (34 + br() * 48);
    }
    if (!isClearCompact(x, z)) continue;
    const tall = 0.84 + br() * 0.30;
    const yaw = (br() - 0.5) * 1.15;
    spots.push([x, z, tall, yaw]);
  }
  const compactBannerCount = spots.length;

  // Phase 2: Append outer & full-basin regiment command standards up to 168 total!
  spots.push(heroOuter);
  const fullClusters = [];
  for (let c = 0; c < 42; c++) {
    const cz = 66 + Math.pow(br(), 0.92) * 428;
    const maxW = Math.min(335, Math.sqrt(Math.max(0, 505 * 505 - cz * cz)));
    const cx = (br() * 2 - 1) * maxW;
    if (cz < 260 && Math.abs(cx) < 35) continue;
    fullClusters.push([cx, cz]);
  }
  attempts = 0;
  while (spots.length < 168 && attempts < 6000) {
    attempts++;
    let x, z;
    if (spots.length < 136 && fullClusters.length > 0) {
      const [cx, cz] = fullClusters[attempts % fullClusters.length];
      const ang = br() * Math.PI * 2;
      const dist = 6 + Math.sqrt(br()) * 34;
      x = cx + Math.cos(ang) * dist;
      z = cz + Math.sin(ang) * dist;
    } else {
      z = 58 + br() * 447;
      x = (br() * 2 - 1) * 340;
    }
    if (!isClearFull(x, z)) continue;
    // Sleeker weathered ~0.68x scale (base H = 10.2m -> ~8.6m..11.6m organic tattered standards!)
    const tall = 0.84 + br() * 0.30;
    const yaw = (br() - 0.5) * 1.15;
    spots.push([x, z, tall, yaw]);
  }

  const n = spots.length;
  const H = 10.2;
  const crossY = H - 0.85; // Horizontal iron crossbar at 9.35m (~0.68x sleeker natural height!)
  const w = 1.12, h = 4.65;

  // 1. Forged Blackened Iron T-Standard Geometry (sleeker 0.68x proportions!)
  const ironParts = [];
  const mainShaft = new THREE.CylinderGeometry(0.038, 0.062, H - 0.44, 6);
  mainShaft.translate(0, (H - 0.44) * 0.5, 0);
  ironParts.push(mainShaft);

  // Horizontal forged iron crossbar carrying the vertical hanging war pennant
  const crossBar = new THREE.CylinderGeometry(0.032, 0.032, w + 0.40, 6);
  crossBar.rotateZ(Math.PI * 0.5);
  crossBar.translate(0, crossY, 0);
  ironParts.push(crossBar);

  // Forged iron socket collar at the T-junction + diagonal blacksmith support braces
  const collar = new THREE.CylinderGeometry(0.072, 0.078, 0.26, 6);
  collar.translate(0, crossY - 0.03, 0);
  ironParts.push(collar);
  for (const sgn of [-1, 1]) {
    const brace = new THREE.CylinderGeometry(0.020, 0.022, 0.42, 5);
    brace.rotateZ(sgn * -0.78);
    brace.translate(sgn * 0.16, crossY - 0.16, 0);
    ironParts.push(brace);
    // Spiked crossbar end-cap finial barbs
    const tip = new THREE.ConeGeometry(0.052, 0.24, 4);
    tip.rotateZ(sgn * -Math.PI * 0.5);
    tip.translate(sgn * (w * 0.5 + 0.30), crossY, 0);
    ironParts.push(tip);
    // Cloth-lashing iron rings near pennant shoulders
    const ring = new THREE.CylinderGeometry(0.048, 0.048, 0.06, 6);
    ring.rotateZ(Math.PI * 0.5);
    ring.translate(sgn * (w * 0.46), crossY, 0);
    ironParts.push(ring);
  }

  // Iconic sharp 4-faceted Isengard spiked spear finial + twin hooked iron barbs at the crown!
  const spearBlade = new THREE.ConeGeometry(0.078, 0.98, 4);
  spearBlade.translate(0, H + 0.02, 0);
  ironParts.push(spearBlade);
  const spearBase = new THREE.ConeGeometry(0.088, 0.26, 4);
  spearBase.rotateX(Math.PI);
  spearBase.translate(0, crossY + 0.24, 0);
  ironParts.push(spearBase);
  for (const sgn of [-1, 1]) {
    const horn = new THREE.ConeGeometry(0.034, 0.36, 4);
    horn.rotateZ(sgn * -0.42);
    horn.translate(sgn * 0.10, crossY + 0.40, 0);
    ironParts.push(horn);
  }

  const poleGeo = mergeGeos(ironParts);
  const cShad = clock ? cloudShadowAt(positionWorld.xz, clock) : float(1.0);
  const ironMat = new THREE.MeshStandardNodeMaterial({ roughness: 0.48, metalness: 0.78 });
  ironMat.colorNode = color(0x16191e).mul(cShad);
  const pole = new THREE.InstancedMesh(poleGeo, ironMat, n);

  // 2. Long Narrow Vertical Hanging Tattered Charcoal-Black Pennant with baked 256×512 WHITE HAND CanvasTexture!
  const phases = new Float32Array(n);
  for (let i = 0; i < n; i++) phases[i] = (i * 1.6180339 % 1.0) * Math.PI * 2.0;
  const phaseAttr = instancedBufferAttribute(new THREE.InstancedBufferAttribute(phases, 1));

  const bannerTex = createWhiteHandBannerTexture(w, h);
  const cloth = new THREE.MeshStandardNodeMaterial({
    side: THREE.DoubleSide,
    roughness: 0.90,
    metalness: 0.04,
    transparent: false,
    alphaTest: 0.45,
  });
  const p = positionLocal;
  const u = uv().x;
  const v = uv().y; // 1.0 = pinned top edge on iron crossbar, 0.0 = bottom shredded hem!
  const hang = float(1.0).sub(v);
  const bend = hang.pow(1.45);

  // Heavy wind-whipped storm-linen billow traveling downward from the crossbar to the shredded bottom tails
  const billowZ = sin(hang.mul(5.2).sub(clock.mul(5.8)).add(phaseAttr)).mul(bend).mul(0.58);
  const rippleZ = cos(u.mul(4.6).add(hang.mul(3.4)).sub(clock.mul(7.4)).add(phaseAttr.mul(1.7))).mul(bend).mul(0.18);
  const swayX = sin(clock.mul(2.1).add(phaseAttr).add(hang.mul(2.2))).mul(bend).mul(0.20).add(bend.mul(0.14));
  const liftY = bend.mul(0.11).mul(sin(clock.mul(4.4).add(phaseAttr)).mul(0.5).add(0.5));
  cloth.positionNode = vec3(p.x.add(swayX), p.y.add(liftY), p.z.add(billowZ).add(rippleZ).add(bend.mul(0.18)));

  // Single texture fetch replaces 9 capsule SDFs + 7 3D simplex noises per fragment!
  const bSample = texture(bannerTex, uv());
  cloth.colorNode = bSample.rgb.mul(cShad);
  cloth.maskNode = bSample.a.greaterThan(0.45);

  const flagGeo = new THREE.PlaneGeometry(w, h, 6, 12).translate(0, crossY - h * 0.5 - 0.04, 0.06);
  const flag = new THREE.InstancedMesh(flagGeo, cloth, n);

  const m = new THREE.Matrix4();
  spots.forEach(([x, z, tall, yaw], i) => {
    const sXZ = 0.92 + (tall - 0.84) * 0.42;
    m.makeRotationY(yaw).scale(new THREE.Vector3(sXZ, tall, sXZ)).setPosition(x, 0, z);
    pole.setMatrixAt(i, m);
    flag.setMatrixAt(i, m);
  });
  pole.frustumCulled = flag.frustumCulled = false;

  const group = new THREE.Group();
  group.add(pole, flag);
  group.setCompact = (isCompact) => {
    pole.count = flag.count = isCompact ? compactBannerCount : n;
  };
  group.setCompact(!!layout?.filmCompact);
  return group;
}

// =====================================================================
// SHOTS 11–13: ROCKY RIDGE + 42 HIGH-DETAIL SKETCHFAB-HELMETED URUK-HAI!
// =====================================================================
function buildHeroUrukRidge(scene, urukHeroFile, clock, earthAlb, earthNrm) {
  const group = new THREE.Group();
  const [rx, ry, rz] = RIDGE_ORIGIN;

  // Craggy barren rocky ridge mound silhouetted cleanly against the bright pale overcast sky
  const ridgeGeo = new THREE.PlaneGeometry(75, 42, 48, 28).rotateX(-Math.PI / 2);
  const rp = ridgeGeo.attributes.position;
  for (let i = 0; i < rp.count; i++) {
    const lx = rp.getX(i), lz = rp.getZ(i);
    const crown = Math.exp(-((lz / 11.5) ** 2)) * 2.2;
    const bump = noise2(lx * 0.14, lz * 0.14) * 0.85 + noise2(lx * 0.45, lz * 0.45) * 0.25;
    rp.setY(i, crown + bump - 2.1);
  }
  ridgeGeo.computeVertexNormals();
  const ridgeMat = new THREE.MeshStandardNodeMaterial({ roughness: 0.95 });
  if (earthAlb) ridgeMat.colorNode = texture(earthAlb, positionWorld.xz.mul(0.12)).rgb;
  if (earthNrm) {
    ridgeMat.normalMap = earthNrm;
    ridgeMat.normalScale = new THREE.Vector2(1.0, 1.0);
  }
  const ridgeMesh = new THREE.Mesh(ridgeGeo, ridgeMat);
  ridgeMesh.position.set(rx, ry, rz);
  ridgeMesh.receiveShadow = true;
  group.add(ridgeMesh);

  // Build 24 lean 1-draw-call animated Hero Uruk-hai marchers carrying tall vertical blackened-iron pikes!
  const walkClip = THREE.AnimationClip.findByName(urukHeroFile.animations, 'walk');
  const pikeMat = new THREE.MeshStandardMaterial({ color: 0x1a1a1c, roughness: 0.55, metalness: 0.65 });
  const pikeGeo = new THREE.CylinderGeometry(0.018, 0.022, 5.4, 6).translate(0, 2.7, 0);
  const bladeGeo = new THREE.ConeGeometry(0.06, 0.55, 4).translate(0, 5.65, 0);

  const actors = [];
  const rows = 3, cols = 8;
  for (let r = 0; r < rows; r++) {
    for (let c = 0; c < cols; c++) {
      const actor = clone(urukHeroFile.scene);
      actor.traverse((o) => { if (o.isMesh) { o.castShadow = false; o.receiveShadow = true; o.frustumCulled = false; } });
      const scale = 1.0 + ((c * 17 + r * 31) % 7 - 3) * 0.025;
      actor.scale.setScalar(scale);
      const baseX = rx + (c - cols * 0.5 + 0.5) * 2.15 + ((r % 2) * 0.85) + (((c * 13) % 5) - 2) * 0.14;
      const baseZ = rz + (r - rows * 0.5 + 0.5) * 1.95 + (((c * 29) % 5) - 2) * 0.18;
      // Marching leftward (-X) & slightly toward camera matching Shots 11–13 (`1:23–1:30`)!
      actor.rotation.y = -Math.PI * 0.42 + (((c * 7 + r * 11) % 5) - 2) * 0.06;
      const mixer = new THREE.AnimationMixer(actor);
      const act = walkClip ? mixer.clipAction(walkClip) : null;
      if (act) act.play();

      // Attach tall vertical Uruk-hai pike carried proudly at shoulder!
      const pikeGroup = new THREE.Group();
      const shaft = new THREE.Mesh(pikeGeo, pikeMat);
      const blade = new THREE.Mesh(bladeGeo, pikeMat);
      pikeGroup.add(shaft, blade);
      pikeGroup.position.set(0.32, 0.0, 0.22);
      pikeGroup.rotation.z = (((c * 19 + r * 23) % 7) - 3) * 0.022;
      pikeGroup.rotation.x = (((c * 11 + r * 7) % 5) - 2) * 0.02;
      actor.add(pikeGroup);

      group.add(actor);
      actors.push({ actor, mixer, act, baseX, baseZ, phase: ((c * 0.37 + r * 0.61) % 1) });
    }
  }

  // Hero tattered charcoal war banners right inside the marching ridge column (prominent in Shot 13 `1:29–1:30`!)
  const bCloth = new THREE.MeshStandardNodeMaterial({ side: THREE.DoubleSide, roughness: 0.92 });
  const bp = positionLocal, bal = uv().x;
  bCloth.positionNode = vec3(bp.x, bp.y, bp.z.add(sin(bal.mul(5.0).sub(clock.mul(7.5)).add(uv().y.mul(2.5))).mul(bal).mul(0.45)));
  const bGrime = mx_noise_float(vec3(uv().mul(vec2(5, 9)), 3)).mul(0.5).add(0.5);
  bCloth.colorNode = mix(color(0x22262a), color(0x4c5259), bGrime);
  // Stretched jagged cloth strips along bottom hem matching Shot 13 (`1:29–1:30`, zero blobby droplets!)
  const bTorn = mx_noise_float(vec3(uv().x.mul(24.0), uv().y.mul(3.2), 4)).mul(0.5).add(0.5);
  bCloth.maskNode = bTorn.mul(0.22).lessThan(uv().y.add(0.03));

  const ridgeBanners = [];
  for (const [bx, bz, bh] of [[rx - 6.6, rz - 0.2, 6.2], [rx + 1.8, rz - 1.2, 6.6], [rx - 10.5, rz + 0.8, 5.8]]) {
    const bg = new THREE.Group();
    const pole = new THREE.Mesh(new THREE.CylinderGeometry(0.04, 0.05, bh, 6).translate(0, bh * 0.5, 0), pikeMat);
    const flag = new THREE.Mesh(new THREE.PlaneGeometry(1.5, 3.8, 10, 6).translate(0.78, bh - 2.0, 0), bCloth);
    bg.add(pole, flag);
    bg.position.set(bx, ry, bz);
    bg.rotation.y = 0.25;
    group.add(bg);
    ridgeBanners.push({ bg, baseX: bx });
  }

  // Extra dense background forest of vertical pikes behind the ridge marchers for Shots 11–13!
  const extraPikes = new THREE.InstancedMesh(pikeGeo, pikeMat, 140);
  const pm = new THREE.Matrix4();
  for (let i = 0; i < 140; i++) {
    const px = rx + ((i / 140) - 0.5) * 32 + Math.sin(i * 7.3) * 0.5;
    const pz = rz - 2.5 - ((i * 37) % 10) * 0.7;
    pm.makeRotationZ(Math.sin(i * 4.1) * 0.05).setPosition(px, ry - 0.2, pz);
    extraPikes.setMatrixAt(i, pm);
  }
  group.add(extraPikes);

  scene.add(group);
  return {
    update(t) {
      // Only active/advancing during Shots 11–13 (63.5..73.0s)
      const active = t >= 63.0 && t <= 73.5;
      group.visible = active;
      if (!active) return;
      const dt = Math.max(0, t - 63.82);
      const stepX = -dt * 1.15; // steady grim Uruk-hai march left across the rocky ridge!
      for (const a of actors) {
        a.actor.position.set(a.baseX + stepX, ry, a.baseZ);
        if (a.act && walkClip) {
          a.act.time = (dt * 1.05 + a.phase * walkClip.duration) % walkClip.duration;
          a.mixer.update(0);
        }
      }
      for (const b of ridgeBanners) {
        b.bg.position.x = b.baseX + stepX;
      }
    },
  };
}

// =====================================================================
// NEXT-GEN CINEMA PIPELINE: DOF + CREPUSCULAR GOD RAYS + DUAL ANAMORPHIC
// BLOOM + SUBTLE CHROMATIC ABERRATION + TWO TOWERS FILM GRADE + 2.39:1
// =====================================================================
function graded(renderer, scene, camera, clock, ending, edge, sunContact) {
  const pipeline = new THREE.RenderPipeline(renderer);
  // The film already evaluates filtered atlas coverage in the card shader.
  // Avoid multisampling every colour and depth attachment before postprocessing.
  const scenePass = pass(scene, camera, { samples: 0 });
  const bars = uniform(0.5), aspect = uniform(1);
  const focus = uniform(10), blur = uniform(0), portrait = uniform(0);
  const daylightVeil = uniform(0), balance = uniform(new THREE.Vector3(1, 1, 1));
  const sunUV = uniform(new THREE.Vector2(0.5, 0.65));
  const rayStrength = uniform(0.0);
  const camNearU = uniform(camera.near), camFarU = uniform(camera.far);
  const depth = scenePass.getTextureNode('depth');
  // `?contact=1`: every sample of the picture has the fine shadows of the sun.
  const withContact = (from) => {
    const drawn = from.getTextureNode('output');
    return sunContact ? sunContact.shade(drawn, from.getTextureNode('depth')) : drawn;
  };
  const picture = withContact(scenePass);
  const far = (at) => perspectiveDepthToViewZ(depth.sample(at).r, camNearU, camFarU).negate();
  const circle = (d) => abs(d.sub(focus)).div(d.max(0.05)).mul(blur).min(0.012);

  // Use true WGSL dynamic branching (`If`) so wide shots & Free Camera skip ALL 24 DOF fetches
  // AND skip god-ray loops when facing away from the sky break! (6x fewer post-FX reads/pixel!)
  const postFn = Fn(() => {
    const centreSample = picture.sample(screenUV);
    const baseCol = centreSample.rgb;
    const throughHair = clamp(centreSample.a.add(1), 0, 1);
    const lens = baseCol.toVar();

    If(blur.greaterThan(0.0002), () => {
      const here = far(screenUV);
      // The depth buffer sees the distant landscape between the fibres.
      // Restrict background defocus to the transmitted part of that pixel.
      const size = circle(here).mul(throughHair);
      If(size.greaterThan(0.0004), () => {
        const taps = 8;
        const spin = hash(uint(screenCoordinate.x).add(uint(screenCoordinate.y).mul(uint(4099)))).mul(2 * Math.PI);
        const sc = vec2(spin.cos(), spin.sin());
        // The pixel that generated this circle of confusion always belongs
        // to it. Keep a centre sample when every neighbour is in front.
        const sum = vec3(baseCol).toVar();
        const weight = float(1).toVar();
        for (let i = 0; i < taps; i++) {
          const a = i * 2.39996, r = Math.sqrt((i + 0.5) / taps);
          const ox = Math.cos(a) * r, oy = Math.sin(a) * r;
          const turned = vec2(sc.x.mul(ox).sub(sc.y.mul(oy)), sc.y.mul(ox).add(sc.x.mul(oy)));
          const at = screenUV.add(turned.mul(size).mul(vec2(aspect.reciprocal(), 1)));
          const d = far(at);
          const w = select(d.lessThan(here.mul(0.92)), circle(d).div(size.max(1e-5)).min(1), float(1));
          sum.addAssign(picture.sample(at).rgb.mul(w));
          weight.addAssign(w);
        }
        lens.assign(sum.div(weight.max(1e-4)));
      });
    });

    // 1. Screen-space Volumetric Crepuscular God Rays (skipped completely via dynamic `If` when rayStrength == 0!)
    const godRays = vec3(0).toVar();
    If(rayStrength.greaterThan(0.01), () => {
      const rayJitter = hash(uint(screenCoordinate.x).mul(uint(37)).add(uint(screenCoordinate.y).mul(uint(17))));
      const rayDelta = sunUV.sub(screenUV).mul(0.088);
      const shafts = vec3(0).toVar();
      for (let s = 1; s <= 6; s++) {
        const suv = clamp(screenUV.add(rayDelta.mul(float(s).sub(rayJitter))), vec2(0.002), vec2(0.998));
        const sCol = picture.sample(suv).rgb;
        const sDepth = depth.sample(suv).r;
        const isSky = smoothstep(0.996, 0.9999, sDepth);
        const sLum = dot(sCol, vec3(0.2126, 0.7152, 0.0722));
        const decay = float(1.0 - s * 0.13);
        shafts.addAssign(sCol.mul(isSky).mul(smoothstep(0.45, 0.95, sLum)).mul(decay));
      }
      godRays.assign(shafts.mul(rayStrength).mul(0.048));
    });

    // The fire material already supplies the wide halo. Reconstruct only
    // the bright core here. Sparse screen-relative taps duplicated the
    // entire flame up to 42 pixels away at 1080p, further still at 4K.
    // Reuse the bloom taps for subpixel hair and catchlight coverage.
    const texel = mix(vec2(1.35, 0.85), vec2(0.70), portrait).div(THREE.TSL.viewportSize);
    const neighbours = vec3(0).toVar();
    const bloom = vec3(0).toVar();
    for (const x of [-1, 1]) for (const y of [-1, 1]) {
      const bs = picture.sample(screenUV.add(texel.mul(vec2(x, y)))).rgb;
      neighbours.addAssign(bs.min(3.5));
      const bl = dot(bs, vec3(0.2126, 0.7152, 0.0722));
      bloom.addAssign(bs.min(4).mul(smoothstep(0.92, 2.0, bl)));
    }

    // Keep defocused regions on their own depth-filtered image.
    const inFocus = float(1).sub(smoothstep(0.00035, 0.0015, circle(far(screenUV))));
    lens.assign(mix(lens, neighbours.mul(.25), portrait.mul(inFocus).mul(.34)));

    // 3. Subtle anamorphic edge chromatic aberration
    const centre = screenUV.sub(0.5);
    const caOff = centre.mul(0.0014);
    const rEdge = picture.sample(clamp(screenUV.add(caOff), vec2(0.001), vec2(0.999))).r;
    const bEdge = picture.sample(clamp(screenUV.sub(caOff), vec2(0.001), vec2(0.999))).b;
    const edgeW = smoothstep(0.22, 0.75, length(centre)).mul(0.45);
    const abLens = vec3(mix(lens.r, rEdge, edgeW), lens.g, mix(lens.b, bEdge, edgeW));

    const litLens = abLens.add(bloom.mul(0.068)).add(godRays);
    const exposed = litLens.mul(balance).toVar();
    If(daylightVeil.greaterThan(0.001), () => {
      // Opaque surfaces supply depth, silver strands preserve the fraction
      // of the distant view visible between them in the scene target alpha.
      const throughArch = smoothstep(12.0, 32.0, far(screenUV)).mul(daylightVeil)
        .mul(throughHair);
      exposed.assign(mix(exposed, vec3(0.74, 0.83, 0.84), throughArch.mul(0.69)));
    });
    const out = renderOutput(vec4(exposed.mul(1.06), 1));
    // Kodak 5219 filmic black-toe + Two Towers dark cyan-slate split-tone + 24fps 35mm micro-grain + anamorphic vignette!
    const x = applyTwoTowersFilmGrade(out.rgb, screenUV, clock, {
      gradeTintU: ENV_U.gradeTintU,
      gradeSatU: ENV_U.gradeSatU,
      nightU: ENV_U.nightU,
      ending,
    });
    const inside = abs(screenUV.y.sub(0.5)).lessThan(bars)
      .and(abs(screenUV.x.sub(0.5)).lessThan(float(1.2).div(aspect)));
    return vec4(select(inside, x, vec3(0)), 1);
  });
  pipeline.outputNode = postFn();
  pipeline.outputColorTransform = false;
  // Ultra-lean 1-sample zero-depth Free Camera cinema grade pipeline:
  // Gives the exact rich Two Towers 35mm dark cyan-slate HDR contrast & vignette WITHOUT the MSAA depth/bloom tax!
  const fastPipeline = new THREE.RenderPipeline(renderer);
  const fastPass = pass(scene, camera, { samples: 0 });
  const finishFast = (linear) => {
    const fastCol = renderOutput(vec4(linear.mul(1.08), 1)).rgb;
    const fx = applyTwoTowersFilmGrade(fastCol, screenUV, clock, {
      gradeTintU: ENV_U.gradeTintU,
      gradeSatU: ENV_U.gradeSatU,
      nightU: ENV_U.nightU,
    });
    const offset = screenUV.sub(0.5).mul(vec2(1.16, 1.0));
    const darken = smoothstep(0.035, 0.38, dot(offset, offset)).mul(edge);
    return vec4(fx.mul(mix(vec3(1), vec3(0.095, 0.038, 0.028), darken)), 1);
  };
  const fastPicture = withContact(fastPass);
  fastPipeline.outputNode = finishFast(sunContact ? fastPicture.sample(screenUV).rgb : fastPicture.rgb);
  fastPipeline.outputColorTransform = false;
  // The same picture with weather between the scene and the grade. Built on first use.
  let weatherPipeline = null;

  const frame = new THREE.Vector2();
  const sunWorld = new THREE.Vector3();
  const camFwd = new THREE.Vector3();
  return {
    lens(distance, amount, close) {
      focus.value = distance;
      blur.value = amount;
      portrait.value = close;
    },
    expose(veil, chamber, turn, filmTime) {
      daylightVeil.value = veil;
      // Keep the walk's white balance on the shot timeline even when the
      // environment clock keeps running through pauses and seeks.
      const walk = turn * (1 - ramp(filmTime, 8.0, 10.7));
      balance.value.set(1 - chamber * (0.09 + 0.14 * walk),
        1 - chamber * (0.10 + 0.11 * walk), 1 - chamber * (0.02 + 0.07 * walk));
    },
    dispose() { picture.contact?.dispose(); fastPicture.contact?.dispose(); fastPipeline.dispose(); pipeline.dispose(); weatherPipeline?.dispose(); },
    renderFast() { sunContact?.update(); fastPipeline.render(); },
    renderWeather(air) {
      if (!weatherPipeline) {
        weatherPipeline = new THREE.RenderPipeline(renderer);
        weatherPipeline.outputNode = finishFast(air(fastPicture, fastPass.getTextureNode('depth')).rgb);
        weatherPipeline.outputColorTransform = false;
      }
      sunContact?.update();
      weatherPipeline.render();
    },
    render() {
      camNearU.value = camera.near;
      camFarU.value = camera.far;
      renderer.getDrawingBufferSize(frame);
      bars.value = Math.min(0.5, frame.x / 2.4 / frame.y / 2);
      aspect.value = frame.x / frame.y;
      // Project live sky sun/moon direction to screen UV for live crepuscular god rays!
      camera.getWorldDirection(camFwd);
      const curSun = ENV_U.sunDirU.value;
      const facing = camFwd.dot(curSun);
      if (facing > 0.05) {
        sunWorld.copy(camera.position).addScaledVector(curSun, 2000).project(camera);
        sunUV.value.set(sunWorld.x * 0.5 + 0.5, sunWorld.y * 0.5 + 0.5);
        const cloudRayAtten = 1.0 - Math.max(0, ENV_U.cloudCoverU.value - 0.72) * 1.4;
        rayStrength.value = Math.min(1.4, Math.max(0.0, (facing - 0.15) * 1.4 * ENV_U.rayBoost * cloudRayAtten));
      } else {
        rayStrength.value = 0.0;
      }
      sunContact?.update();
      pipeline.render();
    },
  };
}

// Keep posed/armsUp exported for any existing test imports
export function posed() { return []; }
export function armsUp() { return []; }
