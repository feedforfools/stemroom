'use client';

import { useCallback, useEffect, useMemo, useRef, useState, useSyncExternalStore } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { createEngine, estimateDecodedBytes, gates } from '@stemroom/engine';
import type { ChannelId, ChannelParams, EngineState, LoadInput } from '@stemroom/engine';
import { defaultMix, MixStateV1 } from '@stemroom/shared';
import type { InstrumentRole, SignedUrls, SongManifest, TrackSlot } from '@stemroom/shared';
import { createTimeline } from '@stemroom/tempo';
import { en } from '@/i18n/en';
import ChannelStrip from './ChannelStrip.tsx';
import { formatPosition } from './format.ts';
import { shortcutAllowed } from './keys.ts';
import Timeline from './Timeline.tsx';
import { timeToX } from './timeline.ts';
import Transport from './Transport.tsx';

const t = en.player;
const URL_REFRESH_MS = 10 * 60 * 1000; // API-3
const SAVE_DEBOUNCE_MS = 1000; // MIX-6

const isTouch = () => typeof window !== 'undefined' && window.matchMedia('(pointer: coarse)').matches;
const subscribeOnline = (cb: () => void) => {
  window.addEventListener('online', cb);
  window.addEventListener('offline', cb);
  return () => {
    window.removeEventListener('online', cb);
    window.removeEventListener('offline', cb);
  };
};

// Only the fields the engine's mix actually stores for CLICK / COUNT.
const auxPatch = (p: Partial<ChannelParams>) => ({
  ...(p.gainDb != null && { gainDb: p.gainDb }),
  ...(p.pan !== undefined && { pan: p.pan }),
  ...(p.mute !== undefined && { mute: p.mute }),
});

export default function SongPlayer({ manifest, memberRoles }: { manifest: SongManifest; memberRoles: InstrumentRole[] }) {
  const router = useRouter();
  const slug = manifest.slug;
  const [engine] = useState(() => createEngine({ maxParallelDecodes: isTouch() ? 2 : 4 })); // NFR-3
  const timeline = useMemo(() => createTimeline(manifest.tempoMap, manifest.tempoOffsetSec), [manifest]);
  const defaults = useMemo(() => defaultMix(manifest.tracks, memberRoles), [manifest, memberRoles]);

  const [mix, setMix] = useState<MixStateV1>(defaults);
  const mixRef = useRef(mix);
  const [engineState, setEngineState] = useState<EngineState>('idle');
  const [peaks, setPeaks] = useState<Partial<Record<TrackSlot, Int8Array>>>({});
  const [progress, setProgress] = useState<Partial<Record<TrackSlot, number>>>({});
  const [ready, setReady] = useState<Partial<Record<TrackSlot, true>>>({});
  const [warnMb, setWarnMb] = useState<number | null>(null);
  const [failed, setFailed] = useState(false);
  const [saveFailed, setSaveFailed] = useState(false);
  const online = useSyncExternalStore(subscribeOnline, () => navigator.onLine, () => true);

  const urls = useRef({ expiresAt: manifest.urlsExpireAt, audio: Object.fromEntries(manifest.tracks.map((x) => [x.slot, x.audioUrl])) as Record<string, string> });
  const loadAudio = useRef<() => Promise<void>>(async () => {});
  const saveTimer = useRef<number | undefined>(undefined);
  const savePending = useRef(false);
  const edited = useRef(false); // an edit made before the saved mix arrives wins over it

  const timeRef = useRef<HTMLSpanElement>(null);
  const barRef = useRef<HTMLSpanElement>(null);
  const tempoRef = useRef<HTMLSpanElement>(null);
  const playheadRef = useRef<HTMLDivElement>(null);
  const laneWidth = useRef(0);
  const meters = useRef<Partial<Record<ChannelId, HTMLDivElement | null>>>({});

  // ---- saving the mix (MIX-6) ----
  const putMix = useCallback(
    (keepalive: boolean) =>
      fetch(`/api/songs/${slug}/mix`, {
        method: 'PUT',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify(mixRef.current),
        keepalive,
      }),
    [slug],
  );
  const save = useCallback(async () => {
    savePending.current = false;
    try {
      const res = await putMix(false);
      if (res.status === 403) router.push('/who');
      else setSaveFailed(!res.ok);
    } catch {
      setSaveFailed(true);
    }
  }, [putMix, router]);
  const scheduleSave = useCallback(() => {
    savePending.current = true;
    window.clearTimeout(saveTimer.current);
    saveTimer.current = window.setTimeout(() => void save(), SAVE_DEBOUNCE_MS);
  }, [save]);

  const commit = useCallback(
    (next: MixStateV1) => {
      edited.current = true;
      mixRef.current = next;
      setMix(next);
      scheduleSave();
    },
    [scheduleSave],
  );

  const onChannel = useCallback(
    (id: ChannelId, patch: Partial<ChannelParams>) => {
      const m = mixRef.current;
      if (id === 'CLICK') commit({ ...m, click: { ...m.click, ...auxPatch(patch) } });
      else if (id === 'COUNT') commit({ ...m, count: { ...m.count, ...auxPatch(patch) } });
      else {
        const cur = m.tracks[id];
        if (!cur) return;
        commit({ ...m, tracks: { ...m.tracks, [id]: { ...cur, ...patch } } });
      }
      engine.setChannel(id, patch);
    },
    [commit, engine],
  );
  const onMaster = useCallback(
    (db: number) => {
      commit({ ...mixRef.current, masterGainDb: db });
      engine.setMaster(db);
    },
    [commit, engine],
  );
  const onCount = useCallback(
    (p: { enabled?: boolean; bars?: 1 | 2 }) => {
      commit({ ...mixRef.current, count: { ...mixRef.current.count, ...p } });
      engine.setCountIn(p);
    },
    [commit, engine],
  );
  const resetMix = useCallback(() => {
    commit(defaults); // MIX-8
    engine.applyMix(defaults);
  }, [commit, defaults, engine]);

  // ---- transport ----
  const playPause = useCallback(() => {
    const s = engine.getState();
    if (s === 'playing' || s === 'counting') engine.pause();
    else if (s === 'ready' || s === 'paused') void engine.play();
  }, [engine]);
  const stop = useCallback(() => engine.stop(), [engine]);
  const toggleClick = useCallback(() => onChannel('CLICK', { mute: !mixRef.current.click.mute }), [onChannel]);

  // ---- load: mix, peaks, memory check, audio (LD-1..LD-4, API-3) ----
  useEffect(() => {
    let alive = true;
    window.__stemroom = engine;
    const offs = [
      engine.on('state', (s) => setEngineState(s as EngineState)),
      engine.on('loadprogress', (e) => {
        const { slot, loadedBytes, totalBytes } = e as { slot: TrackSlot; loadedBytes: number; totalBytes: number };
        const pct = totalBytes > 0 ? Math.floor((loadedBytes / totalBytes) * 100) : 0;
        setProgress((o) => (o[slot] === pct ? o : { ...o, [slot]: pct }));
      }),
      engine.on('trackready', (e) => setReady((o) => ({ ...o, [(e as { slot: TrackSlot }).slot]: true }))),
      engine.on('error', () => alive && setFailed(true)),
    ];

    const input = (): LoadInput => ({
      durationSec: manifest.durationSec,
      tempoMap: manifest.tempoMap,
      tempoOffsetSec: manifest.tempoOffsetSec,
      tracks: manifest.tracks.map((x) => ({
        slot: x.slot,
        objectKey: x.objectKey,
        url: urls.current.audio[x.slot] ?? x.audioUrl,
        channels: x.channels,
        durationSec: x.durationSec,
        bytes: x.bytes,
      })),
    });

    loadAudio.current = async () => {
      setFailed(false);
      setProgress({});
      setReady({});
      try {
        if (Date.parse(urls.current.expiresAt) - Date.now() < URL_REFRESH_MS) {
          const res = await fetch(`/api/songs/${slug}/urls`, { method: 'POST' });
          if (res.ok) {
            const fresh = (await res.json()) as SignedUrls;
            urls.current = { expiresAt: fresh.expiresAt, audio: Object.fromEntries(fresh.tracks.map((x) => [x.slot, x.audioUrl])) };
          }
        }
        if (!alive) return;
        await engine.load(input());
        if (alive) engine.applyMix(mixRef.current);
      } catch {
        if (alive) setFailed(true);
      }
    };

    // LD-2: peaks right away, in parallel, before any audio decode
    for (const x of manifest.tracks) {
      fetch(x.peaksUrl)
        .then((r) => (r.ok ? r.arrayBuffer() : Promise.reject(new Error(String(r.status)))))
        .then((b) => new Int8Array(b))
        .catch(() => new Int8Array(0))
        .then((p) => alive && setPeaks((o) => ({ ...o, [x.slot]: p })));
    }

    void (async () => {
      fetch(`/api/songs/${slug}/visit`, { method: 'POST' }).catch(() => {}); // ignore 403
      try {
        const res = await fetch(`/api/songs/${slug}/mix`);
        if (!alive) return;
        if (res.status === 403) return router.push('/who');
        if (res.ok) {
          const parsed = MixStateV1.safeParse(await res.json());
          if (parsed.success && !edited.current) {
            // keep exactly the tracks of this song; new tracks get their defaults
            const saved = parsed.data;
            const m: MixStateV1 = { ...saved, tracks: Object.fromEntries(manifest.tracks.map((x) => [x.slot, saved.tracks[x.slot] ?? defaults.tracks[x.slot]])) };
            mixRef.current = m;
            setMix(m);
          }
        }
      } catch {
        // offline or server error: start from the default mix
      }
      if (!alive) return;
      const bytes = estimateDecodedBytes(input()); // LD-3, NFR-2
      if (bytes > (isTouch() ? 600e6 : 1.5e9)) setWarnMb(Math.round(bytes / 1e6));
      else void loadAudio.current();
    })();

    return () => {
      alive = false;
      offs.forEach((off) => off());
      window.clearTimeout(saveTimer.current);
      if (savePending.current) {
        savePending.current = false;
        void putMix(true).catch(() => {});
      }
      engine.unload(); // LD-4
      if (window.__stemroom === engine) window.__stemroom = undefined;
    };
  }, [engine, manifest, slug, defaults, router, putMix]);

  // ---- one frame loop for position, playhead and meters (EN-5, NFR-12) ----
  useEffect(() => {
    let raf = 0;
    let metersLit = false;
    const tick = () => {
      const pos = Math.max(0, engine.getPosition());
      const bb = timeline.barBeatAt(pos);
      const m = timeline.meterAt(pos);
      if (timeRef.current) timeRef.current.textContent = formatPosition(pos);
      if (barRef.current) barRef.current.textContent = `${bb.bar}.${bb.beat}`;
      if (tempoRef.current) tempoRef.current.textContent = `${Math.round(m.bpm * 10) / 10} BPM ${m.num}/${m.den}`;
      if (playheadRef.current) {
        playheadRef.current.style.transform = `translateX(${timeToX(pos, laneWidth.current, manifest.durationSec) - 1}px)`;
      }
      const s = engine.getState();
      if (s === 'playing' || s === 'counting') {
        const levels = engine.getLevels();
        for (const [id, el] of Object.entries(meters.current)) {
          if (el) el.style.transform = `scaleX(${Math.min(1, levels[id as ChannelId] ?? 0)})`;
        }
        metersLit = true;
      } else if (metersLit) {
        for (const el of Object.values(meters.current)) if (el) el.style.transform = 'scaleX(0)';
        metersLit = false;
      }
      raf = requestAnimationFrame(tick);
    };
    raf = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(raf);
  }, [engine, timeline, manifest.durationSec]);

  // ---- keyboard (TR-4) ----
  useEffect(() => {
    const seekBar = (dir: -1 | 1) => {
      const pos = engine.getPosition();
      const { bar } = timeline.barBeatAt(pos);
      const start = timeline.barStartSec(bar);
      const to = dir === 1 ? timeline.barStartSec(bar + 1) : pos - start > 0.5 ? start : timeline.barStartSec(bar - 1);
      engine.seek(Math.min(manifest.durationSec, Math.max(0, to)));
    };
    const onKey = (ev: KeyboardEvent) => {
      if (ev.ctrlKey || ev.metaKey || ev.altKey || !shortcutAllowed(ev.key, ev.target as HTMLElement | null)) return;
      const once = (fn: () => void) => ev.repeat || fn();
      switch (ev.key) {
        case ' ':
          once(playPause);
          break;
        case 'Enter':
          once(stop);
          break;
        case 'c':
        case 'C':
          once(toggleClick);
          break;
        case 'ArrowLeft':
          seekBar(-1);
          break;
        case 'ArrowRight':
          seekBar(1);
          break;
        case 'Home':
          engine.seek(0);
          break;
        default:
          return; // 'L' (loop) arrives with M6b
      }
      ev.preventDefault();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [engine, timeline, manifest.durationSec, playPause, stop, toggleClick]);

  // ---- render ----
  const audible = useMemo(() => {
    const params: Partial<Record<ChannelId, ChannelParams>> = { CLICK: { gainDb: 0, pan: 0, mute: mix.click.mute, solo: false } };
    for (const x of manifest.tracks) {
      const p = mix.tracks[x.slot];
      if (p) params[x.slot] = p;
    }
    return gates(params);
  }, [mix, manifest.tracks]);

  const totalBytes = manifest.tracks.reduce((n, x) => n + x.bytes, 0);
  const loadedBytes = manifest.tracks.reduce((n, x) => n + (ready[x.slot] ? x.bytes : ((progress[x.slot] ?? 0) / 100) * x.bytes), 0);
  const totalPct = totalBytes > 0 ? Math.floor((loadedBytes / totalBytes) * 100) : 0;
  const loading = engineState === 'loading';
  const setMeter = useCallback((id: ChannelId, el: HTMLDivElement | null) => {
    meters.current[id] = el;
  }, []);

  const strip = (id: ChannelId, name: string, color: string, p: { gainDb: number | null; pan: number; mute: boolean; solo: boolean }, def: { gainDb: number; pan: number }, track: boolean) => (
    <ChannelStrip
      id={id}
      name={name}
      color={color}
      {...p}
      hasSolo={track}
      allowInfinity={track}
      defaultGainDb={def.gainDb}
      defaultPan={def.pan}
      loadPct={track && loading ? (ready[id as TrackSlot] ? 100 : (progress[id as TrackSlot] ?? 0)) : null}
      setMeter={setMeter}
      onChange={(patch) => onChannel(id, patch)}
    />
  );

  return (
    <main className="flex min-h-0 flex-1 flex-col">
      <div className="flex items-center gap-4 border-b border-zinc-800 px-4 py-2">
        <Link href="/" className="flex h-11 items-center text-sm text-zinc-300">
          {t.back}
        </Link>
        <h1 className="text-lg font-semibold">
          {manifest.title}
          {manifest.key && <span className="text-zinc-400"> · {manifest.key}</span>}
        </h1>
      </div>
      <Transport
        engineState={engineState}
        clickOn={!mix.click.mute}
        countOn={mix.count.enabled}
        countBars={mix.count.bars}
        masterDb={mix.masterGainDb}
        onStop={stop}
        onPlayPause={playPause}
        onToggleClick={toggleClick}
        onToggleCount={() => onCount({ enabled: !mixRef.current.count.enabled })}
        onCountBars={(bars) => onCount({ bars })}
        onMaster={onMaster}
        onResetMix={resetMix}
        timeRef={timeRef}
        barRef={barRef}
        tempoRef={tempoRef}
      />
      <div className="flex flex-col gap-2 px-4 empty:hidden">
        {!online && <p role="status" className="mt-2 rounded-md bg-amber-900/60 px-3 py-2 text-sm">{t.offline}</p>}
        {warnMb !== null && (
          <div role="alert" className="mt-2 flex items-center gap-3 rounded-md bg-amber-900/60 px-3 py-2 text-sm">
            <span className="flex-1">{t.memoryWarning(warnMb)}</span>
            <button
              type="button"
              className="h-11 rounded-md border border-amber-300 px-3"
              onClick={() => {
                setWarnMb(null);
                void loadAudio.current();
              }}
            >
              {t.loadAnyway}
            </button>
          </div>
        )}
        {failed && (
          <div role="alert" className="mt-2 flex items-center gap-3 rounded-md bg-red-900/60 px-3 py-2 text-sm">
            <span className="flex-1">{t.error}</span>
            <button type="button" className="h-11 rounded-md border border-red-300 px-3" onClick={() => void loadAudio.current()}>
              {t.retry}
            </button>
          </div>
        )}
        {loading && !failed && <p role="status" className="mt-2 text-sm text-zinc-300">{t.loadingAudio(totalPct)}</p>}
        {saveFailed && <p role="status" className="mt-2 text-sm text-amber-300">{t.mixNotSaved}</p>}
      </div>
      <Timeline
        timeline={timeline}
        durationSec={manifest.durationSec}
        tracks={manifest.tracks.map((x) => {
          const p = mix.tracks[x.slot] ?? defaults.tracks[x.slot]!;
          return {
            slot: x.slot,
            name: x.displayName,
            color: x.color,
            peaks: peaks[x.slot] ?? null,
            audible: audible[x.slot] === 1,
            strip: strip(x.slot, x.displayName, x.color, p, { gainDb: x.defaultGainDb, pan: x.defaultPan }, true),
          };
        })}
        clickStrip={strip('CLICK', t.clickName, '#a1a1aa', { ...mix.click, solo: false }, { gainDb: 0, pan: 0 }, false)}
        countStrip={strip('COUNT', t.countName, '#a1a1aa', { ...mix.count, solo: false }, { gainDb: 0, pan: 0 }, false)}
        clickAudible={audible.CLICK === 1}
        playheadRef={playheadRef}
        widthRef={laneWidth}
        onSeek={(sec) => engine.seek(sec)}
      />
    </main>
  );
}
