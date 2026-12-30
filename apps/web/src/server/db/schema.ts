import type { MixStateV1, PracticeMix, TempoMap } from '@stemroom/shared';
import { sql } from 'drizzle-orm';
import {
  type AnyPgColumn,
  boolean,
  char,
  check,
  doublePrecision,
  index,
  integer,
  jsonb,
  pgEnum,
  pgTable,
  primaryKey,
  real,
  smallint,
  text,
  timestamp,
  unique,
  uuid,
  varchar,
} from 'drizzle-orm/pg-core';

export const trackSlot = pgEnum('track_slot', [
  'LV',
  'BV1',
  'BV2',
  'KEYS',
  'GTR',
  'DRUMS',
  'BASS',
  'BACKING',
  'SPARE1',
  'SPARE2',
  'CUES',
]);

export const instrumentRole = pgEnum('instrument_role', ['vocals', 'bv1', 'bv2', 'keys', 'guitar', 'drums', 'bass', 'none']);

export const members = pgTable('members', {
  id: uuid().primaryKey().defaultRandom(),
  name: text().notNull(),
  short_name: varchar({ length: 12 }).notNull(),
  color: varchar({ length: 7 }).notNull(), // '#RRGGBB'
  roles: instrumentRole().array().notNull().default(sql`'{}'`),
  is_active: boolean().notNull().default(true),
  created_at: timestamp({ withTimezone: true }).notNull().defaultNow(),
});

export const songs = pgTable('songs', {
  id: uuid().primaryKey().defaultRandom(),
  slug: text().notNull().unique(), // 'dream-big'
  title: text().notNull(),
  artist: text(),
  music_key: text(), // Key of the recorded stems, e.g. 'F#m'
  transpose_semitones: integer(), // Relative to the original recording. Null = unknown.
  notes: text(),
  setlist_position: integer().notNull(),
  duration_sec: doublePrecision().notNull(), // length of the audio files
  tempo_map: jsonb().$type<TempoMap>().notNull(),
  tempo_midi_key: text(), // R2 key of the source MIDI. Null = not uploaded yet.
  lyrics_key: text(), // R2 key of the lyrics PDF (DL-8). Null = no lyrics yet.
  is_online: boolean().notNull().default(true), // 'online' in song.yaml
  missing: text().array().notNull().default(sql`'{}'`), // what song.yaml expects and the folder did not have
  practice: jsonb().$type<PracticeMix[]>().notNull().default([]), // the phone mixes (PH-2)
  tempo_offset_sec: doublePrecision().notNull().default(0), // song time of MIDI tick 0
  revision: integer().notNull().default(1), // +1 on each import of this song
  is_archived: boolean().notNull().default(false),
  created_at: timestamp({ withTimezone: true }).notNull().defaultNow(),
  updated_at: timestamp({ withTimezone: true }).notNull().defaultNow(),
});

export const tracks = pgTable(
  'tracks',
  {
    id: uuid().primaryKey().defaultRandom(),
    song_id: uuid()
      .notNull()
      .references(() => songs.id, { onDelete: 'cascade' }),
    slot: trackSlot().notNull(),
    display_name: text().notNull(),
    role: instrumentRole().notNull(),
    color: varchar({ length: 7 }).notNull(),
    position: smallint().notNull(), // order in the mixer
    default_gain_db: real().notNull().default(0),
    default_pan: real().notNull().default(0), // -1..+1
    object_key: text().notNull(), // R2 key of the .m4a
    peaks_key: text().notNull(), // R2 key of the peaks file
    content_hash: char({ length: 64 }).notNull(), // sha256 of the .m4a
    bytes: integer().notNull(),
    flac_key: text(), // R2 key of the source as FLAC, download only (DL-6). Null = not uploaded.
    flac_bytes: integer(),
    wav_key: text(), // Not used since FLAC; the next migration can drop it.
    wav_bytes: integer(), // Size of the WAV that the browser makes from the FLAC
    channels: smallint().notNull(),
    sample_rate: integer().notNull(), // 44100
    duration_sec: doublePrecision().notNull(),
    imported_at: timestamp({ withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [unique().on(t.song_id, t.slot), check('tracks_channels_check', sql`${t.channels} IN (1,2)`)],
);

export const mixes = pgTable(
  'mixes',
  {
    member_id: uuid()
      .notNull()
      .references(() => members.id, { onDelete: 'cascade' }),
    song_id: uuid()
      .notNull()
      .references(() => songs.id, { onDelete: 'cascade' }),
    state: jsonb().$type<MixStateV1>().notNull(),
    updated_at: timestamp({ withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [primaryKey({ columns: [t.member_id, t.song_id] })],
);

export const comments = pgTable(
  'comments',
  {
    id: uuid().primaryKey().defaultRandom(),
    song_id: uuid()
      .notNull()
      .references(() => songs.id, { onDelete: 'cascade' }),
    parent_id: uuid().references((): AnyPgColumn => comments.id, { onDelete: 'cascade' }), // NULL = first comment of a thread
    track_slot: text(), // NULL = global; a track_slot value, or 'CLICK'
    author_id: uuid()
      .notNull()
      .references(() => members.id),
    body: text().notNull(),
    start_sec: doublePrecision(), // first comment only
    end_sec: doublePrecision(), // first comment only
    resolved_at: timestamp({ withTimezone: true }), // first comment only
    resolved_by: uuid().references(() => members.id),
    edited_at: timestamp({ withTimezone: true }),
    deleted_at: timestamp({ withTimezone: true }), // soft delete
    created_at: timestamp({ withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [
    check('comments_body_check', sql`char_length(${t.body}) <= 4000`),
    check(
      'comments_thread_shape_check',
      sql`(${t.parent_id} IS NULL AND ${t.start_sec} IS NOT NULL AND ${t.end_sec} >= ${t.start_sec})
      OR (${t.parent_id} IS NOT NULL AND ${t.start_sec} IS NULL AND ${t.end_sec} IS NULL AND ${t.track_slot} IS NULL)`,
    ),
    index('comments_song_idx').on(t.song_id, t.created_at),
    index('comments_parent_idx').on(t.parent_id),
  ],
);

export const comment_likes = pgTable(
  'comment_likes',
  {
    comment_id: uuid()
      .notNull()
      .references(() => comments.id, { onDelete: 'cascade' }),
    member_id: uuid()
      .notNull()
      .references(() => members.id, { onDelete: 'cascade' }),
    created_at: timestamp({ withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [primaryKey({ columns: [t.comment_id, t.member_id] })],
);

export const member_song_visits = pgTable(
  'member_song_visits',
  {
    member_id: uuid()
      .notNull()
      .references(() => members.id, { onDelete: 'cascade' }),
    song_id: uuid()
      .notNull()
      .references(() => songs.id, { onDelete: 'cascade' }),
    last_seen_at: timestamp({ withTimezone: true }).notNull(),
  },
  (t) => [primaryKey({ columns: [t.member_id, t.song_id] })],
);
