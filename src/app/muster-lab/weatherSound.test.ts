import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createWeatherSound, soundControls } from './weatherSound';
import type { SoundModule, WeatherReport } from './weatherSound';

const calm: WeatherReport = { active: true, rain: 0, snow: 0, wind: 0, storm: 0, gust: 0, shelter: 0, windPan: 0 };
const rain: WeatherReport = { ...calm, rain: 0.62, wind: 0.44 };
const flush = async () => { for (let i = 0; i < 8; i++) await Promise.resolve(); };

function rig({ play }: { play?: () => Promise<boolean> } = {}) {
  const log: Array<[string, unknown?]> = [];
  const gains: Array<{ target: number; connected: boolean }> = [];
  const buses: Array<{ playing: boolean; disposed: boolean; options: { volume?: number; destination?: AudioNode } }> = [];
  const destination = { name: 'speakers' };
  const context = {
    state: 'running', currentTime: 0, destination,
    createGain() {
      const g = { target: 0, connected: false };
      gains.push(g);
      return {
        gain: {
          value: 0, cancelScheduledValues() {}, setValueAtTime() {}, cancelAndHoldAtTime() {},
          linearRampToValueAtTime(to: number) { g.target = to; log.push(['ramp', to]); },
        },
        connect(node: unknown) { assert.equal(node, destination); g.connected = true; },
        disconnect() { g.connected = false; },
      };
    },
  };
  const library = {
    createWeatherSound(_: AudioContext, options: { volume?: number; destination?: AudioNode }) {
      const bus = {
        playing: false, disposed: false, options,
        async play(patch: unknown) {
          log.push(['play', patch]);
          const ok = play ? await play() : true;
          bus.playing = ok && !bus.disposed;
          return bus.playing;
        },
        update(patch: unknown) { log.push(['update', patch]); },
        thunder(strike: unknown) { log.push(['thunder', strike]); return 1; },
        stop() { bus.playing = false; },
        dispose() { bus.disposed = true; bus.playing = false; log.push(['dispose']); },
      };
      buses.push(bus);
      return bus;
    },
  } as unknown as SoundModule;
  return { log, gains, buses, context, library, ctx: context as unknown as AudioContext };
}

const named = (log: Array<[string, unknown?]>, name: string) => log.filter(([kind]) => kind === name);

test('nothing loads until there is weather, permission and a running context', async () => {
  const r = rig();
  let loads = 0, allowed = false;
  const sound = createWeatherSound({ soundUrl: '', allowed: () => allowed, load: async () => { loads++; return r.library; } });
  sound.report(rain);
  sound.attach(r.ctx);
  await flush();
  assert.equal(loads, 0, 'muted');
  allowed = true;
  r.context.state = 'suspended';
  sound.sync();
  await flush();
  assert.equal(loads, 0, 'no gesture yet');
  r.context.state = 'running';
  sound.report(null);
  sound.report({ ...rain, active: false });
  await flush();
  assert.equal(loads, 0, 'no weather');
  sound.report(rain);
  await flush();
  assert.equal(loads, 1);
  assert.equal(r.buses.length, 1);
  assert.ok((r.buses[0].options.volume ?? 1) < 0.5, 'sits under the music');
  assert.equal(r.gains[0].target, 1);
  sound.dispose();
  assert.ok(r.buses[0].disposed && !r.gains[0].connected);
});

test('updates are limited to ten a second and carry only what changed', async () => {
  const r = rig();
  let time = 0;
  const sound = createWeatherSound({ soundUrl: '', allowed: () => true, load: async () => r.library, now: () => time });
  sound.attach(r.ctx);
  sound.report(rain);
  await flush();
  for (let frame = 1; frame <= 60; frame++) {
    time = frame * 1000 / 60;
    sound.report({ ...rain, rain: 0.62 + frame * 0.005 });
  }
  const updates = named(r.log, 'update');
  assert.ok(updates.length >= 8 && updates.length <= 10, `${updates.length} updates in a second`);
  for (const [, patch] of updates) assert.deepEqual(Object.keys(patch as object), ['rain']);
  const settled = r.log.length;
  for (let frame = 0; frame < 60; frame++) {
    time += 200;
    sound.report({ ...rain, rain: 0.92 });
  }
  assert.ok(r.log.length - settled <= 1, 'a steady state is silent on the wire');
  sound.dispose();
});

test('a gust is heard before the rain, and snow is winter', () => {
  const gust = soundControls({ ...calm, gust: 0.9, windPan: -0.7 });
  assert.equal(gust.rain, 0);
  assert.ok(gust.wind > 0.5 && gust.gust > 0.5);
  assert.equal(gust.windPan, -0.7);
  assert.equal(soundControls({ ...calm, snow: 0.8 }).season, 3);
  assert.notEqual(soundControls(rain).season, 3);
  const wild = soundControls({ ...calm, rain: 7, wind: NaN, windPan: -9 });
  assert.deepEqual([wild.rain, wild.wind, wild.windPan], [1, 0, -1]);
});

test('each strike is one thunderclap, and only while weather can be heard', async () => {
  const r = rig();
  let allowed = true;
  const sound = createWeatherSound({ soundUrl: '', allowed: () => allowed, load: async () => r.library });
  sound.strike({ distance: 900, strength: 1, pan: 0 });
  sound.attach(r.ctx);
  sound.report(rain);
  await flush();
  sound.strike({ distance: 1800, strength: 0.9, pan: -0.4, target: 'orthanc' });
  sound.strike({ distance: NaN, strength: 1, pan: 0 });
  allowed = false;
  sound.strike({ distance: 700, strength: 1, pan: 0 });
  assert.deepEqual(named(r.log, 'thunder'), [['thunder', { distance: 1800, pan: -0.4, strength: 0.9 }]]);
  sound.dispose();
});

test('weather going off, or the page muting, fades out and then stops', async (t) => {
  t.mock.timers.enable({ apis: ['setTimeout'] });
  for (const stop of ['off', 'mute'] as const) {
    const r = rig();
    let allowed = true;
    const sound = createWeatherSound({ soundUrl: '', allowed: () => allowed, load: async () => r.library });
    sound.attach(r.ctx);
    sound.report(rain);
    await flush();
    if (stop === 'off') sound.report(null);
    else { allowed = false; sound.sync(); }
    assert.equal(r.gains[0].target, 0);
    t.mock.timers.tick(500);
    assert.ok(r.buses[0].playing, 'still fading');
    t.mock.timers.tick(700);
    assert.ok(r.buses[0].disposed && !r.gains[0].connected, 'stopped');
    allowed = true;
    sound.report(rain);
    await flush();
    assert.equal(r.buses.length, 2, 'and can start again');
    sound.dispose();
  }
});

test('coming back during the fade keeps the same voice', async (t) => {
  t.mock.timers.enable({ apis: ['setTimeout'] });
  const r = rig();
  const sound = createWeatherSound({ soundUrl: '', allowed: () => true, load: async () => r.library });
  sound.attach(r.ctx);
  sound.report(rain);
  await flush();
  sound.report(null);
  t.mock.timers.tick(400);
  sound.report(rain);
  t.mock.timers.tick(5000);
  assert.equal(r.buses.length, 1);
  assert.ok(r.buses[0].playing);
  assert.equal(r.gains[0].target, 1);
  sound.dispose();
});

test('weather that ends while the sound is loading never starts', async () => {
  for (const end of ['off', 'dispose'] as const) for (const during of ['module', 'worklet'] as const) {
    let open = () => {};
    const gate = new Promise<void>((done) => { open = done; });
    const r = rig(during === 'worklet' ? { play: async () => { await gate; return true; } } : {});
    const sound = createWeatherSound({ soundUrl: '', allowed: () => true,
      load: async () => { if (during === 'module') await gate; return r.library; } });
    sound.attach(r.ctx);
    sound.report(rain);
    await flush();
    if (end === 'off') sound.report(null);
    else sound.dispose();
    open();
    await flush();
    assert.ok(r.buses.every((bus) => bus.disposed && !bus.playing), `${end} during ${during}`);
    assert.ok(r.gains.every((g) => !g.connected), `${end} during ${during}`);
    sound.dispose();
  }
});

test('a failed load is quiet, is not retried every frame, and is tried again with the next weather', async () => {
  const r = rig();
  let loads = 0;
  const sound = createWeatherSound({ soundUrl: '', allowed: () => true, load: async () => {
    if (++loads === 1) throw new Error('offline');
    return r.library;
  } });
  sound.attach(r.ctx);
  for (let i = 0; i < 30; i++) { sound.report(rain); await flush(); }
  assert.equal(loads, 1);
  sound.strike({ distance: 900, strength: 1, pan: 0 });
  sound.report(null);
  sound.report(rain);
  await flush();
  assert.equal(loads, 2);
  assert.ok(r.buses[0].playing);
  sound.dispose();

  const broken = rig({ play: () => Promise.reject(new Error('Weather sound needs AudioWorklet')) });
  const quiet = createWeatherSound({ soundUrl: '', allowed: () => true, load: async () => broken.library });
  quiet.attach(broken.ctx);
  quiet.report(rain);
  await flush();
  assert.ok(broken.buses[0].disposed && !broken.gains[0].connected);
  quiet.dispose();
});

test('attaching the same context on every gesture changes nothing', async () => {
  const r = rig();
  const sound = createWeatherSound({ soundUrl: '', allowed: () => true, load: async () => r.library });
  sound.attach(r.ctx);
  sound.report(rain);
  await flush();
  for (let i = 0; i < 5; i++) sound.attach(r.ctx);
  await flush();
  assert.equal(r.buses.length, 1);
  assert.ok(r.buses[0].playing);
  sound.dispose();
});
