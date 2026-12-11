import { activeMemberFromToken, readCookie, requireGate } from '@/server/auth';
import { json, route } from '@/server/http';
import { listSongs } from '@/server/songs';

export const runtime = 'nodejs';

export const GET = route(async (req: Request) => {
  await requireGate(req);
  const member = await activeMemberFromToken(readCookie(req, 'member'));
  return json(await listSongs(member?.id ?? null));
});
