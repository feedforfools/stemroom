import { z } from 'zod';

export const TrackSlot = z.enum(['LV', 'BV1', 'BV2', 'KEYS', 'GTR', 'DRUMS', 'BASS', 'BACKING', 'SPARE1', 'SPARE2']);
export type TrackSlot = z.infer<typeof TrackSlot>;

export const InstrumentRole = z.enum(['vocals', 'keys', 'guitar', 'drums', 'bass', 'other']);
export type InstrumentRole = z.infer<typeof InstrumentRole>;

export const CommentTrackSlot = z.union([TrackSlot, z.literal('CLICK')]);
export type CommentTrackSlot = z.infer<typeof CommentTrackSlot>;

export const SLOT_DEFAULT_NAMES: Record<TrackSlot, string> = {
  LV: 'Lead vocal',
  BV1: 'BV 1',
  BV2: 'BV 2',
  KEYS: 'Keys',
  GTR: 'Guitar',
  DRUMS: 'Drums',
  BASS: 'Bass',
  BACKING: 'Backing track',
  SPARE1: 'Spare 1',
  SPARE2: 'Spare 2',
};
