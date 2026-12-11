import { describe, expect, it } from 'vitest';
import { formatBytes, formatTrackDuration, moveItem, toNumber } from './logic.ts';

describe('moveItem', () => {
  it('moves an item and does not mutate the input', () => {
    const a = ['a', 'b', 'c', 'd'];
    expect(moveItem(a, 0, 2)).toEqual(['b', 'c', 'a', 'd']);
    expect(moveItem(a, 3, 1)).toEqual(['a', 'd', 'b', 'c']);
    expect(a).toEqual(['a', 'b', 'c', 'd']);
  });
  it('returns a copy for no-op or out-of-range moves', () => {
    const a = ['a', 'b'];
    expect(moveItem(a, 1, 1)).toEqual(a);
    expect(moveItem(a, 0, -1)).toEqual(a);
    expect(moveItem(a, 0, 2)).toEqual(a);
  });
});

describe('formatBytes', () => {
  it('uses 1024-based units', () => {
    expect(formatBytes(512)).toBe('512 B');
    expect(formatBytes(1536)).toBe('1.5 KB');
    expect(formatBytes(5 * 1024 * 1024)).toBe('5.0 MB');
    expect(formatBytes(3 * 1024 ** 3)).toBe('3.0 GB');
  });
});

describe('formatTrackDuration', () => {
  it('formats m:ss.s', () => {
    expect(formatTrackDuration(0)).toBe('0:00.0');
    expect(formatTrackDuration(65.25)).toBe('1:05.3');
    expect(formatTrackDuration(59.96)).toBe('1:00.0');
  });
});

describe('toNumber', () => {
  it('treats an empty field as NaN', () => {
    expect(toNumber('')).toBeNaN();
    expect(toNumber(' 2.5 ')).toBe(2.5);
  });
});
