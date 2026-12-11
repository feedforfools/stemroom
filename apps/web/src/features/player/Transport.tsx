'use client';

import type { RefObject } from 'react';
import type { EngineState } from '@stemroom/engine';
import { en } from '@/i18n/en';
import { Fader } from './ChannelStrip.tsx';

const t = en.player;
const btn =
  'h-11 min-w-11 rounded-md border border-zinc-700 px-3 text-sm font-medium disabled:opacity-40 aria-pressed:border-transparent aria-pressed:bg-zinc-200 aria-pressed:text-zinc-900';

export type TransportProps = {
  engineState: EngineState;
  clickOn: boolean;
  countOn: boolean;
  countBars: 1 | 2;
  masterDb: number;
  onStop: () => void;
  onPlayPause: () => void;
  onToggleClick: () => void;
  onToggleCount: () => void;
  onCountBars: (bars: 1 | 2) => void;
  onMaster: (db: number) => void;
  onResetMix: () => void;
  // written by SongPlayer's requestAnimationFrame loop (EN-5, NFR-12)
  timeRef: RefObject<HTMLSpanElement | null>;
  barRef: RefObject<HTMLSpanElement | null>;
  tempoRef: RefObject<HTMLSpanElement | null>;
};

export default function Transport({ timeRef, barRef, tempoRef, ...p }: TransportProps) {
  const running = p.engineState === 'playing' || p.engineState === 'counting';
  const canPlay = p.engineState === 'ready' || p.engineState === 'paused';
  return (
    <div className="flex flex-wrap items-center gap-2 border-b border-zinc-800 px-4 py-2">
      <button type="button" className={btn} onClick={p.onStop} disabled={!canPlay && !running}>
        {t.stop}
      </button>
      <button type="button" className={btn} onClick={p.onPlayPause} disabled={!canPlay && !running}>
        {running ? t.pause : t.play}
      </button>
      <button type="button" className={btn} aria-pressed={p.clickOn} onClick={p.onToggleClick}>
        {t.click}
      </button>
      <button type="button" className={btn} aria-pressed={p.countOn} onClick={p.onToggleCount}>
        {t.countIn}
      </button>
      <div role="group" aria-label={t.countIn} className="flex gap-1">
        {([1, 2] as const).map((n) => (
          <button key={n} type="button" className={btn} aria-pressed={p.countBars === n} aria-label={t.countBars(n)} onClick={() => p.onCountBars(n)}>
            {n}
          </button>
        ))}
      </div>
      <div className="flex items-baseline gap-4 px-2 tabular-nums" aria-label={t.position}>
        <span ref={timeRef} className="text-xl">00:00.0</span>
        <span>
          {t.bar} <span ref={barRef}>1.1</span>
        </span>
        <span ref={tempoRef} className="text-zinc-400" />
      </div>
      <div className="flex w-56 items-center gap-1">
        <span className="text-sm text-zinc-400">{t.master}</span>
        <Fader label={t.master} db={p.masterDb} allowInfinity={false} defaultDb={0} onChange={(db) => db !== null && p.onMaster(db)} />
      </div>
      <button type="button" className={`${btn} ml-auto`} onClick={p.onResetMix}>
        {t.resetMix}
      </button>
    </div>
  );
}
