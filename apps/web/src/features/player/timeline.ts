import type { TempoTimeline } from '@stemroom/tempo';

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

export type Region = { startSec: number; endSec: number };

const MIN_REGION_SEC = 0.1;

// LP-1: a loop edge on a bar line. The start is the start of the bar under `sec`;
// the end is the start of the bar AFTER the bar under `sec` (so the bar under the pointer is included).
export function snapStart(tl: TempoTimeline, sec: number, snap: boolean, durationSec: number): number {
  const t = clamp(sec, 0, durationSec);
  return snap ? clamp(tl.barStartSec(tl.barBeatAt(t).bar), 0, durationSec) : t;
}
export function snapEnd(tl: TempoTimeline, sec: number, snap: boolean, durationSec: number): number {
  const t = clamp(sec, 0, durationSec);
  return snap ? clamp(tl.barStartSec(tl.barBeatAt(t).bar + 1), 0, durationSec) : t;
}

// LP-1: region of a ruler drag from `aSec` to `bSec` (either order); always end > start, inside the song.
export function snapRegion(tl: TempoTimeline, aSec: number, bSec: number, snap: boolean, durationSec: number): Region {
  let startSec = snapStart(tl, Math.min(aSec, bSec), snap, durationSec);
  let endSec = snapEnd(tl, Math.max(aSec, bSec), snap, durationSec);
  if (endSec <= startSec) {
    endSec = Math.min(durationSec, startSec + MIN_REGION_SEC);
    if (endSec <= startSec) startSec = Math.max(0, endSec - MIN_REGION_SEC);
  }
  return { startSec, endSec };
}

// LP-2: "bars 17 to 25" -> region from the start of bar 17 to the end of bar 25; null for invalid input.
export function regionFromBars(tl: TempoTimeline, from: number, to: number, durationSec: number): Region | null {
  if (!Number.isInteger(from) || !Number.isInteger(to) || from < 1 || to < from) return null;
  const startSec = Math.max(0, tl.barStartSec(from));
  const endSec = Math.min(durationSec, tl.barStartSec(to + 1));
  return startSec < durationSec && endSec > startSec ? { startSec, endSec } : null;
}

// LP-2: the bars a region covers (the end bar is the bar that contains the last instant of the region).
export function barsOfRegion(tl: TempoTimeline, r: Region): { from: number; to: number } {
  const from = Math.max(1, tl.barBeatAt(r.startSec).bar);
  return { from, to: Math.max(from, tl.barBeatAt(Math.max(r.startSec, r.endSec - 0.001)).bar) };
}

// LP-2: move one edge of the region by one bar (keyboard on a handle); null if that leaves no region.
export function nudgeRegion(tl: TempoTimeline, r: Region, edge: 'start' | 'end', dir: -1 | 1, durationSec: number): Region | null {
  const { from, to } = barsOfRegion(tl, r);
  const next =
    edge === 'start'
      ? { startSec: Math.max(0, tl.barStartSec(from + dir)), endSec: r.endSec }
      : { startSec: r.startSec, endSec: Math.min(durationSec, tl.barStartSec(to + 1 + dir)) };
  return next.endSec > next.startSec && next.startSec < durationSec ? next : null;
}
