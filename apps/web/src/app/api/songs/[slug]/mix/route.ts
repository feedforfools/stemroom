import { MixStateV1 } from '@stemroom/shared';
import { and, eq, sql } from 'drizzle-orm';
import { requireMember } from '@/server/auth';
import { getDb } from '@/server/db';
import { mixes } from '@/server/db/schema';
import { activeSongBySlug } from '@/server/dto';
import { HttpError, json, noContent, parseBody, route } from '@/server/http';

export const runtime = 'nodejs';

type Ctx = { params: Promise<{ slug: string }> };

export const GET = route(async (req: Request, ctx: Ctx) => {
  const member = await requireMember(req);
  const song = await activeSongBySlug((await ctx.params).slug);
  const [row] = await getDb()
    .select()
    .from(mixes)
    .where(and(eq(mixes.member_id, member.id), eq(mixes.song_id, song.id)));
  if (!row) throw new HttpError(404, 'not_found', 'No saved mix');
  return json(row.state);
});

// MIX-6
export const PUT = route(async (req: Request, ctx: Ctx) => {
  const member = await requireMember(req);
  const song = await activeSongBySlug((await ctx.params).slug);
  const state = await parseBody(req, MixStateV1);
  await getDb()
    .insert(mixes)
    .values({ member_id: member.id, song_id: song.id, state })
    .onConflictDoUpdate({ target: [mixes.member_id, mixes.song_id], set: { state, updated_at: sql`now()` } });
  return noContent();
});
