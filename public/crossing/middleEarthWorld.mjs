// Unified HD Middle-earth World Scene Layer for public/crossing/muster.mjs (Three.js WebGPU / TSL)
//
// Mounts directly inside muster.mjs's single Three.js WebGPU scene:
//   - 1 unit = 1 meter, origin (0, 0, 0) = HD Isengard
//   - Streams HD triplanar continent terrain asynchronously via middleEarthStream.mjs
//     (continuous ground beneath the Isengard valley)
//   - Streams on-demand HD landmarks strictly within renderDistM:
//       Minas Tirith (+ Rammas Echor), Osgiliath (+ Great Bridge & Dome of Stars),
//       Minas Morgul, Mount Doom (+ lava caldera & 5,500m volcanic ash plume),
//       Barad-dûr (+ Eye of Sauron), Helm's Deep, Edoras, Black Gate
//   - Streams terrain-rooted regional groves with angular impostors around the camera
//   - Provides 1:1 Return of the King cinema camera poses (including 'minas-tirith-mordor')
//   - Hides/suspends cleanly during isFilmMode === true so 1:1 Isengard film shots stay untouched.

import { THREE } from '../vendor/crossing-cf7c979f.mjs';
import {
  LANDMARK_TERRACES,
  WORLD_KM_TO_M,
  WORLD_PLACES,
  atlasToWorld,
  sampleMiddleEarth,
  buildMiddleEarthTerrain,
} from './middleEarthTerrain.mjs';
import {
  geometry as loadAtlasGeometry,
  reflectedFire,
  socket as BARAD_EYE_SOCKET,
} from './atlasModels.mjs';
import { CLUMP_KINDS, forestFieldCover, regionalTreeSites, TREE_STRIDE } from './regionalTrees.mjs';
import { createMiddleEarthForestField, forestMode } from './middleEarthForestField.mjs';
import { FANGORN_SPECIES } from './forestSpecies.mjs';
import { FIR, forestPalette } from './atlasWoodlands.mjs';
import { buildClumps, buildGrownForest, realmTint } from './grownTrees.mjs';
import { buildRecipeForest, buildBroadleafFoliageTexture, buildConiferNeedleTexture } from './isengardLandscape.mjs';
import { createMountainBeacons } from './mountainBeacons.mjs';
import { createIsenFord, rampFoot, roadCoverage } from './musterRoad.mjs';
import { createTowerEye } from './musterHorizon.mjs';
import { anduinReach, bridge } from './anduin.mjs';
import { bindSierraMaterial, sierraContinentWater } from './sierraWater.mjs';

const {
  Fn, uniform, float, vec2, vec3, vec4, color, mix, max, min, clamp, smoothstep,
  sin, cos, abs, length, dot, pow, exp, floor, fract, normalize,
  mx_noise_float, positionWorld, positionLocal, normalWorld, cameraPosition,
  uv, texture, attribute, instancedBufferAttribute, varying,
} = THREE.TSL;

const { hypot, floor: mFloor, ceil: mCeil, max: mMax, min: mMin, abs: mAbs, sin: mSin, cos: mCos, PI } = Math;

// =====================================================================
// DETERMINISTIC HELPERS & CANONICAL WORLD COORDINATES
// =====================================================================

const DEFAULT_RENDER_DIST_M = 60000;
const MIN_RENDER_DIST_M = 20000;
const MAX_RENDER_DIST_M = 160000;
const ISENGARD_HD_RADIUS_M = 6200;

function clampNum(v, lo, hi) {
  return v < lo ? lo : v > hi ? hi : v;
}

function smooth01(a, b, x) {
  const t = clampNum((x - a) / (b - a), 0, 1);
  return t * t * (3 - 2 * t);
}

function hash2D(ix, iz, salt = 0) {
  let h = (Math.imul(ix | 0, 0x1f1f1f1f) ^ Math.imul(iz | 0, 0x6c8e9cf5) ^ salt) | 0;
  h = Math.imul(h ^ (h >>> 16), 0x7feb352d);
  h = Math.imul(h ^ (h >>> 15), 0x846ca68b);
  return ((h ^ (h >>> 16)) >>> 0) / 4294967296;
}

function makeRng(seed) {
  let s = seed >>> 0;
  return () => {
    s = (Math.imul(s, 1664525) + 1013904223) >>> 0;
    return s / 4294967296;
  };
}

/** Convert atlas km coordinates to world meters using W1's atlasToWorld (fallback to WORLD_KM_TO_M). */
function toWorldXZ(ax, az) {
  if (typeof atlasToWorld === 'function') {
    const p = atlasToWorld(ax, az);
    if (Array.isArray(p)) return { x: p[0], z: p[1] };
    if (p && typeof p.x === 'number') return { x: p.x, z: p.z };
  }
  const scale = WORLD_KM_TO_M || 220;
  return { x: ax * scale, z: az * scale };
}

function sampleGroundY(wx, wz, tmp = {}) {
  const s = sampleMiddleEarth(wx, wz, tmp);
  return s && Number.isFinite(s.y) ? s.y : 0;
}

function releaseObjectTree(root) {
  if (!root) return;
  root.removeFromParent();
  root.traverse((obj) => {
    if (obj.geometry && !obj.userData?.sharedGeometry) {
      obj.geometry.dispose();
    }
    if (obj.isInstancedMesh && typeof obj.dispose === 'function') {
      obj.dispose();
    }
    if (obj.material) {
      const mats = Array.isArray(obj.material) ? obj.material : [obj.material];
      for (const m of mats) {
        if (m && !m.userData?.sharedMaterial) m.dispose();
      }
    }
  });
}

// =====================================================================
// SHARED CONTINENTAL ATMOSPHERIC PERSPECTIVE (TSL)
// =====================================================================

/**
 * Computes world-space continental aerial perspective:
 *   - Overcast silver-slate (0x8ea2ab) across Gondor, Rohan, Eriador & Wilderland
 *   - Brooding volcanic crimson-ash (0x4a241c) as positionWorld approaches Mordor
 *   - Keeps Osgiliath (6.2 km from Minas Tirith) crisp in the midground while
 *     Ephel Dúath (22 km), Mount Doom (34.7 km) & Barad-dûr (44.7 km) loom ominously!
 */
function buildContinentalAerialNodes(renderDistU, ENV_U, doomWorldXZ) {
  const mordorCenter = vec2(doomWorldXZ.x + 1800, doomWorldXZ.z + 5200);
  const doomPosXZ = vec2(doomWorldXZ.x, doomWorldXZ.z);
  const distToMordor = length(positionWorld.xz.sub(mordorCenter));
  const eastFactor = smoothstep(float(106000.0), float(124000.0), positionWorld.x)
    .mul(smoothstep(float(18000.0), float(42000.0), positionWorld.z))
    .mul(smoothstep(float(108000.0), float(80000.0), positionWorld.z));
  const mordorField = max(
    smoothstep(float(48000.0), float(18000.0), distToMordor),
    eastFactor.mul(0.88),
  ).clamp(0.0, 1.0);

  const nightU = ENV_U?.nightU ? ENV_U.nightU : float(0.0);
  const skyHaze = ENV_U?.hazeU ? mix(color(0x8ea2ab), ENV_U.hazeU, float(0.32)) : color(0x8ea2ab);
  const normalHorizon = skyHaze.mul(mix(float(1.0), float(0.22), nightU));
  const mordorBase = color(0x4a241c).mul(mix(float(1.0), float(0.55), nightU));

  // Subtle volcanic fire under-glow near Orodruin's caldera
  const doomGlow = smoothstep(float(24000.0), float(2200.0), length(positionWorld.xz.sub(doomPosXZ)));
  const mordorHorizon = mordorBase.add(vec3(0.18, 0.045, 0.012).mul(doomGlow));
  const horizonCol = mix(normalHorizon, mordorHorizon, mordorField);

  const camDist = length(positionWorld.sub(cameraPosition));
  const heightThin = exp(positionWorld.y.max(0.0).div(-4200.0));
  const distNorm = smoothstep(float(4600.0), renderDistU.mul(1.12), camDist).pow(1.15);
  const aerialAmt = distNorm
    .mul(mix(float(0.62), float(1.0), heightThin))
    .mul(mix(float(0.84), float(0.66), mordorField))
    .clamp(0.0, 0.90);

  return { mordorField, horizonCol, aerialAmt, camDist, doomPosXZ, nightU };
}

/**
 * Procedural seamless turbulence DataTexture (shared by Mount Doom lava caldera,
 * 5,500m volcanic ash cloud plume, and Osgiliath war-smoke fallback).
 */
function createVolcanicTurbulenceTex() {
  const n = 128;
  const data = new Uint8Array(n * n * 4);
  const rand = makeRng(73619);
  const grid = Float32Array.from({ length: n * n }, rand);
  const curve = (t) => t * t * (3 - 2 * t);
  const lerp = (a, b, t) => a + (b - a) * t;
  function sampleNoise(x, y, size, offset) {
    const u = (x * size) / n;
    const v = (y * size) / n;
    const i = u | 0;
    const j = v | 0;
    const a = j * n;
    const b = ((j + 1) % size) * n;
    const k = (i + 1) % size;
    const f = curve(u - i);
    return lerp(
      lerp(grid[(a + i + offset) % (n * n)], grid[(a + k + offset) % (n * n)], f),
      lerp(grid[(b + i + offset) % (n * n)], grid[(b + k + offset) % (n * n)], f),
      curve(v - j),
    );
  }
  for (let y = 0, p = 0; y < n; y++) {
    for (let x = 0; x < n; x++, p += 4) {
      let r = 0;
      let g = 0;
      let w = 0.44;
      for (let s = 4; s <= 64; s *= 2, w *= 0.6) {
        r += sampleNoise(x, y, s, 0) * w;
        g += sampleNoise(x, y, s, 64) * w;
      }
      const u = x / 16;
      const v = y / 16;
      let first = 4;
      let second = 4;
      for (let j = (v | 0) - 1; j <= (v | 0) + 1; j++) {
        for (let i = (u | 0) - 1; i <= (u | 0) + 1; i++) {
          const idx = (((j & 7) * 8 + (i & 7)) * 2) % (n * n);
          const dx = i + 0.12 + 0.76 * grid[idx] - u;
          const dy = j + 0.12 + 0.76 * grid[(idx + 1) % (n * n)] - v;
          const d = dx * dx + dy * dy;
          if (d < first) {
            second = first;
            first = d;
          } else if (d < second) {
            second = d;
          }
        }
      }
      data[p] = clampNum(r * 250, 0, 255) | 0;
      data[p + 1] = clampNum(g * 250, 0, 255) | 0;
      data[p + 2] = clampNum((Math.sqrt(second) - Math.sqrt(first)) * 420, 0, 255) | 0;
      data[p + 3] = clampNum(rand() * 255, 0, 255) | 0;
    }
  }
  const tex = new THREE.DataTexture(data, n, n);
  tex.wrapS = tex.wrapT = THREE.RepeatWrapping;
  tex.magFilter = THREE.LinearFilter;
  tex.minFilter = THREE.LinearMipmapLinearFilter;
  tex.generateMipmaps = true;
  tex.needsUpdate = true;
  return tex;
}

// =====================================================================
// 1. HD WEBGPU TSL TRIPLANAR CONTINENT TERRAIN MATERIAL
// =====================================================================

// The low cloud over Isengard. It thins continuously as the camera climbs.
function valleyInversion(camDist) {
  return smoothstep(850, 4200, length(cameraPosition)).oneMinus()
    .mul(smoothstep(680, 4850, camDist)).mul(.48)
    .mul(float(1).sub(smoothstep(240, 1850, positionWorld.y).mul(.53)));
}

// Lifts the canopy colour on the ground to the brightness of the trees on it.
// The ground keeps a little sheen that leaves do not have, so take that off.
const CANOPY_GAIN = 1.28, CANOPY_SHEEN = .021;

function createContinentTerrainMaterial({
  clock, trace,
  alpineAlb,
  alpineNrm,
  earthAlb,
  earthNrm,
  ENV_U,
  renderDistU,
  doomWorldXZ,
  water = null,
  clouds = null,
}) {
  const mat = new THREE.MeshStandardNodeMaterial({
    vertexColors: true,
    roughness: 0.92,
    metalness: 0.0,
    fog: false,
    polygonOffset: true,
    polygonOffsetFactor: 2,
    polygonOffsetUnits: 2,
  });

  const biome = attribute('aBiome', 'vec4');
  const rockW = biome.x.clamp(0.0, 1.0);
  const snowW = biome.y.clamp(0.0, 1.0);
  const ashW = biome.z.clamp(0.0, 1.0);
  const nW = normalWorld.normalize();
  const nAbs = abs(nW);
  const triW0 = max(nAbs.sub(0.22), float(0.001)).pow(4.0);
  const triW = triW0.div(triW0.x.add(triW0.y).add(triW0.z));

  const { horizonCol, aerialAmt, camDist, doomPosXZ, nightU } =
    buildContinentalAerialNodes(renderDistU, ENV_U, doomWorldXZ);

  // Fade fine high-frequency detail by both range and projected metres per pixel.
  const { positionView, normalWorldGeometry: groundN, cameraViewMatrix, transformNormalByViewMatrix } = THREE.TSL;
  const footprint = length(positionView.fwidth());
  const sunDir = ENV_U?.sunDirU ? ENV_U.sunDirU : vec3(-0.34, 0.42, -0.84).normalize();
  const viewDir = normalize(cameraPosition.sub(positionWorld));
  const river = anduinReach({ camDist, footprint, clock, nightU, viewDir, sunDir, sampledWater: biome.w.clamp(0, 1) });
  const waterW = river.water;
  const landW = waterW.oneMinus();
  const microFade = smoothstep(900, 3800, camDist).oneMinus().mul(smoothstep(.48, 2.6, footprint).oneMinus());
  const macroFade = smoothstep(7500, 46000, camDist).oneMinus().mul(smoothstep(18, 105, footprint).oneMinus());
  const steepRock = max(rockW, smoothstep(0.48, 0.82, groundN.y).oneMinus());

  // Bend both texture scales in the same world domain, independent of the camera
  // and the streamed mesh. Angle the coarse tiles away from the fine grain.
  const domain = positionWorld.xz.add(vec2(0.37, -0.61).mul(positionWorld.y));
  const broad = mx_noise_float(domain.mul(0.0024));
  const grain = mx_noise_float(domain.mul(0.0127).add(broad.mul(0.63)));
  const q = positionWorld.add(vec3(broad.mul(29), grain.mul(6), broad.mul(-19).add(grain.mul(7))));
  const rotate = (p, a, b) => vec2(p.x.mul(a).sub(p.y.mul(b)), p.y.mul(a).add(p.x.mul(b)));
  // Project using the unperturbed vertex normals, before normal mapping.
  const axes = varying(triW);
  const stoneUV = q.mul(0.037);
  const soilUV = rotate(q.xz, .081, -.063);

  // Vertical, irregular runnels cut across the larger rock masses. No periodic
  // height term: neighbouring walls need not share a single line of bedding.
  const ridge = (p) => {
    const r = abs(mx_noise_float(p)).oneMinus().max(0);
    return r.mul(r);
  };
  const spur = ridge(q.mul(vec3(0.0048, 0.0032, 0.0048)));
  const gully = ridge(q.mul(vec3(0.023, 0.011, 0.023)).add(vec3(3.1, 0, -5.4)));
  const gullyFade = smoothstep(4, 21, footprint).oneMinus().mul(macroFade);
  const erosion = spur.sub(0.6).mul(macroFade).mul(0.48).add(gully.sub(0.6).mul(gullyFade).mul(0.39));

  // The two sRGB maps decode to mean linear luminances of 0.067 and 0.104.
  // Centre on those measured values so detail can fade to neutral at distance.
  const detail = (rgb, mean) => dot(rgb, vec3(0.24, 0.65, 0.11)).div(mean).sqrt().clamp(0.36, 1.85);
  let granite = float(1);
  if (alpineAlb) {
    const stone = (x, y, z) => texture(alpineAlb, x).rgb.mul(axes.x)
      .add(texture(alpineAlb, y).rgb.mul(axes.y)).add(texture(alpineAlb, z).rgb.mul(axes.z));
    const coarse = (p) => rotate(p, 0.0042, 0.0027);
    const face = stone(coarse(q.zy), coarse(q.xz), coarse(q.xy));
    const chips = stone(stoneUV.zy, stoneUV.xz, stoneUV.xy);
    granite = mix(float(1), detail(face, 0.067), macroFade.mul(0.68))
      .mul(mix(float(1), detail(chips, 0.067), microFade.mul(0.62)));
  }
  // At balcony distance one pixel can cover dozens of metres. The close
  // granite maps then average to grey. Break up whole spurs with longer,
  // vertically stretched strata in world space, fading below two pixels.
  const alpine = smoothstep(320, 1280, positionWorld.y).mul(steepRock)
    .mul(smoothstep(1800, 6800, camDist)).mul(smoothstep(65, 210, footprint).oneMinus());
  const spine = ridge(q.mul(vec3(.0025, .00094, .0027)).add(vec3(4.7, 0, -1.3)));
  const ravine = spine.sub(.58).mul(.84).add(spur.sub(.58).mul(.6).mul(macroFade));
  const mass = ravine.mul(alpine);
  const rockMod = vec3(0.78, 0.82, 0.87).mul(granite).mul(erosion.add(0.92).sub(mass.mul(.65)).max(.32));

  // Preserve the regional vertex palette under cool moss, dry tussock and soil.
  const patch = broad.mul(macroFade).add(grain.mul(gullyFade).mul(0.63));
  const dry = smoothstep(-.92, .92, patch.mul(.47).add(mx_noise_float(domain.mul(.00041)).mul(.84)));
  let earthMod = mix(vec3(0.43, 0.52, 0.78), vec3(0.86, 0.69, 0.91), dry);
  if (earthAlb) {
    const turfUV = rotate(q.xz, .0049, -.0025).add(vec2(erosion.mul(.5), broad.mul(.37)));
    const turf = detail(texture(earthAlb, turfUV).rgb, 0.104);
    const soil = detail(texture(earthAlb, soilUV).rgb, 0.104);
    const turfFade = smoothstep(430, 2150, camDist).oneMinus();
    earthMod = earthMod.mul(mix(float(1), turf, turfFade.mul(.38)))
      .mul(mix(float(1), soil, microFade.mul(0.64)));
  }

  // The vertex tint already contains snow. Reveal dark stone on scoured faces
  // and let cooler, rougher drifts settle on shelves and in sheltered grooves.
  const drift = smoothstep(-0.46, 0.49, patch.sub(erosion.mul(1.3)));
  const shelf = smoothstep(0.52, 0.88, groundN.y.add(drift.sub(0.5).mul(0.19)));
  const scour = smoothstep(0.46, 0.94, groundN.y.sub(ravine.mul(.48)).add(patch.mul(.15)));
  const deposit = mix(shelf, scour, alpine).mul(drift.mul(0.38).add(0.62));
  const snowCover = snowW.mul(deposit);
  const powder = mix(vec3(0.52, 0.61, 0.72), vec3(0.81, 0.85, 0.88), drift)
    .mul(mix(float(1), granite, 0.21));
  const snowMod = mix(rockMod.mul(0.15), powder.mul(float(1).sub(alpine.mul(.22))), deposit);

  // Reorient each map's tangent slopes along its actual projection axes.
  // Project onto the terrain tangent plane so a flat map preserves the mesh normal.
  if (alpineNrm || earthNrm) {
    const slope = (map, p) => texture(map, p).xy.mul(2).sub(1);
    let cliff = vec3(0);
    if (alpineNrm) {
      const x = slope(alpineNrm, stoneUV.zy);
      const y = slope(alpineNrm, stoneUV.xz);
      const z = slope(alpineNrm, stoneUV.xy);
      cliff = vec3(0, x.y, x.x).mul(axes.x).add(vec3(y.x, 0, y.y).mul(axes.y))
        .add(vec3(z.x, z.y, 0).mul(axes.z));
    }
    const soil = earthNrm ? slope(earthNrm, soilUV) : vec2(0);
    const relief = mix(vec3(soil.x, 0, soil.y), cliff, steepRock);
    const tangent = relief.sub(groundN.mul(dot(groundN, relief)));
    const strength = microFade.mul(landW).mul(snowCover.mul(-0.77).add(1));
    mat.normalNode = transformNormalByViewMatrix(groundN.add(tangent.mul(strength)), cameraViewMatrix);
  }

  // Dark volcanic obsidian-basalt on Mount Doom (~92% charred basalt) + razor-thin
  // deep crimson-orange upper-cone fissures & 2 narrow sinuous lava streams (ZERO loud yellow spots!).
  const doomRel = positionWorld.xz.sub(doomPosXZ);
  const doomDist = length(doomRel);
  const doomConeMask = smoothstep(750, 4100, doomDist).oneMinus();
  const doomDir = doomRel.div(doomDist.max(1.0));

  // Upper cone hairline cracks strictly confined to the upper cone & crater rim
  const upperConeZone = smoothstep(420, 1450, doomDist).oneMinus()
    .mul(smoothstep(float(1450.0), float(2150.0), positionWorld.y));
  const calderaBowl = smoothstep(130, 360, doomDist).oneMinus();
  const ridgeCrackA = float(1.0).sub(abs(mx_noise_float(positionWorld.xz.mul(0.0042).add(vec2(clock.mul(0.006), clock.mul(-0.004))))));
  const ridgeCrackB = float(1.0).sub(abs(mx_noise_float(positionWorld.xz.mul(0.0115).sub(vec2(clock.mul(0.008), float(4.2))))));
  const crackBreakup = smoothstep(float(-0.15), float(0.55), mx_noise_float(positionWorld.xz.mul(0.0021).add(vec2(3.1, -1.7))));
  const crackField = ridgeCrackA.mul(0.64).add(ridgeCrackB.mul(0.36)).mul(crackBreakup.mul(0.32).add(0.68));
  const upperCracks = smoothstep(float(0.84), float(0.96), crackField).mul(upperConeZone);

  // Two narrow sinuous lava streams descending the SW and SSE flanks of Orodruin
  const s1Along = dot(doomRel, vec2(-0.74, 0.67));
  const s1Meander = mx_noise_float(vec2(s1Along.mul(0.0021), float(1.7))).mul(185.0)
    .add(mx_noise_float(vec2(s1Along.mul(0.0068), float(9.3))).mul(42.0));
  const s1Lat = dot(doomRel, vec2(-0.67, -0.74)).sub(s1Meander);
  const stream1 = smoothstep(8, 36, abs(s1Lat)).oneMinus()
    .mul(smoothstep(float(210.0), float(430.0), s1Along))
    .mul(smoothstep(1350, 2380, doomDist).oneMinus());

  const s2Along = dot(doomRel, vec2(0.32, 0.95));
  const s2Meander = mx_noise_float(vec2(s2Along.mul(0.0023), float(5.4))).mul(165.0)
    .add(mx_noise_float(vec2(s2Along.mul(0.0072), float(13.1))).mul(38.0));
  const s2Lat = dot(doomRel, vec2(-0.95, 0.32)).sub(s2Meander);
  const stream2 = smoothstep(7, 32, abs(s2Lat)).oneMinus()
    .mul(smoothstep(float(230.0), float(460.0), s2Along))
    .mul(smoothstep(1220, 2080, doomDist).oneMinus());

  const crustFlow = mx_noise_float(positionWorld.xz.mul(0.011).sub(doomDir.mul(clock.mul(0.065)))).mul(0.5).add(0.5);
  const streamHeat = max(stream1, stream2).mul(smoothstep(float(0.26), float(0.82), crustFlow));

  const lavaCore = clamp(upperCracks.mul(0.86).add(streamHeat.mul(0.92)).add(calderaBowl.mul(0.68)), 0.0, 1.0);
  const lavaPulse = sin(clock.mul(1.85).add(positionWorld.x.mul(0.003)).add(positionWorld.z.mul(0.002))).mul(0.14).add(0.90);
  const moltenCol = mix(vec3(0.92, 0.08, 0.008), vec3(1.58, 0.27, 0.02), smoothstep(float(0.38), float(0.96), lavaCore));
  const moltenGlow = moltenCol.mul(lavaCore).mul(lavaPulse);

  // Shimmering specular water across Anduin, seas, and lakes (animated wave ripples!)
  const wFlowA = positionWorld.xz.mul(0.016).add(vec2(clock.mul(0.18), clock.mul(0.42)));
  const wFlowB = positionWorld.xz.mul(0.041).add(vec2(clock.mul(-0.26), clock.mul(0.31)));
  const waveA = sin(wFlowA.x.add(mx_noise_float(wFlowA.mul(0.55)).mul(3.2)));
  const waveB = cos(wFlowB.y.sub(mx_noise_float(wFlowB.mul(0.72)).mul(2.8)));
  const waveVal = waveA.mul(0.55).add(waveB.mul(0.45));
  const rippleN = normalize(vec3(waveA.mul(0.11), float(1.0), waveB.mul(0.11)));
  const halfV = normalize(sunDir.add(viewDir));
  const waterSpec = pow(dot(rippleN, halfV).max(0.0), float(42.0)).mul(0.65);
  const waterFresnel = pow(float(1.0).sub(dot(nW, viewDir).max(0.0)), float(3.2)).mul(0.38);
  const waterShimmer = waterW.mul(
    vec3(0.18, 0.28, 0.34).mul(waterFresnel)
      .add(vec3(0.95, 0.92, 0.82).mul(waterSpec).mul(mix(float(1.0), float(0.18), nightU))),
  );
  const waterMod = vec3(0.86, 0.96, 1.06).mul(waveVal.mul(0.08).add(0.96));

  // Blend biome albedo multipliers (remember vertexColors: true multiplies colorNode * vertexColor!)
  // The column, terrain and route camera use one road. Wear fades
  // through the verge and the trace is only lit while following it.
  const route = roadCoverage(mat, positionWorld.xz);
  const worn = smoothstep(.25, .56, route.add(grain.mul(.08))).mul(landW);
  const soil = vec3(1.31, .83, .58).mul(earthMod.x.add(.32)).mul(grain.mul(.15).add(1));
  // Broken crown shadows and clustered treetops continue beyond the last
  // live stem. Filter each scale independently as the footprint grows.
  const wood = attribute('aCanopy', 'vec4'), cover = wood.w.mul(steepRock.oneMinus()).mul(landW);
  const crowns = mx_noise_float(q.xz.mul(.065)).mul(smoothstep(6, 19, footprint).oneMinus());
  const stands = grain.mul(smoothstep(30, 94, footprint).oneMinus());
  const canopy = broad.mul(.24).add(stands.mul(.37)).add(crowns.mul(.56)).sub(.12);
  const floorMod = earthMod.mul(cover.mul(canopy).add(1).max(.38));
  const landMod = mix(mix(floorMod, rockMod, steepRock), soil, worn.mul(.89));
  const ashBase = mix(landMod, rockMod.mul(vec3(0.68, 0.62, 0.60)), ashW.mul(0.75));
  const ashMod = mix(ashBase, rockMod.mul(vec3(0.36, 0.33, 0.34)), doomConeMask.mul(0.82));
  // Seen from a distance a wood is its crowns, not its floor. The ground takes
  // on their colour where single trees give way to groves, so a wood stays
  // closed between the groves and beyond the last of them.
  const canopyShade = crowns.mul(.55).add(stands.mul(.2)).add(broad.mul(.16)).add(1).max(.22);
  // Closer in it is the floor between the trunks, in the shade of them.
  const beyond = smoothstep(560, 1500, camDist);
  const closed = smoothstep(.06, .62, cover.add(grain.mul(.1)).add(broad.mul(.12))).mul(snowW.oneMinus())
    .mul(mix(.55, 1, beyond));
  const canopyMod = wood.rgb.div(wood.w.max(.01)).mul(CANOPY_GAIN).sub(CANOPY_SHEEN).max(.003).mul(canopyShade).mul(clouds ?? 1).mul(mix(.5, 1, beyond)).div(attribute('color', 'vec3').max(.004));
  const dryMod = mix(mix(ashMod, snowMod, snowW), canopyMod, closed)
    .mul(mix(vec3(1), vec3(.31, .32, .29), river.wet));
  const surfaceMod = mix(dryMod, waterMod.mul(river.reach.oneMinus()), waterW);

  // Subtle directional relief so continental mountain chains read crisply under overcast light
  const dirRelief = clamp(dot(groundN, sunDir).mul(0.28).add(0.86), 0.64, 1.18);
  const litSurface = surfaceMod.mul(mix(dirRelief, float(1.0), waterW.mul(0.7)));

  // Apply continental aerial perspective cleanly: attenuate diffuse by (1 - aerial) and emit horizonCol * aerial
  const haze = max(aerialAmt, varying(valleyInversion(camDist)));
  const hazeKeep = haze.oneMinus();
  mat.colorNode = litSurface.mul(hazeKeep);
  // Fade the guide at ground level and leave water to the stone ford.
  const guide = vec3(.35, .152, .028).mul(trace).mul(smoothstep(.78, .94, route))
    .mul(smoothstep(25, 130, camDist)).mul(landW);
  mat.emissiveNode = moltenGlow.add(mix(waterShimmer, river.radiance.mul(waterW), river.reach)).add(guide).mul(hazeKeep).add(horizonCol.mul(haze));

  // Dynamic PBR roughness & metalness per biome
  const landRough = mix(dry.mul(0.08).add(0.86), erosion.mul(0.15).add(0.82), steepRock);
  const snowRough = mix(mix(landRough, drift.mul(0.17).add(0.75), snowCover), 1, closed);
  const shoreRough = mix(snowRough, .31, river.wet);
  mat.roughnessNode = mix(shoreRough, float(0.14), waterW).clamp(0.12, 0.96);
  mat.metalnessNode = mix(.1, 1, river.reach).mul(waterW);
  // Crowns shade each other and have no sheen of open ground under the sky.
  mat.aoNode = mix(1, .3, closed.mul(landW));

  if (water) {
    // Sierra variant: land shading is unchanged; water emits its own radiance.
    // Black metallic albedo removes the PBR terms on water fragments.
    const sierraWater = sierraContinentWater({ water, waterW, timeU: clock, env: ENV_U });
    mat.name = 'MiddleEarthTerrainSierra';
    mat.colorNode = dryMod.mul(dirRelief).mul(landW).mul(hazeKeep);
    mat.emissiveNode = moltenGlow.add(mix(sierraWater, river.radiance, river.reach.mul(.76)).mul(waterW)).mul(hazeKeep).add(horizonCol.mul(aerialAmt));
    mat.roughnessNode = mix(shoreRough, float(1.0), waterW).clamp(0.12, 1.0);
    mat.metalnessNode = waterW;
  }

  return mat;
}

// =====================================================================
// 2. STREAMED ON-DEMAND HD LANDMARKS
// =====================================================================

function makeLandmarkMaterial({
  baseHex,
  roughness = 0.82,
  metalness = 0.04,
  flatShading = false,
  renderDistU,
  ENV_U,
  doomWorldXZ,
  extraEmissiveNode = null,
  colorModNode = null,
}) {
  const mat = new THREE.MeshStandardNodeMaterial({
    color: baseHex,
    roughness,
    metalness,
    flatShading,
    fog: false,
  });
  const { horizonCol, aerialAmt } = buildContinentalAerialNodes(renderDistU, ENV_U, doomWorldXZ);
  const keep = aerialAmt.oneMinus();
  const baseCol = colorModNode ? color(baseHex).mul(colorModNode) : color(baseHex);
  mat.colorNode = baseCol.mul(keep);
  const em = extraEmissiveNode ? extraEmissiveNode.mul(keep).add(horizonCol.mul(aerialAmt)) : horizonCol.mul(aerialAmt);
  mat.emissiveNode = em;
  return mat;
}

function makeTriplanarStoneMaterial({
  baseHex,
  roughness = 0.86,
  metalness = 0.04,
  alpineAlb = null,
  alpineNrm = null,
  earthAlb = null,
  renderDistU,
  ENV_U,
  doomWorldXZ,
  uvScale = 0.022,
  courseScale = 0.26,
  mortarDepth = 0.36,
  waterlineY = null,
  baseAOY = null,
  sootTint = 0.0,
  extraEmissiveNode = null,
}) {
  const mat = new THREE.MeshStandardNodeMaterial({
    color: baseHex,
    roughness,
    metalness,
    fog: false,
  });

  const { horizonCol, aerialAmt } = buildContinentalAerialNodes(renderDistU, ENV_U, doomWorldXZ);
  const keep = aerialAmt.oneMinus();

  const nW = normalWorld.normalize();
  const nAbs = abs(nW);
  const triW0 = max(nAbs.sub(0.20), float(0.001)).pow(4.0);
  const triW = triW0.div(triW0.x.add(triW0.y).add(triW0.z));
  const wallMask = float(1.0).sub(triW.y).clamp(0.0, 1.0);

  const uvX = positionWorld.zy.mul(uvScale);
  const uvY = positionWorld.xz.mul(uvScale);
  const uvZ = positionWorld.xy.mul(uvScale);

  // World-space triplanar stone albedo (macro + crisp fine masonry grain)
  let stoneMod = mx_noise_float(positionWorld.mul(0.055)).mul(0.16).add(0.94);
  let nrmRelief = float(1.0);
  const sunDir = ENV_U?.sunDirU ? ENV_U.sunDirU : vec3(-0.34, 0.42, -0.84).normalize();

  if (alpineAlb) {
    const albM = texture(alpineAlb, uvX).rgb.mul(triW.x)
      .add(texture(alpineAlb, uvY).rgb.mul(triW.y))
      .add(texture(alpineAlb, uvZ).rgb.mul(triW.z));
    const albF = texture(alpineAlb, uvX.mul(2.8)).rgb.mul(triW.x)
      .add(texture(alpineAlb, uvY.mul(2.8)).rgb.mul(triW.y))
      .add(texture(alpineAlb, uvZ.mul(2.8)).rgb.mul(triW.z));
    const luma = clamp(albM.r.mul(0.58).add(albF.r.mul(0.42)), 0.14, 1.15);
    stoneMod = stoneMod.mul(mix(float(0.68), float(1.30), luma));
  }

  if (alpineNrm) {
    const nX = texture(alpineNrm, uvX.mul(2.1)).rgb.mul(2.0).sub(1.0);
    const nY = texture(alpineNrm, uvY.mul(2.1)).rgb.mul(2.0).sub(1.0);
    const nZ = texture(alpineNrm, uvZ.mul(2.1)).rgb.mul(2.0).sub(1.0);
    const triN = nX.mul(triW.x).add(nY.mul(triW.y)).add(nZ.mul(triW.z));
    nrmRelief = clamp(dot(normalize(nW.add(triN.mul(0.45))), sunDir).mul(0.30).add(0.86), 0.62, 1.24);
  }

  // Procedural ashlar stone block courses & recessed dark mortar lines on vertical walls
  const rowCoord = positionWorld.y.mul(courseScale);
  const courseY = fract(rowCoord);
  const rowIdx = floor(rowCoord);
  const hJoint = smoothstep(float(0.0), float(0.075), courseY)
    .mul(smoothstep(float(1.0), float(0.925), courseY));
  const vCoord = fract(positionWorld.x.add(positionWorld.z).mul(courseScale * 0.68).add(rowIdx.mul(0.5)));
  const vJoint = smoothstep(float(0.0), float(0.065), vCoord)
    .mul(smoothstep(float(1.0), float(0.935), vCoord));
  const blockShade = mx_noise_float(vec3(
    floor(positionWorld.x.add(positionWorld.z).mul(courseScale * 0.68).add(rowIdx.mul(0.5))),
    rowIdx,
    float(3.7),
  )).mul(0.11).add(0.96);
  const jointMask = min(hJoint, vJoint);
  const mortarAO = mix(float(1.0 - mortarDepth), float(1.0), mix(float(1.0), jointMask, wallMask));

  // Vertical rain-streak weathering & crevice dirt AO
  const rainStreak = mx_noise_float(vec3(
    positionWorld.x.mul(0.055),
    positionWorld.y.mul(0.011),
    positionWorld.z.mul(0.055),
  ));
  const weatherAO = clamp(rainStreak.mul(0.24).add(0.88), 0.66, 1.12);

  let colNode = color(baseHex).mul(stoneMod).mul(nrmRelief).mul(mortarAO).mul(blockShade).mul(weatherAO);
  let roughNode = float(roughness).add(float(1.0).sub(jointMask).mul(wallMask).mul(0.08));

  // Optional battle-scorch soot weathering
  if (sootTint > 0) {
    const sootMask = smoothstep(float(0.15), float(0.78), mx_noise_float(positionWorld.mul(0.016))).mul(sootTint);
    colNode = mix(colNode, colNode.mul(vec3(0.44, 0.41, 0.39)), sootMask);
  }

  // Optional ground-base crevice AO (for Helm's Deep walls & gorge buttresses)
  if (baseAOY !== null) {
    const baseDark = smoothstep(float(baseAOY + 26.0), float(baseAOY - 4.0), positionWorld.y);
    colNode = colNode.mul(mix(float(1.0), float(0.62), baseDark));
  }

  // Optional mossy wet Anduin waterline (for Osgiliath bridge piers & river quays!)
  if (waterlineY !== null) {
    const mossNoise = mx_noise_float(positionWorld.mul(0.048)).mul(0.45).add(0.62);
    const mossBand = smoothstep(float(waterlineY + 18.0), float(waterlineY - 1.5), positionWorld.y)
      .mul(mossNoise).clamp(0.0, 1.0);
    const wetBand = smoothstep(float(waterlineY + 6.5), float(waterlineY - 1.5), positionWorld.y).clamp(0.0, 1.0);
    let mossCol = color(0x2d3f23);
    if (earthAlb) {
      const eTri = texture(earthAlb, uvX.mul(1.6)).rgb.mul(triW.x)
        .add(texture(earthAlb, uvY.mul(1.6)).rgb.mul(triW.y))
        .add(texture(earthAlb, uvZ.mul(1.6)).rgb.mul(triW.z));
      mossCol = mossCol.mul(eTri.g.mul(0.7).add(0.65));
    }
    colNode = mix(colNode, mossCol, mossBand.mul(0.78));
    colNode = colNode.mul(mix(float(1.0), float(0.58), wetBand));
    roughNode = mix(roughNode, float(0.32), wetBand);
  }

  mat.colorNode = colNode.mul(keep);
  mat.roughnessNode = roughNode.clamp(0.24, 0.96);
  mat.emissiveNode = extraEmissiveNode
    ? extraEmissiveNode.mul(keep).add(horizonCol.mul(aerialAmt))
    : horizonCol.mul(aerialAmt);
  return mat;
}

function addLocalPart(list, geo, lx, ly, lz, lrx, lry, lrz, wx, wy, wz, groupYaw = 0) {
  if (lrx) geo.rotateX(lrx);
  if (lry) geo.rotateY(lry);
  if (lrz) geo.rotateZ(lrz);
  geo.translate(lx, ly, lz);
  if (groupYaw) geo.rotateY(groupYaw);
  geo.translate(wx, wy, wz);
  list.push(geo);
}

/** Add a pointed Gothic stone archway (intact or battle-shattered) oriented around Y by groupYaw. */
function addGothicArchway(list, wx, wy, wz, span, height, thickness, groupYaw, broken = 0) {
  const pierW = mMax(3.6, span * 0.22);
  const embed = 12;
  const springH = height * 0.58;
  const halfSpan = span * 0.5;
  const archRise = height - springH;
  const haunchLen = hypot(halfSpan - pierW * 0.35, archRise) * 0.82;
  const haunchTilt = Math.atan2(halfSpan - pierW * 0.35, archRise);
  const haunchThick = mMax(3.2, span * 0.16);

  // Left & right piers embedded deep below ground
  addLocalPart(list, new THREE.BoxGeometry(pierW, springH + embed, thickness),
    -halfSpan + pierW * 0.5, (springH - embed) * 0.5, 0, 0, 0, 0, wx, wy, wz, groupYaw);
  addLocalPart(list, new THREE.BoxGeometry(pierW, (broken === 2 ? springH * 0.72 : springH) + embed, thickness),
    halfSpan - pierW * 0.5, ((broken === 2 ? springH * 0.72 : springH) - embed) * 0.5, 0, 0, 0, 0, wx, wy, wz, groupYaw);

  // Stepped stone pier capitals
  addLocalPart(list, new THREE.BoxGeometry(pierW * 1.24, 3.0, thickness * 1.18),
    -halfSpan + pierW * 0.5, springH, 0, 0, 0, 0, wx, wy, wz, groupYaw);
  if (broken !== 2) {
    addLocalPart(list, new THREE.BoxGeometry(pierW * 1.24, 3.0, thickness * 1.18),
      halfSpan - pierW * 0.5, springH, 0, 0, 0, 0, wx, wy, wz, groupYaw);
  }

  // Left pointed Gothic arch voussoir rib
  addLocalPart(list, new THREE.BoxGeometry(haunchThick, haunchLen, thickness * 0.94),
    -halfSpan * 0.44, springH + archRise * 0.46, 0, 0, 0, -haunchTilt, wx, wy, wz, groupYaw);

  // Right pointed Gothic arch voussoir rib (broken === 1 leaves jagged stub; broken === 0 closes full pointed Gothic arch)
  if (broken === 0) {
    addLocalPart(list, new THREE.BoxGeometry(haunchThick, haunchLen, thickness * 0.94),
      halfSpan * 0.44, springH + archRise * 0.46, 0, 0, 0, haunchTilt, wx, wy, wz, groupYaw);
    // Spandrel cornice & crenellated parapet merlons
    addLocalPart(list, new THREE.BoxGeometry(span, 4.2, thickness * 1.06),
      0, height + 1.6, 0, 0, 0, 0, wx, wy, wz, groupYaw);
    const merlons = mMax(3, mFloor(span / 8));
    for (let m = 0; m < merlons; m++) {
      const mx = -halfSpan + pierW * 0.5 + ((span - pierW) * m) / mMax(1, merlons - 1);
      addLocalPart(list, new THREE.BoxGeometry(3.4, 4.2, thickness * 0.42),
        mx, height + 5.2, thickness * 0.30, 0, 0, 0, wx, wy, wz, groupYaw);
    }
  } else if (broken === 1) {
    addLocalPart(list, new THREE.BoxGeometry(haunchThick, haunchLen * 0.52, thickness * 0.92),
      halfSpan * 0.58, springH + archRise * 0.22, 0, 0, 0, haunchTilt, wx, wy, wz, groupYaw);
  }
}

/** Add crenellated parapet wall + merlons along a straight horizontal local-X segment. */
function addCrenellatedWall(list, wx, wy, wz, len, height, thickness, groupYaw, embed = 14, gapSeed = 0) {
  addLocalPart(list, new THREE.BoxGeometry(len, height + embed, thickness),
    0, (height - embed) * 0.5, 0, 0, 0, 0, wx, wy, wz, groupYaw);
  const merlonStep = 7.5;
  const count = mMax(2, mFloor(len / merlonStep));
  for (let i = 0; i < count; i++) {
    if (gapSeed > 0 && hash2D(i, gapSeed, 41) < 0.24) continue;
    const mx = -len * 0.5 + (i + 0.5) * (len / count);
    addLocalPart(list, new THREE.BoxGeometry(3.6, 4.6, thickness * 0.42),
      mx, height + 2.2, -thickness * 0.30, 0, 0, 0, wx, wy, wz, groupYaw);
  }
}

/** Merge an array of positioned Box/Cylinder/Cone geometries into a single low-draw-call BufferGeometry. */
function mergeSimpleGeometries(parts) {
  let totalVerts = 0;
  let totalIdx = 0;
  for (const g of parts) {
    totalVerts += g.attributes.position.count;
    totalIdx += g.index ? g.index.count : g.attributes.position.count;
  }
  const pos = new Float32Array(totalVerts * 3);
  const nrm = new Float32Array(totalVerts * 3);
  const idx = new Uint32Array(totalIdx);
  let vOff = 0;
  let iOff = 0;
  for (const g of parts) {
    const p = g.attributes.position;
    const n = g.attributes.normal;
    pos.set(p.array, vOff * 3);
    if (n) nrm.set(n.array, vOff * 3);
    if (g.index) {
      const gi = g.index.array;
      for (let i = 0; i < gi.length; i++) idx[iOff + i] = gi[i] + vOff;
      iOff += gi.length;
    } else {
      for (let i = 0; i < p.count; i++) idx[iOff + i] = vOff + i;
      iOff += p.count;
    }
    vOff += p.count;
    g.dispose();
  }
  const out = new THREE.BufferGeometry();
  out.setAttribute('position', new THREE.BufferAttribute(pos, 3));
  out.setAttribute('normal', new THREE.BufferAttribute(nrm, 3));
  out.setIndex(new THREE.BufferAttribute(idx, 1));
  out.computeBoundingSphere();
  return out;
}

function addPart(list, geo, x, y, z, rx = 0, ry = 0, rz = 0) {
  if (rx) geo.rotateX(rx);
  if (ry) geo.rotateY(ry);
  if (rz) geo.rotateZ(rz);
  geo.translate(x, y, z);
  list.push(geo);
}

/** 2a. Minas Tirith (minas.dat scaled ~360m tall x ~680m wide, facing east + Rammas Echor wall) */
async function buildMinasTirithLandmark({ signal, clock, alpineAlb, alpineNrm, ENV_U, renderDistU, doomWorldXZ, posXZ }) {
  const geo = await loadAtlasGeometry('minas', signal);
  if (signal.aborted) {
    geo.dispose();
    return null;
  }

  const root = new THREE.Group();
  root.name = 'Landmark_MinasTirith';
  const baseY = sampleGroundY(posXZ.x, posXZ.z);
  root.position.set(posXZ.x, baseY - 12, posXZ.z);

  const { horizonCol, aerialAmt, nightU } = buildContinentalAerialNodes(renderDistU, ENV_U, doomWorldXZ);
  const keep = aerialAmt.oneMinus();

  // Carved warm white Gondor limestone PBR + weathered triplanar stone grain + Mindolluin rock back + city-tier lights
  const stoneMat = new THREE.MeshStandardNodeMaterial({
    roughness: 0.78,
    metalness: 0.04,
    fog: false,
  });

  const nW = normalWorld.normalize();
  const nAbs = abs(nW);
  const triW0 = max(nAbs.sub(0.22), float(0.001)).pow(4.0);
  const triW = triW0.div(triW0.x.add(triW0.y).add(triW0.z));
  let stoneGrain = mx_noise_float(positionWorld.mul(0.042)).mul(0.14).add(0.95);
  if (alpineAlb) {
    const sX = texture(alpineAlb, positionWorld.zy.mul(0.012)).r;
    const sY = texture(alpineAlb, positionWorld.xz.mul(0.012)).r;
    const sZ = texture(alpineAlb, positionWorld.xy.mul(0.012)).r;
    const triS = sX.mul(triW.x).add(sY.mul(triW.y)).add(sZ.mul(triW.z));
    stoneGrain = stoneGrain.mul(mix(float(0.84), float(1.16), triS));
  }

  // Dark weathered Mindolluin rock spur on back (-Z local) vs gleaming white carved limestone tiers (+Z local)
  const backRock = smoothstep(float(-0.18), float(-0.46), positionLocal.z)
    .mul(smoothstep(float(0.12), float(0.55), positionLocal.y));
  const limestone = color(0xdfd5c2).mul(stoneGrain);
  const mindolluinRock = color(0x4b4c4e).mul(stoneGrain.mul(0.92));
  const cityCol = mix(limestone, mindolluinRock, backRock.mul(0.72));

  // Warm beacon / torch city-tier windows across the 7 rings
  const tierBand = smoothstep(float(0.62), float(0.96), sin(positionLocal.y.mul(44.0)).mul(0.5).add(0.5));
  const windowNoise = smoothstep(float(0.54), float(0.88), mx_noise_float(positionLocal.mul(vec3(78.0, 96.0, 78.0))));
  const cityMask = smoothstep(float(0.06), float(0.16), positionLocal.y)
    .mul(smoothstep(float(0.92), float(0.76), positionLocal.y))
    .mul(backRock.oneMinus());
  const flicker = sin(clock.mul(3.4).add(positionLocal.x.mul(35.0))).mul(0.14).add(0.92);
  const windowEmissive = vec3(1.55, 0.88, 0.28)
    .mul(tierBand).mul(windowNoise).mul(cityMask).mul(flicker)
    .mul(mix(float(0.32), float(1.45), nightU));

  // Bright White Tree Citadel glow at the 7th tier crown
  const citadelMask = smoothstep(float(0.86), float(0.985), positionLocal.y)
    .mul(smoothstep(float(0.28), float(0.04), length(positionLocal.xz.sub(vec2(0.04, -0.05)))));
  const citadelGlow = vec3(1.15, 1.18, 1.24).mul(citadelMask).mul(mix(float(0.45), float(1.15), nightU));

  stoneMat.colorNode = cityCol.mul(keep);
  stoneMat.emissiveNode = windowEmissive.add(citadelGlow).mul(keep).add(horizonCol.mul(aerialAmt));

  const cityMesh = new THREE.Mesh(geo, stoneMat);
  cityMesh.name = 'MinasTirith_City';
  // True cinema proportions: ~360 m tall x ~680 m wide, prow (+Z local) oriented facing east toward Osgiliath & Mordor!
  cityMesh.scale.set(648, 360, 575);
  cityMesh.rotation.y = 1.62;
  cityMesh.castShadow = true;
  cityMesh.receiveShadow = true;
  root.add(cityMesh);

  // White Tree Citadel beacon sprite at the apex (strict circular edge fade + smooth Gaussian)
  const beaconMat = new THREE.SpriteNodeMaterial({
    transparent: true,
    depthWrite: false,
    fog: false,
    blending: THREE.AdditiveBlending,
  });
  const bP = uv().sub(0.5);
  const bEdge = smoothstep(float(0.49), float(0.14), length(bP));
  const bGlow = exp(dot(bP, bP).mul(-8.5)).mul(bEdge).mul(bEdge);
  const bPulse = sin(clock.mul(1.8)).mul(0.12).add(0.92);
  beaconMat.colorNode = vec4(vec3(1.25, 0.95, 0.52).mul(bPulse).mul(bEdge), bGlow.mul(0.46));
  const citadelSprite = new THREE.Mesh(new THREE.PlaneGeometry(1, 1), beaconMat);
  citadelSprite.scale.set(22, 22, 1);
  citadelSprite.position.set(16, 362, -10);
  citadelSprite.renderOrder = 3;
  root.add(citadelSprite);

  // Outer Rammas Echor stone wall sweeping across the green Pelennor Fields
  const wallParts = [];
  const wallRadius = 1520;
  const segCount = 30;
  const startAngle = -1.28; // -73 deg from East (+X)
  const endAngle = 1.28;    // +73 deg from East (+X)
  for (let i = 0; i < segCount; i++) {
    const t0 = i / segCount;
    const t1 = (i + 1) / segCount;
    const a0 = startAngle + (endAngle - startAngle) * t0;
    const a1 = startAngle + (endAngle - startAngle) * t1;
    const am = (a0 + a1) * 0.5;
    const x0 = mCos(a0) * wallRadius;
    const z0 = mSin(a0) * wallRadius;
    const x1 = mCos(a1) * wallRadius;
    const z1 = mSin(a1) * wallRadius;
    const mx = (x0 + x1) * 0.5;
    const mz = (z0 + z1) * 0.5;
    const segLen = hypot(x1 - x0, z1 - z0) + 6;
    const yaw = Math.atan2(z1 - z0, x1 - x0);
    const localY = sampleGroundY(posXZ.x + mx, posXZ.z + mz) - (baseY - 12);
    // Leave main causeway breach at the center east gate (facing Osgiliath)
    const isCausewayGate = i === Math.floor(segCount / 2);
    if (!isCausewayGate) {
      addPart(wallParts, new THREE.BoxGeometry(segLen, 36, 12), mx, localY + 8, mz, 0, -yaw, 0);
    }
    // Watch-bastions every 3rd segment & twin gate towers flanking the Causeway Forts
    if (i % 3 === 0 || isCausewayGate || i === Math.floor(segCount / 2) + 1) {
      const towerH = isCausewayGate || i === Math.floor(segCount / 2) + 1 ? 64 : 48;
      const towerW = isCausewayGate || i === Math.floor(segCount / 2) + 1 ? 26 : 18;
      const gy = sampleGroundY(posXZ.x + x0, posXZ.z + z0) - (baseY - 12);
      addPart(wallParts, new THREE.BoxGeometry(towerW, towerH, towerW), x0, gy + towerH * 0.35, z0, 0, -am, 0);
    }
  }
  const rammasGeo = mergeSimpleGeometries(wallParts);
  const rammasMat = makeTriplanarStoneMaterial({
    baseHex: 0xc9c0ae,
    roughness: 0.85,
    alpineAlb,
    alpineNrm,
    renderDistU,
    ENV_U,
    doomWorldXZ,
    uvScale: 0.020,
    courseScale: 0.24,
  });
  const rammasMesh = new THREE.Mesh(rammasGeo, rammasMat);
  rammasMesh.name = 'MinasTirith_RammasEchor';
  rammasMesh.receiveShadow = true;
  root.add(rammasMesh);

  return root;
}

/** 2b. Osgiliath — textured weathered Gondor ruins spanning BOTH banks of the ~320m River Anduin */
function buildOsgiliathLandmark({ clock, smokeTex, alpineAlb, alpineNrm, earthAlb, ENV_U, renderDistU, doomWorldXZ, posXZ }) {
  const root = new THREE.Group();
  root.name = 'Landmark_Osgiliath';

  // Exact Anduin channel basis at Osgiliath (matching middleEarthTerrain.mjs):
  //   - Cross-river West -> East unit vector: (0.7729, -0.6345)
  //   - Downstream river tangent:             (0.6345,  0.7729)
  //   - Channel half-width = 160m (320m wide shimmering Anduin!)
  const { eastX: crossX, eastZ: crossZ } = LANDMARK_TERRACES.osgiliath;
  const tangX = -crossZ;
  const tangZ = crossX;
  const bridgeYaw = Math.atan2(crossZ, crossX); // angle of +X local -> cross-river vector
  const riverYaw = -bridgeYaw;
  const toRiverFrame = (uCross, vAlong) => [
    uCross * crossX + vAlong * tangX,
    uCross * crossZ + vAlong * tangZ,
  ];

  // Anchor group Y to the carved dry west-bank terrace height; water sits ~7m below bank terrace
  const [wbX, wbZ] = toRiverFrame(-220, 0);
  const baseY = sampleGroundY(posXZ.x + wbX, posXZ.z + wbZ);
  const waterY = sampleGroundY(posXZ.x, posXZ.z);
  const waterlineWorldY = mMin(waterY, baseY - 6.0);
  root.position.set(posXZ.x, baseY, posXZ.z);

  const rand = makeRng(491274);
  const stoneParts = [];
  const darkRuinsParts = [];
  const rubbleParts = [];

  // 1. Great Arched Gothic Stone Bridge spanning 400m across the 320m Anduin
  const { span: spanLen, piers: pierCount, pierWidth, cutwaterOffset } = bridge;
  const bayLen = spanLen / (pierCount - 1);
  for (let i = 0; i < pierCount; i++) {
    const u = -spanLen * 0.5 + i * bayLen;
    const [bx, bz] = toRiverFrame(u, 0);
    const pierH = i === 3 ? 38 : 42;
    // Deep masonry pier plunging into the river bed (mossy waterline wraps around pier!)
    addLocalPart(stoneParts, new THREE.BoxGeometry(pierWidth, pierH, 26), 0, pierH * 0.30 - 15, 0, 0, 0, 0, bx, 0, bz, riverYaw);
    // Pointed upstream & downstream stone cutwater prows
    addLocalPart(darkRuinsParts, new THREE.CylinderGeometry(9.5, 12.5, pierH * 0.82, 4),
      0, pierH * 0.20 - 14, -cutwaterOffset, 0, PI / 4, 0, bx, 0, bz, riverYaw);
    addLocalPart(darkRuinsParts, new THREE.CylinderGeometry(9.5, 12.5, pierH * 0.82, 4),
      0, pierH * 0.20 - 14, cutwaterOffset, 0, PI / 4, 0, bx, 0, bz, riverYaw);
    // Pier capital cornice
    addLocalPart(stoneParts, new THREE.BoxGeometry(18.5, 3.2, 30), 0, 14.5, 0, 0, 0, 0, bx, 0, bz, riverYaw);

    if (i < pierCount - 1) {
      const nextU = -spanLen * 0.5 + (i + 1) * bayLen;
      const midU = (u + nextU) * 0.5;
      const [ax, az] = toRiverFrame(midU, 0);
      const isCentralBreach = i === 2;
      if (isCentralBreach) {
        // Shattered central Gothic arch stubs jutting over the breached span!
        addLocalPart(stoneParts, new THREE.BoxGeometry(bayLen * 0.34, 7.2, 22),
          -bayLen * 0.32, 16.5, 0, 0, 0, 0.24, ax, 0, az, riverYaw);
        addLocalPart(darkRuinsParts, new THREE.BoxGeometry(bayLen * 0.28, 6.4, 21),
          bayLen * 0.34, 15.8, 0, 0, 0, -0.28, ax, 0, az, riverYaw);
        // Broken parapet fragments on the breach edges
        addLocalPart(stoneParts, new THREE.BoxGeometry(14, 5.2, 2.8),
          -bayLen * 0.36, 21.5, -9.8, 0, 0, 0.12, ax, 0, az, riverYaw);
        addLocalPart(stoneParts, new THREE.BoxGeometry(12, 4.8, 2.8),
          bayLen * 0.36, 20.8, 9.8, 0, 0, -0.14, ax, 0, az, riverYaw);
      } else {
        // Pointed Gothic vaulted arch ribs beneath the roadway deck
        addLocalPart(stoneParts, new THREE.BoxGeometry(bayLen * 0.54, 6.2, 21.5),
          -bayLen * 0.23, 14.2, 0, 0, 0, 0.34, ax, 0, az, riverYaw);
        addLocalPart(stoneParts, new THREE.BoxGeometry(bayLen * 0.54, 6.2, 21.5),
          bayLen * 0.23, 14.2, 0, 0, 0, -0.34, ax, 0, az, riverYaw);
        // Bridge deck & stepped stone cornice
        const deckY = i === 3 ? 19.2 : 20.6;
        addLocalPart(stoneParts, new THREE.BoxGeometry(bayLen + 4, 5.6, 22.5),
          0, deckY, 0, 0, 0, 0, ax, 0, az, riverYaw);
        // Crenellated bridge parapets & merlons along BOTH upstream & downstream edges
        for (const pSide of [-1, 1]) {
          addLocalPart(stoneParts, new THREE.BoxGeometry(bayLen + 2, 3.2, 2.4),
            0, deckY + 4.0, pSide * 10.2, 0, 0, 0, ax, 0, az, riverYaw);
          for (let m = 0; m < 6; m++) {
            if (hash2D(i * 11 + m, pSide + 3, 19) < 0.26) continue;
            const mu = -bayLen * 0.42 + (m / 5) * bayLen * 0.84;
            addLocalPart(stoneParts, new THREE.BoxGeometry(4.2, 3.8, 2.6),
              mu, deckY + 7.0, pSide * 10.2, 0, 0, 0, ax, 0, az, riverYaw);
          }
        }
      }
    }
  }

  // 2. Twin Fortified Bridgehead Gatehouses (recessed Gothic portals + crenellated flanking towers)
  for (const side of [-1, 1]) {
    const [gx, gz] = toRiverFrame(side * 218, 0);
    const gy = sampleGroundY(posXZ.x + gx, posXZ.z + gz) - baseY;
    // Recessed Gothic portal framing the bridge entrance
    addGothicArchway(stoneParts, gx, gy, gz, 38, 44, 34, riverYaw + PI / 2, side === 1 ? 1 : 0);
    // Gatehouse upper barbican & crenellated machicolations
    addLocalPart(stoneParts, new THREE.BoxGeometry(36, 26, 48), 0, 44, 0, 0, 0, 0, gx, gy, gz, riverYaw);
    addLocalPart(darkRuinsParts, new THREE.BoxGeometry(40, 4.5, 52), 0, 58, 0, 0, 0, 0, gx, gy, gz, riverYaw);
    for (let m = -3; m <= 3; m++) {
      if (side === 1 && m === 1) continue;
      addLocalPart(stoneParts, new THREE.BoxGeometry(5.2, 6.0, 4.4), 16 * -side, 63, m * 7.2, 0, 0, 0, gx, gy, gz, riverYaw);
    }
    // Flanking octagonal bridgehead towers with crenellated crowns
    for (const ts of [-1, 1]) {
      const [tx, tz] = toRiverFrame(side * 224, ts * 29);
      const tH = ts < 0 ? 92 : 84;
      addPart(stoneParts, new THREE.CylinderGeometry(11.5, 15.2, tH + 14, 10), tx, gy + tH * 0.5 - 7, tz);
      addPart(darkRuinsParts, new THREE.CylinderGeometry(13.8, 12.2, 6, 10), tx, gy + tH - 2, tz);
      for (let k = 0; k < 8; k++) {
        if (side === 1 && k % 3 === 0) continue;
        const a = (k / 8) * PI * 2;
        addPart(stoneParts, new THREE.BoxGeometry(4.2, 5.8, 3.6), tx + mCos(a) * 11.8, gy + tH + 3.5, tz + mSin(a) * 11.8, 0, -a, 0);
      }
    }
  }

  // 3. Ruined Dome of Stars (grand fractured Gondor rotunda with fluted pilasters & Gothic gallery)
  const [dx, dz] = toRiverFrame(-270, -118);
  const domeGround = sampleGroundY(posXZ.x + dx, posXZ.z + dz) - baseY;
  // Stepped circular plinth & main rotunda drum
  addPart(darkRuinsParts, new THREE.CylinderGeometry(64, 70, 14, 16), dx, domeGround + 1, dz);
  addPart(stoneParts, new THREE.CylinderGeometry(54, 58, 46, 16), dx, domeGround + 26, dz);
  // 12 radial buttress pilasters & Gothic gallery ring
  for (let i = 0; i < 12; i++) {
    const a = (i / 12) * PI * 2;
    const px = dx + mCos(a) * 57;
    const pz = dz + mSin(a) * 57;
    addPart(stoneParts, new THREE.BoxGeometry(7.5, 52, 8.5), px, domeGround + 26, pz, 0, -a, 0);
    if (i < 9) {
      addPart(stoneParts, new THREE.BoxGeometry(6.5, 6.2, 4.5), dx + mCos(a) * 54, domeGround + 52, dz + mSin(a) * 54, 0, -a, 0);
    }
  }
  // Fractured ribbed half-dome shell
  addPart(stoneParts, new THREE.SphereGeometry(52, 16, 10, 0, PI * 1.38, 0, PI * 0.52), dx, domeGround + 48, dz, 0, 0.72, 0);
  // Adjacent shattered Star-Spire bell tower
  const [stx, stz] = toRiverFrame(-324, -84);
  addPart(darkRuinsParts, new THREE.CylinderGeometry(15.5, 20.5, 104, 12), stx, domeGround + 44, stz);
  addPart(stoneParts, new THREE.CylinderGeometry(18.2, 16.5, 6, 12), stx, domeGround + 92, stz);
  for (let k = 0; k < 6; k++) {
    const a = (k / 8) * PI * 2 + 0.4;
    addPart(stoneParts, new THREE.BoxGeometry(5.0, 8.5, 4.0), stx + mCos(a) * 15.5, domeGround + 98, stz + mSin(a) * 15.5, 0, -a, 0);
  }

  // 4. River Quay Walls with Crenellated Parapets, Buttresses & Stone Steps along BOTH banks
  for (const side of [-1, 1]) {
    for (let k = -4; k <= 4; k++) {
      if (k === 0) continue;
      const [qx, qz] = toRiverFrame(side * (182 + rand() * 8), k * 108);
      const qy = sampleGroundY(posXZ.x + qx, posXZ.z + qz) - baseY;
      addCrenellatedWall(stoneParts, qx, qy + 4, qz, 104, 14, 18, riverYaw + PI / 2, 18, (side + 2) * 10 + k + 5);
      // River-facing buttress piers descending into the mossy water's edge
      const [bpx, bpz] = toRiverFrame(side * 172, k * 108);
      addLocalPart(darkRuinsParts, new THREE.BoxGeometry(10, 26, 14), 0, 0, 0, 0, 0, 0, bpx, qy - 2, bpz, riverYaw);
    }
  }

  // 5. Standalone Broken Gothic Archways & Ruined Viaduct Colonnades lining the city boulevards
  for (let i = 0; i < 16; i++) {
    const side = i < 9 ? -1 : 1;
    const bankDist = 212 + (i % 4) * 68 + rand() * 32;
    const along = (i % 2 === 0 ? 1 : -1) * (68 + ((i * 73) % 360));
    const [ax, az] = toRiverFrame(side * bankDist, along);
    const ay = sampleGroundY(posXZ.x + ax, posXZ.z + az) - baseY;
    const archSpan = 22 + rand() * 16;
    const archH = 26 + rand() * 20;
    const brokenMode = i % 3; // 0: intact crenellated Gothic arch, 1: half-shattered arch, 2: broken pier + stub
    const yaw = riverYaw + (i % 2 === 0 ? 0 : PI / 2) + (rand() - 0.5) * 0.22;
    addGothicArchway(i % 3 === 1 ? darkRuinsParts : stoneParts, ax, ay, az, archSpan, archH, 8.5 + rand() * 4, yaw, brokenMode);
  }

  // 6. Crumbling Gondor Towers, Buttressed Halls & Crenellated Ruin Walls on Both Banks
  for (let i = 0; i < 46; i++) {
    const side = i < 25 ? -1 : 1;
    const bankDist = 215 + rand() * 335;
    const alongRiver = (rand() - 0.5) * 980;
    const [rx, rz] = toRiverFrame(side * bankDist, alongRiver);
    const ry = sampleGroundY(posXZ.x + rx, posXZ.z + rz) - baseY;
    const yaw = riverYaw + (rand() < 0.65 ? (rand() < 0.5 ? 0 : PI / 2) : rand() * PI);
    const isTower = rand() < 0.34;
    const bucket = rand() < 0.38 ? darkRuinsParts : stoneParts;
    if (isTower) {
      const r = 10 + rand() * 11;
      const h = 44 + rand() * 58;
      addPart(bucket, new THREE.CylinderGeometry(r * 0.84, r * 1.08, h + 14, 10), rx, ry + h * 0.5 - 7, rz, 0, yaw, (rand() - 0.5) * 0.04);
      // Stepped crown & jagged broken battlements
      addPart(darkRuinsParts, new THREE.CylinderGeometry(r * 0.96, r * 0.86, 4.5, 10), rx, ry + h - 2, rz);
      for (let m = 0; m < 6; m++) {
        if (rand() < 0.35) continue;
        const a = (m / 6) * PI * 2 + yaw;
        addPart(bucket, new THREE.BoxGeometry(4.2, 5.6, 3.6), rx + mCos(a) * r * 0.82, ry + h + 2.5, rz + mSin(a) * r * 0.82, 0, -a, 0);
      }
    } else {
      const w = 24 + rand() * 40;
      const d = 18 + rand() * 32;
      const h = 18 + rand() * 30;
      // Hollowed ruined hall: front & back crenellated walls + corner buttresses
      addCrenellatedWall(bucket, rx, ry, rz, w, h, mMin(d * 0.34, 9.5), yaw, 12, i + 1);
      addLocalPart(bucket, new THREE.BoxGeometry(w * 0.72, h * 0.78 + 10, mMin(d * 0.32, 8.5)),
        w * 0.12, (h * 0.78 - 10) * 0.5, d * 0.48, 0, 0, 0, rx, ry, rz, yaw);
      addLocalPart(darkRuinsParts, new THREE.BoxGeometry(7.5, h * 0.92 + 10, d * 0.62),
        -w * 0.48, (h * 0.92 - 10) * 0.5, d * 0.24, 0, 0, 0, rx, ry, rz, yaw);
    }
  }

  // 7. Fallen Stone Rubble Piles & Tumbled Column Drums (around bridgeheads, Dome of Stars & ruins)
  for (let i = 0; i < 68; i++) {
    const side = i < 40 ? -1 : 1;
    const isNearBridge = i < 18;
    const bankDist = isNearBridge ? 178 + rand() * 95 : 192 + rand() * 340;
    const along = isNearBridge ? (rand() - 0.5) * 180 : (rand() - 0.5) * 860;
    const [rx, rz] = toRiverFrame(side * bankDist, along);
    const ry = sampleGroundY(posXZ.x + rx, posXZ.z + rz) - baseY;
    const rScale = 4.2 + rand() * 9.5;
    if (i % 4 === 0) {
      // Tumbled broken stone column drum
      addPart(rubbleParts, new THREE.CylinderGeometry(rScale * 0.42, rScale * 0.46, rScale * 1.9, 8),
        rx, ry + rScale * 0.25, rz, PI * 0.44 + (rand() - 0.5) * 0.3, rand() * PI, (rand() - 0.5) * 0.4);
    } else if (i % 3 === 0) {
      // Fallen rectangular ashlar masonry slab
      addPart(rubbleParts, new THREE.BoxGeometry(rScale * 1.6, rScale * 0.85, rScale * 1.2),
        rx, ry + rScale * 0.22, rz, (rand() - 0.5) * 0.45, rand() * PI, (rand() - 0.5) * 0.45);
    } else {
      // Crumbled stone scree mound
      addPart(rubbleParts, new THREE.DodecahedronGeometry(rScale, 0),
        rx, ry + rScale * 0.18, rz, rand() * PI, rand() * PI, rand() * PI);
    }
  }

  const paleMat = makeTriplanarStoneMaterial({
    baseHex: 0xc6beac,
    roughness: 0.86,
    alpineAlb,
    alpineNrm,
    earthAlb,
    renderDistU,
    ENV_U,
    doomWorldXZ,
    uvScale: 0.022,
    courseScale: 0.28,
    mortarDepth: 0.38,
    waterlineY: waterlineWorldY,
    sootTint: 0.18,
  });
  const sootMat = makeTriplanarStoneMaterial({
    baseHex: 0x706a61,
    roughness: 0.90,
    alpineAlb,
    alpineNrm,
    earthAlb,
    renderDistU,
    ENV_U,
    doomWorldXZ,
    uvScale: 0.025,
    courseScale: 0.26,
    mortarDepth: 0.42,
    waterlineY: waterlineWorldY,
    sootTint: 0.42,
  });
  const rubbleMat = makeTriplanarStoneMaterial({
    baseHex: 0x948d7e,
    roughness: 0.92,
    alpineAlb,
    alpineNrm,
    earthAlb,
    renderDistU,
    ENV_U,
    doomWorldXZ,
    uvScale: 0.036,
    courseScale: 0.12,
    mortarDepth: 0.14,
    waterlineY: waterlineWorldY,
    sootTint: 0.25,
  });

  const paleMesh = new THREE.Mesh(mergeSimpleGeometries(stoneParts), paleMat);
  const sootMesh = new THREE.Mesh(mergeSimpleGeometries(darkRuinsParts), sootMat);
  const rubbleMesh = new THREE.Mesh(mergeSimpleGeometries(rubbleParts), rubbleMat);
  paleMesh.receiveShadow = sootMesh.receiveShadow = rubbleMesh.receiveShadow = true;
  root.add(paleMesh, sootMesh, rubbleMesh);

  // 8. Subtle smoldering watchfire smoke plumes drifting above the ruined river city
  const watchfireCoords = [
    toRiverFrame(-215, -36),
    toRiverFrame(-248, 86),
    toRiverFrame(-292, -142),
    toRiverFrame(218, 44),
    toRiverFrame(264, -125),
  ];
  const plumeCount = 20;
  const seeds = new Float32Array(plumeCount * 4);
  for (let i = 0; i < plumeCount; i++) {
    let sx, sz;
    if (i < 10) {
      const wf = watchfireCoords[i % watchfireCoords.length];
      sx = wf[0] + (rand() - 0.5) * 18;
      sz = wf[1] + (rand() - 0.5) * 18;
    } else {
      const side = i % 2 === 0 ? -1 : 1;
      [sx, sz] = toRiverFrame(side * (185 + rand() * 240), (rand() - 0.5) * 650);
    }
    seeds.set([sx, sz, i / plumeCount, i < 10 ? (0.45 + rand() * 0.35) : (0.72 + rand() * 0.55)], i * 4);
  }
  const sAttr = instancedBufferAttribute(new THREE.InstancedBufferAttribute(seeds, 4));
  const age = fract(clock.mul(0.032).add(sAttr.z));
  const rise = age.mul(360.0).mul(sAttr.w).add(14.0);
  const driftX = age.mul(220.0).add(sin(clock.mul(0.35).add(sAttr.z.mul(12.0))).mul(24.0));
  const driftZ = age.mul(82.0);
  const smokeMat = new THREE.SpriteNodeMaterial({
    transparent: true,
    depthWrite: false,
    fog: false,
  });
  smokeMat.positionNode = vec3(
    sAttr.x.add(driftX).add(posXZ.x),
    rise.add(baseY),
    sAttr.y.add(driftZ).add(posXZ.z),
  );
  const sz = age.mul(195.0).add(52.0).mul(sAttr.w);
  smokeMat.scaleNode = vec2(sz, sz.mul(1.15));
  smokeMat.rotationNode = age.mul(1.2).add(sAttr.z.mul(6.28));
  const sp = uv().sub(0.5);
  const spR = length(sp);
  const softDisc = smoothstep(float(0.49), float(0.14), spR).mul(exp(dot(sp, sp).mul(-8.5)));
  const puffMask = smokeTex ? texture(smokeTex, uv()).a.mul(softDisc) : softDisc;
  const fadeLife = smoothstep(float(0.0), float(0.12), age).mul(smoothstep(float(0.65), float(1.0), age).oneMinus());
  smokeMat.colorNode = vec4(color(0x4c4743), puffMask.mul(fadeLife).mul(0.36));
  const smokeMesh = new THREE.Mesh(new THREE.CircleGeometry(0.5, 14), smokeMat);
  smokeMesh.count = plumeCount;
  smokeMesh.frustumCulled = false;
  smokeMesh.renderOrder = 2;
  smokeMesh.position.set(-posXZ.x, -baseY, -posXZ.z);
  root.add(smokeMesh);

  // Subtle flickering smoldering watchfire ember glows in the ruined courtyards (strict circular fade!)
  const wfSeeds = new Float32Array(watchfireCoords.length * 4);
  for (let i = 0; i < watchfireCoords.length; i++) {
    const [fx, fz] = watchfireCoords[i];
    const fy = sampleGroundY(posXZ.x + fx, posXZ.z + fz) + 9.0;
    wfSeeds.set([posXZ.x + fx, fy, posXZ.z + fz, i * 1.7 + 0.5], i * 4);
  }
  const wfAttr = instancedBufferAttribute(new THREE.InstancedBufferAttribute(wfSeeds, 4));
  const wfMat = new THREE.SpriteNodeMaterial({
    transparent: true,
    depthWrite: false,
    fog: false,
    blending: THREE.AdditiveBlending,
  });
  wfMat.positionNode = vec3(wfAttr.x, wfAttr.y, wfAttr.z);
  wfMat.scaleNode = vec2(float(46.0), float(46.0));
  const wp = uv().sub(0.5);
  const wfEdge = smoothstep(float(0.49), float(0.14), length(wp));
  const wfGlow = exp(dot(wp, wp).mul(-8.5)).mul(wfEdge).mul(wfEdge);
  const wfFlicker = sin(clock.mul(4.2).add(wfAttr.w.mul(5.0))).mul(0.22).add(0.85);
  wfMat.colorNode = vec4(vec3(1.85, 0.45, 0.06).mul(wfFlicker).mul(wfEdge), wfGlow.mul(0.58));
  const wfMesh = new THREE.Mesh(new THREE.PlaneGeometry(1, 1), wfMat);
  wfMesh.count = watchfireCoords.length;
  wfMesh.frustumCulled = false;
  wfMesh.renderOrder = 3;
  wfMesh.position.set(-posXZ.x, -baseY, -posXZ.z);
  root.add(wfMesh);

  return root;
}

/** 2c. Minas Morgul — pale jagged Dead City with eerie pulsing emerald-green spectral beacon (#44ff99) */
function buildMinasMorgulLandmark({ clock, ENV_U, renderDistU, doomWorldXZ, posXZ }) {
  const root = new THREE.Group();
  root.name = 'Landmark_MinasMorgul';
  const baseY = sampleGroundY(posXZ.x, posXZ.z);
  root.position.set(posXZ.x, baseY - 18, posXZ.z);

  const parts = [];
  // Stepped terraced Dead City plinths
  addPart(parts, new THREE.CylinderGeometry(190, 235, 58, 9), 0, 22, 0);
  addPart(parts, new THREE.CylinderGeometry(125, 165, 64, 9), 0, 74, -12);
  addPart(parts, new THREE.CylinderGeometry(72, 105, 72, 8), 0, 128, -18);
  // Central jagged corpse-spire
  addPart(parts, new THREE.ConeGeometry(44, 240, 7), 0, 265, -18);
  // Surrounding jagged crown needles & cursed bastions
  for (let i = 0; i < 8; i++) {
    const a = (i / 8) * PI * 2 + 0.2;
    const r = i % 2 === 0 ? 150 : 95;
    const h = i % 2 === 0 ? 115 : 155;
    addPart(parts, new THREE.ConeGeometry(22, h, 6), mCos(a) * r, 45 + h * 0.42, mSin(a) * r);
  }
  // Arched Morgulduin bridge approaching from the west
  addPart(parts, new THREE.BoxGeometry(260, 14, 24), -240, 22, 24, 0, 0.14, 0);
  addPart(parts, new THREE.BoxGeometry(22, 48, 28), -345, 22, 38, 0, 0.14, 0);

  const pulse = sin(clock.mul(1.45)).mul(0.24).add(0.86);
  const heightGlow = smoothstep(float(25.0), float(340.0), positionLocal.y).mul(0.72).add(0.28);
  const emeraldGlow = vec3(0.26, 1.0, 0.60).mul(heightGlow).mul(pulse).mul(1.05);

  const morgulMat = makeLandmarkMaterial({
    baseHex: 0xbcc7be,
    roughness: 0.72,
    flatShading: true,
    renderDistU,
    ENV_U,
    doomWorldXZ,
    extraEmissiveNode: emeraldGlow,
  });
  const mesh = new THREE.Mesh(mergeSimpleGeometries(parts), morgulMat);
  mesh.name = 'MinasMorgul_Citadel';
  root.add(mesh);

  // Eerie spectral emerald-green vertical beacon glow halo (strict circular edge fade)
  const beamMat = new THREE.SpriteNodeMaterial({
    transparent: true,
    depthWrite: false,
    fog: false,
    blending: THREE.AdditiveBlending,
  });
  const p = uv().sub(0.5);
  const pEdge = smoothstep(float(0.49), float(0.14), length(p));
  const core = exp(dot(vec2(p.x.mul(3.4), p.y.mul(1.25)), vec2(p.x.mul(3.4), p.y.mul(1.25))).mul(-8.5)).mul(pEdge).mul(pEdge);
  beamMat.colorNode = vec4(vec3(0.27, 1.0, 0.60).mul(pulse).mul(1.5).mul(pEdge), core.mul(0.72));
  const beam = new THREE.Mesh(new THREE.PlaneGeometry(1, 1), beamMat);
  beam.scale.set(340, 680, 1);
  beam.position.set(0, 290, -18);
  beam.renderOrder = 3;
  root.add(beam);

  const light = new THREE.PointLight(0x44ff99, 14, 2600, 1.5);
  light.position.set(0, 280, 0);
  root.add(light);
  root.userData.light = light;

  return root;
}

/** 2d. Mount Doom (Orodruin) — molten lava caldera, crater beacon & monumental 5,500m volcanic ash plume */
function buildMountDoomLandmark({ clock, turbTex, ENV_U, renderDistU, doomWorldXZ }) {
  const root = new THREE.Group();
  root.name = 'Landmark_MountDoom';
  const floorY = sampleGroundY(doomWorldXZ.x, doomWorldXZ.z);
  const summitY = mMax(floorY, 2200); // sits cleanly on Orodruin's ~3,150m summit (or fallback >= 2200)
  const craterY = floorY;

  // 1. Live glowing molten lava caldera disc at summit
  const lavaMat = new THREE.MeshBasicNodeMaterial({
    transparent: true,
    fog: false,
  });
  const lp = uv().sub(0.5);
  const lFlow = vec2(clock.mul(0.011), clock.mul(-0.008));
  const lCurl = texture(turbTex, lp.mul(0.95).add(lFlow)).rg.sub(0.5);
  const lQ = lp.add(lCurl.mul(0.16));
  const lRock = texture(turbTex, lQ.mul(1.4).sub(lFlow.mul(0.55)));
  const lBoil = texture(turbTex, lQ.mul(3.8).add(lFlow.mul(2.4)));
  const lCracks = smoothstep(float(0.04), float(0.24), lRock.b.add(lBoil.g.sub(0.5).mul(0.32))).oneMinus();
  const lMelt = smoothstep(float(0.34), float(0.64), lRock.r.add(lBoil.r.sub(0.5).mul(0.62)));
  const lHeat = lMelt.max(lCracks).mul(lBoil.g.mul(0.45).add(0.82));
  const lavaRgb = mix(vec3(0.08, 0.01, 0.005), vec3(1.65, 0.14, 0.01), smoothstep(float(0.05), float(0.58), lHeat))
    .add(vec3(0.95, 0.42, 0.05).mul(smoothstep(float(0.62), float(1.12), lHeat)));
  const lEdge = smoothstep(float(0.49), float(0.14), length(lp));
  const radialFade = lEdge.mul(exp(dot(lp, lp).mul(-8.5)).mul(0.55).add(0.45));
  lavaMat.colorNode = vec4(lavaRgb.mul(lEdge), radialFade);

  const lavaDisc = new THREE.Mesh(new THREE.CircleGeometry(420, 48).rotateX(-PI / 2), lavaMat);
  lavaDisc.name = 'MountDoom_LavaCaldera';
  lavaDisc.position.set(doomWorldXZ.x, craterY + 18, doomWorldXZ.z);
  lavaDisc.renderOrder = 1;
  root.add(lavaDisc);

  // 2. Incandescent crimson-orange crater glare halo (strict circular fade + Gaussian -> ZERO square quad edge!)
  const craterHaloMat = new THREE.SpriteNodeMaterial({
    transparent: true,
    depthWrite: false,
    fog: false,
    blending: THREE.AdditiveBlending,
  });
  const hp = uv().sub(0.5);
  const hR = length(hp);
  const hR2 = dot(hp, hp);
  const hEdge = smoothstep(float(0.49), float(0.14), hR);
  const hGauss = exp(hR2.mul(-8.5));
  const hGlow = hGauss.mul(hEdge).mul(hEdge);
  const hPulse = sin(clock.mul(2.4)).mul(0.14).add(0.92);
  const hCol = mix(vec3(1.35, 0.14, 0.014), vec3(2.2, 0.38, 0.036), hGauss).mul(hPulse);
  craterHaloMat.colorNode = vec4(hCol.mul(hEdge), hGlow.mul(0.76));
  const craterHalo = new THREE.Mesh(new THREE.PlaneGeometry(1, 1), craterHaloMat);
  craterHalo.position.set(doomWorldXZ.x, mMax(craterY + 520, 3140), doomWorldXZ.z);
  craterHalo.scale.set(3600, 2200, 1);
  craterHalo.renderOrder = 2;
  root.add(craterHalo);

  // 3. Incandescent crater PointLight illuminating the inner volcanic rim
  const craterLight = new THREE.PointLight(0xff4a0d, 38, 6500, 1.4);
  craterLight.position.set(doomWorldXZ.x, mMax(craterY + 420, 3050), doomWorldXZ.z);
  root.add(craterLight);
  root.userData.light = craterLight;

  // 4. Monumental 5,500m-tall billowing fiery-underlit volcanic ash cloud plume!
  const puffCount = 56;
  const puffSeeds = new Float32Array(puffCount * 4);
  for (let i = 0; i < puffCount; i++) {
    puffSeeds.set([
      i / puffCount,
      i * 2.399963,
      (i * 0.754878 + 0.31) % 1,
      (i * 0.56984 + 0.17) % 1,
    ], i * 4);
  }
  const ps = instancedBufferAttribute(new THREE.InstancedBufferAttribute(puffSeeds, 4));
  const pAge = fract(clock.mul(0.022).add(ps.x));
  const pRoll = ps.y.add(pAge.mul(ps.z.mul(6.0).sub(3.0)));
  const pRadial = vec2(cos(pRoll), sin(pRoll));
  // Rise up to ~5,500m above the caldera, slowing & spreading into a dramatic dark volcanic anvil downwind!
  const pHeight = pAge.mul(float(6800.0).sub(pAge.mul(1300.0))).mul(ps.z.mul(0.18).add(0.91));
  const pBend = pAge.mul(pAge);
  const pGust = pAge.mul(9.0).sub(clock.mul(0.32));
  const pSpread = pBend.mul(2200.0).add(340.0);
  // Drift east-southeast across Gorgoroth toward Barad-dûr
  const pDrift = vec2(float(5200.0), float(1900.0)).mul(pBend)
    .add(vec2(sin(pGust), cos(pGust.mul(0.81))).mul(pAge).mul(420.0))
    .add(pRadial.mul(pSpread).mul(ps.w.add(0.28)));
  const pWorld = vec3(
    pDrift.x.add(doomWorldXZ.x),
    pHeight.add(craterY + 120.0),
    pDrift.y.add(doomWorldXZ.z),
  );
  const pWidth = pAge.mul(5400.0).add(1080.0).mul(ps.w.mul(0.45).add(0.85));
  const pAway = smoothstep(pWidth.mul(0.28), pWidth.mul(0.75), length(pWorld.sub(cameraPosition)));

  const plumeMat = new THREE.SpriteNodeMaterial({
    transparent: true,
    depthWrite: false,
    fog: false,
  });
  plumeMat.positionNode = pWorld;
  plumeMat.scaleNode = vec2(pWidth.mul(pAway), pWidth.mul(pAway).mul(1.06));
  plumeMat.rotationNode = pRoll;

  const pStrength = varying(
    smoothstep(float(0.0), float(0.045), pAge)
      .mul(smoothstep(float(0.56), float(1.0), pAge).oneMinus())
      .mul(pAway),
  );
  const pUvOff = varying(vec2(ps.z, ps.w).add(vec2(pAge.mul(0.22), pAge.mul(-0.34))));
  const pFire = varying(
    smoothstep(float(280.0), float(3200.0), pHeight).oneMinus()
      .mul(sin(clock.mul(2.8).add(ps.y)).mul(0.16).add(0.86)),
  );
  const qP = uv().sub(0.5);
  const qR = length(qP);
  const r2 = dot(qP, qP);
  const pEdge = smoothstep(float(0.49), float(0.14), qR);
  const pGauss = exp(r2.mul(-8.5));
  const swirl = texture(turbTex, qP.mul(0.72).add(pUvOff)).rg.sub(0.5);
  const grain = texture(turbTex, qP.mul(1.85).add(swirl.mul(0.35)).sub(pUvOff)).r;
  const density = swirl.x.add(grain.sub(0.5).mul(0.58)).sub(r2.mul(1.65));
  const mask = smoothstep(float(-0.42), float(0.08), density).mul(pEdge).mul(pGauss);
  const edge = smoothstep(float(-0.22), float(0.24), swirl.y.add(grain.sub(0.5).mul(0.44)));
  const sootCol = mix(vec3(0.018, 0.014, 0.020), vec3(0.15, 0.11, 0.11), edge);
  const fireUnderlit = vec3(2.25, 0.30, 0.028).mul(pFire.mul(pFire)).mul(edge.add(0.32));
  // Subtle crimson-ash atmospheric blend at extreme distance while preserving dark volcanic silhouette & fire glow
  const pCamDist = length(pWorld.sub(cameraPosition));
  const pAtmo = smoothstep(float(14000.0), renderDistU.mul(1.25), pCamDist).mul(0.42);
  const pCol = mix(sootCol.add(fireUnderlit), color(0x4a241c).add(fireUnderlit.mul(0.75)), pAtmo);
  plumeMat.colorNode = vec4(pCol, mask.mul(pStrength).mul(0.92));

  const plumeMesh = new THREE.Mesh(new THREE.CircleGeometry(0.5, 16), plumeMat);
  plumeMesh.name = 'MountDoom_AshPlume';
  plumeMesh.count = puffCount;
  plumeMesh.frustumCulled = false;
  plumeMesh.renderOrder = 2;
  root.add(plumeMesh);

  // 5. Rising incandescent ember sparks swirling up from the caldera
  const sparkCount = 72;
  const sparkSeeds = new Float32Array(sparkCount * 4);
  for (let i = 0; i < sparkCount; i++) {
    sparkSeeds.set([
      i / sparkCount,
      i * 2.399963,
      (i * 0.754878 + 0.19) % 1,
      (i * 0.56984 + 0.43) % 1,
    ], i * 4);
  }
  const ss = instancedBufferAttribute(new THREE.InstancedBufferAttribute(sparkSeeds, 4));
  const sAge = fract(clock.mul(0.18).add(ss.x));
  const sAngle = ss.y.add(sAge.mul(ss.z.mul(7.0).sub(3.5)));
  const sHeight = sAge.mul(float(2400.0).sub(sAge.mul(950.0))).mul(ss.w.add(0.65));
  const sSpread = sAge.mul(620.0).add(160.0);
  const sWorld = vec3(
    cos(sAngle).mul(sSpread).add(sAge.mul(sAge).mul(950.0)).add(doomWorldXZ.x),
    sHeight.add(craterY + 80.0),
    sin(sAngle).mul(sSpread).add(sAge.mul(sAge).mul(320.0)).add(doomWorldXZ.z),
  );
  const sSize = ss.z.mul(42.0).add(18.0);
  const sparkMat = new THREE.SpriteNodeMaterial({
    transparent: true,
    depthWrite: false,
    fog: false,
    blending: THREE.AdditiveBlending,
  });
  sparkMat.positionNode = sWorld;
  sparkMat.scaleNode = vec2(sSize, sSize.mul(1.8));
  sparkMat.rotationNode = sAge.mul(-0.5);
  const sStr = varying(smoothstep(float(0.0), float(0.06), sAge).mul(smoothstep(float(0.55), float(1.0), sAge).oneMinus()));
  const sq = uv().sub(0.5);
  const sqEdge = smoothstep(float(0.49), float(0.14), length(sq));
  const sqGlow = exp(dot(sq, sq).mul(-8.5)).mul(sqEdge);
  sparkMat.colorNode = vec4(vec3(2.6, 0.56, 0.06).mul(sqEdge), sStr.mul(sqGlow));

  const sparkMesh = new THREE.Mesh(new THREE.CircleGeometry(0.5, 8), sparkMat);
  sparkMesh.name = 'MountDoom_Embers';
  sparkMesh.count = sparkCount;
  sparkMesh.frustumCulled = false;
  sparkMesh.renderOrder = 3;
  root.add(sparkMesh);

  root.userData.summitY = summitY;
  return root;
}

/** 2e. Barad-dûr (barad.dat scaled 1,350m tall + reflectedFire + blazing Eye of Sauron!) */
const baradHeight = 1350, baradYaw = -1.94, baradFooting = 45;
function baradSocket() {
  return BARAD_EYE_SOCKET.clone().multiplyScalar(baradHeight)
    .applyAxisAngle(new THREE.Vector3(0, 1, 0), baradYaw);
}
async function buildBaradDurLandmark({ signal, clock, ENV_U, renderDistU, doomWorldXZ, posXZ }) {
  const geo = await loadAtlasGeometry('barad', signal);
  if (signal.aborted) {
    geo.dispose();
    return null;
  }

  const root = new THREE.Group();
  root.name = 'Landmark_BaradDur';
  const cragY = sampleGroundY(posXZ.x, posXZ.z);
  const towerScale = baradHeight;
  root.position.set(posXZ.x, cragY - baradFooting, posXZ.z);

  const { horizonCol, aerialAmt } = buildContinentalAerialNodes(renderDistU, ENV_U, doomWorldXZ);
  const keep = aerialAmt.oneMinus();

  // Dark volcanic obsidian fortress with molten lava reflection around the Eye (reflectedFire(clock))
  const towerMat = new THREE.MeshStandardNodeMaterial({
    color: 0x2a242b,
    roughness: 0.70,
    metalness: 0.14,
    flatShading: true,
    fog: false,
  });
  const fireReflect = reflectedFire(clock);
  towerMat.colorNode = color(0x2a242b).mul(keep);
  towerMat.emissiveNode = fireReflect.mul(keep).add(horizonCol.mul(aerialAmt.mul(0.88)));

  const towerMesh = new THREE.Mesh(geo, towerMat);
  towerMesh.name = 'BaradDur_Fortress';
  towerMesh.scale.setScalar(towerScale);
  towerMesh.rotation.y = baradYaw; // Horn socket faces west-northwest toward Mount Doom & Minas Tirith!
  towerMesh.castShadow = true;
  towerMesh.receiveShadow = true;
  root.add(towerMesh);

  // Blazing animated Eye of Sauron seated cleanly between the horns
  const eye = createTowerEye(clock);
  eye.name = 'BaradDur_EyeOfSauron';
  eye.position.copy(BARAD_EYE_SOCKET);
  eye.rotation.y = -0.0171;
  eye.scale.setScalar(1.22); // The iris spans roughly 2/5 of the 296 m transparent quad.
  eye.renderOrder = 4;
  towerMesh.add(eye);

  // The shared shader already carries the corona. An additive sprite here
  // washed out the slit as the lens closed in.
  const socketLocal = baradSocket();
  const eyeLight = new THREE.PointLight(0xff4c08, 32, 4800, 1.5);
  eyeLight.position.copy(socketLocal);
  root.add(eyeLight);

  root.userData.eye = eye;
  root.userData.socketLocal = socketLocal;
  root.userData.light = eyeLight;
  return root;
}

/** 2f. Helm's Deep — sweeping Deeping Wall, Hornburg Citadel Keep & Glittering Caves gorge buttresses */
function buildHelmsDeepLandmark({ clock, alpineAlb, alpineNrm, earthAlb, ENV_U, renderDistU, doomWorldXZ, posXZ }) {
  const root = new THREE.Group();
  root.name = 'Landmark_HelmsDeep';
  const baseY = sampleGroundY(posXZ.x, posXZ.z);
  const rootY = baseY - 6;
  root.position.set(posXZ.x, rootY, posXZ.z);

  const stoneParts = [];
  const darkParts = [];

  // 1. Wide Sweeping Curved Deeping Wall (~480m span wedging from Hornburg spur across to the eastern gorge cliff!)
  const wallSegs = 22;
  const arcR = 340;
  for (let i = 0; i < wallSegs; i++) {
    const t = i / (wallSegs - 1);
    const a = -0.58 + t * 1.46; // sweeps from west spur (x ≈ -186) all the way into eastern canyon wall (x ≈ +262)
    const x = mSin(a) * arcR;
    const z = mCos(a) * arcR - arcR + 18;
    const gy = sampleGroundY(posXZ.x + x, posXZ.z + z) - rootY;
    const wallTopY = mMax(gy + 42, 46);
    const segLen = 28;
    const isCulvert = i === 12;

    // Thick battered lower glacis wall plunging deep below ground (-40m) so ZERO gaps on steep canyon walls
    addLocalPart(darkParts, new THREE.BoxGeometry(segLen, 54, 24),
      0, wallTopY - 46, 2, 0, 0, 0, x, 0, z, a);
    // Main upper ashlar curtain wall
    addLocalPart(stoneParts, new THREE.BoxGeometry(segLen, 30, 16),
      0, wallTopY - 15, 0, 0, 0, 0, x, 0, z, a);
    // Wall-walk stone parapet cornice & crenellated merlons facing north (-Z local)
    addLocalPart(darkParts, new THREE.BoxGeometry(segLen + 1, 3.2, 18.5),
      0, wallTopY + 1.2, -0.5, 0, 0, 0, x, 0, z, a);
    for (let m = -1; m <= 1; m++) {
      addLocalPart(stoneParts, new THREE.BoxGeometry(5.2, 5.8, 3.8),
        m * 8.6, wallTopY + 5.2, -7.2, 0, 0, 0, x, 0, z, a);
    }
    // Heavy external stepped buttresses along the north face every 2nd segment
    if (i % 2 === 0) {
      addLocalPart(darkParts, new THREE.BoxGeometry(7.2, 48, 12),
        0, wallTopY - 26, -10.5, -0.14, 0, 0, x, 0, z, a);
    }
    // Iconic Deeping-stream Culvert arched drainage opening at base of Deeping Wall
    if (isCulvert) {
      addLocalPart(darkParts, new THREE.BoxGeometry(16, 15, 28),
        0, gy + 4, -4, 0, 0, 0, x, 0, z, a);
      addLocalPart(stoneParts, new THREE.BoxGeometry(20, 4.5, 22),
        0, gy + 13, -3, 0, 0, 0, x, 0, z, a);
    }
  }

  // Eastern Canyon Wall Anchor Bastion & Wing-Wall wedging deeply into Track WP1's east cliff
  for (let k = 0; k < 4; k++) {
    // Follow the arc into the east end of the wall with overlapping feet.
    const ex = 251 - k * 7;
    const ez = -95 + k * 30;
    const gy = sampleGroundY(posXZ.x + ex, posXZ.z + ez) - rootY;
    const h = 68 + k * 14;
    addLocalPart(darkParts, new THREE.BoxGeometry(46, h + 50, 34),
      0, gy + (h - 50) * 0.5, 0, 0, 0, 0, ex, 0, ez, -0.23);
    addLocalPart(stoneParts, new THREE.BoxGeometry(36, 26, 20),
      0, gy + h * 0.5 + 8, -4, 0, 0, 0, ex, 0, ez, -0.23);
  }

  // 2. Monumental Hornburg Citadel Keep perched on the Western Rocky Spur (Hornrock)
  const hx = -168;
  const hz = -36;
  const hgy = sampleGroundY(posXZ.x + hx, posXZ.z + hz) - rootY;
  // Massive battered rock-hugging Hornrock foundation bastion
  addPart(darkParts, new THREE.CylinderGeometry(64, 82, 76, 14), hx, hgy + 8, hz);
  // Outer curved Hornburg bailey curtain & parapet
  addPart(stoneParts, new THREE.CylinderGeometry(54, 62, 48, 14), hx, hgy + 46, hz);
  for (let k = 0; k < 14; k++) {
    const a = (k / 14) * PI * 2;
    addPart(stoneParts, new THREE.BoxGeometry(6.5, 6.4, 4.4),
      hx + mCos(a) * 53, hgy + 73, hz + mSin(a) * 53, 0, -a, 0);
  }
  // Inner Citadel Keep drum with 8 heavy vertical corner buttresses & machicolation crown
  addPart(stoneParts, new THREE.CylinderGeometry(34, 40, 62, 12), hx - 6, hgy + 86, hz - 4);
  for (let k = 0; k < 8; k++) {
    const a = (k / 8) * PI * 2 + 0.2;
    addPart(darkParts, new THREE.BoxGeometry(8.5, 68, 12),
      hx - 6 + mCos(a) * 37, hgy + 82, hz - 4 + mSin(a) * 37, 0, -a, 0);
  }
  addPart(darkParts, new THREE.CylinderGeometry(38, 35, 6, 12), hx - 6, hgy + 118, hz - 4);
  for (let k = 0; k < 10; k++) {
    const a = (k / 10) * PI * 2;
    addPart(stoneParts, new THREE.BoxGeometry(5.4, 6.2, 4.2),
      hx - 6 + mCos(a) * 35.5, hgy + 124, hz - 4 + mSin(a) * 35.5, 0, -a, 0);
  }
  // Great Hall wing & stepped parapet projecting east from the Hornburg toward the Deeping Wall
  addLocalPart(stoneParts, new THREE.BoxGeometry(74, 42, 34), 0, 52, 0, 0, 0, 0, hx + 46, hgy, hz + 10, -0.18);
  addLocalPart(darkParts, new THREE.CylinderGeometry(20, 20, 76, 3), 0, 78, 0, PI / 2, 0, PI / 2, hx + 46, hgy, hz + 10, -0.18);

  // Soaring Tower of the Hornburg (slender stone spire crowned with slate roof & belfry battlements)
  const tx = hx - 16;
  const tz = hz - 10;
  addPart(stoneParts, new THREE.CylinderGeometry(12.5, 16.8, 118, 12), tx, hgy + 132, tz);
  addPart(darkParts, new THREE.CylinderGeometry(15.2, 13.4, 6, 12), tx, hgy + 188, tz);
  for (let k = 0; k < 8; k++) {
    const a = (k / 8) * PI * 2;
    addPart(stoneParts, new THREE.BoxGeometry(4.0, 5.6, 3.2),
      tx + mCos(a) * 13.6, hgy + 193, tz + mSin(a) * 13.6, 0, -a, 0);
  }
  addPart(darkParts, new THREE.ConeGeometry(15.2, 30, 12), tx, hgy + 206, tz);

  // Twin-towered Hornburg Barbican Gatehouse & Sweeping Arched Causeway Ramp!
  const gtx = -104;
  const gtz = -68;
  const gty = sampleGroundY(posXZ.x + gtx, posXZ.z + gtz) - rootY;
  addGothicArchway(stoneParts, gtx, gty + 18, gtz, 28, 34, 22, 0.28, 0);
  addPart(stoneParts, new THREE.CylinderGeometry(10.5, 13.5, 72, 10), gtx - 16, gty + 34, gtz + 4);
  addPart(stoneParts, new THREE.CylinderGeometry(10.5, 13.5, 68, 10), gtx + 16, gty + 32, gtz - 4);
  // Derive every span from the same two deck endpoints. The old fixed
  // yaw and pitch left gaps and the final pier ended above the approach.
  const footY = sampleGroundY(posXZ.x + rampFoot.x, posXZ.z + rampFoot.z) - rootY;
  function station(u) {
    return {
      x: gtx + (rampFoot.x - gtx) * u * u,
      z: gtz + (rampFoot.z - gtz) * (2 * u - u * u),
      y: gty + 18 + (footY - gty - 18) * u,
    };
  }
  const spans = 14;
  for (let i = 0; i < spans; i++) {
    const a = station(i / spans), b = station((i + 1) / spans);
    const dx = b.x - a.x, dy = b.y - a.y, dz = b.z - a.z;
    const yaw = Math.atan2(-dz, dx);
    const pitch = Math.atan2(dy, hypot(dx, dz));
    const deck = hypot(dx, dy, dz) + 1.9;
    const piece = (width, height, lift, side) => addLocalPart(stoneParts,
      new THREE.BoxGeometry(deck, height, width), 0, lift, side, 0, 0, pitch,
      (a.x + b.x) / 2, (a.y + b.y) / 2, (a.z + b.z) / 2, yaw);
    piece(16, 5, -2.5, 0);
    for (const side of [-7, 7]) piece(2, 2.6, 1.3, side);
    if (i % 2 === 0) addLocalPart(darkParts, new THREE.BoxGeometry(8, a.y + 30, 15),
      0, (a.y - 30) / 2 - 2, 0, 0, 0, 0, a.x, 0, a.z, yaw);
  }

  // Keep the retaining wall on the valley floor. Following the steep cliff
  // behind it put successive courses more than 200 m apart in the air.
  for (const side of [-1, 1]) {
    for (let k = 0; k < 4; k++) {
      const bx = side * (192 + k * 9);
      const bz = 43 + k * 40;
      const bgy = sampleGroundY(posXZ.x + bx, posXZ.z + bz) - rootY;
      const bH = 66 + k * 12;
      // Massive stepped cliff-wedged gorge buttresses & retaining bastions
      addLocalPart(darkParts, new THREE.BoxGeometry(58, bH + 56, 46),
        0, bgy + (bH - 56) * 0.5, 0, 0, 0, 0, bx, 0, bz, side * 0.22);
      addLocalPart(stoneParts, new THREE.BoxGeometry(40, 28, 28),
        0, bgy + bH * 0.45 + 10, -8, 0, 0, 0, bx, 0, bz, side * 0.22);
    }
  }
  // Rear inner gorge bastion & arched Glittering Caves cavern gate deep behind the Deeping Wall
  const cgx = 18;
  const cgz = 165;
  const cgy = sampleGroundY(posXZ.x + cgx, posXZ.z + cgz) - rootY;
  addCrenellatedWall(stoneParts, cgx, cgy, cgz, 210, 34, 18, 0.04, 24, 0);
  addGothicArchway(darkParts, cgx, cgy + 4, cgz + 18, 46, 52, 30, 0.04, 0);
  addPart(darkParts, new THREE.BoxGeometry(118, 68, 44), cgx, cgy + 22, cgz + 46);

  // Subtle warm torchlight glow along the Hornburg windows & Deeping Wall battlements
  const { nightU } = buildContinentalAerialNodes(renderDistU, ENV_U, doomWorldXZ);
  const torchBand = smoothstep(float(36.0), float(50.0), positionLocal.y)
    .mul(smoothstep(float(145.0), float(52.0), positionLocal.y));
  const torchSpots = smoothstep(float(0.76), float(0.96), sin(positionLocal.x.mul(0.24)).mul(cos(positionLocal.z.mul(0.22))));
  const torchFlicker = sin(clock.mul(3.8).add(positionLocal.x.mul(0.15))).mul(0.16).add(0.90);
  const fortressTorches = vec3(1.55, 0.72, 0.18)
    .mul(torchBand).mul(torchSpots).mul(torchFlicker)
    .mul(mix(float(0.24), float(1.25), nightU));

  const fortressMat = makeTriplanarStoneMaterial({
    baseHex: 0x868a8f,
    roughness: 0.84,
    alpineAlb,
    alpineNrm,
    earthAlb,
    renderDistU,
    ENV_U,
    doomWorldXZ,
    uvScale: 0.022,
    courseScale: 0.27,
    mortarDepth: 0.40,
    baseAOY: baseY,
    extraEmissiveNode: fortressTorches,
  });
  const darkStoneMat = makeTriplanarStoneMaterial({
    baseHex: 0x52565c,
    roughness: 0.88,
    alpineAlb,
    alpineNrm,
    earthAlb,
    renderDistU,
    ENV_U,
    doomWorldXZ,
    uvScale: 0.018,
    courseScale: 0.22,
    mortarDepth: 0.34,
    baseAOY: baseY,
  });

  const mainMesh = new THREE.Mesh(mergeSimpleGeometries(stoneParts), fortressMat);
  const baseMesh = new THREE.Mesh(mergeSimpleGeometries(darkParts), darkStoneMat);
  mainMesh.receiveShadow = baseMesh.receiveShadow = true;
  root.add(mainMesh, baseMesh);
  return root;
}

/** 2g. Edoras — Golden-roofed Meduseld Hall perched on its green Rohan knoll */
function buildEdorasLandmark({ ENV_U, renderDistU, doomWorldXZ, posXZ }) {
  const root = new THREE.Group();
  root.name = 'Landmark_Edoras';
  const baseY = sampleGroundY(posXZ.x, posXZ.z);
  root.position.set(posXZ.x, baseY - 4, posXZ.z);

  const goldParts = [];
  const timberParts = [];
  const rand = makeRng(151118);

  // Meduseld Great Hall (tall timber hall crowned by a gleaming steeply-pitched golden thatched roof!)
  addPart(timberParts, new THREE.BoxGeometry(58, 22, 118), 0, 26, 0);
  // Steep triangular prism roof via 3-sided cylinder
  addPart(goldParts, new THREE.CylinderGeometry(42, 42, 126, 3), 0, 50, 0, PI / 2, 0, 0);
  // Stone terrace steps descending the hill
  addPart(timberParts, new THREE.BoxGeometry(88, 16, 148), 0, 10, 0);
  addPart(timberParts, new THREE.BoxGeometry(24, 10, 72), 0, 12, 92, 0.18, 0, 0);

  // Surrounding ring palisade & clustered Rohan mead-halls on the terraced slope
  for (let i = 0; i < 18; i++) {
    const a = (i / 18) * PI * 2;
    const r = 120 + rand() * 85;
    const x = mCos(a) * r;
    const z = mSin(a) * r;
    const gy = sampleGroundY(posXZ.x + x, posXZ.z + z) - (baseY - 4);
    const w = 14 + rand() * 12;
    const l = 24 + rand() * 18;
    addPart(timberParts, new THREE.BoxGeometry(w, 12, l), x, gy + 5, z, 0, a, 0);
    addPart(goldParts, new THREE.CylinderGeometry(w * 0.65, w * 0.65, l + 2, 3), x, gy + 14, z, PI / 2, 0, -a);
  }
  // Outer wooden ring palisade
  for (let i = 0; i < 24; i++) {
    const a = (i / 24) * PI * 2;
    const r = 235;
    const x = mCos(a) * r;
    const z = mSin(a) * r;
    const gy = sampleGroundY(posXZ.x + x, posXZ.z + z) - (baseY - 4);
    addPart(timberParts, new THREE.BoxGeometry(64, 14, 6), x, gy + 5, z, 0, -a + PI / 2, 0);
  }

  const goldMat = makeLandmarkMaterial({ baseHex: 0xdcb044, roughness: 0.56, metalness: 0.22, flatShading: true, renderDistU, ENV_U, doomWorldXZ });
  const timberMat = makeLandmarkMaterial({ baseHex: 0x6c5944, roughness: 0.88, flatShading: true, renderDistU, ENV_U, doomWorldXZ });
  root.add(
    new THREE.Mesh(mergeSimpleGeometries(goldParts), goldMat),
    new THREE.Mesh(mergeSimpleGeometries(timberParts), timberMat),
  );
  return root;
}

/** 2h. Black Gate (Morannon) — colossal twin Towers of the Teeth & iron-spiked Morannon gate */
function buildBlackGateLandmark({ clock, ENV_U, renderDistU, doomWorldXZ, posXZ }) {
  const root = new THREE.Group();
  root.name = 'Landmark_BlackGate';
  const baseY = sampleGroundY(posXZ.x, posXZ.z);
  root.position.set(posXZ.x, baseY - 12, posXZ.z);

  const ironParts = [];
  // Massive Iron Morannon Gate & fortified curtain wall closing the jaws of Udûn (~540m span!)
  addPart(ironParts, new THREE.BoxGeometry(520, 68, 28), 0, 34, 0);
  // Twin colossal central gate leaves & iron spikes
  addPart(ironParts, new THREE.BoxGeometry(118, 86, 36), 0, 44, 4);
  for (let i = -7; i <= 7; i++) {
    const h = 24 + (mAbs(i) % 2) * 14;
    addPart(ironParts, new THREE.ConeGeometry(8, h, 4), i * 32, 74 + h * 0.4, 0);
  }
  // Colossal Twin Towers of the Teeth (Carchost & Narchost) flanking the pass!
  for (const side of [-1, 1]) {
    const tx = side * 265;
    const gy = sampleGroundY(posXZ.x + tx, posXZ.z) - (baseY - 12);
    addPart(ironParts, new THREE.BoxGeometry(74, 155, 74), tx, gy + 72, 0);
    addPart(ironParts, new THREE.ConeGeometry(46, 95, 5), tx, gy + 188, 0);
    addPart(ironParts, new THREE.ConeGeometry(18, 62, 4), tx + side * 26, gy + 150, 22);
    addPart(ironParts, new THREE.ConeGeometry(18, 62, 4), tx - side * 22, gy + 146, -24);
  }

  const brazierFlicker = sin(clock.mul(4.5).add(positionLocal.x.mul(0.08))).mul(0.22).add(0.88);
  const battlementBand = smoothstep(float(58.0), float(76.0), positionLocal.y)
    .mul(smoothstep(float(96.0), float(78.0), positionLocal.y));
  const brazierSpots = smoothstep(float(0.68), float(0.95), sin(positionLocal.x.mul(0.14)));
  const fireEmissive = vec3(2.2, 0.42, 0.04).mul(battlementBand).mul(brazierSpots).mul(brazierFlicker);

  const ironMat = makeLandmarkMaterial({
    baseHex: 0x222024,
    roughness: 0.74,
    metalness: 0.28,
    flatShading: true,
    renderDistU,
    ENV_U,
    doomWorldXZ,
    extraEmissiveNode: fireEmissive,
  });
  root.add(new THREE.Mesh(mergeSimpleGeometries(ironParts), ironMat));
  return root;
}

// =====================================================================
// 3. Regional forests use the same crowns, lighting and LOD sweep as Fangorn.
// The worker owns site placement. Keep the GPU buffers across terrain swaps.
// =====================================================================

// The air every forest stands in, the same the ground has around it. The
// valley and the continent share it, and with it one set of materials, so no
// border shows between the two. The film shots keep the fog they were lit for.
export function forestAtmosphere({ renderDistU, ENV_U, clock, cloudShadow = null, film = null }) {
  const { horizonCol, aerialAmt, camDist, nightU } = buildContinentalAerialNodes(renderDistU, ENV_U, toWorldXZ(620, 259));
  const filmU = uniform(0), mistU = uniform(1), open = max(aerialAmt, valleyInversion(camDist));
  const amount = varying(film ? mix(open, film.amount, filmU) : open);
  const air = varying(film ? mix(horizonCol, film.color, filmU) : horizonCol);
  // Mist gathers between the trunks while the camera is down among them.
  const mist = varying(smoothstep(float(14), float(240), camDist).mul(.46)).mul(mistU);
  // From high up the cloud pattern would repeat across the map. Settle on its mean.
  const clouds = cloudShadow ? mix(cloudShadow(positionWorld.xz, clock), .68, varying(smoothstep(5000, 17000, camDist))) : float(1);
  return {
    clouds, filmU, mistU, timeU: clock, gustStrengthU: uniform(.72), nightUniform: nightU, materials: {},
    sunU: ENV_U?.sunDirU || uniform(new THREE.Vector3(-.34, .16, -.92).normalize()),
    cShad: clouds.mul(amount.oneMinus()).mul(mist.oneMinus()),
    haze: air.mul(amount).add(air.mul(vec3(.52, .6, .48)).mul(mist).mul(amount.oneMinus())),
  };
}

export function createRegionalWoodlands({ parent, renderDistU, ENV_U, doomWorldXZ, clock, grown, atmosphere, sheets, valleySurface, valleyWooded, riverIsenDist, renderer = null }) {
  const { horizonCol, aerialAmt, nightU } = buildContinentalAerialNodes(renderDistU, ENV_U, doomWorldXZ);
  const lighting = grown ? atmosphere ?? forestAtmosphere({ renderDistU, ENV_U, clock }) : {
    sheets, timeU: clock, gustStrengthU: uniform(.45), nightUniform: nightU,
    sunU: ENV_U?.sunDirU || uniform(new THREE.Vector3(-.34, .16, -.92).normalize()),
    cShad: aerialAmt.oneMinus(), haze: horizonCol.mul(aerialAmt), barkTex: null,
  };
  // Past the single trees the woods are a forest field on the GPU, unless the
  // page asks for the grove cards (`?forest=cards`) or cannot run compute.
  const field = grown && renderer?.backend?.isWebGPUBackend && forestMode() === 'field'
    ? createMiddleEarthForestField({ renderer, parent, library: grown, lighting, valleySurface, valleyWooded, riverIsenDist }) : null;
  if (field && typeof window !== 'undefined') window.__forestField = field;
  const groves = grown ? buildClumps(grown, lighting) : null;
  if (groves) parent.add(groves.root);
  const size = new THREE.Vector3();
  const stands = Array.from({ length: FANGORN_SPECIES.length * 2 }, () => ({ count: 0, capacity: 0, matrices: [] }));
  const species = FANGORN_SPECIES.map((item, i) => ({
    ...item, stands: stands.slice(i*2, i*2+2),
    leafTex: grown ? null : item.conifer ? buildConiferNeedleTexture() : buildBroadleafFoliageTexture(),
  }));
  // Room for a full wood from the start saves rebuilding while flying into one.
  const roomy = grown ? 4096 : 256;
  const spent = [];
  let forest;
  // Isengard's own ground and trees are known here, not on the worker. Fit the
  // streamed wood around them. A dropped record has no kind.
  function settle(records, n, first) {
    const x = records[n], z = records[n+2], grove = records[n+3] >= first;
    if (Math.max(Math.abs(x), Math.abs(z)) >= 5200) return;
    const r = grove ? (records[n+3] - first < 2 ? 22 : 46) * records[n+4] : 9;
    if (riverIsenDist && riverIsenDist(x, z) < 52 + r || valleyWooded?.(x, z, r)) { records[n+3] = -1; return; }
    if (!valleySurface) return;
    const y = valleySurface(x, z);
    records[n+1] = Math.max(records[n+1], y);
    if (!grove) return;
    let low = y, high = y;
    for (const [dx, dz] of [[r, 0], [-r, 0], [0, r], [0, -r]]) {
      const h = valleySurface(x + dx, z + dz);
      low = Math.min(low, h); high = Math.max(high, h);
    }
    // One fir holds where a grove would hang off the slope.
    if (high - low > .34 * r) { records[n+3] = 2; records[n+4] = 1.2; records[n+6] = forestPalette(0, 0, records[n+7], 0, FIR).hex; }
  }
  function plant(records) {
    for (const stand of stands) stand.count = 0;
    const sizes = CLUMP_KINDS.map(() => 0), first = stands.length;
    for (let n = 0; n < records.length; n += TREE_STRIDE) {
      // Without the grove sheets, one of the original trees stands for each.
      if (!groves && records[n+3] >= first) { records[n+3] = records[n+3] & 1 ? 2 : 4; records[n+4] = 1.2; }
      settle(records, n, first);
    }
    for (let n = 3; n < records.length; n += TREE_STRIDE) {
      if (records[n] < 0) continue;
      if (records[n] < first) stands[records[n]].count++;
      else sizes[records[n] - first]++;
    }
    groves?.begin(sizes);
    let grow = false;
    for (const stand of stands) {
      if (stand.count > stand.capacity) {
        stand.capacity = Math.max(roomy, 2 ** Math.ceil(Math.log2(stand.count)));
        stand.windData = new Float32Array(4 * stand.capacity);
        stand.tintData = new Float32Array(4 * stand.capacity);
        grow = true;
      }
      stand.count = 0;
    }
    for (let n = 0; n < records.length; n += TREE_STRIDE) {
      const x = records[n], z = records[n+2], kind = records[n+3];
      const y = records[n+1];
      if (kind < 0) continue;
      if (kind >= first) {
        groves?.add(kind - first, x, y, z, records[n+4], records[n+5], records[n+6], records[n+7]);
        continue;
      }
      const stand = stands[kind], i = stand.count++, k = i * 4;
      const scale = records[n+4], yaw = records[n+5], seed = records[n+7];
      const m = stand.matrices[i] ??= new THREE.Matrix4();
      m.makeRotationY(yaw).scale(size.setScalar(scale));
      m.setPosition(x, y - .48 * scale, z);
      // The atlas palette supplies absolute leaf colour. Recipes already
      // contain green pigment, so apply the ratio to a neutral crown.
      const w = stand.windData;
      realmTint(stand.tintData, k, records[n+6], seed, FANGORN_SPECIES[kind >> 1].conifer);
      w[k] = Math.cos(yaw + .67);
      w[k+1] = Math.sin(yaw + .67);
      w[k+2] = (x * .78 + z * .62) * .018;
      w[k+3] = .8;
    }
    if (grow) {
      if (forest) releaseObjectTree(forest.root);
      forest = grown ? buildGrownForest(grown, species, lighting) : buildRecipeForest(species, lighting);
      forest.root.name = 'MiddleEarth_RegionalWoodlands';
      forest.root.userData.drawnByRung = forest.counts;
      parent.add(forest.root);
    } else forest?.replant();
    groves?.end();
  }
  let fieldLevel = field ? 2 : 0;
  return {
    plant,
    /** 2 when the field carries every wood past the single trees, else 0. */
    get field() { return fieldLevel; },
    /** Switch between the field and the grove cards without reloading, to
     *  compare them; the next ground the worker sends follows the choice. */
    setMode(mode) {
      fieldLevel = field && mode !== 'cards' ? 2 : 0;
      field?.enable(fieldLevel > 0);
      this.onChange?.();
      return fieldLevel ? 'field' : 'cards';
    },
    ground(data) { field?.applyTerrain({ ...data, field: data.field ?? (data.request?.field ? forestFieldCover(data) : null) }); },
    update(camera, height) {
      const t0 = performance.now();
      forest?.update(camera, height);
      spent.push(performance.now() - t0);
      if (spent.length > 120) spent.shift();
      field?.update(camera, height);
    },
    /** The single trees' level sweep on the CPU, and what they and the groves draw. */
    stats: () => ({
      cpuMs: spent.length ? [...spent].sort((a, b) => a - b)[spent.length >> 1] : 0,
      trees: forest ? forest.counts.reduce((a, b) => a + b, 0) : 0,
      groves: groves ? groves.counts.reduce((a, b) => a + b, 0) : 0,
    }),
    clearTimes() { spent.length = 0; },
    dispose() { if (forest) releaseObjectTree(forest.root); groves?.dispose(); field?.dispose(); },
  };
}

// =====================================================================
// 4. MAIN UNIFIED MIDDLE-EARTH WORLD FACTORY
// =====================================================================

export function createUnifiedMiddleEarth({
  grown = null, atmosphere = null, renderDistU: sharedDistU = null, sheets, valleySurface, valleyWooded, riverIsenDist,
  scene, renderer = null,
  clock: callerClock,
  alpineAlb = null,
  alpineNrm = null,
  earthAlb = null,
  earthNrm = null,
  smokeTex = null,
  ENV_U = null,
  water = null,
} = {}) {
  if (!scene) throw new Error('createUnifiedMiddleEarth requires { scene }');

  const ownsClock = !callerClock;
  const clock = callerClock || uniform(0.0);
  const lifetime = new AbortController();

  let renderDistM = DEFAULT_RENDER_DIST_M;
  const renderDistU = sharedDistU ?? uniform(renderDistM);
  renderDistU.value = renderDistM;

  // Canonical landmark positions in world meters (1 unit = 1m, Isengard = (0,0))
  const POS = {
    isengard: toWorldXZ(0, 0),
    helmsDeep: toWorldXZ(5, 72),
    edoras: toWorldXZ(151, 118),
    minasTirith: toWorldXZ(464, 282),
    osgiliath: toWorldXZ(491, 274),
    blackGate: toWorldXZ(551, 185),
    minasMorgul: toWorldXZ(548, 290),
    mountDoom: toWorldXZ(620, 259),
    baradDur: toWorldXZ(667, 272),
  };

  const worldGroup = new THREE.Group();
  worldGroup.name = 'UnifiedMiddleEarth_World';
  scene.add(worldGroup);

  const turbTex = createVolcanicTurbulenceTex();
  // Available even before the tower enters streaming range.
  const eyeTarget = baradSocket().add(new THREE.Vector3(
    POS.baradDur.x, sampleGroundY(POS.baradDur.x, POS.baradDur.z) - baradFooting, POS.baradDur.z,
  ));
  const beacons = createMountainBeacons({parent: worldGroup, mode: 'world', heightAt: sampleGroundY});

  // --- 1. HD Triplanar Continent Terrain Mesh ---
  const trace = uniform(0);
  const clouds = atmosphere?.clouds;
  const terrainMat = createContinentTerrainMaterial({
    clock, trace, clouds,
    alpineAlb,
    alpineNrm,
    earthAlb,
    earthNrm,
    ENV_U,
    renderDistU,
    doomWorldXZ: POS.mountDoom,
  });
  const terrainMesh = new THREE.Mesh(new THREE.BufferGeometry(), terrainMat);
  terrainMesh.name = 'MiddleEarth_Terrain';
  terrainMesh.visible = false;
  terrainMesh.receiveShadow = true;
  terrainMesh.frustumCulled = false;
  worldGroup.add(terrainMesh, createIsenFord());
  const unbindSierraWater = bindSierraMaterial(water, terrainMesh, () => createContinentTerrainMaterial({
    clock, alpineAlb, alpineNrm, earthAlb, earthNrm, ENV_U, renderDistU, doomWorldXZ: POS.mountDoom, water, clouds,
  }));

  // Async terrain streaming worker with automatic sync fallback
  let worker = null;
  let workerFailed = false;
  let seqCounter = 0;
  let inFlightSeq = 0;
  let loadedReq = null;
  let forceRefresh = true;
  let lastCamPos = null;

  function applyTerrainBuffers(data) {
    if (!data || !data.positions || !data.indices) return;
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.BufferAttribute(data.positions, 3));
    if (data.colors) geo.setAttribute('color', new THREE.BufferAttribute(data.colors, 3));
    if (data.biomes) geo.setAttribute('aBiome', new THREE.BufferAttribute(data.biomes, 4));
    else {
      // Safe fallback aBiome attribute if a mock/worker omitted biomes
      const count = data.positions.length / 3;
      geo.setAttribute('aBiome', new THREE.BufferAttribute(new Float32Array(count * 4), 4));
    }
    geo.setAttribute('aCanopy', new THREE.BufferAttribute(data.canopy ?? new Float32Array(data.positions.length / 3 * 4), 4));
    geo.setIndex(new THREE.BufferAttribute(data.indices, 1));
    woodlands.plant(data.trees ?? regionalTreeSites(data.request, data));
    woodlands.ground(data);
    beacons.fitSummits(data.positions, data.step, data.request?.half);
    geo.computeVertexNormals();
    geo.computeBoundingSphere();

    const oldGeo = terrainMesh.geometry;
    terrainMesh.geometry = geo;
    terrainMesh.visible = true;
    oldGeo?.dispose();
    loadedReq = data.request || loadedReq;
  }

  if (typeof Worker !== 'undefined') {
    try {
      worker = new Worker(new URL('./middleEarthStream.mjs', import.meta.url), { type: 'module' });
      worker.onmessage = ({ data }) => {
        if (!data || data.seq < inFlightSeq) return;
        inFlightSeq = 0;
        applyTerrainBuffers(data);
      };
      worker.onerror = (err) => {
        console.warn('[middleEarthWorld] Terrain worker unavailable, switching to sync fallback:', err?.message || err);
        workerFailed = true;
        inFlightSeq = 0;
        try { worker?.terminate(); } catch { /* noop */ }
        worker = null;
      };
    } catch {
      workerFailed = true;
      worker = null;
    }
  } else {
    workerFailed = true;
  }

  function requestTerrainStream(cx, cz, alt) {
    if (inFlightSeq > 0 && !forceRefresh) return;
    const clampedAlt = clampNum(alt, 40, 80000);
    const half = renderDistM > 100000 ? 72 : 64;

    if (!forceRefresh && loadedReq) {
      const moved = hypot(cx - loadedReq.cx, cz - loadedReq.cz);
      const activeSpan = mMax(3000, mMin(loadedReq.renderDistM * 0.25, mMax(2800, loadedReq.alt * 4.5)));
      const altDelta = mAbs(clampedAlt - loadedReq.alt);
      const altThreshold = mMax(480, loadedReq.alt * 0.42);
      const distMatches = mAbs(loadedReq.renderDistM - renderDistM) < 1;
      if (distMatches && moved < activeSpan * 0.22 && altDelta < altThreshold) return;
    }

    forceRefresh = false;
    const seq = ++seqCounter;
    // Sample a world-aligned lattice so peaks stay put during translation.
    // Quantise only the mesh origin, never the camera or its speed.
    const snap = 384;
    const request = { seq, cx: Math.round(cx / snap) * snap, cz: Math.round(cz / snap) * snap,
      alt: clampedAlt, renderDistM, half, field: woodlands.field };

    if (worker && !workerFailed) {
      inFlightSeq = seq;
      worker.postMessage(request);
    } else {
      const built = buildMiddleEarthTerrain(request);
      applyTerrainBuffers({ ...built, request });
    }
  }

  // --- 2. Streamed On-Demand HD Landmarks ---
  const landmarksGroup = new THREE.Group();
  landmarksGroup.name = 'MiddleEarth_Landmarks';
  worldGroup.add(landmarksGroup);

  const landmarkSpecs = [
    {
      id: 'minas-tirith',
      pos: POS.minasTirith,
      marginM: 4500,
      async build() {
        return buildMinasTirithLandmark({
          signal: lifetime.signal, clock, alpineAlb, alpineNrm, ENV_U, renderDistU, doomWorldXZ: POS.mountDoom, posXZ: POS.minasTirith,
        });
      },
    },
    {
      id: 'osgiliath',
      pos: POS.osgiliath,
      marginM: 3500,
      build() {
        return buildOsgiliathLandmark({
          clock, smokeTex, alpineAlb, alpineNrm, earthAlb, ENV_U, renderDistU, doomWorldXZ: POS.mountDoom, posXZ: POS.osgiliath,
        });
      },
    },
    {
      id: 'minas-morgul',
      pos: POS.minasMorgul,
      marginM: 3500,
      build() {
        return buildMinasMorgulLandmark({
          clock, ENV_U, renderDistU, doomWorldXZ: POS.mountDoom, posXZ: POS.minasMorgul,
        });
      },
    },
    {
      id: 'mount-doom',
      pos: POS.mountDoom,
      marginM: 12000, // Tall 5,500m ash plume remains visible across Gondor -> Mordor vistas!
      build() {
        return buildMountDoomLandmark({
          clock, turbTex, ENV_U, renderDistU, doomWorldXZ: POS.mountDoom,
        });
      },
    },
    {
      id: 'barad-dur',
      pos: POS.baradDur,
      marginM: 10000, // 1,350m tower + Eye of Sauron pierces the horizon from Minas Tirith (44.7 km)!
      async build() {
        return buildBaradDurLandmark({
          signal: lifetime.signal, clock, ENV_U, renderDistU, doomWorldXZ: POS.mountDoom, posXZ: POS.baradDur,
        });
      },
    },
    {
      id: 'helms-deep',
      pos: POS.helmsDeep,
      marginM: 2500,
      build() {
        return buildHelmsDeepLandmark({
          clock, alpineAlb, alpineNrm, earthAlb, ENV_U, renderDistU, doomWorldXZ: POS.mountDoom, posXZ: POS.helmsDeep,
        });
      },
    },
    {
      id: 'edoras',
      pos: POS.edoras,
      marginM: 2500,
      build() {
        return buildEdorasLandmark({
          ENV_U, renderDistU, doomWorldXZ: POS.mountDoom, posXZ: POS.edoras,
        });
      },
    },
    {
      id: 'black-gate',
      pos: POS.blackGate,
      marginM: 3500,
      build() {
        return buildBlackGateLandmark({
          clock, ENV_U, renderDistU, doomWorldXZ: POS.mountDoom, posXZ: POS.blackGate,
        });
      },
    },
  ];

  /** Map<id, { state: 'loading'|'ready'|'failed', root: THREE.Group|null }> */
  const landmarkState = new Map();

  function updateLandmarks(cx, cy, cz) {
    for (const spec of landmarkSpecs) {
      const dist = hypot(cx - spec.pos.x, cz - spec.pos.z);
      const visible = dist <= renderDistM + spec.marginM;
      let entry = landmarkState.get(spec.id);

      if (visible && !entry) {
        entry = { state: 'loading', root: null };
        landmarkState.set(spec.id, entry);
        try {
          const maybePromise = spec.build();
          if (maybePromise && typeof maybePromise.then === 'function') {
            maybePromise
              .then((built) => {
                if (lifetime.signal.aborted) {
                  releaseObjectTree(built);
                  return;
                }
                if (built) {
                  entry.state = 'ready';
                  entry.root = built;
                  built.visible = hypot((lastCamPos?.x ?? cx) - spec.pos.x, (lastCamPos?.z ?? cz) - spec.pos.z) <= renderDistM + spec.marginM;
                  landmarksGroup.add(built);
                } else {
                  entry.state = 'failed';
                }
              })
              .catch((err) => {
                if (!lifetime.signal.aborted) {
                  console.warn(`[middleEarthWorld] Landmark ${spec.id} skipped:`, err?.message || err);
                }
                entry.state = 'failed';
              });
          } else if (maybePromise) {
            entry.state = 'ready';
            entry.root = maybePromise;
            maybePromise.visible = visible;
            landmarksGroup.add(maybePromise);
          } else {
            entry.state = 'failed';
          }
        } catch (err) {
          console.warn(`[middleEarthWorld] Landmark ${spec.id} build error:`, err?.message || err);
          entry.state = 'failed';
        }
      }

      if (entry?.root) {
        entry.root.visible = visible;
        if (visible && spec.id === 'barad-dur' && entry.root.userData.light) {
          entry.root.userData.light.intensity = 28 + 10 * mSin((clock.value || 0) * 3.8);
        } else if (visible && spec.id === 'mount-doom' && entry.root.userData.light) {
          entry.root.userData.light.intensity = 34 + 12 * mSin((clock.value || 0) * 2.5);
        } else if (visible && spec.id === 'minas-morgul' && entry.root.userData.light) {
          entry.root.userData.light.intensity = 12 + 5 * mSin((clock.value || 0) * 1.45);
        }
      }
    }
  }

  // --- 3. Streamed Regional Woodlands ---
  const woodlands = createRegionalWoodlands({
    grown, atmosphere, sheets, valleySurface, valleyWooded, riverIsenDist, clock, renderer,
    parent: worldGroup,
    renderDistU,
    ENV_U,
    doomWorldXZ: POS.mountDoom,
  });
  woodlands.onChange = () => { forceRefresh = true; };
  if (typeof window !== 'undefined') window.__regionalWoods = woodlands;

  // --- 4. Place Lookup & 1:1 Return of the King Cinema Poses ---
  const normalizedPlaces = Array.isArray(WORLD_PLACES) ? WORLD_PLACES : [];

  function findPlaceById(placeId) {
    const exact = normalizedPlaces.find((p) => p.id === placeId);
    if (exact) return exact;
    if (placeId === 'minas-tirith-mordor') {
      const mt = normalizedPlaces.find((p) => p.id === 'minas-tirith');
      return {
        id: 'minas-tirith-mordor',
        name: 'Minas Tirith — Vista to Mordor',
        region: 'Gondor',
        x: mt ? mt.x : POS.minasTirith.x,
        z: mt ? mt.z : POS.minasTirith.z,
        y: mt ? mt.y : sampleGroundY(POS.minasTirith.x, POS.minasTirith.z),
        range: 2200,
        description: 'High beside the White City Citadel, looking east across Pelennor Fields and ruined Osgiliath toward Mount Doom and Barad-dûr.',
      };
    }
    return null;
  }

  function getPlacePose(placeId) {
    const place = findPlaceById(placeId) || findPlaceById('isengard') || {
      id: placeId || 'isengard',
      name: 'Isengard',
      region: 'Rohan',
      x: 0,
      z: 0,
      y: 0,
      range: 1400,
      description: 'Ring of Isengard and the Tower of Orthanc.',
    };

    const wx = place.x;
    const wz = place.z;
    const wy = Number.isFinite(place.y) ? place.y : sampleGroundY(wx, wz);

    const summit = beacons.summitFor(place.id);
    if (summit) {
      return {
        pos: new THREE.Vector3(summit.x + 138, mMax(summit.y + 57,
          sampleGroundY(summit.x + 138, summit.z + 62) + 32), summit.z + 62),
        look: summit.clone().add(new THREE.Vector3(0, 15, 0)),
        fov: 44, speed: 65, place,
      };
    }

    // Hand-crafted 1:1 Return of the King Cinema Framing presets!
    if (place.id === 'minas-tirith-mordor') {
      const mtY = sampleGroundY(POS.minasTirith.x, POS.minasTirith.z);
      // Frame the sightline from the city to the tower crown.
      const camX = POS.minasTirith.x - 350;
      const camZ = POS.minasTirith.z + 245;
      const camGround = sampleGroundY(camX, camZ);
      const pos = new THREE.Vector3(camX, mMax(mtY + 335, camGround + 85), camZ);
      const look = eyeTarget.clone();
      return { pos, look, fov: 44, speed: 420, place };
    }

    if (place.id === 'minas-tirith') {
      const mtY = sampleGroundY(POS.minasTirith.x, POS.minasTirith.z);
      // Dramatic WNW 3/4 establishing vista showing all 7 gleaming white tiers backed IMMEDIATELY by towering Mindolluin cliffs!
      return {
        pos: new THREE.Vector3(POS.minasTirith.x + 1180, mtY + 245, POS.minasTirith.z + 520),
        look: new THREE.Vector3(POS.minasTirith.x - 95, mtY + 240, POS.minasTirith.z - 45),
        fov: 45,
        speed: 350,
        place,
      };
    }

    if (place.id === 'osgiliath') {
      const osgBankY = sampleGroundY(POS.osgiliath.x - 170, POS.osgiliath.z + 140);
      // Sweeping low vista over the ruined Dome of Stars, Gothic archways, rubble & crenellated Great Bridge across the Anduin
      return {
        pos: new THREE.Vector3(POS.osgiliath.x - 540, osgBankY + 135, POS.osgiliath.z + 380),
        look: new THREE.Vector3(POS.osgiliath.x + 210, osgBankY + 26, POS.osgiliath.z - 65),
        fov: 45,
        speed: 300,
        place,
      };
    }

    if (place.id === 'mount-doom') {
      const dY = sampleGroundY(POS.mountDoom.x, POS.mountDoom.z);
      return {
        pos: new THREE.Vector3(POS.mountDoom.x - 4200, dY + 860, POS.mountDoom.z + 2800),
        look: new THREE.Vector3(POS.mountDoom.x + 600, dY + 420, POS.mountDoom.z - 120),
        fov: 46,
        speed: 900,
        place,
      };
    }

    if (place.id === 'barad-dur') {
      const bY = sampleGroundY(POS.baradDur.x, POS.baradDur.z);
      return {
        pos: new THREE.Vector3(POS.baradDur.x - 2450, bY + 860, POS.baradDur.z - 920),
        look: eyeTarget.clone(),
        fov: 44,
        speed: 650,
        place,
      };
    }

    if (place.id === 'minas-morgul') {
      const mY = sampleGroundY(POS.minasMorgul.x, POS.minasMorgul.z);
      return {
        pos: new THREE.Vector3(POS.minasMorgul.x - 1420, mY + 320, POS.minasMorgul.z + 640),
        look: new THREE.Vector3(POS.minasMorgul.x + 40, mY + 145, POS.minasMorgul.z - 10),
        fov: 44,
        speed: 380,
        place,
      };
    }

    if (place.id === 'helms-deep') {
      const hY = sampleGroundY(POS.helmsDeep.x, POS.helmsDeep.z);
      const hdCamX = POS.helmsDeep.x + 110;
      const hdCamZ = POS.helmsDeep.z - 760;
      const hdCamGround = sampleGroundY(hdCamX, hdCamZ);
      return {
        pos: new THREE.Vector3(hdCamX, mMax(hY + 215, hdCamGround + 95), hdCamZ),
        look: new THREE.Vector3(POS.helmsDeep.x - 30, hY + 68, POS.helmsDeep.z + 40),
        fov: 45,
        speed: 320,
        place,
      };
    }

    if (place.id === 'edoras') {
      const eY = sampleGroundY(POS.edoras.x, POS.edoras.z);
      return {
        pos: new THREE.Vector3(POS.edoras.x - 720, eY + 185, POS.edoras.z - 620),
        look: new THREE.Vector3(POS.edoras.x, eY + 42, POS.edoras.z + 10),
        fov: 45,
        speed: 360,
        place,
      };
    }

    if (place.id === 'black-gate') {
      const bgY = sampleGroundY(POS.blackGate.x, POS.blackGate.z);
      return {
        pos: new THREE.Vector3(POS.blackGate.x - 480, bgY + 230, POS.blackGate.z - 1380),
        look: new THREE.Vector3(POS.blackGate.x, bgY + 85, POS.blackGate.z + 80),
        fov: 44,
        speed: 450,
        place,
      };
    }

    if (place.id === 'isengard') {
      return {
        pos: new THREE.Vector3(0, 235, 1260),
        look: new THREE.Vector3(0, 88, 0),
        fov: 45,
        speed: 220,
        place,
      };
    }

    // Honor authored cinema preset from WORLD_PLACES (e.g. Fangorn, Rivendell, Shire, Erebor, Misty Mountains)
    if (place.preset && Array.isArray(place.preset.eye) && Array.isArray(place.preset.target)) {
      const [ex, ey, ez] = place.preset.eye;
      const [tx, ty, tz] = place.preset.target;
      const span = clampNum(place.preset.rangeM || place.rangeM || place.range || 3000, 900, 14000);
      return {
        pos: new THREE.Vector3(ex, ey, ez),
        look: new THREE.Vector3(tx, ty, tz),
        fov: place.preset.fov || 45,
        speed: clampNum(span * 0.16, 220, 1400),
        place,
      };
    }

    // Generic scenic framing for any other Middle-earth destination in WORLD_PLACES
    const span = clampNum(place.rangeM || place.range || 3000, 900, 14000);
    const camX = wx - span * 0.42;
    const camZ = wz + span * 0.68;
    const camGround = sampleGroundY(camX, camZ);
    const camY = mMax(wy + span * 0.28, camGround + 160);
    return {
      pos: new THREE.Vector3(camX, camY, camZ),
      look: new THREE.Vector3(wx, wy + span * 0.04, wz),
      fov: 45,
      speed: clampNum(span * 0.18, 220, 1600),
      place,
    };
  }

  // --- 5. Runtime Update & Mordor Atmosphere Telemetry ---
  const _camPos = new THREE.Vector3();
  const _camDir = new THREE.Vector3();
  const _sampleTmp = {};

  function computeMordorAsh(cx, cz, dirX, dirZ) {
    // Distance into Mordor core (Mount Doom / Barad-dûr / Gorgoroth)
    const distDoom = hypot(cx - POS.mountDoom.x, cz - POS.mountDoom.z);
    const distBarad = hypot(cx - POS.baradDur.x, cz - POS.baradDur.z);
    const inMordor = smooth01(48000, 14000, mMin(distDoom, distBarad));

    // Gondor-to-Mordor east vista cue: when near Minas Tirith / Osgiliath looking east toward Mount Doom
    const distGondorEast = hypot(cx - POS.osgiliath.x, cz - POS.osgiliath.z);
    const nearGondorVista = smooth01(24000, 4000, distGondorEast);
    const toDoomLen = mMax(1, distDoom);
    const lookTowardDoom = clampNum((dirX * (POS.mountDoom.x - cx) + dirZ * (POS.mountDoom.z - cz)) / toDoomLen, 0, 1);
    const vistaCue = nearGondorVista * Math.pow(lookTowardDoom, 1.5) * 0.36;

    return clampNum(mMax(inMordor, vistaCue), 0, 1);
  }

  function findNearestPlace(cx, cz) {
    let best = null;
    let bestDist = Infinity;
    for (let i = 0; i < normalizedPlaces.length; i++) {
      const p = normalizedPlaces[i];
      const d = hypot(cx - p.x, cz - p.z);
      if (d < bestDist) {
        bestDist = d;
        best = p;
      }
    }
    return { place: best, dist: bestDist };
  }

  function update(camera, dt = 0, isFilmMode = false, screenHeight = 1080) {
    if (ownsClock && Number.isFinite(dt)) {
      clock.value += clampNum(dt, 0, 0.1);
    }

    if (camera) {
      if (typeof camera.getWorldPosition === 'function') {
        camera.getWorldPosition(_camPos);
      } else if (camera.position) {
        _camPos.copy(camera.position);
      }
      if (typeof camera.getWorldDirection === 'function') {
        camera.getWorldDirection(_camDir);
      } else {
        _camDir.set(1, 0, 0);
      }
    } else {
      _camPos.set(0, 200, 0);
      _camDir.set(0, 0, -1);
    }

    const cx = _camPos.x;
    const cy = _camPos.y;
    const cz = _camPos.z;
    lastCamPos = { x: cx, y: cy, z: cz };

    const distFromIsengardM = hypot(cx, cz);
    const isInIsengardHD = hypot(distFromIsengardM, cy) < ISENGARD_HD_RADIUS_M;
    const groundY = sampleGroundY(cx, cz, _sampleTmp);
    const altitudeM = mMax(0, cy - groundY);
    const { place: nearestPlace, dist: nearestDist } = findNearestPlace(cx, cz);

    // During 1:1 Isengard movie shots, hide distant continental overlays so film shots stay 100% identical & locked FPS!
    if (isFilmMode) {
      worldGroup.visible = false;
      return {
        isInIsengardHD: true,
        mordorAsh: 0,
        activePlace: 'isengard',
        nearestPlace: nearestPlace || findPlaceById('isengard'),
        distFromIsengardM,
        altitudeM,
        streaming: false,
        renderDistM,
      };
    }

    worldGroup.visible = true;
    requestTerrainStream(cx, cz, altitudeM);
    updateLandmarks(cx, cy, cz);
    woodlands.update(camera, screenHeight);
    beacons.update(camera, clock.value);

    const mordorAsh = computeMordorAsh(cx, cz, _camDir.x, _camDir.z);
    const activeThreshold = nearestPlace ? mMax(4200, (nearestPlace.rangeM || nearestPlace.range || 2400) * 1.45) : 4200;
    const activePlace = nearestPlace && nearestDist <= activeThreshold ? nearestPlace.id : null;

    return {
      isInIsengardHD,
      mordorAsh,
      activePlace,
      nearestPlace,
      distFromIsengardM,
      altitudeM,
      streaming: inFlightSeq > 0,
      renderDistM,
    };
  }

  function setRenderDistance(meters) {
    const next = clampNum(Number(meters) || DEFAULT_RENDER_DIST_M, MIN_RENDER_DIST_M, MAX_RENDER_DIST_M);
    renderDistM = next;
    renderDistU.value = next;
    forceRefresh = true;
    if (lastCamPos && worldGroup.visible) {
      const groundY = sampleGroundY(lastCamPos.x, lastCamPos.z, _sampleTmp);
      requestTerrainStream(lastCamPos.x, lastCamPos.z, mMax(40, lastCamPos.y - groundY));
    }
    return renderDistM;
  }

  function dispose() {
    lifetime.abort();
    if (worker) {
      try { worker.terminate(); } catch { /* noop */ }
      worker = null;
    }
    beacons.dispose();
    woodlands.dispose();
    for (const entry of landmarkState.values()) {
      if (entry.root) releaseObjectTree(entry.root);
    }
    landmarkState.clear();
    turbTex.dispose();
    unbindSierraWater();
    releaseObjectTree(worldGroup);
  }

  return {
    group: worldGroup,
    terrainMesh,
    eyeTarget,
    traceRoad(active) { trace.value = active ? 1 : 0; },
    get visibleTowerEye() {
      const tower = landmarkState.get('barad-dur')?.root;
      return worldGroup.visible && tower?.visible ? tower.userData.eye : null;
    },
    update,
    setRenderDistance,
    getPlacePose,
    dispose,
  };
}
