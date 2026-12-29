import { devices, expect, test } from '@playwright/test';
import type { Page } from '@playwright/test';
import { commentItem, createMember, engineState, position, SONG_SLUG, SONG_TITLE, signInAs, waitReady } from './helpers.ts';

// The phone pages in every project: Chromium runs them with the identity of an iPhone.
const { defaultBrowserType: _, ...iPhone } = devices['iPhone 13'];
test.use(iPhone);

const button = (page: Page, name: string) => page.getByRole('button', { name, exact: true });

/** The channels that sound within one second. BACKING = the mix of the band. */
const sounding = (page: Page) =>
  page.evaluate(async () => {
    const heard = new Set<string>();
    for (let i = 0; i < 40; i++) {
      for (const [id, level] of Object.entries(window.__stemroom!.getLevels())) if (level > 0.001) heard.add(id);
      await new Promise((r) => setTimeout(r, 25));
    }
    return [...heard].sort();
  });

async function open(page: Page, label: string, roles: string[]) {
  await signInAs(page, await createMember(label, roles));
  await page.goto(`/songs/${SONG_SLUG}`);
}

test('PH-3, PH-4: the slider, click and part decide what sounds', async ({ page }) => {
  await open(page, 'Phone bass', ['bass']);
  await button(page, 'Play').click(); // while it loads: it starts by itself
  await expect.poll(() => engineState(page), { timeout: 60_000 }).toBe('playing');
  await expect.poll(() => sounding(page)).toEqual(['BACKING', 'BASS']);

  await button(page, 'Only the band').click();
  await expect.poll(() => sounding(page)).toEqual(['BACKING']);
  await button(page, 'Click').click();
  await expect.poll(() => sounding(page)).toEqual(['BACKING', 'CLICK']);
  await button(page, 'Click').click();
  await button(page, 'Only Bass').click();
  await expect.poll(() => sounding(page)).toEqual(['BASS']);
  await page.getByRole('slider', { name: 'Balance between the band and your part' }).fill('4'); // catches in the middle
  await expect(page.getByText('The whole song')).toBeVisible();

  await button(page, 'Your part: Bass').click();
  await button(page, 'Loading times').click();
  await expect(page.locator('pre')).toContainText('first sound');
  await page.getByRole('dialog').getByRole('button', { name: 'Close', exact: true }).click();

  // another part: the same place, still playing
  const before = await position(page);
  await button(page, 'Your part: Bass').click();
  await button(page, 'Drums').click();
  await expect.poll(() => engineState(page), { timeout: 60_000 }).toBe('playing');
  expect(await position(page)).toBeGreaterThanOrEqual(before - 0.5);
  await expect.poll(() => sounding(page)).toEqual(['BACKING', 'DRUMS']);

  await button(page, 'Pause').click();
  await expect.poll(() => engineState(page)).toBe('paused');
});

test('EN-21: the song starts while it still downloads, and a jump waits for its audio', async ({ page, browserName }) => {
  test.skip(browserName !== 'chromium', 'only Chromium can slow the network down');
  await open(page, 'Phone slow', ['bass']);
  await waitReady(page);
  await page.evaluate(() => caches.delete('stemroom-audio-v1'));
  const cdp = await page.context().newCDPSession(page);
  await cdp.send('Network.emulateNetworkConditions', { offline: false, latency: 50, downloadThroughput: 100_000, uploadThroughput: 100_000 });
  const atEnd = () => page.evaluate(() => window.__stemroom!.isLoaded(1e6, 0));

  await button(page, 'Your part: Bass').click();
  await button(page, 'Keys').click();
  await button(page, 'Play').click();
  await expect(page.getByText('Loading…')).toBeVisible();
  await expect.poll(() => engineState(page), { timeout: 30_000 }).toBe('playing');
  expect(await atEnd()).toBe(false);

  const tape = page.getByRole('slider', { name: 'Position', exact: true });
  const before = Number(await tape.getAttribute('aria-valuenow'));
  const map = page.locator('canvas.map');
  await map.click({ position: { x: (await map.boundingBox())!.width - 6, y: 10 } }); // the last section
  await expect.poll(async () => Number(await tape.getAttribute('aria-valuenow'))).toBeGreaterThan(before + 3);
  const jumped = Number(await tape.getAttribute('aria-valuenow'));
  await expect(page.getByText('Loading…')).toBeVisible();
  await expect(button(page, 'Pause')).toBeVisible();
  await expect(page.getByText('Loading…')).toBeHidden({ timeout: 60_000 });
  expect(await engineState(page)).toBe('playing');
  expect(await position(page)).toBeGreaterThanOrEqual(jumped - 1);
  await expect.poll(() => sounding(page)).toEqual(['BACKING', 'KEYS']);
});

test('PH-1: drag, sections and repeat', async ({ page }) => {
  await open(page, 'Phone drums', ['drums']);
  await waitReady(page);
  const tape = page.getByRole('slider', { name: 'Position', exact: true });
  const sec = async () => Number(await tape.getAttribute('aria-valuenow'));
  const section = page.getByRole('region', { name: 'Current section' }).getByRole('heading');
  const first = await section.textContent();

  await button(page, 'Next section').click();
  await expect(section).not.toHaveText(first!);
  const second = await section.textContent();
  await button(page, 'Previous section').click();
  await expect(section).toHaveText(first!);

  // a slow drag of 230 px to the left = 5 s on, and playing goes on after it
  await button(page, 'Play').click();
  await expect.poll(() => engineState(page)).toBe('playing');
  const box = (await tape.boundingBox())!;
  const y = box.y + box.height / 2;
  const before = await sec();
  await page.mouse.move(box.x + 320, y);
  await page.mouse.down();
  await page.mouse.move(box.x + 90, y, { steps: 5 });
  await expect.poll(() => engineState(page)).toBe('paused');
  await expect(button(page, 'Pause')).toBeVisible();
  await page.waitForTimeout(150);
  await page.mouse.up();
  await expect.poll(() => engineState(page)).toBe('playing');
  expect(await sec()).toBeGreaterThanOrEqual(before + 4);

  // repeat holds the section, and moves along with a jump
  await button(page, 'Previous section').click();
  await button(page, 'Previous section').click();
  await button(page, 'Repeat this section').click();
  await expect(page.getByText('Repeating this section')).toBeVisible();
  await button(page, 'Next section').click();
  await expect(section).toHaveText(second!);
  await expect(page.getByText('Repeating this section')).toBeVisible();
  await expect.poll(() => engineState(page)).toBe('playing');
});

test('PH-1: a new comment at the playhead shows on the tape, and the full mixer is still there', async ({ page }) => {
  await open(page, 'Phone', []);
  await waitReady(page);
  await button(page, 'Comment here').click();
  const sheet = page.getByRole('dialog', { name: 'Comments' });
  const text = `From the phone ${Date.now()}`;
  await sheet.getByRole('form', { name: 'New comment' }).getByLabel('Comment', { exact: true }).fill(text);
  await button(page, 'Post').click();
  await expect(commentItem(sheet, text)).toBeVisible();
  await sheet.getByRole('button', { name: 'Close', exact: true }).click();
  await expect(page.getByRole('button', { name: text })).toBeVisible();

  // a drag may start on the bubble, and does not open the comment
  const tape = page.getByRole('slider', { name: 'Position', exact: true });
  const bubble = (await page.getByRole('button', { name: text }).boundingBox())!;
  const [x, y] = [bubble.x + bubble.width / 2, bubble.y + bubble.height / 2];
  await page.mouse.move(x, y);
  await page.mouse.down();
  await page.mouse.move(x - 140, y, { steps: 5 });
  await page.waitForTimeout(150);
  await page.mouse.up();
  await expect.poll(async () => Number(await tape.getAttribute('aria-valuenow'))).toBeGreaterThanOrEqual(2);
  await expect(sheet).toBeHidden();

  await page.getByRole('button', { name: /^Your part/ }).click();
  await page.getByRole('link', { name: 'Open the full mixer' }).click();
  await expect(button(page, 'Mixer')).toBeVisible();
  await page.getByRole('link', { name: 'Back to the setlist' }).click({ trial: true }); // not under the next link
  await page.getByRole('link', { name: 'Practice view' }).click();
  await expect(page.getByRole('slider', { name: 'Balance between the band and your part' })).toBeVisible();
});

test('PH-4: the click volume turns the click on and stays after a reload', async ({ page }) => {
  await open(page, 'Phone click', ['bass']);
  await button(page, 'Click and cues volume').click();
  const level = page.getByRole('dialog', { name: 'Click and cues volume' }).getByRole('slider', { name: 'Click', exact: true });
  await level.fill('-12');
  await page.keyboard.press('Escape');
  await expect(button(page, 'Click')).toHaveAttribute('aria-pressed', 'true');
  await page.reload();
  await expect(button(page, 'Click')).toHaveAttribute('aria-pressed', 'false');
  await button(page, 'Click and cues volume').click();
  await expect(level).toHaveValue('-12');
});

test('PH-5: a partial song plays all its stems for a member whose part is not there yet', async ({ page }) => {
  await signInAs(page, await createMember('Phone guitar', ['guitar']));
  await page.goto('/songs/partial-song');
  await expect(page.getByText('Band so far: 2 of 4 stems')).toBeVisible();
  await expect(page.getByText('Guitar is not uploaded yet: you hear all the stems so far')).toBeVisible();
  await button(page, 'Play').click();
  await expect.poll(() => engineState(page), { timeout: 60_000 }).toBe('playing');
  await expect.poll(() => sounding(page)).toEqual(['BACKING']);

  await button(page, 'Your part: Guitar').click();
  await expect(page.getByRole('dialog').getByRole('listitem').filter({ hasText: 'Not uploaded yet' })).toHaveText([/^Guitar/, /^Drums/]);
  await button(page, 'Keys').click();
  await expect(page.getByText('The whole song')).toBeVisible();
  await expect.poll(() => sounding(page), { timeout: 60_000 }).toEqual(['BACKING', 'KEYS']);
});

test('SL-5: on a phone the songs that open come first', async ({ page }) => {
  await signInAs(page, await createMember('Phone list'));
  await page.goto('/');
  const group = (name: string) => page.locator('section').filter({ has: page.getByRole('heading', { name }) });
  await expect(group('Ready to play').getByRole('link', { name: new RegExp(SONG_TITLE) })).toBeVisible();
  await expect(group('Not ready yet').getByRole('listitem')).toHaveCount(2);
  await expect(group('Not ready yet').getByRole('link')).toHaveCount(0);
  await expect(page.getByRole('listitem').filter({ hasText: 'Broken Song' })).toContainText('Missing: Drums, tempo.mid');
  await expect(group('Ready to play').getByRole('listitem').filter({ hasText: 'Partial Song' })).toContainText('Waiting for: Guitar, Drums');
});
