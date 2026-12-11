import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { parse } from 'yaml';
import { computePeaks, objectKeys, parseOnly, parsePeakLevelDb, SongYaml } from './lib.ts';

const fixtureYaml = parse(
  readFileSync(new URL('../../../fixtures/out/fixture-song/song.yaml', import.meta.url), 'utf8'),
) as Record<string, unknown>;

describe('SongYaml', () => {
  it('accepts the fixture and defaults channels to auto', () => {
    const r = SongYaml.safeParse(fixtureYaml);
    expect(r.success).toBe(true);
    expect(r.data?.tracks.KEYS?.channels).toBe('auto');
  });
  it('rejects unknown keys, bad slug, bad role, missing tracks', () => {
    expect(SongYaml.safeParse({ ...fixtureYaml, extra: 1 }).success).toBe(false);
    expect(SongYaml.safeParse({ ...fixtureYaml, slug: 'Bad_Slug' }).success).toBe(false);
    expect(SongYaml.safeParse({ ...fixtureYaml, tracks: { LV: { file: 'a.wav', name: 'x', role: 'kazoo' } } }).success).toBe(false);
    expect(SongYaml.safeParse({ ...fixtureYaml, tracks: undefined }).success).toBe(false);
    expect(SongYaml.safeParse({ ...fixtureYaml, tracks: {} }).success).toBe(false);
  });
});

describe('objectKeys', () => {
  it('builds ST-2 keys with the 16-char hash prefix', () => {
    const h = 'abcdef0123456789ffff';
    expect(objectKeys.track('s', 'BASS', h)).toBe('songs/s/tracks/BASS-abcdef0123456789.m4a');
    expect(objectKeys.peaks('s', 'BASS', h)).toBe('songs/s/peaks/BASS-abcdef0123456789.peaks');
    expect(objectKeys.tempo('s', h)).toBe('songs/s/tempo-abcdef0123456789.mid');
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

describe('parseOnly', () => {
  const available = ['LV', 'BASS'] as const;
  it('parses a list', () => {
    expect(parseOnly('BASS,LV', [...available])).toEqual(['BASS', 'LV']);
  });
  it('rejects unknown slots and slots not in song.yaml', () => {
    expect(() => parseOnly('NOPE', [...available])).toThrow(/unknown slot/);
    expect(() => parseOnly('KEYS', [...available])).toThrow(/not in song.yaml/);
  });
});
