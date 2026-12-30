'use client';

import Link from 'next/link';
import type { RefObject } from 'react';
import type { EngineState } from '@stemroom/engine';
import type { TempoTimeline } from '@stemroom/tempo';
import { en } from '@/i18n/en';
import Icon from '../ui/Icon.tsx';
import type { TrackSlot } from '@stemroom/shared';
import DownloadMenu from './DownloadMenu.tsx';
import type { DownloadMenuProps } from './DownloadMenu.tsx';
import MasterDisplay from './MasterDisplay.tsx';
import type { DisplayRef } from './MasterDisplay.tsx';
import type { Region } from './timeline.ts';

const t = en.player;

export type TransportProps = {
  title: string;
  artist: string | null;
  musicKey: string | null;
  practiceHref: string | null; // PH-1: back to the phone player
  transposeSemitones: number | null;
  displayRef: DisplayRef;
  engineState: EngineState;
  clickOn: boolean;
  countOn: boolean;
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
  onToggleClick: () => void;
  onToggleCount: () => void;
  onToggleMixer: () => void;
  onToggleComments: () => void;
  lyricsHref: string | null; // DL-8; null = no lyrics yet
  downloads: DownloadMenuProps<TrackSlot>;
  // SongPlayer's requestAnimationFrame loop fills every [data-lcd] slot inside this element (EN-5, NFR-12)
  lcdRef: RefObject<HTMLDivElement | null>;
};

// The control bar (plan section 10): song, transport, counter display, click and count-in, panels.
export default function Transport({ lcdRef, ...p }: TransportProps) {
  const running = p.engineState === 'playing' || p.engineState === 'counting';
  const canPlay = p.engineState === 'ready' || p.engineState === 'paused';
  const disabled = !canPlay && !running;

  const lastBar = p.timeline.barBeatAt(Math.max(0, p.durationSec - 0.001)).bar;
  const shift = p.transposeSemitones;
  return (
    <header ref={lcdRef} className="shrink-0">
      <div className="daw-summary">
        <div className="daw-cell daw-title">
          <h1 title={p.title} className={p.title.length > 20 ? 'daw-long-title' : 'truncate'} style={{ ['--letters' as string]: Math.max(1, p.title.length) }}>
            {p.title}
          </h1>
          {p.artist && <div className="daw-artist truncate" title={p.artist}>{p.artist}</div>}
          <div className="daw-label daw-key">
            <span>{t.key}</span>
            <strong className="truncate">{p.musicKey || '—'}</strong>
            {shift != null && <span className="text-cycle">{shift === 0 ? t.original : t.shift(shift)}</span>}
          </div>
        </div>
        <div className="daw-cell daw-section">
          <span className="daw-label">{t.section}</span>
          <strong data-lcd="section" className="truncate" />
          <div className="flex items-center justify-between gap-2">
            <span className="daw-label truncate text-cycle" data-lcd="range" />
            <div className="flex min-w-0 gap-1" aria-hidden>
              {Array.from({ length: 12 }, (_, i) => <i key={i} data-beat={i + 1} />)}
            </div>
          </div>
        </div>
        <MasterDisplay displayRef={p.displayRef} />
        <div className="daw-cell daw-tempo">
          <span className="daw-label">{t.tempo}</span>
          <div className="whitespace-nowrap"><strong data-lcd="tempo" /> <span className="daw-label">{t.bpm}</span></div>
          <div className="daw-label" title={t.timeSignature}>
            <span data-lcd="sig" aria-label={t.timeSignature} />
          </div>
        </div>
        <div className="daw-cell daw-position">
          <span className="daw-label">{t.position}</span>
          <span aria-label={t.position} className="font-mono leading-none tabular-nums" data-lcd="time">00:00.00</span>
          <div className="daw-label">{t.bar} <span data-lcd="bar" /> &nbsp;/&nbsp; {String(lastBar).padStart(2, '0')}</div>
        </div>
      </div>

      <div className="daw-tools">
        <Link href="/" className="btn-ghost px-0" aria-label={t.backLabel} title={t.backLabel}>
          <Icon name="back" size={18} />
          {en.setlist.title}
        </Link>
        {p.practiceHref && (
          // a full page load, like the way here: it frees the memory of the mixer's audio
          <a href={p.practiceHref} className="btn daw-practice">{t.practiceView}</a>
        )}
        <div className="daw-group daw-transport">
          <button type="button" className="btn-icon" aria-label={t.toStart} title={`${t.toStart} (Home)`} onClick={p.onToStart} disabled={disabled}>
            <Icon name="toStart" size={19} />
          </button>
          <button type="button" className="btn-icon" aria-label={t.stop} title={`${t.stop} (Enter)`} onClick={p.onStop} disabled={disabled}>
            <Icon name="stop" size={19} />
          </button>
          <button
            type="button"
            className={`btn-icon daw-play ${p.engineState === 'counting' ? 'animate-pulse' : ''}`}
            aria-pressed={running}
            aria-label={running ? t.pause : t.play}
            title={`${running ? t.pause : t.play} (Space)`}
            onClick={p.onPlayPause}
            disabled={disabled}
          >
            <Icon name={running ? 'pause' : 'play'} size={22} />
          </button>
          <button type="button" className="btn px-2" aria-pressed={p.loopOn} aria-label={t.loop} title={`${t.loop} (L)`} disabled={!p.loop} onClick={p.onToggleLoop}>
            <Icon name="cycle" size={18} />
            <span className="hidden lg:inline">{t.loop}</span>
          </button>
        </div>
        <div className="daw-group daw-count">
          <button type="button" className="btn px-2" aria-pressed={p.clickOn} aria-label={t.click} title={`${t.click} (C)`} onClick={p.onToggleClick}>
            <Icon name="metronome" size={18} />
            <span className="hidden min-[440px]:inline">{t.click}</span>
          </button>
          <button type="button" className="btn px-2" aria-pressed={p.countOn} title={t.countIn} onClick={p.onToggleCount}>
            {t.countIn}
          </button>
        </div>
        <div className="daw-actions ml-auto">
          <button type="button" className="btn px-2" aria-pressed={p.mixerOpen} aria-label={t.mixer} title={`${t.mixer} (X)`} onClick={p.onToggleMixer}>
            <Icon name="mixer" size={18} />
            <span className="inline md:hidden lg:inline">{t.mixer}</span>
          </button>
          <button type="button" className="btn px-2" aria-pressed={p.commentsOpen} aria-label={en.comments.openPanel(p.openComments)} title={en.comments.title} onClick={p.onToggleComments}>
            <Icon name="comment" size={18} />
            <span className="inline md:hidden lg:inline">{en.comments.title}</span>
            {p.openComments > 0 && <span className="font-mono text-xs text-accent">{p.openComments}</span>}
          </button>
          {p.lyricsHref ? (
            <a href={p.lyricsHref} download className="btn px-2" aria-label={t.downloadLyrics} title={t.downloadLyrics}>
              <Icon name="lyrics" size={18} />
              <span className="inline md:hidden lg:inline">{t.lyrics}</span>
            </a>
          ) : (
            <button type="button" className="btn px-2" disabled aria-label={t.noLyrics} title={t.noLyrics}>
              <Icon name="lyrics" size={18} />
              <span className="inline md:hidden lg:inline">{t.lyrics}</span>
            </button>
          )}
          <DownloadMenu {...p.downloads} />
        </div>
      </div>
    </header>
  );
}
