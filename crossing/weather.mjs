// Live weather for the explorable world. muster.mjs imports this file the first time weather is switched on, and
// nothing in it runs during the film or while the control is Off.
import { THREE } from '../vendor/crossing-cf7c979f.mjs';
import { createWeatherAir } from './weatherAir.mjs';
import { createWeatherDirector } from './weatherDirector.mjs';
import { createWeatherGround, snowShareAt } from './weatherGround.mjs';
import { createBoltLayer } from './weatherLightning.mjs';
import { createMistLayer } from './weatherMist.mjs';
import { createPrecipitationLayer } from './weatherRain.mjs';

const clamp = (x, lo = 0, hi = 1) => Math.min(hi, Math.max(lo, x));
const lerp = (a, b, t) => a + (b - a) * t;

/** The highest vertex in each quarter of the tower: the tips of its four pinnacles. */
export function pinnacleTips(tower) {
  const best = new Map(), p = new THREE.Vector3();
  tower.updateWorldMatrix(true, true);
  tower.traverse((o) => {
    if (!o.isMesh || !o.visible || !o.geometry?.attributes.position) return;
    const at = o.geometry.attributes.position;
    for (let i = 0; i < at.count; i++) {
      p.fromBufferAttribute(at, i).applyMatrix4(o.matrixWorld);
      if (p.y < 100) continue;
      const key = (p.x >= 0 ? 1 : 0) + (p.z >= 0 ? 2 : 0), top = best.get(key);
      if (!top || p.y > top.y) best.set(key, { x: p.x, y: p.y, z: p.z });
    }
  });
  return [...best.entries()].sort((a, b) => a[0] - b[0]).map(([, tip]) => tip);
}

export function createWorldWeather({ scene, camera, grade, tower, surfaces, calmLight = false, seed = 4 }) {
  const ground = createWeatherGround(surfaces);
  const tips = tower ? pinnacleTips(tower) : [];
  const director = createWeatherDirector({ seed, calmLight, aim, snowShare: snowShareAt });
  const weather = director.state;
  const rain = createPrecipitationLayer({
    scene, seed, groundAt: ground.groundAt, roofAt: ground.roofAt,
    // Rings need standing water: rivers and lakes, or level ground once it is soaked.
    ringAt: (x, z, hit) => ground.isWater(x, z) || (hit.wetness > 0.3 && Math.abs(hit.slopeX) + Math.abs(hit.slopeZ) < 0.09),
  });
  const bolt = createBoltLayer({ scene, seed });
  const mist = createMistLayer({ scene, hollows: ground.hollows, seed });
  const air = createWeatherAir();
  const eye = new THREE.Vector3(), facing = new THREE.Vector3(), lastEye = new THREE.Vector3(NaN, 0, 0);
  const drop = new THREE.Color(), veil = new THREE.Color(), bank = new THREE.Color(), grey = new THREE.Color();
  const flashTint = new THREE.Color().setRGB(0.80, 0.88, 1.0);
  let shown = false, indoors = 0, speed = 0, pending = 0, ambient = 1, night = 0;

  function aim(strike, at, towards, random) {
    const distance = Math.hypot(at.x, at.z), agl = Math.max(0, at.y - ground.surface(at.x, at.z));
    const toTower = distance > 1 ? -(at.x * towards.x + at.z * towards.z) / (distance * (Math.hypot(towards.x, towards.z) || 1)) : 0;
    const inView = distance < 7000 && distance > 60 && toTower > 0.5;
    const chance = random();
    let spot;
    if (tips.length && (strike.target === 'orthanc' || (!strike.target && inView && chance < (strike.main ? 0.8 : 0.25)))) {
      spot = tips[Math.floor(random() * tips.length)];
      strike.target = 'orthanc';
    } else {
      strike.target = 'peak';
      const near = 600 + 0.8 * agl;
      spot = ground.peakAhead(towards, random, strike.main
        ? { near, far: near + 2200 + 1.4 * agl, spread: 0.8 }
        : { near: near * 1.5, far: near + 5200 + 2.4 * agl, spread: 1.6 });
    }
    strike.x = spot.x;
    strike.y = spot.y;
    strike.z = spot.z;
    // The clouds are drawn a fixed height above the viewer, so a channel starts there, or above a taller peak.
    strike.cloudY = Math.max(at.y + 380 + 110 * random(), spot.y + 320 + 170 * random());
    const bearing = 2 * Math.PI * random(), lean = 0.32 * (strike.cloudY - spot.y);
    strike.cloudX = spot.x + lean * Math.sin(bearing);
    strike.cloudZ = spot.z + lean * Math.cos(bearing);
    strike.distance = Math.hypot(spot.x - at.x, Math.max(0, spot.y - at.y), spot.z - at.z);
  }

  function hide() {
    rain.mesh.visible = bolt.mesh.visible = mist.mesh.visible = false;
  }

  return {
    state: weather, director, ground, rain, bolt, mist, air, tips,
    set(opts) { return director.set(opts); },
    /** Advance the state. Returns it while there is weather to draw, else null. */
    advance(dt, exploring) {
      pending = 0;
      shown = exploring && weather.live;
      if (!shown) {
        hide();
        weather.struck.length = 0;
        return null;
      }
      camera.getWorldPosition(eye);
      camera.getWorldDirection(facing);
      ground.move(eye.x, eye.y, eye.z);
      director.advance(dt, eye, facing);
      if (!weather.live) { shown = false; hide(); return null; }
      indoors = ground.indoors(eye.x, eye.y, eye.z);
      speed = Number.isFinite(lastEye.x) && dt > 0 ? lerp(speed, eye.distanceTo(lastEye) / dt, 0.2) : 0;
      lastEye.copy(eye);
      pending = dt;
      ambient = 1 - 0.36 * weather.dark * weather.cover * (1 - 0.6 * night);
      return weather;
    },
    clouds: (base) => lerp(base, Math.max(base, weather.cloud), weather.cover),
    /** Cloud, haze and horizon colours, after the time of day has set them for this frame. */
    paintSky(env) {
      night = env.nightU.value;
      // A night has little light to lose. Keep the land readable under the storm.
      const dark = weather.dark * (1 - 0.65 * night), cover = weather.cover, day = 1 - night;
      const dim = 1 - 0.5 * dark;
      env.cloudCoverU.value = lerp(env.cloudCoverU.value, Math.max(env.cloudCoverU.value, weather.cloud), cover);
      for (const [node, k] of [[env.cloudLitU, dim * (1 - 0.14 * cover)], [env.cloudAmbHighU, dim], [env.cloudAmbLowU, 1 - 0.3 * dark],
        [env.zenithU, dim], [env.horizonU, 1 - 0.34 * dark], [env.hazeU, 1 - 0.34 * dark], [env.sunGlowU, 1 - 0.72 * cover]]) node.value.multiplyScalar(k);
      env.discStrengthU.value *= 1 - cover;
      // Rain pulls the warmth out of the distance. Snow lifts it towards white.
      const c = env.horizonU.value, level = 0.24 * c.r + 0.65 * c.g + 0.11 * c.b, pale = weather.whiteness * cover * day;
      grey.setRGB(level * 0.93, level * 1.0, level * 1.07);
      for (const node of [env.horizonU, env.hazeU]) {
        node.value.lerp(grey, 0.55 * weather.haze * cover);
        node.value.lerp(drop.setRGB(0.60, 0.645, 0.69), 0.42 * pale);
      }
      env.cloudLitU.value.lerp(drop.setRGB(0.72, 0.76, 0.80), 0.4 * pale);
      veil.copy(env.horizonU.value).lerp(env.hazeU.value, 0.45).multiplyScalar(0.94);
    },
    /** Dim or lift this frame's lights. Intensities only: no light is added, removed or hidden. */
    paintLight({ light, hemisphere, rim, armyLight }) {
      const key = 1 - (0.62 * weather.dark + 0.16) * weather.cover * (1 - 0.6 * night);
      const flash = indoors ? 0.15 * weather.glow : weather.glow;
      light.intensity *= key;
      rim.intensity *= key;
      hemisphere.intensity *= ambient;
      for (let i = 0; i < 3; i++) armyLight[i] *= lerp(key, ambient, 0.6);
      drop.copy(hemisphere.color).multiplyScalar(0.36 * hemisphere.intensity);
      drop.r += 0.10 * light.color.r * light.intensity;
      drop.g += 0.10 * light.color.g * light.intensity;
      drop.b += 0.10 * light.color.b * light.intensity;
      // Enough to see a flake or a drop by on the darkest night.
      drop.r = Math.max(drop.r, 0.085);
      drop.g = Math.max(drop.g, 0.105);
      drop.b = Math.max(drop.b, 0.14);
      bank.copy(veil).multiplyScalar(1.06);
      if (flash > 0) {
        hemisphere.color.lerp(flashTint, 0.5 * flash);
        hemisphere.intensity += (0.85 + 1.5 * night) * flash;
        drop.lerp(flashTint, 0.5 * flash);
      }
    },
    get ambient() { return ambient + 0.35 * weather.glow; },
    get flash() { return 0.8 * weather.glow; },
    /** Rain for the authored Night March streaks, which stand in for the drops there. */
    get marchRain() { return clamp(weather.rain * 1.5); },
    /** Draw the frame. Called with the camera in its final place. */
    render({ streaks = true } = {}) {
      rain.update(camera, weather, pending, { light: drop, streaks, hidden: indoors === 2 });
      bolt.update(camera, weather.strike);
      mist.update(eye, weather, pending, bank, speed);
      air.update(camera, weather, veil, night);
      pending = 0;
      if (indoors === 2) grade.renderFast();
      else grade.renderWeather(air.node);
    },
    get shown() { return shown; },
    /** What the page needs for sound. */
    report() {
      const { rain: r, snow, wind, storm, gust, windX, windZ } = weather;
      const right = camera.matrixWorld.elements, flow = Math.hypot(windX, windZ) || 1;
      return {
        active: shown, rain: r, snow, wind: clamp(wind * 0.62), storm, gust, shelter: indoors === 2 ? 1 : indoors ? 0.82 : 0,
        // The wind arrives from upwind.
        windPan: clamp(-(windX * right[0] + windZ * right[2]) / flow, -1, 1),
      };
    },
    strikes() {
      const right = camera.matrixWorld.elements;
      return weather.struck.map((s) => {
        const dx = s.x - eye.x, dz = s.z - eye.z, span = Math.hypot(dx, dz) || 1;
        return { distance: s.distance, strength: s.strength, pan: clamp((dx * right[0] + dz * right[2]) / span, -1, 1), target: s.target };
      });
    },
    dispose() {
      rain.dispose();
      bolt.dispose();
      mist.dispose();
    },
  };
}
