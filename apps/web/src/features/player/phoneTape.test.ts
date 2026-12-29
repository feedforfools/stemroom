import { createTimeline } from '@stemroom/tempo';
import { expect, it } from 'vitest';
import { balanceGains, barLevels, barsUntil, parseGuideLevels, sectionAt, snapBalance, songSections } from './phoneTape.ts';

// 120 BPM, 4/4: one bar = 2 s
const tl = createTimeline({
  v: 1,
  ppq: 480,
  tempos: [{ tick: 0, bpm: 120 }],
  timeSignatures: [{ tick: 0, num: 4, den: 4 }],
  markers: [{ tick: 0, name: 'Intro' }, { tick: 480 * 4 * 2, name: 'PRE CHORUS' }],
  endTick: 480 * 4 * 5,
});

it('PH-1: sections cover the song, and the countdown counts bars', () => {
  const s = songSections(tl, 10, 'Whole song');
  expect(s.map((x) => [x.name, x.startSec, x.endSec])).toEqual([['Intro', 0, 4], ['Pre chorus', 4, 10]]);
  expect([0, 3.9, 4, 9].map((sec) => sectionAt(s, sec))).toEqual([0, 0, 1, 1]);
  expect([0, 1.9, 2.1, 3.9].map((sec) => barsUntil(tl, sec, 4))).toEqual([2, 2, 1, 1]);
});

it('PH-3: the slider goes from the band to the own part', () => {
  expect([-1, 0, 1].map(balanceGains)).toEqual([[1, 0], [1, 1], [0, 1]]);
  expect([-0.97, -0.5, 0.05, 0.95].map(snapBalance)).toEqual([-1, -0.5, 0, 1]);
});

it('PH-1: one waveform for the band, from the peaks of its stems', () => {
  const a = new Int8Array([-30, 30, 0, 0]);
  const b = new Int8Array([-40, 10, -25, 20]);
  const [loud, quiet] = barLevels([a, b], 2);
  expect(loud).toBe(1);
  expect(quiet).toBeCloseTo(0.5);
  expect([...barLevels([], 2)]).toEqual([0, 0]);
});

it('PH-4: guide levels from storage; anything else gives 0 dB', () => {
  expect(parseGuideLevels('{"click":-12,"cues":3}')).toEqual({ click: -12, cues: 3 });
  for (const bad of [null, 'null', '{', '[]', '{"click":99,"cues":"x"}']) expect(parseGuideLevels(bad)).toEqual({ click: 0, cues: 0 });
});
