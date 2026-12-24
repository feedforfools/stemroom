import { describe, expect, it } from 'vitest';
import { createTimeline } from '@stemroom/tempo';
import { barsOfRegion, columnPeaks, nudgeRegion, regionFromBars, snapRegion, timeToX, xToTime } from './timeline.ts';
import { shortcutAllowed } from './keys.ts';

describe('timeToX / xToTime (UI-1)', () => {
  it('UI-1: round-trips and maps the whole song onto the width', () => {
    expect(timeToX(0, 800, 200)).toBe(0);
    expect(timeToX(200, 800, 200)).toBe(800);
    expect(timeToX(50, 800, 200)).toBe(200);
    for (const t of [0, 12.5, 99.9, 200]) expect(xToTime(timeToX(t, 800, 200), 800, 200)).toBeCloseTo(t, 9);
  });
  it('UI-1: clamps out-of-range input', () => {
    expect(timeToX(-5, 800, 200)).toBe(0);
    expect(timeToX(300, 800, 200)).toBe(800);
    expect(xToTime(-10, 800, 200)).toBe(0);
    expect(xToTime(900, 800, 200)).toBe(200);
    expect(xToTime(10, 0, 200)).toBe(0);
    expect(timeToX(10, 800, 0)).toBe(0);
  });
});

describe('columnPeaks (UI-2)', () => {
  // pairs: (min, max)
  const peaks = Int8Array.from([-127, 10, -20, 127, -50, 30, -10, 60]);
  it('UI-2: aggregates min/max over the pairs of each column', () => {
    const { min, max } = columnPeaks(peaks, 2);
    expect(Array.from(min)).toEqual([-1, -50 / 127].map(Math.fround));
    expect(Array.from(max)).toEqual([1, 60 / 127].map(Math.fround));
  });
  it('UI-2: one column covers all pairs', () => {
    const { min, max } = columnPeaks(peaks, 1);
    expect(min[0]).toBe(-1);
    expect(max[0]).toBe(1);
  });
  it('UI-2: more columns than peaks repeats the covering pair', () => {
    const { min, max } = columnPeaks(Int8Array.from([-127, 127, -63, 63]), 4);
    expect(Array.from(min)).toEqual([-1, -1, -63 / 127, -63 / 127].map(Math.fround));
    expect(Array.from(max)).toEqual([1, 1, 63 / 127, 63 / 127].map(Math.fround));
  });
  it('UI-2: empty peaks give silence', () => {
    const { min, max } = columnPeaks(new Int8Array(0), 3);
    expect(Array.from(min)).toEqual([0, 0, 0]);
    expect(Array.from(max)).toEqual([0, 0, 0]);
  });
});

// 120 BPM: a 4/4 bar is 2 s, a 3/4 bar 1.5 s. Bars: 1 at 0 s, 2 at 2, 3 (3/4) at 4, 4 at 5.5, 5 at 7.5, ... 11 at 19.5.
const tl = createTimeline({
  v: 1,
  ppq: 480,
  tempos: [{ tick: 0, bpm: 120 }],
  timeSignatures: [
    { tick: 0, num: 4, den: 4 },
    { tick: 3840, num: 3, den: 4 },
    { tick: 5280, num: 4, den: 4 },
  ],
  markers: [],
  endTick: 19200,
});
const SONG = 20;

describe('snapRegion (LP-1)', () => {
  it('LP-1: a drag inside one bar selects that whole bar', () => {
    expect(snapRegion(tl, 2.5, 3.5, true, SONG)).toEqual({ startSec: 2, endSec: 4 });
    expect(snapRegion(tl, 3, 3, true, SONG)).toEqual({ startSec: 2, endSec: 4 });
  });
  it('LP-1: a drag across the 3/4 bar snaps to the real bar lines', () => {
    expect(snapRegion(tl, 4.2, 5.7, true, SONG)).toEqual({ startSec: 4, endSec: 7.5 });
    expect(snapRegion(tl, 1, 4.2, true, SONG)).toEqual({ startSec: 0, endSec: 5.5 });
  });
  it('LP-1: snap off (Shift) returns the raw times', () => {
    expect(snapRegion(tl, 2.5, 3.5, false, SONG)).toEqual({ startSec: 2.5, endSec: 3.5 });
  });
  it('LP-1: clamps at the song end', () => {
    expect(snapRegion(tl, 18, 25, true, SONG)).toEqual({ startSec: 17.5, endSec: 20 });
    expect(snapRegion(tl, 18, 25, false, SONG)).toEqual({ startSec: 18, endSec: 20 });
    const r = snapRegion(tl, 20, 20, false, SONG);
    expect(r.endSec).toBe(20);
    expect(r.startSec).toBeLessThan(20);
  });
  it('LP-1: a reversed drag gives the same region', () => {
    expect(snapRegion(tl, 3.5, 2.5, true, SONG)).toEqual(snapRegion(tl, 2.5, 3.5, true, SONG));
    expect(snapRegion(tl, 5.7, 4.2, true, SONG)).toEqual({ startSec: 4, endSec: 7.5 });
  });
});

describe('bar inputs (LP-2)', () => {
  it('LP-2: "2 to 3" runs from the start of bar 2 to the end of bar 3', () => {
    expect(regionFromBars(tl, 2, 3, SONG)).toEqual({ startSec: 2, endSec: 5.5 });
    expect(regionFromBars(tl, 3, 3, SONG)).toEqual({ startSec: 4, endSec: 5.5 });
  });
  it('LP-2: clamps the end to the song', () => {
    expect(regionFromBars(tl, 11, 50, SONG)).toEqual({ startSec: 19.5, endSec: 20 });
  });
  it('LP-2: invalid input gives null', () => {
    expect(regionFromBars(tl, 5, 4, SONG)).toBeNull();
    expect(regionFromBars(tl, 0, 4, SONG)).toBeNull();
    expect(regionFromBars(tl, NaN, 4, SONG)).toBeNull();
    expect(regionFromBars(tl, 1.5, 4, SONG)).toBeNull();
    expect(regionFromBars(tl, 12, 13, SONG)).toBeNull(); // starts after the song
  });
  it('LP-2: barsOfRegion is the inverse; the end bar is the one that contains the end', () => {
    expect(barsOfRegion(tl, { startSec: 2, endSec: 5.5 })).toEqual({ from: 2, to: 3 });
    expect(barsOfRegion(tl, { startSec: 2.5, endSec: 3.5 })).toEqual({ from: 2, to: 2 });
    expect(barsOfRegion(tl, { startSec: 17.5, endSec: 20 })).toEqual({ from: 10, to: 11 });
  });
  it('LP-2: a handle moves by one bar', () => {
    const r = { startSec: 2, endSec: 5.5 };
    expect(nudgeRegion(tl, r, 'start', 1, SONG)).toEqual({ startSec: 4, endSec: 5.5 });
    expect(nudgeRegion(tl, r, 'start', -1, SONG)).toEqual({ startSec: 0, endSec: 5.5 });
    expect(nudgeRegion(tl, r, 'end', 1, SONG)).toEqual({ startSec: 2, endSec: 7.5 });
    expect(nudgeRegion(tl, r, 'end', -1, SONG)).toEqual({ startSec: 2, endSec: 4 });
    expect(nudgeRegion(tl, { startSec: 2, endSec: 4 }, 'end', -1, SONG)).toBeNull();
  });
});

describe('shortcutAllowed (TR-4)', () => {
  it('TR-4: allowed on the body or a non-form element', () => {
    expect(shortcutAllowed(' ', null)).toBe(true);
    expect(shortcutAllowed('c', { tagName: 'DIV' })).toBe(true);
  });
  it('TR-4: blocked in text-like fields', () => {
    for (const type of ['text', 'password', 'search', 'email', 'number', 'url'])
      expect(shortcutAllowed(' ', { tagName: 'INPUT', type })).toBe(false);
    expect(shortcutAllowed('c', { tagName: 'TEXTAREA' })).toBe(false);
    expect(shortcutAllowed('c', { tagName: 'SELECT' })).toBe(false);
    expect(shortcutAllowed('c', { tagName: 'DIV', isContentEditable: true })).toBe(false);
  });
  it('TR-4: range sliders keep arrows and Home/End, but not Space/Enter/C', () => {
    const range = { tagName: 'INPUT', type: 'range' };
    for (const k of ['ArrowLeft', 'ArrowRight', 'Home', 'End']) expect(shortcutAllowed(k, range)).toBe(false);
    for (const k of [' ', 'Enter', 'c']) expect(shortcutAllowed(k, range)).toBe(true);
  });
  it('TR-4: radios keep the arrows', () => {
    expect(shortcutAllowed('c', { tagName: 'INPUT', type: 'checkbox' })).toBe(true);
    expect(shortcutAllowed('ArrowLeft', { tagName: 'INPUT', type: 'radio' })).toBe(false);
  });
  it('TR-4: Space is play/pause on every control that does not take text', () => {
    for (const tagName of ['BUTTON', 'A', 'SELECT']) expect(shortcutAllowed(' ', { tagName })).toBe(true);
    for (const type of ['checkbox', 'radio', 'range']) expect(shortcutAllowed(' ', { tagName: 'INPUT', type })).toBe(true);
    expect(shortcutAllowed(' ', { tagName: 'TEXTAREA' })).toBe(false);
  });
  it('TR-4: a focused button keeps Enter for itself', () => {
    expect(shortcutAllowed('Enter', { tagName: 'BUTTON' })).toBe(false);
    expect(shortcutAllowed('c', { tagName: 'BUTTON' })).toBe(true);
  });
});
