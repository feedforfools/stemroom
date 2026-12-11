'use client';

import Link from 'next/link';
import type { RefObject } from 'react';
import type { EngineState } from '@stemroom/engine';
import type { TempoTimeline } from '@stemroom/tempo';
import { en } from '@/i18n/en';
import Icon from '../ui/Icon.tsx';
import LoopBars from './LoopBars.tsx';
import type { Region } from './timeline.ts';

const t = en.player;
const seg = 'btn h-6 w-7 px-0 text-[11px] on-accent pointer-coarse:h-11 pointer-coarse:w-11';

export function CountBars({ countBars, onCountBars, className = '' }: { countBars: 1 | 2; onCountBars: (bars: 1 | 2) => void; className?: string }) {
  return (
    <div role="group" aria-label={t.countIn} className={`gap-0.5 ${className}`}>
      {([1, 2] as const).map((n) => (
        <button key={n} type="button" className={seg} aria-pressed={countBars === n} aria-label={t.countBars(n)} title={t.countBars(n)} onClick={() => onCountBars(n)}>
          {n}
        </button>
      ))}
    </div>
  );
}

export type TransportProps = {
  title: string;
  subtitle: string;
  engineState: EngineState;
  clickOn: boolean;
  countOn: boolean;
  countBars: 1 | 2;
  timeline: TempoTimeline;
  durationSec: number;
  loop: Region | null;
  loopOn: boolean;
  mixerOpen: boolean;
  commentsOpen: boolean;
  openComments: number;
  onToStart: () => void;
  onStop: () => void;
  onPlayPause: () => void;
  onToggleLoop: () => void;
  onLoopBars: (r: Region) => void;
  onToggleClick: () => void;
  onToggleCount: () => void;
  onCountBars: (bars: 1 | 2) => void;
  onToggleMixer: () => void;
  onToggleComments: () => void;
  onDownloadMix: () => void;
  // SongPlayer's requestAnimationFrame loop fills every [data-lcd] slot inside this element (EN-5, NFR-12)
  lcdRef: RefObject<HTMLDivElement | null>;
};

function Cell({ label, children, className = '' }: { label: string; children: React.ReactNode; className?: string }) {
  return (
    <div className={`flex flex-col justify-center px-3 ${className}`}>
      <span className="text-[9px] font-semibold tracking-[0.12em] text-lcd-fg/40 uppercase">{label}</span>
      {children}
    </div>
  );
}

// The control bar (plan section 10): song, transport, counter display, click and count-in, panels.
export default function Transport({ lcdRef, ...p }: TransportProps) {
  const running = p.engineState === 'playing' || p.engineState === 'counting';
  const canPlay = p.engineState === 'ready' || p.engineState === 'paused';
  const disabled = !canPlay && !running;

  const transport = (
    <div className="flex items-center gap-1">
      <button type="button" className="btn-icon hidden sm:inline-flex" aria-label={t.toStart} title={`${t.toStart} (Home)`} onClick={p.onToStart} disabled={disabled}>
        <Icon name="toStart" />
      </button>
      <button type="button" className="btn-icon" aria-label={t.stop} title={`${t.stop} (Enter)`} onClick={p.onStop} disabled={disabled}>
        <Icon name="stop" />
      </button>
      <button
        type="button"
        className={`btn-icon w-11 on-play ${p.engineState === 'counting' ? 'animate-pulse' : ''}`}
        aria-pressed={running}
        aria-label={running ? t.pause : t.play}
        title={`${running ? t.pause : t.play} (Space)`}
        onClick={p.onPlayPause}
        disabled={disabled}
      >
        <Icon name={running ? 'pause' : 'play'} size={18} />
      </button>
      <button type="button" className="btn-icon on-cycle" aria-pressed={p.loopOn} aria-label={t.loop} title={`${t.loop} (L)`} disabled={!p.loop} onClick={p.onToggleLoop}>
        <Icon name="cycle" />
      </button>
    </div>
  );

  const clickCount = (
    <div className="flex items-center gap-1">
      <button type="button" className="btn-icon on-accent" aria-pressed={p.clickOn} aria-label={t.click} title={`${t.click} (C)`} onClick={p.onToggleClick}>
        <Icon name="metronome" />
      </button>
      <button type="button" className="btn on-accent px-2.5" aria-pressed={p.countOn} title={t.countIn} onClick={p.onToggleCount}>
        {t.countShort}
      </button>
      <CountBars className="hidden md:flex" countBars={p.countBars} onCountBars={p.onCountBars} />
    </div>
  );

  return (
    <div ref={lcdRef} className="sticky top-0 z-40 border-b border-line bg-surface">
      <div className="flex h-14 items-center gap-2 px-2 md:gap-3 md:px-3">
        <Link href="/" className="btn-ghost w-8 px-0 pointer-coarse:w-11" aria-label={t.backLabel} title={t.backLabel}>
          <Icon name="back" />
        </Link>
        <div className="min-w-0 flex-1 md:w-52 md:flex-none">
          <h1 className="truncate text-[14px] leading-tight font-semibold">{p.title}</h1>
          {p.subtitle && <p className="truncate text-[11px] text-fg-muted">{p.subtitle}</p>}
        </div>

        <div className="hidden items-center gap-3 md:flex md:flex-1 md:justify-center">
          {transport}
          <div className="lcd flex h-11 items-stretch divide-x divide-white/5">
            <Cell label={t.bar}>
              <span data-lcd="bar" className="min-w-[4.5ch] text-[19px] leading-none">1.1</span>
            </Cell>
            <Cell label={t.time}>
              <span data-lcd="time" className="min-w-[7ch] text-[15px] leading-none">00:00.0</span>
            </Cell>
            <Cell label={t.tempo} className="hidden lg:flex">
              <span className="text-[13px] leading-none whitespace-nowrap">
                <span data-lcd="tempo" /> <span data-lcd="sig" className="text-lcd-fg/60" />
              </span>
            </Cell>
            <Cell label={t.cycle} className="hidden xl:flex">
              <LoopBars variant="lcd" className="flex" timeline={p.timeline} durationSec={p.durationSec} region={p.loop} onApply={p.onLoopBars} />
            </Cell>
          </div>
          {clickCount}
        </div>

        <div className="flex items-center gap-1">
          <button type="button" className="btn-icon hidden md:inline-flex" aria-label={t.downloadMix} title={t.downloadMix} onClick={p.onDownloadMix}>
            <Icon name="download" />
          </button>
          <button type="button" className="btn-icon on-fg" aria-pressed={p.mixerOpen} aria-label={t.mixer} title={`${t.mixer} (X)`} onClick={p.onToggleMixer}>
            <Icon name="mixer" />
          </button>
          <button type="button" className="btn on-fg relative px-2" aria-pressed={p.commentsOpen} aria-label={en.comments.openPanel(p.openComments)} title={en.comments.title} onClick={p.onToggleComments}>
            <Icon name="comment" />
            {p.openComments > 0 && <span className="min-w-4 rounded-full bg-accent px-1 text-[10px] leading-4 font-semibold text-white tabular-nums">{p.openComments}</span>}
          </button>
        </div>
      </div>

      {/* phones: second row with transport and a compact counter */}
      <div className="flex h-14 items-center gap-1.5 border-t border-line px-2 md:hidden">
        {transport}
        <div className="lcd flex h-11 min-w-0 flex-1 items-center justify-center gap-3 px-2">
          <span data-lcd="bar" className="text-[17px]" />
          <span data-lcd="time" className="text-[13px] text-lcd-fg/70" />
        </div>
        {clickCount}
      </div>
    </div>
  );
}
