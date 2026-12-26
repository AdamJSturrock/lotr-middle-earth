// All distances in atlas kilometres. Both terrain workers use the same fields,
// even though the world compresses horizontal distances and lifts the ridges.
import { noise } from './atlasRelief.mjs';

function smooth(t) {
  return t <= 0 ? 0 : t >= 1 ? 1 : t * t * (3 - 2 * t);
}

function reach(x, z, rx, rz) {
  const u = x / rx, v = z / rz;
  return smooth((1 - u * u - v * v) * 1.6);
}

function farmland(x, z) {
  if (z < -583 || z > -439) return 0;
  if (x > -736 && x < -574) return reach(x + 655, z + 511, 81, 72);
  if (x > -492 && x < -454) return reach(x + 473, z + 519, 19, 14);
  return 0;
}

// Winding strips of pasture with staggered cross fences. The same survey
// places the field colours, hedgerows and scattered mature trees on the banks.
// Only the colour pass needs the crop. Reuse its scratch buffer for the seed.
function parcel(x, z, colors, i) {
  const v = .23 * x + .67 * z + .48 * noise(.19 * x, .14 * z);
  const row = Math.floor(v);
  const u = .40 * x - .14 * z + .55 * noise(.09 * x, .18 * z) + noise(row, 33);
  const col = Math.floor(u);
  if (colors) colors[i] = noise(col, row);
  const distance = Math.min((.5 - Math.abs(v - row - .5)) * 1.4, (.5 - Math.abs(u - col - .5)) * 2.35);
  return smooth(1 - distance / .16);
}

export function hedgerow(x, z) {
  const farm = farmland(x, z);
  if (!farm) return 0;
  const border = parcel(x, z);
  return border * farm * (.58 + .39 * noise(x * .81, z * .81));
}

// In the Gladden Fields, Swanfleet and the Entwash delta, the long pale
// reed beds follow the drainage. The Dead Marshes run out onto Dagorlad.
function marsh(x, z) {
  if (x < 0) {
    if (z < -500) return reach(x + 410, z + 542, 27, 21);
    return reach(x + 202, z + 217, 47, 22);
  }
  if (z < 0) return reach(x - 173, z + 455, 19, 32);
  if (x < 405) return reach(x - 353, z - 190, 49, 35);
  return reach(x - 467, z - 149, 58, 47);
}

// Write a linear ground colour and return how much of the open land it
// occupies. Fade features below the mesh spacing to their regional mean.
export function lowlandTint(c, i, x, z, wet, spacing) {
  const farm = farmland(x, z);
  if (farm > 0) {
    const detail = 1 - smooth((spacing - .24) / .72);
    const edge = detail > 0 ? parcel(x, z, c, i) : 0;
    const crop = detail > 0 ? c[i] : 0;
    const corn = smooth((crop - .47) * 2.2);
    const shade = 1 - .55 * detail * edge;
    c[i] = shade * (.113 + detail * (-.025 + .037 * crop + .237 * corn));
    c[i+1] = shade * (.232 + detail * (.052 * crop - .048 * corn));
    c[i+2] = shade * (.041 + detail * (.036 * corn - .012 * crop));
    return .94 * farm;
  }

  const flood = marsh(x, z);
  if (flood > 0) {
    const channels = .64 * noise(x * .13 + z * .07, z * .19)
      + .36 * noise(x * .84 - z * .18, z * .32);
    const peat = smooth(.52 + channels + wet * .28);
    const dead = x > 405;
    c[i] = (dead ? .142 : .178) * (1 - .83 * peat);
    c[i+1] = (dead ? .138 : .224) * (1 - .69 * peat);
    c[i+2] = (dead ? .079 : .067) * (1 - .20 * peat);
    return flood * .96;
  }

  // Long bands of sun-bleached grass between Fangorn and the White Mountains.
  // Cool the banks of Snowbourn and Entwash where the water reaches the roots.
  const plains = reach(x - 161, z - 49, 188, 118);
  const pelennor = reach(x - 473, z - 281, 21, 26);
  if (plains + pelennor > 0) {
    const wind = noise(.041 * x, .17 * z - .06 * x)
      + .54 * noise(.19 * x, .69 * z - .21 * x);
    const straw = smooth(.58 + .42 * wind - .68 * wet);
    c[i] = .094 + .226 * straw;
    c[i+1] = .186 + .056 * straw;
    c[i+2] = .047 + .037 * straw;
    return .79 * (plains + pelennor);
  }

  // Heather and pale lichen on the northern moors below the snow line.
  if (z < -795) {
    const heather = smooth(.41 + noise(.055 * x, .06 * z) + .2 * noise(.34 * x, .29 * z));
    c[i] = .162 + .043 * heather;
    c[i+1] = .213 - .106 * heather;
    c[i+2] = .149 - .049 * heather;
    return .84 * smooth((-z - 795) / 208);
  }
  return 0;
}
