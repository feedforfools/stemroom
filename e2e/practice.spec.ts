import { devices, expect, test } from '@playwright/test';
import type { Page } from '@playwright/test';
import { commentItem, createMember, SONG_SLUG, signInAs } from './helpers.ts';

// The phone page in every project: Chromium runs it with the identity of an iPhone.
const { defaultBrowserType: _, ...iPhone } = devices['iPhone 13'];
test.use(iPhone);

const audio = (page: Page) => page.locator('audio').evaluate((a: HTMLAudioElement) => ({ sec: a.currentTime, paused: a.paused, file: new URL(a.src).pathname.split('/').slice(-2).join('/') }));

test('PH: a phone plays the song without the own part, switches version in place and jumps to sections', async ({ page }) => {
  await signInAs(page, await createMember('Phone bass', ['bass']));
  await page.goto(`/songs/${SONG_SLUG}?phone=1`);
  await expect(page.getByRole('button', { name: 'Without Bass' })).toHaveAttribute('aria-pressed', 'true');
  expect((await audio(page)).file).toBe('practice/no-bass.m4a');

  await page.getByRole('button', { name: 'Play', exact: true }).click();
  await expect.poll(async () => (await audio(page)).sec).toBeGreaterThan(1);

  // another version goes on from the same place, still playing
  for (const [button, file] of [['Full song', 'practice/full.m4a'], ['Only Bass', 'aac/bass.m4a']] as const) {
    const before = (await audio(page)).sec;
    await page.getByRole('button', { name: button }).click();
    await expect.poll(async () => (await audio(page)).sec).toBeGreaterThan(before);
    expect(await audio(page)).toMatchObject({ file, paused: false });
  }

  // another instrument
  await page.getByLabel('Instrument:').selectOption({ label: 'Drums' });
  await page.getByRole('button', { name: 'Without Drums' }).click();
  await expect.poll(async () => (await audio(page)).file).toBe('practice/no-drums.m4a');

  await page.getByRole('button', { name: 'Pause', exact: true }).click();
  await expect(page.getByRole('button', { name: 'Play', exact: true })).toBeVisible();
  const section = page.getByRole('region', { name: 'Sections' }).getByRole('button').nth(1);
  await section.click();
  await expect(section).toHaveAttribute('aria-current', 'true');
  await expect.poll(async () => (await audio(page)).sec).toBeGreaterThan(1);
  // Pause also counts when it was pressed while the version was still loading
  await page.waitForTimeout(500);
  expect((await audio(page)).paused).toBe(true);
});

test('PH: comments work on the phone page, and the full mixer is one tap away', async ({ page }) => {
  await signInAs(page, await createMember('Phone'));
  await page.goto(`/songs/${SONG_SLUG}?phone=1`);
  await expect(page.getByRole('button', { name: 'Full song' })).toHaveAttribute('aria-pressed', 'true'); // no own part
  await page.getByRole('button', { name: '+ New comment' }).click();
  const text = `From the phone ${Date.now()}`;
  await page.getByRole('form', { name: 'New comment' }).getByLabel('Comment', { exact: true }).fill(text);
  await page.getByRole('button', { name: 'Post', exact: true }).click();
  await expect(commentItem(page.getByRole('main'), text)).toBeVisible();
  await page.getByRole('link', { name: 'Open the full mixer' }).click();
  await expect(page.getByRole('button', { name: 'Mixer', exact: true })).toBeVisible();
});
