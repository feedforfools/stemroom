import { MemberPatch } from '@stemroom/shared';
import { eq } from 'drizzle-orm';
import { requireAdmin } from '@/server/auth';
import { getDb } from '@/server/db';
import { members } from '@/server/db/schema';
import { memberDto, uuidParam } from '@/server/dto';
import { HttpError, json, parseBody, route } from '@/server/http';

export const runtime = 'nodejs';

export const PATCH = route(async (req: Request, ctx: { params: Promise<{ id: string }> }) => {
  await requireAdmin(req);
  const id = uuidParam((await ctx.params).id);
  const p = await parseBody(req, MemberPatch);
  const set = {
    name: p.name,
    short_name: p.shortName,
    color: p.color,
    roles: p.roles,
    is_active: p.isActive,
  };
  const db = getDb();
  const hasChange = Object.values(set).some((v) => v !== undefined);
  const [row] = hasChange
    ? await db.update(members).set(set).where(eq(members.id, id)).returning()
    : await db.select().from(members).where(eq(members.id, id));
  if (!row) throw new HttpError(404, 'not_found', 'Member not found');
  return json(memberDto(row));
});
