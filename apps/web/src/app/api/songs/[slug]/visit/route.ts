import { sql } from 'drizzle-orm';
import { requireMember } from '@/server/auth';
import { getDb } from '@/server/db';
import { member_song_visits } from '@/server/db/schema';
import { activeSongBySlug } from '@/server/dto';
import { noContent, route } from '@/server/http';

export const runtime = 'nodejs';

export const POST = route(async (req: Request, ctx: { params: Promise<{ slug: string }> }) => {
  const member = await requireMember(req);
  const song = await activeSongBySlug((await ctx.params).slug);
  await getDb()
    .insert(member_song_visits)
    .values({ member_id: member.id, song_id: song.id, last_seen_at: sql`now()` })
    .onConflictDoUpdate({
      target: [member_song_visits.member_id, member_song_visits.song_id],
      set: { last_seen_at: sql`now()` },
    });
  return noContent();
});
