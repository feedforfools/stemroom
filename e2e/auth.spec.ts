import { readdirSync, readFileSync } from 'node:fs';
import path from 'node:path';
import { expect, test } from '@playwright/test';
import { enterBand, isPhone, pickMember } from './helpers.ts';

test('flow 1: a wrong band password shows an error; the right one opens /who', async ({ page }) => {
  await enterBand(page, 'definitely-not-the-password');
  await expect(page.getByText('Wrong password', { exact: true })).toBeVisible();
  await expect(page).toHaveURL(/\/enter$/);

  await enterBand(page);
  await expect(page).toHaveURL(/\/who$/);
  await expect(page.getByRole('heading', { name: 'Who are you?' })).toBeVisible();
});

test('switching profiles updates the setlist header and preserves the theme', async ({ page }) => {
  await enterBand(page);
  await expect(page).toHaveURL(/\/who$/);
  await page.getByRole('button', { name: 'Switch to light theme' }).click();
  await pickMember(page, 'Alice');
  const member = page.getByRole('link', { name: 'Switch member' });
  await expect(member).toContainText('Ali');
  await member.click();
  await pickMember(page, 'Bruno');
  await expect(member).toContainText('Bru');
  await expect(page.getByRole('button', { name: 'Switch to dark theme' })).toBeVisible();
  await expect(page.getByText(isPhone(page) ? /songs ready$/ : 'Total time')).toBeVisible();
});

// Every API route handler, found on disk: [method, url with dummy dynamic segments].
function apiRoutes(): { method: string; url: string }[] {
  const dir = path.resolve(import.meta.dirname, '../apps/web/src/app/api');
  const out: { method: string; url: string }[] = [];
  for (const rel of readdirSync(dir, { recursive: true, encoding: 'utf8' })) {
    if (path.basename(rel) !== 'route.ts') continue;
    const url =
      '/api/' +
      path
        .dirname(rel)
        .split(path.sep)
        .map((seg) => (seg === '[id]' ? '00000000-0000-4000-8000-000000000000' : seg.startsWith('[') ? 'no-such-slug' : seg))
        .join('/');
    const src = readFileSync(path.join(dir, rel), 'utf8');
    const methods = [...src.matchAll(/export\s+(?:const|async\s+function|function)\s+(GET|POST|PUT|PATCH|DELETE)\b/g)].map((m) => m[1]!);
    for (const method of methods) out.push({ method, url });
  }
  return out;
}

test('flow 11: without cookies every /api route except /api/auth/enter returns 401', async ({ request }) => {
  const routes = apiRoutes();
  expect(routes.length, 'route enumeration found the API').toBeGreaterThan(20);
  expect(routes.some((r) => r.method !== 'GET'), 'non-GET methods are enumerated too').toBe(true);

  for (const { method, url } of routes) {
    if (method === 'POST' && url === '/api/auth/enter') continue; // the one public route
    const res = await request.fetch(url, { method, data: method === 'GET' ? undefined : {} });
    // /api/auth/logout is public in src/server/paths.ts (it only clears cookies): 204, not 401.
    const expected = method === 'POST' && url === '/api/auth/logout' ? 204 : 401;
    expect(res.status(), `${method} ${url}`).toBe(expected);
  }
});
