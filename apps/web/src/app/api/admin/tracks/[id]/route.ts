import { TrackPatch } from '@stemroom/shared';
import { eq } from 'drizzle-orm';
import { requireAdmin } from '@/server/auth';
import { getDb } from '@/server/db';
import { tracks } from '@/server/db/schema';
import { trackDto, uuidParam } from '@/server/dto';
import { HttpError, json, parseBody, route } from '@/server/http';

export const runtime = 'nodejs';

export const PATCH = route(async (req: Request, ctx: { params: Promise<{ id: string }> }) => {
  await requireAdmin(req);
  const id = uuidParam((await ctx.params).id);
  const p = await parseBody(req, TrackPatch);
  const set = {
    display_name: p.displayName,
    role: p.role,
    color: p.color,
    position: p.position,
    default_gain_db: p.defaultGainDb,
    default_pan: p.defaultPan,
  };
  const db = getDb();
  const hasChange = Object.values(set).some((v) => v !== undefined);
  const [row] = hasChange
    ? await db.update(tracks).set(set).where(eq(tracks.id, id)).returning()
    : await db.select().from(tracks).where(eq(tracks.id, id));
  if (!row) throw new HttpError(404, 'not_found', 'Track not found');
  return json(trackDto(row));
});
