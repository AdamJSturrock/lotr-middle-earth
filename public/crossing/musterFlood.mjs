// The water sheet, steam emitters and pit lighting use the same front.
// Distances are measured downstream of the ring wall's 150 degree arch.
export const wallRadius = 575;
export const gateAngle = 10 * Math.PI * 2 / 24;
export const gatePhase = 0.46;
export const outletX = Math.sin(gateAngle) * (wallRadius - 10);
export const outletZ = Math.cos(gateAngle) * (wallRadius - 10);
export const metresPerPhase = 1250 / (1 - gatePhase);
const coolingOffset = 15;

export function floodReachAt(progress) {
  return (progress - gatePhase) * metresPerPhase - coolingOffset;
}

export function steamPhaseAt(x, z) {
  return gatePhase + (Math.hypot(x - outletX, z - outletZ) + coolingOffset) / metresPerPhase;
}
