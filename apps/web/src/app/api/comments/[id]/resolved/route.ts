import { requireMember } from '@/server/auth';
import { setResolved } from '@/server/comments';
import { uuidParam } from '@/server/dto';
import { noContent, route } from '@/server/http';

export const runtime = 'nodejs';

type Ctx = { params: Promise<{ id: string }> };

export const PUT = route(async (req: Request, ctx: Ctx) => {
  const member = await requireMember(req);
  await setResolved(uuidParam((await ctx.params).id), member.id, true);
  return noContent();
});

export const DELETE = route(async (req: Request, ctx: Ctx) => {
  const member = await requireMember(req);
  await setResolved(uuidParam((await ctx.params).id), member.id, false);
  return noContent();
});
