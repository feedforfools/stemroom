import { describe, expect, it } from 'vitest';
import { assignSlots, computePeaks, mixCues, parsePeakLevelDb, parseSetlist, sectionsFromCues, songSlug, SongYaml } from './lib.ts';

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

describe('songSlug', () => {
  it('drops accents, apostrophes and punctuation', () => {
    expect(songSlug('Dream Big')).toBe('dream-big');
    expect(songSlug("Perche\u0301 no? (Don't)")).toBe('perche-no-dont');
    expect(() => songSlug('!?')).toThrow(/letter or digit/);
  });
});

describe('parseSetlist', () => {
  it('skips comments and empty lines, and rejects a song listed twice', () => {
    expect(parseSetlist('\ufeff# Covers\r\nIris\r\n\n  Sad & Horny \n')).toEqual(['Iris', 'Sad & Horny']);
    expect(() => parseSetlist('Iris\niris')).toThrow(/listed twice/);
  });
});

describe('assignSlots', () => {
  it('maps standard names, and other names to the spare slots', () => {
    expect(assignSlots(['lead vocal', 'Percussion', 'Bass', 'Strings']).map((s) => s.slot)).toEqual(['LV', 'SPARE1', 'BASS', 'SPARE2']);
    const files = ['drums', 'bass', 'guitar', 'keys', 'lv', 'bv1', 'bv2', 'bt'];
    expect(assignSlots(files).map((s) => s.slot)).toEqual(['DRUMS', 'BASS', 'GTR', 'KEYS', 'LV', 'BV1', 'BV2', 'BACKING']);
    expect(assignSlots(['Drums', 'Bass', 'Guitar', 'Keys', 'Lead vocal', 'BV 1', 'BV 2', 'Backing track'])).toEqual(assignSlots(files));
    expect(assignSlots(['lv', 'Percussion'])).toEqual([{ name: 'lv', displayName: 'Lead vocal', slot: 'LV' }, { name: 'Percussion', displayName: 'Percussion', slot: 'SPARE1' }]);
    expect(() => assignSlots(['lv', 'Lead vocal'])).toThrow(/listed twice/);
    expect(() => assignSlots(['a', 'b', 'c'])).toThrow(/"c" is one custom name too many/);
  });
});

describe('sectionsFromCues', () => {
  // 4/4, one bar of 3/4 (bar 5), 4/4 again. 480 ticks per beat; bar 5 = 7680, bar 6 = 9120.
  const map = {
    v: 1 as const, ppq: 480, tempos: [{ tick: 0, bpm: 97 }, { tick: 5000, bpm: 133.3 }], markers: [], endTick: 0,
    timeSignatures: [{ tick: 0, num: 4, den: 4 }, { tick: 7680, num: 3, den: 4 }, { tick: 9120, num: 4, den: 4 }],
  };
  const names: Record<number, string> = { 47: 'INTRO', 48: 'VERSE', 52: 'CHORUS', 56: 'END' };
  const at = (...notes: [tick: number, note: number][]) =>
    sectionsFromCues(notes.map(([tick, note]) => ({ tick, note })), map, (n) => names[n]!).map((m) => [m.name, m.tick]);
  const count = (tick: number): [number, number][] => [29, 31, 33, 35].map((n, i) => [tick + i * 480, n]);

  const intro = ['INTRO', 0];

  it('ST-9: the song starts with INTRO, unless INTRO is the first part cue or there are no part cues', () => {
    expect(at([1920, 48], [3840, 52])).toEqual([intro, ['VERSE', 3840], ['CHORUS', 5760]]);
    expect(at([0, 47], [3840, 48])).toEqual([['INTRO', 1920], ['VERSE', 5760]]);
    expect(at(...count(0), [1920, 60])).toEqual([]);
  });
  it('ST-9: starts on the next bar line, after the count when there is one', () => {
    expect(at([0, 48])).toEqual([intro, ['VERSE', 1920]]);
    expect(at([0, 48], ...count(1920))).toEqual([intro, ['VERSE', 3840]]);
    expect(at([0, 48], [480, 31], [960, 33], [1440, 35])).toEqual([intro, ['VERSE', 1920]]); // "VERSE two three four"
    expect(at([5760, 52], [9120, 56])).toEqual([intro, ['CHORUS', 7680], ['END', 11040]]);
    expect(at([7680, 52])).toEqual([intro, ['CHORUS', 9120]]); // the bar of 3/4
  });
  it('ST-9: a late count, a count before the cue and instrument cues do not move or start a part', () => {
    expect(at([0, 48], ...count(5760))).toEqual([intro, ['VERSE', 1920]]);
    expect(at(...count(0), [1920, 60], [3840, 47], [5760, 61])).toEqual([['INTRO', 5760]]);
  });
  it('ST-9: a note played a little early belongs to the bar line it was meant for', () => {
    expect(at([1900, 48])).toEqual([intro, ['VERSE', 3840]]);
    expect(at([0, 48], [1900, 29], [2400, 31])).toEqual([intro, ['VERSE', 3840]]);
  });
  it('ST-9: the last of two cues for the same bar line counts', () => {
    expect(at([0, 48], [960, 52])).toEqual([intro, ['CHORUS', 1920]]);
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
