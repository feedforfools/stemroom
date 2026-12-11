'use client';

import { useCallback } from 'react';
import { columnPeaks } from './timeline.ts';
import { useCanvas } from './useCanvas.ts';

// UI-2: peaks drawn per pixel column; 35% opacity when the track is not audible.
export default function Waveform({ peaks, color, audible }: { peaks: Int8Array | null; color: string; audible: boolean }) {
  const draw = useCallback(
    (g: CanvasRenderingContext2D, w: number, h: number) => {
      if (!peaks) return;
      const { min, max } = columnPeaks(peaks, w);
      const mid = h / 2;
      g.fillStyle = color;
      for (let x = 0; x < w; x++) {
        const top = mid - max[x]! * mid;
        const bottom = mid - min[x]! * mid;
        g.fillRect(x, top, 1, Math.max(1, bottom - top));
      }
    },
    [peaks, color],
  );
  const ref = useCanvas(draw);
  return (
    <>
      <canvas ref={ref} aria-hidden className="absolute inset-0 h-full w-full" style={{ opacity: audible ? 1 : 0.35 }} />
      {!peaks && <div aria-hidden className="absolute inset-x-0 top-1/2 h-8 -translate-y-1/2 animate-pulse bg-surface-2" />}
    </>
  );
}
