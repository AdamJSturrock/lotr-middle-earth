// The weather choice for the HUD and its URL persistence.
// Mirrors WEATHER_MODES in public/crossing/weatherDirector.mjs
// (kept separate so the HUD bundle never pulls in the engine or Three.js).

export type WeatherMode = 'off' | 'rain' | 'storm' | 'snow';

export const WEATHER_OPTIONS: ReadonlyArray<{ id: WeatherMode; label: string; title: string }> = [
  { id: 'off', label: 'Off', title: 'The sky as set above, with no weather' },
  { id: 'rain', label: 'Rain', title: 'Steady rain, falling as snow on the high peaks' },
  { id: 'storm', label: 'Storm front', title: 'A thunderstorm that gusts, falls quiet, breaks overhead and clears' },
  { id: 'snow', label: 'Snow', title: 'Snow across every realm' },
];

export const DEFAULT_WEATHER: WeatherMode = 'off';

export const WEATHER_URL_KEY = 'weather';

export function isWeatherMode(value: unknown): value is WeatherMode {
  return WEATHER_OPTIONS.some((option) => option.id === value);
}

/** Read `?weather=storm`. Missing or unknown values mean no weather. */
export function readWeatherParam(search: string | URLSearchParams): WeatherMode {
  const params = typeof search === 'string' ? new URLSearchParams(search) : search;
  const value = params.get(WEATHER_URL_KEY)?.trim().toLowerCase();
  return isWeatherMode(value) ? value : DEFAULT_WEATHER;
}

/** Write the choice to `url`. Off removes the key so plain links stay clean. */
export function writeWeatherParam(url: URL, mode: WeatherMode): URL {
  if (mode === DEFAULT_WEATHER) url.searchParams.delete(WEATHER_URL_KEY);
  else url.searchParams.set(WEATHER_URL_KEY, mode);
  return url;
}
