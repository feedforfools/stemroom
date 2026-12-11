import { describe, expect, it } from 'vitest';
import { dbFromPos, posFromDb } from './taper.ts';

describe('MIX-1 fader taper', () => {
  it('round-trips the dB values a fader shows', () => {
    for (const db of [6, 3, 0, -0.5, -6, -12, -18, -24, -40, -59.5, -60]) expect(dbFromPos(posFromDb(db), true)).toBe(db);
  });
  it('0 dB sits at 80 % of the travel; the ends are +6 and -infinity', () => {
    expect(posFromDb(0)).toBeCloseTo(0.8);
    expect(dbFromPos(1, true)).toBe(6);
    expect(dbFromPos(0, true)).toBeNull();
    expect(dbFromPos(0, false)).toBe(-60);
    expect(posFromDb(null)).toBe(0);
  });
  it('is monotonic', () => {
    let last = -Infinity;
    for (let p = 0.02; p <= 1; p += 0.01) {
      const db = dbFromPos(p, false)!;
      expect(db).toBeGreaterThanOrEqual(last);
      last = db;
    }
  });
});
