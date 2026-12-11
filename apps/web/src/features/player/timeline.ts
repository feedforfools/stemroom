const clamp = (v: number, lo: number, hi: number) => Math.min(hi, Math.max(lo, v));

// The only place that maps song time <-> pixels (UI-1: the whole song fits the width).
export function timeToX(sec: number, widthPx: number, durationSec: number): number {
  if (durationSec <= 0) return 0;
  return (clamp(sec, 0, durationSec) / durationSec) * widthPx;
}

export function xToTime(x: number, widthPx: number, durationSec: number): number {
  if (widthPx <= 0) return 0;
  return (clamp(x, 0, widthPx) / widthPx) * durationSec;
}

// UI-2: min/max (-1..1) of the peak pairs (interleaved Int8 min, max) that each pixel column covers.
export function columnPeaks(peaks: Int8Array, columns: number): { min: Float32Array; max: Float32Array } {
  const min = new Float32Array(columns);
  const max = new Float32Array(columns);
  const pairs = Math.floor(peaks.length / 2);
  if (pairs === 0) return { min, max };
  for (let c = 0; c < columns; c++) {
    const from = Math.floor((c * pairs) / columns);
    const to = Math.min(pairs, Math.max(from + 1, Math.ceil(((c + 1) * pairs) / columns)));
    let lo = Infinity;
    let hi = -Infinity;
    for (let i = from; i < to; i++) {
      lo = Math.min(lo, peaks[i * 2]!);
      hi = Math.max(hi, peaks[i * 2 + 1]!);
    }
    min[c] = clamp(lo / 127, -1, 1);
    max[c] = clamp(hi / 127, -1, 1);
  }
  return { min, max };
}
