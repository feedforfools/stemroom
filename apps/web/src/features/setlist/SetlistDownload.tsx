'use client';

import { useEffect, useRef, useState } from 'react';
import type { SongListItem, SongManifest } from '@stemroom/shared';
import { en } from '@/i18n/en';
import LyricsMenu from './LyricsMenu.tsx';
import type { LyricsSong } from './LyricsMenu.tsx';
import { fetchChunks, lossless, networkSize, saveBlob, zipBlob } from '../player/download.ts';
import type { Chunks, StemFormat } from '../player/download.ts';
import DownloadMenu from '../player/DownloadMenu.tsx';
import DownloadProgress from '../player/DownloadProgress.tsx';
import { downloadName, stemFileName } from '../player/format.ts';

const t = en.setlist;
type Song = Pick<SongListItem, 'slug' | 'title' | 'setlistPosition' | 'bytes' | 'flacBytes' | 'wavBytes'>;

// DL-7: one ZIP per song, one after the other. A WAV setlist is several GB: too much for one ZIP in browser memory.
export default function SetlistDownload({ songs, lyrics }: { songs: Song[]; lyrics: LyricsSong[] }) {
  const [run, setRun] = useState<{ pct: number; title: string } | null>(null);
  const [failed, setFailed] = useState(false);
  const abort = useRef<AbortController | null>(null);
  useEffect(() => () => abort.current?.abort(), []);

  async function download(format: StemFormat, slug: string | null) {
    const picked = slug ? songs.filter((s) => s.slug === slug) : songs;
    const total = picked.reduce((n, s) => n + networkSize(s, format), 0);
    const ac = new AbortController();
    abort.current = ac;
    setFailed(false);
    let done = 0;
    try {
      for (const s of picked) {
        const progress = () => setRun({ title: s.title, pct: Math.min(100, Math.floor((done / Math.max(1, total)) * 100)) });
        progress();
        const res = await fetch(`/api/songs/${s.slug}`, { signal: ac.signal }); // fresh signed URLs for each song
        if (!res.ok) throw new Error(`song ${s.slug}: ${res.status}`);
        const { tracks } = (await res.json()) as SongManifest;
        const count = (n: number) => {
          done += n;
          progress();
        };
        const read = async function* (x: SongManifest['tracks'][number]): Chunks {
          const url = format === 'm4a' ? x.audioUrl : x.flacUrl;
          if (!url) throw new Error(`no FLAC in ${s.slug}`);
          const chunks = fetchChunks(url, ac.signal, count);
          yield* format === 'm4a' ? chunks : lossless(chunks, format);
          ac.signal.throwIfAborted();
        };
        const zip = await zipBlob(
          tracks.map((x, i) => ({ name: stemFileName(i, x.displayName, format), chunks: read(x) })),
        );
        ac.signal.throwIfAborted();
        saveBlob(zip, `${downloadName(`${String(s.setlistPosition).padStart(2, '0')} ${s.title}`, en.player.stemsZip(format.toUpperCase()))}.zip`);
      }
    } catch {
      if (!ac.signal.aborted) setFailed(true);
    } finally {
      setRun(null);
    }
  }

  // DL-8: one song is a plain link in the menu; all songs are one ZIP
  async function downloadLyrics() {
    const picked = lyrics.filter((s) => s.hasLyrics);
    const ac = new AbortController();
    abort.current = ac;
    setFailed(false);
    const progress = (n: number) => setRun({ title: en.player.lyrics, pct: Math.floor((n / picked.length) * 100) });
    progress(0);
    try {
      const read = async function* (s: LyricsSong, i: number): Chunks {
        yield* fetchChunks(`/api/songs/${s.slug}/lyrics`, ac.signal, () => {});
        ac.signal.throwIfAborted();
        progress(i + 1);
      };
      const zip = await zipBlob(
        picked.map((s, i) => ({ name: `${downloadName(`${String(s.setlistPosition).padStart(2, '0')} ${s.title}`, en.player.lyrics)}.pdf`, chunks: read(s, i) })),
      );
      saveBlob(zip, `${downloadName(t.title, en.player.lyrics)}.zip`);
    } catch {
      if (!ac.signal.aborted) setFailed(true);
    } finally {
      setRun(null);
    }
  }

  return (
    <div className="set-download mb-4 flex items-center gap-3">
      <div className="min-w-0 flex-1">
        <DownloadProgress text={t.downloading(run?.title ?? '', run?.pct ?? 0)} pct={run?.pct ?? null} failed={failed} onCancel={() => abort.current?.abort()} />
      </div>
      <LyricsMenu songs={lyrics} busy={run !== null} onAll={() => void downloadLyrics()} />
      {songs.length > 0 && <DownloadMenu
        items={songs.map((s) => ({ id: s.slug, name: s.title, bytes: s.bytes, flacBytes: s.flacBytes, wavBytes: s.wavBytes }))}
        text={{ button: t.stems, heading: t.downloadHeading, all: t.downloadAll(songs.length), noLossless: t.noLossless, someLossless: t.someLossless }}
        busy={run !== null}
        onPick={(format, slug) => void download(format, slug)}
      />}
    </div>
  );
}
