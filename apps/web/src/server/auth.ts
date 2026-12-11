import { createHash, timingSafeEqual } from 'node:crypto';
import { eq } from 'drizzle-orm';
import { jwtVerify, SignJWT } from 'jose';
import { getDb } from './db/index.ts';
import { members } from './db/schema.ts';
import { HttpError } from './http.ts';

export type CookieType = 'gate' | 'member' | 'admin';
export type CookiePayload = { t: CookieType; mid?: string };

const DAY = 24 * 60 * 60;
export const COOKIE_MAX_AGE: Record<CookieType, number> = { gate: 90 * DAY, member: 90 * DAY, admin: 30 * DAY };

let delayMs = 1000;
export function setFailDelayMs(ms: number): void {
  delayMs = ms;
}
export function failDelay(): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, delayMs));
}

const secret = () => new TextEncoder().encode(process.env.SESSION_SECRET);

export function signCookie(payload: CookiePayload): Promise<string> {
  return new SignJWT({ ...payload })
    .setProtectedHeader({ alg: 'HS256' })
    .setExpirationTime(`${COOKIE_MAX_AGE[payload.t]}s`)
    .sign(secret());
}

export async function verifyCookie(token: string | undefined, type: CookieType): Promise<CookiePayload | null> {
  if (!token) return null;
  try {
    const { payload } = await jwtVerify(token, secret(), { algorithms: ['HS256'] });
    return payload.t === type ? { t: type, mid: typeof payload.mid === 'string' ? payload.mid : undefined } : null;
  } catch {
    return null;
  }
}

// AUTH-4: `Secure` whenever the request came in over https (every request on Vercel). Browsers such as
// WebKit refuse Secure cookies on http://localhost, so plain-http local and e2e runs get none.
function isHttps(req: Request): boolean {
  const proto = req.headers.get('x-forwarded-proto')?.split(',')[0]?.trim();
  return (proto ?? new URL(req.url).protocol.replace(':', '')) === 'https';
}

export function setCookieHeader(req: Request, name: string, token: string, maxAge: number): string {
  const secure = isHttps(req) ? '; Secure' : '';
  return `${name}=${token}; HttpOnly; SameSite=Lax; Path=/; Max-Age=${maxAge}${secure}`;
}

export function clearCookieHeader(req: Request, name: string): string {
  return setCookieHeader(req, name, '', 0);
}

export function readCookie(req: Request, name: string): string | undefined {
  for (const part of (req.headers.get('cookie') ?? '').split(';')) {
    const i = part.indexOf('=');
    if (i > 0 && part.slice(0, i).trim() === name) return part.slice(i + 1).trim();
  }
  return undefined;
}

export async function requireGate(req: Request): Promise<void> {
  if (!(await verifyCookie(readCookie(req, 'gate'), 'gate'))) throw new HttpError(401, 'unauthorized', 'Gate required');
}

export async function activeMemberFromToken(token: string | undefined) {
  const payload = await verifyCookie(token, 'member');
  if (!payload?.mid) return null;
  const [row] = await getDb().select().from(members).where(eq(members.id, payload.mid));
  return row?.is_active ? row : null;
}

export async function requireMember(req: Request) {
  await requireGate(req);
  const row = await activeMemberFromToken(readCookie(req, 'member'));
  if (!row) throw new HttpError(403, 'forbidden', 'Member required');
  return row;
}

export async function requireAdmin(req: Request): Promise<void> {
  await requireGate(req);
  if (!(await verifyCookie(readCookie(req, 'admin'), 'admin'))) throw new HttpError(403, 'forbidden', 'Admin required');
}

const digest = (s: string) => createHash('sha256').update(s).digest();

export function requireToken(req: Request): void {
  const expected = process.env.ADMIN_API_TOKEN;
  const given = /^Bearer (.+)$/.exec(req.headers.get('authorization') ?? '')?.[1];
  if (!expected || !given || !timingSafeEqual(digest(given), digest(expected))) {
    throw new HttpError(401, 'unauthorized', 'Invalid token');
  }
}
