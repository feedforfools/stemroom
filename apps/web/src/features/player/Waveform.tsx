'use client';

import { useCallback } from 'react';
import type { ThemeColors } from '../theme/theme.ts';
import { columnPeaks, timeToX } from './timeline.ts';
import { useCanvas } from './useCanvas.ts';
import type { Beat } from '@stemroom/tempo';

export type { Beat };

export function drawGrid(g: CanvasRenderingContext2D, w: number, h: number, beats: Beat[], durationSec: number, c: ThemeColors) {
  const showBeats = beats.length > 0 && w / beats.length >= 8;
  const bars = beats.filter((b) => b.isDownbeat);
  if (w / bars.length >= 24) {
    g.fillStyle = c.surface;
    for (const [i, b] of bars.entries()) {
      if (b.bar % 2 !== 1) continue;
      const x = Math.round(timeToX(b.sec, w, durationSec));
      const end = Math.round(timeToX(bars[i + 1]?.sec ?? durationSec, w, durationSec));
      g.fillRect(x, 0, end - x, h);
    }
  }
  for (const b of beats) {
    if (!b.isDownbeat && !showBeats) continue;
    g.fillStyle = b.isDownbeat && w / bars.length >= 16 ? c.lineStrong : c.line;
    g.fillRect(Math.round(timeToX(b.sec, w, durationSec)), 0, 1, h);
  }
}

// Draw signed peaks directly over the grid. Color and muting affect the signal only.
export default function Waveform({
  peaks,
  color,
  audible,
  beats,
  durationSec,
  colors,
}: {
  peaks: Int8Array | null;
  color: string;
  audible: boolean;
  beats: Beat[];
  durationSec: number;
  colors: ThemeColors;
}) {
  const draw = useCallback(
    (g: CanvasRenderingContext2D, w: number, h: number) => {
      drawGrid(g, w, h, beats, durationSec, colors);
      if (!peaks?.length) return;
      const columns = Math.min(g.canvas.width, Math.max(w, peaks.length / 2));
      const { min, max } = columnPeaks(peaks, columns);
      const mid = h / 2;
      const amp = h * 0.43;
      g.save();
      g.scale(w / columns, 1);
      g.fillStyle = color;
      g.globalAlpha = audible ? 1 : 0.28;
      for (let x = 0; x < columns; x++) {
        const y1 = mid - max[x]! * amp;
        const y2 = mid - min[x]! * amp;
        if (min[x] || max[x]) g.fillRect(x, y1, 1, Math.max(1, y2 - y1));
      }
      g.restore();
    },
    [peaks, color, audible, beats, durationSec, colors],
  );
  return (
    <>
      <canvas ref={useCanvas(draw)} data-stem aria-hidden className="absolute inset-0 h-full w-full" />
      {!peaks && <div aria-hidden className="absolute inset-x-1 top-1/2 h-px animate-pulse bg-line-strong" />}
    </>
  );
}
