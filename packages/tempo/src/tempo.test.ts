import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import tonejsMidi from '@tonejs/midi';

const { Midi } = tonejsMidi; // CJS package: a default import works in node, vitest and Next
import { describe, expect, it } from 'vitest';
import type { TempoMap } from '@stemroom/shared';
import { createTimeline, midiToTempoMap } from './index.ts';

const dir = fileURLToPath(new URL('../../../fixtures/out/fixture-song/', import.meta.url));
const midi = new Uint8Array(readFileSync(dir + 'tempo.mid'));
const expected = JSON.parse(readFileSync(dir + 'expected.json', 'utf8')) as {
  endTick: number;
  bars: { bar: number; startSec: number; num: number; den: number; bpm: number }[];
  beats: { sec: number; bar: number; beat: number; isDownbeat: boolean }[];
};
const map = midiToTempoMap(midi, 30);

describe('tempo', () => {
  it('TM-1 reads ppq, tempos, time signatures, markers and endTick from the fixture MIDI', () => {
    expect(map.ppq).toBe(480);
    expect(map.tempos).toEqual([
      { tick: 0, bpm: 100 },
      { tick: 7680, bpm: 120 },
    ]);
    expect(map.timeSignatures).toEqual([
      { tick: 0, num: 4, den: 4 },
      { tick: 11520, num: 3, den: 4 },
      { tick: 12960, num: 4, den: 4 },
    ]);
    expect(map.markers).toEqual([
      { tick: 0, name: 'Intro' },
      { tick: 7680, name: 'Verse' },
    ]);
    expect(map.endTick).toBe(27264);
  });

  it('TM-2 defaults to 120 BPM and 4/4 at tick 0 when the file has no such events', () => {
    const m = new Midi();
    m.addTrack().addNote({ midi: 60, time: 0, duration: 1 });
    const result = midiToTempoMap(m.toArray(), 10);
    expect(result.tempos).toEqual([{ tick: 0, bpm: 120 }]);
    expect(result.timeSignatures).toEqual([{ tick: 0, num: 4, den: 4 }]);
  });

  it('TM-3 beats: beatsBetween(0, 30) matches expected.json', () => {
    const beats = createTimeline(map).beatsBetween(0, 30);
    expect(beats).toHaveLength(expected.beats.length);
    beats.forEach((b, i) => {
      const e = expected.beats[i]!;
      expect(Math.abs(b.sec - e.sec)).toBeLessThan(1e-9);
      expect(b.bar).toBe(e.bar);
      expect(b.beat).toBe(e.beat);
      expect(b.isDownbeat).toBe(e.isDownbeat);
    });
  });

  it('TM-3 bars: barStartSec, barBeatAt and meterAt match expected.json', () => {
    const tl = createTimeline(map);
    for (const e of expected.bars) {
      expect(Math.abs(tl.barStartSec(e.bar) - e.startSec)).toBeLessThan(1e-9);
      expect(tl.barBeatAt(e.startSec)).toEqual({ bar: e.bar, beat: 1, beatFraction: 0 });
      expect(tl.meterAt(e.startSec + 0.01)).toEqual({ bpm: e.bpm, num: e.num, den: e.den });
    }
  });

  it('TM-3 roundtrip: tickAt(secondsAt(t)) = t', () => {
    const tl = createTimeline(map);
    for (let t = 0; t <= 27264; t += 37) expect(Math.abs(tl.tickAt(tl.secondsAt(t)) - t)).toBeLessThan(1e-6);
  });

  it('TM-3 offset: every time shifts by the offset', () => {
    const beats = createTimeline(map, 0.25).beatsBetween(0.25, 30.25);
    expect(beats).toHaveLength(expected.beats.length);
    beats.forEach((b, i) => expect(Math.abs(b.sec - (expected.beats[i]!.sec + 0.25))).toBeLessThan(1e-9));
    expect(createTimeline(map, 0.25).barStartSec(5)).toBeCloseTo(9.85, 9);
  });

  it('TM-3 pickup (CNT-5): song time before MIDI tick 0 falls in bar 0', () => {
    const tl = createTimeline(map, 2.0);
    const bb = tl.barBeatAt(1.0); // MIDI -1.0 s = tick -800 at 100 BPM, bar 0 is ticks -1920..0
    expect(bb.bar).toBe(0);
    expect(bb.beat).toBe(3);
    expect(bb.beatFraction).toBeCloseTo(1 / 3, 9);
    expect(tl.barStartSec(0)).toBeCloseTo(2.0 - 2.4, 9);
  });

  it('CLK-2 6/8: beats are eighth notes, downbeat every 6', () => {
    const sixEight: TempoMap = {
      v: 1,
      ppq: 480,
      tempos: [{ tick: 0, bpm: 120 }],
      timeSignatures: [{ tick: 0, num: 6, den: 8 }],
      markers: [],
      endTick: 10000,
    };
    const beats = createTimeline(sixEight).beatsBetween(0, 3);
    expect(beats).toHaveLength(12);
    beats.forEach((b, i) => {
      expect(b.sec).toBeCloseTo(i * 0.25, 9);
      expect(b.isDownbeat).toBe(i === 0 || i === 6);
    });
  });

  it('TR-5 markers are converted to seconds', () => {
    const markers = createTimeline(map).markers();
    expect(markers).toHaveLength(2);
    expect(markers[0]).toEqual({ sec: 0, name: 'Intro' });
    expect(markers[1]!.name).toBe('Verse');
    expect(markers[1]!.sec).toBeCloseTo(9.6, 9);
  });
});
