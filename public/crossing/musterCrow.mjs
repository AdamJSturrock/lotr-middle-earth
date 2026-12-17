import { createFlight } from './wingFlight.mjs';
import { THREE, GLTFLoader } from '../vendor/crossing-cf7c979f.mjs';
import { crossingAssetUrl } from './crossingAssets.mjs';
import { poseRaven } from './ravenFlight.mjs';
import { createCrowModel } from './musterCrowModel.mjs';

const { abs, sin, cos, hypot, max, min, PI } = Math;
const sector = PI / 12;

// The wall is a regular 24-gon. Its south gate has a raised portcullis
// at 6.56 m. Reserve a little wing clearance either side of the opening.
function inGate(x, y, z) {
  return z > 0 && abs(x) < 8 && y < 6.1;
}
function wallDistance(x, z) {
  const a = Math.round(Math.atan2(x, z) / sector) * sector;
  return x * sin(a) + z * cos(a) - 575;
}

// Slide onto a tangent instead of stopping at a wall. Limit each deflection
// to the inward component of travel so a glancing touch stays a glancing one.
function slide(s, nx, nz, penetration) {
  s.x += nx * penetration;
  s.z += nz * penetration;
  if (!Number.isFinite(s.speed) || nx * sin(s.yaw) - nz * cos(s.yaw) >= 0) return;
  const sign = nz * sin(s.yaw) + nx * cos(s.yaw) >= 0 ? 1 : -1;
  s.yaw = Math.atan2(nz * sign + nx * .12, nx * sign - nz * .12);
  s.speed *= .86;
}

export function crowContacts(terrain, towerHeight, layout) {
  function troops(x, z) {
    const { width, front, back, radius } = layout();
    return z > front && z < back && abs(x) < width * .5 && x * x + z * z < radius * radius;
  }
  function ground(x, z, y) {
    const r = hypot(x, z);
    if (r < 560) {
      if (r < 29 && y >= towerHeight - .5) return towerHeight;
      return troops(x, z) ? 3.75 : 0;
    }
    if (r < 600 && abs(wallDistance(x, z)) < 10 && !inGate(x, y, z) && y >= 11.5) {
      if (z > 0 && abs(x) < 20) return 15.35;
      return 14.6;
    }
    return terrain(x, z);
  }
  function resolve(s, previous, lens = false) {
    const { x, y, z } = s;
    const r = hypot(x, z);
    // Conservative envelope of the four projecting ribs and balcony.
    const envelope = lens ? 27.45 : 29;
    if (r < envelope && y < towerHeight - .5) {
      slide(s, r ? x / r : 0, r ? z / r : 1, envelope - r);
    } else if (r > 560 && r < 600 && y < 11.5) {
      const d = wallDistance(x, z);
      if (abs(d) >= 10) return;
      if (inGate(previous.x, previous.y, previous.z) && abs(wallDistance(previous.x, previous.z)) < 10) {
        s.x = max(-7.99, min(7.99, x));
        s.y = min(y, 6.09);
      } else if (!inGate(x, y, z)) {
        const a = Math.round(Math.atan2(x, z) / sector) * sector;
        const sign = wallDistance(previous.x, previous.z) >= 0 ? 1 : -1;
        slide(s, sign * sin(a), sign * cos(a), 10 - sign * d);
      }
    }
  }
  // Measure from the basin, even when crossing the roof or the army.
  // Leave room to fly over ridges higher than the Isengard skyline.
  const ceiling = floor => max(2 * towerHeight, floor + towerHeight * .5);
  return { ground, resolve, troops, ceiling };
}

async function loadRaven(signal) {
  const response = await fetch(crossingAssetUrl('models/muster/raven-flight-v1.glb'), { signal });
  if (!response.ok) throw Error('Raven load failed: ' + response.status);
  return (await new GLTFLoader().parseAsync(await response.arrayBuffer(), '')).scene;
}

function releaseRaven(model) {
  model.removeFromParent();
  const textures = new Set();
  model.traverse(o => {
    if (!o.isMesh) return;
    o.geometry.dispose();
    o.skeleton?.dispose();
    for (const value of Object.values(o.material)) if (value?.isTexture) textures.add(value);
    o.material.dispose();
  });
  for (const texture of textures) {
    texture.dispose();
    texture.image?.close?.();
  }
}

function rigRaven(model) {
  const bones = Object.create(null);
  model.traverse(o => {
    if (o.isBone) bones[o.name] = o;
    if (!o.isSkinnedMesh) return;
    // The scene binds its exterior lights to node materials only.
    const { map, normalMap, metalnessMap, roughnessMap } = o.material;
    o.material.dispose();
    o.material = new THREE.MeshStandardNodeMaterial({
      map, normalMap, metalnessMap, roughnessMap, metalness: 1,
    });
    o.castShadow = o.receiveShadow = true;
    o.frustumCulled = false;
  });
  const root = new THREE.Group();
  root.name = 'Crow';
  root.add(model);
  model.rotation.y = PI;
  let stand = 0, fold = 0, clock = 0;
  function pose(state, dt) {
    clock += dt;
    const target = Number(state.perched);
    stand = dt ? THREE.MathUtils.damp(stand, target, 12, dt) : target;
    const sweep = state.perched ? 1 : state.tuck * .88;
    fold = dt ? THREE.MathUtils.damp(fold, sweep, 14, dt) : sweep;
    root.position.set(state.x, state.y, state.z);
    root.rotation.set(state.pitch, -state.yaw, -state.bank, 'YXZ');
    // Feet at 9 mm in the folded pose meet the profile's 16 cm perch height.
    model.position.y = -.205 + .036 * stand - .016 * state.flap * sin(state.phase - .41);
    poseRaven(bones, state, fold, stand, clock);
    bones.Tail.scale.x = .85 - .23 * fold + .21 * state.brake;
  }
  function dispose() {
    root.removeFromParent();
    releaseRaven(model);
  }
  return { root, pose, dispose };
}

export function createMusterCrow(scene, camera, contacts, bindDaylight, load = typeof document === 'undefined' ? null : loadRaven) {
  let bird = createCrowModel();
  bindDaylight(bird.root);
  scene.add(bird.root);
  bird.root.visible = false;
  let flight, origin, lens, lookYaw = 0, lookPitch = 0;
  // Keep the procedural bird responsive while the flight-only asset is in
  // transit. A stopped or disposed flight must never resurrect on completion.
  const controller = new AbortController();
  let requested = false;
  async function upgrade() {
    requested = true;
    let model;
    try {
      model = await load(controller.signal);
      if (controller.signal.aborted) return releaseRaven(model);
      const raven = rigRaven(model);
      raven.pose(flight.state, 0);
      bindDaylight(raven.root);
      raven.root.visible = bird.root.visible;
      bird.dispose();
      bird = raven;
      scene.add(bird.root);
    } catch (error) {
      if (model) releaseRaven(model);
      requested = false;
      if (!controller.signal.aborted) console.warn('Using the procedural crow', error);
    }
  }
  const reduced = globalThis.matchMedia?.('(prefers-reduced-motion: reduce)').matches;
  function step(dt, keys, dragging) {
    const axis = (a, b) => Number(keys.has(a) || keys.has(b));
    const s = flight.state;
    // Perch only on the ground, not on the clearance plane above the ranks.
    const land = keys.has('KeyE') && !contacts.troops(s.x, s.z);
    flight.step(dt, {
      steer: axis('KeyD', 'ArrowRight') - axis('KeyA', 'ArrowLeft'),
      vertical: axis('KeyS', 'ArrowDown') - axis('KeyW', 'ArrowUp'),
      flap: keys.has('Space'), brake: keys.has('KeyQ'), perch: land,
      tuck: keys.has('ShiftLeft') || keys.has('ShiftRight'),
    });
    bird.pose(s, dt);
    if (!dragging) {
      lookYaw *= Math.exp(-6 * dt);
      lookPitch *= Math.exp(-6 * dt);
    }
    const c = flight.camera(dt, lookYaw, lookPitch);
    // Keep the lens on the same side of the facade as the bird.
    contacts.resolve(c, s, true);
    camera.position.set(c.x, c.y, c.z);
    camera.lookAt(c.tx, c.ty, c.tz);
    if (!reduced) camera.rotateZ(c.roll);
    camera.fov = reduced ? 59 : c.fov;
    camera.updateProjectionMatrix();
  }
  function reset() {
    lookYaw = lookPitch = 0;
    flight.reset(origin);
    step(0, new Set(), false);
  }
  function start(yaw) {
    const { x, y, z } = camera.position;
    origin = { x, y, z, yaw };
    // A walk or free camera may be inside the chamber or masonry.
    contacts.resolve(origin, origin);
    if (!flight) flight = createFlight({ ...origin, profile: 'crow', ...contacts, cameraDistance: 2.15 });
    lens = camera.fov;
    bird.root.visible = true;
    reset();
    if (!requested && load) void upgrade();
  }
  function stop() {
    if (!bird.root.visible) return;
    bird.root.visible = false;
    camera.fov = lens;
    camera.rotation.reorder('YXZ');
    camera.rotation.z = 0;
    camera.updateProjectionMatrix();
  }
  return {
    start, stop, step, reset,
    dispose() {
      controller.abort();
      bird.dispose();
    },
    get active() { return bird.root.visible; },
    get status() {
      if (!bird.root.visible) return null;
      const { speed, perched, x, z } = flight.state;
      return { speed, perched, aboveArmy: contacts.troops(x, z) };
    },
    look(dx, dy) {
      lookYaw = max(-PI, min(PI, lookYaw + dx));
      lookPitch = max(-1, min(1, lookPitch - dy));
    },
  };
}
