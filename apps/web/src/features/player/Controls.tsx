'use client';

import { useRef } from 'react';
import type { KeyboardEvent, PointerEvent } from 'react';
import type { ChannelId } from '@stemroom/engine';
import { formatDb, formatPan } from './format.ts';
import { dbFromPos, FADER_MARKS, posFromDb } from './taper.ts';
import { useResetGesture } from './useResetGesture.ts';

const clamp01 = (v: number) => Math.min(1, Math.max(0, v));

// Vertical drag on a custom slider: `travel` px moves the whole range; Shift = fine. MIX-9 reset included.
function useDrag(pos: number, set: (p: number) => void, travel: number, onReset: () => void) {
  const drag = useRef<{ y: number; p: number } | null>(null);
  const reset = useResetGesture(onReset);
  const end = (e: PointerEvent) => {
    reset.onPointerUp();
    drag.current = null;
    e.currentTarget.releasePointerCapture?.(e.pointerId);
  };
  return {
    onDoubleClick: reset.onDoubleClick,
    onPointerDown: (e: PointerEvent<HTMLElement>) => {
      reset.onPointerDown(e);
      if (e.button !== 0) return;
      e.currentTarget.setPointerCapture(e.pointerId);
      drag.current = { y: e.clientY, p: pos };
    },
    onPointerMove: (e: PointerEvent<HTMLElement>) => {
      reset.onPointerMove(e);
      const d = drag.current;
      if (d) set(clamp01(d.p + ((d.y - e.clientY) / travel) * (e.shiftKey ? 0.2 : 1)));
    },
    onPointerUp: end,
    onPointerCancel: end,
  };
}

// Arrow keys on a custom slider; handled keys never reach the global shortcuts (TR-4).
function sliderKeys(step: (dir: 1 | -1, big: boolean) => void, home: () => void, end: () => void) {
  return (e: KeyboardEvent) => {
    const k = e.key;
    if (k === 'ArrowUp' || k === 'ArrowRight' || k === 'PageUp') step(1, k === 'PageUp');
    else if (k === 'ArrowDown' || k === 'ArrowLeft' || k === 'PageDown') step(-1, k === 'PageDown');
    else if (k === 'Home') home();
    else if (k === 'End') end();
    else return;
    e.preventDefault();
    e.stopPropagation();
  };
}

// Pan knob, -1..1, 270 degree sweep (MIX-1, MIX-9).
export function Knob({ label, pan, defaultPan, color, size = 28, onChange }: { label: string; pan: number; defaultPan: number; color: string; size?: number; onChange: (pan: number) => void }) {
  const set = (p: number) => onChange(Math.round((p * 2 - 1) * 100) / 100);
  const drag = useDrag((pan + 1) / 2, set, 160, () => onChange(defaultPan));
  const r = 9;
  const arc = (a0: number, a1: number) => {
    const p = (a: number) => [12 + r * Math.sin((a * Math.PI) / 180), 12 - r * Math.cos((a * Math.PI) / 180)];
    const [x0, y0] = p(a0);
    const [x1, y1] = p(a1);
    return `M${x0} ${y0}A${r} ${r} 0 ${Math.abs(a1 - a0) > 180 ? 1 : 0} ${a1 > a0 ? 1 : 0} ${x1} ${y1}`;
  };
  const a = pan * 135;
  return (
    <div
      role="slider"
      tabIndex={0}
      aria-label={label}
      aria-valuemin={-1}
      aria-valuemax={1}
      aria-valuenow={pan}
      aria-valuetext={formatPan(pan)}
      title={`${label}: ${formatPan(pan)}`}
      className="shrink-0 cursor-ns-resize touch-none rounded-full pointer-coarse:scale-125"
      style={{ width: size, height: size }}
      onKeyDown={sliderKeys(
        (dir, big) => onChange(Math.max(-1, Math.min(1, Math.round((pan + dir * (big ? 0.25 : 0.05)) * 100) / 100))),
        () => onChange(-1),
        () => onChange(1),
      )}
      {...drag}
    >
      <svg viewBox="0 0 24 24" width={size} height={size} aria-hidden>
        <circle cx="12" cy="12" r="6.5" fill="var(--surface-3)" stroke="var(--line-strong)" />
        <path d={arc(-135, 135)} fill="none" stroke="var(--surface-3)" strokeWidth="2" strokeLinecap="round" />
        {Math.abs(a) > 1 && <path d={arc(0, a)} fill="none" stroke={color} strokeWidth="2" strokeLinecap="round" />}
        <path d="M12 12V6.5" stroke="var(--fg)" strokeWidth="1.6" strokeLinecap="round" transform={`rotate(${a} 12 12)`} />
      </svg>
    </div>
  );
}

// Slim horizontal fader for track headers: a native range on the DAW taper.
export function HFader({ label, db, allowInfinity, defaultDb, color, onChange }: { label: string; db: number | null; allowInfinity: boolean; defaultDb: number; color?: string; onChange: (db: number | null) => void }) {
  const reset = useResetGesture(() => onChange(defaultDb));
  const pos = posFromDb(db);
  return (
    <input
      type="range"
      min={0}
      max={1000}
      step={5}
      value={Math.round(pos * 1000)}
      aria-label={label}
      aria-valuetext={`${formatDb(db)} dB`}
      title={`${formatDb(db)} dB`}
      className="hfader min-w-0 flex-1"
      style={{ ['--pct' as string]: `${pos * 100}%`, ['--fill' as string]: color }}
      onChange={(e) => onChange(dbFromPos(Number(e.target.value) / 1000, allowInfinity))}
      {...reset}
    />
  );
}

// Level meter: a gradient covered from the top; SongPlayer's frame loop scales the cover (EN-5).
export function Meter({ id, setMeter, className = 'w-1' }: { id: ChannelId; setMeter: (id: ChannelId, el: HTMLDivElement) => () => void; className?: string }) {
  return (
    <div aria-hidden className={`relative shrink-0 overflow-hidden rounded-[2px] bg-[linear-gradient(to_top,var(--play)_0%,var(--play)_72%,var(--solo)_86%,var(--danger)_100%)] ${className}`}>
      <div ref={(el) => (el ? setMeter(id, el) : undefined)} className="absolute inset-0 origin-top bg-lcd-bg" />
    </div>
  );
}

// Mixer fader: vertical, DAW cap, dB scale on the left (MIX-1, MIX-9).
export function VFader({ label, db, allowInfinity, defaultDb, onChange }: { label: string; db: number | null; allowInfinity: boolean; defaultDb: number; onChange: (db: number | null) => void }) {
  const pos = posFromDb(db);
  const set = (p: number) => onChange(dbFromPos(p, allowInfinity));
  const drag = useDrag(pos, set, 180, () => onChange(defaultDb));
  const CAP = 22; // px
  const at = (p: number) => `calc(${CAP / 2}px + ${p} * (100% - ${CAP}px))`;
  return (
    <div className="flex h-full min-h-0">
      <div aria-hidden className="relative w-6 font-mono text-[9px] text-fg-subtle">
        {FADER_MARKS.map((m) => (
          <span key={m} className="absolute right-1 translate-y-1/2 leading-none" style={{ bottom: at(posFromDb(m)) }}>
            {m > 0 ? `+${m}` : m}
          </span>
        ))}
      </div>
      <div
        role="slider"
        tabIndex={0}
        aria-label={label}
        aria-orientation="vertical"
        aria-valuemin={0}
        aria-valuemax={1}
        aria-valuenow={pos}
        aria-valuetext={`${formatDb(db)} dB`}
        className="group relative w-8 cursor-ns-resize touch-none rounded-md"
        onKeyDown={sliderKeys(
          (dir, big) => {
            if (db === null) return onChange(dir > 0 ? -60 : null);
            const next = Math.min(6, db + dir * (big ? 6 : 0.5));
            onChange(next < -60 ? (allowInfinity ? null : -60) : next);
          },
          () => onChange(allowInfinity ? null : -60),
          () => onChange(6),
        )}
        {...drag}
      >
        <div aria-hidden className="absolute inset-y-2.5 left-1/2 w-1 -translate-x-1/2 rounded-full bg-lcd-bg" />
        {FADER_MARKS.map((m) => (
          <div key={m} aria-hidden className={`absolute left-1/2 h-px -translate-x-1/2 ${m === 0 ? 'w-6 bg-fg-subtle' : 'w-4 bg-line-strong'}`} style={{ bottom: at(posFromDb(m)) }} />
        ))}
        <div
          aria-hidden
          className="absolute left-1/2 w-7 -translate-x-1/2 translate-y-1/2 rounded-[4px] border border-black/40 bg-[linear-gradient(to_bottom,#f4f5f7,#b9bec7)] shadow-[0_2px_4px_rgb(0_0_0/0.5)] group-focus-visible:ring-2 group-focus-visible:ring-accent"
          style={{ height: CAP, bottom: at(pos) }}
        >
          <div className="absolute inset-x-1 top-1/2 h-0.5 -translate-y-1/2 bg-black/60" />
        </div>
      </div>
    </div>
  );
}
