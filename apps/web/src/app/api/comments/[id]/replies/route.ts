import { CommentBody } from '@stemroom/shared';
import { requireMember } from '@/server/auth';
import { createReply } from '@/server/comments';
import { uuidParam } from '@/server/dto';
import { json, parseBody, route } from '@/server/http';

export const runtime = 'nodejs';

// CM-4
export const POST = route(async (req: Request, ctx: { params: Promise<{ id: string }> }) => {
  const member = await requireMember(req);
  const id = uuidParam((await ctx.params).id);
  const { body } = await parseBody(req, CommentBody);
  return json(await createReply(id, member.id, body), 201);
});
