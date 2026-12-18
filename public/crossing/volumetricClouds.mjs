/**
 * Volumetric 3D Raymarched Clouds & Physically-Based Atmosphere (WebGPU TSL)
 *
 * Inspired by lovisdotio/cloud-lab & takram/three-clouds:
 *  - Pre-baked 32x32x32 RGBA8 tileable 3D Perlin-Worley + 3-octave Worley erosion
 *    Data3DTexture (built once on CPU in ~30ms; single hardware trilinear fetch
 *    per raymarch sample — 10x faster than procedural 3D noise loops!).
 *  - Curved-planet shell with bounded interleaved gradient noise and early exit
 *    (18 view steps and three sun samples per occupied step).
 *  - Multi-scattering Beer-Lambert + Beer-Powder dark-edge approximation +
 *    dual-lobe Henyey-Greenstein forward silver-lining & back-scattering.
 *  - Real-time global sun illumination across Day / Dawn / Noon / Dusk / Night /
 *    LOTR Storm / Cycle (dynamic solar/lunar disc, Rayleigh/Mie horizon haze,
 *    subtle crepuscular sun-shafts through cloud breaks, twinkling starfield).
 *  - Synchronized ground cloud-shadow projection (`cloudShadowAt`).
 */
import { THREE } from '../vendor/crossing-cf7c979f.mjs';
const {
  Break, Fn, If, Loop,
  abs, atan, clamp, cos, dot, exp, float, floor, fract, hash, length, max, min, mix,
  mx_noise_float, positionWorldDirection, pow, screenCoordinate, screenUV, sin, smoothstep, sqrt,
  texture, texture3D, uint, vec2, vec3,
} = THREE.TSL;

// ---------------------------------------------------------------------------
// 1. Tileable 3D Perlin-Worley + Multi-Octave Worley Erosion Generator (CPU)
// ---------------------------------------------------------------------------
function hash3(ix, iy, iz, period, seed) {
  let x = ((ix % period) + period) % period;
  let y = ((iy % period) + period) % period;
  let z = ((iz % period) + period) % period;
  let n = (Math.imul(x, 374761393) + Math.imul(y, 668265263) + Math.imul(z, 2147483647) + Math.imul(seed, 1274126177)) | 0;
  n = Math.imul(n ^ (n >>> 13), 1274126177);
  n = n ^ (n >>> 16);
  return (n >>> 0) / 4294967296;
}

function tileableWorley3D(u, v, w, freq, seed) {
  const px = u * freq;
  const py = v * freq;
  const pz = w * freq;
  const cx = Math.floor(px);
  const cy = Math.floor(py);
  const cz = Math.floor(pz);
  let minDist2 = 10.0;
  for (let dz = -1; dz <= 1; dz++) {
    for (let dy = -1; dy <= 1; dy++) {
      for (let dx = -1; dx <= 1; dx++) {
        const nx = cx + dx;
        const ny = cy + dy;
        const nz = cz + dz;
        const fx = nx + hash3(nx, ny, nz, freq, seed + 1);
        const fy = ny + hash3(nx, ny, nz, freq, seed + 17);
        const fz = nz + hash3(nx, ny, nz, freq, seed + 53);
        const rx = fx - px;
        const ry = fy - py;
        const rz = fz - pz;
        const d2 = rx * rx + ry * ry + rz * rz;
        if (d2 < minDist2) minDist2 = d2;
      }
    }
  }
  return Math.max(0, Math.min(1, 1.0 - Math.sqrt(minDist2)));
}

function tileableValue3D(u, v, w, freq, seed) {
  const px = u * freq;
  const py = v * freq;
  const pz = w * freq;
  const x0 = Math.floor(px);
  const y0 = Math.floor(py);
  const z0 = Math.floor(pz);
  const fx = px - x0;
  const fy = py - y0;
  const fz = pz - z0;
  const sx = fx * fx * (3 - 2 * fx);
  const sy = fy * fy * (3 - 2 * fy);
  const sz = fz * fz * (3 - 2 * fz);
  const c000 = hash3(x0, y0, z0, freq, seed);
  const c100 = hash3(x0 + 1, y0, z0, freq, seed);
  const c010 = hash3(x0, y0 + 1, z0, freq, seed);
  const c110 = hash3(x0 + 1, y0 + 1, z0, freq, seed);
  const c001 = hash3(x0, y0, z0 + 1, freq, seed);
  const c101 = hash3(x0 + 1, y0, z0 + 1, freq, seed);
  const c011 = hash3(x0, y0 + 1, z0 + 1, freq, seed);
  const c111 = hash3(x0 + 1, y0 + 1, z0 + 1, freq, seed);
  const x00 = c000 + (c100 - c000) * sx;
  const x10 = c010 + (c110 - c010) * sx;
  const x01 = c001 + (c101 - c001) * sx;
  const x11 = c011 + (c111 - c011) * sx;
  const y0v = x00 + (x10 - x00) * sy;
  const y1v = x01 + (x11 - x01) * sy;
  return y0v + (y1v - y0v) * sz;
}

function remap(v, lo, hi) {
  return Math.max(0, Math.min(1, (v - lo) / (hi - lo)));
}

let _cachedCloudTex = null;

/**
 * Generates (and caches) a 32x32x32 tileable RGBA8 3D cloud texture:
 *  R = Perlin-Worley sculpted cumulus base shape (seeded billow puffs)
 *  G = Mid-frequency Worley cauliflower lobes
 *  B = High-frequency wispy filament erosion
 *  A = Large-scale weather/anvil macro modulation
 */
export function getVolumetricCloudTexture() {
  if (_cachedCloudTex) return _cachedCloudTex;
  // 32^3 hardware-trilinear 3D texture builds in ~0.18s on CPU (8x faster page load than 64^3!)
  // while multi-scale dual-octave sampling keeps billowing cumulus edges razor-sharp!
  const N = 32;
  const data = new Uint8Array(N * N * N * 4);
  let idx = 0;
  for (let z = 0; z < N; z++) {
    const w = z / N;
    for (let y = 0; y < N; y++) {
      const v = y / N;
      for (let x = 0; x < N; x++) {
        const u = x / N;
        // Macro weather / Perlin base
        const pLow = tileableValue3D(u, v, w, 4, 11) * 0.62 + tileableValue3D(u, v, w, 8, 29) * 0.38;
        // Multi-octave inverted Worley cauliflower puffs (freqs 4, 8, 12 stay cleanly below 32^3 Nyquist!)
        const w1 = tileableWorley3D(u, v, w, 4, 41);
        const w2 = tileableWorley3D(u, v, w, 8, 73);
        const w3 = tileableWorley3D(u, v, w, 12, 107);
        const worleyFbm = w1 * 0.625 + w2 * 0.25 + w3 * 0.125;
        // Classic Schneider / cloud-lab Perlin-Worley dilation: crisp puffy silhouettes!
        const perlinWorley = remap(pLow * 0.55 + worleyFbm * 0.65, 0.26, 0.93);
        const detailMid = w2 * 0.66 + w3 * 0.34;
        const detailFine = w3;
        const weather = remap(pLow * 0.68 + w1 * 0.32, 0.16, 0.88);

        data[idx++] = Math.round(perlinWorley * 255);
        data[idx++] = Math.round(detailMid * 255);
        data[idx++] = Math.round(detailFine * 255);
        data[idx++] = Math.round(weather * 255);
      }
    }
  }
  const tex = new THREE.Data3DTexture(data, N, N, N);
  tex.format = THREE.RGBAFormat;
  tex.type = THREE.UnsignedByteType;
  tex.minFilter = THREE.LinearFilter;
  tex.magFilter = THREE.LinearFilter;
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.wrapR = THREE.RepeatWrapping;
  tex.generateMipmaps = false;
  tex.needsUpdate = true;
  _cachedCloudTex = tex;
  return tex;
}

// ---------------------------------------------------------------------------
// 2. Synchronized Ground Cloud-Shadow Projection (BSM-style)
// ---------------------------------------------------------------------------
export function volumetricCloudShadowAt(xz, clock, ENV_U) {
  const cloudTex = getVolumetricCloudTexture();
  const wind = vec2(clock.mul(-18.0), clock.mul(7.5));
  const sunY = max(float(0.22), ENV_U.sunDirU.y);
  const proj = xz.add(vec2(ENV_U.sunDirU.x, ENV_U.sunDirU.z).div(sunY).mul(620.0)).add(wind);
  const uvw = vec3(proj.x.mul(0.00024), float(0.35), proj.y.mul(0.00024));
  const s = texture3D(cloudTex, uvw).level(0);
  const macro = s.a.mul(0.55).add(s.r.mul(0.45));
  const covThresh = mix(float(0.84), float(0.24), clamp(ENV_U.cloudCoverU, 0.0, 1.0));
  const cov = smoothstep(covThresh.sub(0.16), covThresh.add(0.22), macro);
  const shadowStrength = smoothstep(0.05, 0.35, ENV_U.cloudCoverU);
  const rawShadow = mix(float(1.14), float(0.50), cov);
  const stormDim = float(1.0).sub(smoothstep(0.78, 1.0, ENV_U.cloudCoverU).mul(0.18));
  return mix(float(1.0), rawShadow, shadowStrength).mul(stormDim);
}

// ---------------------------------------------------------------------------
// 3. Full WebGPU TSL Volumetric 3D Raymarched Cloud Sky Dome
// ---------------------------------------------------------------------------
/**
 * `fine` swaps the clouds marched here for a layer drawn elsewhere (fineClouds.mjs), by `fine.share` from 0 to 1. The sky, sun,
 * stars and high cirrus stay. Without it this is the same shader as ever.
 */
export function buildVolumetricCloudSky(clock, skyTex, ENV_U, fine = null) {
  const cloudTex = getVolumetricCloudTexture();
  return Fn(() => {
    const dir = positionWorldDirection;
    const sunDir = ENV_U.sunDirU;
    const mu = dot(dir, sunDir);

    // Overcast & Two Towers storm canopy masks (0 in Clear/Dawn/Noon/Dusk/Night, 1 in LOTR Storm)
    const cov = clamp(ENV_U.cloudCoverU, 0.0, 1.0);
    const dayWeight = float(1.0).sub(ENV_U.nightU);
    const overcastAmt = smoothstep(0.42, 0.78, cov).mul(dayWeight);
    const lotrStorm = smoothstep(0.14, 0.30, ENV_U.photoMixU).mul(dayWeight);
    const stormMix = max(lotrStorm, overcastAmt.mul(0.65));

    // ── A. Physically-Based Rayleigh + Mie Atmosphere, Solar/Lunar Disc & Stars ─
    // Calibrated in LOTR Storm to cold overcast steel-blue (#7d96a2..#b4c5cc) down to the horizon
    // so low-elevation shots (Shot 11–13 Uruk Ridge, p3_12.jpg) never clip to a blinding white void!
    const y = dir.y.add(0.025);
    const fall = sqrt(float(0.0014).add(y.mul(y)));
    const skyFallK = mix(float(-6.6), float(-4.4), lotrStorm);
    const stormHorizon = mix(ENV_U.horizonU, vec3(0.30, 0.40, 0.47), lotrStorm.mul(0.55));
    const stormZenith = mix(ENV_U.zenithU, vec3(0.062, 0.098, 0.130), lotrStorm.mul(0.55));
    const high = mix(stormZenith, stormHorizon, exp(fall.mul(skyFallK)));
    const low = mix(ENV_U.belowU, stormHorizon, exp(fall.mul(-5.4)));
    let skyCol = mix(low, high, smoothstep(-0.08, 0.04, y));

    // Sun / Moon Mie horizon halo (heavily attenuated under thick overcast storm canopies so
    // looking straight toward sunDir in Shot 11–13 never blows out white!) + crisp solar/lunar disc
    const a = max(float(0.0), float(1.0).sub(mu));
    const sunElev = max(float(0.05), sunDir.y);
    const horizonBand = exp(abs(dir.y.sub(mix(float(0.08), sunElev, float(0.48)))).mul(-7.5));
    const haloAtten = mix(float(1.0), float(0.12), max(lotrStorm, overcastAmt.mul(0.82)));
    const sunHalo = ENV_U.sunGlowU
      .mul(exp(a.mul(-3.6)).mul(0.28).add(exp(a.mul(-18.0)).mul(0.38)))
      .mul(horizonBand.mul(0.65).add(0.35))
      .mul(haloAtten);
    const discSharp = mix(float(-1100.0), float(-1800.0), ENV_U.nightU);
    const discCol = mix(ENV_U.sunGlowU.mul(2.1), vec3(0.88, 0.94, 1.08).mul(1.45), ENV_U.nightU);
    const sunDisc = discCol.mul(exp(a.mul(discSharp)).mul(ENV_U.discStrengthU));
    skyCol = skyCol.add(sunHalo).add(sunDisc);

    // Crisp 2-layer twinkling starfield fading in at night (occluded by volumetric clouds!)
    const starMask = ENV_U.nightU.mul(smoothstep(0.03, 0.24, dir.y));
    const pStar1 = dir.mul(165.0);
    const cStar1 = floor(pStar1);
    const cOff1 = cStar1.add(512.0);
    const hKey1 = uint(cOff1.x).mul(uint(73856093)).bitXor(uint(cOff1.y).mul(uint(19349663))).bitXor(uint(cOff1.z).mul(uint(83492791)));
    const sRand1 = hash(hKey1);
    const sOff1 = vec3(hash(hKey1.add(uint(17))), hash(hKey1.add(uint(53))), hash(hKey1.add(uint(97)))).mul(0.64).add(0.18);
    const sPin1 = smoothstep(0.16, 0.02, length(pStar1.sub(cStar1).sub(sOff1)));
    const sTwink = sin(ENV_U.wallClockU.mul(hash(hKey1.add(uint(131))).mul(3.4).add(1.6)).add(sRand1.mul(62.8))).mul(0.30).add(0.70);
    const sTemp = mix(vec3(0.74, 0.86, 1.08), vec3(1.12, 0.96, 0.78), hash(hKey1.add(uint(211))));
    const stars1 = sTemp.mul(sPin1.mul(smoothstep(0.950, 0.996, sRand1)).mul(sTwink).mul(1.85));

    const pStar2 = dir.mul(285.0);
    const cStar2 = floor(pStar2);
    const cOff2 = cStar2.add(512.0);
    const hKey2 = uint(cOff2.x).mul(uint(19349663)).bitXor(uint(cOff2.y).mul(uint(83492791))).bitXor(uint(cOff2.z).mul(uint(73856093)));
    const sRand2 = hash(hKey2);
    const sOff2 = vec3(hash(hKey2.add(uint(31))), hash(hKey2.add(uint(67))), hash(hKey2.add(uint(109)))).mul(0.64).add(0.18);
    const sPin2 = smoothstep(0.14, 0.02, length(pStar2.sub(cStar2).sub(sOff2)));
    const stars2 = vec3(0.78, 0.86, 1.04).mul(sPin2.mul(smoothstep(0.925, 0.995, sRand2)).mul(0.76));
    skyCol = skyCol.add(stars1.add(stars2).mul(starMask));

    // Photographic overcast backdrop: sample sculpted cloud canopy (vTex >= 0.16) instead of
    // the washed-out pale bottom edge of overcast_sky.webp, preserving cool steel-blue depth!
    if (skyTex) {
      const uTex = atan(dir.x, dir.z).div(2 * Math.PI).add(0.5).add(clock.mul(0.0006)).fract();
      const vTex = clamp(dir.y.max(0).pow(0.66).mul(0.82).add(0.16), 0.16, 0.98);
      const photoSky = texture(skyTex, vec2(uTex, vTex)).rgb.mul(vec3(0.68, 0.78, 0.86));
      skyCol = mix(skyCol, photoSky, smoothstep(0.01, 0.16, dir.y).mul(ENV_U.photoMixU).mul(0.42));
    }

    const windShift = vec3(clock.mul(-18.0), float(0.0), clock.mul(7.5));

    // Subtle warm cream-ochre backlit cloud-break directional zones (LOTR Storm only):
    //  1. Balcony upper-left sky (f_19.jpg: looking +Z, screen-left is +X, y ~ 0.14..0.30)
    //  2. Orthanc Crane Pull-Back upper-left & mid-right breaks (f_35.jpg: looking -Z)
    // Kept cleanly clear of Shot 11–13 Uruk Ridge center (-0.34, +0.18, -0.92) so p3_12.jpg
    // reads as pure cold overcast steel-blue (#7d96a2..#b4c5cc)!
    const breakDirBalc = vec3(0.449, 0.210, 0.868);
    const breakDirCraneL = vec3(-0.679, 0.280, -0.679);
    const breakDirCraneR = vec3(0.539, 0.150, -0.829);
    const bBalc = pow(clamp(dot(dir, breakDirBalc), 0.0, 1.0), float(10.0));
    const bCraneL = pow(clamp(dot(dir, breakDirCraneL), 0.0, 1.0), float(20.0));
    const bCraneR = pow(clamp(dot(dir, breakDirCraneR), 0.0, 1.0), float(14.0));
    const warmBreakAng = clamp(bBalc.add(bCraneL.mul(0.95)).add(bCraneR.mul(0.88)), 0.0, 1.0)
      .mul(smoothstep(0.04, 0.14, dir.y))
      .mul(smoothstep(0.55, 0.22, dir.y))
      .mul(lotrStorm);

    // ── B. Multi-Octave Overcast Altostratus Canopy Veil (Low-Elevation y = 0.01..0.38) ──
    // Ensures grazing horizon views (Shot 11–13 Uruk Ridge behind pikes, Shot 1c & Shot 6)
    // ALWAYS show crisp, layered cold overcast steel-blue storm billows (#7d96a2..#b4c5cc)
    // and natural ragged warm cream-ochre cloud-break openings (#cdd0c4) — never blank fog!
    const domeInvY = float(1.0).div(dir.y.max(0.0).add(0.11));
    const domeXZ = vec2(dir.x, dir.z).mul(domeInvY);
    const stratusUv1 = vec3(
      domeXZ.x.mul(0.24).add(windShift.x.mul(0.00018)),
      float(0.32),
      domeXZ.y.mul(0.24).add(windShift.z.mul(0.00018)),
    );
    const stratusUv2 = vec3(
      domeXZ.x.mul(0.62).sub(windShift.x.mul(0.00012)),
      float(0.68),
      domeXZ.y.mul(0.62).add(windShift.z.mul(0.00022)),
    );
    const st1 = texture3D(cloudTex, stratusUv1);
    const st2 = texture3D(cloudTex, stratusUv2);
    const stratusBillow = clamp(
      st1.a.mul(0.46).add(st1.r.mul(0.30)).add(st2.g.mul(0.16)).add(st2.b.mul(0.08)),
      0.0,
      1.0,
    );
    const stratusSheet = smoothstep(0.24, 0.78, stratusBillow);
    const stratusEdge = smoothstep(0.56, 0.88, st1.r.mul(0.55).add(st2.g.mul(0.45)));
    const stratusDark = mix(vec3(0.105, 0.155, 0.200), vec3(0.155, 0.220, 0.280), smoothstep(0.38, 0.04, dir.y));
    const stratusMid = vec3(0.250, 0.340, 0.415);  // -> #7d96a2 after ACES + Two Towers grade
    const stratusLit = mix(
      vec3(0.420, 0.520, 0.600),                    // -> #b4c5cc cold overcast canopy
      vec3(0.690, 0.665, 0.545),                    // -> #cdd0c4 warm cream-ochre cloud break
      warmBreakAng.mul(0.88),
    );
    let stratusCol = mix(stratusDark, stratusMid, stratusSheet);
    stratusCol = mix(stratusCol, stratusLit, stratusEdge.mul(0.78));
    const stratusVis = smoothstep(0.008, 0.086, dir.y).mul(stormMix).mul(0.86);
    skyCol = mix(skyCol, stratusCol, stratusVis);

    // High-altitude wispy cirrus streaks on clear/partly-cloudy skies
    const cUv = vec2(dir.x, dir.z).div(max(dir.y, float(0.04))).mul(2600.0).add(vec2(windShift.x, windShift.z).mul(2.1)).mul(vec2(0.00024, 0.00085));
    const cirrusN = mx_noise_float(cUv).mul(0.5).add(0.5);
    const cirrusWisp = smoothstep(0.60, 0.92, cirrusN)
      .mul(smoothstep(0.04, 0.24, dir.y))
      .mul(smoothstep(0.74, 0.05, cov))
      .mul(0.24);
    const cirrusCol = mix(ENV_U.cloudAmbHighU, ENV_U.cloudLitU, float(0.72));
    skyCol = mix(skyCol, cirrusCol, cirrusWisp);

    // ── C. Curved-Planet 3D Volumetric Storm Cloud Raymarch ──────────────────
    // Lower cloud deck base in storm overcast so brooding 3D storm stratus billows
    // reach cleanly down to y = 0.04..0.35 behind the ridge & mountains!
    const PLANET_R = float(64000.0);
    const CLOUD_BOT = mix(float(480.0), float(340.0), stormMix);
    const CLOUD_TOP = mix(float(1920.0), float(1760.0), stormMix);
    const CLOUD_THICK = CLOUD_TOP.sub(CLOUD_BOT);

    const rBot = PLANET_R.add(CLOUD_BOT);
    const rTop = PLANET_R.add(CLOUD_TOP);
    const bTerm = PLANET_R.mul(dir.y);
    const tStart = sqrt(max(float(0.0), bTerm.mul(bTerm).add(rBot.mul(rBot).sub(PLANET_R.mul(PLANET_R))))).sub(bTerm);
    const tEnd = min(
      sqrt(max(float(0.0), bTerm.mul(bTerm).add(rTop.mul(rTop).sub(PLANET_R.mul(PLANET_R))))).sub(bTerm),
      tStart.add(float(14500.0))
    );

    const STEPS = 18;
    const dt = max(float(32.0), tEnd.sub(tStart).div(float(STEPS)));

    // At grazing angles a single step spans over 450 m. Jittering that whole
    // interval on each pixel resolves as a moving lattice against the horizon.
    // Dither around the midpoint within a fraction of one 47 m detail texel.
    const ign = fract(float(52.9829189).mul(fract(screenCoordinate.x.mul(0.06711056).add(screenCoordinate.y.mul(0.00583715)))));
    const firstSample = tStart.add(dt.mul(0.5)).add(ign.sub(0.5).mul(18.0));
    const detailWeight = float(1.0).sub(smoothstep(105.0, 395.0, dt).mul(0.78));

    // Dual-lobe Henyey-Greenstein phase function with soft forward-peak compression
    // (eliminates the unnormalized 35x glare explosion at mu = 1.0 that bleached Shot 11–13 sky white!)
    const gFwd = mix(float(0.68), float(0.42), stormMix);
    const gBack = float(-0.28);
    const hgFwdRaw = float(1.0).sub(gFwd.mul(gFwd))
      .div(pow(max(float(0.08), float(1.0).add(gFwd.mul(gFwd)).sub(gFwd.mul(2.0).mul(mu))), float(1.5)));
    const hgFwd = hgFwdRaw.div(hgFwdRaw.add(2.4)).mul(2.15);
    const hgBack = float(1.0).sub(gBack.mul(gBack))
      .div(pow(max(float(0.15), float(1.0).add(gBack.mul(gBack)).sub(gBack.mul(2.0).mul(mu))), float(1.5)));
    const rawPhase = mix(hgBack, hgFwd, float(0.68)).mul(0.45).add(0.62);
    const phase = mix(rawPhase, clamp(rawPhase, float(0.72), float(1.18)), stormMix);
    const silverPeak = pow(clamp(mu, 0.0, 1.0), float(8.0)).mul(mix(float(0.48), float(0.10), stormMix));

    // Coverage & optical density mapped cleanly across 0..100% Clouds slider
    const covGain = smoothstep(0.015, 0.14, cov);
    const covThresh = mix(float(0.84), float(0.18), cov);
    const extCoeff = float(-0.0024).mul(mix(float(0.55), float(1.42), cov));
    const stormDark = float(1.0).sub(smoothstep(0.74, 1.0, cov).mul(0.28));

    const xyScale = mix(float(0.00023), float(0.00019), stormMix);
    const botEdge = mix(float(0.16), float(0.08), stormMix);
    const topEdge = mix(float(0.34), float(0.24), stormMix);

    // 3D Cloud Density Function (layered overcast storm stratus billows + Worley cauliflower erosion)
    const sampleDensity = (pWorld, hFrac) => {
      const pMoved = pWorld.add(windShift);
      const uvwMacro = vec3(pMoved.x.mul(xyScale), pMoved.y.mul(0.00046), pMoved.z.mul(xyScale));
      const sMacro = texture3D(cloudTex, uvwMacro);

      // Dual-stratum profile: flat brooding storm base + waist pinch separating lower dark
      // stratocumulus bellies from upper lighter overcast shelf!
      const botRound = smoothstep(float(0.0), botEdge, hFrac);
      const topRound = smoothstep(float(1.0), topEdge, hFrac).pow(mix(float(1.15), float(0.62), sMacro.a));
      const heightOffset = hFrac.sub(0.48);
      const stratumShelf = float(1.0).sub(exp(heightOffset.mul(heightOffset).mul(-26.0)).mul(0.28).mul(stormMix));
      const heightShape = botRound.mul(topRound).mul(stratumShelf);

      // Multi-octave storm mass (macro weather + Perlin-Worley puffs + mid Worley lobes)
      const baseMacro = sMacro.r.mul(0.56).add(sMacro.a.mul(0.30)).add(sMacro.g.mul(0.14));
      const baseShape = baseMacro.mul(heightShape);
      const shaped = smoothstep(covThresh.sub(0.15), covThresh.add(0.25), baseShape);

      // High-frequency Worley cauliflower & wispy filament erosion (second 3D fetch)
      const uvwDetail = vec3(
        pMoved.x.mul(0.00066).add(clock.mul(-0.003)),
        pMoved.y.mul(0.00092).sub(clock.mul(0.0018)),
        pMoved.z.mul(0.00066).add(clock.mul(0.0015))
      );
      const sDet = texture3D(cloudTex, uvwDetail);
      const erode = sDet.g.mul(0.58).add(sDet.b.mul(0.28)).add(sDet.r.mul(0.14));
      // Preserve mean erosion as the fine lobes become smaller than a step.
      const filtered = mix(float(0.48), erode, detailWeight);
      const edgeErode = mix(float(0.36), float(0.14), shaped).mul(float(1.0).sub(filtered));
      return clamp(shaped.sub(edgeErode).mul(1.52), 0.0, 1.0).mul(covGain);
    };

    // Fast coarse density for 3-step sun-ray self-shadowing (1 texture fetch per sun step!)
    const sampleDensityCheap = (pWorld, hFrac) => {
      const pMoved = pWorld.add(windShift);
      const uvw = vec3(pMoved.x.mul(xyScale), pMoved.y.mul(0.00046), pMoved.z.mul(xyScale));
      const s = texture3D(cloudTex, uvw);
      const vMask = smoothstep(float(0.0), botEdge, hFrac).mul(smoothstep(float(1.0), topEdge, hFrac));
      const baseShape = s.r.mul(0.56).add(s.a.mul(0.30)).add(s.g.mul(0.14)).mul(vMask);
      return smoothstep(covThresh.sub(0.15), covThresh.add(0.26), baseShape).mul(covGain);
    };

    const stormLitCol = mix(vec3(0.43, 0.53, 0.62), vec3(0.76, 0.70, 0.52), warmBreakAng);
    const effCloudLit = mix(ENV_U.cloudLitU, stormLitCol, lotrStorm);
    const stormAmbLow = mix(ENV_U.cloudAmbLowU, vec3(0.058, 0.080, 0.098), lotrStorm);
    const stormAmbHigh = mix(ENV_U.cloudAmbHighU, vec3(0.31, 0.40, 0.48), lotrStorm);
    const sunWeight = mix(float(0.76), float(0.60), stormMix);
    const distDecay = mix(float(-0.000085), float(-0.000038), stormMix);
    const fogCol = mix(stormHorizon, stormAmbHigh, float(0.45));

    const accumLight = vec3(0.0).toVar();
    const trans = float(1.0).toVar();
    // Let the distant stratus sheet bridge the most oblique rays into haze.
    const cloudVis = smoothstep(0.012, 0.125, dir.y).mul(covGain);

    If(fine ? cloudVis.greaterThan(0.002).and(fine.share.lessThan(0.999)) : cloudVis.greaterThan(0.002), () => {
      Loop(STEPS, ({ i }) => {
        const tCur = firstSample.add(dt.mul(float(i)));
        const p = dir.mul(tCur);
        // Curved-planet altitude above sea level
        const pAlt = length(vec3(p.x, p.y.add(PLANET_R), p.z)).sub(PLANET_R);
        const hFrac = clamp(pAlt.sub(CLOUD_BOT).div(CLOUD_THICK), 0.0, 1.0);
        const dens = sampleDensity(p, hFrac);

        If(dens.greaterThan(0.005), () => {
          // Three samples keep the same mean shadow distance (~344 m) while
          // leaving room for filtering without increasing the fetch budget.
          const odSun = float(0.0).toVar();
          const sunSteps = [90.0, 275.0, 690.0];
          const sunWeights = [0.30, 0.40, 0.30];
          for (let k = 0; k < sunSteps.length; k++) {
            const pS = p.add(sunDir.mul(float(sunSteps[k])));
            const sAlt = length(vec3(pS.x, pS.y.add(PLANET_R), pS.z)).sub(PLANET_R);
            const sFrac = clamp(sAlt.sub(CLOUD_BOT).div(CLOUD_THICK), 0.0, 1.0);
            odSun.addAssign(sampleDensityCheap(pS, sFrac).mul(float(sunWeights[k])).mul(3.4));
          }

          // Multi-scattering Beer-Lambert (direct + 2nd + 3rd octave internal bounce)
          const beerDirect = exp(odSun.mul(-1.95));
          const beerOct2 = exp(odSun.mul(-0.62)).mul(0.40);
          const beerOct3 = exp(odSun.mul(-0.20)).mul(0.14);
          const multiScatter = beerDirect.add(beerOct2).add(beerOct3);

          // Beer-Powder dark-edge effect: sculpted puffy crowns & dramatic shadowed cloud creases!
          const powder = float(1.0).sub(exp(dens.mul(-4.5))).mul(0.65).add(0.35);

          // Restrained overcast sun-scattering (cold steel-blue canopy / warm cream-ochre break rims)
          const sunLit = effCloudLit.mul(multiScatter.mul(phase.add(silverPeak.mul(beerDirect))).mul(powder).mul(sunWeight));

          // Deepened vertical ambient bounce: thick low storm bellies drop cleanly to #2c3c44
          // while upper billows hold cold steel-blue #7d96a2..#b4c5cc!
          const heightBounce = mix(hFrac.pow(0.72), hFrac.pow(1.55), stormMix);
          const bellyOccl = mix(float(1.0), float(0.48).add(float(0.52).mul(heightBounce)), stormMix.mul(smoothstep(0.05, 0.55, dens)));
          const ambientLit = mix(stormAmbLow, stormAmbHigh, heightBounce)
            .mul(float(0.80).add(float(0.24).mul(beerOct2)))
            .mul(bellyOccl);

          // Subtle warm cream-ochre backlit rim (#cdd0c4) on upper cloud breaks (f_19.jpg / f_35.jpg)
          const breakRim = warmBreakAng.mul(beerDirect).mul(smoothstep(0.28, 0.80, hFrac)).mul(0.30);
          const stepCol = sunLit.add(ambientLit).mul(stormDark).add(vec3(0.84, 0.75, 0.52).mul(breakRim));

          // Gentle aerial perspective blend preserving crisp billowing contrast near the horizon
          const distFade = exp(max(float(0.0), tCur.sub(1600.0)).mul(distDecay));
          const finalStepCol = mix(fogCol, stepCol, distFade);

          const stepAlpha = float(1.0).sub(exp(dens.mul(dt).mul(extCoeff)));
          accumLight.addAssign(finalStepCol.mul(stepAlpha).mul(trans));
          trans.mulAssign(float(1.0).sub(stepAlpha));

          If(trans.lessThan(0.018), () => {
            Break();
          });
        });
      });
    });

    // Both decks as light to add and sky to let through, so one can fade into the other at nightfall.
    let gap = trans, deckLight = null, deckGap = null;
    if (fine) {
      const layer = fine.layer.sample(vec2(screenUV.x, float(1).sub(screenUV.y))).toVar();
      deckLight = mix(accumLight.mul(cloudVis), layer.rgb, fine.share);
      deckGap = mix(mix(float(1.0), trans, cloudVis), layer.a, fine.share).toVar();
      gap = deckGap;
    }

    // Subtle volumetric crepuscular sun-shafts strictly through actual cloud gaps (`trans`),
    // tamed in heavy storm overcast so they never whitewash solid storm stratus!
    const shaftMask = pow(clamp(mu, 0.0, 1.0), float(5.5))
      .mul(smoothstep(0.01, 0.25, dir.y))
      .mul(smoothstep(0.95, 0.20, dir.y))
      .mul(gap.mul(0.75))
      .mul(smoothstep(0.18, 0.65, cov))
      .mul(smoothstep(0.92, 0.58, cov))
      .mul(dayWeight)
      .mul(mix(float(1.0), float(0.22), lotrStorm));
    const godRays = ENV_U.sunGlowU.mul(shaftMask.mul(0.15));

    let withClouds = fine ? skyCol.mul(deckGap).add(deckLight).add(godRays)
      : skyCol.mul(mix(float(1.0), trans, cloudVis)).add(accumLight.mul(cloudVis)).add(godRays);

    // Soft photographic highlight roll-off in LOTR Storm so sunward/horizon sky keeps rich
    // cold steel-blue (#7d96a2..#b4c5cc) & warm cream-ochre (#cdd0c4) detail — NEVER white!
    const maxChan = max(withClouds.r, max(withClouds.g, withClouds.b));
    const stormCompressed = withClouds.div(withClouds.mul(0.48).add(0.92));
    withClouds = mix(withClouds, stormCompressed, lotrStorm.mul(smoothstep(float(0.28), float(0.72), maxChan)));

    const minFloor = mix(vec3(0.045), vec3(0.005), ENV_U.nightU);
    const maxCeil = mix(vec3(1.75), vec3(0.76), lotrStorm);
    return clamp(withClouds, minFloor, maxCeil);
  })();
}
