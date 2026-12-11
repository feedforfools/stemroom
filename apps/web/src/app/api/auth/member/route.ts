import { MemberPickRequest } from '@stemroom/shared';
import { eq } from 'drizzle-orm';
import { COOKIE_MAX_AGE, requireGate, setCookieHeader, signCookie } from '@/server/auth';
import { getDb } from '@/server/db';
import { members } from '@/server/db/schema';
import { HttpError, noContent, parseBody, route } from '@/server/http';

export const runtime = 'nodejs';

export const POST = route(async (req: Request) => {
  await requireGate(req);
  const { memberId } = await parseBody(req, MemberPickRequest);
  const [member] = await getDb().select().from(members).where(eq(members.id, memberId));
  if (!member?.is_active) throw new HttpError(403, 'forbidden', 'Member not available');
  const token = await signCookie({ t: 'member', mid: member.id });
  return noContent({ 'Set-Cookie': setCookieHeader(req, 'member', token, COOKIE_MAX_AGE.member) });
});
