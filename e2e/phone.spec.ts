import { expect, test } from '@playwright/test';
import { createMember, openSong, signInAs, waitReady } from './helpers.ts';

test.beforeEach(({}, testInfo) => {
  test.skip(testInfo.project.name !== 'mobile', 'Phone layout only');
});

test.describe('phone layout', () => {
  test.beforeEach(async ({ page }) => {
    await signInAs(page, await createMember('Phone'));
    await openSong(page);
    await waitReady(page);
  });

  test('the transport stays visible after scrolling', async ({ page }) => {
    const play = page.getByRole('button', { name: 'Play', exact: true });
    await expect(play).toBeInViewport();
    await page.mouse.move(200, 500);
    await page.mouse.wheel(0, 1500);
    await page.evaluate(() => window.scrollTo(0, document.body.scrollHeight));
    await expect(play).toBeInViewport();
    await expect(page.getByRole('button', { name: 'Stop', exact: true })).toBeInViewport();
  });

  test('tapping a track name opens its sheet with a fader', async ({ page }) => {
    await page.getByRole('button', { name: 'Lead vocal', exact: true }).click();
    const sheet = page.getByRole('dialog', { name: 'Lead vocal' });
    await expect(sheet).toBeVisible();
    await expect(sheet.getByRole('slider', { name: 'Lead vocal volume' })).toBeVisible();
  });

  test('the Mixer button opens the full mixer sheet', async ({ page }) => {
    await page.getByRole('button', { name: 'Mixer', exact: true }).click();
    const sheet = page.getByRole('dialog', { name: 'Mixer' });
    await expect(sheet).toBeVisible();
    await expect(sheet.getByRole('slider', { name: 'Keys volume' })).toBeVisible();
    await expect(sheet.getByRole('slider', { name: 'Master' })).toBeVisible();
  });

  test('the Comments button opens the comments sheet', async ({ page }) => {
    await page.getByRole('button', { name: /^Open comments \(\d+ open\)$/ }).click();
    const sheet = page.getByRole('dialog', { name: 'Comments' });
    await expect(sheet).toBeVisible();
    await expect(sheet.getByRole('button', { name: '+ New comment' })).toBeVisible();
  });
});
