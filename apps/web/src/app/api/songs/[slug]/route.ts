import type { SongManifest } from '@stemroom/shared';
import { asc, eq } from 'drizzle-orm';
import { requireGate } from '@/server/auth';
import { getDb } from '@/server/db';
import { tracks } from '@/server/db/schema';
import { activeSongBySlug, trackDto } from '@/server/dto';
import { json, route } from '@/server/http';
import { signGet, URL_TTL_SEC } from '@/server/r2';

export const runtime = 'nodejs';

export const GET = route(async (req: Request, ctx: { params: Promise<{ slug: string }> }) => {
  await requireGate(req);
  const song = await activeSongBySlug((await ctx.params).slug);
  const rows = await getDb().select().from(tracks).where(eq(tracks.song_id, song.id)).orderBy(asc(tracks.position));
  const manifest: SongManifest = {
    id: song.id,
    slug: song.slug,
    title: song.title,
    artist: song.artist,
    key: song.music_key,
    notes: song.notes,
    durationSec: song.duration_sec,
    revision: song.revision,
    tempoMap: song.tempo_map,
    tempoOffsetSec: song.tempo_offset_sec,
    tracks: await Promise.all(
      rows.map(async (t) => ({
        ...trackDto(t),
        audioUrl: await signGet(t.object_key),
        peaksUrl: await signGet(t.peaks_key),
      })),
    ),
    urlsExpireAt: new Date(Date.now() + URL_TTL_SEC * 1000).toISOString(),
  };
  return json(manifest);
});
