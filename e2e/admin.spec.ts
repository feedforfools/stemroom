import { expect, test } from '@playwright/test';
import { signInAsAdmin, SONG_TITLE, unique } from './helpers.ts';

test('flow 10: the admin logs in and adds a member', async ({ page }) => {
  await signInAsAdmin(page);
  await page.getByRole('link', { name: 'Members', exact: true }).first().click();
  await expect(page.getByRole('heading', { name: 'Add member' })).toBeVisible();

  const name = unique('Added');
  const shortName = `A${Math.random().toString(36).slice(2, 7)}`;
  await page.getByLabel('Name', { exact: true }).fill(name);
  await page.getByLabel('Short name', { exact: true }).fill(shortName);
  await page.getByRole('button', { name: 'Add', exact: true }).click();
  await expect(page.getByLabel(`Name of ${name}`, { exact: true })).toBeVisible();
  await expect(page.getByLabel(`Short name of ${name}`, { exact: true })).toHaveValue(shortName);

  const keys = page.getByRole('group', { name: `Roles of ${name}` }).getByRole('checkbox', { name: 'keys' });
  await keys.check();
  await page.getByRole('button', { name: `Save ${name}`, exact: true }).click();
  await expect(page.getByText('Saved', { exact: true })).toBeVisible();
  await page.reload();
  await expect(keys).toBeChecked();

  // The new member can be picked on /who.
  await page.goto('/who');
  await expect(page.getByRole('button', { name, exact: true })).toBeVisible();
});

test('the track editor saves pan changes and fits the viewport', async ({ page }) => {
  await signInAsAdmin(page);
  await page.goto('/admin/songs');
  await page.getByRole('link', { name: SONG_TITLE, exact: true }).click();
  const tracks = page.getByRole('region', { name: 'Tracks' });
  const pan = tracks.getByLabel('Default pan of Lead vocal', { exact: false });
  const original = await pan.inputValue();
  const changed = original === '20' ? '-20' : '20';
  const save = async (value: string) => {
    await pan.fill(value);
    await tracks.getByRole('button', { name: 'Save Lead vocal' }).click();
    await expect(tracks.getByText('Saved', { exact: true })).toBeVisible();
  };
  expect(await tracks.evaluate((el) => el.scrollWidth <= el.clientWidth)).toBe(true);
  try {
    await save(changed);
    await page.reload();
    await expect(pan).toHaveValue(changed);
  } finally {
    await page.reload();
    if ((await pan.inputValue()) !== original) await save(original);
  }
});

test('flow 10: the admin reorders the setlist', async ({ page }) => {
  await signInAsAdmin(page);
  await page.goto('/admin/songs');
  const rows = page.locator('ol > li');
  const count = await rows.count();
  expect(count).toBeGreaterThanOrEqual(1);

  if (count < 2) {
    // One song: both move buttons are disabled, so no PUT /api/admin/setlist can be sent from the UI.
    await expect(page.getByRole('button', { name: `Move ${SONG_TITLE} up` })).toBeDisabled();
    await expect(page.getByRole('button', { name: `Move ${SONG_TITLE} down` })).toBeDisabled();
    test.fixme(true, 'needs a second song');
  }

  const titles = async () => rows.locator('a').allInnerTexts();
  const before = await titles();
  const put = page.waitForResponse((r) => r.url().endsWith('/api/admin/setlist') && r.request().method() === 'PUT');
  await page.getByRole('button', { name: `Move ${before[0]} down` }).click();
  expect((await put).ok()).toBe(true);
  expect(await titles()).toEqual([before[1], before[0], ...before.slice(2)]);
  // Restore the order.
  const back = page.waitForResponse((r) => r.url().endsWith('/api/admin/setlist') && r.request().method() === 'PUT');
  await page.getByRole('button', { name: `Move ${before[0]} up` }).click();
  expect((await back).ok()).toBe(true);
  expect(await titles()).toEqual(before);
});

test('flow 10: the admin archives a song and brings it back', async ({ page }) => {
  await signInAsAdmin(page);
  await page.goto('/admin/songs');
  try {
    await page.getByRole('button', { name: `Archive ${SONG_TITLE}` }).click();
    await expect(page.getByRole('button', { name: `Unarchive ${SONG_TITLE}` })).toBeVisible();
    await expect(page.getByRole('button', { name: `Archive ${SONG_TITLE}`, exact: true })).toHaveCount(0);
  } finally {
    // Always restore: later tests need the song in the setlist.
    await page.goto('/admin/songs');
    const unarchive = page.getByRole('button', { name: `Unarchive ${SONG_TITLE}` });
    if (await unarchive.isVisible()) await unarchive.click();
  }
  await expect(page.getByRole('button', { name: `Archive ${SONG_TITLE}`, exact: true })).toBeVisible();
  await expect(page.getByRole('button', { name: `Unarchive ${SONG_TITLE}` })).toHaveCount(0);
});

test('flow 10: the admin changes the tempo offset and restores it', async ({ page }) => {
  await signInAsAdmin(page);
  await page.goto('/admin/songs');
  await page.getByRole('link', { name: SONG_TITLE, exact: true }).click();
  const tempo = page.getByRole('region', { name: 'Tempo map' });
  const offset = tempo.getByLabel('Tempo offset (ms)');
  const original = await offset.inputValue();
  const changed = String(Number(original) + 25);

  const save = async (value: string) => {
    await offset.fill(value);
    await tempo.getByRole('button', { name: 'Save', exact: true }).click();
    await expect(tempo.getByRole('status')).toHaveText('Saved');
  };
  try {
    await save(changed);
    await page.reload();
    await expect(tempo.getByLabel('Tempo offset (ms)')).toHaveValue(changed);
  } finally {
    await page.goto(page.url());
    await save(original);
  }
  await page.reload();
  await expect(tempo.getByLabel('Tempo offset (ms)')).toHaveValue(original);
});
