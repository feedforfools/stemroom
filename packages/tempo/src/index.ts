import type { TempoMap } from '@stemroom/shared';

export type BarBeat = { bar: number; beat: number; beatFraction: number };
export type Beat = { sec: number; bar: number; beat: number; isDownbeat: boolean };
export type TempoTimeline = {
  secondsAt(tick: number): number; // song seconds = offsetSec + MIDI seconds
  tickAt(sec: number): number; // inverse of secondsAt, fractional ticks allowed
  barBeatAt(sec: number): BarBeat;
  barStartSec(bar: number): number;
  beatsBetween(fromSec: number, toSec: number): Beat[]; // fromSec <= sec < toSec, in order
  meterAt(sec: number): { bpm: number; num: number; den: number };
  markers(): { sec: number; name: string }[];
};

const EPS = 1e-6; // tick tolerance for float error at beat/bar boundaries

type TempoSeg = { tick: number; sec: number; bpm: number };
type SigSeg = { tick: number; bar: number; num: number; den: number; ticksPerBeat: number; ticksPerBar: number };

// Last segment starting at or before the key; the first segment if there is none (extrapolates backwards).
function pick<T>(segs: T[], at: (s: T) => number, key: number): T {
  let found = segs[0] as T;
  for (const s of segs) {
    if (at(s) <= key) found = s;
    else break;
  }
  return found;
}

export function createTimeline(map: TempoMap, offsetSec = 0): TempoTimeline {
  const { ppq } = map;
  const secPerTick = (bpm: number) => 60 / (bpm * ppq);

  const tempos: TempoSeg[] = [];
  for (const t of map.tempos) {
    const prev = tempos[tempos.length - 1];
    tempos.push({ tick: t.tick, bpm: t.bpm, sec: prev ? prev.sec + (t.tick - prev.tick) * secPerTick(prev.bpm) : 0 });
  }

  const sigs: SigSeg[] = [];
  for (const s of map.timeSignatures) {
    const ticksPerBeat = (ppq * 4) / s.den;
    const ticksPerBar = s.num * ticksPerBeat;
    const prev = sigs[sigs.length - 1];
    // A time signature always starts a new bar, so an incomplete previous bar still counts as a bar.
    const bar = prev ? prev.bar + Math.ceil((s.tick - prev.tick) / prev.ticksPerBar - 1e-9) : 1;
    sigs.push({ tick: s.tick, bar, num: s.num, den: s.den, ticksPerBeat, ticksPerBar });
  }

  const tempoAtTick = (tick: number) => pick(tempos, (s) => s.tick, tick + EPS);
  const sigAtTick = (tick: number) => pick(sigs, (s) => s.tick, tick + EPS);

  const secondsAt = (tick: number) => {
    const seg = pick(tempos, (s) => s.tick, tick);
    return offsetSec + seg.sec + (tick - seg.tick) * secPerTick(seg.bpm);
  };
  const tickAt = (sec: number) => {
    const midiSec = sec - offsetSec;
    const seg = pick(tempos, (s) => s.sec, midiSec);
    return seg.tick + (midiSec - seg.sec) / secPerTick(seg.bpm);
  };
  const sigForBar = (bar: number) => pick(sigs, (s) => s.bar, bar);
  const barStartTick = (bar: number) => {
    const seg = sigForBar(bar);
    return seg.tick + (bar - seg.bar) * seg.ticksPerBar;
  };

  const barBeatAt = (sec: number): BarBeat => {
    const tick = tickAt(sec);
    const seg = sigAtTick(tick);
    const r = tick - seg.tick + EPS;
    const barOffset = Math.floor(r / seg.ticksPerBar);
    const inBar = r - barOffset * seg.ticksPerBar;
    const beatIdx = Math.floor(inBar / seg.ticksPerBeat);
    const rem = inBar - beatIdx * seg.ticksPerBeat;
    return {
      bar: seg.bar + barOffset,
      beat: beatIdx + 1,
      beatFraction: rem < 2 * EPS ? 0 : (rem - EPS) / seg.ticksPerBeat,
    };
  };

  return {
    secondsAt,
    tickAt,
    barBeatAt,
    barStartSec: (bar) => secondsAt(barStartTick(bar)),
    beatsBetween(fromSec, toSec) {
      const beats: Beat[] = [];
      if (!Number.isFinite(fromSec) || !Number.isFinite(toSec)) return beats; // the walk below would never end
      for (let bar = barBeatAt(fromSec).bar; ; bar++) {
        const seg = sigForBar(bar);
        const next = sigs.find((s) => s.bar > seg.bar);
        const barTick = barStartTick(bar);
        for (let b = 0; b < seg.num; b++) {
          const tick = barTick + b * seg.ticksPerBeat;
          if (next && tick >= next.tick - EPS) break; // bar cut short by the next time signature
          const sec = secondsAt(tick);
          if (sec >= toSec) return beats;
          if (sec >= fromSec) beats.push({ sec, bar, beat: b + 1, isDownbeat: b === 0 });
        }
      }
    },
    meterAt(sec) {
      const tick = tickAt(sec);
      const { num, den } = sigAtTick(tick);
      return { bpm: tempoAtTick(tick).bpm, num, den };
    },
    markers: () => map.markers.map((m) => ({ sec: secondsAt(m.tick), name: m.name })),
  };
}

export { midiNotes, midiToTempoMap } from './midi.ts';
export type { TempoMap } from '@stemroom/shared';
