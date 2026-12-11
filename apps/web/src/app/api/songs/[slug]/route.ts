import { requireGate } from '@/server/auth';
import { HttpError, json, route } from '@/server/http';
import { getManifest } from '@/server/songs';

export const runtime = 'nodejs';

export const GET = route(async (req: Request, ctx: { params: Promise<{ slug: string }> }) => {
  await requireGate(req);
  const manifest = await getManifest((await ctx.params).slug);
  if (!manifest) throw new HttpError(404, 'not_found', 'Song not found');
  return json(manifest);
});
