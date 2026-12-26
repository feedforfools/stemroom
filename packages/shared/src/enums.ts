import { z } from 'zod';

export const TrackSlot = z.enum(['LV', 'BV1', 'BV2', 'KEYS', 'GTR', 'DRUMS', 'BASS', 'BACKING', 'SPARE1', 'SPARE2', 'CUES']);
export type TrackSlot = z.infer<typeof TrackSlot>;

export const InstrumentRole = z.enum(['vocals', 'bv1', 'bv2', 'keys', 'guitar', 'drums', 'bass', 'none']);
export type InstrumentRole = z.infer<typeof InstrumentRole>;

/** What a member can play. 'none' is only for tracks that nobody plays, like the cues. */
export const MemberRole = InstrumentRole.exclude(['none']);
export type MemberRole = z.infer<typeof MemberRole>;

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
  CUES: 'Cues',
};

export const SLOT_ROLES: Record<TrackSlot, InstrumentRole> = {
  LV: 'vocals',
  BV1: 'bv1',
  BV2: 'bv2',
  KEYS: 'keys',
  GTR: 'guitar',
  DRUMS: 'drums',
  BASS: 'bass',
  BACKING: 'none',
  SPARE1: 'none',
  SPARE2: 'none',
  CUES: 'none',
};

// Fixed mixer colors per slot; readable on a dark background.
export const SLOT_COLORS: Record<TrackSlot, string> = {
  LV: '#f472b6',
  BV1: '#c084fc',
  BV2: '#a78bfa',
  KEYS: '#fbbf24',
  GTR: '#fb923c',
  DRUMS: '#38bdf8',
  BASS: '#4ade80',
  BACKING: '#94a3b8',
  SPARE1: '#2dd4bf',
  SPARE2: '#f87171',
  CUES: '#e2e8f0',
};
