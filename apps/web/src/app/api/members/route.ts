import { asc, eq } from 'drizzle-orm';
import { requireGate } from '@/server/auth';
import { getDb } from '@/server/db';
import { members } from '@/server/db/schema';
import { memberDto } from '@/server/dto';
import { json, route } from '@/server/http';

export const runtime = 'nodejs';

export const GET = route(async (req: Request) => {
  await requireGate(req);
  const rows = await getDb().select().from(members).where(eq(members.is_active, true)).orderBy(asc(members.name));
  return json(rows.map(memberDto));
});
