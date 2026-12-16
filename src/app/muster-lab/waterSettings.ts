// Water look settings for the HUD and their URL persistence.
// Mirrors WATER_STYLES / WATER_LIMITS in public/crossing/sierraWater.mjs
// (kept separate so the HUD bundle never pulls in the engine or Three.js).

export type WaterStyle = 'original' | 'sierra';

/** Engine units: clarity and wind are fractions (1 = 100 %). */
export type WaterSettings = { style: WaterStyle; clarity: number; wind: number };

export const WATER_STYLE_OPTIONS: ReadonlyArray<{ id: WaterStyle; label: string; title: string }> = [
  { id: 'original', label: 'Original', title: 'The original glacial water' },
  { id: 'sierra', label: 'Sierra', title: 'Clear mountain water with depth-dependent clarity, wind ripples and currents' },
];

export const WATER_CLARITY_PCT = { min: 40, max: 160, step: 5, default: 100 } as const;
export const WATER_WIND_PCT = { min: 0, max: 150, step: 5, default: 100 } as const;

export const DEFAULT_WATER: WaterSettings = { style: 'original', clarity: 1, wind: 1 };

export const WATER_URL_KEYS = { style: 'water', clarity: 'clarity', wind: 'wind' } as const;

function clampPct(value: number, min: number, max: number, fallback: number): number {
  if (!Number.isFinite(value)) return fallback;
  return Math.max(min, Math.min(max, Math.round(value)));
}

export function clarityPct(settings: WaterSettings): number {
  return clampPct(settings.clarity * 100, WATER_CLARITY_PCT.min, WATER_CLARITY_PCT.max, WATER_CLARITY_PCT.default);
}

export function windPct(settings: WaterSettings): number {
  return clampPct(settings.wind * 100, WATER_WIND_PCT.min, WATER_WIND_PCT.max, WATER_WIND_PCT.default);
}

/** Merge a partial update in HUD percent units onto `base`. */
export function withWater(
  base: WaterSettings,
  patch: { style?: string | null; clarityPct?: number; windPct?: number },
): WaterSettings {
  const style: WaterStyle = patch.style === 'sierra' || patch.style === 'original' ? patch.style : base.style;
  const clarity = patch.clarityPct === undefined
    ? base.clarity
    : clampPct(patch.clarityPct, WATER_CLARITY_PCT.min, WATER_CLARITY_PCT.max, clarityPct(base)) / 100;
  const wind = patch.windPct === undefined
    ? base.wind
    : clampPct(patch.windPct, WATER_WIND_PCT.min, WATER_WIND_PCT.max, windPct(base)) / 100;
  return { style, clarity, wind };
}

/** Read `?water=sierra&clarity=120&wind=60`. Missing or invalid values use the defaults. */
export function readWaterParams(search: string | URLSearchParams): WaterSettings {
  const params = typeof search === 'string' ? new URLSearchParams(search) : search;
  const num = (key: string) => {
    const raw = params.get(key);
    return raw === null || raw.trim() === '' ? undefined : Number(raw);
  };
  return withWater(DEFAULT_WATER, {
    style: params.get(WATER_URL_KEYS.style),
    clarityPct: num(WATER_URL_KEYS.clarity),
    windPct: num(WATER_URL_KEYS.wind),
  });
}

export function isDefaultWater(settings: WaterSettings): boolean {
  return settings.style === DEFAULT_WATER.style
    && clarityPct(settings) === WATER_CLARITY_PCT.default
    && windPct(settings) === WATER_WIND_PCT.default;
}

/** Write the settings to `url`. Defaults remove the keys so plain links stay clean. */
export function writeWaterParams(url: URL, settings: WaterSettings): URL {
  if (isDefaultWater(settings)) {
    url.searchParams.delete(WATER_URL_KEYS.style);
    url.searchParams.delete(WATER_URL_KEYS.clarity);
    url.searchParams.delete(WATER_URL_KEYS.wind);
    return url;
  }
  url.searchParams.set(WATER_URL_KEYS.style, settings.style);
  url.searchParams.set(WATER_URL_KEYS.clarity, String(clarityPct(settings)));
  url.searchParams.set(WATER_URL_KEYS.wind, String(windPct(settings)));
  return url;
}
