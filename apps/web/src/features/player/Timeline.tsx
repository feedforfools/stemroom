'use client';

import { Fragment, useCallback, useEffect, useMemo, useState } from 'react';
import type { ReactNode, RefObject } from 'react';
import type { TrackSlot } from '@stemroom/shared';
import type { TempoTimeline } from '@stemroom/tempo';
import { en } from '@/i18n/en';
import TimelineLane from './TimelineLane.tsx';
import Waveform from './Waveform.tsx';
import { timeToX, xToTime } from './timeline.ts';
import { useCanvas } from './useCanvas.ts';

const t = en.player;
const MIN_LABEL_PX = 28;

export type TimelineProps = {
  timeline: TempoTimeline;
  durationSec: number;
  tracks: { slot: TrackSlot; name: string; color: string; peaks: Int8Array | null; audible: boolean; strip: ReactNode }[];
  clickStrip: ReactNode;
  countStrip: ReactNode;
  clickAudible: boolean;
  playheadRef: RefObject<HTMLDivElement | null>;
  widthRef: RefObject<number>; // lane width in px, kept current for SongPlayer's frame loop
  onSeek: (sec: number) => void;
};

function ClickLane({ beats, durationSec, audible }: { beats: { sec: number; isDownbeat: boolean }[]; durationSec: number; audible: boolean }) {
  const draw = useCallback(
    (g: CanvasRenderingContext2D, w: number, h: number) => {
      for (const b of beats) {
        const x = Math.round(timeToX(b.sec, w, durationSec));
        g.fillStyle = b.isDownbeat ? '#e4e4e7' : '#71717a';
        const len = b.isDownbeat ? h * 0.7 : h * 0.35;
        g.fillRect(x, (h - len) / 2, 1, len);
      }
    },
    [beats, durationSec],
  );
  const ref = useCanvas(draw);
  return <canvas ref={ref} aria-hidden className="absolute inset-0 h-full w-full" style={{ opacity: audible ? 1 : 0.35 }} />;
}

// Layout of plan section 10: left column of strips, right column of lanes, rows aligned.
export default function Timeline({ timeline, durationSec, tracks, clickStrip, countStrip, clickAudible, playheadRef, widthRef, onSeek }: TimelineProps) {
  const [lanesEl, setLanesEl] = useState<HTMLDivElement | null>(null);
  const [width, setWidth] = useState(0);

  useEffect(() => {
    if (!lanesEl) return;
    const ro = new ResizeObserver(([e]) => {
      if (!e) return;
      widthRef.current = e.contentRect.width;
      setWidth(e.contentRect.width);
    });
    ro.observe(lanesEl);
    return () => ro.disconnect();
  }, [lanesEl, widthRef]);

  const beats = useMemo(() => timeline.beatsBetween(0, durationSec), [timeline, durationSec]);
  const downbeats = useMemo(() => beats.filter((b) => b.isDownbeat), [beats]);
  const markers = useMemo(() => timeline.markers(), [timeline]);
  const barStep = useMemo(() => {
    const pxPerBar = downbeats.length > 0 ? width / downbeats.length : width;
    let step = 1;
    while (step * pxPerBar < MIN_LABEL_PX && step < 1024) step *= 2;
    return step;
  }, [downbeats, width]);

  const seekAt = (clientX: number, el: HTMLElement) => {
    const r = el.getBoundingClientRect();
    onSeek(xToTime(clientX - r.left, r.width, durationSec));
  };

  return (
    <div className="flex min-h-0 flex-1 overflow-y-auto">
      <div className="w-80 shrink-0 border-r border-zinc-800">
        <div className="h-12 border-b border-zinc-800" />
        <div className="flex h-8 items-center border-b border-zinc-800 px-3 text-sm text-zinc-400">{t.global}</div>
        {tracks.map((tr) => (
          <Fragment key={tr.slot}>{tr.strip}</Fragment>
        ))}
        {clickStrip}
        {countStrip}
      </div>
      <div ref={setLanesEl} className="relative min-w-0 flex-1 cursor-pointer" onClick={(e) => seekAt(e.clientX, e.currentTarget)}>
        <div className="relative h-12 overflow-hidden border-b border-zinc-800">
          {downbeats.map((b) =>
            (b.bar - 1) % barStep === 0 ? (
              <span key={b.bar} className="absolute bottom-0 border-l border-zinc-600 pl-1 text-xs leading-5 text-zinc-400" style={{ left: timeToX(b.sec, width, durationSec) }}>
                {b.bar}
              </span>
            ) : null,
          )}
          {markers.map((m) => (
            <button
              key={`${m.sec}-${m.name}`}
              type="button"
              aria-label={t.jumpTo(m.name)}
              className="absolute top-0 h-6 max-w-40 truncate rounded-r bg-sky-500/80 px-1.5 text-xs text-white"
              style={{ left: timeToX(m.sec, width, durationSec) }}
              onClick={(e) => {
                e.stopPropagation();
                onSeek(m.sec);
              }}
            >
              {m.name}
            </button>
          ))}
        </div>
        <TimelineLane className="h-8" />
        {tracks.map((tr) => (
          <TimelineLane key={tr.slot}>
            <Waveform peaks={tr.peaks} color={tr.color} audible={tr.audible} />
          </TimelineLane>
        ))}
        <TimelineLane>
          <ClickLane beats={beats} durationSec={durationSec} audible={clickAudible} />
        </TimelineLane>
        <TimelineLane />
        <div ref={playheadRef} aria-hidden className="pointer-events-none absolute inset-y-0 left-0 z-10 w-0.5 bg-white will-change-transform" />
      </div>
    </div>
  );
}
