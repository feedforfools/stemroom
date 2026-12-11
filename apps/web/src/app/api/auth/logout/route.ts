import { clearCookieHeader } from '@/server/auth';
import { noContent, route } from '@/server/http';

export const runtime = 'nodejs';

export const POST = route(async (req: Request) => {
  const headers = new Headers();
  for (const name of ['gate', 'member', 'admin']) headers.append('Set-Cookie', clearCookieHeader(req, name));
  return noContent(headers);
});
