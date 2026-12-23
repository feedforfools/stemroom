'use client';

import './player.css';
import { useCallback, useEffect, useMemo, useRef, useState, useSyncExternalStore } from 'react';
import { useRouter } from 'next/navigation';
import { createEngine, estimateDecodedBytes, gates, loadAudioBytes } from '@stemroom/engine';
import type { MasterAnalysis, ChannelId, ChannelParams, EngineState, LoadInput } from '@stemroom/engine';
import { defaultMix, MixStateV1, SLOT_COLORS } from '@stemroom/shared';
import type { CommentTrackSlot, InstrumentRole, SignedUrls, SongManifest, Thread, TrackSlot } from '@stemroom/shared';
import { createTimeline } from '@stemroom/tempo';
import { en } from '@/i18n/en';
import * as api from '../comments/api.ts';
import CommentMarkers from '../comments/CommentMarkers.tsx';
import CommentPanel from '../comments/CommentPanel.tsx';
import type { PanelProps } from '../comments/CommentPanel.tsx';
import type { Draft } from '../comments/Composer.tsx';
import { filterThreads } from '../comments/logic.ts';
import type { Filter } from '../comments/logic.ts';
import type { Write } from '../comments/ThreadView.tsx';
import type { BandMember } from '../comments/types.ts';
import { useCollapsed } from '../comments/useCollapsed.ts';
import { useThreads } from '../comments/useThreads.ts';
import ChannelStrip from './ChannelStrip.tsx';
import { VFader } from './Controls.tsx';
import Icon from '../ui/Icon.tsx';
import { posFromDb } from './taper.ts';
import { fetchChunks, saveBlob, toBlob, zipBlob } from './download.ts';
import type { Chunks, StemFormat } from './download.ts';
import { downloadName, formatDb, formatPosition } from './format.ts';
import { shortcutAllowed } from './keys.ts';
import LoopBars from './LoopBars.tsx';
import MixDialog from './MixDialog.tsx';
import Sheet from './Sheet.tsx';
import Timeline from './Timeline.tsx';
import { timeToX } from './timeline.ts';
import type { Region } from './timeline.ts';
import Transport from './Transport.tsx';

const t = en.player;

// Adapt the stock colors to the console. Keep any custom colors from the song editor.
const palette: Record<TrackSlot, string> = {
  LV: '#ffcb75', BV1: '#ffb565', BV2: '#ffe197', KEYS: '#ff8955', GTR: '#ff9672',
  BASS: '#c4adff', DRUMS: '#81d3bf', BACKING: '#96bfff', SPARE1: '#9cdbef', SPARE2: '#f69aa9', CUES: '#d6d9c4',
};
const trackColor = ({ slot, color }: SongManifest['tracks'][number]) => color === SLOT_COLORS[slot] ? palette[slot] : color;
// Test hook (plan section 12): window.__stemroom is never exposed in a normal production build.
const EXPOSE_HOOK = process.env.NODE_ENV !== 'production' || process.env.NEXT_PUBLIC_E2E === '1';
const URL_REFRESH_MS = 10 * 60 * 1000; // API-3
const SAVE_DEBOUNCE_MS = 1000; // MIX-6

const subscribeWide = (cb: () => void) => {
  const m = window.matchMedia('(min-width: 768px)');
  m.addEventListener('change', cb);
  return () => m.removeEventListener('change', cb);
};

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

export default function SongPlayer({
  manifest,
  memberRoles,
  memberShortName,
  members,
  memberId,
  isAdmin,
}: {
  manifest: SongManifest;
  memberRoles: InstrumentRole[];
  memberShortName: string;
  members: BandMember[]; // all members, inactive too (AUTH-6)
  memberId: string;
  isAdmin: boolean;
}) {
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
  const [downloadFailed, setDownloadFailed] = useState(false);
  const [downloadPct, setDownloadPct] = useState<number | null>(null); // null = no stem download running
  const downloadAbort = useRef<AbortController | null>(null);
  const [loop, setLoopState] = useState<Region | null>(null); // LP-*: session only, never saved (plan section 6)
  const [loopOn, setLoopOn] = useState(false);
  const [snap, setSnap] = useState(true);
  const [sheet, setSheet] = useState<TrackSlot | null>(null); // strip of one channel
  const [mixerOpen, setMixerOpen] = useState(false); // desktop: bottom panel; phone: sheet with all strips
  const [mixOpen, setMixOpen] = useState(false); // DL-2
  const online = useSyncExternalStore(subscribeOnline, () => navigator.onLine, () => true);
  const desktop = useSyncExternalStore(subscribeWide, () => window.matchMedia('(min-width: 768px)').matches, () => true);

  // ---- comments (CM-*) ----
  const { threads, mutate } = useThreads(slug);
  const [filter, setFilter] = useState<Filter>('open'); // CM-7: resolved threads are hidden by default
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [draft, setDraft] = useState<Draft | null>(null);
  const [commentsOpen, setCommentsOpen] = useState(false); // phone sheet
  const [collapsed, setCollapsed] = useCollapsed();
  const membersById = useMemo(() => Object.fromEntries(members.map((m) => [m.id, m])), [members]);
  const visibleThreads = useMemo(() => filterThreads(threads, filter, memberId), [threads, filter, memberId]);
  const openCount = useMemo(() => threads.filter((th) => !th.resolvedAt).length, [threads]);

  const urls = useRef({ expiresAt: manifest.urlsExpireAt, audio: Object.fromEntries(manifest.tracks.map((x) => [x.slot, x.audioUrl])) as Record<string, string>, wav: Object.fromEntries(manifest.tracks.map((x) => [x.slot, x.wavUrl])) as Record<string, string | null> });
  const loadAudio = useRef<() => Promise<void>>(async () => {});
  // API-3: new signed URLs when the current ones expire within 10 minutes
  const refreshUrls = useCallback(async () => {
    if (Date.parse(urls.current.expiresAt) - Date.now() >= URL_REFRESH_MS) return;
    const res = await fetch(`/api/songs/${slug}/urls`, { method: 'POST' });
    if (res.ok) {
      const fresh = (await res.json()) as SignedUrls;
      urls.current = { expiresAt: fresh.expiresAt, audio: Object.fromEntries(fresh.tracks.map((x) => [x.slot, x.audioUrl])), wav: Object.fromEntries(fresh.tracks.map((x) => [x.slot, x.wavUrl])) };
    }
  }, [slug]);
  const saveTimer = useRef<number | undefined>(undefined);
  const savePending = useRef(false);
  const edited = useRef(false); // an edit made before the saved mix arrives wins over it

  const displayRef = useRef<((frame: MasterAnalysis | null) => void) | null>(null);
  const overviewRef = useRef<HTMLDivElement>(null);
  const lcdRef = useRef<HTMLDivElement>(null);
  const playheadRef = useRef<HTMLDivElement>(null);
  const laneWidth = useRef(0);
  const followRef = useRef<((x: number) => void) | null>(null);
  const meters = useRef<Partial<Record<ChannelId, Set<HTMLDivElement>>>>({});
  const loopRef = useRef<Region | null>(null);
  const loopOnRef = useRef(false);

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

  // ---- loop (LP-1..LP-5): the one place that changes it; M7 calls it for "Loop this" (LP-4) ----
  const setLoop = useCallback(
    (region: Region | null, on?: boolean) => {
      const nextOn = region ? (on ?? loopOnRef.current) : false;
      loopRef.current = region;
      loopOnRef.current = nextOn;
      setLoopState(region);
      setLoopOn(nextOn);
      engine.setLoop(region);
      engine.setLoopEnabled(nextOn);
    },
    [engine],
  );
  const toggleLoop = useCallback(() => {
    if (loopRef.current) setLoop(loopRef.current, !loopOnRef.current);
  }, [setLoop]);

  // ---- comments: panel, selection, writes ----
  const openPanel = () => (desktop ? setCollapsed(false) : setCommentsOpen(true));
  const selectThread = (th: Thread | null) => {
    setSelectedId(th?.id ?? null);
    if (!th) return;
    engine.seek(th.startSec); // CM-8
    openPanel();
  };
  const write: Write = async (fn) => {
    try {
      const res = await mutate(fn);
      if (res.status === 403) router.push('/who'); // AUTH-2
      if (!res.ok) return { error: en.comments.writeFailed };
      return { error: null, data: res.status === 204 ? undefined : await res.json() };
    } catch {
      return { error: en.comments.writeFailed };
    }
  };
  // CM-3: default range = the loop when it is on, else a point at the playhead
  const newDraft = () => {
    const l = loopRef.current;
    const pos = Math.min(manifest.durationSec, Math.max(0, engine.getPosition()));
    setDraft({ lane: null, region: loopOnRef.current && l ? { ...l } : { startSec: pos, endSec: pos } });
    openPanel();
  };
  const postThread = async (body: string) => {
    if (!draft) return null;
    const r = await write(() => api.postThread(slug, { trackSlot: draft.lane, startSec: draft.region.startSec, endSec: draft.region.endSec, body }));
    if (r.error) return r.error;
    const th = r.data as Thread;
    setDraft(null);
    if (filterThreads([th], filter, memberId).length === 0) setFilter('all');
    setSelectedId(th.id);
    return null;
  };
  const panelProps: Omit<PanelProps, 'variant'> = {
    threads: visibleThreads,
    openCount,
    filter,
    onFilter: setFilter,
    members: membersById,
    memberId,
    isAdmin,
    timeline,
    durationSec: manifest.durationSec,
    tracks: manifest.tracks.map((x): { slot: CommentTrackSlot; name: string } => ({ slot: x.slot, name: x.displayName })),
    selectedId,
    onSelect: selectThread,
    draft,
    onNew: newDraft,
    onDraftLane: (lane) => setDraft((d) => d && { ...d, lane }),
    onCancelDraft: () => setDraft(null),
    onPost: postThread,
    write,
    onLoop: (r) => {
      if (r.startSec < manifest.durationSec) setLoop({ startSec: r.startSec, endSec: Math.min(r.endSec, manifest.durationSec) }, true); // LP-4
    },
    collapsed,
    onCollapsed: setCollapsed,
  };

  // DL-1, DL-5, DL-6: one stem, or all of them as a ZIP. M4A bytes come from Cache Storage when they are there.
  const downloadStems = useCallback(
    async (format: StemFormat, slot: TrackSlot | null) => {
      const picked = slot ? manifest.tracks.filter((x) => x.slot === slot) : manifest.tracks;
      const total = picked.reduce((n, x) => n + ((format === 'wav' ? x.wavBytes : x.bytes) ?? 0), 0);
      const ac = new AbortController();
      downloadAbort.current = ac;
      setDownloadFailed(false);
      setDownloadPct(0);
      let done = 0;
      const count = (n: number) => setDownloadPct(Math.floor(((done += n) / Math.max(1, total)) * 100));
      const read = async function* (x: SongManifest['tracks'][number]): Chunks {
        await refreshUrls().catch(() => {}); // offline: the cache may still have the file
        ac.signal.throwIfAborted();
        if (format === 'm4a') {
          const { bytes } = await loadAudioBytes(x.objectKey, urls.current.audio[x.slot] ?? x.audioUrl, () => {});
          ac.signal.throwIfAborted();
          count(bytes.byteLength);
          yield new Uint8Array(bytes);
          return;
        }
        const url = urls.current.wav[x.slot];
        if (!url) throw new Error(`no WAV for ${x.slot}`);
        for await (const chunk of fetchChunks(url, ac.signal)) {
          count(chunk.length);
          yield chunk;
        }
      };
      try {
        if (slot) {
          const x = picked[0]!;
          saveBlob(await toBlob(read(x), format === 'wav' ? 'audio/wav' : 'audio/mp4'), `${downloadName(manifest.title, x.displayName)}.${format}`);
        } else {
          const files = picked.map((x, i) => ({ name: `${downloadName(`${String(i + 1).padStart(2, '0')} ${x.displayName}`)}.${format}`, chunks: read(x) }));
          saveBlob(await zipBlob(files), `${downloadName(manifest.title, t.stemsZip(format.toUpperCase()))}.zip`);
        }
      } catch {
        if (!ac.signal.aborted) setDownloadFailed(true);
      } finally {
        setDownloadPct(null);
      }
    },
    [manifest, refreshUrls],
  );
  useEffect(() => () => downloadAbort.current?.abort(), []);

  // ---- load: mix, peaks, memory check, audio (LD-1..LD-4, API-3) ----
  useEffect(() => {
    let alive = true;
    if (EXPOSE_HOOK) window.__stemroom = engine;
    // MIX-6: a reload or a closed tab never unmounts React, so a pending save is sent when the page goes away
    const flush = () => {
      if (!savePending.current) return;
      savePending.current = false;
      window.clearTimeout(saveTimer.current);
      void putMix(true).catch(() => {});
    };
    const onHidden = () => document.visibilityState === 'hidden' && flush();
    window.addEventListener('pagehide', flush);
    document.addEventListener('visibilitychange', onHidden);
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
        await refreshUrls();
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
      window.removeEventListener('pagehide', flush);
      document.removeEventListener('visibilitychange', onHidden);
      flush();
      engine.unload(); // LD-4
      if (window.__stemroom === engine) window.__stemroom = undefined;
    };
  }, [engine, manifest, slug, defaults, router, putMix, refreshUrls]);

  // ---- one frame loop for position, playhead and meters (EN-5, NFR-12) ----
  useEffect(() => {
    let raf = 0;
    let metersLit = false;
    let lastDisplay = 0;
    let lastBeat = '';
    const markers = timeline.markers().filter((m) => m.sec < manifest.durationSec).map((m, i, all) => {
      const endSec = Math.min(manifest.durationSec, all[i + 1]?.sec ?? manifest.durationSec);
      const startBar = timeline.barBeatAt(m.sec).bar;
      const endBar = timeline.barBeatAt(endSec - 0.001).bar;
      return { ...m, bars: endBar > startBar ? `${t.bars} ${startBar}–${endBar}` : t.barValue(startBar) };
    });
    const fields = lcdRef.current?.querySelectorAll<HTMLElement>('[data-lcd]') ?? [];
    const beats = lcdRef.current?.querySelectorAll<HTMLElement>('[data-beat]') ?? [];
    let lastX = -1;
    let lastPos = -1;
    const tick = () => {
      const pos = Math.max(0, engine.getPosition());
      const x = timeToX(pos, laneWidth.current, manifest.durationSec);
      const s = engine.getState();
      if (pos === lastPos && x === lastX && !metersLit && s !== 'playing' && s !== 'counting') {
        raf = requestAnimationFrame(tick);
        return;
      }
      lastX = x;
      lastPos = pos;
      const bb = timeline.barBeatAt(pos);
      const m = timeline.meterAt(pos);
      const section = markers.findLast((marker) => marker.sec <= pos);
      const lcd: Record<string, string> = {
        time: formatPosition(pos),
        bar: `${String(bb.bar).padStart(2, '0')}.${bb.beat}`,
        tempo: String(Math.round(m.bpm * 10) / 10),
        sig: `${m.num}/${m.den}`,
        section: section?.name ?? t.wholeSong,
        range: section?.bars ?? en.appName,
      };
      if (lastBeat !== `${m.num}:${bb.beat}`) {
        lastBeat = `${m.num}:${bb.beat}`;
        for (const el of beats) {
          el.hidden = Number(el.dataset.beat) > m.num;
          el.toggleAttribute('data-active', Number(el.dataset.beat) === bb.beat);
        }
      }
      for (const el of fields) {
        const v = lcd[el.dataset.lcd!] ?? '';
        if (el.textContent !== v) el.textContent = v;
      }
      playheadRef.current?.style.setProperty('--ph', `${x}px`);
      overviewRef.current?.style.setProperty('--progress', `${timeToX(pos, 100, manifest.durationSec)}%`);
      if (s === 'playing' || s === 'counting') {
        const now = performance.now();
        if (now - lastDisplay >= 1000 / 30 && desktop) {
          displayRef.current?.(engine.getMasterAnalysis());
          lastDisplay = now;
        }
        if (s === 'playing') followRef.current?.(x);
        const levels = engine.getLevels();
        for (const [id, els] of Object.entries(meters.current)) {
          const peak = levels[id as ChannelId] ?? 0;
          const cover = 1 - (peak > 0 ? posFromDb(Math.min(6, 20 * Math.log10(peak))) : 0); // meters follow the fader scale
          for (const el of els) {
            if (el.hasAttribute('data-level')) {
              el.style.transform = `scaleX(${1 - cover})`;
              el.toggleAttribute('data-signal', peak > 0.001);
            } else el.style.transform = `scaleY(${cover})`;
          }
        }
        metersLit = true;
      } else if (metersLit) {
        displayRef.current?.(null);
        for (const els of Object.values(meters.current)) {
          for (const el of els) {
            el.style.transform = '';
            el.removeAttribute('data-signal');
          }
        }
        metersLit = false;
      }
      raf = requestAnimationFrame(tick);
    };
    raf = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(raf);
  }, [engine, timeline, manifest.durationSec, desktop]);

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
      if ((ev.target as HTMLElement | null)?.closest?.('dialog, [popover]')) return; // sheets, dialogs and the download menu have their own controls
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
        case 'l':
        case 'L':
          once(toggleLoop);
          break;
        case 'x':
        case 'X':
          once(() => setMixerOpen((v) => !v));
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
          return;
      }
      ev.preventDefault();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [engine, timeline, manifest.durationSec, playPause, stop, toggleClick, toggleLoop]);

  // ---- render ----
  const audible = useMemo(() => {
    const params: Partial<Record<ChannelId, ChannelParams>> = {};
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
  const setMeter = useCallback((id: ChannelId, el: HTMLDivElement) => {
    (meters.current[id] ??= new Set()).add(el);
    return () => {
      meters.current[id]?.delete(el);
    };
  }, []);

  // One channel strip: `header` in the arrange view, `strip` in the mixer.
  const stripOf = (id: ChannelId, variant: 'header' | 'strip') => {
    const x = manifest.tracks.find((tr) => tr.slot === id);
    const aux = id === 'CLICK' ? mix.click : mix.count;
    const p = x ? (mix.tracks[x.slot] ?? defaults.tracks[x.slot]!) : { ...aux, solo: false };
    const name = x ? x.displayName : id === 'CLICK' ? t.clickName : t.countName;
    return (
      <ChannelStrip
        key={id}
        id={id}
        index={x ? manifest.tracks.indexOf(x) + 1 : null}
        name={name}
        color={x ? trackColor(x) : '#a1a1aa'}
        gainDb={p.gainDb}
        pan={p.pan}
        mute={p.mute}
        solo={p.solo}
        hasSolo={!!x}
        allowInfinity={!!x}
        defaultGainDb={x ? x.defaultGainDb : 0}
        defaultPan={x ? x.defaultPan : 0}
        loadPct={x && loading ? (ready[x.slot] ? 100 : (progress[x.slot] ?? 0)) : null}
        setMeter={setMeter}
        variant={variant}
        onOpen={x ? () => setSheet(x.slot) : undefined}
        onDownload={x ? () => void downloadStems('m4a', x.slot) : undefined}
        downloadBusy={downloadPct !== null}
        onChange={(patch) => onChannel(id, patch)}
      />
    );
  };
  const sheetName = manifest.tracks.find((x) => x.slot === sheet)?.displayName ?? '';
  const canRender = engineState === 'ready' || engineState === 'playing' || engineState === 'paused' || engineState === 'counting';
  const notices = (
    <>
      {!online && <p role="status" className="rounded-md bg-amber-500/15 px-3 py-1.5 text-[13px] text-amber-200">{t.offline}</p>}
      {warnMb !== null && (
        <div role="alert" className="flex items-center gap-3 rounded-md bg-amber-500/15 px-3 py-1.5 text-[13px]">
          <span className="flex-1">{t.memoryWarning(warnMb)}</span>
          <button
            type="button"
            className="btn"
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
        <div role="alert" className="flex items-center gap-3 rounded-md bg-danger/15 px-3 py-1.5 text-[13px]">
          <span className="flex-1">{t.error}</span>
          <button type="button" className="btn" onClick={() => void loadAudio.current()}>
            {t.retry}
          </button>
        </div>
      )}
      {saveFailed && <p role="status" className="rounded-md bg-amber-500/15 px-3 py-1.5 text-[13px]">{t.mixNotSaved}</p>}
      {downloadPct !== null && (
        <div className="flex items-center gap-3 rounded-md bg-surface-2 px-3 py-1.5 text-[13px]">
          <span className="whitespace-nowrap tabular-nums">{t.downloading(downloadPct)}</span>
          <progress aria-label={t.downloadMenu} className="h-1.5 min-w-0 flex-1 appearance-none overflow-hidden rounded-full [&::-webkit-progress-bar]:bg-surface-3 [&::-webkit-progress-value]:bg-accent [&::-moz-progress-bar]:bg-accent" max={100} value={downloadPct} />
          <button type="button" className="btn" onClick={() => downloadAbort.current?.abort()}>
            {t.cancel}
          </button>
        </div>
      )}
      {downloadFailed && <p role="alert" className="rounded-md bg-danger/15 px-3 py-1.5 text-[13px]">{t.downloadFailed}</p>}
    </>
  );
  const master = (
    <div className="daw-strip flex h-full w-[92px] shrink-0 flex-col items-center gap-2 border-l border-line-strong bg-surface pb-2">
      <div className="h-1 w-full bg-fg-muted" />
      <div className="text-xs font-semibold">{t.master}</div>
      <div className="h-[30px]" />
      <div className="h-6 pointer-coarse:h-11" />
      <div className="flex min-h-24 flex-1">
        <VFader label={t.master} db={mix.masterGainDb} allowInfinity={false} defaultDb={0} onChange={(db) => db !== null && onMaster(db)} />
      </div>
      <div className="lcd w-16 py-0.5 text-center text-[11px]">{formatDb(mix.masterGainDb)}</div>
      <div className="h-6 pointer-coarse:h-11" />
    </div>
  );
  const mixerTools = (
    <div className="flex flex-wrap items-center gap-2">
      <LoopBars className="flex" timeline={timeline} durationSec={manifest.durationSec} region={loop} onApply={(r) => setLoop(r, true)} />
      <button type="button" className="btn ml-auto" onClick={resetMix} title={t.resetMix}>
        <Icon name="reset" size={14} />
        {t.resetMix}
      </button>
    </div>
  );
  const strips = (
    <div className="flex h-full min-h-[286px] min-w-max pointer-coarse:min-h-[345px]">
      {manifest.tracks.map((x) => stripOf(x.slot, 'strip'))}
      <div role="group" aria-label={t.guideChannels} className="daw-guides">
        {stripOf('CLICK', 'strip')}
        {stripOf('COUNT', 'strip')}
        <select
          className="field"
          aria-label={t.countLength}
          value={mix.count.bars}
          onChange={(e) => onCount({ bars: e.target.value === '2' ? 2 : 1 })}
        >
          {([1, 2] as const).map((bars) => <option key={bars} value={bars}>{t.countIn} · {t.countBars(bars)}</option>)}
        </select>
      </div>
      {master}
    </div>
  );

  return (
    <main className="daw flex min-h-0 flex-1 flex-col overflow-hidden">
      <Transport
        title={manifest.title}
        displayRef={displayRef}
        artist={manifest.artist}
        musicKey={manifest.key}
        transposeSemitones={manifest.transposeSemitones}
        engineState={engineState}
        timeline={timeline}
        durationSec={manifest.durationSec}
        loop={loop}
        loopOn={loopOn}
        mixerOpen={mixerOpen}
        commentsOpen={desktop ? !collapsed : commentsOpen}
        openComments={openCount}
        clickOn={!mix.click.mute}
        countOn={mix.count.enabled}
        onToStart={() => engine.seek(loopOn && loop ? loop.startSec : 0)}
        onStop={stop}
        onPlayPause={playPause}
        onToggleLoop={toggleLoop}
        onToggleClick={toggleClick}
        onToggleCount={() => onCount({ enabled: !mixRef.current.count.enabled })}
        onToggleMixer={() => setMixerOpen((v) => !v)}
        onToggleComments={() => (desktop ? setCollapsed(!collapsed) : setCommentsOpen(true))}
        downloads={{
          tracks: manifest.tracks.map((x) => ({ slot: x.slot, name: x.displayName, bytes: x.bytes, wavBytes: x.wavBytes })),
          busy: downloadPct !== null,
          onMix: () => setMixOpen(true),
          onStems: (format, slot) => void downloadStems(format, slot),
        }}
        lcdRef={lcdRef}
      />
      {loading && !failed && (
        <div role="progressbar" aria-label={t.loadingAudio(totalPct)} aria-valuenow={totalPct} aria-valuemin={0} aria-valuemax={100} className="h-0.5 shrink-0 bg-surface-3">
          <div className="h-full bg-accent transition-[width]" style={{ width: `${totalPct}%` }} />
        </div>
      )}
      <div className="flex flex-col gap-1.5 px-2 py-1.5 empty:hidden">{notices}</div>
      <div className="flex min-h-0 flex-1">
        <div className="flex min-h-0 min-w-0 flex-1 flex-col">
          <Timeline
            timeline={timeline}
            durationSec={manifest.durationSec}
            peaks={peaks}
            tracks={manifest.tracks.map((x) => ({
              slot: x.slot,
              color: trackColor(x),
              audible: audible[x.slot] === 1,
              strip: stripOf(x.slot, 'header'),
            }))}
            overviewRef={overviewRef}
            playheadRef={playheadRef}
            widthRef={laneWidth}
            followRef={followRef}
            onSeek={(sec) => engine.seek(sec)}
            loop={loop}
            loopOn={loopOn}
            snap={snap}
            onToggleSnap={() => setSnap((v) => !v)}
            onLoop={setLoop}
            laneOverlay={(lane, width) => (
              <CommentMarkers
                threads={visibleThreads.filter((th) => (th.trackSlot === 'CLICK' ? null : th.trackSlot) === lane)}
                width={width}
                durationSec={manifest.durationSec}
                timeline={timeline}
                members={membersById}
                selectedId={selectedId}
                onSelect={selectThread}
              />
            )}
            commentDraft={draft}
            onCommentDraft={(lane, region) => {
              setDraft({ lane, region });
              openPanel();
            }}
          />
          {desktop && mixerOpen && (
            <section aria-label={t.mixer} className="daw-mixer flex h-[min(360px,42dvh)] shrink-0 flex-col border-t border-line-strong bg-bg">
              <div className="flex shrink-0 items-center gap-2 border-b border-line bg-surface px-3 py-1">
                <span className="label">{t.mixer}</span>
                <div className="flex-1">{mixerTools}</div>
                <button type="button" className="btn-ghost w-8 px-0" aria-label={t.close} title={`${t.close} (X)`} onClick={() => setMixerOpen(false)}>
                  <Icon name="close" />
                </button>
              </div>
              <div className="min-h-0 flex-1 overflow-x-auto">{strips}</div>
            </section>
          )}
        </div>
        {desktop && <CommentPanel variant="side" {...panelProps} />}
      </div>
      {!desktop && (
        <Sheet open={commentsOpen} onClose={() => setCommentsOpen(false)} label={en.comments.title} variant="full">
          <CommentPanel variant="sheet" {...panelProps} />
        </Sheet>
      )}
      <Sheet open={sheet !== null} onClose={() => setSheet(null)} label={sheetName} variant="bottom">
        {sheet && <div className="flex h-[380px] justify-center overflow-x-auto py-2">{stripOf(sheet, 'strip')}</div>}
      </Sheet>
      {!desktop && (
        <Sheet open={mixerOpen} onClose={() => setMixerOpen(false)} label={t.mixer} variant="full">
          <div className="border-b border-line p-3">{mixerTools}</div>
          <div className="h-[min(520px,70dvh)] overflow-x-auto">{strips}</div>
        </Sheet>
      )}
      <MixDialog
        open={mixOpen}
        onClose={() => setMixOpen(false)}
        engine={engine}
        canRender={canRender}
        defaultClick={!mix.click.mute}
        loop={loop}
        fileName={`${downloadName(manifest.title, `${memberShortName} mix`)}.wav`}
      />
    </main>
  );
}
