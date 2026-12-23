import { describe, expect, it } from 'vitest';
import { assignSlots, computePeaks, mixCues, parseFolderName, parsePeakLevelDb, SongYaml } from './lib.ts';

describe('SongYaml', () => {
  it('needs only a stems list, and is offline by default', () => {
    expect(SongYaml.parse({ stems: ['Bass'] })).toEqual({ online: false, stems: ['Bass'] });
  });
  it('rejects unknown keys, no stems, a stem listed twice and names that cannot be files', () => {
    for (const bad of [{ stems: ['Bass'], extra: 1 }, {}, { stems: [] }, { stems: ['Bass', 'bass'] }, { stems: ['a/b'] }]) {
      expect(SongYaml.safeParse(bad).success).toBe(false);
    }
  });
});

describe('parseFolderName', () => {
  it('splits the number from the title and makes a slug', () => {
    expect(parseFolderName('03 Dream Big')).toEqual({ position: 3, title: 'Dream Big', slug: 'dream-big' });
    expect(parseFolderName("12 - Perche\u0301 no? (Don't)")).toEqual({ position: 12, title: "Perch\u00e9 no? (Don't)", slug: 'perche-no-dont' });
    expect(parseFolderName('1979')).toEqual({ title: '1979', slug: '1979' });
  });
});

describe('assignSlots', () => {
  it('maps standard names, and other names to the spare slots', () => {
    expect(assignSlots(['lead vocal', 'Percussion', 'Bass', 'Strings']).map((s) => s.slot)).toEqual(['LV', 'SPARE1', 'BASS', 'SPARE2']);
    expect(() => assignSlots(['a', 'b', 'c'])).toThrow(/"c" is one custom name too many/);
  });
});

describe('mixCues', () => {
  it('places samples, adds overlaps, clips, and cuts at the end', () => {
    const s = new Float32Array([0.75, 0.75]);
    expect([...mixCues([{ sec: 0.1, sample: s }, { sec: 0.2, sample: s }, { sec: 0.4, sample: s }], 0.5, 10)]).toEqual([0, 0.75, 1, 0.75, 0.75]);
  });
});

describe('computePeaks', () => {
  it('computes min/max pairs per 441-frame window over both channels', () => {
    const frames = 442;
    const buf = new Float32Array(frames * 2);
    buf[0] = 0.5; // frame 0 L
    buf[1] = -0.25; // frame 0 R
    buf[2 * 440] = -1; // frame 440 L
    buf[2 * 441] = 0.2; // frame 441 L, second window
    buf[2 * 441 + 1] = 0.2;
    const out = computePeaks(buf, 2, 44100);
    expect(out.length).toBe(Math.ceil(frames / 441) * 2);
    expect(Array.from(out)).toEqual([-127, 64, 25, 25]);
  });
  it('clips beyond +-1', () => {
    const out = computePeaks(new Float32Array([2, -2, 0.5]), 1, 44100);
    expect(Array.from(out)).toEqual([-128, 127]);
  });
});

describe('parsePeakLevelDb', () => {
  it('parses -inf, negative and small values', () => {
    expect(parsePeakLevelDb('[Parsed_astats_1 @ 0x1] Peak level dB: -inf')).toBe(-Infinity);
    expect(parsePeakLevelDb('x\nPeak level dB: -120.5\n')).toBe(-120.5);
    expect(parsePeakLevelDb('Peak level dB: -3.2')).toBe(-3.2);
  });
  it('throws when absent', () => {
    expect(() => parsePeakLevelDb('nothing')).toThrow();
  });
});
