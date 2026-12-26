import type { SignedUrls } from '@stemroom/shared';
import { asc, eq } from 'drizzle-orm';
import { requireGate } from '@/server/auth';
import { getDb } from '@/server/db';
import { tracks } from '@/server/db/schema';
import { activeSongBySlug } from '@/server/dto';
import { json, route } from '@/server/http';
import { signGet, URL_TTL_SEC } from '@/server/r2';
import { signPractice } from '@/server/songs';

export const runtime = 'nodejs';

export const POST = route(async (req: Request, ctx: { params: Promise<{ slug: string }> }) => {
  await requireGate(req);
  const song = await activeSongBySlug((await ctx.params).slug);
  const rows = await getDb().select().from(tracks).where(eq(tracks.song_id, song.id)).orderBy(asc(tracks.position));
  const body: SignedUrls = {
    tracks: await Promise.all(
      rows.map(async (t) => ({ slot: t.slot, audioUrl: await signGet(t.object_key), peaksUrl: await signGet(t.peaks_key), flacUrl: t.flac_key && (await signGet(t.flac_key)) })),
    ),
    practice: await signPractice(song.practice),
    expiresAt: new Date(Date.now() + URL_TTL_SEC * 1000).toISOString(),
  };
  return json(body);
});
