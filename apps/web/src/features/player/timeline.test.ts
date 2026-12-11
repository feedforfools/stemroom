import { describe, expect, it } from 'vitest';
import { columnPeaks, timeToX, xToTime } from './timeline.ts';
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
  it('TR-4: a focused button keeps Space and Enter for itself', () => {
    expect(shortcutAllowed(' ', { tagName: 'BUTTON' })).toBe(false);
    expect(shortcutAllowed('c', { tagName: 'BUTTON' })).toBe(true);
  });
});
