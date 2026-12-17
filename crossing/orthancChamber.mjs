// Orthanc chamber, library and open balcony for Muster Lab.
// The chamber, cast and dolly share a floor datum and a doorway at faceZ.
// Keep architectural details batched by material, including the handrail
// and the carved leaves visible during the threshold crossing.
//
// Exports:
//   buildOrthancChamber1to1({ clock, obsidianAlb, obsidianNrm, ledgeY, faceZ, ENV_U })
//     -> { group, palantirPos: [x, y, z], update(t, envT, inChamberWeight) }

import { THREE } from '../vendor/crossing-cf7c979f.mjs';

const {
  uniform, float, vec2, vec3, color,
  mix, clamp, max, min, smoothstep, abs, sin, cos, pow, fract, length, dot, normalize, refract,
  mx_noise_float, positionWorld, positionLocal, normalWorld, cameraPosition, uv, texture, vertexColor,
} = THREE.TSL;

// Use the same ellipse in the masonry, the arch moulding and the floor reflection.
const doorHalfW = .55;
const doorSpringY = 2.05;
const doorApexY = 2.68;

// =====================================================================
// DETERMINISTIC RNG & GEOMETRY MERGING UTILITIES (ZERO Math.random)
// =====================================================================

function seeded(i) {
  const n = Math.sin(i * 127.1 + 311.7) * 43758.5453123;
  return n - Math.floor(n);
}

function seededRange(i, lo, hi) {
  return lo + seeded(i) * (hi - lo);
}

const _m4 = new THREE.Matrix4();
const _q = new THREE.Quaternion();
const _e = new THREE.Euler();
const _vPos = new THREE.Vector3();
const _vScl = new THREE.Vector3();

function xform(geo, px = 0, py = 0, pz = 0, rx = 0, ry = 0, rz = 0, sx = 1, sy = 1, sz = 1) {
  _vPos.set(px, py, pz);
  _e.set(rx, ry, rz, 'XYZ');
  _q.setFromEuler(_e);
  _vScl.set(sx, sy, sz);
  _m4.compose(_vPos, _q, _vScl);
  geo.applyMatrix4(_m4);
  return geo;
}

function paintVertexColor(geo, hex) {
  const c = new THREE.Color(hex);
  const count = geo.attributes.position.count;
  const arr = new Float32Array(count * 3);
  for (let i = 0; i < count; i++) {
    arr[i * 3] = c.r;
    arr[i * 3 + 1] = c.g;
    arr[i * 3 + 2] = c.b;
  }
  geo.setAttribute('color', new THREE.BufferAttribute(arr, 3));
  return geo;
}

function mergeGeos(geos, { keepColor = false } = {}) {
  let totalVerts = 0;
  let totalIdx = 0;
  for (let gIdx = 0; gIdx < geos.length; gIdx++) {
    const g = geos[gIdx];
    if (!g.attributes.normal) g.computeVertexNormals();
    totalVerts += g.attributes.position.count;
    totalIdx += g.index ? g.index.count : g.attributes.position.count;
  }
  const pos = new Float32Array(totalVerts * 3);
  const nrm = new Float32Array(totalVerts * 3);
  const uvs = new Float32Array(totalVerts * 2);
  const cols = keepColor ? new Float32Array(totalVerts * 3) : null;
  const idx = totalVerts > 65535 ? new Uint32Array(totalIdx) : new Uint16Array(totalIdx);

  let vOff = 0;
  let iOff = 0;
  for (let gIdx = 0; gIdx < geos.length; gIdx++) {
    const g = geos[gIdx];
    const gp = g.attributes.position;
    const gn = g.attributes.normal;
    const gu = g.attributes.uv;
    const gc = keepColor ? g.attributes.color : null;
    const vc = gp.count;
    for (let i = 0; i < vc; i++) {
      const k3 = (vOff + i) * 3;
      pos[k3] = gp.getX(i);
      pos[k3 + 1] = gp.getY(i);
      pos[k3 + 2] = gp.getZ(i);
      nrm[k3] = gn.getX(i);
      nrm[k3 + 1] = gn.getY(i);
      nrm[k3 + 2] = gn.getZ(i);
      if (gu) {
        const k2 = (vOff + i) * 2;
        uvs[k2] = gu.getX(i);
        uvs[k2 + 1] = gu.getY(i);
      }
      if (cols) {
        if (gc) {
          cols[k3] = gc.getX(i);
          cols[k3 + 1] = gc.getY(i);
          cols[k3 + 2] = gc.getZ(i);
        } else {
          cols[k3] = 1;
          cols[k3 + 1] = 1;
          cols[k3 + 2] = 1;
        }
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
  if (cols) merged.setAttribute('color', new THREE.BufferAttribute(cols, 3));
  merged.setIndex(new THREE.BufferAttribute(idx, 1));
  return merged;
}

/** Build a 3D strut/rod connecting point A to point B with optional taper. */
function makeRod(ax, ay, az, bx, by, bz, rBottom, rTop = rBottom, segs = 6) {
  const dx = bx - ax;
  const dy = by - ay;
  const dz = bz - az;
  const len = Math.hypot(dx, dy, dz);
  if (len < 1e-5) return null;
  const g = new THREE.CylinderGeometry(rTop, rBottom, len, segs, 1);
  const up = new THREE.Vector3(0, 1, 0);
  const dir = new THREE.Vector3(dx / len, dy / len, dz / len);
  const q = new THREE.Quaternion().setFromUnitVectors(up, dir);
  const m = new THREE.Matrix4().compose(
    new THREE.Vector3((ax + bx) * 0.5, (ay + by) * 0.5, (az + bz) * 0.5),
    q,
    new THREE.Vector3(1, 1, 1),
  );
  g.applyMatrix4(m);
  return g;
}

/** Pointed Gothic ogive arch half-width at height y (springY -> apexY). */
function gothicArchHalfWidth(y, halfW, springY, apexY) {
  if (y <= springY) return halfW;
  if (y >= apexY) return 0;
  const u = (y - springY) / (apexY - springY);
  // Crisp Gothic lancet ogive curve (taut steeper sides meeting at a pointed crown)
  return halfW * Math.pow(Math.max(0, 1 - u * u), 0.72);
}

// =====================================================================
// 1. SCULPTED 8-SIDED OBSIDIAN PALANTÍR TABLE (f_15.jpg)
// =====================================================================

// A shallow notch between each pair of chamfered corners.
function starTableRadius(theta, rTip = .72) {
  const seg = Math.PI * 0.25;
  const local = (((theta % seg) + seg) % seg) - seg * 0.5;
  const rOct = (rTip * Math.cos(seg * 0.5)) / Math.max(Math.cos(local), 0.5);
  const softCorner = 1.0 + 0.064 * Math.cos(theta * 8.0);
  return rOct * softCorner;
}

function buildPalantirStarTable(cx, baseY, cz) {
  const geos = [];
  const tableTopY = baseY + 1.00;
  const rTip = 0.72; // Clean 1.44m sculpted octagonal altar (zero protruding rectangular stubs!)
  const rCup = 0.21; // Recessed circular obsidian dish cradling r=0.19m Palantír

  // 32 evenly distributed perimeter angles for crisp octagonal facets & smooth bevels
  const ringAngles = [];
  const N_STAR = 8;
  for (let k = 0; k < N_STAR; k++) {
    const aTip = k * (Math.PI * 0.25);
    const aNotch = aTip + Math.PI * 0.125;
    ringAngles.push(aTip - 0.055);
    ringAngles.push(aTip);
    ringAngles.push(aTip + 0.055);
    ringAngles.push(aNotch);
  }
  const N = ringAngles.length; // 32 perimeter samples

  // Helper: build a closed faceted ring ribbon between two profiles (r0,y0) -> (r1,y1)
  const addProfileBand = (ptsA, ptsB, invert = false) => {
    const pos = [];
    const uvs = [];
    const idx = [];
    for (let i = 0; i < N; i++) {
      const iNext = (i + 1) % N;
      const a0 = ptsA[i];
      const a1 = ptsA[iNext];
      const b0 = ptsB[i];
      const b1 = ptsB[iNext];
      const base = pos.length / 3;
      pos.push(
        a0[0], a0[1], a0[2],
        a1[0], a1[1], a1[2],
        b1[0], b1[1], b1[2],
        b0[0], b0[1], b0[2],
      );
      uvs.push(
        a0[0], a0[2],
        a1[0], a1[2],
        b1[0], b1[2],
        b0[0], b0[2],
      );
      if (invert) {
        idx.push(base, base + 2, base + 1, base, base + 3, base + 2);
      } else {
        idx.push(base, base + 1, base + 2, base, base + 2, base + 3);
      }
    }
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
    g.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
    g.setIndex(idx);
    g.computeVertexNormals();
    geos.push(g);
  };

  const makeRing = (radiusFn, y) =>
    ringAngles.map((th) => {
      const r = radiusFn(th);
      return [cx + Math.cos(th) * r, y, cz + Math.sin(th) * r];
    });

  // Concentric profiles from inner cup center out to sleek chamfered octagonal edge & underneath:
  const pCupCenter = makeRing(() => 0.008, tableTopY - 0.068);
  const pCupMid = makeRing(() => rCup * 0.56, tableTopY - 0.056);
  const pCupWall = makeRing(() => rCup * 0.94, tableTopY - 0.022);
  const pCupLip = makeRing(() => rCup * 1.08, tableTopY + 0.004);
  const pTopInner = makeRing(() => rCup * 1.24, tableTopY);
  const pTopOuter = makeRing((th) => starTableRadius(th, rTip) * 0.945, tableTopY);
  const pBevelTop = makeRing((th) => starTableRadius(th, rTip) * 1.00, tableTopY - 0.026);
  const pSkirtBot = makeRing((th) => starTableRadius(th, rTip) * 0.975, tableTopY - 0.072);
  const pBevelBot = makeRing((th) => starTableRadius(th, rTip) * 0.84, tableTopY - 0.108);
  const pUnderHub = makeRing(() => 0.30, tableTopY - 0.128);

  // Stitch tabletop bands with crisp outward/upward face normals
  addProfileBand(pCupCenter, pCupMid, false);
  addProfileBand(pCupMid, pCupWall, false);
  addProfileBand(pCupWall, pCupLip, false);
  addProfileBand(pCupLip, pTopInner, false);
  addProfileBand(pTopInner, pTopOuter, false);
  addProfileBand(pTopOuter, pBevelTop, false);
  addProfileBand(pBevelTop, pSkirtBot, false);
  addProfileBand(pSkirtBot, pBevelBot, false);
  addProfileBand(pBevelBot, pUnderHub, false);

  // Sculpted Fluted Gothic Pedestal Base (tucked cleanly beneath the tabletop — zero protruding stubs!)
  // 1. Stepped octagonal obsidian plinth
  geos.push(xform(new THREE.CylinderGeometry(0.46, 0.54, 0.09, 8), cx, baseY + 0.045, cz, 0, Math.PI * 0.125));
  geos.push(xform(new THREE.CylinderGeometry(0.36, 0.44, 0.10, 8), cx, baseY + 0.14, cz, 0, Math.PI * 0.125));
  // 2. Central fluted volcanic-obsidian shaft + capital collar
  geos.push(xform(new THREE.CylinderGeometry(0.22, 0.27, 0.68, 8), cx, baseY + 0.53, cz, 0, Math.PI * 0.125));
  geos.push(xform(new THREE.CylinderGeometry(0.34, 0.23, 0.11, 8), cx, baseY + 0.84, cz, 0, Math.PI * 0.125));
  // 8 vertical sharp obsidian ribs hugging the central pedestal column
  for (let i = 0; i < 8; i++) {
    const a = (i / 8) * Math.PI * 2;
    geos.push(
      xform(
        new THREE.BoxGeometry(0.055, 0.68, 0.095),
        cx + Math.cos(a) * 0.24,
        baseY + 0.50,
        cz + Math.sin(a) * 0.24,
        0,
        -a + Math.PI * 0.5,
        0,
      ),
    );
  }

  // 3. 4 Tucked Arched Gothic Buttress Ribs cleanly inside r <= 0.46 underneath the altar hub
  for (let i = 0; i < 4; i++) {
    const a = (i / 4) * Math.PI * 2 + Math.PI * 0.25;
    const ca = Math.cos(a);
    const sa = Math.sin(a);
    const pts = [
      [0.46, 0.04],
      [0.40, 0.24],
      [0.34, 0.48],
      [0.37, 0.70],
      [0.45, 0.87],
    ];
    for (let s = 0; s < pts.length - 1; s++) {
      const [r0, y0] = pts[s];
      const [r1, y1] = pts[s + 1];
      const mx = cx + ca * (r0 + r1) * 0.5;
      const my = baseY + (y0 + y1) * 0.5;
      const mz = cz + sa * (r0 + r1) * 0.5;
      const segLen = Math.hypot(r1 - r0, y1 - y0) + 0.025;
      const tilt = Math.atan2(r1 - r0, y1 - y0);
      const fin = new THREE.BoxGeometry(0.08, segLen, 0.11);
      fin.rotateX(tilt);
      fin.rotateY(-a + Math.PI * 0.5);
      fin.translate(mx, my, mz);
      geos.push(fin);
    }
  }

  return mergeGeos(geos);
}

// =====================================================================
// 2. VERTICAL KNAPPED FLUTED VOLCANIC-OBSIDIAN COLUMNS & CHAMBER WALLS
// =====================================================================

/**
 * Single vertical knapped/fluted volcanic-obsidian column or sharp gothic fin.
 * Multi-faceted diamond-fluted cross-section with conchoidal relief along Y so grazing light
 * streaks down every rib just like f_13.jpg (left) and f_15.jpg (left & right walls)!
 */
function buildFlutedObsidianColumn(w, d, h, seed, detailed = w >= .32) {
  // Most of the walk sees the bottom three metres. Pack the facets there,
  // breaking each flute into short, irregular planes below a long shaft.
  const cuts = detailed
    ? [0, .12, .34, .62, .89, 1.18, 1.42, 1.64, 1.87, 2.14, 2.45, 2.92, 3.75, 6.2]
    : [0, .14, .53, .94, 1.33, 1.72, 2.12, 2.74, 4.4];
  const levels = cuts.filter(y => y < h - .06);
  levels.push(h);
  const segsY = levels.length - 1;
  const prof = detailed ? [
    [0, .56], [.12, .43], [.23, .36], [.31, .39], [.47, .21], [.50, .03],
    [.37, -.50], [-.37, -.50], [-.50, .03], [-.47, .21], [-.31, .39],
    [-.23, .36], [-.12, .43],
  ] : [
    [0, .56], [.32, .37], [.5, .08], [.37, -.5],
    [-.37, -.5], [-.5, .08], [-.32, .37],
  ];
  const P = prof.length;
  const pos = [];
  const uvs = [];

  for (let iy = 0; iy <= segsY; iy++) {
    const y = levels[iy];
    const offset = seededRange(seed * 67 + iy, -.05, .05);
    const scale = (iy < 2 ? 1.15 : 1) * (1 - .07 * y / h);
    for (let ip = 0; ip < P; ip++) {
      const edge = seed * 73 + iy * 19 + ip * 7;
      const relief = scale * seededRange(edge, .86, 1.14);
      const py = iy > 2 && iy < segsY ? y + seededRange(edge + 9, -.055, .055) : y;
      pos.push((prof[ip][0] * relief + offset) * w, py, prof[ip][1] * d * relief);
      uvs.push(ip / P, py * .35);
    }
  }

  // Faceted quads (unshared per face so flat/knapped volcanic facets catch crisp specular streaks!)
  const fPos = [];
  const fUv = [];
  const fIdx = [];
  let vCursor = 0;
  for (let iy = 0; iy < segsY; iy++) {
    for (let ip = 0; ip < P; ip++) {
      const ip2 = (ip + 1) % P;
      const i00 = iy * P + ip;
      const i10 = iy * P + ip2;
      const i01 = (iy + 1) * P + ip;
      const i11 = (iy + 1) * P + ip2;
      fPos.push(
        pos[i00 * 3], pos[i00 * 3 + 1], pos[i00 * 3 + 2],
        pos[i10 * 3], pos[i10 * 3 + 1], pos[i10 * 3 + 2],
        pos[i11 * 3], pos[i11 * 3 + 1], pos[i11 * 3 + 2],
        pos[i01 * 3], pos[i01 * 3 + 1], pos[i01 * 3 + 2],
      );
      fUv.push(
        uvs[i00 * 2], uvs[i00 * 2 + 1],
        uvs[i10 * 2], uvs[i10 * 2 + 1],
        uvs[i11 * 2], uvs[i11 * 2 + 1],
        uvs[i01 * 2], uvs[i01 * 2 + 1],
      );
      fIdx.push(vCursor, vCursor + 1, vCursor + 2, vCursor, vCursor + 2, vCursor + 3);
      vCursor += 4;
    }
  }

  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(fPos, 3));
  g.setAttribute('uv', new THREE.Float32BufferAttribute(fUv, 2));
  g.setIndex(fIdx);
  g.computeVertexNormals();
  return g;
}

// Octagonal rear bays and fluted side aisles frame the straight walk to the arch.
function buildObsidianChamberArchitecture(ledgeY, faceZ) {
  const geos = [];
  const wallH = 10.4;
  const zFront = faceZ;           // 22.99
  const zRear = faceZ - 12.92;    // 10.07
  const xHalf = 4.28;             // Cleanly inside Orthanc_Chamber (+/-4.5m) AND Orthanc_Tower (+/-12.06m)!
  // --- A. Hermetically Sealed Dark Obsidian Backing Shell (eliminates ALL wall-panel edge light leaks!) ---
  // Left & Right side backing walls extending cleanly past front & rear corners and below floor / above roof
  const sideLen = (zFront + 0.35) - (zRear - 0.30);
  const sideMidZ = ((zFront + 0.35) + (zRear - 0.30)) * 0.5;
  geos.push(xform(new THREE.BoxGeometry(0.32, wallH + 0.65, sideLen), -xHalf - 0.18, ledgeY + wallH * 0.5 + 0.04, sideMidZ));
  geos.push(xform(new THREE.BoxGeometry(0.32, wallH + 0.65, sideLen), xHalf + 0.18, ledgeY + wallH * 0.5 + 0.04, sideMidZ));

  // Rear angled corner bay backing panels (left & right around x = ±3.68, z = faceZ - 11.48)
  // Hermetically seal below sill, above arch, BOTH flanking side piers, AND pointed-arch window spandrels!
  for (const sgn of [-1, 1]) {
    const cx = sgn * 3.68;
    const cz = faceZ - 11.48;
    const rotY = -sgn * 0.78; // 45° octagonal corner facet facing chamber interior
    const addCornerBox = (w, h, d, lx, ly, lz = 0) => {
      const b = new THREE.BoxGeometry(w, h, d);
      b.translate(lx, ly, lz);
      b.rotateY(rotY);
      b.translate(cx, ledgeY, cz);
      geos.push(b);
    };
    // Solid backing below sill (y = -0.25..1.20) and above arch (y = 6.00..wallH+0.35)
    addCornerBox(2.55, 1.45, 0.28, 0, 0.475, -0.04);
    addCornerBox(2.55, wallH - 5.95 + 0.35, 0.28, 0, 5.95 + (wallH - 5.95 + 0.35) * 0.5, -0.04);
    // Flanking side piers tightly framing the 1.44m angled window (local X in [-1.30..-0.70] and [+0.70..+1.30])
    addCornerBox(0.64, wallH + 0.55, 0.30, -1.00, wallH * 0.5, -0.04);
    addCornerBox(0.64, wallH + 0.55, 0.30, 1.00, wallH * 0.5, -0.04);
    // Pointed-arch spandrel wedges closing the upper window arch corners (y = 4.64..6.04)
    const cArchSteps = 8;
    for (let i = 0; i < cArchSteps; i++) {
      const y0 = 4.64 + (i / cArchSteps) * (6.04 - 4.64);
      const y1 = 4.64 + ((i + 1) / cArchSteps) * (6.04 - 4.64);
      const ym = (y0 + y1) * 0.5;
      const hw = gothicArchHalfWidth(ym, 0.72, 4.65, 6.02);
      const fillW = Math.max(0.08, 0.76 - hw + 0.08);
      for (const side of [-1, 1]) {
        addCornerBox(fillW, (y1 - y0) + 0.04, 0.28, side * (hw + fillW * 0.5), ym, -0.04);
      }
    }
  }

  // Rear flat backing wall (z = zRear, x in [-3.60, +3.60]) with:
  //   - Soaring central pointed Gothic corridor archway (x in [-1.75, +1.75], y = 0..5.20m)
  //   - Flanking rear Gothic diamond-lattice window openings centered at x = -2.45 & x = +2.45 (winW = 1.16)
  const corrArchHalfW = 1.75;
  const corrArchSpringY = 3.05;
  const corrArchApexY = 5.20;

  // Below-sill backing wall ONLY beneath the flanking windows (keeps central corridor archway flush to floor!)
  for (const sgn of [-1, 1]) {
    geos.push(xform(new THREE.BoxGeometry(1.75, 1.45, 0.30), sgn * 2.60, ledgeY + 0.475, zRear - 0.10));
    // Stone mullion pier separating central archway (+/-1.75) from rear window (+/-1.87)
    geos.push(xform(new THREE.BoxGeometry(0.22, wallH + 0.55, 0.36), sgn * 1.82, ledgeY + wallH * 0.5, zRear - 0.10));
    // Outer rear flanking piers sealing seamlessly into angled corners (x in [3.00, 3.80])
    geos.push(xform(new THREE.BoxGeometry(0.84, wallH + 0.55, 0.32), sgn * 3.40, ledgeY + wallH * 0.5, zRear - 0.10));
    // Pointed-arch spandrel wedges sealing upper corners of rear flat Gothic windows (y = 4.64..6.04)
    const rArchSteps = 8;
    for (let i = 0; i < rArchSteps; i++) {
      const y0 = 4.64 + (i / rArchSteps) * (6.04 - 4.64);
      const y1 = 4.64 + ((i + 1) / rArchSteps) * (6.04 - 4.64);
      const ym = (y0 + y1) * 0.5;
      const hw = gothicArchHalfWidth(ym, 0.58, 4.65, 6.02);
      const fillW = Math.max(0.08, 0.64 - hw + 0.08);
      for (const side of [-1, 1]) {
        geos.push(
          xform(
            new THREE.BoxGeometry(fillW, (y1 - y0) + 0.04, 0.30),
            sgn * 2.45 + side * (hw + fillW * 0.5),
            ledgeY + ym,
            zRear - 0.10,
          ),
        );
      }
    }
  }
  // Above-window spandrel wall across full rear width (y = 6.00..wallH+0.35)
  geos.push(xform(new THREE.BoxGeometry(7.60, wallH - 5.95 + 0.35, 0.32), 0, ledgeY + 5.95 + (wallH - 5.95 + 0.35) * 0.5, zRear - 0.10));
  // Above-archway spandrel infill panel (x in [-1.82, +1.82], y = 5.20..6.08)
  geos.push(xform(new THREE.BoxGeometry(corrArchHalfW * 2 + 0.24, 6.10 - corrArchApexY + 0.06, 0.36), 0, ledgeY + (corrArchApexY + 6.10) * 0.5, zRear - 0.06));

  // Pointed Gothic corridor archway spandrel wedges + sculpted multi-order obsidian arch voussoir molding
  const corrArchSteps = 14;
  for (let i = 0; i < corrArchSteps; i++) {
    const y0 = corrArchSpringY + (i / corrArchSteps) * (corrArchApexY - corrArchSpringY);
    const y1 = corrArchSpringY + ((i + 1) / corrArchSteps) * (corrArchApexY - corrArchSpringY);
    const ym = (y0 + y1) * 0.5;
    const hw0 = gothicArchHalfWidth(y0, corrArchHalfW, corrArchSpringY, corrArchApexY);
    const hw1 = gothicArchHalfWidth(y1, corrArchHalfW, corrArchSpringY, corrArchApexY);
    const hwm = (hw0 + hw1) * 0.5;
    const sh = y1 - y0 + 0.035;
    const fillW = Math.max(0.08, corrArchHalfW - hwm + 0.12);
    const tilt = Math.atan2(hw0 - hw1, y1 - y0);
    const segLen = Math.hypot(hw0 - hw1, y1 - y0) + 0.045;
    for (const sgn of [-1, 1]) {
      // Solid obsidian spandrel infill closing the upper arch corners cleanly
      geos.push(
        xform(
          new THREE.BoxGeometry(fillW, sh, 0.36),
          sgn * (hwm + fillW * 0.5),
          ledgeY + ym,
          zRear - 0.06,
        ),
      );
      // Outer sculpted volcanic-obsidian Gothic arch molding rib
      const aRib = new THREE.BoxGeometry(0.18, segLen, 0.62);
      aRib.rotateZ(sgn * tilt);
      aRib.translate(sgn * (hwm + 0.08), ledgeY + ym, zRear - 0.04);
      geos.push(aRib);
      // Recessed inner chamfered arch soffit lip catching grazing chamber & corridor light
      const aLip = new THREE.BoxGeometry(0.10, segLen, 0.78);
      aLip.rotateZ(sgn * tilt);
      aLip.translate(sgn * (hwm + 0.19), ledgeY + ym, zRear - 0.04);
      geos.push(aLip);
    }
  }
  // Carved pointed Gothic crown keystone boss at corridor archway apex
  geos.push(xform(new THREE.BoxGeometry(0.28, 0.34, 0.74), 0, ledgeY + corrArchApexY + 0.06, zRear - 0.04, 0, 0, Math.PI * 0.25));

  // A single cut-out gives the opening a continuous soffit. A stack of
  // horizontal wedges used to catch the key on each ledge above the heads.
  const front = new THREE.Shape();
  const edge = xHalf + .42;
  front.moveTo(-edge, -.25);
  front.lineTo(-doorHalfW, -.25);
  front.lineTo(-doorHalfW, doorSpringY);
  for (let i = 1; i <= 36; i++) {
    const a = Math.PI * i / 36;
    front.lineTo(-Math.cos(a) * doorHalfW, doorSpringY + Math.sin(a) * (doorApexY - doorSpringY));
  }
  front.lineTo(doorHalfW, -.25);
  front.lineTo(edge, -.25);
  front.lineTo(edge, wallH + .35);
  front.lineTo(-edge, wallH + .35);
  front.closePath();
  const surround = new THREE.ExtrudeGeometry(front, { depth: .54, bevelEnabled: false });
  geos.push(surround.translate(0, ledgeY, zFront - .25));

  // Repeated pointed leaves wrap the inner jamb. Keep their raised edges
  // outside the opening, even where the carved tips meet above each loop.
  for (const side of [-1, 1]) {
    const centre = side * (doorHalfW + .139);
    for (let row = 0; row < 5; row++) {
      const start = ledgeY + row * .46;
      const profile = [[0, 0, .023], [.087, .14, .032], [.095, .23, .028],
        [.074, .34, .034], [0, .46, .023]];
      for (const flank of [-1, 1]) {
        for (let i = 1; i < profile.length; i++) {
          const [a, y0, r0] = profile[i - 1];
          const [b, y1, r1] = profile[i];
          geos.push(makeRod(centre + flank * a, start + y0, zFront - .266,
            centre + flank * b, start + y1, zFront - .266, r0, r1, 5));
        }
      }
    }
  }

  // Fluted side walls and front clustered piers.
  let colSeed = 1;
  const addColumn = (px, pz, rotY, w, d, h = wallH) => {
    const col = buildFlutedObsidianColumn(w, d, h, colSeed++);
    col.rotateY(rotY);
    col.translate(px, ledgeY, pz);
    geos.push(col);
  };

  // 1. Left & Right chamber walls: 24 dense fluted columns per side (48 total!)
  //    Varying widths 0.20..0.40m & depths 0.28..0.64m so the walls look like forged volcanic glass ribs!
  for (const sgn of [-1, 1]) {
    const countSide = 24;
    for (let i = 0; i < countSide; i++) {
      const u = i / (countSide - 1);
      const z = zRear + 1.55 + u * (zFront - 0.32 - (zRear + 1.55));
      const isMajor = i % 4 === 0;
      const w = isMajor ? seededRange(colSeed * 11, 0.34, 0.42) : seededRange(colSeed * 13, 0.19, 0.30);
      const d = isMajor ? seededRange(colSeed * 17, 0.48, 0.65) : seededRange(colSeed * 19, 0.26, 0.44);
      const inset = isMajor ? 0.14 : seededRange(colSeed * 23, 0.0, 0.12);
      // Slight gentle curve inward near front & rear corners for octagonal apse feel
      const cornerCurve = Math.pow(Math.abs(u * 2 - 1), 3.0) * 0.24;
      const x = sgn * (xHalf - inset - cornerCurve);
      addColumn(x, z, sgn > 0 ? -Math.PI * 0.5 : Math.PI * 0.5, w, d, wallH);
    }
  }

  for (const sgn of [-1, 1]) {
    const countFront = 13;
    // Recess the jamb on each side to keep the oblique view through the
    // threshold clear. The first clustered pier sits beyond the splay.
    for (let i = 1; i < countFront; i++) {
      const u = i / (countFront - 1);
      const x = sgn * (doorHalfW + 0.14 + u * (xHalf - 0.18 - (doorHalfW + 0.14)));
      const isJamb = i === 1 || i === countFront - 1;
      const w = isJamb ? seededRange(colSeed * 29, 0.26, 0.34) : seededRange(colSeed * 31, 0.20, 0.31);
      const d = isJamb ? seededRange(colSeed * 37, 0.42, 0.54) : seededRange(colSeed * 41, 0.30, 0.48);
      const z = zFront - 0.38 - (isJamb ? 0.06 : seededRange(colSeed * 43, 0.0, 0.12));
      addColumn(x, z, Math.PI, w, d, wallH);
      if (i % 4 === 2) {
        // Projecting clustered shafts and split, interlacing ribs interrupt
        // the flat wall every fourth bay, leaving a dark recess either side.
        const pierZ = z - (i === 2 ? .19 : .32);
        addColumn(x, pierZ, Math.PI, .41, .69, wallH);
        for (const side of [-1, 1]) {
          addColumn(x + side * .215, pierZ + .04, Math.PI, .15, .49, wallH);
          for (let n = 0; n < 6; n++) {
            const y = ledgeY + .08 + n * .58;
            const tip = x + side * .255;
            geos.push(makeRod(x, y, pierZ - .37, tip, y + .29, pierZ - .18, .024, .06));
            geos.push(makeRod(tip, y + .29, pierZ - .18, x, y + .58, pierZ - .37, .06, .024));
          }
        }
      }
    }
  }

  // Narrow side lights within the arch leave the centre of the passage open.
  for (const side of [-1, 1]) {
    geos.push(xform(new THREE.BoxGeometry(.86, 1.26, .28), side * 1.35, ledgeY + .56, zRear));
    addColumn(side * .91, zRear + .08, 0, .20, .48, 5.2);
  }

  // 3. Rear wall fluted piers flanking the soaring corridor archway (+/-1.75) & Gothic diamond-lattice windows (+/-2.45)
  const rearColXs = [-3.22, -3.05, -1.91, -1.80, 1.80, 1.91, 3.05, 3.22];
  for (let i = 0; i < rearColXs.length; i++) {
    const x = rearColXs[i];
    const isJamb = Math.abs(Math.abs(x) - 1.80) < 0.05 || Math.abs(Math.abs(x) - 3.05) < 0.05;
    addColumn(
      x,
      zRear + 0.14 + (isJamb ? 0.08 : 0.0),
      0,
      isJamb ? 0.30 : 0.22,
      isJamb ? 0.52 : 0.34,
      wallH,
    );
  }

  // --- C. Gothic Ribbed Vaulted Ceiling & Dark Capstone (y = ledgeY + 8.6..10.6) ---
  // 5 transverse Gothic pointed vault ribs arching across X
  for (let r = 0; r < 5; r++) {
    const rz = zRear + 1.2 + (r / 4) * (zFront - zRear - 2.2);
    for (const sgn of [-1, 1]) {
      for (let s = 0; s < 5; s++) {
        const u0 = s / 5;
        const u1 = (s + 1) / 5;
        const x0 = sgn * xHalf * (1 - u0);
        const x1 = sgn * xHalf * (1 - u1);
        const y0 = ledgeY + 7.2 + Math.sin(u0 * Math.PI * 0.5) * 3.1;
        const y1 = ledgeY + 7.2 + Math.sin(u1 * Math.PI * 0.5) * 3.1;
        const rib = makeRod(x0, y0, rz, x1, y1, rz, 0.16, 0.14, 6);
        if (rib) geos.push(rib);
      }
    }
  }
  // Solid obsidian vault roof cap enclosing chamber ceiling cleanly with full perimeter overlap
  geos.push(xform(new THREE.BoxGeometry(xHalf * 2 + 1.2, 0.42, zFront - zRear + 1.4), 0, ledgeY + wallH + 0.16, (zFront + zRear) * 0.5));

  // Carry all three pairs of diagonal ribs into one faceted keystone.
  // The outer cuts sink into the surround, the ridge covers the rib ends.
  const cuts = [];
  let prev;
  for (const [y, halfWidth, depth] of [[3.05, .018, .28], [3.37, .19, .61],
    [3.68, .24, .68], [4.38, .45, .71], [5.06, .80, .70], [5.68, .50, .55], [6.52, .12, .25]]) {
    const row = [[-1, .23], [-.85, depth - .09], [0, depth],
      [.85, depth - .09], [1, .23]].map(([x, z]) => [x * halfWidth, ledgeY + y, zFront + z]);
    if (prev) for (let j = 1; j < row.length; j++) {
      cuts.push(...prev[j - 1], ...prev[j], ...row[j], ...prev[j - 1], ...row[j], ...row[j - 1]);
    }
    prev = row;
  }
  const keystone = new THREE.BufferGeometry();
  keystone.setAttribute('position', new THREE.Float32BufferAttribute(cuts, 3));
  geos.push(keystone);

  // --- D. Exterior Balcony Wet Dark Obsidian-Teal Fluted Columns & Diagonal Gothic Claw Ribs (Shots 2, 3, 5, 7, 9!) ---
  // Tightly frames the narrow 1.10m portal (x in [-0.55, +0.55]) with dense sculpted wet dark obsidian fluted
  // columns (x = -2.55..-0.72 and x = +0.72..+2.55) and dramatic diagonal Gothic claw ribs so 85–90% of the
  // balcony background reads as wet carved obsidian stone catching crisp cool teal vertical specular highlights!
  for (const sgn of [-1, 1]) {
    const extPiers = [
      // [x, zOff, w, d, h, batter]
      [0.74, 0.30, 0.26, 0.46, 6.2, 0.015],  // Inner rounded-arch obsidian jamb flute (strictly outside |x| > 0.55)
      [0.98, 0.42, 0.28, 0.58, 6.5, 0.012],  // Primary vertical fluted pillar behind Gríma / Saruman shoulders
      [1.24, 0.36, 0.32, 0.54, 6.4, 0.022],  // Stepped mid-inner fluted obsidian rib
      [1.54, 0.48, 0.38, 0.64, 6.3, 0.032],  // Deep projecting Gothic buttress pier (catches crisp vertical specular!)
      [1.86, 0.38, 0.42, 0.56, 6.0, 0.044],  // Outer fluted volcanic-obsidian flank column
      [2.18, 0.44, 0.44, 0.60, 5.9, 0.052],  // Swept outer clawed obsidian buttress
      [2.52, 0.30, 0.48, 0.52, 5.6, 0.062],  // Far balcony wing buttress
    ];
    for (let j = 0; j < extPiers.length; j++) {
      const [px, pzOff, pw, pd, ph, batter] = extPiers[j];
      const col = buildFlutedObsidianColumn(pw, pd, ph, 410 + (sgn > 0 ? 30 : 0) + j);
      col.rotateZ(-sgn * batter);
      col.translate(sgn * px, ledgeY, zFront + pzOff);
      geos.push(col);
    }

    // Crisp projecting vertical Gothic spine fins on primary flank columns for sharp vertical teal specular streaks
    for (const [fx, fzOff, fh] of [[0.86, 0.50, 5.4], [1.38, 0.56, 5.8], [1.70, 0.58, 5.6], [2.04, 0.54, 5.2]]) {
      const fin = buildFlutedObsidianColumn(0.11, 0.24, fh, 470 + (sgn > 0 ? 15 : 0) + Math.round(fx * 10));
      fin.translate(sgn * fx, ledgeY, zFront + fzOff);
      geos.push(fin);
    }

    // Follow the same ellipse all the way to its crown on each side.
    for (let i = 0; i < 18; i++) {
      const a = Math.PI * i / 36;
      const b = Math.PI * (i + 1) / 36;
      const x = angle => sgn * (doorHalfW + .125) * Math.cos(angle);
      const y = angle => ledgeY + doorSpringY + (doorApexY - doorSpringY + .125) * Math.sin(angle);
      geos.push(makeRod(x(a), y(a), zFront + .33, x(b), y(b), zFront + .33, .12, .12, 7));
    }

    // Sweeping diagonal wet obsidian Gothic claw ribs across BOTH flanks & above the portal
    // (lower flank ribs visible right at eye/shoulder height in Shots 2, 3, 5, 7, 9; upper ribs framing Shot 3!)
    const clawRibs = [
      // Lower-mid flank diagonal ribs (strictly outside |x| >= 0.72 so narrow 1.10m portal stays 100% open!)
      [sgn * 2.02, 1.38, 0.52, sgn * 0.76, 2.74, 0.44, 0.16, 0.12],
      [sgn * 2.40, 1.72, 0.54, sgn * 0.96, 3.32, 0.48, 0.19, 0.14],
      // Upper sweeping Gothic claw arches soaring above the narrow doorway crown
      [sgn * 1.12, 2.15, 0.46, sgn * 0.12, 3.62, 0.42, 0.18, 0.14],
      [sgn * 1.62, 2.40, 0.50, sgn * 0.30, 4.30, 0.44, 0.22, 0.16],
      [sgn * 2.22, 2.72, 0.46, sgn * 0.62, 4.98, 0.42, 0.25, 0.18],
    ];
    for (let r = 0; r < clawRibs.length; r++) {
      const [x0, y0, z0, x1, y1, z1, r0, r1] = clawRibs[r];
      for (let seg = 0; seg < 4; seg++) {
        const u0 = seg / 4;
        const u1 = (seg + 1) / 4;
        const arc0 = Math.sin(u0 * Math.PI) * 0.18;
        const arc1 = Math.sin(u1 * Math.PI) * 0.18;
        const ax = x0 + (x1 - x0) * u0 + sgn * arc0 * 0.26;
        const ay = ledgeY + y0 + (y1 - y0) * u0 + arc0;
        const az = zFront + z0 + (z1 - z0) * u0 + Math.sin(u0 * Math.PI) * 0.06;
        const bx = x0 + (x1 - x0) * u1 + sgn * arc1 * 0.26;
        const by = ledgeY + y0 + (y1 - y0) * u1 + arc1;
        const bz = zFront + z0 + (z1 - z0) * u1 + Math.sin(u1 * Math.PI) * 0.06;
        const chunk = makeRod(ax, ay, az, bx, by, bz, r0 * (1 - u0 * 0.18), r1 * (1 - u1 * 0.12), 6);
        if (chunk) geos.push(chunk);
      }
    }
  }

  return mergeGeos(geos);
}

// The GLB's opaque filler, square pickets and front crossbar all sit
// between the corner blocks. Keep the plinth, corners and side returns.
export function legacyFrontRailPart(x, y, z) {
  const ax = Math.abs(x);
  const near = (a, b) => Math.abs(a - b) < .001; // Quantized GLB coordinates
  if (near(ax, 2.296) && near(Math.abs(y - 33.54), .30) && near(Math.abs(z - 27.13), .08)) return 'backing';
  if (near(ax, 2.359) && near(Math.abs(y - 33.91), .07) && near(Math.abs(z - 27.13), .17)) return 'coping';
  if (ax < 1.77 && near(Math.abs(y - 33.55), .35) && near(Math.abs(z - 27.13), .13)) return 'picket';
  return null;
}

// Join clockwise sections from left to right. Split normals at the facets so
// each cut reflects a different part of the sky. Cap the two end faces.
function carvedBand(sections) {
  const triangles = [];
  for (let i = 1; i < sections.length; i++) {
    const a = sections[i - 1], b = sections[i];
    for (let k = 0; k < a.length; k++) {
      const next = (k + 1) % a.length;
      triangles.push(...a[k], ...a[next], ...b[k], ...b[k], ...a[next], ...b[next]);
    }
  }
  for (const end of [sections[0].slice().reverse(), sections.at(-1)]) {
    const center = [0, 1, 2].map(k => end.reduce((sum, p) => sum + p[k], 0) / end.length);
    for (let k = 0; k < end.length; k++) {
      triangles.push(...center, ...end[k], ...end[(k + 1) % end.length]);
    }
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(triangles, 3));
  geo.computeVertexNormals();
  return geo;
}

// Keep the palm flat at 34.02 m. Its fingers turn over the 27.24 m lip.
// Undercut the lip and drop the lower course over each spindle capital.
function buildCopingFace(ledgeY, railZ) {
  const sections = [];
  for (let i = -60; i <= 60; i++) {
    const x = i * .035 + (Math.abs(i) === 60 || i % 8 === 0 ? 0 : seededRange(i + 71, -.008, .008));
    const head = Math.pow(Math.abs(Math.cos(x * Math.PI / .28)), 5);
    const notch = seeded(i + 81);
    const depth = .104 + seeded(i + 67) * .015;
    const base = .89 - .034 * head - .009 * notch;
    sections.push([
      [1.020, .110], [1.007, .120], [.992 - notch * .011, depth],
      [.979 - notch * .006, .091], [.955, .088], [.944, depth],
      [.930 - notch * .008, depth], [base + .018, depth - .008],
      [base, .081], [base, -.091], [.921, -.123],
      [.993, -.139], [1.020, -.111],
    ].map(([y,z]) => [x, ledgeY + y, railZ + z]));
  }
  return carvedBand(sections);
}

// A raised outer point and a smaller inward tooth, with the arris
// sweeping down into a pendant on the outside of the post.
function buildRailClaw(x, side, ledgeY, railZ, sweep = 0) {
  const cuts = [
    // Outward offset, lower edge, crest, depth to ridge
    [-.22, .914, .98, .100], [-.165, .914, 1.026, .133],
    [-.132, .903, 1.102, .140], [-.102, .884, 1.078, .155],
    [-.069, .832, 1.069, .174], [-.036, .764, 1.087, .192],
    [.004, .663, 1.132, .218], [.034, .775, 1.204, .196],
    [.054, .854, 1.301, .167], [.066, .944, 1.377, .139],
    [.081, 1.043, 1.260, .112], [.088, 1.086, 1.13, .098],
  ];
  const sections = cuts.map(([s, low, high, ridge]) => {
    const h = high - low;
    const lip = ridge * .45;
    return [
      [high, lip], [high - .09 * h, lip + .026],
      [high - .34 * h, ridge], [low + .13 * h, ridge * .82],
      [low, lip], [low + .28 * h, -.046], [high - .14 * h, -.038],
    ].map(([y,z]) => [x + side * s + sweep * Math.min(1, Math.max(0, (y - .73) / .34)), ledgeY + y, railZ + z]);
  });
  return carvedBand(side === 1 ? sections : sections.reverse());
}

function buildBalconyParapetAndClaws(ledgeY, faceZ) {
  const railZ = faceZ + 4.14;
  const geos = [buildCopingFace(ledgeY, railZ)];
  // Slender octagonal necks leave the openings clear beneath the scallops.
  for (let i = -7; i <= 7; i++) {
    const x = i * .28;
    const pier = i === -3 || i === 4;
    const post = new THREE.LatheGeometry([
      [.076, .233], [.058, .286], [.038, .31], [.045, .333],
      [.029, .375], [.025, .728], [.039, .778], [.03, .804],
      [.037, .838], [.068, .858], [.08, .902],
    ].map(([r,y]) => new THREE.Vector2(r, y)), 8);
    post.rotateY(Math.PI / 8);
    post.scale(pier ? 1.62 : 1, 1, 1.43);
    geos.push(post.translate(x, ledgeY, railZ));
    // These two inner piers frame the central seven bays of the speaking rail.
    // The left crest sweeps in over the rail, keeping its foot on the post.
    if (pier) geos.push(buildRailClaw(x, Math.sign(i), ledgeY, railZ, i < 0 ? .11 : 0));
  }
  for (const side of [-1, 1]) {
    geos.push(buildRailClaw(side * 2.24, side, ledgeY, railZ + .098));
  }
  return mergeGeos(geos);
}

// =====================================================================
// 2B. SARUMAN'S GRAND FLUTED-OBSIDIAN LIBRARY CORRIDOR & STUDY WING
//     (z = faceZ - 12.8 back to faceZ - 21.8, x in [-3.2, +3.2], h = 9.5m)
//     100% strictly inside Orthanc's tower shaft (hypot(x, z - 9.5) <= 9.6m)
// =====================================================================

function buildLibraryCorridorArchitecture(ledgeY, faceZ) {
  const geos = [];
  const zStart = faceZ - 12.80; // 10.19 — meets rear chamber archway cleanly
  const zEnd = faceZ - 21.80;   // 1.19  — deep inside tower core (max r ~ 9.26m << 10.8m!)
  const xHalf = 3.20;
  const corrH = 9.50;
  const corrLen = zStart - zEnd; // 9.00m
  const zMid = (zStart + zEnd) * 0.5;
  const archHalfW = 1.75;
  const archApexY = 5.20;

  // --- A. Opaque Volcanic-Obsidian Enclosure Shell (zero sky/exterior leaks) ---
  // Left & Right corridor backing walls
  geos.push(xform(new THREE.BoxGeometry(0.24, corrH, corrLen + 0.24), -xHalf - 0.12, ledgeY + corrH * 0.5, zMid - 0.04));
  geos.push(xform(new THREE.BoxGeometry(0.24, corrH, corrLen + 0.24), xHalf + 0.12, ledgeY + corrH * 0.5, zMid - 0.04));
  // Far study wing end wall (z = zEnd - 0.12)
  geos.push(xform(new THREE.BoxGeometry(xHalf * 2 + 0.48, corrH, 0.24), 0, ledgeY + corrH * 0.5, zEnd - 0.12));
  // Front corridor step-out return walls (sealing x in [+/-1.75 .. +/-3.20] & above arch apex)
  const retW = xHalf - archHalfW + 0.24;
  const retCx = archHalfW + retW * 0.5 - 0.02;
  geos.push(xform(new THREE.BoxGeometry(retW, corrH, 0.26), -retCx, ledgeY + corrH * 0.5, zStart - 0.14));
  geos.push(xform(new THREE.BoxGeometry(retW, corrH, 0.26), retCx, ledgeY + corrH * 0.5, zStart - 0.14));
  geos.push(
    xform(
      new THREE.BoxGeometry(archHalfW * 2 + 0.24, corrH - archApexY + 0.12, 0.26),
      0,
      ledgeY + archApexY + (corrH - archApexY) * 0.5,
      zStart - 0.14,
    ),
  );
  // Vaulted obsidian roof capstone sealing corridor ceiling tightly
  geos.push(xform(new THREE.BoxGeometry(xHalf * 2 + 0.56, 0.30, corrLen + 0.44), 0, ledgeY + corrH + 0.12, zMid - 0.06));

  // --- B. Dense Vertical Fluted Glossy Black Volcanic-Obsidian Bay Piers & Columns ---
  let colSeed = 601;
  const addCorrCol = (px, pz, rotY, w, d, h = corrH) => {
    const col = buildFlutedObsidianColumn(w, d, h, colSeed++, false);
    col.rotateY(rotY);
    col.translate(px, ledgeY, pz);
    geos.push(col);
  };

  // 4 major Gothic bay piers per side -> creates 3 symmetrical 2.0m-wide library bookcase alcoves per side!
  const bayPierZs = [faceZ - 13.05, faceZ - 15.65, faceZ - 18.25, faceZ - 20.85];
  for (const sgn of [-1, 1]) {
    const rotY = sgn > 0 ? -Math.PI * 0.5 : Math.PI * 0.5;
    for (let b = 0; b < bayPierZs.length; b++) {
      const bz = bayPierZs[b];
      // Bold central fluted volcanic-obsidian pier shaft
      addCorrCol(sgn * (xHalf - 0.18), bz, rotY, 0.36, 0.54, corrH);
      // Twin flanking subordinate fluted Gothic respond shafts framing the bookcase alcove jambs
      addCorrCol(sgn * (xHalf - 0.08), bz - 0.24, rotY, 0.20, 0.36, corrH);
      addCorrCol(sgn * (xHalf - 0.08), bz + 0.24, rotY, 0.20, 0.36, corrH);
      // Sculpted obsidian pier capital corbel supporting vault springing at y = 5.65m
      geos.push(xform(new THREE.BoxGeometry(0.46, 0.26, 0.62), sgn * (xHalf - 0.24), ledgeY + 5.65, bz));
    }
    // Horizontal carved obsidian string-course ledge above the 4.6m bookcases
    geos.push(xform(new THREE.BoxGeometry(0.24, 0.14, corrLen - 0.30), sgn * (xHalf - 0.10), ledgeY + 5.68, zMid));

    // Pointed blind Gothic stone hood arches framing the top of each of the 3 bookcase alcoves
    for (let a = 0; a < 3; a++) {
      const zA = (bayPierZs[a] + bayPierZs[a + 1]) * 0.5;
      const halfSpan = 1.04;
      const springY = 4.64;
      const apexY = 5.56;
      const steps = 6;
      for (let s = 0; s < steps; s++) {
        const y0 = springY + (s / steps) * (apexY - springY);
        const y1 = springY + ((s + 1) / steps) * (apexY - springY);
        const w0 = gothicArchHalfWidth(y0, halfSpan, springY, apexY);
        const w1 = gothicArchHalfWidth(y1, halfSpan, springY, apexY);
        const xRib = sgn * (xHalf - 0.18);
        const rL = makeRod(xRib, ledgeY + y0, zA - w0, xRib, ledgeY + y1, zA - w1, 0.085, 0.075, 5);
        const rR = makeRod(xRib, ledgeY + y0, zA + w0, xRib, ledgeY + y1, zA + w1, 0.085, 0.075, 5);
        if (rL) geos.push(rL);
        if (rR) geos.push(rR);
      }
    }
  }

  // Far study wing end wall: 8 vertical fluted volcanic-obsidian columns + soaring blind pointed Gothic apse niche
  const endColXs = [-2.94, -2.42, -1.90, -1.46, 1.46, 1.90, 2.42, 2.94];
  for (let i = 0; i < endColXs.length; i++) {
    const ex = endColXs[i];
    const isApseJamb = Math.abs(Math.abs(ex) - 1.46) < 0.05;
    addCorrCol(
      ex,
      zEnd + 0.14 + (isApseJamb ? 0.08 : 0.0),
      0,
      isApseJamb ? 0.34 : 0.24,
      isApseJamb ? 0.52 : 0.36,
      corrH,
    );
  }
  // Pointed blind Gothic lancet arch molding framing the rear study apse behind the Wizard Lectern & Astrolabe
  const apseSteps = 10;
  for (let s = 0; s < apseSteps; s++) {
    const y0 = 3.20 + (s / apseSteps) * (7.35 - 3.20);
    const y1 = 3.20 + ((s + 1) / apseSteps) * (7.35 - 3.20);
    const w0 = gothicArchHalfWidth(y0, 1.40, 3.20, 7.35);
    const w1 = gothicArchHalfWidth(y1, 1.40, 3.20, 7.35);
    for (const sgn of [-1, 1]) {
      const rOuter = makeRod(sgn * w0, ledgeY + y0, zEnd + 0.20, sgn * w1, ledgeY + y1, zEnd + 0.20, 0.13, 0.12, 6);
      const rInner = makeRod(sgn * w0 * 0.78, ledgeY + y0 - 0.12, zEnd + 0.14, sgn * w1 * 0.78, ledgeY + y1 - 0.12, zEnd + 0.14, 0.075, 0.07, 5);
      if (rOuter) geos.push(rOuter);
      if (rInner) geos.push(rInner);
    }
  }
  // Slender fluted obsidian pilasters inside the blind apse niche for crisp vertical reflections
  for (const ax of [-0.88, 0.0, 0.88]) {
    addCorrCol(ax, zEnd + 0.06, 0, 0.16, 0.22, 6.2);
  }

  // --- C. Soaring Pointed Gothic Ceiling Transverse Vault Ribs, Diagonal Groins & Ridge Spine ---
  const springY = 5.70;
  const crownY = 9.22;
  const ribSegs = 6;
  const archX = (u) => (xHalf - 0.16) * (1.0 - u);
  const archY = (u) => springY + Math.pow(Math.sin(u * Math.PI * 0.5), 0.76) * (crownY - springY);

  // 4 Transverse pointed Gothic ceiling vault arches across X
  for (let b = 0; b < bayPierZs.length; b++) {
    const bz = bayPierZs[b];
    for (const sgn of [-1, 1]) {
      for (let s = 0; s < ribSegs; s++) {
        const u0 = s / ribSegs;
        const u1 = (s + 1) / ribSegs;
        const rib = makeRod(
          sgn * archX(u0), ledgeY + archY(u0), bz,
          sgn * archX(u1), ledgeY + archY(u1), bz,
          0.16, 0.14, 6,
        );
        if (rib) geos.push(rib);
      }
    }
    // Carved volcanic-obsidian keystone boss at every transverse arch crown
    geos.push(xform(new THREE.OctahedronGeometry(0.22, 0), 0, ledgeY + crownY - 0.04, bz));
  }

  // Continuous longitudinal Gothic ceiling crown ridge spine rib
  const ridgeRib = makeRod(0, ledgeY + crownY, zStart - 0.10, 0, ledgeY + crownY, zEnd + 0.10, 0.13, 0.13, 6);
  if (ridgeRib) geos.push(ridgeRib);

  // Quadripartite diagonal Gothic groin ribs criss-crossing each of the 3 vaulted ceiling bays
  for (let b = 0; b < bayPierZs.length - 1; b++) {
    const z0 = bayPierZs[b];
    const z1 = bayPierZs[b + 1];
    const zCenter = (z0 + z1) * 0.5;
    for (const zCorner of [z0, z1]) {
      for (const sgn of [-1, 1]) {
        for (let s = 0; s < 4; s++) {
          const u0 = s / 4;
          const u1 = (s + 1) / 4;
          const groin = makeRod(
            sgn * archX(u0), ledgeY + archY(u0), zCorner + (zCenter - zCorner) * u0,
            sgn * archX(u1), ledgeY + archY(u1), zCorner + (zCenter - zCorner) * u1,
            0.105, 0.095, 5,
          );
          if (groin) geos.push(groin);
        }
      }
    }
    // Central bay vault boss where the 4 diagonal groin ribs meet
    geos.push(xform(new THREE.OctahedronGeometry(0.18, 0), 0, ledgeY + crownY - 0.05, zCenter));
  }

  return mergeGeos(geos);
}

// =====================================================================
// 3. POLISHED BLACK OBSIDIAN CHAMBER FLOOR WITH CARVED STAR INLAY
// =====================================================================

function buildObsidianChamberFloor(ledgeY, faceZ) {
  // Fitted cleanly inside main chamber walls (x in [-4.32, +4.32], z in [faceZ - 12.96, faceZ + 0.14])
  // PLUS Saruman's Grand Library Corridor floor (x in [-3.24, +3.24], z in [faceZ - 21.84, faceZ - 12.88])
  // Both sit at y = ledgeY + 0.012 (1.2cm above GLB base floor, zero z-fighting, 0 extra draw calls!)
  const mainW = 8.64;
  const mainD = 13.10;
  const mainZMid = faceZ - 12.96 + mainD * 0.5;
  const mainFloor = new THREE.PlaneGeometry(mainW, mainD, 1, 1);
  mainFloor.rotateX(-Math.PI * 0.5);
  mainFloor.translate(0, ledgeY + 0.012, mainZMid);

  const corrW = 6.48;
  const corrD = 8.96;
  const corrZMid = faceZ - 21.84 + corrD * 0.5;
  const corrFloor = new THREE.PlaneGeometry(corrW, corrD, 1, 1);
  corrFloor.rotateX(-Math.PI * 0.5);
  corrFloor.translate(0, ledgeY + 0.012, corrZMid);

  // Continue just above the model's balcony slab up to the railing. The
  // interior batch disappears as the dolly clears the threshold.
  const landing = new THREE.PlaneGeometry(4.50, 3.85);
  landing.rotateX(-Math.PI * .5);
  landing.translate(0, ledgeY + .012, faceZ + .14 + 3.85 * .5);
  return mergeGeos([mainFloor, corrFloor, landing]);
}

// =====================================================================
// 4. GOTHIC DIAMOND-LATTICE WINDOWS, 5-ARM CANDELABRAS, ARMILLARY
//    CHANDELIERS & OPEN CARVED GOTHIC BALCONY DOORS
// =====================================================================

/**
 * Tall Arched Gothic Window with crisp geometric interlocking diamond & circle wrought-iron
 * tracery (f_13.jpg upper-right!) and frosted overcast daylight glass pane behind it.
 */
function addGothicLatticeWindow(cx, baseY, cz, rotY, ironGeos, glassGeos, winW = 1.44) {
  const halfW = winW * 0.5;
  const sillY = 1.16;
  const springY = 4.65;
  const apexY = 6.02;

  const localIron = [];

  // Outer frame sides + sill + pointed arch frame
  localIron.push(makeRod(-halfW, sillY, 0, -halfW, springY, 0, 0.036, 0.036, 6));
  localIron.push(makeRod(halfW, sillY, 0, halfW, springY, 0, 0.036, 0.036, 6));
  localIron.push(makeRod(-halfW - 0.04, sillY, 0, halfW + 0.04, sillY, 0, 0.042, 0.042, 6));
  const archN = 10;
  for (let i = 0; i < archN; i++) {
    const y0 = springY + (i / archN) * (apexY - springY);
    const y1 = springY + ((i + 1) / archN) * (apexY - springY);
    const x0 = gothicArchHalfWidth(y0, halfW, springY, apexY);
    const x1 = gothicArchHalfWidth(y1, halfW, springY, apexY);
    localIron.push(makeRod(-x0, y0, 0, -x1, y1, 0, 0.036, 0.036, 6));
    localIron.push(makeRod(x0, y0, 0, x1, y1, 0, 0.036, 0.036, 6));
  }

  // Central & flanking vertical Gothic mullions
  localIron.push(makeRod(0, sillY, 0, 0, apexY - 0.04, 0, 0.022, 0.022, 6));
  for (const mx of [-halfW * 0.5, halfW * 0.5]) {
    const topY = springY + (apexY - springY) * 0.72;
    localIron.push(makeRod(mx, sillY, 0, mx, topY, 0, 0.016, 0.016, 5));
  }

  // The major mullions stand proud of the pane. Fine leading lives in the
  // glass shader to keep its spacing without tessellating hundreds of rings.

  // Transform & push iron tracery
  for (let i = 0; i < localIron.length; i++) {
    const g = localIron[i];
    if (!g) continue;
    g.rotateY(rotY);
    g.translate(cx, baseY, cz);
    ironGeos.push(g);
  }

  // Frosted pointed-arch glass pane 4.5cm behind the iron tracery
  const shape = new THREE.Shape();
  shape.moveTo(-halfW, sillY);
  shape.lineTo(halfW, sillY);
  shape.lineTo(halfW, springY);
  for (let i = 1; i <= archN; i++) {
    const y = springY + (i / archN) * (apexY - springY);
    shape.lineTo(gothicArchHalfWidth(y, halfW, springY, apexY), y);
  }
  for (let i = archN - 1; i >= 0; i--) {
    const y = springY + (i / archN) * (apexY - springY);
    shape.lineTo(-gothicArchHalfWidth(y, halfW, springY, apexY), y);
  }
  shape.closePath();
  const pane = new THREE.ShapeGeometry(shape, 1);
  // Use local metres so all six windows keep the same size of tracery.
  const gp = pane.attributes.position;
  const gu = pane.attributes.uv;
  for (let i = 0; i < gp.count; i++) {
    gu.setXY(i, gp.getX(i), gp.getY(i) - sillY);
  }
  pane.translate(0, 0, -0.045);
  pane.rotateY(rotY);
  pane.translate(cx, baseY, cz);
  glassGeos.push(pane);
}

/** Build a sculpted melted beeswax pillar candle + animated teardrop flame with unique UV phase. */
function addCandleAndFlame(wx, wy, wz, radius, height, phase, waxGeos, flameGeos) {
  // Organic wax pillar with slight melted-top taper
  const wax = new THREE.CylinderGeometry(radius * 0.90, radius * 1.04, height, 8, 2);
  // Subtle organic drip contour near top rim
  const wp = wax.attributes.position;
  for (let i = 0; i < wp.count; i++) {
    const py = wp.getY(i);
    if (py > height * 0.15) {
      const ang = Math.atan2(wp.getZ(i), wp.getX(i));
      const drip = 1.0 + 0.08 * Math.sin(ang * 3.0 + phase * 19.0);
      wp.setX(i, wp.getX(i) * drip);
      wp.setZ(i, wp.getZ(i) * drip);
    }
  }
  wax.computeVertexNormals();
  // Encode vertical normalized height (0=base, 1=wick top) in UV.y for warm subsurface top-glow!
  const wu = wax.attributes.uv;
  for (let i = 0; i < wp.count; i++) {
    wu.setXY(i, phase, clampNum((wp.getY(i) + height * 0.5) / height, 0, 1));
  }
  wax.translate(wx, wy + height * 0.5, wz);
  waxGeos.push(wax);

  // Teardrop flame mesh: UV.x = per-flame phase (0..1), UV.y = vertical height (0=base, 1=tip)
  const flameH = .049 + radius * .42;
  const flameR = .014 + radius * .24;
  const fl = new THREE.SphereGeometry(1.0, 7, 6);
  const fp = fl.attributes.position;
  const fu = fl.attributes.uv;
  for (let i = 0; i < fp.count; i++) {
    const y01 = fp.getY(i) * 0.5 + 0.5; // 0..1
    const pinch = Math.pow(Math.max(0.02, 1.0 - y01), 0.58) * Math.sin(Math.min(1, y01 * 1.12) * Math.PI);
    fp.setXYZ(i, fp.getX(i) * flameR * (0.45 + pinch * 0.85), y01 * flameH, fp.getZ(i) * flameR * (0.45 + pinch * 0.85));
    fu.setXY(i, phase, y01);
  }
  fl.computeVertexNormals();
  fl.translate(wx, wy + height + 0.008, wz);
  flameGeos.push(fl);
}

function clampNum(v, lo, hi) {
  return v < lo ? lo : v > hi ? hi : v;
}

/**
 * Tall Wrought-Iron 5-Arm Curved Gothic Floor Candelabra (exact match to f_13.jpg!).
 * Sits ~2.35m tall with sweeping curved iron arms, drip-pan bobèches, and 5 warm glowing pillar candles.
 */
function addGothicCandelabra5Arm(cx, baseY, cz, rotY, ironGeos, waxGeos, flameGeos, seedIdx) {
  const localIron = [];
  const stemH = 1.96;

  // Tripod splayed Gothic claw-foot base
  for (let i = 0; i < 3; i++) {
    const a = (i / 3) * Math.PI * 2 + 0.3;
    const fx = Math.cos(a) * 0.36;
    const fz = Math.sin(a) * 0.36;
    localIron.push(makeRod(fx, 0.02, fz, Math.cos(a) * 0.14, 0.24, Math.sin(a) * 0.14, 0.022, 0.020, 6));
    localIron.push(makeRod(Math.cos(a) * 0.14, 0.24, Math.sin(a) * 0.14, 0, 0.42, 0, 0.020, 0.024, 6));
    localIron.push(xform(new THREE.SphereGeometry(0.032, 6, 5), fx, 0.03, fz));
  }

  // Slender forged-iron shaft with decorative Gothic knops / collar rings
  localIron.push(xform(new THREE.CylinderGeometry(0.020, 0.028, stemH, 8), 0, stemH * 0.5 + 0.08, 0));
  for (const ky of [0.42, 1.05, 1.62, 1.98]) {
    localIron.push(xform(new THREE.TorusGeometry(0.040, 0.015, 5, 10), 0, ky, 0, Math.PI * 0.5));
  }

  // 5 Sweeping S-Curved Gothic Arms (matches the iconic curved silhouette in f_13.jpg!)
  const arms = [
    { dx: 0.0, yCup: 2.28, hCandle: 0.24 },
    { dx: -0.22, yCup: 2.16, hCandle: 0.20 },
    { dx: 0.22, yCup: 2.16, hCandle: 0.21 },
    { dx: -0.44, yCup: 2.09, hCandle: 0.19 },
    { dx: 0.44, yCup: 2.09, hCandle: 0.18 },
  ];

  const cosR = Math.cos(rotY);
  const sinR = Math.sin(rotY);

  for (let i = 0; i < arms.length; i++) {
    const dx = arms[i].dx * .70;
    const yCup = arms[i].yCup - .09;
    const hCandle = arms[i].hCandle * .58;
    if (Math.abs(dx) < 0.01) {
      localIron.push(makeRod(0, stemH, 0, 0, yCup, 0, 0.018, 0.016, 6));
    } else {
      const sgn = dx > 0 ? 1 : -1;
      const startY = Math.abs(dx) > 0.30 ? 1.68 : 1.82;
      const midX = dx * 0.62;
      const midY = startY + (yCup - startY) * 0.26;
      const outX = dx * 1.04;
      const outY = yCup - 0.14;
      localIron.push(makeRod(0, startY, 0, midX, midY, 0, 0.016, 0.014, 6));
      localIron.push(makeRod(midX, midY, 0, outX, outY, 0, 0.014, 0.012, 6));
      localIron.push(makeRod(outX, outY, 0, dx, yCup, 0, 0.012, 0.012, 6));
      // Decorative forged scroll brace under outer arms
      localIron.push(makeRod(sgn * 0.04, startY - 0.12, 0, midX * 0.78, midY + 0.02, 0, 0.009, 0.009, 5));
    }

    // Dished wrought-iron bobèche drip pan
    localIron.push(xform(new THREE.CylinderGeometry(0.058, 0.024, 0.028, 8), dx, yCup - 0.006, 0));

    // Transform candle position into world space
    const wx = cx + dx * cosR;
    const wz = cz - dx * sinR;
    const wy = baseY + yCup + 0.008;
    const phase = seeded(seedIdx * 37 + i * 11);
    addCandleAndFlame(wx, wy, wz, .017, hCandle, phase, waxGeos, flameGeos);
  }

  for (let i = 0; i < localIron.length; i++) {
    const g = localIron[i];
    if (!g) continue;
    g.rotateY(rotY);
    g.translate(cx, baseY, cz);
    ironGeos.push(g);
  }
}

/**
 * Hanging Openwork Forged-Iron Armillary Sphere Chandelier (exact match to f_15.jpg top!).
 * Spherical iron cage of meridian & equatorial armillary bands suspending a glowing candle bowl.
 */
function addArmillaryChandelier(cx, centerY, cz, ceilY, ironGeos, waxGeos, flameGeos, seedIdx) {
  const R = 0.49;
  const localIron = [];

  // Heavy ceiling suspension chain / rod from vault down to crown finial
  const rodLen = Math.max(0.4, ceilY - (centerY + R + 0.18));
  localIron.push(xform(new THREE.CylinderGeometry(0.016, 0.018, rodLen, 6), 0, R + 0.18 + rodLen * 0.5, 0));
  // Chain link rings along the suspension shaft
  const links = Math.min(10, Math.floor(rodLen / 0.32));
  for (let k = 0; k < links; k++) {
    const ly = R + 0.30 + k * 0.32;
    localIron.push(xform(new THREE.TorusGeometry(0.032, 0.009, 5, 8), 0, ly, 0, 0, (k % 2) * Math.PI * 0.5));
  }

  // Crown finial & bottom Gothic pendant drop spike
  localIron.push(xform(new THREE.ConeGeometry(0.075, 0.22, 6), 0, R + 0.10, 0));
  localIron.push(xform(new THREE.ConeGeometry(0.068, 0.28, 6), 0, -R - 0.14, 0, Math.PI));

  // Openwork spherical armillary iron bands (equatorial, 4 meridians, 2 tilted ecliptic hoops)
  localIron.push(xform(new THREE.TorusGeometry(R, 0.022, 6, 22), 0, 0, 0, Math.PI * 0.5));
  localIron.push(xform(new THREE.TorusGeometry(R * 0.84, 0.016, 5, 18), 0, -R * 0.48, 0, Math.PI * 0.5));
  localIron.push(xform(new THREE.TorusGeometry(R * 0.84, 0.016, 5, 18), 0, R * 0.48, 0, Math.PI * 0.5));
  for (let m = 0; m < 4; m++) {
    localIron.push(xform(new THREE.TorusGeometry(R, 0.018, 6, 20), 0, 0, 0, 0, (m / 4) * Math.PI));
  }
  localIron.push(xform(new THREE.TorusGeometry(R * 0.96, 0.020, 5, 20), 0, 0, 0, 0.62, 0.35));
  localIron.push(xform(new THREE.TorusGeometry(R * 0.96, 0.020, 5, 20), 0, 0, 0, -0.62, -0.35));

  // Interior forged-iron dished candle brazier bowl & radial support spokes
  const bowlY = -0.18;
  localIron.push(xform(new THREE.CylinderGeometry(0.24, 0.14, 0.08, 10), 0, bowlY, 0));
  for (let s = 0; s < 4; s++) {
    const a = (s / 4) * Math.PI * 2;
    localIron.push(makeRod(Math.cos(a) * 0.20, bowlY, Math.sin(a) * 0.20, Math.cos(a) * R, 0, Math.sin(a) * R, 0.012, 0.012, 5));
  }

  for (let i = 0; i < localIron.length; i++) {
    const g = localIron[i];
    if (!g) continue;
    g.translate(cx, centerY, cz);
    ironGeos.push(g);
  }

  // 5 warm glowing pillar candles nestled inside the openwork iron globe (matching f_15.jpg warm core!)
  const bowlTopY = centerY + bowlY + 0.04;
  addCandleAndFlame(cx, bowlTopY, cz, 0.036, 0.24, seeded(seedIdx * 53 + 1), waxGeos, flameGeos);
  for (let k = 0; k < 4; k++) {
    const a = (k / 4) * Math.PI * 2 + 0.45;
    const rx = Math.cos(a) * 0.135;
    const rz = Math.sin(a) * 0.135;
    addCandleAndFlame(cx + rx, bowlTopY, cz + rz, 0.028, 0.16 + (k % 2) * 0.04, seeded(seedIdx * 53 + 2 + k), waxGeos, flameGeos);
  }
}

// The open leaves sit in the recess between the jamb and outer buttress.
function addOpenGothicBalconyDoors(ledgeY, faceZ, doorGeos) {
  const doorW = 0.52;
  const doorH = 2.60;
  const springY = 2.02;
  const thick = 0.055;

  for (const sgn of [-1, 1]) {
    const local = [];

    // Rounded-top double-door leaf matching the narrow 1.10m rounded balcony portal
    const dir = -sgn;
    const shape = new THREE.Shape();
    shape.moveTo(0, 0);
    shape.lineTo(dir * doorW, 0);
    shape.lineTo(dir * doorW, doorH);
    const steps = 10;
    for (let i = 1; i <= steps; i++) {
      const u = i / steps;
      const y = doorH - u * (doorH - springY);
      const xEdge = dir * (doorW - Math.sqrt(Math.max(0, 1 - (1 - u) * (1 - u))) * doorW);
      shape.lineTo(xEdge, y);
    }
    shape.lineTo(0, 0);
    shape.closePath();

    const leaf = new THREE.ExtrudeGeometry(shape, {
      depth: thick,
      bevelEnabled: true,
      bevelThickness: 0.008,
      bevelSize: 0.008,
      bevelSegments: 2,
    });
    leaf.translate(0, 0, -thick * 0.5);
    local.push(leaf);

    // Raised, interlocking lozenges on each side of the swung leaves.
    // The oblique view through the last metre of the arch sees the inner face.
    for (const face of [-1, 1]) {
      const z = face * (thick * .5 + .014);
      for (const x of [.04, .48]) {
        local.push(xform(new THREE.BoxGeometry(.031, 2, .036), dir * x, 1.02, z));
      }
      for (let i = 0; i < 5; i++) {
        const y = .06 + i * .40;
        for (const side of [-1, 1]) {
          const mid = dir * .26, end = mid + side * .183;
          local.push(makeRod(mid, y, z, end, y + .20, z, .022, .035, 5));
          local.push(makeRod(end, y + .20, z, mid, y + .40, z, .035, .022, 5));
        }
      }
    }

    const swingAngle = sgn * 2.14;
    const hingeX = sgn * .67;
    const hingeZ = faceZ + .53;
    for (let i = 0; i < local.length; i++) {
      const g = local[i];
      g.rotateY(swingAngle);
      g.translate(hingeX, ledgeY, hingeZ);
      doorGeos.push(g);
    }
  }
}

// =====================================================================
// 5. REAR ALCHEMY TABLE & GRAND LIBRARY CORRIDOR FURNISHINGS
//    (6 Tall Wizard Bookcases + Grimoires/Scrolls, Central Reading Lectern,
//     Brass Astrolabe Orrery & 2 Wrought-Iron Wall-Sconce Candelabras)
// =====================================================================

function addRearAlchemyTable(cx, baseY, cz, stoneWoodGeos, glassGeos, ironGeos, waxGeos, flameGeos) {
  const topY = baseY + 0.90;
  const sx = 0.68; // Compact 1.26m width tucked cleanly under the right rear Gothic window (leaves central archway 100% open!)
  const addSW = (geo, hex, px, py, pz, rx = 0, ry = 0, rz = 0) => {
    paintVertexColor(geo, hex);
    xform(geo, cx + px * sx, baseY + py, cz + pz, rx, ry, rz);
    stoneWoodGeos.push(geo);
  };

  // Heavy dark obsidian/basalt stone tabletop slab + carved Gothic trestle base
  addSW(new THREE.BoxGeometry(1.86 * sx, 0.09, 0.78), 0x161c22, 0, 0.855, 0);
  addSW(new THREE.BoxGeometry(1.72 * sx, 0.06, 0.66), 0x11151a, 0, 0.79, 0);
  for (const lx of [-0.74, 0.74]) {
    for (const lz of [-0.28, 0.28]) {
      addSW(new THREE.BoxGeometry(0.10, 0.78, 0.10), 0x181412, lx, 0.39, lz);
    }
    addSW(new THREE.BoxGeometry(0.11, 0.10, 0.68), 0x151210, lx, 0.12, 0);
  }
  // Lower stretcher shelf
  addSW(new THREE.BoxGeometry(1.48 * sx, 0.05, 0.42), 0x1b1612, 0, 0.24, 0);

  // Carved stone mortar bowl & angled grinding pestle
  addSW(new THREE.CylinderGeometry(0.13, 0.09, 0.15, 12), 0x262d34, -0.34, 0.975, 0.06);
  addSW(new THREE.CylinderGeometry(0.10, 0.075, 0.03, 10), 0x0b0d10, -0.34, 1.045, 0.06); // dark powder bed
  addSW(new THREE.CylinderGeometry(0.020, 0.030, 0.26, 8), 0x454a50, -0.28, 1.09, 0.08, 0.18, 0.25, -0.42);

  // Black-powder squat stoneware jar with iron collar & cork stopper
  addSW(new THREE.SphereGeometry(0.12, 12, 10), 0x1d1b18, 0.06, 1.00, -0.06);
  addSW(new THREE.CylinderGeometry(0.064, 0.078, 0.09, 10), 0x1d1b18, 0.06, 1.12, -0.06);
  addSW(new THREE.CylinderGeometry(0.048, 0.054, 0.05, 8), 0x5c4732, 0.06, 1.18, -0.06);
  ironGeos.push(xform(new THREE.TorusGeometry(0.070, 0.013, 5, 10), cx + 0.06 * sx, baseY + 1.11, cz - 0.06, Math.PI * 0.5));

  // Rolled parchment scrolls + open alchemy folio
  addSW(new THREE.CylinderGeometry(0.024, 0.024, 0.30, 8), 0x9b8967, 0.54, 0.926, 0.14, 0, 0.28, Math.PI * 0.5);
  addSW(new THREE.CylinderGeometry(0.020, 0.020, 0.26, 8), 0x8e7c5a, 0.48, 0.922, 0.21, 0, 0.48, Math.PI * 0.5);
  addSW(new THREE.BoxGeometry(0.28, 0.024, 0.22), 0x8a7959, 0.50, 0.912, -0.10, 0, -0.18, 0);

  // Small tabletop darkened antique-bronze astrolabe ring stand (muted so it never glares orange in Shot 1a!)
  addSW(new THREE.CylinderGeometry(0.038, 0.068, 0.08, 8), 0x262018, -0.68, 0.94, -0.14);
  addSW(new THREE.TorusGeometry(0.10, 0.011, 5, 14), 0x342c20, -0.68, 1.08, -0.14, 0, 0.42);
  addSW(new THREE.TorusGeometry(0.086, 0.009, 5, 14), 0x2c251b, -0.68, 1.08, -0.14, 0.65, -0.35);

  // Hand-blown glass alembics, retort & vials (separate translucent glass bucket)
  glassGeos.push(xform(new THREE.SphereGeometry(0.082, 12, 10), cx - 0.08 * sx, topY + 0.085, cz + 0.15));
  glassGeos.push(xform(new THREE.CylinderGeometry(0.024, 0.034, 0.17, 10), cx - 0.08 * sx, topY + 0.22, cz + 0.15));
  glassGeos.push(xform(new THREE.CylinderGeometry(0.013, 0.020, 0.20, 8), cx + 0.03 * sx, topY + 0.26, cz + 0.15, 0, 0, -1.08));
  glassGeos.push(xform(new THREE.CylinderGeometry(0.032, 0.042, 0.18, 10), cx - 0.52 * sx, topY + 0.09, cz + 0.14));
  glassGeos.push(xform(new THREE.SphereGeometry(0.052, 10, 8), cx - 0.44 * sx, topY + 0.052, cz - 0.15));
  glassGeos.push(xform(new THREE.CylinderGeometry(0.016, 0.022, 0.10, 8), cx - 0.44 * sx, topY + 0.125, cz - 0.15));

  // 3 small clustered tabletop candles on iron saucers
  const tableCandles = [
    [0.24 * sx, 0.06, 0.19, 0.025],
    [0.34 * sx, 0.02, 0.15, 0.021],
    [0.29 * sx, -0.05, 0.23, 0.024],
  ];
  for (let i = 0; i < tableCandles.length; i++) {
    const [dx, dz, h, r] = tableCandles[i];
    ironGeos.push(xform(new THREE.CylinderGeometry(0.042, 0.030, 0.018, 8), cx + dx, topY + 0.009, cz + dz));
    addCandleAndFlame(cx + dx, topY + 0.018, cz + dz, r, h, seeded(901 + i * 17), waxGeos, flameGeos);
  }
}

/**
 * 6 Tall Carved Obsidian & Dark-Oak Wizard Bookcases (x = ±2.85, height 4.60m) lining both
 * sides of Saruman's Grand Library Corridor, packed with rows of weathered leather-bound
 * grimoires, gilded-ochre spine tomes, stacked folios & rolled parchment scrolls.
 * Merged cleanly into stoneWoodGeos + ironGeos (ZERO extra draw calls!).
 */
function addCorridorLibraryBookcases(ledgeY, faceZ, stoneWoodGeos, ironGeos) {
  const alcoveZs = [faceZ - 14.35, faceZ - 16.95, faceZ - 19.55];
  const shelfYs = [0.28, 0.88, 1.48, 2.08, 2.68, 3.28, 3.88];
  const caseH = 4.60;
  const caseW = 1.94; // Span along Z inside each 2.0m fluted-obsidian alcove
  const caseD = 0.54; // Depth along X (outer back at +/-3.12, front face at +/-2.58)

  // Rich muted wizard-library book-binding vertex-color palette (deep oxblood, umber, charcoal, slate, olive, gilded ochre)
  const bookPalette = [
    0x3e1718, // aged oxblood burgundy leather
    0x2c1f16, // weathered dark umber hide
    0x1d1f23, // blackened charcoal vellum
    0x4c1f1d, // deep crimson grimoire
    0x38281b, // chestnut antique leather
    0x1c2930, // dark slate-teal lore codex
    0x262b21, // muted antique moss-olive
    0x231914, // smoked walnut calfskin
    0x5a4626, // weathered dark bronze-ochre
    0x321c22, // dark plum vellum
  ];
  const giltCols = [0x9a7b3b, 0xb08e46, 0x846730];
  const scrollCols = [0x948260, 0x847353, 0x776649];

  let rng = 2100;
  const addPart = (geo, hex, px, py, pz, rx = 0, ry = 0, rz = 0) => {
    paintVertexColor(geo, hex);
    xform(geo, px, py, pz, rx, ry, rz);
    stoneWoodGeos.push(geo);
  };

  for (const sgn of [-1, 1]) {
    const cx = sgn * 2.85;
    const inward = -sgn; // points from bookcase wall toward corridor centerline x = 0

    for (let a = 0; a < alcoveZs.length; a++) {
      const cz = alcoveZs[a];

      // 1. Carved Obsidian Plinth Base + Stepped Dark-Oak & Obsidian Gothic Cornice Crown
      addPart(new THREE.BoxGeometry(caseD + 0.08, 0.24, caseW + 0.06), 0x10151a, cx + inward * 0.03, ledgeY + 0.12, cz);
      addPart(new THREE.BoxGeometry(caseD + 0.12, 0.14, caseW + 0.10), 0x12181e, cx + inward * 0.05, ledgeY + caseH - 0.07, cz);
      addPart(new THREE.BoxGeometry(caseD + 0.04, 0.10, caseW + 0.02), 0x1d1611, cx + inward * 0.01, ledgeY + caseH - 0.18, cz);

      // 2. Dark Smoked-Oak Back Panel, Side Stiles & Central Vertical Mullion Divider
      addPart(new THREE.BoxGeometry(0.05, caseH - 0.34, caseW - 0.04), 0x120e0b, cx - inward * (caseD * 0.5 - 0.03), ledgeY + caseH * 0.5, cz);
      for (const sz of [-caseW * 0.5 + 0.05, 0.0, caseW * 0.5 - 0.05]) {
        const isCenter = Math.abs(sz) < 0.01;
        addPart(
          new THREE.BoxGeometry(caseD, caseH - 0.34, isCenter ? 0.075 : 0.10),
          isCenter ? 0x1b140f : 0x15110e,
          cx,
          ledgeY + caseH * 0.5,
          cz + sz,
        );
      }

      // Decorative carved Gothic finial cresting spikes along the top cornice
      for (const fz of [-0.76, -0.38, 0.0, 0.38, 0.76]) {
        addPart(
          new THREE.ConeGeometry(0.042, 0.16, 4),
          0x141a20,
          cx + inward * (caseD * 0.5 + 0.02),
          ledgeY + caseH + 0.08,
          cz + fz,
          0,
          Math.PI * 0.25,
        );
      }

      // Forged-iron Gothic corner reinforcement straps on cornice & base (merged into ironGeos!)
      for (const sz of [-caseW * 0.5 + 0.06, caseW * 0.5 - 0.06]) {
        ironGeos.push(xform(new THREE.BoxGeometry(0.03, 0.24, 0.11), cx + inward * (caseD * 0.5 + 0.02), ledgeY + 0.38, cz + sz));
        ironGeos.push(xform(new THREE.BoxGeometry(0.03, 0.24, 0.11), cx + inward * (caseD * 0.5 + 0.02), ledgeY + caseH - 0.34, cz + sz));
      }

      // 3. 7 Horizontal Dark-Oak Shelves packed with Weathered Grimoires, Scrolls & Gilded Tomes
      for (let s = 0; s < shelfYs.length; s++) {
        const sy = ledgeY + shelfYs[s];
        addPart(new THREE.BoxGeometry(caseD - 0.03, 0.045, caseW - 0.08), 0x201711, cx + inward * 0.01, sy, cz);

        // Two shelf bays per tier (left & right of the central mullion divider)
        for (const bayIdx of [-1, 1]) {
          const bayMinZ = cz + (bayIdx < 0 ? -caseW * 0.5 + 0.11 : 0.045);
          const bayMaxZ = cz + (bayIdx < 0 ? -0.045 : caseW * 0.5 - 0.11);
          const styleRoll = seeded(rng++);

          // Occasional scroll cubby (~16% of upper/mid bays): neat stacked clusters of rolled parchment scrolls!
          if (styleRoll < 0.16 && s >= 1 && s <= 5) {
            const zMidBay = (bayMinZ + bayMaxZ) * 0.5;
            for (let sc = 0; sc < 5; sc++) {
              const row = sc < 3 ? 0 : 1;
              const col = sc < 3 ? sc - 1 : sc - 3.5;
              const scR = seededRange(rng++, 0.028, 0.036);
              const scLen = seededRange(rng++, 0.32, 0.42);
              const scHex = scrollCols[Math.floor(seeded(rng++) * scrollCols.length)];
              addPart(
                new THREE.CylinderGeometry(scR, scR, scLen, 7),
                scHex,
                cx + inward * 0.04,
                sy + 0.024 + scR + row * (scR * 1.85),
                zMidBay + col * 0.16,
                0,
                seededRange(rng++, -0.10, 0.10),
                Math.PI * 0.5,
              );
            }
            continue;
          }

          // Standard wizard library row: standing weathered leather-bound grimoires + gilded spine accents + leaning end-tome
          let zCur = bayMinZ + seededRange(rng++, 0.01, 0.04);
          let bookIdx = 0;
          while (zCur < bayMaxZ - 0.09) {
            // Small natural gap or horizontal stacked folio pile near bay end
            if (bookIdx > 4 && bayMaxZ - zCur < 0.25 && seeded(rng++) < 0.42) {
              const stackZ = (zCur + bayMaxZ) * 0.5;
              const stackCount = 3;
              let stackY = sy + 0.023;
              for (let k = 0; k < stackCount; k++) {
                const bh = seededRange(rng++, 0.048, 0.068);
                const bw = seededRange(rng++, 0.17, 0.22);
                const bd = seededRange(rng++, 0.24, 0.30);
                const bHex = bookPalette[Math.floor(seeded(rng++) * bookPalette.length)];
                addPart(
                  new THREE.BoxGeometry(bd, bh, bw),
                  bHex,
                  cx + inward * (0.04 + seededRange(rng++, -0.02, 0.03)),
                  stackY + bh * 0.5,
                  stackZ,
                  0,
                  seededRange(rng++, -0.14, 0.14),
                  0,
                );
                stackY += bh + 0.002;
              }
              break;
            }

            const thick = seededRange(rng++, 0.055, 0.105);
            if (zCur + thick > bayMaxZ) break;
            const bh = seededRange(rng++, 0.27, 0.46);
            const bd = seededRange(rng++, 0.24, 0.34);
            const bHex = bookPalette[Math.floor(seeded(rng++) * bookPalette.length)];
            const spineX = cx + inward * (0.06 + seededRange(rng++, -0.03, 0.04));
            const isLast = zCur + thick + 0.10 > bayMaxZ;
            const leanX = isLast && seeded(rng++) < 0.45 ? seededRange(rng++, -0.16, -0.07) : 0;

            addPart(
              new THREE.BoxGeometry(bd, bh, thick - 0.006),
              bHex,
              spineX,
              sy + 0.024 + bh * 0.5,
              zCur + thick * 0.5,
              leanX,
              0,
              0,
            );

            // ~34% of grimoires carry raised gilded-ochre spine title bands catching corridor candlelight!
            if (seeded(rng++) < 0.34 && Math.abs(leanX) < 0.01) {
              const giltHex = giltCols[Math.floor(seeded(rng++) * giltCols.length)];
              const bandY = sy + 0.024 + bh * seededRange(rng++, 0.62, 0.78);
              addPart(
                new THREE.BoxGeometry(0.014, 0.034, thick * 0.78),
                giltHex,
                spineX + inward * (bd * 0.5 + 0.004),
                bandY,
                zCur + thick * 0.5,
              );
            }

            zCur += thick + seededRange(rng++, 0.002, 0.012);
            bookIdx++;
          }
        }
      }
    }
  }
}

/**
 * Central Wizard Reading Lectern & Majestic Brass Astrolabe Orrery at the far focal end
 * of Saruman's Grand Library Corridor (z = faceZ - 19.6).
 * Merged into stoneWoodGeos, ironGeos, alchemyGlassGeos, waxGeos & flameGeos (0 extra draw calls!).
 */
function addWizardLecternAndAstrolabeOrrery(cx, baseY, cz, stoneWoodGeos, ironGeos, alchemyGlassGeos, waxGeos, flameGeos) {
  const addSW = (geo, hex, px, py, pz, rx = 0, ry = 0, rz = 0) => {
    paintVertexColor(geo, hex);
    xform(geo, cx + px, baseY + py, cz + pz, rx, ry, rz);
    stoneWoodGeos.push(geo);
  };

  // --- A. Sculpted Carved-Obsidian & Dark-Oak Wizard Reading Lectern (at cz + 0.15, facing +Z) ---
  const lecZ = 0.15;
  // Stepped octagonal volcanic-obsidian floor plinth
  addSW(new THREE.CylinderGeometry(0.48, 0.56, 0.09, 8), 0x10161c, 0, 0.045, lecZ, 0, Math.PI * 0.125);
  addSW(new THREE.CylinderGeometry(0.36, 0.44, 0.09, 8), 0x141b22, 0, 0.135, lecZ, 0, Math.PI * 0.125);
  // Fluted dark-oak & obsidian Gothic pedestal column + 4 flying Gothic buttress fins
  addSW(new THREE.CylinderGeometry(0.14, 0.18, 0.94, 8), 0x1d1611, 0, 0.65, lecZ, 0, Math.PI * 0.125);
  addSW(new THREE.CylinderGeometry(0.24, 0.15, 0.11, 8), 0x151b21, 0, 1.12, lecZ, 0, Math.PI * 0.125);
  for (let i = 0; i < 4; i++) {
    const a = (i / 4) * Math.PI * 2 + Math.PI * 0.25;
    addSW(new THREE.BoxGeometry(0.065, 0.86, 0.16), 0x16120e, Math.cos(a) * 0.20, 0.58, lecZ + Math.sin(a) * 0.20, 0, -a + Math.PI * 0.5, 0);
    // Forged-iron Gothic scroll strut hugging each pedestal fin
    const r = makeRod(
      cx + Math.cos(a) * 0.34, baseY + 0.18, cz + lecZ + Math.sin(a) * 0.34,
      cx + Math.cos(a) * 0.15, baseY + 0.98, cz + lecZ + Math.sin(a) * 0.15,
      0.013, 0.011, 5,
    );
    if (r) ironGeos.push(r);
  }

  // Sloped carved dark-oak reading desk (tilted 24° toward +Z so Saruman reads facing the library corridor)
  const deskY = 1.24;
  const tiltX = 0.42; // 24° downward slope toward +Z
  addSW(new THREE.BoxGeometry(0.92, 0.055, 0.58), 0x241a13, 0, deskY, lecZ, tiltX, 0, 0);
  // Carved bottom book-stop lip rail + wrought-iron corner clasps
  addSW(new THREE.BoxGeometry(0.94, 0.065, 0.045), 0x18120d, 0, deskY - 0.10, lecZ + 0.26, tiltX, 0, 0);
  for (const sx of [-0.44, 0.44]) {
    ironGeos.push(xform(new THREE.BoxGeometry(0.05, 0.07, 0.58), cx + sx, baseY + deskY, cz + lecZ, tiltX, 0, 0));
  }

  // Giant Open Leather-Bound Illuminated Grimoire resting on the sloped lectern
  const bookY = deskY + 0.055;
  addSW(new THREE.BoxGeometry(0.74, 0.024, 0.44), 0x451819, 0, bookY, lecZ, tiltX, 0, 0); // splayed oxblood leather cover
  addSW(new THREE.BoxGeometry(0.32, 0.052, 0.40), 0x9b8a69, -0.18, bookY + 0.034, lecZ + 0.015, tiltX, 0, 0.08); // left parchment block
  addSW(new THREE.BoxGeometry(0.32, 0.046, 0.40), 0x8e7d5d, 0.18, bookY + 0.031, lecZ + 0.015, tiltX, 0, -0.08); // right parchment block
  // Crimson silk bookmark ribbon draped over lower lip
  addSW(new THREE.BoxGeometry(0.032, 0.012, 0.34), 0x5c181a, 0.06, bookY + 0.015, lecZ + 0.16, tiltX + 0.25, 0.08, 0);

  // Side-mounted forged-iron reading candle holder + flickering candle + small glass ink flask
  const candX = cx + 0.54;
  const candY = baseY + 1.24;
  const candZ = cz + lecZ - 0.12;
  ironGeos.push(makeRod(cx + 0.44, baseY + 1.18, cz + lecZ - 0.12, candX, candY, candZ, 0.014, 0.012, 5));
  ironGeos.push(xform(new THREE.CylinderGeometry(0.058, 0.026, 0.026, 8), candX, candY + 0.01, candZ));
  addCandleAndFlame(candX, candY + 0.024, candZ, 0.028, 0.20, seeded(1401), waxGeos, flameGeos);

  // Small blown-glass ink/elixir vial perched on left lectern corner bracket
  ironGeos.push(makeRod(cx - 0.44, baseY + 1.18, cz + lecZ - 0.12, cx - 0.54, candY, candZ, 0.014, 0.012, 5));
  ironGeos.push(xform(new THREE.CylinderGeometry(0.054, 0.028, 0.022, 8), cx - 0.54, candY + 0.01, candZ));
  alchemyGlassGeos.push(xform(new THREE.SphereGeometry(0.044, 10, 8), cx - 0.54, candY + 0.062, candZ));
  alchemyGlassGeos.push(xform(new THREE.CylinderGeometry(0.014, 0.020, 0.065, 8), cx - 0.54, candY + 0.12, candZ));

  // --- B. Heavily Tarnished Antique-Bronze Astrolabe Orrery ---
  // Moved cleanly off the central Shot 1a sightline behind Gríma's head (tucked into far dark side alcove
  // at x = -2.18, z = cz - 0.85) and darkened to weathered blackened bronze so it NEVER reads as a bright
  // orange-gold distraction in Shot 1a (f_13.jpg)!
  const orrX = -2.18;
  const orrZ = -0.85;
  const orrCtrY = 1.62;
  const brassHi = 0x332b20;
  const brassMid = 0x272119;
  const brassDark = 0x1c1813;

  // Sculpted dark-obsidian & blackened-bronze octagonal column pedestal supporting the orrery
  addSW(new THREE.CylinderGeometry(0.36, 0.42, 0.10, 8), 0x0c1116, orrX, 0.05, orrZ, 0, Math.PI * 0.125);
  addSW(new THREE.CylinderGeometry(0.22, 0.28, 0.12, 8), 0x10161c, orrX, 0.16, orrZ, 0, Math.PI * 0.125);
  addSW(new THREE.CylinderGeometry(0.11, 0.15, 0.82, 8), 0x0e141a, orrX, 0.62, orrZ, 0, Math.PI * 0.125);
  addSW(new THREE.CylinderGeometry(0.20, 0.14, 0.10, 8), brassDark, orrX, 1.08, orrZ, 0, Math.PI * 0.125);
  // Turned blackened-bronze spindle stem & cradle cup rising to the concentric armillary rings
  addSW(new THREE.CylinderGeometry(0.040, 0.072, 0.18, 10), brassMid, orrX, 1.20, orrZ);
  addSW(new THREE.TorusGeometry(0.36, 0.018, 6, 20), brassMid, orrX, orrCtrY, orrZ, Math.PI * 0.5, 0, 0); // outer horizon ring

  // Interlocking concentric tilted darkened antique-bronze armillary & zodiacal ecliptic rings
  addSW(new THREE.TorusGeometry(0.34, 0.015, 6, 20), brassHi, orrX, orrCtrY, orrZ, 0.0, 0.32, 0.0);     // prime meridian
  addSW(new THREE.TorusGeometry(0.34, 0.015, 6, 20), brassMid, orrX, orrCtrY, orrZ, 0.0, 1.89, 0.0);    // orthogonal meridian
  addSW(new THREE.TorusGeometry(0.32, 0.020, 6, 20), brassHi, orrX, orrCtrY, orrZ, 0.42, 0.18, 0.28);   // zodiacal ecliptic band
  addSW(new THREE.TorusGeometry(0.25, 0.012, 5, 18), brassMid, orrX, orrCtrY, orrZ, -0.58, 0.65, 0.20); // inner orbital hoop 1
  addSW(new THREE.TorusGeometry(0.17, 0.010, 5, 16), brassHi, orrX, orrCtrY, orrZ, 0.74, -0.42, 0.35);  // inner orbital hoop 2

  // Polar celestial axis needle + top spear finial
  addSW(new THREE.CylinderGeometry(0.010, 0.010, 0.88, 6), brassHi, orrX, orrCtrY, orrZ, 0.38, 0, -0.22);
  addSW(new THREE.ConeGeometry(0.028, 0.11, 6), brassHi, orrX + 0.10, orrCtrY + 0.41, orrZ + 0.16, 0.38, 0, -0.22);

  // Darkened central bronze core + 5 subtle orbital spheres on slender radial arms
  addSW(new THREE.SphereGeometry(0.056, 10, 8), 0x3b3123, orrX, orrCtrY, orrZ);
  const planets = [
    [0.14, 0.03, 0.05, 0.020, 0x3a362f],
    [-0.19, 0.08, 0.09, 0.026, 0x33281d],
    [0.09, -0.11, 0.20, 0.028, 0x20313a],
    [-0.23, -0.05, -0.14, 0.032, 0x3c3322],
    [0.26, 0.12, -0.09, 0.024, 0x1a2228],
  ];
  for (let i = 0; i < planets.length; i++) {
    const [px, py, pz, pr, pHex] = planets[i];
    addSW(new THREE.SphereGeometry(pr, 9, 8), pHex, orrX + px, orrCtrY + py, orrZ + pz);
    const arm = makeRod(cx + orrX, baseY + orrCtrY, cz + orrZ, cx + orrX + px, baseY + orrCtrY + py, cz + orrZ + pz, 0.006, 0.006, 5);
    if (arm) {
      paintVertexColor(arm, brassDark);
      stoneWoodGeos.push(arm);
    }
  }
}

/**
 * Forged Wrought-Iron 3-Arm Gothic Wall-Sconce Candelabra Bracket mounted on a corridor pier
 * with 3 melted beeswax pillar candles & gently flickering GPU-animated flames.
 * Reuses existing interiorIronMesh, waxMesh & flameMesh (0 extra draw calls!).
 */
function addCorridorWallSconce(wx, wy, wz, facingX, ironGeos, waxGeos, flameGeos, seedIdx) {
  const localIron = [];
  const dir = facingX >= 0 ? 1 : -1;

  // Pointed Gothic forged-iron wall backplate + top & bottom lancet finials
  localIron.push(xform(new THREE.BoxGeometry(0.035, 0.52, 0.13), 0, 0, 0));
  localIron.push(xform(new THREE.ConeGeometry(0.065, 0.18, 4), 0, 0.34, 0, 0, Math.PI * 0.25));
  localIron.push(xform(new THREE.ConeGeometry(0.055, 0.16, 4), 0, -0.34, 0, Math.PI, Math.PI * 0.25));

  // Sweeping forged S-scroll bracket projecting 0.40m inward from the fluted obsidian pier
  localIron.push(makeRod(0, -0.12, 0, dir * 0.24, -0.04, 0, 0.018, 0.015, 6));
  localIron.push(makeRod(dir * 0.24, -0.04, 0, dir * 0.38, 0.08, 0, 0.015, 0.014, 6));
  // Lower scrolled support brace
  localIron.push(makeRod(0, -0.24, 0, dir * 0.20, -0.14, 0, 0.011, 0.011, 5));
  localIron.push(makeRod(dir * 0.20, -0.14, 0, dir * 0.34, 0.02, 0, 0.011, 0.011, 5));
  // Central forged collar knop
  localIron.push(xform(new THREE.TorusGeometry(0.032, 0.012, 5, 10), dir * 0.38, 0.08, 0, Math.PI * 0.5));

  // 3 branching curved Gothic candle arms (center + flanking front/back arms along Z)
  const arms = [
    { dz: 0.0, dx: dir * 0.44, yCup: 0.24, hCandle: 0.21 },
    { dz: -0.20, dx: dir * 0.38, yCup: 0.16, hCandle: 0.17 },
    { dz: 0.20, dx: dir * 0.38, yCup: 0.16, hCandle: 0.18 },
  ];

  for (let i = 0; i < arms.length; i++) {
    const { dz, dx, yCup, hCandle } = arms[i];
    if (Math.abs(dz) < 0.01) {
      localIron.push(makeRod(dir * 0.38, 0.08, 0, dx, yCup, 0, 0.014, 0.012, 6));
    } else {
      localIron.push(makeRod(dir * 0.38, 0.08, 0, dx, yCup - 0.07, dz * 0.78, 0.013, 0.011, 5));
      localIron.push(makeRod(dx, yCup - 0.07, dz * 0.78, dx, yCup, dz, 0.011, 0.011, 5));
    }
    // Wrought-iron bobèche drip saucer
    localIron.push(xform(new THREE.CylinderGeometry(0.052, 0.022, 0.024, 8), dx, yCup - 0.005, dz));
    // Melted beeswax candle + flickering flame directly in world space
    addCandleAndFlame(wx + dx, wy + yCup + 0.007, wz + dz, 0.024, hCandle, seeded(seedIdx * 43 + i * 13), waxGeos, flameGeos);
  }

  for (let i = 0; i < localIron.length; i++) {
    const g = localIron[i];
    if (!g) continue;
    g.translate(wx, wy, wz);
    ironGeos.push(g);
  }
}

// =====================================================================
// 6. PURE WEBGPU TSL MATERIALS (ZERO WGSL / ZERO onBeforeCompile)
// =====================================================================

function cloneNormalMap(src, rx, ry) {
  if (!src) return null;
  const t = src.clone();
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.repeat.set(rx, ry);
  t.needsUpdate = true;
  return t;
}

/**
 * The room has fixed light sources. Evaluate the broad, broken reflections of
 * its rear windows and balcony against the supplied stone maps. The entire
 * shell, including its cut faces, can skip the stage's per-light clearcoat pass.
 */
function createFlutedObsidianMaterial(obsidianAlb, obsidianNrm, inChamberU, faceZ, ledgeY, nightU) {
  const mat = new THREE.MeshBasicNodeMaterial();
  mat.name = 'Orthanc_1to1_FlutedObsidian';
  mat.lights = false;
  const p = positionWorld.sub(vec3(0, ledgeY, faceZ));
  const V = normalize(cameraPosition.sub(positionWorld));
  // The same dark stone breaks into much shorter facets around the
  // carved opening. Distort the grain in metres so it wraps the mouldings.
  const ripple = mx_noise_float(p.mul(vec3(7, 10, 7)));
  const stoneUV = vec2(p.x.add(p.z.mul(.86)).sub(p.y.mul(.09)),
    p.y.add(p.z.mul(.21)).add(p.x.mul(.31))).mul(vec2(.62, .49)).add(vec2(.036, -.045).mul(ripple));
  const stone = obsidianAlb ? texture(obsidianAlb, stoneUV).rgb : color(0x20292b);
  const relief = obsidianNrm ? texture(obsidianNrm, stoneUV).xy.sub(.5) : vec2(0);
  const N = normalize(normalWorld.add(vec3(relief.x, relief.y, relief.x.mul(-.76)).mul(1.18)));
  const facing = clamp(dot(N, V), 0, 1);
  const grazing = pow(float(1).sub(facing), 3);
  const R = N.mul(facing.mul(2)).sub(V);
  const height = smoothstep(-.08, .46, p.y).mul(float(1).sub(smoothstep(2.8, 6.0, p.y)));
  const exterior = smoothstep(.02, .27, p.z);
  // Daylight falls away on the return into the arch and inside the corridor.
  const reveal = float(1).sub(smoothstep(.54, .92, abs(p.x)))
    .mul(float(1).sub(smoothstep(doorApexY - .08, doorApexY + .22, p.y)))
    .mul(smoothstep(-.78, -.42, p.z)).mul(float(1).sub(smoothstep(.31, .62, p.z)));
  const sky = nightU ? float(1).sub(nightU.mul(.68)) : float(1);
  // The cut stones on the front of the arch catch daylight while the
  // inner return remains deeply shaded.
  const lip = smoothstep(.29, .43, p.z);
  const exposure = mix(inChamberU.mul(smoothstep(-17, -10, p.z)), float(.92), exterior)
    .mul(float(1).sub(reveal.mul(float(.97).sub(lip.mul(.73))))).mul(sky);
  // Long panes on the back wall, a single rounded doorway opposite. Their
  // images break up at the short changes in pitch along the fluted shafts.
  const aperture = smoothstep(.92, .998, abs(R.z)).mul(float(1).sub(smoothstep(.15, .48, abs(R.y))));
  const breaks = smoothstep(-.20, .61, ripple.add(relief.y.mul(1.24)).add(stone.g.mul(2)));
  const seam = smoothstep(.72, .98, grazing).mul(.48);
  const railZone = smoothstep(3.14, 3.76, p.z);
  // Narrow sky streaks along the flutes. Keep broad frontal faces dark,
  // and pick up cool light on both slopes of each chamfer.
  const flutes = smoothstep(.035, .24, abs(N.x)).mul(float(1).sub(railZone));
  const reflectance = mix(float(.43), flutes.mul(.18).add(.021), exterior);
  const specular = aperture.add(seam).mul(breaks).mul(height).mul(reflectance);
  const edge = grazing.mul(.5).add(smoothstep(.04, .5, abs(N.y)).mul(.22));
  const tint = mix(color(0x061112), color(0x436164), edge.mul(breaks.mul(.75).add(.25)));
  const base = color(0x050c0d).add(stone.mul(.095)).add(tint);
  const wet = color(0xb0c8cd).mul(specular);
  // Face the high window reflection into the swept upper arch. Its lobe
  // falls away at shoulder height and does not spill across the parapet.
  const crown = smoothstep(1.56, 2.67, p.y).mul(float(1).sub(railZone))
    .mul(float(1).sub(smoothstep(.44, 1.95, abs(p.x))));
  const bevel = smoothstep(.08, .61, abs(N.y)).mul(smoothstep(.08, .54, abs(N.x)));
  const glancing = smoothstep(-.02, .62, R.x.negate().add(R.y.mul(.64)));
  const silver = color(0xb9c7cc).mul(crown).mul(bevel).mul(glancing)
    .mul(breaks.mul(.63).add(.09)).mul(exterior);
  const skyFace = smoothstep(.12, .68, R.y).mul(.62).add(grazing.mul(.30));
  const chip = smoothstep(.20, .78, abs(normalWorld.y));
  const polish = smoothstep(.19, .88, breaks).mul(.68).add(.15);
  const rake = skyFace.mul(chip.mul(.36).add(.19)).mul(polish);
  const rim = chip.mul(railZone).mul(breaks.mul(.27).add(.045));
  const skyRim = color(0x9ab9c8).mul(rake.add(rim)).mul(exterior).mul(height);
  // A soft rake picks out the jamb carving at arm's length, without a
  // bright rim around the opening in the wider views.
  const carving = smoothstep(.55, .58, abs(p.x)).mul(float(1).sub(smoothstep(.80, .85, abs(p.x))))
    .mul(smoothstep(-.34, -.31, p.z)).mul(float(1).sub(smoothstep(-.27, -.25, p.z)));
  const cut = clamp(dot(N, vec3(.58, .72, -.38)), 0, 1);
  const jamb = color(0x385155).mul(cut.mul(.86).add(.04)).mul(carving).mul(sky);
  const bounce = color(0x0f1d24).mul(exterior).mul(height).mul(breaks.mul(.56).add(.69));
  mat.colorNode = color(0x040909).add(base.add(wet).add(skyRim).add(silver)
    .add(bounce).mul(exposure)).add(jamb);
  return mat;
}

// The floor carries a perspective reflection through the actual opening.
function createObsidianFloorMaterial(obsidianNrm, tableX, tableZ, inChamberU, faceZ, nightU) {
  const mat = new THREE.MeshPhysicalNodeMaterial();
  mat.name = 'Orthanc_1to1_ObsidianFloor';
  mat.color.setHex(0x030609);
  mat.roughness = 0.64;
  mat.metalness = 0.08;
  mat.clearcoat = 0.08;
  mat.clearcoatRoughness = 0.64;
  mat.ior = 1.50;
  mat.specularIntensity = 0.22;
  mat.envMapIntensity = 0.16;

  if (obsidianNrm) {
    mat.normalMap = cloneNormalMap(obsidianNrm, 4, 6);
    mat.normalScale.set(0.36, 0.36);
  }

  // 1. Main chamber concentric octagonal & star stone inlay grooves centered on the Palantír pedestal
  const dXZ = positionWorld.xz.sub(vec2(tableX, tableZ));
  const ax = abs(dXZ.x);
  const az = abs(dXZ.y);
  const octDist = max(max(ax, az), ax.add(az).mul(0.70710678));
  const ring1 = float(1.0).sub(smoothstep(0.015, 0.042, abs(octDist.sub(1.35))));
  const ring2 = float(1.0).sub(smoothstep(0.015, 0.045, abs(octDist.sub(2.65))));
  const ring3 = float(1.0).sub(smoothstep(0.015, 0.048, abs(octDist.sub(3.85))));
  const diagGroove = float(1.0).sub(smoothstep(0.012, 0.036, abs(ax.sub(az))));
  const axisGroove = float(1.0).sub(smoothstep(0.012, 0.036, min(ax, az)));
  const radialFade = smoothstep(0.75, 1.35, octDist).mul(float(1.0).sub(smoothstep(4.2, 5.2, octDist)));
  const mainInlay = clamp(max(max(ring1, ring2), max(ring3, max(diagGroove, axisGroove).mul(radialFade))), 0.0, 1.0);

  // 2. Grand Library Corridor inlaid geometric runner motif (parallel obsidian rails + diamond lattice + lectern compass ring)
  const inCorrMask = float(1.0).sub(smoothstep(float(faceZ - 13.05), float(faceZ - 12.60), positionWorld.z));
  const corrEndFade = smoothstep(float(faceZ - 21.75), float(faceZ - 21.20), positionWorld.z);
  const corrZone = inCorrMask.mul(corrEndFade);
  const cxAbs = abs(positionWorld.x);
  const runnerBorder1 = float(1.0).sub(smoothstep(0.014, 0.040, abs(cxAbs.sub(0.96))));
  const runnerBorder2 = float(1.0).sub(smoothstep(0.014, 0.040, abs(cxAbs.sub(1.22))));
  // Repeating diagonal diamond lattice inside |x| < 0.96 along the corridor spine
  const insideRunner = float(1.0).sub(smoothstep(0.90, 0.98, cxAbs));
  const diagA = abs(sin(positionWorld.x.add(positionWorld.z).mul(2.4166)));
  const diagB = abs(sin(positionWorld.x.sub(positionWorld.z).mul(2.4166)));
  const diamondLine = max(
    float(1.0).sub(smoothstep(0.035, 0.095, diagA)),
    float(1.0).sub(smoothstep(0.035, 0.095, diagB)),
  ).mul(insideRunner);
  // Circular engraved astrolabe-compass ring surrounding the central Wizard Reading Lectern (0, faceZ - 19.6)
  const lecDist = length(positionWorld.xz.sub(vec2(0.0, float(faceZ - 19.6))));
  const lecRing = float(1.0).sub(smoothstep(0.016, 0.046, abs(lecDist.sub(1.18))));
  const corrInlay = clamp(max(max(runnerBorder1, runnerBorder2), max(diamondLine.mul(0.82), lecRing)), 0.0, 1.0).mul(corrZone);

  const inlayMask = clamp(max(mainInlay.mul(float(1.0).sub(inCorrMask)), corrInlay), 0.0, 1.0);

  const outsideBalcony = float(1.0).sub(inChamberU);
  const stoneVar = clamp(mx_noise_float(positionWorld.mul(1.2)).mul(0.5).add(0.5), 0.0, 1.0);
  const floorBase = mix(
    mix(color(0x030609), color(0x070e14), stoneVar),
    color(0x162b36),
    inlayMask.mul(0.45),
  );
  // Keep corridor floor slightly moodier so Shot 1a preserves its deep obsidian shadow depth behind Gríma
  const corrFloorMood = float(1.0).sub(inCorrMask.mul(0.28));
  mat.colorNode = floorBase.mul(corrFloorMood).mul(float(1.0).sub(outsideBalcony.mul(0.82)));
  const baseRough = mix(mix(float(0.60), float(0.72), stoneVar), float(0.76), inlayMask);
  mat.roughnessNode = mix(baseRough, float(0.82), outsideBalcony);
  mat.clearcoatRoughnessNode = mix(float(0.64), float(0.82), outsideBalcony);

  // Mirror the eye below the floor and intersect the reflected ray with
  // the arch plane. The highlight narrows and travels with the dolly.
  const ray = positionWorld.sub(cameraPosition);
  const t = float(faceZ).sub(positionWorld.z).div(max(.01, ray.z));
  const rough = obsidianNrm ? texture(obsidianNrm, positionWorld.xz.mul(vec2(.8, 1.6))).xy.sub(.5) : vec2(0);
  const crossX = positionWorld.x.add(t.mul(ray.x)).add(rough.x.mul(.69));
  const crossY = t.mul(ray.y.negate()).add(rough.y.mul(.9));
  const crown = max(crossY.sub(doorSpringY), 0).mul(doorHalfW / (doorApexY - doorSpringY));
  const radius = length(vec2(crossX, crown));
  const arch = float(1).sub(smoothstep(doorHalfW - .14, doorHalfW + .08, radius));
  const day = nightU ? float(1).sub(nightU.mul(.90)) : float(1);
  // Across the threshold the open rail breaks the soft sky streak.
  const reach = float(faceZ + 4.14).sub(positionWorld.z).div(max(.01, ray.z));
  const railX = positionWorld.x.add(reach.mul(ray.x)).add(rough.x.mul(.42));
  const railY = reach.mul(ray.y.negate()).add(rough.y.mul(.6));
  const bar = smoothstep(.14, .48, abs(sin(railX.mul(Math.PI / .28))));
  const landing = smoothstep(faceZ - .03, faceZ + .11, positionWorld.z);
  const light = mix(smoothstep(.04, .95, crossY).mul(.63).add(.37),
    bar.mul(.36).add(.28).mul(smoothstep(.015, .21, railY)), landing);
  const reflection = arch.mul(light).mul(smoothstep(.05, .5, ray.z))
    .mul(stoneVar.mul(.74).add(.58)).mul(day);
  mat.emissiveNode = color(0x758b87).mul(reflection)
    .add(color(0x1a3235).mul(inlayMask.mul(.28).add(.045))).mul(inChamberU);

  return mat;
}

/**
 * Dim, Restrained Carved Obsidian Palantír Table Material (f_15.jpg):
 *   - Flat tabletop kept dim dark obsidian (roughness 0.60, zero clipped white hotspot!)
 *   - Subtle cool cyan-teal grazing edge rim highlight (#2b6472) along the chamfered beveled rim
 *     with soft specular sheen on the bevel normal so Shot 1b matches f_15.jpg's glowing teal slab edge!
 */
function createStarTableMaterial(obsidianNrm, tableX, tableZ, inChamberU, ledgeY = 33.0) {
  const mat = new THREE.MeshPhysicalNodeMaterial();
  mat.name = 'Orthanc_1to1_PalantirStarTable';
  mat.color.setHex(0x071014);
  mat.roughness = 0.60;
  mat.metalness = 0.10;
  mat.clearcoat = 0.14;
  mat.clearcoatRoughness = 0.58;
  mat.ior = 1.50;
  mat.specularIntensity = 0.28;
  mat.envMapIntensity = 0.22;

  if (obsidianNrm) {
    mat.normalMap = cloneNormalMap(obsidianNrm, 2, 2);
    mat.normalScale.set(0.30, 0.30);
  }

  const N = normalize(normalWorld);
  const V = normalize(cameraPosition.sub(positionWorld));
  const ndotv = clamp(dot(N, V), 0.0001, 1.0);
  const fres = pow(float(1.0).sub(ndotv), float(2.4));
  const outsideBalcony = float(1.0).sub(inChamberU);
  const tableTopY = ledgeY + 1.00;

  // Local XZ coordinates relative to table center for subtle geometric inlaid star/diamond linework
  const rel = positionWorld.xz.sub(vec2(tableX, tableZ));
  const ax = abs(rel.x);
  const az = abs(rel.y);
  const sqDist = max(ax, az);                         // Square 1 (axis-aligned)
  const diaDist = ax.add(az).mul(0.70710678);         // Square 2 (45° rotated diamond)
  const radDist = length(rel);
  const topMask = smoothstep(0.92, 0.985, N.y);

  // Isolate the chamfered beveled perimeter rim (normal slope 0.12..0.93, outer radius > 0.56, y near tableTopY)
  const bevelSlopeMask = smoothstep(float(0.08), float(0.42), N.y)
    .mul(float(1.0).sub(smoothstep(float(0.86), float(0.98), N.y)));
  const bevelBandY = smoothstep(float(tableTopY - 0.072), float(tableTopY - 0.036), positionWorld.y)
    .mul(float(1.0).sub(smoothstep(float(tableTopY + 0.004), float(tableTopY + 0.018), positionWorld.y)));
  const bevelOuterR = smoothstep(float(0.54), float(0.64), radDist);
  const bevelRimMask = clamp(bevelSlopeMask.mul(bevelBandY).mul(bevelOuterR), 0.0, 1.0);

  // Concentric inlaid geometric square & rotated-diamond channels
  const lineW = float(.008);
  const sqLine1 = float(1.0).sub(smoothstep(float(0.004), lineW, abs(sqDist.sub(0.36))));
  const sqLine2 = float(1.0).sub(smoothstep(float(0.004), lineW, abs(sqDist.sub(0.47))));
  const diaLine1 = float(1.0).sub(smoothstep(float(0.004), lineW, abs(diaDist.sub(0.36))));
  const diaLine2 = float(1.0).sub(smoothstep(float(0.004), lineW, abs(diaDist.sub(0.47))));
  const cupRing = float(1.0).sub(smoothstep(float(0.005), float(0.014), abs(radDist.sub(0.255))));
  const outerClip = float(1.0).sub(smoothstep(0.58, 0.65, max(sqDist, diaDist)));
  const innerClip = smoothstep(0.22, 0.25, radDist);

  const inlay = clamp(
    max(max(sqLine1, sqLine2), max(max(diaLine1, diaLine2), cupRing))
      .mul(outerClip)
      .mul(innerClip)
      .mul(topMask),
    0.0,
    1.0,
  );

  // Deep shadow inside the recessed Palantír cup so the orb sits snugly in dark carved stone
  const cupShade = smoothstep(0.14, 0.25, radDist);
  const grain = clamp(mx_noise_float(positionWorld.mul(4.5)).mul(0.5).add(0.5), 0.0, 1.0);

  const obsidianCol = mix(color(0x04090d), color(0x0a151c), grain.mul(0.55)).mul(mix(float(0.42), float(1.0), cupShade));
  const inlayCol = color(0x030609);
  const baseWithInlay = mix(obsidianCol, inlayCol, inlay.mul(0.72));
  const withBevelTint = mix(baseWithInlay, color(0x163440), bevelRimMask.mul(0.45));
  mat.colorNode = withBevelTint.mul(float(1.0).sub(outsideBalcony.mul(0.82)));

  // Keep flat tabletop strictly dim dark obsidian (roughness 0.58..0.68, zero clipped white hotspot!);
  // smooth subtle specular sheen strictly on the chamfered beveled rim normal (roughness 0.36)!
  const flatRough = mix(mix(float(0.58), float(0.68), grain), float(0.72), inlay);
  const tableRough = mix(flatRough, float(0.36), bevelRimMask);
  mat.roughnessNode = mix(tableRough, float(0.80), outsideBalcony);
  mat.clearcoatRoughnessNode = mix(mix(float(0.58), float(0.32), bevelRimMask), float(0.80), outsideBalcony);

  // Cool reflected window light pools across the polished top. Keep the
  // engraving below the reflection, with a contact shadow under the sphere.
  const pane = rel.x.add(rel.y.mul(.43)).sub(V.x.mul(.36)).add(grain.sub(.5).mul(.27));
  const broad = float(1).sub(smoothstep(.025, .36, abs(pane)));
  const streak = float(1).sub(smoothstep(.004, .019, abs(pane.add(.14))));
  const reflectedWindow = broad.mul(.82).add(streak.mul(.62)).add(.15);
  const sheen = fres.mul(.57).add(.16).mul(grain.mul(.87).add(.54));
  const reflection = color(0x305977).mul(sheen).mul(topMask).mul(cupShade)
    .mul(reflectedWindow).mul(float(1).sub(inlay.mul(.24)));
  const bevelFres = pow(float(1.0).sub(ndotv), float(1.75));
  const bevelRim = color(0x25465b)
    .mul(mix(float(0.34), float(1.0), bevelFres))
    .mul(bevelRimMask)
    .mul(0.52);
  const edgeGlint = color(0x224858).mul(pow(float(1.0).sub(ndotv), float(3.4))).mul(float(1.0).sub(topMask)).mul(bevelBandY).mul(0.08);
  mat.emissiveNode = reflection.add(bevelRim).add(edgeGlint).mul(mix(float(0.02), float(1.0), inChamberU));

  return mat;
}

function createSwirlingPalantirMaterial(timeU, inChamberU) {
  // A single broad window reflects above smoke sampled along the refracted ray.
  const mat = new THREE.MeshBasicNodeMaterial();
  mat.name = 'Orthanc_1to1_SwirlingPalantir';
  mat.lights = false;
  const N = normalize(normalWorld);
  const V = normalize(cameraPosition.sub(positionWorld));
  const ndotv = clamp(dot(N, V), 0.0001, 1.0);
  const fres = pow(float(1.0).sub(ndotv), float(4.2));

  // View-refracted interior sampling ray (real 3D spherical parallax depth inside smoked obsidian glass)
  const R_in = refract(V.negate(), N, float(1.0 / 1.54));

  // Two slow, low-frequency smoky depth layers drifting silently inside the dark smoked crystal
  const rotA = timeU.mul(0.14);
  const cA = cos(rotA);
  const sA = sin(rotA);
  const pDepth1 = positionLocal.add(R_in.mul(0.075));
  const pSwirl1 = vec3(
    pDepth1.x.mul(cA).sub(pDepth1.z.mul(sA)),
    pDepth1.y.add(sin(timeU.mul(0.11).add(pDepth1.x.mul(5.0))).mul(0.014)),
    pDepth1.x.mul(sA).add(pDepth1.z.mul(cA)),
  ).mul(6.5);

  const rotB = timeU.mul(-0.19);
  const cB = cos(rotB);
  const sB = sin(rotB);
  const pDepth2 = positionLocal.add(R_in.mul(0.14));
  const pSwirl2 = vec3(
    pDepth2.x.mul(cB).sub(pDepth2.z.mul(sB)),
    pDepth2.y.mul(cB).add(pDepth2.x.mul(sB).mul(0.35)),
    pDepth2.x.mul(sB).add(pDepth2.z.mul(cB)),
  ).mul(9.0);

  // Smooth domain-warped dark smoky depth (subtle, deep, zero noisy sparkle)
  const n1 = mx_noise_float(pSwirl1);
  const warpOffset = vec3(
    n1,
    mx_noise_float(pSwirl1.add(vec3(3.1, 1.7, 2.4))),
    mx_noise_float(pSwirl1.add(vec3(-2.3, 4.2, -1.5))),
  ).mul(0.85);
  const nCloud = mx_noise_float(pSwirl1.mul(1.05).add(warpOffset));
  const nWisp = mx_noise_float(pSwirl2.add(warpOffset.mul(0.65)));

  // Delicate ribbons where the two refracted volumes meet. Sky light
  // reaches the upper hemisphere, falling off towards the stone cup.
  const smokeDensity = smoothstep(-.18, .50, nCloud.mul(.65).add(n1.mul(.35)));
  const wispVeil = float(1).sub(smoothstep(.025, .19, abs(nWisp.add(nCloud.mul(.29)).sub(.12))));
  const depth = smoothstep(-.21, .86, N.y).mul(.86).add(.14)
    .mul(smoothstep(0, .56, ndotv));
  const smokySwirl = color(0x183b57).mul(smokeDensity)
    .add(color(0x286586).mul(wispVeil).mul(smokeDensity.mul(.8).add(.20))).mul(depth);

  // A slim reflection of the high window tracks across the glass.
  const R_refl = normalize(N.mul(dot(N, V).mul(2.0)).sub(V));
  const keyDir = normalize(vec3(.48, .65, -.31));
  const keyDot = clamp(dot(R_refl, keyDir), 0.0, 1.0);
  const paneY = abs(R_refl.y.sub(keyDir.y));
  const softKeyCore = pow(keyDot, float(55)).mul(float(1).sub(smoothstep(.015, .075, paneY))).mul(.48);
  const softKeyHalo = pow(keyDot, float(10)).mul(.044);
  const keyHighlight = color(0xc4dce6).mul(softKeyCore.add(softKeyHalo));

  // Restrained deep dark-teal smoked-glass Fresnel rim
  const rimFres = color(0x28445a).mul(fres).mul(0.44);

  mat.colorNode = color(0x060d10).add(smokySwirl)
    .add(keyHighlight)
    .add(rimFres)
    .mul(mix(float(0.02), float(1.0), inChamberU));

  return mat;
}

/** Hand-forged blackened wrought iron for candelabras, armillary chandeliers, window tracery & balcony doors. */
function createWroughtIronMaterial(inChamberU, faceZ) {
  const mat = new THREE.MeshPhysicalNodeMaterial();
  mat.name = 'Orthanc_1to1_WroughtIron';
  mat.color.setHex(0x0c1116);
  mat.roughness = 0.34;
  mat.metalness = 0.84;
  mat.clearcoat = 0.42;
  mat.clearcoatRoughness = 0.24;
  mat.envMapIntensity = 0.72;

  const isExterior = smoothstep(float(faceZ + 0.08), float(faceZ + 0.32), positionWorld.z);
  const isInterior = float(1.0).sub(isExterior);
  const outsideBalcony = float(1.0).sub(inChamberU);
  // Wet dark obsidian-iron on exterior balcony doors (never matte grey sheets!)
  const extIronCol = mix(color(0x0c1116), color(0x081016), isExterior.mul(outsideBalcony));
  mat.colorNode = extIronCol.mul(float(1.0).sub(isInterior.mul(outsideBalcony).mul(0.75)));
  mat.roughnessNode = mix(mix(float(0.34), float(0.28), isExterior.mul(outsideBalcony)), float(0.76), isInterior.mul(outsideBalcony));

  const N = normalize(normalWorld);
  const V = normalize(cameraPosition.sub(positionWorld));
  const ndotv = clamp(dot(N, V), 0.0001, 1.0);
  const fres = pow(float(1.0).sub(ndotv), float(3.4));
  const rimGain = mix(mix(float(0.02), float(0.11), inChamberU), float(0.14), isExterior.mul(outsideBalcony));
  mat.emissiveNode = color(0x467488).mul(fres).mul(rimGain);
  return mat;
}

/** Backlit soft moody overcast slate-teal Gothic daylight window glass (f_13.jpg upper-right, emissive ~0.08–0.18). */
function createGothicWindowGlassMaterial(windowGlowU) {
  const mat = new THREE.MeshBasicNodeMaterial();
  mat.name = 'Orthanc_1to1_GothicWindowGlass';
  mat.lights = false;
  const mottle = mx_noise_float(positionWorld.mul(3.2)).mul(.18).add(.92);
  const gradient = smoothstep(.08, 1.72, uv().y);
  const angled = smoothstep(2.97, 3.22, abs(positionWorld.x));
  const glazedBand = float(1).sub(smoothstep(.78, 1.27, uv().y).mul(.94));
  const glass = mix(color(0x809897), color(0xa1bbbe), gradient).mul(mottle).mul(windowGlowU).mul(glazedBand)
    .mul(float(1).sub(angled.mul(.81)));
  const cell = abs(fract(uv().div(vec2(.173, .185)).add(vec2(.5, 0))).sub(.5));
  const diamond = smoothstep(.025, .095, abs(cell.x.add(cell.y).sub(.50)));
  const ring = smoothstep(.020, .074, abs(length(cell).sub(.292)));
  mat.colorNode = mix(color(0x0b181b), glass, diamond.mul(ring));
  return mat;
}

/**
 * When the camera looks back in from the balcony, only the distant cool
 * reflections are legible through the opening. Reuse the room stone at the
 * depth of the inner arch, with the silhouette supplied by the real soffit.
 */
function createBalconyArchBlackoutMaterial(ledgeY, stone, nightU) {
  const mat = new THREE.MeshBasicNodeMaterial();
  mat.name = 'Orthanc_1to1_BalconyArchBlackout';
  mat.lights = false;
  const h = positionWorld.y.sub(ledgeY);
  // Sample the back wall along the sightline. A bright repeated stripe
  // pattern on the plane here made it look like a grille across the arch.
  const ray = normalize(positionWorld.sub(cameraPosition));
  const wall = vec2(positionWorld.x, h).add(ray.xy.div(max(.35, ray.z.negate())).mul(1.4));
  const grain = mx_noise_float(vec3(wall.mul(vec2(6.4, 3.5)), .36));
  const uvStone = wall.mul(vec2(.46, .33)).add(vec2(.027, .058).mul(grain));
  const vein = stone ? texture(stone, uvStone).g : float(.02);
  const flake = smoothstep(.048, .19, vein.add(grain.mul(.058)));
  const mist = mix(color(0x101e24), color(0x314854), smoothstep(.15, 2.6, h));
  const mottled = mist.mul(grain.mul(.19).add(.94)).add(color(0x5b7881).mul(flake));
  const night = nightU ? float(1).sub(nightU.mul(.62)) : float(1);
  mat.colorNode = mottled.mul(night);
  return mat;
}

/** Warm translucent melted beeswax pillar candles with subtle wick-top subsurface scatter. */
function createCandleWaxMaterial(candleGlowU) {
  const mat = new THREE.MeshPhysicalNodeMaterial();
  mat.name = 'Orthanc_1to1_CandleWax';
  mat.color.setHex(0x9c8f74);
  mat.roughness = 0.56;
  mat.metalness = 0.0;
  mat.clearcoat = 0.10;
  mat.clearcoatRoughness = 0.44;
  mat.sheen = 0.16;
  mat.sheenColor = new THREE.Color(0xd8b882);
  mat.sheenRoughness = 0.68;

  // UV.y = 0 at base, 1 at top near flame -> restrained warm subsurface top-glow (never blazing white behind Saruman!)
  const topHeat = smoothstep(0.42, 1.0, uv().y);
  mat.emissiveNode = mix(color(0x3a1c06), color(0xd88834), topHeat).mul(topHeat).mul(candleGlowU).mul(0.34);
  return mat;
}

/** Live GPU-animated flickering warm antique-amber teardrop candle flames (softly tone-mapped, zero white glare!). */
function createCandleFlameMaterial(timeU, candleGlowU) {
  const mat = new THREE.MeshBasicNodeMaterial();
  mat.name = 'Orthanc_1to1_CandleFlames';
  mat.lights = false;
  mat.toneMapped = true;

  const phase = uv().x.mul(31.4159);
  const h01 = uv().y;

  // Live organic flame sway & height flicker driven strictly in TSL vertex positionNode
  const tFast = timeU.mul(8.5).add(phase);
  const tSlow = timeU.mul(3.7).add(phase.mul(1.7));
  const swayX = sin(tFast).mul(0.0055).add(sin(tSlow).mul(0.0035)).mul(h01);
  const swayZ = cos(tFast.mul(0.88)).mul(0.0045).mul(h01);
  const stretchY = sin(tFast.mul(1.35)).mul(0.011).mul(h01);
  mat.positionNode = positionLocal.add(vec3(swayX, stretchY, swayZ));

  // Soft warm antique candle core -> amber body -> deep ember tip (zero blown-out white glare in Shot 1a!)
  const flick = sin(tFast.mul(1.2)).mul(0.09).add(cos(tSlow.mul(2.1)).mul(0.06)).add(0.95);
  const coreCol = mix(color(0xfff8d4), color(0xffdf9e), smoothstep(0.18, 0.65, h01));
  const flameRgb = mix(coreCol, color(0xeaa76a), smoothstep(0.65, 1.0, h01));
  mat.colorNode = flameRgb.mul(flick).mul(candleGlowU).mul(2.4);

  return mat;
}

/**
 * Vertex-colored carved obsidian, dark oak, weathered leather grimoires, aged parchment &
 * burnished antique brass material for the alchemy table & Saruman's Grand Library Wing.
 * Automatically boosts metalness & lowers roughness on warm gilded-ochre / brass vertex colors!
 */
function createAlchemyStoneWoodMaterial() {
  const mat = new THREE.MeshPhysicalNodeMaterial();
  mat.name = 'Orthanc_1to1_AlchemyStoneWood';
  mat.color.setHex(0xffffff);
  mat.vertexColors = true;
  mat.roughness = 0.64;
  mat.metalness = 0.16;
  mat.clearcoat = 0.18;
  mat.clearcoatRoughness = 0.42;
  mat.envMapIntensity = 0.85;

  const vc = vertexColor();
  const grain = clamp(mx_noise_float(positionWorld.mul(16.0)).mul(0.5).add(0.5), 0.0, 1.0);
  // Detect burnished antique brass & gilded spine accents (warm ochre: high R & G, much lower B)
  const brassMask = smoothstep(0.12, 0.34, vc.r.sub(vc.b)).mul(smoothstep(0.06, 0.24, vc.g.sub(vc.b)));
  mat.metalnessNode = mix(float(0.14), float(0.86), brassMask);
  mat.roughnessNode = mix(mix(float(0.56), float(0.74), grain), float(0.28), brassMask);
  return mat;
}

/** Translucent hand-blown greenish-cyan alchemical glassware material. */
function createAlchemyGlassMaterial() {
  const mat = new THREE.MeshPhysicalNodeMaterial();
  mat.name = 'Orthanc_1to1_AlchemyGlass';
  mat.color.setHex(0xa8ccd6);
  mat.roughness = 0.08;
  mat.metalness = 0.05;
  mat.clearcoat = 1.0;
  mat.clearcoatRoughness = 0.05;
  mat.ior = 1.50;
  mat.transparent = true;
  mat.opacity = 0.46;
  mat.depthWrite = false;
  mat.envMapIntensity = 0.65;
  return mat;
}

// =====================================================================
// MAIN EXPORT: buildOrthancChamber1to1
// =====================================================================

export function palantirCenter(ledgeY = 33.0, faceZ = 22.99) {
  return [0, ledgeY + 1.15, faceZ - 4.65];
}

/**
 * @param {object} [options]
 * @param {object} [options.clock]
 * @param {import('three').Texture | null} [options.obsidianAlb]
 * @param {import('three').Texture | null} [options.obsidianNrm]
 * @param {number} [options.ledgeY]
 * @param {number} [options.faceZ]
 * @param {Record<string, unknown> | null} [options.ENV_U]
 */
export function buildOrthancChamber1to1({
  clock,
  obsidianAlb = null,
  obsidianNrm = null,
  ledgeY = 33.0,
  faceZ = 22.99,
  ENV_U = null,
} = {}) {
  const group = new THREE.Group();
  group.name = 'Orthanc_Chamber_1to1';

  const ownsClock = !clock;
  const timeU = clock || uniform(0.0);
  const inChamberU = uniform(1.0);
  const windowGlowU = uniform(0.88);
  const candleGlowU = uniform(1.0);

  const palantirPos = palantirCenter(ledgeY, faceZ);
  const [tableX, , tableZ] = palantirPos;

  // Merge all copies of a prop material before submitting them.
  const ironGeos = [];
  const balconyDoorGeos = [];
  const windowGlassGeos = [];
  const stoneWoodGeos = [];
  const alchemyGlassGeos = [];
  const waxGeos = [];
  const flameGeos = [];

  // Chamber shell, clustered piers and balcony arch.
  const wallsGeo = buildObsidianChamberArchitecture(ledgeY, faceZ);
  const wallsMat = createFlutedObsidianMaterial(obsidianAlb, obsidianNrm, inChamberU, faceZ, ledgeY, ENV_U?.nightU);
  const wallsMesh = new THREE.Mesh(wallsGeo, wallsMat);
  wallsMesh.name = 'Orthanc_FlutedObsidianWalls';
  wallsMesh.castShadow = false;
  wallsMesh.receiveShadow = true;
  wallsMesh.frustumCulled = false;
  group.add(wallsMesh);

  // 1B. Saruman's Grand Fluted-Obsidian Library Corridor & Study Wing (z = faceZ - 12.8 .. faceZ - 21.8)
  //     Reuses wallsMat (only +1 draw call inside!) and hides completely outside (0ms exterior GPU cost!)
  const corridorWallsGeo = buildLibraryCorridorArchitecture(ledgeY, faceZ);
  const corridorWallsMesh = new THREE.Mesh(corridorWallsGeo, wallsMat);
  corridorWallsMesh.name = 'Orthanc_LibraryCorridorObsidian';
  corridorWallsMesh.castShadow = false;
  corridorWallsMesh.receiveShadow = true;
  corridorWallsMesh.frustumCulled = false;
  group.add(corridorWallsMesh);

  // The railing and its corner returns share the stone material.
  const parapetGeo = buildBalconyParapetAndClaws(ledgeY, faceZ);
  const parapetMesh = new THREE.Mesh(parapetGeo, wallsMat);
  parapetMesh.name = 'Orthanc_BalconyParapet';
  parapetMesh.castShadow = false;
  parapetMesh.receiveShadow = true;
  parapetMesh.frustumCulled = false;
  group.add(parapetMesh);

  // 2. Polished Black Obsidian Chamber & Library Corridor Floor with Octagonal Star & Runner Inlay
  const floorGeo = buildObsidianChamberFloor(ledgeY, faceZ);
  const floorMat = createObsidianFloorMaterial(obsidianNrm, tableX, tableZ, inChamberU, faceZ, ENV_U?.nightU);
  const floorMesh = new THREE.Mesh(floorGeo, floorMat);
  floorMesh.name = 'Orthanc_ObsidianFloor';
  floorMesh.castShadow = false;
  floorMesh.receiveShadow = true;
  floorMesh.frustumCulled = false;
  group.add(floorMesh);

  // 3. Iconic 8-Pointed Notched-Star Glossy Obsidian Palantír Table + Fluted 4-Buttress Pedestal
  const tableGeo = buildPalantirStarTable(tableX, ledgeY, tableZ);
  const tableMat = createStarTableMaterial(obsidianNrm, tableX, tableZ, inChamberU, ledgeY);
  const tableMesh = new THREE.Mesh(tableGeo, tableMat);
  tableMesh.name = 'Orthanc_PalantirStarTable';
  tableMesh.castShadow = false;
  tableMesh.receiveShadow = true;
  tableMesh.frustumCulled = false;
  group.add(tableMesh);

  // 4. Live Animated Swirling Palantír Orb (0.38m diameter, 48x32 sphere nestled in table dish)
  const palantirGeo = new THREE.SphereGeometry(0.19, 48, 32);
  const palantirMat = createSwirlingPalantirMaterial(timeU, inChamberU);
  const palantirMesh = new THREE.Mesh(palantirGeo, palantirMat);
  palantirMesh.name = 'Orthanc_PalantirOrb';
  palantirMesh.position.set(palantirPos[0], palantirPos[1], palantirPos[2]);
  palantirMesh.castShadow = false;
  palantirMesh.receiveShadow = false;
  palantirMesh.frustumCulled = false;
  group.add(palantirMesh);

  // Glazed sidelights, rear bays and angled corner windows.
  for (const side of [-1, 1]) {
    addGothicLatticeWindow(side * 1.35, ledgeY, faceZ - 12.80, 0, ironGeos, windowGlassGeos, .84);
  }
  // Set the glazing in front of the corridor returns, leaving room for
  // the recess of the glass behind the leadwork.
  addGothicLatticeWindow(-2.45, ledgeY, faceZ - 12.68, 0.0, ironGeos, windowGlassGeos, 1.16);
  addGothicLatticeWindow(2.45, ledgeY, faceZ - 12.68, 0.0, ironGeos, windowGlassGeos, 1.16);
  addGothicLatticeWindow(-3.65, ledgeY, faceZ - 11.45, 0.78, ironGeos, windowGlassGeos, 1.44);
  addGothicLatticeWindow(3.65, ledgeY, faceZ - 11.45, -0.78, ironGeos, windowGlassGeos, 1.44);

  // 6. 4 Tall Wrought-Iron 5-Arm Curved Gothic Floor Candelabras (f_13.jpg background!)
  //    Framing the central corridor archway & silhouetted in front of the glowing Gothic lattice windows
  addGothicCandelabra5Arm(2.02, ledgeY, faceZ - 11.24, -0.18, ironGeos, waxGeos, flameGeos, 1);
  addGothicCandelabra5Arm(3.05, ledgeY, faceZ - 10.68, -0.72, ironGeos, waxGeos, flameGeos, 2);
  addGothicCandelabra5Arm(-1.86, ledgeY, faceZ - 11.85, .26, ironGeos, waxGeos, flameGeos, 3);
  addGothicCandelabra5Arm(-1.13, ledgeY, faceZ - 11.74, -.32, ironGeos, waxGeos, flameGeos, 4);

  // 7. 2 Hanging Openwork Forged-Iron Armillary Sphere Chandeliers Overhead (f_15.jpg top!)
  //    Positioned to frame the balcony doorway in Shot 1b's upper-left & top-center
  addArmillaryChandelier(-1.72, ledgeY + 3.22, faceZ - 1.75, ledgeY + 10.4, ironGeos, waxGeos, flameGeos, 11);
  addArmillaryChandelier(1.72, ledgeY + 3.22, faceZ - 1.75, ledgeY + 10.4, ironGeos, waxGeos, flameGeos, 12);

  // 8. Compact Rear Alchemy / Gunpowder Table tucked cleanly under the right rear Gothic window
  addRearAlchemyTable(2.46, ledgeY, faceZ - 12.16, stoneWoodGeos, alchemyGlassGeos, ironGeos, waxGeos, flameGeos);

  // 8B. Saruman's Grand Library Corridor Furnishings (0 extra draw calls — merged into existing buckets!)
  //     - 6 tall carved obsidian & dark-oak wizard bookcases (x = ±2.85, h = 4.6m) packed with grimoires & scrolls
  //     - Central Wizard Reading Lectern & Brass Astrolabe Orrery at z = faceZ - 19.6
  //     - 2 wrought-iron wall-sconce candelabra brackets flanking the study wing with flickering candles
  addCorridorLibraryBookcases(ledgeY, faceZ, stoneWoodGeos, ironGeos);
  addWizardLecternAndAstrolabeOrrery(0.0, ledgeY, faceZ - 19.6, stoneWoodGeos, ironGeos, alchemyGlassGeos, waxGeos, flameGeos);
  addCorridorWallSconce(-2.82, ledgeY + 2.25, faceZ - 18.25, 1, ironGeos, waxGeos, flameGeos, 21);
  addCorridorWallSconce(2.82, ledgeY + 2.25, faceZ - 18.25, -1, ironGeos, waxGeos, flameGeos, 22);

  // Open, carved iron doors.
  addOpenGothicBalconyDoors(ledgeY, faceZ, balconyDoorGeos);

  // --- Finalize Merged Prop Meshes ---
  const ironMat = createWroughtIronMaterial(inChamberU, faceZ);
  const interiorIronMesh = new THREE.Mesh(mergeGeos(ironGeos), ironMat);
  interiorIronMesh.name = 'Orthanc_InteriorWroughtIron';
  interiorIronMesh.castShadow = false;
  interiorIronMesh.receiveShadow = true;
  interiorIronMesh.frustumCulled = false;
  group.add(interiorIronMesh);

  const balconyDoorsMesh = new THREE.Mesh(mergeGeos(balconyDoorGeos), ironMat);
  balconyDoorsMesh.name = 'Orthanc_BalconyDoors';
  balconyDoorsMesh.castShadow = false;
  balconyDoorsMesh.receiveShadow = true;
  balconyDoorsMesh.frustumCulled = false;
  group.add(balconyDoorsMesh);

  // The distant interior takes over once the camera is clear of the arch.
  const blackoutGeo = new THREE.PlaneGeometry(2.4, 4.0);
  blackoutGeo.translate(0, ledgeY + 1.95, faceZ - 0.34);
  const blackoutMesh = new THREE.Mesh(blackoutGeo, createBalconyArchBlackoutMaterial(ledgeY, obsidianAlb, ENV_U?.nightU));
  blackoutMesh.name = 'Orthanc_BalconyArchBlackout';
  blackoutMesh.castShadow = false;
  blackoutMesh.receiveShadow = false;
  blackoutMesh.frustumCulled = false;
  blackoutMesh.visible = false;
  group.add(blackoutMesh);

  const windowGlassMesh = new THREE.Mesh(mergeGeos(windowGlassGeos), createGothicWindowGlassMaterial(windowGlowU));
  windowGlassMesh.name = 'Orthanc_GothicWindowGlass';
  windowGlassMesh.castShadow = false;
  windowGlassMesh.receiveShadow = false;
  windowGlassMesh.frustumCulled = false;
  group.add(windowGlassMesh);

  const alchemyMesh = new THREE.Mesh(mergeGeos(stoneWoodGeos, { keepColor: true }), createAlchemyStoneWoodMaterial());
  alchemyMesh.name = 'Orthanc_AlchemyStoneAndWood';
  alchemyMesh.castShadow = false;
  alchemyMesh.receiveShadow = true;
  alchemyMesh.frustumCulled = false;
  group.add(alchemyMesh);

  const alchemyGlassMesh = new THREE.Mesh(mergeGeos(alchemyGlassGeos), createAlchemyGlassMaterial());
  alchemyGlassMesh.name = 'Orthanc_AlchemyGlassware';
  alchemyGlassMesh.castShadow = false;
  alchemyGlassMesh.receiveShadow = false;
  alchemyGlassMesh.frustumCulled = false;
  group.add(alchemyGlassMesh);

  const waxMesh = new THREE.Mesh(mergeGeos(waxGeos), createCandleWaxMaterial(candleGlowU));
  waxMesh.name = 'Orthanc_CandleWax';
  waxMesh.castShadow = false;
  waxMesh.receiveShadow = true;
  waxMesh.frustumCulled = false;
  group.add(waxMesh);

  const flameMesh = new THREE.Mesh(mergeGeos(flameGeos), createCandleFlameMaterial(timeU, candleGlowU));
  flameMesh.name = 'Orthanc_CandleFlames';
  flameMesh.castShadow = false;
  flameMesh.receiveShadow = false;
  flameMesh.frustumCulled = false;
  group.add(flameMesh);

  // Retain lights that land on props. The stone models its own reflections.
  const tableSheenLight = new THREE.SpotLight(0x4b8ca4, 3.2, 7.2, 0.56, 0.92, 2.1);
  tableSheenLight.position.set(-1.35, ledgeY + 2.65, faceZ - 7.85);
  tableSheenLight.target.position.set(tableX, ledgeY + 1.00, tableZ);
  group.add(tableSheenLight, tableSheenLight.target);

  // 3. Tightly attenuated warm candle pools near rear candelabras & hanging armillary chandeliers
  //    (pulled cleanly back from the balcony doorway so Shot 1c-mid has ZERO orange doorway edge glow!)
  const candelabraPool = new THREE.PointLight(0xffa94a, 5.5, 4.8, 2.1);
  candelabraPool.position.set(1.85, ledgeY + 2.55, faceZ - 11.2);
  group.add(candelabraPool);

  const chandelierPool = new THREE.PointLight(0xdca468, 2.2, 3.6, 2.3);
  chandelierPool.position.set(0.0, ledgeY + 3.40, faceZ - 2.75);
  group.add(chandelierPool);

  const corridorStudyPool = new THREE.PointLight(0x8c643e, 0.9, 5.2, 2.3);
  corridorStudyPool.position.set(-1.85, ledgeY + 2.25, faceZ - 19.4);
  group.add(corridorStudyPool);

  // Interior-only meshes toggled off completely when outside on the balcony (inChamberWeight < 0.2)
  // Includes ALL new library corridor architecture & furnishings -> 0ms exterior GPU cost!
  const interiorOnlyMeshes = [
    corridorWallsMesh,
    floorMesh,
    tableMesh,
    palantirMesh,
    interiorIronMesh,
    windowGlassMesh,
    alchemyMesh,
    alchemyGlassMesh,
    waxMesh,
    flameMesh,
  ];

  // Fade the prop lights, then exchange the hidden interior for the dim
  // stone seen behind the actors from the exterior camera.
  function update(t = 0, envT = t, inChamberWeight = 1.0) {
    const liveT = envT ?? t ?? 0;
    if (ownsClock) timeU.value = liveT;

    const w = clampNum(inChamberWeight ?? 1.0, 0.0, 1.0);
    const night = ENV_U?.nightU ? clampNum(ENV_U.nightU.value, 0.0, 1.0) : 0.0;

    const showInterior = w >= 0.20;
    blackoutMesh.visible = !showInterior;
    for (let i = 0; i < interiorOnlyMeshes.length; i++) {
      interiorOnlyMeshes[i].visible = showInterior;
    }

    // Smoothly ramp chamber energy to 0.0 once inChamberWeight drops below 0.20 (balcony shots!)
    // so every interior light and window emissive sits at <= 0.02 pitch-dark shadow!
    const wRamp = clampNum((w - 0.20) / 0.80, 0.0, 1.0);
    const chamberS = wRamp * wRamp * (3.0 - 2.0 * wRamp);

    inChamberU.value = chamberS;

    const dayWindowMul = 1.0 - night * 0.52;
    windowGlowU.value = (0.02 + 0.60 * chamberS) * dayWindowMul;

    // Blend the candle and study pools through the moving camera handoff.
    const u = clampNum((t - 3.6) / 1.2, 0, 1);
    const reveal = u * u * (3 - 2 * u);
    const shot1aSoften = .68 + .18 * reveal;
    const candleNightBoost = (1.0 + night * 0.25) * shot1aSoften;
    candleGlowU.value = 0.02 + (candleNightBoost - 0.02) * chamberS;

    const flickA = 0.91 + 0.06 * Math.sin(liveT * 9.7) + 0.03 * Math.cos(liveT * 17.3);
    const flickB = 0.91 + 0.05 * Math.cos(liveT * 11.3 + 1.2) + 0.04 * Math.sin(liveT * 19.1);

    const floorLvl = showInterior ? 0.02 : 0.0;
    const tablePeak = 1.6 * (1.0 - night * 0.30);
    const candPeak = (1.5 + reveal) * flickA * candleNightBoost;
    const chandPeak = 2.2 * flickB * candleNightBoost;
    const studyPeak = (0.45 + 0.55 * reveal) * flickB * candleNightBoost;

    tableSheenLight.intensity = floorLvl + (tablePeak - floorLvl) * chamberS;
    candelabraPool.intensity = floorLvl + (candPeak - floorLvl) * chamberS;
    chandelierPool.intensity = floorLvl + (chandPeak - floorLvl) * chamberS;
    corridorStudyPool.intensity = floorLvl + (studyPeak - floorLvl) * chamberS;
  }

  // Initialize deterministic default state
  update(0, 0, 1.0);

  return {
    group,
    palantirPos,
    update,
  };
}
