import { z } from 'zod';
import { CommentTrackSlot, InstrumentRole, MemberRole, TrackSlot } from './enums.ts';
import { TempoMap } from './tempo.ts';

const iso = z.iso.datetime({ offset: true });
const body = z.string().trim().min(1).max(4000);
const color = z.string().regex(/^#[0-9a-fA-F]{6}$/);
const gainDb = z.number().min(-60).max(6);
const pan = z.number().min(-1).max(1);

export const ApiErrorCode = z.enum(['validation', 'unauthorized', 'forbidden', 'not_found', 'conflict']);
export type ApiErrorCode = z.infer<typeof ApiErrorCode>;

export const ApiError = z.object({ error: z.object({ code: ApiErrorCode, message: z.string() }) });
export type ApiError = z.infer<typeof ApiError>;

export const Member = z.object({
  id: z.uuid(),
  name: z.string(),
  shortName: z.string(),
  color: z.string(),
  roles: z.array(InstrumentRole),
  isActive: z.boolean(),
});
export type Member = z.infer<typeof Member>;

export const MemberInput = z.object({
  name: z.string().min(1).max(100),
  shortName: z.string().min(1).max(12),
  color,
  roles: z.array(MemberRole),
});
export type MemberInput = z.infer<typeof MemberInput>;

export const MemberPatch = MemberInput.partial().extend({ isActive: z.boolean().optional() });
export type MemberPatch = z.infer<typeof MemberPatch>;

// SL-4: offline = not switched on yet; partial = opens, but something is still missing; error = switched on, but without a tempo or any stem.
export const SongStatus = z.enum(['online', 'partial', 'offline', 'error']);
export type SongStatus = z.infer<typeof SongStatus>;

export const SongListItem = z.object({
  id: z.uuid(),
  slug: z.string(),
  title: z.string(),
  artist: z.string().nullable(),
  key: z.string().nullable(),
  durationSec: z.number(),
  setlistPosition: z.number().int(),
  openThreads: z.number().int(),
  hasUnseen: z.boolean(),
  status: SongStatus,
  missing: z.array(z.string()), // names of stems and files that song.yaml or the MIDI expects
  bytes: z.number().int(), // all stems, compressed
  flacBytes: z.number().int().nullable(), // null = a stem has no lossless file
  wavBytes: z.number().int().nullable(),
  hasLyrics: z.boolean(), // DL-8
});
export type SongListItem = z.infer<typeof SongListItem>;

/** PH-2: the band in one stereo file, without one stem and without the cues. For the phone player. A part that is not there yet has one too. */
const PracticeMix = z.object({ without: TrackSlot, objectKey: z.string(), contentHash: z.string(), bytes: z.number().int() });
export type PracticeMix = z.infer<typeof PracticeMix>;
const PracticeLink = z.object({ without: TrackSlot, url: z.string(), bytes: z.number().int(), objectKey: z.string() }); // objectKey: as in the tracks
export type PracticeLink = z.infer<typeof PracticeLink>;

export const SongManifest = z.object({
  id: z.uuid(),
  slug: z.string(),
  title: z.string(),
  artist: z.string().nullable(),
  key: z.string().nullable(),
  transposeSemitones: z.int32().nullable(),
  notes: z.string().nullable(),
  durationSec: z.number(),
  revision: z.number().int(),
  status: SongStatus,
  missing: z.array(z.string()),
  tempoMap: TempoMap,
  tempoOffsetSec: z.number(),
  tracks: z.array(
    z.object({
      id: z.uuid(),
      slot: TrackSlot,
      displayName: z.string(),
      role: InstrumentRole,
      color: z.string(),
      position: z.number().int(),
      defaultGainDb: z.number(),
      defaultPan: z.number(),
      channels: z.union([z.literal(1), z.literal(2)]),
      sampleRate: z.number().int(),
      durationSec: z.number(),
      bytes: z.number().int(),
      contentHash: z.string(),
      objectKey: z.string(), // Cache Storage key (LD-6): the R2 key plus the content hash
      audioUrl: z.string(), // presigned, expires at urlsExpireAt
      peaksUrl: z.string(),
      flacUrl: z.string().nullable(), // DL-6: the source without loss, for downloads only; null = not uploaded
      flacBytes: z.number().int().nullable(),
      wavBytes: z.number().int().nullable(), // size of the WAV that the browser makes from it
    }),
  ),
  hasLyrics: z.boolean(), // DL-8: the PDF is at /api/songs/[slug]/lyrics
  practice: z.array(PracticeLink), // empty = imported before the phone mixes existed
  urlsExpireAt: iso,
});
export type SongManifest = z.infer<typeof SongManifest>;

export const Comment = z.object({
  id: z.uuid(),
  authorId: z.uuid(),
  body: z.string().nullable(),
  deleted: z.boolean(),
  createdAt: iso,
  editedAt: iso.nullable(),
  likedBy: z.array(z.uuid()), // member ids
});
export type Comment = z.infer<typeof Comment>;

export const Thread = z.object({
  id: z.uuid(), // = id of the first comment
  trackSlot: CommentTrackSlot.nullable(), // null = global
  startSec: z.number(),
  endSec: z.number(),
  resolvedAt: iso.nullable(),
  resolvedBy: z.uuid().nullable(),
  comments: z.array(Comment), // first comment, then replies by createdAt
});
export type Thread = z.infer<typeof Thread>;

export const ImportManifest = z.object({
  slug: z.string(),
  title: z.string(),
  artist: z.string().optional(),
  key: z.string().optional(),
  transposeSemitones: z.int32().optional(),
  setlistPosition: z.number().int().optional(),
  durationSec: z.number(),
  tempoMap: TempoMap,
  tempoMidiKey: z.string().optional(), // absent = no MIDI file yet
  lyricsKey: z.string().optional(), // DL-8; absent = no lyrics yet
  online: z.boolean(),
  missing: z.array(z.string()),
  tracks: z.array(
    z.object({
      slot: TrackSlot,
      displayName: z.string(),
      role: InstrumentRole,
      objectKey: z.string(),
      peaksKey: z.string(),
      contentHash: z.string(),
      bytes: z.number().int(),
      channels: z.union([z.literal(1), z.literal(2)]),
      sampleRate: z.number().int(),
      durationSec: z.number(),
      flacKey: z.string().optional(), // DL-6: the source without loss
      flacBytes: z.number().int().optional(),
      wavBytes: z.number().int().optional(),
    }),
  ),
  practice: z.array(PracticeMix).optional(),
});
export type ImportManifest = z.infer<typeof ImportManifest>;

export const EnterRequest = z.object({ password: z.string().min(1).max(200) });
export type EnterRequest = z.infer<typeof EnterRequest>;

export const MemberPickRequest = z.object({ memberId: z.uuid() });
export type MemberPickRequest = z.infer<typeof MemberPickRequest>;

export const AdminLoginRequest = z.object({ password: z.string() });
export type AdminLoginRequest = z.infer<typeof AdminLoginRequest>;

export const CommentCreate = z
  .object({
    trackSlot: CommentTrackSlot.nullable(),
    startSec: z.number().min(0),
    endSec: z.number().min(0),
    body,
  })
  .refine((c) => c.endSec >= c.startSec, { message: 'endSec must be >= startSec', path: ['endSec'] });
export type CommentCreate = z.infer<typeof CommentCreate>;

export const CommentBody = z.object({ body });
export type CommentBody = z.infer<typeof CommentBody>;

export const SongPatch = z.object({
  title: z.string().optional(),
  artist: z.string().nullable().optional(),
  key: z.string().nullable().optional(),
  transposeSemitones: z.int32().nullable().optional(),
  notes: z.string().nullable().optional(),
  isArchived: z.boolean().optional(),
  tempoOffsetSec: z.number().optional(),
});
export type SongPatch = z.infer<typeof SongPatch>;

export const SetlistPut = z.object({ songIds: z.array(z.uuid()).min(1) });
export type SetlistPut = z.infer<typeof SetlistPut>;

export const TrackPatch = z.object({
  displayName: z.string().optional(),
  role: InstrumentRole.optional(),
  color: z.string().optional(),
  position: z.number().int().min(0).optional(),
  defaultGainDb: gainDb.optional(),
  defaultPan: pan.optional(),
});
export type TrackPatch = z.infer<typeof TrackPatch>;

export const SignedUrls = z.object({
  tracks: z.array(z.object({ slot: TrackSlot, audioUrl: z.string(), peaksUrl: z.string(), flacUrl: z.string().nullable() })),
  practice: z.array(PracticeLink),
  expiresAt: iso,
});
export type SignedUrls = z.infer<typeof SignedUrls>;
