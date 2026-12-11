import { CommentCreate } from '@stemroom/shared';
import { requireGate, requireMember } from '@/server/auth';
import { commentsEtag, createThread, listThreads } from '@/server/comments';
import { activeSongBySlug } from '@/server/dto';
import { json, parseBody, route } from '@/server/http';

export const runtime = 'nodejs';

type Ctx = { params: Promise<{ slug: string }> };

// API-2: ETag + 304
export const GET = route(async (req: Request, ctx: Ctx) => {
  await requireGate(req);
  const song = await activeSongBySlug((await ctx.params).slug);
  const etag = await commentsEtag(song.id);
  const headers = { ETag: etag, 'Cache-Control': 'no-store' };
  if (req.headers.get('if-none-match') === etag) return new Response(null, { status: 304, headers });
  return json({ threads: await listThreads(song.id) }, 200, headers);
});

// CM-1..CM-3
export const POST = route(async (req: Request, ctx: Ctx) => {
  const member = await requireMember(req);
  const song = await activeSongBySlug((await ctx.params).slug);
  const input = await parseBody(req, CommentCreate);
  return json(await createThread(song, member.id, input), 201);
});
