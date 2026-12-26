import assert from 'node:assert/strict';
import test from 'node:test';
import { atlasLink, atlasTarget, findPlaces } from './atlasNavigation';

const places = [
  { id: 'west', name: 'West Lórien', region: 'Lórien', description: '' },
  { id: 'lorien', name: 'Lothlórien', region: 'Wilderland', aliases: ['Lórien'], description: '' },
  { id: 'helms-deep', name: 'Helm’s Deep', region: 'Rohan', description: '' },
];
const journeys = [{ id: 'walk', name: 'Walk', stops: [], description: '' }];

test('search accepts plain spelling, aliases, regions and apostrophes', () => {
  assert.deepEqual(findPlaces(places, 'lorien').map(p => p.id), ['lorien', 'west']);
  assert.equal(findPlaces(places, "Helm's Deep")[0].id, 'helms-deep');
  assert.equal(findPlaces(places, 'ROHAN')[0].id, 'helms-deep');
  assert.deepEqual(findPlaces(places, 'gondor'), []);
});

test('atlas links preserve map mode, journey distance and unrelated options', () => {
  const href = atlasLink('https://example.org/atlas/?localAssets=1', {
    id: 'walk', illustrated: true, road: { km: 25, total: 100 },
  });
  const target = (link: string) => atlasTarget(new URL(link).searchParams, places, journeys);
  assert.equal(new URL(href).searchParams.get('localAssets'), '1');
  assert.deepEqual(target(href), {place: 'walk', fraction: .25, illustrated: true});
  assert.equal(target(href.replace('0.25', 'xyz')).fraction, 0);
  assert.equal(target(href.replace('0.25', '5')).fraction, 1);
  assert.equal(target(href.replace('walk', 'lost')).place, 'isengard');
  const next = atlasLink(href, {id: 'west', illustrated: false});
  assert.deepEqual(target(next), {place: 'west', fraction: 0, illustrated: false});
  assert.equal(new URL(next).searchParams.has('progress'), false);
});

test('the atlas opens on the illustrated continent and explicit 3D links round trip', () => {
  const start = atlasTarget(new URLSearchParams(), places, journeys);
  assert.deepEqual(start, {place: 'overview', illustrated: true, fraction: 0});
  const relief = atlasLink('https://example.org/atlas/', {id:'overview', illustrated:false});
  assert.equal(atlasTarget(new URL(relief).searchParams, places, journeys).illustrated, false);
});
