// WebGPU TSL Cinema Lighting, Caravaggio Chiaroscuro & Two Towers 35mm Film Grade
// for public/crossing/muster.mjs (Three.js r188dev WebGPU / TSL).
//
// Exports:
//   1. upgradeOrthancLookDev(orthanc, { clock, sunDirU })
//   2. upgradeStaffAndCandle(root, isSaruman)
//   3. applyTwoTowersFilmGrade(rgbNode, uvNode, clock, { gradeTintU, gradeSatU, nightU, ending })
import { THREE } from '../vendor/crossing-cf7c979f.mjs';

const {
  uniform, uint, float, vec2, vec3, vec4, texture, hash, clamp, max, min, mix, smoothstep,
  dot, length, floor, pow, sin, normalize, color, normalWorld, positionWorld, positionGeometry,
  cameraPosition, mx_noise_float,
} = THREE.TSL;

// =====================================================================
// INTERNAL HELPERS
// =====================================================================

/** Copy base PBR textures, transforms, and render flags onto a MeshPhysicalNodeMaterial. */
function copyBaseMaterial(dst, src) {
  dst.name = src.name || '';
  if (src.color) dst.color.copy(src.color);
  if (src.map) dst.map = src.map;
  if (src.normalMap) {
    dst.normalMap = src.normalMap;
    if (src.normalScale) dst.normalScale.copy(src.normalScale);
    if (src.normalMapType !== undefined) dst.normalMapType = src.normalMapType;
  }
  if (src.roughnessMap) dst.roughnessMap = src.roughnessMap;
  if (src.metalnessMap) dst.metalnessMap = src.metalnessMap;
  if (src.aoMap) {
    dst.aoMap = src.aoMap;
    dst.aoMapIntensity = src.aoMapIntensity ?? 1.0;
  }
  if (src.alphaMap) dst.alphaMap = src.alphaMap;
  if (src.emissive) dst.emissive.copy(src.emissive);
  if (src.emissiveMap) dst.emissiveMap = src.emissiveMap;
  if (src.emissiveIntensity !== undefined) dst.emissiveIntensity = src.emissiveIntensity;
  dst.transparent = !!src.transparent;
  dst.opacity = src.opacity ?? 1.0;
  dst.alphaTest = src.alphaTest ?? 0.0;
  dst.side = src.side ?? THREE.FrontSide;
  dst.depthWrite = src.depthWrite ?? !src.transparent;
  dst.depthTest = src.depthTest ?? true;
  dst.vertexColors = !!src.vertexColors;
  dst.flatShading = !!src.flatShading;
  dst.fog = src.fog ?? true;
  if (src.envMap) dst.envMap = src.envMap;
  if (src.envMapIntensity !== undefined) dst.envMapIntensity = src.envMapIntensity;
  return dst;
}

/** Upgrade or reuse a MeshPhysicalNodeMaterial without discarding existing TSL node graphs. */
function ensurePhysicalNodeMaterial(src) {
  if (src && src.isMeshPhysicalNodeMaterial) return src;
  const mat = new THREE.MeshPhysicalNodeMaterial();
  return copyBaseMaterial(mat, src);
}

/** Build a new MeshPhysicalNodeMaterial preserving maps & metadata from src. */
function toPhysicalNodeMaterial(src) {
  const mat = new THREE.MeshPhysicalNodeMaterial();
  return copyBaseMaterial(mat, src);
}

// =====================================================================
// EXPORT 1: ORTHANC CARAVAGGIO CHIAROSCURO LOOK-DEV
// =====================================================================

const ORTHANC_WINDOW_RE = /window|winglow/i;
const ORTHANC_IRON_RE = /iron|winbar|bar|grate|frame|metal/i;
const ORTHANC_PALANTIR_TABLE_RE = /palantirtable|palantir_table|tabletop/i;
const ORTHANC_PALANTIR_RE = /palantir|\borb\b/i;
const ORTHANC_FLAME_RE = /candleflame|cand_flame|flame/i;
const ORTHANC_WAX_RE = /candle|cand_wax|wax/i;
const ORTHANC_FLOOR_RE = /polishedfloor|chamber_floor/i;
const ORTHANC_BALCONY_RE = /balcony|parapet|ledge/i;

/**
 * Upgrade every mesh in Orthanc for Peter Jackson / Two Towers Caravaggio chiaroscuro:
 *  - WindowGlow / leaded glass -> moody dark smoky teal frosted glass (never blinding white)
 *  - Obsidian / stone / balcony / tower / walls -> glossy wet carved black obsidian with clearcoat rim catch
 *  - Palantír orb -> ultra-glossy volcanic glass with smoldering deep-amber inner Eye core
 *  - Preserves CandleFlame & CandleWax and returns `{ windowGlowMats, candleFlameMats }`
 *    so muster.mjs can continue animating `emissiveIntensity` per shot (`inChamber`).
 */
export function upgradeOrthancLookDev(orthanc, { clock, sunDirU, obsidianAlb, obsidianNrm } = {}) {
  const windowGlowMats = [];
  const candleFlameMats = [];
  const seenWindow = new Set();
  const seenFlame = new Set();
  const upgraded = new Map();

  const sunNode = sunDirU || uniform(new THREE.Vector3(-0.34, 0.16, -0.92).normalize());
  const timeNode = clock || uniform(0.0);

  const cloneNormalMap = (src, rx, ry) => {
    if (!src) return null;
    const t = src.clone();
    t.wrapS = t.wrapT = THREE.RepeatWrapping;
    t.repeat.set(rx, ry);
    t.needsUpdate = true;
    return t;
  };
  const spireNrm = cloneNormalMap(obsidianNrm, 5, 14);
  const balcNrm = cloneNormalMap(obsidianNrm, 4, 4);
  const floorNrm = cloneNormalMap(obsidianNrm, 3, 5);

  const upgradeMat = (mesh, mat) => {
    if (!mat) return mat;
    if (upgraded.has(mat)) return upgraded.get(mat);

    const meshName = mesh.name || '';
    const matName = mat.name || '';
    const tag = `${meshName} ${matName}`;

    // 1. CandleFlame: keep warm amber flame animatable via `emissiveIntensity`
    if (matName.includes('CandleFlame') || ORTHANC_FLAME_RE.test(tag)) {
      const next = ensurePhysicalNodeMaterial(mat);
      next.name = matName || 'Orthanc_CandleFlame';
      next.color.setHex(0xffb848);
      next.emissive.setHex(0xff9828);
      next.emissiveIntensity = mat.emissiveIntensity ?? 1.2;
      next.roughness = 0.12;
      next.metalness = 0.0;
      upgraded.set(mat, next);
      if (!seenFlame.has(next)) {
        seenFlame.add(next);
        candleFlameMats.push(next);
      }
      return next;
    }

    // 2. CandleWax: keep warm beeswax excluded from black obsidian upgrade
    if (ORTHANC_WAX_RE.test(tag)) {
      const next = ensurePhysicalNodeMaterial(mat);
      next.roughness = 0.58;
      next.metalness = 0.0;
      next.clearcoat = 0.10;
      next.clearcoatRoughness = 0.44;
      upgraded.set(mat, next);
      return next;
    }

    // 3. WindowGlow / frosted leaded glass: moody dark smoky slate-teal (ZERO blinding white/cyan panels!)
    //    Keep `emissive` + `emissiveIntensity` unbound by `emissiveNode` so muster.mjs's live
    //    per-shot `wm.emissiveIntensity = ...` animation continues working smoothly!
    if (
      matName.includes('WindowGlow') ||
      (ORTHANC_WINDOW_RE.test(tag) && !ORTHANC_IRON_RE.test(tag))
    ) {
      const next = toPhysicalNodeMaterial(mat);
      next.name = matName || 'Orthanc_WindowGlow';
      next.color.setHex(0x1b303c);
      next.emissive.setHex(0x32586c);
      next.emissiveIntensity = 0.24;
      next.roughness = 0.26;
      next.metalness = 0.10;
      next.clearcoat = 0.36;
      next.clearcoatRoughness = 0.24;
      next.envMapIntensity = 0.78;
      upgraded.set(mat, next);
      if (!seenWindow.has(next)) {
        seenWindow.add(next);
        windowGlowMats.push(next);
      }
      return next;
    }

    // 4. Palantír Seeing-Stone orb (Movie Row 2): dormant pitch-black mirror-polished volcanic
    //    obsidian glass with ONLY a razor-thin cold specular reflection on its top curve!
    //    Exclude `Orthanc_PalantirTable` / `TableTop` so the table gets polished obsidian stone!
    if (ORTHANC_PALANTIR_RE.test(tag) && !ORTHANC_PALANTIR_TABLE_RE.test(tag)) {
      const next = toPhysicalNodeMaterial(mat);
      next.name = matName || 'Orthanc_Palantir';
      next.color.setHex(0x020406);
      next.roughness = 0.03;
      next.metalness = 0.04;
      next.clearcoat = 1.0;
      next.clearcoatRoughness = 0.02;
      next.ior = 1.54;
      next.reflectivity = 0.85;
      next.envMapIntensity = 0.45;
      next.emissive.setHex(0x000000);
      next.emissiveIntensity = 0.0;

      // Jet-black obsidian sphere with razor-thin cold window specular arc on its upper curve (~5x dimmer!)
      const N = normalize(normalWorld);
      const V = normalize(cameraPosition.sub(positionWorld));
      const ndotv = clamp(dot(N, V), 0.0001, 1.0);
      const fres = pow(float(1.0).sub(ndotv), float(4.2));
      const topWindowRefl = smoothstep(0.48, 0.94, N.y).mul(0.05);
      const coldSheen = vec3(0.18, 0.36, 0.48).mul(fres.mul(0.14).add(topWindowRefl));
      const deepAbyss = vec3(0.004, 0.008, 0.014).mul(pow(ndotv, float(2.2)));
      next.emissiveNode = coldSheen.add(deepAbyss);

      upgraded.set(mat, next);
      return next;
    }

    // 5. Orthanc wrought-iron window bars / fittings
    if (ORTHANC_IRON_RE.test(tag)) {
      const next = toPhysicalNodeMaterial(mat);
      next.color.setHex(0x14181e);
      next.roughness = 0.34;
      next.metalness = 0.86;
      next.clearcoat = 0.22;
      next.clearcoatRoughness = 0.26;
      next.envMapIntensity = 1.25;
      upgraded.set(mat, next);
      return next;
    }

    // 6. All remaining stone / obsidian / balcony / tower / wall / floor meshes:
    //    Carved wet volcanic obsidian with crisp slate specular rims along 4-fold vertical ribs
    //    (f_35.jpg) and smooth distance roughness lift so Shot 6 & Aerial never moiré-shimmer!
    const next = toPhysicalNodeMaterial(mat);
    const isPolishedFloor = ORTHANC_FLOOR_RE.test(tag);
    const isPalantirTable = ORTHANC_PALANTIR_TABLE_RE.test(tag);
    const isBalcony = ORTHANC_BALCONY_RE.test(tag) || isPalantirTable;
    const isSpire = !isPolishedFloor && !isBalcony;

    next.color.multiplyScalar(isPolishedFloor ? 0.52 : (isBalcony ? 0.48 : 0.56));
    next.roughness = isPolishedFloor ? 0.20 : (isBalcony ? 0.32 : 0.34);
    next.metalness = 0.22;
    next.clearcoat = isPolishedFloor ? 0.62 : (isBalcony ? 0.48 : 0.56);
    next.clearcoatRoughness = isPolishedFloor ? 0.18 : (isBalcony ? 0.24 : 0.22);
    next.envMapIntensity = isPolishedFloor ? 1.05 : (isBalcony ? 0.88 : 1.12);
    next.specularIntensity = 0.98;

    if (obsidianNrm) {
      next.normalMap = isPolishedFloor ? floorNrm : (isBalcony ? balcNrm : spireNrm);
      const nAmp = isPolishedFloor ? 0.42 : (isBalcony ? 1.12 : 0.88);
      next.normalScale.set(nAmp, nAmp);
    }

    const N = normalize(normalWorld);
    const V = normalize(cameraPosition.sub(positionWorld));
    const L = normalize(sunNode);
    const camDist = length(cameraPosition.sub(positionWorld));
    // Smooth anti-moiré distance ramps: 0 on close balcony/chamber, 1 at Shot 6 & Aerial distances
    const farDist = smoothstep(float(18.0), float(115.0), camDist);
    const aerialDist = smoothstep(float(85.0), float(240.0), camDist);
    const grainDamp = float(1.0).sub(farDist.mul(0.75));

    // Upward-facing horizontal stone mask (0 on vertical carved Gothic flutes -> 1 on flat balcony ledges)
    const horizMask = smoothstep(0.45, 0.85, N.y);

    // Exact world-space mask for the Palantír table top (center x=1.45, z=17.19, y=34.09 inside Orthanc_Balcony,
    // or any dedicated `Orthanc_PalantirTable` / `Orthanc_Balcony_TableTop` mesh!)
    let palantirTableMask = float(0.0);
    if (isPalantirTable) {
      palantirTableMask = smoothstep(0.62, 0.92, N.y);
    } else if (isBalcony) {
      const palDistXZ = length(positionWorld.xz.sub(vec2(1.45, 17.19)));
      palantirTableMask = smoothstep(1.38, 1.02, palDistXZ)
        .mul(smoothstep(33.78, 34.02, positionWorld.y))
        .mul(smoothstep(34.28, 34.12, positionWorld.y))
        .mul(smoothstep(0.62, 0.92, N.y));
    }

    // Macro wet volcanic patches + distance-damped fine stone grain (eliminates distant shimmer)
    const wetVar = mx_noise_float(positionWorld.mul(0.22)).mul(0.052);
    const rockGrain = mx_noise_float(positionWorld.mul(3.4)).mul(grainDamp);
    const rockGrain01 = clamp(rockGrain.mul(0.5).add(0.5), 0.0, 1.0);
    const fineRoughVar = rockGrain.mul(0.030);

    // Carved Gothic vertical obsidian flutes gleam wet up close (0.24..0.32), lifting smoothly
    // with distance (+0.10 far / +0.12 aerial on spire) so Shot 6 retains crisp cold-silver
    // basalt specular streaks down the vertical ribs while Aerial stays free of moiré!
    const distRoughLift = isSpire
      ? farDist.mul(0.10).add(aerialDist.mul(0.12))
      : farDist.mul(0.09);
    const vertRough = float(isPolishedFloor ? 0.19 : 0.24).add(wetVar).add(distRoughLift);
    const horizRough = float(isPolishedFloor ? 0.22 : (isBalcony ? 0.46 : 0.42))
      .add(wetVar.mul(0.70))
      .add(fineRoughVar)
      .add(distRoughLift.mul(0.55));
    const stoneRough = clamp(mix(vertRough, horizRough, horizMask), 0.22, 0.62);
    const floorRough = clamp(mix(float(0.17), float(0.25), rockGrain01).add(wetVar.mul(0.5)), 0.15, 0.30);
    const baseRoughNode = isPolishedFloor ? floorRough : stoneRough;
    next.roughnessNode = mix(baseRoughNode, float(0.18), palantirTableMask);

    // Wet volcanic obsidian clearcoat: crisp conchoidal glass sheen on vertical flutes up close
    // and at Shot 6 distance (f_35.jpg), broadening only at aerial distance to prevent aliasing!
    const spireCoatDamp = isSpire ? mix(float(1.0), float(0.76), farDist) : float(1.0);
    const baseCoat = isPolishedFloor
      ? float(0.62)
      : mix(float(isBalcony ? 0.56 : 0.58), float(isBalcony ? 0.18 : 0.22), horizMask).mul(spireCoatDamp);
    const distCoatRoughLift = isSpire
      ? farDist.mul(0.12).add(aerialDist.mul(0.14))
      : farDist.mul(0.10);
    const baseCoatRough = isPolishedFloor
      ? float(0.18)
      : clamp(
          mix(float(isBalcony ? 0.20 : 0.20), float(isBalcony ? 0.42 : 0.38), horizMask).add(distCoatRoughLift),
          0.16,
          0.62,
        );
    next.clearcoatNode = mix(baseCoat, float(0.78), palantirTableMask);
    next.clearcoatRoughnessNode = mix(baseCoatRough, float(0.14), palantirTableMask);
    next.metalnessNode = mix(mix(float(0.24), float(0.12), horizMask), float(0.24), palantirTableMask);
    next.specularIntensityNode = mix(
      mix(float(0.98), float(isPolishedFloor ? 0.84 : 0.54), horizMask),
      float(0.92),
      palantirTableMask,
    );

    // World-space carved Gothic obsidian albedo map blended seamlessly with base dark obsidian tone
    const stoneFactor = vec3(next.color.r, next.color.g, next.color.b);
    const stoneMap = mat.map ? texture(mat.map) : null;
    let baseStoneRgb = stoneMap ? stoneMap.rgb.mul(stoneFactor) : stoneFactor;
    if (obsidianAlb) {
      const uvScale = isSpire ? 0.11 : (isPolishedFloor ? 0.22 : 0.26);
      const triU = positionWorld.x.add(positionWorld.z).mul(uvScale);
      const triV = isPolishedFloor ? positionWorld.z.mul(uvScale) : positionWorld.y.mul(uvScale);
      const carvedSample = texture(obsidianAlb, vec2(triU, triV)).rgb;
      const carvedTone = carvedSample.mul(isPolishedFloor ? 0.32 : (isBalcony ? 0.44 : 0.52));
      baseStoneRgb = mix(baseStoneRgb, carvedTone, float(isPolishedFloor ? 0.65 : 0.78));
    }
    const horizWeathered = mix(float(1.0), mix(float(0.76), float(0.92), rockGrain01), horizMask);
    const obsidianRgb = baseStoneRgb.mul(horizWeathered);
    // Deep polished obsidian black-teal tint on Palantír table top
    next.colorNode = mix(obsidianRgb, color(0x091218), palantirTableMask.mul(0.74));

    // Crisp wet slate specular rims along 4-fold vertical ribs (f_35.jpg) + restrained moody obsidian
    // balcony bevel catch (f_23.jpg, f_30.jpg — never glowing neon cyan!).
    const ndotv = clamp(dot(N, V), 0.0, 1.0);
    const fres = clamp(float(1.0).sub(ndotv), 0.0001, 1.0);
    const rimExp = isSpire ? mix(float(3.4), float(2.6), farDist) : float(3.6);
    const rim = pow(fres, rimExp);
    const vertRibMask = float(1.0).sub(horizMask.mul(0.88));
    const bevelSkyFacing = smoothstep(-0.24, 0.44, N.y)
      .mul(vertRibMask)
      .mul(smoothstep(-0.18, 0.14, L.y));
    const coolRibGain = isSpire ? mix(float(0.13), float(0.22), farDist) : float(0.09);
    const coolRibColor = isSpire ? color(0x88aec8) : color(0x5c84a2);
    const archRimLight = coolRibColor.mul(rim).mul(bevelSkyFacing).mul(coolRibGain);
    // Dramatic cold-silver overcast specular streaks catching down Orthanc's fluted vertical basalt ribs (f_35.jpg)
    const skyKeyDir = normalize(vec3(-0.34, 0.58, 0.74));
    const Hsky = normalize(skyKeyDir.add(V));
    const basaltSpecStreak = isSpire
      ? color(0xb2cadc)
          .mul(pow(clamp(dot(N, Hsky), 0.0001, 1.0), float(30.0)))
          .mul(bevelSkyFacing)
          .mul(mix(float(0.10), float(0.22), farDist))
      : vec3(0.0);
    // Subtle warm silver-amber cloud-break grazing highlight along Orthanc's sunlit right flank (f_35.jpg)
    const sunFlankRim = isSpire
      ? color(0xc8b496)
          .mul(pow(fres, float(2.5)))
          .mul(smoothstep(0.05, 0.78, dot(N, L)))
          .mul(vertRibMask)
          .mul(mix(float(0.05), float(0.12), farDist))
      : vec3(0.0);
    const tableSheen = color(0x2f6882)
      .mul(mix(float(0.18), float(0.85), pow(fres, float(2.4))))
      .mul(palantirTableMask)
      .mul(0.16);
    next.emissiveNode = archRimLight.add(basaltSpecStreak).add(sunFlankRim).add(tableSheen);

    upgraded.set(mat, next);
    return next;
  };

  orthanc.traverse((o) => {
    if (!o.isMesh) return;
    o.castShadow = false;
    o.receiveShadow = true;
    o.frustumCulled = false;

    if (Array.isArray(o.material)) {
      o.material = o.material.map((m) => upgradeMat(o, m));
    } else if (o.material) {
      o.material = upgradeMat(o, o.material);
    }
  });

  return { windowGlowMats, candleFlameMats };
}

// =====================================================================
// EXPORT 2: SARUMAN STAFF & ROBE / GRÍMA VELVET, FUR & CANDLE LOOK-DEV
// =====================================================================

const EXCLUDE_ORB_RE = /mouth|cavity|eye|cornea|iris|sclera|tear|teeth|tooth|tongue|head|face|skin|hair|beard/i;
const ORB_NAME_RE = /orb|crystal|sphere/i;
const STAFF_ORB_GLB_RE = /^material\.003$|^object_4$|^object_0$/i;
const STAFF_METAL_RE = /staff|metal_baton|baton/i;
const STAFF_METAL_NODE_RE = /^object_10$|^object_14$/i;
const SARUMAN_ROBE_RE = /robe|sleeve|cloak|brocade|ivory|costume/i;
const GRIMA_FABRIC_RE = /velvet|coat|fur|collar|cloak|robe|costume/i;
const CANDLE_HOLDER_RE = /candlestick|candleholder|holder_metal/i;
const CANDLE_WICK_RE = /wick/i;
const CANDLE_RE = /candle/i;

function isBrightEmissiveProp(mat) {
  if (!mat || !mat.emissive) return false;
  const emLum =
    (mat.emissive.r * 0.2126 + mat.emissive.g * 0.7152 + mat.emissive.b * 0.0722) *
    (mat.emissiveIntensity ?? 1.0);
  return emLum > 0.45;
}

function isSarumanStaffOrb(mesh, mat) {
  const meshName = mesh?.name || '';
  const matName = mat?.name || '';
  const tag = `${meshName} ${matName}`;
  if (EXCLUDE_ORB_RE.test(tag)) return false;
  return (
    ORB_NAME_RE.test(tag) ||
    STAFF_ORB_GLB_RE.test(matName) ||
    STAFF_ORB_GLB_RE.test(meshName) ||
    isBrightEmissiveProp(mat)
  );
}

/**
 * Scale about the bind-space centre so the stone stays seated through a
 * wrist turn. Only the fitted prop has an oval stone.
 */
function scaleStaffOrbGeometry(mesh, factor, vertical = factor) {
  if (!mesh || !mesh.geometry || mesh.userData?._staffOrbScaled) return;
  const srcGeo = mesh.geometry;
  const srcPos = srcGeo.attributes?.position;
  if (!srcPos || srcPos.count === 0) return;

  const geo = srcGeo.clone();
  geo.computeBoundingBox();
  const center = new THREE.Vector3();
  geo.boundingBox.getCenter(center);

  // Transform the normals as well so the reflections follow the oval.
  const fit = new THREE.Matrix4().makeScale(factor, vertical, factor);
  fit.setPosition(center.x * (1 - factor), center.y * (1 - vertical), center.z * (1 - factor));
  geo.applyMatrix4(fit);
  geo.computeBoundingSphere();
  mesh.geometry = geo;
  mesh.userData = { ...mesh.userData, _staffOrbScaled: true };
}

/**
 * Slenderize Saruman's Staff of Orthanc prong head (`Object_10` / `Metal_baton`) radially in X/Z
 * around its shaft axis so the prongs read as sleek, sharp-pronged fluted black obsidian hugging
 * the glowing orb instead of a chunky wide paddle (exact match to Movie Panels 3, 4, 5 & 6!).
 */
function slenderizeStaffProngs(mesh, radialFactor = 0.54) {
  if (!mesh || !mesh.geometry || mesh.userData?._staffProngsSlimmed) return;
  const srcGeo = mesh.geometry;
  const srcPos = srcGeo.attributes?.position;
  if (!srcPos || srcPos.count === 0) return;

  const geo = srcGeo.clone();
  geo.computeBoundingBox();
  const center = new THREE.Vector3();
  geo.boundingBox.getCenter(center);

  const gp = geo.attributes.position;
  for (let i = 0; i < gp.count; i++) {
    gp.setXYZ(
      i,
      center.x + (gp.getX(i) - center.x) * radialFactor,
      gp.getY(i),
      center.z + (gp.getZ(i) - center.z) * radialFactor,
    );
  }
  gp.needsUpdate = true;
  geo.computeVertexNormals();
  geo.computeBoundingBox();
  geo.computeBoundingSphere();
  mesh.geometry = geo;
  mesh.userData = { ...mesh.userData, _staffProngsSlimmed: true };
}

// Both costumes include the hands in the same skinned draw. The cuffs share
// hand weights, but the painted skin has much lower packed roughness. Intersect
// the hand bounds in bind space with that map so embroidery stays on cloth.
function costumeMaterial(mat, ivory, fabricMap, fabricNormal) {
  const next = ensurePhysicalNodeMaterial(mat);
  const p = positionGeometry;
  const packed = mat.roughnessMap ? texture(mat.roughnessMap).g : float(0.9);
  const grip = smoothstep(0.115, 0.151, p.z)
    .mul(smoothstep(0.14, 0.175, p.x.negate())).mul(smoothstep(1.37, 1.41, p.y));
  const hands = ivory ? max(grip, smoothstep(0.25, 0.30, p.z)) : smoothstep(0.20, 0.26, p.z);
  const skin = hands.mul(float(1).sub(smoothstep(0.69, 0.83, packed)));
  const cloth = float(1).sub(skin);

  // The costume atlases average 0.32 and 0.48 UV units per metre. Follow
  // their UVs along the sleeves so the woven relief moves with the folds.
  const tile = THREE.TSL.uv().mul(ivory ? 11 : 8);
  const weights = vec3(0.2126, 0.7152, 0.0722);
  const base = mat.map ? texture(mat.map).rgb : vec3(mat.color.r, mat.color.g, mat.color.b);
  const lum = dot(base, weights);
  const grain = fabricMap ? dot(texture(fabricMap, tile).rgb, weights) : float(ivory ? 0.34 : 0.012);
  // Linear-light ranges of the supplied weave and pile. The dark velvet
  // concentrates around 0.007, with a few much brighter embroidered flecks.
  const thread = ivory ? smoothstep(0.17, 0.51, grain) : smoothstep(0.002, 0.021, grain);
  if (fabricNormal) {
    const fold = mat.normalMap ? texture(mat.normalMap).rgb : vec3(0.5, 0.5, 1);
    const yarn = texture(fabricNormal, tile).xy.sub(0.5).mul(cloth).mul(ivory ? 0.38 : 0.96);
    const xy = fold.xy.sub(0.5).mul(mix(float(0.7), float(ivory ? 0.72 : 1.06), cloth)).add(yarn).add(0.5);
    const detail = THREE.TSL.normalMap(vec3(xy, fold.z));
    if (ivory) {
      // Give the long back pleats a common curvature. Keep the sleeves
      // free to rotate out of this frame when the arms rise.
      const back = smoothstep(0.075, 0.145, p.z.negate())
        .mul(float(1).sub(smoothstep(1.04, 1.45, p.y)))
        .mul(float(1).sub(smoothstep(0.15, 0.26, THREE.TSL.abs(p.x))));
      const curve = THREE.TSL.modelViewMatrix.mul(vec4(p.x.mul(2.1), 0.05, -1, 0)).xyz;
      next.normalNode = normalize(mix(detail, normalize(curve), back.mul(0.46)));
    } else {
      next.normalNode = detail;
    }
    next.normalMap = null;
  }

  let fabric, trim, sheen;
  if (ivory) {
    // The stock atlas bakes near-black lighting into the undersides of
    // the folded sleeves. Recover a diffuse linen colour there, retaining
    // contrast in the embroidery and leaving the boots and hands alone.
    const side = smoothstep(0.105, 0.23, THREE.TSL.abs(p.x));
    const back = float(1).sub(smoothstep(-0.09, 0.075, p.z));
    const panel = max(back, side).mul(smoothstep(0.09, 0.24, p.y));
    const ambient = smoothstep(0.012, 0.53, lum).oneMinus();
    const lift = ambient.mul(panel.mul(0.15).add(0.036)).mul(smoothstep(0.07, 0.14, p.y));
    const weave = mix(vec3(lum), base, float(0.24)).add(lift).mul(vec3(1.06, 1.04, 1.015));
    fabric = weave.mul(mix(float(0.93), float(1.07), thread));
    const lapel = smoothstep(1.14, 1.46, p.y).mul(smoothstep(0.036, 0.085, p.z));
    const sash = float(1).sub(smoothstep(0.035, 0.060, THREE.TSL.abs(p.y.sub(1.105))));
    trim = max(lapel, sash).mul(thread).mul(cloth);
    sheen = mix(vec3(0.15, 0.145, 0.14), vec3(0.33, 0.31, 0.28), trim);
  } else {
    // The coat atlas is very dark (median sRGB 14). Preserve its local value
    // range and separate the warmer clasp and collar braid from the pile.
    const braid = smoothstep(0.001, 0.014, base.r.sub(base.b))
      .mul(float(1).sub(smoothstep(0.60, 0.90, packed)));
    trim = braid.mul(cloth);
    const velvet = base.mul(vec3(1.35, 1.48, 1.59)).add(vec3(0.0028, 0.0036, 0.0044));
    const bronze = base.mul(1.48).add(vec3(0.060, 0.038, 0.017));
    fabric = mix(velvet, bronze, trim).mul(mix(float(0.78), float(1.28), thread));
    // The crest of each fold catches a soft nap highlight. Keep that
    // response off the metal clasp and the bare hands on the same atlas.
    sheen = mix(vec3(0.035, 0.042, 0.05), vec3(0.115, 0.131, 0.146), thread)
      .mul(float(1).sub(trim));
  }
  const handRgb = mix(vec3(lum), base, float(ivory ? 0.62 : 0.48)).mul(ivory ? 1.24 : 1.05);
  next.colorNode = mix(fabric, handRgb, skin);
  next.roughnessNode = mix(float(ivory ? 0.86 : 0.91).sub(thread.mul(0.09)).sub(trim.mul(ivory ? 0.26 : 0.39)),
    clamp(packed, 0.47, 0.65), skin);
  next.metalnessMap = null;
  next.metalnessNode = trim.mul(ivory ? 0.07 : 0.50);
  next.specularIntensity = 0.42;
  next.sheenNode = sheen.mul(cloth);
  next.sheenRoughnessNode = mix(float(0.76), float(ivory ? 0.57 : 0.51), thread).sub(trim.mul(0.11));
  next.envMapIntensity = ivory ? 0.50 : 0.65;
  return next;
}

// The rigid staff and its stone are skinned to the same hand. Reshape
// only the existing four flutes in bind space, preserving the central
// spindle, bevel seams, shaft, UVs and weights. Dimensions in millimetres:
// source height, fitted height, inside radius, outside radius, half-width.
const crownProfile = [
  [1526, 1526, 11.5, 15.5, 3.4],
  [1559, 1551, 10,   21,   4],
  [1580, 1568,  9,   24,   4],
  [1590, 1578,  9,   26,   4],
  [1602, 1588,  8,   29,   4.5],
  [1625, 1604,  8,   36,   5],
  [1633, 1610,  8,   30,   4.7],
  [1641, 1616,  8,   26,   4.4],
  [1656, 1630,  8,   21,   4.2],
  [1674, 1645,  7,   19,   4.2],
  [1689, 1657,  7,   20,   4.4],
  [1705, 1668,  7,   24,   4.8],
  [1713, 1673,  7,   28,   5],
  [1721, 1678,  7,   34,   5.2],
  [1730, 1683,  7,   43,   5.6],
  [1738, 1688,  7,   53,   6],
  [1745, 1702,  7,   54,   6],
  [1752, 1715,  9,   55,   6],
  [1759, 1728, 24,   56,   5.8],
  [1767, 1741, 31,   57,   5.5],
  [1775, 1755, 33.3, 58,   5.2],
  [1783, 1768, 34,   59,   5],
  [1800, 1791, 39,   61,   4.4],
  [1842, 1833, 52,   64,   2.8],
  [1886, 1874, 66,   67,   0.55],
];

function shapeStaffCrown(mesh) {
  if (mesh.userData.crownShaped) return;
  const geo = mesh.geometry.clone();
  geo.computeBoundingBox();
  const axis = geo.boundingBox.getCenter(new THREE.Vector3());
  const pos = geo.attributes.position;
  const rings = new Map();
  const base = Math.PI / 15; // exported flute centres are 12° from +Z
  const quarter = Math.PI / 2;
  for (let i = 0; i < pos.count; i++) {
    const y = pos.getY(i);
    if (y < 1.525) continue;
    const x = pos.getX(i) - axis.x, z = pos.getZ(i) - axis.z;
    const sector = Math.round((Math.atan2(x, z) - base) / quarter);
    const angle = base + quarter * sector;
    const radial = x * Math.sin(angle) + z * Math.cos(angle);
    const tangent = x * Math.cos(angle) - z * Math.sin(angle);
    let ring = rings.get(y);
    if (!ring) {
      ring = { inner: Infinity, outer: 0, width: 0, points: [] };
      rings.set(y, ring);
    }
    ring.inner = Math.min(ring.inner, radial);
    ring.outer = Math.max(ring.outer, radial);
    ring.width = Math.max(ring.width, Math.abs(tangent));
    ring.points.push({ i, sector, radial, tangent });
  }
  for (const [y, ring] of rings) {
    // Full circular sections belong to the spindle or the shaft collar.
    if (ring.width > ring.inner * 0.4 || ring.outer <= ring.inner || !ring.width) continue;
    let k = 1;
    while (k < crownProfile.length - 1 && crownProfile[k][0] < y * 1000) k++;
    const a = crownProfile[k - 1], b = crownProfile[k];
    const t = THREE.MathUtils.clamp((y * 1000 - a[0]) / (b[0] - a[0]), 0, 1);
    const sample = j => THREE.MathUtils.lerp(a[j], b[j], t) / 1000;
    const height = sample(1), inner = sample(2), outer = sample(3), width = sample(4);
    for (const { i, sector, radial, tangent } of ring.points) {
      // Turn the four panels together so the nearest bevel crosses
      // off-centre on the stone even in the view over the shoulder.
      const angle = quarter * sector + 0.48;
      const across = (radial - ring.inner) / (ring.outer - ring.inner);
      const r = THREE.MathUtils.lerp(inner, outer, across);
      // The exported outer bevel is narrower than a pixel in the
      // balcony close-up. Widen it to carry an unbroken reflection.
      const bevel = 1 + THREE.MathUtils.smoothstep(across, 0.87, 1) * 1.7;
      const u = tangent * width / ring.width * bevel;
      pos.setXYZ(i, axis.x + r * Math.sin(angle) + u * Math.cos(angle), height,
        axis.z + r * Math.cos(angle) - u * Math.sin(angle));
    }
  }
  geo.computeVertexNormals();
  geo.computeBoundingBox();
  geo.computeBoundingSphere();
  mesh.geometry = geo;
  mesh.userData.crownShaped = true;
}

export function upgradeStaffAndCandle(root, isSaruman, { robeAlb, robeNrm, velvetAlb, velvetNrm, sunDirU, nightU } = {}) {
  const upgraded = new Map();
  const staffOrbMats = [];
  const staffMetalMats = [];
  const fabricMats = [];
  const candleMats = [];

  const sunNode = sunDirU || uniform(new THREE.Vector3(-0.34, 0.16, -0.92).normalize());

  const upgradeMat = (mesh, mat) => {
    if (!mat) return mat;
    if (upgraded.has(mat)) return upgraded.get(mat);

    const meshName = mesh.name || '';
    const matName = mat.name || '';
    const tag = `${meshName} ${matName}`;

    if ((isSaruman ? SARUMAN_ROBE_RE : GRIMA_FABRIC_RE).test(tag)) {
      const next = costumeMaterial(mat, isSaruman, isSaruman ? robeAlb : velvetAlb, isSaruman ? robeNrm : velvetNrm);
      upgraded.set(mat, next);
      fabricMats.push(next);
      return next;
    }

    if (isSaruman) {
      if (isSarumanStaffOrb(mesh, mat)) {
        const next = toPhysicalNodeMaterial(mat);
        next.name = matName || 'Saruman_StaffOrb';
        next.roughness = 0.22;
        next.metalness = 0;
        next.clearcoat = 0.48;
        next.clearcoatRoughness = 0.13;
        next.ior = 1.48;
        next.envMapIntensity = 0.82;

        // Cloudy quartz with internal strata fixed to the stone, and a broad
        // reflection that shifts over them as the camera moves. Keep it opaque
        // to avoid a transmission pass and preserve occlusion by the flutes.
        const N = normalize(normalWorld);
        const V = normalize(cameraPosition.sub(positionWorld));
        const nv = clamp(dot(N, V), 0, 1);
        const strata = positionGeometry.mul(vec3(57, 74, 57));
        const veil = smoothstep(-0.44, 0.46, mx_noise_float(strata)
          .add(mx_noise_float(strata.mul(3.6)).mul(0.4)));
        const sky = smoothstep(-0.86, 0.82, N.y.add(veil.mul(0.11)));
        const pearl = mix(color(0x657982), color(0xcedde1), sky);
        // Folded mineral inclusions across the lower half of the oval.
        // Follow bind space so the pattern turns with the hand.
        const band = positionGeometry.y.sub(1.745).sub(positionGeometry.x.add(0.195).mul(0.22))
          .add(positionGeometry.z.sub(0.185).mul(0.11)).add(veil.sub(0.5).mul(0.006));
        const vein = smoothstep(0.0006, 0.0038, band.abs()).oneMinus()
          .add(smoothstep(0.0003, 0.0018, band.add(0.006).abs()).oneMinus().mul(0.64));
        next.colorNode = pearl.mul(mix(float(0.91), float(1.01), veil)).mul(vein.mul(-0.32).add(1));
        const daylight = nightU ? mix(float(1), float(0.18), nightU) : float(1);
        const scatter = mix(float(0.05), float(0.15), nv).mul(daylight);
        next.emissiveNode = pearl.mul(scatter).mul(veil.mul(0.12).add(0.92));

        upgraded.set(mat, next);
        staffOrbMats.push(next);
        return next;
      }

      const isStaffMetal =
        !EXCLUDE_ORB_RE.test(tag) &&
        !ORB_NAME_RE.test(tag) &&
        (STAFF_METAL_RE.test(tag) || STAFF_METAL_NODE_RE.test(meshName));

      if (isStaffMetal) {
        const next = toPhysicalNodeMaterial(mat);
        next.name = matName || 'Saruman_StaffObsidian';
        // The outer ridges take a polished highlight. Leave the fluted
        // recesses dark instead of tracing a luminous contour around the prop.
        const radius = length(positionGeometry.xz.sub(vec2(-0.195, 0.185)));
        const edge = smoothstep(0.017, 0.030, radius);
        const ridge = smoothstep(0.050, 0.058, radius);
        // The prop has no UVs. Form a surface gradient from the two scales
        // of hammering in bind space. Keep the raised bevels polished and
        // filter out the fine relief when the camera pulls away.
        const { positionView, normalView, cross, dFdx, dFdy, fwidth } = THREE.TSL;
        const dx = dFdx(positionView), dy = dFdy(positionView);
        const u = cross(dy, normalView), v = cross(normalView, dx);
        const detail = smoothstep(0.0006, 0.0035, length(fwidth(positionGeometry))).oneMinus();
        const patina = mx_noise_float(positionGeometry.mul(vec3(180, 95, 180)))
          .add(mx_noise_float(positionGeometry.mul(610)).mul(detail).mul(0.68));
        const relief = edge.mul(ridge.oneMinus()).mul(detail).mul(0.00012);
        const gradient = u.mul(dFdx(patina)).add(v.mul(dFdy(patina)));
        const area = dot(dx, u);
        next.normalNode = normalize(normalView.sub(gradient.mul(relief).mul(area.sign())
          .div(max(area.abs(), 1e-10))));
        next.colorNode = mix(color(0x18191c), color(0x344247), edge)
          .mul(patina.mul(0.32).add(1)).mul(ridge.mul(0.26).add(1));
        next.roughnessNode = clamp(mix(float(0.31), float(0.32), edge)
          .sub(ridge.mul(0.045)).add(patina.mul(0.09)), 0.23, 0.48);
        next.metalness = 0.62;
        next.clearcoat = 0.31;
        next.clearcoatRoughness = 0.23;
        next.envMapIntensity = 1.43;
        // Narrow facets can reflect only the black floor in the chamber.
        // Approximate the broad opening with a dim, view-dependent sky
        // reflection. Keep this off the shaft and fade it at night.
        const N = normalize(normalWorld);
        const V = normalize(cameraPosition.sub(positionWorld));
        const skyY = dot(N, V).mul(2).mul(N.y).sub(V.y);
        const sky = smoothstep(-0.42, 0.46, skyY).mul(0.65).add(0.35);
        const daylight = nightU ? mix(float(1), float(0.08), nightU) : float(1);
        const grazing = pow(dot(N, V).abs().oneMinus().clamp(0, 1), 4);
        const sheen = ridge.mul(0.38).add(0.55).add(grazing.mul(2.5));
        next.emissiveNode = vec3(0.025, 0.036, 0.041).mul(edge).mul(sky).mul(daylight)
          .mul(sheen).mul(patina.mul(0.29).add(1));
        upgraded.set(mat, next);
        staffMetalMats.push(next);
        return next;
      }
    } else {
      // Gríma's blackened iron candlestick
      if (CANDLE_HOLDER_RE.test(tag)) {
        const next = ensurePhysicalNodeMaterial(mat);
        next.color.setHex(0x1b1916);
        next.roughness = 0.44;
        next.metalness = 0.78;
        next.clearcoat = 0.14;
        next.clearcoatRoughness = 0.34;
        next.envMapIntensity = 0.95;
        upgraded.set(mat, next);
        candleMats.push(next);
        return next;
      }

      // Test the wick first because its name also matches CANDLE_RE.
      if (CANDLE_WICK_RE.test(tag)) {
        const next = ensurePhysicalNodeMaterial(mat);
        next.color.setHex(0x0d0b09);
        next.roughness = 0.94;
        next.metalness = 0.0;
        next.emissive.setHex(0x000000);
        next.emissiveIntensity = 0.0;
        next.envMapIntensity = 0.15;
        upgraded.set(mat, next);
        candleMats.push(next);
        return next;
      }

      // Unlit beeswax candle
      if (CANDLE_RE.test(tag)) {
        const next = ensurePhysicalNodeMaterial(mat);
        next.color.setHex(0xe2d8bc);
        next.roughness = 0.58;
        next.metalness = 0.0;
        next.clearcoat = 0.10;
        next.clearcoatRoughness = 0.46;
        next.sheen = 0.24;
        next.sheenColor = new THREE.Color(0xefe4c6);
        next.sheenRoughness = 0.68;
        next.emissive.setHex(0x000000);
        next.emissiveIntensity = 0.0;
        next.envMapIntensity = 0.42;

        const N = normalize(normalWorld);
        const L = normalize(sunNode);
        const waxGrain = clamp(mx_noise_float(positionGeometry.mul(36.0)).mul(0.5).add(0.5), 0.0, 1.0);
        const waxWrap = clamp(dot(N, L).mul(0.5).add(0.5), 0.0, 1.0);
        const waxSub = mix(color(0xb8b098), color(0xe2d8bc), smoothstep(0.15, 0.85, waxWrap));
        next.colorNode = waxSub.mul(mix(float(0.93), float(1.04), waxGrain));
        next.roughnessNode = mix(float(0.52), float(0.64), waxGrain);

        upgraded.set(mat, next);
        candleMats.push(next);
        return next;
      }
    }

    return mat;
  };

  root.traverse((o) => {
    if (!o.isMesh) return;
    if (isSaruman && o.name === 'Saruman_Staff') shapeStaffCrown(o);
    if (isSaruman && o.name === 'Saruman_StaffOrb') scaleStaffOrbGeometry(o, 1.34, 1.56);
    if (isSaruman && /^object_10$/i.test(o.name || '')) {
      slenderizeStaffProngs(o, 0.54);
    }
    if (Array.isArray(o.material)) {
      if (isSaruman && o.name !== 'Saruman_StaffOrb' && o.material.some((m) => isSarumanStaffOrb(o, m))) {
        scaleStaffOrbGeometry(o, 0.56);
      }
      o.material = o.material.map((m) => upgradeMat(o, m));
    } else if (o.material) {
      if (isSaruman && o.name !== 'Saruman_StaffOrb' && isSarumanStaffOrb(o, o.material)) {
        scaleStaffOrbGeometry(o, 0.56);
      }
      o.material = upgradeMat(o, o.material);
    }
  });

  return {
    upgradedCount: upgraded.size,
    staffOrbMats,
    staffMetalMats,
    fabricMats,
    candleMats,
  };
}

// =====================================================================
// EXPORT 3: PURE TSL TWO TOWERS 35MM FILM GRADE (ZERO EXTRA PASSES)
// =====================================================================

/**
 * Pure TSL color-grading function returning a graded `vec3` (runs inside the existing
 * post pass at <0.2ms with zero additional render targets or passes):
 *  1. Filmic S-curve toe & gentle Kodak 5219 highlight shoulder roll-off (`x / (x + 0.18)`)
 *  2. Authentic Two Towers split-tone (cool slate-teal shadows, silver-neutral midtones,
 *     warm fire/candle highlight bias) driven by live `gradeTintU`, `gradeSatU`, and `nightU`
 *  3. Fast hash-based 35mm Super-35 luminance-weighted organic film micro-grain at 24fps
 *  4. Smooth elliptical anamorphic cinema vignette (`0.78..1.0`) + clean `ending` fade to black
 */
export function applyTwoTowersFilmGrade(
  rgbNode,
  uvNode,
  clock,
  { gradeTintU, gradeSatU, nightU, ending } = {},
) {
  const src = max(rgbNode, vec3(0.0));
  const lum0 = dot(src, vec3(0.2126, 0.7152, 0.0722));

  // 1. Calibrated Filmic Black-Point Toe + Kodak 5219 Highlight Roll-Off
  //    Preserves delicate obsidian shadow gradations WITHOUT crushing Uruk-hai helmets or astrakhan fur!
  const toeCrushed = max(src.sub(0.006), vec3(0.0)).div(0.994);
  const dense = pow(max(toeCrushed, vec3(0.0001)), vec3(1.06));
  const shoulder = dense.div(dense.add(0.22)).mul(1.16);
  const hiRollW = smoothstep(0.45, 1.15, lum0).mul(0.40);
  let x = mix(dense, shoulder, hiRollW);

  //    Gentle filmic S-curve contrast preserving rich overcast midtones (0.14..0.22)
  const clamped = clamp(x, vec3(0.0), vec3(1.0));
  const sCurve = clamped.mul(clamped).mul(clamped.mul(-2.0).add(3.0));
  x = mix(x, sCurve, 0.28);

  // 2. Authentic Two Towers Split-Tone: Andrew Lesnie's cool obsidian-teal shadows contrasting
  //    against warm overcast olive-parchment exterior midtones (Isengard mud, ivory robes, foothills)
  //    while skinProtect preserves natural warm living skin tones!
  const lum = dot(x, vec3(0.2126, 0.7152, 0.0722));
  const satNode = gradeSatU || float(0.92);
  x = mix(vec3(lum), x, satNode);

  const coolShadow = vec3(0.78, 0.99, 1.02);
  const shadowTint = gradeTintU ? mix(coolShadow, gradeTintU, 0.52) : coolShadow;
  const silverMidBase = gradeTintU
    ? mix(vec3(0.99, 1.00, 0.96), gradeTintU, 0.08)
    : vec3(0.99, 1.00, 0.96);
  // Protect warm illuminated skin & ivory robes (R > B in mid-high luminance) from green/cyan cast
  const skinProtect = clamp(
    smoothstep(0.04, 0.16, x.r.sub(x.b)).mul(smoothstep(0.20, 0.50, lum)),
    0.0,
    1.0,
  );
  const silverMid = mix(silverMidBase, vec3(1.01, 1.00, 0.97), skinProtect.mul(0.80));

  //    Subtle warm highlight bias strictly in fire / candle / forge-lit regions
  const nightGain = nightU ? nightU.mul(0.28).add(1.0) : float(1.0);
  const warmMask = clamp(
    smoothstep(0.04, 0.24, x.r.sub(x.b))
      .mul(smoothstep(0.24, 0.82, lum))
      .mul(nightGain),
    0.0,
    1.0,
  );
  const highlightTint = mix(vec3(1.00, 1.01, 1.00), vec3(1.07, 1.00, 0.91), warmMask);

  const midW = smoothstep(0.05, 0.52, lum);
  const hiW = smoothstep(0.50, 0.96, lum);
  const splitTint = mix(mix(shadowTint, silverMid, midW), highlightTint, hiW);
  x = x.mul(splitTint);

  //    Subtle moonlit shadow deepening at night without crushing blazing smelter pits
  if (nightU) {
    const nightShadowDeep = mix(float(1.0), float(0.92), nightU.mul(float(1.0).sub(midW)));
    x = x.mul(nightShadowDeep);
  }

  // 3. Anamorphic Cinema Vignette (softened Super-35 falloff: 0.80..1.0 so close-up corners stay open)
  const centre = uvNode.sub(0.5);
  const ellDist = length(centre.mul(vec2(1.0, 0.82)));
  const vignette = smoothstep(0.76, 0.18, ellDist).mul(0.20).add(0.80);
  x = x.mul(vignette);

  // 3b. Additive Wet-Obsidian Teal Shadow Floor (lifts crushed black shadows to rich dark wet-teal
  //     (0, 7-10, 7-10)/255 while cleanly vanishing in outdoor highlights & skin where lum >= 0.25!)
  const lumShadowFloor = dot(x, vec3(0.2126, 0.7152, 0.0722));
  x = x.add(
    vec3(0.0, 0.018, 0.021).mul(
      float(1.0).sub(smoothstep(float(0.0), float(0.25), lumShadowFloor)),
    ),
  );

  // 4. Subtle 35mm Super-35 Organic Film Micro-Grain (24fps cadence, fast hash, ±0.016)
  //    Stronger in mid-shadows, zero in deepest floor & blown highlights.
  const px = floor(clamp(uvNode, vec2(0.0), vec2(1.0)).mul(vec2(1920.0, 1080.0)));
  const frame24 = floor(max(clock || float(0.0), float(0.0)).mul(24.0));
  const seed = uint(px.x)
    .mul(uint(1973))
    .add(uint(px.y).mul(uint(9277)))
    .add(uint(frame24).mul(uint(26699)));
  // Triangular noise distribution (-1..+1) closely matches photographic silver halide grain
  const triNoise = hash(seed).add(hash(seed.add(uint(1013904223)))).sub(1.0);
  const lumOut = dot(x, vec3(0.2126, 0.7152, 0.0722));
  const grainWeight = smoothstep(0.035, 0.18, lumOut).mul(float(1.0).sub(smoothstep(0.62, 0.96, lumOut)));
  x = x.add(triNoise.mul(0.016).mul(grainWeight));

  // 5. Clean fade to black with `ending`
  x = clamp(x, vec3(0.0), vec3(1.0));
  if (ending) {
    x = x.mul(clamp(float(1.0).sub(ending), 0.0, 1.0));
  }
  return x;
}

// =====================================================================
// EXPORT 4: ORTHANC CHAMBER ALCHEMY & GUNPOWDER WORKTABLE PROPS (hd 0:25..0:43)
// Forged iron "Fire of Orthanc" gunpowder bomb vessel, hand-blown glass pouring
// jar, iron pestle, apothecary glass vials, parchment scrolls & tabletop candelabra!
// =====================================================================
export function buildOrthancChamberProps(clock, ledgeY = 33.0, faceZ = 22.99) {
  const group = new THREE.Group();
  group.name = 'Orthanc_Alchemy_Props';
  // Positioned on the left side of the chamber (-X) clear of Saruman/Grima's walk path,
  // clearly visible in Chamber Free-Cam and Shot 1a/1b wide diagonals (hd 0:25..0:49)!
  group.position.set(-2.55, ledgeY, faceZ - 7.45);
  group.rotation.y = 0.28;

  const woodMat = new THREE.MeshStandardMaterial({ color: 0x1b1410, roughness: 0.78, metalness: 0.08 });
  const ironMat = new THREE.MeshStandardMaterial({ color: 0x181c22, roughness: 0.36, metalness: 0.88 });
  const powderMat = new THREE.MeshStandardMaterial({ color: 0x0b0c10, roughness: 0.58, metalness: 0.45 });
  const brassMat = new THREE.MeshStandardMaterial({ color: 0x6b5632, roughness: 0.42, metalness: 0.82 });
  const waxMat = new THREE.MeshStandardMaterial({ color: 0xddd4bc, roughness: 0.52, metalness: 0.0 });
  const parchmentMat = new THREE.MeshStandardMaterial({ color: 0x9e8c68, roughness: 0.86, metalness: 0.0 });
  const glassClearMat = new THREE.MeshPhysicalMaterial({
    color: 0xcfe2ec, roughness: 0.06, metalness: 0.04, clearcoat: 1.0, transparent: true, opacity: 0.42,
  });
  const glassAmberMat = new THREE.MeshPhysicalMaterial({
    color: 0x8f561a, roughness: 0.08, metalness: 0.05, clearcoat: 1.0, transparent: true, opacity: 0.62,
  });
  const flameMat = new THREE.MeshBasicMaterial({ color: 0xffc666 });

  const add = (geo, mat, px, py, pz, rx = 0, ry = 0, rz = 0) => {
    const m = new THREE.Mesh(geo, mat);
    m.position.set(px, py, pz);
    m.rotation.set(rx, ry, rz);
    m.castShadow = false;
    m.receiveShadow = true;
    group.add(m);
    return m;
  };

  // 1. Heavy carved dark-oak & iron-bound alchemy workbench (top at y = 0.90m)
  add(new THREE.BoxGeometry(1.75, 0.09, 0.84), woodMat, 0, 0.86, 0);
  add(new THREE.BoxGeometry(1.79, 0.03, 0.88), ironMat, 0, 0.82, 0);
  for (const [lx, lz] of [[-0.76, -0.34], [0.76, -0.34], [-0.76, 0.34], [0.76, 0.34]]) {
    add(new THREE.BoxGeometry(0.10, 0.82, 0.10), woodMat, lx, 0.41, lz);
  }
  add(new THREE.BoxGeometry(1.52, 0.07, 0.07), woodMat, 0, 0.22, 0);

  // 2. "Fire of Orthanc" Forged Iron Gunpowder Bomb / Alchemical Mortar Vessel (hd 0:25..0:43)
  const bx = 0.08, bz = 0.02, by = 0.905;
  add(new THREE.SphereGeometry(0.24, 18, 14), ironMat, bx, by + 0.22, bz);
  // Thick cast-iron flared mouth collar & sparkling black gunpowder bed inside
  add(new THREE.TorusGeometry(0.145, 0.032, 8, 18), ironMat, bx, by + 0.42, bz, Math.PI * 0.5);
  add(new THREE.CylinderGeometry(0.135, 0.11, 0.07, 16), ironMat, bx, by + 0.40, bz);
  add(new THREE.CylinderGeometry(0.125, 0.125, 0.02, 16), powderMat, bx, by + 0.415, bz);
  // 4 signature curved spiked iron shoulder flanges cradling the bomb housing
  for (let i = 0; i < 4; i++) {
    const a = (i / 4) * Math.PI * 2 + 0.4;
    add(new THREE.ConeGeometry(0.055, 0.24, 5), ironMat, bx + Math.cos(a) * 0.25, by + 0.32, bz + Math.sin(a) * 0.25, Math.sin(a) * 0.72, 0, -Math.cos(a) * 0.72);
  }
  // Stone/iron pedestal ring holding the round bomb steady on the workbench
  add(new THREE.TorusGeometry(0.17, 0.028, 7, 16), ironMat, bx, by + 0.03, bz, Math.PI * 0.5);

  // 3. Hand-blown Glass Pouring Jar & Heavy Iron Pestle resting beside the gunpowder bomb (hd 0:25..0:29)
  add(new THREE.CylinderGeometry(0.042, 0.072, 0.22, 14), glassClearMat, -0.26, by + 0.11, 0.14, 0, 0, 0.06);
  add(new THREE.CylinderGeometry(0.036, 0.060, 0.08, 14), powderMat, -0.26, by + 0.045, 0.14);
  add(new THREE.CylinderGeometry(0.026, 0.038, 0.07, 12), glassClearMat, -0.26, by + 0.24, 0.14);
  // Heavy iron/brass grinding pestle laid next to the mortar
  add(new THREE.CylinderGeometry(0.018, 0.028, 0.26, 10), brassMat, -0.18, by + 0.028, -0.18, 0.12, 0.45, Math.PI * 0.48);

  // 4. Scattered Glass Alchemical Vials & Rolled Parchment Scrolls
  add(new THREE.SphereGeometry(0.065, 12, 10), glassAmberMat, -0.52, by + 0.065, -0.12);
  add(new THREE.CylinderGeometry(0.018, 0.024, 0.09, 10), glassAmberMat, -0.52, by + 0.14, -0.12);
  add(new THREE.CylinderGeometry(0.032, 0.038, 0.15, 10), glassClearMat, -0.44, by + 0.075, 0.16);
  add(new THREE.CylinderGeometry(0.024, 0.024, 0.34, 10), parchmentMat, 0.48, by + 0.024, 0.20, 0, 0.35, Math.PI * 0.5);
  add(new THREE.CylinderGeometry(0.020, 0.020, 0.28, 10), parchmentMat, 0.42, by + 0.020, 0.26, 0, 0.52, Math.PI * 0.5);

  // 5. Ornate 5-Branch Wrought-Iron Tabletop Candelabra with Glowing Wax Tapers (hd 0:29..0:41)
  const cx = 0.58, cz = -0.12;
  add(new THREE.CylinderGeometry(0.018, 0.09, 0.42, 10), ironMat, cx, by + 0.21, cz);
  const candleFlames = [];
  const candleSpots = [
    [0, 0.46, 0, 0.16],
    [-0.14, 0.41, 0.02, 0.14],
    [0.14, 0.41, -0.02, 0.13],
    [0.02, 0.39, 0.13, 0.12],
    [-0.02, 0.39, -0.13, 0.15],
  ];
  for (const [dx, cy, dz, h] of candleSpots) {
    if (dx !== 0 || dz !== 0) {
      add(new THREE.CylinderGeometry(0.008, 0.010, Math.hypot(dx, dz), 6), ironMat, cx + dx * 0.5, by + cy - 0.05, cz + dz * 0.5, 0, -Math.atan2(dz, dx), Math.PI * 0.5);
    }
    add(new THREE.CylinderGeometry(0.028, 0.022, 0.018, 8), ironMat, cx + dx, by + cy - 0.01, cz + dz);
    add(new THREE.CylinderGeometry(0.014, 0.016, h, 8), waxMat, cx + dx, by + cy + h * 0.5, cz + dz);
    const fl = add(new THREE.ConeGeometry(0.013, 0.048, 6), flameMat, cx + dx, by + cy + h + 0.026, cz + dz);
    candleFlames.push(fl);
  }

  return { group, candleFlames };
}
