import { eq } from 'drizzle-orm';
import { requireAdmin } from '@/server/auth';
import { getDb } from '@/server/db';
import { mixes } from '@/server/db/schema';
import { uuidParam } from '@/server/dto';
import { json, route } from '@/server/http';

export const runtime = 'nodejs';

// AD-6
export const GET = route(async (req: Request, ctx: { params: Promise<{ id: string }> }) => {
  await requireAdmin(req);
  const id = uuidParam((await ctx.params).id);
  const rows = await getDb().select().from(mixes).where(eq(mixes.song_id, id));
  return json(rows.map((r) => ({ memberId: r.member_id, state: r.state, updatedAt: r.updated_at })));
});
