import { jwtVerify } from 'jose';
import { type NextRequest, NextResponse } from 'next/server';
import { isPublicPath } from '@/server/paths';

// Next 16 "proxy" (formerly middleware). Verifies only the gate cookie signature; no DB (API-5).
export async function proxy(req: NextRequest) {
  const { pathname } = req.nextUrl;
  if (isPublicPath(pathname)) return NextResponse.next();

  const token = req.cookies.get('gate')?.value;
  if (token) {
    try {
      const { payload } = await jwtVerify(token, new TextEncoder().encode(process.env.SESSION_SECRET), {
        algorithms: ['HS256'],
      });
      if (payload.t === 'gate') return NextResponse.next();
    } catch {
      // fall through to the rejection below
    }
  }

  if (pathname.startsWith('/api/')) {
    return NextResponse.json({ error: { code: 'unauthorized', message: 'Gate required' } }, { status: 401 });
  }
  return NextResponse.redirect(new URL('/enter', req.url));
}
