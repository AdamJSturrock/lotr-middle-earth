// WebGPU TSL skin, wet eyes, Marschner/Chiang + Scheuermann hair
// & ARKit Blendshape Driver for Saruman & Gríma in public/crossing/muster.mjs (Three.js WebGPU / TSL).
//
// Hair shading integrates:
//   - Marschner (2003) / Chiang et al. (2016) physical lobes (R, TT, TRT + Beer-Lambert optical-depth
//     self-shadowing & melanin transmittance, ported from baitouwuya/any-hair hair.wgsl)
//   - Scheuermann (2004) dual-lobe shifted-tangent Kajiya-Kay (shiftTangent + strandSpecular +
//     dithered soft strand tip feathering, ported from AEspinosaDev/Three-Hair HairStrandShader.js)
//
// Compatible with:
//   - Existing Blender/rigged GLBs (saruman.glb, grima.glb)
//   - Meshy / Tripo P2 sculpted head grafts (merged head + beard + eyebrows on one albedo texture)
//   - Separate hair card & lock meshes (Saruman_HairDrape, Saruman_FrontLocks, Grima_ForeheadWisps, Grima_HairStrands)
//   - Unreal MetaHuman GLBs exported via smorchj/metahuman-to-glb (full 51 ARKit morph targets)
import { sampleDermis, sweptBrows, transmittedLight } from './musterSkin.mjs';
import { THREE } from '../vendor/crossing-cf7c979f.mjs';
import { isStockMusterHead, paintedEyeRegion } from './musterGaze.mjs';

const {
  Fn, uniform, float, vec2, vec3, vec4, texture, uv, color,
  normalWorld, normalView, normalMap, positionWorld, positionView, positionGeometry, cameraPosition,
  screenCoordinate, interleavedGradientNoise, select,
  dot, cross, normalize, clamp, max, min, mix, smoothstep, pow, exp, sqrt, abs,
  sin, cos, atan, length, dFdx, dFdy,
  mx_noise_float,
} = THREE.TSL;

// =====================================================================
// MESH / MATERIAL CLASSIFICATION
// =====================================================================
const TEETH_RE = /teeth|tooth|enamel/i;
const MOUTH_RE = /mouthinterior|mouth|cavity|tongue|gums|palate|throat/i;
const BROW_LASH_LID_RE = /eyebrow|eyelash|eyelid/i;
const EYE_RE = /eye|cornea|iris|sclera|tear|lacrimal|caruncle/i;
const GARMENT_RE = /collar|coat|robe|cloak|sleeve|velvet|cloth|fabric/i;
const HAIR_RE = /hair|beard|brow|lash|fur|mustache|moustache|whisker|frontlock|locks|wisp|strand/i;
const NON_SKIN_RE = /robe|coat|sleeve|cloak|belt|trim|placket|staff|baton|candle|mouth|cavity|mouthcavity|mouthdark|teeth|tooth|tongue|gums|collar|armor|armour|metal|cloth|fabric|velvet|leather|boot|shoe|ring|crown|jewel/i;
const SKIN_RE = /head|face|skin|hand|neck|body|bust|meshy|ear|arm|finger|torso/i;

function classifyMaterial(meshName, matName) {
  const tag = `${meshName || ''} ${matName || ''}`;
  if (TEETH_RE.test(tag)) return 'teeth';
  if (MOUTH_RE.test(tag)) return 'mouth';
  if (!BROW_LASH_LID_RE.test(tag) && EYE_RE.test(tag)) return 'eye';
  if (!GARMENT_RE.test(tag) && HAIR_RE.test(tag)) return 'hair';
  if (!NON_SKIN_RE.test(tag) && SKIN_RE.test(tag)) return 'skin';
  return null;
}

/** Convert an optional tint (THREE.Color, hex number, or [r,g,b] linear array) to a TSL vec3. */
function toTintNode(skinTint) {
  if (!skinTint) return null;
  if (skinTint.isColor) return vec3(skinTint.r, skinTint.g, skinTint.b);
  if (Array.isArray(skinTint) && skinTint.length >= 3) {
    return vec3(skinTint[0], skinTint[1], skinTint[2]);
  }
  if (typeof skinTint === 'number' || typeof skinTint === 'string') {
    const c = new THREE.Color(skinTint);
    return vec3(c.r, c.g, c.b);
  }
  return null;
}

/** Copy common PBR & transparency state from a GLTF MeshStandardMaterial / MeshPhysicalMaterial. */
function copyBaseMaterialProps(dst, src) {
  dst.name = src.name ? `${src.name}_TSL` : 'Character_TSL';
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
}

/** Shared daylight/ambient attenuation node so SSS & hair sheen never self-glow in pitch black. */
function buildDaylightGain(L, nightU) {
  const sunElev = smoothstep(-0.18, 0.12, L.y);
  const elevGain = mix(float(0.24), float(1.0), sunElev);
  return nightU ? mix(float(1.0), float(0.16), nightU).mul(elevGain) : elevGain;
}

// =====================================================================
// PHYSICAL HAIR OPTICS: MARSCHNER / CHIANG + SCHEUERMANN KAJIYA-KAY
// =====================================================================

/**
 * Scheuermann (2004) / AEspinosaDev Three-Hair tangent shift along surface normal.
 * Shifts strand tangent T toward root (negative shift) or tip (positive shift)
 * to model hair cuticle scale tilt.
 */
function shiftTangent(T, N, shift) {
  return normalize(T.add(N.mul(shift)));
}

/**
 * Scheuermann (2004) / AEspinosaDev Three-Hair anisotropic Kajiya-Kay strand specular.
 * Evaluates sin(T, H)^exponent with smooth directional attenuation to avoid terminator seams.
 */
function strandSpecular(T, V, L, exponent) {
  const H = normalize(L.add(V));
  const dotTH = dot(T, H);
  const sinTH = sqrt(max(float(0.0001), float(1.0).sub(dotTH.mul(dotTH))));
  const dirAtten = smoothstep(float(-1.0), float(0.0), dotTH);
  return dirAtten.mul(pow(sinTH, float(exponent)));
}

/**
 * Marschner / Chiang dielectric keratin Schlick Fresnel (hair fiber IOR = 1.55 -> F0 ≈ 0.0465).
 */
function hairFresnelSchlick(cosTheta) {
  const f0 = float(0.0465);
  const oneMinusCos = clamp(float(1.0).sub(clamp(cosTheta, 0.0, 1.0)), 0.0001, 1.0);
  return f0.add(float(1.0).sub(f0).mul(pow(oneMinusCos, float(5.0))));
}

/**
 * Procedural bind-pose micro-strand anisotropy signals (zero swimming under skeletal skinning).
 * On UV-mapped hair cards, blends UV fiber lines so curved front locks & forehead wisps keep
 * crisp fiber flow along their strip direction.
 */
function buildHairStrandNoise(isHairCard) {
  const geoCoarse = mx_noise_float(
    vec3(positionGeometry.x.mul(108.0), positionGeometry.y.mul(13.0), positionGeometry.z.mul(108.0)),
  );
  const geoFine = mx_noise_float(
    vec3(positionGeometry.x.mul(235.0), positionGeometry.y.mul(22.0), positionGeometry.z.mul(235.0)),
  );
  let strand01 = clamp(geoCoarse.mul(0.5).add(0.5), 0.0, 1.0);
  let fine01 = clamp(geoFine.mul(0.5).add(0.5), 0.0, 1.0);

  if (isHairCard) {
    const uvStrand = mx_noise_float(vec3(uv().x.mul(78.0), uv().y.mul(5.5), float(1.73)));
    const uvFine = mx_noise_float(vec3(uv().x.mul(165.0), uv().y.mul(10.0), float(4.19)));
    const uvStrand01 = clamp(uvStrand.mul(0.5).add(0.5), 0.0, 1.0);
    const uvFine01 = clamp(uvFine.mul(0.5).add(0.5), 0.0, 1.0);
    strand01 = mix(strand01, uvStrand01, float(0.55));
    fine01 = mix(fine01, uvFine01, float(0.50));
  }

  const strandCombo = clamp(strand01.mul(0.62).add(fine01.mul(0.38)), 0.0, 1.0);
  const strandFlow = mix(float(0.58), float(1.18), strandCombo);
  // Signed per-strand tangent shift jitter (breaks continuous specular bands into individual fibers)
  const strandJitter = strandCombo.sub(0.5).mul(0.11);

  return { strand01, fine01, strandFlow, strandJitter };
}

/**
 * Combined Marschner / Chiang (R, TT, TRT + Beer-Lambert transmittance) and
 * Scheuermann dual-lobe shifted-tangent Kajiya-Kay hair scattering evaluation.
 *
 * Calibrated for:
 *  - Saruman (isSaruman = true): cool silver-slate core, shift1=-0.10/pow1=72 (R),
 *    shift2=+0.16/pow2=24 (TRT), and strictly grazing/backlit translucent silver-ivory
 *    TT silk rim capped below clipping.
 *  - Gríma (isSaruman = false): jet-black obsidian-charcoal base, sharp wet oily R streaks
 *    (shift1=-0.06/pow1=96, cool blue-grey oil sheen 0.18), minimal TT (0.04).
 */
function evaluatePhysicalHairLobes({
  N,
  T,
  V,
  L,
  baseRgb,
  strandFlow,
  strandJitter,
  tipFactor,
  outerEdgeMask,
  isSaruman,
  isDarkUnderLayer = false,
  dayGain,
  scale = 1.0,
}) {
  const H = normalize(L.add(V));
  const cosThetaD = clamp(dot(H, L), 0.0, 1.0);
  const absNV = clamp(abs(dot(N, V)), 0.0, 1.0);
  const fresV = clamp(float(1.0).sub(absNV), 0.0001, 1.0);

  // Dielectric keratin Fresnel (F0 = 0.0465 for hair IOR 1.55)
  const F_R = hairFresnelSchlick(cosThetaD);
  const fresGainR = clamp(F_R.div(0.16), 0.35, 2.1);
  const oneMinusFR = clamp(float(1.0).sub(F_R), 0.0, 1.0);
  const fresGainTRT = clamp(oneMinusFR.mul(oneMinusFR).mul(F_R).div(0.065), 0.35, 1.4);

  // Restrained overcast balcony zenith key so anisotropic strand structure reads under overcast skies
  const L_sky = normalize(vec3(-0.30, 0.86, 0.42));
  const overheadSky = smoothstep(-0.46, 0.62, N.y);

  // Chiang / Marschner longitudinal TT alignment Gaussian M_TT around sin(theta_i) + sin(theta_o) = 0
  const sinSum = dot(T, L).add(dot(T, V));
  const M_TT = exp(sinSum.mul(sinSum).mul(-1.55));
  // Azimuthal forward-scattering cone pow(max(dot(-V, L), 0), p)
  const backDot = max(dot(V.negate(), L), float(0.0001));

  if (isSaruman) {
    // Beer-Lambert internal fiber transmittance for depigmented silver/grey hair (low melanin)
    const sigmaAFiber = vec3(0.24, 0.21, 0.18);
    const T_fiber = exp(sigmaAFiber.mul(-0.55));

    // 1. R lobe (Primary Fresnel cuticle specular shifted toward root: shift1 = -0.10, pow1 = 72)
    const T1 = shiftTangent(T, N, float(-0.10).add(strandJitter));
    const rSun = strandSpecular(T1, V, L, 72.0);
    const rSky = strandSpecular(T1, V, L_sky, 52.0).mul(0.30);
    const rGain = float(isDarkUnderLayer ? 0.045 : 0.13);
    const rLobe = vec3(0.86, 0.90, 0.95)
      .mul(rSun.add(rSky))
      .mul(fresGainR)
      .mul(strandFlow)
      .mul(mix(float(0.45), float(1.0), overheadSky))
      .mul(rGain);

    // 2. TRT lobe (Secondary internal-reflection colored glint shifted toward tips: shift2 = +0.16, pow2 = 24)
    const T2 = shiftTangent(T, N, float(0.16).add(strandJitter.mul(1.35)));
    const trtSun = strandSpecular(T2, V, L, 24.0);
    const trtSky = strandSpecular(T2, V, L_sky, 18.0).mul(0.22);
    const trtCol = mix(baseRgb, vec3(0.76, 0.80, 0.84), float(0.55)).mul(T_fiber).mul(T_fiber);
    const trtGain = float(isDarkUnderLayer ? 0.025 : 0.085);
    const trtLobe = trtCol
      .mul(trtSun.add(trtSky))
      .mul(fresGainTRT)
      .mul(strandFlow)
      .mul(mix(float(0.45), float(1.0), tipFactor))
      .mul(trtGain);

    // 3. TT lobe (Backlit forward transmission strictly at grazing/rim outer wispy edges — NEVER washes out solid core!)
    const forwardScatter = pow(backDot, float(2.6));
    const grazingFres = pow(fresV, float(2.6));
    const ttDirectional = forwardScatter.mul(grazingFres).mul(mix(float(0.45), float(1.0), M_TT));
    // Gentle overcast sky translucency floor strictly on sunlit/upper wispy rim edges
    const ttSkyEdge = grazingFres.mul(overheadSky).mul(0.16);
    const ttGain = float(isDarkUnderLayer ? 0.04 : 0.34);
    const ttCapVal = isDarkUnderLayer ? 0.045 : 0.21;
    const ttRaw = vec3(0.91, 0.93, 0.95)
      .mul(T_fiber)
      .mul(ttDirectional.add(ttSkyEdge))
      .mul(outerEdgeMask)
      .mul(strandFlow)
      .mul(ttGain);
    const ttLobe = min(ttRaw, vec3(ttCapVal, ttCapVal, ttCapVal));

    const maxCapVal = isDarkUnderLayer ? 0.09 : 0.28;
    const combined = min(rLobe.add(trtLobe).add(ttLobe), vec3(maxCapVal, maxCapVal, maxCapVal));
    return combined.mul(dayGain).mul(float(scale));
  }

  // GRÍMA: High-eumelanin jet-black greasy hair
  const sigmaAFiber = vec3(2.55, 2.75, 3.05);
  const T_fiber = exp(sigmaAFiber.mul(-0.85));

  // 1. R lobe (Crisp wet oily cuticle specular streaks: shift1 = -0.06, pow1 = 96, cool blue-grey oil sheen 0.18)
  const T1 = shiftTangent(T, N, float(-0.06).add(strandJitter.mul(0.85)));
  const rSun = strandSpecular(T1, V, L, 96.0);
  const rSky = strandSpecular(T1, V, L_sky, 72.0).mul(0.42);
  const rGain = float(isDarkUnderLayer ? 0.015 : 0.075);
  const rLobe = vec3(0.56, 0.65, 0.76)
    .mul(rSun.add(rSky))
    .mul(fresGainR)
    .mul(strandFlow)
    .mul(tipFactor)
    .mul(rGain);

  // 2. TRT lobe (Strongly attenuated by eumelanin absorption -> subtle deep oil undertone)
  const T2 = shiftTangent(T, N, float(0.10).add(strandJitter.mul(1.1)));
  const trtSpec = strandSpecular(T2, V, L, 34.0);
  const trtGain = float(isDarkUnderLayer ? 0.008 : 0.055);
  const trtLobe = vec3(0.24, 0.30, 0.38)
    .mul(T_fiber)
    .mul(trtSpec)
    .mul(strandFlow)
    .mul(tipFactor)
    .mul(trtGain);

  // 3. TT lobe (Minimal backlit transmission = 0.04 on thin lank wet wisps)
  const forwardScatter = pow(backDot, float(3.4));
  const grazingFres = pow(fresV, float(3.2));
  const ttRaw = vec3(0.44, 0.50, 0.58)
    .mul(forwardScatter.mul(grazingFres).mul(mix(float(0.45), float(1.0), M_TT)).add(grazingFres.mul(0.08)))
    .mul(outerEdgeMask)
    .mul(strandFlow)
    .mul(float(isDarkUnderLayer ? 0.01 : 0.04));
  const ttLobe = min(ttRaw, vec3(0.04, 0.04, 0.04));

  const grimaCapVal = isDarkUnderLayer ? 0.04 : 0.20;
  const combined = min(rLobe.add(trtLobe).add(ttLobe), vec3(grimaCapVal, grimaCapVal, grimaCapVal));
  return combined.mul(dayGain).mul(float(scale));
}

// =====================================================================
// 1. PRE-INTEGRATED SUBSURFACE SCATTERING + DYNAMIC TSL FACIAL MUSCLE
//    WRINKLE & TENSION MAPS + MICRO-PORE SKIN MATERIAL
// =====================================================================

/**
 * Procedural bind-pose anatomical facial wrinkle & muscle tension evaluator (100% WebGPU TSL, zero textures).
 * Evaluates 5 live reactive muscle zones driven by `mat.userData.wrinkleUniforms`:
 *   - uBrowFurrow:  vertical glabella "11" frown creases + procerus bridge crease + subtle brow-ridge AO
 *   - uBrowRaise:   arched horizontal frontalis forehead furrows
 *   - uSnarl:       curved nasolabial folds + nasal-bridge crunch + warm cheek/nose capillary blood flush
 *   - uSmileSquint: radial crow's feet at outer eye corners + lower-eyelid cheek compression
 *   - uJawStrain:   taut sternocleidomastoid (SCM) neck tendon ridges + flanking hollows during shouts
 *
 * Returns `vec4(wrinkleHeight, wrinkleAO, bloodFlush, tendonSheen)`.
 * Uses `x.mul(x)` everywhere (never `pow(signed, 2.0)`) for strict WGSL NaN safety.
 */
const evaluateFacialWrinklesFn = Fn(([
  posGeo,
  uBrowFurrow,
  uBrowRaise,
  uSnarl,
  uSmileSquint,
  uJawStrain,
  eyeY,
  faceScale,
  flushScale,
]) => {
  const invS = float(1.0).div(faceScale);
  const fx = posGeo.x.mul(invS);
  const ax = abs(fx);
  const fy = posGeo.y.sub(eyeY).mul(invS);
  const fz = posGeo.z.mul(invS);

  // Isolate head & neck region (zero bleed onto hands/arms/torso)
  const headGuard = smoothstep(float(-0.265), float(-0.220), fy);
  const frontMask = smoothstep(float(0.032), float(0.068), fz);

  // Subtle organic dermal warp so skin folds read naturally rather than geometric lines
  const organic = mx_noise_float(posGeo.mul(92.0)).mul(0.0022);
  const fineWarp = mx_noise_float(posGeo.mul(210.0)).mul(0.0009);
  const warp = organic.add(fineWarp);

  // 1. uBrowFurrow: vertical glabella "11" frown creases + procerus crease + subtle brow-ridge shadow
  const glabZone = smoothstep(float(0.028), float(0.006), ax)
    .mul(smoothstep(float(-0.002), float(0.010), fy))
    .mul(smoothstep(float(0.056), float(0.030), fy))
    .mul(frontMask);
  const g1 = ax.sub(0.0062).add(fy.mul(0.05)).add(warp).div(0.0026);
  const g2 = ax.sub(0.0152).add(fy.mul(0.04)).sub(warp).div(0.0030);
  const glabLines = exp(g1.mul(g1).negate()).add(exp(g2.mul(g2).negate()).mul(0.76));
  const procD = fy.sub(0.0065).add(warp.mul(0.6)).div(0.0027);
  const procerus = exp(procD.mul(procD).negate()).mul(smoothstep(float(0.018), float(0.004), ax));
  const furrowVal = clamp(glabLines.add(procerus.mul(0.62)), 0.0, 1.30).mul(glabZone).mul(uBrowFurrow);
  const browRidgeAO = smoothstep(float(0.040), float(0.012), ax)
    .mul(smoothstep(float(-0.006), float(0.008), fy))
    .mul(smoothstep(float(0.036), float(0.016), fy))
    .mul(frontMask)
    .mul(uBrowFurrow)
    .mul(0.26);

  // 2. uBrowRaise: gently arched horizontal forehead expression furrows
  const fhZone = smoothstep(float(0.066), float(0.038), ax)
    .mul(smoothstep(float(0.022), float(0.038), fy))
    .mul(smoothstep(float(0.098), float(0.070), fy))
    .mul(frontMask);
  const archY = fy.sub(ax.mul(ax).mul(2.3)).add(warp.mul(1.05));
  const fhValley = clamp(float(0.5).sub(cos(archY.mul(365.0)).mul(0.5)), 0.0, 1.0);
  const fhCrease = fhValley.mul(fhValley);
  const fhMidMod = mix(float(0.76), float(1.0), smoothstep(float(0.004), float(0.022), ax));
  const raiseVal = fhCrease.mul(fhMidMod).mul(fhZone).mul(uBrowRaise);

  // 3. uSnarl: curved nasolabial folds + nostril wing tension + nasal-bridge crunch + capillary flush
  const nlSpan = clamp(float(-0.034).sub(fy), 0.0, 0.062);
  const nlTargetX = float(0.0145).add(nlSpan.mul(0.45));
  const nlD = ax.sub(nlTargetX).add(warp).div(0.0038);
  const nlLine = exp(nlD.mul(nlD).negate());
  const nlZone = smoothstep(float(-0.098), float(-0.078), fy)
    .mul(smoothstep(float(-0.022), float(-0.038), fy))
    .mul(frontMask);
  const bnZone = smoothstep(float(0.024), float(0.006), ax)
    .mul(smoothstep(float(-0.036), float(-0.022), fy))
    .mul(smoothstep(float(0.002), float(-0.010), fy))
    .mul(frontMask);
  const bnValley = clamp(float(0.5).sub(cos(fy.add(ax.mul(0.45)).mul(480.0)).mul(0.5)), 0.0, 1.0);
  const bnCrease = bnValley.mul(bnValley).mul(bnZone).mul(0.55);
  const snarlVal = clamp(nlLine.mul(nlZone).add(bnCrease), 0.0, 1.25).mul(uSnarl);

  const cheekFlushZone = smoothstep(float(0.070), float(0.014), ax)
    .mul(smoothstep(float(-0.088), float(-0.042), fy))
    .mul(smoothstep(float(0.008), float(-0.020), fy))
    .mul(frontMask);
  const bloodFlush = cheekFlushZone.mul(uSnarl).mul(flushScale);

  // 4. uSmileSquint: radial crow's feet fanning from outer eye corners + lower-eyelid compression
  const cdx = ax.sub(0.035);
  const cdy = fy.add(0.002);
  const cr = length(vec2(cdx, cdy));
  const crowZone = smoothstep(float(0.001), float(0.008), cdx)
    .mul(smoothstep(float(0.036), float(0.013), cr))
    .mul(smoothstep(float(0.028), float(0.056), fz));
  const crowAng = atan(cdy, max(cdx, float(0.001)));
  const crowValley = clamp(float(0.5).sub(cos(crowAng.mul(13.0).add(warp.mul(75.0))).mul(0.5)), 0.0, 1.0);
  const crowCrease = crowValley.mul(crowValley).mul(crowZone);
  const lidOffX = ax.sub(0.026);
  const lidD = fy.add(0.0165).add(lidOffX.mul(lidOffX).mul(3.8)).div(0.0032);
  const lidCrease = exp(lidD.mul(lidD).negate())
    .mul(smoothstep(float(0.010), float(0.018), ax))
    .mul(smoothstep(float(0.046), float(0.034), ax))
    .mul(frontMask);
  const squintVal = clamp(crowCrease.mul(0.84).add(lidCrease.mul(0.68)), 0.0, 1.20).mul(uSmileSquint);

  // 5. uJawStrain: sternocleidomastoid (SCM) neck tendons + flanking hollows during intense shouts
  const neckZone = smoothstep(float(-0.252), float(-0.218), fy)
    .mul(smoothstep(float(-0.096), float(-0.126), fy))
    .mul(smoothstep(float(-0.025), float(0.022), fz));
  const scmSpan = clamp(float(-0.115).sub(fy), 0.0, 0.125);
  const scmTargetX = float(0.054).sub(scmSpan.mul(0.32));
  const scmD = ax.sub(scmTargetX).div(0.0085);
  const scmRidge = exp(scmD.mul(scmD).negate()).mul(neckZone);
  const scmHolD = ax.sub(scmTargetX.sub(0.014)).div(0.0092);
  const scmHollow = exp(scmHolD.mul(scmHolD).negate()).mul(neckZone);
  const tendonHeight = scmRidge.mul(0.55).sub(scmHollow.mul(0.35)).mul(uJawStrain);
  const tendonSheen = scmRidge.mul(uJawStrain).mul(0.65);

  // Composite skin-fold relief & micro-cavity AO
  const creaseDepth = clamp(
    furrowVal.mul(0.85).add(raiseVal.mul(0.64)).add(snarlVal.mul(0.76)).add(squintVal.mul(0.58)),
    0.0,
    1.35,
  );
  const wrinkleHeight = tendonHeight.sub(creaseDepth.mul(0.85)).mul(headGuard);
  const wrinkleAO = clamp(
    creaseDepth.mul(0.70).add(browRidgeAO).add(scmHollow.mul(uJawStrain).mul(0.22)),
    0.0,
    1.0,
  ).mul(headGuard);

  return vec4(wrinkleHeight, wrinkleAO, bloodFlush.mul(headGuard), tendonSheen.mul(headGuard));
});

/**
 * Morten Mikkelsen surface-gradient normal perturbation in view space (100% WebGPU TSL).
 * Combines base normal (or GLTF normalMap) with procedural facial wrinkle height derivatives.
 */
const perturbWrinkleNormalFn = Fn(([baseNView, wHeight, bumpStrength]) => {
  const dPdx = dFdx(positionView);
  const dPdy = dFdy(positionView);
  const r1 = cross(dPdy, baseNView);
  const r2 = cross(baseNView, dPdx);
  const det = dot(dPdx, r1);
  const signDet = select(det.greaterThanEqual(0.0), float(1.0), float(-1.0));
  const surfGrad = r1.mul(dFdx(wHeight)).add(r2.mul(dFdy(wHeight))).mul(signDet);
  // In a portrait a pixel can cover less than 0.1 mm². A fixed world-area
  // threshold was suppressing the entire wrinkle normal as the lens closed in.
  // Limit the slope at UV seams and silhouette discontinuities instead.
  const slope = surfGrad.mul(bumpStrength).div(max(abs(det), float(1e-12)));
  return normalize(baseNView.sub(slope.div(max(float(1.0), length(slope).mul(3.0)))));
});

export function buildSkinMaterial(oldMat, { isSaruman = false, sunDirU, nightU = null, skinTint = null, sssStrength, stockHead = false, separateEyes = false } = {}) {
  const mat = new THREE.MeshPhysicalNodeMaterial();
  copyBaseMaterialProps(mat, oldMat);
  const resolvedSunDirU = sunDirU || uniform(new THREE.Vector3(-0.34, 0.16, -0.92).normalize());

  // Reactive live facial muscle tension uniforms (driven every frame from active 52-ARKit FACS weights!)
  const wrinkleUniforms = {
    uBrowFurrow: uniform(0.0),
    uBrowRaise: uniform(0.0),
    uSnarl: uniform(0.0),
    uSmileSquint: uniform(0.0),
    uJawStrain: uniform(0.0),
  };
  mat.userData.wrinkleUniforms = wrinkleUniforms;

  mat.metalnessMap = null;
  mat.metalness = 0;
  mat.sheen = 0.045;
  mat.sheenRoughness = 0.72;
  mat.sheenColor = new THREE.Color(isSaruman ? 0xf2e9de : 0xeee6e0);
  mat.ior = 1.4;
  mat.specularIntensity = 0.64;
  if (mat.normalMap) {
    // Keep sculpted pores & orbital folds crisp without amplifying Tripo UV-island seams
    const nScale = isSaruman ? 1.0 : 0.94;
    mat.normalScale.multiplyScalar(nScale);
  }

  // Linear base color from GLTF color factor & optional albedo map
  const baseFactor = oldMat.color
    ? vec3(oldMat.color.r, oldMat.color.g, oldMat.color.b)
    : vec3(1.0, 1.0, 1.0);
  const texSample = oldMat.map ? texture(oldMat.map) : null;
  const rawBaseRgb = texSample ? texSample.rgb.mul(baseFactor) : baseFactor;

  // Keep the cheek, oil and wrinkle landmarks independent of the pupil centers.
  const eyeYRef = isSaruman ? 1.7613 : 1.545;
  const axFace = abs(positionGeometry.x);
  const faceY = positionGeometry.y.sub(eyeYRef);
  const eye = stockHead && texSample ? paintedEyeRegion(isSaruman) : null;
  // End the asymmetric sockets before the midline so the side switch is invisible.
  const eyeX = separateEyes ? (isSaruman ? 0.030 : 0.0317) : (isSaruman ? 0.027 : 0.026);
  const eyeOffset = eye ? eye.xy.div(vec2(10, 5))
    : vec2(axFace.sub(eyeX).div(0.014), faceY.div(isSaruman ? 0.005 : 0.006));
  const eyeRadiusSq = dot(eyeOffset, eyeOffset);
  const eyeFront = smoothstep(0.045, 0.076, positionGeometry.z);
  // Fade wet highlights inside the lid replacement's opaque core. Overlapping
  // the two feathered edges would leave a bright rim on a closed eye.
  const eyeZoneMask = eye ? smoothstep(0.72, 0.94, eye.edge).oneMinus().mul(eye.front) : texSample && !separateEyes
    ? float(1).sub(smoothstep(0.58, 1.10, eyeRadiusSq)).mul(eyeFront) : float(0);
  const notEye = float(1).sub(eyeZoneMask);
  const socket = float(1).sub(smoothstep(1.0, 7.5, eyeRadiusSq)).mul(eyeFront);
  const orbitalSkin = texSample ? socket.mul(notEye) : float(0);
  const cheekOffset = vec2(axFace.sub(0.032).div(0.023), faceY.add(0.029).div(0.023));
  const cheek = texSample
    ? float(1).sub(smoothstep(0.12, 1.0, dot(cheekOffset, cheekOffset))).mul(eyeFront)
    : float(0);

  // The two original head atlases contain hair, lids and lips together.
  // Measure from the split lip seam in the undeformed GLBs. Both sides of
  // the seam keep their own color as the jaw opens. Fade into the corners
  // and stop below the pale moustache on the lead.
  let lip = float(0), lowerLip = float(0);
  if (eye || separateEyes) {
    const lipX = positionGeometry.x.add(separateEyes ? 0 : isSaruman ? 0.00065 : 0.0018).div(isSaruman ? 0.022 : 0.025);
    const lipY = positionGeometry.y.sub(separateEyes ? (isSaruman ? 1.6844 : 1.4837) : (isSaruman ? 1.686 : 1.484)).mul(1000);
    const lipV = lipY.add(isSaruman ? 2.2 : 0.6).div(isSaruman ? 5.6 : 6.0);
    lip = smoothstep(0.48, 1.23, lipX.mul(lipX).add(lipV.mul(lipV))).oneMinus().mul(eyeFront);
    lowerLip = lip.mul(smoothstep(-4, -0.6, lipY).oneMinus());
  }

  // Skin-vs-hair/beard chroma mask (in linear RGB):
  // - Untextured skin meshes (hands/neck) are 100% skin.
  // - Textured / merged Tripo/Meshy heads separate warm/pale living skin from silver-white hair/beard
  //   & dark eyebrows/hair so skin gets warm SSS + micro-oil specular while silver hair gets backlit rim glow!
  const lum = dot(rawBaseRgb, vec3(0.2126, 0.7152, 0.0722));
  let skinMask;
  if (!texSample || separateEyes) {
    skinMask = float(1.0);
  } else {
    const maxC = max(rawBaseRgb.r, max(rawBaseRgb.g, rawBaseRgb.b));
    const minC = min(rawBaseRgb.r, min(rawBaseRgb.g, rawBaseRgb.b));
    const denom = max(maxC, float(0.001));
    const sat = maxC.sub(minC).div(denom);
    const warmth = rawBaseRgb.r.sub(rawBaseRgb.b).div(denom);
    const notDark = smoothstep(0.04, 0.14, lum);

    if (isSaruman) {
      // Aged fair/peach skin vs bright achromatic silver-white hair/beard & dark brows
      const hasWarmChroma = smoothstep(0.07, 0.22, warmth).mul(smoothstep(0.09, 0.24, sat));
      const notBrightSilver = float(1.0).sub(
        smoothstep(0.42, 0.68, lum).mul(float(1.0).sub(smoothstep(0.06, 0.22, sat))),
      );
      skinMask = clamp(notDark.mul(hasWarmChroma).mul(notBrightSilver), 0.0, 1.0);
    } else {
      // Gríma's pale translucent ivory skin vs jet-black greasy hair (captures low-chroma pale cheeks cleanly!)
      const paleFace = smoothstep(0.065, 0.16, lum);
      const hasWarm = smoothstep(-0.04, 0.08, warmth);
      skinMask = clamp(paleFace.mul(mix(float(0.75), float(1.0), hasWarm)), 0.0, 1.0);
    }
    // Baked shadows can push warm lids below the atlas hair threshold.
    const recessedSkin = smoothstep(0.006, 0.048, lum).mul(smoothstep(0.06, 0.24, warmth));
    skinMask = max(skinMask, max(orbitalSkin, cheek).mul(recessedSkin));
    // In particular the follower's upper lip is darker than the threshold
    // for black hair. Suppress the hair lobes even on the dark lip edge.
    if (eye) skinMask = max(skinMask, lip);
  }

  // Compress baked cheek contrast around each atlas's midtones. A multiplicative
  // lift keeps deep creases dark and leaves the key in control of the highlights.
  const cheekGain = clamp(float(isSaruman ? 0.29 : 0.33).sub(lum).mul(0.64), -0.065, 0.10).mul(cheek);
  const socketGain = float(1).sub(smoothstep(0.025, 0.22, lum)).mul(orbitalSkin).mul(separateEyes ? 0.43 : 0.68);
  const shadowGain = float(1).sub(smoothstep(0.04, 0.42, lum)).mul(0.16);
  const complexion = mix(vec3(lum), rawBaseRgb, separateEyes ? 0.86 : float(isSaruman ? 0.62 : 0.56).sub(cheek.mul(0.06)));
  const calibratedSkinRgb = complexion.mul(shadowGain.add(socketGain).add(cheekGain).add(1.0));
  let liftedRgb = mix(rawBaseRgb, calibratedSkinRgb, skinMask);

  // World-space lighting & view vectors (shared by chiaroscuro cavity shading + SSS + wet eyes + hair lobes)
  const N = normalize(normalWorld);
  const L = normalize(resolvedSunDirU);
  const V = normalize(cameraPosition.sub(positionWorld));
  const ndotl = dot(N, L);
  const ndotv = clamp(dot(N, V), 0.0, 1.0);
  const fres = clamp(float(1.0).sub(ndotv), 0.0001, 1.0);

  // Isolate sculpted hair/beard pixels on merged Tripo P2 head meshes (excluding eye sockets)
  const sarumanHairMask = (isSaruman && texSample)
    ? float(1.0).sub(skinMask).mul(notEye).mul(smoothstep(0.16, 0.40, lum))
    : float(0.0);
  const grimaHairMask = (!isSaruman && texSample)
    ? float(1.0).sub(skinMask).mul(float(1).sub(socket)).mul(float(1.0).sub(smoothstep(0.075, 0.17, lum)))
    : float(0.0);
  // Imported heads have a skin-only atlas. Dark lips and lid folds should
  // never switch to the old merged hair lobes or wet corneal highlights.
  const mergedHairNoise = texSample && !separateEyes ? buildHairStrandNoise(false) : null;

  if (isSaruman && mergedHairNoise) {
    // Beer-Lambert optical-depth cool silver-slate calibration on Saruman's sculpted Tripo hair & beard
    const silverTarget = mix(color(0xa6aeb6), color(0xbcc2c8), mergedHairNoise.strand01);
    const coolSilver = mix(
      liftedRgb.mul(vec3(0.76, 0.80, 0.84)),
      silverTarget.mul(clamp(lum.div(0.65), 0.50, 1.15)),
      float(0.42),
    );
    const napeDepth = smoothstep(0.40, -0.55, N.y);
    const strandGroove = float(1.0).sub(mergedHairNoise.strand01);
    const beerHeadShadow = exp(vec3(0.36, 0.31, 0.26).mul(napeDepth.mul(0.55).add(strandGroove.mul(0.28))).negate());
    liftedRgb = mix(liftedRgb, coolSilver.mul(beerHeadShadow), sarumanHairMask);
  } else if (!isSaruman && mergedHairNoise) {
    // Deep jet-black obsidian-charcoal calibration on Gríma's sculpted Tripo hair crown
    const obsidianHead = color(0x080a0d).mul(mix(float(0.85), float(1.30), mergedHairNoise.strand01));
    liftedRgb = mix(liftedRgb, mix(liftedRgb.mul(0.55), obsidianHead, float(0.55)), grimaHairMask);
    // Crisp pale cool-blue iris & sclera clarity inside Gríma's eye sockets (p3_06.jpg)
    const coolIris = mix(vec3(lum), rawBaseRgb, float(0.40)).mul(vec3(0.92, 1.12, 1.34));
    liftedRgb = mix(liftedRgb, coolIris, eyeZoneMask.mul(0.65));
  }

  if (eye) {
    // The lead atlas has a second, baked cast shadow extending through the
    // brow (+5..+16 mm). Recover its dark values without washing the lashes,
    // iris or forehead. The follower's much lighter brow needs less lift.
    const upperSocket = smoothstep(1.16, 1.60, eye.edge).mul(eye.front)
      .mul(smoothstep(0.5, 4, eye.xy.y)).mul(smoothstep(isSaruman ? 13 : 8, isSaruman ? 20 : 13, eye.xy.y).oneMinus())
      .mul(smoothstep(11, 21, abs(eye.xy.x)).oneMinus());
    const lift = upperSocket.mul(smoothstep(0.025, 0.17, lum).oneMinus()).mul(isSaruman ? 0.14 : 0.025);
    liftedRgb = liftedRgb.add(vec3(1, 0.94, 0.85).mul(lift));
  } else if (separateEyes) {
    // Soften the shadow already in the projection, retaining the lashes.
    const brow = smoothstep(0.006, 0.011, faceY).mul(smoothstep(0.013, 0.020, faceY).oneMinus())
      .mul(smoothstep(0.012, 0.023, abs(axFace.sub(0.030))).oneMinus()).mul(eyeFront);
    const recover = brow.mul(smoothstep(0.035, 0.26, lum).oneMinus());
    liftedRgb = liftedRgb.add(vec3(1, 0.92, 0.86).mul(recover).mul(isSaruman ? 0.175 : 0.078));
    // The captured atlas already contains broad side light. Recover its
    // mid-shadow values before relighting, preserving the darkest creases.
    const mid = smoothstep(0.002, 0.045, lum).mul(smoothstep(0.10, 0.46, lum).oneMinus());
    const fill = mid.mul(eyeFront).mul(lip.oneMinus()).mul(orbitalSkin.mul(0.56).oneMinus());
    liftedRgb = liftedRgb.add(vec3(1, 0.96, 0.93).mul(fill).mul(isSaruman ? 0.070 : 0.085));
    // The projection and the lit mesh both carry the shadow under the
    // nose. Restore reflected light around the wings, leaving the nares.
    const alar = smoothstep(0.014, 0.025, axFace).oneMinus().mul(eyeFront)
      .mul(smoothstep(0.004, 0.016, abs(faceY.add(isSaruman ? 0.049 : 0.037))).oneMinus())
      .mul(smoothstep(0.002, 0.024, lum));
    liftedRgb = liftedRgb.add(vec3(0.052, 0.043, 0.041).mul(alar));
    // Soften the exposed eyelid strip, without tinting the eyeball.
    const lid = smoothstep(0.3, 2.3, eyeRadiusSq).oneMinus().mul(eyeFront).mul(smoothstep(0, 0.004, faceY));
    liftedRgb = liftedRgb.mul(lid.mul(isSaruman ? 0.26 : 0.38).oneMinus());
  }

  if (eye || separateEyes) {
    // Preserve the creases and the darker line where the lips meet. Bring
    // back red in the thin skin around the mouth after atlas desaturation.
    const lipColor = liftedRgb.mul(vec3(1.13, 0.94, 0.95))
      .add(vec3(0.023, 0.009, 0.010).mul(smoothstep(0.03, 0.19, lum).oneMinus()));
    liftedRgb = mix(liftedRgb, lipColor, lip);
  }

  // Optional skin tint applied strictly to skin pixels
  const tintNode = toTintNode(skinTint);
  const tintedRgb = tintNode ? mix(liftedRgb, liftedRgb.mul(tintNode), skinMask) : liftedRgb;

  // Anatomical T-zone (nose bridge/tip & brow ridge) oil mask + Gríma capillary pink-red rims
  // (lower eyelids, nostrils & lips) in bind-pose geometry space (zero swimming under skinning!)
  const zFrontOffset = isSaruman ? 0.0 : 0.018;
  const noseOilMask = smoothstep(0.024, 0.006, axFace)
    .mul(smoothstep(eyeYRef - 0.064, eyeYRef - 0.044, positionGeometry.y))
    .mul(smoothstep(eyeYRef + 0.018, eyeYRef - 0.004, positionGeometry.y))
    .mul(smoothstep(0.072 + zFrontOffset, 0.098 + zFrontOffset, positionGeometry.z));
  const browOilMask = smoothstep(0.054, 0.020, axFace)
    .mul(smoothstep(eyeYRef + 0.006, eyeYRef + 0.022, positionGeometry.y))
    .mul(smoothstep(eyeYRef + 0.080, eyeYRef + 0.052, positionGeometry.y))
    .mul(smoothstep(0.055 + zFrontOffset, 0.084 + zFrontOffset, positionGeometry.z));
  const tZoneOilMask = clamp(max(noseOilMask, browOilMask.mul(0.85)), 0.0, 1.0).mul(skinMask).mul(notEye);

  // Keep the capillary tint around the lids, nostrils and lips. The atlas
  // already carries the socket shadow, so attenuate the extra cavity term there.
  let cavityDepth = float(0.0);
  let chiaroscuroTint = vec3(1.0, 1.0, 1.0);
  let grimaCapillaryMask = float(0.0);
  if (!isSaruman) {
    const downHollow = smoothstep(0.18, -0.58, N.y);
    const creaseBand = texSample
      ? float(1.0).sub(smoothstep(0.12, 0.36, lum))
      : float(0.0);
    const faceZone = texSample
      ? smoothstep(1.48, 1.53, positionGeometry.y).mul(smoothstep(1.63, 1.57, positionGeometry.y))
      : float(0.0);
    cavityDepth = clamp(
      downHollow.mul(0.22).add(creaseBand.mul(faceZone).mul(0.18)),
      0.0,
      1.0,
    ).mul(skinMask).mul(float(1).sub(orbitalSkin.mul(0.85)));
    const orbitalTint = mix(vec3(1.0, 1.0, 1.0), vec3(0.90, 0.84, 0.87), cavityDepth);

    const frontFaceG = smoothstep(0.072, 0.098, positionGeometry.z);
    const lowerLidRim = smoothstep(0.008, 0.016, axFace)
      .mul(smoothstep(0.044, 0.033, axFace))
      .mul(smoothstep(1.518, 1.530, positionGeometry.y))
      .mul(smoothstep(1.546, 1.536, positionGeometry.y))
      .mul(frontFaceG);
    const nostrilRim = smoothstep(0.024, 0.008, axFace)
      .mul(smoothstep(1.496, 1.508, positionGeometry.y))
      .mul(smoothstep(1.526, 1.515, positionGeometry.y))
      .mul(smoothstep(0.092, 0.116, positionGeometry.z));
    const lipRim = smoothstep(0.030, 0.016, axFace)
      .mul(smoothstep(1.468, 1.479, positionGeometry.y))
      .mul(smoothstep(1.500, 1.489, positionGeometry.y))
      .mul(smoothstep(0.088, 0.108, positionGeometry.z));
    grimaCapillaryMask = clamp(
      lowerLidRim.mul(0.72).add(nostrilRim.mul(0.55)).add(lipRim.mul(0.85)),
      0.0,
      1.0,
    ).mul(skinMask).mul(notEye);
    const capillaryTint = mix(vec3(1.0, 1.0, 1.0), vec3(1.06, 0.85, 0.83), grimaCapillaryMask.mul(0.68));
    chiaroscuroTint = orbitalTint.mul(capillaryTint);
  }

  // Dynamic TSL facial muscle wrinkles & tension response (evaluated in bind-pose space, strictly masked to skin!)
  const wrinkleData = evaluateFacialWrinklesFn(
    positionGeometry,
    separateEyes ? wrinkleUniforms.uBrowFurrow.mul(isSaruman ? 0.64 : 0.82).add(isSaruman ? 0.36 : 0.18)
      : wrinkleUniforms.uBrowFurrow,
    wrinkleUniforms.uBrowRaise.mul(isSaruman ? 0.68 : 0.88).add(isSaruman ? 0.32 : 0.12),
    wrinkleUniforms.uSnarl,
    wrinkleUniforms.uSmileSquint.mul(isSaruman ? 0.76 : 0.90).add(isSaruman ? 0.24 : 0.10),
    wrinkleUniforms.uJawStrain,
    float(eyeYRef),
    float(isSaruman ? 1.0 : 0.92),
    float(isSaruman ? 0.16 : 0.05),
  );
  const wrinkleSkinGate = skinMask.mul(notEye);
  const wrinkleAO = wrinkleData.y.mul(wrinkleSkinGate);
  const bloodFlush = wrinkleData.z.mul(wrinkleSkinGate);
  const tendonSheen = wrinkleData.w.mul(wrinkleSkinGate);

  // Soft cool-neutral dermal cavity shading inside skin folds (keeps eye sockets & brows crisp, not muddy!)
  const wrinkleCavityTint = mix(vec3(1.0, 1.0, 1.0), vec3(0.90, 0.89, 0.91), wrinkleAO.mul(0.65));
  // Subtle natural capillary blood-flush on Saruman during intense snarl; bloodless on Gríma!
  const flushTint = isSaruman
    ? mix(vec3(1.0, 1.0, 1.0), vec3(1.07, 0.95, 0.95), bloodFlush)
    : mix(vec3(1.0, 1.0, 1.0), vec3(1.02, 0.96, 0.98), bloodFlush);

  // Perturb surface normal in view space combining existing GLTF normalMap + procedural wrinkle relief
  const baseNView = oldMat.normalMap
    ? normalMap(texture(oldMat.normalMap), vec2(mat.normalScale.x, mat.normalScale.y))
    : normalView;
  if (oldMat.normalMap) {
    mat.normalMap = null;
  }
  // Measure the footprint in the same bind space as the noise. Fade pores by
  // half a cell per pixel, keeping larger expression folds visible farther out.
  // Apply gates after differentiation so mask edges never become raised seams.
  const pixelWidth = max(length(dFdx(positionGeometry)), length(dFdy(positionGeometry)));
  const wrinkleWeight = float(1).sub(smoothstep(0.0009, 0.003, pixelWidth)).mul(wrinkleSkinGate);
  const dermis = separateEyes ? sampleDermis(mat, {
    isSaruman, faceY, eyeFront, orbitalSkin, lip, pixelWidth, wrinkleUniforms,
  }) : null;
  const folds = dermis ? wrinkleData.x.sub(dermis.lines.mul(0.26)) : wrinkleData.x;
  const foldedNormal = perturbWrinkleNormalFn(baseNView, folds,
    wrinkleWeight.mul(separateEyes ? (isSaruman ? 0.00114 : 0.00085) : (isSaruman ? 0.00086 : 0.00064)));
  const poreFrequency = 880;
  const pore = dermis ? dermis.relief : mx_noise_float(positionGeometry.mul(poreFrequency));
  const poreWeight = dermis ? dermis.pores : float(1).sub(smoothstep(0.18, 0.50, pixelWidth.mul(poreFrequency)))
    .mul(wrinkleSkinGate).mul(float(1).sub(orbitalSkin.mul(0.65)));
  mat.normalNode = perturbWrinkleNormalFn(foldedNormal, pore, poreWeight.mul(dermis ? 0.000075 : 0.000018));
  mat.clearcoatNormalNode = mat.normalNode;

  let finalRgb = tintedRgb.mul(chiaroscuroTint).mul(wrinkleCavityTint).mul(flushTint);
  let portraitLight = vec3(1);
  if (separateEyes) {
    // Restore local texture contrast from the same UVs at two mip
    // levels. Do not put broad shadows from the portraits into relief.
    if (texSample) {
      const soft = texture(oldMat.map).bias(2).rgb.mul(baseFactor);
      const detail = clamp(lum.sub(dot(soft, vec3(0.2126, 0.7152, 0.0722))), -0.055, 0.055);
      finalRgb = finalRgb.mul(detail.mul(wrinkleWeight).mul(2.2).add(1));
    }
    // Retain the lead's warm complexion under the cool chamber key.
    finalRgb = finalRgb.mul(isSaruman ? vec3(1.035, 1.01, 1.03) : vec3(0.80, 0.98, 1.09));
    // The projected colour lacks the resting furrows between the brows.
    finalRgb = finalRgb.mul(dermis.tint).mul(wrinkleAO.mul(-0.20).add(1));
    if (isSaruman) finalRgb = sweptBrows(mat, finalRgb, faceY, eyeFront);
    // Linear shadow and key gains below and above the brow, measured
    // separately. Use the broad plane of the face as a soft flag, with
    // the turning surface normal carrying the edge across the nose.
    const exposure = uniform(new THREE.Vector4(1, 1, 1, 1));
    mat.userData.portraitExposure = exposure;
    const high = smoothstep(-0.009, 0.029, faceY);
    const side = smoothstep(-0.035, 0.036, positionGeometry.x.add(normalView.x.mul(0.014)));
    const shadow = mix(exposure.x, exposure.z, high);
    const key = mix(exposure.y, exposure.w, high);
    const cool = vec3(0.77, 1.0, 1.13);
    const negativeFill = mix(vec3(1), cool, clamp(shadow.oneMinus().mul(1.35), 0, 1));
    const orbitalLift = orbitalSkin.mul(0.23).mul(clamp(shadow.oneMinus(), 0, 1)).mul(side.oneMinus());
    portraitLight = mix(negativeFill.mul(shadow), vec3(key), side).add(orbitalLift);
    finalRgb = finalRgb.mul(portraitLight);
  }
  if (eye && !separateEyes) {
    // Break up broad, smooth, low-chroma cheeks with a subtle warm/cool
    // variation at capillary scale. The same object-space field modulates
    // both red and blue, and disappears before it can shimmer in wide shots.
    const mottling = mx_noise_float(positionGeometry.mul(115))
      .mul(smoothstep(0.001, 0.004, pixelWidth).oneMinus()).mul(wrinkleSkinGate)
      .mul(cheek.mul(0.65).add(0.35));
    finalRgb = finalRgb.mul(vec3(1).add(vec3(0.12, -0.035, -0.055).mul(mottling)));
  }
  mat.colorNode = (texSample && (oldMat.transparent || oldMat.alphaTest > 0))
    ? vec4(finalRgb, texSample.a)
    : finalRgb;

  // Keep the broad dielectric highlight tied to the packed green channel.
  // Pores break up the reflection without painting noise into the complexion.
  const drySkin = dermis ? dermis.roughness : float(0.57);
  const atlasRough = oldMat.roughnessMap ? texture(oldMat.roughnessMap).g : drySkin;
  const skinRough = clamp(mix(drySkin, atlasRough, float(0.28))
    .add(dermis ? float(0) : pore.mul(poreWeight).mul(0.034)).add(wrinkleAO.mul(0.06))
    .sub(tZoneOilMask.mul(0.036)).sub(tendonSheen.mul(0.03)), 0.45, 0.68);
  const hairRough = mergedHairNoise
    ? mix(float(isSaruman ? 0.54 : 0.37), float(isSaruman ? 0.71 : 0.55), mergedHairNoise.strand01)
    : float(0.54);
  mat.roughnessNode = mix(mix(hairRough, skinRough, skinMask), float(0.12), eyeZoneMask);

  const skinSpec = float(0.73).add(tZoneOilMask.mul(0.065)).sub(wrinkleAO.mul(0.12));
  mat.specularIntensityNode = mix(float(mat.specularIntensity), skinSpec, wrinkleSkinGate);
  const skinCoat = float(0.016).add(tZoneOilMask.mul(0.038))
    .mul(skinMask).mul(float(1).sub(wrinkleAO.mul(0.50)));
  mat.clearcoatNode = mix(skinCoat.add(grimaHairMask.mul(0.10)), float(0.48), eyeZoneMask);
  const oilRough = mix(float(0.50), float(0.40), tZoneOilMask);
  mat.clearcoatRoughnessNode = mix(oilRough, float(0.065), eyeZoneMask);
  if (eye || separateEyes) {
    // The lower lip catches a smaller, wetter reflection than the cheeks.
    mat.roughnessNode = mix(mat.roughnessNode, 0.43, lowerLip);
    mat.clearcoatNode = mix(mat.clearcoatNode, 0.20, lowerLip);
    mat.clearcoatRoughnessNode = mix(mat.clearcoatRoughnessNode, 0.23, lowerLip);
  }

  // Pre-Integrated Subsurface Scattering (SSS) + View-Dependent Rim Translucency
  // Smooth dermal scatter band right around the terminator (use x*x, never pow(signed, 2.0) in WGSL!)
  const sssX = ndotl.add(0.14).div(0.46);
  const sssBand = exp(sssX.mul(sssX).negate());

  // Open-balcony cool overcast sky key direction (+Z front-top-left matching f_23.jpg, f_30.jpg, p3_06.jpg)
  const keyDir = normalize(vec3(-0.34, 0.50, 0.80));
  const keyFacing = dot(N, keyDir);
  const keyX = keyFacing.add(0.14).div(0.48);
  const keyBand = exp(keyX.mul(keyX).negate());
  const scatterBand = max(sssBand.mul(0.75), keyBand.mul(0.72));

  // View-dependent backlit rim translucency softly illuminating ears, nose bridge, eyelids & cheek edges
  const viewBack = clamp(dot(V, L.negate()).mul(0.5).add(0.5), 0.0001, 1.0);
  const backRim = viewBack.mul(viewBack).mul(viewBack).mul(pow(fres, float(2.4)));
  const softEdgeWrap = pow(fres, float(2.8)).mul(0.14);

  // Thin skin near the lips and nostrils scatters more of the key light.
  const sssCol = isSaruman ? color(0x844e43) : color(0x86514d);
  const dayGain = buildDaylightGain(L, nightU);
  const sssLum = clamp(lum, 0.0, 1.0);
  const strength = float(sssStrength ?? 0.30);
  const sssCavityMask = float(1.0).sub(cavityDepth.mul(0.25)).mul(float(1.0).sub(wrinkleAO.mul(0.22)));
  const flushSssBoost = float(1.0).add(bloodFlush.mul(0.65)).add(grimaCapillaryMask.mul(0.45));
  const scatter = sssCol
    .mul(scatterBand.add(backRim.mul(0.36)).add(softEdgeWrap))
    .mul(sssLum)
    .mul(flushSssBoost)
    .mul(strength);

  // Keep the small sky bounce proportional to the local albedo and daylight.
  const hemiSkyWrap = smoothstep(float(-0.62), float(0.78), N.y).mul(0.52)
    .add(smoothstep(float(-0.38), float(0.86), keyFacing).mul(0.48));
  const wrap = finalRgb.mul(hemiSkyWrap).mul(orbitalSkin.mul(0.035).add(0.055));
  let totalEmissive = scatter.mul(portraitLight).add(wrap).mul(wrinkleSkinGate).mul(sssCavityMask).mul(dayGain);
  if (separateEyes) {
    const bounce = vec3(0.048, 0.078, 0.104).mul(orbitalSkin.mul(0.45).add(1));
    const transmission = transmittedLight(dermis.thin, ndotl, viewBack)
      .mul(sssLum).mul(strength).mul(sssCavityMask).mul(portraitLight);
    totalEmissive = totalEmissive.add(finalRgb.mul(bounce).add(transmission).mul(dayGain));
  }

  // Marschner / Chiang + Scheuermann physical hair lobes on merged Tripo P2 head hair & beard
  if (texSample && mergedHairNoise) {
    const headHairT = normalize(vec3(0.0, 1.0, 0.0).sub(N.mul(N.y)).add(vec3(0.0002, 0.001, 0.0002)));
    const headTipFactor = smoothstep(-0.42, 0.58, N.y).mul(0.55).add(0.45);
    const headOuterMask = mix(float(0.35), float(0.90), smoothstep(-0.28, 0.55, N.y));
    const activeHeadHairMask = isSaruman ? sarumanHairMask : grimaHairMask;
    const headHairScatter = evaluatePhysicalHairLobes({
      N,
      T: headHairT,
      V,
      L,
      baseRgb: tintedRgb,
      strandFlow: mergedHairNoise.strandFlow,
      strandJitter: mergedHairNoise.strandJitter,
      tipFactor: headTipFactor,
      outerEdgeMask: headOuterMask,
      isSaruman,
      isDarkUnderLayer: false,
      dayGain,
      scale: isSaruman ? 0.78 : 0.80,
    });
    totalEmissive = totalEmissive.add(headHairScatter.mul(activeHeadHairMask));
  }

  // Subtle crisp wet eye catchlight pinpoint on merged Tripo head eye sockets
  if (texSample && !separateEyes) {
    const viewRight = normalize(vec3(V.z.negate(), float(0.0), V.x).add(vec3(0.0001, 0.0, 0.0001)));
    const catchDir = normalize(V.mul(0.72).add(vec3(0.0, 0.58, 0.0)).add(viewRight.mul(-0.32)));
    const Hc = normalize(catchDir.add(V));
    const eyeGlint = pow(clamp(dot(N, Hc), 0.0001, 1.0), float(140.0));
    const eyeGain = max(dayGain, float(0.55));
    totalEmissive = totalEmissive.add(vec3(0.97, 0.99, 1.0).mul(eyeGlint).mul(eyeZoneMask).mul(eyeGain).mul(1.35));
  }

  // Preserve any pre-existing emissive channel cleanly
  const hasOldEmissive = oldMat.emissiveMap || (oldMat.emissive && (oldMat.emissive.r + oldMat.emissive.g + oldMat.emissive.b) > 0.001);
  if (hasOldEmissive) {
    const emFactor = vec3(
      (oldMat.emissive?.r ?? 0) * (oldMat.emissiveIntensity ?? 1),
      (oldMat.emissive?.g ?? 0) * (oldMat.emissiveIntensity ?? 1),
      (oldMat.emissive?.b ?? 0) * (oldMat.emissiveIntensity ?? 1),
    );
    const oldEm = oldMat.emissiveMap ? texture(oldMat.emissiveMap).rgb.mul(emFactor) : emFactor;
    mat.emissiveNode = oldEm.add(totalEmissive);
  } else {
    mat.emissiveNode = totalEmissive;
  }

  return mat;
}

// =====================================================================
// 2. GLOSSY WET EYE / CORNEA (IOR 1.38 + MENISCUS) / TEAR MATERIAL
// =====================================================================
function buildEyeMaterial(oldMat, { meshName, isSaruman = false, sunDirU, nightU } = {}) {
  const mat = new THREE.MeshPhysicalNodeMaterial();
  copyBaseMaterialProps(mat, oldMat);

  const tag = `${meshName || ''} ${oldMat.name || ''}`;
  const isTear = /tear|lacrimal|caruncle/i.test(tag);

  // Physiological optical indices: human cornea IOR = 1.38, tear film water IOR = 1.333
  mat.roughness = isTear ? 0.015 : 0.035;
  mat.metalness = 0.0;
  mat.clearcoat = 1.0;
  mat.clearcoatRoughness = isTear ? 0.01 : 0.02;
  mat.ior = isTear ? 1.333 : 1.38;
  // Setting reflectivity here would overwrite the corneal index of refraction.
  mat.specularIntensity = 1.0;
  mat.envMapIntensity = isTear ? 2.6 : 1.20;

  const N = normalize(normalWorld);
  const V = normalize(cameraPosition.sub(positionWorld));
  const L = normalize(sunDirU);
  const dayGain = buildDaylightGain(L, nightU);
  const ndotv = clamp(dot(N, V), 0.0, 1.0);
  const fres = clamp(float(1.0).sub(ndotv), 0.0001, 1.0);

  // View-relative upper-left overcast sky pinpoint catchlight + soft sky-window bloom + opposing glint
  // so Shots 2, 5, 7 & 9 retain crisp living cinema eye catchlights across every camera angle!
  const viewRight = normalize(vec3(V.z.negate(), float(0.0), V.x).add(vec3(0.0001, 0.0, 0.0001)));
  const catchDir1 = normalize(V.mul(0.74).add(vec3(0.0, 0.58, 0.0)).add(viewRight.mul(-0.32)));
  const catchDir2 = normalize(V.mul(0.68).add(vec3(0.0, 0.16, 0.0)).add(viewRight.mul(0.46)));
  const H1 = normalize(catchDir1.add(V));
  const H2 = normalize(catchDir2.add(V));
  const pinpoint1 = pow(clamp(dot(N, H1), 0.0001, 1.0), float(160.0));
  const skyBloom = pow(clamp(dot(N, H1), 0.0001, 1.0), float(38.0));
  const pinpoint2 = pow(clamp(dot(N, H2), 0.0001, 1.0), float(95.0));

  if (isTear) {
    // Glistening translucent water-droplet cheek tear for Gríma Shot 9 (p3_06.jpg):
    // crisp watery Fresnel rim + unmistakable upper sky pinpoint + bright lower meniscus caustic!
    mat.transparent = true;
    mat.opacity = 0.92;
    mat.depthWrite = false;
    const tearPin1 = pow(clamp(dot(N, H1), 0.0001, 1.0), float(175.0));
    const tearPin2 = pow(clamp(dot(N, H2), 0.0001, 1.0), float(72.0));
    const tearFres = pow(fres, float(1.9));
    const lowerCaustic = smoothstep(float(0.08), float(-0.65), N.y).mul(smoothstep(float(0.12), float(0.78), ndotv));
    const tearGain = max(dayGain, float(0.58));
    mat.colorNode = vec4(
      mix(vec3(0.76, 0.86, 0.94), vec3(0.97, 0.99, 1.0), tearFres),
      clamp(float(0.44).add(tearFres.mul(0.52)).add(tearPin1.mul(0.60)), 0.42, 0.98),
    );
    const coolGleam = vec3(0.97, 0.99, 1.0).mul(tearPin1.mul(2.45).add(tearPin2.mul(0.85)).add(tearFres.mul(0.62)));
    const meniscusCaustic = vec3(0.94, 0.97, 1.0).mul(lowerCaustic).mul(0.72);
    mat.emissiveNode = coolGleam.add(meniscusCaustic).mul(tearGain);
    return mat;
  }

  // Subtle darkened sclera rim & upper-eyelid shadow so eyeballs nest naturally inside the lids
  const baseFactor = oldMat.color
    ? vec3(oldMat.color.r, oldMat.color.g, oldMat.color.b)
    : vec3(1.0, 1.0, 1.0);
  const texSample = oldMat.map ? texture(oldMat.map) : null;
  const baseRgb = texSample ? texSample.rgb.mul(baseFactor) : baseFactor;

  const upperLidAO = mix(float(1.0), float(isSaruman ? 0.54 : 0.60), smoothstep(0.18, 0.72, N.y));
  const scleraRimAO = mix(float(0.54), float(1.0), smoothstep(0.12, 0.62, ndotv));
  // Cool haunted icy-blue iris lift on Gríma (p3_06.jpg); natural clear dark iris on Saruman
  const irisTone = isSaruman ? vec3(1.02, 1.02, 1.04) : vec3(0.88, 1.04, 1.24);
  const eyeRgb = baseRgb.mul(irisTone).mul(upperLidAO).mul(scleraRimAO);
  mat.colorNode = (texSample && (oldMat.transparent || oldMat.alphaTest > 0))
    ? vec4(eyeRgb, texSample.a)
    : eyeRgb;

  // Lower-lid wet tear meniscus (delicate glossy liquid line catching overcast sky right above lower eyelid!)
  const meniscusD = N.y.add(0.34).div(0.105);
  const meniscusBand = exp(meniscusD.mul(meniscusD).negate())
    .mul(smoothstep(float(0.20), float(0.74), ndotv))
    .mul(mix(float(0.45), float(1.0), pow(fres, float(1.4))));
  const meniscusGlint = vec3(0.88, 0.95, 1.0).mul(meniscusBand).mul(isSaruman ? 0.28 : 0.36);

  // Sharp wet corneal catchlight pinpoint + soft window glint + restrained iris bounce
  const lidMask = smoothstep(0.70, 0.34, N.y);
  const eyeCatchGain = max(dayGain, float(0.55));
  const irisRead = eyeRgb.mul(smoothstep(0.45, 0.90, ndotv)).mul(lidMask).mul(isSaruman ? 0.16 : 0.22);
  const catchlight = vec3(0.97, 0.99, 1.0)
    .mul(
      pinpoint1.mul(isSaruman ? 1.48 : 1.68)
        .add(skyBloom.mul(0.18))
        .add(pinpoint2.mul(0.38)),
    )
    .mul(lidMask);
  mat.emissiveNode = catchlight.add(meniscusGlint).mul(eyeCatchGain).add(irisRead.mul(dayGain));

  return mat;
}

// =====================================================================
// 3. PHYSICAL MARSCHNER/CHIANG + SCHEUERMANN ANISOTROPIC HAIR MATERIAL
//    Supports: Saruman_HairDrape, Saruman_FrontLocks, Grima_ForeheadWisps,
//    Grima_HairStrands, HairUnder/DarkCard layers, beards, brows & lashes.
// =====================================================================
export function buildHairMaterial(oldMat, { meshName = '', isSaruman = false, sunDirU, nightU = null } = {}) {
  const mat = new THREE.MeshPhysicalNodeMaterial();
  copyBaseMaterialProps(mat, oldMat);
  const resolvedSunDirU = sunDirU || uniform(new THREE.Vector3(-0.34, 0.16, -0.92).normalize());

  const matName = oldMat.name || '';
  const tag = `${meshName || ''} ${matName}`;
  const isHairCard = Boolean(
    oldMat.transparent ||
    oldMat.alphaMap ||
    oldMat.alphaTest > 0 ||
    /haircard|beardcard|darkcard/i.test(tag),
  );
  const isDarkUnderLayer = /darkcard|scalp|under|nape|inner/i.test(tag);

  mat.metalness = 0.0;
  mat.side = THREE.DoubleSide;

  // Base albedo & alpha from GLTF material
  const baseFactor = oldMat.color
    ? vec3(oldMat.color.r, oldMat.color.g, oldMat.color.b)
    : vec3(1.0, 1.0, 1.0);
  const texSample = oldMat.map ? texture(oldMat.map) : null;
  const baseRgb = texSample ? texSample.rgb.mul(baseFactor) : baseFactor;
  const hasAlphaSource = Boolean(oldMat.alphaMap || texSample);

  // Crisp alpha-tested hair cards with smooth UV tip feathering + narrow IGN dithering:
  // eliminates transparent sorting pops AND black fringes while preserving wispy tapered tips.
  if (isHairCard) {
    mat.transparent = false;
    mat.depthWrite = true;
    const baseCut = Math.max(oldMat.alphaTest || 0, isDarkUnderLayer ? 0.28 : 0.24);
    mat.alphaTest = baseCut;
    if (mat.normalMap) {
      mat.normalScale.set(0.88, 0.88);
    }
    if (hasAlphaSource) {
      const rawAlpha = oldMat.alphaMap ? texture(oldMat.alphaMap).g : texSample.a;
      // In glTF hair cards (after Blender's V-flip), uv().y = 0 is root and uv().y = 1 is tip.
      const tipAlphaFeather = smoothstep(float(1.0), float(0.89), uv().y);
      const cardOpacity = clamp(rawAlpha.mul(tipAlphaFeather).mul(float(oldMat.opacity ?? 1.0)), 0.0, 1.0);
      mat.opacityNode = cardOpacity;

      // Subtle screen-space IGN dither strictly around the cutoff band so cores never stipple
      const ign = interleavedGradientNoise(screenCoordinate.xy);
      const cutLo = float(Math.max(0.14, baseCut - 0.07));
      const cutHi = float(Math.min(0.46, baseCut + 0.12));
      mat.alphaTestNode = mix(cutLo, cutHi, ign);
    }
  } else {
    mat.transparent = false;
    mat.depthWrite = true;
    mat.alphaTest = 0.0;
  }

  // World-space lighting & view vectors with idempotent backface normal flip for DoubleSide hair cards
  const Nraw = normalize(normalWorld);
  const L = normalize(resolvedSunDirU);
  const V = normalize(cameraPosition.sub(positionWorld));
  const N = select(dot(Nraw, V).lessThan(0.0), Nraw.negate(), Nraw);

  // Multi-scale bind-pose + UV micro-strand noise (anisotropic fiber grooves & tangent jitter)
  const { strand01, fine01, strandFlow, strandJitter } = buildHairStrandNoise(isHairCard);

  // Project vertical hair-drape flow tangent onto the face-oriented surface plane (NaN-safe)
  const rawT = vec3(0.0, 1.0, 0.0).sub(N.mul(N.y)).add(vec3(0.0002, 0.001, 0.0002));
  const T = normalize(rawT);

  const dayGain = buildDaylightGain(L, nightU);
  const overheadSky = smoothstep(-0.52, 0.58, N.y);
  const tipFactor = isHairCard
    ? smoothstep(0.04, 0.84, uv().y)
    : (isDarkUnderLayer ? float(0.12) : smoothstep(-0.40, 0.58, N.y).mul(0.62).add(0.28));

  if (isSaruman) {
    // SARUMAN: Refined weathered cool silver-slate (#a6aeb6..#bcc2c8, NEVER blown-out #ffffff!),
    // Beer-Lambert optical-depth self-shadowing (darker cool slate at nape/underlayer/roots),
    // Scheuermann dual-lobe shifted-tangent highlights (shift1=-0.10/pow1=72, shift2=+0.16/pow2=24),
    // and capped Chiang TT backlit silk transmission strictly at grazing/rim outer wispy edges.
    mat.sheen = isDarkUnderLayer ? 0.14 : 0.26;
    mat.sheenRoughness = isDarkUnderLayer ? 0.64 : 0.46;
    mat.sheenColor = new THREE.Color(isDarkUnderLayer ? 0x68727d : 0xb2bac2);
    mat.clearcoat = isDarkUnderLayer ? 0.0 : 0.08;
    mat.clearcoatRoughness = 0.46;
    mat.ior = 1.55;
    mat.specularIntensity = isDarkUnderLayer ? 0.42 : 0.68;
    mat.envMapIntensity = isDarkUnderLayer ? 0.36 : 0.52;

    mat.roughnessNode = isDarkUnderLayer
      ? mix(float(0.76), float(0.88), strand01)
      : mix(float(0.46), float(0.68), strand01);

    // Refined weathered cool silver-slate base (#a6aeb6..#bcc2c8) preserving texture strand detail
    const silverTarget = mix(color(0xa6aeb6), color(0xbcc2c8), clamp(strand01.mul(0.65).add(fine01.mul(0.35)), 0.0, 1.0));
    const texLum = dot(baseRgb, vec3(0.2126, 0.7152, 0.0722));
    const coolSilverBase = texSample
      ? mix(
        baseRgb.mul(vec3(0.68, 0.72, 0.76)),
        silverTarget.mul(clamp(texLum.div(0.68), 0.48, 1.12)),
        float(0.62),
      )
      : silverTarget;

    // Beer-Lambert optical-depth self-shadowing: exp(-sigmaA * opticalDepth)
    // Absorbs slightly more red than blue so nape, roots & underlayer naturally deepen to cool slate
    const sigmaADepth = vec3(0.42, 0.36, 0.30);
    const layerDepth = float(isDarkUnderLayer ? 0.92 : 0.0);
    const napeDepth = smoothstep(0.42, -0.58, N.y);
    const rootDepth = float(1.0).sub(tipFactor);
    const strandGroove = float(1.0).sub(strand01);
    const opticalDepth = layerDepth
      .add(napeDepth.mul(0.62))
      .add(rootDepth.mul(0.72))
      .add(strandGroove.mul(0.30));
    const beerShadow = exp(sigmaADepth.mul(opticalDepth).negate());

    const shadedRgb = coolSilverBase.mul(beerShadow);
    mat.colorNode = shadedRgb;

    // Outer wispy edge mask: confines backlit translucent silver-ivory TT silk strictly to outer tips/edges
    const outerEdgeMask = isDarkUnderLayer
      ? float(0.28)
      : mix(float(0.32), float(1.0), tipFactor).mul(mix(float(0.48), float(1.0), overheadSky));

    mat.emissiveNode = evaluatePhysicalHairLobes({
      N,
      T,
      V,
      L,
      baseRgb: shadedRgb,
      strandFlow,
      strandJitter,
      tipFactor,
      outerEdgeMask,
      isSaruman: true,
      isDarkUnderLayer,
      dayGain,
      scale: 1.0,
    });
  } else {
    // GRÍMA: Deep jet-black obsidian-charcoal (#080a0d) greasy lank locks with sharp wet oily
    // shifted-tangent R specular streaks (shift1=-0.06, pow1=96, cool oil sheen 0.18) and
    // minimal TT (0.04), matching Brad Dourif's damp hair in The Two Towers.
    const obsidianBase = color(0x080a0d);
    const texLum = dot(baseRgb, vec3(0.2126, 0.7152, 0.0722));
    const texDetail = texSample ? clamp(texLum.div(0.18), 0.48, 1.40) : float(1.0);

    // Beer-Lambert optical-depth root & inner-layer darkening
    const sigmaADepth = vec3(0.58, 0.54, 0.50);
    const layerDepth = float(isDarkUnderLayer ? 0.85 : 0.0);
    const napeDepth = smoothstep(0.40, -0.50, N.y);
    const rootDepth = float(1.0).sub(tipFactor);
    const opticalDepth = layerDepth
      .add(napeDepth.mul(0.45))
      .add(rootDepth.mul(0.65))
      .add(float(1.0).sub(strand01).mul(0.25));
    const beerShadow = exp(sigmaADepth.mul(opticalDepth).negate());

    const shadedRgb = obsidianBase.mul(float(1.38)).mul(texDetail).mul(beerShadow);
    mat.colorNode = shadedRgb;

    // Wet greasy specular along mid-lengths & tips, dark matte shadow at scalp roots
    const strandRough = mix(float(0.24), float(0.38), strand01);
    mat.roughnessNode = isDarkUnderLayer
      ? float(0.80)
      : mix(float(0.70), strandRough, tipFactor);
    mat.clearcoatNode = isDarkUnderLayer
      ? float(0.0)
      : mix(float(0.05), float(0.46), tipFactor).mul(mix(float(0.72), float(1.18), fine01));
    mat.clearcoatRoughness = 0.22;
    mat.ior = 1.55;
    mat.sheen = isDarkUnderLayer ? 0.05 : 0.16;
    mat.sheenRoughness = 0.30;
    mat.sheenColor = new THREE.Color(0x1c232c);
    mat.specularIntensity = 0.96;
    mat.envMapIntensity = isDarkUnderLayer ? 0.32 : 1.05;

    const outerEdgeMask = isDarkUnderLayer
      ? float(0.15)
      : mix(float(0.22), float(1.0), tipFactor);

    mat.emissiveNode = evaluatePhysicalHairLobes({
      N,
      T,
      V,
      L,
      baseRgb: shadedRgb,
      strandFlow,
      strandJitter,
      tipFactor,
      outerEdgeMask,
      isSaruman: false,
      isDarkUnderLayer,
      dayGain,
      scale: 1.0,
    });
  }

  return mat;
}

// =====================================================================
// 4. RECESSED SHADOWED TEETH & DARK INNER MOUTH CAVITY (ZERO WHITE BARS!)
// =====================================================================
function buildTeethMaterial(oldMat, { isSaruman = false } = {}) {
  const mat = new THREE.MeshPhysicalNodeMaterial();
  copyBaseMaterialProps(mat, oldMat);

  // Matte-recessed enamel (roughness 0.55, zero emissive, minimal specular) so open-mouth
  // shots (Shot 7 "TO WAR!" & Gríma close-ups) NEVER flash bright white piano-key bars!
  mat.roughness = 0.55;
  mat.metalness = 0.0;
  mat.clearcoat = 0.04;
  mat.clearcoatRoughness = 0.48;
  mat.specularIntensity = 0.18;
  mat.envMapIntensity = 0.12;
  mat.emissive.setHex(0x000000);
  mat.emissiveIntensity = 0.0;
  mat.emissiveNode = vec3(0.0, 0.0, 0.0);

  const baseFactor = oldMat.color
    ? vec3(oldMat.color.r, oldMat.color.g, oldMat.color.b)
    : vec3(1.0, 1.0, 1.0);
  const texSample = oldMat.map ? texture(oldMat.map) : null;
  const baseRgb = texSample ? texSample.rgb.mul(baseFactor) : baseFactor;

  // Vertical + lateral oral cavity ambient occlusion: heavy overhang shadow under upper/lower
  // lips, dark mouth corners, and subtle inter-tooth shadow modulation to break any bar silhouette.
  const N = normalize(normalWorld);
  const V = normalize(cameraPosition.sub(positionWorld));
  const ndotv = clamp(dot(N, V), 0.0, 1.0);

  const teethMidY = float(isSaruman ? 1.6855 : 1.4835);
  const inMeasuredBand = smoothstep(0.04, 0.015, abs(positionGeometry.y.sub(teethMidY)));
  const upperFrac = clamp(positionGeometry.y.sub(teethMidY).div(0.0065), 0.0, 1.0);
  const lowerFrac = clamp(teethMidY.sub(positionGeometry.y).div(0.0065), 0.0, 1.0);
  const upperLipAO = mix(float(0.88), float(0.32), smoothstep(0.15, 1.0, upperFrac));
  const lowerLipAO = mix(float(0.92), float(0.42), smoothstep(0.25, 1.0, lowerFrac));
  const fallbackVertAO = mix(float(0.48), float(0.82), smoothstep(-0.55, 0.45, N.y));
  const vertCavityAO = mix(fallbackVertAO, upperLipAO.mul(lowerLipAO), inMeasuredBand)
    .mul(mix(float(0.68), float(0.94), smoothstep(-0.60, 0.35, N.y)));

  const cornerAO = mix(float(0.94), float(0.30), smoothstep(0.006, 0.016, abs(positionGeometry.x)));
  const viewAO = mix(float(0.48), float(0.92), smoothstep(0.15, 0.85, ndotv));
  const toothGap = clamp(abs(sin(positionGeometry.x.mul(980.0))), 0.0, 1.0);
  const interToothAO = mix(float(0.62), float(1.0), smoothstep(0.0, 0.45, toothGap));
  const cavityAO = vertCavityAO.mul(cornerAO).mul(viewAO).mul(interToothAO);

  // The speech controller already darkens the whole row as the jaw closes.
  // Let the exposed incisor edges reflect more diffuse light, preserving
  // the deep occlusion at either corner and under the lip.
  const exposed = smoothstep(0.20, 0.65, cavityAO).mul(inMeasuredBand);
  const shadowedTeethRgb = baseRgb
    .mul(vec3(0.88, 0.80, 0.72))
    .mul(mix(0.64, 0.96, exposed))
    .mul(cavityAO);
  mat.colorNode = (texSample && (oldMat.transparent || oldMat.alphaTest > 0))
    ? vec4(shadowedTeethRgb, texSample.a)
    : shadowedTeethRgb;

  return mat;
}

function buildMouthCavityMaterial(oldMat) {
  const mat = new THREE.MeshPhysicalNodeMaterial();
  copyBaseMaterialProps(mat, oldMat);

  // Preserve the tongue's warmer colour on textured and untextured meshes.
  const tint = /tongue/i.test(oldMat.name) ? 0x54272a : 0x1a0c0e;
  mat.color.setHex(tint);
  mat.roughness = 0.88;
  mat.metalness = 0.0;
  mat.clearcoat = 0.0;
  mat.specularIntensity = 0.08;
  mat.envMapIntensity = 0.06;
  mat.emissive.setHex(0x000000);
  mat.emissiveIntensity = 0.0;
  mat.emissiveNode = vec3(0.0, 0.0, 0.0);

  if (oldMat.map) {
    const texSample = texture(oldMat.map);
    const darkRgb = texSample.rgb.mul(color(tint));
    mat.colorNode = (oldMat.transparent || oldMat.alphaTest > 0)
      ? vec4(darkRgb, texSample.a)
      : darkRgb;
  }

  return mat;
}

// =====================================================================
// PUBLIC API: upgradeCharacterMaterials(root, opts)
// =====================================================================
export function upgradeCharacterMaterials(root, opts = {}) {
  const isSaruman = !!opts.isSaruman;
  const sunDirU = opts.sunDirU || uniform(new THREE.Vector3(-0.34, 0.16, -0.92).normalize());
  const nightU = opts.nightU || null;
  const skinTint = opts.skinTint ?? null;
  const sssStrength = opts.sssStrength;

  const cache = new Map();
  const stats = { skin: 0, eye: 0, hair: 0, teeth: 0, mouth: 0, skipped: 0 };

  const upgradeOne = (mesh, oldMat) => {
    if (!oldMat) return oldMat;
    const meshName = mesh.name;
    const kind = classifyMaterial(meshName, oldMat.name);
    if (!kind) {
      stats.skipped++;
      return oldMat;
    }
    const stockHead = kind === 'skin' && isStockMusterHead(mesh, isSaruman);
    const separateEyes = kind === 'skin' && !!mesh.userData.musterLipRig;
    const key = `${oldMat.uuid}:${kind}:${stockHead}:${separateEyes}`;
    if (cache.has(key)) return cache.get(key);

    let upgraded;
    if (kind === 'eye') {
      upgraded = buildEyeMaterial(oldMat, { meshName, isSaruman, sunDirU, nightU });
      stats.eye++;
    } else if (kind === 'hair') {
      upgraded = buildHairMaterial(oldMat, { meshName, isSaruman, sunDirU, nightU });
      stats.hair++;
    } else if (kind === 'teeth') {
      upgraded = buildTeethMaterial(oldMat, { isSaruman });
      stats.teeth++;
    } else if (kind === 'mouth') {
      upgraded = buildMouthCavityMaterial(oldMat);
      stats.mouth++;
    } else {
      upgraded = buildSkinMaterial(oldMat, { isSaruman, sunDirU, nightU, skinTint, sssStrength, stockHead, separateEyes });
      stats.skin++;
    }
    cache.set(key, upgraded);
    return upgraded;
  };

  root.traverse((obj) => {
    if (!obj.isMesh || !obj.material) return;
    if (Array.isArray(obj.material)) {
      obj.material = obj.material.map((m) => upgradeOne(obj, m));
    } else {
      obj.material = upgradeOne(obj, obj.material);
    }
  });

  return stats;
}

// =====================================================================
// PUBLIC API: createArkitDriver(root, isSaruman)
// Drives full 52-ARKit FACS / MetaHuman morph targets (plus `mouthOpen` alias)
// =====================================================================
export const ARKIT_52_SHAPES = [
  // Eye (14)
  'eyeBlinkLeft', 'eyeBlinkRight',
  'eyeLookDownLeft', 'eyeLookDownRight',
  'eyeLookInLeft', 'eyeLookInRight',
  'eyeLookOutLeft', 'eyeLookOutRight',
  'eyeLookUpLeft', 'eyeLookUpRight',
  'eyeSquintLeft', 'eyeSquintRight',
  'eyeWideLeft', 'eyeWideRight',
  // Jaw (4)
  'jawForward', 'jawLeft', 'jawRight', 'jawOpen',
  // Mouth (23 + mouthOpen alias)
  'mouthClose', 'mouthFunnel', 'mouthPucker', 'mouthLeft', 'mouthRight',
  'mouthSmileLeft', 'mouthSmileRight',
  'mouthFrownLeft', 'mouthFrownRight',
  'mouthDimpleLeft', 'mouthDimpleRight',
  'mouthStretchLeft', 'mouthStretchRight',
  'mouthRollLower', 'mouthRollUpper',
  'mouthShrugLower', 'mouthShrugUpper',
  'mouthPressLeft', 'mouthPressRight',
  'mouthLowerDownLeft', 'mouthLowerDownRight',
  'mouthUpperUpLeft', 'mouthUpperUpRight',
  'mouthOpen',
  // Brow (5)
  'browDownLeft', 'browDownRight', 'browInnerUp', 'browOuterUpLeft', 'browOuterUpRight',
  // Cheek (3)
  'cheekPuff', 'cheekSquintLeft', 'cheekSquintRight',
  // Nose (2)
  'noseSneerLeft', 'noseSneerRight',
  // Tongue (1)
  'tongueOut',
];

const ARKIT_SHAPES = ARKIT_52_SHAPES;

const clamp01 = (v) => (v < 0 ? 0 : v > 1 ? 1 : v);

function normalizeShapeKey(name) {
  return String(name)
    .replace(/^(?:CTRL_expressions_|ARKit[._-]|blendShape\d*[._-])/i, '')
    .replace(/_L$/i, 'Left')
    .replace(/_R$/i, 'Right')
    .replace(/[^a-z0-9]/gi, '')
    .toLowerCase();
}

export function createArkitDriver(root, isSaruman) {
  const bindings = [];

  root.traverse((obj) => {
    if (!obj.isMesh) return;
    const dict = obj.morphTargetDictionary;
    const influences = obj.morphTargetInfluences;
    if (!dict || !influences) return;

    // Build normalized lookup table so exact ARKit, MetaHuman CTRL_expressions_*, and Blender *_L/*_R all match
    const normMap = new Map();
    for (const [rawKey, idx] of Object.entries(dict)) {
      normMap.set(normalizeShapeKey(rawKey), idx);
    }

    const slots = {};
    let matched = 0;
    for (const key of ARKIT_SHAPES) {
      let idx = dict[key];
      if (idx === undefined) idx = normMap.get(key.toLowerCase());
      if (idx !== undefined) {
        slots[key] = idx;
        matched++;
      }
    }

    if (matched > 0) {
      bindings.push({ influences, slots });
    }
  });

  // Zero-cost no-op when meshes have no ARKit / MetaHuman morph targets
  if (bindings.length === 0) {
    return {
      active: false,
      meshCount: 0,
      update() {},
    };
  }

  // Reusable flat weight map (zero per-frame allocations)
  const weights = {};

  return {
    active: true,
    meshCount: bindings.length,
    update(t, state = {}) {
      const talk = state?.talk ?? 0;
      const shoutW = clamp01(state?.shoutW ?? 0);
      const shockW = clamp01(state?.shockW ?? 0);

      // Deterministic natural blink every ~3.4s (Saruman) / ~3.7s (Gríma), suppressed during roar/shock
      const period = isSaruman ? 3.4 : 3.7;
      const phase = (((t + (isSaruman ? 0.85 : 1.9)) % period) + period) % period;
      let blink = 0;
      if (phase < 0.06) blink = phase / 0.06;
      else if (phase < 0.16) blink = 1.0 - (phase - 0.06) / 0.10;
      blink = clamp01(blink * (1.0 - clamp01(shoutW * 0.9 + shockW * 0.85)));

      weights.eyeBlinkLeft = blink;
      weights.eyeBlinkRight = blink;

      if (isSaruman) {
        const speechAmp = clamp01(talk / 0.18);
        const vowelWave = 0.5 + 0.5 * Math.sin(t * 9.3 + 0.7);
        const spreadWave = 0.5 + 0.5 * Math.cos(t * 11.7);

        const jaw = clamp01(speechAmp * 0.54 + shoutW * 0.88);
        const funnel = clamp01(speechAmp * (0.22 + 0.34 * vowelWave) + shoutW * 0.66);
        const stretch = clamp01(speechAmp * (0.14 + 0.24 * spreadWave) + shoutW * 0.48);
        const browDown = clamp01(0.36 + speechAmp * 0.24 + shoutW * 0.70);
        const frown = clamp01(0.18 + speechAmp * 0.18 + shoutW * 0.52);
        const cheekSq = clamp01(speechAmp * 0.22 + shoutW * 0.58);
        const eyeSq = clamp01(0.28 + speechAmp * 0.14 + shoutW * 0.45);

        weights.jawOpen = jaw;
        weights.mouthOpen = clamp01(jaw * 0.90);
        weights.mouthFunnel = funnel;
        weights.mouthPucker = clamp01(funnel * 0.44);
        weights.mouthStretchLeft = stretch;
        weights.mouthStretchRight = stretch;
        weights.mouthFrownLeft = frown;
        weights.mouthFrownRight = frown;
        weights.mouthUpperUpLeft = clamp01(speechAmp * 0.12 + shoutW * 0.50);
        weights.mouthUpperUpRight = clamp01(speechAmp * 0.12 + shoutW * 0.50);
        weights.mouthLowerDownLeft = clamp01(speechAmp * 0.24 + shoutW * 0.62);
        weights.mouthLowerDownRight = clamp01(speechAmp * 0.24 + shoutW * 0.62);
        weights.browDownLeft = browDown;
        weights.browDownRight = browDown;
        weights.browInnerUp = clamp01(speechAmp * 0.14 * (1.0 - shoutW));
        weights.browOuterUpLeft = 0;
        weights.browOuterUpRight = 0;
        weights.eyeWideLeft = 0;
        weights.eyeWideRight = 0;
        weights.eyeSquintLeft = eyeSq;
        weights.eyeSquintRight = eyeSq;
        weights.cheekSquintLeft = cheekSq;
        weights.cheekSquintRight = cheekSq;
        weights.noseSneerLeft = clamp01(shoutW * 0.45);
        weights.noseSneerRight = clamp01(shoutW * 0.45);
      } else {
        // Gríma Wormtongue: natural stunned parted lips & horrified furrowed inner brows (subtle realistic eyeWide!)
        const breath = 0.015 * (0.5 + 0.5 * Math.sin(t * 1.9));
        const jaw = clamp01(shockW * 0.15 + breath * (1.0 - shockW * 0.6));
        const browInner = clamp01(0.24 + shockW * 0.58);
        const frown = clamp01(0.22 + shockW * 0.44);
        const eyeWide = clamp01(shockW * 0.14);
        const stretch = clamp01(shockW * 0.16);

        weights.jawOpen = jaw;
        weights.mouthOpen = clamp01(jaw * 0.82);
        weights.mouthFunnel = clamp01(shockW * 0.14);
        weights.mouthPucker = 0;
        weights.mouthStretchLeft = stretch;
        weights.mouthStretchRight = stretch;
        weights.mouthFrownLeft = frown;
        weights.mouthFrownRight = frown;
        weights.mouthUpperUpLeft = 0;
        weights.mouthUpperUpRight = 0;
        weights.mouthLowerDownLeft = clamp01(shockW * 0.12);
        weights.mouthLowerDownRight = clamp01(shockW * 0.12);
        weights.browDownLeft = clamp01(0.12 * (1.0 - shockW));
        weights.browDownRight = clamp01(0.12 * (1.0 - shockW));
        weights.browInnerUp = browInner;
        weights.browOuterUpLeft = clamp01(shockW * 0.35);
        weights.browOuterUpRight = clamp01(shockW * 0.35);
        weights.eyeWideLeft = eyeWide;
        weights.eyeWideRight = eyeWide;
        weights.eyeSquintLeft = clamp01(0.10 * (1.0 - shockW));
        weights.eyeSquintRight = clamp01(0.10 * (1.0 - shockW));
        weights.cheekSquintLeft = clamp01(shockW * 0.18);
        weights.cheekSquintRight = clamp01(shockW * 0.18);
        weights.noseSneerLeft = 0;
        weights.noseSneerRight = 0;
      }

      for (let i = 0; i < bindings.length; i++) {
        const { influences, slots } = bindings[i];
        for (const key in slots) {
          influences[slots[key]] = weights[key] ?? 0;
        }
      }
    },
  };
}
