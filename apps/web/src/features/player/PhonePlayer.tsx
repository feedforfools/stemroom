'use client';

import { useEffect, useMemo, useRef, useState } from 'react';
import Link from 'next/link';
import type { InstrumentRole, SignedUrls, SongManifest, TrackSlot } from '@stemroom/shared';
import { createTimeline } from '@stemroom/tempo';
import { en } from '@/i18n/en';
import CommentPanel from '../comments/CommentPanel.tsx';
import type { BandMember } from '../comments/types.ts';
import { useCommentPanel } from '../comments/useCommentPanel.ts';
import Icon from '../ui/Icon.tsx';
import { formatDuration } from './format.ts';

const t = en.phone;
type Version = 'full' | 'without' | 'only';

// PH-1: one finished stereo file in an <audio> element, in place of the mixer: it starts at once and needs almost no memory.
export default function PhonePlayer({
  manifest,
  memberRoles,
  members,
  memberId,
  isAdmin,
}: {
  manifest: SongManifest;
  memberRoles: InstrumentRole[];
  members: BandMember[];
  memberId: string;
  isAdmin: boolean;
}) {
  const { slug, durationSec } = manifest;
  const parts = manifest.tracks.filter((x) => manifest.practice.some((m) => m.without === x.slot));
  const own = parts.find((x) => memberRoles.includes(x.role));
  const [part, setPart] = useState<TrackSlot | null>((own ?? parts[0])?.slot ?? null);
  const [version, setVersion] = useState<Version>(own ? 'without' : 'full');
  const partName = parts.find((x) => x.slot === part)?.displayName ?? '';

  const [links, setLinks] = useState<Pick<SignedUrls, 'practice' | 'expiresAt'> & { tracks: { slot: TrackSlot; audioUrl: string }[] }>({
    practice: manifest.practice,
    tracks: manifest.tracks,
    expiresAt: manifest.urlsExpireAt,
  });
  const src =
    version === 'only'
      ? links.tracks.find((x) => x.slot === part)?.audioUrl
      : links.practice.find((m) => m.without === (version === 'full' ? null : part))?.url;

  const audio = useRef<HTMLAudioElement>(null);
  const resume = useRef<{ sec: number; play: boolean } | null>(null); // where the next file starts
  const [sec, setSec] = useState(0);
  const [playing, setPlaying] = useState(false);
  const [failed, setFailed] = useState(false);

  const timeline = useMemo(() => createTimeline(manifest.tempoMap, manifest.tempoOffsetSec), [manifest]);
  const sections = useMemo(() => timeline.markers().filter((m) => m.sec < durationSec), [timeline, durationSec]);
  const current = sections.findLastIndex((m) => m.sec <= sec + 0.01);

  const seek = (to: number) => {
    const a = audio.current;
    const at = Math.min(durationSec, Math.max(0, to));
    setSec(at);
    if (resume.current) resume.current.sec = at;
    else if (a && a.readyState > 0) a.currentTime = at;
    else resume.current = { sec: at, play: playing };
  };
  // Another version goes on from the same place.
  const hold = () => {
    resume.current ??= { sec, play: playing };
  };
  const play = () => {
    audio.current?.play().catch((e: unknown) => {
      if (e instanceof Error && e.name !== 'AbortError') setPlaying(false); // AbortError: another file took over
    });
  };
  // API-3: the links expire
  const renew = async () => {
    hold();
    setFailed(false);
    try {
      const res = await fetch(`/api/songs/${slug}/urls`, { method: 'POST' });
      if (!res.ok) throw new Error(String(res.status));
      setLinks((await res.json()) as SignedUrls);
    } catch {
      setFailed(true);
    }
  };

  // While a file loads, `resume` decides what happens after. play() also runs now: iOS allows it only inside the tap.
  const toggle = () => {
    if (resume.current) resume.current.play = !playing;
    if (playing) {
      setPlaying(false);
      audio.current?.pause();
    } else if (failed) {
      resume.current = { sec, play: true };
      void renew();
    } else play();
  };

  useEffect(() => {
    fetch(`/api/songs/${slug}/visit`, { method: 'POST' }).catch(() => {});
  }, [slug]);

  const comments = useCommentPanel({ manifest, members, memberId, isAdmin, timeline, onSeek: seek, newRegion: () => ({ startSec: sec, endSec: sec }) });

  return (
    <main className="flex min-h-0 flex-1 flex-col">
      <div className="flex min-h-0 flex-1 flex-col gap-6 overflow-y-auto px-[18px] pt-3 pb-8">
        <header className="flex flex-col gap-2">
          <Link href="/" className="btn-ghost -ml-2 self-start px-2">{en.player.back}</Link>
          <h1 className="page-title !text-[34px]">{manifest.title}</h1>
          <p className="text-[13px] text-fg-muted">{[manifest.artist, manifest.key].filter(Boolean).join(' · ')}</p>
        </header>

        <section aria-label={t.version} className="flex flex-col gap-2">
          <div role="group" aria-label={t.version} className="grid grid-cols-3 gap-1 rounded-lg bg-surface p-1">
            {([['full', t.full], ...(part ? [['without', t.without(partName)], ['only', t.only(partName)]] : [])] as [Version, string][]).map(([v, label]) => (
              <button
                key={v}
                type="button"
                aria-pressed={version === v}
                className="min-h-12 rounded-md px-1.5 py-1 text-[13px] leading-tight text-fg-muted aria-pressed:bg-surface-3 aria-pressed:font-semibold aria-pressed:text-fg"
                onClick={() => {
                  if (v === version) return;
                  hold();
                  setVersion(v);
                }}
              >
                {label}
              </button>
            ))}
          </div>
          {parts.length > 1 && (
            <label className="flex items-center gap-1 self-end text-[13px] text-fg-muted">
              {t.part}
              <select
                className="min-h-11 bg-transparent text-[16px] text-fg"
                value={part ?? ''}
                onChange={(e) => {
                  if (version !== 'full') hold();
                  setPart(e.target.value as TrackSlot);
                }}
              >
                {parts.map((x) => <option key={x.slot} value={x.slot}>{x.displayName}</option>)}
              </select>
            </label>
          )}
        </section>

        {sections.length > 0 && (
          <section aria-label={t.sections} className="flex flex-col gap-2">
            <h2 className="label">{t.sections}</h2>
            <div className="grid grid-cols-2 gap-1.5">
              {sections.map((m, i) => (
                <button
                  key={i}
                  type="button"
                  aria-current={i === current || undefined}
                  className="flex min-h-11 items-center justify-between gap-2 rounded-md border border-line px-3 text-left text-[13px] aria-[current]:border-accent aria-[current]:font-semibold"
                  onClick={() => seek(m.sec)}
                >
                  <span className="min-w-0 truncate">{m.name}</span>
                  <span className="font-mono text-[11px] text-fg-muted">{formatDuration(Math.floor(Math.max(0, m.sec)))}</span>
                </button>
              ))}
            </div>
          </section>
        )}

        <section aria-label={en.comments.title} className="flex flex-col gap-2">
          <h2 className="label">{en.comments.phoneButton(comments.openCount)}</h2>
          <div className="rounded-lg border border-line bg-surface">
            <CommentPanel variant="sheet" {...comments.panelProps} />
          </div>
        </section>

        <a href="?mixer=1" className="self-center py-3 text-[13px] text-fg-muted underline underline-offset-4">{t.openMixer}</a>
      </div>

      <div className="flex shrink-0 flex-col gap-1 border-t border-line-strong bg-surface px-[18px] pt-2 pb-[max(12px,env(safe-area-inset-bottom))]">
        {failed && (
          <div role="alert" className="flex items-center gap-3 text-[13px]">
            <span className="flex-1">{en.player.error}</span>
            <button type="button" className="btn" onClick={() => void renew()}>{en.player.retry}</button>
          </div>
        )}
        <input
          type="range"
          aria-label={en.player.position}
          aria-valuetext={formatDuration(Math.floor(sec))}
          className="h-8 w-full accent-[var(--accent)]"
          min={0}
          max={durationSec}
          step={0.1}
          value={sec}
          onChange={(e) => seek(Number(e.target.value))}
        />
        <div className="grid grid-cols-[1fr_auto_auto_auto_1fr] items-center gap-3">
          <span className="font-mono text-[13px] tabular-nums">{formatDuration(Math.floor(sec))}</span>
          <button type="button" className="btn-icon size-11" aria-label={en.player.toStart} onClick={() => seek(0)}>
            <Icon name="toStart" />
          </button>
          <button
            type="button"
            className="grid size-14 place-items-center rounded-full bg-accent text-bg"
            aria-label={playing ? en.player.pause : en.player.play}
            onClick={toggle}
          >
            <Icon name={playing ? 'pause' : 'play'} size={28} />
          </button>
          <span className="size-11" aria-hidden />
          <span className="text-right font-mono text-[13px] text-fg-muted tabular-nums">{formatDuration(durationSec)}</span>
        </div>
        <audio
          ref={audio}
          src={src}
          preload="metadata"
          onLoadedMetadata={(e) => {
            const next = resume.current;
            resume.current = null;
            if (!next) return;
            e.currentTarget.currentTime = next.sec;
            if (next.play) play();
          }}
          onTimeUpdate={(e) => {
            if (!resume.current) setSec(Math.min(durationSec, e.currentTarget.currentTime));
          }}
          onPlay={() => setPlaying(true)}
          onPause={() => {
            if (!resume.current) setPlaying(false);
          }}
          onError={() => {
            hold();
            if (Date.parse(links.expiresAt) <= Date.now()) void renew();
            else setFailed(true);
          }}
        />
      </div>
    </main>
  );
}
