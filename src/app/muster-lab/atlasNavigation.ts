export type Place = {
  id: string;
  name: string;
  region: string;
  description: string;
  landmark?: boolean;
  aliases?: string[];
};

export type Journey = {
  id: string;
  name: string;
  description: string;
  stops: { name: string; fraction: number; description: string }[];
};

function fold(value: string) {
  return value.normalize('NFD').replace(/\p{M}/gu, '').toLowerCase().replace(/[^a-z0-9]/g, '');
}

export function findPlaces(places: Place[], query: string) {
  const key = fold(query);
  if (!key) return places;
  // Prioritise actual place names over matches on a whole region.
  const groups: Place[][] = [[], [], [], []];
  for (const place of places) {
    const names = [place.name, place.id, ...(place.aliases ?? [])].map(fold);
    if (names.includes(key)) groups[0].push(place);
    else if (names.some(name => name.startsWith(key))) groups[1].push(place);
    else if (names.some(name => name.includes(key))) groups[2].push(place);
    else if (fold(place.region).includes(key)) groups[3].push(place);
  }
  return groups.flat();
}

export function atlasTarget(params: URLSearchParams, places: Place[], journeys: Journey[]) {
  const requested = params.get('place');
  const route = journeys.some(j => j.id === requested);
  const place = requested && (route || requested === 'overview' || places.some(p => p.id === requested))
    ? requested : requested ? 'isengard' : 'overview';
  const progress = Number(params.get('progress'));
  const fraction = route && Number.isFinite(progress) ? Math.max(0, Math.min(1, progress)) : 0;
  return { place, fraction, illustrated: params.get('map') === 'illustrated' || (!requested && !params.has('map')) };
}

export function atlasLink(href: string, view: {
  id: string; illustrated: boolean; road?: {km: number; total: number} | null;
}) {
  const url = new URL(href);
  // Free roaming has no reproducible camera preset. Keep the last destination.
  if (view.id) {
    url.searchParams.set('place', view.id);
    if (view.road && view.road.km > 0) {
      url.searchParams.set('progress', String(Number((view.road.km / view.road.total).toFixed(7))));
    } else url.searchParams.delete('progress');
  }
  if (view.illustrated) url.searchParams.set('map', 'illustrated');
  else url.searchParams.delete('map');
  return url.href;
}
