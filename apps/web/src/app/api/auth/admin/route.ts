import { AdminLoginRequest } from '@stemroom/shared';
import { COOKIE_MAX_AGE, failDelay, requireGate, setCookieHeader, signCookie } from '@/server/auth';
import { HttpError, noContent, parseBody, route } from '@/server/http';
import { verifyPassword } from '@/server/password';

export const runtime = 'nodejs';

export const POST = route(async (req: Request) => {
  await requireGate(req);
  const { password } = await parseBody(req, AdminLoginRequest);
  if (!(await verifyPassword(password, process.env.ADMIN_PASSWORD_HASH))) {
    await failDelay();
    throw new HttpError(401, 'unauthorized', 'Wrong password');
  }
  const token = await signCookie({ t: 'admin' });
  return noContent({ 'Set-Cookie': setCookieHeader(req, 'admin', token, COOKIE_MAX_AGE.admin) });
});
