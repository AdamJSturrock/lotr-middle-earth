// Where rain lands. Answers from the same surfaces the player sees: the streamed continent's triangles, the
// Isengard valley, the balcony and the tower's roofline. A drop costs four cached corners, not a terrain sample.
import { NEAR_TERRAIN_STEP, WORLD_KM_TO_M, sampleMiddleEarth, snowLineAt } from './middleEarthTerrain.mjs';

const clamp = (x, lo = 0, hi = 1) => Math.min(hi, Math.max(lo, x));
const ramp = (a, b, x) => { const t = clamp((x - a) / (b - a)); return t * t * (3 - 2 * t); };
const CACHE = 64;
/** Returned where there is nothing to land on: an open shaft, or ground far below the viewer. */
export const NOWHERE = -20000;

/** Share of the falling water that arrives as snow at a height, from 0 (rain) to 1. Snow falls well below where it lies. */
export function snowShareAt(x, y, z) {
  const line = snowLineAt(z / WORLD_KM_TO_M);
  return ramp(line - 420, line - 80, y);
}

/**
 * @param {{
 *   sample?: typeof sampleMiddleEarth, step?: number, valley?: (x: number, z: number) => number,
 *   road?: (x: number, z: number) => number,
 *   tower?: { half: number, height: number, ledgeY: number, balconyZ: number, balconyHalf: number } | null,
 *   ringRadius?: number, openAt?: ((x: number, z: number) => boolean) | null,
 * }} options
 */
export function createWeatherGround({
  sample = sampleMiddleEarth, step = NEAR_TERRAIN_STEP, valley = () => -Infinity, road = () => -Infinity,
  tower = null, ringRadius = 560, openAt = null,
} = {}) {
  const keyX = new Int32Array(CACHE * CACHE).fill(0x7fffffff), keyZ = new Int32Array(CACHE * CACHE);
  const heights = new Float32Array(CACHE * CACHE), water = new Uint8Array(CACHE * CACHE);
  const scratch = {};
  let eyeX = 0, eyeY = 0, eyeZ = 0, near = true, nearTower = false, inRing = false;

  function corner(i, j) {
    const k = (i & (CACHE - 1)) + (j & (CACHE - 1)) * CACHE;
    if (keyX[k] !== i || keyZ[k] !== j) {
      const s = sample(i * step, j * step, scratch);
      keyX[k] = i;
      keyZ[k] = j;
      heights[k] = s.y;
      water[k] = s.isWater ? 1 : 0;
    }
    return k;
  }
  // The near clipmap splits each cell along the diagonal from (1, 0) to (0, 1).
  function continent(x, z) {
    const i = Math.floor(x / step), j = Math.floor(z / step), fx = x / step - i, fz = z / step - j;
    const a = heights[corner(i, j)], b = heights[corner(i + 1, j)], c = heights[corner(i, j + 1)];
    const d = heights[corner(i + 1, j + 1)];
    return a + (b - a) * fx + (c - a) * fz + (d - b - c + a) * Math.max(0, fx + fz - 1);
  }
  function surface(x, z) {
    const v = valley(x, z);
    let y = Math.max(continent(x, z), Number.isFinite(v) ? v : -Infinity, road(x, z));
    if (x * x + z * z < ringRadius * ringRadius) y = Math.max(0, y);
    return y;
  }

  return {
    /** Call once a frame, before any drop asks. */
    move(x, y, z, reach = 12) {
      eyeX = x;
      eyeY = y;
      eyeZ = z;
      nearTower = !!tower && Math.hypot(x, z) < tower.half + 60;
      inRing = x * x + z * z < (ringRadius + 40) ** 2;
      near = nearTower || y - surface(x, z) < reach;
    },
    /** Finite height of whatever a drop would hit at (x, z). */
    groundAt(x, z) {
      if (!near) return NOWHERE;
      if (nearTower && eyeY > tower.ledgeY - 5 && Math.abs(x) < tower.balconyHalf && z > tower.half - 1 && z < tower.balconyZ) return tower.ledgeY;
      if (inRing && openAt?.(x, z)) return NOWHERE;
      return surface(x, z);
    },
    /** The tower's slope of walls and pinnacles, or null under open sky. */
    roofAt(x, z) {
      if (!nearTower) return null;
      const r = Math.max(Math.abs(x), Math.abs(z));
      if (r < tower.half) return tower.height - ramp(tower.half * 0.5, tower.half, r) * (tower.height - tower.ledgeY - 24);
      return null;
    },
    isWater(x, z) {
      if (!near) return false;
      const i = Math.floor(x / step), j = Math.floor(z / step);
      return water[corner(i, j)] + water[corner(i + 1, j)] + water[corner(i, j + 1)] + water[corner(i + 1, j + 1)] === 4;
    },
    surface,
    /** 1 inside the tower's rooms, 2 down in the caverns, 0 outdoors. */
    indoors(x, y, z) {
      if (tower && Math.max(Math.abs(x), Math.abs(z)) < tower.half - 0.4 && y > tower.ledgeY - 3 && y < tower.ledgeY + 16) return 1;
      if (x * x + z * z < ringRadius * ringRadius && y < -1.2) return 2;
      return 0;
    },
    /**
     * The highest, most exposed ground in a wedge ahead of the viewer, climbed to its local summit.
     * `random` makes the choice repeatable.
     */
    peakAhead(facing, random, { near: from = 700, far: to = 6000, spread = 1.5, tries = 34 } = {}) {
      const heading = Math.atan2(facing.x, facing.z);
      let best = null, top = -Infinity;
      for (let i = 0; i < tries; i++) {
        const a = heading + spread * (random() - 0.5), d = from + (to - from) * Math.sqrt(random());
        const x = eyeX + d * Math.sin(a), z = eyeZ + d * Math.cos(a);
        const y = surface(x, z), far = 260;
        const around = (surface(x + far, z) + surface(x - far, z) + surface(x, z + far) + surface(x, z - far)) / 4;
        const score = 0.6 * y + 1.6 * (y - around) + 90 * random() - 0.012 * d;
        if (score > top) { top = score; best = { x, y, z }; }
      }
      for (let reach = 120; reach >= 15; reach /= 2) {
        for (const [dx, dz] of [[reach, 0], [-reach, 0], [0, reach], [0, -reach]]) {
          const y = surface(best.x + dx, best.z + dz);
          if (y > best.y) best = { x: best.x + dx, y, z: best.z + dz };
        }
      }
      return best;
    },
    /** Hollows within `radius` of a point: ground lower than the land around it, deepest first. */
    hollows(x, z, radius, random, count) {
      const found = [], reach = radius * 0.2;
      for (let i = 0; i < count * 4; i++) {
        const a = 2 * Math.PI * random(), d = radius * Math.sqrt(0.02 + 0.98 * random());
        const px = x + d * Math.sin(a), pz = z + d * Math.cos(a), y = surface(px, pz);
        const around = (surface(px + reach, pz) + surface(px - reach, pz) + surface(px, pz + reach) + surface(px, pz - reach)) / 4;
        found.push({ x: px, y, z: pz, depth: around - y });
      }
      return found.sort((a, b) => b.depth - a.depth).slice(0, count);
    },
  };
}
