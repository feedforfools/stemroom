import { MemberInput } from '@stemroom/shared';
import { asc } from 'drizzle-orm';
import { requireAdmin } from '@/server/auth';
import { getDb } from '@/server/db';
import { members } from '@/server/db/schema';
import { memberDto } from '@/server/dto';
import { json, parseBody, route } from '@/server/http';

export const runtime = 'nodejs';

export const GET = route(async (req: Request) => {
  await requireAdmin(req);
  const rows = await getDb().select().from(members).orderBy(asc(members.name));
  return json(rows.map(memberDto));
});

export const POST = route(async (req: Request) => {
  await requireAdmin(req);
  const input = await parseBody(req, MemberInput);
  const [row] = await getDb()
    .insert(members)
    .values({ name: input.name, short_name: input.shortName, color: input.color, roles: input.roles })
    .returning();
  return json(memberDto(row!), 201);
});
