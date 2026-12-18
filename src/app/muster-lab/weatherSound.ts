// Rain, wind and thunder for free exploration, on the page's own AudioContext.
// The synthesis is AllWeatherJS (MIT, see public/crossing/allweather-NOTICE.md) in an AudioWorklet: no recordings.
// The caller owns the context, the mute rule and the timing of strikes. Nothing loads until weather is heard.

/** What the engine says about the air around the camera. */
export type WeatherReport = {
  active: boolean;
  rain: number;
  snow: number;
  wind: number;
  storm: number;
  gust: number;
  shelter: number;
  windPan: number;
};

export type WeatherStrike = { distance: number; strength: number; pan: number; target?: string };

type Controls = {
  rain: number; snow: number; wind: number; storm: number; gust: number; shelter: number; windPan: number;
  gutter: number; season: number;
};

type Bus = {
  play(patch?: Partial<Controls>): Promise<boolean>;
  update(patch: Partial<Controls>): void;
  thunder(strike: { distance: number; pan: number; strength: number }): number | null;
  stop(): void;
  dispose(): void;
  readonly playing: boolean;
};

export type SoundModule = {
  createWeatherSound(context: AudioContext, options: { seed?: number; volume?: number; destination?: AudioNode }): Bus;
};

export type WeatherSound = {
  /** Hand over the page's context. Safe to call on every gesture. */
  attach(context: AudioContext): void;
  /** The latest state, as often as convenient. Null when there is no weather. */
  report(next: WeatherReport | null): void;
  strike(strike: WeatherStrike): void;
  /** Look at the mute rule again. */
  sync(): void;
  dispose(): void;
};

const UPDATE_MS = 100;
const FADE_IN_S = 1.2;
const FADE_OUT_S = 0.9;
const STOP_MS = 1000;
const WINTER = 3, SPRING = 1;

const unit = (value: number, low = 0) => Math.round(Math.max(low, Math.min(1, Number.isFinite(value) ? value : 0)) * 100) / 100;

/** The engine's report in the synthesiser's terms, rounded so a steady state sends nothing. */
export function soundControls(r: WeatherReport): Controls {
  return {
    rain: unit(r.rain), snow: unit(r.snow), storm: unit(r.storm), gust: unit(r.gust), shelter: unit(r.shelter),
    // The gust runs ahead of the rain, so it must move air by itself.
    wind: unit(Math.max(r.wind, 0.8 * r.gust)), windPan: unit(r.windPan, -1),
    gutter: 0, season: r.snow > r.rain ? WINTER : SPRING,
  };
}

export function createWeatherSound({ soundUrl, allowed, volume = 0.42, load, now = () => performance.now() }: {
  soundUrl: string;
  /** The page's rule for ambient sound. Checked on every report and on sync(). */
  allowed: () => boolean;
  /** Rendered offline, 0.42 puts steady rain at 0.024 RMS, a full storm at 0.059 and a close strike at 0.35 peak. */
  volume?: number;
  load?: () => Promise<SoundModule>;
  now?: () => number;
}): WeatherSound {
  const loadModule = load ?? (() => import(/* webpackIgnore: true */ /* turbopackIgnore: true */ soundUrl) as Promise<SoundModule>);
  let context: AudioContext | null = null;
  let latest: WeatherReport | null = null;
  let sent: Controls | null = null, sentAt = -Infinity;
  let bus: Bus | null = null, out: GainNode | null = null;
  let starting = false, failed = false, disposed = false, fading = false;
  let stopTimer: ReturnType<typeof setTimeout> | undefined;

  const wanted = () => !disposed && !!context && !!latest?.active && allowed();

  function ramp(to: number, seconds: number) {
    if (!context || !out) return;
    const { gain } = out, t = context.currentTime;
    if (typeof gain.cancelAndHoldAtTime === 'function') gain.cancelAndHoldAtTime(t);
    else {
      const level = gain.value;
      gain.cancelScheduledValues(t);
      gain.setValueAtTime(level, t);
    }
    gain.linearRampToValueAtTime(to, t + seconds);
  }

  function release() {
    clearTimeout(stopTimer);
    stopTimer = undefined;
    fading = false;
    try { bus?.dispose(); } catch { /* the context may already be closed */ }
    try { out?.disconnect(); } catch { /* same */ }
    bus = out = sent = null;
    sentAt = -Infinity;
  }

  async function start() {
    const ctx = context;
    if (!ctx || starting || failed || ctx.state !== 'running') return;
    starting = true;
    try {
      const { createWeatherSound: create } = await loadModule();
      if (!wanted() || context !== ctx || !latest) return;
      out = ctx.createGain();
      out.gain.value = 0;
      out.connect(ctx.destination);
      bus = create(ctx, { seed: 4, volume, destination: out });
      sent = soundControls(latest);
      sentAt = now();
      const live = await bus.play(sent);
      // Weather may have stopped, or the page gone, while the worklet was loading.
      if (!live || !wanted() || context !== ctx) release();
      else ramp(1, FADE_IN_S);
    } catch {
      // No worklet or no module: the page stays silent here and keeps its other sound.
      failed = true;
      release();
    } finally {
      starting = false;
    }
  }

  function settle() {
    if (starting) return;
    if (wanted()) {
      if (!bus) { void start(); return; }
      if (fading) {
        clearTimeout(stopTimer);
        stopTimer = undefined;
        fading = false;
        ramp(1, FADE_IN_S);
      }
      return;
    }
    if (!bus || fading) return;
    fading = true;
    ramp(0, FADE_OUT_S);
    stopTimer = setTimeout(release, STOP_MS);
  }

  function push() {
    if (!bus?.playing || fading || !latest) return;
    const t = now();
    if (t - sentAt < UPDATE_MS) return;
    const next = soundControls(latest), changed: Partial<Controls> = {};
    let any = false;
    for (const key of Object.keys(next) as Array<keyof Controls>) {
      if (sent && sent[key] === next[key]) continue;
      changed[key] = next[key];
      any = true;
    }
    if (!any) return;
    sent = next;
    sentAt = t;
    bus.update(changed);
  }

  return {
    attach(next) {
      if (disposed || next === context) { settle(); return; }
      release();
      context = next;
      settle();
    },
    report(next) {
      if (disposed) return;
      latest = next;
      // Choosing weather again is a fair moment to try a failed load once more.
      if (!next?.active) failed = false;
      settle();
      push();
    },
    strike({ distance, strength, pan }) {
      if (!bus?.playing || fading || !wanted()) return;
      if (![distance, strength, pan].every(Number.isFinite) || strength <= 0) return;
      bus.thunder({ distance: Math.max(0, distance), pan: Math.max(-1, Math.min(1, pan)), strength: Math.min(1, strength) });
    },
    sync: settle,
    dispose() {
      disposed = true;
      latest = null;
      release();
      context = null;
    },
  };
}
