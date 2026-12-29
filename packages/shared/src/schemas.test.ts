import { describe, expect, it } from 'vitest';
import { CommentCreate, defaultMix, MemberInput, MixStateV1, TempoMap } from './index.ts';

const track = { gainDb: 0, pan: 0, mute: false, solo: false };
const mix = {
  v: 1,
  masterGainDb: 0,
  tracks: { LV: track, KEYS: track, BASS: track },
  click: { gainDb: -6, pan: 0, mute: false, accentsOnly: false },
  count: { enabled: true, bars: 1, gainDb: -6, pan: 0, mute: false },
};
const tempo = {
  v: 1,
  ppq: 480,
  tempos: [{ tick: 0, bpm: 100 }],
  timeSignatures: [{ tick: 0, num: 4, den: 4 }],
  markers: [],
  endTick: 1000,
};
const comment = { trackSlot: null, startSec: 1, endSec: 2, body: 'hi' };

describe('MixStateV1 (MIX-*)', () => {
  it('accepts a valid mix state', () => {
    expect(MixStateV1.safeParse(mix).success).toBe(true);
  });
  it('rejects gainDb above 6', () => {
    expect(MixStateV1.safeParse({ ...mix, tracks: { LV: { ...track, gainDb: 7 } } }).success).toBe(false);
  });
  it('accepts gainDb null (-infinity)', () => {
    expect(MixStateV1.safeParse({ ...mix, tracks: { LV: { ...track, gainDb: null } } }).success).toBe(true);
  });
  it('accepts a mix with only 2 track keys', () => {
    expect(MixStateV1.safeParse({ ...mix, tracks: { LV: track, DRUMS: track } }).success).toBe(true);
  });
});

describe('CommentCreate (CM-*)', () => {
  it('accepts a valid comment', () => {
    expect(CommentCreate.safeParse(comment).success).toBe(true);
  });
  it('rejects endSec < startSec', () => {
    expect(CommentCreate.safeParse({ ...comment, startSec: 5, endSec: 4 }).success).toBe(false);
  });
  it('rejects a body of 4001 chars', () => {
    expect(CommentCreate.safeParse({ ...comment, body: 'a'.repeat(4001) }).success).toBe(false);
  });
  it('rejects an empty or whitespace body', () => {
    expect(CommentCreate.safeParse({ ...comment, body: '' }).success).toBe(false);
    expect(CommentCreate.safeParse({ ...comment, body: '   \n ' }).success).toBe(false);
  });
});

describe('TempoMap (TM-*)', () => {
  it('accepts a valid tempo map', () => {
    expect(TempoMap.safeParse(tempo).success).toBe(true);
  });
  it('rejects a first tempo that is not at tick 0', () => {
    expect(TempoMap.safeParse({ ...tempo, tempos: [{ tick: 10, bpm: 100 }] }).success).toBe(false);
  });
});

describe('MemberInput', () => {
  it('rejects a shortName of 13 chars', () => {
    const input = { name: 'Ann', shortName: 'a'.repeat(13), color: '#aabbcc', roles: [] };
    expect(MemberInput.safeParse(input).success).toBe(false);
    expect(MemberInput.safeParse({ ...input, shortName: 'a'.repeat(12) }).success).toBe(true);
  });
});

describe('defaultMix (MIX-7)', () => {
  const defs = [
    { slot: 'LV', role: 'vocals', defaultGainDb: -2, defaultPan: 0.25 },
    { slot: 'BASS', role: 'bass', defaultGainDb: 0, defaultPan: 0 },
    { slot: 'DRUMS', role: 'drums', defaultGainDb: -3, defaultPan: -0.5 },
  ] as const;
  it('MIX-7: mutes the member roles only and uses the track defaults', () => {
    const m = defaultMix([...defs], ['bass']);
    expect(MixStateV1.safeParse(m).success).toBe(true);
    expect(m.tracks.BASS?.mute).toBe(true);
    expect(m.tracks.LV).toEqual({ gainDb: -2, pan: 0.25, mute: false, solo: false });
    expect(m.tracks.DRUMS?.mute).toBe(false);
    expect(m.count).toMatchObject({ enabled: false, bars: 1 });
    expect(m.click.mute).toBe(false);
  });
  it('MIX-7: the own instrument sounds when it is the only stem so far', () => {
    const cues = { slot: 'CUES', role: 'none', defaultGainDb: 0, defaultPan: 0 } as const;
    expect(defaultMix([defs[1], cues], ['bass']).tracks.BASS?.mute).toBe(false);
  });
});
