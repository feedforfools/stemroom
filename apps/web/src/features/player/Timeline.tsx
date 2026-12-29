'use client';

import { Fragment, useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import type { PointerEvent, ReactNode, RefObject } from 'react';
import type { CommentTrackSlot, TrackSlot } from '@stemroom/shared';
import type { TempoTimeline } from '@stemroom/tempo';
import { en } from '@/i18n/en';
import Icon from '../ui/Icon.tsx';
import { useThemeColors } from '../theme/theme.ts';
import type { ThemeColors } from '../theme/theme.ts';
import { shortcutAllowed } from './keys.ts';
import Overview from './Overview.tsx';
import TimelineLane from './TimelineLane.tsx';
import Waveform, { drawGrid } from './Waveform.tsx';
import type { Beat } from './Waveform.tsx';
import { nudgeRegion, barsOfRegion, snapEnd, snapRegion, snapStart, timeToX, xToTime } from './timeline.ts';
import type { Region } from './timeline.ts';
import { useCanvas } from './useCanvas.ts';

const t = en.player;
const MIN_LABEL_PX = 34;
const DRAG_PX = 4; // LP-1: movement beyond this on the ruler is a loop drag, not a seek; CM-3 the same on a lane
const LONG_PRESS_MS = 500; // CM-3: touch
const PRESS_TOLERANCE_PX = 10;
const ROW = 'daw-row';
// ponytail: lanes are single canvases, so zoom stops where a canvas would pass 16384 device px;
// draw only the visible window if longer songs need more zoom.
const MAX_CANVAS_PX = 16384;

export type TimelineProps = {
  timeline: TempoTimeline;
  durationSec: number;
  peaks: Partial<Record<TrackSlot, Int8Array>>;
  tracks: { slot: TrackSlot; color: string; audible: boolean; strip: ReactNode; missing: boolean }[]; // missing: a place without audio
  overviewRef: RefObject<HTMLDivElement | null>;
  playheadRef: RefObject<HTMLDivElement | null>; // the lanes element; SongPlayer's frame loop sets its --ph (px)
  widthRef: RefObject<number>; // lane width in px, kept current for SongPlayer's frame loop
  followRef: RefObject<((x: number) => void) | null>; // keeps the playhead in view while playing
  onSeek: (sec: number) => void;
  loop: Region | null;
  loopOn: boolean;
  snap: boolean;
  onToggleSnap: () => void;
  onLoop: (region: Region, on?: boolean) => void;
  // M7 comments: markers of a lane, the draft range being created, and the gesture that creates one (CM-3)
  laneOverlay: (lane: CommentTrackSlot | null, width: number) => ReactNode;
  commentDraft: { lane: CommentTrackSlot | null; region: Region } | null;
  onCommentDraft: (lane: CommentTrackSlot | null, region: Region) => void;
};

function GridLane({ beats, durationSec, colors }: { beats: Beat[]; durationSec: number; colors: ThemeColors }) {
  const draw = useCallback((g: CanvasRenderingContext2D, w: number, h: number) => drawGrid(g, w, h, beats, durationSec, colors), [beats, durationSec, colors]);
  return <canvas ref={useCanvas(draw)} aria-hidden className="absolute inset-0 h-full w-full" />;
}

function Ruler({ beats, durationSec, barStep, colors }: { beats: Beat[]; durationSec: number; barStep: number; colors: ThemeColors }) {
  const draw = useCallback(
    (g: CanvasRenderingContext2D, w: number, h: number) => {
      const showBeats = beats.length > 0 && w / beats.length >= 6;
      g.font = '500 13px ui-monospace, monospace';
      g.textBaseline = 'top';
      for (const b of beats) {
        const x = Math.round(timeToX(b.sec, w, durationSec));
        if (b.isDownbeat) {
          const bar = b.bar;
          const labelled = (bar - 1) % barStep === 0 && x + 24 <= w;
          g.fillStyle = labelled ? colors.fgSubtle : colors.lineStrong;
          g.fillRect(x, labelled ? h - 10 : h - 5, 1, h);
          if (labelled) {
            g.fillStyle = colors.fgMuted;
            g.fillText(String(bar).padStart(2, '0'), x + 5, h - 24);
          }
        } else if (showBeats) {
          g.fillStyle = colors.lineStrong;
          g.fillRect(x, h - 5, 1, 5);
        }
      }
    },
    [beats, durationSec, barStep, colors],
  );
  return <canvas ref={useCanvas(draw)} aria-hidden className="pointer-events-none absolute inset-0 h-full w-full" />;
}

// Layout of plan section 10, DAW style: sticky track headers on the left, sticky ruler on top,
// lanes that zoom (Cmd/Ctrl + scroll, pinch on a trackpad, -/+ keys or buttons) and scroll sideways.
export default function Timeline({ timeline, durationSec, tracks, peaks, overviewRef, playheadRef, widthRef, followRef, onSeek, loop, loopOn, snap, onToggleSnap, onLoop, laneOverlay, commentDraft, onCommentDraft }: TimelineProps) {
  const colors = useThemeColors();
  const scrollerRef = useRef<HTMLDivElement>(null);
  const headerRef = useRef<HTMLDivElement>(null);
  const [lanesEl, setLanesEl] = useState<HTMLDivElement | null>(null);
  const [base, setBase] = useState(0); // visible lane width at zoom 1
  const [zoom, setZoom] = useState(1);
  const anchor = useRef<{ frac: number; viewX: number } | null>(null);

  const maxZoom = base > 0 ? Math.max(1, MAX_CANVAS_PX / (typeof window === 'undefined' ? 2 : window.devicePixelRatio || 1) / base) : 1;
  const width = Math.round(base * Math.min(zoom, maxZoom));

  useEffect(() => {
    const el = scrollerRef.current;
    if (!el) return;
    const ro = new ResizeObserver(() => setBase(Math.max(0, el.clientWidth - (headerRef.current?.offsetWidth ?? 0))));
    ro.observe(el);
    return () => ro.disconnect();
  }, []);

  useLayoutEffect(() => {
    widthRef.current = width;
    const el = scrollerRef.current;
    const a = anchor.current;
    if (el && a) el.scrollLeft = a.frac * width - a.viewX;
    anchor.current = null;
  }, [width, widthRef]);

  // Zoom keeping the time under `viewX` (px from the left edge of the visible lanes) in place.
  const zoomTo = useCallback(
    (next: number, viewX?: number) => {
      const el = scrollerRef.current;
      if (!el || width === 0) return;
      const visible = el.clientWidth - (headerRef.current?.offsetWidth ?? 0);
      const vx = viewX ?? visible / 2;
      anchor.current = { frac: (el.scrollLeft + vx) / width, viewX: vx };
      setZoom(Math.min(maxZoom, Math.max(1, next)));
    },
    [width, maxZoom],
  );

  useEffect(() => {
    const el = scrollerRef.current;
    if (!el) return;
    const onWheel = (e: WheelEvent) => {
      if (!e.ctrlKey && !e.metaKey) return;
      e.preventDefault();
      const viewX = e.clientX - el.getBoundingClientRect().left - (headerRef.current?.offsetWidth ?? 0);
      zoomTo(zoom * Math.exp(-e.deltaY * 0.01), viewX);
    };
    el.addEventListener('wheel', onWheel, { passive: false });
    return () => el.removeEventListener('wheel', onWheel);
  }, [zoom, zoomTo]);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.ctrlKey || e.metaKey || e.altKey || !shortcutAllowed(e.key, e.target as HTMLElement | null) || (e.target as HTMLElement | null)?.closest?.('dialog')) return;
      if (e.key === '=' || e.key === '+') zoomTo(zoom * 1.5);
      else if (e.key === '-' || e.key === '_') zoomTo(zoom / 1.5);
      else return;
      e.preventDefault();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [zoom, zoomTo]);

  // While playing, page the view when the playhead leaves it (DAW "catch").
  useEffect(() => {
    followRef.current = (x: number) => {
      const el = scrollerRef.current;
      if (!el || el.scrollWidth <= el.clientWidth) return;
      const visible = el.clientWidth - (headerRef.current?.offsetWidth ?? 0);
      if (x < el.scrollLeft || x > el.scrollLeft + visible - 16) el.scrollLeft = x - 16;
    };
    return () => {
      followRef.current = null;
    };
  }, [followRef]);

  const beats = useMemo(() => timeline.beatsBetween(0, durationSec), [timeline, durationSec]);
  const downbeats = useMemo(() => beats.filter((b) => b.isDownbeat), [beats]);
  const markers = useMemo(() => timeline.markers().filter((m) => m.sec < durationSec), [timeline, durationSec]);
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
  const X = (sec: number) => timeToX(sec, width, durationSec);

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
    const startSec = Math.max(0, markers[i]!.sec);
    const endSec = markers[i + 1]?.sec ?? durationSec;
    if (endSec > startSec) onLoop({ startSec, endSec }, true);
  };

  // LP-2: handles drag with the same snapping; arrow keys move one bar.
  const handle = (edge: 'start' | 'end') => {
    if (!shown) return null;
    const bars = barsOfRegion(timeline, shown);
    const x = X(edge === 'start' ? shown.startSec : shown.endSec);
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
        className="group absolute top-5 z-30 h-7 w-11 cursor-ew-resize touch-none outline-none"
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
        <div className={`absolute inset-y-0 w-1.5 bg-cycle group-focus-visible:ring-2 group-focus-visible:ring-accent ${edge === 'start' ? 'left-0 rounded-l-sm' : 'right-0 rounded-r-sm'}`} />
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
      if (p.touch) return; // touch: a swipe scrolls the view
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
  const renderLane = (key: string, lane: CommentTrackSlot | null, children: ReactNode, className = ROW) => {
    const selection = laneDrag ?? commentDraft;
    // Click comments share the global lane now that only stems get rows.
    const d = selection?.lane === 'CLICK' ? { ...selection, lane: null } : selection;
    const x = d ? X(d.region.startSec) : 0;
    const w = d ? X(d.region.endSec) - x : 0;
    return (
      <TimelineLane
        key={key}
        {...laneGesture(lane)}
        className={`${className} touch-pan-x touch-pan-y select-none`}
        overlay={
          <>
            {laneOverlay(lane, width)}
            {d && d.lane === lane && <div aria-hidden className="absolute inset-y-1 rounded border border-dashed border-accent bg-accent/15" style={{ left: x, width: Math.max(2, w) }} />}
          </>
        }
      >
        {children}
      </TimelineLane>
    );
  };

  const zoomed = Math.min(zoom, maxZoom);
  return (
    <>
      <div ref={scrollerRef} className="daw-grid relative min-h-0 min-w-0 flex-1 overflow-auto overscroll-contain bg-bg" style={{ ['--rows' as string]: tracks.length }}>
        <div className="flex min-h-full w-max min-w-full">
          <div ref={headerRef} className="daw-tracks sticky left-0 z-30 shrink-0 bg-bg">
            <div className="sticky top-0 z-10 flex h-12 items-center gap-1 bg-bg">
              <span className="daw-label mr-auto hidden md:inline">{t.track}</span>
              <button type="button" className="btn-icon on-accent" aria-pressed={snap} aria-label={t.snap} title={`${t.snap} (Shift = free)`} onClick={onToggleSnap}>
                <Icon name="magnet" />
              </button>
              <div className="flex items-center">
                <button type="button" className="btn-ghost w-8 px-0" aria-label={t.zoomOut} title={`${t.zoomOut} (−)`} disabled={zoomed <= 1} onClick={() => zoomTo(zoom / 1.5)}>
                  <Icon name="minus" />
                </button>
                <button type="button" className="btn-ghost w-8 px-0" aria-label={t.zoomIn} title={`${t.zoomIn} (+)`} disabled={zoomed >= maxZoom} onClick={() => zoomTo(zoom * 1.5)}>
                  <Icon name="plus" />
                </button>
              </div>
              <span className="daw-label daw-level hidden text-right md:block">{t.level}</span>
            </div>
            <div className="flex h-7 items-center border-b border-line">
              <span className="daw-label">{t.global}</span>
            </div>
            {tracks.map((tr) => (
              <Fragment key={tr.slot}>{tr.strip}</Fragment>
            ))}
          </div>

          <div
            ref={(el) => {
              setLanesEl(el);
              playheadRef.current = el;
            }}
            className="relative shrink-0 cursor-text"
            style={{ width }}
            onClick={(e) => {
              if (swallowClick.current) return;
              seekAt(e.clientX, e.currentTarget);
            }}
          >
            {/* Bar ruler with the cycle bar */}
            <div
              data-ruler
              className="sticky top-0 z-20 h-12 cursor-pointer touch-none bg-bg"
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
              <div className="absolute inset-0">
                <Ruler beats={beats} durationSec={durationSec} barStep={barStep} colors={colors} />
              </div>
              {shown && (
                <div
                  aria-hidden
                  className={`pointer-events-none absolute top-5 h-7 ${loopOn || draft ? 'bg-cycle/35' : 'bg-cycle/12'}`}
                  style={{ left: X(shown.startSec), width: X(shown.endSec) - X(shown.startSec) }}
                />
              )}
              {handle('start')}
              {handle('end')}
              <div aria-hidden className="pointer-events-none absolute bottom-0 left-0 z-10 [transform:translateX(var(--ph,0px))]">
                <div className="-ml-[6px] h-0 w-0 border-x-[7px] border-t-[10px] border-x-transparent border-t-fg" />
              </div>
            </div>

            {renderLane('global', null, <GridLane beats={beats} durationSec={durationSec} colors={colors} />, 'h-7')}
            {tracks.map((tr) =>
              tr.missing ? <TimelineLane key={tr.slot} className={`${ROW} daw-lane-missing`} overlay={laneOverlay(tr.slot, width)} /> : renderLane(tr.slot, tr.slot, <Waveform peaks={peaks[tr.slot] ?? null} color={tr.color} audible={tr.audible} beats={beats} durationSec={durationSec} colors={colors} />),
            )}
            {shown && (
              <div
                aria-hidden
                className={`pointer-events-none absolute top-12 bottom-0 z-[5] border-x ${loopOn || draft ? 'border-cycle/70 bg-cycle/[0.07]' : 'border-dashed border-cycle/40'}`}
                style={{ left: X(shown.startSec), width: X(shown.endSec) - X(shown.startSec) }}
              />
            )}
            <div aria-hidden className="pointer-events-none absolute top-12 bottom-0 left-0 z-[15] w-[1.5px] bg-fg will-change-transform [transform:translateX(var(--ph,0px))]" />
          </div>
        </div>
      </div>
      <Overview
        overviewRef={overviewRef}
        peaks={peaks}
        color={colors.fgMuted}
        markers={markers}
        loop={shown}
        loopOn={loopOn || !!draft}
        durationSec={durationSec}
        onSeek={(sec) => {
          onSeek(sec);
          const el = scrollerRef.current;
          if (el) el.scrollLeft = X(sec) - base / 2;
        }}
        onLoopSection={loopSection}
      />
    </>
  );
}
