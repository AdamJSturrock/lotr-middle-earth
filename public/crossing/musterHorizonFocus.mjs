// North is -Z. The direction is fixed on the sky, not on the camera.
import { THREE } from '../vendor/crossing-cf7c979f.mjs';

const radians = Math.PI / 180;
const east = 22.5 * radians, altitude = 10 * radians;
const { clamp, damp, smoothstep, smootherstep } = THREE.MathUtils;
const lockDelay = 0.48, zoomDuration = 0.65, releaseDuration = 0.30;
const pushStart = 1.22, punchDuration = 0.24, pushDuration = 0.44;
export const horizonDirection = new THREE.Vector3(
  Math.cos(east) * Math.cos(altitude), Math.sin(altitude), Math.sin(east) * Math.cos(altitude),
);

// The user owns camera.fov. Zoom independently so turning away restores
// exactly the lens selected during the effect, even after a manual adjustment.
export function createHorizonFocus(camera, horizon, vignette, terrain, reducedMotion = false) {
  const forward = new THREE.Vector3();
  let dwell = 0, zoomPhase = 0, aim = 0, push = 0;
  const project = strength => {
    const factor = Math.tan(camera.fov * radians / 2) / Math.tan(5 * radians);
    const next = 1 + (clamp(factor, 1, 4) - 1) * strength;
    if (camera.zoom === next) return;
    camera.zoom = next;
    camera.updateProjectionMatrix();
  };
  function reset() {
    dwell = zoomPhase = aim = push = vignette.value = 0;
    project(0);
    horizon.update(0, false, 0, 0);
  }

  function step(dt, enabled) {
    if (!enabled) return reset();
    const delta = clamp(dt, 0, 0.1);
    const dot = camera.getWorldDirection(forward).dot(horizonDirection);
    const angle = Math.acos(clamp(dot, -1, 1)) / radians;
    const { x, y, z } = camera.position;
    // Don't pull focus into the tower or a nearby mountain. A short
    // sightline check only runs inside the narrow attraction cone.
    const wasLocked = dwell >= lockDelay;
    let clear = angle < Math.min(wasLocked ? 5.5 : 3.8, camera.fov * 0.4);
    if (clear && (x * x + z * z < 20 * 20 || (x < 0 && Math.abs(z - x * Math.tan(east)) < 20))) clear = false;
    if (clear) {
      for (let d = 50; d <= 3700; d += d < 700 ? 75 : 150) {
        const sx = x + d * horizonDirection.x, sz = z + d * horizonDirection.z;
        if (sx * sx + sz * sz > 590 * 590 && terrain(sx, sz) > y + d * horizonDirection.y) {
          clear = false;
          break;
        }
      }
    }
    dwell = clear ? dwell + delta : 0;
    let rush = 0;
    if (dwell >= lockDelay) {
      const target = 1 - smoothstep(angle, 2, 5.5);
      aim = wasLocked ? damp(aim, target, 12, delta) : target;
      if (Math.abs(aim - target) < 0.001) aim = target;
      zoomPhase = clamp((dwell - lockDelay) / zoomDuration, 0, 1);

      // One clock per uninterrupted look. Streaks follow the normalized
      // velocity of the outbound smootherstep, never the recoil.
      if (!reducedMotion && dwell > pushStart) {
        const t = clamp((dwell - pushStart) / punchDuration, 0, 1);
        const settle = smoothstep(dwell, pushStart + punchDuration, pushStart + pushDuration);
        push = smootherstep(t, 0, 1) * (1 + 0.15 * (1 - settle));
        rush = (4 * t * (1 - t)) ** 2;
      }
    } else {
      // Ease out from the current scale, even if interrupted mid-punch.
      zoomPhase -= delta / releaseDuration;
      if (zoomPhase < 1e-9) zoomPhase = push = 0;
    }
    const strength = aim * smoothstep(zoomPhase, 0, 1);
    project(reducedMotion ? 0 : strength);
    vignette.value = strength;
    // Only hint at the bearing after a clear approach. No vision beyond
    // the acquisition cone, even when a long lens is already selected.
    const hint = clear ? (1 - smoothstep(angle, 1.6, 3.8)) * smoothstep(dwell, 0, lockDelay) : 0;
    horizon.update(strength, strength > 0 || hint > 0, push * strength, rush * strength, hint);
  }
  return { step, reset };
}
