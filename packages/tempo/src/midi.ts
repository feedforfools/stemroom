import tonejsMidi from '@tonejs/midi';

const { Midi } = tonejsMidi; // CJS package: a default import works in node, vitest and Next
import { TempoMap } from '@stemroom/shared';
import { createTimeline } from './index.ts';

// Sort by tick; for several events at one tick keep the last one.
function dedupeByTick<T extends { tick: number }>(xs: T[]): T[] {
  const byTick = new Map<number, T>();
  for (const x of xs) byTick.set(x.tick, x);
  return [...byTick.values()].sort((a, b) => a.tick - b.tick);
}

// Notes of all tracks, in quarter notes from the start, so the file may use another PPQ than the tempo map.
export function midiNotes(data: Uint8Array): { quarter: number; note: number }[] {
  const midi = new Midi(data);
  return midi.tracks.flatMap((t) => t.notes.map((n) => ({ quarter: n.ticks / midi.header.ppq, note: n.midi })));
}

export function midiToTempoMap(data: Uint8Array, durationSec: number): TempoMap {
  const { header } = new Midi(data);

  // TM-1: @tonejs/midi exposes marker events (meta type 0x06) as header.meta entries with type 'marker'.
  const markers = header.meta
    .filter((e) => e.type === 'marker')
    .map((e) => ({ tick: e.ticks, name: e.text }))
    .sort((a, b) => a.tick - b.tick);

  const tempos = dedupeByTick(header.tempos.map((t) => ({ tick: t.ticks, bpm: t.bpm })));
  if (tempos[0]?.tick !== 0) tempos.unshift({ tick: 0, bpm: 120 });

  const timeSignatures = dedupeByTick(
    header.timeSignatures.map((t) => ({ tick: t.ticks, num: t.timeSignature[0] ?? 4, den: t.timeSignature[1] ?? 4 })),
  );
  if (timeSignatures[0]?.tick !== 0) timeSignatures.unshift({ tick: 0, num: 4, den: 4 });

  const map = TempoMap.parse({ v: 1, ppq: header.ppq, tempos, timeSignatures, markers, endTick: 0 });
  map.endTick = Math.round(createTimeline(map, 0).tickAt(durationSec));
  return TempoMap.parse(map);
}
