// Cinema-quality Weta-miniature Isengard Architecture & Shots 11–13 Hero Uruk-hai Ridge
// for public/crossing/muster.mjs (Three.js WebGPU / TSL).
//
// Exports:
//   1. buildCinemaRingWall(R, wallSlateAlb, wallSlateNrm, clock, cloudShadowAt, ENV_U)
//   2. buildCinemaHeroUrukRidge(scene, urukHeroFile, clock, earthAlb, earthNrm, smokeTex, ridgeOrigin, ENV_U)
import { MARCH_SPEED } from './musterFormation.mjs';
import { THREE, clone } from '../vendor/crossing-cf7c979f.mjs';

const {
  float, vec2, vec3, vec4, color, mix, max, min, clamp, smoothstep,
  sin, cos, abs, length, dot, pow, floor, fract, normalize, mx_noise_float,
  positionWorld, positionLocal, normalWorld, normalWorldGeometry,
  cameraPosition, cameraViewMatrix, transformNormalByViewMatrix,
  uv, texture, instancedBufferAttribute,
} = THREE.TSL;

// =====================================================================
// 3-AXIS WORLD-SPACE TRIPLANAR PBR & CYCLOPEAN ASHLAR TSL HELPERS
// =====================================================================
function ensureRepeatTex(tex) {
  if (!tex) return null;
  if (tex.wrapS !== THREE.RepeatWrapping) tex.wrapS = THREE.RepeatWrapping;
  if (tex.wrapT !== THREE.RepeatWrapping) tex.wrapT = THREE.RepeatWrapping;
  return tex;
}

function triplanarWeights(nrmNode, sharpness = 4.5) {
  const w = pow(abs(nrmNode).add(float(0.0001)), float(sharpness));
  return w.div(w.x.add(w.y).add(w.z));
}

/** True 3-axis world-space triplanar albedo (X=zy, Y=xz, Z=xy) — zero diagonal smearing on curved/angled faces! */
function sampleTriplanarAlbedo(tex, posNode, nrmNode, scaleU, scaleV = scaleU, sharpness = 4.5) {
  const w = triplanarWeights(nrmNode, sharpness);
  const sU = float(scaleU);
  const sV = float(scaleV);
  const cX = texture(tex, vec2(posNode.z.mul(sU), posNode.y.mul(sV))).rgb;
  const cY = texture(tex, vec2(posNode.x.mul(sU), posNode.z.mul(sU))).rgb;
  const cZ = texture(tex, vec2(posNode.x.mul(sU), posNode.y.mul(sV))).rgb;
  return cX.mul(w.x).add(cY.mul(w.y)).add(cZ.mul(w.z));
}

/** Whiteout 3-axis world-space triplanar normal perturbation (exact identity for flat normal, zero UV stretch!). */
function sampleTriplanarNormal(nrmTex, posNode, nrmNode, scaleU, scaleV = scaleU, strength = 1.0, sharpness = 4.5) {
  const n = normalize(nrmNode);
  const w = triplanarWeights(n, sharpness);
  const sU = float(scaleU);
  const sV = float(scaleV);
  const str = float(strength);

  const unpack = (raw) => {
    const t = raw.mul(float(2.0)).sub(float(1.0));
    return vec3(t.x.mul(str), t.y.mul(str), t.z);
  };
  const tX = unpack(texture(nrmTex, vec2(posNode.z.mul(sU), posNode.y.mul(sV))).rgb);
  const tY = unpack(texture(nrmTex, vec2(posNode.x.mul(sU), posNode.z.mul(sU))).rgb);
  const tZ = unpack(texture(nrmTex, vec2(posNode.x.mul(sU), posNode.y.mul(sV))).rgb);

  const wNX = vec3(abs(tX.z).mul(n.x), tX.y.add(n.y), tX.x.add(n.z));
  const wNY = vec3(tY.x.add(n.x), abs(tY.z).mul(n.y), tY.y.add(n.z));
  const wNZ = vec3(tZ.x.add(n.x), tZ.y.add(n.y), abs(tZ.z).mul(n.z));
  return normalize(wNX.mul(w.x).add(wNY.mul(w.y)).add(wNZ.mul(w.z)));
}

/** Evaluate 2D dressed cyclopean ashlar courses (strictly monotonic WGSL smoothstep edges, chiseled bevel slopes). */
function evalAshlarPlane(uCoord, vCoord, uSize, vSize, hMortarW = 0.092, vMortarW = 0.064) {
  const vScaled = vCoord.div(float(vSize));
  const row = floor(vScaled);
  const rowF = fract(vScaled);

  // Staggered running-bond courses + organic quarried block-length variation
  const rowHash = fract(sin(row.mul(float(127.1)).add(float(13.7))).mul(float(43758.5453)));
  const uShift = rowHash.mul(float(0.66)).add(float(0.24));
  const courseLenMul = mix(float(0.84), float(1.18), fract(rowHash.mul(float(3.71))));
  const uScaled = uCoord.div(float(uSize).mul(courseLenMul)).add(uShift);
  const col = floor(uScaled);
  const colF = fract(uScaled);

  // Hand-dressed stone chisel wobble on mortar grooves
  const wobble = mx_noise_float(vec2(uCoord.mul(float(0.58)), vCoord.mul(float(0.58)))).mul(float(0.016));
  const hDist = min(rowF, float(1.0).sub(rowF)).add(wobble);
  const vDist = min(colF, float(1.0).sub(colF)).add(wobble.mul(float(0.65)));

  const hFace = smoothstep(float(0.020), float(hMortarW), hDist);
  const vFace = smoothstep(float(0.015), float(vMortarW), vDist);
  const faceMask = min(hFace, vFace);

  const blockHash = fract(sin(col.mul(float(127.1)).add(row.mul(float(311.7)))).mul(float(43758.5453)));

  // Chiseled edge bevels (upper block edge tilts +V to catch overcast sky; lower edge tilts -V into shadow)
  const topLip = smoothstep(float(1.0 - hMortarW * 1.55), float(1.0 - 0.024), rowF)
    .mul(float(1.0).sub(smoothstep(float(1.0 - 0.022), float(1.0), rowF)));
  const botLip = float(1.0).sub(smoothstep(float(0.024), float(hMortarW * 1.55), rowF))
    .mul(smoothstep(float(0.0), float(0.022), rowF));
  const bevelV = topLip.sub(botLip);

  const rightLip = smoothstep(float(1.0 - vMortarW * 1.5), float(1.0 - 0.018), colF)
    .mul(float(1.0).sub(smoothstep(float(1.0 - 0.016), float(1.0), colF)));
  const leftLip = float(1.0).sub(smoothstep(float(0.018), float(vMortarW * 1.5), colF))
    .mul(smoothstep(float(0.0), float(0.016), colF));
  const bevelU = rightLip.sub(leftLip);

  return { faceMask, blockHash, bevelU, bevelV, topLip };
}

/** True 3-axis world-space triplanar cyclopean ashlar stonework (horizontal courses align seamlessly across 360°). */
function sampleTriplanarAshlar(posNode, nrmNode, courseH, blockW, hMortarW = 0.092, vMortarW = 0.064) {
  const w = triplanarWeights(nrmNode, 6.0);
  const pX = evalAshlarPlane(posNode.z, posNode.y, blockW, courseH, hMortarW, vMortarW);
  const pY = evalAshlarPlane(posNode.x, posNode.z, blockW * 0.85, blockW * 0.62, 0.062, 0.062);
  const pZ = evalAshlarPlane(posNode.x, posNode.y, blockW, courseH, hMortarW, vMortarW);

  const faceMask = pX.faceMask.mul(w.x).add(pY.faceMask.mul(w.y)).add(pZ.faceMask.mul(w.z));
  const blockHash = pX.blockHash.mul(w.x).add(pY.blockHash.mul(w.y)).add(pZ.blockHash.mul(w.z));
  const topLip = pX.topLip.mul(w.x).add(pZ.topLip.mul(w.z));
  const bevelVec = vec3(
    pZ.bevelU.mul(w.z).add(pY.bevelU.mul(w.y)),
    pX.bevelV.mul(w.x).add(pZ.bevelV.mul(w.z)),
    pX.bevelU.mul(w.x).add(pY.bevelV.mul(w.y)),
  );
  return { faceMask, blockHash, topLip, bevelVec };
}

// =====================================================================
// DETERMINISTIC NOISE & SELF-CONTAINED GEOMETRY BUILDERS
// =====================================================================
function hash2(ix, iz) {
  const n = Math.sin(ix * 127.1 + iz * 311.7) * 43758.5453123;
  return n - Math.floor(n);
}

function noise2(x, z) {
  const ix = Math.floor(x), iz = Math.floor(z);
  const fx = x - ix, fz = z - iz;
  const ux = fx * fx * (3 - 2 * fx);
  const uz = fz * fz * (3 - 2 * fz);
  const a = hash2(ix, iz);
  const b = hash2(ix + 1, iz);
  const c = hash2(ix, iz + 1);
  const d = hash2(ix + 1, iz + 1);
  return ((a + (b - a) * ux) + ((c - a) + (a - b - c + d) * ux) * uz) * 2 - 1;
}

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

/** Scale BoxGeometry face UVs to physical meters so masonry normal maps tile uniformly on every stone piece. */
function scaleBoxUVs(geo, sx, sy, sz, uvScale = 0.11) {
  const gu = geo.attributes.uv;
  if (!gu || gu.count < 24) return;
  const dims = [
    [sz, sy], // +X
    [sz, sy], // -X
    [sx, sz], // +Y
    [sx, sz], // -Y
    [sx, sy], // +Z
    [sx, sy], // -Z
  ];
  for (let f = 0; f < 6; f++) {
    const [fw, fh] = dims[f];
    for (let v = 0; v < 4; v++) {
      const i = f * 4 + v;
      gu.setXY(i, gu.getX(i) * fw * uvScale, gu.getY(i) * fh * uvScale);
    }
  }
}

function addMetricBox(parts, sx, sy, sz, px, py, pz, rx = 0, ry = 0, rz = 0, uvScale = 0.11) {
  const g = new THREE.BoxGeometry(sx, sy, sz);
  scaleBoxUVs(g, sx, sy, sz, uvScale);
  if (rx) g.rotateX(rx);
  if (ry) g.rotateY(ry);
  if (rz) g.rotateZ(rz);
  g.translate(px, py, pz);
  parts.push(g);
}

/** Battered 4-sided stone prism (wider bottom bw×bd tapering to tw×td over height h) with crisp planar face normals. */
function addBatteredPrism(parts, bw, bd, tw, td, h, px, py, pz, ry = 0, uvScale = 0.11) {
  const g = new THREE.BoxGeometry(1, 1, 1);
  const gp = g.attributes.position;
  for (let i = 0; i < gp.count; i++) {
    const x = gp.getX(i), y = gp.getY(i), z = gp.getZ(i);
    const isTop = y > 0;
    gp.setXYZ(i, x * (isTop ? tw : bw), y * h, z * (isTop ? td : bd));
  }
  scaleBoxUVs(g, (bw + tw) * 0.5, h, (bd + td) * 0.5, uvScale);
  g.computeVertexNormals();
  if (ry) g.rotateY(ry);
  g.translate(px, py, pz);
  parts.push(g);
}

function addPlacedGeo(parts, geo, px, py, pz, rx = 0, ry = 0, rz = 0) {
  if (rx) geo.rotateX(rx);
  if (ry) geo.rotateY(ry);
  if (rz) geo.rotateZ(rz);
  geo.translate(px, py, pz);
  parts.push(geo);
}

/**
 * Loft a crisp 4-facet diamond-beveled steel blade across vertical stations.
 * Each station is [xCenter, y, xPlus, xMinus, zThick].
 * Non-indexed so every bevel facet keeps razor-sharp flat specular normals!
 */
function addDiamondLoft(parts, stations) {
  const pos = [];
  const uvs = [];
  const ringOf = ([cx, y, xp, xm, zt]) => [
    [cx + xp, y, 0],
    [cx, y, -zt],
    [cx - xm, y, 0],
    [cx, y, zt],
  ];
  const pushTri = (a, b, c, vA, vB) => {
    pos.push(a[0], a[1], a[2], b[0], b[1], b[2], c[0], c[1], c[2]);
    uvs.push(0, vA, 1, vA, 0.5, vB);
  };
  const n = stations.length;
  for (let s = 0; s < n - 1; s++) {
    const rA = ringOf(stations[s]);
    const rB = ringOf(stations[s + 1]);
    const aTip = stations[s][2] <= 1e-5 && stations[s][3] <= 1e-5 && stations[s][4] <= 1e-5;
    const bTip = stations[s + 1][2] <= 1e-5 && stations[s + 1][3] <= 1e-5 && stations[s + 1][4] <= 1e-5;
    const vA = s / (n - 1), vB = (s + 1) / (n - 1);
    for (let i = 0; i < 4; i++) {
      const j = (i + 1) & 3;
      if (!aTip) pushTri(rA[i], rA[j], rB[i], vA, vB);
      if (!bTip) pushTri(rA[j], rB[j], rB[i], vA, vB);
    }
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
  g.computeVertexNormals();
  parts.push(g);
}

/**
 * Loft a sleek 4-facet diamond-beveled curved iron hook / thorn along a 2D XY spine.
 * Each point is [x, y, halfWidth, halfThick].
 */
function addCurvedSpike(parts, pts) {
  const pos = [];
  const uvs = [];
  const rings = pts.map(([x, y, hw, ht], k) => {
    const prev = pts[Math.max(0, k - 1)];
    const next = pts[Math.min(pts.length - 1, k + 1)];
    let tx = next[0] - prev[0], ty = next[1] - prev[1];
    const len = Math.hypot(tx, ty) || 1;
    tx /= len; ty /= len;
    const nx = -ty, ny = tx;
    return [
      [x + nx * hw, y + ny * hw, 0],
      [x, y, ht],
      [x - nx * hw, y - ny * hw, 0],
      [x, y, -ht],
    ];
  });
  const pushTri = (a, b, c, vA, vB) => {
    pos.push(a[0], a[1], a[2], b[0], b[1], b[2], c[0], c[1], c[2]);
    uvs.push(0, vA, 1, vA, 0.5, vB);
  };
  const n = pts.length;
  for (let s = 0; s < n - 1; s++) {
    const rA = rings[s], rB = rings[s + 1];
    const aTip = pts[s][2] <= 1e-5 && pts[s][3] <= 1e-5;
    const bTip = pts[s + 1][2] <= 1e-5 && pts[s + 1][3] <= 1e-5;
    const vA = s / (n - 1), vB = (s + 1) / (n - 1);
    for (let i = 0; i < 4; i++) {
      const j = (i + 1) & 3;
      if (!aTip) pushTri(rA[i], rA[j], rB[i], vA, vB);
      if (!bTip) pushTri(rA[j], rB[j], rB[i], vA, vB);
    }
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
  g.computeVertexNormals();
  parts.push(g);
}

// =====================================================================
// EXPORT 1: 1:1 FILM RING WALL OF ISENGARD (MATCHES f_19.jpg + WETA AERIAL!)
// - Low, thick, battered weathered cool buff-grey cyclopean masonry (wallH = 11.8m)
// - Broad evenly-spaced rectangular buttress-piers (~31m pitch) + shallow recessed
//   blind stone arches along the inner wall face (zero fairytale crenellations!)
// - Low brutalist outward-flaring V-bastions at the 24 polygonal corners
// - Low rugged cyclopean South Tunnel Gate (y = 0..14.4m, NO tall twin turrets!)
//   + screen-left arched culvert opening (angle ~ +0.18 rad, right by Saruman's Staff!)
// 3 draw calls total: main stonework, recessed dark arch trim/voussoirs, iron bars!
// =====================================================================
export function buildCinemaRingWall(R = 575, wallSlateAlb, wallSlateNrm, clock, cloudShadowAt, ENV_U = null) {
  const group = new THREE.Group();
  const cShad = (clock && typeof cloudShadowAt === 'function')
    ? cloudShadowAt(positionWorld.xz, clock)
    : float(1.0);

  // 1. True 3-axis world-space triplanar cyclopean ashlar stonework shader (f_19.jpg / Panel 8 1:1!)
  //    Zero diagonal x+z UV smearing on curved polygonal walls, crisp horizontal stone courses,
  //    recessed dark mortar seams, weathered damp moss/soot footing (y = 0..4.5m), vertical
  //    rain-runoff streaks, and chiseled specular coping bevel highlights!
  const slateAlbTex = ensureRepeatTex(wallSlateAlb);
  const slateNrmTex = ensureRepeatTex(wallSlateNrm);
  const geomN = normalize(normalWorldGeometry);

  const buildCyclopeanWallMat = ({
    courseH,
    blockW,
    hMortarW,
    vMortarW,
    toneScale,
    baseTint,
    fallbackDark,
    fallbackLight,
    baseRough,
    metalness,
    nrmStrength,
    bevelStrength,
    copingGain,
  }) => {
    const mat = new THREE.MeshStandardNodeMaterial({ roughness: baseRough, metalness, envMapIntensity: 0.85 });
    const ashlar = sampleTriplanarAshlar(positionWorld, geomN, courseH, blockW, hMortarW, vMortarW);

    // Multi-scale 3D macro weathering & surface grain (zero diagonal smearing)
    const macroVar = mx_noise_float(positionWorld.mul(float(0.022)).add(vec3(3.7, 1.1, -8.2))).mul(float(0.5)).add(float(0.5));
    const midChisel = mx_noise_float(positionWorld.mul(float(0.16))).mul(float(0.5)).add(float(0.5));
    const fineGrit = mx_noise_float(positionWorld.mul(float(0.55))).mul(float(0.12)).add(float(0.94));

    // Top coping / horizontal parapet cap mask + upper parapet crest band
    const topCoping = smoothstep(float(0.58), float(0.92), geomN.y);
    const crestBand = smoothstep(float(10.5), float(12.3), positionWorld.y);

    // True 3D vertical rain-runoff streaks weeping down from parapet coping & ledges
    const streakN1 = mx_noise_float(vec3(positionWorld.x.mul(float(0.22)), positionWorld.y.mul(float(0.032)), positionWorld.z.mul(float(0.22)))).mul(float(0.5)).add(float(0.5));
    const streakN2 = mx_noise_float(vec3(positionWorld.x.mul(float(0.64)), positionWorld.y.mul(float(0.072)), positionWorld.z.mul(float(0.64)))).mul(float(0.5)).add(float(0.5));
    const streakRaw = smoothstep(float(0.36), float(0.76), streakN1.mul(float(0.62)).add(streakN2.mul(float(0.38))));
    const belowCrest = float(1.0).sub(smoothstep(float(11.8), float(14.8), positionWorld.y));
    const rainRunoff = streakRaw.mul(topCoping.oneMinus()).mul(belowCrest);

    // Weathered damp moss & soot footing (y = 0..4.5m with organic noisy edge)
    const footJitter = mx_noise_float(vec3(positionWorld.x.mul(float(0.09)), float(2.4), positionWorld.z.mul(float(0.09)))).mul(float(1.25));
    const baseDry = smoothstep(float(0.0), float(4.5), positionWorld.y.add(footJitter));
    const dampSoot = mix(vec3(0.42, 0.43, 0.40), vec3(1.0, 1.0, 1.0), baseDry);

    const mossN = mx_noise_float(vec3(positionWorld.x.mul(float(0.17)), positionWorld.y.mul(float(0.24)), positionWorld.z.mul(float(0.17)))).mul(float(0.5)).add(float(0.5));
    const mortarMossBias = ashlar.faceMask.oneMinus().mul(float(0.42));
    const footMoss = baseDry.oneMinus()
      .mul(smoothstep(float(0.32), float(0.74), mossN.add(mortarMossBias)))
      .mul(float(0.58));

    // 3-axis world-space triplanar slate albedo (broad + close-up detail blend)
    let stoneAlb;
    if (slateAlbTex) {
      const triBroad = sampleTriplanarAlbedo(slateAlbTex, positionWorld, geomN, 0.062, 0.082, 5.0);
      const triDetail = sampleTriplanarAlbedo(slateAlbTex, positionWorld, geomN, 0.21, 0.24, 5.0);
      stoneAlb = mix(triBroad, triDetail, float(0.24)).mul(float(toneScale)).mul(baseTint);
    } else {
      stoneAlb = mix(color(fallbackDark), color(fallbackLight), macroVar.mul(float(0.65)).add(midChisel.mul(float(0.35))));
    }

    // Per-block cyclopean stone tonal variation + deeply recessed dark mortar seams
    const blockTone = mix(float(0.76), float(1.26), ashlar.blockHash)
      .mul(mix(float(0.84), float(1.14), macroVar))
      .mul(fineGrit);
    const mortarShade = mix(float(0.26), float(1.0), ashlar.faceMask);
    const runoffShade = mix(float(1.0), float(0.68), rainRunoff);

    let shadedStone = stoneAlb.mul(blockTone).mul(mortarShade).mul(runoffShade);
    // Blend damp olive-slate moss along lower 0..4.5m footing & damp mortar crevices
    shadedStone = mix(shadedStone, color(0x1f271b).mul(mix(float(0.70), float(1.15), mossN)), footMoss);

    // 3-axis world-space triplanar normal map + procedural chiseled cyclopean ashlar bevel normal
    let wallWorldN = geomN;
    if (slateNrmTex) {
      wallWorldN = sampleTriplanarNormal(slateNrmTex, positionWorld, geomN, 0.064, 0.084, nrmStrength, 5.0);
    }
    const bevelPerturb = vec3(
      ashlar.bevelVec.x.mul(float(bevelStrength * 0.72)),
      ashlar.bevelVec.y.mul(float(bevelStrength)),
      ashlar.bevelVec.z.mul(float(bevelStrength * 0.72)),
    );
    wallWorldN = normalize(wallWorldN.add(bevelPerturb));
    mat.normalNode = transformNormalByViewMatrix(wallWorldN, cameraViewMatrix);

    // Chiseled specular coping bevel highlights + subtle grazing rim on parapet & course lips
    const viewDir = normalize(cameraPosition.sub(positionWorld));
    const fres = clamp(float(1.0).sub(max(float(0.0), dot(wallWorldN, viewDir))), float(0.0001), float(1.0));
    const bevelRim = pow(fres, float(3.4)).mul(max(topCoping.mul(float(0.85)), crestBand.mul(ashlar.topLip.mul(float(0.70)).add(float(0.20)))));

    const copingLift = shadedStone.mul(float(1.34)).add(vec3(0.030, 0.034, 0.036).mul(float(copingGain)));
    const courseLipHi = vec3(0.024, 0.027, 0.029).mul(ashlar.topLip).mul(baseDry).mul(float(copingGain));
    const rimHi = vec3(0.055, 0.062, 0.068).mul(bevelRim).mul(float(copingGain));

    mat.colorNode = mix(shadedStone, copingLift, topCoping).add(courseLipHi).add(rimHi).mul(dampSoot).mul(cShad);

    // Physically grounded roughness: matte mortar (0.96), rough stone face (0.88), wet streaks & damp footing (0.56), chiseled coping bevels (0.44)
    const wetSheen = max(rainRunoff.mul(float(0.58)), baseDry.oneMinus().mul(float(0.52)));
    const chiseledSheen = max(topCoping.mul(float(0.78)), ashlar.topLip.mul(float(0.46)));
    const smoothFactor = clamp(max(wetSheen, chiseledSheen), float(0.0), float(0.92));
    const faceRough = mix(float(baseRough), float(0.44), smoothFactor);
    mat.roughnessNode = mix(float(0.96), faceRough, ashlar.faceMask);

    return mat;
  };

  const wallMat = buildCyclopeanWallMat({
    courseH: 1.15,
    blockW: 2.65,
    hMortarW: 0.095,
    vMortarW: 0.068,
    toneScale: 0.64,
    baseTint: vec3(0.94, 0.95, 0.92),
    fallbackDark: 0x252a2f,
    fallbackLight: 0x41474d,
    baseRough: 0.89,
    metalness: 0.07,
    nrmStrength: 1.35,
    bevelStrength: 0.36,
    copingGain: 1.0,
  });

  // 2. Dark dressed cyclopean stone trim (shallow recessed blind arch niches, tunnel vault ribs & South Gate voussoirs)
  const trimMat = buildCyclopeanWallMat({
    courseH: 0.85,
    blockW: 1.85,
    hMortarW: 0.088,
    vMortarW: 0.064,
    toneScale: 0.42,
    baseTint: vec3(0.88, 0.91, 0.94),
    fallbackDark: 0x15191e,
    fallbackLight: 0x292f36,
    baseRough: 0.80,
    metalness: 0.16,
    nrmStrength: 1.15,
    bevelStrength: 0.30,
    copingGain: 0.78,
  });

  // 3. Forged blackened iron arch straps & low portcullis grate bars
  const ironMat = new THREE.MeshStandardNodeMaterial({ roughness: 0.40, metalness: 0.84 });
  const ironVar = mx_noise_float(positionWorld.mul(0.9)).mul(0.12).add(0.94);
  ironMat.colorNode = color(0x1a1e24).mul(ironVar).mul(cShad);

  const stoneParts = [];
  const trimParts = [];
  const ironParts = [];

  // -------------------------------------------------------------------
  // A. 24-SIDED LOW BATTERED CYCLOPEAN RING WALL + BUTTRESS PIERS +
  //    SHALLOW RECESSED STONE ARCHES + LOW OUTWARD V-BASTIONS
  // -------------------------------------------------------------------
  const sides = 24;
  const wallH = 11.8;
  const halfStep = Math.PI / sides;
  const chordLen = 2 * R * Math.tan(halfStep) + 2.8;
  const cornerR = R / Math.cos(halfStep);

  const addSegBox = (aMid, localX, py, localZ, sx, sy, sz, target = stoneParts, rz = 0) => {
    const sinA = Math.sin(aMid), cosA = Math.cos(aMid);
    const wx = sinA * (R + localZ) + cosA * localX;
    const wz = cosA * (R + localZ) - sinA * localX;
    addMetricBox(target, sx, sy, sz, wx, py, wz, 0, aMid, rz);
  };

  const addSegBattered = (aMid, localX, py, localZ, bw, bd, tw, td, h, target = stoneParts) => {
    const sinA = Math.sin(aMid), cosA = Math.cos(aMid);
    const wx = sinA * (R + localZ) + cosA * localX;
    const wz = cosA * (R + localZ) - sinA * localX;
    addBatteredPrism(target, bw, bd, tw, td, h, wx, py, wz, aMid);
  };

  /**
   * Build a low rugged cyclopean arched Stone Tunnel Gate / Culvert cleanly inside a wall segment
   * (`y = 0..14.4m`, thick battered flanking piers, dark iron-bound stone arch, NO tall fairytale turrets!).
   */
  const addCyclopeanArchGate = (aMid, centerX, archHalfW, springY, archRise, withPortcullis) => {
    const tunnelDepth = 16.4;
    const pierH = wallH + 2.6; // 14.4m — low brutalist flankers hugging the Ring Wall silhouette!

    // Thick battered stone flanking cheek-piers rooted deeply to y = -3.8m (zero gaps at y = 0!)
    for (const sgn of [-1, 1]) {
      const px = centerX + sgn * (archHalfW + 4.4);
      addSegBattered(aMid, px, (pierH - 3.8) * 0.5, 0.0, 9.4, 19.6, 7.6, 15.6, pierH + 3.8);
      // Flat beveled cyclopean cap slab on each flanking pier
      addSegBox(aMid, px, pierH + 0.45, 0.0, 8.2, 0.9, 16.2);
      // Moulded stone impost ledge where the arch springs
      addSegBox(aMid, centerX + sgn * (archHalfW + 0.9), springY, 0.0, 2.2, 0.85, tunnelDepth + 0.8, trimParts);
    }

    // Radial cyclopean stone arch ring + spandrel masonry fill flush to top parapet (y = 12.6m)
    const archSegs = 13;
    const sinA = Math.sin(aMid), cosA = Math.cos(aMid);
    const placeInSeg = (lx, ly, lz, sx, sy, sz, rz, target) => {
      const wx = sinA * (R + lz) + cosA * lx;
      const wz = cosA * (R + lz) - sinA * lx;
      const g = new THREE.BoxGeometry(sx, sy, sz);
      scaleBoxUVs(g, sx, sy, sz, 0.11);
      if (rz) g.rotateZ(rz);
      if (aMid) g.rotateY(aMid);
      g.translate(wx, ly, wz);
      target.push(g);
    };

    for (let s = 0; s < archSegs; s++) {
      const t0 = (s / archSegs) * Math.PI;
      const t1 = ((s + 1) / archSegs) * Math.PI;
      const x0 = -Math.cos(t0) * archHalfW;
      const y0 = springY + Math.sin(t0) * archRise;
      const x1 = -Math.cos(t1) * archHalfW;
      const y1 = springY + Math.sin(t1) * archRise;
      const dx = x1 - x0, dy = y1 - y0;
      const segLen = Math.hypot(dx, dy);
      const segAngle = Math.atan2(dy, dx);
      const nx = -dy / segLen, ny = dx / segLen;
      const archThick = 2.0;
      const cx = centerX + (x0 + x1) * 0.5 + nx * (archThick * 0.5);
      const cy = (y0 + y1) * 0.5 + ny * (archThick * 0.5);

      // Main stone vault ring segment
      placeInSeg(cx, cy, 0.0, segLen + 0.30, archThick, tunnelDepth, segAngle, stoneParts);

      // Spandrel masonry filling cleanly up to the continuous wall parapet deck (y = 12.2m)
      const spTop = wallH + 0.4;
      const spBot = cy + 0.4;
      if (spTop > spBot + 0.15) {
        const spH = spTop - spBot;
        placeInSeg(centerX + (x0 + x1) * 0.5, spBot + spH * 0.5, 0.0, Math.abs(x1 - x0) + 0.45, spH, 13.4, 0, stoneParts);
      }

      // Alternating dark weathered stone voussoirs framing inner (-Z) & outer (+Z) portals
      const isKey = s === Math.floor(archSegs / 2);
      const vTarget = (s % 2 === 0 || isKey) ? trimParts : stoneParts;
      const vThick = isKey ? 2.5 : 2.1;
      const vx = centerX + (x0 + x1) * 0.5 + nx * (vThick * 0.48);
      const vy = (y0 + y1) * 0.5 + ny * (vThick * 0.48);
      for (const zDir of [-1, 1]) {
        placeInSeg(vx, vy, zDir * (tunnelDepth * 0.5 + 0.25), segLen * 0.96, vThick, 1.1, segAngle, vTarget);
        placeInSeg(
          centerX + (x0 + x1) * 0.5 + nx * 0.12,
          (y0 + y1) * 0.5 + ny * 0.12,
          zDir * (tunnelDepth * 0.5 + 0.65),
          segLen + 0.06, 0.30, 0.34, segAngle, ironParts,
        );
      }
      // Interior dark vault rib
      placeInSeg(centerX + (x0 + x1) * 0.5 + nx * 0.25, (y0 + y1) * 0.5 + ny * 0.25, 0.0, segLen, 0.65, 1.2, segAngle, trimParts);
    }

    // Continuous flat parapet coping curbs over the arch crown (NO tall upper sky-bridge!)
    addSegBox(aMid, centerX, wallH + 0.95, 4.6, archHalfW * 2.0 + 3.0, 1.3, 1.8);
    addSegBox(aMid, centerX, wallH + 0.85, -4.6, archHalfW * 2.0 + 3.0, 1.1, 1.3);

    // Optional raised blackened iron portcullis bars tucked cleanly inside the upper arch
    if (withPortcullis) {
      const barBottom = springY + archRise * 0.38;
      for (const zOff of [-6.2, 6.2]) {
        for (let b = -4; b <= 4; b++) {
          const bx = b * (archHalfW * 0.21);
          const u = clampNum(bx / archHalfW, -0.98, 0.98);
          const topY = springY + Math.sqrt(Math.max(0, 1 - u * u)) * archRise + 0.25;
          const barH = topY - barBottom;
          if (barH <= 0.5) continue;
          placeInSeg(centerX + bx, barBottom + barH * 0.5, zOff, 0.28, barH, 0.28, 0, ironParts);
        }
        for (const fracY of [0.46, 0.70]) {
          const cy = springY + archRise * fracY;
          const halfSpan = Math.sqrt(Math.max(0.04, 1 - fracY * fracY)) * archHalfW;
          placeInSeg(centerX, cy, zOff, halfSpan * 2.0 + 0.2, 0.28, 0.34, 0, ironParts);
        }
      }
    }
  };

  /**
   * Build a battered cyclopean curtain wall span with broad evenly-spaced rectangular
   * buttress-piers (~31m pitch) and shallow recessed stone arches along the inner face (f_19.jpg!).
   */
  const addCurtainSpan = (aMid, xStart, xEnd) => {
    const len = xEnd - xStart;
    if (len < 3.0) return;
    const xMid = (xStart + xEnd) * 0.5;
    // Main low thick battered curtain wall core rooted deeply to y = -3.8m (y = -3.8..11.8m)
    addSegBattered(aMid, xMid, (wallH - 3.8) * 0.5, 0.0, len, 15.4, len, 10.4, wallH + 3.8);
    // Grounded outer & inner battered earthen-stone talus footing skirts (y = -3.8..+3.2m / +2.2m) — zero y = 0 gaps!
    addSegBattered(aMid, xMid, -0.3, 7.6, len, 5.6, len, 2.0, 7.0);
    addSegBattered(aMid, xMid, -0.8, -7.1, len, 4.6, len, 1.6, 6.0);
    // Continuous flat parapet walk curbs (NO medieval fairytale crenellation merlons!)
    addSegBox(aMid, xMid, wallH + 0.45, 4.3, len, 1.1, 1.8);
    addSegBox(aMid, xMid, wallH + 0.40, -4.4, len, 0.9, 1.2);

    // Broad evenly-spaced rectangular buttress-piers every ~31m + shallow recessed blind arches!
    const bayCount = Math.max(1, Math.round(len / 31.0));
    const bayW = len / bayCount;
    for (let b = 0; b <= bayCount; b++) {
      const px = xStart + b * bayW;
      // Skip piers right at segment ends where corner V-bastions already anchor
      if (b > 0 && b < bayCount) {
        // Broad battered buttress pier rising ~1.7m above parapet & rooted to y = -3.8m (f_19.jpg!)
        addSegBattered(aMid, px, (wallH + 1.7 - 3.8) * 0.5, -0.4, 6.4, 17.6, 5.0, 12.8, wallH + 5.5);
        addSegBox(aMid, px, wallH + 1.95, -0.4, 5.5, 0.75, 13.4);
      }
      // Shallow recessed blind stone arch bay between adjacent piers on the inner Orthanc-facing wall!
      if (b < bayCount && bayW >= 18.0) {
        const bx = xStart + (b + 0.5) * bayW;
        const archW = Math.min(20.5, bayW - 7.8);
        // Shadowed shallow recessed stone arch niche panel on inner (-Z) battered face
        addSegBox(aMid, bx, 4.4, -6.45, archW, 7.2, 0.9, trimParts);
        // Segmental stone arch brow & corbelled relieving lintel above the shallow recess
        addSegBox(aMid, bx, 8.5, -5.95, archW + 1.6, 1.2, 1.3, stoneParts);
        addSegBox(aMid, bx, 7.8, -6.25, archW * 0.72, 1.3, 0.95, trimParts);
        // Crisp low battered cyclopean parapet battlement blocks framing each bay (f_19.jpg!)
        const merlonSpan = bayW - 7.4;
        const mCount = Math.max(2, Math.round(merlonSpan / 7.8));
        const mPitch = merlonSpan / mCount;
        const mStart = bx - merlonSpan * 0.5 + mPitch * 0.5;
        for (let m = 0; m < mCount; m++) {
          const mx = mStart + m * mPitch;
          addSegBattered(aMid, mx, wallH + 1.15, 4.35, mPitch * 0.72, 2.05, mPitch * 0.62, 1.45, 1.45, stoneParts);
        }
      }
    }
  };

  for (let i = 0; i < sides; i++) {
    const aMid = (i / sides) * Math.PI * 2;
    if (i === 0) {
      // STRICTLY ONE main monumental South Tunnel Gate of Isengard (x = 0, z = +575m)
      // straddling the straight pale-stone South Causeway (|x| < 10.2m), matching Tolkien canon
      // and the iconic Two Towers aerial establishing shot (NO duplicate southern gates!).
      addCurtainSpan(aMid, -chordLen * 0.5, -18.5);
      addCyclopeanArchGate(aMid, 0.0, 10.2, 4.2, 6.2, true);
      addCurtainSpan(aMid, 18.5, chordLen * 0.5);
    } else if (i === 10) {
      // Lore-accurate Northeast River Angren water-portcullis breach ONLY on the far back wall
      // (aMid = 150°, low iron-barred water arch — NOT a second road gate!).
      addCurtainSpan(aMid, -chordLen * 0.5, -13.5);
      addCyclopeanArchGate(aMid, 0.0, 5.4, 1.4, 3.6, true);
      addCurtainSpan(aMid, 13.5, chordLen * 0.5);
    } else {
      addCurtainSpan(aMid, -chordLen * 0.5, chordLen * 0.5);
    }

    // Low brutalist V-shaped outward-flaring corner bastions at every polygon vertex (24 corners, Weta aerial 1:1!)
    const aV = ((i + 0.5) / sides) * Math.PI * 2;
    const sinV = Math.sin(aV), cosV = Math.cos(aV);
    const vx = sinV * (cornerR + 2.8);
    const vz = cosV * (cornerR + 2.8);
    const bastH = wallH + 2.8; // 14.6m low brutalist corner spur

    // Central battered angular bastion core spur rooted deeply to y = -3.8m + flat coping cap
    addBatteredPrism(stoneParts, 11.6, 16.8, 8.2, 11.6, bastH + 3.8, vx, (bastH - 3.8) * 0.5, vz, aV);
    addMetricBox(stoneParts, 8.8, 0.85, 12.2, vx, bastH + 0.4, vz, 0, aV, 0);
    // Deep battered outer footing plinth on bastion prow (y = -3.8..+4.0m)
    addBatteredPrism(stoneParts, 14.6, 20.2, 11.0, 15.8, 7.8, vx + sinV * 1.8, 0.1, vz + cosV * 1.8, aV);

    // Twin angled outward-flaring V-wings flanking each corner vertex (matching Weta aerial silhouette!)
    for (const sgn of [-1, 1]) {
      const wingAngle = aV + sgn * 0.44;
      const wx = vx + cosV * sgn * 5.6 + sinV * 3.0;
      const wz = vz - sinV * sgn * 5.6 + cosV * 3.0;
      const wingH = wallH + 3.0;
      addBatteredPrism(stoneParts, 7.6, 25.4, 5.2, 20.5, wingH + 3.8, wx, (wingH - 3.8) * 0.5, wz, wingAngle);
      addBatteredPrism(stoneParts, 9.6, 27.6, 7.2, 23.6, 7.6, wx + sinV * 1.1, 0.0, wz + cosV * 1.1, wingAngle);
      // Clean continuous flat stone cap along each V-wing crest (NO fairytale castle merlons!)
      addMetricBox(stoneParts, 5.6, 0.8, 21.0, wx, wingH + 0.4, wz, 0, wingAngle, 0);
    }
  }

  // Merge into 3 lean draw calls total!
  const ringWallMesh = new THREE.Mesh(mergeGeos(stoneParts), wallMat);
  const recessTrimMesh = new THREE.Mesh(mergeGeos(trimParts), trimMat);
  const portcullisMesh = new THREE.Mesh(mergeGeos(ironParts), ironMat);
  ringWallMesh.name = 'IsengardRingWallStone';
  recessTrimMesh.name = 'IsengardGateRecessTrim';
  portcullisMesh.name = 'IsengardGatePortcullis';
  for (const m of [ringWallMesh, recessTrimMesh, portcullisMesh]) {
    m.receiveShadow = true;
    m.castShadow = false;
    m.frustumCulled = false;
    group.add(m);
  }
  return group;
}

function clampNum(v, lo, hi) {
  return v < lo ? lo : v > hi ? hi : v;
}

/**
 * Generate a deterministic weathered White Hand of Saruman chalk-paint alpha mask
 * (`256 × 512` CanvasTexture matching tall Uruk-hai war banners).
 * Positioned in the upper-mid cloth (`u ≈ 0.44, v ≈ 0.62`) clear of bottom & trailing tatters,
 * with organic splayed fingers, palm-hollow texture, chalk drips, and cloth-weave distress.
 */
function buildWhiteHandTexture() {
  if (typeof document === 'undefined') return null;
  const W = 256, H = 512;
  const canvas = document.createElement('canvas');
  canvas.width = W;
  canvas.height = H;
  const ctx = canvas.getContext('2d');
  if (!ctx) return null;

  ctx.clearRect(0, 0, W, H);

  // Deterministic PRNG for organic hand-slapped brush grit & paint splatters
  let seed = 4219;
  const rnd = () => ((seed = (seed * 16807) % 2147483647) / 2147483647);

  // Hand center in canvas space (flipY=true -> canvas y=0 is top uv.y=1, y=H is bottom uv.y=0)
  const cx = 112;
  const cy = 204;

  // Helper to paint an organic tapered finger/thumb capsule with subtle knuckle bulge
  const drawFinger = (x0, y0, x1, y1, rBase, rTip) => {
    const dx = x1 - x0, dy = y1 - y0;
    const len = Math.hypot(dx, dy) || 1;
    const nx = -dy / len, ny = dx / len;
    const steps = 18;
    for (let s = 0; s <= steps; s++) {
      const f = s / steps;
      // Slight organic curve + middle-knuckle swell
      const bend = Math.sin(f * Math.PI) * 2.2;
      const knuckle = Math.exp(-(((f - 0.52) / 0.18) ** 2)) * 1.4;
      const r = (rBase + (rTip - rBase) * Math.pow(f, 0.82) + knuckle) * (0.94 + rnd() * 0.12);
      const px = x0 + dx * f + nx * (bend + (rnd() - 0.5) * 1.6);
      const py = y0 + dy * f + ny * (bend + (rnd() - 0.5) * 1.6);
      ctx.beginPath();
      ctx.arc(px, py, Math.max(1.5, r), 0, Math.PI * 2);
      ctx.fill();
    }
  };

  ctx.fillStyle = '#ffffff';

  // 1. Broad hand-slapped palm & tapered wrist heel
  ctx.beginPath();
  ctx.moveTo(cx - 24, cy + 72); // left wrist heel
  ctx.bezierCurveTo(cx - 42, cy + 44, cx - 44, cy + 12, cx - 35, cy - 16); // outer thumb-side palm
  ctx.bezierCurveTo(cx - 18, cy - 26, cx + 18, cy - 26, cx + 38, cy - 8);  // knuckle ridge
  ctx.bezierCurveTo(cx + 45, cy + 18, cx + 38, cy + 52, cx + 22, cy + 72); // ulnar outer palm
  ctx.bezierCurveTo(cx + 8, cy + 82, cx - 10, cy + 82, cx - 24, cy + 72);  // wrist base
  ctx.closePath();
  ctx.fill();

  // Softly jagged chalky palm-edge dabs for authentic rough slapped paint silhouette
  for (let i = 0; i < 42; i++) {
    const a = rnd() * Math.PI * 2;
    const radX = 28 + rnd() * 14;
    const radY = 34 + rnd() * 24;
    ctx.beginPath();
    ctx.arc(cx + Math.cos(a) * radX, cy + 26 + Math.sin(a) * radY, 3.5 + rnd() * 6.5, 0, Math.PI * 2);
    ctx.fill();
  }

  // 2. Five outstretched, slightly splayed fingers of Saruman's White Hand
  drawFinger(cx - 30, cy + 42, cx - 72, cy + 2, 11.5, 6.2);   // Thumb (bold left splay)
  drawFinger(cx - 27, cy - 12, cx - 48, cy - 92, 9.2, 5.2);   // Index finger
  drawFinger(cx - 5,  cy - 18, cx - 8,  cy - 110, 9.6, 5.4);  // Tall middle finger
  drawFinger(cx + 16, cy - 14, cx + 28, cy - 96, 8.8, 5.0);   // Ring finger
  drawFinger(cx + 33, cy - 2,  cx + 58, cy - 68, 7.6, 4.4);   // Pinky finger

  // 3. Faint chalk-paint rain drips running down below the wrist heel
  for (let d = 0; d < 5; d++) {
    const dx = cx - 22 + d * 11 + (rnd() - 0.5) * 4;
    const dripLen = 14 + rnd() * 26;
    ctx.fillStyle = `rgba(255,255,255,${(0.45 + rnd() * 0.35).toFixed(2)})`;
    ctx.beginPath();
    ctx.moveTo(dx - 2.6, cy + 72);
    ctx.lineTo(dx + 2.6, cy + 72);
    ctx.lineTo(dx + (rnd() - 0.5) * 2.0, cy + 72 + dripLen);
    ctx.closePath();
    ctx.fill();
  }

  // 4. Dry-brush paint splatter specks around the splayed hand
  for (let s = 0; s < 55; s++) {
    const sx = cx + (rnd() - 0.5) * 165;
    const sy = cy - 12 + (rnd() - 0.5) * 230;
    const dist = Math.hypot((sx - cx) * 1.1, sy - cy);
    if (dist < 42 || dist > 118) continue;
    ctx.fillStyle = `rgba(255,255,255,${(0.28 + rnd() * 0.45).toFixed(2)})`;
    ctx.beginPath();
    ctx.arc(sx, sy, 0.9 + rnd() * 2.4, 0, Math.PI * 2);
    ctx.fill();
  }

  // 5. Realistic palm-hollow pressure gap & weathered wool cloth-weave show-through
  ctx.globalCompositeOperation = 'destination-out';
  // Subtle hollow in center of palm where hand slap pressed less paint onto coarse wool
  const palmGrad = ctx.createRadialGradient(cx + 2, cy + 28, 3, cx + 2, cy + 28, 24);
  palmGrad.addColorStop(0, 'rgba(0,0,0,0.48)');
  palmGrad.addColorStop(0.6, 'rgba(0,0,0,0.22)');
  palmGrad.addColorStop(1, 'rgba(0,0,0,0.0)');
  ctx.fillStyle = palmGrad;
  ctx.beginPath();
  ctx.arc(cx + 2, cy + 28, 24, 0, Math.PI * 2);
  ctx.fill();

  // Horizontal & vertical woven wool thread scratches eating through weathered chalk paint
  for (let y = 80; y < 325; y += 3) {
    ctx.fillStyle = `rgba(0,0,0,${(0.08 + rnd() * 0.16).toFixed(2)})`;
    ctx.fillRect(24, y, W - 48, 1);
  }
  for (let k = 0; k < 28; k++) {
    const gx = 32 + rnd() * (W - 64);
    const gy = 88 + rnd() * 230;
    ctx.fillStyle = `rgba(0,0,0,${(0.18 + rnd() * 0.34).toFixed(2)})`;
    ctx.fillRect(gx, gy, 1.5 + rnd() * 2.5, 8 + rnd() * 24);
  }

  ctx.globalCompositeOperation = 'source-over';

  const tex = new THREE.CanvasTexture(canvas);
  tex.wrapS = THREE.ClampToEdgeWrapping;
  tex.wrapT = THREE.ClampToEdgeWrapping;
  tex.colorSpace = THREE.NoColorSpace;
  tex.needsUpdate = true;
  return tex;
}

// =====================================================================
// Shots 11–13 share the ridge, marchers and their carried standards.
export function buildCinemaHeroUrukRidge(
  scene,
  urukHeroFile,
  clock,
  earthAlb,
  earthNrm,
  smokeTex,
  ridgeOrigin = [-520, 34.0, 110],
  ENV_U = null,
) {
  const group = new THREE.Group();
  const [rx, ry, rz] = ridgeOrigin || [-520, 34.0, 110];

  // Shared deterministic sloped highland ridge elevation function (p3_12.jpg 1:1!):
  // - Smooth multi-octave ridged NZ rocky hillside displacement (ZERO jagged faceted spikes!)
  // - Gentle march-path swell stays level around Shots 12–13 (lx < -2) while rising slightly toward +X in Shot 11.
  // - Keep the foreground crest below the tracking camera’s view of the marching boots.
  const smoothRidged2 = (x, z) => {
    const n = noise2(x, z);
    // Hyperbola-rounded ridge (C∞ smooth, zero faceted V-creases!)
    const r = 1.0 - Math.sqrt(n * n + 0.045);
    return r * r * 2.0 - 0.85;
  };

  const ridgeYAt = (lx, lz) => {
    const absZ = Math.abs(lz);
    const pathSlope = 0.29 * Math.tanh((lx + 1.0) * 0.29) - 0.34 * Math.exp(-(((lx - 7.1) / 2.75) ** 2));
    const spine = Math.exp(-((lz / 9.5) ** 2)) * 2.10 - 2.10;
    const dropOff = absZ > 4.2 ? -Math.pow((absZ - 4.2) * 0.28, 1.55) : 0;
    const swell = Math.sin(lx * 0.18 + 0.7) * 0.05 + Math.cos(lx * 0.35 - 0.4) * 0.035;

    // 4-octave smooth ridged NZ volcanic hillside relief
    const oct1 = noise2(lx * 0.11 + 1.7, lz * 0.13 - 0.9) * 0.26;
    const oct2 = smoothRidged2(lx * 0.24 - 2.3, lz * 0.28 + 1.4) * 0.15;
    const oct3 = noise2(lx * 0.48 + 4.1, lz * 0.52 - 3.2) * 0.068;
    const oct4 = smoothRidged2(lx * 0.94 - 1.1, lz * 1.02 + 2.6) * 0.024;
    const crag = oct1 + oct2 + oct3 + oct4;
    const laneFlatten = clampNum((absZ - 1.55) / 2.2, 0, 1);

    // +10° rising foreground rocky hill shoulder along lz ≈ +2.1..+5.2 in Shot 11 (tapering clean for Shots 12–13)
    const browZMask = Math.exp(-(((lz - 3.35) / 1.75) ** 2));
    const uSlope = clampNum((lx + 3.8) / 7.5, 0, 1);
    const browStrata = 0.065 * (smoothRidged2(lx * 0.34 + 0.6, lz * 0.38 - 1.2) * 0.5 + 0.5)
      + 0.022 * noise2(lx * 0.78, lz * 0.82);
    const fgSlope = browZMask * (0.04 + 0.30 * uSlope + browStrata);

    return 0.08 + pathSlope + spine + dropOff + swell + fgSlope + crag * (0.16 + 0.84 * laneFlatten);
  };

  // -------------------------------------------------------------------
  // 1. HIGH-RES SMOOTH NZ VOLCANIC SCREE & MUDDY ROCKY RIDGE CREST
  //    128×68 segments with non-linear foreground density packing (~0.28m quads
  //    in the Shots 11–13 hero corridor!), analytic smooth vertex normals, and
  //    full 3-axis world-space triplanar PBR (dark wet volcanic scree/slate,
  //    trampled earthy mud, muted NZ ochre highland scrub #262822..#424034)!
  // -------------------------------------------------------------------
  const ridgeSegX = 128;
  const ridgeSegZ = 68;
  const ridgeGeo = new THREE.PlaneGeometry(2, 2, ridgeSegX, ridgeSegZ).rotateX(-Math.PI / 2);
  const rp = ridgeGeo.attributes.position;
  const rn = ridgeGeo.attributes.normal;
  const packCoord = (u, halfSpan) => (u * 0.46 + u * u * u * 0.54) * halfSpan;
  const nEps = 0.12;
  for (let i = 0; i < rp.count; i++) {
    const ux = rp.getX(i); // [-1..+1]
    const uz = rp.getZ(i); // [-1..+1]
    const lx = packCoord(ux, 43.0);
    const lz = packCoord(uz, 23.0);
    const ly = ridgeYAt(lx, lz);
    rp.setXYZ(i, lx, ly, lz);

    // Analytic smooth central-difference surface normal (ZERO faceted triangle creases!)
    const dydx = (ridgeYAt(lx + nEps, lz) - ridgeYAt(lx - nEps, lz)) / (2.0 * nEps);
    const dydz = (ridgeYAt(lx, lz + nEps) - ridgeYAt(lx, lz - nEps)) / (2.0 * nEps);
    const invLen = 1.0 / Math.hypot(-dydx, 1.0, -dydz);
    rn.setXYZ(i, -dydx * invLen, invLen, -dydz * invLen);
  }
  rn.needsUpdate = true;
  rp.needsUpdate = true;
  ridgeGeo.computeBoundingBox();
  ridgeGeo.computeBoundingSphere();

  // Full 3-axis world-space triplanar PBR ridge material:
  // Blends dark wet volcanic scree/slate rock, trampled dark earthy mud, and muted NZ ochre highland scrub (#262822..#424034)
  // with strong dual-scale 3-axis world-space triplanar micro-grit normal relief!
  const ridgeEarthAlb = ensureRepeatTex(earthAlb);
  const ridgeEarthNrm = ensureRepeatTex(earthNrm);
  const rGeomN = normalize(normalWorldGeometry);

  const ridgeMat = new THREE.MeshStandardNodeMaterial({ roughness: 0.86, metalness: 0.05, envMapIntensity: 0.78 });
  const rMacro = mx_noise_float(positionWorld.mul(float(0.11)).add(vec3(2.3, 0.7, -4.1))).mul(float(0.5)).add(float(0.5));
  const rMid = mx_noise_float(positionWorld.mul(float(0.38)).add(vec3(5.1, -1.9, -3.4))).mul(float(0.5)).add(float(0.5));
  const rFine = mx_noise_float(positionWorld.mul(float(1.45))).mul(float(0.5)).add(float(0.5));
  const rMicro = mx_noise_float(positionWorld.mul(float(3.80))).mul(float(0.14)).add(float(0.93));

  const slopeUp = smoothstep(float(0.54), float(0.90), rGeomN.y);
  // Trampled wet muddy corridor directly beneath the marching 64 Uruk-hai (|lz| < ~2.6m)
  const localZDist = abs(positionWorld.z.sub(float(rz)));
  const marchTrack = float(1.0).sub(smoothstep(float(1.05), float(3.25), localZDist.add(rMid.sub(float(0.5)).mul(float(0.85)))));

  let triEarth;
  if (ridgeEarthAlb) {
    const triBroad = sampleTriplanarAlbedo(ridgeEarthAlb, positionWorld, rGeomN, 0.22, 0.22, 4.0);
    const triGrit = sampleTriplanarAlbedo(ridgeEarthAlb, positionWorld, rGeomN, 0.74, 0.74, 4.0);
    triEarth = mix(triBroad, triGrit, float(0.32));
  } else {
    triEarth = vec3(0.52, 0.50, 0.46);
  }
  const texLum = clamp(dot(triEarth, vec3(0.33, 0.45, 0.22)).mul(float(1.35)).add(float(0.28)), float(0.45), float(1.35));

  // 1) Dark wet volcanic scree / slate rock on steeper brow faces & exposed strata
  const wetSlateCol = mix(color(0x353a3f), color(0x727574), rMid.mul(float(0.60)).add(rFine.mul(float(0.40)))).mul(texLum);
  // 2) Trampled dark earthy mud along the march track & damp slope hollows
  const darkMudCol = mix(color(0x393932), color(0x635f56), rMacro.mul(float(0.55)).add(rFine.mul(float(0.45)))).mul(texLum);
  // 3) Muted NZ ochre / olive-moss highland scrub (#262822..#424034) on upper gentler slopes
  const nzScrubCol = mix(color(0x414338), color(0x777362), rMacro.mul(float(0.58)).add(rMid.mul(float(0.42)))).mul(texLum);

  const scrubPatch = slopeUp.mul(smoothstep(float(0.28), float(0.76), rMacro.mul(float(0.65)).add(rMid.mul(float(0.35)))));
  const mudBlend = clamp(marchTrack.mul(float(0.82)).add(rMid.oneMinus().mul(slopeUp).mul(float(0.36))), float(0.0), float(0.92));

  let ridgeCol = mix(wetSlateCol, nzScrubCol, scrubPatch);
  ridgeCol = mix(ridgeCol, darkMudCol, mudBlend);
  // Subtle micro-scree pebble tonal breakup
  ridgeCol = ridgeCol.mul(rMicro).mul(mix(float(0.84), float(1.12), rFine));
  ridgeMat.colorNode = ridgeCol;

  // Wet volcanic slate & trampled mud puddles catch overcast storm sheen (0.50..0.68); muted scrub stays rougher (0.88)
  const wetRockSheen = slopeUp.oneMinus().mul(float(0.62)).add(mudBlend.mul(float(0.48)));
  const puddleGlint = smoothstep(float(0.60), float(0.88), rFine.mul(float(0.55)).add(rMid.mul(float(0.45)))).mul(mudBlend);
  ridgeMat.roughnessNode = clamp(
    mix(float(0.88), float(0.52), clamp(wetRockSheen.add(puddleGlint.mul(float(0.45))), float(0.0), float(1.0))),
    float(0.44),
    float(0.93),
  );

  // Strong 3-axis world-space triplanar micro-grit normal relief (dual-scale earthNrm + procedural micro-grit)
  let ridgeWorldN = rGeomN;
  if (ridgeEarthNrm) {
    const nMacro = sampleTriplanarNormal(ridgeEarthNrm, positionWorld, rGeomN, 0.24, 0.24, 1.42, 4.0);
    const nMicro = sampleTriplanarNormal(ridgeEarthNrm, positionWorld, rGeomN, 0.92, 0.92, 0.78, 4.0);
    ridgeWorldN = normalize(nMacro.add(nMicro.sub(rGeomN)));
  }
  const gN1 = mx_noise_float(positionWorld.mul(float(2.6)).add(vec3(1.1, 0.0, 0.0)));
  const gN2 = mx_noise_float(positionWorld.mul(float(2.6)).add(vec3(0.0, 0.0, 1.1)));
  const gritPerturb = vec3(gN1.mul(float(0.14)), float(0.0), gN2.mul(float(0.14)));
  ridgeWorldN = normalize(ridgeWorldN.add(gritPerturb));
  ridgeMat.normalNode = transformNormalByViewMatrix(ridgeWorldN, cameraViewMatrix);

  const ridgeMesh = new THREE.Mesh(ridgeGeo, ridgeMat);
  ridgeMesh.position.set(rx, ry, rz);
  ridgeMesh.receiveShadow = true;
  ridgeMesh.frustumCulled = false;
  group.add(ridgeMesh);

  // Smooth area-weighted welded vertex normals for non-indexed geodesic boulders (ZERO flat-shaded triangles!)
  const computeSmoothWeldedNormals = (geo) => {
    const gp = geo.attributes.position;
    const count = gp.count;
    const acc = new Map();
    const keyOf = (i) => `${Math.round(gp.getX(i) * 1e4)},${Math.round(gp.getY(i) * 1e4)},${Math.round(gp.getZ(i) * 1e4)}`;
    for (let i = 0; i + 2 < count; i += 3) {
      const x0 = gp.getX(i), y0 = gp.getY(i), z0 = gp.getZ(i);
      const e1x = gp.getX(i + 1) - x0, e1y = gp.getY(i + 1) - y0, e1z = gp.getZ(i + 1) - z0;
      const e2x = gp.getX(i + 2) - x0, e2y = gp.getY(i + 2) - y0, e2z = gp.getZ(i + 2) - z0;
      const nx = e1y * e2z - e1z * e2y;
      const ny = e1z * e2x - e1x * e2z;
      const nz = e1x * e2y - e1y * e2x;
      for (let k = 0; k < 3; k++) {
        const key = keyOf(i + k);
        let sum = acc.get(key);
        if (!sum) { sum = [0, 0, 0]; acc.set(key, sum); }
        sum[0] += nx; sum[1] += ny; sum[2] += nz;
      }
    }
    const nrm = new Float32Array(count * 3);
    for (let i = 0; i < count; i++) {
      const sum = acc.get(keyOf(i));
      const len = Math.hypot(sum[0], sum[1], sum[2]) || 1;
      nrm[i * 3] = sum[0] / len;
      nrm[i * 3 + 1] = sum[1] / len;
      nrm[i * 3 + 2] = sum[2] / len;
    }
    geo.setAttribute('normal', new THREE.BufferAttribute(nrm, 3));
  };

  // Smoothly subdivided embedded volcanic slate scree outcrops nestled organically into the +10° slope
  // (geodesic IcosahedronGeometry detail 2 + welded smooth area-weighted normals — ZERO flat-shaded triangles!)
  // Every outcrop is automatically nudged strictly clear of the 4-rank march corridor (lz ∈ [-1.08, +1.96])
  // and registered in `placedOutcrops` so no Hero Uruk-hai boot can ever sink into a basalt rock!
  const rockParts = [];
  const placedOutcrops = [];
  const addWeatheredOutcrop = (lx, lz, sx, sy, sz, yaw, pitch, roll, proudOffset = 0.08) => {
    const g = new THREE.IcosahedronGeometry(1.0, 2);
    const gp = g.attributes.position;
    for (let i = 0; i < gp.count; i++) {
      let vx = gp.getX(i), vy = gp.getY(i), vz = gp.getZ(i);
      // Flatten underside smoothly so every boulder beds deeply into the hillside soil
      const yFlat = vy < 0 ? vy * 0.58 : vy * 0.92;
      const sxv = vx * sx, syv = yFlat * sy, szv = vz * sz;
      const nA = noise2(sxv * 1.15 + lx * 0.7, szv * 1.15 + lz * 0.7) * 0.16;
      const nB = smoothRidged2(sxv * 2.1 - lz, szv * 2.1 + lx) * 0.075;
      const strata = Math.sin(syv * 5.2 + lx) * 0.04;
      const disp = 1.0 + nA + nB + strata;
      gp.setXYZ(i, sxv * disp, syv * (1.0 + nA * 0.45), szv * disp);
    }
    if (pitch) g.rotateX(pitch);
    if (yaw) g.rotateY(yaw);
    if (roll) g.rotateZ(roll);
    computeSmoothWeldedNormals(g);

    let minX = 1e9, maxX = -1e9, minZ = 1e9, maxZ = -1e9, maxY = -1e9;
    for (let i = 0; i < gp.count; i++) {
      const vx = gp.getX(i), vy = gp.getY(i), vz = gp.getZ(i);
      if (vx < minX) minX = vx;
      if (vx > maxX) maxX = vx;
      if (vz < minZ) minZ = vz;
      if (vz > maxZ) maxZ = vz;
      if (vy > maxY) maxY = vy;
    }

    // Guarantee every front & rear outcrop stays strictly clear of all 4 marching ranks (lz ∈ [-1.08, +1.96])!
    let finalZ = lz;
    if (finalZ >= 0 && finalZ + minZ < 1.96) {
      finalZ = 1.96 - minZ;
    } else if (finalZ < 0 && finalZ + maxZ > -1.08) {
      finalZ = -1.08 - maxZ;
    }

    const gy = ridgeYAt(lx, finalZ);
    const py = ry + gy + proudOffset - maxY;
    g.translate(rx + lx, py, rz + finalZ);
    rockParts.push(g);

    placedOutcrops.push({
      cx: lx + (minX + maxX) * 0.5,
      cz: finalZ + (minZ + maxZ) * 0.5,
      halfX: (maxX - minX) * 0.5 + 0.18,
      halfZ: (maxZ - minZ) * 0.5 + 0.18,
      topY: gy + proudOffset,
    });
  };

  /** Exact ridge ground elevation + outcrop-top safety lift so no boot ever clips a basalt boulder. */
  const ridgeSurfaceYAt = (lx, lz) => {
    let sy = ridgeYAt(lx, lz);
    for (let i = 0; i < placedOutcrops.length; i++) {
      const o = placedOutcrops[i];
      const dx = Math.abs(lx - o.cx);
      const dz = Math.abs(lz - o.cz);
      if (dx < o.halfX && dz < o.halfZ) {
        const nx = dx / o.halfX;
        const nz = dz / o.halfZ;
        const d2 = nx * nx + nz * nz;
        if (d2 < 1.0) {
          const blend = (1.0 - d2) * (1.0 - d2);
          const rockY = sy + (o.topY - sy) * blend;
          if (rockY > sy) sy = rockY;
        }
      }
    }
    return sy;
  };

  // Front sloped hill brow: 34 low embedded dark volcanic slate outcrops following the +10° slope smoothly
  for (let i = 0; i < 34; i++) {
    const frac = i / 33;
    const hA = hash2(i * 3.7, 11.3);
    const hB = hash2(i * 7.1, 23.9);
    const hC = hash2(i * 11.9, 5.1);
    const lx = -16 + frac * 34 + (hA - 0.5) * 0.9;
    const lz = 2.45 + hB * 2.25;
    const sx = 0.65 + hC * 0.95;
    const sy = 0.22 + hA * 0.18;
    const sz = 0.58 + hB * 0.72;
    const proud = 0.05 + hA * 0.13 + 0.31 * Math.exp(-(((lx - 3.5) / 1.8) ** 2));
    addWeatheredOutcrop(lx, lz, sx, sy, sz, hC * 6.28, 0.12 + (hB - 0.5) * 0.08, (hA - 0.5) * 0.12, proud);
  }
  // Rear low weathered volcanic stones behind back rank
  for (let i = 0; i < 16; i++) {
    const frac = i / 15;
    const lx = -20 + frac * 40 + Math.cos(i * 4.3) * 0.95;
    const lz = -1.95 - ((i * 23) % 6) * 0.45;
    const sx = 1.15 + ((i * 17) % 5) * 0.34;
    const sy = 0.32 + ((i * 11) % 4) * 0.10;
    const sz = 0.95 + ((i * 7) % 4) * 0.24;
    addWeatheredOutcrop(lx, lz, sx, sy, sz, (i * 1.11) % 6.28, -0.08, ((i % 5) - 2) * 0.06, 0.07);
  }

  const ridgeRockMesh = new THREE.Mesh(mergeGeos(rockParts), ridgeMat);
  ridgeRockMesh.name = 'HeroRidgeVolcanicRocks';
  ridgeRockMesh.receiveShadow = true;
  ridgeRockMesh.frustumCulled = false;
  group.add(ridgeRockMesh);

  // Ragged foreground highland grass/heather tufts scattered along the sloped muted-ochre crest (p3_12.jpg!)
  const tuftParts = [];
  for (let i = 0; i < 64; i++) {
    const h1 = hash2(i * 13.1, 4.7);
    const h2 = hash2(i * 29.3, 9.1);
    const h3 = hash2(i * 7.9, 19.3);
    const lx = -4.5 + h1 * 11.5;
    const lz = 2.25 + h2 * 2.45;
    const gy = ridgeYAt(lx, lz);
    const blades = 4 + (i % 3);
    for (let b = 0; b < blades; b++) {
      const hb = hash2(i * 5.3 + b * 11.7, b * 17.1 + 3.3);
      const bh = 0.09 + hb * 0.13;
      const bw = 0.022 + h3 * 0.018;
      const g = new THREE.ConeGeometry(bw, bh, 3, 1);
      g.translate(0, bh * 0.46, 0);
      g.rotateZ((hb - 0.5) * 0.72 + 0.15);
      g.rotateX((h3 - 0.5) * 0.55);
      g.rotateY((b / blades) * Math.PI * 2 + h1 * 3.14);
      g.translate(rx + lx + (hb - 0.5) * 0.14, ry + gy - 0.02, rz + lz + (h3 - 0.5) * 0.14);
      tuftParts.push(g);
    }
  }
  const tuftMat = new THREE.MeshStandardNodeMaterial({ roughness: 0.92, metalness: 0.02 });
  const tNoise = mx_noise_float(positionWorld.mul(1.8)).mul(0.5).add(0.5);
  tuftMat.colorNode = mix(color(0x25271e), color(0x4a4533), tNoise);
  const tuftMesh = new THREE.Mesh(mergeGeos(tuftParts), tuftMat);
  tuftMesh.name = 'HeroRidgeScrubTufts';
  tuftMesh.receiveShadow = true;
  tuftMesh.frustumCulled = false;
  group.add(tuftMesh);

  // Weathered broken timber / driftwood snag lying across the far bottom-right foreground ridge crest (p3_12.jpg!)
  const woodParts = [];
  const addDriftBranch = (lx, lz, len, rBase, rTip, yaw, pitch, roll, lift = 0.06) => {
    const g = new THREE.CylinderGeometry(rTip, rBase, len, 10, 6);
    const gp = g.attributes.position;
    for (let i = 0; i < gp.count; i++) {
      const vx = gp.getX(i), vy = gp.getY(i), vz = gp.getZ(i);
      const bend = Math.sin((vy / len) * Math.PI) * 0.07;
      const gnarl = noise2(vy * 3.1 + lx, vx * 4.5 + lz) * 0.024;
      gp.setXYZ(i, vx + bend + gnarl, vy, vz + gnarl * 0.8);
    }
    g.computeVertexNormals();
    g.rotateZ(roll);
    g.rotateX(pitch);
    g.rotateY(yaw);
    const gy = ridgeYAt(lx + 4.5, lz);
    g.translate(rx + lx + 4.5, ry + gy + lift, rz + lz);
    woodParts.push(g);
  };
  // Main splintered felled log rising along the +10° right-foreground shoulder + 2 broken side snags
  addDriftBranch(2.55, 3.65, 1.95, 0.15, 0.085, 0.34, 0.08, -1.24, 0.09);
  addDriftBranch(3.15, 3.35, 1.35, 0.11, 0.055, -0.42, 0.24, -1.12, 0.12);
  addDriftBranch(2.15, 3.82, 0.85, 0.075, 0.032, 0.68, -0.18, -1.32, 0.05);

  const woodMat = new THREE.MeshStandardNodeMaterial({ roughness: 0.88, metalness: 0.03 });
  const wGrain = mx_noise_float(positionWorld.mul(vec3(1.8, 6.5, 1.8))).mul(0.5).add(0.5);
  woodMat.colorNode = mix(color(0x1f1b16), color(0x41392e), wGrain);
  const driftwoodMesh = new THREE.Mesh(mergeGeos(woodParts), woodMat);
  driftwoodMesh.name = 'HeroRidgeDriftwood';
  driftwoodMesh.receiveShadow = true;
  driftwoodMesh.frustumCulled = false;
  group.add(driftwoodMesh);

  // -------------------------------------------------------------------
  // Marchers share the supplied skinned walk and the same weathered iron.
  const walkClip = THREE.AnimationClip.findByName(urukHeroFile.animations, 'walk');

  // Detect whether uruk_hero.glb already includes our Blender-forged Isengard_Pike skinned to Pike_Socket
  let hasBuiltInPike = false;
  urukHeroFile.scene.traverse((o) => {
    if (o.isMesh && /pike|spear/i.test(o.name)) hasBuiltInPike = true;
  });

  // Measure built-in pike's exact axis in Pike_Socket local space once (default (0, 1, 0))
  const pikeLocalAxis = new THREE.Vector3(0, 1, 0);

  // Build one shared upgraded WebGPU TSL dark oiled-iron armor material preserving uruk_hero.glb's maps!
  // Deep menacing blackened-iron silhouette matching p3_12.jpg — NO washed-out clearcoat or bright grey shoulder glow!
  let sharedSteelMat = null;
  let sharedPikeShaftMat = null;
  let sharedPikeSteelMat = null;
  urukHeroFile.scene.traverse((o) => {
    if (!sharedSteelMat && o.isMesh && o.material && !/pike|spear/i.test(o.name)) {
      const srcMat = Array.isArray(o.material) ? o.material[0] : o.material;
      if (srcMat) {
        const up = new THREE.MeshStandardNodeMaterial();
        up.name = srcMat.name ? `${srcMat.name}_RidgeSteel` : 'Uruk_RidgeSteel';
        // The albedo already contains dark steel. A second dark multiplier
        // erased the engraved detail beneath the ridge backlight.
        up.color.setHex(0xc0cdd3);
        if (srcMat.map) up.map = srcMat.map;
        if (srcMat.normalMap) {
          up.normalMap = srcMat.normalMap;
          if (srcMat.normalScale) up.normalScale.copy(srcMat.normalScale);
        }
        // Keep the engraving, limiting the glossy end of the painted map
        // so the sky does not burn a white spot through a whole shoulder.
        if (srcMat.roughnessMap) {
          up.roughnessNode = mix(float(0.43), float(0.86), texture(srcMat.roughnessMap, uv()).g);
        }
        if (srcMat.metalnessMap) up.metalnessMap = srcMat.metalnessMap;
        up.side = srcMat.side ?? THREE.DoubleSide;
        up.roughness = 0.72;
        up.metalness = 0.61;
        up.envMapIntensity = 0.78;

        // Crisp razor-thin cool overcast Fresnel rim strictly on grazing helmet-crest & pauldron edges!
        const N = normalize(normalWorld);
        const V = normalize(cameraPosition.sub(positionWorld));
        const fres = clamp(float(1.0).sub(max(float(0.0), dot(N, V))), 0.0001, 1.0);
        const rim = pow(fres, float(3.8));
        const skyCatch = smoothstep(float(0.18), float(0.84), N.y);
        const upperArmorMask = smoothstep(float(ry + 1.25), float(ry + 1.78), positionWorld.y);
        const rimGain = mix(float(0.04), float(0.18), upperArmorMask).mul(mix(float(0.22), float(1.0), skyCatch));
        const nightDim = ENV_U?.nightU ? mix(float(1.0), float(0.35), ENV_U.nightU) : float(1.0);
        const bounce = smoothstep(float(-0.3), float(0.9), N.z.add(N.y.mul(0.55))).mul(0.046);
        up.emissiveNode = color(0x7892a4).mul(rim.mul(rimGain).add(bounce)).mul(nightDim);

        up.needsUpdate = true;
        sharedSteelMat = up;
      }
    }
  });

  if (hasBuiltInPike) {
    sharedPikeShaftMat = new THREE.MeshStandardMaterial({
      color: 0x0e1013,
      roughness: 0.68,
      metalness: 0.28,
      envMapIntensity: 0.60,
    });
    sharedPikeSteelMat = new THREE.MeshStandardMaterial({
      color: 0x222830,
      roughness: 0.34,
      metalness: 0.86,
      envMapIntensity: 1.05,
    });
  }

  // Half-step offsets keep each file in the gap behind its neighbour.
  // The bearer has room for the standard even at the wide end of his step.
  const rankSpecs = [
    { zBase:  1.42, xStart: -5.52, xStep: 0.93 },
    { zBase:  0.68, xStart: -5.05, xStep: 0.93 },
    { zBase: -0.04, xStart: -5.43, xStep: 0.92 },
    { zBase: -0.77, xStart: -4.92, xStep: 0.92 },
  ];
  const bannerDefs = [
    { index: 9, h: 4.08, fw: 1.16, fh: 2.29, yaw: 3.52, tiltZ: 0.055, tiltX: 0.02 },
    { index: 46, h: 3.70, fw: 0.75, fh: 1.48, yaw: 1.70, tiltZ: 0.16, tiltX: -0.03 },
  ];

  const actors = [];
  let idx = 0;
  for (let r = 0; r < rankSpecs.length; r++) {
    const spec = rankSpecs[r];
    for (let c = 0; c < 16; c++) {
      const actor = clone(urukHeroFile.scene);
      const carriesBanner = bannerDefs.some(def => def.index === idx);
      actor.traverse((o) => {
        if (o.isMesh) {
          o.castShadow = false;
          o.receiveShadow = true;
          o.frustumCulled = false;
          if (/pike|spear/i.test(o.name)) {
            if (carriesBanner) o.visible = false;
            if (sharedPikeShaftMat && sharedPikeSteelMat) {
              const isWood = /wood|shaft|_1$/i.test(o.material?.name || o.name);
              o.material = isWood ? sharedPikeShaftMat : sharedPikeSteelMat;
            }
          } else if (sharedSteelMat) {
            o.material = sharedSteelMat;
          }
        }
      });

      // Deterministic non-linear soldier hashes (zero adjacent correlation across columns or ranks!)
      const hScale   = hash2(c * 13.7 + 1.3, r * 29.1 + 7.7);
      const hBreadth = hash2(c * 21.3 + 4.9, r * 17.7 + 3.1);
      const hDepth   = hash2(c * 37.9 + 8.1, r * 11.3 + 5.3);
      const hPikeEl  = hash2(idx * 17.3 + 3.1, r * 41.7 + c * 5.9);
      const hPikeSp  = hash2(idx * 53.7 + 7.1, r * 17.9 + c * 13.3);
      const hPikeZ   = hash2(idx * 23.9 + 9.7, r * 19.3 + c * 11.1);
      const hSide    = hash2(idx * 31.1 + 4.3, r * 13.7 + c * 17.9);
      const hYaw     = hash2(idx * 43.3 + 2.9, r * 37.1 + 6.1);
      const hHeadY   = hash2(idx * 59.1 + 1.9, r * 23.7 + c * 8.3);
      const hHeadP   = hash2(idx * 47.7 + 6.3, r * 31.3 + c * 4.1);
      const hLen     = hash2(idx * 11.7 + 8.3, r * 23.3 + c * 3.7);
      const hSway    = hash2(idx * 29.3 + 5.7, r * 7.9 + c * 19.1);
      const hPosX    = hash2(c * 7.3 + 2.1, r * 53.1 + 1.7);
      const hPosZ    = hash2(c * 19.7 + 6.3, r * 11.9 + 4.1);
      const hPhase   = hash2(c * 41.7 + r * 17.3 + 5.1, r * 67.9 + c * 13.1 + 2.7);

      // Varied organic warrior heights (`0.94..1.07×`) + decoupled broad-shouldered / leaner build variety!
      // Alternating tall hulking captains vs leaner soldiers breaks any comb-teeth helmet skyline!
      const heightMix = ((c + r) % 3 === 0) ? (0.52 + hScale * 0.48) : (hScale * 0.82);
      const scaleY = 0.94 + clampNum(heightMix, 0, 1) * 0.13;
      const scaleX = scaleY * (0.94 + hBreadth * 0.12);
      const scaleZ = scaleY * (0.95 + hDepth * 0.10);
      actor.scale.set(scaleX, scaleY, scaleZ);

      // Bound the jitter to prevent neighbours pinching into one another.
      const isHeroCU = idx === bannerDefs[0].index;
      const clusterWaveX = Math.sin(c * 0.81 + r * 2.1) * 0.105;
      const baseX = rx + (isHeroCU ? 2.85 : spec.xStart + c * spec.xStep + clusterWaveX + (hPosX - 0.5) * 0.15);
      const baseZ = rz + spec.zBase + (isHeroCU ? 0 : (hPosZ - 0.5) * 0.14);
      if (isHeroCU) actor.scale.set(1.08, 1.06, 1.06);

      // Keep the feet travelling along the ridge. Let the head turn toward the lens.
      const yawJitter = isHeroCU ? 0 : (hYaw - 0.5) * 0.12;
      actor.rotation.set(
        isHeroCU ? 0.0 : (hHeadP - 0.5) * 0.075,
        -Math.PI / 2 + yawJitter,
        isHeroCU ? 0.0 : (hSway - 0.5) * 0.065,
        'YXZ',
      );

      const mixer = new THREE.AnimationMixer(actor);
      const act = walkClip ? mixer.clipAction(walkClip) : null;
      if (act) act.play();

      const rArm = actor.getObjectByName('RightArm');
      const rFore = actor.getObjectByName('RightForeArm');
      const rHand = actor.getObjectByName('RightHand');
      const head = actor.getObjectByName('Head');
      const pikeSocket = actor.getObjectByName('Pike_Socket');

      // Individuals glance across the slope while the stride stays on axis.
      const headDeltaQ = new THREE.Quaternion().setFromEuler(new THREE.Euler(
        isHeroCU ? -0.03 : (hHeadP - 0.5) * 0.14,
        isHeroCU ? 0.49 : 0.23 + (hHeadY - 0.5) * 0.46,
        0,
        'YXZ',
      ));
      const headDeltaInv = headDeltaQ.clone().invert();

      // Mix upright silhouettes through the sloping files. Change the
      // apparent angle in depth too as the camera comes round the front.
      const elevDeg = (hPikeEl > 0.69 ? 89 : 73) + (hPikeSp - 0.5) * 17;
      const elevRad = elevDeg * Math.PI / 180;
      const depthLeanZ = (hPikeZ - 0.5) * 0.33;

      const baseRoll = Math.PI * 0.5 - elevRad;
      const basePitch = depthLeanZ;

      const isHooked = (idx % 2 === 0) || (hSide > 0.72);
      const bladeYaw = (hYaw - 0.5) * 0.55 + ((idx >> 1) % 2 === 0 ? 0 : Math.PI);
      const pikeScaleY = (r < 2 ? 0.93 : 0.96) + hLen * 0.14; // 0.93..1.10× staggered steel tips
      const pikeGirth = 0.76 + hBreadth * 0.08;               // crisp slender forged shaft & subtle hook
      const gripLift = (hSway - 0.5) * 0.06;

      // Stagger the starting stance, then derive cadence from actual displacement.
      const irregularPhase = (hPhase + ((idx * 0.6180339887) % 1) * 0.37) % 1.0;

      group.add(actor);
      actors.push({
        actor,
        mixer,
        act,
        rArm,
        rFore,
        rHand,
        head,
        headDeltaQ,
        headDeltaInv,
        hasHeadDelta: false,
        pikeSocket,
        pikeDeltaInv: new THREE.Quaternion(),
        hasPikeDelta: false,
        baseX,
        baseZ,
        carriesBanner,
        rank: r,
        phase: irregularPhase,
        strideLength: MARCH_SPEED * (walkClip?.duration || 1.1) * actor.scale.z,
        idx,
        elevRad,
        depthLeanZ,
        baseRoll,
        basePitch,
        swayVar: hSway,
        bladeYaw,
        pikeScaleY,
        pikeGirth,
        gripLift,
        isHooked,
        variantSlot: 0,
      });
      idx++;
    }
  }

  // Assign contiguous per-variant instance slots for pikeBladeInst & hookedBladeInst
  let pikeCount = 0;
  let hookedCount = 0;
  for (const a of actors) {
    a.variantSlot = a.isHooked ? hookedCount++ : pikeCount++;
  }

  // -------------------------------------------------------------------
  // 3. 64 WETA-ACCURATE ISENGARD URUK-HAI PIKES & HOOKED POLEARMS (FALLBACK + SHARED BANNER MATS)
  // -------------------------------------------------------------------
  const pikeShaftMat = new THREE.MeshStandardMaterial({
    color: 0x0e1013,
    roughness: 0.70,
    metalness: 0.28,
    envMapIntensity: 0.62,
  });

  const pikeSteelMat = new THREE.MeshStandardMaterial({
    color: 0x242a32,
    roughness: 0.34,
    metalness: 0.86,
    envMapIntensity: 1.08,
  });

  // Shared slender charred-ash / blackened-iron shaft (origin y = 0 right inside the RightHand gauntlet!)
  const buildIsengardShaftGeo = () => {
    const profile = [
      [0.000, -0.82],
      [0.013, -0.74],
      [0.015, -0.70],
      [0.016, -0.18],
      [0.019, -0.12],
      [0.019,  0.12],
      [0.016,  0.18],
      [0.017,  1.65],
      [0.018,  3.16],
      [0.000,  3.16],
    ].map(([r, y]) => new THREE.Vector2(r, y));
    return new THREE.LatheGeometry(profile, 8);
  };

  // Shared forged iron socket sleeve with twin raised beveled collar rings & langet straps (y = 2.76..3.30)
  const addForgedSocket = (parts) => {
    const socketProfile = [
      [0.018, 2.96],
      [0.021, 3.06],
      [0.027, 3.09],
      [0.027, 3.12],
      [0.022, 3.14],
      [0.024, 3.23],
      [0.028, 3.25],
      [0.028, 3.28],
      [0.021, 3.30],
    ].map(([r, y]) => new THREE.Vector2(r, y));
    parts.push(new THREE.LatheGeometry(socketProfile, 8));
    for (const sgn of [-1, 1]) {
      addDiamondLoft(parts, [
        [sgn * 0.018, 2.74, 0.004, 0.004, 0.005],
        [sgn * 0.019, 2.98, 0.004, 0.004, 0.007],
        [sgn * 0.020, 3.08, 0.004, 0.004, 0.007],
      ]);
    }
  };

  // Variant A Blade: Sleek Weta Isengard diamond-beveled steel spearhead + delicate swept retention lugs
  const buildIsengardPikeBladeGeo = () => {
    const parts = [];
    addForgedSocket(parts);
    addDiamondLoft(parts, [
      [0.0, 3.29, 0.020, 0.020, 0.013],
      [0.0, 3.37, 0.046, 0.046, 0.012],
      [0.0, 3.46, 0.050, 0.050, 0.011],
      [0.0, 3.64, 0.036, 0.036, 0.009],
      [0.0, 3.84, 0.021, 0.021, 0.006],
      [0.0, 4.02, 0.010, 0.010, 0.004],
      [0.0, 4.18, 0.000, 0.000, 0.000],
    ]);
    for (const sgn of [-1, 1]) {
      addCurvedSpike(parts, [
        [sgn * 0.020, 3.25, 0.013, 0.007],
        [sgn * 0.045, 3.28, 0.010, 0.005],
        [sgn * 0.068, 3.33, 0.006, 0.003],
        [sgn * 0.082, 3.38, 0.000, 0.000],
      ]);
    }
    return mergeGeos(parts);
  };

  // Variant B Blade: Sleek Two Towers Hooked Isengard Uruk-hai Pike (asymmetric needle blade + subtle curved fighting hook!)
  const buildIsengardHookedBladeGeo = () => {
    const parts = [];
    addForgedSocket(parts);
    addDiamondLoft(parts, [
      [0.000, 3.28, 0.020, 0.020, 0.013],
      [0.005, 3.37, 0.048, 0.028, 0.012],
      [0.008, 3.49, 0.052, 0.025, 0.011],
      [0.005, 3.67, 0.038, 0.020, 0.009],
      [0.002, 3.87, 0.022, 0.014, 0.006],
      [0.000, 4.04, 0.010, 0.007, 0.004],
      [0.000, 4.20, 0.000, 0.000, 0.000],
    ]);
    addCurvedSpike(parts, [
      [-0.018, 3.28, 0.019, 0.009],
      [-0.054, 3.35, 0.017, 0.008],
      [-0.098, 3.38, 0.014, 0.007],
      [-0.140, 3.35, 0.011, 0.006],
      [-0.168, 3.28, 0.008, 0.004],
      [-0.175, 3.19, 0.005, 0.003],
      [-0.162, 3.10, 0.000, 0.000],
    ]);
    addCurvedSpike(parts, [
      [0.018, 3.24, 0.014, 0.007],
      [0.050, 3.29, 0.011, 0.005],
      [0.078, 3.36, 0.008, 0.004],
      [0.098, 3.44, 0.004, 0.002],
      [0.106, 3.52, 0.000, 0.000],
    ]);
    return mergeGeos(parts);
  };

  let pikeShaftInst = null;
  let pikeBladeInst = null;
  let hookedBladeInst = null;
  if (!hasBuiltInPike) {
    const shaftGeo = buildIsengardShaftGeo();
    const pikeBladeGeo = buildIsengardPikeBladeGeo();
    const hookedBladeGeo = buildIsengardHookedBladeGeo();

    pikeShaftInst = new THREE.InstancedMesh(shaftGeo, pikeShaftMat, actors.length);
    pikeBladeInst = new THREE.InstancedMesh(pikeBladeGeo, pikeSteelMat, pikeCount);
    hookedBladeInst = new THREE.InstancedMesh(hookedBladeGeo, pikeSteelMat, hookedCount);
    pikeShaftInst.name = 'HeroRidgePikeShafts';
    pikeBladeInst.name = 'HeroRidgePikeBlades';
    hookedBladeInst.name = 'HeroRidgeHookedBlades';
    pikeShaftInst.frustumCulled = pikeBladeInst.frustumCulled = hookedBladeInst.frustumCulled = false;
    group.add(pikeShaftInst, pikeBladeInst, hookedBladeInst);
  }

  // -------------------------------------------------------------------
  // The flag top hangs from the crossbar. The lower edge can lift and
  // twist independently while the attached edge stays with the bearer.
  const bCloth = new THREE.MeshStandardNodeMaterial({ side: THREE.DoubleSide, roughness: 0.94, metalness: 0.03 });
  const bp = positionLocal;
  const along = uv().x;
  const vCoord = uv().y;
  // Subtle weighty highland wind billow anchored cleanly at the banner staff (along == 0)
  const wave1 = sin(along.mul(4.4).sub(clock.mul(5.8)).add(vCoord.mul(2.4))).mul(0.28);
  const wave2 = sin(along.mul(9.6).sub(clock.mul(10.2)).sub(vCoord.mul(3.8))).mul(0.09);
  const loose = along.pow(0.88).mul(smoothstep(0.0, 0.28, vCoord.oneMinus()));
  const folds = sin(along.mul(19.0).add(vCoord.mul(1.4)).add(wave1)).mul(0.065);
  const billowZ = wave1.add(wave2).add(folds).mul(loose);
  const flutterY = cos(along.mul(5.4).sub(clock.mul(6.8))).mul(loose).mul(0.055);
  bCloth.positionNode = vec3(bp.x, bp.y.add(flutterY), bp.z.add(billowZ));

  // Deep dark weathered charcoal-black coarse wool + rain/soot streaks + distressed White Hand of Saruman!
  const bGrime = mx_noise_float(vec3(uv().mul(vec2(5.5, 9.5)), 3.1)).mul(0.5).add(0.5);
  const bStreaks = mx_noise_float(vec3(uv().x.mul(16.0), uv().y.mul(2.4), 5.2)).mul(0.5).add(0.5);
  const bWeave = mx_noise_float(vec3(uv().mul(vec2(30.0, 30.0)), 1.4)).mul(0.08).add(0.95);
  const hemSoak = smoothstep(float(0.02), float(0.42), vCoord).mul(smoothstep(float(0.02), float(0.28), along.oneMinus()));
  const clothBase = mix(color(0x0b0d10), color(0x1f242a), bGrime.mul(0.75).add(bStreaks.mul(0.25)));
  const clothCol = clothBase.mul(mix(float(0.65), float(1.0), hemSoak)).mul(bWeave);

  const whiteHandTex = buildWhiteHandTexture();
  if (whiteHandTex) {
    const handRaw = texture(whiteHandTex, uv()).r;
    const chipNoise = mx_noise_float(vec3(uv().mul(vec2(18.0, 34.0)), 6.3)).mul(0.5).add(0.5);
    const weatheredHand = smoothstep(float(0.20), float(0.78), handRaw.mul(mix(float(0.72), float(1.16), chipNoise)));
    const handMask = weatheredHand.mul(mix(float(0.58), float(0.86), bGrime.oneMinus()));
    const chalkPaint = mix(color(0xa8b0b4), color(0xcfd4d2), bWeave)
      .mul(mix(float(0.76), float(1.0), bGrime.oneMinus()))
      .mul(mix(float(0.84), float(1.0), bStreaks));
    bCloth.colorNode = mix(clothCol, chalkPaint, handMask);
  } else {
    bCloth.colorNode = clothCol;
  }

  // Two-octave jagged fibrous cloth tatters along BOTH bottom hem & outer trailing edge
  const botTear1 = mx_noise_float(vec3(uv().x.mul(22.0), uv().y.mul(3.0), 4.2)).mul(0.5).add(0.5);
  const botTear2 = mx_noise_float(vec3(uv().x.mul(48.0), uv().y.mul(6.0), 8.9)).mul(0.5).add(0.5);
  const botTear = botTear1.mul(0.72).add(botTear2.mul(0.28));
  const edgeTear1 = mx_noise_float(vec3(uv().x.mul(3.5), uv().y.mul(20.0), 7.7)).mul(0.5).add(0.5);
  const edgeTear2 = mx_noise_float(vec3(uv().x.mul(6.5), uv().y.mul(44.0), 2.3)).mul(0.5).add(0.5);
  const edgeTear = edgeTear1.mul(0.74).add(edgeTear2.mul(0.26));
  const keepBottom = botTear.mul(0.32).lessThan(uv().y.add(0.03));
  const keepTrail = edgeTear.mul(0.26).lessThan(uv().x.oneMinus().add(0.04));
  bCloth.maskNode = keepBottom.and(keepTrail);

  const ridgeBanners = [];
  for (const bd of bannerDefs) {
    const bg = new THREE.Group();
    const poleParts = [];
    addPlacedGeo(poleParts, new THREE.CylinderGeometry(0.020, 0.028, bd.h, 8), 0, bd.h * 0.5, 0);
    // Slender forged iron banner crossbar + mounting collar ring
    addPlacedGeo(poleParts, new THREE.CylinderGeometry(0.014, 0.014, bd.fw + 0.08, 6), bd.fw * 0.5, bd.h - 0.20, 0, 0, 0, Math.PI * 0.5);
    addPlacedGeo(poleParts, new THREE.CylinderGeometry(0.032, 0.032, 0.07, 8), 0, bd.h - 0.20, 0);
    const poleMesh = new THREE.Mesh(mergeGeos(poleParts), pikeShaftMat);
    // Forged diamond-beveled steel spear finial crowning the banner staff + crossbar end spike
    const finialParts = [];
    addDiamondLoft(finialParts, [
      [0, bd.h - 0.04, 0.022, 0.022, 0.014],
      [0, bd.h + 0.08, 0.046, 0.046, 0.012],
      [0, bd.h + 0.24, 0.024, 0.024, 0.007],
      [0, bd.h + 0.44, 0.000, 0.000, 0.000],
    ]);
    addPlacedGeo(finialParts, new THREE.ConeGeometry(0.024, 0.12, 6), bd.fw + 0.08, bd.h - 0.20, 0, 0, 0, -Math.PI * 0.5);
    const finialMesh = new THREE.Mesh(mergeGeos(finialParts), pikeSteelMat);
    const flagMesh = new THREE.Mesh(
      new THREE.PlaneGeometry(bd.fw, bd.fh, 18, 12).translate(bd.fw * 0.5 + 0.04, bd.h - bd.fh * 0.5 - 0.22, 0),
      bCloth,
    );
    poleMesh.frustumCulled = finialMesh.frustumCulled = flagMesh.frustumCulled = false;
    bg.add(poleMesh, finialMesh, flagMesh);
    // Put the group's pivot at the grip, with enough cloth below the
    // crossbar to keep the dark vertical visible in the close-up.
    for (const part of bg.children) part.position.y = -1.52;
    group.add(bg);
    ridgeBanners.push({ bg, bearer: actors[bd.index], ...bd });
  }

  // -------------------------------------------------------------------
  // 5. ULTRA-LOW ANKLE-LEVEL WARM-OCHRE BOOT DUST ONLY (1 DRAW CALL)
  //    Strictly hugging ground/boot level (y <= gy + 0.16m, max rise 0.14m) —
  //    ZERO fuzzy grey mist blobs floating over shoulders, helmets, or bright sky!
  // -------------------------------------------------------------------
  const wispCount = 32;
  const wispPos = new Float32Array(wispCount * 4);
  const wispMeta = new Float32Array(wispCount * 4);
  let ws = 1337;
  const wr = () => ((ws = (ws * 16807) % 2147483647) / 2147483647);
  for (let i = 0; i < wispCount; i++) {
    const lx = -10.0 + wr() * 20.0;
    const lz = -0.6 + wr() * 2.6;
    const gy = ridgeYAt(lx, lz);
    wispPos[i * 4 + 0] = rx + lx;
    wispPos[i * 4 + 1] = ry + gy + 0.02 + wr() * 0.12;
    wispPos[i * 4 + 2] = rz + lz;
    wispPos[i * 4 + 3] = wr(); // cycle phase
    wispMeta[i * 4 + 0] = 0.65 + wr() * 0.45; // small boot-dust scale
    wispMeta[i * 4 + 1] = wr() * 6.28;        // rotation seed
    wispMeta[i * 4 + 2] = 0.70 + wr() * 0.40; // wind drift speed
    wispMeta[i * 4 + 3] = 1.0;
  }
  const wpAttr = instancedBufferAttribute(new THREE.InstancedBufferAttribute(wispPos, 4));
  const wmAttr = instancedBufferAttribute(new THREE.InstancedBufferAttribute(wispMeta, 4));

  // Short dust releases trail the march along +X. Keeping each puff near
  // its own ground sample prevents it from floating over the downhill drop.
  const wAge = clock.mul(0.87).mul(wmAttr.z).add(wpAttr.w).fract();
  const driftX = wAge.mul(float(0.56)).add(sin(clock.mul(0.55).add(wmAttr.y)).mul(0.07));
  const driftY = wAge.mul(float(0.14)); // stays strictly below knee height!
  const driftZ = wAge.mul(float(0.35)).add(cos(clock.mul(0.45).add(wmAttr.y)).mul(0.15));

  const wispMat = new THREE.SpriteNodeMaterial({ transparent: true, depthWrite: false, fog: true });
  wispMat.positionNode = vec3(wpAttr.x.add(driftX), wpAttr.y.add(driftY), wpAttr.z.add(driftZ));
  const wScale = wmAttr.x.mul(mix(float(0.75), float(1.25), wAge));
  wispMat.scaleNode = vec2(wScale.mul(1.85), wScale.mul(0.38));
  wispMat.rotationNode = sin(wmAttr.y).mul(0.12);

  const radSoft = smoothstep(float(0.14), float(0.48), length(uv().sub(0.5))).oneMinus();
  const wFade = smoothstep(float(0.0), float(0.22), wAge).mul(wAge.oneMinus().pow(1.15));
  const nightFade = ENV_U?.nightU ? mix(float(1.0), float(0.28), ENV_U.nightU) : float(1.0);
  const wTint = color(0x9b9e90).mul(nightFade);
  const wAlpha = float(0.30);

  if (smokeTex) {
    const sTex = texture(smokeTex, uv());
    wispMat.colorNode = vec4(sTex.rgb.mul(wTint), sTex.a.mul(radSoft).mul(wFade).mul(wAlpha));
  } else {
    const pNoise = mx_noise_float(vec3(uv().mul(4.5), wmAttr.y)).mul(0.4).add(0.6);
    wispMat.colorNode = vec4(wTint, radSoft.mul(pNoise).mul(wFade).mul(wAlpha.mul(0.85)));
  }

  const wispMesh = new THREE.Mesh(new THREE.PlaneGeometry(1, 1), wispMat);
  wispMesh.name = 'HeroRidgeSmokeWisps';
  wispMesh.count = wispCount;
  wispMesh.frustumCulled = false;
  wispMesh.renderOrder = 2;
  group.add(wispMesh);

  // Reusable scratch objects for zero-GC per-frame update(t)
  const _m = new THREE.Matrix4();
  const _q = new THREE.Quaternion();
  const _e = new THREE.Euler();
  const _s = new THREE.Vector3();
  const _palm = new THREE.Vector3();
  const _wq = new THREE.Quaternion();
  const _pwq = new THREE.Quaternion();
  const _qSwing = new THREE.Quaternion();
  const _qLocal = new THREE.Quaternion();
  const _qAnimPike = new THREE.Quaternion();
  const _curY = new THREE.Vector3();
  const _tgtW = new THREE.Vector3();

  // Twist-free minimal-swing bone aligner: aims bone local +Y along dirActorSpace
  const swingBoneToActorDir = (bone, actorObj, dx, dy, dz) => {
    bone.parent.updateMatrixWorld(true);
    bone.updateMatrixWorld(false);
    bone.getWorldQuaternion(_wq);
    bone.parent.getWorldQuaternion(_pwq);
    _curY.set(0, 1, 0).applyQuaternion(_wq).normalize();
    _tgtW.set(dx, dy, dz).normalize().applyQuaternion(actorObj.quaternion);
    _qSwing.setFromUnitVectors(_curY, _tgtW);
    _qLocal.copy(_pwq).invert().multiply(_qSwing).multiply(_wq);
    bone.quaternion.copy(_qLocal);
    bone.updateMatrixWorld(true);
  };

  // Sample from absolute distance so a seek gives the same step as playback.
  const updateMarchersAndPikes = (dt, stepX) => {
    for (let i = 0; i < actors.length; i++) {
      const a = actors[i];

      const cycles = -stepX / a.strideLength + a.phase;
      const walkPhase = cycles * Math.PI * 2;
      const ax = a.baseX + stepX;
      const lx = ax - rx;
      const lz = a.baseZ - rz;

      // Exact multi-sample flush ridge grounding (strictly flush on ridgeYAt + cleared of all basalt outcrops,
      // seating downhill boot tread without burying ankles on sloped terrain!)
      const yCenter = ridgeSurfaceYAt(lx, lz);
      const yFront = ridgeSurfaceYAt(lx - 0.16, lz);
      const yBack = ridgeSurfaceYAt(lx + 0.16, lz);
      const footLocalY = Math.min(yCenter + 0.022, Math.max(yCenter, yFront, yBack));
      const ay = ry + footLocalY;
      a.actor.position.set(ax, ay, a.baseZ);

      // Undo previous frame's head & pike offsets before mixer.update(0) so paused/repeated frames NEVER accumulate!
      if (a.head && a.hasHeadDelta) {
        a.head.quaternion.multiply(a.headDeltaInv);
        a.hasHeadDelta = false;
      }
      if (a.pikeSocket && a.hasPikeDelta) {
        a.pikeSocket.quaternion.multiply(a.pikeDeltaInv);
        a.hasPikeDelta = false;
      }

      if (a.act && walkClip) {
        a.act.time = (cycles % 1) * walkClip.duration;
        a.mixer.update(0);
      }

      if (a.head) {
        a.head.quaternion.multiply(a.headDeltaQ);
        a.hasHeadDelta = true;
      }

      if (hasBuiltInPike) {
        // Use the animated hand as the pivot and keep the direction in world space.
        // Restoring anim quaternion before mixer.update(0) guarantees 0.0000 drift across paused/scrubbed captures!
        if (a.pikeSocket && !a.carriesBanner) {
          _qAnimPike.copy(a.pikeSocket.quaternion);
          a.pikeSocket.scale.set(a.pikeGirth, a.pikeScaleY, a.pikeGirth);
          a.pikeSocket.parent.updateMatrixWorld(true);
          a.pikeSocket.updateMatrixWorld(false);
          a.pikeSocket.getWorldQuaternion(_wq);
          a.pikeSocket.parent.getWorldQuaternion(_pwq);

          const bobAmp = 0.015 + a.swayVar * 0.012;
          const liveElev = a.elevRad + Math.sin(walkPhase) * bobAmp;
          const liveZ = a.depthLeanZ + Math.cos(walkPhase) * (0.010 + a.swayVar * 0.006);
          _tgtW.set(-Math.cos(liveElev), Math.sin(liveElev), liveZ).normalize();
          _curY.copy(pikeLocalAxis).applyQuaternion(_wq).normalize();
          _qSwing.setFromUnitVectors(_curY, _tgtW);
          _qLocal.copy(_pwq).invert().multiply(_qSwing).multiply(_wq);
          a.pikeSocket.quaternion.copy(_qLocal);
          // Store exact inverse delta (_qLocal^-1 * _qAnimPike) so next frame restores _qAnimPike bit-identically
          a.pikeDeltaInv.copy(_qLocal).invert().multiply(_qAnimPike);
          a.hasPikeDelta = true;
        }
        a.actor.updateMatrixWorld(true);
        continue;
      }

      const armBob = Math.sin(walkPhase) * 0.032;

      // Fallback path for legacy rigs without built-in Isengard_Pike (same disciplined 74°±5.5° forward-left slant!)
      a.actor.updateMatrixWorld(true);
      if (a.rArm && a.rFore && a.rHand) {
        swingBoneToActorDir(a.rArm, a.actor, -0.34, -0.84, 0.44 + armBob);
        swingBoneToActorDir(a.rFore, a.actor, 0.06, 0.36 + a.gripLift + armBob * 0.45, 0.93);
        swingBoneToActorDir(a.rHand, a.actor, 0.02, 0.14 + a.gripLift * 0.4, 0.99);
        _palm.set(-0.042, 0.055, 0.012);
        a.rHand.localToWorld(_palm);
      } else {
        _palm.set(ax, ay + 1.42, a.baseZ);
      }

      const swayRoll = Math.sin(walkPhase) * (0.016 + a.swayVar * 0.004);
      const swayPitch = Math.cos(walkPhase) * 0.012;
      _e.set(a.basePitch + swayPitch, a.bladeYaw, a.baseRoll + swayRoll, 'XZY');
      _q.setFromEuler(_e);
      if (a.carriesBanner) _s.setScalar(0);
      else _s.set(1, a.pikeScaleY, 1);
      _m.compose(_palm, _q, _s);

      pikeShaftInst.setMatrixAt(i, _m);
      if (a.isHooked) hookedBladeInst.setMatrixAt(a.variantSlot, _m);
      else pikeBladeInst.setMatrixAt(a.variantSlot, _m);
    }
    if (!hasBuiltInPike) {
      pikeShaftInst.instanceMatrix.needsUpdate = true;
      pikeBladeInst.instanceMatrix.needsUpdate = true;
      hookedBladeInst.instanceMatrix.needsUpdate = true;
    }
  };

  // Seed initial posed actors & aligned pikes cleanly before first frame
  updateMarchersAndPikes(0, 0);

  scene.add(group);
  return {
    update(t) {
      // Only advance the ridge rigs in their three shots.
      const active = t >= 63.82 && t < 72.5;
      group.visible = active;
      if (!active) return;
      const dt = Math.max(0, t - 63.82);
      const stepX = -dt * 1.15; // steady grim Uruk-hai march left across the sloped ochre ridge!

      updateMarchersAndPikes(dt, stepX);

      // Each cloth follows its own hand in all three shots, including
      // paused seeks. No separate travel curve can drift out of step.
      for (const b of ridgeBanners) {
        const a = b.bearer;
        const grip = a.pikeSocket || a.rHand;
        if (grip) grip.getWorldPosition(b.bg.position);
        else b.bg.position.copy(a.actor.position).add(_palm.set(-0.4, 1.5, -0.14));
        const stride = (a.phase - stepX / a.strideLength) * Math.PI * 2;
        b.bg.rotation.set(
          b.tiltX + Math.cos(stride) * 0.021,
          b.yaw + Math.sin(stride * 0.5) * 0.065,
          b.tiltZ + Math.sin(stride) * 0.024,
          'XZY',
        );
      }
    },
  };
}
