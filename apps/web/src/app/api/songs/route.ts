import type { SongListItem } from '@stemroom/shared';
import { and, asc, eq, sql } from 'drizzle-orm';
import { activeMemberFromToken, readCookie, requireGate } from '@/server/auth';
import { getDb } from '@/server/db';
import { comments, member_song_visits, songs } from '@/server/db/schema';
import { json, route } from '@/server/http';

export const runtime = 'nodejs';

export const GET = route(async (req: Request) => {
  await requireGate(req);
  const db = getDb();
  const member = await activeMemberFromToken(readCookie(req, 'member'));

  const rows = await db.select().from(songs).where(eq(songs.is_archived, false)).orderBy(asc(songs.setlist_position));

  // SL-3: unseen = a comment by another author newer than the member's last visit (or any, with no visit row).
  const stats = await db
    .select({
      songId: comments.song_id,
      open: sql<number>`(count(*) filter (where ${comments.parent_id} is null and ${comments.resolved_at} is null and ${comments.deleted_at} is null))::int`,
      unseen: member
        ? sql<boolean>`coalesce(bool_or(${comments.author_id} <> ${member.id} and (${member_song_visits.last_seen_at} is null or ${comments.created_at} > ${member_song_visits.last_seen_at})), false)`
        : sql<boolean>`false`,
    })
    .from(comments)
    .leftJoin(
      member_song_visits,
      member
        ? and(eq(member_song_visits.song_id, comments.song_id), eq(member_song_visits.member_id, member.id))
        : sql`false`,
    )
    .groupBy(comments.song_id);
  const bySong = new Map(stats.map((s) => [s.songId, s]));

  const items: SongListItem[] = rows.map((s) => ({
    id: s.id,
    slug: s.slug,
    title: s.title,
    artist: s.artist,
    key: s.music_key,
    durationSec: s.duration_sec,
    setlistPosition: s.setlist_position,
    openThreads: bySong.get(s.id)?.open ?? 0,
    hasUnseen: bySong.get(s.id)?.unseen ?? false,
  }));
  return json(items);
});
