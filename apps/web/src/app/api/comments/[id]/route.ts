import { CommentBody } from '@stemroom/shared';
import { readCookie, requireMember, verifyCookie } from '@/server/auth';
import { deleteComment, editComment } from '@/server/comments';
import { uuidParam } from '@/server/dto';
import { json, noContent, parseBody, route } from '@/server/http';

export const runtime = 'nodejs';

type Ctx = { params: Promise<{ id: string }> };

export const PATCH = route(async (req: Request, ctx: Ctx) => {
  const member = await requireMember(req);
  const id = uuidParam((await ctx.params).id);
  const { body } = await parseBody(req, CommentBody);
  return json(await editComment(id, member.id, body));
});

export const DELETE = route(async (req: Request, ctx: Ctx) => {
  const member = await requireMember(req);
  const id = uuidParam((await ctx.params).id);
  const isAdmin = !!(await verifyCookie(readCookie(req, 'admin'), 'admin'));
  await deleteComment(id, member.id, isAdmin);
  return noContent();
});
