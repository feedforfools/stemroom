import { expect, test } from '@playwright/test';
import type { Page } from '@playwright/test';
import {
  BAR_SEC,
  createMember,
  dragRuler,
  engineState,
  enterBand,
  openSong,
  pickMember,
  position,
  rulerBox,
  signInAs,
  SONG_SEC,
  SONG_TITLE,
  waitReady,
  withMixer,
} from './helpers.ts';

/** Reads the on-screen clock ("mm:ss.s") in seconds. */
async function clockSec(page: Page): Promise<number> {
  const text = (await page.getByLabel('Position').innerText()).trim();
  const m = /^(\d+):(\d+\.\d)/.exec(text);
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

  // Waveforms first: the lane canvases are there while the audio is still loading (or just loaded).
  const canvases = page.locator('canvas'); // lanes are aria-hidden canvases: LV, KEYS, BASS, DRUMS and CLICK
  await expect(canvases).toHaveCount(5);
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
  await expect.poll(() => engineState(page)).toMatch(/^(counting|playing)$/); // the count-in is on by default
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

test('flow 4: mute, solo and fader changes come back after a reload (MIX-6)', async ({ page }) => {
  const member = await createMember('Mixer'); // a fresh member: no saved mix from earlier tests or projects
  await signInAs(page, member);
  await openSong(page);
  await waitReady(page);

  const saved = page.waitForResponse((res) => res.url().endsWith('/mix') && res.request().method() === 'PUT' && res.ok());
  await page.getByRole('button', { name: 'Mute Keys' }).click();
  await page.getByRole('button', { name: 'Solo Drums' }).click();
  await withMixer(page, async (scope) => {
    await scope.getByRole('slider', { name: 'Lead vocal volume' }).fill('-12');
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
    await expect(scope.getByRole('slider', { name: 'Lead vocal volume' })).toHaveValue('-12');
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

  // Phones keep the bar fields in the Mixer sheet.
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
