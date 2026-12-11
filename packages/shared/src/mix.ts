import { z } from 'zod';
import { TrackSlot } from './enums.ts';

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
