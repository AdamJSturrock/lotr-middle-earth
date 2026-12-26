'use client';

import { useCallback, useEffect, useRef, useState } from 'react';
import { AtlasPicker, type IndexMode } from './AtlasPicker';
import { atlasLink, atlasTarget, type Journey, type Place } from './atlasNavigation';
import styles from './world.module.css';

const basePath = process.env.NEXT_PUBLIC_BASE_PATH || '';

type View = {
  id: string;
  road?: {km: number; total: number; playing: boolean} | null;
  illustrated: boolean;
  unavailable3D: boolean;
  altitude: number;
  distance: number;
  bearing: number;
  kmPerPixel: number;
  busy: boolean;
  error?: string;
};

type World = {
  go(id: string, fraction?: number): void;
  play(playing: boolean): void;
  setIllustrated(value: boolean): void;
  dispose(): void;
};
type WorldModule = {
  places: Place[];
  journeys: Journey[];
  mountWorld(options: {
    canvas: HTMLCanvasElement;
    paper: HTMLCanvasElement;
    illustrated: boolean;
    fraction: number;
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

function JourneyPlayer({ journey, road, world }: {
  journey: Journey; road: NonNullable<View['road']>; world: World;
}) {
  const { id, name, stops } = journey;
  const { km, total, playing } = road;
  const fraction = km / total;
  // Include the exact stop on round trips through a seven-decimal URL.
  let stage = 0;
  while (stage + 1 < stops.length && stops[stage + 1].fraction <= fraction + 1e-7) stage++;
  const stop = stops[stage];
  const toggle = playing ? 'Pause' : fraction >= 1 ? 'Replay' : 'Play';
  return (
    <div className={styles.player}>
      <div className={styles.eyebrow}>{name} · {stage + 1} / {stops.length}</div>
      <div className={styles.stages}>
        <h2>{stop.name}</h2>
        <svg aria-hidden="true" width="14" height="8" viewBox="0 0 14 8"><path d="m1 1 6 6 6-6" /></svg>
        <select aria-label="Journey stop" value={stage}
          onChange={e => world.go(id, stops[Number(e.target.value)].fraction)}>
          {stops.map((s, i) => <option key={i} value={i}>{i+1}. {s.name}</option>)}
        </select>
      </div>
      <p>{stop.description}</p>
      <div className={styles.transport}>
        <button type="button" aria-label="Previous stop" title="Previous stop" disabled={!stage}
          onClick={() => world.go(id, stops[stage - 1].fraction)}>
          <svg aria-hidden="true" width="16" height="16" viewBox="0 0 16 16"><path d="M3 2v12m10-12L6 8l7 6Z" /></svg>
        </button>
        <button type="button" className={styles.play} aria-label={toggle + ' journey'} aria-keyshortcuts="Space"
          title={toggle + ' (Space)'} onClick={() => world.play(!playing)}>
          <svg aria-hidden="true" width="18" height="18" viewBox="0 0 18 18">
            <path d={playing ? 'M4 3h3v12H4zM11 3h3v12h-3z' : 'M4 2v14l12-7z'} />
          </svg>
        </button>
        <button type="button" aria-label="Next stop" title="Next stop" disabled={stage === stops.length - 1}
          onClick={() => world.go(id, stops[stage + 1].fraction)}>
          <svg aria-hidden="true" width="16" height="16" viewBox="0 0 16 16"><path d="M13 2v12M3 2l7 6-7 6Z" /></svg>
        </button>
        <div className={styles.timeline}>
          <span>{lengthLabel(km)} of {lengthLabel(total)}</span>
          <input type="range" aria-label="Journey progress" min="0" max="10000"
            aria-valuetext={lengthLabel(km) + ' of ' + lengthLabel(total)}
            value={Math.round(fraction * 10000)}
            onChange={e => world.go(id, e.target.valueAsNumber / 10000)} />
        </div>
      </div>
      {id === 'deeping-road' && (
        <a className={styles.vision} href={basePath + '/muster-lab/?mode=fly&march=pikes'}>Join the column ↗</a>
      )}
    </div>
  );
}

function Readout({ view, place, journey, world }: {
  view: View; place?: Place; journey?: Journey; world: World;
}) {
  const degrees = ((Math.round(view.bearing) % 360) + 360) % 360;
  const heading = directions[Math.round(degrees / 45) % 8];
  const scale = scaleBar(view.kmPerPixel);
  return (
    <section className={styles.readout} aria-label="Current view">
      {view.road && journey && <JourneyPlayer journey={journey} road={view.road} world={world} />}
      {place && (
        <div className={styles.place}>
          <div className={styles.eyebrow}>{place.region}</div>
          <h2>{place.name}</h2>
          <p>{place.description}</p>
          {!view.unavailable3D && <a className={styles.vision} href={basePath + '/muster-lab/?mode=fly&place=' + encodeURIComponent(place.id)}>
            Fly here ↗
          </a>}
          {place.id === 'isengard' && (
            <a href={basePath + '/muster-lab/?mode=fly&look=ese'} className={styles.vision}>Look to Mordor ↗</a>
          )}
        </div>
      )}
      {!view.road && <div className={styles.metrics}>
        <span>{lengthLabel(view.distance)} from Isengard</span>
        {!view.illustrated && <span title="Altitude above sea level">
          <svg aria-hidden="true" width="17" height="14" viewBox="0 0 20 16">
            <path d="M1 14 8 2l4 7 3-5 4 10H1Zm4-7 3 1 2-2" />
          </svg>
          Alt {lengthLabel(view.altitude)}
        </span>}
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
      </div>}
    </section>
  );
}

export default function MusterWorld() {
  const canvas = useRef<HTMLCanvasElement>(null);
  const paper = useRef<HTMLCanvasElement>(null);
  const labels = useRef<HTMLDivElement>(null);
  const world = useRef<World | null>(null);
  const [places, setPlaces] = useState<Place[]>([]);
  const [journeys, setJourneys] = useState<Journey[]>([]);
  const [picker, setPicker] = useState<IndexMode | null>(null);
  const [view, setView] = useState<View | null>(null);
  const [handle, setHandle] = useState<World | null>(null);
  const [failure, setFailure] = useState('');
  const [hidden, setHidden] = useState(false);
  const dismiss = useCallback(() => setPicker(null), []);
  const go = useCallback((id: string, in3D = false) => {
    setPicker(null);
    world.current?.go(id);
    if (in3D) world.current?.setIllustrated(false);
    const active = paper.current?.hidden ? canvas : paper;
    active.current?.focus({ preventScroll: true });
  }, []);

  useEffect(() => {
    const controller = new AbortController();
    const { signal } = controller;
    let playing = false;
    let following = false;
    let deferredLink: number | undefined;
    const onKey = (event: KeyboardEvent) => {
      if (event.repeat || event.metaKey || event.ctrlKey || event.altKey ||
          event.defaultPrevented || event.target instanceof HTMLSelectElement ||
          event.target instanceof HTMLInputElement || event.target instanceof HTMLTextAreaElement ||
          (event.target instanceof HTMLElement && event.target.isContentEditable)) return;
      if (event.code === 'KeyH') setHidden(value => !value);
      if (event.key === '/' || event.code === 'KeyJ') {
        event.preventDefault();
        setHidden(false);
        setPicker(event.key === '/' ? 'Places' : 'Journeys');
      }
      if (event.code === 'Space' && following && !(event.target instanceof HTMLButtonElement)) {
        event.preventDefault();
        world.current?.play(!playing);
      }
    };

    async function start() {
      const path = basePath + '/crossing/musterWorld.mjs';
      const { places, journeys, mountWorld } = await import(/* webpackIgnore: true */ /* turbopackIgnore: true */ path) as WorldModule;
      if (signal.aborted || !canvas.current || !paper.current || !labels.current) return;
      const target = atlasTarget(new URLSearchParams(window.location.search), places, journeys);
      setPlaces(places);
      setJourneys(journeys);
      let lastLink = '';
      let lastWrite = -Infinity;
      const share = (next: View) => {
        const href = atlasLink(window.location.href, next);
        if (window.location.href !== href) window.history.replaceState(window.history.state, '', href);
        lastWrite = performance.now();
      };
      const handle = await mountWorld({
        canvas: canvas.current, paper: paper.current, labels: labels.current, ...target, signal,
        onView(next) {
          if (signal.aborted) return;
          following = !!next.road;
          playing = !!next.road?.playing;
          // Keep the address shareable without flooding browser history during playback or a scrub.
          const key = next.id + '/' + next.illustrated + '/' + playing;
          const delay = lastWrite + 600 - performance.now();
          clearTimeout(deferredLink);
          if (lastLink !== key || (following && delay <= 0)) share(next);
          else if (following && !playing) deferredLink = window.setTimeout(() => share(next), delay);
          lastLink = key;
          setView({ ...next });
        },
      });
      if (signal.aborted) {
        handle.dispose();
        return;
      }
      world.current = handle;
      window.addEventListener('keydown', onKey, { signal });
      setHandle(handle);
    }
    start().catch(() => {
      if (!signal.aborted) setFailure('Middle-earth could not load. Reload the page to try again.');
    });
    return () => {
      controller.abort();
      clearTimeout(deferredLink);
      world.current?.dispose();
      world.current = null;
    };
  }, []);

  const error = view?.error || failure;
  const loading = !handle || !view;
  const showHud = !hidden || !!error || loading;
  const current = places.find(p => p.id === view?.id);

  const journey = journeys.find(j => j.id === view?.id);

  return (
    <main className={styles.world} aria-label="Middle-earth atlas">
      <canvas ref={canvas} className={styles.canvas} tabIndex={0} aria-label="Explore Middle-earth in 3D" />
      <canvas ref={paper} className={styles.canvas} hidden tabIndex={0} aria-label="Illustrated map of Middle-earth" />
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
              <button type="button" aria-haspopup="dialog" aria-keyshortcuts="/" title="Find a place (/)"
                onClick={() => setPicker('Places')}>
                <svg aria-hidden="true" width="17" height="17" viewBox="0 0 18 18">
                  <circle cx="7.5" cy="7.5" r="5.75" /><path d="m12 12 4.5 4.5" />
                </svg>
                Places
              </button>
              <button type="button" aria-haspopup="dialog" aria-keyshortcuts="J" title="Choose a journey (J)"
                onClick={() => setPicker('Journeys')}>
                <svg aria-hidden="true" width="18" height="18" viewBox="0 0 18 18">
                  <circle cx="3" cy="14" r="2" /><circle cx="15" cy="4" r="2" />
                  <path d="M5 14h8a2.5 2.5 0 0 0 0-5H5a2.5 2.5 0 0 1 0-5h8" />
                </svg>
                Journeys
              </button>
              <button type="button" aria-label="Overview" title="Overview" onClick={() => go('overview')} aria-pressed={view?.id === 'overview'}>
                <svg aria-hidden="true" width="16" height="16" viewBox="0 0 18 18">
                  <circle cx="9" cy="9" r="8" />
                  <ellipse cx="9" cy="9" rx="3.5" ry="8" />
                  <path d="M1 9h16" />
                </svg>
                <span>Overview</span>
              </button>
              <button type="button" disabled={view.unavailable3D} aria-label={view.illustrated ? 'Show 3D terrain' : 'Show illustrated map'}
                title={view.unavailable3D ? '3D terrain requires graphics acceleration' : view.illustrated ? 'Show 3D terrain' : 'Show illustrated map'}
                onClick={() => handle.setIllustrated(!view.illustrated)}>
                <svg aria-hidden="true" width="18" height="18" viewBox="0 0 18 18">
                  <path d={view.illustrated ? 'M1 15 7 3l4 8 2-4 4 8ZM5 7l2 1 1-2' : 'M1 4l5-2 6 2 5-2v12l-5 2-6-2-5 2ZM6 2v12m6-10v12'} />
                </svg>
                {view.illustrated ? '3D' : 'Map'}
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
          <Readout place={current} journey={journey} view={view} world={handle} />
          {picker && <AtlasPicker mode={picker} places={places} journeys={journeys} choose={go} dismiss={dismiss} />}
          <div className={styles.hints}>
            <span className={styles.mouse}>{view.illustrated
              ? 'Drag to pan · Scroll or double-click to zoom'
              : 'Drag to orbit · Scroll to zoom · WASD or right-drag to pan'}</span>
            <span className={styles.touch}>{view.illustrated ? 'Drag to pan' : 'Drag to orbit'} · Pinch to zoom</span>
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
