// Previous bookmarks store a multiple of the layout's base allocation.
export const TORCH_DENSITY = { min: 1, max: 4, step: 0.1 };

export function normalizeTorchDensity(value, fallback = TORCH_DENSITY.min) {
  const { min, max, step } = TORCH_DENSITY;
  if (!Number.isFinite(value) || value < min || value > max) return fallback;
  const ticksPerUnit = 1 / step;
  return Math.round(value * ticksPerUnit) / ticksPerUnit;
}

export function readTorchParams(search) {
  const params = new URLSearchParams(search);
  const raw = params.get('torchPercent');
  const percent = Number(raw);
  if (raw?.trim() && Number.isFinite(percent) && percent >= 0 && percent <= 100) {
    return { torchPercent: percent };
  }
  return { torchDensity: normalizeTorchDensity(Number(params.get('torchDensity'))) };
}
