import { memo, useEffect, useRef, useState } from 'react';
import { findPlaces, type Journey, type Place } from './atlasNavigation';
import styles from './world.module.css';

export type IndexMode = 'Places' | 'Journeys';

export const AtlasPicker = memo(function AtlasPicker({ mode, places, journeys, choose, dismiss }: {
  mode: IndexMode;
  places: Place[];
  journeys: Journey[];
  choose(id: string, in3D: boolean): void;
  dismiss(): void;
}) {
  const dialog = useRef<HTMLDialogElement>(null);
  const [query, setQuery] = useState('');
  const [landmarks, setLandmarks] = useState(false);
  const matches = findPlaces(landmarks ? places.filter(place => place.landmark) : places, query);
  const search = mode === 'Places';

  function select(id: string) {
    // Release the modal focus trap before the map takes keyboard control.
    dialog.current?.close();
    choose(id, search && landmarks);
  }

  useEffect(() => {
    const panel = dialog.current!;
    panel.showModal();
    panel.querySelector<HTMLElement>('input, [data-row]')?.focus();
    return () => panel.close();
  }, []);

  return (
    <dialog ref={dialog} className={styles.picker} aria-label={mode} onCancel={dismiss}
      onClick={event => { if (event.target === event.currentTarget) dismiss(); }}
      onKeyDown={event => {
        event.stopPropagation();
        if (event.nativeEvent.isComposing) return;
        if (event.key === 'Escape') {
          event.preventDefault();
          dismiss();
          return;
        }
        if (!['ArrowDown', 'ArrowUp', 'Enter'].includes(event.key)) return;
        const rows = Array.from(event.currentTarget.querySelectorAll<HTMLButtonElement>('[data-row]'));
        const active = rows.findIndex(row => row === event.target);
        if (event.key === 'Enter' && event.target instanceof HTMLInputElement) rows[0]?.click();
        if (event.key === 'ArrowDown' || event.key === 'ArrowUp') {
          event.preventDefault();
          if (event.key === 'ArrowDown') rows[active + 1]?.focus();
          else if (active === 0) event.currentTarget.querySelector('input')?.focus();
          else rows[active - 1]?.focus();
        }
      }}>
      <div className={styles.panel}>
        <header>
          <h2>{mode} <small>{search ? matches.length : journeys.length}</small></h2>
          <button type="button" onClick={dismiss} aria-label="Close">
            <svg aria-hidden="true" width="16" height="16" viewBox="0 0 16 16"><path d="M2 2l12 12M2 14 14 2" /></svg>
          </button>
        </header>
        {search && (
          <input type="search" aria-label="Find a place or region" placeholder="Find a place or region"
            autoComplete="off" value={query} onChange={event => setQuery(event.target.value)} />
        )}
        {search && (
          <div className={styles.scope} role="group" aria-label="Places to show">
            <button type="button" aria-pressed={!landmarks} onClick={() => setLandmarks(false)}>All places</button>
            <button type="button" aria-pressed={landmarks} onClick={() => setLandmarks(true)}>3D landmarks</button>
          </div>
        )}
        <div className={styles.results} key={String(landmarks) + query}>
          {search ? matches.length ? matches.map(p => (
            <button type="button" key={p.id} data-row onClick={() => select(p.id)}>
              <strong>{p.name}</strong>
              <span>{p.region}</span>
            </button>
          )) : <p role="status">No places found. Try another name or region.</p> : journeys.map(j => (
            <button type="button" className={styles.itinerary} key={j.id} data-row onClick={() => select(j.id)}>
              <strong>{j.name}</strong>
              <span>{j.stops.length} stops</span>
              <p>{j.description}</p>
            </button>
          ))}
        </div>
      </div>
    </dialog>
  );
});
