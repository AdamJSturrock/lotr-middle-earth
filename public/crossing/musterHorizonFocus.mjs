// North is -Z. The sky bearing is a fallback for scenes without a geographic target.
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
  const forward = new THREE.Vector3(), sight = new THREE.Vector3();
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

  function step(dt, enabled, eyeTarget, towerEye = null) {
    if (!enabled) return reset();
    const delta = clamp(dt, 0, 0.1);
    camera.getWorldDirection(forward);
    sight.copy(horizonDirection);
    if (eyeTarget) {
      sight.subVectors(eyeTarget, camera.position);
      const range = Math.hypot(sight.x, sight.z);
      if (sight.lengthSq() < 1e-8) return reset();
      // At continental distances accept a level gaze or the raised sky hint
      // on the tower's bearing. Close to the tower use the actual socket.
      const pitch = Math.atan2(sight.y, range);
      const spread = towerEye ? smoothstep(range, 50000, 100000) : smoothstep(range, 8000, 50000);
      const lower = pitch - Math.max(0, pitch) * spread;
      const upper = pitch + Math.max(0, altitude - pitch) * spread;
      const elevation = clamp(Math.asin(clamp(forward.y, -1, 1)), lower, upper);
      const yaw = Math.atan2(sight.x, sight.z);
      sight.set(Math.sin(yaw) * Math.cos(elevation), Math.sin(elevation), Math.cos(yaw) * Math.cos(elevation));
    }
    const dot = forward.dot(sight);
    const angle = Math.acos(clamp(dot, -1, 1)) / radians;
    const { x, y, z } = camera.position;
    // Don't pull focus into the tower or a nearby mountain. A short
    // sightline check only runs inside the narrow attraction cone.
    const wasLocked = dwell >= lockDelay;
    let clear = angle < Math.min(wasLocked ? 5.5 : 3.8, camera.fov * 0.4);
    if (clear) {
      // Test Orthanc at its actual closest approach. Distant ridges are
      // allowed to hide the real tower without suppressing the vision.
      const along = Math.max(0, -(x * sight.x + z * sight.z) /
        Math.max(1e-8, sight.x ** 2 + sight.z ** 2));
      if (y + sight.y * along < 260 && Math.hypot(x + along * sight.x, z + along * sight.z) < 20) clear = false;
      const limit = eyeTarget ? 350 : 3700;
      for (let d = 50; clear && d <= limit; d += d < 700 ? 75 : 150) {
        const sx = x + d * sight.x, sz = z + d * sight.z;
        const r = Math.hypot(sx, sz);
        if (r > 590 && r < 5200 && terrain(sx, sz) > y + d * sight.y) clear = false;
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
    horizon.update(strength, strength > 0 || hint > 0, push * strength, rush * strength, hint, sight, towerEye);
  }
  return {
    step, reset,
    // Once the vision covers the frame the crowd can stop submitting draws.
    get immersed() { return push >= .98 && vignette.value > .99; },
  };
}
