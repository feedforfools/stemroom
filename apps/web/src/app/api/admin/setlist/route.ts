import { SetlistPut } from '@stemroom/shared';
import { eq, inArray } from 'drizzle-orm';
import { requireAdmin } from '@/server/auth';
import { getDb } from '@/server/db';
import { songs } from '@/server/db/schema';
import { HttpError, noContent, parseBody, route } from '@/server/http';

export const runtime = 'nodejs';

export const PUT = route(async (req: Request) => {
  await requireAdmin(req);
  const { songIds } = await parseBody(req, SetlistPut);
  await getDb().transaction(async (tx) => {
    const found = await tx.select({ id: songs.id }).from(songs).where(inArray(songs.id, songIds));
    if (new Set(songIds).size !== songIds.length || found.length !== songIds.length) {
      throw new HttpError(400, 'validation', 'songIds must be unique and exist');
    }
    for (const [i, id] of songIds.entries()) {
      await tx.update(songs).set({ setlist_position: i + 1 }).where(eq(songs.id, id));
    }
  });
  return noContent();
});
