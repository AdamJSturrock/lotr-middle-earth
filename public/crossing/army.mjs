import { initRaster } from './raster.mjs';
import { THREE, GLTFLoader, OrbitControls, clone } from '../vendor/crossing-cf7c979f.mjs';
import { KTX2Loader, MeshoptDecoder } from '../vendor/crossing-loaders-d410a21c.mjs';
import { company, gap, pitch } from './formation.mjs';
import { createInsaneGovernor, maxPixelShare, pixelRatio, pixelRatioForShare } from './detail.mjs';
import { orbitKeys } from './keys.mjs';
import { createBattle, hash32 } from './battle.mjs';
import { GAP, SPACING_X, SPACING_Z } from './battleRules.mjs';
import { UNIT_SALT, everyArmy, mixTable, mixes, roster, unitRoll, units } from './armyUnits.mjs';
import { everyUnit } from './everyUnit.mjs';
import { bcSupported } from './pictureCodec.mjs';
import { createTeamPalettes, dyed, ownerDyeHsv, paint, recolourTeamPicture } from './unitDye.mjs';
import { CAMERA_PRESETS, FILM, cameraAt, createMuster, cues, dress as dressMuster, shots as musterShots, stills } from './muster.mjs';
import { crossingAssetUrl, CROSSING_ASSET_HASHES } from './crossingAssets.mjs';
import { meshletSize, skinFrame, sphereOf } from './meshlets.mjs';
import { defaultPrebakeBase, loadPrebakedUnit, packPrebakeBundle, prebakeFingerprint } from './armyPrebake.mjs';
import {
  hydrateCachedUnit, loadGlbCached, musterFingerprint, openArmyCache, packMusterBake, restoreMusterBake, serializeUnitForCache,
} from './armyCache.mjs';
import {
  armyGrid, azimuths, dissolvePx, dotPx, elevations, fallPoses, fileJitter, headingSpread, levelPx,
  modelPx, modelShadowFrame, musterBannerImpostorDistM, musterPikeImpostorDistM,
  poseColumns, poses, rankJitter, shadowCellM, shadowGrid, sizeSpread, spacing,
  strikePoses, sunFrame, sunTurns, surgeM, surgePeriod, viewColumns, walkSpeed, pictureLayout, pictureBytes,
} from './armyLayout.mjs';
import { closeGround, closeGroundOn } from './closeGround.mjs';

const {
  Fn, If, Loop, uniform, uniformArray, storage, instancedArray, instanceIndex, atomicAdd, atomicStore, atomicLoad,
  uint, uvec2, uvec4, float, vec2, vec3, vec4, bool, hash, attribute, positionGeometry, normalGeometry, varying, select, vertexIndex,
  texture, textureStore, screenCoordinate, screenUV, interleavedGradientNoise, color, mix, max, min, floor, fract, clamp, atan, asin,
  normalize, cross, dot, mx_noise_float, positionWorld, positionWorldDirection, normalWorld, cameraPosition, transformNormalToView, varyingProperty,
  materialColor, dFdx, dFdy, fwidth, log2, cos, sin, smoothstep, exp,
} = THREE.TSL;

// The GPU army. No soldier has a scene node, matrix or mixer. Every frame one
// compute pass works out each soldier's unit, place and pose from his number,
// the clock and (in a battle) the battle's state, culls him, and files him
// under one way of drawing: the animated model up close, a baked picture
// further out, a dot in the distance. Indirect draws then read those lists.
// The CPU's work doesn't grow with the army.
//
// The soldiers are the game's own units (armyUnits.mjs). Each is baked at
// load, walking, swinging and falling, as bone matrices for the models and as
// pictures for the middle distance.

const sun = new THREE.Vector3(-65, 29, 23).normalize();
const sunColour = 0xffcf92, sky = 0xc1dfff, earth = 0xffcca1;
const sunPower = 4.8, skyPower = 1.6;
// The pictures are baked at a quarter of the light so an 8-bit atlas never
// clips, and drawn four times as bright.
const bakeScale = 4;
// The isolated bake receives more sky light than a rank with neighbouring
// casters. Apply the same crowd correction before grading both distant tiers.
const musterPictureGain = bakeScale * 0.78;
// Bone matrices per second of the walk, for the animated models. Sampled
// (the default), a model steps to the nearest one; Adaptive, the nearer
// models blend the two either side, so they move smoothly on a display faster
// than this. That doubles their bone reads and costs about a tenth of the
// GPU's frame with shadows on (nothing with them off).
const boneRate = 60;
// Adaptive blends the models at these levels (0 is the nearest); the rest
// step from frame to frame, too small for a step to show.
const blendedLevels = 2;
const baseModelCap = 8192;
const baseShadowSize = 2048;
// The sun's view of a soldier, and that view laid on the ground along its
// rays: his shadow (armyLayout sunFrame). Every shadow drawn without the
// shadow map lies on the ground this way.
const sunView = sunFrame(sun.toArray());
const sunRight = new THREE.Vector3(...sunView.right);
const sunUpOnGround = new THREE.Vector3(...sunView.ground(sunView.up));
// Where the middle of a soldier one metre tall falls on the ground.
const sunMiddle = new THREE.Vector3(...sunView.ground([0, 0.5, 0]));
// A picture's entry holds the soldier's number in its low 24 bits (up to
// 16.7 million) and how far he has dissolved into his picture in the 8 above.
const ID_BITS = 24, ID_MASK = (1 << ID_BITS) - 1, SHARE_MAX = (1 << (32 - ID_BITS)) - 1;
// Where the last load's time went, in ms by stage (the handle's loadTimes).
let loadTimes = {};
const took = (stage, since) => { loadTimes[stage] = (loadTimes[stage] ?? 0) + performance.now() - since; return performance.now(); };
// The Every-unit army: all 158 ground units and heroes. Prebaked on R2 at
// 32 px cells (1024x2048 colour, 256x512 motion, 512x512 shadow) with 2 swings
// and 2 falls so all 158 load fast and fit in ~500 MB VRAM.
const EVERY_BUDGET = 1500 * 2 ** 20, EVERY_PREBAKE_CELL = 32, EVERY_SHADOW_CELL = 16, EVERY_SWINGS = 2, EVERY_FALLS = 2, EVERY_MOTION = 0.25;
const EVERY_SPACING = 1.65;
const ANIM_CODES = { walk: 0, strike: 1, fall: 2, random: 3 };

// Shared impostor card framing used identically by createBaker() and the runtime
// impostor billboard & shadow shaders so 3D models and 2D impostors align 1:1.
// Pike & banner cards span up to 5.14m / 5.46m so full 4.6m vertical iron pikes,
// skyward roar thrusts, and tall tattered war banners never clip off the top cell edge.
function impostorCardLayout(unit, isMuster) {
  if (unit.banner) return { cardScale: 2.80, midY: 1.30 };
  if (unit.pike) return { cardScale: 3.05, midY: 1.42 };
  if (isMuster) return { cardScale: 1.55, midY: 0.66 };
  return { cardScale: 1.2, midY: 0.5 };
}

function isBannerClothMaterial(material) {
  return Boolean(material?.name && /BannerCloth/i.test(material.name));
}

function isBannerPikeMesh(mesh) {
  return Boolean(
    (mesh?.name && /Isengard_Banner_Pike/i.test(mesh.name))
    || (mesh?.parent?.name && /Isengard_Banner_Pike/i.test(mesh.parent.name)),
  );
}

/**
 * Attach per-vertex `aClothPin` float attribute (`0.0` on rigid pole/crossbar &
 * top crossbar seam -> `1.0` at bottom tattered hem) on `Isengard_Banner_Pike`
 * meshes, plus local-space cloth bounds metadata on `Mat_Isengard_BannerCloth`.
 */
function attachBannerClothPin(mesh, sourceMaterial, geometry) {
  const isCloth = isBannerClothMaterial(sourceMaterial);
  if (!isCloth && !isBannerPikeMesh(mesh)) return null;
  const pos = geometry.attributes.position;
  const n = pos.count;
  const pin = new Float32Array(n);
  if (!isCloth) {
    // Rigid wooden shaft & forged iron crossbar/spearhead: strictly 0.0 everywhere.
    geometry.setAttribute('aClothPin', new THREE.BufferAttribute(pin, 1));
    return null;
  }
  let yTop = -Infinity, yBot = Infinity, xMin = Infinity, xMax = -Infinity;
  for (let i = 0; i < n; i++) {
    const x = pos.getX(i), y = pos.getY(i);
    if (y > yTop) yTop = y;
    if (y < yBot) yBot = y;
    if (x < xMin) xMin = x;
    if (x > xMax) xMax = x;
  }
  const ySpan = Math.max(1e-5, yTop - yBot);
  const xSpan = Math.max(1e-5, xMax - xMin);
  for (let i = 0; i < n; i++) {
    const drop = (yTop - pos.getY(i)) / ySpan;
    pin[i] = drop <= 1e-4 ? 0.0 : Math.min(1.0, drop);
  }
  geometry.setAttribute('aClothPin', new THREE.BufferAttribute(pin, 1));
  let ibmScale = 2.225;
  const skinIndex = geometry.attributes.skinIndex;
  if (mesh.isSkinnedMesh && mesh.skeleton?.boneInverses?.length && skinIndex) {
    const j0 = skinIndex.getX(0);
    const ibm = mesh.skeleton.boneInverses[j0];
    if (ibm) {
      const e = ibm.elements;
      const norm = Math.hypot(e[0], e[1], e[2]);
      if (norm > 1e-4) ibmScale = norm;
    }
  }
  const worldScale = mesh.matrixWorld
    ? Math.hypot(mesh.matrixWorld.elements[0], mesh.matrixWorld.elements[1], mesh.matrixWorld.elements[2])
    : 1.0;
  const localScale = (worldScale > 1e-4 ? worldScale : 1.0) * ibmScale;
  const meta = {
    yTop,
    yBot,
    ySpan,
    xMin,
    xMax,
    xSpan,
    localScale,
    heightM: ySpan * localScale,
    widthM: xSpan * localScale,
  };
  geometry.userData.bannerCloth = meta;
  return meta;
}

/**
 * Shared TSL physical cloth wave, pole-whip inertia, and analytical normal
 * perturbation for `Mat_Isengard_BannerCloth` (used identically in live 3D
 * skinned meshes, meshlets, and baked 2D impostor colour/shadow/motion passes).
 * All wave amplitudes are authored in world metres and converted to local
 * pre-skinning mesh space via `1 / cloth.localScale`.
 */
function deformBannerCloth({ point, normal, pin, cloth, time = null, bakePhase = null, instPhase = float(0), action = float(2), animPhase = float(0) }) {
  const drop = clamp(pin, 0.0, 1.0).toVar();
  const u = clamp(point.x.sub(cloth.xMin).div(cloth.xSpan), 0.0, 1.0).toVar();
  const uCentered = u.sub(0.5).mul(2.0);
  const edgeWeight = float(0.65).add(uCentered.mul(uCentered).mul(0.55));
  // WGSL-safe power curve: exact 0.0 on pinned crossbar edge (pin == 0), zero NaN on pow(0, e).
  const active = drop.greaterThan(1e-4);
  const dSafe = max(drop, 1e-4);
  const p125 = select(active, dSafe.pow(1.25), float(0.0)).toVar();
  const p135 = select(active, dSafe.pow(1.35), float(0.0)).toVar();
  const p150 = select(active, dSafe.pow(1.50), float(0.0)).toVar();
  const p160 = select(active, dSafe.pow(1.60), float(0.0)).toVar();

  const isWalk = action.lessThan(0.5);
  const isRoar = action.greaterThanEqual(0.5).and(action.lessThan(1.5));
  const flutterGain = select(isRoar, float(1.32), select(isWalk, float(1.12), float(1.0))).toVar();

  let w1Phase, w2Phase, w3Phase, latPhase, gust;
  if (bakePhase) {
    // Seamless integer-cycle waves per impostor clip loop (zero wrap pop + exact optical flow).
    const isIdleBake = action.greaterThan(1.5);
    const c1 = select(isIdleBake, float(4 * Math.PI), float(2 * Math.PI));
    const c2 = select(isIdleBake, float(6 * Math.PI), float(4 * Math.PI));
    const c3 = float(2 * Math.PI);
    w1Phase = bakePhase.mul(c1).sub(drop.mul(6.5)).toVar();
    w2Phase = bakePhase.mul(c2).sub(drop.mul(11.0)).add(u.mul(4.2)).toVar();
    w3Phase = bakePhase.mul(c3).sub(drop.mul(3.8)).sub(u.mul(2.6)).toVar();
    latPhase = bakePhase.mul(c1).sub(drop.mul(5.2));
    gust = float(1.0);
  } else {
    w1Phase = time.mul(5.2).sub(drop.mul(6.5)).add(instPhase).toVar();
    w2Phase = time.mul(8.7).sub(drop.mul(11.0)).add(u.mul(4.2)).add(instPhase.mul(1.37)).toVar();
    w3Phase = time.mul(3.1).sub(drop.mul(3.8)).sub(u.mul(2.6)).add(instPhase.mul(0.73)).toVar();
    latPhase = time.mul(3.6).sub(drop.mul(5.2)).add(instPhase.mul(1.13));
    gust = sin(time.mul(1.15).add(instPhase.mul(0.5))).mul(0.18).add(1.0).toVar();
  }

  // Primary traveling mountain-gale wave + cross-axis tatter flutter + organic ripple (metres).
  const w1 = sin(w1Phase).mul(0.14).mul(p135);
  const w2 = cos(w2Phase).mul(0.055).mul(p160);
  const w3 = sin(w3Phase).mul(0.030).mul(p125).mul(edgeWeight);
  // Gentle forward wind belly keeps cloth cleanly clear of the wooden pole behind it (local -Z).
  const steadyBelly = select(isWalk, float(0.085), select(isRoar, float(0.075), float(0.058))).mul(p125);

  // Pole acceleration / waving inertia during marching (`walk`) & war-chant pole thrusts (`raise_spear`).
  const ang = animPhase.mul(2 * Math.PI);
  const roarAng = ang.sub(drop.mul(3.8)).sub(0.55).toVar();
  const walkAng = ang.sub(drop.mul(3.4)).toVar();
  const whipZ = select(
    isRoar,
    sin(roarAng).mul(0.095).mul(p150),
    select(isWalk, sin(walkAng).mul(0.055).mul(p150), float(0.0)),
  );
  const whipX = select(
    isRoar,
    sin(ang.sub(drop.mul(3.2)).sub(1.05)).mul(0.075).mul(p150),
    select(isWalk, cos(ang.sub(drop.mul(2.8))).mul(0.040).mul(p135), float(0.0)),
  );
  const whipY = select(isRoar, cos(ang.sub(drop.mul(2.6))).mul(-0.038).mul(p135), float(0.0));

  const windGain = flutterGain.mul(gust).toVar();
  const dispZ = steadyBelly.add(w1.add(w2).add(w3).mul(windGain)).add(whipZ).toVar();
  const latSway = sin(latPhase).mul(0.036).mul(p135).mul(gust);
  const cornerTwist = sin(w2Phase).mul(uCentered).mul(0.028).mul(p160);
  const dispX = latSway.add(cornerTwist).add(whipX).toVar();
  // Vertical arc foreshortening preserves linen length as the banner billows outward.
  const arcLift = dispZ.mul(dispZ).add(dispX.mul(dispX)).mul(0.32 / cloth.heightM);
  const dispY = arcLift.add(whipY);

  const invScale = 1.0 / cloth.localScale;
  const position = point.add(vec3(dispX, dispY, dispZ).mul(invScale));

  // Analytical surface-slope normal perturbation so moving wind folds catch overcast & torch light.
  const dW1Drop = cos(w1Phase).mul(-6.5 * 0.14).mul(p135);
  const dW2Drop = sin(w2Phase).mul(11.0 * 0.055).mul(p160);
  const dW3Drop = cos(w3Phase).mul(-3.8 * 0.030).mul(p125).mul(edgeWeight);
  const dWhipDrop = select(
    isRoar,
    cos(roarAng).mul(-3.8 * 0.095).mul(p150),
    select(isWalk, cos(walkAng).mul(-3.4 * 0.055).mul(p150), float(0.0)),
  );
  const dZDrop = dW1Drop.add(dW2Drop).add(dW3Drop).mul(windGain).add(dWhipDrop);
  const dW2U = sin(w2Phase).mul(-4.2 * 0.055).mul(p160);
  const dW3U = cos(w3Phase).mul(-2.6 * 0.030).mul(p125).mul(edgeWeight);
  const dZX = dW2U.add(dW3U).mul(windGain).div(cloth.widthM);

  const slopeX = clamp(dZX, -0.85, 0.85);
  const negSlopeY = clamp(dZDrop.div(cloth.heightM), -0.85, 0.85);
  const deformedNormal = normalize(vec3(
    normal.x.sub(slopeX.mul(0.8)),
    normal.y.add(negSlopeY.mul(0.8)),
    normal.z,
  ));
  const crease = clamp(sin(w1Phase).mul(0.60).add(cos(w2Phase).mul(0.40)), -1.0, 1.0).mul(p125);
  return { position, normal: deformedNormal, crease };
}

// Wrap paint() with optional blackened-iron treatment for Muster Uruk-hai armor
// so unitDye.mjs stays untouched and crossing-lab units are unaffected.
function paintUnit(source, owner, opts) {
  const material = paint(source, owner, opts);
  if (isBannerClothMaterial(source)) {
    material.side = THREE.DoubleSide;
    material.roughness = 0.88;
    material.metalness = 0.0;
    return material;
  }
  if (opts?.iron) {
    const isWoodShaft = Boolean(source?.name && /Wood/i.test(source.name));
    const isPikeBlade = Boolean(source?.name && /ForgedIron|BannerIron|Blade|PikeHead/i.test(source.name));
    const own = material.colorNode ?? materialColor;
    const grey = dot(own.rgb, vec3(0.299, 0.587, 0.114));
    if (isWoodShaft) {
      // Matte dark charred-wood pike/banner shaft (soot-brown/charcoal, zero bright-sky mirror reflection!)
      material.colorNode = vec4(mix(vec3(grey), own.rgb, 0.30).mul(opts.iron * 0.48), own.a);
      material.roughness = 0.84;
      material.metalness = 0.08;
    } else if (isPikeBlade) {
      // Upper forged iron halberd blade & tip: crisp cool-silver overcast steel highlight
      const bladeTop = smoothstep(float(0.35), float(0.88), normalWorld.y);
      const bladeBase = mix(vec3(grey), own.rgb, 0.22).mul(opts.iron * 0.56);
      material.colorNode = vec4(bladeBase.add(vec3(0.055, 0.068, 0.084).mul(bladeTop)), own.a);
      material.roughnessNode = mix(float(0.42), float(0.20), bladeTop);
      material.metalness = 0.78;
    } else {
      // Forged blackened Isengard wet oiled iron: dark menacing gunmetal body armor (roughness ~0.60,
      // never cotton-white!) with crisp cool overcast-sky specular rim sheen on upward helmet & pauldron domes!
      const domeTop = smoothstep(float(0.52), float(0.92), normalWorld.y);
      const ironBase = mix(vec3(grey), own.rgb, 0.22).mul(opts.iron * 0.48);
      const domeSheen = vec3(0.065, 0.082, 0.102).mul(domeTop.mul(domeTop));
      material.colorNode = vec4(ironBase.add(domeSheen), own.a);
      material.roughnessNode = mix(float(0.60), float(0.24), domeTop);
      material.metalnessNode = mix(float(0.48), float(0.72), domeTop);
    }
  }
  return material;
}

// The equipped variants have distinct skin buffers but repeat the same
// embedded armour and shield images. Only reuse byte-identical maps with
// the same sampler and UV transform. Preserve each rig and material.
async function shareMusterMaps(model, maps) {
  const parser = model.parser;
  if (!parser?.associations || !globalThis.crypto?.subtle) return model;
  const jobs = [];
  const digests = new Map();
  model.scene.traverse(o => {
    if (!o.isMesh) return;
    for (const mat of Array.isArray(o.material) ? o.material : [o.material]) {
      for (const slot of ['map', 'normalMap', 'metalnessMap', 'roughnessMap']) {
        const tex = mat[slot];
        if (!tex) continue;
        const spec = parser.json.textures?.[parser.associations.get(tex)?.textures];
        const source = spec?.extensions?.EXT_texture_webp?.source ?? spec?.source;
        const view = parser.json.images?.[source]?.bufferView;
        if (view == null) continue;
        if (!digests.has(view)) digests.set(view, parser.getDependency('bufferView', view)
          .then(bytes => crypto.subtle.digest('SHA-256', bytes))
          .then(hash => new Uint8Array(hash).join('.')));
        jobs.push(digests.get(view).then(hash => {
          tex.updateMatrix();
          const key = [hash, tex.colorSpace, tex.channel, tex.flipY, tex.wrapS, tex.wrapT,
            tex.minFilter, tex.magFilter, ...tex.matrix.elements].join('/');
          if (!maps.has(key)) maps.set(key, tex);
          else mat[slot] = maps.get(key);
        }));
      }
    }
  });
  await Promise.all(jobs);
  return model;
}

const skinLanes = ['x', 'y', 'z', 'w'];

// Keep the original lane order for both positions and normals. A lane can
// disappear from the generated shader only if every vertex gives it zero.
export function activeSkinLanes(weights) {
  return skinLanes.filter((_, lane) => {
    for (let v = 0; v < weights.count; v++) {
      if (weights.getComponent(v, lane) !== 0) return true;
    }
    return false;
  });
}

export async function mount(canvas, settings, report, signal, fail) {
  const { count } = settings;
  loadTimes = {};
  const loadStart = performance.now();
  const shadows = settings.shadows !== 'off';
  const order = settings.order ?? (settings.battle ? 'battle' : 'march');
  const isBattle = order === 'battle';
  const stationary = order === 'stand';
  const initialAnim = ANIM_CODES[settings.anim] ?? 0;
  // The muster draws its own armoured host.
  const set = settings.muster && !isBattle
    ? 'muster'
    : (settings.units === 'soldiers' || settings.units === 'every' ? settings.units : 'stone');
  const every = set === 'every';
  // The muster (muster.mjs): the horde drawn up below a tower, filmed.
  const plan = settings.muster && !isBattle ? createMuster(count) : null;
  const teamDye = set !== 'soldiers' && !plan;
  // Meshlets: the models are drawn a meshlet at a time, and only the
  // meshlets in view. Cluster colours tint each meshlet its own colour.
  // (Not for every unit: the meshlet pass has a branch for each.)
  // In muster mode we always pre-build meshlets so Off | Meshlets | Clusters
  // switches instantly in real time without reloading.
  const hasMeshlets = (!!plan || !!settings.meshlets) && !every;
  let meshletsActive = (settings.meshlets ?? !!plan) && !every;
  let coloursActive = meshletsActive && !!settings.colours;
  const blended = settings.motion === 'Adaptive';
  const fileSpacing = every ? EVERY_SPACING : spacing;
  const grid = armyGrid(count, pitch, fileSpacing);
  const perSide = Math.floor(count / 2);
  const maxCount = plan ? Math.max(count, 1000000) : count;
  let activeCount = count;
  // Muster keeps the shadow graph and its render targets for the whole session.
  // Changing shadowMap.enabled or castShadow invalidates lit material pipelines.
  const bakeShadows = shadows || !!plan;
  // A marching soldier only walks unless asked for another pose; in a battle,
  // stationary showcase or the muster his pictures hold swings and falls too.
  const acting = isBattle || !!plan || stationary || initialAnim !== 0;
  // A tall standard spans about three body heights. Give its wearer 42
  // colour texels instead of 31, keeping motion at 48 and shadows unchanged.
  let layout = pictureLayout({ acting, cell: plan ? 128 : undefined });
  const motionShare = every ? EVERY_MOTION : plan ? 48 / layout.cell : 0.5;
  const unitFor = (key) => plan ? plan.unit(units[key], key) : units[key];
  const renderer = new THREE.WebGPURenderer({ canvas, antialias: true });
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.shadowMap.enabled = bakeShadows;
  renderer.shadowMap.type = THREE.PCFShadowMap;
  const owned = [];
  if (plan?.view.formationTexture) owned.push(() => plan.view.formationTexture.dispose());
  if (plan) owned.push(() => {
    plan.view.torchField.map.dispose();
    plan.view.torchOrder.map.dispose();
  });
  const dispose = () => {
    renderer.setAnimationLoop(null);
    for (const free of owned.splice(0)) free();
    renderer.dispose();
  };
  const insane = !!settings.insane;
  const governor = insane ? createInsaneGovernor({
    targetFps: settings.insaneFps ?? 0,
    initialShare: settings.size === 'insane' ? 4 : 2,
  }) : null;
  const modelCap = insane ? (every ? 16384 : 32768) : baseModelCap;
  const activeLevelPx = insane ? [150, 84, 42] : levelPx;
  const activeModelPx = insane ? 42 : modelPx;
  const activeDissolvePx = activeModelPx * 1.3;
  // One kind per unit in the roster: its bone matrices, its simplified
  // levels and its baked pictures (one layer of each atlas).
  const kinds = [];
  let loader, army = set, keys, baker, pictureMemory;
  let prebakedCount = 0, liveBakedCount = 0, cachedCount = 0;
  let maxTexDim = 8192;
  let shadowSize = baseShadowSize;
    const loading = (stage, step, steps) => {
      if (!signal.aborted) report({ loading: { stage, step, steps } });
    };
  try {
    await initRaster(renderer);
    if (!renderer.backend.isWebGPUBackend) throw new Error('The GPU army needs WebGPU.');
    maxTexDim = renderer.backend.device?.limits?.maxTextureDimension2D ?? 8192;
    shadowSize = insane ? Math.min(4096, maxTexDim) : baseShadowSize;
    renderer.backend.device?.lost?.then((info) => {
      if (!signal.aborted && info.reason !== 'destroyed') {
        console.error('[crossing-lab] WebGPU device lost', {
          scene: 'army', reason: info.reason, message: info.message, count, shadows, insane,
        });
        dispose();
        const detail = info.message?.trim();
        const specific = detail && detail.toLowerCase() !== 'unknown reason' ? detail : '';
        fail(specific
          ? `GPU device lost: ${specific}`
          : insane
            ? 'GPU device lost. You may have actually melted it.'
            : 'GPU device lost (driver reset, timeout, or GPU memory limit). Try fewer soldiers, Shadows: Off, or WebGL.');
      }
    });
    // Every unit's colour pictures are compressed (BC3, a quarter the
    // memory) where the GPU can sample it. Unlock all 158 ground units and
    // heroes by choosing a cell size that fits comfortably in GPU memory.
    const compressed = every && settings.compress !== false && bcSupported(renderer);
    const usePrebake = settings.prebake !== false && !plan && settings.cell == null;
    if (every) {
      const cell = settings.cell ?? (compressed
        ? (acting ? (insane ? 48 : 32) : (insane ? 64 : 48))
        : (acting ? 24 : 32));
      layout = pictureLayout({ cell, shadowCell: EVERY_SHADOW_CELL, strikes: EVERY_SWINGS, falls: EVERY_FALLS, acting });
      pictureMemory = pictureBytes(layout, { motion: motionShare, shadows, compressed: compressed || usePrebake });
      const n = settings.kinds ?? ((compressed || usePrebake) ? everyUnit.length : Math.floor(EVERY_BUDGET / pictureMemory.total));
      army = everyArmy(Math.max(2, Math.min(everyUnit.length, n)));
    } else {
      pictureMemory = pictureBytes(layout, { motion: motionShare, shadows: bakeShadows, compressed });
    }
    keys = roster(isBattle, army);
    const T = keys.length;
    const tallest = Math.max(...keys.map((key) => unitFor(key).height));
    const L = levelPx.length;
    const byUnit = renderer.hasFeature('indirect-first-instance');

    // Build scene, camera, lighting, shared uniforms and model buffers before
    // unit loading so `meetInMiddle` can compile each unit's WebGPU pipelines
    // incrementally in parallel with downloading, cache reads, and GPU baking.
    const scene = new THREE.Scene();
    const camera = new THREE.PerspectiveCamera(49, 1, plan ? 0.12 : 0.3, 9000);
    const orbit = new OrbitControls(camera, canvas);
    orbit.maxDistance = 4000;
    orbit.maxPolarAngle = plan ? Math.PI * 0.92 : Math.PI * 0.49;
    owned.push(() => orbit.dispose());
    const steer = plan ? null : orbitKeys(orbit, signal);
    scene.backgroundNode = positionWorldDirection.y.max(0).pow(0.55).mix(color(0xffdfb6), color(0x477fa8));
    scene.fog = new THREE.FogExp2(0xffdfb6, 0.00024);
    const light = new THREE.DirectionalLight(sunColour, sunPower);
    light.castShadow = bakeShadows;
    light.shadow.mapSize.setScalar(shadowSize);
    light.shadow.normalBias = 0.03;
    light.position.copy(sun);
    const hemisphere = new THREE.HemisphereLight(sky, earth, skyPower);
    scene.add(light, light.target, hemisphere);
    // What the shadows drawn without the shadow map need from the ground: how
    // much of each pixel the pictures' shadows cover (a mask drawn before the
    // scene) and how much of each cell of ground the dots' shadows cover (a
    // grid). The ground takes both off the sun's light, as the shadow map does.
    const shade = bakeShadows ? {
      mask: new THREE.RenderTarget(1, 1, { format: THREE.RedFormat, depthBuffer: false }),
      grid: null, from: uniform(new THREE.Vector2()), size: uniform(new THREE.Vector2(1, 1)),
    } : null;
    if (shade) owned.push(() => shade.mask.dispose());
    // The pictures' shadows are drawn into the mask, in a scene of their own.
    const maskScene = new THREE.Scene();

    // ── the march, worked out from a soldier's number ───────────────────────
    const calcDotLo = (n) => (n >= 500000 ? 5.2 : n >= 200000 ? 4.2 : 2.8);
    const initDotLo = plan ? calcDotLo(activeCount) : dotPx;
    const u = {
      count: uniform(activeCount, 'uint'), columns: uniform(grid.columns, 'uint'),
      lap: uniform(grid.lap), travelled: uniform(0), widthM: uniform(grid.widthM), lapM: uniform(grid.lapM),
      rowSpacing: uniform(grid.rowSpacing), clock: uniform(0), view: uniform(new THREE.Matrix4()), focal: uniform(1),
      planes: uniformArray(Array.from({ length: 6 }, () => new THREE.Vector4())),
      light: uniform(new THREE.Vector3(1, 1, 1)),
      grey: uniform(0),
      step: uniform(settings.inStep ? 1 : 0),
      hue: uniform(settings.hues ? 1 : 0),
      stand: uniform(stationary ? 1 : 0),
      shadows: uniform(bakeShadows ? 1 : 0),
      paint: uniform(coloursActive ? 1 : 0),
      anim: uniform(initialAnim, 'uint'),
      lodScale: uniform(governor?.lodFactor ?? 1),
      dotLoPx: uniform(initDotLo),
      dotHiPx: uniform(initDotLo * 1.48),
      // Frustum planes enclose the whole buffer. Cull the black bars and
      // the obscured courtyard outside the chamber doorway separately.
      filmGate: uniform(new THREE.Vector4(0, 0, 0, 0)),
    };
    let shadowsOn = bakeShadows;
    let standing = stationary;
    if (shade) shade.enabled = u.shadows;
    if (plan) plan.shadowsEnabled = u.shadows;
    const teamPalettes = teamDye ? createTeamPalettes() : null;
    const seatOf = (id) => hash32(uint(id).bitXor(uint(0x517cc1b7))).mod(uint(10));
    // The muster also darkens the army under its drifting cloud shadows & pit glow.
    const graded = (c, billboard = false) => {
      const grey = mix(c, vec3(dot(c, vec3(0.299, 0.587, 0.114))), u.grey);
      // Road wear, pit contours and ground scorch belong on the floor only.
      // Paying for them under every overlapping billboard dominates wide views.
      // A cloud stretches across hundreds of metres. Interpolate it
      // across each card instead of sampling the volume in every fragment.
      return plan ? grey.mul(billboard ? varying(plan.armyShade) : plan.armyShade) : grey;
    };
    const turnOf = (id) => {
      const angle = hash(uint(id).add(uint(6007))).mul(2 * Math.PI);
      const saturation = hash(uint(id).add(uint(6011))).mul(0.6).add(0.75).toVar();
      return vec4(cos(angle).mul(saturation), sin(angle).mul(saturation), hash(uint(id).add(uint(6029))).mul(0.3).add(0.85), 0);
    };
    const bakedTint = (() => {
      const c = new THREE.Color(sunColour).multiplyScalar(sunPower * 0.5)
        .add(new THREE.Color(sky).add(new THREE.Color(earth)).multiplyScalar(skyPower * 0.5));
      return c.multiplyScalar(3 / (c.r + c.g + c.b)).toArray();
    })();
    const recoloured = (colour, turn, baked) => Fn(() => {
      const out = vec3(colour).toVar();
      If(u.hue.greaterThan(0.5), () => {
        const c = baked ? out.div(vec3(...bakedTint)) : out;
        const grey = dot(c, vec3(1 / 3));
        const around = c.sub(grey);
        const turned = around.mul(turn.x).add(cross(vec3(1 / Math.sqrt(3)), around).mul(turn.y));
        const done = max(turned.add(grey).mul(turn.z), vec3(0));
        out.assign(baked ? done.mul(vec3(...bakedTint)) : done);
      });
      return out;
    })();
    const place = (i) => i.add(0.5).add(floor(i.div(company)).mul(gap));
    const vary = !plan;
    const sized = (id) => vary ? hash(uint(id).add(uint(4241))).sub(0.5).mul(2 * sizeSpread).add(1)
      : plan?.view.size ? plan.view.size(id) : float(1);
    const surge = (id) => {
      const period = hash(id.add(uint(2203))).mul(surgePeriod[1] - surgePeriod[0]).add(surgePeriod[0]);
      return sin(u.clock.div(period).add(hash(id.add(uint(3301)))).mul(2 * Math.PI)).mul(surgeM).mul(u.step.oneMinus());
    };
    const march = Fn(([id]) => {
      const across = place(float(id.mod(u.columns)));
      const baseY = place(float(id.div(u.columns)));
      const y = mix(baseY.add(u.travelled).mod(u.lap), baseY, u.stand).toVar();
      const x = across.mul(fileSpacing).sub(u.widthM.mul(0.5)).add(hash(id).sub(0.5).mul(2 * fileJitter));
      const zBase = u.lapM.mul(0.5).sub(y.mul(u.rowSpacing)).add(hash(id.add(uint(1931))).sub(0.5).mul(2 * rankJitter));
      const z = zBase.sub(surge(id).mul(u.stand.oneMinus()));
      const fade = mix(clamp(min(y, u.lap.sub(y)), 0, 1), float(1), u.stand);
      return vec4(x, z, fade, hash(id.add(uint(7919))));
    });
    const battle = isBattle ? createBattle(renderer, perSide) : null;
    const director = battle?.view ?? plan?.view;
    const soldier = director ? director.soldier : march;
    const hasGroundY = typeof plan?.view?.groundY === 'function';
    const groundY = hasGroundY ? plan.view.groundY : () => float(0);
    const sampleGroundY = (xz) => (hasGroundY ? groundY(xz).toVar() : float(0));
    const facing = director ? director.facing : (id) => {
      const turn = hash(uint(id).add(uint(5333))).sub(0.5).mul(2 * headingSpread);
      return vec2(cos(turn), sin(turn));
    };
    const turnedFrom = (look, id, xz) => {
      if (!facing) return look;
      const f = facing(id, xz).toVar();
      return vec3(look.x.mul(f.x).sub(look.z.mul(f.y)), look.y, look.x.mul(f.y).add(look.z.mul(f.x)));
    };
    const turnedTo = (v, id, xz) => {
      if (!facing) return v;
      const f = facing(id, xz).toVar();
      return vec3(v.x.mul(f.x).add(v.z.mul(f.y)), v.y, v.x.mul(f.y).negate().add(v.z.mul(f.x)));
    };
    const faded = (fade) => hash(uint(screenCoordinate.x).add(uint(screenCoordinate.y).mul(uint(7919)))).lessThan(fade);
    const dissolveAt = (px) => clamp(px.sub(u.lodScale.mul(activeDissolvePx)).div(u.lodScale.mul(activeModelPx - activeDissolvePx)), 0, 1);
    const dissolvedTo = (share) => interleavedGradientNoise(screenCoordinate.xy).lessThan(share);
    const toDotAt = (px) => clamp(u.dotHiPx.sub(px).div(u.dotHiPx.sub(u.dotLoPx)), 0, 1);

    // ── which unit a soldier is (armyUnits.mjs unitOf) ───────────────────────
    const { horde, host, march: marching } = mixes(army);
    const sides = battle ? [mixTable(horde), mixTable(host, horde.length)] : [mixTable(marching)];
    const unitTable = uniformArray(sides.flat(), 'uint');
    const nativeUnit = (id) => {
      const rolled = hash32(uint(id).bitXor(uint(UNIT_SALT))).toVar();
      const [north, south] = sides;
      if (sides.length === 1) return north.length === 1 ? uint(0) : unitTable.element(rolled.mod(uint(north.length)));
      return select(uint(id).lessThan(uint(perSide)),
        unitTable.element(rolled.mod(uint(north.length))),
        unitTable.element(rolled.mod(uint(south.length)).add(uint(north.length))));
    };

    const torchType = keys.indexOf('uruk_torch');
    const swordType = keys.indexOf('uruk_sword');
    const unitNode = (id, native = nativeUnit(id)) => {
      if (!plan || torchType < 0 || swordType < 0) return native;
      const equipped = plan.view.torchOrder.equipped(id, native, uint(torchType), uint(swordType));
      return select(plan.onRoad.greaterThan(.5), native, equipped);
    };

    const models = instancedArray(T * L * modelCap, 'uint');
    const read = (list, length) => storage(list.value, 'uint', length).toReadOnly();
    const draws = [];
    const disposedMaterials = new Set();
    const addDraw = (mesh, counter, cap, range = { start: 0, count: mesh.geometry.index.count }, into = scene, firstInstance = 0) => {
      const geometry = mesh.geometry;
      draws.push({ geometry, counter, cap, firstIndex: range.start, indexCount: range.count, firstInstance });
      mesh.frustumCulled = false;
      into.add(mesh);
      owned.push(() => {
        geometry.dispose();
        if (!disposedMaterials.has(mesh.material)) {
          disposedMaterials.add(mesh.material);
          mesh.material.dispose();
        }
      });
    };

    let dressed = null, script = null, filming = !!plan && !settings.free;
    // A page may hold the camera on a pose of its own (a look-dev still).
    const filmAt = (t) => {
      const pose = settings.pose?.(t) ?? cameraAt(script, t);
      camera.position.fromArray(pose.pos);
      // Preserve the vertical angle of the 12:5 picture, regardless of
      // letterboxing. Cropping a fixed viewport FOV changed shot size by 35%.
      const half = Math.tan(pose.fov * Math.PI / 360);
      camera.fov = 360 / Math.PI * Math.atan(half * Math.max(1, 2.4 / camera.aspect));
      const door = !settings.pose && t >= 4.2 && t < 14.4 && camera.position.z < 22.9;
      u.filmGate.value.set(half * 2.4, half, door ? camera.position.x : 0, door ? 22.99 - camera.position.z : 0);
      camera.updateProjectionMatrix();
      orbit.target.fromArray(pose.look);
      camera.lookAt(orbit.target);
      // Apply local lens roll after lookAt so a paused seek cannot accumulate it.
      if (pose.roll) camera.rotateZ(pose.roll);
    };
    function view(kind) {
      if (plan) {
        if (kind === 'wide') {
          filmAt(stills.wide);
        } else {
          const b = CAMERA_PRESETS.Balcony;
          camera.position.fromArray(b.pos);
          camera.fov = b.fov ?? 38;
          camera.updateProjectionMatrix();
          orbit.target.fromArray(b.look);
          camera.lookAt(orbit.target);
        }
        orbit.update();
        return;
      }
      if (battle) {
        const f = battle.field, width = f.columns * SPACING_X / 1000, depth = (GAP / 2 + f.rows * SPACING_Z) / 1000;
        if (kind === 'wide') {
          camera.position.set(width * 0.62, Math.max(60, depth * 0.45), depth * 0.9);
          orbit.target.set(width * 0.12, 0, 0);
        } else {
          camera.position.set(width / 2 + 9, 4.5, -12);
          orbit.target.set(width / 2 - 16, 1.2, 12);
        }
        orbit.update();
        return;
      }
      if (kind === 'wide') {
        camera.position.set(-grid.widthM / 2 - 60, 110, grid.lapM / 2 + 90);
        orbit.target.set(-grid.widthM * 0.15, 0, grid.lapM * 0.1);
      } else {
        const front = -grid.lapM / 2;
        camera.position.set(grid.widthM / 2 + 9, 4.5, front + 30);
        orbit.target.set(grid.widthM / 2 - 16, 1.2, front + 55);
      }
      orbit.update();
    }
    let size = settings.size;
    function resize() {
      const width = canvas.clientWidth, height = canvas.clientHeight;
      camera.aspect = width / Math.max(1, height);
      camera.updateProjectionMatrix();
      governor?.setCeiling(maxPixelShare(devicePixelRatio, width, height, maxTexDim));
      const maxDpr = plan ? 1.35 : 2;
      const ratio = governor?.active
        ? pixelRatioForShare(governor.share, devicePixelRatio, width, height, maxTexDim)
        : pixelRatio(size, Math.min(devicePixelRatio, maxDpr), devicePixelRatio, width, height, maxTexDim);
      renderer.setPixelRatio(ratio);
      renderer.setSize(width, height, false);
      if (shade) {
        const drawn = renderer.getDrawingBufferSize(new THREE.Vector2());
        shade.mask.setSize(drawn.x, drawn.y);
      }
    }
    const frustum = new THREE.Frustum(), viewProjection = new THREE.Matrix4(), buffer = new THREE.Vector2(), ahead = new THREE.Vector3();
    function aim() {
      camera.updateMatrixWorld();
      u.view.value.copy(camera.matrixWorldInverse);
      viewProjection.multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse);
      frustum.setFromProjectionMatrix(viewProjection);
      frustum.planes.forEach((plane, i) => u.planes.array[i].set(plane.normal.x, plane.normal.y, plane.normal.z, plane.constant));
      renderer.getDrawingBufferSize(buffer);
      u.focal.value = camera.projectionMatrix.elements[5] * buffer.y / 2;
      if (!shadowsOn) return;
      const spread = Math.tan(camera.fov * Math.PI / 360) * camera.aspect / camera.zoom;
      const frame = modelShadowFrame(tallest * (1 + sizeSpread), u.focal.value, Math.max(0, camera.position.y), spread, activeModelPx * u.lodScale.value);
      const { half } = frame;
      camera.getWorldDirection(ahead);
      ahead.y = 0;
      if (ahead.lengthSq() < 1e-6) ahead.set(0, 0, -1);
      ahead.normalize().multiplyScalar(frame.ahead);
      const texel = 2 * half / shadowSize;
      const cx = Math.round((camera.position.x + ahead.x) / texel) * texel;
      const cz = Math.round((camera.position.z + ahead.z) / texel) * texel;
      light.target.position.set(cx, 0, cz);
      // The muster lights each shot from its own side.
      light.position.copy(dressed?.sun ?? sun).multiplyScalar(600).add(light.target.position);
      light.updateMatrixWorld();
      light.target.updateMatrixWorld();
      Object.assign(light.shadow.camera, { left: -half, right: half, top: half, bottom: -half, near: 1, far: 1400 });
      light.shadow.camera.position.copy(light.position);
      light.shadow.camera.lookAt(light.target.position);
      light.shadow.camera.updateMatrixWorld();
      light.shadow.camera.updateProjectionMatrix();
    }

    // Layout-dependent shader helpers (kindInfo, clipInfo, framesOf, addUnitMeshes).
    // Initialized before unit loading on `meetInMiddle` so each unit compiles
    // asynchronously as it finishes; initialized after loading on all other sets.
    let stage = null;
    const initShaderStage = (activeLayout) => {
      const canAct = !!director || (activeLayout.strikes > 0 && activeLayout.falls > 0);
      const doing = (id, xz) => {
        if (director) return director.doing(id, xz);
        if (!canAct) return vec2(0, 0);
        const chosen = select(u.anim.equal(uint(3)), hash32(uint(id).bitXor(uint(0x6d2b79f5))).mod(uint(3)), u.anim);
        return vec2(float(chosen), float(0));
      };
      const CLIPS = 1 + activeLayout.strikes + activeLayout.falls;
      const kindInfo = uniformArray(keys.map((key) => new THREE.Vector4(unitFor(key).height, 1, 1, 1)));
      const clipInfo = uniformArray(Array.from({ length: T * CLIPS }, () => new THREE.Vector4(0, 1, 1, 0)));
      const fillUnit = (t, kind) => {
        kindInfo.array[t].set(
          kind.unit.height, kind.bones.spans.strike.length, kind.bones.spans.fall.length, kind.motionScale,
        );
        const { walk, strike, fall } = kind.bones.spans;
        const pad = (list, n) => Array.from({ length: n }, (_, k) => list[Math.min(k, list.length - 1)] ?? walk);
        const list = [walk, ...pad(strike, activeLayout.strikes), ...pad(fall, activeLayout.falls)];
        for (let j = 0; j < CLIPS; j++) {
          const span = list[j];
          clipInfo.array[t * CLIPS + j].set(span.start, span.frames, span.duration, 0);
        }
      };
      const clipOf = (t, j) => {
        if (typeof t === 'number' && typeof j === 'number') {
          const { x, y, z } = clipInfo.array[t * CLIPS + j];
          return { x: float(x), y: float(y), z: float(z), known: { start: x, frames: y } };
        }
        return clipInfo.element(uint(t).mul(uint(CLIPS)).add(uint(j)));
      };
      const heightOf = (t) => (typeof t === 'number' ? float(unitFor(keys[t]).height) : kindInfo.element(t).x);
      const variantOf = (id, n, salt) => uint(hash(uint(id).add(uint(salt))).mul(n)).min(uint(n).sub(uint(1)));
      const strikeOf = (t, id) => (activeLayout.strikes > 1 ? variantOf(id, kindInfo.element(t).y, 4409) : 0);
      const fallOf = (t, id) => (activeLayout.falls > 1 ? variantOf(id, kindInfo.element(t).z, 4423) : 0);
      const strikeClip = (t, id) => { const v = strikeOf(t, id); return clipOf(t, typeof v === 'number' ? 1 + v : uint(1).add(v)); };
      const fallClip = (t, id) => { const v = fallOf(t, id); return clipOf(t, typeof v === 'number' ? 1 + activeLayout.strikes + v : uint(1 + activeLayout.strikes).add(v)); };
      const offset = (s) => s.w.mul(u.step.oneMinus());
      const walkPhase = (t, s, id) => {
        const duration = clipOf(t, 0).z;
        if (!vary) return fract(u.clock.sub(cues.march).div(duration).add(offset(s)));
        const cycle = mix(sized(id), float(1), u.step).mul(duration).toVar();
        const gained = director ? float(0) : surge(id).div(cycle.mul(walkSpeed)).mul(u.stand.oneMinus());
        return fract(u.clock.div(cycle).add(gained).add(offset(s)));
      };
      // The muster's soldiers each start their roar when its ripple reaches
      // them: `doing` counts his seconds at it.
      const strikePhase = (t, s, d, id) => fract((plan ? d.y : u.clock).div(strikeClip(t, id).z).add(plan ? offset(s) : offset(s).mul(7.31)));
      const fallShare = (t, s, d, id) => (
        plan
          ? fract(d.y.mul(hash(uint(id).add(uint(3137))).mul(0.48).add(0.76)).div(fallClip(t, id).z).add(hash(uint(id).add(uint(313)))))
          : (director ? d.y.div(fallClip(t, id).z) : fract(u.clock.div(fallClip(t, id).z).add(offset(s).mul(5.17))))
      );
      const framesOf = (t, s, id, blend) => {
        const looped = (clip, phase) => {
          if (clip.known) {
            const { start, frames } = clip.known;
            const at = phase.mul(frames).toVar();
            const f = uint(floor(at)).min(uint(frames - 1)).toVar();
            return { frame: uint(start).add(f), next: uint(start).add(f.add(uint(1)).mod(uint(frames))), mix: fract(at) };
          }
          const span = clip.toVar(), frames = uint(span.y).toVar();
          const at = phase.mul(span.y).toVar();
          const f = uint(floor(at)).min(frames.sub(uint(1))).toVar();
          return { frame: uint(span.x).add(f), next: uint(span.x).add(f.add(uint(1)).mod(frames)), mix: fract(at) };
        };
        const only = ({ frame }) => ({ frame });
        const walking = looped(clipOf(t, 0), walkPhase(t, s, id));
        if (!canAct) return blend ? walking : only(walking);
        const d = doing(id, s.xy).toVar();
        const striking = looped(strikeClip(t, id), strikePhase(t, s, d, id));
        const fallen = fallClip(t, id), fall = fallen.known ? fallen : fallen.toVar();
        const first = fallen.known ? uint(fallen.known.start) : uint(fall.x);
        const last = fallen.known ? uint(fallen.known.frames - 1) : uint(fall.y).sub(uint(1)).toVar();
        const share = fallShare(t, s, d, id);
        let falling;
        if (plan) {
          falling = blend ? looped(fallen, share) : only(looped(fallen, share));
        } else if (blend) {
          const at = clamp(share, 0, 1).mul(fall.y.sub(1)).toVar();
          const f = uint(floor(at)).min(last).toVar();
          falling = { frame: first.add(f), next: first.add(f.add(uint(1)).min(last)), mix: fract(at) };
        } else {
          falling = { frame: first.add(uint(floor(share.mul(fall.y.sub(1)).add(0.5))).min(last)) };
        }
        const pick = (key) => select(d.x.greaterThan(1.5), falling[key], select(d.x.greaterThan(0.5), striking[key], walking[key]));
        return blend ? { frame: pick('frame'), next: pick('next'), mix: pick('mix') } : { frame: pick('frame') };
      };

      const sharedShaders = T > 1 && !hasMeshlets;
      // When indirect-first-instance is available and models aren't meshlets or
      // frame-blended, all 3 LOD levels of a unit part share ONE material (3x
      // fewer NodeMaterial builds) by reading `models[instanceIndex]` with
      // `firstInstance = (t * L + k) * modelCap`.
      const shareLodMaterial = byUnit && !hasMeshlets && !blended;
      const known = (value) => (sharedShaders ? uniform(value, 'uint') : uint(value));

      const buildPartMaterial = ({ kind, t, part, p, k, blend, unit, boneCount, lanes, corners, vertices, pairIds, useMeshlets }) => {
        const { bones, boneRows } = kind;
        const partOffset = known(part.offset);
        const group = useMeshlets ? kind.split[p][k] : null;
        const packed = useMeshlets ? pairIds.element(uint(group.pairBase).add(instanceIndex)) : null;
        const modelId = useMeshlets
          ? packed.bitAnd(uint(0xfffff))
          : shareLodMaterial
            ? read(models, T * L * modelCap).element(instanceIndex)
            : read(models, T * L * modelCap).element(known((t * L + k) * modelCap).add(instanceIndex));
        const modelSeat = teamDye
          ? { index: varying(seatOf(modelId)).setInterpolation('flat', 'either'), active: u.hue, palette: teamPalettes.hsv, rgb: teamPalettes.rgb }
          : null;
        const material = paintUnit(part.material, kind.unit.colour, { ...kind.unit, seat: useMeshlets ? null : modelSeat });
        const cloth = part.geometry.userData?.bannerCloth ?? null;
        const s = soldier(modelId);
        const bent = varyingProperty('vec3', 'armyNormal');
        const clothCrease = cloth ? varyingProperty('float', 'armyBannerCrease') : null;
        const surface = useMeshlets ? varyingProperty('vec2', 'armyUv') : null;
        const dissolveShare = (shareLodMaterial || k === L - 1) ? varyingProperty('float', 'armyDissolveShare') : null;
        material.positionNode = Fn(() => {
          const sPos = s.toVar();
          const gy = sampleGroundY(vec2(sPos.x, sPos.y));
          let dissolveVal = null;
          if (dissolveShare) {
            const tallD = sized(modelId).mul(heightOf(unit));
            const depthD = u.view.mul(vec4(sPos.x, gy.add(tallD.mul(0.5)), sPos.y, 1)).z.negate();
            dissolveVal = dissolveAt(tallD.mul(u.focal).div(max(depthD, 0.01))).toVar();
            if (!plan) dissolveShare.assign(dissolveVal);
          }
          const at = framesOf(unit, sPos, modelId, blend);
          const frame = at.frame.toVar(), next = at.next?.toVar(), share = at.mix?.toVar();
          let index, weight, point, normal;
          if (useMeshlets) {
            const meshlet = packed.shiftRight(uint(20));
            const corner = corners.element(uint(group.cornerBase).add(meshlet.mul(uint(meshletSize * 3))).add(vertexIndex));
            const v = uint(kind.vertexBase[p]).add(corner).mul(uint(4)).toVar();
            const a = vertices.element(v).toVar(), b = vertices.element(v.add(uint(1))).toVar();
            point = a.xyz;
            normal = b.xyz;
            weight = vertices.element(v.add(uint(2))).toVar();
            index = uvec4(vertices.element(v.add(uint(3)))).toVar();
            surface.assign(vec2(a.w, b.w));
          } else {
            index = attribute('skinIndex', 'uvec4');
            weight = attribute('skinWeight', 'vec4');
            point = positionGeometry;
            normal = normalGeometry;
          }
          if (cloth) {
            const pin = useMeshlets
              ? clamp(float(cloth.yTop).sub(point.y).div(cloth.ySpan), 0.0, 1.0)
              : attribute('aClothPin', 'float');
            const dCloth = canAct ? doing(modelId, sPos.xy).toVar() : vec2(0, 0);
            const walkP = walkPhase(unit, sPos, modelId);
            const strikeP = canAct ? strikePhase(unit, sPos, dCloth, modelId) : float(0);
            const animP = select(dCloth.x.greaterThan(0.5), strikeP, walkP);
            const instPhase = sPos.w.add(hash(modelId.add(uint(9157)))).mul(2 * Math.PI);
            const clothOut = deformBannerCloth({
              point,
              normal,
              pin,
              cloth,
              time: u.clock,
              instPhase,
              action: dCloth.x,
              animPhase: animP,
            });
            point = clothOut.position.toVar();
            normal = clothOut.normal.toVar();
            clothCrease.assign(clothOut.crease);
          }
          const at4 = vec4(point, 1);
          const moved = vec3(0).toVar(), turned = vec3(0).toVar();
          for (const c of lanes) {
            const rows = (f) => {
              const base = f.mul(boneCount).add(index[c]).add(partOffset).mul(uint(3)).toVar();
              return [boneRows.element(base).toVar(), boneRows.element(base.add(uint(1))).toVar(), boneRows.element(base.add(uint(2))).toVar()];
            };
            let [r0, r1, r2] = rows(frame);
            if (next) {
              const [n0, n1, n2] = rows(next);
              [r0, r1, r2] = [mix(r0, n0, share), mix(r1, n1, share), mix(r2, n2, share)];
            }
            moved.addAssign(vec3(dot(r0, at4), dot(r1, at4), dot(r2, at4)).mul(weight[c]));
            turned.addAssign(vec3(dot(r0.xyz, normal), dot(r1.xyz, normal), dot(r2.xyz, normal)).mul(weight[c]));
          }
          if (director?.lean) {
            // Each man a little forward or back on his feet (radians), faded smoothly to 0
            // across the 3D-to-impostor crossfade boundary so 3D models and baked 2D pictures
            // share the exact same silhouette with zero jump during LOD transitions.
            let leanFactor = float(1.0);
            if (k === L - 1 && dissolveVal) {
              leanFactor = float(1.0).sub(dissolveVal);
            }
            // Multi-archetype varied upper-body idle motion (feet y < 0.45m stay 100% planted on ground!):
            // 4 distinct stances (heavy breathing sway, watchful torso scan, restless stance shift, pike heft).
            // The independently sampled torch flame must follow the same pose as its bearer.
            if (plan && canAct && keys[t] !== 'uruk_torch') {
              const dIdle = doing(modelId, sPos.xy);
              const isIdle = select(dIdle.x.greaterThan(1.5), float(1.0), float(0.0));
              const upperW = smoothstep(float(0.45), float(1.38), moved.y).mul(isIdle).mul(leanFactor);
              const arch = hash(modelId.add(uint(9203)));
              const ph1 = hash(modelId.add(uint(5113))).mul(6.28318);
              const spd1 = hash(modelId.add(uint(7127))).mul(0.55).add(0.75);
              const tIdle = dIdle.y.mul(spd1).add(ph1);
              // Archetype weights: 0..0.25 breathing sway, 0.25..0.50 watchful yaw scan, 0.50..0.75 stance rock, 0.75..1.0 weapon heft
              const wScan = smoothstep(float(0.22), float(0.28), arch).mul(smoothstep(float(0.54), float(0.48), arch));
              const wRock = smoothstep(float(0.48), float(0.54), arch).mul(smoothstep(float(0.78), float(0.72), arch));
              const wHeft = smoothstep(float(0.72), float(0.78), arch);
              const wSway = float(1.0).sub(clamp(wScan.add(wRock).add(wHeft), 0.0, 1.0));
              const swayX = sin(tIdle.mul(1.65)).mul(0.026).mul(wSway).add(sin(tIdle.mul(1.15)).mul(0.015).mul(wHeft));
              const swayY = sin(tIdle.mul(2.35)).mul(0.016).mul(wSway)
                .add(sin(tIdle.mul(2.85)).mul(0.022).mul(wHeft))
                .add(cos(tIdle.mul(1.85)).mul(0.015).mul(wRock));
              const swayZ = sin(tIdle.mul(1.75)).mul(0.032).mul(wRock).add(cos(tIdle.mul(1.45)).mul(0.014).mul(wSway));
              const yawAng = sin(tIdle.mul(0.88)).mul(0.115).mul(wScan)
                .add(sin(tIdle.mul(1.22).add(1.3)).mul(0.068).mul(wHeft))
                .add(sin(tIdle.mul(0.72)).mul(0.042).mul(wSway))
                .mul(upperW);
              const yc = yawAng.cos(), ys = yawAng.sin();
              const rx = moved.x.mul(yc).add(moved.z.mul(ys));
              const rz = moved.x.negate().mul(ys).add(moved.z.mul(yc));
              moved.assign(vec3(rx.add(swayX.mul(upperW)), moved.y.add(swayY.mul(upperW)), rz.add(swayZ.mul(upperW))));
              turned.assign(vec3(turned.x.mul(yc).add(turned.z.mul(ys)), turned.y, turned.x.negate().mul(ys).add(turned.z.mul(yc))));
            }
            const a = director.lean(modelId).mul(leanFactor).toVar(), c = a.cos(), sn = a.sin();
            moved.assign(vec3(moved.x, moved.y.mul(c).sub(moved.z.mul(sn)), moved.y.mul(sn).add(moved.z.mul(c))));
            turned.assign(vec3(turned.x, turned.y.mul(c).sub(turned.z.mul(sn)), turned.y.mul(sn).add(turned.z.mul(c))));
          }
          if (vary || plan) moved.assign(moved.mul(sized(modelId)));
          if (facing) {
            moved.assign(turnedTo(moved, modelId, sPos.xy));
            turned.assign(turnedTo(turned, modelId, sPos.xy));
          }
          bent.assign(turned);
          return moved.add(vec3(sPos.x, gy, sPos.y));
        })();
        material.normalNode = transformNormalToView(normalize(bent));
        if (plan) {
          const fill = varying(plan.view.torchAt(s.xy, float(0)))
            .mul(plan.view.torchOrder.dense).mul(plan.onRoad.oneMinus());
          material.emissiveNode = vec3(.055, .017, .003).mul(fill);
        }
        // Muster hands off whole IDs in the sort. A cutout here would
        // perforate long, thin silhouettes when the baked angle differs.
        if (!plan) {
          const alive = faded(varying(s.z));
          material.maskNode = dissolveShare ? alive.and(dissolvedTo(dissolveShare).not()) : alive;
        }
        if (useMeshlets) {
          const surfaceColour = (source, mat, owner, at, seat) => {
            const base = vec4(uniform(mat.color), 1);
            const albedo = mat.map ? texture(mat.map, at).mul(base) : base;
            const dye = source.userData?.sosDye;
            return owner != null && dye && source.aoMap ? dyed(albedo, texture(source.aoMap, at).r, owner, dye, seat) : albedo;
          };
          const clusterColour = (n) => {
            const kCol = fract(vec3(5, 3, 1).div(6).add(hash(n.add(uint(977))))).mul(6);
            return vec3(0.9).sub(vec3(0.9 * 0.7).mul(clamp(min(kCol, vec3(4).sub(kCol)), 0, 1)));
          };
          const surf = surfaceColour(part.material, material, kind.unit.colour, surface, modelSeat);
          let surfRgb = !teamDye && !plan
            ? recoloured(surf.rgb, varying(turnOf(modelId)).setInterpolation('flat', 'either'), false)
            : surf.rgb;
          if (kind.unit.iron && !cloth) {
            const isWoodPart = Boolean(part.material?.name && /Wood/i.test(part.material.name));
            const isBladePart = Boolean(part.material?.name && /ForgedIron|BannerIron|Blade|PikeHead/i.test(part.material.name));
            const ironGrey = dot(surfRgb, vec3(0.299, 0.587, 0.114));
            const sat = isWoodPart ? 0.30 : 0.22;
            const gain = isWoodPart ? 0.48 : (isBladePart ? 0.56 : 0.48);
            surfRgb = mix(vec3(ironGrey), surfRgb, sat).mul(kind.unit.iron * gain);
            if (isBladePart) {
              const bladeTop = smoothstep(float(0.35), float(0.88), normalWorld.y);
              surfRgb = surfRgb.add(vec3(0.055, 0.068, 0.084).mul(bladeTop));
            } else if (!isWoodPart) {
              const domeTop = smoothstep(float(0.52), float(0.92), normalWorld.y);
              surfRgb = surfRgb.add(vec3(0.065, 0.082, 0.102).mul(domeTop.mul(domeTop)));
            }
          }
          if (clothCrease) {
            surfRgb = surfRgb.mul(float(1.0).add(clothCrease.mul(0.16)));
          }
          const gradedSurf = plan ? graded(surfRgb) : surfRgb;
          const clusterCol = vec4(varying(clusterColour(uint(group.first).add(packed.shiftRight(uint(20))))), 1);
          material.colorNode = select(u.paint.greaterThan(0.5), clusterCol, vec4(gradedSurf, surf.a));
        } else {
          if (!teamDye && !plan) {
            const own = material.colorNode ?? materialColor;
            material.colorNode = vec4(recoloured(own.rgb, varying(turnOf(modelId)).setInterpolation('flat', 'either'), false), own.a);
          }
          if (clothCrease) {
            const own = material.colorNode ?? materialColor;
            material.colorNode = vec4(own.rgb.mul(float(1.0).add(clothCrease.mul(0.16))), own.a);
          }
          if (plan) {
            const own = material.colorNode ?? materialColor;
            material.colorNode = vec4(graded(own.rgb), own.a);
          }
        }
        return material;
      };

      const modelMeshes = [];
      const regularModelMeshes = [];
      const meshletModelMeshes = [];
      const addUnitMeshes = (kind, t, into, pairIds = null) => {
        const { bones, levels } = kind;
        const unit = sharedShaders ? uniform(t, 'uint') : t, boneCount = known(bones.count);
        const corners = hasMeshlets ? storage(new THREE.StorageBufferAttribute(kind.corners, 1), 'uint', kind.corners.length).toReadOnly() : null;
        const vertices = hasMeshlets ? storage(new THREE.StorageBufferAttribute(kind.vertices, 4), 'vec4', kind.vertices.length / 4).toReadOnly() : null;
        bones.parts.forEach((part, p) => {
          // All rungs and splitMeshlets use this same weight attribute in xyzw order.
          const lanes = plan ? activeSkinLanes(part.geometry.attributes.skinWeight) : skinLanes;
          if (shareLodMaterial) {
            const material = buildPartMaterial({ kind, t, part, p, k: L - 1, blend: false, unit, boneCount, lanes, corners, vertices, pairIds, useMeshlets: false });
            levelPx.forEach((_, k) => {
              const geometry = new THREE.BufferGeometry();
              for (const [name, attribute_] of Object.entries(part.geometry.attributes)) geometry.setAttribute(name, attribute_);
              geometry.setIndex(levels[p].index);
              const mesh = new THREE.Mesh(geometry, material);
              // GPU placement is invisible to Three's depth sorter. Submit
              // nearby opaque levels before the alpha-tested cards.
              if (plan) mesh.renderOrder = k - L;
              mesh.castShadow = bakeShadows;
              mesh.receiveShadow = true;
              modelMeshes.push(mesh);
              regularModelMeshes.push(mesh);
              addDraw(mesh, t * L + k, modelCap, levels[p].ranges[k], into, (t * L + k) * modelCap);
            });
            return;
          }
          levelPx.forEach((_, k) => {
            const blend = blended && k < blendedLevels;
            const buildMesh = (useMeshlets) => {
              const material = buildPartMaterial({ kind, t, part, p, k, blend, unit, boneCount, lanes, corners, vertices, pairIds, useMeshlets });
              let mesh;
              if (useMeshlets) {
                const geometry = new THREE.BufferGeometry();
                geometry.setAttribute('position', new THREE.BufferAttribute(new Float32Array(meshletSize * 9), 3));
                mesh = new THREE.Mesh(geometry, material);
              } else {
                const geometry = new THREE.BufferGeometry();
                for (const [name, attribute_] of Object.entries(part.geometry.attributes)) geometry.setAttribute(name, attribute_);
                geometry.setIndex(levels[p].index);
                mesh = new THREE.Mesh(geometry, material);
              }
              // GPU placement is invisible to Three's depth sorter. Submit
              // nearby opaque levels before the alpha-tested cards.
              if (plan) mesh.renderOrder = k - L;
              mesh.castShadow = bakeShadows;
              mesh.receiveShadow = true;
              if (plan) mesh.visible = useMeshlets ? meshletsActive : !meshletsActive;
              modelMeshes.push(mesh);
              if (useMeshlets) {
                meshletModelMeshes.push(mesh);
                const group = kind.split[p][k];
                addDraw(mesh, PAIRS_PLACEHOLDER + group.index, group.count * modelCap, { start: 0, count: meshletSize * 3 }, into);
              } else {
                regularModelMeshes.push(mesh);
                addDraw(mesh, t * L + k, modelCap, levels[p].ranges[k], into);
              }
            };
            if (plan) {
              buildMesh(false);
              if (hasMeshlets) buildMesh(true);
            } else {
              buildMesh(meshletsActive);
            }
          });
        });
      };

      stage = {
        canAct, doing, CLIPS, kindInfo, clipInfo, fillUnit, heightOf, strikeOf, fallOf,
        walkPhase, strikePhase, fallShare, framesOf, addUnitMeshes,
        modelMeshes, regularModelMeshes, meshletModelMeshes,
      };
      return stage;
    };
    let PAIRS_PLACEHOLDER = 0;

    // The game's unit files are meshopt-compressed with KTX2 textures; the
    // Basis transcoder is the game's own.
    const ktx2 = new KTX2Loader().setTranscoderPath(new URL('../basis/', import.meta.url).href).setWorkerLimit(Math.min(8, Math.max(4, navigator.hardwareConcurrency ?? 4))).detectSupport(renderer);
    owned.push(() => ktx2.dispose());
    loader = new GLTFLoader().setKTX2Loader(ktx2).setMeshoptDecoder(MeshoptDecoder);
    const cache = settings.cache !== false ? await openArmyCache() : null;
    if (cache) owned.push(() => cache.close());
    const prebakeBase = settings.prebakeBase || defaultPrebakeBase();
    const layoutMeta = every
      ? { boneRate, sun: sun.toArray(), cellPx: EVERY_PREBAKE_CELL, shadowCellPx: EVERY_SHADOW_CELL, strikes: EVERY_SWINGS, falls: EVERY_FALLS, motionShare: EVERY_MOTION }
      : { boneRate, sun: sun.toArray() };
    const meetInMiddle = every && usePrebake && compressed && keys.length > 4;
    // For meet-in-the-middle loading, transcode R2 prebaked KTX2 atlases to BC3
    // so they stack seamlessly alongside live-baked BC3 layers in one texture array.
    let prebakeKtx2 = ktx2;
    if (meetInMiddle) {
      prebakeKtx2 = new KTX2Loader().setTranscoderPath(new URL('../basis/', import.meta.url).href).setWorkerLimit(Math.min(6, Math.max(4, navigator.hardwareConcurrency ?? 4))).detectSupport(renderer);
      prebakeKtx2.workerConfig = {
        astcSupported: false, astcHDRSupported: false,
        etc1Supported: false, etc2Supported: false,
        dxtSupported: true, bptcSupported: false, pvrtcSupported: false,
      };
      owned.push(() => prebakeKtx2.dispose());
    }
    loading(keys.length === 1 ? 'Loading the unit' : `Loading ${keys.length} units`, 1, keys.length + 2);
    // Load base unit meshes lazily, backed by persistent IndexedDB cache on repeat visits.
    const baseModels = new Array(keys.length);
    const musterMaps = new Map();
    const getBaseModel = (t) => {
      if (!baseModels[t]) {
        baseModels[t] = loadGlbCached(loader, cache, unitFor(keys[t]).url, signal);
        if (plan) baseModels[t] = baseModels[t].then(model => shareMusterMaps(model, musterMaps));
        baseModels[t].catch(() => {});
      }
      return baseModels[t];
    };
    const normalizePrebakedSpans = (hit) => {
      const rawSpans = hit.bones.spans;
      const strikeArr = Array.isArray(rawSpans.strike) ? rawSpans.strike : rawSpans.strike ? [rawSpans.strike] : [];
      const fallArr = Array.isArray(rawSpans.fall) ? rawSpans.fall : rawSpans.fall ? [rawSpans.fall] : [];
      const lastFall = fallArr[fallArr.length - 1];
      const totalFrames = hit.bones.frames ?? hit.frames ?? (lastFall ? lastFall.start + lastFall.frames : rawSpans.walk.start + rawSpans.walk.frames);
      hit.bones.spans = { walk: rawSpans.walk, strike: strikeArr, fall: fallArr };
      hit.bones.frames = totalFrames;
    };

    // For The Muster, start loading Orthanc, Saruman, Gríma, Uruk hero, pit,
    // volumetric storm clouds & night torches in parallel through the shared
    // IDB+OPFS cache while the horde units download and bake.
    // The ridge and crowd use the same exported pikeman. Clone the rig for
    // independent animation, sharing the loaded geometry and texture sources.
    let armyActive = true;
    const setArmyActive = (on) => {
      armyActive = !!on;
    };
    if (plan) plan.setArmyActive = setArmyActive;
    const heroHash = CROSSING_ASSET_HASHES['models/uruk_hero.glb'];
    const pikeIndex = plan && heroHash && heroHash === CROSSING_ASSET_HASHES['models/uruk_pikeman.glb']
      ? keys.indexOf('uruk') : -1;
    const dressPromise = plan
      ? dressMuster({
          scene, camera, light, hemisphere, renderer, loader, layout: plan.layout, H: plan.H, plan,
          setArmyActive,
          ridgeModel: pikeIndex < 0 ? null : getBaseModel(pikeIndex).then(model => ({
            scene: clone(model.scene), animations: model.animations.slice(),
          })),
          loadGlb: (url) => loadGlbCached(loader, cache, url, signal),
        })
      : null;
    // A cancelled bake can tear down the renderer before dressing resolves.
    if (dressPromise) {
      let released = false, ready = null;
      owned.push(() => {
        released = true;
        ready?.dispose();
      });
      dressPromise.then(value => {
        if (released) value.dispose();
        else ready = value;
      }, () => {}); // The await below reports load errors.
    }

    let prebakeHits = null;
    let hybridResults = null;
    let streamedModelCompile = false;
    let compileQueue = Promise.resolve();
    if (meetInMiddle) {
      // 1) Hydrate any locally cached BC3 units straight from IndexedDB (zero network/bake).
      // 2) For remaining uncached units, meet in the middle: stream R2 prebakes from
      //    the front (0 ->) while GPU + CPU workers live-bake from the back (<- N-1),
      //    compiling each unit's WebGPU model pipelines in parallel as soon as it lands.
      const atHybrid = performance.now();
      layout = pictureLayout({ cell: EVERY_PREBAKE_CELL, shadowCell: EVERY_SHADOW_CELL, strikes: EVERY_SWINGS, falls: EVERY_FALLS, acting: true });
      pictureMemory = pictureBytes(layout, { motion: motionShare, shadows, compressed: true });
      initShaderStage(layout);
      view(settings.view);
      if (settings.camera) {
        camera.position.fromArray(settings.camera);
        orbit.target.fromArray(settings.camera, 3);
        orbit.update();
      }
      resize();
      aim();
      streamedModelCompile = true;
      const onUnitReady = (t, kind) => {
        if (signal.aborted) return;
        stage.fillUnit(t, kind);
        const unitGroup = new THREE.Group();
        stage.addUnitMeshes(kind, t, unitGroup);
        scene.add(unitGroup);
        compileQueue = compileQueue.then(() => (signal.aborted ? null : renderer.compileAsync(unitGroup, camera, scene)));
      };

      const results = new Array(keys.length).fill(null);
      const cacheFps = keys.map((key) => `${prebakeFingerprint(key, unitFor(key), layoutMeta)}:bc3:${shadows ? 'sh' : 'no'}`);
      let doneCount = 0, cacheDone = 0, preDone = 0, liveDone = 0;
      const reportProgress = () => {
        const parts = [];
        if (cacheDone > 0) parts.push(`${cacheDone} cached`);
        if (preDone > 0) parts.push(`${preDone} from R2`);
        if (liveDone > 0) parts.push(`${liveDone} live-baked`);
        loading(`Loading units ${doneCount} of ${keys.length}${parts.length ? ` (${parts.join(' · ')})` : ''}`, doneCount + 1, keys.length + 2);
      };

      const uncached = [];
      if (cache) {
        let scanIdx = 0;
        const cacheScanWorker = async () => {
          while (scanIdx < keys.length && !signal.aborted) {
            const t = scanIdx++;
            const key = keys[t];
            const unit = unitFor(key);
            const rec = await cache.getUnit(key, cacheFps[t]);
            if (signal.aborted) return;
            if (!rec) { uncached.push(t); continue; }
            try {
              const model = await getBaseModel(t);
              if (signal.aborted) return;
              const modelParts = prepareModelParts(model, unit);
              const entry = hydrateCachedUnit(rec, { key, unit, modelParts, needShadows: shadows, THREE, storage });
              if (entry) {
                results[t] = entry;
                onUnitReady(t, entry.kind);
                cacheDone++; doneCount++;
                reportProgress();
                continue;
              }
            } catch {}
            uncached.push(t);
          }
        };
        await Promise.all(Array.from({ length: 12 }, cacheScanWorker));
        uncached.sort((a, b) => a - b);
      } else {
        for (let t = 0; t < keys.length; t++) uncached.push(t);
      }
      if (signal.aborted) { dispose(); return; }

      if (uncached.length > 0) {
        let front = 0, back = uncached.length - 1;
        const fallbackQueue = [];

        const prebakeWorker = async () => {
          while (front <= back && !signal.aborted) {
            const t = uncached[front++];
            const key = keys[t];
            const unit = unitFor(key);
            const hit = await loadPrebakedUnit({
              key, unit, model: getBaseModel(t), layoutMeta, ktx2: prebakeKtx2, baseUrl: prebakeBase,
              needMeshlets: false, needShadows: shadows, signal, THREE,
              prepareModelParts: (m, uDef) => prepareModelParts(m, uDef),
            });
            if (signal.aborted) {
              hit?.atlas?.dispose?.(); hit?.motion?.dispose?.(); hit?.shadowAtlas?.dispose?.();
              return;
            }
            const okBc3 = hit && hit.atlas.texture.format === THREE.RGBA_S3TC_DXT5_Format
              && hit.motion.texture.format === THREE.RGBA_S3TC_DXT5_Format
              && (!shadows || hit.shadowAtlas.texture.format === THREE.RGBA_S3TC_DXT5_Format);
            if (!okBc3) {
              hit?.atlas?.dispose?.(); hit?.motion?.dispose?.(); hit?.shadowAtlas?.dispose?.();
              fallbackQueue.push(t);
              continue;
            }
            normalizePrebakedSpans(hit);
            const boneRows = storage(new THREE.StorageBufferAttribute(hit.bones.rows, 4), 'vec4', hit.bones.rows.length / 4).toReadOnly();
            const colourMipmaps = hit.atlas.texture.mipmaps;
            const motionMipmaps = hit.motion.texture.mipmaps;
            const shadowMipmaps = shadows ? hit.shadowAtlas.texture.mipmaps : null;
            hit.atlas.dispose(); hit.motion.dispose(); hit.shadowAtlas?.dispose?.();
            const entry = {
              kind: { key, unit, ...hit, boneRows },
              colourMipmaps, motionMipmaps, shadowMipmaps,
            };
            results[t] = entry;
            onUnitReady(t, entry.kind);
            cache?.putUnit(key, serializeUnitForCache(cacheFps[t], entry));
            preDone++; doneCount++;
            reportProgress();
          }
        };

        const liveTailWorker = async () => {
          await new Promise((r) => setTimeout(r, 250));
          if (signal.aborted || (front > back && fallbackQueue.length === 0)) return;
          if (preDone >= 24 && fallbackQueue.length === 0) return;

          const cores = navigator.hardwareConcurrency ?? 4;
          const pool = workerPool(new URL('./armyLevelsWorker.mjs', import.meta.url), Math.min(2, Math.max(1, cores - 4)));
          const finish = workerPool(new URL('./armyBakeWorker.mjs', import.meta.url), Math.min(3, Math.max(2, cores - 4)));
          const liveBaker = createBaker(renderer, layout, 1, { shadows, motion: motionShare, compressed: true, compressAll: true, finish });
          const pendingFinish = [];
          const loadWithClips = (t) => {
            const { clipsUrl } = unitFor(keys[t]);
            return Promise.all([getBaseModel(t), clipsUrl ? loadGlbCached(loader, cache, clipsUrl, signal) : null]).then(([model, clips]) => {
              if (clips) model.animations = clips.animations;
              return model;
            });
          };
          const prefetched = new Map();
          const ensurePrefetch = (t) => {
            if (t >= 0 && t < keys.length && !prefetched.has(t)) {
              const p = loadWithClips(t);
              p.catch(() => {});
              prefetched.set(t, p);
            }
          };
          try {
            let activeFinish = 0;
            while (!signal.aborted) {
              while (activeFinish >= 3 && !signal.aborted) {
                await new Promise((r) => setTimeout(r, 25));
              }
              if (signal.aborted) break;
              let t = -1;
              if (fallbackQueue.length > 0) t = fallbackQueue.shift();
              else if (front <= back) t = uncached[back--];
              else break;

              ensurePrefetch(t);
              if (front <= back) ensurePrefetch(uncached[back]);
              if (front <= back - 1) ensurePrefetch(uncached[back - 1]);

              const model = await prefetched.get(t);
              prefetched.delete(t);
              if (signal.aborted) break;

              const key = keys[t];
              const unit = unitFor(key);
              const bones = bakeBones(model, unit, layout);
              const levelsPromise = simplify(bones.parts, pool);
              const boneRows = storage(new THREE.StorageBufferAttribute(bones.rows, 4), 'vec4', bones.rows.length / 4).toReadOnly();
              const kind = { key, unit, bones, boneRows };

              let releaseGpu;
              const gpuFree = new Promise((r) => { releaseGpu = r; });
              activeFinish++;
              const job = Promise.all([
                levelsPromise,
                liveBaker.bake(kind, 0, releaseGpu),
              ]).then(([levels, baked]) => {
                activeFinish--;
                const { colourMipmaps, motionMipmaps, shadowMipmaps, ...meta } = baked;
                Object.assign(kind, { levels }, meta);
                const entry = { kind, colourMipmaps, motionMipmaps, shadowMipmaps };
                results[t] = entry;
                onUnitReady(t, entry.kind);
                cache?.putUnit(key, serializeUnitForCache(cacheFps[t], entry));
                liveDone++; doneCount++;
                reportProgress();
              });
              job.catch(() => { activeFinish--; releaseGpu?.(); });
              pendingFinish.push(job);
              await gpuFree;
            }
            await Promise.all(pendingFinish);
          } finally {
            liveBaker.dispose();
            pool.close();
            finish.close();
          }
        };

        const prebakeWorkers = Array.from({ length: Math.min(10, uncached.length) }, prebakeWorker);
        const tail = liveTailWorker();
        await Promise.all([...prebakeWorkers, tail]);
        if (!signal.aborted && fallbackQueue.length > 0) {
          const cores = navigator.hardwareConcurrency ?? 4;
          const pool = workerPool(new URL('./armyLevelsWorker.mjs', import.meta.url), Math.min(2, Math.max(1, cores - 2)));
          const finish = workerPool(new URL('./armyBakeWorker.mjs', import.meta.url), Math.min(3, Math.max(2, cores - 2)));
          const liveBaker = createBaker(renderer, layout, 1, { shadows, motion: motionShare, compressed: true, compressAll: true, finish });
          try {
            for (const t of fallbackQueue) {
              if (signal.aborted) break;
              const key = keys[t], unit = unitFor(key);
              const [model, clips] = await Promise.all([getBaseModel(t), unit.clipsUrl ? loadGlbCached(loader, cache, unit.clipsUrl, signal) : null]);
              if (clips) model.animations = clips.animations;
              const bones = bakeBones(model, unit, layout);
              const boneRows = storage(new THREE.StorageBufferAttribute(bones.rows, 4), 'vec4', bones.rows.length / 4).toReadOnly();
              const kind = { key, unit, bones, boneRows };
              const [levels, baked] = await Promise.all([simplify(bones.parts, pool), liveBaker.bake(kind, 0)]);
              const { colourMipmaps, motionMipmaps, shadowMipmaps, ...meta } = baked;
              Object.assign(kind, { levels }, meta);
              const entry = { kind, colourMipmaps, motionMipmaps, shadowMipmaps };
              results[t] = entry;
              onUnitReady(t, entry.kind);
              cache?.putUnit(key, serializeUnitForCache(cacheFps[t], entry));
              liveDone++; doneCount++;
              reportProgress();
            }
          } finally {
            liveBaker.dispose();
            pool.close();
            finish.close();
          }
        }
      }
      if (signal.aborted) { dispose(); return; }
      if (results.every(Boolean)) {
        hybridResults = results;
        cachedCount = cacheDone;
        prebakedCount = preDone;
        liveBakedCount = liveDone;
        took('prebake', atHybrid);
      }
    } else if (usePrebake) {
      let atPre = performance.now();
      const attempts = new Array(keys.length).fill(null);
      let completed = 0, missed = false, nextIdx = 0;
      const concurrency = Math.min(keys.length, every ? 12 : keys.length);
      const worker = async () => {
        while (nextIdx < keys.length && !signal.aborted && !missed) {
          const t = nextIdx++;
          const key = keys[t];
          const unit = unitFor(key);
          const hit = await loadPrebakedUnit({
            key, unit, model: getBaseModel(t), layoutMeta, ktx2: prebakeKtx2, baseUrl: prebakeBase,
            needMeshlets: hasMeshlets, needShadows: bakeShadows, signal, THREE,
            prepareModelParts: (m, uDef) => prepareModelParts(m, uDef),
          });
          attempts[t] = hit;
          if (!hit) { missed = true; return; }
          completed++;
          if (keys.length > 4) loading(`Loading prebaked units ${completed} of ${keys.length}`, completed + 1, keys.length + 2);
        }
      };
      await Promise.all(Array.from({ length: concurrency }, worker));
      if (signal.aborted) {
        for (const hit of attempts) {
          hit?.atlas?.dispose?.(); hit?.motion?.dispose?.(); hit?.shadowAtlas?.dispose?.();
        }
        dispose();
        return;
      }
      if (!missed && attempts.every(Boolean)) {
        prebakeHits = attempts;
        prebakedCount = attempts.length;
        took('prebake', atPre);
      } else {
        for (const hit of attempts) {
          hit?.atlas?.dispose?.(); hit?.motion?.dispose?.(); hit?.shadowAtlas?.dispose?.();
        }
      }
    }

    if (hybridResults) {
      const shadowScale = layout.shadowCell / layout.cell;
      const shadowSizeArr = [layout.width * shadowScale, Math.ceil(sunTurns / viewColumns) * layout.blockH * shadowScale];
      const motionSizeArr = [layout.width * motionShare, layout.height * motionShare];
      const colourAtlas = stackBc3Mipmaps(hybridResults.map((r) => r.colourMipmaps), layout.width, layout.height, true);
      const motionAtlas = stackBc3Mipmaps(hybridResults.map((r) => r.motionMipmaps), motionSizeArr[0], motionSizeArr[1], false);
      const shadowAtlas = shadows ? stackBc3Mipmaps(hybridResults.map((r) => r.shadowMipmaps), shadowSizeArr[0], shadowSizeArr[1], false) : null;
      baker = {
        atlas: colourAtlas,
        motion: motionAtlas,
        shadow: shadowAtlas,
        shadowSize: shadowSizeArr,
        dispose() { colourAtlas.dispose(); motionAtlas.dispose(); shadowAtlas?.dispose(); },
      };
      owned.push(() => baker.dispose());
      hybridResults.forEach((r) => kinds.push(r.kind));
    } else if (prebakeHits) {
      // Prebaked bundles hold the full acting layout (walk + strike + fall).
      layout = every
        ? pictureLayout({ cell: EVERY_PREBAKE_CELL, shadowCell: EVERY_SHADOW_CELL, strikes: EVERY_SWINGS, falls: EVERY_FALLS, acting: true })
        : pictureLayout({ acting: true });
      pictureMemory = pictureBytes(layout, { motion: motionShare, shadows, compressed: true });
      const shadowScale = layout.shadowCell / layout.cell;
      const shadowSizeArr = [layout.width * shadowScale, Math.ceil(sunTurns / viewColumns) * layout.blockH * shadowScale];
      const colourAtlas = stackCompressedTextures(prebakeHits.map((h) => h.atlas.texture), true);
      const motionAtlas = stackCompressedTextures(prebakeHits.map((h) => h.motion.texture), false);
      const shadowAtlas = shadows ? stackCompressedTextures(prebakeHits.map((h) => h.shadowAtlas.texture), false) : null;
      baker = {
        atlas: colourAtlas,
        motion: motionAtlas,
        shadow: shadowAtlas,
        shadowSize: shadowSizeArr,
        dispose() { colourAtlas.dispose(); motionAtlas.dispose(); shadowAtlas?.dispose(); },
      };
      owned.push(() => baker.dispose());
      keys.forEach((key, t) => {
        const unit = unitFor(key);
        const hit = prebakeHits[t];
        normalizePrebakedSpans(hit);
        const boneRows = storage(new THREE.StorageBufferAttribute(hit.bones.rows, 4), 'vec4', hit.bones.rows.length / 4).toReadOnly();
        kinds.push({ key, unit, ...hit, boneRows });
      });
    } else {
      // A unit whose clips live in a file of their own binds them by bone name.
      // All load at once; each is baked as soon as it and those before it are in.
      const models = keys.map(async (key, t) => {
        const { clipsUrl } = unitFor(key);
        const [model, clips] = await Promise.all([getBaseModel(t), clipsUrl && loadGlbCached(loader, cache, clipsUrl, signal)]);
        if (clips) model.animations = clips.animations;
        return model;
      });
      models.forEach((promise) => promise.catch(() => {}));
      // Workers for the model levels, and for finishing each unit's pictures.
      const cores = navigator.hardwareConcurrency ?? 4;
      let pool, finish;
      const startWorkers = () => {
        if (pool) return;
        pool = workerPool(new URL('./armyLevelsWorker.mjs', import.meta.url), Math.min(4, Math.max(1, cores - 2)));
        finish = workerPool(new URL('./armyBakeWorker.mjs', import.meta.url), Math.min(6, Math.max(1, cores - 2)));
      };
      owned.push(() => { pool?.close(); finish?.close(); });
      baker = createBaker(renderer, layout, keys.length, {
        shadows: bakeShadows, motion: motionShare, compressed, finish: (...args) => finish(...args), isMuster: !!plan,
      });
      owned.push(() => baker.dispose());
      const cacheMuster = plan && cache?.hasUnitStore && typeof CompressionStream === 'function'
        && typeof DecompressionStream === 'function';
      const bakeMeta = cacheMuster && {
        ...layoutMeta, revision: THREE.REVISION, bakeScale, motionShare,
        cellPx: layout.cell, shadowCellPx: layout.shadowCell, strikes: layout.strikes, falls: layout.falls,
        atlasWidth: layout.width, atlasHeight: layout.height,
        motionWidth: layout.width * motionShare, motionHeight: layout.height * motionShare,
        shadowWidth: baker.shadowSize[0], shadowHeight: baker.shadowSize[1],
      };
      const fingerprints = cacheMuster ? keys.map(key => musterFingerprint(key, unitFor(key), bakeMeta)) : [];
      const records = fingerprints.map((fp, t) => fp && cache.getUnit('muster:' + keys[t], fp));
      const extras = [];
      for (const [t, key] of keys.entries()) {
        let at = performance.now();
        const unit = unitFor(key), model = await models[t];
        at = took('waiting for files', at);
        if (signal.aborted) { dispose(); return; }
        const fingerprint = fingerprints[t];
        const record = fingerprint && await records[t];
        if (fingerprint) records[t] = null;
        if (signal.aborted) { dispose(); return; }
        if (record) {
          loading(`Loading Uruk-hai host · ${t + 1}/${keys.length}`, t + 2, keys.length + 2);
          const hit = await restoreMusterBake(record, {
            key, unit, layoutMeta: bakeMeta, modelParts: prepareModelParts(model, unit), signal, THREE,
            upload: (name, texture) => baker.upload(name, texture, t),
          });
          at = took('restoring pictures', at);
          if (signal.aborted) { dispose(); return; }
          if (hit) {
            const rows = hit.bones.rows;
            const boneRows = storage(new THREE.StorageBufferAttribute(rows, 4), 'vec4', rows.length / 4).toReadOnly();
            kinds.push({ key, unit, ...hit, boneRows });
            cachedCount++;
            continue;
          }
        }
        if (plan) liveBakedCount++;
        startWorkers();
        // The muster gives its soldiers a roar of their own before they are baked.
        if (plan?.prepare) plan.prepare(model, key);
        loading(
          plan
            ? `Baking Uruk-hai host · ${t + 1}/${keys.length}`
            : (keys.length === 1 ? 'Baking the unit' : `Baking units ${t + 1} of ${keys.length}`),
          t + 2,
          keys.length + 2,
        );
        const bones = bakeBones(model, unit, acting ? layout : null);
        at = took('bones', at);
        // Its model levels are worked out by the workers while it bakes.
        const levels = simplify(bones.parts, pool);
        const boneRows = storage(new THREE.StorageBufferAttribute(bones.rows, 4), 'vec4', bones.rows.length / 4).toReadOnly();
        const kind = { key, unit, bones, boneRows };
        const built = levels.then((done) => Object.assign(kind, { levels: done }, hasMeshlets ? splitMeshlets(bones, done) : {}));
        const ready = Promise.all([built, baker.bake(kind, t, undefined, !!fingerprint)]).then(([, pictures]) => {
          const { layers, ...meta } = pictures;
          Object.assign(kind, meta);
          if (layers && !signal.aborted) {
            try {
              const rec = packMusterBake(kind, bakeMeta, fingerprint, layers);
              if (rec) cache.putUnit('muster:' + key, rec);
            } catch { /* A cache write must never prevent drawing the live unit. */ }
          }
        });
        extras.push(ready);
        // Left behind if the load stops early; Promise.all still sees a failure.
        ready.catch(() => {});
        took('baking (submit)', at);
        kinds.push(kind);
      }
      let at = performance.now();
      await Promise.all(extras);
      at = took('baking (finish)', at);
      pool?.close();
      finish?.close();
      await baker.done();
      took('atlas', at);
    }
    if (signal.aborted) { dispose(); return; }
    loading('Preparing shaders', keys.length + 2, keys.length + 2);

    if (!stage) {
      initShaderStage(layout);
      kinds.forEach((kind, t) => stage.fillUnit(t, kind));
    }
    const {
      canAct, doing, kindInfo, heightOf, strikeOf, fallOf, walkPhase, strikePhase, fallShare, framesOf, addUnitMeshes,
      modelMeshes, regularModelMeshes, meshletModelMeshes,
    } = stage;

    const counts = new Array(T).fill(0);
    if (byUnit) {
      for (let id = 0; id < maxCount; id++) {
        const side = sides.length > 1 && id >= perSide ? sides[1] : sides[0];
        counts[side[unitRoll(id, side.length)]]++;
      }
    }
    const starts = counts.map((_, t) => counts.slice(0, t).reduce((a, b) => a + b, 0));
    const pictureStarts = uniformArray(starts, 'uint');
    const PICTURES = T * L, DOTS = PICTURES + (byUnit ? T : 1);
    const MESHLETS = DOTS + 1, TRIANGLES = MESHLETS + 1, PAIRS = TRIANGLES + 1;
    PAIRS_PLACEHOLDER = PAIRS;
    // One meshlet list for each unit, part and level, with room for every
    // meshlet of every soldier that level's list can hold.
    const groups = [];
    let pairTotal = 0, meshletTotal = 0;
    const boundsBase = [];
    kinds.forEach((kind, t) => {
      if (!hasMeshlets) return;
      boundsBase.push(t ? boundsBase[t - 1] + kinds[t - 1].bounds.length / 4 : 0);
      kind.split.forEach((byLevel) => byLevel.forEach((group) => {
        Object.assign(group, { index: groups.length, pairBase: pairTotal, first: meshletTotal });
        pairTotal += group.count * modelCap;
        meshletTotal += group.count;
        groups.push(group);
      }));
    });
    // Count surviving IDs before LOD crossfades submit a second representation.
    const inFrameSlot = hasMeshlets ? PAIRS + groups.length : DOTS + 1;
    const counted = inFrameSlot + (plan ? 1 : 0);
    const counters = instancedArray(counted, 'uint').toAtomic();
    const pictures = instancedArray(maxCount, 'uint');
    const dots = instancedArray(maxCount, 'uint');
    const idOf = (entry) => entry.bitAnd(uint(ID_MASK));
    const shareOf = (entry) => float(entry.shiftRight(uint(ID_BITS))).div(SHARE_MAX);

    // Non-model scene draws (ground, pictures, dots) live in `finalGroup` so
    // streamed model compilation only needs to compile `finalGroup` at the end.
    const finalGroup = new THREE.Group();
    scene.add(finalGroup);

  // ── the dots' shadows ─────────────────────────────────────────────────────
  // Each dot adds the ground his shadow covers (baked with his pictures) to a
  // grid of cells fixed to the ground under the army, so it never swims with
  // the camera, shared between the four cells nearest his shadow's middle so
  // it slides smoothly as he moves. A pass then turns the sums into the share
  // of each cell in shadow, for the ground to read, and clears them.
  let cells = null, resolve = null, cellGrid = null;
  if (shade) {
    // The ground each mode's soldiers can stand on, and a margin for their
    // shadows (at most twice his height away along the ground, in this sun).
    const margin = 4 + 2 * tallest * sunMiddle.length();
    let x0, x1, z0, z1;
    if (battle) {
      const f = battle.field, width = f.columns * SPACING_X / 1000, depth = (GAP / 2 + f.rows * SPACING_Z) / 1000;
      [x0, x1, z0, z1] = [-width / 2, width / 2, -depth, depth];
    } else if (plan) {
      // Cover the entire Isengard ring (up to 1M full-circle host + finale march) so
      // instant 50k <-> 1M switching never outgrows the dot shadow coverage grid.
      const { width, front, back } = plan.layout, out = (FILM - cues.march) * 2.5;
      const span = Math.max(580, width / 2);
      [x0, x1, z0, z1] = [-span, span, Math.min(-580, front), Math.max(620, back + out)];
    } else {
      [x0, x1, z0, z1] = [-grid.widthM / 2, grid.widthM / 2, -grid.lapM / 2, grid.lapM / 2];
    }
    cellGrid = shadowGrid([x0 - margin, z0 - margin], x1 - x0 + 2 * margin, z1 - z0 + 2 * margin);
    const { columns, rows } = cellGrid;
    cells = instancedArray(columns * rows, 'uint').toAtomic();
    const coverage = new THREE.StorageTexture(columns, rows);
    coverage.generateMipmaps = false;
    coverage.magFilter = coverage.minFilter = THREE.LinearFilter;
    shade.grid = coverage;
    shade.from.value.fromArray(cellGrid.from);
    shade.size.value.set(columns, rows).multiplyScalar(shadowCellM);
    resolve = Fn(() => {
      const sum = cells.element(instanceIndex);
      // 65536ths of a cell, as summed.
      textureStore(coverage, uvec2(instanceIndex.mod(uint(columns)), instanceIndex.div(uint(columns))),
        vec4(min(float(atomicLoad(sum)).div(65536), 1)));
      atomicStore(sum, uint(0));
    })().compute(columns * rows);
    owned.push(() => { cells.value.dispose(); coverage.dispose(); resolve.dispose(); });
  }
  const floorMesh = ground(!!plan, shade, plan?.shade, plan?.groundMask);
  if (plan) {
    const fill = plan.view.torchAt(positionWorld.xz, float(0)).mul(plan.view.torchOrder.dense);
    floorMesh.material.emissiveNode = vec3(.092, .029, .005).mul(fill);
  }
  finalGroup.add(floorMesh);
  // The ground a soldier's shadow covers, by unit, standing and fallen, in m²
  // for a soldier of the unit's own height.
  const shadowAreas = shade ? uniformArray(kinds.map((kind) => new THREE.Vector4(...kind.shadowArea, 0, 0))) : null;
  // His shadow's middle, shared between the four cells round it.
  const castOnGrid = (s, t, id, tall, down) => {
    const { from, columns, rows } = cellGrid;
    const middle = vec2(s.x, s.y).add(vec2(sunMiddle.x, sunMiddle.z).mul(tall));
    const at = middle.sub(vec2(...from)).div(shadowCellM).sub(0.5).toVar();
    If(at.x.greaterThanEqual(0).and(at.y.greaterThanEqual(0)).and(at.x.lessThan(columns - 1)).and(at.y.lessThan(rows - 1)), () => {
      const first = uint(floor(at.y)).mul(uint(columns)).add(uint(floor(at.x))).toVar();
      const near = fract(at).toVar();
      const grown = sized(id);
      const areas = shadowAreas.element(t);
      const area = select(down, areas.y, areas.x).mul(grown.mul(grown));
      const share = s.z.mul(area).mul(65536 / (shadowCellM * shadowCellM)).toVar();
      atomicAdd(cells.element(first), uint(share.mul(near.x.oneMinus()).mul(near.y.oneMinus())));
      atomicAdd(cells.element(first.add(uint(1))), uint(share.mul(near.x).mul(near.y.oneMinus())));
      atomicAdd(cells.element(first.add(uint(columns))), uint(share.mul(near.x.oneMinus()).mul(near.y)));
      atomicAdd(cells.element(first.add(uint(columns + 1))), uint(share.mul(near.x).mul(near.y)));
    });
  };

  // Per-unit impostor card framing (cardScale, midY, widthTrim, pikeKind: 0=none, 1=pike, 2=banner)
  // matching createBaker(), shared across sort (frustum culling + far impostor range), pictures, dots & shadows.
  const cardLayout = uniformArray(kinds.map((kind) => {
    const { cardScale, midY } = impostorCardLayout(kind.unit, !!plan);
    const widthTrim = kind.unit.banner ? 0.78 : kind.unit.pike ? 0.50 : 1.0;
    const pikeKind = kind.unit.banner ? 2 : kind.unit.pike ? 1 : 0;
    return new THREE.Vector4(cardScale, midY, widthTrim, pikeKind);
  }));

  const reset = Fn(() => {
    for (let i = 0; i < counted; i++) atomicStore(counters.element(i), uint(0));
  })().compute(1);
  const sort = Fn(() => {
    const id = instanceIndex;
    If(id.lessThan(u.count), () => {
      const s = soldier(id).toVar();
      // The indirect picture buffers were sized by the original roster.
      // Keep those slots even when all soldiers now draw the torch atlas.
      const originalType = nativeUnit(id).toVar();
      const t = unitNode(id, originalType).toVar();
      const tall = heightOf(t).mul(sized(id)).toVar();
      const gy = sampleGroundY(vec2(s.x, s.y));
      const mid = vec3(s.x, gy.add(tall.mul(0.5)), s.y).toVar();
      const clSort = cardLayout.element(t);
      const pikeKind = clSort.w;
      const isPike = pikeKind.greaterThan(0.5);
      // Tall pike & banner units extend up to ~5.1m–5.5m above the ground: use their full
      // card center & half-span for frustum culling so foreground pikes piercing into Shot 6's
      // crane lens are never culled when the soldier's boots dip below the bottom frustum plane!
      const cullMid = select(isPike, vec3(s.x, gy.add(tall.mul(clSort.y)), s.y), mid).toVar();
      const cullRadius = select(isPike, tall.mul(clSort.x.mul(0.55)), tall).toVar();
      const inside = s.z.greaterThan(0).toVar();
      // A fallen soldier lies up to his height from where he stood.
      // Despawned corpses (s.z === 0) exit before frustum and LOD work.
      If(inside, () => {
        Loop(6, ({ i }) => {
          const plane = u.planes.element(i);
          If(dot(plane.xyz, cullMid).add(plane.w).lessThan(cullRadius.negate()), () => { inside.assign(false); });
        });
      });
      if (plan) {
        If(inside.and(u.filmGate.y.greaterThan(0)), () => {
          const centre = u.view.mul(vec4(cullMid, 1)).toVar();
          const extent = u.filmGate.xy.mul(centre.z.negate()).add(cullRadius.mul(1.6));
          If(centre.x.abs().greaterThan(extent.x).or(centre.y.abs().greaterThan(extent.y)), () => { inside.assign(false); });
          If(u.filmGate.w.greaterThan(0), () => {
            // Project the bounding sphere through the aperture with room for animation.
            const dz = s.y.sub(22.99);
            const x = u.filmGate.z.mul(dz).add(s.x.mul(u.filmGate.w));
            const bound = dz.add(u.filmGate.w).mul(0.95).add(cullRadius.mul(u.filmGate.w));
            If(dz.lessThan(0).or(x.abs().greaterThan(bound)), () => { inside.assign(false); });
          });
        });
      }
      const depth = u.view.mul(vec4(mid, 1)).z.negate().toVar();
      const px = tall.mul(u.focal).div(max(depth, 0.01)).toVar();
      const modelled = bool(false).toVar();
      const share = dissolveAt(px).toVar();
      // Spread handoffs over the existing transition band by stable soldier
      // ID. A mesh and a card never compete for alternating screen pixels.
      const useModel = plan ? hash(id.add(uint(5179))).greaterThanEqual(share).toVar() : null;
      If(inside, () => {
        if (plan) atomicAdd(counters.element(inFrameSlot), uint(1));
        activeLevelPx.forEach((least, k) => {
          const floorPx = u.lodScale.mul(least);
          const above = k === 0 ? px.greaterThanEqual(floorPx) : px.greaterThanEqual(floorPx).and(px.lessThan(u.lodScale.mul(activeLevelPx[k - 1])));
          If(plan && k === L - 1 ? above.and(useModel) : above, () => {
            const list = t.mul(uint(L)).add(uint(k)).toVar();
            const slot = atomicAdd(counters.element(list), uint(1)).toVar();
            If(slot.lessThan(modelCap), () => {
              models.element(list.mul(uint(modelCap)).add(slot)).assign(id);
              modelled.assign(true);
            });
          });
        });
        if (plan) {
          // Preserve full-height silhouettes well beyond the infantry range.
          // A full model list also falls back to a complete card.
          const pxDotShare = toDotAt(px);
          const distDotShare = select(
            pikeKind.greaterThan(1.5),
            smoothstep(float(musterBannerImpostorDistM), float(musterBannerImpostorDistM + 140), depth),
            smoothstep(float(musterPikeImpostorDistM), float(musterPikeImpostorDistM + 100), depth),
          );
          const dotShare = select(isPike, min(pxDotShare, distDotShare), pxDotShare).toVar();
          // Stagger complete figures by ID, including their shadow. A screen
          // noise mask punched matching holes through several ranks at once.
          const useDot = hash(id.add(uint(55))).lessThan(dotShare);
          If(modelled.not().and(useDot.not()), () => {
            const slot = atomicAdd(counters.element(byUnit ? uint(PICTURES).add(originalType) : uint(PICTURES)), uint(1)).toVar();
            pictures.element(byUnit ? pictureStarts.element(originalType).add(slot) : slot).assign(id.bitOr(uint(SHARE_MAX).shiftLeft(uint(ID_BITS))));
          });
          If(modelled.not().and(useDot), () => {
            dots.element(atomicAdd(counters.element(DOTS), uint(1)).toVar()).assign(id);
            if (shade) If(u.shadows.greaterThan(0.5), () => castOnGrid(s, t, id, tall, doing(id, s.xy).x.greaterThan(1.5)));
          });
        } else {
          // Each soldier becomes a dot at his own height between dotPx and
          // twice that (armyLayout drawingFor), so no line front crosses the army.
          const dotBelow = hash(id.add(uint(55))).add(1).mul(dotPx).toVar();
          // A picture's entry carries how far he has dissolved into it: all the
          // way for one the model lists had no room for.
          If(modelled.not().or(share.greaterThan(0)).and(px.greaterThanEqual(dotBelow)), () => {
            const slot = atomicAdd(counters.element(byUnit ? uint(PICTURES).add(t) : uint(PICTURES)), uint(1)).toVar();
            const entry = id.bitOr(uint(select(modelled, share, float(1)).mul(SHARE_MAX).round()).shiftLeft(uint(ID_BITS)));
            pictures.element(byUnit ? pictureStarts.element(t).add(slot) : slot).assign(entry);
          });
          If(px.lessThan(dotBelow), () => {
            dots.element(atomicAdd(counters.element(DOTS), uint(1)).toVar()).assign(id);
            if (shade) If(u.shadows.greaterThan(0.5), () => castOnGrid(s, t, id, tall, doing(id, s.xy).x.greaterThan(1.5)));
          });
        }
      });
    });
  })().compute(activeCount);

  // The pictures (or their shadows) drawn with `material`: a draw per unit,
  // each from its own stretch of the list, or one for them all.
  const addPictures = (material, into) => {
    if (!byUnit) { addDraw(new THREE.Mesh(new THREE.PlaneGeometry(1, 1), material), PICTURES, maxCount, undefined, into); return; }
    kinds.forEach((_, t) => addDraw(new THREE.Mesh(new THREE.PlaneGeometry(1, 1), material), PICTURES + t, counts[t], undefined, into, starts[t]));
  };

  // ── the meshlets ─────────────────────────────────────────────────────────
  // With meshlets on, a second pass takes each soldier the sort gave a model
  // and lists each meshlet of his model at that level whose sphere, at his
  // frame (or round both frames he is between), is in view. With shadows, a
  // meshlet whose shadow falls in view is kept too: its sphere is swept down
  // its shadow to the ground. There is no cone culling: the units' materials
  // are double-sided, so a meshlet that faces away still shows its back.
  // The pass has its own eight storage buffers; the sort already uses all of
  // its own.
  const pairs = hasMeshlets ? instancedArray(pairTotal, 'uint') : null;
  let expand = null;
  if (hasMeshlets) {
    const all = new Float32Array(kinds.reduce((sum, kind) => sum + kind.bounds.length, 0));
    kinds.forEach((kind, t) => all.set(kind.bounds, boundsBase[t] * 4));
    const bounds = storage(new THREE.StorageBufferAttribute(all, 4), 'vec4', all.length / 4).toReadOnly();
    const listed = read(models, T * L * modelCap);
    const toSun = vec3(sun.x, sun.y, sun.z);
    expand = Fn(() => {
      const i = instanceIndex;
      const list = i.div(uint(modelCap)).toVar();
      If(i.mod(uint(modelCap)).lessThan(atomicLoad(counters.element(list))), () => {
        const id = listed.element(i).toVar();
        const s = soldier(id).toVar();
        const gy = sampleGroundY(vec2(s.x, s.y));
        const foot = vec3(s.x, gy, s.y).toVar();
        const grown = sized(id).toVar();
        kinds.forEach((kind, t) => levelPx.forEach((_, k) => If(list.equal(uint(t * L + k)), () => {
          const frames = kind.frames;
          const at = framesOf(t, s, id, blended && k < blendedLevels);
          const frame = at.frame.toVar();
          const next = at.next?.toVar();
          const drawn = uint(0).toVar(), triangles = uint(0).toVar();
          for (const byLevel of kind.split) {
            const group = byLevel[k];
            Loop(group.count, ({ i: m }) => {
              const meshlet = uint(m).toVar();
              const row = uint(boundsBase[t] + group.unitFirst * frames).add(meshlet.mul(uint(frames))).toVar();
              const sphere = bounds.element(row.add(frame)).toVar();
              if (next) {
                // Every pose between two frames lies within a sphere round both.
                const later = bounds.element(row.add(next)).toVar();
                const half = later.xyz.sub(sphere.xyz).mul(0.5).toVar();
                sphere.assign(vec4(sphere.xyz.add(half), max(sphere.w, later.w).add(half.length())));
              }
              if (vary || plan) sphere.assign(sphere.mul(grown));
              const centre = turnedTo(sphere.xyz, id, s.xy).add(foot).toVar();
              const ground = centre.sub(toSun.mul(centre.y.sub(gy).div(sun.y))).toVar();
              const seen = bool(true).toVar();
              for (let q = 0; q < 6; q++) {
                const plane = u.planes.element(q);
                const away = dot(plane.xyz, centre).add(plane.w).lessThan(sphere.w.negate());
                If(away.and(u.shadows.lessThanEqual(0.5).or(dot(plane.xyz, ground).add(plane.w).lessThan(sphere.w.negate()))), () => { seen.assign(false); });
              }
              If(seen, () => {
                const slot = atomicAdd(counters.element(uint(PAIRS + group.index)), uint(1)).toVar();
                pairs.element(uint(group.pairBase).add(slot)).assign(id.bitOr(meshlet.shiftLeft(uint(20))));
                drawn.addAssign(uint(1));
                triangles.addAssign(select(meshlet.equal(uint(group.count - 1)), uint(group.triangles[group.count - 1]), uint(meshletSize)));
              });
            });
          }
          atomicAdd(counters.element(uint(MESHLETS)), drawn);
          atomicAdd(counters.element(uint(TRIANGLES)), triangles);
        })));
      });
    })().compute(T * L * modelCap);
  }

  // ── the animated models ──────────────────────────────────────────────────
  // For `meetInMiddle`, each unit's 3D meshes were already built and submitted
  // to `compileQueue` incrementally as units finished loading/baking.
  const pairIds = hasMeshlets ? read(pairs, pairTotal) : null;
  if (!streamedModelCompile) {
    kinds.forEach((kind, t) => addUnitMeshes(kind, t, scene, pairIds));
  }

  // ── the baked pictures ─────────────────────────────────────────────────────
  // Every unit's pictures are one layer of each atlas, and one draw takes
  // them all: each picture looks up his unit from his number.
  const { width: atlasW, height: atlasH, blockW, blockH } = layout;
  const layer = (node, t) => (T > 1 ? node.depth(t) : node);
  const onCard = (mid) => {
    const look = normalize(mid.sub(cameraPosition)).toVar();
    const right = normalize(cross(look, vec3(0, 1, 0))).toVar();
    const up = cross(right, look);
    return { look, right, up };
  };
  // Where the line from the camera falls among the baked views, as fractional
  // indices: azimuth (wrapping) and height (0 to elevations.length - 1).
  const turnsAt = (look) => atan(look.x, look.z).div(2 * Math.PI / azimuths).add(azimuths);
  const heightAt = (look) => {
    const lift = asin(clamp(look.y.negate(), 0, 1));
    let height = float(0);
    for (let i = 1; i < elevations.length; i++) {
      height = height.add(clamp(lift.sub(elevations[i - 1]).div(elevations[i] - elevations[i - 1]), 0, 1));
    }
    return height;
  };
  const pictureIds = read(pictures, maxCount);
  // Which fall pose a fallen soldier shows (armyLayout layoutCells), and
  // where his body lies: each fall pose is baked centred on it.
  const fallPose = (t, s, d, id) => min(floor(fallShare(t, s, d, id).mul(fallPoses)), fallPoses - 1);
  const fallsFlat = layout.falls ? kinds.flatMap((kind) => Array.from({ length: layout.falls * fallPoses }, (_, k) => {
    const [x, z] = kind.falls[k] ?? [0, 0];
    return [x, z, 0, 0];
  })) : [];
  const fallsAt = layout.falls ? (
    fallsFlat.length * 16 <= 16384
      ? uniformArray(fallsFlat.map(([x, z]) => new THREE.Vector4(x, z, 0, 0)))
      : storage(new THREE.StorageBufferAttribute(new Float32Array(fallsFlat.flat()), 4), 'vec4', fallsFlat.length).toReadOnly()
  ) : null;
  const lying = (t, s, d, id) => {
    if (plan || !canAct || !fallsAt) return vec3(0);
    const at = fallsAt.element(uint(t).mul(uint(layout.falls)).add(fallOf(t, id)).mul(uint(fallPoses)).add(uint(fallPose(t, s, d, id))));
    return turnedTo(vec3(at.x, 0, at.y), id, s.xy).mul(select(d.x.greaterThan(1.5), float(1), float(0)));
  };
  // The cells either side of his pose, and how far he is from one to the
  // next (armyLayout layoutCells): the walk and the swing loop, the fall holds in battle or loops in showcase.
  const poseOf = (t, s, d, id) => {
    const walked = walkPhase(t, s, id).mul(poses);
    const walking = vec3(floor(walked).mod(poses), floor(walked).add(1).mod(poses), fract(walked));
    if (!canAct) return walking;
    const swung = strikePhase(t, s, d, id).mul(strikePoses);
    const swing = float(strikeOf(t, id)).mul(strikePoses).add(poses);
    const fallBase = float(fallOf(t, id)).mul(fallPoses).add(poses + layout.strikes * strikePoses);
    const idled = fallShare(t, s, d, id).mul(fallPoses);
    const fallVec = plan
      ? vec3(floor(idled).mod(fallPoses).add(fallBase), floor(idled).add(1).mod(fallPoses).add(fallBase), fract(idled))
      : vec3(fallBase.add(fallPose(t, s, d, id)), fallBase.add(fallPose(t, s, d, id)), 0);
    return select(d.x.greaterThan(1.5), fallVec,
      select(d.x.greaterThan(0.5),
        vec3(floor(swung).mod(strikePoses).add(swing), floor(swung).add(1).mod(strikePoses).add(swing), fract(swung)),
        walking));
  };
  const ownerHsvArray = teamDye
    ? uniformArray(kinds.map((kind) => new THREE.Vector4(...ownerDyeHsv(kind.unit.colour ?? 0xa3241c), 0)))
    : null;
  // Fire lights the exposed metal independently of the moon and cloud cover.
  const torchReflection = (albedo, fill, glint) =>
    albedo.add(glint).mul(fill).mul(vec3(1.0, 0.34, 0.07));
  const motionMip = Math.log2(1 / motionShare);
  {
    const atlas = baker.atlas, motion = baker.motion;
    const pictureEntry = pictureIds.element(instanceIndex);
    const pictureId = idOf(pictureEntry);
    const t = unitNode(pictureId).toVar();
    const s = soldier(pictureId).toVar();
    const d = doing(pictureId, s.xy);
    const grown = sized(pictureId);
    const cl = cardLayout.element(t);
    const cardScale = cl.x, midY = cl.y, widthTrim = cl.z;
    const tall = grown.mul(heightOf(t)), card = tall.mul(cardScale);
    const gy = sampleGroundY(vec2(s.x, s.y));
    const mid = vec3(s.x, gy.add(tall.mul(midY)), s.y).add(lying(t, s, d, pictureId).mul(grown)).toVar();
    const { look, right, up } = onCard(mid);
    const turns = turnsAt(turnedFrom(look, pictureId, s.xy)), height = heightAt(look);
    // A picture shows one baked view, the nearest to the camera's.
    // In muster mode, round directly to the closest baked view cell so the 2D
    // impostor always stays within half a cell of the 3D model's exact facing angle
    // instead of stochastically jumping sideways during zoom/pan transitions.
    const nearest = (v, n, salt, wrap) => {
      const k = plan
        ? floor(v.add(0.5))
        : floor(v).add(hash(pictureId.add(uint(salt))).lessThan(fract(v)).select(1, 0));
      return wrap ? k.mod(n) : k.clamp(0, n - 1);
    };
    // Flat, not interpolated: interpolation may hand back 7.9999995 for 8, and
    // the cell maths would then floor that pixel into the neighbouring cell.
    const view = varying(nearest(height, elevations.length, 101, false).mul(azimuths).add(nearest(turns, azimuths, 211, true))).setInterpolation('flat', 'either');
    const pose = varying(poseOf(t, s, d, pictureId)).setInterpolation('flat', 'either');
    const unit = varying(t, 'armyUnit').setInterpolation('flat', 'either');
    const picMeta = varying(vec2(kindInfo.element(t).w, cl.w), 'armyPicMeta').setInterpolation('flat', 'either');
    const motionScale = picMeta.x;
    const pikeKindV = picMeta.y;
    const fill = plan ? plan.view.torchAt(s.xy, u.view.mul(vec4(mid, 1)).z.negate().max(0.01).div(u.focal)) : s.z;
    const picFade = varying(vec2(fill, shareOf(pictureEntry)), 'armyPicFade');
    // WebGPU textures start at the top row.
    // For tall pike cards, trim billboard width to 0.50x (0.78x for banner standards so waving cloth never clips).
    const local = varying(vec2(positionGeometry.x.mul(widthTrim).add(0.5), positionGeometry.y.oneMinus().sub(0.5)));
    const { cell: side } = layout;
    const cell = (p, at) => vec2(
      view.mod(viewColumns).mul(blockW).add(p.mod(poseColumns).mul(side)),
      floor(view.div(viewColumns)).mul(blockH).add(floor(p.div(poseColumns)).mul(side)))
      .add(at.mul(side)).div(vec2(atlasW, atlasH));
    const first = cell(pose.x, local);
    const material = new THREE.MeshBasicNodeMaterial();
    material.positionNode = mid.add(right.mul(positionGeometry.x.mul(card.mul(widthTrim)))).add(up.mul(positionGeometry.y.mul(card)));
    // Every sample takes its mip level from the unwarped picture's footprint:
    // a warped one would jump at the edge of a moving limb. (Naming the level
    // is also much cheaper than passing gradients.) The motion is baked
    // smaller, so some levels down.
    const texels = first.mul(vec2(atlasW, atlasH));
    const mip = max(log2(max(dFdx(texels).length(), dFdy(texels).length())), 0);
    // Preserve narrow detail above the shoulders without widening the body.
    const upperPike = plan
      ? smoothstep(0.48, 0.62, local.y).oneMinus().mul(pikeKindV.greaterThan(0.5).select(1, 0))
      : float(0);
    const atlasMip = plan ? mix(mip, min(mip.mul(0.70), float(2.0)), upperPike) : mip;
    const tap = (map, at) => layer(texture(map, at), unit).level(map === motion.texture ? max(mip.sub(motionMip), 0) : atlasMip);
    // Two poses cross-faded would show the leg in both places at half
    // strength: a ghost. Instead each pixel looks up how far that bit of the
    // soldier moves between the two poses (baked with the atlas), and both
    // poses are shifted to where he is in between before they are mixed, so
    // the two figures lie on top of each other and he walks smoothly.
    const movedAt = (p, channels, by, atLocal) => {
      const m = tap(motion.texture, cell(p, atLocal))[channels].sub(0.5).div(motionScale);
      return cell(p, clamp(atLocal.sub(vec2(m.x, m.y.negate()).mul(by)), 0, 1));
    };
    const moved = (p, channels, by) => movedAt(p, channels, by, local);
    const blend = pose.z;
    const sample = mix(tap(atlas.texture, moved(pose.x, 'xy', blend)), tap(atlas.texture, moved(pose.y, 'zw', blend.oneMinus())), blend);
    // Small mip levels spread a soldier's alpha thin, and four samples of
    // coverage round thin alpha away: distant soldiers would thin out. Raise
    // the alpha with the mip level, then sharpen it to a pixel-wide edge
    // (Ben Golus, "Anti-aliased Alpha Test"). A pixel-wide edge on a soldier
    // a few pixels tall flips whole samples as he moves less than a pixel, and
    // he blinks, so small pictures (from mip 2, fully by mip 4) keep the
    // raised alpha unsharpened, which coverage turns into a steady fraction.
    // Sharpened after the two poses are mixed, so a limb the warp didn't
    // quite line up is one figure's edge, not two faint ones.
    const alphaGain = plan
      ? mix(mip.mul(0.20).add(1.0), mip.mul(0.28).add(1.0).min(1.85), upperPike)
      : mip.mul(0.25).add(1.0);
    const raised = sample.a.mul(alphaGain);
    const sharp = clamp(raised.sub(0.5).div(max(fwidth(raised), 0.0001)).add(0.5), 0, 1);
    const edge = mix(sharp, clamp(raised, 0, 1), clamp(mip.sub(2).mul(0.5), 0, 1));
    // The atlas is cleared to transparent black, so its smaller mip levels
    // average the soldier with black. Divide by coverage to get his colour back.
    // Keep the colour of the material at this pixel. A synthetic highlight
    // centred on the cell misses moving helmets and paints the surroundings.
    const picBase = sample.rgb.div(max(sample.a, 0.004)).mul(plan ? musterPictureGain : bakeScale);
    const picCol = plan
      ? picBase
      : teamDye
        ? recolourTeamPicture(picBase, ownerHsvArray.element(unit).xyz, varying(seatOf(pictureId)).setInterpolation('flat', 'either'), u.hue, teamPalettes.hsv, bakedTint)
        : recoloured(picBase, varying(turnOf(pictureId)).setInterpolation('flat', 'either'), true);
    let pictured = graded(picCol, true).mul(u.light);
    if (plan) {
      const reflection = clamp(dot(picCol, vec3(0.299, 0.587, 0.114)).mul(0.45), 0.008, 0.07);
      pictured = pictured.add(torchReflection(picCol, picFade.x.mul(upperPike.oneMinus()), reflection));
    }
    material.colorNode = vec4(pictured, edge);
    // The cinema pass is single-sampled. Each card now owns all its pixels.
    material.maskNode = plan
      ? edge.greaterThan(mix(float(0.45), float(0.32), upperPike))
      : faded(picFade.x).and(dissolvedTo(picFade.y));
    material.alphaToCoverage = true;
    addPictures(material, finalGroup);
  }

  // ── the dots ─────────────────────────────────────────────────────────────
  // A soldier under a few pixels is his picture box-filtered to its average:
  // that view's mean colour, covering the share of the card it fills. The
  // card is at least a pixel each way and carries the rest as transparency.
  {
    const dotIds = read(dots, maxCount);
    const dotId = dotIds.element(instanceIndex);
    const s = soldier(dotId).toVar();
    const t = unitNode(dotId).toVar();
    const tall = heightOf(t).mul(sized(dotId)).toVar();
    // In muster mode, distant dots use a compact 1.15x card at 0.55 height so
    // 1M far-away soldiers match crossing-lab's tiny pixel overdraw.
    const dotScale = plan ? 1.15 : 1.2;
    const dotMidY = plan ? 0.55 : 0.5;
    const card = tall.mul(dotScale);
    const gy = sampleGroundY(vec2(s.x, s.y));
    const mid = vec3(s.x, gy.add(tall.mul(dotMidY)), s.y).toVar();
    const { look, right, up } = onCard(mid);
    // Every unit's tones, standing then fallen, view by view. Blended between
    // the two nearest directions, so the colour doesn't step where the baked
    // view changes.
    const views = azimuths * elevations.length;
    const tones = new Float32Array(T * views * 2 * 4);
    kinds.forEach((kind, t) => tones.set(kind.tones, t * views * 2 * 4));
    // A few units' tones fit a uniform buffer, which reads faster; every
    // unit's need storage.
    const toneArray = tones.length * 4 <= 16384 ? uniformArray(Array.from({ length: tones.length / 4 }, (_, i) => new THREE.Vector4().fromArray(tones, i * 4)))
      : storage(new THREE.StorageBufferAttribute(tones, 4), 'vec4', tones.length / 4).toReadOnly();
    const fallen = doing(dotId, s.xy).x.greaterThan(1.5).select(uint(1), uint(0));
    const first = t.mul(uint(2)).add(fallen).mul(uint(views)).toVar();
    const turns = turnsAt(turnedFrom(look, dotId, s.xy)), height = heightAt(look);
    const at = (row, turn) => toneArray.element(first.add(uint(row.min(elevations.length - 1).mul(azimuths).add(turn.mod(azimuths)))));
    const low = floor(height), left = floor(turns);
    const tone = mix(
      mix(at(low, left), at(low, left.add(1)), fract(turns)),
      mix(at(low.add(1), left), at(low.add(1), left.add(1)), fract(turns)),
      fract(height));
    const texel = u.view.mul(vec4(mid, 1)).z.negate().max(0.01).div(u.focal);
    const side = max(card, texel);
    const material = new THREE.MeshBasicNodeMaterial({ transparent: true, depthWrite: false });
    let cover;
    if (plan) {
      // Preserve projected opaque area when a card shrinks into a dot. A
      // square the full height of a soldier made distant ranks look blocky.
      const extent = tall.mul(cardLayout.element(t).x);
      const area = tone.w.mul(extent).mul(extent).mul(0.92);
      const h = max(texel, mix(card, card.mul(0.55), look.y.mul(look.y)));
      const w = max(max(texel, card.mul(0.38)), area.div(h));
      material.positionNode = mid.add(right.mul(positionGeometry.x.mul(w))).add(up.mul(positionGeometry.y.mul(h)));
      cover = varying(min(float(1), area.div(w.mul(h))).mul(s.z));
    } else {
      material.positionNode = mid.add(right.mul(positionGeometry.x.mul(side))).add(up.mul(positionGeometry.y.mul(side)));
      cover = varying(tone.w.mul(card.mul(card)).div(side.mul(side)).mul(s.z));
    }
    // The dot is the area-weighted average of the same linear atlas samples.
    const dotBase = plan
      // Aerial formations keep the tonal variation of individual helmets
      // even after mip filtering has reduced each figure to a single texel.
      ? tone.xyz.mul(musterPictureGain).mul(mix(float(1), hash(dotId.add(uint(73))).mul(1.28).add(.5), plan.freeMode))
      : tone.xyz.mul(bakeScale).mul(hash(dotId.add(uint(31))).mul(0.24).add(0.88));
    const dotCol = plan
      ? dotBase
      : teamDye
        ? select(
          u.hue.greaterThan(0.5),
          mix(dotBase, teamPalettes.rgb.element(seatOf(dotId)).xyz.mul(dot(dotBase, vec3(0.299, 0.587, 0.114)).mul(1.8)), float(0.32)),
          dotBase,
        )
        : recoloured(dotBase, turnOf(dotId), true);
    let lit = graded(varying(dotCol), true).mul(u.light);
    if (plan) {
      // A dot carries the average reflection over the same soldier's silhouette.
      lit = lit.add(varying(torchReflection(dotCol, plan.view.torchAt(s.xy, texel), 0.016)));
    }
    material.colorNode = vec4(lit, cover);
    addDraw(new THREE.Mesh(new THREE.PlaneGeometry(1, 1), material), DOTS, maxCount, undefined, finalGroup);
  }

  // ── the pictures' ground shadows ────────────────────────────────────────────
  // A shadow map fine enough for a soldier hundreds of metres away would have
  // to be enormous, and a coarse one lets his shadow hop from texel to texel
  // as he marches: the distant army flickers. So a picture's soldier casts his
  // pose as the sun saw it, baked with his pictures from sunTurns directions
  // round him (he may face any way in a battle), laid on the ground along the
  // sun's rays (armyLayout sunFrame): one quad, trimmed to the part of the
  // card any pose's shadow touches. It has no texels to hop between. The
  // quads go into the mask, the deepest shadow on a pixel winning, so where
  // two soldiers' shadows cross the ground is not darkened twice.
  if (shade) {
    const shadowAtlas = baker.shadow;
    const boxes = uniformArray(kinds.map((kind) => new THREE.Vector4(...kind.shadowBox.min, ...kind.shadowBox.max)));
    const entry = pictureIds.element(instanceIndex);
    const id = idOf(entry);
    const t = unitNode(id).toVar();
    const s = soldier(id).toVar();
    const d = doing(id, s.xy);
    const grown = sized(id);
    const cl = cardLayout.element(t);
    const cardScale = cl.x, midY = cl.y;
    const tall = grown.mul(heightOf(t)), card = tall.mul(cardScale);
    const pose = varying(poseOf(t, s, d, id)).setInterpolation('flat', 'either');
    const unit = varying(t, 'armyShadowUnit').setInterpolation('flat', 'either');
    // The baked sun nearest the sun as he faces; each soldier moves on to the
    // next at his own point between the two, as his pictures do.
    const turns = turnsAt(turnedFrom(vec3(-sun.x, -sun.y, -sun.z), id, s.xy));
    const view = varying(floor(turns).add(hash(id.add(uint(307))).lessThan(fract(turns)).select(1, 0)).mod(sunTurns))
      .setInterpolation('flat', 'either');
    // Where on the card a corner is, from its top left.
    const box = boxes.element(t);
    const corner = mix(box.xy, box.zw, vec2(positionGeometry.x.add(0.5), positionGeometry.y.oneMinus().sub(0.5)));
    const local = varying(corner);
    const scale = layout.shadowCell / layout.cell, [shadowW, shadowH] = baker.shadowSize;
    const cell = (p) => vec2(
      view.mod(viewColumns).mul(blockW).add(p.mod(poseColumns).mul(layout.cell)),
      floor(view.div(viewColumns)).mul(blockH).add(floor(p.div(poseColumns)).mul(layout.cell)))
      .mul(scale).add(local.mul(layout.shadowCell)).div(vec2(shadowW, shadowH));
    // Shadows are soft enough to cross-fade from one pose to the next.
    const covered = mix(layer(texture(shadowAtlas.texture, cell(pose.x)), unit).a, layer(texture(shadowAtlas.texture, cell(pose.y)), unit).a, pose.z);
    // His middle (his body's, fallen) carried down the sun's rays onto the local terrain slope.
    const gy = sampleGroundY(vec2(s.x, s.y));
    const middle = vec3(s.x, gy, s.y).add(lying(t, s, d, id).mul(grown)).add(vec3(sunMiddle).mul(tall.mul(midY.mul(2))));
    // Transparent, or three.js ignores the blending and each quad overwrites the last.
    const material = new THREE.MeshBasicNodeMaterial({ transparent: true, depthTest: false, depthWrite: false, toneMapped: false, fog: false });
    material.positionNode = middle
      .add(vec3(sunRight).mul(corner.x.sub(0.5).mul(card)))
      .add(vec3(sunUpOnGround).mul(corner.y.oneMinus().sub(0.5).mul(card)));
    // As much of him as has dissolved into his picture casts this shadow.
    material.colorNode = vec4(covered.mul(varying(shareOf(entry).mul(s.z))), 0, 0, 1);
    Object.assign(material, { blending: THREE.CustomBlending, blendEquation: THREE.MaxEquation, blendSrc: THREE.OneFactor, blendDst: THREE.OneFactor });
    addPictures(material, maskScene);
  }

  const args = new THREE.IndirectStorageBufferAttribute(new Uint32Array(draws.length * 5), 1);
  draws.forEach((draw, i) => {
    args.array[i * 5] = draw.indexCount;
    args.array[i * 5 + 2] = draw.firstIndex;
    args.array[i * 5 + 4] = draw.firstInstance;
    draw.geometry.setIndirect(args, i * 20);
  });
  const argNodes = storage(args, 'uint', args.count);
  const finish = Fn(() => {
    draws.forEach((draw, i) => {
      argNodes.element(i * 5 + 1).assign(min(atomicLoad(counters.element(draw.counter)), uint(draw.cap)));
    });
  })().compute(1);
  const passesBase = [reset, sort, resolve, finish].filter(Boolean);
  const passesBaseNoShadow = [reset, sort, finish].filter(Boolean);
  const passesMeshlets = [reset, sort, expand, resolve, finish].filter(Boolean);
  const passesMeshletsNoShadow = [reset, sort, expand, finish].filter(Boolean);

  // ── camera, size, loop ──────────────────────────────────────────────────
  // The muster's tower, figure, pit and storm, and its camera script.
  if (plan) {
    dressed = await dressPromise;
    if (signal.aborted) { dispose(); return; }
    // Every bearer already projects its pool and contact shadows onto
    // this surface. Nearest-light selection should only relight the models.
    floorMesh.material.lightsNode = dressed.groundLights;
    floorMesh.renderOrder = 1;
    script = musterShots(dressed);
    if (dressed.armyLight) u.light.value.fromArray(dressed.armyLight);
    else u.light.value.set(0.27, 0.285, 0.32);
    u.grey.value = dressed.grey ?? 0.45;
    orbit.enabled = false;
  }
  if (!streamedModelCompile) {
    view(settings.view);
    if (settings.camera) {
      camera.position.fromArray(settings.camera);
      orbit.target.fromArray(settings.camera, 3);
      orbit.update();
    }
    resize();
  }
  window.addEventListener('resize', resize, { signal });

  let paused = false, previous, walked = 0, marched = 0, last = 0, frames = 0;
  const spent = [];
  let tally = new Array(counted).fill(0), reading = false, lastCountRead = -Infinity;
  // Each unit's triangles at each level, all its parts together.
  const levelTriangles = kinds.map((kind) => levelPx.map((_, k) => kind.levels.reduce((sum, level) => sum + level.ranges[k].count / 3, 0)));
  const rowsPerSecond = walkSpeed / grid.rowSpacing;
  // The clock wraps after an hour, which no clip's length divides: one step
  // in every soldier's stride an hour, for a clock that never loses precision.
  const loop = 3600;
  let fight;
  async function readCounts() {
    reading = true;
    try {
      const countAtRequest = u.count.value, sampleTime = plan?.time.value;
      const snapshot = await renderer.getArrayBufferAsync(counters.value);
      if (!plan || (armyActive && dressed.showArmy && u.count.value === countAtRequest)) {
        tally = Array.from(new Uint32Array(snapshot));
        if (plan) {
          debug.inFrame = tally[inFrameSlot];
          debug.sampleTime = sampleTime;
        }
      }
      if (battle) {
        const ticks = battle.ticks, [sum, north, south] = await battle.tally();
        fight = { tick: ticks, alive: [north, south], sum };
      }
    } catch { /* the next reading */ }
    reading = false;
  }

  // For the muster, Free Camera uses a buttery Unreal/Blender-style 3D fly-cam
  // (drag anywhere to look in place, WASD to fly along view direction, Q/E down/up,
  // Shift for 3.5x speed, scroll wheel dollies cleanly) instead of OrbitControls
  // swinging the camera through Orthanc's walls.
  let flyYaw = 0, flyPitch = 0, flySpeed = 65, flySpeedScale = 1.0, flyNav = 'fly', flyDragging = false, flyLastX = 0, flyLastY = 0;
  // Only a named scene can acquire the camera. Navigation cancels the
  // guide until that scene is explicitly selected another time.
  let followScene = false;
  const flyHeld = new Set();
  const flySyncFromCamera = () => {
    const eul = new THREE.Euler().setFromQuaternion(camera.quaternion, 'YXZ');
    flyYaw = eul.y;
    flyPitch = Math.max(-Math.PI * 0.48, Math.min(Math.PI * 0.48, eul.x));
  };
  if (plan) flySyncFromCamera();

  // Live Free-Fly clock & organic alternating war-chant wave state machine (period ~13.5s: ~5.4s active chant / ~8.1s brooding idle).
  // Runs continuously on real elapsed `dt` whenever navMode !== 'film' (`!filming`) so soldiers NEVER freeze like statues!
  let realPrev, liveTime = 0;
  let chantWaveId = 0, chantActive = false, chantWaveStart = -100, chantWaveDur = 5.4, chantNextStart = 1.4;
  const waveHash = (n, salt = 0) => {
    const x = Math.sin((n + 1) * 127.1 + salt * 311.7) * 43758.5453;
    return x - Math.floor(x);
  };
  // The page owns the audio context. Tell it what the weather sounds like, and of each strike as it lands.
  let weatherHeard = false, weatherNext = 0;
  const notifyWeather = (time) => {
    const source = dressed?.weatherSound;
    if (!source && !weatherHeard) return;
    const strikes = source ? source.strikes() : [];
    if (source && weatherHeard && !strikes.length && time < weatherNext) return;
    weatherNext = time + 100;
    weatherHeard = !!source;
    try {
      window.__onMusterWeather?.(source ? source.report() : null, strikes);
    } catch { /* ignore listener errors */ }
  };
  const armyCamDist = () => {
    if (!plan) return 0;
    const { front, back, width } = plan.layout;
    const halfW = width * 0.45;
    const cx = Math.max(-halfW, Math.min(halfW, camera.position.x));
    const cz = Math.max(front, Math.min(back, camera.position.z));
    return Math.hypot(camera.position.x - cx, camera.position.y, camera.position.z - cz);
  };
  const notifyChantWave = (active) => {
    try {
      window.__onMusterChantWave?.({ waveId: chantWaveId, active, camDist: armyCamDist() });
    } catch { /* ignore listener errors */ }
  };
  owned.push(() => {
    if (chantActive) {
      chantActive = false;
      notifyChantWave(false);
    }
  });
  const adaptiveFlySpeed = () => {
    const dx = camera.position.x, dy = camera.position.y - dressed.balcony[1], dz = camera.position.z - dressed.balcony[2];
    const dBalc = Math.hypot(dx, dy, dz);
    if (dBalc < 14) return Math.max(4, (5 + dBalc * 0.8) * flySpeedScale);
    const dist = Math.hypot(camera.position.x, camera.position.z);
    const worldInfo = dressed?.getWorldState?.();
    const agl = Number.isFinite(worldInfo?.altitudeM)
      ? Math.max(0, worldInfo.altitudeM)
      : Math.max(0, camera.position.y);
    // The continental cruise speed can cross a village in one second.
    // Keep a walking-scale approach until the camera clears the rooftops.
    const floor = dressed.middleEarth?.settlementFloor(camera.position.x, camera.position.z);
    if (Number.isFinite(floor) && agl < 200) {
      const above = Math.max(0, camera.position.y - floor);
      return Math.min(120, 5 + above * .58) * flySpeedScale;
    }
    // Smooth scale from intimate Isengard detail (5..360 m/s) up to soaring continental jet cruise (400..3500 m/s)
    const outsideT = Math.min(1, Math.max(0, (dist - 1800) / 4400));
    const outsideSmooth = outsideT * outsideT * (3 - 2 * outsideT);
    const lowAtten = Math.min(1, Math.max(plan?.onRoad.value ? 0 : 0.25, agl / 220));
    const localBase = flySpeed + Math.max(0, agl - 40) * 0.85;
    const altContinental = Math.max(0, agl - 120) * 0.55 + Math.pow(Math.max(0, agl - 600), 1.08) * 0.32;
    const distCruise = outsideSmooth * lowAtten * (280 + Math.min(900, agl * 0.45));
    const speed = Math.max(localBase, flySpeed * (1 + outsideSmooth * 0.5) + distCruise) + altContinental;
    const maxSpeed = 360 + (3500 - 360) * Math.max(outsideSmooth, Math.min(1, Math.max(0, agl - 250) / 2500));
    return Math.min(maxSpeed, speed * flySpeedScale);
  };
  if (plan) {
    const isInput = (el) => el instanceof Element && (el.closest('input, select, textarea, button, a, [role="tab"]') || el.isContentEditable);
    canvas.addEventListener('pointerdown', (e) => {
      if (filming) return;
      if (document.activeElement instanceof HTMLElement) document.activeElement.blur();
      followScene = false;
      flyDragging = true;
      flyLastX = e.clientX;
      flyLastY = e.clientY;
      try { canvas.setPointerCapture(e.pointerId); } catch {}
    }, { signal });
    canvas.addEventListener('pointermove', (e) => {
      if (filming || !flyDragging) return;
      const dx = e.clientX - flyLastX;
      const dy = e.clientY - flyLastY;
      flyLastX = e.clientX;
      flyLastY = e.clientY;
      const sens = 0.0044;
      if (flyNav === 'crow') return dressed.crow.look(dx * sens, dy * sens);
      flyYaw -= dx * sens;
      flyPitch = Math.max(-Math.PI * 0.48, Math.min(Math.PI * 0.48, flyPitch - dy * sens));
      camera.quaternion.setFromEuler(new THREE.Euler(flyPitch, flyYaw, 0, 'YXZ'));
    }, { signal });
    const endDrag = () => { flyDragging = false; };
    canvas.addEventListener('pointerup', endDrag, { signal });
    canvas.addEventListener('pointercancel', endDrag, { signal });
    canvas.addEventListener('contextmenu', (e) => { if (!filming) e.preventDefault(); }, { signal });
    canvas.addEventListener('wheel', (e) => {
      if (filming) return;
      e.preventDefault();
      if (flyNav === 'crow') return;
      followScene = false;
      if (e.shiftKey) {
        flySpeedScale = Math.max(0.2, Math.min(5.0, flySpeedScale * Math.exp(-e.deltaY * 0.002)));
      } else {
        const fwd = new THREE.Vector3(0, 0, -1).applyQuaternion(camera.quaternion);
        const step = -e.deltaY * 0.0045 * adaptiveFlySpeed();
        camera.position.addScaledVector(fwd, step);
        camera.position.y = Math.max(armyActive && !plan.onRoad.value ? 0.6 : -134.0, camera.position.y);
      }
    }, { passive: false, signal });
    window.addEventListener('keydown', (e) => {
      if (filming || e.defaultPrevented || e.metaKey || e.ctrlKey || isInput(e.target)) return;
      if (flyNav === 'crow' && e.code === 'KeyR') {
        e.preventDefault();
        if (!e.repeat) dressed.crow.reset();
        return;
      }
      if (['KeyW', 'KeyA', 'KeyS', 'KeyD', 'KeyQ', 'KeyE', 'KeyC', 'Space', 'ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight', 'ShiftLeft', 'ShiftRight', 'AltLeft', 'AltRight'].includes(e.code)) {
        if (!e.code.startsWith('Shift') && !e.code.startsWith('Alt')) followScene = false;
        flyHeld.add(e.code);
        e.preventDefault();
      }
    }, { signal });
    window.addEventListener('keyup', (e) => flyHeld.delete(e.code), { signal });
    window.addEventListener('blur', () => { flyHeld.clear(); flyDragging = false; }, { signal });
  }
  const flyStep = (dt) => {
    if (!plan || filming) return;
    if (flyNav === 'crow') return dressed.crow.step(dt, flyHeld, flyDragging);
    if (!flyHeld.size) return;
    const f = (flyHeld.has('KeyW') || flyHeld.has('ArrowUp') ? 1 : 0) - (flyHeld.has('KeyS') || flyHeld.has('ArrowDown') ? 1 : 0);
    const r = (flyHeld.has('KeyD') || flyHeld.has('ArrowRight') ? 1 : 0) - (flyHeld.has('KeyA') || flyHeld.has('ArrowLeft') ? 1 : 0);
    const upIn = (flyHeld.has('KeyE') || flyHeld.has('Space') ? 1 : 0) - (flyHeld.has('KeyQ') || flyHeld.has('KeyC') ? 1 : 0);
    if (!f && !r && !upIn) return;
    const mult = (flyHeld.has('ShiftLeft') || flyHeld.has('ShiftRight')) ? 4.0 : (flyHeld.has('AltLeft') || flyHeld.has('AltRight')) ? 0.20 : 1.0;
    const walkingTown = flyNav === 'walk' && Number.isFinite(dressed.middleEarth?.settlementFloor(camera.position.x, camera.position.z));
    const baseSpd = flyNav === 'walk' ? (walkingTown ? 1.8 : 12.0) : adaptiveFlySpeed();
    const dist = baseSpd * mult * dt;
    const fwd = new THREE.Vector3(0, 0, -1).applyQuaternion(camera.quaternion);
    if (flyNav === 'walk') { fwd.y = 0; if (fwd.lengthSq() > 1e-6) fwd.normalize(); }
    const right = new THREE.Vector3(1, 0, 0).applyQuaternion(camera.quaternion);
    right.y = 0; if (right.lengthSq() > 1e-6) right.normalize();
    camera.position.addScaledVector(fwd, f * dist);
    camera.position.addScaledVector(right, r * dist);
    if (flyNav === 'walk') {
      camera.position.y = dressed.walkHeight(camera.position.x, camera.position.y, camera.position.z);
    } else {
      camera.position.y = Math.max(armyActive && !plan.onRoad.value ? 0.6 : -134.0, camera.position.y + upIn * dist);
    }
  };

  function drawFrame() {
    if (dressed && !filming && flyNav === 'fly') {
      const floor = dressed.middleEarth?.settlementFloor(camera.position.x, camera.position.z);
      if (Number.isFinite(floor)) camera.position.y = Math.max(camera.position.y, floor + 1.6);
    }
    aim();
    const activePasses = meshletsActive && expand
      ? (shadowsOn ? passesMeshlets : passesMeshletsNoShadow)
      : (shadowsOn ? passesBase : passesBaseNoShadow);
    const showArmy = !plan || (armyActive && dressed.showArmy);
    // Reuse the baked roster and indirect buffers. The million-unit basin
    // stays packed while the smaller marching column is on camera.
    const visibleCount = plan?.onRoad.value ? plan.roadCount : activeCount;
    if (plan && u.count.value !== visibleCount) {
      u.count.value = visibleCount;
      sort.count = visibleCount;
      lastCountRead = -Infinity;
      tally.fill(0);
    }
    if (plan) {
      floorMesh.visible = armyActive && !plan.onRoad.value;
      if (finalGroup.visible !== showArmy) {
        finalGroup.visible = showArmy;
        for (const m of regularModelMeshes) m.visible = showArmy && !meshletsActive;
        for (const m of meshletModelMeshes) m.visible = showArmy && meshletsActive;
      }
    }
    if (showArmy) renderer.compute(activePasses);
    if (showArmy && shade && shadowsOn) {
      renderer.setRenderTarget(shade.mask);
      renderer.render(maskScene, camera);
      renderer.setRenderTarget(null);
    }
    // The muster draws through its own post-processing / cinema grade pipeline.
    if (dressed?.postProcessing) dressed.postProcessing.render();
    else if (dressed?.render) dressed.render();
    else renderer.render(scene, camera);
    return showArmy;
  }

  function animate(time) {
    if (signal.aborted) return;
    try {
      const start = performance.now();
      const realDt = realPrev === undefined ? 0 : Math.min(0.1, (time - realPrev) / 1000);
      realPrev = time;
      const frameMs = previous === undefined ? 0 : time - previous;
      const delta = previous === undefined || paused ? 0 : Math.min(0.1, frameMs / 1000);
      previous = time;
      const tuned = governor?.tick(frameMs, paused, typeof document !== 'undefined' && document.hidden);
      if (tuned?.changed) {
        u.lodScale.value = tuned.lodFactor;
        resize();
      }
      walked = (walked + delta) % loop;
      if (!standing) marched = (marched + delta) % loop;
      battle?.advance(delta);
      u.clock.value = walked;
      if (plan) {
        // The film's clock: the soundtrack's, when the page plays one.
        const t = settings.clock ? settings.clock() : walked % FILM;
        debug.filmTime = t;
        plan.time.value = t;
        if (!filming) {
          // Free Fly / Walk mode: keep dedicated liveClock advancing & drive organic alternating chant/idle waves.
          liveTime += realDt;
          plan.freeMode.value = 1;
          u.filmGate.value.set(0, 0, 0, 0);
          plan.liveClock.value = liveTime;
          u.clock.value = liveTime;
          if (!chantActive && liveTime >= chantNextStart) {
            chantWaveId++;
            chantActive = true;
            chantWaveStart = liveTime;
            chantWaveDur = 5.4 + (waveHash(chantWaveId, 1) - 0.5) * 0.8;
            plan.chantDuration.value = chantWaveDur;
            plan.chantSeed.value = waveHash(chantWaveId, 3) * Math.PI * 2;
            notifyChantWave(true);
          } else if (chantActive && liveTime >= chantWaveStart + chantWaveDur) {
            chantActive = false;
            const idlePause = 8.1 + (waveHash(chantWaveId, 2) - 0.5) * 1.4;
            chantNextStart = liveTime + idlePause;
            notifyChantWave(false);
          }
          plan.chantElapsed.value = liveTime - chantWaveStart;
          const flash = dressed.update(t, settings.pose?.(t), liveTime);
          if (dressed.armyLight) u.light.value.fromArray(dressed.armyLight).multiplyScalar(1 + flash * 0.7);
          else u.light.value.set(0.27, 0.285, 0.32).multiplyScalar(1 + flash * 2.2);
        } else {
          // Film Script mode: exact deterministic scripted timestamps & roar cues.
          if (chantActive) {
            chantActive = false;
            notifyChantWave(false);
          }
          plan.freeMode.value = 0;
          plan.liveClock.value = t;
          u.clock.value = t;
          filmAt(t);
          const flash = dressed.update(t, settings.pose?.(t), t);
          if (dressed.armyLight) u.light.value.fromArray(dressed.armyLight).multiplyScalar(1 + flash * 0.7);
          else u.light.value.set(0.27, 0.285, 0.32).multiplyScalar(1 + flash * 2.2);
        }
      }
      u.travelled.value = standing ? 0 : (marched * rowsPerSecond) % grid.lap;
      if (!plan) steer(time);
      else if (followScene && !filming) {
        dressed.followScene(camera);
        flySyncFromCamera();
      } else flyStep(filming ? delta : realDt);
      dressed?.updateHorizon(realDt, !filming && flyNav !== 'crow');
      const showArmy = drawFrame();
      if (plan) notifyWeather(time);
      // Sample independently of the HUD refresh. Only one read can be in flight.
      if (plan && !showArmy) {
        if (lastCountRead !== -Infinity) tally.fill(0);
        lastCountRead = -Infinity;
        debug.inFrame = 0;
        debug.sampleTime = plan.time.value;
      } else if (plan && !reading && time - lastCountRead >= 250) {
        lastCountRead = time;
        void readCounts();
      }
      spent.push(performance.now() - start);
      frames++;
      if (!last || time - last >= 550) {
        if (!plan && !reading) void readCounts();
        report({
          fps: last ? 1000 * frames / (time - last) : 0,
          backend: 'WebGPU', meshlets: meshletsActive, count: u.count.value, live: 0, sampled: 0,
          inFrame: plan ? tally[inFrameSlot] : undefined,
          models: tally.slice(0, PICTURES).reduce((sum, n) => sum + Math.min(n, modelCap), 0),
          clusters: meshletsActive ? tally[MESHLETS] : (plan ? 0 : undefined),
          triangles: meshletsActive ? tally[TRIANGLES]
            : levelTriangles.reduce((sum, byLevel, t) => sum + byLevel.reduce((n, triangles, k) => n + Math.min(tally[t * L + k], modelCap) * triangles, 0), 0),
          pictures: tally.slice(PICTURES, DOTS).reduce((sum, n) => sum + n, 0),
          // Every picture and dot casts a shadow without the shadow map.
          dots: tally[DOTS], casters: shadowsOn ? tally.slice(PICTURES, DOTS + 1).reduce((sum, n) => sum + n, 0) : 0,
          cpu: last ? quickest(spent) : undefined,
          width: canvas.width, height: canvas.height, battle: fight,
          // How many units the army is drawn from, and their pictures' memory.
          units: T, pictureBytes: pictureMemory.total * T,
          insaneShare: governor?.active ? governor.share : undefined,
          insaneStatus: governor?.active ? governor.status : undefined,
        });
        frames = 0;
        spent.length = 0;
        last = time;
      }
    } catch (error) {
      renderer.setAnimationLoop(null);
      fail(error.message);
    }
  }
  aim();
  let at = performance.now();
  took('building', loadStart);
  if (streamedModelCompile) {
    await compileQueue;
    await renderer.compileAsync(finalGroup, camera, scene);
  } else {
    await renderer.compileAsync(scene, camera);
  }
  if (shade) {
    renderer.setRenderTarget(shade.mask);
    await renderer.compileAsync(maskScene, camera);
    renderer.setRenderTarget(null);
  }
  // compileAsync above targets the canvas. Film passes also use offscreen
  // colour/depth attachments, compute lists and a separate ridge rig. Prime
  // those pipelines under the loading screen before the audio can run ahead.
  if (filming && !settings.pose) {
    const start = settings.clock?.() ?? 0;
    // Prime the entrance, the overlap of outdoor reflections with indoor
    // geometry, and the first unobstructed exterior view before playback.
    const marks = [5, 11, 13.48, 14.5, 33.2, 46, 53, 56.8, 68.2, 70.5, start];
    for (const [i, t] of marks.entries()) {
      if (signal.aborted) { dispose(); return; }
      loading('Preparing cinematic shots', i + 1, marks.length);
      // Warm the depth pass, picture mask and dot resolve even on an Off
      // launch. Restore the requested state before drawing the start frame.
      if (!shadows && i === marks.length - 1) toggleShadows(false);
      plan.time.value = plan.liveClock.value = u.clock.value = t;
      filmAt(t);
      dressed.update(t, undefined, t);
      u.light.value.fromArray(dressed.armyLight);
      drawFrame();
      await renderer.backend.device.queue.onSubmittedWorkDone();
    }
  } else if (plan && !shadows) {
    // Custom poses and free-camera mounts skip the film warm-up.
    drawFrame();
    toggleShadows(false);
  }
  took('compiling', at);
  if (signal.aborted) { dispose(); return; }
  const debug = {
    ready: true,
    loadMs: Math.round(performance.now() - loadStart),
    cachedCount,
    prebakedCount,
    liveBakedCount,
    totalKinds: kinds.length,
    ...(plan && { uniqueMaps: musterMaps.size }),
    loadTimes,
  };
  if (typeof window !== 'undefined') window.__crossingArmyDebug = debug;
  renderer.setAnimationLoop(animate);
  function toggleShadows(on) {
    const next = !!on;
    if (next && !shade && !plan) return false;
    shadowsOn = next;
    u.shadows.value = next ? 1 : 0;
    if (plan) {
      // ShadowNode mixes by intensity. Stop depth draws while hidden and
      // refresh the map with the current camera on the first frame back.
      light.shadow.intensity = u.shadows.value;
      light.shadow.autoUpdate = next;
      light.shadow.needsUpdate = next;
    } else {
      light.castShadow = next;
      renderer.shadowMap.enabled = next;
      for (const m of modelMeshes) m.castShadow = next;
      renderer.shadowMap.needsUpdate = true;
    }
    last = frames = 0;
    return true;
  }
  const setTier = (mode) => {
    if (!hasMeshlets) return false;
    meshletsActive = mode === 'meshlets' || mode === 'clusters';
    coloursActive = mode === 'clusters';
    u.paint.value = coloursActive ? 1 : 0;
    if (plan) {
      for (const m of regularModelMeshes) m.visible = finalGroup.visible && !meshletsActive;
      for (const m of meshletModelMeshes) m.visible = finalGroup.visible && meshletsActive;
    }
    if (!meshletsActive) {
      tally[MESHLETS] = 0;
      tally[TRIANGLES] = 0;
    }
    return true;
  };
  return {
    view(kind) { view(kind); governor?.restart(); }, camera: () => [...camera.position.toArray(), ...orbit.target.toArray()],
    loadTimes,
    debug,
    pause(value) { paused = value; }, dispose,
    size(value) { size = value; governor?.setTarget(0); u.lodScale.value = 1; resize(); last = frames = 0; },
    fps(value) {
      if (!governor) return;
      governor.setTarget(value, value > 0 ? (size === 'insane' ? 4 : 2) : undefined);
      u.lodScale.value = governor.lodFactor;
      resize();
      last = frames = 0;
    },
    target() {},
    inspectFaces(hideBeard, draw) { dressed?.inspectFaces(hideBeard, draw); },
    setPerformance(data) { return dressed?.setPerformance(data); },
    setHead(actor, file) { return dressed?.setHead(actor, file); },
    setFaceCsv(csv, actor, fps, start) { return dressed?.setFaceCsv(csv, actor, fps, start); },
    setVoice(bytes, actor, start) { return dressed?.setVoice(bytes, actor, start); },
    env(opts) { return dressed?.setEnv?.(opts); },
    getEnv() { return dressed?.getEnv?.() ?? null; },
    /** Lab: false draws the original daytime clouds instead of the finer ones. */
    setFineClouds(on) { return dressed?.setFineClouds?.(on) ?? null; },
    /** The muster's measured places (tower height, figure, layout, camera presets), or null. */
    muster: dressed ? { H: dressed.H, figure: dressed.figure, layout: dressed.layout, presets: CAMERA_PRESETS } : null,
    /** Alias for film(!value): enter (true) or exit (false) Free Camera. */
    free(value) { this.film(!value); },
    /** The muster: follow the film's camera (true) or smooth 3D fly-cam (false). */
    film(value) {
      const wasFilming = filming;
      followScene = false;
      filming = !!plan && value;
      if (filming) {
        dressed.crow?.stop();
        flyNav = 'fly';
        dressed.resetHorizon();
        dressed.traceRoad(false);
        flyHeld.clear();
        flyDragging = false;
        dressed.setEnv({ march: null, ents: null });
      }
      orbit.enabled = !plan && !filming;
      if (!filming && plan) {
        flySyncFromCamera();
        if (wasFilming) flySpeed = 28;
        if (wasFilming && !chantActive) chantNextStart = liveTime + 1.4;
      } else if (filming && chantActive) {
        chantActive = false;
        notifyChantWave(false);
      }
    },
    /** Switch among free flight, walking and the crow's chase camera. */
    nav(mode) {
      followScene = false;
      if (flyNav === 'crow') {
        dressed.crow.stop();
        flySyncFromCamera();
      }
      flyNav = mode === 'crow' && dressed && !filming ? 'crow' : mode === 'walk' ? 'walk' : 'fly';
      if (flyNav === 'crow') {
        flyHeld.clear();
        flyDragging = false;
        flySyncFromCamera();
        dressed.launchCrow(-flyYaw);
      }
      if (dressed && flyNav === 'walk') {
        camera.position.y = dressed.walkHeight(camera.position.x, camera.position.y, camera.position.z);
      }
    },
    fly(on = true) { if (on) { this.film(false); this.nav('fly'); } },
    walk(on = true) { if (on) { this.film(false); this.nav('walk'); } },
    /** Teleport free camera directly to [x,y,z] looking at [lx,ly,lz], or a named CAMERA_PRESETS entry (e.g. 'Balcony'). */
    teleport(pos, look, speed = 12, mode = 'fly') {
      if (!plan) return;
      const preset = typeof pos === 'string' ? CAMERA_PRESETS[pos] : null;
      if (typeof pos === 'string' && !preset) return;
      followScene = pos === 'EntsMarch' || pos === 'EntsSiege' || pos === 'DamBreach';
      if (preset) {
        const march = { MarchValley: 'valley', MarchNight: 'night', MarchPikes: 'pikes' }[pos] ?? null;
        const ents = { EntsMarch: 'march', EntsSiege: 'siege', DamBreach: 'flood' }[pos] ?? null;
        const current = dressed.getEnv();
        if (current.march !== march || current.ents !== ents) dressed.setEnv({ march, ents });
      }
      flyHeld.clear();
      flyDragging = false;
      const targetPos = preset ? preset.pos : pos;
      const targetLook = preset ? preset.look : look;
      const targetFov = preset?.fov ?? 38;
      const targetSpeed = preset?.speed ?? speed;
      const targetMode = preset?.mode ?? mode;
      const wasFilming = filming;
      filming = false;
      orbit.enabled = false;
      dressed.crow?.stop();
      flyNav = targetMode;
      dressed.resetHorizon();
      dressed.traceRoad(false);
      camera.position.fromArray(targetPos);
      camera.fov = targetFov;
      camera.updateProjectionMatrix();
      camera.lookAt(targetLook[0], targetLook[1], targetLook[2]);
      flySyncFromCamera();
      flySpeed = targetSpeed;
      if (flyNav === 'crow') dressed.launchCrow(-flyYaw);
      if (wasFilming && !chantActive) chantNextStart = liveTime + 1.4;
    },
    cameraTo(preset) { this.teleport(preset); },
    /** Teleport Free-Fly camera directly to any Unified Middle-earth landmark or region. */
    goWorldPlace(placeId, fraction) {
      if (!plan || !dressed?.getWorldPlacePose) return null;
      const pose = dressed.getWorldPlacePose(placeId, fraction);
      if (!pose) return null;
      const current = dressed.getEnv?.();
      if (current && (current.march !== null || current.ents !== null)) {
        dressed.setEnv({ march: null, ents: null });
      }
      followScene = false;
      flyHeld.clear();
      flyDragging = false;
      const wasFilming = filming;
      filming = false;
      orbit.enabled = false;
      dressed.crow?.stop();
      flyNav = 'fly';
      dressed.resetHorizon();
      dressed.traceRoad(!!pose.road);
      if (Array.isArray(pose.pos)) {
        camera.position.fromArray(pose.pos);
      } else if (pose.pos && typeof pose.pos.x === 'number') {
        camera.position.set(pose.pos.x, pose.pos.y, pose.pos.z);
      }
      if (Number.isFinite(pose.fov)) {
        camera.fov = pose.fov;
        camera.updateProjectionMatrix();
      }
      if (Array.isArray(pose.look) && pose.look.length >= 3) {
        camera.lookAt(pose.look[0], pose.look[1], pose.look[2]);
      } else if (pose.look && typeof pose.look.x === 'number') {
        camera.lookAt(pose.look.x, pose.look.y, pose.look.z);
      }
      flySyncFromCamera();
      if (Number.isFinite(pose.speed)) flySpeed = pose.speed;
      if (wasFilming && !chantActive) chantNextStart = liveTime + 1.4;
      return pose;
    },
    /** Set Unified Middle-earth continental render distance in kilometres. */
    setRenderDistance(km) {
      if (!dressed?.setRenderDistance) return null;
      const meters = Number(km) * 1000;
      if (!Number.isFinite(meters) || meters <= 0) return null;
      return dressed.setRenderDistance(meters);
    },
    /** Return latest Unified Middle-earth location/streaming state + places list. */
    getWorldState() {
      return dressed?.getWorldState?.() ?? null;
    },
    /** Water look: { style: 'original' | 'sierra', clarity: 0.4..1.6, wind: 0..1.5 }. Returns the applied settings. */
    setWater(opts) {
      return dressed?.setWater?.(opts) ?? null;
    },
    getWater() {
      return dressed?.getWater?.() ?? null;
    },
    /** Weather while exploring: { mode: 'off' | 'rain' | 'storm' | 'snow' }. Returns the applied settings. */
    setWeather(opts) {
      return dressed?.setWeather?.(opts) ?? null;
    },
    getWeather() {
      return dressed?.getWeather?.() ?? null;
    },
    /** Lab comparison: 'ours' or 'allweather'. */
    setSky(id) {
      return dressed?.setSky?.(id) ?? null;
    },
    /** Live 35mm cinema lens / vertical FOV control for Explore Mode (10°..78°). */
    setFov(fovDeg) {
      const clamped = Math.max(10, Math.min(78, Number(fovDeg) || 38));
      camera.fov = clamped;
      camera.updateProjectionMatrix();
      return clamped;
    },
    /** Zero-allocation live camera state for the Explore Mode RTS tactical minimap. */
    getCamera: (() => {
      const fwd = new THREE.Vector3();
      return () => {
        camera.getWorldDirection(fwd);
        return {
          x: camera.position.x,
          y: camera.position.y,
          z: camera.position.z,
          dx: fwd.x,
          dy: fwd.y,
          dz: fwd.z,
          fov: camera.getEffectiveFOV(),
          aspect: camera.aspect || (16 / 9),
        };
      };
    })(),
    shot(idx) {
      if (!plan || !script || !script[idx]) return;
      this.film(true);
      filmAt(script[idx].from);
    },
    /** Repack the formation without restarting the camera or soundtrack. */
    setCount(nextCount) {
      if (!plan) return;
      const clamped = Math.max(1, Math.min(maxCount, Math.round(nextCount)));
      if (clamped === activeCount) return;
      plan.setCount(clamped);
      lastCountRead = -Infinity;
      tally.fill(0);
      activeCount = clamped;
      u.count.value = clamped;
      const lo = calcDotLo(clamped);
      u.dotLoPx.value = lo;
      u.dotHiPx.value = lo * 1.48;
      if (typeof sort.count === 'number') sort.count = clamped;
    },
    /** Live 0ms formation scatter / cohort grouping dial (0 = Parade, 0.42 = Film Cohorts, 1.0 = Horde). */
    setFormationScatter(val) {
      if (!plan) return 0;
      const numeric = Number(val);
      const clamped = Math.max(0, Math.min(1, Number.isFinite(numeric) ? numeric : 0.42));
      plan.setFormationScatter(clamped);
      return clamped;
    },
    /** Toggle shadows without interrupting the camera or soundtrack. */
    setShadows(enabled) { return toggleShadows(enabled); },
    /** Instantly switch Off | Meshlets | Clusters (<1ms, zero reload, preserves camera & audio). */
    setTier,
    setMeshlets(on, paintOn = false) { return setTier(on ? (paintOn ? 'clusters' : 'meshlets') : 'off'); },
    /** In step (true): every soldier of a unit marches and swings in time. */
    step(value) { u.step.value = value ? 1 : 0; },
    /** Team / random colours (true): 10 in-game team colours on Shards of Stone dye masks. */
    hue(value) { u.hue.value = value ? 1 : 0; },
    /** Live animation pose for march / stationary orders (returns false if acting clips weren't baked). */
    anim(value) {
      if (!canAct && value !== 'walk') return false;
      u.anim.value = ANIM_CODES[value] ?? 0;
      return true;
    },
    /** Live March <-> Stand toggle without re-baking (Battle still requires reload). */
    order(next) {
      if (isBattle || next === 'battle') return false;
      if (next === 'stand' && !canAct) return false;
      standing = next === 'stand';
      u.stand.value = standing ? 1 : 0;
      return true;
    },
    /** Live Shadows Full <-> Off toggle without re-baking (reloads only if shadows weren't baked). */
    shadows(on) { return toggleShadows(on); },
    /** Live Cluster colours toggle when meshlets are active. */
    paint(on) {
      if (!meshletsActive) return false;
      coloursActive = !!on;
      u.paint.value = coloursActive ? 1 : 0;
      return true;
    },
  };
  } catch (error) {
    dispose();
    throw error;
  }
}

/** The lower quartile of a window's frame times: what the CPU itself costs,
 *  without the frames that waited on the GPU. (The fastest alone can read 0
 *  where the browser coarsens its clock.) */
function quickest(times) {
  return times.length ? [...times].sort((a, b) => a - b)[Math.floor(times.length / 4)] : undefined;
}

/** The meadow, wide enough for the largest army. */
function ground(pit = false, shade = null, planShade = null, cutout = null) {
  const material = new THREE.MeshStandardNodeMaterial(pit ? { roughness: 0.97, metalness: 0.02 } : { roughness: 1 });
  const broad = mx_noise_float(positionWorld.xz.mul(0.011)).mul(0.5).add(0.5);
  const fine = mx_noise_float(positionWorld.xz.mul(0.37));
  if (pit) {
    const mudPatch = mx_noise_float(positionWorld.xz.mul(0.028).add(vec2(9.1, -4.3))).mul(0.5).add(0.5);
    const tl = new THREE.TextureLoader();
    tl.setCrossOrigin('anonymous');
    const loadGroundTex = (relWebp, localFallback, srgb, aniso) => {
      const url = crossingAssetUrl(relWebp);
      const t = tl.load(url, undefined, undefined, () => {
        tl.load(localFallback, (fb) => { t.image = fb.image; t.needsUpdate = true; });
      });
      if (srgb) t.colorSpace = THREE.SRGBColorSpace;
      t.wrapS = t.wrapT = THREE.RepeatWrapping;
      t.anisotropy = aniso;
      return t;
    };
    const alb = loadGroundTex('textures/isengard_ground_albedo.webp', new URL('./textures/isengard_ground_albedo.jpg', import.meta.url).pathname, true, 8);
    const nrm = loadGroundTex('textures/isengard_ground_normal.webp', new URL('./textures/isengard_ground_normal.jpg', import.meta.url).pathname, false, 4);
    // Dual-scale tiling breaks any visible texture repetition from high aerial shots!
    const tNear = texture(alb, positionWorld.xz.mul(0.055)).rgb;
    const tFar = texture(alb, positionWorld.xz.mul(0.009).add(vec2(0.37, 0.71))).rgb;
    const rawTex = mix(tNear, tFar, 0.42).mul(mix(0.68, 1.22, broad));

    // Iconic LOTR Isengard contrast (matching Two Towers aerial establishing shot!):
    // - INSIDE Ring Wall (r < 576m): dark wet charred volcanic mud & scarred ash industrial pit
    // - 8 weathered pale crushed-limestone radial causeway spokes + concentric outer ring road (r = 508m)
    //   with organic domain-warped dusty edges, wagon ruts & flagstone mottling (zero razor stripes!)
    // - OUTSIDE Ring Wall (r >= 576m): lush moody dark-green New Zealand valley floor!
    const r = positionWorld.xz.length();
    const ang = atan(positionWorld.x, positionWorld.z);
    // True metric perpendicular distance to nearest of 8 radial spokes: r * |sin(4*ang)| * 0.25!
    const edgeWarpA = mx_noise_float(positionWorld.xz.mul(0.044).add(vec2(7.3, -11.9))).mul(2.4);
    const edgeWarpB = mx_noise_float(positionWorld.xz.mul(0.155).add(vec2(-4.1, 16.2))).mul(0.85);
    const edgeWarp = edgeWarpA.add(edgeWarpB);
    const spokePerp = sin(ang.mul(4.0)).abs().mul(r).mul(0.25);
    const isSouthCauseway = smoothstep(float(14.0), float(34.0), positionWorld.z)
      .mul(smoothstep(float(28.0), float(12.0), positionWorld.x.abs()));
    const spokeHalfW = mix(float(3.3), float(4.5), isSouthCauseway);
    const onSpoke = smoothstep(spokeHalfW.add(2.4), spokeHalfW.sub(0.8), spokePerp.add(edgeWarp.mul(0.55)))
      .mul(smoothstep(576.0, 558.0, r))
      .mul(smoothstep(29.0, 39.0, r));
    const onGateRoad = smoothstep(float(7.2), float(3.2), positionWorld.x.abs().add(edgeWarp.mul(0.45)))
      .mul(smoothstep(545.0, 588.0, positionWorld.z));
    const onRingRoad = smoothstep(float(6.2), float(2.0), r.sub(508.0).abs().add(edgeWarp.mul(0.58)))
      .mul(smoothstep(568.0, 540.0, r));
    const onPlaza = smoothstep(float(41.0), float(29.0), r.add(edgeWarp.mul(0.85)));
    const pathWear = mx_noise_float(positionWorld.xz.mul(0.032).add(vec2(19.4, -7.2))).mul(0.5).add(0.5);
    const roadMask = max(max(onSpoke, onGateRoad), max(onRingRoad, onPlaza))
      .mul(mix(float(0.62), float(1.0), pathWear));

    // Multi-scale wetness & micro-grit noise for rain-slicked Isengard mud tracks, puddles & churned earth detail
    const puddleBroad = mx_noise_float(positionWorld.xz.mul(0.045).add(vec2(-13.7, 21.4))).mul(0.5).add(0.5);
    const mudTracks = mx_noise_float(vec2(positionWorld.x.mul(0.14), positionWorld.z.mul(0.055)).add(vec2(4.2, -7.8))).mul(0.5).add(0.5);
    const microGrit = mx_noise_float(positionWorld.xz.mul(1.15).add(vec2(-3.1, 8.6)));
    const puddleField = puddleBroad.mul(0.62).add(mudTracks.mul(0.38)).add(fine.mul(0.08));
    const wetMask = smoothstep(float(0.64), float(0.88), puddleField);
    const puddleRough = mix(float(0.86), float(0.72), smoothstep(float(0.72), float(0.95), puddleField));
    const grit = fine.mul(0.11).add(microGrit.mul(0.06));

    // Luminance-neutral texture detail keeps photographic churned-mud grain without cool-slate tint crush
    const texLuma = dot(rawTex, vec3(0.299, 0.587, 0.114));
    const texMod = clamp(texLuma.mul(1.85).add(0.44), float(0.46), float(0.90));

    // Bright warm overcast olive-clay / weathered pale-mud courtyard & cohort alleys (#5c5d4e .. #787764)
    // contrasting dramatically with dark oiled-iron Uruk-hai battalions & trampled mud (#3e4036) (f_19.jpg / f_28.jpg!)
    const trampledPatch = smoothstep(float(0.62), float(0.92), mudTracks.mul(0.55).add(broad.mul(0.45)));
    const mudAlleyCol = mix(color(0x5c5d4e), color(0x787764), mudPatch);
    const ashPit = mix(mudAlleyCol, color(0x3e4036), clamp(wetMask.mul(0.68).add(trampledPatch.mul(0.32)), float(0.0), float(0.85)))
      .mul(texMod)
      .mul(float(1.0).add(grit).max(0.66));
    // Warm muted NZ russet-olive tussock valley floor outside Ring Wall (#464833..#5c583f, NOT dark black-green!)
    // with sweeping warm-olive left slope (+X) contrasting against misty Methedras mountain wall (-X) (f_19.jpg!)
    const tussockMacro = mx_noise_float(positionWorld.xz.mul(0.0042).add(vec2(-7.4, 13.8))).mul(0.5).add(0.5);
    const peatPatch = mx_noise_float(positionWorld.xz.mul(0.017).add(vec2(14.2, -9.6))).mul(0.5).add(0.5);
    const tussockMid = mx_noise_float(positionWorld.xz.mul(0.068).add(vec2(-11.3, 5.1))).mul(0.5).add(0.5);
    const valleyDistFade = smoothstep(float(220.0), float(950.0), positionWorld.xz.sub(cameraPosition.xz).length());
    const softTexMod = mix(texMod, mix(texMod, float(0.68), float(0.65)), valleyDistFade);
    const eastSlopeWarm = smoothstep(float(-220.0), float(640.0), positionWorld.x);
    const peatBase = mix(
      color(0x464833),
      mix(color(0x5c583f), color(0x645d43), eastSlopeWarm.mul(0.55)),
      tussockMacro.mul(0.62).add(broad.mul(0.38)),
    );
    const wetPeatMix = mix(peatBase, color(0x363827), smoothstep(float(0.42), float(0.84), peatPatch).mul(0.34));
    const nzMeadow = wetPeatMix
      .mul(softTexMod.mul(1.08))
      .mul(mix(float(0.88), float(1.12), tussockMid))
      .mul(float(1.0).add(fine.mul(0.03).mul(valleyDistFade.oneMinus())).max(0.84));
    // Natural worn weathered-stone radial causeway spokes (subtle ~20% lift combined with planShade, ZERO graph paper!)
    const rutTrack = sin(spokePerp.mul(2.15)).mul(0.5).add(0.5).mul(mudTracks);
    const stoneFlag = mx_noise_float(positionWorld.xz.mul(0.48).add(vec2(-6.3, 12.1))).mul(0.5).add(0.5);
    const muddyRoad = mix(color(0x696a5d), color(0x807f6e), stoneFlag.mul(0.6).add(pathWear.mul(0.4)))
      .mul(texMod)
      .mul(mix(float(0.86), float(1.06), rutTrack))
      .mul(float(1.0).add(grit.mul(1.15)).max(0.74));
    const outsideRoad = mix(color(0x47493f), color(0x5e5e50), broad)
      .mul(texMod.mul(0.88).add(0.10))
      .mul(float(1.0).add(fine.mul(0.08)).max(0.75));
    const outsideMask = smoothstep(570.0, 588.0, r);
    const roadCol = mix(muddyRoad, outsideRoad, outsideMask);
    const baseSurface = mix(mix(ashPit, nzMeadow, outsideMask), roadCol, roadMask.mul(0.46))
      .mul(float(1.0).add(fine.mul(0.05)).max(0.75));
    // Close to, the maps give way to mud and crushed stone worked out per pixel. Standing water lies smooth.
    const paved = roadMask.mul(0.6);
    const close = closeGroundOn() ? closeGround({ soil: paved.oneMinus(), stone: paved }) : null;
    material.colorNode = baseSurface.mul(planShade ?? 1).mul(close?.tone ?? 1);
    const pitRough = mix(float(0.95), puddleRough, wetMask);
    const landRough = mix(pitRough, float(0.95), outsideMask);
    const roadRough = clamp(mix(float(0.91), float(0.76), rutTrack.mul(0.55).add(wetMask.mul(0.30))).add(fine.mul(0.04)), float(0.74), float(0.94));
    material.roughnessNode = mix(landRough, roadRough, roadMask.mul(0.85));
    if (cutout) material.maskNode = cutout;
    material.normalMap = nrm;
    material.normalScale = new THREE.Vector2(1.05, 1.05);
    nrm.repeat.set(320, 320);
    if (close) {
      // The plane is level, so the map's axes are the world's: x east, y north. Reading them off pixel to pixel, as
      // the built-in normal map does, runs out of digits at a boot's height and draws lines.
      const { cameraViewMatrix, transformNormalByViewMatrix, uv } = THREE.TSL;
      const t = texture(nrm, uv().mul(320)).xyz.mul(2).sub(1);
      const mapped = vec3(t.x.mul(1.05), t.z, t.y.mul(-1.05)).normalize();
      const dryness = smoothstep(float(0.72), float(0.95), puddleField).mul(outsideMask.oneMinus()).mul(0.7).oneMinus();
      material.normalNode = transformNormalByViewMatrix(close.bend(mapped, dryness), cameraViewMatrix);
    }
  } else {
    material.colorNode = mix(color(0x2c2a12), color(0x4b4220), broad).add(fine.mul(0.035));
  }
  if (shade) {
    // Where the pictures' and the dots' shadows fall, the sun's light on the
    // ground is cut by as much of it as they cover, through the same factor
    // the shadow map sets: its glare goes with its light, and the sky's light
    // stays, in any weather. Taken off, not multiplied: a soldier dissolving
    // into his picture leaves part of his shadow in the map and the rest in
    // the mask, and the two parts make one whole shadow, never more.
    const pictures = texture(shade.mask.texture, screenUV).r;
    const dots = texture(shade.grid, positionWorld.xz.sub(shade.from).div(shade.size)).r;
    const enabled = shade.enabled ?? float(1);
    const covered = min(pictures.add(dots), 1).mul(enabled);
    material.receivedShadowNode = (shadow) => mix(float(1), max(shadow.sub(covered), 0), enabled);
  }
  // Subdivided 64×64 ground plane in muster mode so vertex-interpolated aerial fog stays accurate across the valley floor.
  const geo = pit
    ? new THREE.PlaneGeometry(9000, 9000, 64, 64).rotateX(-Math.PI / 2)
    : new THREE.PlaneGeometry(9000, 9000).rotateX(-Math.PI / 2);
  const mesh = new THREE.Mesh(geo, material);
  mesh.receiveShadow = true;
  return mesh;
}

/** Each part's triangles at every level (armyLevels.mjs), in one index
 *  buffer per part, worked out by `pool`. */
async function simplify(parts, pool) {
  return Promise.all(parts.map(async ({ geometry }) => {
    const source = Uint32Array.from(geometry.index.array);
    const position = geometry.attributes.position;
    const points = new Float32Array(position.count * 3);
    for (let i = 0; i < position.count; i++) points.set([position.getX(i), position.getY(i), position.getZ(i)], i * 3);
    const { levels: { index, ranges, meshlets } } = await pool({ source, points }, [source.buffer, points.buffer]);
    return { index: new THREE.BufferAttribute(index, 1), ranges, meshlets };
  }));
}

/** A few workers running `url`: `run(message, transfer)` resolves to a
 *  worker's answer; `close` ends them. */
function workerPool(url, size) {
  const workers = Array.from({ length: size }, () => new Worker(url, { type: 'module' }));
  const waiting = new Map();
  let jobs = 0;
  for (const worker of workers) {
    worker.onmessage = ({ data }) => {
      const job = waiting.get(data.job);
      waiting.delete(data.job);
      if (data.error) job?.reject(new Error(data.error));
      else job?.resolve(data);
    };
    // A worker that cannot load reports an empty message.
    worker.onerror = (event) => {
      for (const { reject } of waiting.values()) reject(new Error(event.message || 'An army worker failed to load.'));
      waiting.clear();
    };
  }
  const run = (message, transfer = []) => new Promise((resolve, reject) => {
    const job = jobs++;
    waiting.set(job, { resolve, reject });
    workers[job % size].postMessage({ job, ...message }, transfer);
  });
  run.close = () => { for (const worker of workers) worker.terminate(); };
  return run;
}

/** Each part's levels split into meshlets (meshlets.mjs), the parts'
 *  vertices laid out for the shader to fetch (position and u, normal and v,
 *  weights, bones: four vec4s a vertex), and every meshlet's sphere at every
 *  baked frame, in the unit's own frame. */
function splitMeshlets(bones, levels) {
  const frames = bones.frames;
  const vertexBase = [];
  let vertexCount = 0;
  const parts = bones.parts.map(({ geometry }) => {
    const { position, normal, uv, skinIndex, skinWeight } = geometry.attributes;
    const n = position.count;
    const data = { position: new Float32Array(n * 3), bones: new Uint32Array(n * 4), weights: new Float32Array(n * 4) };
    const packed = new Float32Array(n * 16);
    for (let v = 0; v < n; v++) {
      const xyz = [position.getX(v), position.getY(v), position.getZ(v)];
      const w = [skinWeight.getX(v), skinWeight.getY(v), skinWeight.getZ(v), skinWeight.getW(v)];
      const b = [skinIndex.getX(v), skinIndex.getY(v), skinIndex.getZ(v), skinIndex.getW(v)];
      data.position.set(xyz, v * 3);
      data.weights.set(w, v * 4);
      data.bones.set(b, v * 4);
      packed.set([...xyz, uv ? uv.getX(v) : 0, normal.getX(v), normal.getY(v), normal.getZ(v), uv ? uv.getY(v) : 0, ...w, ...b], v * 16);
    }
    vertexBase.push(vertexCount);
    vertexCount += n;
    return { data, packed };
  });
  const lists = [];
  let cornerAt = 0, meshletCount = 0;
  const split = parts.map((part, p) => levels[p].meshlets.map((result) => {
    const group = { count: result.count, triangles: result.triangles, cornerBase: cornerAt, unitFirst: meshletCount, corners: result.corners };
    lists.push(result.corners);
    cornerAt += result.corners.length;
    meshletCount += result.count;
    return group;
  }));
  const bounds = new Float32Array(meshletCount * frames * 4);
  const skinned = parts.map((part) => new Float32Array(part.data.position.length));
  for (let f = 0; f < frames; f++) {
    parts.forEach((part, p) => {
      skinFrame(bones.rows, f * bones.count + bones.parts[p].offset, part.data, skinned[p]);
      const clothPad = bones.parts[p].geometry.userData?.bannerCloth ? 0.42 : 0;
      for (const group of split[p]) {
        for (let m = 0; m < group.count; m++) {
          const at = ((group.unitFirst + m) * frames + f) * 4;
          sphereOf(group.corners, m * meshletSize * 3, group.triangles[m], skinned[p], bounds, at);
          if (clothPad) bounds[at + 3] += clothPad;
        }
      }
    });
  }
  const corners = new Uint32Array(cornerAt);
  lists.reduce((at, list) => { corners.set(list, at); return at + list.length; }, 0);
  const vertices = new Float32Array(vertexCount * 16);
  parts.forEach((part, p) => vertices.set(part.packed, vertexBase[p] * 16));
  for (const byLevel of split) for (const group of byLevel) delete group.corners;
  return { split, frames, corners, vertices, vertexBase, bounds };
}

// Each loaded unit's materials, painted once for every copy staged from it.
const paintedBy = new WeakMap();

/** A copy of the unit standing at the origin, `unit.height` tall, feet on the
 *  ground and facing south (-z), ready to pose: `root` is free to move. */
function stage(model, unit) {
  const byName = (name) => THREE.AnimationClip.findByName(model.animations, name);
  const byPrefix = (prefixes) => model.animations.find((c) => prefixes.some((p) => c.name.toLowerCase().startsWith(p)));
  const walkClip = byName(unit.clips.walk) ?? byPrefix(['walk', 'run', 'idle']) ?? model.animations[0];
  if (!walkClip) throw new Error(`${unit.url} has no animation clips`);
  // His walk, and his swings and falls: his usual one, then the others.
  // Missing variant names are skipped gracefully so a single renamed clip on
  // the CDN never aborts a 158-unit load.
  const clips = { walk: walkClip };
  for (const part of ['strike', 'fall']) {
    const names = [unit.clips[part], ...(unit.variants?.[part] ?? [])].filter(Boolean);
    const found = names.map(byName).filter(Boolean);
    if (!found.length) {
      const fallback = byPrefix(part === 'strike' ? ['attack', 'spellcast', 'special'] : ['death', 'fall']) ?? walkClip;
      found.push(fallback);
    }
    clips[part] = found;
  }
  if (unit.topple) clips.fall = [toppled(model, clips.fall[0], unit.topple)];
  const actor = clone(model.scene);
  // Painted as the army draws it: team colour, matte, no occlusion.
  if (!paintedBy.has(model)) paintedBy.set(model, new Map());
  const painted = paintedBy.get(model);
  actor.traverse((o) => {
    if (!o.isMesh) return;
    if (!painted.has(o.material)) painted.set(o.material, paintUnit(o.material, unit.colour, unit));
    o.material = painted.get(o.material);
  });
  actor.traverse((o) => { if (o.isMesh) o.userData.armySource = [...painted].find(([, v]) => v === o.material)?.[0]; });
  const holder = new THREE.Group(), root = new THREE.Group();
  holder.add(actor);
  root.add(holder);
  holder.rotation.y = unit.yaw;
  const mixer = new THREE.AnimationMixer(actor);
  play(mixer, clips.walk, true, 0);
  root.updateMatrixWorld(true);
  // Measure character height from body meshes ONLY (Box3.setFromObject ignores
  // `visible = false`, so expand strictly over non-pike/non-spear/non-banner body meshes!
  // Otherwise a 4.45m Isengard_Pike shrinks the 2.02m Pikeman down to 0.89m!).
  let hasBuiltInPike = false;
  const box = new THREE.Box3();
  actor.traverse((o) => {
    if (!o.isMesh) return;
    if (/pike|spear|banner/i.test(o.name)) {
      hasBuiltInPike = true;
      return;
    }
    box.expandByObject(o, true);
  });
  if (box.isEmpty()) box.setFromObject(root, true);
  const scale = unit.height / Math.max(1e-6, box.max.y - box.min.y);
  holder.scale.setScalar(scale);
  holder.position.y = -box.min.y * scale;
  root.updateMatrixWorld(true);
  if (unit.pike && !hasBuiltInPike) arm(actor, unit);
  return { root, actor, mixer, clips };
}

// One forged Isengard pike for every unit that carries one: matte dark charred-wood shaft
// separated from the upper metallic forged collar, diamond-beveled spearhead & wicked curved iron hooks,
// anchored dead-center through his closed right gauntlet palm (wooden shafts NEVER mirror bright sky!).
const pikes = new Map();
const pikeWood = new THREE.MeshStandardMaterial({ name: 'PikeAshWood', color: 0x2b241d, roughness: 0.84, metalness: 0.08 });
const pikeBlade = new THREE.MeshStandardMaterial({ name: 'PikeForgedIron', color: 0x3b424c, roughness: 0.44, metalness: 0.72 });
function buildArmyPikeGeo(height) {
  const L = height * 2.25;
  const s = height / 1.6;
  const r = 0.0175 * s;

  const makeAcc = () => {
    const pos = [], nrm = [], uvs = [], idx = [];
    let vOff = 0;
    const appendGeo = (g) => {
      if (!g.attributes.normal) g.computeVertexNormals();
      const gp = g.attributes.position, gn = g.attributes.normal, gu = g.attributes.uv;
      for (let i = 0; i < gp.count; i++) {
        pos.push(gp.getX(i), gp.getY(i), gp.getZ(i));
        nrm.push(gn.getX(i), gn.getY(i), gn.getZ(i));
        uvs.push(gu ? gu.getX(i) : 0, gu ? gu.getY(i) : 0);
      }
      if (g.index) {
        for (let i = 0; i < g.index.count; i++) idx.push(g.index.getX(i) + vOff);
      } else {
        for (let i = 0; i < gp.count; i++) idx.push(vOff + i);
      }
      vOff += gp.count;
      g.dispose();
    };
    const build = () => {
      const merged = new THREE.BufferGeometry();
      merged.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
      merged.setAttribute('normal', new THREE.Float32BufferAttribute(nrm, 3));
      merged.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
      merged.setIndex(idx);
      return merged;
    };
    return { appendGeo, build };
  };

  // 1. Matte dark charred-wood pike shaft (butt up to forged iron collar base)
  const shaftAcc = makeAcc();
  const shaft = new THREE.LatheGeometry([
    [0, -0.22 * L], [r * 0.92, -0.20 * L], [r, 0.625 * L], [0, 0.625 * L],
  ].map(([x, y]) => new THREE.Vector2(x, y)), 5);
  shaftAcc.appendGeo(shaft);

  // 2. Forged iron collar + diamond-beveled halberd spearhead + wicked curved iron hooks
  const bladeAcc = makeAcc();
  const collar = new THREE.LatheGeometry([
    [r * 0.98, 0.618 * L], [r * 1.48, 0.635 * L], [r * 1.48, 0.65 * L], [r * 1.05, 0.665 * L],
  ].map(([x, y]) => new THREE.Vector2(x, y)), 5);
  bladeAcc.appendGeo(collar);

  const appendDiamond = (stations) => {
    const p = [], u = [];
    const ring = ([cx, y, xp, xm, zt]) => [[cx + xp, y, 0], [cx, y, -zt], [cx - xm, y, 0], [cx, y, zt]];
    const tri = (a, b, c, va, vb) => {
      p.push(a[0], a[1], a[2], b[0], b[1], b[2], c[0], c[1], c[2]);
      u.push(0, va, 1, va, 0.5, vb);
    };
    for (let k = 0; k < stations.length - 1; k++) {
      const rA = ring(stations[k]), rB = ring(stations[k + 1]);
      const aTip = stations[k][2] <= 1e-5 && stations[k][3] <= 1e-5 && stations[k][4] <= 1e-5;
      const bTip = stations[k + 1][2] <= 1e-5 && stations[k + 1][3] <= 1e-5 && stations[k + 1][4] <= 1e-5;
      const va = k / (stations.length - 1), vb = (k + 1) / (stations.length - 1);
      for (let i = 0; i < 4; i++) {
        const j = (i + 1) & 3;
        if (!aTip) tri(rA[i], rA[j], rB[i], va, vb);
        if (!bTip) tri(rA[j], rB[j], rB[i], va, vb);
      }
    }
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(p, 3));
    g.setAttribute('uv', new THREE.Float32BufferAttribute(u, 2));
    bladeAcc.appendGeo(g);
  };

  const appendBarb = (pts) => {
    const p = [], u = [];
    const rings = pts.map(([x, y, hw, ht], k) => {
      const a = pts[Math.max(0, k - 1)], b = pts[Math.min(pts.length - 1, k + 1)];
      let tx = b[0] - a[0], ty = b[1] - a[1];
      const len = Math.hypot(tx, ty) || 1;
      tx /= len; ty /= len;
      const nx = -ty, ny = tx;
      return [[x + nx * hw, y + ny * hw, 0], [x, y, ht], [x - nx * hw, y - ny * hw, 0], [x, y, -ht]];
    });
    const tri = (a, b, c, va, vb) => {
      p.push(a[0], a[1], a[2], b[0], b[1], b[2], c[0], c[1], c[2]);
      u.push(0, va, 1, va, 0.5, vb);
    };
    for (let k = 0; k < pts.length - 1; k++) {
      const rA = rings[k], rB = rings[k + 1];
      const aTip = pts[k][2] <= 1e-5 && pts[k][3] <= 1e-5;
      const bTip = pts[k + 1][2] <= 1e-5 && pts[k + 1][3] <= 1e-5;
      const va = k / (pts.length - 1), vb = (k + 1) / (pts.length - 1);
      for (let i = 0; i < 4; i++) {
        const j = (i + 1) & 3;
        if (!aTip) tri(rA[i], rA[j], rB[i], va, vb);
        if (!bTip) tri(rA[j], rB[j], rB[i], va, vb);
      }
    }
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(p, 3));
    g.setAttribute('uv', new THREE.Float32BufferAttribute(u, 2));
    bladeAcc.appendGeo(g);
  };

  const y0 = 0.66 * L, yTip = 0.88 * L, bH = yTip - y0;
  appendDiamond([
    [0.0,       y0,             0.020 * s, 0.020 * s, 0.013 * s],
    [0.005 * s, y0 + bH * 0.16, 0.056 * s, 0.036 * s, 0.012 * s],
    [0.004 * s, y0 + bH * 0.45, 0.042 * s, 0.024 * s, 0.009 * s],
    [0.001 * s, y0 + bH * 0.76, 0.018 * s, 0.012 * s, 0.005 * s],
    [0.0,       yTip,           0.0,       0.0,       0.0],
  ]);

  const hy = 0.652 * L;
  appendBarb([
    [-0.018 * s, hy,             0.021 * s, 0.010 * s],
    [-0.088 * s, hy + 0.085 * s, 0.018 * s, 0.008 * s],
    [-0.155 * s, hy + 0.045 * s, 0.013 * s, 0.006 * s],
    [-0.168 * s, hy - 0.095 * s, 0.0,       0.0],
  ]);

  appendBarb([
    [0.018 * s, hy - 0.01 * s, 0.016 * s, 0.008 * s],
    [0.068 * s, hy + 0.05 * s, 0.010 * s, 0.005 * s],
    [0.105 * s, hy + 0.16 * s, 0.0,       0.0],
  ]);

  return { shaftGeo: shaftAcc.build(), bladeGeo: bladeAcc.build() };
}
function arm(actor, unit) {
  const hand = actor.getObjectByName('RightHand');
  if (!hand) return;
  if (!pikes.has(unit.height)) pikes.set(unit.height, buildArmyPikeGeo(unit.height));
  // Upright dead-center through his closed right gauntlet palm in his first pose,
  // leaning slightly forward; from then on it moves locked to the hand.
  const palm = new THREE.Vector3();
  const child = hand.children.find((c) => c.isBone);
  if (child) {
    hand.getWorldPosition(palm).lerp(child.getWorldPosition(new THREE.Vector3()), 0.5);
  } else {
    palm.set(-0.044, 0.052, 0.010);
    hand.localToWorld(palm);
  }
  const upright = new THREE.Matrix4().makeRotationFromEuler(new THREE.Euler(-0.10, 0.35, 0)).setPosition(palm);
  const localMat = hand.matrixWorld.clone().invert().multiply(upright);
  const { shaftGeo, bladeGeo } = pikes.get(unit.height);
  for (const [geo, mat, name] of [[shaftGeo, pikeWood, 'ArmyPikeShaft'], [bladeGeo, pikeBlade, 'ArmyPikeBlade']]) {
    const part = new THREE.Mesh(geo, mat);
    part.name = name;
    part.matrixAutoUpdate = false;
    part.matrix.copy(localMat);
    part.userData.armySource = mat;
    part.frustumCulled = false;
    hand.add(part);
    part.updateMatrixWorld(true);
  }
}

// A unit with no death clip falls by toppling: its `node` (the rig's root)
// turns over backwards onto the ground in a second, while the clip it is
// given (an idle) goes on underneath.
const toppledBy = new WeakMap();
function toppled(model, clip, node) {
  if (toppledBy.has(model)) return toppledBy.get(model);
  const target = model.scene.getObjectByName(node);
  const base = target.quaternion.clone(), x = new THREE.Vector3(1, 0, 0);
  const times = [0, 0.3, 0.55, 0.75, 0.88, 1, 1.2];
  const angles = [0, 0.08, 0.3, 0.62, 1.0, 1.5, Math.PI / 2];
  const values = angles.flatMap((a) => new THREE.Quaternion().setFromAxisAngle(x, a).multiply(base).toArray());
  const tracks = clip.tracks.filter((track) => !track.name.startsWith(`${node}.`))
    .concat(new THREE.QuaternionKeyframeTrack(`${node}.quaternion`, times, values));
  const fall = new THREE.AnimationClip(`${clip.name}_topple`, 1.2, tracks);
  toppledBy.set(model, fall);
  return fall;
}

/** Poses `mixer` on `clip` at `time`: looped clips wrap, the fall holds its
 *  last frame. */
function play(mixer, clip, loop, time) {
  mixer.stopAllAction();
  const action = mixer.clipAction(clip);
  action.setLoop(loop ? THREE.LoopRepeat : THREE.LoopOnce, Infinity);
  action.clampWhenFinished = !loop;
  action.reset().play();
  mixer.setTime(loop ? time : Math.min(time, clip.duration - 1e-4));
}

/** The walk, and (for a `layout` that acts) as many of his swings and falls
 *  as it holds, as bone matrices, each soldier's mesh space to the army's,
 *  at boneRate frames a second, one after the other. */
function bakeBones(model, unit, layout) {
  const { root, actor, mixer, clips } = stage(model, unit);
  const meshes = [], materials = [];
  actor.traverse(o => { if (o.isMesh) meshes.push(o); });
  // The file's own materials (the staged copy wears painted ones), in the
  // same order: the army paints its own from these.
  for (const mesh of meshes) materials.push(mesh.userData.armySource ?? mesh.material);
  // A rigid part hung on a bone (as in three.js's robot) is a skinned part
  // with one bone of its own: its whole world matrix, frame by frame.
  const count = Math.max(1, ...meshes.map(m => m.isSkinnedMesh ? m.skeleton.bones.length : 1));
  const spans = { walk: null, strike: [], fall: [] };
  const baked = [];
  let total = 0;
  const take = (clip, loop) => {
    const frames = Math.max(2, Math.round(clip.duration * boneRate));
    const span = { start: total, frames, duration: clip.duration, loop, clip };
    total += frames;
    baked.push(span);
    return span;
  };
  spans.walk = take(clips.walk, true);
  if (layout) {
    spans.strike = clips.strike.slice(0, layout.strikes).map((clip) => take(clip, true));
    spans.fall = clips.fall.slice(0, layout.falls).map((clip) => take(clip, false));
  }
  const rows = new Float32Array(meshes.length * total * count * 12);
  const matrix = new THREE.Matrix4();
  for (const span of baked) {
    for (let f = 0; f < span.frames; f++) {
      // A loop's frames divide it evenly; the fall's end on its last frame.
      play(mixer, span.clip, span.loop, span.duration * f / (span.loop ? span.frames : span.frames - 1));
      root.updateMatrixWorld(true);
      meshes.forEach((mesh, k) => {
        const put = (b) => {
          const e = matrix.elements, at = ((k * total + span.start + f) * count + b) * 12;
          rows[at] = e[0]; rows[at + 1] = e[4]; rows[at + 2] = e[8]; rows[at + 3] = e[12];
          rows[at + 4] = e[1]; rows[at + 5] = e[5]; rows[at + 6] = e[9]; rows[at + 7] = e[13];
          rows[at + 8] = e[2]; rows[at + 9] = e[6]; rows[at + 10] = e[10]; rows[at + 11] = e[14];
        };
        if (!mesh.isSkinnedMesh) {
          matrix.copy(mesh.matrixWorld);
          put(0);
          return;
        }
        mesh.skeleton.update();
        for (let b = 0; b < mesh.skeleton.bones.length; b++) {
          matrix.fromArray(mesh.skeleton.boneMatrices, b * 16);
          matrix.premultiply(mesh.bindMatrixInverse).premultiply(mesh.matrixWorld).multiply(mesh.bindMatrix);
          put(b);
        }
      });
    }
  }
  for (const span of baked) delete span.clip;
  return {
    spans, count, rows, frames: total,
    // Each part's bones start at its own block of every frame.
    parts: meshes.map((mesh, k) => ({ geometry: skinnable(mesh, materials[k]), material: materials[k], offset: k * total * count, name: mesh.name })),
  };
}

/** A part's geometry as the army skins it: indexed, and, for a rigid part,
 *  every vertex bound wholly to bone 0 (its own matrix). Banner pike meshes
 *  receive `aClothPin` (0.0 on rigid wood/iron, 0.0->1.0 down hanging cloth). */
function skinnable(mesh, sourceMaterial = mesh.material) {
  const source = mesh.geometry;
  const needsBannerPin = isBannerClothMaterial(sourceMaterial) || isBannerPikeMesh(mesh);
  if (mesh.isSkinnedMesh && source.index && !needsBannerPin) return source;
  const geometry = new THREE.BufferGeometry();
  for (const [name, value] of Object.entries(source.attributes)) geometry.setAttribute(name, value);
  const n = source.attributes.position.count;
  geometry.setIndex(source.index ?? new THREE.BufferAttribute(Uint32Array.from({ length: n }, (_, i) => i), 1));
  if (!mesh.isSkinnedMesh) {
    geometry.setAttribute('skinIndex', new THREE.BufferAttribute(new Uint16Array(n * 4), 4));
    geometry.setAttribute('skinWeight', new THREE.BufferAttribute(new Float32Array(n * 4).map((_, i) => (i % 4 === 0 ? 1 : 0)), 4));
  }
  if (needsBannerPin) attachBannerClothPin(mesh, sourceMaterial, geometry);
  return geometry;
}

/** The pictures' baker. Each unit is shot into one scratch target with a
 *  depth buffer (every pose of the walk, and acting, of each swing and fall,
 *  from every baked direction, laid out as armyLayout's pictureLayout), and
 *  then copied, colour only, into its own layer of the roster's atlases: the
 *  colour, the motion and the shadows. All of a view's poses are one
 *  instanced draw, skinned on the GPU from the unit's baked bones. */
function createBaker(renderer, layout, T, { shadows: withShadows, motion: motionShare, compressed = false, compressAll = false, finish, isMuster = false }) {
  const { width, height, cell, rows: blockRows, cells } = layout;
  const shadowScale = layout.shadowCell / cell;
  const shadowSize = [layout.width * shadowScale, Math.ceil(sunTurns / viewColumns) * layout.blockH * shadowScale];
  const motionSize = [width * motionShare, height * motionShare];
  const sampled = (texture, srgb) => {
    Object.assign(texture, { generateMipmaps: true, minFilter: THREE.LinearMipmapLinearFilter, magFilter: THREE.LinearFilter });
    if (srgb) texture.colorSpace = THREE.SRGBColorSpace;
  };
  // Where the units' pictures are kept, a layer each, with no depth buffer...
  const store = ([w, h], srgb) => {
    const target = new THREE.RenderTarget(w, h, { depth: T, depthBuffer: false });
    sampled(target.texture, srgb);
    target.texture.mipmapsAutoUpdate = false;
    return target;
  };
  // ...and where they are shot, one unit at a time.
  const scratch = ([w, h], srgb) => {
    const target = new THREE.RenderTarget(w, h, { depthBuffer: true });
    sampled(target.texture, srgb);
    return target;
  };
  // Compressed, each unit's colour is read back and encoded on the CPU, and
  // the atlas made once every unit is in. With `compressAll`, motion and shadow
  // are BC3-encoded per unit too so live-baked and prebaked layers stack cleanly.
  const atlas = (compressed || compressAll) ? { texture: null, dispose() { this.texture?.dispose(); } } : store([width, height], true);
  const motion = compressAll ? { texture: null, dispose() { this.texture?.dispose(); } } : store(motionSize, false);
  const layers = [];
  const shadow = withShadows
    ? (compressAll ? { texture: null, dispose() { this.texture?.dispose(); } } : store(shadowSize, false))
    : null;
  const shots = { atlas: scratch([width, height], true), motion: scratch(motionSize, false), shadow: withShadows ? scratch(shadowSize, false) : null };
  // Each mip level of a scratch target into the unit's layer.
  const keep = (from, into, t) => {
    const levels = Math.floor(Math.log2(Math.max(from.width, from.height))) + 1;
    for (let l = 0; l < levels; l++) {
      const region = new THREE.Box2(new THREE.Vector2(0, 0), new THREE.Vector2(Math.max(1, from.width >> l), Math.max(1, from.height >> l)));
      renderer.copyTextureToTexture(from.texture, into.texture, region, new THREE.Vector3(0, 0, t), l, l);
    }
  };

  const scene = new THREE.Scene();
  let bakePmrem = null;
  let bakeEnvRt = null;
  function initMusterLighting() {
    // Bake the neutral exterior rig used by the live crowd. A second
    // blue key and blue rim tinted the middle distance twice after grading.
    const key = new THREE.DirectionalLight(0xe8e6dc, 2.65 * 1.02 / bakeScale);
    key.position.set(-0.42, 0.68, 0.60).normalize().multiplyScalar(50);
    const hemi = new THREE.HemisphereLight(0xb2c0be, 0x585344, 1.12 * 0.78 / bakeScale);
    const rimL = new THREE.DirectionalLight(0xe8e4dc, 1.35 / bakeScale);
    rimL.position.set(180, 280, -450).normalize().multiplyScalar(50);
    scene.add(key, hemi, rimL);
    const envScene = new THREE.Scene();
    envScene.background = new THREE.Color(0x52646e);
    const envDome = new THREE.Mesh(
      new THREE.SphereGeometry(20, 12, 8),
      new THREE.MeshBasicMaterial({ color: 0x94a8b4, side: THREE.BackSide }),
    );
    const envFloor = new THREE.Mesh(
      new THREE.PlaneGeometry(40, 40),
      new THREE.MeshBasicMaterial({ color: 0x26292d, side: THREE.DoubleSide }),
    );
    envFloor.rotation.x = -Math.PI / 2;
    envFloor.position.y = -4;
    envScene.add(envDome, envFloor);
    bakePmrem = new THREE.PMREMGenerator(renderer);
    bakeEnvRt = bakePmrem.fromScene(envScene, 0.04);
    scene.environment = bakeEnvRt.texture;
    scene.environmentIntensity = 0.74 / bakeScale;
  }
  if (!isMuster) {
    const light = new THREE.DirectionalLight(sunColour, sunPower / bakeScale);
    light.position.copy(sun);
    scene.add(light, new THREE.HemisphereLight(sky, earth, skyPower / bakeScale));
  }
  const camera = new THREE.OrthographicCamera(-1, 1, 1, -1, 0.1, 100);
  // What each cell shows: the baked frame of his pose, the frames of the
  // poses either side (what his motion is measured to), whether the unit
  // has the pose at all, and where his body lies in a fall pose.
  const cellFrames = uniformArray(Array.from({ length: cells }, () => new THREE.Vector4()));
  const cellShift = uniformArray(Array.from({ length: cells }, () => new THREE.Vector4()));
  // Per-cell cloth animation state: (phase_curr, phase_next, phase_back, actionCode).
  const cellCloth = uniformArray(Array.from({ length: cells }, () => new THREE.Vector4()));
  const toRight = uniform(new THREE.Vector3()), toUp = uniform(new THREE.Vector3());
  const view = uniform(0), scale = uniform(1), card = uniform(1), motionScale = uniform(1);
  const c = instanceIndex;
  const column = float(c.mod(uint(poseColumns))), row = float(c.div(uint(poseColumns)));
  // Each pose stands in his own cell of the view's block, the block framed
  // by the camera, and draws only inside his cell.
  const across = column.add(0.5 - poseColumns / 2).mul(card), down = float(blockRows / 2 - 0.5).sub(row).mul(card);
  const corner = vec2(view.mod(viewColumns).mul(layout.blockW).add(column.mul(cell)), floor(view.div(viewColumns)).mul(layout.blockH).add(row.mul(cell))).mul(scale);
  const rect = varying(vec4(corner, corner.add(scale.mul(cell))), 'armyBakeCell').setInterpolation('flat', 'either');
  const shown = varying(cellFrames.element(c).w, 'armyBakeShown').setInterpolation('flat', 'either');
  const inside = screenCoordinate.x.greaterThanEqual(rect.x).and(screenCoordinate.y.greaterThanEqual(rect.y))
    .and(screenCoordinate.x.lessThan(rect.z)).and(screenCoordinate.y.lessThan(rect.w)).and(shown.greaterThan(0.5));
  const skin = (kind, part, frame, clothPhase = null, clothAction = null) => {
    const index = attribute('skinIndex', 'uvec4'), weight = attribute('skinWeight', 'vec4');
    const count = uniform(kind.bones.count, 'uint'), offset = uniform(part.offset, 'uint');
    const cloth = part.geometry.userData?.bannerCloth ?? null;
    let point = positionGeometry, normal = normalGeometry, crease = null;
    if (cloth && clothPhase) {
      const clothOut = deformBannerCloth({
        point,
        normal,
        pin: attribute('aClothPin', 'float'),
        cloth,
        bakePhase: clothPhase,
        action: clothAction,
        animPhase: clothPhase,
      });
      point = clothOut.position.toVar();
      normal = clothOut.normal.toVar();
      crease = clothOut.crease;
    }
    const at4 = vec4(point, 1);
    const moved = vec3(0).toVar(), turned = vec3(0).toVar();
    for (const k of ['x', 'y', 'z', 'w']) {
      const base = uint(frame).mul(count).add(index[k]).add(offset).mul(uint(3)).toVar();
      const r0 = kind.boneRows.element(base).toVar(), r1 = kind.boneRows.element(base.add(uint(1))).toVar(), r2 = kind.boneRows.element(base.add(uint(2))).toVar();
      moved.addAssign(vec3(dot(r0, at4), dot(r1, at4), dot(r2, at4)).mul(weight[k]));
      turned.addAssign(vec3(dot(r0.xyz, normal), dot(r1.xyz, normal), dot(r2.xyz, normal)).mul(weight[k]));
    }
    return { moved, turned, crease };
  };
  const placed = (at) => {
    const shift = cellShift.element(c);
    return at.sub(vec3(shift.x, 0, shift.y)).add(toRight.mul(across)).add(toUp.mul(down));
  };
  const onScreen = (d) => vec2(dot(d, toRight), dot(d, toUp)).div(card).mul(motionScale).add(0.5);

  const right = new THREE.Vector3(), up = new THREE.Vector3(), centre = new THREE.Vector3();
  // Each view's direction, from the camera to the soldier as the shader
  // measures it, `turns` round him and `lift` above the ground.
  const towards = (turns, lift) => new THREE.Vector3(Math.sin(turns) * Math.cos(lift), -Math.sin(lift), Math.cos(turns) * Math.cos(lift));
  const looks = elevations.flatMap((lift) => Array.from({ length: azimuths }, (_, a) => towards(2 * Math.PI * a / azimuths, lift)));
  const sunLooks = Array.from({ length: sunTurns }, (_, a) => towards(2 * Math.PI * a / sunTurns, Math.asin(sun.y)));
  const shoot = (target, s, directions) => {
    renderer.setRenderTarget(target);
    renderer.clear();
    target.scissorTest = true;
    scale.value = s;
    directions.forEach((look, v) => {
      camera.up.set(0, 1, 0);
      right.crossVectors(look, camera.up).normalize();
      up.crossVectors(right, look);
      toRight.value.copy(right);
      toUp.value.copy(up);
      view.value = v;
      camera.position.copy(centre).addScaledVector(look, -40);
      camera.lookAt(centre);
      camera.updateMatrixWorld();
      const [x, y] = layout.origin(v, 0, s);
      target.viewport.set(x, y, layout.blockW * s, layout.blockH * s);
      target.scissor.copy(target.viewport);
      // Every pass into a target rebuilds its whole mip chain: once, after the last view.
      target.texture.mipmapsAutoUpdate = v === directions.length - 1;
      renderer.render(scene, camera);
    });
    target.viewport.set(0, 0, target.width, target.height);
    target.scissorTest = false;
  };

  /** Bakes `kind` into layer `t`: resolves to what its pictures need beside
   *  the atlases (how far its motion is scaled, where its body lies in each
   *  fall pose, its tones for the dots, and its shadows' area and box). */
  async function bake(kind, t, onReadback, cacheMuster = false) {
    if (isMuster && !bakeEnvRt) initMusterLighting();
    const { bones, unit } = kind;
    const { cardScale, midY } = impostorCardLayout(unit, isMuster);
    const tall = unit.height, size = tall * cardScale;
    let from = performance.now();
    const standingFall = unit.clips?.fall === 'idle';
    const { plan, standing, fallen } = planCells(bones, layout, isMuster && standingFall);
    // Each pose skinned on the CPU once: where a fallen body lies, and how
    // far the soldier moves from each pose to the next, which sets the
    // motion's scale (8 bits a direction, the largest step just fitting).
    const data = bones.parts.map(({ geometry }) => skinData(geometry));
    const posed = plan.map((p) => p && data.map((d, k) => skinFrame(bones.rows, p.frame * bones.count + bones.parts[k].offset, d, new Float32Array(d.position.length))));
    // In muster mode `fall` is standing `idle` — keep centre at [0, tall*midY, 0]
    // with zero horizontal recentering so idle impostors match 3D soldiers 1:1.
    const falls = [];
    for (let f = 0; f < layout.falls; f++) {
      for (let i = 0; i < fallPoses; i++) {
        const at = posed[layout.fallFrom(f) + i];
        if (standingFall || !at) { falls.push([0, 0]); continue; }
        let minX = Infinity, maxX = -Infinity, minZ = Infinity, maxZ = -Infinity;
        for (const p of at) {
          for (let k = 0; k < p.length; k += 3) {
            minX = Math.min(minX, p[k]); maxX = Math.max(maxX, p[k]);
            minZ = Math.min(minZ, p[k + 2]); maxZ = Math.max(maxZ, p[k + 2]);
          }
        }
        falls.push([(minX + maxX) / 2, (minZ + maxZ) / 2]);
      }
    }
    let farthest = 0;
    plan.forEach((p, i) => {
      if (!p || p.next === i) return;
      for (const other of [posed[p.next], posed[p.back]]) {
        other.forEach((to, k) => {
          const from = posed[i][k];
          for (let n = 0; n < to.length; n++) farthest = Math.max(farthest, Math.abs(to[n] - from[n]) / size);
        });
      }
    });
    if (bones.parts.some((part) => part.geometry.userData?.bannerCloth)) {
      // Reserve headroom for billowing banner cloth motion between adjacent impostor cells.
      farthest = Math.max(farthest, 0.30 / size);
    }
    const scaleOfMotion = 0.49 / Math.max(farthest * Math.sqrt(2), 1e-3);
    plan.forEach((p, i) => {
      cellFrames.array[i].set(p ? p.frame : 0, p ? plan[p.next].frame : 0, p ? plan[p.back].frame : 0, p ? 1 : 0);
      cellCloth.array[i].set(p ? p.phase : 0, p ? p.nextPhase : 0, p ? p.backPhase : 0, p ? p.action : 2);
      const fall = p?.fall;
      cellShift.array[i].set(fall ? falls[fall[0] * fallPoses + fall[1]][0] : 0, fall ? falls[fall[0] * fallPoses + fall[1]][1] : 0, 0, 0);
    });
    from = took('bake on the CPU', from);
    card.value = size;
    motionScale.value = scaleOfMotion;
    centre.set(0, tall * midY, 0);
    Object.assign(camera, { left: -size * poseColumns / 2, right: size * poseColumns / 2, top: size * blockRows / 2, bottom: -size * blockRows / 2 });
    camera.updateProjectionMatrix();

    // One mesh a part: every cell's pose of it at once, painted for the
    // atlas (and the shadows), then for the motion.
    const meshes = bones.parts.map((part) => {
      const geometry = new THREE.BufferGeometry();
      for (const [name, value] of Object.entries(part.geometry.attributes)) geometry.setAttribute(name, value);
      geometry.setIndex(part.geometry.index);
      geometry.setIndirect(new THREE.IndirectStorageBufferAttribute(new Uint32Array([part.geometry.index.count, cells, 0, 0, 0]), 1));
      const frames = cellFrames.element(c);
      const clothState = cellCloth.element(c);
      const hasCloth = Boolean(part.geometry.userData?.bannerCloth);
      const isPikeShaftPart = isMuster && unit.pike && !hasCloth
        && (/pike|spear|banner/i.test(part.name ?? '') || /AshWood|ForgedIron|BannerWood|BannerIron/i.test(part.material?.name ?? ''));
      // Bake-only silhouette reinforcement for thin vertical pike shafts & tattered banner edges:
      // Keep a little over one texel at mip zero. Larger padding was
      // magnified several times over at the near edge of the atlas range.
      const reinforceBakeSilhouette = (moved, turned) => {
        if (!isPikeShaftPart && !(isMuster && hasCloth)) return moved;
        const sideSign = select(dot(turned, toRight).greaterThanEqual(0.0), float(1.0), float(-1.0));
        if (isPikeShaftPart) {
          const boost = smoothstep(float(1.55), float(2.15), moved.y);
          const rLen = max(vec2(turned.x, turned.z).length(), float(1e-4));
          const radialXZ = vec3(turned.x.div(rLen), float(0.0), turned.z.div(rLen));
          return moved.add(radialXZ.mul(0.002).add(toRight.mul(sideSign.mul(0.005))).mul(boost));
        }
        // Support tattered edges by less than a quarter texel.
        return moved.add(toRight.mul(sideSign.mul(0.008)));
      };
      const bent = varyingProperty('vec3', 'armyBakeNormal');
      const bakeCrease = hasCloth ? varyingProperty('float', 'armyBakeCrease') : null;
      const painted = paintUnit(part.material, unit.colour, unit);
      painted.positionNode = Fn(() => {
        const { moved, turned, crease } = skin(kind, part, frames.x, hasCloth ? clothState.x : null, hasCloth ? clothState.w : null);
        bent.assign(turned);
        if (bakeCrease && crease) bakeCrease.assign(crease);
        return placed(reinforceBakeSilhouette(moved, turned));
      })();
      if (bakeCrease) {
        const own = painted.colorNode ?? materialColor;
        painted.colorNode = vec4(own.rgb.mul(float(1.0).add(bakeCrease.mul(0.16))), own.a);
      }
      painted.normalNode = transformNormalToView(normalize(bent));
      if (isMuster && unit.iron && !hasCloth && !isBannerClothMaterial(part.material)
          && !/wood/i.test(part.material?.name ?? '')) {
        // A narrow specular peak disappears when a shoulder spans only a
        // few atlas texels. Integrate a wider lobe into each view and pose,
        // using the skinned metal surface, so mipmaps retain its energy.
        const n = normalize(bent);
        const eye = cross(toRight, toUp);
        const sheen = (light) => {
          const half = normalize(eye.add(normalize(light)));
          const alignment = max(dot(n, half), 0);
          return THREE.TSL.pow(alignment, 48).mul(smoothstep(0, 0.32, dot(n, normalize(light))));
        };
        const sky = sheen(vec3(-0.42, 0.68, 0.60));
        const rim = sheen(vec3(180, 280, -450));
        painted.emissiveNode = vec3(0.86, 0.94, 1.0).mul(sky.add(rim.mul(0.72))).mul(0.44 / bakeScale);
      }
      painted.maskNode = inside;
      const step = varyingProperty('vec4', 'armyBakeStep');
      const moves = new THREE.MeshBasicNodeMaterial({ blending: THREE.NoBlending });
      moves.positionNode = Fn(() => {
        const hereSkin = skin(kind, part, frames.x, hasCloth ? clothState.x : null, hasCloth ? clothState.w : null);
        const nextSkin = skin(kind, part, frames.y, hasCloth ? clothState.y : null, hasCloth ? clothState.w : null);
        const backSkin = skin(kind, part, frames.z, hasCloth ? clothState.z : null, hasCloth ? clothState.w : null);
        const here = reinforceBakeSilhouette(hereSkin.moved, hereSkin.turned).toVar();
        const nextPos = reinforceBakeSilhouette(nextSkin.moved, nextSkin.turned);
        const backPos = reinforceBakeSilhouette(backSkin.moved, backSkin.turned);
        step.assign(vec4(onScreen(nextPos.sub(here)), onScreen(backPos.sub(here))));
        return placed(here);
      })();
      // Its alpha is a number like the rest, not a coverage to blend by.
      moves.outputNode = step;
      moves.maskNode = inside;
      const mesh = new THREE.Mesh(geometry, painted);
      mesh.frustumCulled = false;
      scene.add(mesh);
      return { mesh, painted, moves };
    });
    const clear = renderer.getClearColor(new THREE.Color()), clearAlpha = renderer.getClearAlpha();
    const before = { autoClear: renderer.autoClear, target: renderer.getRenderTarget() };
    renderer.autoClear = false;
    renderer.setClearColor(0, 0);
    shoot(shots.atlas, 1, looks);
    if (!compressed && !compressAll) keep(shots.atlas, atlas, t);
    const bytes = renderer.readRenderTargetPixelsAsync(shots.atlas, 0, 0, width, height);
    // Each pose as the sun sees it, from sunTurns directions round the
    // soldier at the sun's height: his shadow, for a picture. Only its alpha
    // is used.
    let shadowBytes = null;
    if (shadow) {
      shoot(shots.shadow, shadowScale, sunLooks);
      if (!compressAll) keep(shots.shadow, shadow, t);
      shadowBytes = renderer.readRenderTargetPixelsAsync(shots.shadow, 0, 0, shadowSize[0], shadowSize[1]);
      shadowBytes.catch(() => {});
    }
    for (const { mesh, moves } of meshes) mesh.material = moves;
    // No movement off the soldier. (The clear colour is multiplied by its alpha.)
    renderer.setClearColor(new THREE.Color().setRGB(1, 1, 1, THREE.LinearSRGBColorSpace), 0.5);
    shoot(shots.motion, motionShare, looks);
    let motionBytes = null;
    if (compressAll || cacheMuster) {
      motionBytes = renderer.readRenderTargetPixelsAsync(shots.motion, 0, 0, motionSize[0], motionSize[1]);
      if (cacheMuster) motionBytes = motionBytes.catch(() => null);
      else motionBytes.catch(() => {});
    }
    if (!compressAll) keep(shots.motion, motion, t);
    renderer.autoClear = before.autoClear;
    renderer.setRenderTarget(before.target);
    renderer.setClearColor(clear, clearAlpha);
    for (const { mesh, painted, moves } of meshes) {
      scene.remove(mesh);
      painted.dispose();
      moves.dispose();
    }
    from = took('bake shots', from);
    // A worker works out his dots' tones and, compressed, his BC3 levels.
    const [read, motionRead, shadowRead] = await Promise.all([bytes, motionBytes, shadowBytes]);
    // Scratch targets are free once all GPU readbacks have completed.
    onReadback?.();
    const shadowMeta = shadowRead ? shadowsOf(shadowRead, layout, shadowSize[0], size, standing, fallen) : null;
    from = performance.now();
    const payload = {
      rgba: read, layout: layout.options, standing, fallen, encode: compressed || compressAll, cacheMuster,
      ...((compressAll || cacheMuster) && motionRead ? { motionRgba: motionRead, motionSize } : {}),
      ...((compressAll || cacheMuster) && shadowRead ? { shadowRgba: shadowRead, shadowSize } : {}),
    };
    const transfer = [
      read.buffer,
      ...((compressAll || cacheMuster) && motionRead ? [motionRead.buffer] : []),
      ...((compressAll || cacheMuster) && shadowRead ? [shadowRead.buffer] : []),
    ];
    const finished = await finish(payload, transfer);
    took('finishing (spread)', from);
    const { tones } = finished;
    if (compressAll) {
      return {
        motionScale: scaleOfMotion, falls, tones,
        ...(shadowMeta ?? {}),
        colourMipmaps: finished.mipmaps,
        motionMipmaps: finished.motionMipmaps,
        shadowMipmaps: finished.shadowMipmaps,
      };
    }
    if (compressed) layers[t] = finished.mipmaps;
    return {
      ...(cacheMuster && finished.layers ? { layers: finished.layers } : {}),
      motionScale: scaleOfMotion, falls, tones,
      ...(shadowMeta ?? {}),
    };
  }
  const freeBakeEnv = () => {
    if (bakeEnvRt) { bakeEnvRt.dispose(); bakeEnvRt = null; }
    if (bakePmrem) { bakePmrem.dispose(); bakePmrem = null; }
  };
  return {
    atlas, motion, shadow, shadowSize, bake,
    upload(name, texture, t) {
      const target = name === 'colour' ? atlas : name === 'motion' ? motion : shadow;
      keep({ texture, width: target.width, height: target.height }, target, t);
    },
    /** The scratch targets go once every unit is baked; compressed, the
     *  atlas is made of every unit's layer. */
    async done() {
      for (const target of Object.values(shots)) target?.dispose();
      freeBakeEnv();
      if (!compressed) return;
      const mipmaps = layers[0].map(({ data, width: w, height: h }, level) => {
        const all = new Uint8Array(data.length * T);
        layers.forEach((layer, t) => all.set(layer[level].data, t * data.length));
        return { data: all, width: w, height: h };
      });
      layers.length = 0;
      const texture = new THREE.CompressedArrayTexture(mipmaps, width, height, T, THREE.RGBA_S3TC_DXT5_Format, THREE.UnsignedByteType);
      Object.assign(texture, { colorSpace: THREE.SRGBColorSpace, minFilter: THREE.LinearMipmapLinearFilter, magFilter: THREE.LinearFilter, generateMipmaps: false, needsUpdate: true });
      atlas.texture = texture;
    },
    dispose() {
      freeBakeEnv();
      for (const target of [atlas, motion, shadow, ...Object.values(shots)]) target?.dispose();
    },
  };
}

/** Select baked frames and their motion neighbours. Muster uses the fall
 *  slots for a looping idle. Actual falls hold each pose without blending. */
export function planCells(bones, layout, standingFall = false) {
  const plan = new Array(layout.cells).fill(null);
  const looped = (span, from, n, action) => {
    for (let i = 0; i < n; i++) {
      plan[from + i] = {
        frame: span.start + Math.round(span.frames * i / n) % span.frames,
        next: from + (i + 1) % n,
        back: from + (i + n - 1) % n,
        phase: i / n,
        nextPhase: ((i + 1) % n) / n,
        backPhase: ((i + n - 1) % n) / n,
        action,
      };
    }
  };
  looped(bones.spans.walk, 0, poses, 0);
  bones.spans.strike.forEach((span, a) => looped(span, layout.strikeFrom(a), strikePoses, 1));
  bones.spans.fall.forEach((span, f) => {
    const from = layout.fallFrom(f);
    if (standingFall) return looped(span, from, fallPoses, 2);
    for (let i = 0; i < fallPoses; i++) {
      const phase = i / fallPoses;
      plan[from + i] = {
        frame: span.start + Math.round((span.frames - 1) * (i + 1) / fallPoses),
        next: from + i,
        back: from + i,
        fall: [f, i],
        phase,
        nextPhase: phase,
        backPhase: phase,
        action: 2,
      };
    }
  });
  // Dot colour and shadow area share the same samples. Average the idle
  // loop separately from moving poses. A fallen body keeps its last pose.
  const standing = plan.flatMap((p, i) => p && p.action !== 2 ? [i] : []);
  const lastFall = layout.falls ? layout.fallFrom(0) + fallPoses - 1 : null;
  const fallen = standingFall
    ? plan.flatMap((p, i) => p?.action === 2 ? [i] : [])
    : lastFall !== null && plan[lastFall] ? [lastFall] : [];
  return { plan, standing, fallen: fallen.length ? fallen : standing };
}

/** A part's vertices as skinFrame reads them. */
function skinData(geometry) {
  const { position, skinIndex, skinWeight } = geometry.attributes;
  const n = position.count;
  const data = { position: new Float32Array(n * 3), bones: new Uint32Array(n * 4), weights: new Float32Array(n * 4) };
  for (let v = 0; v < n; v++) {
    data.position[v * 3] = position.getX(v); data.position[v * 3 + 1] = position.getY(v); data.position[v * 3 + 2] = position.getZ(v);
    for (let k = 0; k < 4; k++) {
      data.bones[v * 4 + k] = skinIndex.getComponent(v, k);
      data.weights[v * 4 + k] = skinWeight.getComponent(v, k);
    }
  }
  return data;
}

/** From the baked shadows: the ground a soldier's shadow covers, in m², once
 *  standing (his walk and swings) and once fallen (lying still), each
 *  averaged over the sun's directions, which is what a dot adds to the grid;
 *  and the part of the card any shadow touches, from its top left (0 to 1),
 *  with a few texels' margin for the blur of the smaller mip levels: all a
 *  picture's shadow quad needs to cover. */
function shadowsOf(bytes, layout, width, card, standing, fallen) {
  const { shadowCell } = layout, scale = shadowCell / layout.cell, margin = 3;
  const lo = [shadowCell, shadowCell], hi = [0, 0];
  const covered = (v, c) => {
    const [x0, y0] = layout.origin(v, c, scale);
    let sum = 0;
    for (let y = 0; y < shadowCell; y++) {
      for (let x = 0; x < shadowCell; x++) {
        const a = bytes[((y0 + y) * width + x0 + x) * 4 + 3];
        if (!a) continue;
        sum += a / 255;
        lo[0] = Math.min(lo[0], x); lo[1] = Math.min(lo[1], y);
        hi[0] = Math.max(hi[0], x + 1); hi[1] = Math.max(hi[1], y + 1);
      }
    }
    return sum / (shadowCell * shadowCell);
  };
  let up = 0, down = 0;
  for (let v = 0; v < sunTurns; v++) {
    for (let c = 0; c < layout.cells; c++) {
      const share = covered(v, c);
      if (standing.includes(c)) up += share / standing.length;
      if (fallen.includes(c)) down += share / fallen.length;
    }
  }
  // A card's area across the sun's rays covers 1 / sun.y as much ground.
  const area = (share) => share / sunTurns * card * card / sun.y;
  const box = (n, grow) => Math.min(shadowCell, Math.max(0, n + grow)) / shadowCell;
  return {
    shadowArea: [area(up), area(down)],
    shadowBox: { min: lo.map((n) => box(n, -margin)), max: hi.map((n) => box(n, margin)) },
  };
}

/** Extract each unit's mesh parts (geometry + source material) without requiring
 *  animation clips, matching `bakeBones` part ordering for prebaked loads. */
function prepareModelParts(model, unit) {
  const actor = clone(model.scene);
  let hasBuiltInPike = false;
  actor.traverse((o) => { if (o.isMesh && /pike|spear|banner/i.test(o.name)) hasBuiltInPike = true; });
  if (unit.pike && !hasBuiltInPike) {
    actor.updateMatrixWorld(true);
    arm(actor, unit);
  }
  const meshes = [];
  actor.traverse((o) => { if (o.isMesh) meshes.push(o); });
  return meshes.map((mesh) => ({ geometry: skinnable(mesh, mesh.material), material: mesh.material }));
}

/** Stack 1 or more KTX2 CompressedTextures (identical dims/format/mipmaps) into
 *  the `{ texture, dispose }` shape `army.mjs` samples from `baker`. */
function stackCompressedTextures(textures, srgb) {
  const colorSpace = srgb ? THREE.SRGBColorSpace : THREE.NoColorSpace;
  if (textures.length === 1) {
    const tex = textures[0];
    Object.assign(tex, {
      flipY: false,
      colorSpace,
      minFilter: THREE.LinearMipmapLinearFilter,
      magFilter: THREE.LinearFilter,
      generateMipmaps: false,
      needsUpdate: true,
    });
    return { texture: tex, dispose() { tex.dispose(); } };
  }
  const first = textures[0];
  const mipmaps = first.mipmaps.map(({ data, width: w, height: h }, level) => {
    const all = new Uint8Array(data.length * textures.length);
    textures.forEach((tex, t) => all.set(tex.mipmaps[level].data, t * data.length));
    return { data: all, width: w, height: h };
  });
  const arr = new THREE.CompressedArrayTexture(
    mipmaps,
    first.image.width,
    first.image.height,
    textures.length,
    first.format,
    first.type,
  );
  Object.assign(arr, {
    flipY: false,
    colorSpace,
    minFilter: THREE.LinearMipmapLinearFilter,
    magFilter: THREE.LinearFilter,
    generateMipmaps: false,
    needsUpdate: true,
  });
  textures.forEach((tex) => tex.dispose());
  return { texture: arr, dispose() { arr.dispose(); } };
}

/** Stack `T` BC3 mipmap chains (`Array<Array<{ data, width, height }>>`) into a
 *  single `CompressedArrayTexture` (works uniformly for prebaked KTX2 layers
 *  transcoded to BC3 and live-baked BC3 layers). */
function stackBc3Mipmaps(layers, width, height, srgb) {
  const colorSpace = srgb ? THREE.SRGBColorSpace : THREE.NoColorSpace;
  const mipmaps = layers[0].map(({ data, width: w, height: h }, level) => {
    const all = new Uint8Array(data.length * layers.length);
    layers.forEach((chain, t) => all.set(chain[level].data, t * data.length));
    return { data: all, width: w, height: h };
  });
  const arr = new THREE.CompressedArrayTexture(
    mipmaps,
    width,
    height,
    layers.length,
    THREE.RGBA_S3TC_DXT5_Format,
    THREE.UnsignedByteType,
  );
  Object.assign(arr, {
    flipY: false,
    colorSpace,
    minFilter: THREE.LinearMipmapLinearFilter,
    magFilter: THREE.LinearFilter,
    generateMipmaps: false,
    needsUpdate: true,
  });
  return { texture: arr, dispose() { arr.dispose(); } };
}

/** Offline baker entry point (used by `tools/crossing/bake-army-units.mjs`):
 *  runs the exact live `bakeBones`, `simplify`, `splitMeshlets` and `createBaker`
 *  code paths on one unit and returns raw RGBA8 atlases + packed binary bundle. */
export async function bakeUnitForExport(
  renderer,
  loader,
  key,
  unit,
  { shadows = true, cell, shadowCell, strikes, falls, motionShare = 0.5, meshlets = true } = {},
) {
  const [model, clips] = await Promise.all([
    loader.loadAsync(unit.url),
    unit.clipsUrl ? loader.loadAsync(unit.clipsUrl) : null,
  ]);
  if (clips) model.animations = clips.animations;
  const layoutOpts = { acting: true };
  if (cell != null) layoutOpts.cell = cell;
  if (shadowCell != null) layoutOpts.shadowCell = shadowCell;
  if (strikes != null) layoutOpts.strikes = strikes;
  if (falls != null) layoutOpts.falls = falls;
  const layout = pictureLayout(layoutOpts);
  const bones = bakeBones(model, unit, layout);
  const pool = workerPool(new URL('./armyLevelsWorker.mjs', import.meta.url), 2);
  const finish = workerPool(new URL('./armyBakeWorker.mjs', import.meta.url), 2);
  const baker = createBaker(renderer, layout, 1, { shadows, motion: motionShare, compressed: false, finish });
  try {
    const levels = await simplify(bones.parts, pool);
    const split = meshlets ? splitMeshlets(bones, levels) : null;
    const boneRows = storage(new THREE.StorageBufferAttribute(bones.rows, 4), 'vec4', bones.rows.length / 4).toReadOnly();
    const kind = { key, unit, bones, boneRows, levels, ...(split ?? {}) };
    const picturesMeta = await baker.bake(kind, 0);
    await baker.done();
    const colourRgba = await renderer.readRenderTargetPixelsAsync(baker.atlas, 0, 0, layout.width, layout.height);
    const motionW = layout.width * motionShare, motionH = layout.height * motionShare;
    const motionRgba = await renderer.readRenderTargetPixelsAsync(baker.motion, 0, 0, motionW, motionH);
    const shadowW = baker.shadowSize[0], shadowH = baker.shadowSize[1];
    const shadowRgba = shadows && baker.shadow
      ? await renderer.readRenderTargetPixelsAsync(baker.shadow, 0, 0, shadowW, shadowH)
      : null;
    const layoutMeta = {
      boneRate,
      sun: sun.toArray(),
      ...(cell != null ? { cellPx: cell } : {}),
      ...(shadowCell != null ? { shadowCellPx: shadowCell } : {}),
      ...(strikes != null ? { strikes } : {}),
      ...(falls != null ? { falls } : {}),
      ...(motionShare !== 0.5 ? { motionShare } : {}),
    };
    const { manifest, bin } = packPrebakeBundle({
      key,
      unit,
      layoutMeta,
      bones,
      levels,
      split,
      picturesMeta: {
        ...picturesMeta,
        atlasWidth: layout.width,
        atlasHeight: layout.height,
        motionWidth: motionW,
        motionHeight: motionH,
        shadowWidth: shadows ? shadowW : 0,
        shadowHeight: shadows ? shadowH : 0,
      },
    });
    return {
      manifest,
      bin,
      colour: { rgba: colourRgba, width: layout.width, height: layout.height },
      motion: { rgba: motionRgba, width: motionW, height: motionH },
      shadow: shadowRgba ? { rgba: shadowRgba, width: shadowW, height: shadowH } : null,
    };
  } finally {
    pool.close();
    finish.close();
    baker.dispose();
  }
}
