// This atlas measures all three axes in km. The camera orbits the survey
// point, so the most detailed part of the ground always sits under the lens.
import { lowlandTint } from './atlasLowlands.mjs';
import { relief, noise } from './atlasRelief.mjs';
import { roadDistance } from './atlasRoads.mjs';
import { hydro } from './atlasWaters.mjs';
import { forestDensity, forestBiome, FOREST_GOLD } from './atlasWoodlands.mjs';

const { abs, min, max, hypot, sin, cos } = Math;
function smooth(a, b, t) {
  const u = min(1, max(0, (t - a) / (b - a)));
  return u * u * (3 - 2 * u);
}

// The Nan Curunír basin is cut into overlapping spurs. Anchor the major
// ridges in kilometres, then cut narrower gullies along their fall lines.
// Keep a continuous path down to the water, even where the Isen turns.
function valleySpurs(x, z, radius, wet) {
  const extent = smooth(.77, 1.44, radius) * (1 - smooth(4.65, 7.8, radius))
    * (1 - smooth(.1, 1.56, z)) * (1 - wet);
  if (!extent) return 0;
  const fold = noise(2.1*x, 2.8*z);
  const u = x + .12*fold + .043*noise(x*7,z*5);
  const v = z + .14*noise(x*2-3,z*1.6);
  // The western ridge is the steeper one. A gap east of it carries
  // the river from the high valley down to the level of the forges.
  const west = 1 - abs(u + 1.49 - .17*v) * .61 - abs(v + 2.77) * .39;
  const east = 1 - abs(u - 1.77 + .09*v) * .69 - abs(v + 2.48) * .42;
  const shoulder = 1 - abs(u + .82 + .13*v) * 1.36 - abs(v + 1.78) * .79;
  const crags = max(0,west*.87,east*.73,shoulder*.43);
  const ravine = abs(noise(7*u + 1.4*v, 2.7*v)) + .44*abs(noise(15*u,6*v));
  const talus = .045*noise(18*x,13*z) + .016*noise(36*x,34*z);
  return extent * max(0, crags*(1.07 + .14*fold - .29*ravine) + talus);
}

// Flatten only the sites themselves, so the printed bases can meet the ground.
// The Isen skirts the ring wall instead of passing through the tower.
export function sample(x, z, out, shore) {
  const isen = abs(x) < 8 && abs(z) < 8;
  const tirith = abs(x - 464) < 6 && abs(z - 282) < 6;
  const tower = abs(x - 667) < 5 && abs(z - 272) < 5;
  let h = relief(x, z, shore);
  if (isen) {
    const r = hypot(x, z);
    const valley = smooth(.77, 4.6, r) * (1 - smooth(2, 5, z));
    const ridges = .64 + .17 * sin(x * 2.7 + z) + .08 * sin(z * 4.8 - x) + .065 * sin(x * 12 + cos(z * 11));
    h = .29 + (h - .29) * smooth(.84, 4, r)
      + valley * ridges * (1 - smooth(4.5, 7.8, r));
  }
  hydro(x, z, h, out, shore);
  let y = out.height;
  if (isen || tirith || tower) {
    const r = isen ? hypot(x, z) : tirith ? hypot(x - 464, z - 282) : hypot(x - 667, z - 272);
    if (isen && out.water === -1) y += valleySpurs(x, z, r, out.wet);
    const floor = isen ? .29 : tirith ? .135 : .55;
    const f = isen ? smooth(.61, .77, r) : tirith ? smooth(.87, 1.85, r) : smooth(.86, 1.7, r);
    y = floor + f * (y - floor);
    if (f === 0) out.water = -1;
  }
  let clearing = 0;
  if (abs(x - 5) < 2 && abs(z - 72) < 2) {
    const u = x - 5, v = 72 - z, r = hypot(u,v);
    const ridge = .08 * noise(14*u, 12*v) + .032 * noise(40*u, 41*v);
    const bluff = smooth(.285, .52, max(abs(u)*.90, -v) + ridge * smooth(.285, .43, r));
    const rise = (.255 + ridge + .09 * noise(4*u,4*v)) * bluff * (1 - smooth(.02, .67, v));
    clearing = 1 - smooth(.29, .71, r);
    y += (.37 - y) * clearing + rise * (1 - smooth(.59, 1.46, r));
  } else if (abs(x - 151) < 1 && abs(z - 118) < 1) {
    clearing = 1 - smooth(.234, .8, hypot(x - 151, z - 118));
    y += (.32 - y) * clearing;
  } else if (abs(x + 368) < 1 && abs(z + 550) < 1) {
    const r = hypot(x + 368, z + 550);
    const u=x+368, v=z+550;
    const lip=.223+.046*noise(9*u,10*v)+.021*noise(25*u,22*v);
    const shoulder=smooth(.063,.115,r)*(1-smooth(.22,.59,r));
    const scree=.008*noise(u*63,v*47)+.016*noise(u*27,v*24);
    clearing = 1 - smooth(.063,lip+max(0,v)*.29,r);
    y += (.55 - y) * clearing + shoulder*scree;
  }
  // The burial hill at Erech supplies its own crown and footpath.
  if (abs(x-36)<.26 && abs(z-176)<.26 && out.water===-1) {
    const r = hypot(x-36,z-176);
    y += (.67-y)*(1-smooth(.065,.26,r));
  }
  // Pastures climb north and west from the edge of the homestead.
  // Leave the orchard floor and the river untouched at both scales.
  if (abs(x-181)<3.6 && z< -583 && z> -586.8 && out.water===-1) {
    const u=x-181, v=-583-z;
    const weight=smooth(.085,.45,v)*(1-smooth(2.2,3.8,v))*(1-smooth(2.1,3.6,abs(u)));
    const near=.021+.012*noise(u*4,v*3)+.006*noise(u*12,v*7);
    const far=.132+.072*noise(u*1.67,v*2.2)+.025*noise(u*5,v*6);
    y+=weight*max(0, near+smooth(.62,1.83,v+.19*sin(u*3.1))*far);
  }
  // Beyond the watch the Weather Hills continue northward in staggered
  // ridges. Leave the ruined summit isolated above the southern saddle.
  if (z < -551.25 && z > -558 && abs(x+368)<4 && out.water===-1) {
    const u=x+368,v=-550-z;
    const falloff=smooth(1.25,2.63,v)*(1-smooth(4,8,v))*(1-smooth(2.7,4,abs(u)));
    const line=abs(u-.31*v+.24*noise(u*2,v*1.6));
    const spine=max(0,1-line*.93)+.28*noise(u*2.7,v*2)+.11*noise(6*u,8*v);
    y+=falloff*max(0,.128+.145*spine+.047*sin(4*v+u));
  }
  if (clearing === 1) out.water = -1;
  // The grate is 110 m west of the origin. The stream follows the north
  // approach along its western bank and sinks into the gravel below.
  if (z < 71.976 && z > 71.53 && abs(x - 4.89) < .105) {
    const run = 71.976 - z;
    const axis = 4.89 - smooth(0, .44, run) * .05 + sin(run * 52) * .007;
    const channel = (1 - smooth(.005, .018, abs(x - axis))) * (1 - smooth(.32, .44, run));
    if (channel > 0) {
      out.water = .3701 - run * .003;
      y += (out.water - .003 - y) * channel;
    }
  }
  out.height = y;
  out.isWater = out.water > -1 && y < out.water;
  out.y = out.isWater ? out.water : y;
  out.forest = out.isWater || (isen && x*x + z*z < .63)
    ? 0 : forestDensity(x, z, y) * (1 - clearing);
  if (out.forest > 0) out.forest *= smooth(.012, .02, roadDistance(x, z)) * (1 - smooth(.78, .99, out.wet));
  return out;
}

// Terrain colours are linear. Gradients are evaluated once per vertex in
// the streaming worker, outside the GPU frame loop.
function tint(c, i, x, z, s, slope, cover, j, spacing, water) {
  const { y, forest, wet } = s;
  cover[j] = Math.round(water * 255);
  if (water === 1) {
    const shoal = 1 - smooth(.001, .095, y - s.height);
    c[i] = .015 + .042 * shoal;
    c[i+1] = .078 + .168 * shoal;
    c[i+2] = .135 + .145 * shoal;
    return;
  }
  // Non-periodic meadow patches avoid moiré at orbital scales.
  const ridge = .63 * noise(.018 * x + 11, .018 * z + 45)
    + .43 * noise(.071 * x + 62, .079 * z - 21)
    + .28 * noise(.38 * x + 1, .38 * z + 8)
    + .18 * noise(3.2 * x, 3.2 * z) + .1 * noise(36 * x, 36 * z);
  const ash = smooth(506, 566, x) * smooth(153, 221, z) * (1 - smooth(446, 535, z)) *
    (1 - smooth(875, 1170, x));
  const basin = 1 - smooth(.56, .92, hypot(x, z));
  const arid = max(ash, basin, smooth(460, 810, z) * smooth(122, 328, x), smooth(600, 1250, x));
  // Snow gathers in the hanging valleys and on shoulders, leaving the
  // steep rock ribs bare. Broad distant mesh cells average over the ribs.
  const exposure = smooth(.42, 1.02, slope + ridge * .22) * (1 - smooth(.16, .85, spacing));
  const southernPeaks = (1 - smooth(4.1,6.1,hypot(x,z))) * (1-smooth(-1,.24,z));
  const snow = (1 - exposure) * smooth(1.93, 2.77, y + 1.16*southernPeaks - .0013 * z + ridge * .45 - slope * .37 + 2 * smooth(-1010,-1400,z)) * (1 - ash);
  const meadow = smooth(-.62, .96, ridge + .22 * noise(x*.97, z*1.05));
  const granite = smooth(.16, .76, slope + y * .18 + ridge * .09 + ash * .23);
  cover[j+1] = Math.round(ash * 255);
  cover[j+2] = Math.round(snow * 255);
  cover[j+3] = Math.round(granite * 255);
  const beach = (1 - smooth(.002, .017, y)) * (1 - granite);
  const woods = forest * (1 - granite * .5);
  const olive = woods > 0 && forestBiome(x, z) === FOREST_GOLD ? 1 : 0;
  const green = (.15 + .06 * meadow + wet * .03) * (1 - arid) + .16 * arid;
  const dark = (1 - .77 * ash - .55 * basin) * (.82 + .28 * ridge);
  let r = (.10 + .11 * meadow + .14 * arid) * (1 - woods) + (.022 + olive * .32) * woods;
  let g = green * (1 - woods) + (.075 + olive * .14) * woods;
  let b = .057 + .028 * arid - .035 * woods;
  const land = lowlandTint(c, i, x, z, wet, spacing) * (1 - woods) * (1 - arid) * (1 - beach);
  if (land > 0) {
    r += (c[i] - r) * land;
    g += (c[i+1] - g) * land;
    b += (c[i+2] - b) * land;
  }
  // Iron-stained beds distinguish the Redhorn from the paler southern summits.
  const face = exposure * smooth(1.8, 2.65, y);
  const iron = face > 0 ? face * (1 - smooth(2, 7, hypot(x - 50, z + 327))) : 0;
  r += (.20 - .076 * face + .065 * iron - r) * granite + .21 * beach;
  g += (.19 - .068 * face - .025 * iron - g) * granite + .16 * beach;
  b += (.18 - .045 * face - .05 * iron - b) * granite + .11 * beach;
  c[i]   = r * dark * (1 - snow) + snow * .80;
  c[i+1] = g * dark * (1 - snow) + snow * .84;
  c[i+2] = b * dark * (1 - snow) + snow * .90;
  // Carry the same subcell shoreline into the palette used at altitude.
  if (water > 0) {
    c[i] += (.057 - c[i]) * water;
    c[i+1] += (.246 - c[i+1]) * water;
    c[i+2] += (.28 - c[i+2]) * water;
  }
}

// Each successive ring covers four times the area for the same vertex cost.
// Even vertices coincide exactly. Collapse odd edge heights to the midpoint
// of their coarse neighbours to close the T junctions, even on cliffs.
export function buildTerrain({x, z, range, half = 56, interpolateBanks = false}) {
  const step = 2 ** Math.floor(Math.log2(range * .96 / half));
  const rings = min(12, max(1, 1 + Math.ceil(Math.log2(min(4600, max(75, 8 * range)) / (step * half)))));
  const stride = half * 2 + 1;
  const n = stride ** 2 * rings;
  const positions = new Float32Array(n * 3);
  const colors = new Float32Array(n * 3);
  const cover = new Uint8Array(n * 4);
  const indices = new Uint32Array((half * half * (1 + 3 * rings)) * 6);
  const s = {};
  const shore = interpolateBanks ? { bank: 0 } : null;
  let k = 0;
  for (let level = 0; level < rings; level++) {
    const dx = step * (2 ** level);
    const mid = level ? half / 2 : 0;
    const off = stride ** 2 * level;
    for (let row = -half; row <= half; row++) for (let col = -half; col <= half; col++) {
      if (max(abs(col), abs(row)) < mid) continue;
      const a = (row + half) * stride + col + half + off;
      const px = x + col * dx, pz = z + row * dx;
      sample(px, pz, s, shore);
      const j = 3 * a;
      positions[j] = px;
      positions[j+1] = s.y;
      positions[j+2] = pz;
      // Backwards differences with one-sided sampling at hole/outer edges.
      const left = col === -half || (col === mid && abs(row) < mid) ? s.y : positions[j-2];
      const up = row === -half || (row === mid && abs(col) < mid) ? s.y : positions[j-stride*3+1];
      const slope = hypot(s.y - left, s.y - up) / dx;
      // Signed horizontal distances interpolate to the surveyed bank on
      // either triangle, unlike a binary vertex mask. Keep the physical
      // classification at custom foundations and hand-cut channels. Only
      // soften the near rings, where the channel spans several vertices.
      let water = s.isWater ? 1 : 0;
      if (shore && abs(shore.bank) < dx && s.isWater === (shore.bank < 0)) {
        const width = level && max(abs(row),abs(col)) === mid ? dx/2 : dx;
        if (width <= .25) water = min(1, max(0, .5 - .55 * shore.bank / width));
      }
      tint(colors, j, px, pz, s, slope, cover, a * 4, dx, water);
      // Aerial relief shading keeps the east and west flanks legible at
      // map scale without changing physical elevations.
      if (dx > .2 && !s.isWater) {
        const side = ((s.y - left) * .65 + (s.y - up) * .35) / dx;
        const shade = 1 - smooth(.2, 5, dx) * max(-.14, min(.65, side * 3.8 + .07));
        for (let ch = j; ch < j+3; ch++) colors[ch] *= shade;
      }
      if (row === half || col === half || (row >= -mid && row < mid && col >= -mid && col < mid)) continue;
      indices[k++] = a; indices[k++] = a + stride; indices[k++] = a + 1;
      indices[k++] = a + 1; indices[k++] = a + stride; indices[k++] = a + stride + 1;
    }
    if (level + 1 < rings) {
      const align = (a, d) => {
        const i = a * 3 + 1;
        positions[i] = (positions[i - d*3] + positions[i + d*3]) / 2;
        if (shore && dx <= .25) {
          cover[a*4] = Math.round((cover[(a-d)*4]+cover[(a+d)*4])/2);
        }
      };
      for (let i = 1; i < stride-1; i += 2) {
        align(off + i, 1);
        align(off + i + (stride-1) * stride, 1);
        align(off + i * stride, stride);
        align(off + i * stride + stride-1, stride);
      }
    }
  }
  return {positions, colors, cover, indices, step, rings};
}
