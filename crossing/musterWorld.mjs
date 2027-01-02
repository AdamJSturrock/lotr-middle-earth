import { districts } from './atlasDistricts.mjs';
import { createWildlife } from './atlasWildlife.mjs';
import { initRaster } from './raster.mjs';
import { THREE, OrbitControls } from '../vendor/crossing-cf7c979f.mjs';
import { makeSurface } from './atlasSurface.mjs';
import { createPaths } from './atlasPaths.mjs';
import { createJourneyLine, journeys, sampleJourney } from './atlasJourney.mjs';
import { roads } from './atlasRoads.mjs';
import { createVolcano } from './atlasVolcano.mjs';
import { createMountainBeacons } from './mountainBeacons.mjs';
import { places as majorPlaces, extraPlaces } from './atlasPlaces.mjs';
import { viewpoints } from './atlasViewpoints.mjs';
import { createChart } from './atlasChart.mjs';
import { createSettlements } from './atlasSettlements.mjs';
import { createWoodland } from './atlasForest.mjs';
import { rivers } from './atlasWaters.mjs';
import { sample } from './atlasTerrain.mjs';
import { createSites, releaseTree } from './atlasSites.mjs';
const landmarks = new Set(['isengard','helms-deep','edoras','minas-tirith','mount-doom','barad-dur','weathertop']);
export const places = [...majorPlaces, ...extraPlaces].map(p => ({
  ...p, landmark: districts.has(p.id) || landmarks.has(p.id),
}));
export { journeys };
const byId = new Map(places.map(p => [p.id, p]));
const itinerary = new Set(journeys.map(j => j.id));

const { sin, cos, min, max, hypot } = Math;
const { uniform, positionWorldDirection, smoothstep, mix, mx_noise_float } = THREE.TSL;
const { clamp, degToRad, lerp } = THREE.MathUtils;
const keyPlaces = ['isengard', 'barad-dur', 'minas-tirith', 'shire', 'rivendell', 'erebor',
  'mirkwood', 'grey-havens', 'sea-of-rhun', 'moria', 'umbar', 'helms-deep', 'fangorn', 'mount-doom'];

// At map scales, a physical river is less than a pixel wide. A second thin
// stroke keeps the same channels readable from orbit without widening them.
function chart(scene, labels, go) {
  const points = [];
  for (const { points: path } of rivers) for (let i = 1; i < path.length; i++) {
    for (const [x,z,y] of [path[i-1], path[i]]) points.push(x, y + .003, z);
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(points, 3));
  const ink = new THREE.LineSegments(geo, new THREE.LineBasicMaterial({
    color: 0x76cddc, depthWrite: false, transparent: true, depthTest: false, fog: false,
  }));
  ink.renderOrder = 1;
  scene.add(ink);
  const order = [...new Set([...keyPlaces, ...places.map(p => p.id)])];
  const markers = order.map(id => {
    const p = byId.get(id);
    const button = document.createElement('button');
    button.type = 'button';
    button.hidden = true;
    button.textContent = p.name;
    button.className = 'atlas-pin';
    button.addEventListener('click', () => go(id));
    labels.appendChild(button);
    const maxRange = keyPlaces.includes(id) ? Infinity : majorPlaces.includes(p) ? 1150 : 285;
    const anchor = new THREE.Vector3(p.x, sample(p.x, p.z, {}).y, p.z);
    return { button, id, maxRange, anchor, width: p.name.length * 7.5 + 23 };
  });
  const traveller = document.createElement('span');
  traveller.className = 'atlas-traveller';
  labels.appendChild(traveller);
  const v = new THREE.Vector3();
  return (camera, range, tilt, w, h, following) => {
    traveller.hidden = !following;
    ink.visible = range > 12 && tilt < 1.05;
    ink.material.opacity = .78 * THREE.MathUtils.smoothstep(range, 12, 85) * (1 - THREE.MathUtils.smoothstep(tilt, .63, 1.05));
    const boxes = following ? [{x: w / 2 - 14, y: h / 2, width: 28}] : [];
    for (const {button, anchor, width, id, maxRange} of markers) {
      if (range < 35 || range > maxRange || tilt > 1.14) { if (!button.hidden) button.hidden = true; continue; }
      v.copy(anchor).project(camera);
      const x = (1 + v.x) * .5 * w, y = (1 - v.y) * .5 * h;
      const collides = (tx, ty) => boxes.some(b => b.x < tx + width && b.x + b.width > tx && Math.abs(b.y-ty) < 31);
      const west = id === 'minas-tirith';
      let left = west ? x - width + 16 : x;
      if (collides(left, y)) left = west ? x : x - width + 16;
      const hidden = v.z < -1 || v.z > 1 || left < 15 || left > w - width - 8 || y < 108 || y > h - 89 ||
        collides(left, y);
      if (hidden !== button.hidden) button.hidden = hidden;
      if (hidden) continue;
      button.dataset.side = left === x ? 'east' : 'west';
      boxes.push({x:left, y, width});
      button.style.transform = 'translate(' + Math.round(left-8) + 'px,' + Math.round(y-13) + 'px)';
    }
  };
}

export async function mountWorld({canvas, paper, labels, place, fraction = 0, illustrated = false, onView, signal}) {
  const lifetime = new AbortController();
  // Reading the illustrated atlas needs no GPU device, even when a browser
  // blocks accelerated rendering. Initialise the 3D context on its first use.
  let renderer, starting = false, unavailable3D = false;
  async function prepareRenderer() {
    starting = true;
    try {
      const next = new THREE.WebGPURenderer({canvas, antialias: true, alpha: false});
      next.setPixelRatio(min(devicePixelRatio, 1.8));
      next.shadowMap.enabled = true;
      await initRaster(next);
      if (signal.aborted || lifetime.signal.aborted) { next.dispose(); return; }
      renderer = next;
      renderer.setSize(w, h, false);
      dirty = true;
    } catch {
      unavailable3D = true;
      if (!signal.aborted && !lifetime.signal.aborted) setIllustrated(true);
    } finally {
      starting = false;
    }
  }
  const scene = new THREE.Scene();
  const camera = new THREE.PerspectiveCamera(43, 1, .0001, 5000);
  const orbit = new OrbitControls(camera, canvas);
  orbit.screenSpacePanning = false;
  orbit.minDistance = .014;
  orbit.maxPolarAngle = 1.51;
  orbit.minPolarAngle = .001;
  orbit.zoomSpeed = 1.8;
  const center = orbit.target;
  const t = uniform(0);
  const air = uniform(new THREE.Color(0xc7d6db));
  const zenith = uniform(new THREE.Color(0x3e6c96));
  const dir = positionWorldDirection;
  const cloudPoint = dir.div(dir.y.max(.05).add(.15));
  const cumulus = mx_noise_float(cloudPoint.mul(2.1)).mul(.65)
    .add(mx_noise_float(cloudPoint.mul(6.8)).mul(.23))
    .add(mx_noise_float(cloudPoint.mul(28)).mul(.08));
  const cloudLight = uniform(.32);
  scene.backgroundNode = mix(air, zenith, smoothstep(.015, .48, dir.y))
    .add(smoothstep(.02,.45,cumulus).mul(cloudLight).mul(smoothstep(.01,.22,dir.y)));
  const fog = new THREE.FogExp2(0xc7d6db, .02);
  scene.fog = fog;
  const sky = new THREE.HemisphereLight(0xe0efff, 0xc8a982, 1.34);
  const sun = new THREE.DirectionalLight(0xffebba, 2.1);
  sun.shadow.mapSize.set(2048, 2048);
  sun.shadow.normalBias = .00048;
  sun.shadow.bias = -.00014;
  sun.castShadow = true;
  scene.add(sun, sun.target, sky);
  const {surface, weight, reflect} = makeSurface(t);
  scene.add(surface);
  const trees = createWoodland(scene, sample);
  const doom = createVolcano(scene, t);
  const network = createPaths(scene, roads, sample);
  let error = '', active = '', dirty = true;
  const report = message => { error = message; dirty = true; };
  const sites = createSites(scene, t, lifetime.signal, report);
  const settlements = createSettlements(scene);
  const wildlife = createWildlife(scene, 1, sample, settlements.floor);
  let trail, trailId, routeFraction = 0, playing = false, chartView, followMarker = false;
  function roadPoint() {
    return itinerary.has(active) ? sampleJourney(active, routeFraction) : null;
  }
  function play(value) {
    if (!itinerary.has(active)) return;
    if (value && routeFraction >= 1) go(active, 0);
    playing = value;
    followMarker = value;
    dirty = true;
  }
  orbit.addEventListener('start', () => play(false));
  const plot = chart(scene, labels, go);
  const worker = new Worker(new URL('./atlasStream.mjs', import.meta.url), {type: 'module'});
  let loaded, pending, dead = false;
  worker.onerror = event => { report(event.message || 'Terrain streaming unavailable'); dead = true; };
  worker.onmessage = ({data}) => {
    const {request, positions, colors, cover, indices} = data;
    pending = null;
    dirty = true;
    const ratio = orbit.getDistance() / request.range;
    if (hypot(request.x - center.x, request.z - center.z) > request.range * 1.5 || ratio > 6 || ratio < .16) return;
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.BufferAttribute(positions, 3));
    geo.setAttribute('landCover', new THREE.BufferAttribute(cover, 4, true));
    geo.setAttribute('color', new THREE.BufferAttribute(colors, 3));
    geo.setIndex(new THREE.BufferAttribute(indices, 1));
    beacons.fitSummits(positions, data.step, request.half);
    geo.computeVertexNormals();
    surface.geometry.dispose();
    surface.geometry = geo;
    surface.visible = true;
    loaded = request;
  };
  function stream(range) {
    if (dead || pending) return;
    if (loaded && range > loaded.range * .56 && range < loaded.range * 1.72 &&
        hypot(loaded.x - center.x, loaded.z - center.z) < .23 * range) return;
    pending = {x:center.x, z:center.z, range, half: range > 400 ? 192 : range > 24 ? 104 : 72};
    worker.postMessage(pending);
  }
  let w, h, lastTime, lastStats = 0, frameId, needsStats = true;
  const keys = new Set();
  const temp = {};
  const beacons = createMountainBeacons({ parent: scene, mode: 'atlas', heightAt: (x, z) => sample(x, z, temp).y });
  const offset = new THREE.Vector3();
  function size() {
    w = max(1, canvas.parentElement.clientWidth);
    h = max(1, canvas.parentElement.clientHeight);
    chartView?.resize(w, h);
    renderer?.setSize(w, h, false);
    camera.aspect = w/h;
    orbit.maxDistance = max(4400, 4200 / camera.aspect);
    dirty = true;
  }
  size();
  const scale = Math.tan(degToRad(camera.fov / 2));
  const resize = new ResizeObserver(() => {
    if (w === canvas.parentElement.clientWidth && h === canvas.parentElement.clientHeight) return;
    size();
    if (active) position(active, routeFraction, true);
  });
  resize.observe(canvas.parentElement);
  // Radius, elevation, azimuth (from south), and orbit pivot relative to
  // local ground. Both building heights and distances use the map scale.
  const views = {
    ...viewpoints,
    ...Object.fromEntries(Array.from(districts, ([id,d]) => [id,d.view])),
    'helms-deep': [.585, 22, 192, .035],
    edoras: [.567, 28, -21, .035],
    weathertop: [.104, 11, 19, .006],
    isengard: [1.235, 6, 13, .138],
    'minas-tirith': [1.39, 18, 104, .295],
    'barad-dur': [2.34, 10, -119, .675],
    'mount-doom': [8.6, 16, -45, .16],
    fangorn: [.195, 14, 36, .025],
    mirkwood: [.49, 17, 15, .024],
    lorien: [.42, 17, 21, .023],
  };
  let lift = 0, previousCrown = 0;
  function go(id, progress = 0) {
    playing = false;
    followMarker = true;
    position(id, progress, active !== id || !itinerary.has(id));
  }
  function position(id, progress, reframe) {
    const route = itinerary.has(id);
    routeFraction = Number.isFinite(progress) ? clamp(progress, 0, 1) : 0;
    const point = route ? sampleJourney(id, routeFraction) : null;
    const p = route ? { ...point, id } : byId.get(id);
    active = p?.id ?? 'overview';
    dirty = true;
    if (illustrated) {
      if (reframe) chartView.focus(active, p, route);
      return;
    }
    if (route && id !== trailId) {
      if (trail) releaseTree(trail);
      trail = createJourneyLine(scene, id);
      trailId = id;
    }
    if (trail) trail.visible = route;
    const summit = beacons.summitFor(id);
    const [radius, elevation, angle, dy] = summit ? [.18, 16, 64, .015] : route && id !== 'deeping-road'
      ? [38, 56, 0, .12]
      : route ? [lerp(.67, 4, THREE.MathUtils.smoothstep(Math.min(point.km, point.total - point.km), 0, 4)),
         38, THREE.MathUtils.radToDeg(Math.atan2(-point.dx, -point.dz)) + 18, .026]
      : !p ? [max(3160, 3520 / camera.aspect), 87, 0, 0]
      : views[id] ?? [p.range, 33, 17, 0];
    const range = p ? radius * clamp(.59 / camera.aspect, 1, 2.5) : radius;
    const anchor = summit ?? p;
    const x = anchor?.x ?? 12, z = anchor?.z ?? -95;
    lift = dy;
    previousCrown = 0;
    const a = degToRad(angle), b = degToRad(elevation);
    center.set(x, sample(x,z,temp).y + dy, z);
    camera.position.set(range * sin(a) * cos(b), range * sin(b), range * cos(a) * cos(b)).add(center);
    orbit.update();
    if (!loaded || hypot(loaded.x-x,loaded.z-z) > range * 2) { surface.visible = false; loaded = null; }
    dirty = true;
    stream(range);
  }
  function setIllustrated(value) {
    if (!value && unavailable3D) return;
    illustrated = value;
    canvas.hidden = value;
    paper.hidden = !value;
    labels.style.display = value ? 'none' : '';
    orbit.enabled = !value;
    keys.clear();
    if (value && !chartView) {
      chartView = createChart(paper, go, () => {
        dirty = true;
        followMarker = false;
        if (!itinerary.has(active)) {
          const {x, z, kmPerPixel} = chartView.view();
          const site = byId.get(active);
          if (active === 'overview' || (site && hypot(x - site.x, z - site.z) > min(w, h) * kmPerPixel * .32)) {
            active = '';
            chartView.clearSelection();
          }
        }
      }, lifetime.signal);
      chartView.resize(w, h);
    }
    if (active) position(active, routeFraction, true);
    else if (value) chartView.focus('', center, false, 2 * orbit.getDistance() * scale / h);
    else if (!value && chartView) {
      if (trail) trail.visible = false;
      lift = previousCrown = 0;
      const { x, z, kmPerPixel } = chartView.view();
      center.set(x, sample(x, z, temp).y, z);
      camera.position.copy(center).add(offset.set(0, kmPerPixel * h / (2 * scale), .001));
      orbit.update();
    }
    dirty = true;
  }
  setIllustrated(illustrated);
  go(place, fraction);
  const opts = {signal: lifetime.signal};
  window.addEventListener('keydown', e => {
    if (e.altKey || e.metaKey || e.ctrlKey || e.defaultPrevented ||
        e.target.matches?.('select,input,textarea,[contenteditable]')) return;
    if (['KeyW','KeyA','KeyS','KeyD','ShiftLeft','ShiftRight'].includes(e.code)) keys.add(e.code);
  }, opts);
  window.addEventListener('keyup', e => keys.delete(e.code), opts);
  window.addEventListener('blur', () => keys.clear(), opts);
  orbit.addEventListener('change', () => { dirty = true; });
  // Keep the light anchored to the landscape as the viewer walks around it.
  const moods = new Map();
  function light(ids, horizon, upper, key, ambient, strength, elevation, cloud) {
    const profile = { horizon: new THREE.Color(horizon), upper: new THREE.Color(upper),
      key: new THREE.Color(key), ambient, strength, elevation, cloud };
    for (const id of ids) moods.set(id, profile);
  }
  const sideLight = new Map([
    ['beorns-house',32], ['bombadil',32], ['rhosgobel',32], ['forest-gate',38],
  ]);
  const closeHaze = new Map([
    ['forest-gate',8.5], ['crossroads',3.5],
    ['barrow-downs',4.2], ['erech',3.2], ['moria',5.1], ['rhosgobel',5.1],
  ]);
  light(['forest-gate'], 0x93afa2,0x364653,0xffdea5,1.37,4.2,2.45,.14);
  light(['crossroads'], 0xc6c7b2,0x445663,0xffdfaa,1.12,4.04,2.75,.17);
  light(['moria'], 0x35445c,0x09121e,0xb8daff,1.21,3.8,4.9,.035);
  light(['rhosgobel'], 0xb7b89a,0x455861,0xffd691,1.2,3.8,2.25,.13);
  light(['erech'], 0xb0bcc2,0x344659,0xffddab,.89,3.6,1.45,.105);
  light(['dunharrow'], 0xd7ccba,0x465e75,0xffd599,1.08,4.02,2.72,.22);
  light(['bombadil'], 0xd3bca0,0x435779,0xffcf92,1.17,3.87,2.14,.18);
  light(['beorns-house'], 0xf4deae,0x597b97,0xffd394,1.07,4.25,1.94,.2);
  light(['barrow-downs'], 0xa2b5b5,0x243843,0xffe0b0,.84,3.5,1.27,.1);
  light(['doors-of-durin'], 0x67819a,0x102341,0xbedfff,.91,2.36,2.3,.068);
  light(['dol-guldur','gundabad','carn-dum','goblin-town'], 0x8a9e98,0x253945,0xd4dfce,.77,2.58,1.97,.086);
  light(['caras-galadhon','cerin-amroth','lindon'], 0xffe4b2,0x7189a3,0xffd58d,1.18,4.25,1.83,.21);
  light(['weathertop'], 0xbac4cb,0x35425a,0xffd1a1,.86,3.26,1.52,.14);
  light(['isengard'], 0x9ea6aa,0x37475a,0xffd098,.72,3.74,2.6,.12);
  light(['erebor','east-gate'], 0xacbecb,0x324660,0xdbeaff,1.02,4.19,2.8,.16);
  light(['pelargir'], 0xffdfbb,0x607891,0xffcc8e,.98,4.05,1.8,.24);
  light(['haven','gondor'], 0xc7dfe4,0x355f8a,0xffe5bd,.96,3.75,2.15,.29);
  const sunset = new THREE.Color(0xffdea8);
  const cold = new THREE.Color(0xc7d6db), ember = new THREE.Color(0x875a48);
  const blue = new THREE.Color(0x38638a), smoke = new THREE.Color(0x30293a);
  function frame(now) {
    const dt = min(.08, (now - (lastTime ?? now)) / 1000);
    lastTime = now;
    t.value += dt;
    if (playing && (illustrated || loaded)) {
      // Follow the traveller at a steady atlas speed. Keep a north-up aerial
      // view on the long journeys so hairpin bends don't spin the camera.
      const duration = active === 'deeping-road' ? 90 : clamp(roadPoint().total / 15, 65, 185);
      position(active, routeFraction + dt / duration, false);
      if (routeFraction >= 1) playing = false;
    }
    if (illustrated) {
      if (keys.size) {
        const speed = h * dt * .55;
        chartView.drag((+keys.has('KeyA') - keys.has('KeyD')) * speed,
          (+keys.has('KeyW') - keys.has('KeyS')) * speed);
      }
      if (dirty) {
        chartView.draw(roadPoint(), followMarker);
        dirty = false;
        needsStats = true;
      }
      publish(now);
      frameId = requestAnimationFrame(frame);
      return;
    }
    if (!renderer) {
      if (!starting) void prepareRenderer();
      frameId = requestAnimationFrame(frame);
      return;
    }
    const dist = orbit.getDistance();
    if (keys.size) {
      playing = false;
      const yaw = orbit.getAzimuthalAngle();
      const speed = dist * dt * (keys.has('ShiftLeft') || keys.has('ShiftRight') ? 1.6 : .53);
      const dx = (Number(keys.has('KeyD')) - Number(keys.has('KeyA'))) * speed;
      const dz = (Number(keys.has('KeyS')) - Number(keys.has('KeyW'))) * speed;
      offset.set(dx * cos(yaw) + dz * sin(yaw), 0, dz * cos(yaw) - dx * sin(yaw));
      camera.position.add(offset);
      center.add(offset);
      dirty = true;
    }
    if (dirty) {
      offset.copy(camera.position).sub(center);
      center.x = clamp(center.x, -1350, 1550);
      center.z = clamp(center.z, -1460, 1250);
      // Undo the previous lens offset before measuring deliberate panning.
      center.x -= previousCrown * .268;
      center.z -= previousCrown * .148;
      const p = roadPoint() ?? beacons.summitFor(active) ?? byId.get(active);
      if (p && hypot(p.x - center.x, p.z - center.z) > min(.3, dist * .13)) {
        active = '';
        playing = false;
        if (trail) trail.visible = false;
        lift = 0;
      }
      // Once the camera reaches the tower, orbit the Eye instead of the
      // midpoint of a blank wall. Scrolling out returns to the whole tower.
      const crown = active === 'barad-dur' ? 1 - THREE.MathUtils.smoothstep(dist, .23, 1.85) : 0;
      previousCrown = crown;
      center.x += .268 * crown;
      center.z += .148 * crown;
      const pivotLift = viewpoints[active] ? lift * min(1, dist / viewpoints[active][0]) : lift;
      center.y = sample(center.x,center.z,temp).y + lerp(pivotLift, 1.342, crown);
      camera.position.addVectors(center, offset);
      camera.position.y = max(camera.position.y, sample(camera.position.x,camera.position.z,temp).y + .004,
        settlements.floor(camera.position.x, camera.position.z) + .003);
      orbit.update();
      const range = orbit.getDistance();
      if (active === 'overview' && (range < 900 || hypot(center.x - 12, center.z + 95) > range * .1)) active = '';
      camera.near = max(.0001, range * .001);
      camera.far = max(120, 14 * range);
      camera.updateProjectionMatrix();
      camera.updateMatrixWorld();
      stream(range);
      sites.update(center.x, center.z, range);
      doom.update(center.x, center.z, range);
      network.update(center.x, center.z, range, orbit.getPolarAngle());
      const ash = 1 - THREE.MathUtils.smoothstep(hypot(center.x-677,center.z-297), 110, 226);
      fog.density = 1.32 / max(2.4, 6.5 * range) * (1 - THREE.MathUtils.smoothstep(range, 24, 500));
      fog.color.copy(cold).lerp(ember, ash);
      zenith.value.copy(blue).lerp(smoke, ash);
      const close = 1 - (active === 'isengard' ? THREE.MathUtils.smoothstep(range, 1.3, 3.1)
        : THREE.MathUtils.smoothstep(range, .45, 2.5));
      sky.intensity = lerp(.94 - .14 * close, 1.64, ash);
      sun.intensity = lerp(2.8 + close * 1.25, 2.1, ash);
      sun.color.setHex(0xffedd5).lerp(sunset, close).lerp(ember, ash * .26);
      const district = districts.get(active);
      if (active === 'weathertop') fog.density *= 1 - close * .5;
      if (active === 'isengard') fog.density *= 1 - close * .38;
      if (district) fog.density *= 1 + close * (closeHaze.get(active) ?? .68);
      const mood = moods.get(active) ?? moods.get(district?.kind);
      cloudLight.value = lerp(.32, mood?.cloud ?? .32, close);
      if (mood) {
        fog.color.lerp(mood.horizon, close);
        zenith.value.lerp(mood.upper, close);
        sun.color.lerp(mood.key, close);
        sky.intensity = lerp(sky.intensity, mood.ambient, close);
        sun.intensity = lerp(sun.intensity, mood.strength, close);
      }
      air.value.copy(fog.color);
      weight.value = 1 - THREE.MathUtils.smoothstep(range, 2, 12);
      const span = clamp(range * .82, .12, 3.8);
      sun.shadow.normalBias = clamp(span * .00068, .00005, .00048);
      sun.shadow.bias = -span * .000026;
      sun.target.position.copy(center);
      const azimuth = ((district?.view[2] ?? 0) + (sideLight.get(active) ?? -54)) * Math.PI / 180;
      const local = district || mood ? close : 0;
      sun.position.set(lerp(lerp(-4.1, -4.6, ash), sin(azimuth)*4.5, local),
        lerp(3.75 - 1.36 * close, mood?.elevation ?? 2.39, local),
        lerp(2.6 - 2.15 * close, cos(azimuth)*4.5, local)).add(center);
      const sc = sun.shadow.camera;
      Object.assign(sc, { left: -span, right: span, top: span, bottom: -span, near: .08, far: 16 });
      sc.updateProjectionMatrix();
      plot(camera, range, orbit.getPolarAngle(), w, h, itinerary.has(active));
      dirty = false;
      needsStats = true;
    }
    // The foreground needs the most detailed crowns. Keep the stream
    // centred near the camera for low flyovers rather than the far pivot.
    const focus = THREE.MathUtils.smoothstep(orbit.getDistance(), .18, .85);
    const eyeX = lerp(center.x, camera.position.x, 1 - focus);
    const eyeZ = lerp(center.z, camera.position.z, 1 - focus);
    settlements.update(center.x, center.z, orbit.getDistance(), camera, dt);
    wildlife.update(camera,dt);
    trees.update(eyeX, eyeZ, camera.position.y - sample(eyeX, eyeZ, temp).y, camera);
    beacons.update(camera, t.value);
    reflect(renderer, camera, settlements.harbour(active), orbit.getDistance());
    renderer.render(scene, camera);
    publish(now);
    frameId = requestAnimationFrame(frame);
  }
  function publish(now) {
    if (!needsStats || now - lastStats < (playing ? 85 : 40)) return;
    needsStats = false;
    lastStats = now;
    const road = roadPoint();
    const map = illustrated ? chartView.view() : null;
    const pivot = map ?? center;
    onView({ id:active, illustrated, unavailable3D, road: road && { ...road, playing },
      altitude:map ? sample(map.x, map.z, temp).y : camera.position.y, distance:hypot(pivot.x, pivot.z),
      bearing:map ? 0 : (360 - THREE.MathUtils.radToDeg(orbit.getAzimuthalAngle())) % 360,
      kmPerPixel: map?.kmPerPixel ?? 2 * orbit.getDistance() * scale / h, busy:!map && !!pending, error });
  }
  frameId = requestAnimationFrame(frame);
  return {
    go, play, setIllustrated,
    dispose() {
      lifetime.abort();
      cancelAnimationFrame(frameId);
      worker.terminate();
      resize.disconnect();
      orbit.dispose();
      labels.replaceChildren();
      beacons.dispose();
      sites.dispose();
      wildlife.dispose();
      settlements.dispose();
      chartView?.dispose();
      trees.dispose();
      doom.dispose();
      network.dispose();
      sun.shadow.dispose();
      releaseTree(scene);
      renderer?.dispose();
    },
  };
}
