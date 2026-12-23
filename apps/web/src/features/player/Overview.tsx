import { useCallback } from 'react';
import type { RefObject } from 'react';
import type { TrackSlot } from '@stemroom/shared';
import { en } from '@/i18n/en';
import Icon from '../ui/Icon.tsx';
import type { Region } from './timeline.ts';
import { columnPeaks, timeToX, xToTime } from './timeline.ts';
import { useCanvas } from './useCanvas.ts';

const t = en.player;
type Props = {
  overviewRef: RefObject<HTMLDivElement | null>;
  peaks: Partial<Record<TrackSlot, Int8Array>>;
  color: string;
  markers: { sec: number; name: string }[];
  durationSec: number;
  loop: Region | null;
  loopOn: boolean;
  onSeek: (sec: number) => void;
  onLoopSection: (i: number) => void;
};

export default function Overview({ overviewRef, peaks, color, markers, durationSec, loop, loopOn, onSeek, onLoopSection }: Props) {
  // A fixed overview of the arrangement, independent of the current solos and zoom.
  const draw = useCallback((g: CanvasRenderingContext2D, w: number, h: number) => {
    const envelope = new Float32Array(w);
    for (const data of Object.values(peaks)) {
      if (!data.length) continue;
      const { min, max } = columnPeaks(data, w);
      for (let x = 0; x < w; x++) envelope[x] = envelope[x]! + Math.max(-min[x]!, max[x]!);
    }
    const scale = h * 0.46 / Math.max(1, ...envelope);
    g.fillStyle = color;
    for (let x = 0; x < w; x++) {
      const height = Math.max(0.5, envelope[x]! * scale);
      g.fillRect(x, h / 2 - height, 1, height * 2);
    }
  }, [peaks, color]);
  const percent = (sec: number) => timeToX(sec, 100, durationSec);

  return (
    <div ref={overviewRef} className="daw-overview" role="group" aria-label={t.overview}>
      <div className="daw-sections relative h-6 shrink-0">
        {markers.map((m, i) => {
          const left = percent(m.sec);
          const width = percent(markers[i + 1]?.sec ?? durationSec) - left;
          if (!width) return null;
          return (
            <div key={i} className="daw-marker" style={{ left: `${left}%`, width: `${width}%` }}>
              <button type="button" aria-label={t.jumpTo(m.name)} title={t.jumpTo(m.name)} className="min-w-0 truncate px-1.5" onClick={() => onSeek(Math.max(0, m.sec))}>
                {m.name}
              </button>
              <button type="button" aria-label={t.loopSection(m.name)} title={t.loopSection(m.name)} className="grid w-6 place-items-center" onClick={() => onLoopSection(i)}>
                <Icon name="cycle" size={14} />
              </button>
            </div>
          );
        })}
        {markers.length >= 5 && (
          <div className="daw-section-menu">
            {[t.jumpToSection, t.loopASection].map((label, action) => (
              <select
                key={label}
                aria-label={label}
                value=""
                onChange={(e) => {
                  const i = Number(e.target.value);
                  if (action === 0) onSeek(Math.max(0, markers[i]!.sec));
                  else onLoopSection(i);
                }}
              >
                <option value="" disabled>{label}</option>
                {markers.map((m, i) => <option key={i} value={i}>{m.name}</option>)}
              </select>
            ))}
          </div>
        )}
      </div>
      <canvas
        aria-hidden
        ref={useCanvas(draw)}
        className="h-full min-h-0 w-full cursor-pointer opacity-65"
        onClick={(e) => {
          const box = e.currentTarget.getBoundingClientRect();
          onSeek(xToTime(e.clientX - box.left, box.width, durationSec));
        }}
      />
      {loop && (
        <div
          aria-hidden
          data-loop={loopOn ? 'active' : 'inactive'}
          className="daw-overview-loop"
          style={{ left: `${percent(loop.startSec)}%`, width: `${percent(loop.endSec) - percent(loop.startSec)}%` }}
        />
      )}
      <div aria-hidden className="pointer-events-none absolute inset-y-0 left-0 w-[var(--progress)] border-r-2 border-b-2 border-accent" />
    </div>
  );
}
