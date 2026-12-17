import { THREE } from '../vendor/crossing-cf7c979f.mjs';

const { diffuseColor, max, output, positionGeometry, smoothstep, uniform, vec4 } = THREE.TSL;

/** Bind after upgradeCharacterMaterials. Only the supplied oral meshes use these bind depths. */
export function bindOralRig(root, isSaruman) {
  const prefix = isSaruman ? 'Saruman' : 'Grima';
  const mouth = root.getObjectByName(prefix + '_MouthInterior');
  if (!mouth) return null;

  // The exposed enamel is back-facing on both GLBs. DoubleSide already handles
  // its normals. Keep the existing diffuse tint, lip occlusion and tooth gaps.
  // A floor on shaded output leaves brighter lighting and highlights alone.
  const fitted = root.getObjectByName('Tripo_' + prefix + '_Head')?.geometry?.userData?.castFitted;
  const opening = uniform(0);
  const frontZ = isSaruman ? 0.0985 : 0.11845;
  const depthFade = smoothstep(frontZ - 0.032, frontZ, positionGeometry.z);
  const bindings = [];
  for (const mesh of mouth.children) {
    const original = mesh.material;
    if (!mesh.isSkinnedMesh || !original?.isNodeMaterial || original.outputNode) continue;
    let floor;
    switch (original.name) {
      case prefix + '_Teeth_Mat_TSL':
        floor = fitted ? diffuseColor.rgb.mul(depthFade.mul(0.54).add(0.55)).min(0.148)
          : diffuseColor.rgb.mul(depthFade.mul(0.34).add(0.48)).min(0.095);
        break;
      case prefix + '_OralCavity_Mat_TSL':
        // The cavity is a 32 mm deep cup. Keep the throat darker than the rim.
        floor = diffuseColor.rgb.mul(depthFade.mul(1.65).add(0.88));
        break;
      case prefix + '_Tongue_Mat_TSL':
        floor = diffuseColor.rgb.mul(depthFade.mul(0.43).add(0.18));
        break;
      default:
        continue;
    }
    const material = original.clone();
    material.outputNode = vec4(max(output.rgb, floor.mul(opening)), output.a);
    mesh.material = material;
    bindings.push({ mesh, original, material });
  }
  if (!bindings.length) return null;

  return {
    update(weights) {
      const lift = Math.max(weights.mouthUpperUpLeft ?? 0, weights.mouthUpperUpRight ?? 0);
      const gap = Math.max(weights.jawOpen ?? 0, weights.mouthOpen ?? 0) + 0.5 * lift;
      opening.value = THREE.MathUtils.smoothstep(gap, 0.04, 0.32) * (1 - (weights.mouthClose ?? 0));
    },
    dispose() {
      for (const { mesh, original, material } of bindings) {
        if (mesh.material === material) mesh.material = original;
        material.dispose();
      }
      bindings.length = 0;
    },
  };
}
