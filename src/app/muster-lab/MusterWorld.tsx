'use client';

import { useEffect, useMemo, useRef, useState } from 'react';
import styles from './world.module.css';

const basePath = process.env.NEXT_PUBLIC_BASE_PATH || '';

type Place = {
  id: string;
  name: string;
  region: string;
  x: number;
  z: number;
  range: number;
  description: string;
};

type View = {
  id: string;
  road?: {km: number; total: number} | null;
  altitude: number;
  distance: number;
  bearing: number;
  kmPerPixel: number;
  busy: boolean;
  error?: string;
};

type World = { go(id: string, fraction?: number): void; dispose(): void };
type WorldModule = {
  places: Place[];
  mountWorld(options: {
    canvas: HTMLCanvasElement;
    labels: HTMLDivElement;
    place: string;
    onView(view: View): void;
    signal: AbortSignal;
  }): Promise<World>;
};

const directions = ['N', 'NE', 'E', 'SE', 'S', 'SW', 'W', 'NW'];
const kilometres = new Intl.NumberFormat('en-GB', { maximumFractionDigits: 1 });
const whole = new Intl.NumberFormat('en-GB', { maximumFractionDigits: 0 });

function lengthLabel(km: number) {
  if (km !== 0 && Math.abs(km) < 1) return `${whole.format(km * 1000)} m`;
  return `${(Math.abs(km) < 10 ? kilometres : whole).format(km)} km`;
}

function scaleBar(kmPerPixel: number) {
  if (!Number.isFinite(kmPerPixel) || kmPerPixel <= 0) return null;
  // Choose the largest 1, 2 or 5 interval that fits in 100 CSS pixels.
  const limit = kmPerPixel * 100;
  const step = 10 ** Math.floor(Math.log10(limit));
  const km = step * (limit >= 5 * step ? 5 : limit >= 2 * step ? 2 : 1);
  return { width: km / kmPerPixel, label: lengthLabel(km) };
}

function sharePlace(id: string) {
  // Free roaming has no reproducible camera preset. Keep the last destination.
  if (!id) return;
  const url = new URL(window.location.href);
  if (url.searchParams.get('place') === id) return;
  url.searchParams.set('place', id);
  window.history.replaceState(window.history.state, '', url);
}

function Readout({ view, place, follow }: { view: View; place?: Place; follow(fraction: number): void }) {
  const degrees = ((Math.round(view.bearing) % 360) + 360) % 360;
  const heading = directions[Math.round(degrees / 45) % 8];
  const scale = scaleBar(view.kmPerPixel);
  return (
    <section className={styles.readout} aria-label="Current view">
      {view.road && (
        <div className={styles.place}>
          <h2>Road to Helm’s Deep</h2>
          <label className={styles.journey}>
            <span>{lengthLabel(view.road.km)} of {lengthLabel(view.road.total)}</span>
            <input type="range" aria-label="Distance along the road from Isengard" min="0" max="1000"
              defaultValue={Math.round(view.road.km / view.road.total * 1000)}
              onChange={e => follow(e.target.valueAsNumber / 1000)} />
          </label>
          <a className={styles.vision} href={basePath + '/muster-lab/?mode=fly&march=pikes'}>Join the column ↗</a>
        </div>
      )}
      {place && (
        <div className={styles.place}>
          <h2>{place.name}</h2>
          <p>{place.description}</p>
          {place.id === 'isengard' && (
            <a href={basePath + '/muster-lab/?mode=fly&look=ese'} className={styles.vision}>Look to Mordor ↗</a>
          )}
        </div>
      )}
      <div className={styles.metrics}>
        <span>{lengthLabel(view.distance)} from Isengard</span>
        <span title="Altitude above sea level">
          <svg aria-hidden="true" width="17" height="14" viewBox="0 0 20 16">
            <path d="M1 14 8 2l4 7 3-5 4 10H1Zm4-7 3 1 2-2" />
          </svg>
          Alt {lengthLabel(view.altitude)}
        </span>
        <span title="Compass bearing">
          <svg aria-hidden="true" width="18" height="18" viewBox="0 0 20 20">
            <circle cx="10" cy="10" r="9" opacity=".6" />
            <g transform={`rotate(${degrees} 10 10)`}>
              <path d="M10 3 13 11 10 10 7 11Z" fill="currentColor" />
              <path d="M10 17 7 11 10 10 13 11Z" opacity=".65" />
            </g>
          </svg>
          {heading} {String(degrees).padStart(3, '0')}°
        </span>
        {scale && (
          <span className={styles.scale} title="Map scale">
            <i style={{ width: scale.width }} />{scale.label}
          </span>
        )}
      </div>
    </section>
  );
}

export default function MusterWorld() {
  const canvas = useRef<HTMLCanvasElement>(null);
  const labels = useRef<HTMLDivElement>(null);
  const world = useRef<World | null>(null);
  const [places, setPlaces] = useState<Place[]>([]);
  const [view, setView] = useState<View | null>(null);
  const [ready, setReady] = useState(false);
  const [failure, setFailure] = useState('');
  const [hidden, setHidden] = useState(false);
  const groups = useMemo(() => {
    const regions = new Map<string, Place[]>();
    for (const place of places) {
      const group = regions.get(place.region);
      if (group) group.push(place);
      else regions.set(place.region, [place]);
    }
    return Array.from(regions);
  }, [places]);

  useEffect(() => {
    const controller = new AbortController();
    const { signal } = controller;
    const onKey = (event: KeyboardEvent) => {
      if (event.code !== 'KeyH' || event.repeat || event.metaKey || event.ctrlKey || event.altKey ||
          event.defaultPrevented || event.target instanceof HTMLSelectElement ||
          event.target instanceof HTMLInputElement || event.target instanceof HTMLTextAreaElement ||
          (event.target instanceof HTMLElement && event.target.isContentEditable)) return;
      setHidden(value => !value);
    };

    async function start() {
      const path = basePath + '/crossing/musterWorld.mjs';
      const { places, mountWorld } = await import(/* webpackIgnore: true */ /* turbopackIgnore: true */ path) as WorldModule;
      if (signal.aborted || !canvas.current || !labels.current) return;
      const requested = new URLSearchParams(window.location.search).get('place');
      const place = requested && (requested === 'overview' || requested === 'deeping-road' || places.some(p => p.id === requested))
        ? requested : 'isengard';
      setPlaces(places);
      let lastId: string | undefined;
      const handle = await mountWorld({
        canvas: canvas.current, labels: labels.current, place, signal,
        onView(next) {
          if (signal.aborted) return;
          if (next.id !== lastId) {
            lastId = next.id;
            sharePlace(next.id);
          }
          setView({ ...next });
        },
      });
      if (signal.aborted) {
        handle.dispose();
        return;
      }
      world.current = handle;
      window.addEventListener('keydown', onKey, { signal });
      setReady(true);
    }
    start().catch(() => {
      if (!signal.aborted) setFailure('Middle-earth could not load. Reload the page to try again.');
    });
    return () => {
      controller.abort();
      world.current?.dispose();
      world.current = null;
    };
  }, []);

  function go(id: string) {
    if (!world.current) return;
    world.current.go(id);
    sharePlace(id);
    canvas.current?.focus({ preventScroll: true });
  }

  const error = view?.error || failure;
  const loading = !ready || !view;
  const showHud = !hidden || !!error || loading;
  const current = places.find(p => p.id === view?.id);

  return (
    <main className={styles.world} aria-label="Middle-earth atlas">
      <canvas ref={canvas} className={styles.canvas} tabIndex={0} aria-label="Explore Middle-earth in 3D" />
      <div ref={labels} className={styles.labels} hidden={!showHud} />
      {showHud && (
        <header className={styles.nav}>
          <div className={styles.title}>
            <a href={basePath + '/muster-lab/?mode=fly'}>
              <svg aria-hidden="true" width="16" height="14" viewBox="0 0 16 14">
                <path d="M15 7H1m6-6L1 7l6 6" />
              </svg>
              The Muster
            </a>
            <h1>Middle-earth</h1>
          </div>
          {!loading && !error && (
            <div className={styles.actions}>
              <div className={styles.destination}>
                <select aria-label="Destination" value={view?.road ? 'deeping-road' : current?.id ?? ''} onChange={e => go(e.target.value)}>
                  <option value="" disabled>Choose a place</option>
                  <option value="deeping-road">Road to Helm’s Deep</option>
                  {groups.map(([region, destinations]) => (
                    <optgroup key={region} label={region}>
                      {destinations.map(p => <option key={p.id} value={p.id}>{p.name}</option>)}
                    </optgroup>
                  ))}
                </select>
                <svg aria-hidden="true" width="12" height="8" viewBox="0 0 12 8">
                  <path d="m1 1 5 5 5-5" />
                </svg>
              </div>
              <button type="button" onClick={() => go('overview')} aria-pressed={view?.id === 'overview'}>
                <svg aria-hidden="true" width="16" height="16" viewBox="0 0 18 18">
                  <circle cx="9" cy="9" r="8" />
                  <ellipse cx="9" cy="9" rx="3.5" ry="8" />
                  <path d="M1 9h16" />
                </svg>
                Overview
              </button>
            </div>
          )}
        </header>
      )}
      {error ? (
        <p role="alert" className={styles.notice}>{error}</p>
      ) : loading ? (
        <p role="status" className={styles.notice}>Loading Middle-earth…</p>
      ) : showHud && (
        <>
          {view.busy && <span role="status" className={styles.busy}>Loading terrain…</span>}
          <Readout place={current} view={view} follow={fraction => world.current?.go('deeping-road', fraction)} />
          <div className={styles.hints}>
            <span className={styles.mouse}>Drag to orbit · Scroll to zoom · WASD or right-drag to pan</span>
            <span className={styles.touch}>Drag to orbit · Pinch to zoom</span>
            <button type="button" aria-keyshortcuts="H" onClick={() => setHidden(true)}>
              <kbd>H</kbd> Hide UI
            </button>
          </div>
        </>
      )}
      {!showHud && (
        <button className={styles.restore} type="button" aria-keyshortcuts="H" onClick={() => setHidden(false)}>
          Show UI
        </button>
      )}
    </main>
  );
}
