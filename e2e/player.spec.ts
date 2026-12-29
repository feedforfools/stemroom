import { expect, test } from '@playwright/test';
import type { Page } from '@playwright/test';
import {
  BAR_SEC,
  createMember,
  dragRuler,
  engineState,
  isPhone,
  enterBand,
  openSong,
  pickMember,
  position,
  rulerBox,
  signInAs,
  SONG_SEC,
  SONG_SLUG,
  SONG_TITLE,
  waitReady,
  withMixer,
} from './helpers.ts';

/** Reads the on-screen clock ("mm:ss.ss") in seconds. */
async function clockSec(page: Page): Promise<number> {
  const text = (await page.getByLabel('Position').innerText()).trim();
  const m = /^(\d+):(\d+\.\d{2})/.exec(text);
  if (!m) throw new Error(`unexpected clock text: ${text}`);
  return Number(m[1]) * 60 + Number(m[2]);
}

test('flow 2: pick a member; the setlist shows the fixture song; waveforms show before the audio is ready', async ({ page }) => {
  await enterBand(page);
  await expect(page).toHaveURL(/\/who$/);
  await pickMember(page, 'Alice');

  await expect(page.getByRole('heading', { name: 'Setlist' })).toBeVisible();
  await page.getByRole('link', { name: new RegExp(SONG_TITLE) }).click();
  await expect(page).toHaveURL(/\/songs\/fixture-song$/);
  if (isPhone(page)) await page.goto(`/songs/${SONG_SLUG}?mixer=1`); // phones open the practice view first

  // Waveforms first: the lane canvases are there while the audio is still loading (or just loaded).
  const canvases = page.locator('canvas[data-stem]'); // LV, KEYS, BASS, DRUMS
  await expect(canvases).toHaveCount(4);
  await expect(canvases.first()).toBeVisible();
  // The peaks are drawn: some pixel of the first lane canvas is painted.
  await expect
    .poll(
      () =>
        canvases.first().evaluate((c: HTMLCanvasElement) => {
          const g = c.getContext('2d')!;
          return g.getImageData(0, 0, c.width, c.height).data.some((v, i) => i % 4 === 3 && v > 0);
        }),
      { timeout: 30_000 },
    )
    .toBe(true);

  await waitReady(page);
  expect(await engineState(page)).toBe('ready');
});

test('flow 3: play, pause, seek, stop move the position as expected', async ({ page }) => {
  const member = await createMember('Transport');
  await signInAs(page, member);
  await openSong(page);
  await waitReady(page);

  const play = page.getByRole('button', { name: 'Play', exact: true });
  const pause = page.getByRole('button', { name: 'Pause', exact: true });

  await play.click();
  await expect.poll(() => engineState(page), { timeout: 15_000 }).toBe('playing');
  await expect.poll(() => position(page), { timeout: 15_000 }).toBeGreaterThan(1);
  await expect(pause).toBeVisible();

  // Pause: the position holds still, and the clock agrees with the engine.
  await pause.click();
  await expect.poll(() => engineState(page)).toBe('paused');
  const held = await position(page);
  await page.waitForTimeout(600);
  expect(Math.abs((await position(page)) - held)).toBeLessThan(0.02);
  expect(Math.abs((await clockSec(page)) - held)).toBeLessThan(0.3);

  // Seek: a click on the ruler halfway through the song.
  const r = await rulerBox(page);
  await page.mouse.click(r.x + r.width / 2, r.y);
  await expect.poll(() => position(page)).toBeGreaterThan(SONG_SEC / 2 - 0.5);
  expect(await position(page)).toBeLessThan(SONG_SEC / 2 + 0.5);
  await expect.poll(() => clockSec(page)).toBeGreaterThan(SONG_SEC / 2 - 0.5);

  // Play again from there: the position moves on.
  const from = await position(page);
  await page.getByRole('button', { name: 'Play', exact: true }).click();
  await expect.poll(() => position(page), { timeout: 15_000 }).toBeGreaterThan(from + 0.5);

  // Stop: pause and back to the start (the engine stays in the paused state, at position 0).
  await page.getByRole('button', { name: 'Stop', exact: true }).click();
  await expect.poll(() => engineState(page)).toBe('paused');
  await expect.poll(() => position(page)).toBeLessThan(0.1);
  await expect.poll(() => clockSec(page)).toBeLessThan(0.2);
});

test('TR-4: Space plays and pauses, and does not press the button that was clicked last', async ({ page }) => {
  test.skip(isPhone(page), 'Keyboard shortcuts are for desktop.');
  await signInAs(page, await createMember('Space'));
  await openSong(page);
  await waitReady(page);
  const mute = page.getByRole('button', { name: 'Mute Keys' });
  await mute.click();
  await expect(mute).toHaveAttribute('aria-pressed', 'true');
  await page.keyboard.press('Space');
  await expect.poll(() => engineState(page), { timeout: 15_000 }).toBe('playing');
  await page.keyboard.press('Space');
  await expect.poll(() => engineState(page)).toBe('paused');
  await expect(mute).toHaveAttribute('aria-pressed', 'true');
});

test('flow 4: mute, solo and fader changes come back after a reload (MIX-6)', async ({ page }) => {
  const member = await createMember('Mixer'); // a fresh member: no saved mix from earlier tests or projects
  await signInAs(page, member);
  await openSong(page);
  await waitReady(page);

  const saved = page.waitForResponse((res) => res.url().endsWith('/mix') && res.request().method() === 'PUT' && res.ok());
  await page.getByRole('button', { name: 'Mute Keys' }).click();
  await page.getByRole('button', { name: 'Solo Drums' }).click();
  await withMixer(page, async (scope) => {
    await scope.getByRole('slider', { name: 'Lead vocal volume' }).press('End');
  });
  await saved;
  // The debounce may split the save in two PUTs; wait until the last edit is certainly sent.
  await page.waitForTimeout(1500);

  await page.reload();
  await waitReady(page);
  await expect(page.getByRole('button', { name: 'Mute Keys' })).toHaveAttribute('aria-pressed', 'true');
  await expect(page.getByRole('button', { name: 'Solo Drums' })).toHaveAttribute('aria-pressed', 'true');
  await expect(page.getByRole('button', { name: 'Mute Bass' })).toHaveAttribute('aria-pressed', 'false');
  await withMixer(page, async (scope) => {
    await expect(scope.getByRole('slider', { name: 'Lead vocal volume' })).toHaveAttribute('aria-valuetext', '+6.0 dB');
  });
});

test('flow 5: a member with the bass role sees the bass track muted on the first visit (MIX-7)', async ({ page }) => {
  const bassist = await createMember('Bassist', ['bass']);
  await signInAs(page, bassist);
  await openSong(page);
  await waitReady(page);

  await expect(page.getByRole('button', { name: 'Mute Bass' })).toHaveAttribute('aria-pressed', 'true');
  for (const other of ['Lead vocal', 'Keys', 'Drums']) {
    await expect(page.getByRole('button', { name: `Mute ${other}` })).toHaveAttribute('aria-pressed', 'false');
  }
});

test('flow 6: a drag on the ruler makes a loop that snaps to whole bars, and the loop turns on', async ({ page }) => {
  const member = await createMember('Looper');
  await signInAs(page, member);
  await openSong(page);
  await waitReady(page);

  const loop = page.getByRole('button', { name: 'Loop', exact: true });
  await expect(loop).toBeDisabled(); // no region yet
  // From the middle of bar 2 to the middle of bar 4.
  await dragRuler(page, 1.5 * BAR_SEC, 3.5 * BAR_SEC);
  await expect(loop).toBeEnabled();
  await expect(loop).toHaveAttribute('aria-pressed', 'true');

  const highlight = page.getByRole('group', { name: 'Song overview' }).locator('[data-loop]');
  await expect(highlight).toHaveAttribute('data-loop', 'active');
  await loop.click();
  await expect(highlight).toHaveAttribute('data-loop', 'inactive');
  await loop.click();
  await expect(page.getByRole('spinbutton', { name: 'Loop from bar' })).toHaveCount(0);
  await withMixer(page, async (scope) => {
    const from = scope.getByRole('spinbutton', { name: 'Loop from bar' });
    const to = scope.getByRole('spinbutton', { name: 'Loop to bar' });
    await expect(from).toHaveValue(/^\d+$/);
    await expect(to).toHaveValue(/^\d+$/);
    const [a, b] = [Number(await from.inputValue()), Number(await to.inputValue())];
    expect(a).toBeGreaterThanOrEqual(2);
    expect(b).toBeGreaterThan(a);
    expect(b).toBeLessThanOrEqual(5);
  });
});

test('the overview stays at song scale while zoomed and its section controls seek and loop', async ({ page }) => {
  await signInAs(page, await createMember('Overview'));
  await openSong(page);
  await waitReady(page);
  const overview = page.getByRole('group', { name: 'Song overview' });
  await page.getByRole('button', { name: 'Zoom in' }).click();
  await overview.getByRole('button', { name: 'Jump to Verse' }).click();
  await expect.poll(() => position(page)).toBeCloseTo(9.6, 1);
  await expect(page.locator('[data-lcd=section]')).toHaveText('Verse');
  const waveform = overview.locator('canvas');
  const box = (await waveform.boundingBox())!;
  await waveform.click({ position: { x: box.width / 4, y: box.height / 2 } });
  await expect.poll(() => position(page)).toBeCloseTo(SONG_SEC / 4, 0);
  await overview.getByRole('button', { name: 'Loop Intro' }).click();
  await expect(page.getByRole('button', { name: 'Loop', exact: true })).toHaveAttribute('aria-pressed', 'true');
});

test('the toolbar and compact mixer share guide settings without adding guide lanes', async ({ page }) => {
  await signInAs(page, await createMember('Guides'));
  await openSong(page);
  await waitReady(page);
  await expect(page.locator('.daw-channel')).toHaveCount(4);
  const click = page.getByRole('button', { name: 'Click', exact: true });
  const count = page.getByRole('button', { name: 'Count-in', exact: true });
  await expect(count).toHaveAttribute('aria-pressed', 'false'); // MIX-7: off by default
  await count.click();
  await expect(count).toHaveAttribute('aria-pressed', 'true');
  await count.click();
  await click.click();
  await withMixer(page, async (panel) => {
    const guides = panel.getByRole('group', { name: 'Click and count-in' });
    await expect(guides.getByRole('button', { name: 'Mute Click' })).toHaveAttribute('aria-pressed', 'true');
    await guides.getByRole('button', { name: 'Mute Click' }).click();
    const length = guides.getByLabel('Count-in length');
    await length.selectOption('2');
    await expect(length).toHaveValue('2');
    await guides.getByRole('slider', { name: 'Click volume' }).press('End');
    await expect(guides.getByRole('slider', { name: 'Count volume' })).toHaveAttribute('aria-valuetext', '0.0 dB');
    await expect(guides.getByRole('slider', { name: 'Click volume' })).toHaveAttribute('aria-valuetext', '+6.0 dB');
  });
  await expect(click).toHaveAttribute('aria-pressed', 'true');
  await expect(count).toHaveAttribute('aria-pressed', 'false');
});

test('EN-21: the mixer plays while the rest still loads, and holds at a place that is not there yet', async ({ page, browserName }) => {
  test.skip(browserName !== 'chromium', 'only Chromium can slow the network down');
  await signInAs(page, await createMember('Slow mixer'));
  const cdp = await page.context().newCDPSession(page);
  await openSong(page);
  await waitReady(page);
  await expect(page.getByRole('progressbar', { name: /^Loading audio/ })).toBeHidden();
  await page.waitForTimeout(300); // the last files go to the cache
  await page.evaluate(() => caches.delete('stemroom-audio-v1'));
  await cdp.send('Network.clearBrowserCache');
  await cdp.send('Network.emulateNetworkConditions', { offline: false, latency: 50, downloadThroughput: 150_000, uploadThroughput: 150_000 });
  await page.reload();
  await waitReady(page);
  const loaded = () => page.evaluate(() => window.__stemroom!.isLoaded(0, 1e6));
  const waiting = () => page.evaluate(() => window.__stemroom!.isWaiting());
  expect(await loaded()).toBe(false);
  await expect(page.getByRole('progressbar', { name: /^Loading audio/ })).toBeVisible();

  await page.keyboard.press('Space');
  await expect.poll(() => position(page)).toBeGreaterThan(0.3);
  await page.evaluate(() => window.__stemroom!.seek(24));
  expect(await waiting()).toBe(true);
  expect(await position(page)).toBe(24);
  await expect.poll(waiting, { timeout: 30_000 }).toBe(false);
  await expect.poll(() => position(page)).toBeGreaterThan(24.2);
  expect(await engineState(page)).toBe('playing');
  await expect.poll(loaded, { timeout: 30_000 }).toBe(true);
  await expect(page.getByRole('progressbar', { name: /^Loading audio/ })).toBeHidden();
});
