import { EnterRequest } from '@stemroom/shared';
import { COOKIE_MAX_AGE, failDelay, setCookieHeader, signCookie } from '@/server/auth';
import { HttpError, noContent, parseBody, route } from '@/server/http';
import { verifyPassword } from '@/server/password';

export const runtime = 'nodejs';

export const POST = route(async (req: Request) => {
  const { password } = await parseBody(req, EnterRequest);
  if (!(await verifyPassword(password, process.env.BAND_PASSWORD_HASH))) {
    await failDelay();
    throw new HttpError(401, 'unauthorized', 'Wrong password');
  }
  const token = await signCookie({ t: 'gate' });
  return noContent({ 'Set-Cookie': setCookieHeader(req, 'gate', token, COOKIE_MAX_AGE.gate) });
});
