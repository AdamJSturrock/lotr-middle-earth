// What the weather is doing, with no renderer. One state drives the rain, the sky, the bolts and the sound.
// Metres, seconds, +Y up. The front and the stroke timing come from AllWeatherJS (see allweather-NOTICE.md).
import { createStormFront } from './allweather/storm-front.js';
import { leaderTime, strokeAt } from './allweather/weather/lightning.js';

export const WEATHER_MODES = Object.freeze(['off', 'rain', 'storm', 'snow']);
/** A passing front: how long it takes, the pause before the next one, and its depth on the ground in metres. */
export const STORM = Object.freeze({ seconds: 90, calm: 22, span: 9000 });
/** No two strikes are closer than this. With two returns each, no second ever holds three flashes. */
export const STRIKE_GAP = 1.7;
/** Prevailing wind, the way the clouds already drift. */
const WIND = Object.freeze({ x: 0.923, z: -0.385 });

const clamp = (x, lo = 0, hi = 1) => Math.min(hi, Math.max(lo, x));
const lerp = (a, b, t) => a + (b - a) * t;
const ramp = (a, b, x) => { const t = clamp((x - a) / (b - a)); return t * t * (3 - 2 * t); };
const ease = (value, goal, dt, seconds) => goal + (value - goal) * Math.exp(-dt / seconds);

const STEADY = Object.freeze({
  off: Object.freeze({ rain: 0, snow: 0, speed: 0, cloud: 0, dark: 0, haze: 0 }),
  rain: Object.freeze({ rain: 0.62, snow: 0, speed: 8.5, cloud: 0.92, dark: 0.36, haze: 0.62 }),
  snow: Object.freeze({ rain: 0, snow: 0.8, speed: 4.6, cloud: 0.88, dark: 0.08, haze: 0.72 }),
});

/** A seeded stream of numbers in [0, 1). */
export function weatherRandom(seed) {
  let x = seed | 0;
  return () => {
    x = (x + 0x6d2b79f5) | 0;
    let r = Math.imul(x ^ (x >>> 15), 1 | x);
    r ^= r + Math.imul(r ^ (r >>> 7), 61 | r);
    return ((r ^ (r >>> 14)) >>> 0) / 4294967296;
  };
}

/** The strikes of one passage, in seconds from its start. The front's own two heavy ones are always among them. */
export function strikeTimes(front) {
  const random = weatherRandom(front.seed * 7919 + 13);
  const unit = front.duration / 30;
  const main = front.events.map(({ time, strength }) => ({ time, strength, main: true }));
  const list = [];
  const spacing = clamp(front.duration * 0.062, 2.4, 9);
  for (let t = (5.1 + random() * 1.6) * unit; t < 22.6 * unit; t += Math.max(STRIKE_GAP, spacing * (0.45 + 1.1 * random()))) {
    if (main.every((m) => Math.abs(m.time - t) >= STRIKE_GAP)) list.push({ time: t, strength: 0.42 + 0.43 * random(), main: false });
  }
  return [...main, ...list].sort((a, b) => a.time - b.time);
}

/**
 * Light of one strike, `age` seconds after contact. The library's leader and timing, with two returns where it has
 * three. `glow` is what the sky and the land receive: one rise and one slow fall, never a flicker.
 */
export function flashAt(age, strength, out = {}) {
  strokeAt(age, strength, 0, out);
  out.glow = 0;
  if (age < 0 || age >= 2.4) return out;
  const second = age - 0.27;
  const hit = Math.exp(-age / 0.062) + (second < 0 ? 0 : 0.6 * Math.exp(-second / 0.07));
  out.returnStroke = strength * Math.min(1, hit);
  out.bolt = strength * Math.min(1, hit + 0.15 * Math.exp(-age / 0.3)) * clamp((0.96 - age) * 4);
  out.impact = strength * Math.min(1, 1.2 * Math.exp(-age / 0.09) + (second < 0 ? 0 : 0.55 * Math.exp(-second / 0.09)));
  out.glow = strength * (1 - Math.exp(-age / 0.03)) * Math.exp(-age / 0.36) * clamp((2.4 - age) * 1.8);
  out.afterglow = out.charge = out.glow;
  return out;
}

/** Degrees clockwise from north (-Z) for a direction on the ground. */
export const bearingOf = (x, z) => ((Math.atan2(x, -z) * 180) / Math.PI + 360) % 360;

/**
 * @param {{ seed?: number, calmLight?: boolean, aim?: Function, snowShare?: (x: number, y: number, z: number) => number }} options
 * `calmLight` draws no flashes. `aim(strike, eye, facing, random)` fills in where a strike lands.
 */
export function createWeatherDirector({ seed = 4, calmLight = false, aim, snowShare = () => 0 } = {}) {
  const steady = { ...STEADY.off };
  const state = {
    mode: 'off', live: false, time: 0, level: 0,
    rain: 0, snow: 0, speed: 0, wind: 0, windX: 0, windZ: 0, gust: 0, storm: 0, wetness: 0, mist: 0,
    cloud: 0, cover: 0, dark: 0, haze: 0, air: 0, whiteness: 0,
    front: null, strike: null, glow: 0, struck: [],
  };
  const cell = {}, stroke = {};
  let cycle = 0, front = null, plan = [], elapsed = 0, rest = 0, nextStrike = 0, current = null, ids = 0, held = null;
  let seconds = STORM.seconds, calm = STORM.calm, stormLevel = 0, random = weatherRandom(seed), forced = null;

  function startFront(eye, facing) {
    const rng = weatherRandom(seed * 31 + cycle);
    // It comes from ahead of the viewer, a little to one side, so its curtain can be watched on the way in.
    const side = (rng() < 0.5 ? -1 : 1) * (12 + 26 * rng());
    front = createStormFront({
      duration: seconds, seed: seed + cycle, span: STORM.span, origin: { x: eye.x, z: eye.z },
      direction: bearingOf(-facing.x, -facing.z) + side,
    });
    plan = strikeTimes(front);
    random = weatherRandom(seed * 131 + cycle);
    elapsed = nextStrike = 0;
    current = null;
    cycle++;
  }

  function set(opts = {}) {
    const before = state.mode;
    if (WEATHER_MODES.includes(opts.mode)) state.mode = opts.mode;
    if (Number.isInteger(opts.seed)) { seed = opts.seed; cycle = 0; front = null; }
    if (Number.isFinite(opts.seconds)) { seconds = clamp(opts.seconds, 8, 3600); front = null; }
    if (Number.isFinite(opts.calm)) calm = clamp(opts.calm, 0, 3600);
    // A front already under way fades out in advance(). Dropping it here would make the sky jump.
    if (state.mode !== before) { rest = 0; forced = null; }
    if ('hold' in opts) held = Number.isFinite(opts.hold) ? clamp(opts.hold, 0, 30) : null;
    if ('strike' in opts) forced = opts.strike ?? null;
    if (opts.instant) {
      front = null;
      Object.assign(steady, STEADY[state.mode] ?? STEADY.off);
      stormLevel = state.mode === 'storm' ? 1 : 0;
      state.level = state.mode === 'off' ? 0 : 1;
      state.wetness = steady.rain;
      state.mist = 0;
    }
    if (state.mode !== 'off') state.live = true;
    return state;
  }

  function strikes(eye, facing) {
    state.strike = null;
    state.glow = 0;
    if (forced) {
      // A chosen strike held at a chosen moment, for stills and tests.
      if (!forced.source) {
        forced.source = { id: ++ids, time: state.time, strength: forced.strength ?? 1, main: true, target: forced.target };
        aim?.(forced.source, eye, facing, random);
      }
      show(forced.source, forced.age ?? 0.02);
      return;
    }
    const due = plan[nextStrike];
    if (front && due && state.mode === 'storm' && held === null && elapsed >= due.time - leaderTime) {
      nextStrike++;
      current = { id: ++ids, time: state.time + due.time - elapsed, strength: due.strength * stormLevel, main: due.main, heard: false };
      aim?.(current, eye, facing, random);
    }
    if (!current) return;
    const age = state.time - current.time;
    if (age >= 0 && !current.heard) {
      current.heard = true;
      state.struck.push(current);
    }
    if (age < 2.4) show(current, age);
    else current = null;
  }
  function show(source, age) {
    if (calmLight) return;
    flashAt(age, source.strength, stroke);
    stroke.source = source;
    stroke.id = source.id;
    state.strike = stroke;
    // Distance dulls what reaches the land around the viewer.
    state.glow = stroke.glow / (1 + Math.max(0, (source.distance ?? 0) - 900) / 5200);
  }

  function advance(dt, eye, facing) {
    state.struck.length = 0;
    if (!state.live) return state;
    dt = clamp(dt, 0, 0.25);
    state.time += dt;
    const goal = STEADY[state.mode] ?? STEADY.off, storming = state.mode === 'storm';
    const pace = state.mode === 'off' ? 1.1 : 2.2;
    for (const key of Object.keys(steady)) steady[key] = ease(steady[key], goal[key], dt, pace);
    stormLevel = storming ? Math.min(1, stormLevel + dt / 2.5) : Math.max(0, stormLevel - dt / 3);
    state.level = state.mode === 'off' ? Math.max(0, state.level - dt / 4) : Math.min(1, state.level + dt / 2);

    if (storming && !front && rest <= 0) startFront(eye, facing);
    let p = null;
    if (front) {
      // A jump to another realm takes the storm along. Ordinary flight can leave it behind.
      if (Math.hypot(eye.x - front.origin.x, eye.z - front.origin.z) > 2.2 * front.span) {
        front = createStormFront({ duration: front.duration, seed: front.seed, span: front.span,
          direction: front.direction, origin: { x: eye.x, z: eye.z } });
      }
      elapsed = held === null ? elapsed + dt : (held / 30) * front.duration;
      p = front.sample(elapsed, eye.x, eye.z, cell);
      if (elapsed >= front.duration && held === null) {
        front = null;
        rest = calm;
      }
    } else if (storming) rest -= dt;
    if (!storming && stormLevel <= 0) front = null;

    const w = p ? p.weight * stormLevel : 0;
    const eddy = 1 + 0.16 * Math.sin(state.time * 0.7) + 0.1 * Math.sin(state.time * 1.9 + 1.3);
    const speed = steady.speed * eddy;
    state.speed = lerp(speed, p?.speed ?? 0, w);
    state.windX = lerp(speed * 0.45 * WIND.x, p?.windX ?? 0, w);
    state.windZ = lerp(speed * 0.45 * WIND.z, p?.windZ ?? 0, w);
    state.wind = clamp(state.speed / 12, 0, 2);
    state.gust = (p?.gust ?? 0) * stormLevel;
    state.storm = (p?.storm ?? 0) * stormLevel;
    state.front = w > 0.0005 ? p : null;
    const overcast = ramp(0, 0.75, steady.cloud);
    const deck = p ? 0.6 + 0.36 * ramp(2, 9, p.phase) * (1 - ramp(20, 26, p.phase)) : 0;
    state.cover = Math.max(overcast, w);
    state.cloud = overcast + w > 1e-6 ? (0.9 * overcast + deck * w) / (overcast + w) : 0;
    // The front shades the sky and the land by place (weatherAir). This is only the part every surface shares.
    const overhead = p ? ramp(3.5, 9.5, p.local) * (1 - ramp(19, 25, p.local)) : 0;
    state.dark = Math.max(steady.dark, 0.34 * overhead * w);
    state.haze = Math.max(steady.haze, 0.2 * w);

    // Below the snow line it rains and above it the same water falls as snow.
    const fall = Math.max(steady.rain, (p?.rain ?? 0) * stormLevel), share = snowShare(eye.x, eye.y, eye.z);
    state.rain = fall * (1 - share);
    state.snow = Math.max(steady.snow, fall * share);
    state.whiteness = clamp(Math.max(steady.snow / 0.8, share * Math.min(1, fall * 2)));
    state.air = Math.max(steady.rain * (1 - 0.45 * share), 0.4 * steady.snow);
    const soak = state.rain;
    state.wetness = ease(state.wetness, soak, dt, soak > state.wetness ? 4.4 : 34);
    // Banks gather while the ground is wet and the rain has eased.
    const gather = state.mode === 'off' || state.mode === 'snow' ? 0
      : clamp((state.wetness - 0.16) * 2.1) * (state.mode === 'rain' ? 0.55 : 1 - 0.9 * ramp(0.05, 0.5, soak));
    state.mist = ease(state.mist, gather, dt, gather > state.mist ? 3.5 : state.mode === 'off' ? 1.2 : 7);

    strikes(eye, facing);
    if (state.mode === 'off' && state.level <= 0 && stormLevel <= 0 && steady.cloud < 0.004 && state.mist < 0.01) {
      Object.assign(steady, STEADY.off);
      state.live = false;
      state.front = state.strike = current = null;
      state.rain = state.snow = state.glow = state.wetness = state.mist = 0;
    }
    return state;
  }

  return {
    state, set, advance,
    get passage() { return front; },
    get strikes() { return plan; },
    settings: () => ({ mode: state.mode, live: state.live, seed, seconds, calm, phase: state.front?.phase ?? null }),
  };
}
