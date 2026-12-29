import type { TempoTimeline } from '@stemroom/tempo';
import { columnPeaks } from './timeline.ts';

export type Section = { startSec: number; endSec: number; name: string };

// "PRE CHORUS" from the MIDI reads as "Pre chorus".
const readable = (name: string) => (name === name.toUpperCase() ? name.charAt(0) + name.slice(1).toLowerCase() : name);

// The sections between the markers; together they cover the whole song.
export function songSections(tl: TempoTimeline, durationSec: number, whole: string): Section[] {
  const marks = tl.markers().filter((m) => m.sec < durationSec);
  if (marks.length === 0) return [{ startSec: 0, endSec: durationSec, name: whole }];
  return marks.map((m, i) => ({ startSec: i === 0 ? 0 : m.sec, endSec: marks[i + 1]?.sec ?? durationSec, name: readable(m.name) }));
}

export const sectionAt = (sections: Section[], sec: number): number => Math.max(0, sections.findLastIndex((s) => s.startSec <= sec + 0.02));

// Bars to go until `toSec`, counting the current one: the last bar before it gives 1.
export const barsUntil = (tl: TempoTimeline, sec: number, toSec: number): number =>
  Math.max(1, tl.barBeatAt(toSec + 0.001).bar - tl.barBeatAt(sec).bar);

// PH-3: -1 = only the band, 0 = both, 1 = only the own part. Gives [band, part].
export const balanceGains = (bal: number): [number, number] => [bal <= 0 ? 1 : (1 - bal) ** 2, bal >= 0 ? 1 : (1 + bal) ** 2];

// The slider catches at the ends and in the middle.
export const snapBalance = (v: number): number => (Math.abs(v) < 0.07 ? 0 : Math.abs(v) > 0.94 ? Math.sign(v) : v);

// PH-4: the volume of the guides in dB, kept on the phone for all songs.
export const GUIDE_DB = { min: -30, max: 6 };
export type GuideLevels = { click: number; cues: number };
export function parseGuideLevels(saved: string | null): GuideLevels {
  let v: Partial<Record<keyof GuideLevels, unknown>> | null = null;
  try {
    v = JSON.parse(saved ?? 'null');
  } catch {
    // not ours: use the defaults
  }
  const db = (x: unknown) => (typeof x === 'number' && x >= GUIDE_DB.min && x <= GUIDE_DB.max ? x : 0);
  return { click: db(v?.click), cues: db(v?.cues) };
}

// Heights 0..1 of `count` bars for the sum of some stems, from their peaks. The loudest bar gets 1.
export function barLevels(stems: Int8Array[], count: number): Float32Array {
  const power = new Float32Array(count);
  for (const p of stems) {
    const { min, max } = columnPeaks(p, count);
    for (let i = 0; i < count; i++) power[i]! += Math.max(-min[i]!, max[i]!) ** 2;
  }
  const top = Math.sqrt(power.reduce((a, b) => Math.max(a, b), 0)) || 1;
  return power.map((v) => Math.sqrt(v) / top);
}
