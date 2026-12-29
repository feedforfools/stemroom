import type { MixStateV1 } from '@stemroom/shared';
import { createTimeline } from '@stemroom/tempo';
import type { TempoTimeline } from '@stemroom/tempo';
import type { ChannelId, ChannelParams, Engine, EngineState, LoadInput, MasterAnalysis } from './index.ts';
import { cutFrames, decoderShift, FRAME, readIndex } from './aac.ts';
import { loadAudioBytes } from './cache.ts';
import type { InTurn } from './cache.ts';
import { mark } from './marks.ts';
import { countPlan, dbToGain, foldPosition, gates, renderClick, renderCount } from './pure.ts';

type Loop = { startSec: number; endSec: number };
type Chan = {
  id: ChannelId;
  fader: GainNode;
  gate: GainNode;
  pan: StereoPannerNode;
  analyser: AnalyserNode;
  levels: Float32Array<ArrayBuffer>;
  buffer: AudioBuffer | null; // null for COUNT (rendered per start)
  source: AudioBufferSourceNode | null;
  slice: Slice | null; // what `source` plays, when that is not the whole buffer
  previous: AudioBufferSourceNode | null; // plays until `source` takes over
  params: ChannelParams;
};
// EN-21, Firefox: a copy of a part of a channel that still fills.
type Slice = { startsAt: number; startSec: number; until: number }; // until: song time where its audio ends
type EngineEvent = Parameters<Engine['on']>[0];
type NavigatorWithAudioSession = Navigator & { audioSession?: { type: string } };

const START_DELAY = 0.05; // EN-4
const RAMP = 0.01; // EN-2
const PARALLEL_DOWNLOADS = 4; // LD-1
const PIECE = 430; // EN-21: frames, 10 s
const PREROLL = 6; // extra frames before a piece: the decoder needs one, and may leave some out at the start
const POSTROLL = 4; // and after it
const START_AHEAD = 5; // seconds that must be there before the song starts
const SLICE = 30; // seconds
const SWAP_LEAD = 1; // seconds between the order to swap a slice and the swap; must be longer than any block of the main thread

// Runs fn over items with at most `limit` in flight.
async function pool<T>(items: T[], limit: number, fn: (item: T) => Promise<void>) {
  let next = 0;
  const worker = async () => {
    while (next < items.length) await fn(items[next++] as T);
  };
  await Promise.all(Array.from({ length: Math.min(limit, items.length) }, worker));
}

// Returns a function that starts a job when fewer than `limit` of its jobs run.
export function limiter(limit: number): InTurn {
  let free = limit;
  const waiting: (() => void)[] = [];
  return async <T>(job: () => Promise<T>): Promise<T> => {
    if (free > 0) free--;
    else await new Promise<void>((go) => waiting.push(go));
    try {
      return await job();
    } finally {
      const next = waiting.shift();
      if (next) next();
      else free++;
    }
  };
}

class EngineImpl implements Engine {
  private ctx: AudioContext | null = null;
  private master: GainNode | null = null;
  private readMaster: (() => MasterAnalysis) | null = null;
  private state: EngineState = 'idle';
  private listeners = new Map<EngineEvent, Set<(payload: unknown) => void>>();
  private loadId = 0;

  private chans = new Map<ChannelId, Chan>();
  private waiting = false; // EN-21: playing, but held at `offset` until the audio is there
  private watcher: ReturnType<typeof setInterval> | undefined;
  private complete: Promise<unknown> = Promise.resolve();
  private missing = new Map<ChannelId, (sec: number) => boolean>(); // EN-21: only while a track fills
  private durationSec = 0;
  private tempoMap: LoadInput['tempoMap'] | null = null;
  private tempoOffsetSec = 0;
  private timeline: TempoTimeline | null = null;
  private accentsOnly = false;
  private countVoices: Map<number, Float32Array> | null = null;
  private countOpts = { enabled: true, bars: 1 as 1 | 2 };
  private masterDb = 0;
  private persistRequested = false;

  private offset = 0; // stored position (song sec) while not running
  private anchorOffset = 0;
  private anchorCtxTime = 0;
  private loop: Loop | null = null;
  private loopEnabled = false;
  private generation = 0;
  private countSource: AudioBufferSourceNode | null = null;
  private countTimer: ReturnType<typeof setTimeout> | null = null;

  constructor(private opts: { sampleRate?: number; maxParallelDecodes?: number }) {}

  // ---- events ----
  on(e: EngineEvent, cb: (payload: unknown) => void) {
    let set = this.listeners.get(e);
    if (!set) this.listeners.set(e, (set = new Set()));
    set.add(cb);
    return () => void set.delete(cb);
  }
  private emit(e: EngineEvent, payload?: unknown) {
    for (const cb of this.listeners.get(e) ?? []) cb(payload);
  }
  private setState(s: EngineState) {
    if (this.state === s) return;
    this.state = s;
    mark(`player: ${s}`);
    this.emit('state', s);
  }
  getState() {
    return this.state;
  }

  // ---- context ----
  private getCtx(): AudioContext {
    if (this.ctx) return this.ctx;
    let ctx: AudioContext;
    try {
      ctx = new AudioContext({ sampleRate: this.opts.sampleRate ?? 44100, latencyHint: 'playback' });
    } catch {
      ctx = new AudioContext({ latencyHint: 'playback' });
    }
    const master = ctx.createGain();
    master.connect(ctx.destination);

    // Post-fader spectrum tap. The audible signal still goes directly to the destination.
    const fft = ctx.createAnalyser();
    fft.fftSize = 4096;
    fft.minDecibels = -85;
    fft.maxDecibels = -10;
    master.connect(fft);
    const frame = {
      spectrum: new Uint8Array(fft.frequencyBinCount),
      binHz: ctx.sampleRate / fft.fftSize,
    };
    this.readMaster = () => {
      fft.getByteFrequencyData(frame.spectrum);
      return frame;
    };
    // EN-11
    ctx.onstatechange = () => {
      const s: string = ctx.state;
      mark(`sound: ${s}`);
      if ((s === 'suspended' || s === 'interrupted') && (this.state === 'counting' || this.state === 'playing')) this.pause();
    };
    this.ctx = ctx;
    this.master = master;
    return ctx;
  }
  private now() {
    return (this.ctx as AudioContext).currentTime;
  }
  private ramp(p: AudioParam, v: number) {
    p.setTargetAtTime(v, this.now(), RAMP);
  }

  // ---- load ----
  async load(input: LoadInput): Promise<void> {
    if (this.state !== 'idle') this.unload();
    const id = ++this.loadId;
    this.setState('loading');
    try {
      const ctx = this.getCtx();
      if (!this.persistRequested) {
        this.persistRequested = true;
        void navigator.storage?.persist?.(); // EN-15
      }
      if (input.inPieces && ctx.sampleRate === 44100) {
        await this.loadInPieces(input, id);
        return;
      }
      const decoded = new Map<string, AudioBuffer>();
      const keep = new Set(input.tracks.map((t) => t.objectKey));
      const decodeSlot = limiter(this.opts.maxParallelDecodes ?? 4); // NFR-3: downloads do not wait for it
      await pool(input.tracks, PARALLEL_DOWNLOADS, async (t) => {
        const progress = (loadedBytes: number, fromCache: boolean) =>
          this.emit('loadprogress', { slot: t.slot, loadedBytes, totalBytes: t.bytes, fromCache });
        const { bytes, fromCache } = await loadAudioBytes(t.objectKey, t.url, (n) => progress(n, false), keep);
        progress(bytes.byteLength, fromCache);
        const buf = await decodeSlot(async () => (id === this.loadId ? ctx.decodeAudioData(bytes) : null));
        if (!buf || id !== this.loadId) return;
        decoded.set(t.slot, buf);
        this.emit('trackready', { slot: t.slot });
      });
      if (id !== this.loadId) return;

      this.setSong(input);
      for (const t of input.tracks) this.addChannel(t.slot, decoded.get(t.slot) ?? null);
      this.addChannel('CLICK', this.renderClickBuffer());
      this.addChannel('COUNT', null);

      this.countVoices ??= await this.loadCountVoices();
      if (id !== this.loadId) return;
      this.offset = 0;
      this.setState('ready');
    } catch (err) {
      if (id === this.loadId) {
        this.setState('error');
        this.emit('error', err);
      }
      throw err;
    }
  }

  private setSong(input: LoadInput) {
    this.durationSec = input.durationSec;
    this.tempoMap = input.tempoMap;
    this.tempoOffsetSec = input.tempoOffsetSec;
    this.timeline = createTimeline(input.tempoMap, input.tempoOffsetSec);
  }

  // EN-21: the buffers have their full length from the start and fill up, also while they play.
  private async loadInPieces(input: LoadInput, id: number) {
    const ctx = this.getCtx();
    mark(`in pieces, ${ctx.sampleRate} Hz, sound ${ctx.state}`);
    this.setSong(input);
    this.offset = input.startSec ?? 0;
    for (const t of input.tracks) {
      this.addChannel(t.slot, ctx.createBuffer(t.channels, Math.ceil(input.durationSec * ctx.sampleRate), ctx.sampleRate));
      this.missing.set(t.slot, () => true);
    }
    this.addChannel('CLICK', this.renderClickBuffer());
    this.addChannel('COUNT', null);

    const keep = new Set(input.tracks.map((t) => t.objectKey));
    let canStart = () => {};
    const enough = new Promise<void>((resolve) => {
      canStart = () => this.isLoaded(this.offset, START_AHEAD) && resolve();
    });
    const shift = decoderShift(ctx).catch(() => null);
    void shift.then((n) => mark(`decoder shift ${n}`));
    // Browsers open only six connections to the storage, so more files than that must take turns to all start early.
    const inTurn = input.tracks.length > PARALLEL_DOWNLOADS ? limiter(PARALLEL_DOWNLOADS) : undefined;
    const all = Promise.all(input.tracks.map((t) => this.fill(t, id, keep, shift, inTurn, () => canStart())));
    this.complete = all;
    clearInterval(this.watcher);
    this.watcher = setInterval(() => this.watch(), 100);
    if (this.countOpts.enabled) void this.loadCountVoices().then((v) => (this.countVoices ??= v));
    await Promise.race([all, enough]);
    if (id !== this.loadId) return;
    this.setState('ready');
    all.catch((err: unknown) => {
      if (id !== this.loadId) return;
      this.pause();
      this.setState('error');
      this.emit('error', err);
    });
  }

  private async fill(t: LoadInput['tracks'][number], id: number, keep: Set<string>, decoderShift: Promise<number | null>, inTurn: InTurn | undefined, onPiece: () => void) {
    const ctx = this.getCtx();
    const target = this.chans.get(t.slot)?.buffer as AudioBuffer;
    // samples [cut, end) of `piece` go to the sample `from` of the song
    const write = (piece: AudioBuffer, from: number, cut: number, end: number) => {
      const skip = Math.max(cut, cut - from);
      const at = from + skip - cut;
      const n = Math.min(end - skip, target.length - at);
      if (n <= 0) return;
      for (let c = 0; c < target.numberOfChannels; c++) {
        const samples = piece.getChannelData(Math.min(c, piece.numberOfChannels - 1));
        target.copyToChannel(samples.subarray(skip, skip + n), c, at);
      }
    };

    let data = new Uint8Array(0);
    let loaded = 0;
    let whole: ArrayBuffer | null = null;
    let wake = () => {};
    const download = loadAudioBytes(
      t.objectKey,
      t.url,
      (n, d) => {
        [loaded, data] = [n, d];
        this.emit('loadprogress', { slot: t.slot, loadedBytes: n, totalBytes: t.bytes, fromCache: false });
        wake();
      },
      keep,
      inTurn,
    ).then(({ bytes }) => void (whole = bytes));

    download.catch(() => {}); // awaited below, maybe only after a piece
    const shift = await decoderShift;
    let index = shift === null ? null : readIndex(data, 0);
    const done = new Set<number>();
    mark(`${t.slot} starts`);
    while (id === this.loadId) {
      index ??= index === null ? null : readIndex(data, loaded);
      if (index === null || (whole && !index)) {
        await download; // not a file that we can cut
        const buf = await ctx.decodeAudioData(whole as unknown as ArrayBuffer);
        mark(`${t.slot} decoded whole`);
        if (id !== this.loadId) return;
        write(buf, 0, 0, buf.length);
        break;
      }
      if (index) {
        const { offsets, skip } = index;
        const frames = offsets.length - 1;
        const count = Math.ceil(frames / PIECE);
        const pieceAt = (sec: number) => Math.floor((sec * ctx.sampleRate + skip) / (PIECE * FRAME));
        this.missing.set(t.slot, (sec) => pieceAt(sec) < count && !done.has(pieceAt(sec)));
        if (done.size === count) break;
        // the first piece from the playhead on that has arrived, else one before it
        const near = Math.min(count - 1, pieceAt(this.getPosition()));
        const end = (p: number) => Math.min(frames, (p + 1) * PIECE);
        const p = Array.from({ length: count }, (_, i) => (near + i) % count).find((i) => !done.has(i) && offsets[Math.min(frames, end(i) + POSTROLL)]! <= loaded);
        if (p !== undefined) {
          const t0 = performance.now();
          const buf = await ctx.decodeAudioData(cutFrames(data, index, p * PIECE - PREROLL, end(p) + POSTROLL));
          if (done.size === 0 || done.size === count - 1) mark(`${t.slot} piece ${done.size + 1}/${count}, ${Math.round(performance.now() - t0)} ms`);
          if (id !== this.loadId) return;
          const cut = PREROLL * FRAME - (shift ?? 0);
          const cutEnd = cut + (end(p) - p * PIECE) * FRAME;
          if (cut < 0 || cutEnd > buf.length) {
            mark(`${t.slot} piece does not fit: ${buf.length} samples, needs ${cut} to ${cutEnd}`);
            index = null; // take the whole file
            continue;
          }
          write(buf, p * PIECE * FRAME - skip, cut, cutEnd);
          done.add(p);
          onPiece();
          continue;
        }
        if (whole) throw new Error(`${t.slot}: the file is too short`);
      }
      await Promise.race([download, new Promise<void>((resolve) => (wake = resolve))]);
    }
    if (id !== this.loadId) return;
    this.missing.delete(t.slot);
    onPiece();
    this.emit('trackready', { slot: t.slot });
    await download;
  }

  // Holds the song when the playhead reaches audio that is not there yet, and goes on when it is.
  private watch() {
    if (this.state === 'playing') {
      if (this.waiting) {
        if (this.isLoaded(this.offset, START_AHEAD)) {
          this.waiting = false;
          this.startSongSources(this.now() + START_DELAY, this.offset);
        }
      } else if (!this.isLoaded(this.positionNoLatency(), 0.3) || !this.renewSlices()) {
        const pos = Math.min(this.durationSec, this.positionNoLatency());
        this.stopSources();
        this.offset = pos;
        this.waiting = true;
      }
    }
    if (this.missing.size === 0 && !this.waiting && !this.hasSlices()) clearInterval(this.watcher);
  }

  private hasSlices() {
    return [...this.chans.values()].some((c) => c.slice);
  }

  // Firefox takes the samples of a buffer when it starts to play, so it would not hear the later pieces. There a channel
  // that still fills plays a copy of what it has.
  private cutSlice(c: Chan, buffer: AudioBuffer, when: number, offset: number): { buffer: AudioBuffer; from: number } | null {
    const isMissing = this.missing.get(c.id);
    if (!isMissing || !navigator.userAgent.includes('Firefox')) return null;
    const loop = this.activeLoop();
    const start = loop?.startSec ?? offset;
    const end = Math.min(this.durationSec, loop?.endSec ?? offset + SLICE);
    const firstMissing = (sec: number) => {
      while (sec < end && !isMissing(sec)) sec += 0.1;
      return Math.min(end, sec - 0.1);
    };
    const whole = firstMissing(start) > end - 0.1 && !isMissing(end - 0.001);
    const until = whole && (loop || end === this.durationSec) ? Infinity : firstMissing(offset);
    c.slice = { startsAt: when, startSec: offset, until };

    const rate = buffer.sampleRate;
    const first = Math.min(buffer.length - 1, Math.floor(start * rate));
    const last = Math.min(buffer.length, Math.max(first + 1, Math.ceil(end * rate)));
    const part = (this.ctx as AudioContext).createBuffer(buffer.numberOfChannels, last - first, rate);
    for (let i = 0; i < buffer.numberOfChannels; i++) part.copyToChannel(buffer.getChannelData(i).subarray(first, last), i);
    return { buffer: part, from: first / rate };
  }

  // Swaps each slice for a newer one before it ends, and for the whole buffer when that is full. False = too late for one of them.
  private renewSlices(): boolean {
    for (const c of this.chans.values()) {
      if (!c.slice || this.now() < c.slice.startsAt) continue;
      const { startSec, until } = c.slice;
      const pos = this.positionNoLatency();
      const isMissing = this.missing.get(c.id);
      const wrapped = until !== Infinity && pos < startSec - 0.01; // the loop went back to a part that may be old
      const left = until - pos;
      if (isMissing && !wrapped && (left > SWAP_LEAD * 2 || isMissing(until + 0.2))) continue;
      if (wrapped || left < SWAP_LEAD + 0.2) return false;
      const old = c.source as AudioBufferSourceNode;
      const when = this.now() + SWAP_LEAD;
      this.startSource(c, when, this.rawPositionAt(when));
      old.onended = () => old.disconnect();
      old.stop(when);
      c.previous = old;
    }
    return true;
  }

  isWaiting() {
    return this.waiting;
  }

  isLoaded(sec: number, aheadSec: number): boolean {
    const end = Math.min(this.durationSec, sec + aheadSec);
    for (const isMissing of this.missing.values()) {
      for (let at = Math.min(sec, end); ; at = Math.min(end, at + 5)) {
        if (isMissing(at)) return false;
        if (at >= end) break;
      }
    }
    return true;
  }

  private async loadCountVoices() {
    const ctx = this.getCtx();
    const voices = new Map<number, Float32Array>();
    await Promise.all(
      Array.from({ length: 12 }, (_, i) => i + 1).map(async (n) => {
        try {
          const res = await fetch(`/count/${n}.m4a`);
          if (!res.ok) return;
          voices.set(n, (await ctx.decodeAudioData(await res.arrayBuffer())).getChannelData(0));
        } catch {
          // a missing or undecodable voice falls back to the click accent
        }
      }),
    );
    return voices;
  }

  private addChannel(id: ChannelId, buffer: AudioBuffer | null) {
    const ctx = this.getCtx();
    const fader = ctx.createGain();
    const gate = ctx.createGain();
    const pan = ctx.createStereoPanner();
    const analyser = ctx.createAnalyser();
    analyser.fftSize = 256;
    fader.connect(gate).connect(pan).connect(analyser).connect(this.master as GainNode);
    this.chans.set(id, {
      id,
      fader,
      gate,
      pan,
      analyser,
      levels: new Float32Array(analyser.fftSize),
      buffer,
      source: null,
      slice: null,
      previous: null,
      params: { gainDb: 0, pan: 0, mute: false, solo: false },
    });
  }

  private renderClickBuffer(): AudioBuffer {
    const ctx = this.getCtx();
    const frames = Math.round(this.durationSec * ctx.sampleRate);
    const beats = (this.timeline as TempoTimeline).beatsBetween(0, this.durationSec);
    const buf = ctx.createBuffer(1, frames, ctx.sampleRate);
    buf.copyToChannel(renderClick(beats, frames, ctx.sampleRate, this.accentsOnly), 0);
    return buf;
  }

  unload(): void {
    this.loadId++;
    this.stopSources();
    for (const c of this.chans.values()) {
      for (const n of [c.fader, c.gate, c.pan, c.analyser]) n.disconnect();
    }
    this.chans.clear();
    this.missing.clear();
    clearInterval(this.watcher);
    this.waiting = false;
    this.complete = Promise.resolve();
    this.timeline = null;
    this.tempoMap = null;
    this.offset = 0;
    this.setState('idle');
  }

  // ---- sources ----
  private activeLoop(): Loop | null {
    return this.loopEnabled ? this.loop : null;
  }

  // New source for a channel, wired and loop-configured; not started yet.
  private makeSource(c: Chan, buffer: AudioBuffer, from: number): AudioBufferSourceNode {
    const src = (this.ctx as AudioContext).createBufferSource();
    src.buffer = buffer;
    src.connect(c.fader);
    this.configureLoop(src, from);
    return src;
  }

  // `from`: the song time where the buffer of the source starts
  private configureLoop(src: AudioBufferSourceNode, from = 0) {
    const loop = this.activeLoop();
    if (loop) {
      src.loopStart = loop.startSec - from;
      src.loopEnd = loop.endSec - from;
    }
    src.loop = loop !== null;
  }

  private startSource(c: Chan, when: number, offset: number) {
    if (!c.buffer) return;
    c.slice = null;
    const { buffer, from } = this.cutSlice(c, c.buffer, when, offset) ?? { buffer: c.buffer, from: 0 };
    const src = this.makeSource(c, buffer, from);
    if (c.id === 'CLICK') {
      const gen = this.generation;
      src.onended = () => this.onSongEnded(gen);
    }
    src.start(when, offset - from);
    c.source = src;
  }

  private startSongSources(when: number, offset: number) {
    this.generation++;
    for (const c of this.chans.values()) this.startSource(c, when, offset);
    this.anchorOffset = offset;
    this.anchorCtxTime = when;
  }

  private stopSource(src: AudioBufferSourceNode | null) {
    if (!src) return;
    src.onended = null;
    try {
      src.stop();
    } catch {
      // already stopped
    }
    src.disconnect();
  }

  private stopSources() {
    this.generation++;
    if (this.countTimer) clearTimeout(this.countTimer);
    this.countTimer = null;
    this.stopSource(this.countSource);
    this.countSource = null;
    for (const c of this.chans.values()) {
      this.stopSource(c.source);
      this.stopSource(c.previous);
      c.source = c.previous = c.slice = null;
    }
  }

  // EN-9
  private onSongEnded(gen: number) {
    if (gen !== this.generation || this.state !== 'playing' || this.activeLoop()) return;
    this.stopSources();
    this.offset = this.durationSec;
    this.setState('paused');
    this.emit('ended');
  }

  // ---- transport ----
  private running() {
    return this.state === 'playing' || this.state === 'counting';
  }

  private rawPositionAt(ctxTime: number) {
    return foldPosition(this.anchorOffset + Math.max(0, ctxTime - this.anchorCtxTime), this.activeLoop());
  }

  async play(): Promise<void> {
    if (this.state === 'idle' || this.running()) return;
    const ctx = this.getCtx();
    const nav = navigator as NavigatorWithAudioSession;
    if (nav.audioSession) nav.audioSession.type = 'playback'; // EN-10
    mark(`play, sound ${ctx.state}`);
    await ctx.resume(); // also while the song loads: iOS unlocks the sound only inside a tap
    if (this.state !== 'ready' && this.state !== 'paused') return;
    mark('sound unlocked');

    let position = this.offset >= this.durationSec ? 0 : this.offset;
    const loop = this.activeLoop();
    if (loop && (position < loop.startSec || position >= loop.endSec)) position = loop.startSec;
    if (!this.isLoaded(position, START_AHEAD)) {
      this.offset = position;
      this.waiting = true;
      this.setState('playing');
      return;
    }

    const t0 = ctx.currentTime + START_DELAY;
    if (this.countOpts.enabled && this.timeline) {
      const plan = countPlan(this.timeline, position, this.countOpts.bars);
      const tSong = t0 + plan.countDurSec;
      const countChan = this.chans.get('COUNT') as Chan;
      const buf = ctx.createBuffer(1, Math.round(plan.countDurSec * ctx.sampleRate), ctx.sampleRate);
      buf.copyToChannel(renderCount(plan, ctx.sampleRate, this.countVoices ?? new Map()), 0);
      const src = ctx.createBufferSource();
      src.buffer = buf;
      src.connect(countChan.fader);
      src.start(t0);
      this.countSource = src;
      this.startSongSources(tSong, plan.songStartSec);
      this.setState('counting');
      const gen = this.generation;
      this.countTimer = setTimeout(() => {
        if (gen === this.generation && this.state === 'counting') this.setState('playing');
      }, (tSong - ctx.currentTime) * 1000);
    } else {
      this.startSongSources(t0, position);
      this.setState('playing');
    }
  }

  getPosition(): number {
    if (!this.running() || !this.ctx || this.waiting) return this.offset;
    const latency = this.ctx.outputLatency || 0;
    return Math.min(this.durationSec, Math.max(0, this.rawPositionAt(this.ctx.currentTime) - latency));
  }

  private positionNoLatency() {
    return this.running() && this.ctx && !this.waiting ? this.rawPositionAt(this.ctx.currentTime) : this.offset;
  }

  pause(): void {
    if (!this.running()) return;
    const pos = Math.min(this.durationSec, this.positionNoLatency());
    this.stopSources();
    this.waiting = false;
    this.offset = pos;
    this.setState('paused');
  }

  stop(): void {
    this.pause();
    if (this.state === 'idle' || this.state === 'loading' || this.state === 'error') return;
    this.offset = this.activeLoop()?.startSec ?? 0;
  }

  seek(sec: number): void {
    const to = Math.min(this.durationSec, Math.max(0, sec));
    if (!this.running()) {
      this.offset = to;
      return;
    }
    this.stopSources();
    this.offset = to;
    this.waiting = !this.isLoaded(to, START_AHEAD);
    if (!this.waiting) this.startSongSources(this.now() + START_DELAY, to);
    this.setState('playing');
  }

  // EN-7, EN-8: rebase instead of restart. `p` is the position under the OLD loop settings,
  // i.e. where the running sources really are; it must be read before the loop state changes.
  private currentRaw(): number | null {
    if (this.waiting) return this.offset;
    return this.state === 'playing' && this.ctx ? this.rawPositionAt(this.ctx.currentTime) : null;
  }

  private applyLoopChange(p: number | null) {
    if (!this.running() || !this.ctx) return;
    if (p === null) {
      // counting: sources have not started yet, so only their loop settings change
      for (const c of this.chans.values()) {
        if (c.slice) {
          this.stopSource(c.source);
          this.startSource(c, this.anchorCtxTime, this.anchorOffset);
        } else if (c.source) this.configureLoop(c.source);
      }
      return;
    }
    const loop = this.activeLoop();
    if (loop && (p < loop.startSec || p >= loop.endSec)) {
      this.seek(loop.startSec);
      return;
    }
    if (this.hasSlices()) {
      this.seek(p); // ponytail: a slice may not hold the new loop, so all start again: a short gap, only in Firefox while a song loads
      return;
    }
    for (const c of this.chans.values()) if (c.source) this.configureLoop(c.source);
    this.anchorOffset = p;
    this.anchorCtxTime = this.ctx.currentTime;
  }

  setLoop(region: Loop | null): void {
    const p = this.currentRaw();
    this.loop = region;
    if (this.loopEnabled) this.applyLoopChange(p);
  }

  setLoopEnabled(on: boolean): void {
    if (on === this.loopEnabled) return;
    const p = this.currentRaw();
    this.loopEnabled = on;
    this.applyLoopChange(p);
  }

  // ---- mix ----
  private updateChannel(id: ChannelId, p: Partial<ChannelParams>) {
    const c = this.chans.get(id);
    if (!c) return;
    Object.assign(c.params, p);
    if (p.gainDb !== undefined) this.ramp(c.fader.gain, dbToGain(p.gainDb));
    if (p.pan !== undefined) this.ramp(c.pan.pan, p.pan);
  }

  private applyGates() {
    const params: Partial<Record<ChannelId, ChannelParams>> = {};
    for (const c of this.chans.values()) params[c.id] = c.params;
    const g = gates(params);
    for (const c of this.chans.values()) this.ramp(c.gate.gain, g[c.id] ?? 1);
  }

  setChannel(id: ChannelId, p: Partial<ChannelParams>): void {
    this.updateChannel(id, p);
    this.applyGates();
  }

  setMaster(gainDb: number): void {
    this.masterDb = gainDb;
    if (this.master) this.ramp(this.master.gain, dbToGain(gainDb));
  }

  applyMix(state: MixStateV1): void {
    for (const [slot, p] of Object.entries(state.tracks)) this.updateChannel(slot as ChannelId, p);
    const { click, count } = state;
    this.updateChannel('CLICK', { gainDb: click.gainDb, pan: click.pan, mute: click.mute });
    this.updateChannel('COUNT', { gainDb: count.gainDb, pan: count.pan, mute: count.mute });
    this.applyGates();
    this.setClickOptions({ accentsOnly: click.accentsOnly });
    this.setCountIn({ enabled: count.enabled, bars: count.bars });
    this.setMaster(state.masterGainDb);
  }

  setClickOptions(p: { accentsOnly?: boolean; tempoOffsetSec?: number }): void {
    const changed =
      (p.accentsOnly !== undefined && p.accentsOnly !== this.accentsOnly) ||
      (p.tempoOffsetSec !== undefined && p.tempoOffsetSec !== this.tempoOffsetSec);
    if (!changed) return; // re-rendering the click is costly on long songs
    if (p.accentsOnly !== undefined) this.accentsOnly = p.accentsOnly;
    if (p.tempoOffsetSec !== undefined && p.tempoOffsetSec !== this.tempoOffsetSec) {
      this.tempoOffsetSec = p.tempoOffsetSec;
      if (this.tempoMap) this.timeline = createTimeline(this.tempoMap, this.tempoOffsetSec);
    }
    const click = this.chans.get('CLICK');
    if (!click || !this.timeline || !this.ctx) return;
    click.buffer = this.renderClickBuffer();
    if (!this.running() || this.waiting) return;
    // EN-13: replace only the click source
    this.stopSource(click.source);
    if (this.state === 'playing') {
      const when = this.now() + 0.02;
      this.startSource(click, when, this.rawPositionAt(when));
    } else {
      this.startSource(click, this.anchorCtxTime, this.anchorOffset); // still in the count: keep the scheduled start
    }
  }

  setCountIn(p: { enabled?: boolean; bars?: 1 | 2 }): void {
    if (p.enabled !== undefined) this.countOpts.enabled = p.enabled;
    if (p.bars !== undefined) this.countOpts.bars = p.bars;
  }

  getMasterAnalysis() {
    return this.readMaster?.() ?? null;
  }

  getLevels(): Partial<Record<ChannelId, number>> {
    const out: Partial<Record<ChannelId, number>> = {};
    for (const c of this.chans.values()) {
      c.analyser.getFloatTimeDomainData(c.levels);
      let peak = 0;
      for (const v of c.levels) peak = Math.max(peak, Math.abs(v));
      out[c.id] = peak;
    }
    return out;
  }

  // EN-19, EN-20, DL-2, DL-3
  async renderMix(o: {
    includeClick: boolean;
    range?: { startSec: number; endSec: number };
    signal?: AbortSignal;
    onProgress?: (f: number) => void;
  }): Promise<Blob> {
    if (this.chans.size === 0) throw new Error('renderMix: no song loaded');
    const { signal, onProgress } = o;
    const abortError = () => new DOMException('Aborted', 'AbortError');
    if (signal?.aborted) throw abortError();
    // EN-21: a file with all the audio, also when the song still loads
    await Promise.race([this.complete, new Promise((_, reject) => signal?.addEventListener('abort', () => reject(abortError()), { once: true }))]);

    const start = Math.min(this.durationSec, Math.max(0, o.range?.startSec ?? 0));
    const end = Math.min(this.durationSec, Math.max(start, o.range?.endSec ?? this.durationSec));
    const duration = end - start;
    const offline = new OfflineAudioContext(2, Math.round(duration * 44100), 44100);

    const master = offline.createGain();
    master.gain.value = dbToGain(this.masterDb);
    master.connect(offline.destination);
    const params: Partial<Record<ChannelId, ChannelParams>> = {};
    for (const c of this.chans.values()) params[c.id] = c.params;
    // DL-3: "Include click" is the user's explicit choice for the file, even when the click is muted live
    if (o.includeClick && params.CLICK) params.CLICK = { ...params.CLICK, mute: false };
    const g = gates(params);
    for (const c of this.chans.values()) {
      if (c.id === 'COUNT' || !c.buffer || (c.id === 'CLICK' && !o.includeClick)) continue;
      const fader = offline.createGain();
      fader.gain.value = dbToGain(c.params.gainDb);
      const gate = offline.createGain();
      gate.gain.value = g[c.id] ?? 1;
      const pan = offline.createStereoPanner();
      pan.pan.value = c.params.pan;
      fader.connect(gate).connect(pan).connect(master);
      const src = offline.createBufferSource();
      src.buffer = c.buffer;
      src.connect(fader);
      src.start(0, start, duration);
    }

    if (typeof offline.suspend === 'function') {
      for (let t = 10; t < duration; t += 10) {
        void offline.suspend(t).then(() => {
          onProgress?.(t / duration);
          return offline.resume();
        });
      }
    }
    const rendered = await offline.startRendering();
    if (signal?.aborted) throw abortError();

    const channels = [rendered.getChannelData(0).slice(), rendered.getChannelData(1).slice()];
    const worker = new Worker(new URL('./wav.worker.ts', import.meta.url), { type: 'module' });
    let onAbort: (() => void) | undefined;
    try {
      const wav = await new Promise<ArrayBuffer>((resolve, reject) => {
        onAbort = () => reject(abortError());
        signal?.addEventListener('abort', onAbort);
        worker.onmessage = (e: MessageEvent<ArrayBuffer>) => resolve(e.data);
        worker.onerror = (e) => reject(new Error(e.message || 'wav worker failed'));
        worker.postMessage({ channels, sampleRate: 44100 }, channels.map((c) => c.buffer));
      });
      if (signal?.aborted) throw abortError();
      onProgress?.(1);
      return new Blob([wav], { type: 'audio/wav' });
    } finally {
      if (onAbort) signal?.removeEventListener('abort', onAbort);
      worker.terminate();
    }
  }
}

export function createEngine(opts: { sampleRate?: number; maxParallelDecodes?: number } = {}): Engine {
  return new EngineImpl(opts);
}
