'use client';

import type { RefObject } from 'react';
import type { EngineState } from '@stemroom/engine';
import type { TempoTimeline } from '@stemroom/tempo';
import { en } from '@/i18n/en';
import { Fader } from './ChannelStrip.tsx';
import LoopBars from './LoopBars.tsx';
import type { Region } from './timeline.ts';

const t = en.player;
export const btn =
  'h-11 min-w-11 rounded-md border border-line-strong px-3 text-sm font-medium disabled:opacity-40 aria-pressed:border-transparent aria-pressed:bg-fg aria-pressed:text-bg';

export function CountBars({ countBars, onCountBars, className = '' }: { countBars: 1 | 2; onCountBars: (bars: 1 | 2) => void; className?: string }) {
  return (
    <div role="group" aria-label={t.countIn} className={`gap-1 ${className}`}>
      {([1, 2] as const).map((n) => (
        <button key={n} type="button" className={btn} aria-pressed={countBars === n} aria-label={t.countBars(n)} onClick={() => onCountBars(n)}>
          {n}
        </button>
      ))}
    </div>
  );
}

export type TransportProps = {
  engineState: EngineState;
  clickOn: boolean;
  countOn: boolean;
  countBars: 1 | 2;
  masterDb: number;
  timeline: TempoTimeline;
  durationSec: number;
  loop: Region | null;
  loopOn: boolean;
  snap: boolean;
  onStop: () => void;
  onPlayPause: () => void;
  onToggleLoop: () => void;
  onToggleSnap: () => void;
  onLoopBars: (r: Region) => void;
  onToggleClick: () => void;
  onToggleCount: () => void;
  onCountBars: (bars: 1 | 2) => void;
  onMaster: (db: number) => void;
  onResetMix: () => void;
  onOpenMixer: () => void;
  openComments: number; // phone: the Comments button with the open-thread count (plan section 10)
  onOpenComments: () => void;
  // written by SongPlayer's requestAnimationFrame loop (EN-5, NFR-12)
  timeRef: RefObject<HTMLSpanElement | null>;
  barRef: RefObject<HTMLSpanElement | null>;
  tempoRef: RefObject<HTMLSpanElement | null>;
};

export default function Transport({ timeRef, barRef, tempoRef, ...p }: TransportProps) {
  const running = p.engineState === 'playing' || p.engineState === 'counting';
  const canPlay = p.engineState === 'ready' || p.engineState === 'paused';
  return (
    <div className="sticky top-0 z-30 flex flex-wrap items-center gap-2 border-b border-line bg-bg px-4 py-2">
      <button type="button" className={btn} onClick={p.onStop} disabled={!canPlay && !running}>
        {t.stop}
      </button>
      <button type="button" className={btn} onClick={p.onPlayPause} disabled={!canPlay && !running}>
        {running ? t.pause : t.play}
      </button>
      <button type="button" className={btn} aria-pressed={p.loopOn} disabled={!p.loop} onClick={p.onToggleLoop}>
        {t.loop}
      </button>
      <button type="button" className={`${btn} hidden md:block`} aria-pressed={p.snap} onClick={p.onToggleSnap}>
        {t.snap}
      </button>
      <LoopBars className="hidden md:flex" timeline={p.timeline} durationSec={p.durationSec} region={p.loop} onApply={p.onLoopBars} />
      <button type="button" className={btn} aria-pressed={p.clickOn} onClick={p.onToggleClick}>
        {t.click}
      </button>
      <button type="button" className={btn} aria-pressed={p.countOn} onClick={p.onToggleCount}>
        {t.countIn}
      </button>
      <CountBars className="hidden md:flex" countBars={p.countBars} onCountBars={p.onCountBars} />
      <div className="flex items-baseline gap-4 px-2 tabular-nums" aria-label={t.position}>
        <span ref={timeRef} className="text-xl">00:00.0</span>
        <span>
          {t.bar} <span ref={barRef}>1.1</span>
        </span>
        <span ref={tempoRef} className="text-fg-muted" />
      </div>
      <div className="hidden w-56 items-center gap-1 md:flex">
        <span className="text-sm text-fg-muted">{t.master}</span>
        <Fader label={t.master} db={p.masterDb} allowInfinity={false} defaultDb={0} onChange={(db) => db !== null && p.onMaster(db)} />
      </div>
      <button type="button" className={`${btn} ml-auto hidden md:block`} onClick={p.onResetMix}>
        {t.resetMix}
      </button>
      <button type="button" className={`${btn} ml-auto md:hidden`} onClick={p.onOpenComments}>
        {en.comments.phoneButton(p.openComments)}
      </button>
      <button type="button" className={`${btn} md:hidden`} onClick={p.onOpenMixer}>
        {t.mixer}
      </button>
    </div>
  );
}
