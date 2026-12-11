import type { Beat, TempoTimeline } from '@stemroom/tempo';
import type { ChannelId, ChannelParams, LoadInput } from './index.ts';

const isAux = (id: ChannelId) => id === 'CLICK' || id === 'COUNT';

export function dbToGain(db: number | null): number {
  return db === null ? 0 : 10 ** (db / 20);
}

// MIX-2 for audio tracks; MIX-3: CLICK and COUNT ignore solo (and never count as soloed).
export function gates(channels: Partial<Record<ChannelId, ChannelParams>>): Partial<Record<ChannelId, 0 | 1>> {
  const entries = Object.entries(channels) as [ChannelId, ChannelParams][];
  const anySolo = entries.some(([id, p]) => !isAux(id) && p.solo);
  const out: Partial<Record<ChannelId, 0 | 1>> = {};
  for (const [id, p] of entries) out[id] = !p.mute && (isAux(id) || !anySolo || p.solo) ? 1 : 0;
  return out;
}

export function foldPosition(raw: number, loop: { startSec: number; endSec: number } | null): number {
  if (loop && raw >= loop.endSec) return loop.startSec + ((raw - loop.startSec) % (loop.endSec - loop.startSec));
  return raw;
}

const BURST_SEC = 0.025;

// EN-12: sum a decaying sine burst at each beat.
export function renderClick(beats: Beat[], lengthFrames: number, sampleRate: number, accentsOnly: boolean) {
  const out = new Float32Array(lengthFrames);
  const burst = Math.round(BURST_SEC * sampleRate);
  for (const beat of beats) {
    if (beat.sec < 0 || (accentsOnly && !beat.isDownbeat)) continue;
    const start = Math.round(beat.sec * sampleRate);
    const freq = beat.isDownbeat ? 1600 : 1000;
    const peak = beat.isDownbeat ? 0.8 : 0.5;
    for (let i = 0; i < burst; i++) {
      const at = start + i;
      if (at < 0 || at >= lengthFrames) continue;
      const t = i / sampleRate;
      out[at] = (out[at] ?? 0) + peak * Math.sin(2 * Math.PI * freq * t) * Math.exp(-t / 0.005);
    }
  }
  return out;
}

export type CountPlan = {
  songStartSec: number;
  countDurSec: number;
  beats: { atSec: number; n: number; accent: boolean }[];
};

// CNT-2 / CNT-5
export function countPlan(tl: TempoTimeline, playheadSec: number, bars: 1 | 2): CountPlan {
  const bar1Sec = tl.barStartSec(1);
  let songStartSec: number;
  let meter: ReturnType<TempoTimeline['meterAt']>;
  if (playheadSec >= bar1Sec) {
    songStartSec = tl.barStartSec(tl.barBeatAt(playheadSec).bar);
    meter = tl.meterAt(songStartSec);
  } else {
    songStartSec = Math.max(0, playheadSec);
    meter = tl.meterAt(bar1Sec);
  }
  const beatLen = ((60 / meter.bpm) * 4) / meter.den;
  const beats = Array.from({ length: bars * meter.num }, (_, k) => {
    const n = (k % meter.num) + 1;
    return { atSec: k * beatLen, n, accent: n === 1 };
  });
  return { songStartSec, countDurSec: bars * meter.num * beatLen, beats };
}

export function renderCount(plan: CountPlan, sampleRate: number, voices: Map<number, Float32Array>) {
  const out = new Float32Array(Math.round(plan.countDurSec * sampleRate));
  const fallback = renderClick(
    [{ sec: 0, bar: 1, beat: 1, isDownbeat: true }],
    Math.round(BURST_SEC * sampleRate),
    sampleRate,
    false,
  );
  for (const b of plan.beats) {
    const voice = voices.get(b.n) ?? fallback;
    const start = Math.round(b.atSec * sampleRate);
    for (let i = 0; i < voice.length && start + i < out.length; i++) out[start + i] = (out[start + i] ?? 0) + (voice[i] ?? 0);
  }
  return out;
}

// EN-18
export function estimateDecodedBytes(input: Pick<LoadInput, 'tracks' | 'durationSec'>): number {
  const tracks = input.tracks.reduce((sum, t) => sum + t.durationSec * t.channels * 44100 * 4, 0);
  return tracks + input.durationSec * 1 * 44100 * 4;
}

// SP-1: integer lag L in [-maxLag, maxLag] maximizing sum(reference[i] * signal[i + L]).
// Positive lag = the signal is late relative to the reference.
export function bestLag(reference: Float32Array, signal: Float32Array, maxLag: number): number {
  let best = 0;
  let bestScore = -Infinity;
  for (let lag = -maxLag; lag <= maxLag; lag++) {
    const from = Math.max(0, -lag);
    const to = Math.min(reference.length, signal.length - lag);
    let score = 0;
    for (let i = from; i < to; i++) score += (reference[i] as number) * (signal[i + lag] as number);
    if (score > bestScore) {
      bestScore = score;
      best = lag;
    }
  }
  return best;
}
