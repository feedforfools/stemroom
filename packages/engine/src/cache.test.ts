import { describe, expect, it } from 'vitest';
import { lruEvictions } from './cache.ts';

const idx = {
  a: { bytes: 100, lastUsed: 1 },
  b: { bytes: 100, lastUsed: 2 },
  c: { bytes: 100, lastUsed: 3 },
};

describe('lruEvictions (EN-16)', () => {
  it('under the limit evicts nothing', () => expect(lruEvictions(idx, 300, new Set())).toEqual([]));
  it('over the limit evicts the oldest first', () => {
    expect(lruEvictions(idx, 250, new Set())).toEqual(['a']);
    expect(lruEvictions(idx, 150, new Set())).toEqual(['a', 'b']);
  });
  it('never evicts keep keys, even the oldest', () => expect(lruEvictions(idx, 250, new Set(['a']))).toEqual(['b']));
  it('returns all non-kept keys when still over the limit', () =>
    expect(lruEvictions(idx, 10, new Set(['c']))).toEqual(['a', 'b']));
});
