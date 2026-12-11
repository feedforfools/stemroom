'use client';

import { Fragment, useCallback, useEffect, useMemo, useRef, useState } from 'react';
import type { PointerEvent, ReactNode, RefObject } from 'react';
import type { TrackSlot } from '@stemroom/shared';
import type { TempoTimeline } from '@stemroom/tempo';
import { en } from '@/i18n/en';
import TimelineLane from './TimelineLane.tsx';
import Waveform from './Waveform.tsx';
import { nudgeRegion, barsOfRegion, snapEnd, snapRegion, snapStart, timeToX, xToTime } from './timeline.ts';
import type { Region } from './timeline.ts';
import { useThemeColors } from '../theme/theme.ts';
import { useCanvas } from './useCanvas.ts';

const t = en.player;
const MIN_LABEL_PX = 28;
const DRAG_PX = 4; // LP-1: movement beyond this on the ruler is a loop drag, not a seek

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
  loop: Region | null;
  loopOn: boolean;
  snap: boolean;
  onLoop: (region: Region, on?: boolean) => void;
};

function ClickLane({ beats, durationSec, audible }: { beats: { sec: number; isDownbeat: boolean }[]; durationSec: number; audible: boolean }) {
  const { fg, fgMuted } = useThemeColors(); // redraws when the theme changes
  const draw = useCallback(
    (g: CanvasRenderingContext2D, w: number, h: number) => {
      for (const b of beats) {
        const x = Math.round(timeToX(b.sec, w, durationSec));
        g.fillStyle = b.isDownbeat ? fg : fgMuted;
        const len = b.isDownbeat ? h * 0.7 : h * 0.35;
        g.fillRect(x, (h - len) / 2, 1, len);
      }
    },
    [beats, durationSec, fg, fgMuted],
  );
  const ref = useCanvas(draw);
  return <canvas ref={ref} aria-hidden className="absolute inset-0 h-full w-full" style={{ opacity: audible ? 1 : 0.35 }} />;
}

// Layout of plan section 10: left column of strips, right column of lanes, rows aligned.
export default function Timeline({ timeline, durationSec, tracks, clickStrip, countStrip, clickAudible, playheadRef, widthRef, onSeek, loop, loopOn, snap, onLoop }: TimelineProps) {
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
  const timeAt = (clientX: number, el: HTMLElement) => {
    const r = el.getBoundingClientRect();
    return xToTime(clientX - r.left, r.width, durationSec);
  };

  // A region being dragged (ruler or handle); committed to SongPlayer on release.
  const [draft, setDraft] = useState<Region | null>(null);
  const draftRef = useRef<Region | null>(null);
  const updateDraft = (r: Region | null) => {
    draftRef.current = r;
    setDraft(r);
  };
  const shown = draft ?? loop;
  const rulerDrag = useRef<{ x0: number; moved: boolean } | null>(null);

  const rulerRegion = (x0: number, clientX: number, shift: boolean, el: HTMLElement) =>
    snapRegion(timeline, timeAt(x0, el), timeAt(clientX, el), snap && !shift, durationSec);

  // LP-5: from this marker to the next one (or the song end)
  const loopSection = (i: number) => {
    const startSec = markers[i]!.sec;
    const endSec = markers[i + 1]?.sec ?? durationSec;
    if (endSec > startSec) onLoop({ startSec, endSec }, true);
  };

  // LP-2: handles drag with the same snapping; arrow keys move one bar.
  const handle = (edge: 'start' | 'end') => {
    if (!shown) return null;
    const bars = barsOfRegion(timeline, shown);
    const x = timeToX(edge === 'start' ? shown.startSec : shown.endSec, width, durationSec);
    const move = (e: PointerEvent<HTMLDivElement>) => {
      if (!loop || !e.currentTarget.hasPointerCapture(e.pointerId)) return;
      const sec = timeAt(e.clientX, lanesEl!);
      const on = snap && !e.shiftKey;
      const next =
        edge === 'start'
          ? { startSec: snapStart(timeline, sec, on, durationSec), endSec: loop.endSec }
          : { startSec: loop.startSec, endSec: snapEnd(timeline, sec, on, durationSec) };
      if (next.endSec > next.startSec) updateDraft(next);
    };
    const end = (commit: boolean) => {
      const r = draftRef.current;
      updateDraft(null);
      if (commit && r) onLoop(r);
    };
    return (
      <div
        role="slider"
        tabIndex={0}
        aria-label={edge === 'start' ? t.loopStart : t.loopEnd}
        aria-valuemin={0}
        aria-valuemax={durationSec}
        aria-valuenow={edge === 'start' ? shown.startSec : shown.endSec}
        aria-valuetext={t.barValue(edge === 'start' ? bars.from : bars.to)}
        className="group absolute bottom-0 top-6 z-20 w-11 cursor-ew-resize touch-none outline-none"
        style={{ left: edge === 'start' ? x : x - 44 }}
        onClick={(e) => e.stopPropagation()}
        onPointerDown={(e) => {
          if (e.button === 0) e.currentTarget.setPointerCapture(e.pointerId);
        }}
        onPointerMove={move}
        onPointerUp={() => end(true)}
        onPointerCancel={() => end(false)}
        onKeyDown={(e) => {
          if ((e.key !== 'ArrowLeft' && e.key !== 'ArrowRight') || !loop) return;
          e.preventDefault();
          e.stopPropagation(); // not the previous/next bar shortcut
          const r = nudgeRegion(timeline, loop, edge, e.key === 'ArrowRight' ? 1 : -1, durationSec);
          if (r) onLoop(r);
        }}
      >
        <div className={`absolute inset-y-0 w-0.5 bg-sky-400 group-focus-visible:w-1 ${edge === 'start' ? 'left-0' : 'right-0'}`} />
      </div>
    );
  };

  return (
    <div className="flex min-h-0 flex-1 overflow-y-auto">
      <div className="w-44 shrink-0 border-r border-line md:w-80">
        <div className="h-12 border-b border-line" />
        <div className="flex h-8 items-center border-b border-line px-3 text-sm text-fg-muted">{t.global}</div>
        {tracks.map((tr) => (
          <Fragment key={tr.slot}>{tr.strip}</Fragment>
        ))}
        {clickStrip}
        {countStrip}
      </div>
      <div ref={setLanesEl} className="relative min-w-0 flex-1 cursor-pointer" onClick={(e) => seekAt(e.clientX, e.currentTarget)}>
        <div
          className="relative h-12 touch-none overflow-hidden border-b border-line"
          onClick={(e) => e.stopPropagation()}
          onPointerDown={(e) => {
            if (e.button !== 0 || (e.target as HTMLElement).closest('button,[role="slider"]')) return;
            e.currentTarget.setPointerCapture(e.pointerId);
            rulerDrag.current = { x0: e.clientX, moved: false };
          }}
          onPointerMove={(e) => {
            const d = rulerDrag.current;
            if (!d || (!d.moved && Math.abs(e.clientX - d.x0) <= DRAG_PX)) return;
            d.moved = true;
            updateDraft(rulerRegion(d.x0, e.clientX, e.shiftKey, e.currentTarget));
          }}
          onPointerUp={(e) => {
            const d = rulerDrag.current;
            rulerDrag.current = null;
            if (!d) return;
            if (d.moved) {
              updateDraft(null);
              onLoop(rulerRegion(d.x0, e.clientX, e.shiftKey, e.currentTarget), true); // LP-1: a finished drag turns the loop on
            } else seekAt(e.clientX, e.currentTarget);
          }}
          onPointerCancel={() => {
            rulerDrag.current = null;
            updateDraft(null);
          }}
        >
          {downbeats.map((b) =>
            (b.bar - 1) % barStep === 0 ? (
              <span key={b.bar} className="pointer-events-none absolute bottom-0 border-l border-line-strong pl-1 text-xs leading-5 text-fg-muted" style={{ left: timeToX(b.sec, width, durationSec) }}>
                {b.bar}
              </span>
            ) : null,
          )}
          {markers.map((m, i) => (
            <div key={`${m.sec}-${m.name}`} className="absolute top-0 flex h-6 max-w-40" style={{ left: timeToX(m.sec, width, durationSec) }}>
              <button
                type="button"
                aria-label={t.jumpTo(m.name)}
                className="min-w-0 truncate rounded-l bg-sky-500/80 px-1.5 text-xs text-white"
                onClick={(e) => {
                  e.stopPropagation();
                  onSeek(m.sec);
                }}
              >
                {m.name}
              </button>
              <button type="button" aria-label={t.loopSection(m.name)} className="w-6 shrink-0 rounded-r bg-sky-700/80 text-xs text-white" onClick={() => loopSection(i)}>
                {t.loopSectionIcon}
              </button>
            </div>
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
        {shown && (
          <div
            aria-hidden
            className={`pointer-events-none absolute inset-y-0 z-[5] ${loopOn || draft ? 'bg-sky-400/25' : 'border-x border-dashed border-sky-400/60 bg-sky-400/10'}`}
            style={{ left: timeToX(shown.startSec, width, durationSec), width: timeToX(shown.endSec, width, durationSec) - timeToX(shown.startSec, width, durationSec) }}
          />
        )}
        {handle('start')}
        {handle('end')}
        <div ref={playheadRef} aria-hidden className="pointer-events-none absolute inset-y-0 left-0 z-10 w-0.5 bg-fg will-change-transform" />
      </div>
    </div>
  );
}
