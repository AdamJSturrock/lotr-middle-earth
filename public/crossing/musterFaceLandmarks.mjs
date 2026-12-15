import { THREE } from '../vendor/crossing-cf7c979f.mjs';
import { LEAD, FOLLOWER, normalizeArkitKey, verifyLipSeam } from './musterLipRig.mjs';

/**
 * Sample after posing the actor. The loop starts on the left in a frontal
 * view and runs along the upper lip, then back along the lower lip.
 * Coordinates span the full viewport from top left, including letterboxing.
 * visible only tests the camera frustum. Occlusion by hair, props or the
 * face itself is unknown, so these points can also trace a hidden mouth.
 */
export function createFaceLandmarks(root, isSaruman) {
  const stock = isSaruman ? LEAD : FOLLOWER;
  const face = root.getObjectByName(stock.name);
  const rig = face?.userData.musterLipRig ?? stock;
  const p = new THREE.Vector3();
  // Avoid drawing unrelated vertices if a replacement head changes topology.
  if (!face?.isSkinnedMesh || face.geometry.attributes.position.count !== rig.count) return () => [];
  const position = face.geometry.attributes.position;
  const jawSlot = Object.entries(face.morphTargetDictionary ?? {})
    .find(([name]) => normalizeArkitKey(name) === 'jawopen')?.[1];
  const jaw = face.geometry.morphAttributes.position?.[jawSlot];
  if (!jaw || !verifyLipSeam(rig, (i, c) => position.getComponent(i, c),
    i => jaw.getY(i) - (face.geometry.morphTargetsRelative ? 0 : position.getY(i)))) return () => [];

  const contour = [
    ['cornerLeft', rig.corners[0]],
    ...rig.upper.map((index, i) => [`upper${i + 1}`, index]),
    ['cornerRight', rig.corners[1]],
    ...rig.lower.map((index, i) => [`lower${i + 1}`, index]).reverse(),
  ];

  return camera => {
    // HUD sampling can happen before the renderer updates bone matrices.
    root.parent?.updateWorldMatrix(true, false);
    root.updateMatrixWorld(true);
    camera.updateWorldMatrix(true, false);
    const nearZ = camera.coordinateSystem === THREE.WebGPUCoordinateSystem ? 0 : -1;

    return contour.map(([name, index]) => {
      // SkinnedMesh.getVertexPosition applies morphs, then bone transforms.
      face.getVertexPosition(index, p).applyMatrix4(face.matrixWorld).project(camera);
      if (!Number.isFinite(p.x) || !Number.isFinite(p.y)) return { name, x: 0, y: 0, visible: false };
      const visible = p.z >= nearZ && p.z <= 1 && Math.abs(p.x) <= 1 && Math.abs(p.y) <= 1;
      return {
        name,
        x: THREE.MathUtils.clamp(0.5 + p.x * 0.5, 0, 1),
        y: THREE.MathUtils.clamp(0.5 - p.y * 0.5, 0, 1),
        visible,
      };
    });
  };
}
