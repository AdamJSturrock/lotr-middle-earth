import assert from 'node:assert/strict';
import { test } from 'node:test';
import { Bone, Box3, MeshStandardMaterial, PerspectiveCamera, Scene, SkinnedMesh, Vector3 } from 'three';
import { createFlight } from '../../../public/crossing/wingFlight.mjs';
import { crowContacts, createMusterCrow } from '../../../public/crossing/musterCrow.mjs';

const layout = () => ({ front: 28, back: 355, width: 295, radius: 370 });
const contacts = crowContacts(() => 0, 165, layout);

test('a crow skims above the ranks and the south gate admits a low flight through the ring', () => {
  const gate = createFlight({ ...contacts, profile: 'crow', x: 0, y: 5, z: 514, yaw: Math.PI });
  for (let i = 0; i < 60; ++i) {
    const s = gate.step(.1);
    assert.ok(s.y < 6.1 && s.y > 0);
  }
  assert.ok(gate.state.z > 590);
  gate.reset({ x: 35, y: 5, z: 514, yaw: Math.PI });
  for (let i = 0; i < 45; ++i) assert.ok(gate.step(.1).z <= 565.001);
  gate.reset({ x: 0, y: 6, z: 200, yaw: 0 });
  for (let i = 0; i < 30; ++i) assert.ok(gate.step(.1, { vertical: -1 }).y > 3.75);
});

test('a head-on approach to Orthanc becomes a glancing pass', () => {
  const tower = createFlight({ ...contacts, profile: 'crow', x: 0, y: 35, z: 48, yaw: 0 });
  for (let i = 0; i < 30; ++i) {
    const s = tower.step(.1);
    assert.ok(Math.hypot(s.x, s.z) >= 28.999);
  }
  assert.ok(Math.abs(tower.state.x) > 10 && tower.state.speed > 0);
});

test('climb powers the crow to twice the tower height and levels off into a glide', () => {
  const flight = createFlight({ ...contacts, profile: 'crow', x: -43, y: 44, z: 174, yaw: 0 });
  for (let i = 0; i < 450; ++i) {
    const s = flight.step(.1, { vertical: 1 });
    if (i === 10) assert.ok(s.flap > .95 && s.y > 53);
    assert.ok(s.y <= 330);
  }
  assert.ok(flight.state.y > 329.9 && flight.state.flap < .01);
  for (let i = 0; i < 12; ++i) flight.step(.1, { vertical: -1 });
  assert.ok(flight.state.y < 320 && flight.state.pitch < 0);
});

test('a high free camera eases down and a mountain still leaves flight clearance', () => {
  const ridge = crowContacts(() => 710, 165, layout);
  const flight = createFlight({ ...ridge, profile: 'crow', x: 800, y: 900, z: 0, yaw: 0 });
  const { y } = flight.step(.1, { vertical: 1 });
  assert.ok(y > 898 && y < 900);
  flight.reset({ x: 800, y: 715, z: 0, yaw: 0 });
  for (let i = 0; i < 30; ++i) flight.step(.1, { vertical: 1 });
  assert.ok(flight.state.y > 740);
});

test('the crow folds on landing, launches, resets and releases the camera and geometry', () => {
  const camera = new PerspectiveCamera(38, 16 / 9, .15, 12000);
  const scene = new Scene();
  const crow = createMusterCrow(scene, camera, contacts, () => {});
  const bird = scene.getObjectByName('Crow')!;
  const span = () => new Box3().setFromObject(bird, true).getSize(new Vector3()).x;
  const keep = (key: string, frames: number) => {
    for (let i = 0; i < frames; i++) crow.step(.1, new Set([key]), false);
  };
  try {
    camera.position.set(250, 3, 0);
    crow.start(0);
    const start = camera.position.clone();
    assert.ok(crow.active);
    assert.ok(span() > 1.2);
    for (let i = 0; i < 24; ++i) crow.step(.1, new Set(['KeyE', 'KeyS']), false);
    assert.ok(crow.status?.perched);
    assert.ok(span() < .65);
    keep('KeyS', 4);
    assert.ok(crow.status?.perched);
    keep('Space', 10);
    assert.ok(!crow.status?.perched && bird.position.y > 1);
    crow.look(.4, .2);
    keep('KeyA', 5);
    assert.ok(bird.position.x < 250);
    crow.reset();
    assert.ok(camera.position.distanceTo(start) < 1e-5);
    crow.stop();
    assert.equal(crow.status, null);
    assert.equal(camera.fov, 38);
    assert.equal(camera.rotation.z, 0);
    assert.ok(!bird.visible);
  } finally {
    crow.dispose();
  }
  assert.equal(scene.children.length, 0);
});

// Exercise the streaming handoff without depending on the CDN or on a
// checkout containing ignored GLBs. Keep the fixture to the joint contract.
function raven() {
  const root = new Scene();
  for (const name of ['Body', 'Neck', 'Head', 'Tail',
    ...['Shoulder', 'Elbow', 'Wrist', 'Primaries', 'Leg', 'Foot'].flatMap(p => [p+'L', p+'R'])]) {
    const bone = new Bone();
    bone.name = name;
    root.add(bone);
  }
  root.add(new SkinnedMesh(undefined, new MeshStandardMaterial()));
  return root;
}

test('both climb keys animate the streamed wings without Space and release back into glide', async () => {
  const scene = new Scene(), camera = new PerspectiveCamera();
  camera.position.set(250, 20, 0);
  const model = raven();
  const crow = createMusterCrow(scene, camera, contacts, () => {}, async () => model);
  try {
    crow.start(0);
    await Promise.resolve();
    const shoulder = model.getObjectByName('ShoulderL')!;
    const wrist = model.getObjectByName('WristR')!;
    const sample = (keys: string[]) => {
      const angles = [], tips = [];
      const held = new Set(keys);
      for (let i = 0; i < 60; ++i) {
        crow.step(1 / 60, held, false);
        if (i >= 36) {
          angles.push(shoulder.rotation.z);
          tips.push(wrist.rotation.z);
        }
      }
      return [Math.max(...angles) - Math.min(...angles), Math.max(...tips) - Math.min(...tips)];
    };
    for (const key of ['KeyS', 'ArrowDown']) {
      crow.reset();
      const [arc, flex] = sample([key]);
      assert.ok(arc > 1 && flex > .4 && model.parent!.position.y > 29);
      assert.ok(sample([])[0] < .15);
      for (const other of ['ShiftLeft', 'KeyQ', 'KeyW']) {
        crow.reset();
        assert.ok(sample([key, other])[0] < .15, other);
      }
    }
  } finally {
    crow.dispose();
  }
});

test('the streamed raven inherits live flight, folds and plants its feet, and releases its skin', async () => {
  const scene = new Scene(), camera = new PerspectiveCamera();
  camera.position.set(250, 3, 0);
  const model = raven();
  const part = (name: string) => model.getObjectByName(name)!;
  let bound = 0;
  const crow = createMusterCrow(scene, camera, contacts, () => bound++, async () => model);
  crow.start(0);
  crow.step(.02, new Set(['Space']), false);
  const old = scene.getObjectByName('Crow')!;
  const pos = old.position.clone();
  await Promise.resolve();
  assert.equal(old.parent, null);
  assert.equal(bound, 2);
  assert.ok(model.parent && model.parent.position.distanceTo(pos) < 1e-6);
  assert.ok(part('ShoulderL').rotation.z * part('ShoulderR').rotation.z < 0);
  assert.ok(part('LegL').rotation.x > 1);
  const wrist = part('WristL').rotation.z, foot = part('FootL').rotation.x;
  crow.step(.08, new Set(['Space']), false);
  assert.notEqual(wrist, part('WristL').rotation.z);
  assert.notEqual(foot, part('FootL').rotation.x);
  crow.reset();
  for (let i = 0; i < 24; i++) crow.step(.1, new Set(['KeyE']), false);
  assert.ok(crow.status?.perched);
  assert.ok(part('ShoulderR').rotation.y < -1);
  assert.ok(part('LegL').rotation.x < 0);
  assert.ok(part('Tail').scale.x < .7);
  crow.stop();
  assert.equal(model.parent?.visible, false);
  crow.dispose();
  assert.equal(scene.children.length, 0);
  assert.equal(model.parent, null);
});

test('leaving the flight scene during decode disposes the late model without reattaching it', async () => {
  const scene = new Scene(), model = raven();
  const skinned = model.children.find(o => o instanceof SkinnedMesh) as SkinnedMesh;
  let released = false;
  skinned.geometry.addEventListener('dispose', () => { released = true; });
  const crow = createMusterCrow(scene, new PerspectiveCamera(), contacts, () => {}, async () => model);
  crow.start(0);
  crow.dispose();
  await Promise.resolve();
  assert.ok(released);
  assert.equal(scene.children.length, 0);
});
