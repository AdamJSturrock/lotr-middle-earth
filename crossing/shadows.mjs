// The light sees layer 2. The main camera never sees it. A tiny figure
// contributes a moving shadow to the same depth map as the scenery.
export const shadowLayer = 2;

export function smallShadow(heightPx, wasSmall) {
  return heightPx > 0 && heightPx < (wasSmall ? 24 : 18);
}

// Use positive view depth, including near the edges of the screen, so
// panning across a rank doesn't reduce detail just because it is off-axis.
export function projectedHeight(view, focal, x, y, z, height) {
  const depth = -(view[2] * x + view[6] * y + view[10] * z + view[14]);
  return depth > 0 ? height * focal / depth : Infinity;
}

/** A soldier's shadow shape, one unit tall, standing on the origin.
 *  @param {typeof import('three')} T */
export function silhouette(T) {
  // Taper from boots to shoulders to helmet. Keep the base on the ground.
  const profile = [[0,0],[0.09,0],[0.10,0.45],[0.165,0.74],[0.088,0.82],[0.08,0.96],[0,1]];
  return new T.LatheGeometry(profile.map(([x,y]) => new T.Vector2(x,y)), 6);
}

/** @param {typeof import('three')} T */
export function createShadowCrowd(T, capacity, zUp = false) {
  const geometry = silhouette(T);
  // A finite draw range keeps this one short instanced draw on the
  // regular path even when the rest of the scene uses meshlets.
  geometry.setDrawRange(0, geometry.index.count);
  if (zUp) geometry.rotateX(Math.PI / 2);
  const material = new T.MeshBasicMaterial({ side: T.DoubleSide });
  const mesh = new T.InstancedMesh(geometry, material, capacity);
  mesh.name = 'Distant infantry shadows';
  mesh.layers.set(shadowLayer);
  mesh.count = 0;
  mesh.frustumCulled = false;
  mesh.castShadow = true;
  mesh.instanceMatrix.setUsage(T.DynamicDrawUsage);
  const matrix = new T.Matrix4();
  return {
    mesh,
    reset() { mesh.count = 0; },
    add(x, y, z, height) {
      matrix.makeScale(height, height, height).setPosition(x, y, z);
      mesh.setMatrixAt(mesh.count++, matrix);
    },
    finish() {
      mesh.visible = mesh.count > 0;
      if (mesh.visible) {
        mesh.instanceMatrix.clearUpdateRanges();
        mesh.instanceMatrix.addUpdateRange(0, mesh.count * 16);
        mesh.instanceMatrix.needsUpdate = true;
      }
    },
    dispose() {
      mesh.removeFromParent();
      mesh.dispose();
      geometry.dispose();
      material.dispose();
    },
  };
}
