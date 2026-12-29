'use client';

import './phone.css';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import type { PointerEvent } from 'react';
import Link from 'next/link';
import { createEngine, loadTimes, mark } from '@stemroom/engine';
import { missingStems } from '@stemroom/shared';
import type { InstrumentRole, SignedUrls, SongManifest, TrackSlot } from '@stemroom/shared';
import { createTimeline } from '@stemroom/tempo';
import { en } from '@/i18n/en';
import CommentPanel from '../comments/CommentPanel.tsx';
import type { BandMember } from '../comments/types.ts';
import { useCommentPanel } from '../comments/useCommentPanel.ts';
import { cssColor, useThemeColors } from '../theme/theme.ts';
import Icon from '../ui/Icon.tsx';
import { formatDb, formatDuration } from './format.ts';
import { balanceGains, barLevels, barsUntil, GUIDE_DB, parseGuideLevels, sectionAt, snapBalance, songSections } from './phoneTape.ts';
import type { GuideLevels } from './phoneTape.ts';
import Sheet from './Sheet.tsx';

const t = en.phone;
const EXPOSE_HOOK = process.env.NODE_ENV !== 'production' || process.env.NEXT_PUBLIC_E2E === '1';
const URL_REFRESH_MS = 10 * 60 * 1000; // API-3
const BAND: TrackSlot = 'BACKING'; // the engine channel of the band mix; free, because a backing track is never a part
const PX_PER_SEC = 46;
const BAR_PX = 5; // one waveform bar and its gap
const NOTE_SEC = 3.2; // how long a comment shows

const LEVELS_KEY = 'stemroom-guide-levels';
const savedLevels = (): GuideLevels => {
  try {
    return parseGuideLevels(localStorage.getItem(LEVELS_KEY));
  } catch {
    return parseGuideLevels(null); // on the server, or storage unavailable
  }
};

const gainDb = (g: number) => (g > 0 ? 20 * Math.log10(g) : null);

function fit(c: HTMLCanvasElement): [CanvasRenderingContext2D, number, number] {
  const dpr = Math.min(3, window.devicePixelRatio || 1);
  const { clientWidth: w, clientHeight: h } = c;
  if (c.width !== Math.round(w * dpr) || c.height !== Math.round(h * dpr)) {
    c.width = Math.round(w * dpr);
    c.height = Math.round(h * dpr);
  }
  const g = c.getContext('2d')!;
  g.setTransform(dpr, 0, 0, dpr, 0, 0);
  g.clearRect(0, 0, w, h);
  return [g, w, h];
}

// PH-1: two lanes, the band and one part, that move under a fixed playhead.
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
  const [engine] = useState(() => createEngine({ maxParallelDecodes: 2 }));
  const parts = useMemo(() => manifest.tracks.filter((x) => manifest.practice.some((m) => m.without === x.slot)), [manifest]);
  const hasCues = manifest.tracks.some((x) => x.slot === 'CUES');
  const later = useMemo(() => missingStems(manifest.missing, manifest.tracks.map((x) => x.slot)).filter((x) => x.slot !== 'CUES'), [manifest]);
  const stemCount = manifest.tracks.filter((x) => x.slot !== 'CUES').length;
  // PH-5: the member's part, also when it is not uploaded yet: its mix has all the stems so far
  const [part, setPart] = useState<TrackSlot>(
    () => (parts.find((x) => memberRoles.includes(x.role)) ?? later.find((x) => memberRoles.includes(x.role) && manifest.practice.some((m) => m.without === x.slot)) ?? parts[0]!).slot,
  );
  const partLater = later.some((x) => x.slot === part);
  const partName = [...parts, ...later].find((x) => x.slot === part)!.displayName;

  const [playing, setPlaying] = useState(false); // what the user asked for; the sound follows when it is loaded
  const [waiting, setWaiting] = useState(false); // for the audio at the playhead
  const [failed, setFailed] = useState(false);
  const [attempt, setAttempt] = useState(0);
  const [balance, setBalance] = useState(0);
  const [click, setClick] = useState(false);
  const [cues, setCues] = useState(false);
  const [repeat, setRepeat] = useState(false);
  const [sheet, setSheet] = useState<'part' | 'comments' | 'guides' | null>(null);
  const [levels, setLevels] = useState(savedLevels); // shown only in a sheet, so the server's defaults do no harm
  const [times, setTimes] = useState('');
  const [peaks, setPeaks] = useState<Partial<Record<TrackSlot, Int8Array>>>({});
  const [now, setNow] = useState<{ index: number; bars: number; sec: number; note: string | null }>({ index: 0, bars: 0, sec: 0, note: null });

  // What the frame loop and the touch handlers share.
  const live = useRef({
    pos: 0,
    playing: false,
    starting: false,
    vel: 0, // glide after a flick, seconds per frame
    drag: null as { id: number; x: number; from: number; moved: boolean; at: number } | null,
    balance: 0,
    click: false,
    cues: false,
    levels,
    loop: -1, // the repeated section
    shown: [1, 1] as [number, number], // lane heights, on their way to the gains
  });
  const links = useRef<Pick<SignedUrls, 'expiresAt' | 'practice'> & { tracks: { slot: TrackSlot; audioUrl: string }[] }>({
    expiresAt: manifest.urlsExpireAt,
    practice: manifest.practice,
    tracks: manifest.tracks,
  });
  const tape = useRef<HTMLCanvasElement>(null);
  const map = useRef<HTMLCanvasElement>(null);

  const timeline = useMemo(() => createTimeline(manifest.tempoMap, manifest.tempoOffsetSec), [manifest]);
  const sections = useMemo(() => songSections(timeline, durationSec, en.player.wholeSong), [timeline, durationSec]);

  // ---- sound ----
  const applyMix = useCallback(() => {
    const l = live.current;
    const [band, own] = balanceGains(l.balance);
    engine.setChannel(BAND, { gainDb: gainDb(band) });
    engine.setChannel(part, { gainDb: gainDb(own) });
    engine.setChannel('CLICK', { mute: !l.click, gainDb: l.levels.click });
    engine.setChannel('CUES', { mute: !l.cues, gainDb: l.levels.cues });
  }, [engine, part]);

  const start = useCallback(() => {
    const l = live.current;
    l.playing = true;
    setPlaying(true);
    const s = engine.getState();
    if (s === 'ready' || s === 'paused') engine.seek(l.pos);
    // While the song loads, this only unlocks the sound: iOS allows it only inside a tap. The frame loop starts it.
    l.starting = true;
    void engine.play().finally(() => (l.starting = false));
  }, [engine]);
  const pause = useCallback(() => {
    live.current.playing = false;
    live.current.vel = 0;
    setPlaying(false);
    engine.pause();
  }, [engine]);

  // The repeated section is always the one under the playhead.
  const loopSection = useCallback(
    (index: number) => {
      live.current.loop = index;
      engine.setLoop(sections[index] ?? null);
      engine.setLoopEnabled(index >= 0);
    },
    [engine, sections],
  );
  const followLoop = useCallback(() => {
    const l = live.current;
    const at = sectionAt(sections, l.pos);
    if (l.loop >= 0 && l.loop !== at) loopSection(at);
  }, [loopSection, sections]);
  const go = useCallback(
    (sec: number) => {
      const l = live.current;
      l.vel = 0;
      l.pos = Math.min(durationSec - 0.05, Math.max(0, sec));
      const at = l.pos;
      followLoop();
      if (engine.getState() === 'playing') engine.seek(at);
      else if (l.playing) start(); // it was gliding
    },
    [durationSec, engine, followLoop, start],
  );

  useEffect(() => {
    engine.setCountIn({ enabled: false });
    if (EXPOSE_HOOK) window.__stemroom = engine;
    fetch(`/api/songs/${slug}/visit`, { method: 'POST' }).catch(() => {});
    const offs = [
      engine.on('state', (s) => {
        const l = live.current;
        const held = l.drag?.moved || l.vel !== 0;
        if (s === 'playing' && (held || !l.playing)) engine.pause(); // changed while it was starting
        else if (s === 'paused' && !held) {
          l.playing = false; // the end, or a phone call
          setPlaying(false);
        }
      }),
      engine.on('error', () => {
        live.current.playing = false;
        setPlaying(false);
        setFailed(true);
      }),
      engine.on('ended', () => {
        live.current.pos = 0;
        followLoop();
      }),
    ];
    return () => {
      offs.forEach((off) => off());
      engine.unload(); // LD-4
      if (window.__stemroom === engine) window.__stemroom = undefined;
    };
  }, [engine, slug, followLoop]);

  // LD-1: the band mix, the part and the cues. Another part loads its own pair and goes on from the same place.
  useEffect(() => {
    let alive = true;
    mark(`load ${slug}, ${part}`, true);
    void (async () => {
      try {
        if (Date.parse(links.current.expiresAt) - Date.now() < URL_REFRESH_MS) {
          const res = await fetch(`/api/songs/${slug}/urls`, { method: 'POST' });
          if (res.ok) links.current = (await res.json()) as SignedUrls; // else the cache may still have the files
        }
        if (!alive) return;
        const mix = links.current.practice.find((m) => m.without === part)!;
        const stems = manifest.tracks
          .filter((x) => x.slot === part || x.slot === 'CUES')
          .map((x) => ({ ...x, url: links.current.tracks.find((y) => y.slot === x.slot)?.audioUrl ?? x.audioUrl }));
        const tracks = [{ slot: BAND, objectKey: mix.objectKey, url: mix.url, bytes: mix.bytes, channels: 2 as const, durationSec }, ...stems];
        await engine.load({
          durationSec, tempoMap: manifest.tempoMap, tempoOffsetSec: manifest.tempoOffsetSec, tracks,
          inPieces: true, startSec: live.current.pos,
        });
        if (alive) applyMix(); // the frame loop starts the sound
      } catch {
        if (!alive) return;
        live.current.playing = false;
        setPlaying(false);
        setFailed(true);
      }
    })();
    return () => {
      alive = false;
    };
  }, [engine, manifest, slug, durationSec, part, attempt, applyMix]);

  // LD-2: the waveforms do not wait for the audio
  useEffect(() => {
    let alive = true;
    for (const x of manifest.tracks) {
      if (x.slot === 'CUES') continue;
      fetch(x.peaksUrl)
        .then((r) => (r.ok ? r.arrayBuffer() : Promise.reject(new Error(String(r.status)))))
        .then((b) => (mark(`waveform ${x.slot}, ${b.byteLength} bytes`), b))
        .then((b) => alive && setPeaks((o) => ({ ...o, [x.slot]: new Int8Array(b) })))
        .catch(() => {}); // a flat line
    }
    return () => {
      alive = false;
    };
  }, [manifest]);

  // A locked phone stops the sound, so the screen stays on while the song plays.
  useEffect(() => {
    if (!playing) return;
    let lock: WakeLockSentinel | null = null;
    let done = false;
    navigator.wakeLock
      ?.request('screen')
      .then((l) => {
        if (done) void l.release();
        else lock = l;
      })
      .catch(() => {}); // low battery
    return () => {
      done = true;
      void lock?.release();
    };
  }, [playing]);

  // ---- comments ----
  const comments = useCommentPanel({
    manifest,
    members,
    memberId,
    isAdmin,
    timeline,
    onSeek: go,
    newRegion: () => ({ startSec: live.current.pos, endSec: live.current.pos }),
    onOpen: () => setSheet('comments'),
  });
  const { visibleThreads, membersById } = comments;
  const note = visibleThreads.find((th) => th.id === now.note);
  const noteAuthor = note && membersById[note.comments[0]!.authorId];

  // ---- one frame loop: position, tape and song map (NFR-12) ----
  const colors = useThemeColors();
  const count = Math.ceil((durationSec * PX_PER_SEC) / BAR_PX);
  const lanes = useMemo(() => {
    const others = manifest.tracks.filter((x) => x.slot !== part && x.slot !== 'CUES');
    return [barLevels(others.flatMap((x) => peaks[x.slot] ?? []), count), barLevels(peaks[part] ? [peaks[part]] : [], count)];
  }, [manifest, part, peaks, count]);
  const downbeats = useMemo(() => timeline.beatsBetween(0, durationSec).filter((b) => b.isDownbeat).map((b) => b.sec), [timeline, durationSec]);

  useEffect(() => {
    const font = getComputedStyle(document.body).fontFamily;
    const [accent, cycle, surface3] = ['--color-accent', '--color-cycle', '--color-surface-3'].map(cssColor) as [string, string, string];
    let raf = 0;
    let last = '';
    let before = performance.now();
    let heard = false;

    const drawTape = (pos: number, shown: [number, number], loop: number) => {
      const [g, w, h] = fit(tape.current!);
      const cx = w / 2;
      const top = 26;
      const lane = (h - top) / 2;
      const X = (sec: number) => cx + (sec - pos) * PX_PER_SEC;
      const visible = (sec: number, margin = 0) => X(sec) > -margin && X(sec) < w + 20;
      g.fillStyle = colors.line;
      for (const sec of downbeats) if (visible(sec)) g.fillRect(X(sec), top, 1, h - top);
      const looped = sections[loop];
      if (looped) {
        g.globalAlpha = 0.12;
        g.fillStyle = cycle;
        g.fillRect(X(looped.startSec), top, (looped.endSec - looped.startSec) * PX_PER_SEC, h - top);
      }
      lanes.forEach((levels, i) => {
        const y = top + lane * (i + 0.5);
        const loud = shown[i]!;
        g.fillStyle = i === 0 ? colors.fg : accent;
        const from = Math.max(0, Math.floor((pos * PX_PER_SEC - cx) / BAR_PX));
        for (let k = from; k < levels.length; k++) {
          const x = cx + k * BAR_PX - pos * PX_PER_SEC;
          if (x > w) break;
          const bar = Math.max(3, levels[k]! * (0.1 + 0.9 * loud) * lane * 0.86);
          g.globalAlpha = (x + 3 <= cx ? 0.34 : 1) * (0.28 + 0.72 * Math.min(1, loud * 1.6));
          g.beginPath();
          g.roundRect(x, y - bar / 2, 3, bar, 1.5);
          g.fill();
        }
      });
      g.globalAlpha = 1;
      g.font = `600 13px ${font}`;
      for (const s of sections) {
        if (!visible(s.startSec, 240)) continue;
        g.fillStyle = colors.lineStrong;
        g.fillRect(X(s.startSec), 0, 1.5, h);
        g.fillStyle = colors.fgMuted;
        g.fillText(s.name, X(s.startSec) + 7, 15);
      }
      g.textAlign = 'center';
      g.font = `600 11px ${font}`;
      for (const th of visibleThreads) {
        if (!visible(th.startSec, 20)) continue;
        const who = membersById[th.comments[0]!.authorId];
        g.fillStyle = who?.color ?? colors.fgMuted;
        g.beginPath();
        g.arc(X(th.startSec), top + lane, 9, 0, 7);
        g.fill();
        g.fillStyle = '#000';
        g.fillText((who?.shortName ?? '?').slice(0, 1), X(th.startSec), top + lane + 4);
      }
      g.textAlign = 'left';
      g.fillStyle = colors.fg;
      g.fillRect(cx - 1, top - 6, 2, h - top + 6);
      g.beginPath();
      g.arc(cx, top - 6, 5, 0, 7);
      g.fill();
    };

    const drawMap = (pos: number, loop: number) => {
      const [g, w, h] = fit(map.current!);
      const X = (sec: number) => (sec / durationSec) * w;
      const at = sectionAt(sections, pos);
      const levels = lanes[0]!;
      const step = (4 / w) * levels.length;
      sections.forEach((s, i) => {
        const x = X(s.startSec);
        const end = X(s.endSec) - 2;
        if (end <= x) return;
        g.fillStyle = i === at ? surface3 : colors.surface;
        g.beginPath();
        g.roundRect(x, 6, end - x, h - 12, 5);
        g.fill();
        g.fillStyle = i !== at ? colors.fgSubtle : loop >= 0 ? cycle : colors.fg;
        for (let q = x + 4; q < end - 3; q += 4) {
          const k = Math.floor((q / w) * levels.length);
          const v = 2 + Math.max(0, ...levels.subarray(k, k + step)) * (h - 24);
          g.fillRect(q, (h - v) / 2, 2, v);
        }
      });
      g.fillStyle = colors.fg;
      g.fillRect(X(pos) - 1, 1, 2, h - 2);
    };

    const tick = () => {
      const l = live.current;
      const at = performance.now();
      if (at - before > 300) mark(`page stood still for ${Math.round(at - before)} ms`);
      before = at;
      if (!heard && engine.getState() === 'playing' && Object.values(engine.getLevels()).some((v) => v > 0.001)) {
        heard = true;
        mark('first sound');
      }
      if (!l.drag?.moved) {
        if (l.vel !== 0) {
          l.pos = Math.min(durationSec - 0.05, Math.max(0, l.pos + l.vel));
          l.vel *= 0.9;
          if (Math.abs(l.vel) <= 0.02) {
            l.vel = 0;
            followLoop();
            if (l.playing) start();
          }
        } else {
          const s = engine.getState();
          if (s === 'playing') l.pos = engine.getPosition();
          setWaiting(l.playing && (s === 'idle' || s === 'loading' || engine.isWaiting()));
          if (s === 'loading') engine.seek(l.pos); // loads from here first
          else if (l.playing && !l.starting && (s === 'ready' || s === 'paused')) start();
        }
      }
      const gains = balanceGains(l.balance);
      l.shown = l.shown.map((v, i) => (Math.abs(gains[i]! - v) < 0.005 ? gains[i]! : v + (gains[i]! - v) * 0.22)) as [number, number];
      const key = [l.pos, l.shown, l.loop, tape.current!.clientWidth, tape.current!.clientHeight].join();
      if (key !== last) {
        last = key;
        drawTape(l.pos, l.shown, l.loop);
        drawMap(l.pos, l.loop);
        const index = sectionAt(sections, l.pos);
        const next = sections[index + 1];
        const bars = next ? barsUntil(timeline, l.pos, next.startSec) : 0;
        const sec = Math.floor(l.pos);
        const noteId = visibleThreads.findLast((th) => l.pos >= th.startSec - 0.3 && l.pos < th.startSec + NOTE_SEC && !th.comments[0]!.deleted)?.id ?? null;
        setNow((o) => (o.index === index && o.bars === bars && o.sec === sec && o.note === noteId ? o : { index, bars, sec, note: noteId }));
      }
      raf = requestAnimationFrame(tick);
    };
    raf = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(raf);
  }, [colors, downbeats, durationSec, engine, followLoop, lanes, membersById, sections, start, timeline, visibleThreads]);

  // ---- touch ----
  const onDown = (e: PointerEvent) => {
    const l = live.current;
    if (l.drag) return; // one finger
    l.vel = 0;
    l.drag = { id: e.pointerId, x: e.clientX, from: l.pos, moved: false, at: 0 };
  };
  const onMove = (e: PointerEvent) => {
    const l = live.current;
    const d = l.drag;
    if (d?.id !== e.pointerId) return;
    if (!d.moved) {
      if (Math.abs(e.clientX - d.x) < 5) return;
      e.currentTarget.setPointerCapture(e.pointerId); // from here on it is not a tap on a comment or the part
      Object.assign(d, { moved: true, x: d.x + 5 * Math.sign(e.clientX - d.x), from: l.pos });
      engine.pause(); // `playing` stays, so it goes on after the drag
    }
    const to = Math.min(durationSec - 0.05, Math.max(0, d.from - (e.clientX - d.x) / PX_PER_SEC));
    l.vel = Math.max(-0.6, Math.min(0.6, (to - l.pos) * 0.6 + l.vel * 0.4));
    l.pos = to;
    d.at = performance.now();
  };
  const onUp = (e: PointerEvent) => {
    const l = live.current;
    if (l.drag?.id !== e.pointerId) return;
    if (performance.now() - l.drag.at > 70 || Math.abs(l.vel) <= 0.02) l.vel = 0; // it stopped before the finger left
    l.drag = null;
    if (l.vel !== 0) return; // the glide ends in the frame loop
    followLoop();
    if (l.playing && engine.getState() !== 'playing') start();
  };

  const onBalance = (v: number) => {
    live.current.balance = v;
    setBalance(v);
    applyMix();
  };
  const toggle = (what: 'click' | 'cues', set: (on: boolean) => void) => {
    live.current[what] = !live.current[what];
    set(live.current[what]);
    applyMix();
  };
  // A guide that is off comes on, so you hear what you set.
  const onLevel = (what: 'click' | 'cues', db: number) => {
    const next = { ...live.current.levels, [what]: db };
    live.current.levels = next;
    setLevels(next);
    try {
      localStorage.setItem(LEVELS_KEY, JSON.stringify(next));
    } catch {
      // storage unavailable: the levels are lost on reload
    }
    if (live.current[what]) applyMix();
    else toggle(what, what === 'click' ? setClick : setCues);
  };
  const reload = () => {
    setFailed(false);
  };
  const jump = (by: 1 | -1) => {
    const { pos } = live.current;
    const at = sectionAt(sections, pos);
    const to = by === 1 ? sections[at + 1] : pos - sections[at]!.startSec > 1.5 ? sections[at] : (sections[at - 1] ?? sections[at]);
    if (to) go(to.startSec);
  };

  const section = sections[now.index]!;
  const next = sections[now.index + 1];
  const [bandOn, partOn] = balanceGains(balance);
  const mixText =
    partLater ? t.partMissing(partName) : balance === 0 ? t.whole : balance === -1 ? t.without(partName) : balance === 1 ? t.only(partName) : t.quieter(balance < 0 ? partName : t.band);

  return (
    <main className="phone">
      <header>
        <Link href="/" aria-label={en.setlist.back} className="tap"><Icon name="back" size={26} /></Link>
        <div>
          <h1>{manifest.title}</h1>
          <p>{[manifest.artist, manifest.key].filter(Boolean).join(', ')}</p>
        </div>
        <button type="button" className="tap" aria-label={en.comments.openPanel(comments.openCount)} onClick={() => setSheet('comments')}>
          <Icon name="comment" size={26} />
          {comments.openCount > 0 && <span className="count" aria-hidden>{comments.openCount}</span>}
        </button>
      </header>

      <section className="now" aria-label={t.section}>
        <h2>{section.name}</h2>
        <p>{repeat ? t.repeating : next ? t.nextIn(next.name, now.bars) : t.last}</p>
      </section>

      <div className="tape" onPointerDown={onDown} onPointerMove={onMove} onPointerUp={onUp} onPointerCancel={onUp} onPointerLeave={onUp}>
        <canvas
          ref={tape}
          role="slider"
          tabIndex={0}
          aria-label={en.player.position}
          aria-valuemin={0}
          aria-valuemax={Math.floor(durationSec)}
          aria-valuenow={now.sec}
          aria-valuetext={`${formatDuration(now.sec)}, ${section.name}`}
          onKeyDown={(e) => {
            const by = e.key === 'ArrowRight' ? 1 : e.key === 'ArrowLeft' ? -1 : 0;
            if (by) go(timeline.barStartSec(Math.max(1, timeline.barBeatAt(live.current.pos + 0.001).bar + by)));
          }}
        />
        <span className="tag band">{later.length ? t.bandSoFar(stemCount, stemCount + later.length) : t.band}</span>
        <button type="button" className="tag part" aria-haspopup="dialog" aria-label={t.changePart(partName)} onClick={() => setSheet('part')}>
          {partName}
          <Icon name="chevronRight" size={14} className="rotate-90" />
        </button>
        {note && (
          <button type="button" className="note" onClick={() => comments.selectThread(note)}>
            <span aria-hidden style={{ background: noteAuthor?.color ?? 'var(--fg-muted)' }}>{(noteAuthor?.shortName ?? '?').slice(0, 1)}</span>
            <span className="line-clamp-2">{note.comments[0]!.body}</span>
          </button>
        )}
      </div>

      <canvas
        ref={map}
        className="map"
        aria-hidden
        onClick={(e) => {
          const box = e.currentTarget.getBoundingClientRect();
          go(sections[sectionAt(sections, ((e.clientX - box.left) / box.width) * durationSec)]!.startSec);
        }}
      />
      <div className="times">
        <span>{formatDuration(now.sec)}</span>
        <button type="button" aria-pressed={click} onClick={() => toggle('click', setClick)}><span>{t.click}</span></button>
        {hasCues && <button type="button" aria-pressed={cues} onClick={() => toggle('cues', setCues)}><span>{t.cues}</span></button>}
        <button type="button" className="guides-open" aria-haspopup="dialog" aria-label={t.guideLevels} onClick={() => setSheet('guides')}><Icon name="mixer" size={20} /></button>
        <span>{formatDuration(durationSec)}</span>
      </div>

      {!partLater && <div className="mix">
        <button type="button" aria-label={t.onlyBand} aria-pressed={balance === -1} data-off={bandOn === 0 || undefined} onClick={() => onBalance(balance === -1 ? 0 : -1)}>{t.band}</button>
        <input
          type="range"
          min={-100}
          max={100}
          aria-label={t.balance}
          aria-valuetext={mixText}
          value={Math.round(balance * 100)}
          onChange={(e) => onBalance(snapBalance(Number(e.target.value) / 100))}
        />
        <button type="button" aria-label={t.only(partName)} aria-pressed={balance === 1} data-off={partOn === 0 || undefined} onClick={() => onBalance(balance === 1 ? 0 : 1)}>{partName}</button>
      </div>}
      {failed ? (
        <p role="alert" className="mix-text">
          {en.player.error}{' '}
          <button
            type="button"
            className="underline"
            onClick={() => {
              reload();
              setAttempt((n) => n + 1);
              start();
            }}
          >
            {en.player.retry}
          </button>
        </p>
      ) : (
        <p className="mix-text">{playing && waiting ? t.loading : mixText}</p>
      )}

      <div className="keys">
        <button
          type="button"
          className="repeat"
          aria-pressed={repeat}
          aria-label={t.repeat}
          onClick={() => {
            loopSection(repeat ? -1 : sectionAt(sections, live.current.pos));
            setRepeat(!repeat);
          }}
        >
          <Icon name="cycle" size={26} />
        </button>
        <button type="button" aria-label={t.previous} onClick={() => jump(-1)}><Icon name="skip" size={26} className="rotate-180" /></button>
        <button
          type="button"
          className="play"
          disabled={failed}
          aria-label={playing ? en.player.pause : en.player.play}
          aria-busy={playing && waiting}
          onClick={() => (playing ? pause() : start())}
        >
          <Icon name={playing ? 'pause' : 'play'} size={38} />
        </button>
        <button type="button" aria-label={t.next} disabled={!next} onClick={() => jump(1)}><Icon name="skip" size={26} /></button>
        <button type="button" aria-label={t.commentHere} onClick={comments.panelProps.onNew}><Icon name="plus" size={26} /></button>
      </div>

      <Sheet open={sheet === 'part'} onClose={() => setSheet(null)} label={t.pickPart} variant="bottom">
        <ul className="px-[22px] pb-[max(16px,env(safe-area-inset-bottom))]">
          {parts.map((x) => (
            <li key={x.slot} className="border-t border-line">
              <button
                type="button"
                aria-current={x.slot === part || undefined}
                className="flex min-h-[52px] w-full items-center justify-between text-left text-[16px] aria-[current]:font-semibold aria-[current]:text-accent"
                onClick={() => {
                  setSheet(null);
                  if (x.slot === part) return;
                  engine.unload(); // its state is not "paused", so the new pair goes on playing
                  reload();
                  setPart(x.slot);
                }}
              >
                {x.displayName}
                {x.slot === part && <Icon name="check" size={20} />}
              </button>
            </li>
          ))}
          {later.map((x) => (
            <li key={x.slot} className="flex min-h-[52px] items-center justify-between gap-3 border-t border-line text-fg-subtle">
              <span className="min-w-0 truncate text-[16px]">{x.displayName}</span>
              <span className="shrink-0 text-[13px]">{en.player.notUploaded}</span>
            </li>
          ))}
          <li className="border-t border-line">
            <a href="?mixer=1" className="flex min-h-[52px] items-center text-[14px] text-fg-muted">{t.openMixer}</a>
          </li>
          <li className="border-t border-line">
            <button type="button" className="flex min-h-[52px] w-full items-center text-[14px] text-fg-muted" onClick={() => setTimes(times ? '' : loadTimes().join('\n'))}>{t.loadTimes}</button>
            {times && <pre className="overflow-x-auto font-mono text-[10px] leading-[1.35] select-text">{times}</pre>}
          </li>
        </ul>
      </Sheet>
      <Sheet open={sheet === 'guides'} onClose={() => setSheet(null)} label={t.guideLevels} variant="bottom">
        <div className="guides">
          {(hasCues ? (['click', 'cues'] as const) : (['click'] as const)).map((what) => (
            <label key={what}>
              <span>{t[what]}</span>
              <input
                type="range"
                min={GUIDE_DB.min}
                max={GUIDE_DB.max}
                aria-label={t[what]}
                aria-valuetext={`${formatDb(levels[what])} dB`}
                value={levels[what]}
                onChange={(e) => onLevel(what, Number(e.target.value))}
              />
              <output>{formatDb(levels[what])} dB</output>
            </label>
          ))}
        </div>
      </Sheet>
      <Sheet open={sheet === 'comments'} onClose={() => setSheet(null)} label={en.comments.title} variant="bottom">
        <CommentPanel variant="sheet" {...comments.panelProps} />
      </Sheet>
    </main>
  );
}
