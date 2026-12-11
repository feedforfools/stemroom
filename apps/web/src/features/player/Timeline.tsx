'use client';

import { Fragment, useCallback, useEffect, useMemo, useRef, useState } from 'react';
import type { PointerEvent, ReactNode, RefObject } from 'react';
import type { CommentTrackSlot, TrackSlot } from '@stemroom/shared';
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
const DRAG_PX = 4; // LP-1: movement beyond this on the ruler is a loop drag, not a seek; CM-3 the same on a lane
const LONG_PRESS_MS = 500; // CM-3: touch
const PRESS_TOLERANCE_PX = 10;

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
  // M7 comments: markers of a lane, the draft range being created, and the gesture that creates one (CM-3)
  laneOverlay: (lane: CommentTrackSlot | null, width: number) => ReactNode;
  commentDraft: { lane: CommentTrackSlot | null; region: Region } | null;
  onCommentDraft: (lane: CommentTrackSlot | null, region: Region) => void;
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
export default function Timeline({ timeline, durationSec, tracks, clickStrip, countStrip, clickAudible, playheadRef, widthRef, onSeek, loop, loopOn, snap, onLoop, laneOverlay, commentDraft, onCommentDraft }: TimelineProps) {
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

  // CM-3: a drag on a lane makes a draft range on that lane; a touch long-press makes a point. A plain click still seeks.
  const [laneDrag, setLaneDrag] = useState<{ lane: CommentTrackSlot | null; region: Region } | null>(null);
  const press = useRef<{ lane: CommentTrackSlot | null; x0: number; y0: number; touch: boolean; moved: boolean; long: boolean; timer?: number } | null>(null);
  const swallowClick = useRef(false);
  useEffect(() => () => window.clearTimeout(press.current?.timer), []);
  const endPress = () => {
    window.clearTimeout(press.current?.timer);
    press.current = null;
    setLaneDrag(null);
  };
  const laneGesture = (lane: CommentTrackSlot | null) => ({
    onContextMenu: (e: { preventDefault: () => void }) => {
      if (press.current?.touch) e.preventDefault();
    },
    onPointerDown: (e: PointerEvent<HTMLDivElement>) => {
      if (e.button !== 0 || (e.target as HTMLElement).closest('button')) return;
      const el = e.currentTarget;
      const p = { lane, x0: e.clientX, y0: e.clientY, touch: e.pointerType === 'touch', moved: false, long: false, timer: undefined as number | undefined };
      if (p.touch) {
        p.timer = window.setTimeout(() => {
          p.long = true;
          swallowClick.current = true;
          const sec = timeAt(p.x0, el);
          onCommentDraft(lane, { startSec: sec, endSec: sec });
        }, LONG_PRESS_MS);
      } else el.setPointerCapture(e.pointerId);
      press.current = p;
    },
    onPointerMove: (e: PointerEvent<HTMLDivElement>) => {
      const p = press.current;
      if (!p || p.long) return;
      if (p.touch && Math.hypot(e.clientX - p.x0, e.clientY - p.y0) > PRESS_TOLERANCE_PX) window.clearTimeout(p.timer);
      if (!p.moved && Math.abs(e.clientX - p.x0) <= DRAG_PX) return;
      if (p.touch && Math.abs(e.clientY - p.y0) > Math.abs(e.clientX - p.x0)) return; // a vertical scroll
      p.moved = true;
      window.clearTimeout(p.timer);
      const a = timeAt(p.x0, e.currentTarget);
      const b = timeAt(e.clientX, e.currentTarget);
      setLaneDrag({ lane, region: { startSec: Math.min(a, b), endSec: Math.max(a, b) } });
    },
    onPointerUp: (e: PointerEvent<HTMLDivElement>) => {
      const p = press.current;
      if (p?.moved) {
        const a = timeAt(p.x0, e.currentTarget);
        const b = timeAt(e.clientX, e.currentTarget);
        onCommentDraft(lane, { startSec: Math.min(a, b), endSec: Math.max(a, b) });
        swallowClick.current = true;
      }
      if (swallowClick.current) window.setTimeout(() => (swallowClick.current = false), 0); // the click that follows is not a seek
      endPress();
    },
    onPointerCancel: endPress,
  });
  const renderLane = (key: string, lane: CommentTrackSlot | null, children?: ReactNode, className = 'h-14 md:h-28') => {
    const shown = laneDrag ?? commentDraft;
    const x = shown ? timeToX(shown.region.startSec, width, durationSec) : 0;
    const w = shown ? timeToX(shown.region.endSec, width, durationSec) - x : 0;
    return (
      <TimelineLane
        key={key}
        {...laneGesture(lane)}
        className={`${className} touch-pan-y select-none`}
        overlay={
          <>
            {laneOverlay(lane, width)}
            {shown && shown.lane === lane && <div aria-hidden className="absolute inset-y-0 border border-dashed border-fg bg-fg/10" style={{ left: x, width: Math.max(2, w) }} />}
          </>
        }
      >
        {children}
      </TimelineLane>
    );
  };

  return (
    <div className="flex min-h-0 min-w-0 flex-1 overflow-y-auto">
      <div className="w-44 shrink-0 border-r border-line md:w-80">
        <div className="h-12 border-b border-line" />
        <div className="flex h-8 items-center border-b border-line px-3 text-sm text-fg-muted">{t.global}</div>
        {tracks.map((tr) => (
          <Fragment key={tr.slot}>{tr.strip}</Fragment>
        ))}
        {clickStrip}
        {countStrip}
      </div>
      <div ref={setLanesEl} className="relative min-w-0 flex-1 cursor-pointer" onClick={(e) => {
          if (swallowClick.current) return;
          seekAt(e.clientX, e.currentTarget);
        }}>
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
        {renderLane('global', null, undefined, 'h-8')}
        {tracks.map((tr) =>
          renderLane(
            tr.slot,
            tr.slot,
            <Waveform peaks={tr.peaks} color={tr.color} audible={tr.audible} />,
          ),
        )}
        {renderLane('click', 'CLICK', <ClickLane beats={beats} durationSec={durationSec} audible={clickAudible} />)}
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
