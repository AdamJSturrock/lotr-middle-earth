import assert from 'node:assert/strict';
import { test } from 'node:test';
import { THREE as vendor } from '../../../public/vendor/crossing-cf7c979f.mjs';
import { bindGaze } from '../../../public/crossing/musterGaze.mjs';
import { LEAD, FOLLOWER } from '../../../public/crossing/musterLipRig.mjs';
import { eyeFrame, eyeLight, irisField } from '../../../public/crossing/musterOptics.mjs';

const THREE = vendor as typeof import('three/webgpu');

test('iris grain stays anchored across seeks and differs between the two actors', () => {
  const lead = irisField(true);
  assert.deepEqual(lead, irisField(true));
  assert.notDeepEqual(lead, irisField(false));
  const gains = lead.filter((_, i) => i % 4 === 0);
  assert.ok(Math.min(...gains) < 70 && Math.max(...gains) > 190);
});

test('cornea follows the head and camera after the animated bind, independently of scale', () => {
  const head = new THREE.Bone();
  const camera = new THREE.PerspectiveCamera();
  const bind = new THREE.Matrix4().makeRotationY(-0.1);
  const face = { skeleton: { bones: [head], boneInverses: [bind] }, bindMatrix: new THREE.Matrix4() };
  const frame = eyeFrame(face, head);
  head.rotation.y = 0.7;
  head.scale.setScalar(1.4);
  camera.rotation.y = 0.2;
  head.updateMatrixWorld();
  camera.updateMatrixWorld();
  frame.update({ camera });
  const axis = new THREE.Vector3(0, 0, 1).applyMatrix3(frame.value);
  assert.ok(Math.abs(axis.length() - 1) < 1e-6);
  assert.ok(Math.abs(axis.x - Math.sin(0.4)) < 1e-6);
  assert.equal(bind.elements[0], Math.cos(-0.1));
});

test('open eyes keep separate globes, tracking and tear across rebinds', () => {
  for (const lead of [true, false]) {
    const root = new THREE.Group(), head = new THREE.Bone();
    head.name = 'Head';
    const face = new THREE.Mesh();
    face.name = (lead ? LEAD : FOLLOWER).name;
    face.userData.musterLipRig = {};
    const original = new THREE.SphereGeometry(0.012);
    const eyes = new THREE.Mesh(original, new THREE.MeshPhysicalNodeMaterial());
    eyes.material.map = new THREE.Texture();
    eyes.name = lead ? 'Saruman_Eyes' : 'Grima_Eyes';
    const tear = new THREE.Mesh();
    tear.name = 'Grima_Tear';
    root.add(head, face, eyes, tear);
    const env = {
      eyeKey: new THREE.DirectionalLight(), eyeRoom: new THREE.SpotLight(), eyeBounce: new THREE.SpotLight(),
    };
    const gaze = bindGaze(root, lead, env);
    assert.ok(gaze);
    assert.notEqual(eyes.geometry, original);
    assert.ok(eyes.material.normalNode && eyes.material.emissiveNode);
    gaze.update({ eyeLookOutLeft: 0.5, eyeLookInRight: 0.5, eyeBlinkLeft: 1 });
    gaze.dispose();
    assert.equal(eyes.geometry, original);
    assert.equal(tear.visible, true);
    assert.equal('emissiveNode' in tear.material, false);
  }
});

test('wet panel follows the live light and disappears outside the spotlight', () => {
  const head = new THREE.Bone(), camera = new THREE.PerspectiveCamera();
  const lamp = new THREE.SpotLight(0xffffff, 4, 10, 0.5, 0.3);
  lamp.position.set(0, 0, 2);
  lamp.updateMatrixWorld();
  const source = eyeLight(lamp, head, 1);
  source.update({ camera });
  const power = source.value.w;
  assert.ok(power > 0.9 && source.value.z === 1);
  lamp.intensity *= 0.5;
  source.update({ camera });
  assert.equal(source.value.w, power * 0.5);
  lamp.target.position.set(3, 0, 0);
  lamp.target.updateMatrixWorld();
  source.update({ camera });
  assert.equal(source.value.w, 0);
});
