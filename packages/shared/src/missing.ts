import type { SongStatus } from './api.ts';
import { type InstrumentRole, SLOT_DEFAULT_NAMES, SLOT_ROLES, TrackSlot } from './enums.ts';

// `missing` of a song holds the display names of stems, and these.
export const MISSING_MIDI = 'tempo.mid';
export const MISSING_TEMPO = 'tempo in tempo.mid';
export const missingCueSample = (note: number) => `cue sample ${note}`;
const isTempo = (name: string) => name === MISSING_MIDI || name === MISSING_TEMPO;
const isStem = (name: string) => !isTempo(name) && !/^cue sample \d+$/.test(name);

/** SL-4: a song that is switched on opens with a tempo and at least one stem. The cues do not count as a stem. */
export function songStatus(online: boolean, missing: string[], slots: TrackSlot[]): SongStatus {
  if (!online) return 'offline';
  if (missing.some(isTempo) || !slots.some((s) => s !== 'CUES')) return 'error';
  return missing.length > 0 ? 'partial' : 'online';
}
export const songOpens = (status: SongStatus) => status === 'online' || status === 'partial';

export type MissingStem = { slot: TrackSlot; displayName: string; role: InstrumentRole };

/** The stems among `missing`, each with the slot it will get. Custom names take the free spare slots in order, as in the ingest. */
export function missingStems(missing: string[], present: TrackSlot[]): MissingStem[] {
  const known = new Map(TrackSlot.options.map((s) => [SLOT_DEFAULT_NAMES[s], s]));
  const spare = (['SPARE1', 'SPARE2'] as const).filter((s) => !present.includes(s) && !missing.includes(SLOT_DEFAULT_NAMES[s]));
  return missing.filter(isStem).flatMap((displayName) => {
    const slot = known.get(displayName) ?? spare.shift();
    return slot ? [{ slot, displayName, role: SLOT_ROLES[slot] }] : [];
  });
}
