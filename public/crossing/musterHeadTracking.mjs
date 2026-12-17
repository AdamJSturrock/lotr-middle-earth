import { THREE } from '../vendor/crossing-cf7c979f.mjs';
import { LEAD, FOLLOWER } from './musterLipRig.mjs';
import { sampleHeadTracking } from './musterPerformance.mjs';

const ASPECT = 12 / 5;
const { clamp, smoothstep } = THREE.MathUtils;
const limit = (n, amount) => clamp(n, -amount, amount);

// Feather the last part of the adjustment. A hard stop on the camera ray
// otherwise gives the whole body an abrupt speed change at the travel limit.
function dolly(value, bound) {
  const edge = 0.2 * bound;
  const d = Math.abs(value) - (bound - edge);
  if (d <= 0) return value;
  return Math.sign(value) * (bound - Math.max(0, 2 * edge - d) ** 2 / (4 * edge));
}

// The original eyes are painted on the socket. Replacement lids expose
// the two fitted eyeballs instead. Neither anchor follows the moving pupil.
function eyeLine(face, lead, head) {
  const index = face?.skeleton?.bones.indexOf(head) ?? -1;
  if (index < 0) return null;
  const bind = face.skeleton.boneInverses[index].clone().multiply(face.bindMatrix);
  const [x0, x1, y, z] = face.userData.musterLipRig
    ? (lead ? [-0.030, 0.030, 1.76126, 0.0875] : [-0.0317, 0.0317, 1.545, 0.1061])
    : (lead ? [-0.03075, 0.02955, 1.76525, 0.0921] : [-0.02915, 0.0306, 1.54435, 0.1071]);
  return [x0, x1].map(x => new THREE.Vector3(x, y, z).applyMatrix4(bind));
}

/**
 * Reset before the animation mixer samples a fresh pose. Apply after the
 * controller, in film mode only. The screen-space fit is independent for
 * each actor so the other face and the camera stay locked to their marks.
 */
export function createHeadTracking(root, lead) {
  const head = root.getObjectByName('Head');
  const face = root.getObjectByName(lead ? LEAD.name : FOLLOWER.name);
  const eyes = eyeLine(face, lead, head);
  if (!head?.parent || !eyes) return { reset() {}, apply() {} };

  const originalPosition = new THREE.Vector3(), originalPose = new THREE.Quaternion();
  const left = new THREE.Vector3(), right = new THREE.Vector3(), center = new THREE.Vector3();
  const target = new THREE.Vector3(), cameraToParent = new THREE.Matrix4();
  const basis = new THREE.Quaternion(), inverse = new THREE.Quaternion();
  const rotation = new THREE.Quaternion(), euler = new THREE.Euler();
  let active = false;

  function reset() {
    if (!active) return;
    root.position.copy(originalPosition);
    head.quaternion.copy(originalPose);
    active = false;
  }

  function project(camera) {
    head.updateWorldMatrix(true, false);
    left.copy(eyes[0]).applyMatrix4(head.matrixWorld).applyMatrix4(camera.matrixWorldInverse);
    right.copy(eyes[1]).applyMatrix4(head.matrixWorld).applyMatrix4(camera.matrixWorldInverse);
    center.addVectors(left, right).multiplyScalar(0.5);
    if (left.z >= -camera.near || right.z >= -camera.near) return false;
    left.applyMatrix4(camera.projectionMatrix);
    right.applyMatrix4(camera.projectionMatrix);
    return right.x > left.x;
  }

  function turn(x, y, z, weight) {
    rotation.setFromEuler(euler.set(x * weight, y * weight, z * weight, 'YXZ'))
      .premultiply(basis).multiply(inverse);
    head.quaternion.premultiply(rotation);
  }

  function apply(track, t, camera, followYaw = 0, neutralYaw = 0, neutralPitch = 0) {
    reset();
    const sample = sampleHeadTracking(track, t);
    if (!sample || !camera?.isPerspectiveCamera) return;
    const walking = t < 18.60;
    const weight = smoothstep(sample.confidence, 0.22, 0.86) * (walking ? 0.35 : 1);
    if (!weight) return;
    camera.updateWorldMatrix(true, false);
    if (!project(camera)) return;
    originalPosition.copy(root.position);
    originalPose.copy(head.quaternion);
    active = true;

    // Replace the scripted follow turn as confidence rises. Adding the
    // measured yaw to that same turn would swing the face into profile.
    head.parent.getWorldQuaternion(basis).invert().multiply(camera.getWorldQuaternion(rotation));
    inverse.copy(basis).invert();
    const follow = limit(followYaw, 0.74);
    // The track is relative to the shot median. Calibrate that neutral
    // turn separately from the nose-to-eye offset in the reference still.
    const bias = face.userData.musterLipRig ? neutralYaw : 0;
    const yaw = limit(sample.yaw + bias, 0.24 + Math.min(0.22, Math.abs(follow))) - follow;
    // Relative capture cannot resolve the resting tilt of the skull.
    // Apply the fitted shot offset before re-projecting the eye line.
    const pitch = face.geometry?.userData?.castFitted ? neutralPitch : 0;
    turn(limit(sample.pitch, 0.14) + pitch, yaw, 0, weight);
    if (!project(camera)) return reset();

    // Roll is absolute. Subtract the projected eye tilt after the turn,
    // including lens roll. Keep the chamber walk and planted feet intact.
    const roll = Math.atan2(left.y - right.y, (right.x - left.x) * camera.aspect);
    turn(0, 0, limit(roll - sample.roll, 0.18), weight);
    // With ~40 pixels between the eyes, even a subpixel landmark error
    // reads as centimetres of travel. Let the body controller own the
    // planted feet and the step to the rail. Only explicitly authored
    // screen-space tracks can reposition an actor.
    if (walking || track.rotationOnly) {
      head.updateWorldMatrix(true, false);
      return;
    }
    if (!project(camera)) return reset();

    // Match army.mjs filmAt. The picture spans only this much of each
    // viewport axis, regardless of pillarboxing or letterboxing.
    const gateX = Math.min(1, ASPECT / camera.aspect);
    const gateY = Math.min(1, camera.aspect / ASPECT);
    const span = Math.hypot(right.x - left.x, (right.y - left.y) / camera.aspect) / (2 * gateX);
    // Dolly the actor along the camera ray. Prevent poorly tracked profiles
    // from dragging the body off its mark or rescaling the skeleton.
    const depth = -center.z;
    const dz = dolly(depth * (1 - span / sample.span), Math.min(0.16, 0.10 * depth));
    const ndcZ = target.set(0, 0, -depth + dz).applyMatrix4(camera.projectionMatrix).z;
    target.set((2 * sample.x - 1) * gateX, (1 - 2 * sample.y) * gateY, ndcZ)
      .applyMatrix4(camera.projectionMatrixInverse).sub(center);
    target.set(limit(target.x, 0.11), limit(target.y, 0.075), dz).multiplyScalar(weight);
    if (root.parent) cameraToParent.copy(root.parent.matrixWorld).invert().multiply(camera.matrixWorld);
    else cameraToParent.copy(camera.matrixWorld);
    cameraToParent.setPosition(0, 0, 0);
    root.position.add(target.applyMatrix4(cameraToParent));
    head.updateWorldMatrix(true, false);
  }

  return { reset, apply };
}
