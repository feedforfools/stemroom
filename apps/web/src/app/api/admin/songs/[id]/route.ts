import { SongPatch } from '@stemroom/shared';
import { eq, sql } from 'drizzle-orm';
import { requireAdmin } from '@/server/auth';
import { getDb } from '@/server/db';
import { songs } from '@/server/db/schema';
import { uuidParam } from '@/server/dto';
import { HttpError, json, parseBody, route } from '@/server/http';

export const runtime = 'nodejs';

export const PATCH = route(async (req: Request, ctx: { params: Promise<{ id: string }> }) => {
  await requireAdmin(req);
  const id = uuidParam((await ctx.params).id);
  const p = await parseBody(req, SongPatch);
  const set = {
    title: p.title,
    artist: p.artist,
    music_key: p.key,
    transpose_semitones: p.transposeSemitones,
    notes: p.notes,
    is_archived: p.isArchived,
    tempo_offset_sec: p.tempoOffsetSec,
  };
  const db = getDb();
  const hasChange = Object.values(set).some((v) => v !== undefined);
  const [s] = hasChange
    ? await db.update(songs).set({ ...set, updated_at: sql`now()` }).where(eq(songs.id, id)).returning()
    : await db.select().from(songs).where(eq(songs.id, id));
  if (!s) throw new HttpError(404, 'not_found', 'Song not found');
  return json({
    id: s.id,
    slug: s.slug,
    title: s.title,
    artist: s.artist,
    key: s.music_key,
    transposeSemitones: s.transpose_semitones,
    notes: s.notes,
    isArchived: s.is_archived,
    tempoOffsetSec: s.tempo_offset_sec,
    setlistPosition: s.setlist_position,
    revision: s.revision,
    durationSec: s.duration_sec,
  });
});
