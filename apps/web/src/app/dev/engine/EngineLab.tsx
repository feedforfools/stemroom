'use client';
// Developer tool: strings are inline, exempt from NFR-15.

import { useEffect, useRef, useState } from 'react';
import { createTimeline } from '@stemroom/tempo';
import { bestLag, createEngine } from '@stemroom/engine';
import type { ChannelId, Engine, EngineState, LoadInput } from '@stemroom/engine';
import { runSelfTest } from './selftest';
import type { Check } from './selftest';

declare global {
  interface Window {
    __stemroom?: Engine;
  }
}

const fmt = (s: number) => `${String(Math.floor(s / 60)).padStart(2, '0')}:${(s % 60).toFixed(1).padStart(4, '0')}`;
const dbOf = (v: number) => (v <= -61 ? null : v);

// SP-1: compare the decoded AAC stem against its lossless source (plan section 7).
async function measureAacOffset(): Promise<string> {
  const ctx = new AudioContext({ sampleRate: 44100 });
  try {
    const decode = async (url: string) => ctx.decodeAudioData(await (await fetch(url)).arrayBuffer());
    const m4a = await decode('/dev/fixture/DRUMS.m4a');
    const wav = await decode('/dev/fixture/DRUMS.wav');
    const wavCh = wav.getChannelData(0);
    const m4aCh = m4a.getChannelData(0);
    // Reference: WAV 0.5 s..1.5 s. The m4a segment starts MARGIN samples earlier and ends MARGIN later,
    // so signal[i + L] = m4a[22050 - MARGIN + i + L] and the real offset is lag = L - MARGIN.
    // Search L in [-2 * MARGIN, 2 * MARGIN] (lag in about [-6144, 2048]; positive = m4a late).
    const MARGIN = 2048;
    const from = 22050;
    const to = 66150;
    const L = bestLag(wavCh.subarray(from, to), m4aCh.subarray(from - MARGIN, to + MARGIN), 2 * MARGIN);
    const lag = L - MARGIN;
    return [
      `decoded frames: m4a ${m4a.length}, wav ${wav.length}`,
      `lag: ${lag} samples = ${((lag / 44100) * 1000).toFixed(3)} ms (positive = m4a late vs source)`,
      `AudioContext sampleRate: ${ctx.sampleRate}`,
      `userAgent: ${navigator.userAgent}`,
    ].join('\n');
  } finally {
    void ctx.close();
  }
}

export default function EngineLab({ input }: { input: LoadInput }) {
  const [eng] = useState(() => createEngine());
  const [state, setState] = useState<EngineState>('idle');
  const [progress, setProgress] = useState<Record<string, string>>({});
  const [cached, setCached] = useState<Record<string, boolean>>({});
  const [sp1, setSp1] = useState('');
  const [checks, setChecks] = useState<Check[] | null>(null);
  const [includeClick, setIncludeClick] = useState(true);
  const [dlRange, setDlRange] = useState<'song' | 'loop'>('song');
  const [dlProgress, setDlProgress] = useState<number | null>(null);
  const [dlMsg, setDlMsg] = useState('');
  const abortRef = useRef<AbortController | null>(null);
  const [loopStart, setLoopStart] = useState(5);
  const [loopEnd, setLoopEnd] = useState(7);
  const [loopOn, setLoopOn] = useState(false);
  const [muted, setMuted] = useState<Partial<Record<ChannelId, boolean>>>({});
  const [soloed, setSoloed] = useState<Partial<Record<ChannelId, boolean>>>({});
  const timeRef = useRef<HTMLSpanElement>(null);
  const barRef = useRef<HTMLSpanElement>(null);
  const meterRef = useRef<HTMLSpanElement>(null);
  const seekRef = useRef<HTMLInputElement>(null);
  const meterBars = useRef<Partial<Record<ChannelId, HTMLDivElement | null>>>({});
  const timeline = useRef(createTimeline(input.tempoMap, 0));

  const engine = () => eng;
  const channels: ChannelId[] = [...input.tracks.map((t) => t.slot), 'CLICK', 'COUNT'];

  useEffect(() => {
    const e = eng;
    window.__stemroom = e;
    const offs = [
      e.on('state', (s) => setState(s as EngineState)),
      e.on('loadprogress', (p) => {
        const { slot, loadedBytes, totalBytes, fromCache } = p as {
          slot: string;
          loadedBytes: number;
          totalBytes: number;
          fromCache: boolean;
        };
        setCached((o) => ({ ...o, [slot]: fromCache }));
        setProgress((o) => ({ ...o, [slot]: `${Math.round((loadedBytes / totalBytes) * 100)}%` }));
      }),
      e.on('trackready', (p) => setProgress((o) => ({ ...o, [(p as { slot: string }).slot]: 'ready' }))),
    ];
    let raf = 0;
    const tick = () => {
      const pos = e.getPosition();
      const tl = timeline.current;
      const bb = tl.barBeatAt(pos);
      const m = tl.meterAt(pos);
      if (timeRef.current) timeRef.current.textContent = fmt(pos);
      if (barRef.current) barRef.current.textContent = `${bb.bar}.${bb.beat}`;
      if (meterRef.current) meterRef.current.textContent = `${m.bpm} ${m.num}/${m.den}`;
      if (seekRef.current && document.activeElement !== seekRef.current) seekRef.current.value = String(pos);
      const levels = e.getLevels();
      for (const [id, el] of Object.entries(meterBars.current)) {
        if (el) el.style.width = `${Math.min(1, levels[id as ChannelId] ?? 0) * 100}%`;
      }
      raf = requestAnimationFrame(tick);
    };
    raf = requestAnimationFrame(tick);
    const onKey = (ev: KeyboardEvent) => {
      const t = ev.target as HTMLElement;
      if (ev.code !== 'Space' || t.closest('input, select, textarea')) return;
      ev.preventDefault();
      const s = e.getState();
      if (s === 'playing' || s === 'counting') e.pause();
      else void e.play();
    };
    window.addEventListener('keydown', onKey);
    return () => {
      cancelAnimationFrame(raf);
      window.removeEventListener('keydown', onKey);
      offs.forEach((off) => off());
      e.unload(); // LD-4
    };
  }, [eng]);

  const applyLoop = (start: number, end: number) => {
    const tl = timeline.current;
    engine().setLoop({ startSec: tl.barStartSec(start), endSec: tl.barStartSec(end) });
  };
  const download = async () => {
    const ac = new AbortController();
    abortRef.current = ac;
    setDlProgress(0);
    setDlMsg('');
    try {
      const tl = timeline.current;
      const range = dlRange === 'loop' ? { startSec: tl.barStartSec(loopStart), endSec: tl.barStartSec(loopEnd) } : undefined;
      const blob = await engine().renderMix({ includeClick, range, signal: ac.signal, onProgress: setDlProgress });
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = 'Fixture Song - Dev mix.wav';
      a.click();
      setTimeout(() => URL.revokeObjectURL(url), 1000);
      setDlMsg(`done, ${blob.size} bytes`);
    } catch (err) {
      setDlMsg(err instanceof DOMException && err.name === 'AbortError' ? 'cancelled' : String(err));
    } finally {
      setDlProgress(null);
    }
  };
  const btn = 'rounded bg-zinc-700 px-3 py-1 hover:bg-zinc-600';
  const num = 'w-16 rounded bg-zinc-800 px-1';

  return (
    <main className="min-h-screen space-y-4 bg-zinc-900 p-6 font-mono text-sm text-zinc-100">
      <h1 className="text-lg">Engine lab</h1>
      <section className="flex items-center gap-3">
        <button className={btn} onClick={() => void engine().load(input).catch(console.error)}>Load</button>
        <span>state: {state}</span>
        {input.tracks.map((t) => (
          <span key={t.slot}>{t.slot}: {progress[t.slot] ?? '-'}{cached[t.slot] === undefined ? '' : cached[t.slot] ? ' (cache)' : ' (network)'}</span>
        ))}
      </section>
      <section className="flex items-center gap-3">
        <button className={btn} onClick={() => void engine().play()}>Play</button>
        <button className={btn} onClick={() => engine().pause()}>Pause</button>
        <button className={btn} onClick={() => engine().stop()}>Stop</button>
        <span ref={timeRef}>00:00.0</span>
        <span>bar.beat <span ref={barRef}>1.1</span></span>
        <span>bpm num/den <span ref={meterRef}>-</span></span>
      </section>
      <section>
        <input ref={seekRef} type="range" min={0} max={30} step={0.01} defaultValue={0} className="w-full"
          onChange={(e) => engine().seek(Number(e.target.value))} />
      </section>
      <section className="flex items-center gap-3">
        <label>loop bars <input className={num} type="number" min={1} value={loopStart}
          onChange={(e) => { setLoopStart(+e.target.value); applyLoop(+e.target.value, loopEnd); }} /></label>
        <label>to <input className={num} type="number" min={1} value={loopEnd}
          onChange={(e) => { setLoopEnd(+e.target.value); applyLoop(loopStart, +e.target.value); }} /></label>
        <label><input type="checkbox" checked={loopOn} onChange={(e) => {
          setLoopOn(e.target.checked);
          applyLoop(loopStart, loopEnd);
          engine().setLoopEnabled(e.target.checked);
        }} /> Loop</label>
      </section>
      <section className="space-y-2">
        {channels.map((id) => {
          const aux = id === 'CLICK' || id === 'COUNT';
          return (
            <div key={id} className="flex items-center gap-3">
              <span className="w-14">{id}</span>
              <input type="range" min={-61} max={6} step={0.5} defaultValue={0}
                onChange={(e) => engine().setChannel(id, { gainDb: dbOf(+e.target.value) })} />
              <input type="range" min={-1} max={1} step={0.01} defaultValue={0}
                onChange={(e) => engine().setChannel(id, { pan: +e.target.value })} />
              <button className={`${btn} ${muted[id] ? 'bg-red-700' : ''}`} onClick={() => {
                setMuted((m) => ({ ...m, [id]: !m[id] }));
                engine().setChannel(id, { mute: !muted[id] });
              }}>Mute</button>
              {!aux && (
                <button className={`${btn} ${soloed[id] ? 'bg-yellow-700' : ''}`} onClick={() => {
                  setSoloed((m) => ({ ...m, [id]: !m[id] }));
                  engine().setChannel(id, { solo: !soloed[id] });
                }}>Solo</button>
              )}
              <div className="h-2 w-40 bg-zinc-800">
                <div ref={(el) => { meterBars.current[id] = el; }} className="h-2 bg-green-500" style={{ width: 0 }} />
              </div>
            </div>
          );
        })}
        <div className="flex items-center gap-3">
          <span className="w-14">MASTER</span>
          <input type="range" min={-60} max={6} step={0.5} defaultValue={0}
            onChange={(e) => engine().setMaster(+e.target.value)} />
        </div>
      </section>
      <section className="flex items-center gap-4">
        <label><input type="checkbox" onChange={(e) => engine().setClickOptions({ accentsOnly: e.target.checked })} /> Click accents only</label>
        <label><input type="checkbox" defaultChecked onChange={(e) => engine().setCountIn({ enabled: e.target.checked })} /> Count-in</label>
        <select className="bg-zinc-800" defaultValue="1" onChange={(e) => engine().setCountIn({ bars: +e.target.value as 1 | 2 })}>
          <option value="1">1 bar</option>
          <option value="2">2 bars</option>
        </select>
        <label>tempo offset (ms) <input className={num} type="number" defaultValue={0} step={1}
          onChange={(e) => {
            const sec = +e.target.value / 1000;
            timeline.current = createTimeline(input.tempoMap, sec);
            engine().setClickOptions({ tempoOffsetSec: sec });
          }} /></label>
      </section>
      <section className="space-y-2">
        <h2>Download mix</h2>
        <div className="flex items-center gap-3">
          <label><input type="checkbox" checked={includeClick} onChange={(e) => setIncludeClick(e.target.checked)} /> Include click</label>
          <select className="bg-zinc-800" value={dlRange} onChange={(e) => setDlRange(e.target.value as 'song' | 'loop')}>
            <option value="song">Whole song</option>
            <option value="loop" disabled={!loopOn}>Loop region</option>
          </select>
          <button className={btn} disabled={dlProgress !== null || state === 'idle'} onClick={() => void download()}>Download</button>
          <button className={btn} disabled={dlProgress === null} onClick={() => abortRef.current?.abort()}>Cancel</button>
          <progress value={dlProgress ?? 0} max={1} className="w-40" />
          <span>{dlMsg}</span>
        </div>
      </section>
      <section className="space-y-2">
        <div className="flex items-center gap-3">
          <button className={btn} onClick={() => { setSp1('measuring...'); measureAacOffset().then(setSp1, (e) => setSp1(String(e))); }}>
            Measure AAC offset (SP-1)
          </button>
          <button className={btn} disabled={state !== 'ready' && state !== 'paused'} onClick={() => {
            setChecks(null);
            runSelfTest(engine(), channels).then(setChecks, (e) => setChecks([{ id: 'self-test', pass: false, detail: String(e) }]));
          }}>Run self-test</button>
        </div>
        <pre>{sp1}</pre>
        {checks?.map((c) => (
          <div key={c.id} className={c.pass ? 'text-green-400' : 'text-red-400'}>{c.pass ? 'PASS' : 'FAIL'} {c.id}: {c.detail}</div>
        ))}
      </section>
    </main>
  );
}
