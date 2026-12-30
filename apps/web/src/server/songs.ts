import { type PracticeMix, type SongListItem, type SongManifest, songStatus, type TrackSlot } from '@stemroom/shared';
import { and, asc, eq, sql } from 'drizzle-orm';
import { getDb } from './db/index.ts';
import { comments, member_song_visits, songs, tracks } from './db/schema.ts';
import { cacheKey, trackDto } from './dto.ts';
import { signGet, URL_TTL_SEC } from './r2.ts';

export async function listSongs(memberId: string | null): Promise<SongListItem[]> {
  const db = getDb();
  const rows = await db.select().from(songs).where(eq(songs.is_archived, false)).orderBy(asc(songs.setlist_position), asc(songs.title));

  // SL-3: unseen = a comment by another author newer than the member's last visit (or any, with no visit row).
  const stats = await db
    .select({
      songId: comments.song_id,
      open: sql<number>`(count(*) filter (where ${comments.parent_id} is null and ${comments.resolved_at} is null and ${comments.deleted_at} is null))::int`,
      unseen: memberId
        ? sql<boolean>`coalesce(bool_or(${comments.author_id} <> ${memberId} and (${member_song_visits.last_seen_at} is null or ${comments.created_at} > ${member_song_visits.last_seen_at})), false)`
        : sql<boolean>`false`,
    })
    .from(comments)
    .leftJoin(
      member_song_visits,
      memberId
        ? and(eq(member_song_visits.song_id, comments.song_id), eq(member_song_visits.member_id, memberId))
        : sql`false`,
    )
    .groupBy(comments.song_id);
  const bySong = new Map(stats.map((s) => [s.songId, s]));

  const files = await db
    .select({
      songId: tracks.song_id,
      slots: sql<TrackSlot[]>`array_agg(${tracks.slot}::text)`,
      bytes: sql<number>`sum(${tracks.bytes})::float8`,
      flacBytes: sql<number | null>`case when bool_and(${tracks.flac_bytes} is not null) then sum(${tracks.flac_bytes})::float8 end`,
      wavBytes: sql<number | null>`case when bool_and(${tracks.wav_bytes} is not null) then sum(${tracks.wav_bytes})::float8 end`,
    })
    .from(tracks)
    .groupBy(tracks.song_id);
  const filesOf = new Map(files.map((f) => [f.songId, f]));

  return rows.map((s) => ({
    id: s.id,
    slug: s.slug,
    title: s.title,
    artist: s.artist,
    key: s.music_key,
    durationSec: s.duration_sec,
    setlistPosition: s.setlist_position,
    openThreads: bySong.get(s.id)?.open ?? 0,
    hasUnseen: bySong.get(s.id)?.unseen ?? false,
    status: songStatus(s.is_online, s.missing, filesOf.get(s.id)?.slots ?? []),
    missing: s.missing,
    bytes: filesOf.get(s.id)?.bytes ?? 0,
    flacBytes: filesOf.get(s.id)?.flacBytes ?? null,
    wavBytes: filesOf.get(s.id)?.wavBytes ?? null,
    hasLyrics: s.lyrics_key !== null,
  }));
}

// ponytail: mixes from before the hash (with the cues in them) are skipped; drop the filter when no song has them
export const signPractice = (mixes: PracticeMix[]) =>
  Promise.all(
    mixes.filter((m) => m.contentHash).map(async (m) => ({ without: m.without, bytes: m.bytes, objectKey: cacheKey(m.objectKey, m.contentHash), url: await signGet(m.objectKey) })),
  );

export async function getManifest(slug: string): Promise<SongManifest | null> {
  const db = getDb();
  const [song] = await db
    .select()
    .from(songs)
    .where(and(eq(songs.slug, slug), eq(songs.is_archived, false)));
  if (!song) return null;
  const rows = await db.select().from(tracks).where(eq(tracks.song_id, song.id)).orderBy(asc(tracks.position));
  return {
    id: song.id,
    slug: song.slug,
    title: song.title,
    artist: song.artist,
    key: song.music_key,
    transposeSemitones: song.transpose_semitones,
    notes: song.notes,
    durationSec: song.duration_sec,
    revision: song.revision,
    status: songStatus(song.is_online, song.missing, rows.map((t) => t.slot)),
    missing: song.missing,
    tempoMap: song.tempo_map,
    tempoOffsetSec: song.tempo_offset_sec,
    tracks: await Promise.all(
      rows.map(async (t) => ({
        ...trackDto(t),
        audioUrl: await signGet(t.object_key),
        peaksUrl: await signGet(t.peaks_key),
        flacUrl: t.flac_key && (await signGet(t.flac_key)),
        flacBytes: t.flac_bytes,
        wavBytes: t.wav_bytes,
      })),
    ),
    hasLyrics: song.lyrics_key !== null,
    practice: await signPractice(song.practice),
    urlsExpireAt: new Date(Date.now() + URL_TTL_SEC * 1000).toISOString(),
  };
}
