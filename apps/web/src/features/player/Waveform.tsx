'use client';

import { useCallback } from 'react';
import type { ThemeColors } from '../theme/theme.ts';
import { columnPeaks, timeToX } from './timeline.ts';
import { useCanvas } from './useCanvas.ts';
import type { Beat } from '@stemroom/tempo';

export type { Beat };

// Bar and beat lines behind a lane (beat lines only when they are at least 8 px apart).
export function drawGrid(g: CanvasRenderingContext2D, w: number, h: number, beats: Beat[], durationSec: number, c: ThemeColors) {
  const showBeats = beats.length > 0 && w / beats.length >= 8;
  for (const b of beats) {
    if (!b.isDownbeat && !showBeats) continue;
    g.fillStyle = b.isDownbeat ? c.lineStrong : c.line;
    g.fillRect(Math.round(timeToX(b.sec, w, durationSec)), 0, 1, h);
  }
}

function roundRect(g: CanvasRenderingContext2D, x: number, y: number, w: number, h: number, r: number) {
  g.beginPath();
  g.roundRect(x, y, w, h, r);
}

// UI-1, UI-2: the stem as a DAW region (tinted block, name bar, waveform); dimmed when not audible.
export default function Waveform({
  peaks,
  color,
  name,
  audible,
  beats,
  durationSec,
  colors,
}: {
  peaks: Int8Array | null;
  color: string;
  name: string;
  audible: boolean;
  beats: Beat[];
  durationSec: number;
  colors: ThemeColors;
}) {
  const draw = useCallback(
    (g: CanvasRenderingContext2D, w: number, h: number) => {
      drawGrid(g, w, h, beats, durationSec, colors);
      const pad = 3;
      const top = pad;
      const height = h - pad * 2;
      const bar = h >= 60 ? 15 : 0; // name bar on tall lanes only
      roundRect(g, 1, top, w - 2, height, 5);
      g.fillStyle = `${color}26`;
      g.fill();
      g.strokeStyle = `${color}80`;
      g.lineWidth = 1;
      g.stroke();
      if (bar) {
        g.save();
        roundRect(g, 1, top, w - 2, height, 5);
        g.clip();
        g.fillStyle = `${color}b3`;
        g.fillRect(0, top, w, bar);
        g.restore();
        g.fillStyle = 'rgba(0,0,0,0.78)';
        g.font = '600 10px ui-sans-serif, system-ui, sans-serif';
        g.textBaseline = 'middle';
        g.fillText(name, 7, top + bar / 2 + 0.5);
      }
      if (!peaks) return;
      const { min, max } = columnPeaks(peaks, w);
      const y0 = top + bar + 2;
      const mid = y0 + (height - bar - 4) / 2;
      const amp = (height - bar - 4) / 2;
      g.fillStyle = color;
      for (let x = 0; x < w; x++) {
        const y1 = mid - max[x]! * amp;
        const y2 = mid - min[x]! * amp;
        g.fillRect(x, y1, 1, Math.max(1, y2 - y1));
      }
    },
    [peaks, color, name, beats, durationSec, colors],
  );
  const ref = useCanvas(draw);
  return (
    <>
      <canvas ref={ref} aria-hidden className="absolute inset-0 h-full w-full transition-[opacity,filter]" style={audible ? undefined : { opacity: 0.4, filter: 'grayscale(0.85)' }} />
      {!peaks && <div aria-hidden className="absolute inset-x-1 top-1/2 h-6 -translate-y-1/2 animate-pulse rounded bg-surface-2" />}
    </>
  );
}
