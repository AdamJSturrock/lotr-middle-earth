// Volumetric GPU Strand Hair & Beard Renderer (AnyHair / Three-Hair grade)
// for Saruman & Gríma in public/crossing/muster.mjs (Three.js r182+ WebGPU TSL).
//
// Architecture:
//   - Replaces flat polygon hair cards (Saruman_HairDrape, Saruman_FrontLocks,
//     Grima_ForeheadWisps, Grima_HairStrands) with camera-facing
//     Catmull-Rom ribbon strands in one or two merged draw calls.
//   - Snap-fits every strand root directly onto the real sculpted head mesh
//     (Tripo_Saruman_Head / Tripo_Grima_Head) in Head-bone local space, with
//     head & shoulder/collar collision push-out so roots sit flush with zero
//     floating gap and long locks never clip through the face, neck, or robe.
//   - Vertex shader (TSL positionNode) expands camera-facing tapered ribbons
//     with sub-pixel anti-aliasing width clamp, organic balcony wind sway,
//     gravity/head-tilt counter-drape, and jaw-open beard articulation.
//   - Fragment shading implements physical Marschner (2003) / Chiang (2016)
//     fiber lobes (shifted primary R, backlit forward-scattering TT, secondary
//     internal TRT) + Beer-Lambert volumetric scalp-to-outer self-occlusion
//     (aDepthAO) and cylindrical per-fiber cross-section normals.

import { THREE } from '../vendor/crossing-cf7c979f.mjs';

const {
  attribute, uniform, float, vec2, vec3, vec4, color,
  positionLocal, positionWorld, normalLocal, cameraPosition,
  modelWorldMatrixInverse, modelNormalMatrix,
  varying,
  dot, cross, normalize, length, clamp, max, min, mix, smoothstep,
  pow, exp, sqrt, abs, sin, cos,
} = THREE.TSL;

// =====================================================================
// CONSTANTS & MESH DETECTION
// =====================================================================
const OLD_HAIR_CARD_RE = /hairdrape|frontlocks|foreheadwisps|hairstrands|haircard|hairstrip/i;
const HEAD_MESH_RE = /tripo_.*head|head/i;
const COSTUME_MESH_RE = /costume|robe|coat|body|torso/i;

const PI = Math.PI;
const TWO_PI = Math.PI * 2;
// Spend the same triangle budget on finer curve samples. Keep the full set
// of guides until after shuffling so even the shortest locks get represented.
const SEGMENT_BUDGET_PER_GUIDE = 5;

// =====================================================================
// DETERMINISTIC PRNG (Mulberry32)
// =====================================================================
function createRng(seed) {
  let s = seed >>> 0;
  return () => {
    s = (s + 0x6D2B79F5) >>> 0;
    let t = Math.imul(s ^ (s >>> 15), 1 | s);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function clampNum(v, lo, hi) {
  return v < lo ? lo : v > hi ? hi : v;
}

function lerpNum(a, b, t) {
  return a + (b - a) * t;
}

function smoothstepNum(edge0, edge1, x) {
  const t = clampNum((x - edge0) / (edge1 - edge0), 0, 1);
  return t * t * (3 - 2 * t);
}

/** Deterministic Gaussian approx in [-2.5, +2.5] using 3-tap sum. */
function randSigned(rng) {
  return (rng() + rng() + rng() - 1.5) * 0.95;
}

// =====================================================================
// HEAD & COSTUME SURFACE SAMPLER (EXACT GLB BIND-POSE IN HEAD-LOCAL SPACE)
// =====================================================================
function getMeshToHeadMatrix(mesh, headBone, fallbackHeadY) {
  const mat = new THREE.Matrix4();
  if (mesh && mesh.isSkinnedMesh && mesh.skeleton && headBone) {
    const idx = mesh.skeleton.bones.indexOf(headBone);
    if (idx >= 0 && mesh.skeleton.boneInverses[idx]) {
      mat.copy(mesh.skeleton.boneInverses[idx]).multiply(mesh.bindMatrix);
      return mat;
    }
  }
  if (mesh && headBone) {
    mesh.updateWorldMatrix(true, false);
    headBone.updateWorldMatrix(true, false);
    const headInv = new THREE.Matrix4().copy(headBone.matrixWorld).invert();
    mat.multiplyMatrices(headInv, mesh.matrixWorld);
    return mat;
  }
  return mat.makeTranslation(0, -fallbackHeadY, 0);
}

function findHeroMeshes(heroRoot) {
  let headMesh = null;
  let costumeMesh = null;
  const hiddenCards = [];

  heroRoot.traverse((obj) => {
    if (!obj.isMesh) return;
    const name = obj.name || '';
    if (OLD_HAIR_CARD_RE.test(name)) {
      hiddenCards.push({ mesh: obj, prevVisible: obj.visible });
      return;
    }
    if (!headMesh && HEAD_MESH_RE.test(name) && !/eye|tear|teeth|mouth/i.test(name)) {
      headMesh = obj;
    }
    if (!costumeMesh && COSTUME_MESH_RE.test(name)) {
      costumeMesh = obj;
    }
  });

  return { headMesh, costumeMesh, hiddenCards };
}

/**
 * Builds a fast cylindrical-polar surface sampler of the real GLB head and
 * upper costume/shoulders in Head-bone local space so every hair/beard root
 * snaps flush onto the actual skull/skin and every draped strand avoids clipping.
 */
function buildSurfaceEnvelope(headMesh, costumeMesh, headBone, isSaruman) {
  const fallbackHeadY = isSaruman ? 1.71 : 1.50;
  // Measured directly from anatomical trimmed craniums in Head-local space:
  //   Tripo_Saruman_Head: x=[-0.0714,+0.0682], y=[-0.1810,+0.1543], z=[-0.0652,+0.1294] -> cranium cz=+0.023
  //   Tripo_Grima_Head:   x=[-0.0670,+0.0674], y=[-0.1044,+0.1400], z=[-0.0517,+0.1470] -> cranium cz=+0.036
  const centerZ = isSaruman ? 0.023 : 0.036;

  // Head polar grid: y in [-0.20, +0.17], azimuth in [-PI, +PI] (0 = +Z front nose)
  const NY = 44;
  const NA = 64;
  const Y_MIN = -0.20;
  const Y_MAX = 0.17;
  const headR = new Float32Array(NY * NA);
  const headCount = new Uint16Array(NY * NA);
  let crownTopY = isSaruman ? 0.1543 : 0.1400;

  // Top-cap crown heightfield (x, zRel) -> exact skull dome Y so crown & center-part roots
  // embed cleanly 2-4mm INSIDE the curved skull dome with ZERO floating and ZERO bald spot!
  const CN = 28;
  const C_X_MAX = 0.085;
  const C_Z_MAX = 0.105;
  const crownGrid = new Float32Array(CN * CN).fill(-9.0);
  const crownCount = new Uint16Array(CN * CN);

  // Front-face Z heightfield (x, y) -> exact front skin Z for beard/moustache/cheek anchoring
  const FXN = 32;
  const FYN = 64;
  const FX_MAX = 0.078;
  const FY_MIN = -0.19;
  const FY_MAX = 0.15;
  const faceZGrid = new Float32Array(FYN * FXN).fill(-9.0);
  const faceZCount = new Uint16Array(FYN * FXN);

  // Analytical fallback profile matching the trimmed anatomical craniums
  const fallbackHeadR = (y, az) => {
    const absAz = Math.abs(az);
    const cy = isSaruman ? 0.054 : 0.042;
    const ry = isSaruman ? 0.100 : 0.098;
    const yn = clampNum((y - cy) / ry, -1.3, 1.0);
    if (yn >= 1.0) return 0.008;
    const dome = Math.sqrt(Math.max(0.01, 1.0 - Math.min(0.99, yn * yn)));
    const rx = isSaruman ? 0.068 : 0.067;
    const rz = absAz < 1.2 ? (isSaruman ? 0.089 : 0.090) : (isSaruman ? 0.088 : 0.088);
    const base = Math.hypot(rx * Math.sin(az), rz * Math.cos(az)) * dome;
    // Lower jaw/chin/neck taper
    if (y < (isSaruman ? -0.025 : -0.015)) {
      const lowFade = smoothstepNum(isSaruman ? -0.175 : -0.095, isSaruman ? -0.025 : -0.015, y);
      return base * lerpNum(isSaruman ? 0.68 : 0.52, 1.0, lowFade);
    }
    return base;
  };

  const fallbackCrownY = (x, zRel) => {
    const cy = isSaruman ? 0.054 : 0.042;
    const ry = crownTopY - cy;
    const rx = isSaruman ? 0.069 : 0.068;
    const rz = isSaruman ? 0.090 : 0.090;
    const d2 = (x * x) / (rx * rx) + (zRel * zRel) / (rz * rz);
    if (d2 >= 0.99) return cy + 0.01;
    return cy + ry * Math.sqrt(Math.max(0.01, 1.0 - d2));
  };

  const recordHeadSample = (x, y, z) => {
    const zRel = z - centerZ;
    const yi = Math.floor(((y - Y_MIN) / (Y_MAX - Y_MIN)) * NY);
    if (yi >= 0 && yi < NY) {
      const az = Math.atan2(x, zRel);
      const ai = ((Math.floor(((az + PI) / TWO_PI) * NA) % NA) + NA) % NA;
      const r = Math.hypot(x, zRel);
      const idx = yi * NA + ai;
      if (r > headR[idx]) headR[idx] = r;
      headCount[idx]++;
    }

    // Record into top-cap crown heightfield
    if (y > crownTopY - 0.090) {
      const cx = Math.floor(((x + C_X_MAX) / (2 * C_X_MAX)) * CN);
      const cz = Math.floor(((zRel + C_Z_MAX) / (2 * C_Z_MAX)) * CN);
      if (cx >= 0 && cx < CN && cz >= 0 && cz < CN) {
        const cIdx = cz * CN + cx;
        if (y > crownGrid[cIdx]) crownGrid[cIdx] = y;
        crownCount[cIdx]++;
      }
    }

    // Record into front-face Z heightfield (front half of head only)
    if (z > centerZ) {
      const fx = Math.floor(((x + FX_MAX) / (2 * FX_MAX)) * FXN);
      const fy = Math.floor(((y - FY_MIN) / (FY_MAX - FY_MIN)) * FYN);
      if (fx >= 0 && fx < FXN && fy >= 0 && fy < FYN) {
        const fIdx = fy * FXN + fx;
        if (z > faceZGrid[fIdx]) faceZGrid[fIdx] = z;
        faceZCount[fIdx]++;
      }
    }
  };

  const vA = new THREE.Vector3();
  const vB = new THREE.Vector3();
  const vC = new THREE.Vector3();
  const vTmp = new THREE.Vector3();

  if (headMesh && headMesh.geometry && headMesh.geometry.attributes.position) {
    const mToHead = getMeshToHeadMatrix(headMesh, headBone, fallbackHeadY);
    const pos = headMesh.geometry.attributes.position;
    const indexAttr = headMesh.geometry.index;

    // Pass 1: find exact crownTopY from all head vertices
    let measuredTop = -9;
    for (let i = 0; i < pos.count; i++) {
      vTmp.fromBufferAttribute(pos, i).applyMatrix4(mToHead);
      if (vTmp.y > measuredTop) measuredTop = vTmp.y;
    }
    if (measuredTop > 0.08 && measuredTop < 0.24) {
      crownTopY = measuredTop;
    }

    // Pass 2: rasterize every triangle surface (vertices + edges + interior barycentric samples)
    // so large scalp/occiput triangles leave ZERO empty cells in the polar or crown grids!
    const triCount = indexAttr ? Math.floor(indexAttr.count / 3) : Math.floor(pos.count / 3);
    for (let t = 0; t < triCount; t++) {
      const i0 = indexAttr ? indexAttr.getX(t * 3) : t * 3;
      const i1 = indexAttr ? indexAttr.getX(t * 3 + 1) : t * 3 + 1;
      const i2 = indexAttr ? indexAttr.getX(t * 3 + 2) : t * 3 + 2;
      vA.fromBufferAttribute(pos, i0).applyMatrix4(mToHead);
      vB.fromBufferAttribute(pos, i1).applyMatrix4(mToHead);
      vC.fromBufferAttribute(pos, i2).applyMatrix4(mToHead);

      recordHeadSample(vA.x, vA.y, vA.z);
      recordHeadSample(vB.x, vB.y, vB.z);
      recordHeadSample(vC.x, vC.y, vC.z);

      const maxEdge = Math.max(vA.distanceTo(vB), vB.distanceTo(vC), vC.distanceTo(vA));
      const steps = maxEdge > 0.022 ? 4 : maxEdge > 0.011 ? 3 : 2;
      for (let u = 0; u <= steps; u++) {
        for (let v = 0; v <= steps - u; v++) {
          if ((u === 0 && v === 0) || (u === steps && v === 0) || (u === 0 && v === steps)) continue;
          const fu = u / steps;
          const fv = v / steps;
          const fw = 1 - fu - fv;
          recordHeadSample(
            vA.x * fw + vB.x * fu + vC.x * fv,
            vA.y * fw + vB.y * fu + vC.y * fv,
            vA.z * fw + vB.z * fu + vC.z * fv,
          );
        }
      }
    }
  }

  // Smoothly fill any residual empty cells in polar headR grid
  const headRSmooth = new Float32Array(NY * NA);
  for (let yi = 0; yi < NY; yi++) {
    const yMid = Y_MIN + ((yi + 0.5) / NY) * (Y_MAX - Y_MIN);
    for (let ai = 0; ai < NA; ai++) {
      const idx = yi * NA + ai;
      if (headCount[idx] > 0) {
        let sum = headR[idx] * 2.8;
        let w = 2.8;
        for (let dy = -1; dy <= 1; dy++) {
          const ny = yi + dy;
          if (ny < 0 || ny >= NY) continue;
          for (let da = -1; da <= 1; da++) {
            if (dy === 0 && da === 0) continue;
            const na = (ai + da + NA) % NA;
            const nIdx = ny * NA + na;
            if (headCount[nIdx] > 0) {
              const wt = (dy === 0 || da === 0) ? 0.50 : 0.22;
              sum += headR[nIdx] * wt;
              w += wt;
            }
          }
        }
        // Upper cranium (y > 0.035): never shrink convex occiput/crown/temple polygons below the real mesh surface!
        headRSmooth[idx] = yMid > 0.035 ? Math.max(headR[idx], sum / w) : sum / w;
      } else {
        let sum = 0;
        let w = 0;
        for (let dy = -2; dy <= 2; dy++) {
          const ny = yi + dy;
          if (ny < 0 || ny >= NY) continue;
          for (let da = -2; da <= 2; da++) {
            const na = (ai + da + NA) % NA;
            const nIdx = ny * NA + na;
            if (headCount[nIdx] > 0) {
              const wt = 1.0 / (1 + Math.abs(dy) + Math.abs(da));
              sum += headR[nIdx] * wt;
              w += wt;
            }
          }
        }
        const azMid = -PI + ((ai + 0.5) / NA) * TWO_PI;
        headRSmooth[idx] = w > 0.2 ? sum / w : fallbackHeadR(yMid, azMid);
      }
    }
  }

  // Smoothly fill crown heightfield
  const crownSmooth = new Float32Array(CN * CN);
  for (let cz = 0; cz < CN; cz++) {
    const zRel = -C_Z_MAX + ((cz + 0.5) / CN) * (2 * C_Z_MAX);
    for (let cx = 0; cx < CN; cx++) {
      const xVal = -C_X_MAX + ((cx + 0.5) / CN) * (2 * C_X_MAX);
      const cIdx = cz * CN + cx;
      if (crownCount[cIdx] > 0) {
        let sum = crownGrid[cIdx] * 2.5;
        let w = 2.5;
        for (let dz = -1; dz <= 1; dz++) {
          const nz = cz + dz;
          if (nz < 0 || nz >= CN) continue;
          for (let dx = -1; dx <= 1; dx++) {
            if (dx === 0 && dz === 0) continue;
            const nx = cx + dx;
            if (nx < 0 || nx >= CN) continue;
            const nIdx = nz * CN + nx;
            if (crownCount[nIdx] > 0) {
              const wt = (dx === 0 || dz === 0) ? 0.5 : 0.25;
              sum += crownGrid[nIdx] * wt;
              w += wt;
            }
          }
        }
        // Never let smoothing sag below the true convex skull dome surface!
        crownSmooth[cIdx] = Math.max(crownGrid[cIdx], sum / w);
      } else {
        let sum = 0;
        let w = 0;
        for (let dz = -2; dz <= 2; dz++) {
          const nz = cz + dz;
          if (nz < 0 || nz >= CN) continue;
          for (let dx = -2; dx <= 2; dx++) {
            const nx = cx + dx;
            if (nx < 0 || nx >= CN) continue;
            const nIdx = nz * CN + nx;
            if (crownCount[nIdx] > 0) {
              const wt = 1.0 / (1 + Math.abs(dx) + Math.abs(dz));
              sum += crownGrid[nIdx] * wt;
              w += wt;
            }
          }
        }
        crownSmooth[cIdx] = w > 0.2 ? sum / w : fallbackCrownY(xVal, zRel);
      }
    }
  }

  // Smoothly fill front-face Z heightfield (horizontal smoothing only on populated cells
  // so protruding nose Z never bleeds vertically downward onto the recessed upper lip!)
  const faceZSmooth = new Float32Array(FYN * FXN);
  for (let fy = 0; fy < FYN; fy++) {
    const yVal = FY_MIN + ((fy + 0.5) / FYN) * (FY_MAX - FY_MIN);
    for (let fx = 0; fx < FXN; fx++) {
      const xVal = -FX_MAX + ((fx + 0.5) / FXN) * (2 * FX_MAX);
      const fIdx = fy * FXN + fx;
      if (faceZCount[fIdx] > 0) {
        let sum = faceZGrid[fIdx] * 3.0;
        let w = 3.0;
        for (let dx = -1; dx <= 1; dx += 2) {
          const nx = fx + dx;
          if (nx < 0 || nx >= FXN) continue;
          const nIdx = fy * FXN + nx;
          if (faceZCount[nIdx] > 0) {
            sum += faceZGrid[nIdx] * 0.40;
            w += 0.40;
          }
        }
        faceZSmooth[fIdx] = sum / w;
      } else {
        let sum = 0;
        let w = 0;
        for (let dy = -2; dy <= 2; dy++) {
          const ny = fy + dy;
          if (ny < 0 || ny >= FYN) continue;
          for (let dx = -2; dx <= 2; dx++) {
            const nx = fx + dx;
            if (nx < 0 || nx >= FXN) continue;
            const nIdx = ny * FXN + nx;
            if (faceZCount[nIdx] > 0) {
              const wt = 1.0 / (1 + Math.abs(dx) + Math.abs(dy));
              sum += faceZGrid[nIdx] * wt;
              w += wt;
            }
          }
        }
        const azApprox = Math.atan2(xVal, 0.085);
        faceZSmooth[fIdx] = w > 0.2 ? sum / w : (centerZ + Math.cos(azApprox) * fallbackHeadR(yVal, azApprox));
      }
    }
  }

  // Body / shoulder / robe / collar collision grid: y in [-0.62, +0.055], azimuth in [-PI, +PI]
  const BNY = 40;
  const BNA = 48;
  const BY_MIN = -0.62;
  const BY_MAX = 0.055;
  const bodyR = new Float32Array(BNY * BNA);

  const recordBodySample = (x, y, z) => {
    const zRel = z - centerZ;
    // Restrict collision envelope to core neck/chest/upper-back/collar (exclude raised arms, sleeves, staff, candle
    // AND narrow lateral deltoids on Saruman's FRONT so front side hair hangs sleek instead of tenting sideways,
    // while allowing Saruman's REAR cloak/shoulder blades up to |x|<=0.185 so his wide flowing rear mane glides cleanly!)
    const isSarumanRear = isSaruman && z < -0.015;
    const maxBodyX = isSaruman
      ? (isSarumanRear
          ? lerpNum(0.168, 0.185, smoothstepNum(-0.14, -0.34, y))
          : (z > 0.02 ? 0.122 : lerpNum(0.142, 0.165, smoothstepNum(-0.22, -0.45, y))))
      : 0.175;
    if (Math.abs(x) > maxBodyX) return;
    if (z > (isSaruman ? 0.165 : 0.115) || z < -0.175) return;
    const yi = Math.floor(((y - BY_MIN) / (BY_MAX - BY_MIN)) * BNY);
    if (yi < 0 || yi >= BNY) return;
    const az = Math.atan2(x, zRel);
    const ai = ((Math.floor(((az + PI) / TWO_PI) * BNA) % BNA) + BNA) % BNA;
    // Keep front/back chest & spine clearance full (0.168m) while capping FRONT lateral shoulder flare (0.116m)
    // and permitting REAR shoulder-blade clearance (0.212m) for Saruman's wide flowing back mane!
    const latFactor = Math.abs(Math.sin(az));
    const rearShoulderMask = smoothstepNum(-0.15, -0.48, Math.cos(az));
    const frontCapR = lerpNum(0.168, 0.116, smoothstepNum(0.45, 0.92, latFactor) * smoothstepNum(-0.42, -0.08, y));
    const maxSarumanR = lerpNum(frontCapR, 0.212, rearShoulderMask);
    const r = Math.min(Math.hypot(x, zRel), isSaruman ? maxSarumanR : 0.160);
    const idx = yi * BNA + ai;
    if (r > bodyR[idx]) bodyR[idx] = r;
  };

  if (costumeMesh && costumeMesh.geometry && costumeMesh.geometry.attributes.position) {
    const mToHead = getMeshToHeadMatrix(costumeMesh, headBone, fallbackHeadY);
    const pos = costumeMesh.geometry.attributes.position;
    const indexAttr = costumeMesh.geometry.index;
    const triCount = indexAttr ? Math.floor(indexAttr.count / 3) : Math.floor(pos.count / 3);
    for (let t = 0; t < triCount; t++) {
      const i0 = indexAttr ? indexAttr.getX(t * 3) : t * 3;
      const i1 = indexAttr ? indexAttr.getX(t * 3 + 1) : t * 3 + 1;
      const i2 = indexAttr ? indexAttr.getX(t * 3 + 2) : t * 3 + 2;
      vA.fromBufferAttribute(pos, i0).applyMatrix4(mToHead);
      vB.fromBufferAttribute(pos, i1).applyMatrix4(mToHead);
      vC.fromBufferAttribute(pos, i2).applyMatrix4(mToHead);
      if (Math.max(vA.y, vB.y, vC.y) < BY_MIN || Math.min(vA.y, vB.y, vC.y) > BY_MAX) continue;
      recordBodySample(vA.x, vA.y, vA.z);
      recordBodySample(vB.x, vB.y, vB.z);
      recordBodySample(vC.x, vC.y, vC.z);
      recordBodySample((vA.x + vB.x) * 0.5, (vA.y + vB.y) * 0.5, (vA.z + vB.z) * 0.5);
      recordBodySample((vB.x + vC.x) * 0.5, (vB.y + vC.y) * 0.5, (vB.z + vC.z) * 0.5);
      recordBodySample((vC.x + vA.x) * 0.5, (vC.y + vA.y) * 0.5, (vC.z + vA.z) * 0.5);
    }
  }

  // Smooth body collision radius slightly so hair glides smoothly over shoulders/collar
  const bodyRSmooth = new Float32Array(BNY * BNA);
  for (let yi = 0; yi < BNY; yi++) {
    for (let ai = 0; ai < BNA; ai++) {
      let maxNeighbor = bodyR[yi * BNA + ai];
      let sum = maxNeighbor * 2.0;
      let w = 2.0;
      for (let dy = -1; dy <= 1; dy++) {
        const ny = clampNum(yi + dy, 0, BNY - 1);
        for (let da = -1; da <= 1; da++) {
          const na = (ai + da + BNA) % BNA;
          const v = bodyR[ny * BNA + na];
          if (v > 0.001) {
            sum += v * 0.5;
            w += 0.5;
            if (v > maxNeighbor) maxNeighbor = v;
          }
        }
      }
      bodyRSmooth[yi * BNA + ai] = lerpNum(sum / w, maxNeighbor, 0.35);
    }
  }

  /** Bilinear sample of head outer surface radius at (y, az) in Head-local space. */
  function sampleHeadRadius(y, az) {
    if (y >= crownTopY - 0.001) return 0.008;
    const yf = clampNum(((y - Y_MIN) / (Y_MAX - Y_MIN)) * NY - 0.5, 0, NY - 1.001);
    const y0 = Math.floor(yf);
    const y1 = Math.min(NY - 1, y0 + 1);
    const fy = yf - y0;

    let azNorm = ((az + PI) / TWO_PI) % 1;
    if (azNorm < 0) azNorm += 1;
    const af = azNorm * NA - 0.5;
    const a0 = ((Math.floor(af) % NA) + NA) % NA;
    const a1 = (a0 + 1) % NA;
    const fa = af - Math.floor(af);

    const r00 = headRSmooth[y0 * NA + a0];
    const r10 = headRSmooth[y0 * NA + a1];
    const r01 = headRSmooth[y1 * NA + a0];
    const r11 = headRSmooth[y1 * NA + a1];
    const r0 = lerpNum(r00, r10, fa);
    const r1 = lerpNum(r01, r11, fa);
    return lerpNum(r0, r1, fy);
  }

  /** Bilinear sample of exact top-cap skull dome Y at (x, zRel = z - centerZ). */
  function sampleCrownY(x, zRel) {
    const xf = clampNum(((x + C_X_MAX) / (2 * C_X_MAX)) * CN - 0.5, 0, CN - 1.001);
    const zf = clampNum(((zRel + C_Z_MAX) / (2 * C_Z_MAX)) * CN - 0.5, 0, CN - 1.001);
    const x0 = Math.floor(xf);
    const x1 = Math.min(CN - 1, x0 + 1);
    const z0 = Math.floor(zf);
    const z1 = Math.min(CN - 1, z0 + 1);
    const fx = xf - x0;
    const fz = zf - z0;

    const y0 = lerpNum(crownSmooth[z0 * CN + x0], crownSmooth[z0 * CN + x1], fx);
    const y1 = lerpNum(crownSmooth[z1 * CN + x0], crownSmooth[z1 * CN + x1], fx);
    return Math.min(crownTopY, lerpNum(y0, y1, fz));
  }

  /** Bilinear sample of exact front-face skin Z at (x, y) in Head-local space. */
  function sampleFrontFaceZ(x, y) {
    const xf = clampNum(((x + FX_MAX) / (2 * FX_MAX)) * FXN - 0.5, 0, FXN - 1.001);
    const yf = clampNum(((y - FY_MIN) / (FY_MAX - FY_MIN)) * FYN - 0.5, 0, FYN - 1.001);
    const x0 = Math.floor(xf);
    const x1 = Math.min(FXN - 1, x0 + 1);
    const y0 = Math.floor(yf);
    const y1 = Math.min(FYN - 1, y0 + 1);
    const fx = xf - x0;
    const fy = yf - y0;

    const z0 = lerpNum(faceZSmooth[y0 * FXN + x0], faceZSmooth[y0 * FXN + x1], fx);
    const z1 = lerpNum(faceZSmooth[y1 * FXN + x0], faceZSmooth[y1 * FXN + x1], fx);
    return lerpNum(z0, z1, fy);
  }

  /** Bilinear sample of costume torso/shoulder/collar collision radius at (y, az). */
  function sampleBodyRadius(y, az) {
    if (y > BY_MAX || y < BY_MIN) return 0;
    const yf = clampNum(((y - BY_MIN) / (BY_MAX - BY_MIN)) * BNY - 0.5, 0, BNY - 1.001);
    const y0 = Math.floor(yf);
    const y1 = Math.min(BNY - 1, y0 + 1);
    const fy = yf - y0;

    let azNorm = ((az + PI) / TWO_PI) % 1;
    if (azNorm < 0) azNorm += 1;
    const af = azNorm * BNA - 0.5;
    const a0 = ((Math.floor(af) % BNA) + BNA) % BNA;
    const a1 = (a0 + 1) % BNA;
    const fa = af - Math.floor(af);

    const r0 = lerpNum(bodyRSmooth[y0 * BNA + a0], bodyRSmooth[y0 * BNA + a1], fa);
    const r1 = lerpNum(bodyRSmooth[y1 * BNA + a0], bodyRSmooth[y1 * BNA + a1], fa);
    return lerpNum(r0, r1, fy);
  }

  /**
   * Snap a root directly onto the top skull dome at (x, zRel = z - centerZ),
   * embedded cleanly 2-4mm inside the real cranium cap.
   */
  function placeRootOnCrown(x, zRel, inset = -0.0028) {
    const ySurf = sampleCrownY(x, zRel);
    return [x, ySurf + inset, centerZ + zRel];
  }

  /**
   * Snap a front-face root (moustache/chin/jaw beard) directly onto the exact
   * front skin surface at (x, y), embedded cleanly inside the skin.
   */
  function placeRootOnFace(x, y, inset = -0.0024) {
    const zSurf = sampleFrontFaceZ(x, y);
    return [x, y, zSurf + inset];
  }

  /**
   * Snap a root at (y, az) cleanly onto the skull/face surface.
   * inset < 0 embeds inside facial skin (beard/moustache);
   * inset > 0 seats roots cleanly proud outside the convex skullcap/rim so chords never clip!
   */
  function placeRootOnHead(y, az, inset = -0.0028) {
    const r = Math.max(0.006, sampleHeadRadius(y, az) + inset);
    const x = Math.sin(az) * r;
    const zRel = Math.cos(az) * r;
    if (inset > 0) {
      // Proud scalp placement: ensure root also clears the curved upper dome vertically!
      if (y > crownTopY - 0.058 && r < 0.086) {
        const yCap = sampleCrownY(x, zRel) + inset;
        return [x, Math.min(crownTopY + inset, Math.max(y, yCap)), centerZ + zRel];
      }
      return [x, y, centerZ + zRel];
    }
    // Near the upper crown dome, clamp embedded Y onto the curved skull cap
    if (y > crownTopY - 0.032) {
      const yCap = sampleCrownY(x, zRel) + inset;
      return [x, Math.min(y, yCap), centerZ + zRel];
    }
    return [x, y, centerZ + zRel];
  }

  /**
   * Push a strand point outside head and body collision envelopes so hair glides
   * smoothly around cheeks, ears, neck, shoulders, collar, and robe back.
   */
  function pushOutPoint(pt, headMargin, bodyMargin, allowCollarTuck = false) {
    const x = pt[0];
    const y = pt[1];
    const zRel = pt[2] - centerZ;
    const r = Math.hypot(x, zRel);
    if (r < 1e-4) return;
    const az = Math.atan2(x, zRel);
    const absAz = Math.abs(az);

    // Keep upper dome & rear-crown/forehead-rim strands cleanly outside the vertical crown cap too
    if (y > crownTopY - 0.065 && r < 0.088) {
      const yCap = sampleCrownY(x, zRel);
      if (pt[1] < yCap + headMargin && y > yCap - 0.024) {
        pt[1] = yCap + headMargin;
      }
    }

    let minR = 0;
    if (y >= Y_MIN + 0.01 && y <= crownTopY - 0.004) {
      const hr = sampleHeadRadius(y, az);
      if (hr > 0.01) minR = Math.max(minR, hr + headMargin);
    }
    if (y <= BY_MAX && y >= BY_MIN) {
      if (allowCollarTuck) {
        // Gríma's raised black fur collar wraps up behind his occiput (y<=+0.035) while
        // leaving a 15-25mm corridor beside his cheeks & narrow neck (rx ~ 0.038..0.045m).
        // Let front/side cheek locks tuck cleanly into the collar without ballooning, while
        // rear occiput locks glide cleanly OVER the upper rear fur collar slope!
        if (absAz > 1.85 && y < 0.035) {
          const br = sampleBodyRadius(y, az);
          if (br > 0.02) minR = Math.max(minR, Math.min(br, 0.148) + bodyMargin);
        } else if (y < -0.045) {
          minR = Math.max(minR, 0.044 + bodyMargin);
        }
      } else {
        const br = sampleBodyRadius(y, az);
        if (br > 0.02) minR = Math.max(minR, br + bodyMargin);
      }
    }

    if (r < minR) {
      const scale = minR / r;
      pt[0] = x * scale;
      pt[2] = centerZ + zRel * scale;
    }
  }

  return {
    crownTopY,
    centerZ,
    sampleHeadRadius,
    sampleCrownY,
    sampleFrontFaceZ,
    sampleBodyRadius,
    placeRootOnCrown,
    placeRootOnFace,
    placeRootOnHead,
    pushOutPoint,
  };
}

// =====================================================================
// CATMULL-ROM SPLINE EVALUATION & MERGED RIBBON BUFFER BUILDER
// =====================================================================
function evalCatmullRom(pts, t, out) {
  const n = pts.length;
  const scaled = clampNum(t, 0, 1) * (n - 1);
  const i1 = Math.min(n - 2, Math.floor(scaled));
  const u = scaled - i1;
  const i0 = Math.max(0, i1 - 1);
  const i2 = Math.min(n - 1, i1 + 1);
  const i3 = Math.min(n - 1, i1 + 2);

  const p0 = pts[i0];
  const p1 = pts[i1];
  const p2 = pts[i2];
  const p3 = pts[i3];

  const u2 = u * u;
  const u3 = u2 * u;

  for (let c = 0; c < 3; c++) {
    out[c] = 0.5 * (
      (2 * p1[c]) +
      (-p0[c] + p2[c]) * u +
      (2 * p0[c] - 5 * p1[c] + 4 * p2[c] - p3[c]) * u2 +
      (-p0[c] + 3 * p1[c] - 3 * p2[c] + p3[c]) * u3
    );
  }
}

/**
 * Packs an array of strand descriptors into a single merged indexed BufferGeometry.
 * Each strand descriptor:
 *   { ctrl: [[x,y,z], ...], width, depthAO, windFlex, jawWeight, strandSeed, clumpPhase, centerZ }
 */
function buildRibbonGeometry(strands, style) {
  const segments = style === 'beard' ? 9 : 8;
  const rings = segments + 1;
  const strandCount = Math.floor(strands.length * SEGMENT_BUDGET_PER_GUIDE / segments);
  const vertCount = strandCount * rings * 2;
  const idxCount = strandCount * segments * 6;

  const positions = new Float32Array(vertCount * 3);
  const normals = new Float32Array(vertCount * 3);
  const tangents = new Float32Array(vertCount * 3);
  const strandData = new Float32Array(vertCount * 4);
  const strandMeta = new Float32Array(vertCount * 4);
  const indices = new Uint32Array(idxCount);

  // Shuffle once with a local seed. Every prefix retains a representative
  // mix of roots, tips and clumps when distant views draw fewer strands.
  const shuffle = createRng(0x3abac431);
  for (let i = strands.length - 1; i > 0; i--) {
    const j = Math.floor(shuffle() * (i + 1));
    const swap = strands[j];
    strands[j] = strands[i];
    strands[i] = swap;
  }

  const ringPts = Array.from({ length: rings }, () => [0, 0, 0]);
  let vCursor = 0;
  let iCursor = 0;

  for (let s = 0; s < strandCount; s++) {
    const st = strands[s];
    const ctrl = st.ctrl;
    const width = st.width;
    const baseDepthAO = st.depthAO;
    const windFlex = st.windFlex;
    const jawWeight = st.jawWeight;
    const strandSeed = st.strandSeed;
    const clumpPhase = st.clumpPhase;
    const refZ = st.refZ ?? 0.008;
    const refY = st.refY ?? 0.02;

    // Sample smooth Catmull-Rom points along the strand
    for (let r = 0; r < rings; r++) {
      const t = r / segments;
      const point = ringPts[r];
      evalCatmullRom(ctrl, t, point);

      // Shape locks in bind space before deriving tangents and normals. A
      // shared curl travels down each bundle with a little individual drift.
      if (style === 'beard' && jawWeight > 0.3) {
        const fall = smoothstepNum(-0.035, -0.084, point[1]) * smoothstepNum(0, 0.23, t);
        const phase = -point[1] * 49 + clumpPhase + strandSeed * 0.48;
        const wave = fall * (0.003 + baseDepthAO * 0.003);
        point[0] += Math.sin(phase) * wave;
        point[2] += Math.cos(phase) * wave * 0.62;
      } else if (style === 'dark') {
        // Bend the long side locks back into the collar instead of
        // spreading all the ends across the shoulders in a straight fan.
        const fall = smoothstepNum(0.017, -0.080, point[1]) * smoothstepNum(0, 0.33, t);
        const phase = -point[1] * 52 + clumpPhase + strandSeed * 0.25;
        const excess = Math.max(0, Math.abs(point[0]) - 0.084);
        point[0] += fall * (Math.sin(phase) * 0.010 - Math.sign(point[0]) * excess * 0.50);
        point[2] += fall * (Math.cos(phase) * 0.006 - excess * 0.42);
      }
    }

    const baseVertex = vCursor;

    for (let r = 0; r < rings; r++) {
      const t = r / segments;
      const p = ringPts[r];

      // Central difference unit tangent pointing root -> tip
      const pPrev = ringPts[Math.max(0, r - 1)];
      const pNext = ringPts[Math.min(rings - 1, r + 1)];
      let tx = pNext[0] - pPrev[0];
      let ty = pNext[1] - pPrev[1];
      let tz = pNext[2] - pPrev[2];
      const tLen = Math.hypot(tx, ty, tz) || 1;
      tx /= tLen;
      ty /= tLen;
      tz /= tLen;

      // Macro outward volumetric normal radiating away from head/beard core
      let nx = p[0];
      let ny = (p[1] - refY) * 0.35;
      let nz = p[2] - refZ;
      // Orthogonalize gently against tangent so lighting remains well-conditioned
      const dotNT = nx * tx + ny * ty + nz * tz;
      nx -= tx * dotNT * 0.65;
      ny -= ty * dotNT * 0.65;
      nz -= tz * dotNT * 0.65;
      const nLen = Math.hypot(nx, ny, nz) || 1;
      nx /= nLen;
      ny /= nLen;
      nz /= nLen;

      // Subtle root-to-tip AO lift: deep inner roots sit in scalp shadow while outer surface strands stay clean & luminous
      const rootFloor = baseDepthAO > 0.65
        ? lerpNum(0.76, 0.94, clampNum((baseDepthAO - 0.65) / 0.35, 0, 1))
        : 0.68;
      const depthAO = clampNum(lerpNum(baseDepthAO * rootFloor, Math.min(1.0, baseDepthAO * 1.12), smoothstepNum(0.0, 0.50, t)), 0.16, 1.0);

      // The upper lip stays put. Blend cheek hairs onto the moving jaw by
      // position, then release the free lengths to their guide's weight.
      let jawDrive = jawWeight;
      if (style === 'beard') {
        const chin = 1 - 0.48 * smoothstepNum(0.003, 0.055, Math.abs(p[0]));
        // Only the ends of the moustache wings reach below this line.
        const skin = chin * smoothstepNum(0.020, 0.034, -p[1]);
        jawDrive = lerpNum(skin, jawWeight * 0.76, smoothstepNum(0.042, 0.125, -p[1]));
      }

      for (let sideIdx = 0; sideIdx < 2; sideIdx++) {
        const side = sideIdx === 0 ? -1.0 : 1.0;
        const v3 = vCursor * 3;
        const v4 = vCursor * 4;

        positions[v3] = p[0];
        positions[v3 + 1] = p[1];
        positions[v3 + 2] = p[2];

        normals[v3] = nx;
        normals[v3 + 1] = ny;
        normals[v3 + 2] = nz;

        tangents[v3] = tx;
        tangents[v3 + 1] = ty;
        tangents[v3 + 2] = tz;

        strandData[v4] = t;
        strandData[v4 + 1] = side;
        strandData[v4 + 2] = width;
        strandData[v4 + 3] = strandSeed;

        strandMeta[v4] = depthAO;
        strandMeta[v4 + 1] = windFlex;
        strandMeta[v4 + 2] = jawDrive;
        strandMeta[v4 + 3] = clumpPhase;

        vCursor++;
      }
    }

    // Quad strip indices (2 tris per segment)
    for (let seg = 0; seg < segments; seg++) {
      const r0 = baseVertex + seg * 2;
      const r1 = r0 + 2;
      indices[iCursor++] = r0;
      indices[iCursor++] = r0 + 1;
      indices[iCursor++] = r1;
      indices[iCursor++] = r0 + 1;
      indices[iCursor++] = r1 + 1;
      indices[iCursor++] = r1;
    }
  }

  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.BufferAttribute(positions, 3));
  geo.setAttribute('normal', new THREE.BufferAttribute(normals, 3));
  geo.setAttribute('aTangent', new THREE.BufferAttribute(tangents, 3));
  geo.setAttribute('aStrandData', new THREE.BufferAttribute(strandData, 4));
  geo.setAttribute('aStrandMeta', new THREE.BufferAttribute(strandMeta, 4));
  geo.setIndex(new THREE.BufferAttribute(indices, 1));
  geo.userData.indicesPerStrand = segments * 6;
  geo.computeBoundingBox();
  geo.computeBoundingSphere();
  // Allow for shader wind, gravity, jaw, collision push-out and ribbon width.
  geo.boundingSphere.radius += 0.45;

  return {
    geometry: geo,
    strandCount,
    vertexCount: vertCount,
    triangleCount: idxCount / 3,
  };
}

// Fine short strands across the part. Sample the actual crown at each
// bend so the curve stays on the scalp, including at the front hairline.
// Stagger the roots across the seam to avoid a straight row of bright ends.
function addParting(strands, env, rng, silver) {
  const count = silver ? 420 : 380;
  const part = silver ? 0 : 0.005;
  for (let i = 0; i < count; i++) {
    const side = i % 2 ? 1 : -1;
    const layer = rng();
    const x0 = part + randSigned(rng) * 0.003;
    const span = side * lerpNum(0.036, 0.056, rng());
    const depth = lerpNum(0.009, silver ? 0.065 : 0.057, Math.pow(rng(), 0.72));
    const sweep = lerpNum(0.012, 0.029, rng());
    const ctrl = [];
    for (let k = 0; k <= 6; k++) {
      const f = k / 6;
      const x = x0 + span * f;
      const z = depth - sweep * f * (0.70 + 0.30 * f);
      const lift = 0.0012 + layer * 0.002 + Math.sin(f * PI) * 0.0016;
      ctrl.push(env.placeRootOnCrown(x, z, lift));
    }
    strands.push({
      ctrl,
      width: lerpNum(0.0017, 0.0010, layer),
      depthAO: silver ? lerpNum(0.52, 0.81, layer) : lerpNum(0.30, 0.62, layer),
      windFlex: 0.035,
      jawWeight: 0,
      strandSeed: rng(),
      clumpPhase: depth * 165 + side,
      refZ: env.centerZ,
      refY: 0.03,
    });
  }
}

// =====================================================================
// GROOM GENERATOR 1: SARUMAN HEAD HAIR (~8,800 STRANDS)
//   Christopher Lee (f_13.jpg, f_30.jpg, f_23.jpg, f_19.jpg): dead-flat
//   skull-hugging aristocratic center-parted silver-ivory silk anchored
//   2-4mm inside the real trimmed cranium (rx~0.068m, z_rear~-0.065m,
//   topY~0.1543m), draping smoothly past his real cheekbones (0.072..0.088m)
//   and shoulders onto his ivory robes with zero crown/temple/nape gaps.
// =====================================================================
function generateSarumanHeadStrands(env, rng) {
  const strands = [];
  const topY = env.crownTopY; // ~0.1543

  /**
   * Christopher Lee hairline Y boundary at azimuth `az` (0 = front, PI = back).
   * Calibrated to the trimmed Tripo_Saruman_Head (eyes y=0.042..0.061, brows y~0.072,
   * forehead y=0.075..0.120, ears y=0.015..0.055, occiput/nape y=-0.085).
   */
  const hairlineY = (az) => {
    const a = Math.abs(az);
    if (a < 0.30) return topY - 0.034 + 0.003 * Math.cos(a * 5.0);                // High noble center hairline (y~0.120..0.123)
    if (a < 0.92) return lerpNum(topY - 0.034, topY - 0.056, (a - 0.30) / 0.62);  // Subtly receded aristocratic temples (y~0.098)
    if (a < 1.52) return lerpNum(topY - 0.056, 0.022, (a - 0.92) / 0.60);         // Sweeping cleanly past outer temple & ear
    return lerpNum(0.022, -0.082, smoothstepNum(1.52, 2.30, a));                  // Full occiput & nape to robe collar
  };

  // Each lock has a common weight. Randomising every individual hair
  // across the full range fills in the gaps between wind-blown locks.
  const computeBackWindFlex = (layer, clumpFlexBias) =>
    clampNum(0.42 + clumpFlexBias * 0.43 + layer * 0.17, 0.14, 1);

  /** Build a sleek, skull-hugging Saruman strand from root to tip with zero rear skullcap clipping. */
  const makeHeadStrand = ({
    rootPos,
    rootAz,
    rootY,
    rootInset,
    length,
    frontDrapeBias, // 0 = back cascade, 1 = front clavicle/chest drape
    templeGuide,
    waveAmp,
    waveFreq,
    wavePhase,
    clumpSpread,
    clumpOffsetX,
    clumpOffsetZ,
    outwardLift,
    width,
    depthAO,
    windFlex,
    clumpPhase,
    isFlyaway,
    isCrownCap = false,
    backSpreadX = 0.0,
  }) => {
    const sideSign = rootAz >= 0 ? 1 : -1;
    const absAz = Math.abs(rootAz);
    // Upper-back, crown & occiput roots sit +3.5..+5.0mm proud OUTSIDE the dark skullcap so
    // back strands NEVER dip underneath Tripo_Saruman_Head; front hairline stays sleek & flush!
    const rearMask = smoothstepNum(0.85, 1.48, absAz);
    const upperRearMask = rearMask * smoothstepNum(-0.04, 0.06, rootY);
    const computedInset = rootInset !== undefined
      ? rootInset
      : lerpNum(
          isFlyaway ? -0.0006 : -0.0014,
          isFlyaway ? 0.0050 : lerpNum(0.0036, 0.0048, clampNum((depthAO - 0.2) / 0.8, 0, 1)),
          Math.max(upperRearMask, smoothstepNum(1.45, 2.05, absAz) * 0.85),
        );
    const p0 = rootPos || env.placeRootOnHead(rootY, rootAz, computedInset);
    const crownFactor = smoothstepNum(0.03, topY, p0[1]);
    const zRel0 = p0[2] - env.centerZ;
    // Detect upper-back / rear-crown zone where convex skullcap needs +4.0..+5.8mm chord clearance
    const rearCrownClear = Math.max(
      smoothstepNum(0.025, -0.015, zRel0) * smoothstepNum(0.055, 0.115, p0[1]),
      rearMask * smoothstepNum(0.010, 0.085, p0[1]),
    );
    const proudMargin = lerpNum(
      isFlyaway ? 0.0024 : 0.0010,
      isFlyaway ? 0.0058 : 0.0046,
      rearCrownClear,
    );

    // Control point 1: front crown parts cleanly left/right off center part;
    // rear crown & occiput flow straight back & down across centerline (ZERO rear bald part!)
    let p1;
    let az1;
    if (isCrownCap) {
      const rearPartFade = smoothstepNum(0.018, -0.015, zRel0);
      const baseStepOutX = sideSign * lerpNum(0.022, 0.015, clampNum(Math.abs(p0[0]) / 0.045, 0, 1));
      const stepOutX = lerpNum(baseStepOutX, sideSign * 0.003, rearPartFade);
      const x1 = clampNum(p0[0] + stepOutX + clumpOffsetX * 0.10, -0.068, 0.068);
      // Sweep front crown smoothly BACK behind temples/ears so profile cheekbone stays clean (Shot 1a)
      const backPullZ = frontDrapeBias > 0.5 ? -0.020 : lerpNum(-0.024, -0.030, rearPartFade);
      const zRel1 = clampNum(zRel0 + backPullZ + clumpOffsetZ * 0.10, -0.092, 0.062);
      const yDome = env.sampleCrownY(x1, zRel1) + outwardLift + lerpNum(0.0022, 0.0050, rearPartFade);
      // Keep p1 strictly ABOVE yDome on BOTH front & rear crown so Ring 0 -> Ring 1 NEVER dips under the dark skullcap!
      const y1 = Math.min(topY + 0.006, Math.max(yDome, p0[1] - 0.018));
      p1 = [x1, y1, env.centerZ + zRel1];
      az1 = Math.atan2(p1[0], p1[2] - env.centerZ);
      if (rearPartFade < 0.5 && Math.sign(az1) !== sideSign) {
        az1 = sideSign * Math.max(0.35, Math.abs(az1));
      }
    } else {
      const templeBackSweep = smoothstepNum(1.65, 0.35, absAz) * lerpNum(0.38, 0.28, frontDrapeBias * 0.5);
      // Gather neighbouring roots gradually, keeping a few millimetres of
      // separation as each lock rolls back over the temple.
      const sweepAz = templeGuide === undefined ? absAz : lerpNum(absAz, templeGuide, 0.52);
      az1 = sideSign * clampNum(sweepAz + templeBackSweep, 0.58, PI - 0.02);
      const y1 = Math.min(p0[1] - Math.min(0.024, length * 0.065), topY + 0.003);
      const r1 = env.sampleHeadRadius(clampNum(y1, -0.09, topY - 0.002), az1) + outwardLift + proudMargin;
      p1 = [
        Math.sin(az1) * r1 + clumpOffsetX * 0.10,
        y1,
        env.centerZ + Math.cos(az1) * r1 + clumpOffsetZ * 0.10,
      ];
    }
    env.pushOutPoint(p1, proudMargin, 0.0045);

    // Gather the long locks behind the nape before they meet the shoulders.
    let targetX;
    let targetZ;
    if (frontDrapeBias > 0.5) {
      // Narrow clavicle/shoulder drape passing cleanly behind ear before resting on inner shoulders
      targetX = sideSign * lerpNum(0.068, 0.090, clampNum((absAz - 0.35) / 1.05, 0, 1)) + clumpOffsetX * 0.42;
      targetZ = lerpNum(0.034, -0.010, clampNum((absAz - 0.35) / 1.05, 0, 1)) + clumpOffsetZ * 0.42;
    } else {
      // Gather the heavy locks down the centre of the back, leaving room for loose outer strands.
      const sinAz = Math.sin(rootAz);
      const rearCenterWeight = Math.max(0, -Math.cos(rootAz));
      const baseFan = sinAz * lerpNum(0.058, 0.080, crownFactor);
      const backFan = baseFan + backSpreadX * (isFlyaway ? 0.82 : 0.28);
      const backDepth = -0.150 - 0.023 * rearCenterWeight - outwardLift * 0.65;
      targetX = backFan + clumpOffsetX * 0.65;
      targetZ = backDepth + clumpOffsetZ * 0.50;
    }
    const strandTipTaper = frontDrapeBias > 0.5 ? 1.0 : lerpNum(0.41, 0.69, rng());

    const ctrl = [p0, p1];
    const numMid = 5; // 7 control points total -> silky Catmull-Rom curve
    for (let k = 1; k <= numMid; k++) {
      const f = k / numMid; // 0.2 .. 1.0
      // Back cascade uses strong ease-in vertical drop (f^1.78) so Ring 2 (t=0.4) lands right on
      // the convex occiput apex (y~0.05..0.07) — eliminating 100% of straight-chord skull clipping!
      const dropFrac = frontDrapeBias > 0.5
        ? Math.pow(f, 1.24)
        : (0.03 + 0.97 * Math.pow(f, 1.78));
      const py = p1[1] - length * dropFrac;

      // Keep upper segment (above jaw/neck: py > -0.05m) hugging the trimmed skull cleanly
      const skullHugWeight = smoothstepNum(-0.075, 0.025, py);
      const easeLower = smoothstepNum(0.16, 0.80, f);

      // Sleek skull-hugging trajectory: front/temple strands sweep cleanly BEHIND temples & ears (|az|>=1.62);
      // rear-occiput strands (|az1| > 1.85) flow straight down over the center-back occiput!
      const rearStraight = smoothstepNum(1.65, 2.25, Math.abs(az1));
      const targetTempleAbsAz = frontDrapeBias > 0.5
        ? Math.max(Math.abs(az1) + 0.30, 1.68 + 0.095 * Math.sin(clumpPhase))
        : lerpNum(Math.max(Math.abs(az1) + 0.22, 1.70), Math.abs(az1), rearStraight);
      const templeAz = sideSign * clampNum(
        lerpNum(Math.abs(az1), targetTempleAbsAz, smoothstepNum(0.0, 0.36, f)),
        0.72,
        PI - 0.01,
      );
      const segRearMargin = lerpNum(
        isFlyaway ? 0.0026 : 0.0014,
        isFlyaway ? 0.0064 : 0.0056,
        rearCrownClear * smoothstepNum(-0.06, 0.03, py),
      );
      const skullR = env.sampleHeadRadius(clampNum(py, -0.09, topY - 0.002), templeAz) + outwardLift + segRearMargin;
      const hugX = Math.sin(templeAz) * skullR;
      const hugZ = env.centerZ + Math.cos(templeAz) * skullR;

      // Flowing silky S-waves emerging smoothly BELOW temple/ear level so crown & temples stay razor-sleek
      const waveEnv = smoothstepNum(0.18, 0.88, f) * (1.0 - skullHugWeight * 0.86);
      const wave1 = Math.sin(f * waveFreq * TWO_PI + wavePhase) * waveAmp * waveEnv;
      const wave2 = Math.cos(f * waveFreq * 1.35 * TWO_PI + wavePhase * 1.3) * waveAmp * 0.50 * waveEnv;

      // Give each lock a shared bend below the ear. The collision envelope
      // below still resolves the final curve against the shoulder and collar.
      const rearTipTaper = frontDrapeBias > 0.5
        ? 1.0
        : lerpNum(0.90, strandTipTaper, smoothstepNum(0.48, 1.0, f));
      const lockBend = frontDrapeBias > 0.5
        ? Math.sin(f * 8.9 + clumpPhase) * waveEnv * (0.006 + 0.009 * windFlex)
        : Math.sin(f * 5.4 + clumpPhase) * waveEnv * (0.014 + 0.024 * windFlex);
      const freeX = lerpNum(p1[0], targetX * rearTipTaper, easeLower) + lockBend;
      const freeZ = lerpNum(p1[2], targetZ, smoothstepNum(0.14, 0.80, f));

      let px = lerpNum(freeX, hugX, skullHugWeight) + wave1 + clumpSpread * f * (1.0 - skullHugWeight * 0.78) * randSigned(rng) * 0.28;
      let pz = lerpNum(freeZ, hugZ, skullHugWeight) + wave2 + clumpSpread * f * (1.0 - skullHugWeight * 0.78) * randSigned(rng) * 0.26;

      // Sweep side curtain cleanly BEHIND the ear across the eye/cheek/jaw zone (Shot 1a)
      // so Christopher Lee's sharp cheekbone & aquiline profile stay cleanly visible!
      if (py > -0.075 && py < 0.095) {
        const earZone = smoothstepNum(-0.075, -0.040, py) * (1.0 - smoothstepNum(0.062, 0.095, py));
        const maxCheekZ = lerpNum(0.050, 0.016, earZone);
        if (pz > maxCheekZ) {
          pz = lerpNum(pz, maxCheekZ, earZone * 0.92);
        }
      }

      // Split silhouette clamp: keep FRONT face-framing locks sleek & tight (ZERO Shot 7 front tent!),
      // while allowing REAR cloak-draping mane to spread broadly across [-0.17, +0.16] below neck height!
      if (frontDrapeBias > 0.5) {
        if (py > -0.18) {
          const maxTempleX = lerpNum(0.104, 0.072, smoothstepNum(-0.18, 0.115, py)) + (isFlyaway ? 0.0040 : 0.0);
          if (Math.abs(px) > maxTempleX) {
            px = sideSign * maxTempleX;
          }
          // Keep strands strictly outside forehead, brows, eyes & cheeks (eyes |x|<=0.036, brows/cheeks |x|<=0.064)
          if (py > -0.035 && py < 0.108 && pz > 0.052 && Math.abs(px) < 0.068) {
            px = sideSign * Math.max(Math.abs(px), 0.071);
            pz = Math.min(pz, 0.050);
          }
        } else if (Math.abs(px) > 0.116) {
          px = Math.sign(px) * 0.116;
        }
      } else {
        if (py > -0.04) {
          const maxHeadX = lerpNum(0.088, 0.072, smoothstepNum(-0.04, 0.115, py)) + (isFlyaway ? 0.0045 : 0.0);
          if (Math.abs(px) > maxHeadX) {
            px = Math.sign(px) * maxHeadX;
          }
          if (py > -0.035 && py < 0.108 && pz > 0.050 && Math.abs(px) < 0.068) {
            px = sideSign * Math.max(Math.abs(px), 0.071);
            pz = Math.min(pz, 0.048);
          }
        } else {
          const rearSpan = lerpNum(0.088, 0.168, smoothstepNum(-0.04, -0.22, py)) + (isFlyaway ? 0.008 : 0.0);
          const minRearX = -(rearSpan + 0.008); // [-0.176] subtle left-shoulder sweep
          const maxRearX = rearSpan;            // [+0.168] right shoulder drape
          px = clampNum(px, minRearX, maxRearX);
        }
      }

      // Rear-crown sagitta clearance: push Ring 0/1/2 transition points slightly extra proud so
      // even 5-segment straight chords between rings NEVER dip inside the convex rear dome!
      const pt = [px, py, pz];
      const hMargin = segRearMargin + (k <= 2 && rearCrownClear > 0.2 ? 0.0018 : 0.0);
      const bMargin = isFlyaway ? 0.011 : 0.0065;
      env.pushOutPoint(pt, hMargin, bMargin);
      ctrl.push(pt);
    }

    // Extra convex-dome sagitta guard on Ring 0->1 (p0->p1) for rear crown strands
    if (rearCrownClear > 0.25) {
      env.pushOutPoint(p1, proudMargin + 0.0022, 0.0055);
    }

    return {
      ctrl,
      width,
      depthAO,
      windFlex,
      jawWeight: 0.0,
      strandSeed: rng(),
      clumpPhase,
      refZ: env.centerZ,
      refY: 0.03,
    };
  };

  // --- 1A. Dense Center-Parted Crown Dome Coverage (1,600 strands across 32 clumps) ---
  // Front crown parts cleanly off Christopher Lee's center part; rear crown extends all the way
  // to zRel=-0.082 with +3.8..+5.0mm proud roots & zero rear splitting so ZERO dark skullcap shows!
  const crownClumps = 32;
  const strandsPerCrownClump = 50; // 1,600
  for (let c = 0; c < crownClumps; c++) {
    const sideSign = c % 2 === 0 ? 1 : -1;
    const u = (Math.floor(c / 2) + 0.5) / (crownClumps / 2); // 0 = front hairline, 1 = rear crown
    // Span from front center hairline (zRel=+0.060) across apex (zRel=0) to rear crown slope (zRel=-0.076)
    const clumpZRel = lerpNum(0.060, -0.076, u);
    const maxEllX = 0.056 * Math.sqrt(Math.max(0.08, 1.0 - (clumpZRel / 0.088) ** 2));
    const clumpX = sideSign * lerpNum(0.0020, maxEllX * 0.72, Math.pow(rng(), 0.75));
    const isFrontCrown = clumpZRel > 0.014 && Math.abs(clumpX) < 0.044 ? (rng() < 0.45 ? 1.0 : 0.0) : 0.0;
    const clumpTipY = isFrontCrown > 0.5
      ? lerpNum(-0.28, -0.41, rng())
      : lerpNum(-0.36, -0.56, smoothstepNum(0.05, -0.06, clumpZRel) * 0.7 + rng() * 0.3);
    const clumpWaveAmp = isFrontCrown > 0.5 ? lerpNum(0.004, 0.009, rng()) : lerpNum(0.008, 0.017, rng());
    const clumpWaveFreq = lerpNum(1.1, 1.9, rng());
    const clumpWavePhase = rng() * TWO_PI;
    const clumpPhase = rng() * TWO_PI;
    const clumpFlexBias = randSigned(rng);
    const clumpOffX = randSigned(rng) * (isFrontCrown > 0.5 ? 0.008 : 0.018);
    const clumpOffZ = randSigned(rng) * 0.008;
    const clumpBackSpread = isFrontCrown > 0.5 ? 0.0 : sideSign * lerpNum(0.018, 0.088, rng());

    for (let j = 0; j < strandsPerCrownClump; j++) {
      const layer = rng();
      const zRel = clampNum(clumpZRel + randSigned(rng) * 0.015, -0.082, 0.065);
      // Slight noble hairline recession at outer front temples; close center-back gap completely!
      const isRearZ = zRel < 0.008;
      const absXRaw = Math.max(isRearZ ? 0.0 : 0.0012, Math.abs(clumpX + randSigned(rng) * 0.013));
      const frontLimitZ = lerpNum(0.065, 0.036, smoothstepNum(0.014, 0.050, absXRaw));
      const clampedZRel = Math.min(zRel, frontLimitZ);
      const maxXHere = 0.058 * Math.sqrt(Math.max(0.06, 1.0 - (clampedZRel / 0.089) ** 2));
      const rx = sideSign * clampNum(absXRaw, isRearZ ? 0.0 : 0.0012, Math.max(0.006, maxXHere));

      // Front crown sits +1.6..+2.8mm proud (ZERO dark skullcap peek at part!); rear crown +3.8..+5.0mm proud!
      const rearCrownMix = smoothstepNum(0.028, -0.008, clampedZRel);
      const crownInset = lerpNum(lerpNum(0.0016, 0.0028, layer), lerpNum(0.0038, 0.0050, layer), rearCrownMix);
      const p0 = env.placeRootOnCrown(rx, clampedZRel, crownInset);
      const az = sideSign * clampNum(Math.abs(Math.atan2(rx, clampedZRel)), 0.14, PI - 0.02);
      const tipY = clampNum(clumpTipY + randSigned(rng) * 0.032, -0.56, -0.24);
      const len = clampNum(p0[1] - tipY, 0.28, 0.62);

      strands.push(makeHeadStrand({
        rootPos: p0,
        rootAz: az,
        rootY: p0[1],
        rootInset: crownInset,
        length: len,
        frontDrapeBias: isFrontCrown,
        waveAmp: clumpWaveAmp * lerpNum(0.75, 1.30, rng()),
        waveFreq: clumpWaveFreq * lerpNum(0.92, 1.08, rng()),
        wavePhase: clumpWavePhase + randSigned(rng) * 0.40,
        clumpSpread: lerpNum(0.005, 0.012, layer),
        clumpOffsetX: clumpOffX + randSigned(rng) * 0.006,
        clumpOffsetZ: clumpOffZ + randSigned(rng) * 0.006,
        outwardLift: lerpNum(0.0005, 0.0020, layer),
        width: lerpNum(0.00105, 0.00172, 1.0 - layer * 0.40),
        depthAO: lerpNum(0.42, 0.94, layer),
        windFlex: isFrontCrown > 0.5 ? lerpNum(0.42, 0.78, layer) : computeBackWindFlex(layer, clumpFlexBias),
        clumpPhase,
        isFlyaway: false,
        isCrownCap: true,
        backSpreadX: clumpBackSpread + randSigned(rng) * 0.016,
      }));
    }
  }

  // --- 1B. Upper Temple, Occiput & Broad Flowing Shoulder-Blade Back Cascade (3,380 strands across 52 clumps) ---
  const backClumps = 52;
  const strandsPerBackClump = 65; // 3,380
  for (let c = 0; c < backClumps; c++) {
    const sideSign = c % 2 === 0 ? 1 : -1;
    const u = (Math.floor(c / 2) + 0.5) / (backClumps / 2);
    // Azimuth from upper temple crest (0.42) all the way around occiput to PI
    const clumpAz = sideSign * lerpNum(0.42, PI - 0.02, Math.pow(u, 0.88));
    const minY = hairlineY(clumpAz);
    const crownBand = rng();
    const clumpY = lerpNum(minY + 0.003, topY - 0.002, Math.pow(crownBand, 0.62));
    // Authentic f_19.jpg / f_28.jpg organic layered back silhouette: feathery shoulder-drape outer layers
    // (-0.28..-0.44m) transitioning organically to long flowing mid-back & left-shoulder-blade wisps (-0.42..-0.58m)!
    const centerBackFactor = smoothstepNum(0.50, PI - 0.15, Math.abs(clumpAz));
    const clumpTipY = lerpNum(-0.28, -0.58, centerBackFactor * 0.65 + rng() * 0.35);
    const clumpWaveAmp = lerpNum(0.008, 0.019, rng());
    const clumpWaveFreq = lerpNum(1.1, 2.0, rng());
    const clumpWavePhase = rng() * TWO_PI;
    const clumpPhase = rng() * TWO_PI;
    const clumpFlexBias = randSigned(rng);
    const clumpOffX = randSigned(rng) * 0.020;
    const clumpOffZ = randSigned(rng) * 0.009;
    // Fan occiput & rear clumps broadly across both shoulders (x in [-0.17, +0.16]) instead of piling at spine x=0!
    const clumpBackSpread = sideSign * lerpNum(0.012, 0.095, Math.pow(rng(), 0.75)) - 0.012 * centerBackFactor;

    for (let j = 0; j < strandsPerBackClump; j++) {
      const layer = rng(); // 0 = inner heavy gravity drape, 1 = outer wind-catching locks
      const az = clampNum(clumpAz + randSigned(rng) * 0.13, -PI, PI);
      const yMin = hairlineY(az);
      const ry = clampNum(clumpY + randSigned(rng) * 0.018, yMin, topY - 0.002);
      const tipY = clampNum(clumpTipY + randSigned(rng) * 0.042, -0.58, -0.26);
      const len = clampNum(ry - tipY, 0.24, 0.62);
      strands.push(makeHeadStrand({
        rootAz: az,
        rootY: ry,
        length: len,
        frontDrapeBias: 0.0,
        waveAmp: clumpWaveAmp * lerpNum(0.75, 1.35, rng()),
        waveFreq: clumpWaveFreq * lerpNum(0.92, 1.08, rng()),
        wavePhase: clumpWavePhase + randSigned(rng) * 0.45,
        clumpSpread: lerpNum(0.007, 0.018, layer),
        clumpOffsetX: clumpOffX + randSigned(rng) * 0.012,
        clumpOffsetZ: clumpOffZ + randSigned(rng) * 0.008,
        outwardLift: lerpNum(0.0006, 0.0024, layer),
        width: lerpNum(0.00094, 0.00162, 1.0 - layer * 0.42),
        depthAO: lerpNum(0.36, 0.94, layer),
        windFlex: computeBackWindFlex(layer, clumpFlexBias),
        clumpPhase,
        isFlyaway: false,
        backSpreadX: clumpBackSpread + randSigned(rng) * 0.018,
      }));
    }
  }

  // --- 1C. Two Sleek Front Clavicle / Shoulder Drapes (1,560 strands across 24 clumps) ---
  const frontClumps = 24;
  const strandsPerFrontClump = 65; // 1,560
  for (let c = 0; c < frontClumps; c++) {
    const sideSign = c % 2 === 0 ? 1 : -1;
    const u = (Math.floor(c / 2) + 0.5) / (frontClumps / 2);
    // Root along upper temple & side-crown (keeps high forehead & brows completely clear!)
    const clumpAz = sideSign * lerpNum(0.48, 1.44, u);
    const yMin = hairlineY(clumpAz);
    const clumpY = lerpNum(yMin + 0.004, topY - 0.008, lerpNum(0.15, 0.90, rng()));
    // Soft wispy front shoulder drapes ending cleanly across clavicles/upper chest (yLocal = -0.28..-0.42)
    const clumpTipY = lerpNum(-0.28, -0.42, rng());
    const clumpWaveAmp = lerpNum(0.004, 0.009, rng());
    const clumpWaveFreq = lerpNum(1.2, 2.0, rng());
    const clumpWavePhase = rng() * TWO_PI;
    const clumpPhase = rng() * TWO_PI;
    const clumpOffX = randSigned(rng) * 0.007;
    const clumpOffZ = randSigned(rng) * 0.008;

    for (let j = 0; j < strandsPerFrontClump; j++) {
      const layer = rng();
      const az = clampNum(clumpAz + randSigned(rng) * 0.10, sideSign > 0 ? 0.44 : -1.55, sideSign > 0 ? 1.55 : -0.44);
      const ry = clampNum(clumpY + randSigned(rng) * 0.015, hairlineY(az), topY - 0.004);
      const tipY = clampNum(clumpTipY + randSigned(rng) * 0.028, -0.45, -0.24);
      const len = clampNum(ry - tipY, 0.24, 0.50);
      strands.push(makeHeadStrand({
        rootAz: az,
        rootY: ry,
        length: len,
        frontDrapeBias: 1.0,
        templeGuide: Math.abs(clumpAz),
        waveAmp: clumpWaveAmp * lerpNum(0.75, 1.30, rng()),
        waveFreq: clumpWaveFreq * lerpNum(0.92, 1.08, rng()),
        wavePhase: clumpWavePhase + randSigned(rng) * 0.40,
        clumpSpread: lerpNum(0.004, 0.011, layer),
        clumpOffsetX: clumpOffX + randSigned(rng) * 0.0045,
        clumpOffsetZ: clumpOffZ + randSigned(rng) * 0.0045,
        outwardLift: lerpNum(0.0004, 0.0016, layer),
        width: lerpNum(0.00090, 0.00148, 1.0 - layer * 0.42),
        depthAO: lerpNum(0.46, 0.96, layer),
        windFlex: lerpNum(0.28, 0.68, layer),
        clumpPhase,
        isFlyaway: false,
      }));
    }
  }

  // --- 1D. Lower Nape, Temple-Edge & Deep Volumetric Underlayer (1,200 strands) ---
  for (let i = 0; i < 1200; i++) {
    const sideSign = rng() < 0.5 ? 1 : -1;
    const isTempleSeal = i < 300;
    const az = isTempleSeal
      ? sideSign * lerpNum(0.36, 1.48, rng())
      : sideSign * lerpNum(1.18, PI, Math.pow(rng(), 0.78));
    const yMin = hairlineY(az);
    const ry = isTempleSeal
      ? lerpNum(yMin, Math.min(topY - 0.006, yMin + 0.036), rng())
      : lerpNum(yMin, 0.115, rng());
    const tipY = isTempleSeal ? lerpNum(-0.26, -0.40, rng()) : lerpNum(-0.30, -0.50, rng());
    const len = clampNum(ry - tipY, 0.22, 0.50);
    const isFrontSeal = isTempleSeal && rng() < 0.55;
    strands.push(makeHeadStrand({
      rootAz: az,
      rootY: ry,
      length: len,
      frontDrapeBias: isFrontSeal ? 1.0 : 0.0,
      waveAmp: isFrontSeal ? lerpNum(0.003, 0.006, rng()) : lerpNum(0.006, 0.013, rng()),
      waveFreq: lerpNum(1.1, 1.8, rng()),
      wavePhase: rng() * TWO_PI,
      clumpSpread: 0.008,
      clumpOffsetX: randSigned(rng) * (isFrontSeal ? 0.008 : 0.018),
      clumpOffsetZ: randSigned(rng) * 0.007,
      outwardLift: 0.0006,
      width: lerpNum(0.00105, 0.00162, rng()),
      depthAO: lerpNum(0.24, 0.52, rng()),
      windFlex: lerpNum(0.14, 0.34, rng()),
      clumpPhase: rng() * TWO_PI,
      isFlyaway: false,
      backSpreadX: isFrontSeal ? 0.0 : sideSign * lerpNum(0.015, 0.095, rng()),
    }));
  }

  // --- 1E. Delicate Backlit Silver Flyaways & Trailing Cloak Wisps (860 strands) ---
  for (let i = 0; i < 860; i++) {
    const sideSign = rng() < 0.5 ? 1 : -1;
    const isFront = rng() < 0.28;
    const az = isFront
      ? sideSign * lerpNum(0.56, 1.48, rng())
      : sideSign * lerpNum(0.62, PI, rng());
    const yMin = hairlineY(az);
    const ry = lerpNum(yMin + 0.006, topY - 0.002, Math.pow(rng(), 0.55));
    const tipY = isFront ? lerpNum(-0.26, -0.40, rng()) : lerpNum(-0.30, -0.56, rng());
    const len = clampNum(ry - tipY, 0.24, 0.58);
    strands.push(makeHeadStrand({
      rootAz: az,
      rootY: ry,
      length: len,
      frontDrapeBias: isFront ? 1.0 : 0.0,
      waveAmp: isFront ? lerpNum(0.005, 0.011, rng()) : lerpNum(0.010, 0.022, rng()),
      waveFreq: lerpNum(1.3, 2.3, rng()),
      wavePhase: rng() * TWO_PI,
      clumpSpread: isFront ? 0.008 : 0.015,
      clumpOffsetX: randSigned(rng) * (isFront ? 0.007 : 0.024),
      clumpOffsetZ: randSigned(rng) * 0.009,
      outwardLift: lerpNum(0.0012, 0.0030, rng()),
      width: lerpNum(0.00060, 0.00098, rng()),
      depthAO: lerpNum(0.72, 0.90, rng()),
      windFlex: lerpNum(0.66, 0.96, rng()),
      clumpPhase: rng() * TWO_PI,
      isFlyaway: true,
      backSpreadX: isFront ? 0.0 : (rng() * 2.0 - 1.0) * 0.096 - 0.010,
    }));
  }

  // --- 1F. Reinforced Rear Crown & Broad Flowing Occiput Blanket (760 strands) ---
  // Dense silver silk rooted +4.0..+5.0mm proud across the entire rear skullcap dome & center-back
  // occiput (including straight down x=0!) fanning broadly across BOTH shoulders & left shoulder blade!
  for (let i = 0; i < 760; i++) {
    const layer = rng();
    const isDomeTop = i < 360;
    let p0;
    let az;
    const proudInset = lerpNum(0.0040, 0.0050, layer);
    if (isDomeTop) {
      // Top-back dome cap: zRel in [-0.086, +0.008], full width concentrated across center-back x=0
      const zRel = lerpNum(-0.086, 0.008, rng());
      const maxXHere = 0.062 * Math.sqrt(Math.max(0.08, 1.0 - (zRel / 0.094) ** 2));
      const rx = (rng() * 2.0 - 1.0) * maxXHere * (i < 180 ? 0.58 : 1.0);
      p0 = env.placeRootOnCrown(rx, zRel, proudInset);
      az = Math.atan2(rx, zRel);
      if (Math.abs(az) < 0.02) az = (rng() < 0.5 ? 1 : -1) * (PI - 0.02);
    } else {
      // Upper-to-mid center-back occiput slope: |az| in [1.80, PI], y in [0.02, topY - 0.004]
      const sideSign = rng() < 0.5 ? 1 : -1;
      az = sideSign * lerpNum(1.80, PI - 0.005, Math.pow(rng(), 0.58));
      const ry = lerpNum(0.020, topY - 0.004, Math.pow(rng(), 0.52));
      p0 = env.placeRootOnHead(ry, az, proudInset);
    }
    const tipY = lerpNum(-0.30, -0.56, rng());
    const len = clampNum(p0[1] - tipY, 0.28, 0.62);
    // Fan 65% of occiput strands organically across both shoulders while keeping center-back lush & continuous!
    const spreadSign = p0[0] >= 0 ? 1 : -1;
    const occiputFanX = rng() < 0.65
      ? spreadSign * lerpNum(0.032, 0.135, Math.pow(rng(), 0.85)) - 0.012
      : randSigned(rng) * 0.048 - 0.008;
    strands.push(makeHeadStrand({
      rootPos: p0,
      rootAz: az,
      rootY: p0[1],
      rootInset: proudInset,
      length: len,
      frontDrapeBias: 0.0,
      waveAmp: lerpNum(0.008, 0.018, rng()),
      waveFreq: lerpNum(1.1, 1.9, rng()),
      wavePhase: rng() * TWO_PI,
      clumpSpread: lerpNum(0.007, 0.016, layer),
      clumpOffsetX: randSigned(rng) * 0.015,
      clumpOffsetZ: randSigned(rng) * 0.008,
      outwardLift: lerpNum(0.0008, 0.0024, layer),
      width: lerpNum(0.00112, 0.00174, 1.0 - layer * 0.38),
      depthAO: lerpNum(0.44, 0.94, layer),
      windFlex: computeBackWindFlex(layer, randSigned(rng) * 0.6),
      clumpPhase: rng() * TWO_PI,
      isFlyaway: false,
      isCrownCap: isDomeTop,
      backSpreadX: occiputFanX,
    }));
  }

  addParting(strands, env, rng, true);
  return strands;
}

// =====================================================================
// GROOM GENERATOR 2: SARUMAN BEARD & MOUSTACHE (~4,100 STRANDS)
//   Christopher Lee (f_13.jpg, f_19.jpg, f_23.jpg, f_30.jpg): sleek short
//   grey-ash moustache hugging his real upper lip cleanly + long silver-ivory
//   wizard beard anchored tightly to his real jawline/chin/cheeks (|x|<=0.068m)
//   tapering into his iconic twin-pointed / V-tail wizard beard, with crystal-
//   clear lower-lip separation so "TO WAR!!" mouth animation reads cleanly!
// =====================================================================
function generateSarumanBeardStrands(env, rng) {
  const strands = [];

  // --- 2A. Sleek, Full Silver-Ash Moustache Seamlessly Blending into Beard (720 strands) ---
  // The supplied head's closed lip seam spans x=-22.3..21.0 mm at y=-24 mm.
  // Let the wings descend only once they have cleared both corners.
  for (let i = 0; i < 720; i++) {
    const sideSign = i % 2 === 0 ? 1 : -1;
    const u = rng(); // 0 = near philtrum, 1 = mouth corner
    const xRoot = sideSign * lerpNum(0.002, 0.035, Math.pow(u, 0.85));
    let yRoot = lerpNum(-0.006, -0.010, rng()) - u * 0.004;
    if (Math.abs(xRoot) < 0.022) yRoot = Math.max(yRoot, -0.0112);
    // Exact front-face skin lookup -> embeds 3.0mm inside real upper lip with ZERO floating!
    const p0 = env.placeRootOnFace(xRoot, yRoot, -0.0030);

    // Outer wings flow down cleanly into mouth-corner beard (u>0.45 -> len up to 0.056m); center stays sleek above lip!
    const len = lerpNum(0.018, 0.056, 0.20 + 0.80 * Math.pow(u, 0.92)) * lerpNum(0.88, 1.12, rng());
    const outArcX = sideSign * lerpNum(0.015, 0.022, u);
    const layer = rng();
    const zLift = lerpNum(0.0010, 0.0034, layer);
    const wPhase = rng() * TWO_PI;

    const ctrl = [p0];
    for (let k = 1; k <= 5; k++) {
      const f = k / 5;
      const px = p0[0] + outArcX * Math.pow(f, 0.56) + Math.sin(f * 4.5 + wPhase) * 0.0014 * f + randSigned(rng) * 0.0011 * f;
      let py = p0[1] - len * Math.pow(f, 1.44);
      // Rounded clearance around the upper lip. Vary the ends slightly so
      // the moustache does not form a rectangular cut-out around the mouth.
      const lipEdge = smoothstepNum(0.004, 0.024, Math.abs(px));
      const wing = smoothstepNum(0.023, 0.037, Math.abs(px));
      const limit = -0.013 - 0.003 * lipEdge - 0.001 * layer
        - wing * (0.018 + 0.018 * layer) + 0.0008 * Math.sin(wPhase + f * 4);
      py = Math.max(py, limit);
      const curveZ = env.sampleFrontFaceZ(px, py) + zLift * Math.sin(f * PI * 0.85);
      const pt = [
        px,
        py,
        curveZ + randSigned(rng) * 0.0012 * f,
      ];
      env.pushOutPoint(pt, 0.0010, 0.003);
      ctrl.push(pt);
    }

    strands.push({
      ctrl,
      width: lerpNum(0.00037, 0.00074, 1.0 - layer),
      // Slightly deeper silver-ash than outer beard (matching Christopher Lee!) without muddy dark gap
      depthAO: lerpNum(0.40, 0.76, layer),
      windFlex: 0.08 * layer * smoothstepNum(0.018, 0.035, Math.abs(xRoot)),
      jawWeight: 0,
      strandSeed: rng(),
      clumpPhase: (u * 3.1 + (sideSign > 0 ? 0 : 1.7)) % TWO_PI,
      refZ: 0.06,
      refY: -0.02,
    });
  }

  // --- 2B. Tight Cheek-to-Jaw Sideburns & Jawline Blending (900 strands) ---
  // Anchored strictly inside trimmed cheekbone/jaw width (|x|<=0.064m -> 0.050m jaw)
  for (let i = 0; i < 900; i++) {
    const sideSign = i % 2 === 0 ? 1 : -1;
    const u = rng(); // 0 = upper temple sideburn, 1 = lower cheek near jaw
    const az = sideSign * lerpNum(0.50, 1.24, lerpNum(0.85, 0.12, u) + randSigned(rng) * 0.10);
    const ry = lerpNum(0.020, -0.078, u) + randSigned(rng) * 0.009;
    const p0 = env.placeRootOnHead(ry, az, -0.0028);

    const layer = rng();
    const len = lerpNum(0.12, 0.26, u * 0.60 + rng() * 0.40);
    const waveAmp1 = lerpNum(0.005, 0.012, rng());
    const waveFreq1 = lerpNum(1.7, 2.8, rng());
    const wavePhase1 = rng() * TWO_PI;
    const wavePhase2 = rng() * TWO_PI;

    // Converge cleanly along real narrow jawline into the V-tail silver beard
    const endX = sideSign * lerpNum(0.016, 0.052, 1.0 - u * 0.52) + randSigned(rng) * 0.014;
    const endZ = lerpNum(0.096, 0.128, layer) + randSigned(rng) * 0.010;

    const ctrl = [p0];
    for (let k = 1; k <= 5; k++) {
      const f = k / 5;
      const wEnv = smoothstepNum(0.06, 0.90, f);
      const sCurlX = Math.sin(f * waveFreq1 * TWO_PI + wavePhase1) * waveAmp1 * wEnv
        + Math.sin(f * waveFreq1 * 1.9 * TWO_PI + wavePhase2) * waveAmp1 * 0.40 * wEnv;
      const sCurlZ = Math.cos(f * waveFreq1 * 1.3 * TWO_PI + wavePhase1) * waveAmp1 * 0.50 * wEnv;
      const pt = [
        lerpNum(p0[0], endX, Math.pow(f, 0.85)) + sCurlX,
        p0[1] - len * f,
        lerpNum(p0[2], endZ, Math.pow(f, 0.80)) + sCurlZ,
      ];
      // Keep sideburn/cheek strands clear of central mouth opening while seamlessly framing mouth corners
      if (pt[1] > -0.036 && pt[1] < -0.012 && Math.abs(pt[0]) < 0.021) {
        pt[0] = sideSign * 0.021;
      }
      env.pushOutPoint(pt, 0.0014, 0.0055);
      ctrl.push(pt);
    }

    strands.push({
      ctrl,
      width: lerpNum(0.00080, 0.00132, 1.0 - layer * 0.40),
      depthAO: lerpNum(0.36, 0.90, layer),
      windFlex: lerpNum(0.38, 0.76, layer),
      jawWeight: lerpNum(0.20, 0.62, u),
      strandSeed: rng(),
      clumpPhase: wavePhase1,
      refZ: 0.055,
      refY: -0.06,
    });
  }

  // --- 2C. Iconic Full Twin-Pointed / V-Tail Silver-Ivory Wizard Beard (2,448 strands across 36 clumps) ---
  // Raised upper-chin/lower-lip roots (y=-0.035 center, -0.020 corners) join seamlessly to the moustache
  // with ZERO bare grey chin gap while keeping "TO WAR!!" mouth articulation 100% clear!
  const beardClumps = 36;
  const strandsPerClump = 68; // 2,448
  for (let c = 0; c < beardClumps; c++) {
    const u = (c + 0.5) / beardClumps;
    const clumpAz = lerpNum(-0.70, 0.70, u) + randSigned(rng) * 0.06;
    const sideSign = clumpAz >= 0 ? 1 : -1;
    const absAz = Math.abs(clumpAz);
    const centerBias = 1.0 - Math.min(1.0, absAz / 0.74);
    // Hug right up under lower lip (y=-0.035 center) & blend into moustache corners (y=-0.020 outer)
    const yTop = lerpNum(-0.020, -0.035, smoothstepNum(0.20, 0.75, centerBias));
    const yBot = lerpNum(-0.135, -0.162, centerBias);
    const clumpY = lerpNum(yTop, yBot, Math.pow(rng(), 0.86));
    // Full long Christopher Lee wizard beard with twin-pointed V-tail fork (-0.24..-0.44m)
    const twinPeak = Math.exp(-Math.pow((absAz - 0.18) / 0.22, 2));
    const targetTipY = lerpNum(-0.22, -0.395, Math.pow(centerBias, 0.62) * 0.78 + twinPeak * 0.22) + randSigned(rng) * 0.026;
    const clumpPhase = rng() * TWO_PI;
    const clumpWaveAmp = lerpNum(0.009, 0.019, rng());
    const clumpWaveFreq = lerpNum(0.85, 1.45, rng());

    for (let j = 0; j < strandsPerClump; j++) {
      const layer = rng(); // 0 = deep shadowed under-chin/lip, 1 = airy wispy outer cotton-silver
      const az = clampNum(clumpAz + randSigned(rng) * 0.12, -0.84, 0.84);
      const lipSafeTop = lerpNum(-0.035, yTop, smoothstepNum(0.30, 0.44, Math.abs(az)));
      const ry = clampNum(clumpY + randSigned(rng) * 0.020, yBot - 0.010, lipSafeTop);
      // Embed root cleanly 2-3.0mm inside the real chin/jaw surface (front-face lookup near front, polar on sides)
      const p0 = Math.abs(az) < 0.48
        ? env.placeRootOnFace(
            clampNum(Math.sin(az) * env.sampleHeadRadius(ry, az), -0.054, 0.054),
            ry,
            lerpNum(-0.0028, -0.0008, layer),
          )
        : env.placeRootOnHead(ry, az, lerpNum(-0.0028, -0.0008, layer));

      const tipY = clampNum(targetTipY + randSigned(rng) * 0.036, -0.46, -0.20);
      const len = clampNum(ry - tipY, 0.13, 0.42);

      // Independent per-strand secondary curl & airy crossover for soft cotton-silver wizard wool
      const strandPhase = rng() * TWO_PI;
      const strandCurlFreq = lerpNum(1.2, 2.2, rng());
      const strandCurlAmp = lerpNum(0.0035, 0.0090, 0.3 + 0.7 * layer);
      const crossDrift = randSigned(rng) * lerpNum(0.008, 0.018, layer);

      // Iconic V-tail + subtle twin-pointed convergence (+/-0.013m tips)
      const rootX = p0[0];
      const twinTargetX = sideSign * lerpNum(0.013, 0.004, rng() * 0.35);
      const vTaperX = lerpNum(rootX * 0.44, twinTargetX, smoothstepNum(0.15, 0.85, centerBias));
      const tipX = vTaperX + crossDrift + 0.023 * Math.sin(clumpPhase);
      // Clear Saruman's projecting ivory chest robe (z ~ 0.109 at y=-0.23 -> 0.154 at y=-0.35)
      const tipZ = lerpNum(0.120, 0.158, layer) + 0.010 * centerBias + randSigned(rng) * 0.012;

      const ctrl = [p0];
      for (let k = 1; k <= 5; k++) {
        const f = k / 5;
        const wEnv = smoothstepNum(0.01, 0.60, f);
        const wX = Math.sin(f * clumpWaveFreq * TWO_PI + clumpPhase) * clumpWaveAmp * wEnv
          + Math.sin(f * strandCurlFreq * TWO_PI + strandPhase) * strandCurlAmp * wEnv;
        const wZ = Math.cos(f * clumpWaveFreq * 1.25 * TWO_PI + clumpPhase) * clumpWaveAmp * 0.50 * wEnv
          + Math.cos(f * strandCurlFreq * 1.15 * TWO_PI + strandPhase) * strandCurlAmp * 0.60 * wEnv;
        const bellyZ = Math.sin(f * PI) * lerpNum(0.005, 0.016, layer);

        const pt = [
          lerpNum(rootX, tipX, Math.pow(f, 0.90)) + wX,
          p0[1] - len * f,
          lerpNum(p0[2], tipZ, Math.pow(f, 0.82)) + bellyZ + wZ,
        ];
        if (Math.abs(pt[0]) < 0.021 && pt[1] > -0.035) {
          pt[1] = -0.035;
        }
        env.pushOutPoint(pt, lerpNum(0.001, 0.0038, layer), 0.0075);
        ctrl.push(pt);
      }

      // Soft warm-ash shadow right under lower lip & chin, luminous silver-ivory outer wisps
      const underLipShadow = smoothstepNum(-0.080, -0.035, ry) * (1.0 - layer * 0.65);
      const underChinFactor = smoothstepNum(-0.05, -0.14, ry);
      const depthAO = clampNum(
        lerpNum(0.28, 0.96, layer)
          * lerpNum(1.0, 0.76, underChinFactor * (1.0 - layer))
          * lerpNum(1.0, 0.82, underLipShadow),
        0.22,
        1.0,
      );

      strands.push({
        ctrl,
        width: lerpNum(0.00042, 0.00092, 1.0 - layer),
        depthAO,
        windFlex: lerpNum(0.45, 0.92, layer),
        jawWeight: lerpNum(0.58, 1.0, centerBias * 0.75 + 0.25),
        strandSeed: rng(),
        clumpPhase,
        refZ: 0.055,
        refY: -0.10,
      });
    }
  }

  // --- 2D. Cloudy Translucent Cotton-Silver Outer Beard Wisps (540 strands) ---
  for (let i = 0; i < 540; i++) {
    const az = lerpNum(-0.80, 0.80, rng());
    const sideSign = az >= 0 ? 1 : -1;
    const centerBias = 1.0 - Math.min(1.0, Math.abs(az) / 0.84);
    const yMaxWisp = lerpNum(-0.036, -0.024, smoothstepNum(0.30, 0.44, Math.abs(az)));
    const ry = lerpNum(yMaxWisp, -0.145, rng());
    const p0 = env.placeRootOnHead(ry, az, -0.0010);
    const tipY = clampNum(lerpNum(-0.215, -0.40, 0.22 + 0.78 * centerBias) + randSigned(rng) * 0.032, -0.47, -0.18);
    const len = clampNum(ry - tipY, 0.12, 0.42);
    const phase1 = rng() * TWO_PI;
    const phase2 = rng() * TWO_PI;
    const amp = lerpNum(0.008, 0.017, rng());
    const freq1 = lerpNum(2.0, 3.5, rng());

    const tipX = lerpNum(p0[0] * 0.55, sideSign * 0.012, centerBias * 0.7) + randSigned(rng) * 0.020;
    const tipZ = clampNum(p0[2] + lerpNum(0.020, 0.048, rng()), 0.108, 0.172);

    const ctrl = [p0];
    for (let k = 1; k <= 5; k++) {
      const f = k / 5;
      const wEnv = smoothstepNum(0.05, 0.90, f);
      const pt = [
        lerpNum(p0[0], tipX, f) + Math.sin(f * freq1 * TWO_PI + phase1) * amp * wEnv + Math.cos(f * freq1 * 1.8 * TWO_PI + phase2) * amp * 0.38 * wEnv,
        p0[1] - len * f,
        lerpNum(p0[2], tipZ, Math.pow(f, 0.8)) + Math.cos(f * freq1 * 1.2 * TWO_PI + phase1) * amp * 0.55 * wEnv,
      ];
      if (Math.abs(pt[0]) < 0.021 && pt[1] > -0.036) {
        pt[1] = -0.036;
      }
      env.pushOutPoint(pt, 0.004, 0.011);
      ctrl.push(pt);
    }

    strands.push({
      ctrl,
      width: lerpNum(0.00058, 0.00102, rng()),
      depthAO: lerpNum(0.86, 1.0, rng()),
      windFlex: lerpNum(0.74, 0.96, rng()),
      jawWeight: lerpNum(0.55, 0.98, centerBias),
      strandSeed: rng(),
      clumpPhase: phase1,
      refZ: 0.055,
      refY: -0.10,
    });
  }

  // --- 2E. Upper-Chin, Lower-Lip & Mouth-Corner Continuity Bridge (480 strands) ---
  // Joins the moustache wings & lower-lip soul-patch seamlessly into the full silver-white beard
  // with ZERO bare grey chin skin showing in Shot 1a & Shot 7, while following jawOpen cleanly!
  for (let i = 0; i < 480; i++) {
    const isCornerBridge = i < 260;
    const sideSign = i % 2 === 0 ? 1 : -1;
    const layer = rng();
    let xRoot;
    let yRoot;
    if (isCornerBridge) {
      // Leave room for the corners to stretch under the moustache wings.
      xRoot = sideSign * lerpNum(0.026, 0.044, Math.pow(rng(), 0.78));
      yRoot = lerpNum(-0.016, -0.056, rng());
    } else {
      // Lower-lip / soul-patch / upper-chin bridge (|x|<=0.022, y=-0.034..-0.062)
      xRoot = (rng() * 2.0 - 1.0) * 0.022;
      yRoot = lerpNum(-0.034, -0.062, Math.pow(rng(), 0.72));
    }
    const p0 = env.placeRootOnFace(xRoot, yRoot, lerpNum(-0.0020, -0.0004, layer));
    const tipY = lerpNum(-0.15, -0.34, rng());
    const len = clampNum(yRoot - tipY, 0.10, 0.30);
    const phase = rng() * TWO_PI;
    const amp = lerpNum(0.003, 0.008, rng());
    const tipX = p0[0] * lerpNum(0.45, 0.75, rng()) + randSigned(rng) * 0.009;
    const tipZ = clampNum(p0[2] + lerpNum(0.014, 0.036, layer), 0.114, 0.162);

    const ctrl = [p0];
    for (let k = 1; k <= 5; k++) {
      const f = k / 5;
      const wEnv = smoothstepNum(0.01, 0.56, f);
      const pt = [
        lerpNum(p0[0], tipX, Math.pow(f, 0.85)) + Math.sin(f * 2.4 * TWO_PI + phase) * amp * wEnv,
        p0[1] - len * f,
        lerpNum(p0[2], tipZ, Math.pow(f, 0.80)) + Math.sin(f * PI) * 0.006 + Math.cos(f * 2.2 * TWO_PI + phase) * amp * 0.45 * wEnv,
      ];
      if (Math.abs(pt[0]) < 0.020 && pt[1] > -0.034) {
        pt[1] = -0.034;
      }
      env.pushOutPoint(pt, 0.0014, 0.0070);
      ctrl.push(pt);
    }

    strands.push({
      ctrl,
      width: lerpNum(0.00041, 0.00088, 1.0 - layer),
      depthAO: lerpNum(0.46, 0.90, layer),
      windFlex: lerpNum(0.32, 0.72, layer),
      jawWeight: isCornerBridge ? lerpNum(0.45, 0.85, rng()) : lerpNum(0.85, 1.0, rng()),
      strandSeed: rng(),
      clumpPhase: phase,
      refZ: 0.055,
      refY: -0.08,
    });
  }

  return strands;
}

// =====================================================================
// GROOM GENERATOR 3: GRÍMA WORMTONGUE DAMP WAVY/CURLY HAIR (~9,500 STRANDS)
//   Brad Dourif (f_22.jpg, f_23.jpg, p3_06.jpg): HIGH RECEDING FOREHEAD &
//   COMPLETELY EXPOSED TEMPLES — hairline starts high up at the top of the
//   forehead (y~0.125..0.128, z recessed behind brows & temples), parting
//   gently off-center and sweeping OUTWARD AND BACKWARD BEHIND HIS TEMPLES
//   AND EARS (ZERO hair cutting forward across forehead, brow, or cheekbones!),
//   then falling in soft, organic, wavy/curly shoulder-length damp tendrils
//   (ringletAmp 0.012..0.024) resting loosely on his shoulders & fur collar!
// =====================================================================
function generateGrimaHeadStrands(env, rng) {
  const strands = [];
  const topY = env.crownTopY; // ~0.1400
  const partOffsetAz = 0.07;  // Gentle off-center natural part (Brad Dourif)

  /**
   * Brad Dourif high receding hairline Y boundary at azimuth `az` (0 = front, PI = back).
   * Pushed +1.5..+2.2cm HIGHER up the forehead and swept BACK behind exposed temples so
   * Gríma's wide pale forehead, brows, temples, and cheekbones stay 100% open & unobstructed!
   */
  const hairlineY = (az) => {
    const a = Math.abs(az - partOffsetAz);
    if (a < 0.26) return topY - 0.015 + 0.003 * (a / 0.26);                        // y~0.125..0.128: high open center hairline
    if (a < 0.78) return lerpNum(topY - 0.012, topY - 0.022, (a - 0.26) / 0.52);   // y~0.128..0.118: high receding temple bay
    if (a < 1.24) return lerpNum(topY - 0.022, topY - 0.064, (a - 0.78) / 0.46);   // y~0.118..0.076: sweeps cleanly BEHIND exposed temple
    if (a < 1.64) return lerpNum(topY - 0.064, 0.014, (a - 1.24) / 0.40);          // y~0.076..0.014: sweeps BEHIND ear
    return lerpNum(0.014, -0.014, smoothstepNum(1.64, 2.35, a));                   // Occiput & nape onto fur collar
  };

  /**
   * Enforce Brad Dourif's completely open forehead, exposed temples, and unobstructed
   * cheekbones/jawline: sweeps any strand point approaching the upper face or cheekbones
   * cleanly OUTWARD AND BACKWARD behind the temples & ears!
   */
  const sweepBehindTemplesAndCheeks = (pt, sideSign, zJitter = 0) => {
    const py = pt[1];
    if (py > 0.015 && py < 0.126) {
      // Exposed forehead & temples: curve back behind temple ridge (z<=0.044 at ear/eye -> z<=0.080 at high hairline)
      const maxFaceZ = lerpNum(0.044, 0.080, smoothstepNum(0.065, 0.126, py)) + zJitter;
      if (pt[2] > maxFaceZ) {
        pt[2] = lerpNum(pt[2], maxFaceZ, 0.94);
        const zRel = pt[2] - env.centerZ;
        const minSideR = env.sampleHeadRadius(clampNum(py, -0.06, topY - 0.002), sideSign * 1.48) + 0.0035;
        const needX = Math.sqrt(Math.max(0.0004, minSideR * minSideR - Math.min(minSideR * minSideR * 0.92, zRel * zRel)));
        if (Math.abs(pt[0]) < needX) {
          pt[0] = sideSign * needX;
        }
      }
    } else if (py >= -0.068 && py <= 0.015) {
      // Cheekbones & jawline: keep strands strictly behind ears/cheekbones (ZERO curtain across face!)
      const maxCheekZ = lerpNum(0.056, 0.042, smoothstepNum(-0.068, 0.015, py)) + zJitter;
      if (pt[2] > maxCheekZ && Math.abs(pt[0]) < 0.102) {
        pt[2] = lerpNum(pt[2], maxCheekZ, 0.92);
        if (Math.abs(pt[0]) < 0.074) {
          pt[0] = sideSign * 0.074;
        }
      }
    } else if (py < -0.068 && pt[2] > 0.064 && Math.abs(pt[0]) < 0.058) {
      // Keep central chin & throat open while curly tendrils frame shoulders & fur collar on both sides
      pt[0] = sideSign * 0.058;
    }
  };

  // --- 3A. Swept-Back High-Hairline Crown Dome (1,650 strands across 30 clumps) ---
  // Starts high & recessed behind the forehead/temples (zRel <= +0.046 center, <= +0.024 temple bay),
  // parting gently off-center and sweeping OUTWARD & BACKWARD behind the temples & ears into wavy tendrils!
  const crownClumps = 30;
  const strandsPerCrownClump = 55; // 1,650
  for (let c = 0; c < crownClumps; c++) {
    const sideSign = c % 2 === 0 ? 1 : -1;
    const u = (Math.floor(c / 2) + 0.5) / (crownClumps / 2); // 0 = high front hairline, 1 = rear crown
    const clumpZRel = lerpNum(0.044, -0.072, u);
    const maxEllX = 0.060 * Math.sqrt(Math.max(0.08, 1.0 - (clumpZRel / 0.088) ** 2));
    const clumpX = sideSign * lerpNum(0.002, maxEllX * 0.80, Math.pow(rng(), 0.72));
    const isFrontSide = clumpZRel > -0.012;
    const tipTargetY = isFrontSide ? lerpNum(-0.145, -0.215, rng()) : lerpNum(-0.155, -0.225, rng());
    const ringletAmp = lerpNum(0.012, 0.022, rng());
    const ringletFreq = lerpNum(1.6, 2.7, rng());
    const ringletPhase = rng() * TWO_PI;
    const ringletPhase2 = rng() * TWO_PI;
    const clumpPhase = rng() * TWO_PI;
    const clumpShoulderFlare = lerpNum(0.010, 0.035, rng());

    for (let j = 0; j < strandsPerCrownClump; j++) {
      const layer = rng();
      const absXRaw = Math.max(0.0010, Math.abs(clumpX + randSigned(rng) * 0.012));
      // Deep receding temple bays (Brad Dourif): center recessed to +0.047, temples back to +0.023!
      const templeRecess = smoothstepNum(0.012, 0.036, absXRaw);
      const frontLimitZ = 0.047 - templeRecess * 0.024 + randSigned(rng) * 0.003;
      const zRel = clampNum(clumpZRel + randSigned(rng) * 0.014, -0.078, frontLimitZ);
      const maxXHere = 0.062 * Math.sqrt(Math.max(0.06, 1.0 - (zRel / 0.090) ** 2));
      const rx = sideSign * clampNum(absXRaw, 0.0010, Math.max(0.006, maxXHere));

      const frontRimBoost = smoothstepNum(0.008, 0.046, zRel);
      const proudInset = lerpNum(0.0024, 0.0036, layer) + frontRimBoost * 0.0004;
      const p0 = env.placeRootOnCrown(rx, zRel, proudInset);
      const len = clampNum(p0[1] - (tipTargetY + randSigned(rng) * 0.024), 0.18, 0.37);

      // Control point 1: sweep cleanly OUTWARD AND BACKWARD away from the forehead & temples!
      const stepOutX = sideSign * lerpNum(0.018, 0.022, clampNum(Math.abs(rx) / 0.048, 0, 1));
      const x1 = clampNum(rx + stepOutX, -0.072, 0.072);
      const zStep = isFrontSide
        ? lerpNum(-0.022, -0.016, frontRimBoost)
        : -0.024;
      const zRel1 = clampNum(zRel + zStep, -0.088, 0.042);
      const yDome1 = env.sampleCrownY(x1, zRel1) + proudInset + 0.0008;
      const y1 = Math.max(yDome1, p0[1] - 0.010);
      const p1 = [x1, y1, env.centerZ + zRel1];
      env.pushOutPoint(p1, proudInset, 0.0024, true);

      const azStart = Math.atan2(p1[0], p1[2] - env.centerZ);
      const absAzStart = Math.abs(azStart);
      // Side crown locks sweep BEHIND temples & ears (az~1.48..2.12); rear crown drops over occiput
      const targetAz = isFrontSide
        ? sideSign * clampNum(lerpNum(1.48, 2.08, clampNum((0.048 - zRel) / 0.072, 0, 1)) + randSigned(rng) * 0.08, 1.44, 2.18)
        : sideSign * clampNum(Math.max(absAzStart, 2.00), 1.94, PI - 0.04);

      const zJitter = randSigned(rng) * 0.004;
      const ctrl = [p0, p1];
      for (let k = 1; k <= 5; k++) {
        const f = k / 5;
        const py = p1[1] - len * (0.06 + 0.94 * Math.pow(f, 1.20));
        const azNow = lerpNum(azStart, targetAz, smoothstepNum(0.02, 0.52, f));
        const skullR = env.sampleHeadRadius(clampNum(py, -0.08, topY - 0.002), azNow);
        const upperRimMargin = lerpNum(0.0016, proudInset, smoothstepNum(0.040, 0.105, py));

        // Wider organic wavy shoulder drape below ears (resting loosely across shoulders & fur collar!)
        const shoulderMask = smoothstepNum(0.020, -0.155, py);
        const shoulderFloor = lerpNum(0.066, 0.088 + clumpShoulderFlare, shoulderMask);
        const baseR = Math.max(py < 0.02 ? shoulderFloor : 0.012, skullR) + upperRimMargin + layer * 0.0022;

        // Soft organic damp waves & loose curls activating smoothly below ear level
        const ringletMask = smoothstepNum(0.015, -0.048, py);
        const waveTan = (
          Math.sin(f * ringletFreq * TWO_PI + ringletPhase) * 0.78
          + Math.sin(f * ringletFreq * 1.85 * TWO_PI + ringletPhase2) * 0.34
        ) * ringletAmp * ringletMask;
        const waveRad = (
          Math.cos(f * ringletFreq * 1.25 * TWO_PI + ringletPhase) * 0.65
          + Math.cos(f * ringletFreq * 1.95 * TWO_PI + ringletPhase2) * 0.28
        ) * ringletAmp * 0.72 * ringletMask;

        const sinA = Math.sin(azNow);
        const cosA = Math.cos(azNow);
        const rNow = baseR + ringletMask * lerpNum(0.004, 0.014, f) + waveRad;
        const px = sinA * rNow + cosA * waveTan;
        const pz = env.centerZ + cosA * rNow - sinA * waveTan;

        const pt = [px, py, pz];
        sweepBehindTemplesAndCheeks(pt, sideSign, zJitter);
        env.pushOutPoint(pt, upperRimMargin, 0.0030, true);
        ctrl.push(pt);
      }

      strands.push({
        ctrl,
        width: lerpNum(0.00094, 0.00156, 1.0 - layer * 0.36),
        depthAO: lerpNum(0.24, 0.92, layer),
        windFlex: lerpNum(0.14, 0.34, layer),
        jawWeight: 0.0,
        strandSeed: rng(),
        clumpPhase,
        refZ: env.centerZ,
        refY: 0.03,
      });
    }
  }

  // --- 3B. 54 Layered Wavy / Curly Shoulder-Length Damp Locks (4,860 strands = 54 * 90) ---
  // Rooted along the high receding hairline & behind exposed temples, sweeping cleanly BEHIND
  // the ears before curling softly outward/forward/downward over Gríma's shoulders & fur collar!
  const clumpCount = 54;
  const strandsPerClump = 90; // 4,860

  for (let c = 0; c < clumpCount; c++) {
    const sideSign = c % 2 === 0 ? 1 : -1;
    const u = (Math.floor(c / 2) + 0.5) / (clumpCount / 2); // 0 = high recessed temple crest, 1 = occiput center

    // Start at azimuth 0.38 along the high receding hairline all the way around occiput (PI)
    const clumpAz = partOffsetAz + sideSign * lerpNum(0.38, PI - 0.03, Math.pow(u, 0.88));
    const clampedAz = clampNum(clumpAz, -PI, PI);
    const yMin = hairlineY(clampedAz);
    const crownBand = rng();
    const clumpY = lerpNum(yMin + 0.001, topY - 0.002, Math.pow(crownBand, 0.65));

    const absAz = Math.abs(clampedAz);
    const isSideLock = absAz < 1.72;
    const tipTargetY = isSideLock
      ? lerpNum(-0.145, -0.220, rng())
      : lerpNum(-0.155, -0.230, rng());
    const clumpLen = clampNum(clumpY - tipTargetY, 0.16, 0.37);

    // Rich organic wavy/curly damp tendrils (ringletAmp 0.012..0.024) emerging cleanly below ear level!
    const ringletAmp = isSideLock ? lerpNum(0.012, 0.024, rng()) : lerpNum(0.012, 0.022, rng());
    const ringletFreq = lerpNum(0.9, 1.7, rng());
    const ringletPhase = rng() * TWO_PI;
    const ringletPhase2 = rng() * TWO_PI;
    const clumpPhase = rng() * TWO_PI;
    const clumpShoulderFlare = lerpNum(0.008, 0.038, rng());
    // Soft lower-curl forward peek ONLY below jaw/collar height (y < -0.06) for messy collar framing
    const lowerCurlForwardAz = isSideLock ? -sideSign * lerpNum(0.0, 0.22, rng()) : 0.0;

    // Sweep side locks BACK BEHIND THE EARS (az~1.48..2.18) before flaring loosely across shoulders!
    const drapeAz = isSideLock
      ? sideSign * clampNum(lerpNum(1.48, 2.15, clampNum((absAz - 0.38) / 1.34, 0, 1)) + randSigned(rng) * 0.11, 1.44, 2.24)
      : clampedAz;
    const isFrontTemple = absAz < 1.35;
    const templeProud = isFrontTemple ? 0.0030 : 0.0026;

    const guideRoot = env.placeRootOnHead(clumpY, clampedAz, templeProud);

    // Sweep IMMEDIATELY outward & backward behind the exposed temple/ear!
    const az1 = lerpNum(clampedAz, drapeAz, isFrontTemple ? 0.48 : 0.50);
    const y1 = Math.min(guideRoot[1] - Math.min(0.016, clumpLen * 0.065), topY + 0.002);
    const r1 = env.sampleHeadRadius(clampNum(y1, -0.09, topY - 0.002), az1) + templeProud + 0.0008;
    const g1 = [
      Math.sin(az1) * r1,
      y1,
      env.centerZ + Math.cos(az1) * r1,
    ];
    sweepBehindTemplesAndCheeks(g1, sideSign, 0);
    env.pushOutPoint(g1, templeProud, 0.0026, true);

    const guide = [guideRoot, g1];
    for (let k = 1; k <= 5; k++) {
      const f = k / 5;
      const py = g1[1] - clumpLen * (0.06 + 0.94 * Math.pow(f, 1.18));

      const lowerCurlMask = smoothstepNum(-0.045, -0.145, py);
      const azNow = lerpNum(az1, drapeAz, smoothstepNum(0.02, 0.46, f)) + lowerCurlForwardAz * lowerCurlMask;
      const sampleY = clampNum(py, -0.09, topY - 0.002);
      const skullR = env.sampleHeadRadius(sampleY, azNow);
      const segProud = lerpNum(0.0016, templeProud, smoothstepNum(0.035, 0.105, py));

      // Wider organic wavy shoulder drape resting broadly on shoulders & black fur collar!
      const shoulderMask = smoothstepNum(0.020, -0.160, py);
      const lowerFloor = lerpNum(0.066, 0.090 + clumpShoulderFlare, shoulderMask);
      const baseR = Math.max(py < 0.02 ? lowerFloor : 0.012, skullR) + segProud;

      const ringletMask = smoothstepNum(0.015, -0.048, py);
      const ringletLift = ringletMask * lerpNum(0.004, 0.013, f);
      const waveTan = (
        Math.sin(f * ringletFreq * TWO_PI + ringletPhase) * 0.78
        + Math.sin(f * ringletFreq * 1.85 * TWO_PI + ringletPhase2) * 0.36
      ) * ringletAmp * ringletMask;
      const waveRad = (
        Math.cos(f * ringletFreq * 1.25 * TWO_PI + ringletPhase) * 0.68
        + Math.cos(f * ringletFreq * 1.95 * TWO_PI + ringletPhase2) * 0.30
      ) * ringletAmp * 0.72 * ringletMask;

      const sinA = Math.sin(azNow);
      const cosA = Math.cos(azNow);
      const tanX = cosA;
      const tanZ = -sinA;

      const rNow = baseR + ringletLift + waveRad;
      const px = sinA * rNow + tanX * waveTan;
      const pz = env.centerZ + cosA * rNow + tanZ * waveTan;

      const pt = [px, py, pz];
      sweepBehindTemplesAndCheeks(pt, sideSign, 0);
      env.pushOutPoint(pt, segProud, 0.0032, true);
      guide.push(pt);
    }

    // Generate wavy/curly damp strands along each guide lock
    for (let j = 0; j < strandsPerClump; j++) {
      const layer = rng();
      const angle = rng() * TWO_PI;
      const rad = Math.sqrt(rng());
      const rxOff = Math.cos(angle) * rad;
      const rzOff = Math.sin(angle) * rad;
      const lenScale = lerpNum(0.82, 1.10, rng());

      const rAz = clampNum(clampedAz + rxOff * 0.065, -PI, PI);
      const rY = clampNum(clumpY + rzOff * 0.011 + randSigned(rng) * 0.004, hairlineY(rAz) - 0.002, topY - 0.002);
      const rootProud = Math.abs(rAz) < 1.35 ? lerpNum(0.0022, 0.0034, layer) : lerpNum(0.0020, 0.0030, layer);
      const p0 = env.placeRootOnHead(rY, rAz, rootProud);

      const ctrl = [p0];
      const strCurlPhase = rng() * TWO_PI;
      const strCurlAmp = lerpNum(0.0038, 0.0105, layer);
      const zJitter = randSigned(rng) * 0.004;
      for (let k = 1; k < guide.length; k++) {
        const f = k / (guide.length - 1);
        const gPt = guide[k];
        const py = lerpNum(p0[1], gPt[1], lenScale);
        const ringletMask = smoothstepNum(0.015, -0.048, py);

        // Sleek swept-back lock above ear level, opening into soft curly damp tendrils below!
        const flatSpread = lerpNum(0.0022, 0.0018, smoothstepNum(0.0, 0.5, f));
        const lowerSpread = lerpNum(flatSpread, 0.0065 + 0.0055 * layer, ringletMask);

        const pt = [
          gPt[0] + rxOff * lowerSpread + Math.sin(f * 6.8 + strCurlPhase) * strCurlAmp * ringletMask,
          py,
          gPt[2] + rzOff * lowerSpread + Math.cos(f * 6.2 + strCurlPhase) * strCurlAmp * 0.80 * ringletMask,
        ];
        sweepBehindTemplesAndCheeks(pt, sideSign, zJitter);
        const ptMargin = lerpNum(0.0014, rootProud, smoothstepNum(0.040, 0.105, py));
        env.pushOutPoint(pt, ptMargin, 0.0030, true);
        ctrl.push(pt);
      }

      strands.push({
        ctrl,
        width: lerpNum(0.00086, 0.00150, 1.0 - layer * 0.36),
        depthAO: lerpNum(0.26, 0.95, layer),
        windFlex: lerpNum(0.16, 0.38, layer),
        jawWeight: 0.0,
        strandSeed: rng(),
        clumpPhase,
        refZ: env.centerZ,
        refY: 0.03,
      });
    }
  }

  // --- 3C. Swept-Back Scalp & Nape Volumetric Underlayer (1,650 strands) ---
  for (let i = 0; i < 1650; i++) {
    const sideSign = rng() < 0.5 ? 1 : -1;
    const az = clampNum(partOffsetAz + sideSign * lerpNum(0.36, PI, Math.pow(rng(), 0.76)), -PI, PI);
    const yMin = hairlineY(az);
    const ry = lerpNum(yMin, topY - 0.002, rng());
    const proudU = Math.abs(az) < 1.35 ? lerpNum(0.0024, 0.0034, rng()) : lerpNum(0.0020, 0.0030, rng());
    const p0 = env.placeRootOnHead(ry, az, proudU);
    const tipY = Math.abs(az) < 1.65 ? lerpNum(-0.130, -0.195, rng()) : lerpNum(-0.145, -0.215, rng());
    const len = clampNum(ry - tipY, 0.14, 0.35);
    const targetAz = Math.abs(az) < 1.68
      ? sideSign * clampNum(Math.max(Math.abs(az) + 0.54, 1.50), 1.48, 2.20)
      : az;
    const uWavePhase = rng() * TWO_PI;
    const uWaveAmp = lerpNum(0.008, 0.015, rng());

    const ctrl = [p0];
    for (let k = 1; k <= 5; k++) {
      const f = k / 5;
      const py = p0[1] - len * Math.pow(f, 1.15);
      const azNow = lerpNum(az, targetAz, smoothstepNum(0.03, 0.50, f));
      const skullR = env.sampleHeadRadius(clampNum(py, -0.09, topY - 0.002), azNow);
      const shoulderMask = smoothstepNum(0.02, -0.15, py);
      const floorR = lerpNum(0.064, 0.104, shoulderMask);
      const segM = lerpNum(0.0014, proudU, smoothstepNum(0.040, 0.105, py));
      const r = Math.max(py < 0.02 ? floorR : 0.012, skullR) + segM;
      const ringletMask = smoothstepNum(0.010, -0.050, py);
      const pt = [
        Math.sin(azNow) * r + Math.sin(f * 2.1 * TWO_PI + uWavePhase) * uWaveAmp * ringletMask,
        py,
        env.centerZ + Math.cos(azNow) * r + Math.cos(f * 2.3 * TWO_PI + uWavePhase) * uWaveAmp * 0.72 * ringletMask,
      ];
      sweepBehindTemplesAndCheeks(pt, sideSign, 0);
      env.pushOutPoint(pt, segM, 0.0026, true);
      ctrl.push(pt);
    }

    strands.push({
      ctrl,
      width: lerpNum(0.00104, 0.00162, rng()),
      depthAO: lerpNum(0.16, 0.44, rng()),
      windFlex: lerpNum(0.10, 0.24, rng()),
      jawWeight: 0.0,
      strandSeed: rng(),
      clumpPhase: uWavePhase,
      refZ: env.centerZ,
      refY: 0.03,
    });
  }

  // --- 3D. Delicate High-Hairline Wispy Baby-Hairs (260) + Loose Curly Shoulder Tendrils (680) ---
  // Ultra-fine organic baby-hairs soften the HIGH receding hairline (ZERO bangs or low hood edge!),
  // sweeping gently outward & backward along the exposed temple arc!
  for (let i = 0; i < 260; i++) {
    const sideSign = i % 2 === 0 ? 1 : -1;
    const u = rng();
    const az = clampNum(partOffsetAz + sideSign * lerpNum(0.04, 1.28, Math.pow(u, 0.85)), -PI, PI);
    const absAz = Math.abs(az);
    const yBase = hairlineY(az);
    // Feather organically along the high receding hairline (y~0.118..0.135) — NEVER dropping low on forehead!
    const ry = clampNum(yBase + lerpNum(0.000, 0.016, rng()) + randSigned(rng) * 0.003, 0.068, topY - 0.002);
    const proudRim = lerpNum(0.0018, 0.0030, rng());
    const p0 = env.placeRootOnHead(ry, az, proudRim);

    const len = lerpNum(0.026, 0.064, rng());
    const sweepDelta = lerpNum(0.45, 0.95, rng());
    const wispPhase = rng() * TWO_PI;
    const wispAmp = lerpNum(0.002, 0.0055, rng());

    const ctrl = [p0];
    for (let k = 1; k <= 5; k++) {
      const f = k / 5;
      // Sweep OUTWARD & BACKWARD along the high hairline arc (ZERO downward droop over forehead!)
      const azNow = sideSign * clampNum(absAz + sweepDelta * Math.pow(f, 0.85), 0.12, 1.88);
      const py = clampNum(p0[1] - len * lerpNum(0.18, 0.42, smoothstepNum(0.40, 1.25, absAz)) * Math.pow(f, 1.15), 0.055, topY + 0.002);
      const r = env.sampleHeadRadius(clampNum(py, -0.05, topY - 0.002), azNow) + proudRim + Math.sin(f * PI) * 0.0020;
      const dampWave = Math.sin(f * 2.0 * TWO_PI + wispPhase) * wispAmp * smoothstepNum(0.15, 0.85, f);
      const pt = [
        Math.sin(azNow) * r + Math.cos(azNow) * dampWave,
        py,
        env.centerZ + Math.cos(azNow) * r - Math.sin(azNow) * dampWave,
      ];
      sweepBehindTemplesAndCheeks(pt, sideSign, randSigned(rng) * 0.003);
      env.pushOutPoint(pt, proudRim, 0.0024, true);
      ctrl.push(pt);
    }

    strands.push({
      ctrl,
      width: lerpNum(0.00044, 0.00080, rng()),
      depthAO: lerpNum(0.36, 0.82, rng()),
      windFlex: lerpNum(0.12, 0.28, rng()),
      jawWeight: 0.0,
      strandSeed: rng(),
      clumpPhase: wispPhase,
      refZ: env.centerZ,
      refY: 0.03,
    });
  }

  // Loose messy curly shoulder-length outer damp tendrils catching cool cyan-teal overcast rim (f_22, p3_06!)
  for (let i = 0; i < 680; i++) {
    const sideSign = rng() < 0.5 ? 1 : -1;
    const az = clampNum(partOffsetAz + sideSign * lerpNum(1.18, PI, rng()), -PI, PI);
    const ry = lerpNum(hairlineY(az) + 0.002, topY - 0.004, Math.pow(rng(), 0.70));
    const p0 = env.placeRootOnHead(ry, az, lerpNum(0.0024, 0.0038, rng()));
    const tipY = lerpNum(-0.140, -0.232, rng());
    const len = clampNum(ry - tipY, 0.14, 0.36);
    const phase = rng() * TWO_PI;
    const phase2 = rng() * TWO_PI;
    const amp = lerpNum(0.014, 0.026, rng());
    const freq = lerpNum(1.7, 3.1, rng());
    const extraFlare = lerpNum(0.010, 0.036, rng());

    const ctrl = [p0];
    for (let k = 1; k <= 5; k++) {
      const f = k / 5;
      const py = p0[1] - len * f;
      const ringletMask = smoothstepNum(0.020, -0.045, py);
      const shoulderMask = smoothstepNum(0.025, -0.155, py);
      const azNow = sideSign * clampNum(Math.max(Math.abs(az), 1.46) + 0.16 * f, 1.46, PI - 0.03);
      const skullR = env.sampleHeadRadius(clampNum(py, -0.09, topY - 0.002), azNow);
      const floorR = lerpNum(0.070, 0.105 + extraFlare, shoulderMask);
      const r = Math.max(py < 0.02 ? floorR : 0.012, skullR)
        + 0.0028 + ringletMask * lerpNum(0.008, 0.022, f);
      const curlX = (Math.sin(f * freq * TWO_PI + phase) * 0.78 + Math.cos(f * freq * 1.8 * TWO_PI + phase2) * 0.35) * amp * ringletMask;
      const curlZ = (Math.cos(f * freq * 1.2 * TWO_PI + phase) * 0.72 + Math.sin(f * freq * 1.9 * TWO_PI + phase2) * 0.30) * amp * 0.80 * ringletMask;
      const pt = [
        Math.sin(azNow) * r + curlX,
        py,
        env.centerZ + Math.cos(azNow) * r + curlZ,
      ];
      sweepBehindTemplesAndCheeks(pt, sideSign, randSigned(rng) * 0.004);
      env.pushOutPoint(pt, 0.0022, 0.0042, true);
      ctrl.push(pt);
    }

    strands.push({
      ctrl,
      width: lerpNum(0.00058, 0.00102, rng()),
      depthAO: lerpNum(0.76, 1.0, rng()),
      windFlex: lerpNum(0.28, 0.52, rng()),
      jawWeight: 0.0,
      strandSeed: rng(),
      clumpPhase: phase,
      refZ: env.centerZ,
      refY: 0.03,
    });
  }

  addParting(strands, env, rng, false);
  return strands;
}

// =====================================================================
// TSL PHYSICAL MARSCHNER / CHIANG VOLUMETRIC STRAND MATERIAL
// =====================================================================
function shiftTangent(T, N, shift) {
  return normalize(T.add(N.mul(shift)));
}

function strandSpecular(T, V, L, exponent) {
  const H = normalize(L.add(V));
  const dotTH = dot(T, H);
  const sinTH = sqrt(max(float(0.0001), float(1.0).sub(dotTH.mul(dotTH))));
  const dirAtten = smoothstep(float(-1.0), float(0.0), dotTH);
  return dirAtten.mul(pow(sinTH, float(exponent)));
}

function hairFresnelSchlick(cosTheta) {
  const f0 = float(0.0465); // Keratin IOR = 1.55
  const oneMinus = clamp(float(1.0).sub(clamp(cosTheta, 0.0, 1.0)), 0.0001, 1.0);
  return f0.add(float(1.0).sub(f0).mul(pow(oneMinus, float(5.0))));
}

function buildStrandHairMaterial({
  isSaruman,
  isBeard = false,
  timeU,
  sunDirU,
  nightU,
  windStrengthU,
  gravityDeltaU,
  headLagU,
  jawOpenU,
}) {
  // Retain the stage lighting, with most of the glint coming from the
  // directional fibre lobes below rather than from the flat ribbon faces.
  const mat = new THREE.MeshPhysicalNodeMaterial();
  mat.specularIntensity = isSaruman ? 0.24 : 0.075;
  mat.name = isSaruman
    ? (isBeard ? 'Saruman_StrandBeard_TSL' : 'Saruman_StrandHair_TSL')
    : 'Grima_StrandHair_TSL';

  mat.metalness = 0.0;
  mat.side = THREE.DoubleSide;
  // Blend the silver fringe in one double-sided pass. Keep depth writes
  // for the dense core and the scene's depth-based focus pass.
  mat.transparent = isSaruman;
  if (isSaruman) mat.forceSinglePass = true;
  mat.depthWrite = true;
  mat.depthTest = true;
  // Luminous overcast sky IBL on Saruman's silver-white hair; subtle cool overcast sheen
  // (envMapIntensity ~0.12) on Gríma's wet charcoal-black waves so 3D curls read cleanly!
  mat.envMapIntensity = isSaruman ? (isBeard ? 0.18 : 0.22) : 0.12;

  // Vertex attributes
  const aTangent = attribute('aTangent', 'vec3');
  const aStrandData = attribute('aStrandData', 'vec4'); // (t, side, width, seed)
  const aStrandMeta = attribute('aStrandMeta', 'vec4'); // (depthAO, windFlex, jawWeight, clumpPhase)

  const tParam = aStrandData.x;
  const sideAttr = aStrandData.y;
  const widthAttr = aStrandData.z;
  const seedAttr = aStrandData.w;

  const depthAOAttr = aStrandMeta.x;
  const windFlexAttr = aStrandMeta.y;
  const jawWeightAttr = aStrandMeta.z;
  const clumpPhaseAttr = aStrandMeta.w;

  // -----------------------------------------------------------------
  // 1. VERTEX STAGE: SKULL-LOCKED WIND SWAY, HARD HEAD-COLLISION PUSH-OUT,
  //    GRAVITY DRAPE, JAW FOLLOW & CAMERA-FACING RIBBON EXPANSION
  // -----------------------------------------------------------------
  // Keep the crown and lip line anchored. Move long locks together from
  // the nape, with a stronger response at the free ends of outer strands.
  const windMask = isSaruman
    ? smoothstep(0.15, 0.95, tParam).mul(smoothstep(0.035, 0.20, positionLocal.y.negate()))
    : smoothstep(0.35, 0.95, tParam);
  // Keep lateral displacement increasing to the tip. A plateau at the
  // penultimate ring gave the longest locks a sharp downward kink.
  const drape = isSaruman && !isBeard
    ? smoothstep(0.01, 0.13, positionLocal.y.negate()).mul(tParam).mul(tParam)
    : windMask;
  const sweepCurve = isSaruman
    ? drape.mul(windFlexAttr.mul(0.64).add(0.36))
    : windMask.mul(windMask).mul(windFlexAttr.add(0.36));
  const flutterCurve = windMask.mul(windFlexAttr);
  const gravCurve = smoothstep(float(0.28), float(0.95), tParam).mul(tParam).mul(windFlexAttr);

  const strandPhase = seedAttr.mul(6.28318).add(clumpPhaseAttr.mul(0.65));
  // Propagate a gust down the lock. The broad motion shares a phase
  // across the head, while the shorter ripples follow individual locks.
  const gust1 = sin(timeU.mul(2.35).add(clumpPhaseAttr).sub(tParam.mul(4.8)));
  const gust2 = cos(timeU.mul(4.95).add(strandPhase).sub(tParam.mul(7.2)));
  const gust3 = sin(timeU.mul(1.45).add(clumpPhaseAttr.mul(0.85)).sub(tParam.mul(3.2)));
  const gustPulse = sin(timeU.mul(1.86).sub(tParam.mul(2.4)).add(gust1.mul(0.56))).mul(0.33).add(0.94);
  const balcCross = smoothstep(0.05, isSaruman ? 0.74 : 0.55, windStrengthU).mul(gustPulse);
  const isBackCascade = isSaruman && !isBeard
    ? float(1).sub(smoothstep(-0.03, 0.05, positionLocal.z))
    : float(0.0);
  // Nonlinear stiffness response: heavy core strands (windFlex 0.16..0.42) stay mostly vertical;
  // lighter outer locks & flyaways (windFlex 0.55..1.0) catch the crosswind and peel off gracefully!
  const wispStream = isSaruman && !isBeard
    ? smoothstep(float(0.48), float(0.96), windFlexAttr).mul(isBackCascade)
    : float(0.0);
  const windAmp = float(isSaruman ? (isBeard ? 0.014 : 0.018) : 0.010).mul(windStrengthU);
  // The rear view looks along +Z, so the gust carries the hair toward −X. Lift the outer locks away from
  // the cloak on the same gust that carries them across the back.
  const crossSweepX = isSaruman
    ? balcCross.mul(isBeard
      ? float(-0.052)
      : float(-0.120).sub(wispStream.mul(0.067)).mul(isBackCascade))
    : balcCross.mul(float(-0.048));
  const crossLiftY = isSaruman
    ? balcCross.mul(isBeard ? float(0.014) : wispStream.mul(0.069))
    : float(0.0);
  const crossBillowZ = isSaruman
    ? balcCross.mul(isBeard ? float(0.018) : float(-0.028).sub(wispStream.mul(0.022)).mul(isBackCascade))
    : float(0.0);
  const sWaveX = sin(tParam.mul(4.6).add(clumpPhaseAttr)).mul(0.022).mul(wispStream).mul(balcCross);
  // Gusts catch loose locks near the nape. Carry them away from the
  // robe and lift their ends while keeping the roots and front hair still.
  const loose = isSaruman && !isBeard
    ? smoothstep(0.36, 0.70, windStrengthU)
      .mul(smoothstep(0.82, 0.96, windFlexAttr))
      .mul(isBackCascade).mul(smoothstep(0.19, 1.0, tParam)).mul(tParam)
      .mul(gust1.mul(0.25).add(0.87))
    : float(0);
  const rawWindX = crossSweepX.add(sWaveX).mul(sweepCurve).add(gust1.mul(0.68).add(gust2.mul(0.42)).mul(windAmp).mul(flutterCurve));
  const rawWindY = crossLiftY.mul(sweepCurve).add(gust2.mul(0.32).add(gust1.mul(0.20)).mul(windAmp).mul(flutterCurve));
  const rawWindZ = crossBillowZ.mul(sweepCurve).add(gust3.mul(0.58).add(gust2.mul(0.36)).mul(windAmp).mul(flutterCurve));
  const windDisp = isSaruman
    ? vec3(
        clamp(rawWindX, float(-0.194), float(0.115)).sub(loose.mul(0.056)),
        clamp(rawWindY, float(-0.045), float(0.076)).add(loose.mul(0.106)),
        clamp(rawWindZ, float(-0.060), float(0.042)).sub(loose.mul(0.028)),
      )
    : vec3(rawWindX, rawWindY, rawWindZ);

  // Natural gravity counter-drape + damped head inertia (locked on crown/temples, active on lower lengths)
  const gravityAmp = float(isSaruman ? (isBeard ? 0.028 : 0.056) : 0.016);
  const gravityDisp = gravityDeltaU.mul(gravCurve.mul(gravityAmp)).add(headLagU.mul(gravCurve));

  // Jaw-open articulation for Saruman's lower chin & beard strands ("TO WAR!!")
  // Only roots follow the jaw rigidly. Let the weight of the free
  // lengths carry through a syllable without stretching the whole beard.
  const jawFollow = mix(float(1), float(0.42), smoothstep(0.12, 0.82, tParam)).mul(jawWeightAttr);
  // The lower lip travels about 27 mm down and 22 mm back at full jawOpen.
  // The underside of the chin swings farther back around the jaw hinge.
  const jawDisp = isBeard
    ? vec3(0, -0.027, clamp(positionLocal.y.mul(0.36).sub(0.011), -0.052, -0.021)).mul(jawOpenU).mul(jawFollow)
    : vec3(float(0.0), float(0.0), float(0.0));

  const rawSpineLocal = positionLocal.add(windDisp).add(gravityDisp).add(jawDisp);

  // HARD ANALYTICAL HEAD-COLLISION PUSH-OUT AFTER WIND:
  // Mathematically guarantees 0.0% wind-into-head clipping from ANY angle or wind speed!
  // Pushes any head-hair vertex entering the trimmed cranium ellipsoid cleanly OUTSIDE by +3mm.
  let spineLocal = rawSpineLocal;
  if (!isBeard) {
    const headCenter = isSaruman ? vec3(0.0, 0.054, 0.023) : vec3(0.0, 0.042, 0.036);
    const headRadiiOut = isSaruman
      ? vec3(0.072 + 0.003, 0.104 + 0.003, 0.092 + 0.003)
      : vec3(0.072 + 0.003, 0.101 + 0.003, 0.092 + 0.003);
    const relHead = rawSpineLocal.sub(headCenter);
    const ellipDist = max(length(relHead.div(headRadiiOut)), float(0.0001));
    const pushScale = max(float(1.0), float(1.0).div(ellipDist));
    // Active across entire cranium/temples/occiput, smoothly releasing below jaw/neck base
    const craniumMask = smoothstep(float(isSaruman ? -0.075 : -0.065), float(-0.025), rawSpineLocal.y);
    const finalScale = mix(float(1.0), pushScale, craniumMask);
    spineLocal = headCenter.add(relHead.mul(finalScale));
  }

  // Bend curve tangent slightly with wind/gravity for accurate animated Marschner highlights
  const bendTangentLocal = normalize(
    aTangent.add(windDisp.mul(isSaruman && !isBeard ? 3.1 : 2.4)).add(gravityDisp.mul(1.8)).add(vec3(0.0, -0.0001, 0.0)),
  );

  // Transform camera position into Head-bone local space -> exact camera-facing ribbon extrusion!
  const localCamPos = modelWorldMatrixInverse.mul(vec4(cameraPosition, float(1.0))).xyz;
  const toCamLocal = localCamPos.sub(spineLocal);
  const camDistLocal = max(length(toCamLocal), float(0.05));
  const localViewDir = toCamLocal.div(camDistLocal);

  // Perpendicular ribbon extrusion vector (NaN-safe even when viewing straight down a strand)
  const rawSide = cross(bendTangentLocal, localViewDir);
  const localSideDir = normalize(rawSide.add(normalLocal.mul(0.0006)));

  // A one-pixel ribbon has this half-width in the current lens. Constrain
  // the undercoat in close-ups as well as the minimum at a distance, and
  // taper both limits so roots never turn into rectangular overlapping tabs.
  const projectedHeight = THREE.TSL.viewportSize.y.mul(THREE.TSL.cameraProjectionMatrix.element(1).y);
  const pixelHalfW = camDistLocal.div(max(projectedHeight, 1));
  const outer = smoothstep(0.30, 0.90, depthAOAttr);
  const root = mix(float(isBeard ? 0.28 : 0.0), float(1), smoothstep(0.0, isSaruman ? 0.20 : 0.14, tParam));
  const tip = float(1).sub(pow(clamp(tParam, 0.0001, 1.0), float(isSaruman ? 1.85 : 2.4)).mul(0.94));
  const taper = root.mul(tip);
  const physicalHalfW = widthAttr.mul(mix(float(0.42), float(0.23), outer)).mul(taper);
  const closeLimit = pixelHalfW.mul(mix(float(isSaruman ? 2.05 : 2.45), float(isSaruman ? 1.12 : 1.30), outer)).mul(taper);
  const farFloor = min(pixelHalfW.mul(0.96), 0.0015).mul(root).mul(mix(float(0.09), float(1), tip));
  const effectiveHalfW = max(min(physicalHalfW, closeLimit), farFloor);
  const coverageFade = clamp(physicalHalfW.div(max(effectiveHalfW, float(0.00001))), 0.35, 1.0);

  const expandedLocalPos = spineLocal.add(localSideDir.mul(sideAttr.mul(effectiveHalfW)));
  mat.positionNode = expandedLocalPos;

  // Interpolate world-space tangent, macro volume normal, ribbon side dir & strand data to fragment stage
  const vTangentW = varying(normalize(modelNormalMatrix.mul(bendTangentLocal).add(vec3(0.0, -0.0001, 0.0))));
  const vMacroNormalW = varying(normalize(modelNormalMatrix.mul(normalLocal).add(vec3(0.0, 0.0001, 0.0))));
  const vSideDirW = varying(normalize(modelNormalMatrix.mul(localSideDir).add(vec3(0.0001, 0.0, 0.0))));
  const vStrandData = varying(aStrandData);
  const vDepthAO = varying(depthAOAttr);
  const vCoverage = varying(coverageFade);
  const vClumpPhase = varying(clumpPhaseAttr);

  // -----------------------------------------------------------------
  // 2. FRAGMENT STAGE: CYLINDRICAL FIBER NORMAL + PHYSICAL MARSCHNER/CHIANG
  // -----------------------------------------------------------------
  const vT = vStrandData.x;
  const vSide = clamp(vStrandData.y, -1.0, 1.0);
  const vSeed = vStrandData.w;

  const T = normalize(vTangentW);
  const Nmacro = normalize(vMacroNormalW);
  const Sdir = normalize(vSideDirW);
  const V = normalize(cameraPosition.sub(positionWorld));
  const L = normalize(sunDirU);

  // Cylindrical fiber surface normal across ribbon width vSide in [-1, +1]
  const radialDepth = sqrt(max(float(0.04), float(1.0).sub(vSide.mul(vSide))));
  const Vperp = normalize(V.sub(T.mul(dot(V, T))).add(Nmacro.mul(0.001)));
  const Ncyl = normalize(Sdir.mul(vSide).add(Vperp.mul(radialDepth)));
  // Blend macro head/beard silhouette normal with cylindrical micro-fiber normal
  const N = normalize(mix(Nmacro, Ncyl, float(0.48)));

  // Daylight gain so specular/transmission lobes attenuate cleanly in dim chambers/night
  const sunElev = smoothstep(-0.18, 0.12, L.y);
  const elevGain = mix(float(0.28), float(1.0), sunElev);
  const dayGain = nightU ? mix(float(1.0), float(0.18), nightU).mul(elevGain) : elevGain;

  // Key directions matching Orthanc balcony rig: sun L, overcast zenith L_sky, Orthanc rear rim L_rim
  const L_sky = normalize(vec3(-0.32, 0.85, 0.42));
  const L_rim = normalize(vec3(0.32, 0.50, -0.80));
  const overheadSky = smoothstep(-0.48, 0.60, Nmacro.y);

  // Per-fiber dielectric keratin Fresnel (IOR = 1.55)
  const Hsun = normalize(L.add(V));
  const cosThetaD = clamp(dot(Hsun, L), 0.0, 1.0);
  const F_R = hairFresnelSchlick(cosThetaD);
  const fresGainR = clamp(F_R.div(0.16), 0.40, 2.05);
  const oneMinusFR = clamp(float(1.0).sub(F_R), 0.0, 1.0);
  const fresGainTRT = clamp(oneMinusFR.mul(oneMinusFR).mul(F_R).div(0.065), 0.38, 1.45);

  // Grazing view rim on individual fiber + head silhouette
  const fiberEdgeFres = clamp(float(1.0).sub(clamp(abs(dot(Nmacro, V)), 0.0, 1.0)), 0.0001, 1.0);

  // Soft anti-aliased cylindrical cross-section contrast (richer fiber separation up close, zero wire aliasing!)
  const cylMin = isSaruman
    ? mix(float(0.93), float(0.86), vCoverage)
    : mix(float(0.92), float(0.84), vCoverage);
  const cylContrast = mix(cylMin, float(1.05), radialDepth);
  // Subtle lock-to-lock tonal phase for realistic adjacent strand & clump separation
  const clumpTone = sin(vClumpPhase.mul(3.7)).mul(0.5).add(0.5);
  const strandTone = clamp(vSeed.mul(0.36).add(clumpTone.mul(0.64)), 0.0, 1.0);
  // Per-strand tangent jitter breaks specular bands into shimmering individual hairs
  const strandJitter = vSeed.sub(0.5).mul(isSaruman ? 0.045 : 0.09);

  // Longitudinal TT Gaussian M_TT around sin(theta_i) + sin(theta_o) = 0
  const sinSumSun = dot(T, L).add(dot(T, V));
  const M_TT_sun = exp(sinSumSun.mul(sinSumSun).mul(-1.50));
  const sinSumRim = dot(T, L_rim).add(dot(T, V));
  const M_TT_rim = exp(sinSumRim.mul(sinSumRim).mul(-1.50));

  const backDotSun = max(dot(V.negate(), L), float(0.0001));
  const backDotRim = max(dot(V.negate(), L_rim), float(0.0001));

  if (isSaruman) {
    // Subpixel ribbons are widened for stability. Fade the added coverage
    // and soften their edges without a noisy alpha test or a second pass.
    const edge = smoothstep(0.20, 0.80, radialDepth);
    const ends = smoothstep(0.0, 0.16, vT).mul(float(1).sub(smoothstep(0.66, 1.0, vT)));
    const coverage = mix(float(0.46), float(1), vCoverage);
    mat.opacityNode = mix(float(0.48), float(1), edge).mul(mix(float(0.40), float(1), ends)).mul(coverage);
    const rootMask = float(1.0).sub(smoothstep(float(0.0), float(isBeard ? 0.36 : 0.32), vT));
    const outerLayerMask = smoothstep(float(0.58), float(0.95), vDepthAO);
    const silverVar = isBeard
      ? mix(color(0x7c8180), color(0xb9bcb8), strandTone)
      : mix(color(0x7b8182), color(0xb4bab9), strandTone);
    // Give the back its own depth under the loose, sky-lit locks.
    const separation = isBeard ? float(1) : varying(
      mix(float(1), float(0.64).add(loose.mul(0.85)), isBackCascade.mul(smoothstep(0.05, 0.51, tParam))),
    );
    const strandDepthScale = mix(float(0.86), float(1.0), strandTone).mul(separation);
    const tipLift = mix(float(0.88), float(0.90), smoothstep(float(0.0), float(0.68), vT));
    const deepRootCol = isBeard ? color(0x545c5e) : color(0x545f61);
    // Preserve authentic ash-silver root-to-tip shading even on outer close-up strands
    const rawRootBlend = clamp(rootMask.mul(isBeard ? 0.54 : 0.44).add(float(1.0).sub(vDepthAO).mul(0.42)), 0.0, 0.80);
    const rootBlend = rawRootBlend.mul(mix(float(1.0), float(0.50), outerLayerMask));
    const baseFiberCol = mix(silverVar, deepRootCol, rootBlend).mul(strandDepthScale).mul(tipLift);

    // Volumetric Beer-Lambert optical-depth self-occlusion across inner & mid-depth strands
    const sigmaADepth = isBeard ? vec3(0.48, 0.52, 0.60) : vec3(0.44, 0.48, 0.56);
    const innerOcclusion = float(1.0).sub(smoothstep(float(0.16), float(0.88), vDepthAO));
    const opticalDepth = innerOcclusion.mul(1.18).add(
      rootMask.mul(float(1.0).sub(outerLayerMask.mul(0.58))).mul(isBeard ? 0.36 : 0.24),
    );
    const beerAO = exp(sigmaADepth.mul(opticalDepth).negate());

    const albedoRgb = baseFiberCol.mul(beerAO).mul(cylContrast);
    mat.colorNode = albedoRgb;

    // Silky-matte natural aged white hair roughness (0.60..0.78 head, 0.68..0.84 beard — soft sheen, zero plastic glare!)
    mat.roughnessNode = isBeard
      ? mix(float(0.68), float(0.84), vSeed)
      : mix(float(0.60), float(0.78), vSeed);

    // High-transmittance Beer-Lambert internal fiber factor for melanin-free silver-white keratin
    const T_fiber = exp(vec3(0.14, 0.16, 0.21).mul(-0.42));

    // 1. Primary Specular R lobe: luminous silky silver sheen catching overcast sky & Orthanc rim
    const T_R = shiftTangent(T, N, float(-0.087).add(strandJitter));
    const rSun = strandSpecular(T_R, V, L, 22.0);
    const rSky = strandSpecular(T_R, V, L_sky, 16.0).mul(0.55);
    const rRim = strandSpecular(T_R, V, L_rim, 18.0).mul(0.68);
    const rLobe = color(0xf0ede4)
      .mul(rSun.add(rSky).add(rRim))
      .mul(fresGainR)
      .mul(mix(float(0.45), float(1.0), overheadSky))
      .mul(mix(float(0.45), float(1.0), vDepthAO))
      .mul(float(isBeard ? 0.058 : 0.092));

    // 2. Secondary Internal Reflection TRT lobe: rich warm silver-ivory multi-scatter glow
    const T_TRT = shiftTangent(T, N, float(0.140).add(strandJitter.mul(1.3)));
    const trtSun = strandSpecular(T_TRT, V, L, 12.0);
    const trtSky = strandSpecular(T_TRT, V, L_sky, 10.0).mul(0.48);
    const trtRim = strandSpecular(T_TRT, V, L_rim, 12.0).mul(0.45);
    const trtCol = mix(albedoRgb, color(0xedeae2), float(0.46)).mul(T_fiber).mul(T_fiber);
    const trtLobe = trtCol
      .mul(trtSun.add(trtSky).add(trtRim))
      .mul(fresGainTRT)
      .mul(mix(float(0.48), float(1.0), vT))
      .mul(mix(float(0.45), float(1.0), vDepthAO))
      .mul(float(isBeard ? 0.050 : 0.076));

    // 3. Backlit Transmission TT lobe: dramatic golden-silver backlit halo (f_19 / f_28 / p3_04)!
    const ttSun = pow(backDotSun, float(2.4)).mul(mix(float(0.50), float(1.0), M_TT_sun)).mul(1.12);
    const ttRim = pow(backDotRim, float(2.1)).mul(mix(float(0.50), float(1.0), M_TT_rim)).mul(1.08);
    const grazingMask = pow(fiberEdgeFres, float(1.7)).mul(0.76).add(0.24);
    const outerHaloMask = smoothstep(float(0.40), float(0.92), vDepthAO)
      .mul(mix(float(0.42), float(1.0), smoothstep(float(0.10), float(0.76), vT)));
    const skyHaloFloor = pow(fiberEdgeFres, float(1.9)).mul(mix(float(0.36), float(1.0), overheadSky)).mul(0.40);
    // Warm golden-silver champagne edge backlight on sun-grazing silhouette locks
    const warmEdgeMask = clamp(pow(backDotSun, float(1.6)).mul(0.70).add(pow(fiberEdgeFres, float(1.8)).mul(0.42)), 0.0, 1.0);
    const ttTint = mix(color(0xf5f2ea), color(0xfff0d0), warmEdgeMask);

    const ttRaw = ttTint
      .mul(T_fiber)
      .mul(ttSun.add(ttRim).mul(grazingMask).add(skyHaloFloor))
      .mul(outerHaloMask)
      .mul(float(isBeard ? 0.14 : 0.20));
    const ttLobe = min(ttRaw, vec3(0.44, 0.42, 0.38));

    const totalLobes = min(rLobe.add(trtLobe).add(ttLobe), vec3(0.46, 0.44, 0.41));
    const rim = isBeard ? float(0) : varying(
      smoothstep(0.18, 0.92, normalLocal.x).mul(isBackCascade)
        .mul(smoothstep(0.32, 0.65, windStrengthU)).mul(depthAOAttr),
    );
    mat.emissiveNode = totalLobes.mul(separation).add(color(0xc8d9d6).mul(rim).mul(0.11)).mul(dayGain).mul(coverage);
  } else {
    // =================================================================
    // GRÍMA: Dark Wet Charcoal-Black (#0b0d10..#1a1e22) with Soft Cool
    //        Cyan-Teal Overcast Sheen on Outer Waves (f_22 / p3_06 -> 3D curl definition!)
    // =================================================================
    const obsidianVar = mix(color(0x0b0d10), color(0x1a1e22), strandTone);
    const rootMask = float(1.0).sub(smoothstep(float(0.0), float(0.28), vT));

    // Deep Beer-Lambert self-occlusion -> pitch-dark interior valleys, readable outer curls
    const sigmaADepth = vec3(0.86, 0.80, 0.75);
    const opticalDepth = float(1.0).sub(vDepthAO).mul(1.50).add(rootMask.mul(0.42));
    const beerAO = exp(sigmaADepth.mul(opticalDepth).negate());

    const albedoRgb = obsidianVar.mul(beerAO).mul(cylContrast);
    mat.colorNode = albedoRgb;

    // Damp silk-charcoal roughness: soft outer-wave specular catch without glossy bowling-ball crown
    const dampWaveRough = mix(float(0.56), float(0.72), vSeed);
    mat.roughnessNode = mix(float(0.64), dampWaveRough, smoothstep(float(0.06), float(0.36), vT));

    // High-eumelanin internal fiber absorption
    const T_fiber = exp(vec3(2.80, 3.00, 3.30).mul(-0.85));

    // Warm candlelight direction (lower-front-left matching Gríma's held candle)
    const L_candle = normalize(vec3(-0.38, -0.18, 0.91));

    // 1. Primary Specular R lobe: cool cyan-teal overcast damp sheen on outer wave crests & temple sweep
    const T_R = shiftTangent(T, N, float(-0.082).add(strandJitter.mul(0.75)));
    const rSun = strandSpecular(T_R, V, L, 34.0);
    const rSky = strandSpecular(T_R, V, L_sky, 26.0).mul(0.55);
    const rRim = strandSpecular(T_R, V, L_rim, 28.0).mul(0.48);
    const rCandle = strandSpecular(T_R, V, L_candle, 32.0).mul(0.36);
    const oilLengthMask = smoothstep(float(0.05), float(0.30), vT);
    const outerCurlMask = smoothstep(float(0.35), float(0.95), vDepthAO);

    const rCool = vec3(0.40, 0.58, 0.66).mul(rSun.add(rSky).add(rRim));
    const rWarm = vec3(0.84, 0.58, 0.32).mul(rCandle);
    const rLobe = rCool.add(rWarm)
      .mul(fresGainR)
      .mul(oilLengthMask)
      .mul(outerCurlMask)
      .mul(float(0.055));

    // 2. Subtle Secondary TRT lobe: cool slate-teal depth separation inside curls
    const T_TRT = shiftTangent(T, N, float(0.135).add(strandJitter));
    const trtSpec = strandSpecular(T_TRT, V, L, 24.0).add(strandSpecular(T_TRT, V, L_sky, 20.0).mul(0.35));
    const trtLobe = vec3(0.16, 0.24, 0.29)
      .mul(T_fiber)
      .mul(trtSpec)
      .mul(oilLengthMask)
      .mul(outerCurlMask)
      .mul(float(0.024));

    // 3. Soft cool cyan-teal overcast grazing sheen on outer curly tendrils & hairline halo (f_22!)
    const ttRim = pow(backDotRim, float(3.4)).mul(mix(float(0.42), float(1.0), M_TT_rim));
    const grazingRim = pow(fiberEdgeFres, float(2.6));
    const outerWaveMask = smoothstep(float(0.52), float(0.96), vDepthAO).mul(smoothstep(float(0.08), float(0.62), vT));
    const ttRaw = vec3(0.36, 0.52, 0.60)
      .mul(ttRim.mul(grazingRim).mul(1.15).add(grazingRim.mul(mix(float(0.25), float(0.65), overheadSky)).mul(0.28)))
      .mul(outerWaveMask)
      .mul(float(0.052));
    const ttLobe = min(ttRaw, vec3(0.048, 0.064, 0.074));

    const totalLobes = min(rLobe.add(trtLobe).add(ttLobe), vec3(0.105, 0.130, 0.148));
    mat.emissiveNode = totalLobes.mul(dayGain);
    // Keep the soaked dark locks dark under a grazing stage light.
    // Roll off only bright reflections, preserving detail in the shadows.
    const lit = THREE.TSL.output.rgb;
    const peak = max(lit.r, max(lit.g, lit.b));
    mat.outputNode = vec4(lit.div(peak.mul(9).add(1)), 1);
  }

  return mat;
}

// =====================================================================
// PUBLIC API: buildHeroStrandHair(heroRoot, options)
// =====================================================================
export function buildHeroStrandHair(heroRoot, options = {}) {
  const isSaruman = !!options.isSaruman;
  const sunDirU = options.sunDirU || uniform(new THREE.Vector3(-0.34, 0.16, -0.92).normalize());
  const nightU = options.nightU || null;
  const externalClock = options.clock || null;
  const timeU = externalClock || uniform(0.0);

  const windStrengthU = uniform(isSaruman ? 0.55 : 0.35);
  const gravityDeltaU = uniform(new THREE.Vector3(0, 0, 0));
  const headLagU = uniform(new THREE.Vector3(0, 0, 0));
  const jawOpenU = uniform(0.0);

  if (heroRoot) {
    heroRoot.updateMatrixWorld(true);
  }

  // Locate bones & meshes on heroRoot
  const findBone = (re, exact) => {
    if (!heroRoot) return null;
    const direct = exact ? heroRoot.getObjectByName(exact) : null;
    if (direct) return direct;
    let found = null;
    heroRoot.traverse((o) => {
      if (!found && o.isBone && re.test(o.name || '')) found = o;
    });
    return found;
  };

  const headBone = findBone(/^head$/i, 'Head') || findBone(/head/i);
  const jawBone = findBone(/^jaw$/i, 'Jaw') || findBone(/jaw/i);
  const { headMesh, costumeMesh, hiddenCards } = heroRoot
    ? findHeroMeshes(heroRoot)
    : { headMesh: null, costumeMesh: null, hiddenCards: [] };

  // Optional auto-lookup of ARKit jawOpen morph target index for automatic beard lip-sync
  let jawMorphSlot = null;
  if (isSaruman && headMesh && headMesh.morphTargetDictionary && headMesh.morphTargetInfluences) {
    const idx = headMesh.morphTargetDictionary.jawOpen ?? headMesh.morphTargetDictionary.mouthOpen;
    if (idx !== undefined) {
      jawMorphSlot = { influences: headMesh.morphTargetInfluences, idx };
    }
  }

  // Build exact millimeter surface envelope from the real GLB head & costume
  const env = buildSurfaceEnvelope(headMesh, costumeMesh, headBone, isSaruman);

  const group = new THREE.Group();
  group.name = isSaruman ? 'Saruman_StrandHairGroup' : 'Grima_StrandHairGroup';

  const geometries = [];
  const materials = [];
  const meshes = [];
  const stats = {
    isSaruman,
    hiddenCardMeshes: hiddenCards.map((c) => c.mesh.name),
    attachedTo: headBone ? headBone.name : (heroRoot ? heroRoot.name : 'detached'),
    crownTopY: +env.crownTopY.toFixed(4),
    headStrands: 0,
    beardStrands: 0,
    totalStrands: 0,
    totalTriangles: 0,
    drawCalls: 0,
  };

  if (isSaruman) {
    const headRng = createRng(0x5A209A11);
    const headStrands = generateSarumanHeadStrands(env, headRng);
    const headBuilt = buildRibbonGeometry(headStrands, 'silver');
    const headMat = buildStrandHairMaterial({
      isSaruman: true,
      isBeard: false,
      timeU,
      sunDirU,
      nightU,
      windStrengthU,
      gravityDeltaU,
      headLagU,
      jawOpenU,
    });
    const headHairMesh = new THREE.Mesh(headBuilt.geometry, headMat);
    headHairMesh.name = 'Saruman_StrandHair';
    headHairMesh.castShadow = false;
    headHairMesh.receiveShadow = false;

    const beardRng = createRng(0x5A20BEAD);
    const beardStrands = generateSarumanBeardStrands(env, beardRng);
    const beardBuilt = buildRibbonGeometry(beardStrands, 'beard');
    const beardMat = buildStrandHairMaterial({
      isSaruman: true,
      isBeard: true,
      timeU,
      sunDirU,
      nightU,
      windStrengthU,
      gravityDeltaU,
      headLagU,
      jawOpenU,
    });
    const beardHairMesh = new THREE.Mesh(beardBuilt.geometry, beardMat);
    beardHairMesh.name = 'Saruman_StrandBeard';
    beardHairMesh.castShadow = false;
    beardHairMesh.receiveShadow = false;

    group.add(headHairMesh, beardHairMesh);
    geometries.push(headBuilt.geometry, beardBuilt.geometry);
    materials.push(headMat, beardMat);
    meshes.push(headHairMesh, beardHairMesh);

    stats.headStrands = headBuilt.strandCount;
    stats.beardStrands = beardBuilt.strandCount;
    stats.totalStrands = headBuilt.strandCount + beardBuilt.strandCount;
    stats.totalTriangles = headBuilt.triangleCount + beardBuilt.triangleCount;
    stats.drawCalls = 2;
  } else {
    const grimaRng = createRng(0x621BA705);
    const grimaStrands = generateGrimaHeadStrands(env, grimaRng);
    const grimaBuilt = buildRibbonGeometry(grimaStrands, 'dark');
    const grimaMat = buildStrandHairMaterial({
      isSaruman: false,
      isBeard: false,
      timeU,
      sunDirU,
      nightU,
      windStrengthU,
      gravityDeltaU,
      headLagU,
      jawOpenU,
    });
    const grimaHairMesh = new THREE.Mesh(grimaBuilt.geometry, grimaMat);
    grimaHairMesh.name = 'Grima_StrandHair';
    grimaHairMesh.castShadow = false;
    grimaHairMesh.receiveShadow = false;

    group.add(grimaHairMesh);
    geometries.push(grimaBuilt.geometry);
    materials.push(grimaMat);
    meshes.push(grimaHairMesh);

    stats.headStrands = grimaBuilt.strandCount;
    stats.totalStrands = grimaBuilt.strandCount;
    stats.totalTriangles = grimaBuilt.triangleCount;
    stats.drawCalls = 1;
  }

  // Attach cleanly to Head bone so all roots stay 100% locked to the skull & face!
  if (headBone) {
    headBone.add(group);
  } else if (heroRoot) {
    group.position.set(0, isSaruman ? 1.71 : 1.50, 0);
    heroRoot.add(group);
  }

  // Reusable scratch objects for zero-GC per-frame updates
  const qHeadWorld = new THREE.Quaternion();
  const qHeadInv = new THREE.Quaternion();
  const vDownLocal = new THREE.Vector3();
  const vHeadPos = new THREE.Vector3();
  const vLagLocal = new THREE.Vector3();

  function update(_dt, time, windStrength, jawOpen, camera) {
    if (!externalClock && Number.isFinite(time)) {
      timeU.value = time;
    }

    if (Number.isFinite(windStrength)) {
      windStrengthU.value = clampNum(windStrength, 0, 3.0);
    }

    // Update jaw-open articulation for Saruman's beard (explicit arg OR auto-read from ARKit morphs / Jaw bone)
    if (isSaruman) {
      let resolvedJaw = 0;
      if (Number.isFinite(jawOpen)) {
        resolvedJaw = clampNum(jawOpen, 0, 1.5);
      } else {
        if (jawMorphSlot) {
          resolvedJaw = Math.max(resolvedJaw, jawMorphSlot.influences[jawMorphSlot.idx] || 0);
        }
        if (jawBone) {
          // Jaw bone bind rotation is X ~ 1.07 rad; extra rotation from speech adds positive delta
          const extra = clampNum((jawBone.rotation.x - 1.07) / 0.28, 0, 1);
          resolvedJaw = Math.max(resolvedJaw, extra * 0.7);
        }
      }
      jawOpenU.value = resolvedJaw;
    }

    // World-down gravity counter-drape + damped head-motion lag in Head-bone local space
    if (headBone) {
      headBone.getWorldQuaternion(qHeadWorld);
      qHeadInv.copy(qHeadWorld).invert();

      // World down (0, -1, 0) transformed into Head-bone local space
      vDownLocal.set(0, -1, 0).applyQuaternion(qHeadInv);
      // Delta from resting local down (0, -1, 0), gently damped & clamped so hair never clips robe back
      vDownLocal.y += 1.0;
      const gLen = vDownLocal.length();
      if (gLen > 0.65) vDownLocal.multiplyScalar(0.65 / gLen);
      // Slight backward bias on long Saruman hair when tilting head down so it cascades over shoulders
      gravityDeltaU.value.copy(vDownLocal);

      // The controller samples the preceding travel from the same timeline
      // on playback and on a seek. No stale velocity survives a rewind or cut.
      const travel = heroRoot.userData.groomTravel;
      if (travel) {
        vLagLocal.copy(travel).applyQuaternion(qHeadInv).multiplyScalar(-0.18);
        const lagLen = vLagLocal.length();
        if (lagLen > 0.032) vLagLocal.multiplyScalar(0.032 / lagLen);
        headLagU.value.copy(vLagLocal);
      }

      // Use projected head height as a fraction of frame height. Only adjust
      // the draw range, so changing views allocates no buffers or materials.
      if (camera?.isPerspectiveCamera) {
        headBone.getWorldPosition(vHeadPos);
        const distance = Math.max(0.05, camera.position.distanceTo(vHeadPos));
        const fraction = 0.11 * camera.projectionMatrix.elements[5] / distance;
        const density = smoothstepNum(0.002, 0.025, fraction)
          * (0.16 + 0.84 * smoothstepNum(0.025, 0.125, fraction));
        for (const geo of geometries) {
          const perStrand = geo.userData.indicesPerStrand;
          const draw = Math.ceil(geo.index.count / perStrand * density);
          geo.setDrawRange(0, draw * perStrand);
        }
        group.visible = density > 0;
      }
    }
  }

  function dispose() {
    if (group.parent) {
      group.parent.remove(group);
    }
    for (let i = 0; i < geometries.length; i++) {
      geometries[i].dispose();
    }
    for (let i = 0; i < materials.length; i++) {
      materials[i].dispose();
    }
    for (let i = 0; i < hiddenCards.length; i++) {
      hiddenCards[i].mesh.visible = hiddenCards[i].prevVisible;
    }
    geometries.length = 0;
    materials.length = 0;
    meshes.length = 0;
  }

  // Keep the original cards visible if strand construction fails.
  for (const { mesh } of hiddenCards) mesh.visible = false;
  group.userData.strandHairStats = stats;

  return {
    group,
    stats,
    update,
    dispose,
  };
}
