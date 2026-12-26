import { expect, request as pwRequest } from '@playwright/test';
import type { Browser, Locator, Page } from '@playwright/test';
import { ADMIN_PASSWORD, BAND_PASSWORD, BASE_URL, SONG_SLUG, SONG_TITLE } from './constants.ts';

export { ADMIN_PASSWORD, BAND_PASSWORD, SONG_SLUG, SONG_TITLE };

export type Member = { id: string; name: string; shortName: string };

let counter = 0;
/** A name that is unique across tests, projects and runs (all projects share one database). */
export const unique = (prefix: string): string => `${prefix} ${Date.now().toString(36)}${(counter++).toString(36)}`;

export const isPhone = (page: Page): boolean => (page.viewportSize()?.width ?? 1280) < 768;

// ---- members and sessions ----

/** Creates a member through the admin API, using a separate request context (its own cookies). */
export async function createMember(label: string, roles: string[] = []): Promise<Member> {
  const api = await pwRequest.newContext({ baseURL: BASE_URL });
  try {
    expect((await api.post('/api/auth/enter', { data: { password: BAND_PASSWORD } })).status()).toBe(204);
    expect((await api.post('/api/auth/admin', { data: { password: ADMIN_PASSWORD } })).status()).toBe(204);
    const name = unique(label);
    const shortName = `E${Math.random().toString(36).slice(2, 8)}`;
    const res = await api.post('/api/admin/members', { data: { name, shortName, color: '#38bdf8', roles } });
    expect(res.status()).toBe(201);
    return { ...(await res.json()), name, shortName } as Member;
  } finally {
    await api.dispose();
  }
}

/** Fast sign-in through the API (the UI path is covered by the auth spec): band password, then the member. */
export async function signInAs(page: Page, member: Member): Promise<void> {
  const r = page.request; // shares the cookies of the page's context
  expect((await r.post('/api/auth/enter', { data: { password: BAND_PASSWORD } })).status()).toBe(204);
  expect((await r.post('/api/auth/member', { data: { memberId: member.id } })).status()).toBe(204);
}

/** A second, independent browser context signed in as `member`. */
export async function openAs(browser: Browser, member: Member): Promise<Page> {
  const page = await (await browser.newContext()).newPage();
  await signInAs(page, member);
  return page;
}

export async function enterBand(page: Page, password = BAND_PASSWORD): Promise<void> {
  await page.goto('/enter');
  await page.getByLabel('Band password').fill(password);
  await page.getByRole('button', { name: 'Enter' }).click();
}

export async function pickMember(page: Page, name: string): Promise<void> {
  await page.getByRole('button', { name, exact: true }).click();
  await expect(page).toHaveURL('/');
}

/** Admin login through the UI; needs the gate cookie first. */
export async function adminLogin(page: Page): Promise<void> {
  await page.goto('/admin');
  await page.getByLabel('Admin password').fill(ADMIN_PASSWORD);
  await page.getByRole('button', { name: 'Log in' }).click();
  await expect(page.getByRole('link', { name: 'Songs', exact: true }).first()).toBeVisible();
}

/** Band gate through the API, then the admin login through the UI. */
export async function signInAsAdmin(page: Page): Promise<void> {
  expect((await page.request.post('/api/auth/enter', { data: { password: BAND_PASSWORD } })).status()).toBe(204);
  await adminLogin(page);
}

// ---- song page and engine ----

type Hook = { getState(): string; getPosition(): number; getLevels(): Record<string, number> };
declare global {
  interface Window {
    __stemroom?: Hook;
  }
}

export const engineState = (page: Page) => page.evaluate(() => window.__stemroom?.getState());
export const position = (page: Page) => page.evaluate(() => window.__stemroom?.getPosition() ?? Number.NaN);

export async function waitReady(page: Page): Promise<void> {
  await page.waitForFunction(() => window.__stemroom?.getState() === 'ready', undefined, { timeout: 90_000 });
}

export async function openSong(page: Page): Promise<void> {
  await page.goto('/');
  await page.getByRole('link', { name: new RegExp(SONG_TITLE) }).click();
  await expect(page).toHaveURL(`/songs/${SONG_SLUG}`);
  // Phones get the practice player (practice.spec.ts); the other specs test the mixer.
  if (isPhone(page)) await page.goto(`/songs/${SONG_SLUG}?mixer=1`);
}

// ---- timeline geometry ----
export async function laneBox(page: Page, index: number) {
  const canvas = page.locator('canvas[data-stem]').nth(index);
  await canvas.scrollIntoViewIfNeeded();
  const box = await canvas.boundingBox();
  if (!box) throw new Error(`canvas ${index} has no box`);
  return box;
}

export async function rulerBox(page: Page) {
  const ruler = page.locator('[data-ruler]');
  const box = await ruler.boundingBox();
  if (!box) throw new Error('Ruler has no box');
  return { x: box.x, width: box.width, y: box.y + box.height / 2 };
}

export const SONG_SEC = 30;
export const BAR_SEC = 2.4; // fixture song: 100 BPM, 4/4

/** Mouse drag between two song times on the ruler (a loop drag) or on a lane (a comment range). */
export async function drag(page: Page, area: { x: number; width: number; y: number }, fromSec: number, toSec: number): Promise<void> {
  const at = (sec: number) => area.x + (sec / SONG_SEC) * area.width;
  await page.mouse.move(at(fromSec), area.y);
  await page.mouse.down();
  await page.mouse.move(at((fromSec + toSec) / 2), area.y, { steps: 4 });
  await page.mouse.move(at(toSec), area.y, { steps: 4 });
  await page.mouse.up();
}

export async function dragRuler(page: Page, fromSec: number, toSec: number): Promise<void> {
  await drag(page, await rulerBox(page), fromSec, toSec);
}

export async function dragLane(page: Page, laneIndex: number, fromSec: number, toSec: number): Promise<void> {
  const b = await laneBox(page, laneIndex);
  await drag(page, { x: b.x, width: b.width, y: b.y + b.height / 2 }, fromSec, toSec);
}

// The mixer is a bottom panel on desktop and a full sheet on phones.
export async function withMixer<T>(page: Page, fn: (scope: Locator) => Promise<T>): Promise<T> {
  const panel = page.getByRole(isPhone(page) ? 'dialog' : 'region', { name: 'Mixer', exact: true });
  await page.getByRole('button', { name: 'Mixer', exact: true }).click();
  await expect(panel).toBeVisible();
  try {
    return await fn(panel);
  } finally {
    await panel.getByRole('button', { name: 'Close', exact: true }).click();
    await expect(panel).toBeHidden();
  }
}

// ---- comments panel: a side panel on desktop, a full sheet on phones ----

export async function openComments(page: Page): Promise<Locator> {
  if (isPhone(page)) {
    const sheet = page.getByRole('dialog', { name: 'Comments' });
    if (!(await sheet.isVisible())) await page.getByRole('button', { name: /^Open comments/ }).click();
    await expect(sheet).toBeVisible();
    return sheet;
  }
  const aside = page.getByRole('complementary', { name: 'Comments' });
  if (!(await aside.isVisible())) await page.getByRole('button', { name: /^Open comments/ }).click();
  await expect(aside.getByRole('button', { name: '+ New comment' })).toBeVisible();
  return aside;
}

export async function closeComments(page: Page): Promise<void> {
  if (!isPhone(page)) return;
  const sheet = page.getByRole('dialog', { name: 'Comments' });
  if (await sheet.isVisible()) {
    await sheet.getByRole('button', { name: 'Close', exact: true }).click();
    await expect(sheet).toBeHidden();
  }
}

/** The innermost list item (one comment) containing `text`; a thread item contains it too, so take the last. */
export const commentItem = (scope: Locator, text: string): Locator => scope.getByRole('listitem').filter({ hasText: text }).last();

export const threadButton = (scope: Locator, text: string): Locator => scope.getByRole('button', { name: new RegExp(text) });

/** The header of the open thread; it does not repeat the comment text. */
export const openThreadHeader = (scope: Locator): Locator => scope.locator('button[aria-expanded="true"]');

/** Posts the open composer (lane/range already chosen) and waits until the thread shows. */
export async function postDraft(scope: Locator, body: string): Promise<void> {
  const composer = scope.getByRole('form', { name: 'New comment' });
  await composer.getByLabel('Comment', { exact: true }).fill(body);
  await composer.getByRole('button', { name: 'Post', exact: true }).click();
  await expect(composer).toBeHidden();
  await expect(commentItem(scope, body)).toBeVisible();
}

/** Makes `page` re-poll the comments now. Chromium specs wait for the real 30 s poll instead. */
export async function nudgePoll(page: Page): Promise<void> {
  await page.bringToFront();
  await page.evaluate(() => window.dispatchEvent(new Event('focus')));
}
