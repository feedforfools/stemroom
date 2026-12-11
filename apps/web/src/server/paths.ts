const PUBLIC_EXACT = new Set([
  '/enter',
  '/api/auth/enter',
  '/api/auth/logout',
  '/api/admin/import', // uses the bearer token instead of the gate cookie
  '/robots.txt',
  '/favicon.ico',
]);
const PUBLIC_PREFIXES = ['/_next/', '/count/'];

// AUTH-1: paths reachable without a gate cookie.
export function isPublicPath(pathname: string): boolean {
  return PUBLIC_EXACT.has(pathname) || PUBLIC_PREFIXES.some((p) => pathname.startsWith(p));
}
