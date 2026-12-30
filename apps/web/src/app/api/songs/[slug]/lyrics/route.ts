import { downloadName } from '@/features/player/format';
import { requireGate } from '@/server/auth';
import { activeSongBySlug } from '@/server/dto';
import { HttpError, route } from '@/server/http';
import { signGet } from '@/server/r2';

export const runtime = 'nodejs';

// DL-8: a plain link downloads the PDF; the signed URL is made at the click, so it is never too old.
export const GET = route(async (req: Request, ctx: { params: Promise<{ slug: string }> }) => {
  await requireGate(req);
  const song = await activeSongBySlug((await ctx.params).slug);
  if (!song.lyrics_key) throw new HttpError(404, 'not_found', 'This song has no lyrics yet');
  const url = await signGet(song.lyrics_key, `${downloadName(song.title, 'Lyrics')}.pdf`);
  return new Response(null, { status: 302, headers: { Location: url, 'Cache-Control': 'no-store' } });
});
