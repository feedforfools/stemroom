import { z } from 'zod';
import { type InstrumentRole, TrackSlot } from './enums.ts';

const gainDb = z.number().min(-60).max(6);
const pan = z.number().min(-1).max(1);

export const MixStateV1 = z.object({
  v: z.literal(1),
  masterGainDb: gainDb,
  // key = slot, so a new track version keeps the mix; partial because empty slots have no entry
  tracks: z.partialRecord(
    TrackSlot,
    z.object({
      gainDb: gainDb.nullable(), // null = -infinity
      pan,
      mute: z.boolean(),
      solo: z.boolean(),
    }),
  ),
  click: z.object({ gainDb, pan, mute: z.boolean(), accentsOnly: z.boolean() }),
  count: z.object({
    enabled: z.boolean(),
    bars: z.union([z.literal(1), z.literal(2)]),
    gainDb,
    pan,
    mute: z.boolean(),
  }),
});
export type MixStateV1 = z.infer<typeof MixStateV1>;

// MIX-7: the member's own instrument is muted, unless nothing else is there yet; click on, count-in off (1 bar when switched on).
export function defaultMix(
  tracks: { slot: TrackSlot; role: InstrumentRole; defaultGainDb: number; defaultPan: number }[],
  memberRoles: InstrumentRole[],
): MixStateV1 {
  const others = tracks.some((t) => t.slot !== 'CUES' && !memberRoles.includes(t.role));
  return {
    v: 1,
    masterGainDb: 0,
    tracks: Object.fromEntries(
      tracks.map((t) => [
        t.slot,
        { gainDb: t.defaultGainDb, pan: t.defaultPan, mute: others && memberRoles.includes(t.role), solo: false },
      ]),
    ),
    click: { gainDb: 0, pan: 0, mute: false, accentsOnly: false },
    count: { enabled: false, bars: 1, gainDb: 0, pan: 0, mute: false },
  };
}
