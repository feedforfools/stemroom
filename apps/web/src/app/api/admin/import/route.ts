import { ImportManifest } from '@stemroom/shared';
import { requireToken } from '@/server/auth';
import { getDb } from '@/server/db';
import { json, parseBody, route } from '@/server/http';
import { importSong } from '@/server/import';

export const runtime = 'nodejs';

export const POST = route(async (req: Request) => {
  requireToken(req);
  return json(await importSong(getDb(), await parseBody(req, ImportManifest)));
});
