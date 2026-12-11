import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';
import type { TempoMap } from '@stemroom/shared';
import { createTimeline, midiToTempoMap } from '@stemroom/tempo';
import type { ChannelId, ChannelParams } from './index.ts';
import { bestLag, countPlan, dbToGain, estimateDecodedBytes, foldPosition, gates, renderClick, renderCount } from './pure.ts';

const dir = fileURLToPath(new URL('../../../fixtures/out/fixture-song/', import.meta.url));
const fixtureMap = midiToTempoMap(new Uint8Array(readFileSync(dir + 'tempo.mid')), 30);
const expected = JSON.parse(readFileSync(dir + 'expected.json', 'utf8')) as {
  beats: { sec: number; sample: number; isDownbeat: boolean }[];
};

const p = (o: Partial<ChannelParams> = {}): ChannelParams => ({ gainDb: 0, pan: 0, mute: false, solo: false, ...o });
const ids: ChannelId[] = ['LV', 'KEYS', 'BASS', 'DRUMS', 'CLICK', 'COUNT'];
const mk = (o: Partial<Record<ChannelId, Partial<ChannelParams>>>) =>
  gates(Object.fromEntries(ids.map((id) => [id, p(o[id])])) as Record<ChannelId, ChannelParams>);

describe('mix', () => {
  it('MIX-2/MIX-3 gate truth table', () => {
    expect(Object.values(mk({}))).toEqual([1, 1, 1, 1, 1, 1]);
    expect(mk({ KEYS: { solo: true } })).toEqual({ LV: 0, KEYS: 1, BASS: 0, DRUMS: 0, CLICK: 1, COUNT: 1 });
    expect(mk({ KEYS: { solo: true, mute: true } })).toEqual({ LV: 0, KEYS: 0, BASS: 0, DRUMS: 0, CLICK: 1, COUNT: 1 });
    expect(mk({ CLICK: { mute: true } }).CLICK).toBe(0);
    expect(Object.values(mk({ CLICK: { solo: true } }))).toEqual([1, 1, 1, 1, 1, 1]);
  });

  it('MIX-1 dbToGain', () => {
    expect(dbToGain(null)).toBe(0);
    expect(dbToGain(0)).toBe(1);
    expect(dbToGain(6)).toBeCloseTo(1.995, 3);
    expect(dbToGain(-60)).toBeCloseTo(0.001, 6);
  });
});

describe('loop', () => {
  it('LP-3 foldPosition', () => {
    const loop = { startSec: 10, endSec: 20 };
    expect(foldPosition(5, loop)).toBe(5);
    expect(foldPosition(15, loop)).toBe(15);
    expect(foldPosition(20, loop)).toBe(10);
    expect(foldPosition(23, loop)).toBe(13);
    expect(foldPosition(47.5, loop)).toBeCloseTo(17.5, 9);
    expect(foldPosition(47.5, null)).toBe(47.5);
  });
});

describe('click', () => {
  const sr = 44100;
  const burst = Math.round(0.025 * sr);
  const tl = createTimeline(fixtureMap, 0);
  const frames = 30 * sr;
  const beats = tl.beatsBetween(0, 30);

  it('CLK-2/CLK-4 (T-AUD-3) click lands on the expected beat samples', () => {
    expect(beats.length).toBe(expected.beats.length);
    const buf = renderClick(beats, frames, sr, false);
    for (const b of expected.beats) {
      if (b.sample > 0) expect(buf[b.sample - 1]).toBe(0);
      let peak = 0;
      let first = -1;
      for (let i = 0; i < burst && b.sample + i < frames; i++) {
        const v = Math.abs(buf[b.sample + i] ?? 0);
        peak = Math.max(peak, v);
        if (first < 0 && v > 0.01) first = i;
      }
      // the exponential decay lowers the true peak slightly below the nominal 0.8 / 0.5
      expect(Math.abs(peak - (b.isDownbeat ? 0.8 : 0.5))).toBeLessThanOrEqual(0.03);
      expect(first).toBeGreaterThanOrEqual(0);
      expect(first).toBeLessThanOrEqual(3);
    }
  });

  it('CLK-5 accentsOnly leaves only downbeat onsets', () => {
    const buf = renderClick(beats, frames, sr, true);
    for (const b of expected.beats) {
      let peak = 0;
      for (let i = 0; i < burst && b.sample + i < frames; i++) peak = Math.max(peak, Math.abs(buf[b.sample + i] ?? 0));
      if (b.isDownbeat) expect(peak).toBeGreaterThan(0.7);
      else expect(peak).toBe(0);
    }
  });
});

describe('count', () => {
  const hand: TempoMap = {
    v: 1,
    ppq: 480,
    tempos: [{ tick: 0, bpm: 120 }],
    timeSignatures: [{ tick: 0, num: 4, den: 4 }],
    markers: [],
    endTick: 480 * 4 * 50,
  };

  it('CNT-1/CNT-2 (T-AUD-6) hand map: durations and beat times', () => {
    const tl = createTimeline(hand, 0);
    const one = countPlan(tl, 0, 1);
    expect(one.countDurSec).toBeCloseTo(2, 9);
    expect(one.beats.map((b) => b.atSec)).toEqual([0, 0.5, 1, 1.5]);
    const two = countPlan(tl, 0, 2);
    expect(two.countDurSec).toBeCloseTo(4, 9);
    expect(two.beats.map((b) => b.n)).toEqual([1, 2, 3, 4, 1, 2, 3, 4]);
    expect(two.beats.map((b) => b.accent)).toEqual([true, false, false, false, true, false, false, false]);
    expect(renderCount(one, 44100, new Map()).length).toBe(88200);
  });

  it('CNT-1/CNT-2 (T-AUD-6) fixture map: snaps to bar start, follows meter', () => {
    const tl = createTimeline(fixtureMap, 0);
    expect(countPlan(tl, 18, 1).songStartSec).toBe(tl.barStartSec(9));
    const plan = countPlan(tl, 14, 1); // inside the 3/4 bar 7
    expect(plan.songStartSec).toBe(tl.barStartSec(7));
    expect(plan.beats).toHaveLength(3);
    expect(plan.beats[1]?.atSec).toBeCloseTo(0.5, 9);
  });

  it('CNT-3 a voice replaces the click for its number and is truncated at the end', () => {
    const tl = createTimeline(hand, 0);
    const out = renderCount(countPlan(tl, 0, 1), 1000, new Map([[4, new Float32Array(1000).fill(0.25)]]));
    expect(out.length).toBe(2000);
    expect(out[1500]).toBe(0.25);
    expect(out[1999]).toBe(0.25);
    expect(out[0]).toBe(0); // accent click sample 0
  });

  it('CNT-5 before bar 1: no snapping, meter of bar 1', () => {
    const tl = createTimeline(fixtureMap, 2.0);
    const plan = countPlan(tl, 0.5, 1);
    expect(plan.songStartSec).toBe(0.5);
    expect(plan.countDurSec).toBeCloseTo(4 * 0.6, 9);
  });
});

describe('memory', () => {
  it('EN-18 estimateDecodedBytes', () => {
    const t = { objectKey: 'k', url: 'u', bytes: 1 };
    const tracks = [
      { slot: 'LV' as const, channels: 1 as const, durationSec: 60, ...t },
      { slot: 'KEYS' as const, channels: 2 as const, durationSec: 60, ...t },
    ];
    expect(estimateDecodedBytes({ tracks, durationSec: 60 })).toBe((60 * 1 + 60 * 2 + 60 * 1) * 44100 * 4);
  });
});

describe('SP-1', () => {
  it('SP-1 bestLag', () => {
    let seed = 12345;
    const rand = () => ((seed = (seed * 1664525 + 1013904223) >>> 0) / 2 ** 32) * 2 - 1;
    const ref = Float32Array.from({ length: 4000 }, rand);
    const shift = (n: number) => {
      const out = new Float32Array(ref.length);
      for (let i = 0; i < ref.length; i++) out[i] = ref[i - n] ?? 0;
      return out;
    };
    expect(bestLag(ref, shift(37), 100)).toBe(37);
    expect(bestLag(ref, shift(-12), 100)).toBe(-12);
    expect(bestLag(ref, shift(0), 100)).toBe(0);
  });
});
