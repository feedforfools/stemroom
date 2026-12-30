import { readFileSync } from 'node:fs';
import { expect, test } from '@playwright/test';
import { createMember, engineState, signInAs, waitReady, withMixer } from './helpers.ts';

test.beforeEach(async ({ page }) => {
  await signInAs(page, await createMember('Setlist'));
  await page.goto('/');
});

test('SL-4: a song that is offline or has no tempo says so and does not open', async ({ page }) => {
  const row = (title: string) => page.getByRole('listitem').filter({ hasText: title });
  await expect(row('Fixture Song').getByText('Online', { exact: true })).toBeAttached();
  await expect(row('Half Done').getByText('Offline', { exact: true })).toBeAttached();
  await expect(row('Half Done')).toContainText('Waiting for: Lead vocal, Percussion, tempo.mid');
  await expect(row('Broken Song').getByText('Error', { exact: true })).toBeAttached();
  await expect(row('Broken Song')).toContainText('Missing: Drums, tempo.mid');
  await expect(row('Half Done').getByRole('link')).toHaveCount(0);
  await expect(row('Broken Song').getByRole('link')).toHaveCount(0);

  await page.goto('/songs/broken-song'); // a typed or saved address
  await expect(page.getByRole('main').getByRole('alert')).toContainText('Missing: Drums');
  await expect(page.locator('canvas')).toHaveCount(0);
  await page.getByRole('link', { name: 'Back to the setlist' }).click();
  await expect(page.getByRole('heading', { name: 'Setlist' })).toBeVisible();
});

test('SL-4: a partial song opens, with a place for each stem that is not there yet', async ({ page }) => {
  const row = page.getByRole('listitem').filter({ hasText: 'Partial Song' });
  await expect(row.getByText('Partial', { exact: true })).toBeAttached();
  await expect(row).toContainText('Waiting for: Guitar, Drums');
  await expect(row.getByRole('link')).toBeVisible();
  await page.goto('/songs/partial-song?mixer=1');
  await expect(page.locator('.daw-channel .daw-name')).toHaveText(['Keys', 'Guitar', 'Drums', 'Bass']);
  await expect(page.locator('.daw-channel[data-missing]')).toHaveCount(2);
  await expect(page.locator('canvas[data-stem]')).toHaveCount(2);
  await waitReady(page);
  await page.getByRole('button', { name: 'Play', exact: true }).click();
  await expect.poll(() => engineState(page)).toBe('playing');
  await withMixer(page, async (mixer) => {
    await expect(mixer.getByText('Not uploaded yet')).toHaveCount(2);
  });
});

test('DL-7: the setlist downloads as one ZIP per online song, M4A, WAV or FLAC', async ({ page }) => {
  const sizes: number[] = [];
  for (const format of ['M4A', 'WAV', 'FLAC']) {
    await page.getByRole('button', { name: 'Stems', exact: true }).click();
    const menu = page.getByRole('group', { name: 'Stems', exact: true });
    await menu.getByText(format, { exact: true }).click();
    await expect(menu.getByRole('button', { name: /^(Half Done|Broken Song)/ })).toHaveCount(0);
    const download = page.waitForEvent('download', { timeout: 60_000 });
    await menu.getByRole('button', { name: /^All songs/ }).click();
    const file = await download;
    expect(file.suggestedFilename()).toBe(`01 Fixture Song - stems (${format}).zip`);
    const zip = readFileSync(await file.path());
    for (const name of ['01 Lead vocal', '02 Keys', '03 Drums', '04 Bass']) expect(zip.includes(`${name}.${format.toLowerCase()}`)).toBe(true);
    sizes.push(zip.length);
  }
  expect(sizes[0]!).toBeLessThan(sizes[1]! / 2);
  expect(sizes[2]!).toBeLessThan(sizes[1]!);
});

test('DL-8: the lyrics of one song or all of them download; offline songs too, songs without lyrics are not listed', async ({ page }) => {
  const source = readFileSync(new URL('../fixtures/out/setlist/Fixture Song/lyrics.pdf', import.meta.url));
  const save = async (click: () => Promise<void>) => {
    const download = page.waitForEvent('download');
    await click();
    const file = await download;
    return { name: file.suggestedFilename(), bytes: readFileSync(await file.path()) };
  };
  const menu = page.getByRole('group', { name: 'Lyrics', exact: true });
  const open = () => page.getByRole('button', { name: 'Lyrics', exact: true }).click();

  await open();
  await expect(menu.getByRole('link')).toHaveText([/^Fixture Song/, /^Half Done/]); // Half Done is offline
  const one = await save(() => menu.getByRole('link', { name: /^Fixture Song/ }).click());
  expect(one.name).toBe('Fixture Song - Lyrics.pdf');
  expect(one.bytes.equals(source)).toBe(true);
  await open();
  const all = await save(() => menu.getByRole('button', { name: /^All lyrics/ }).click());
  expect(all.name).toBe('Setlist - Lyrics.zip');
  expect(all.bytes.includes('01 Fixture Song - Lyrics.pdf') && all.bytes.includes('02 Half Done - Lyrics.pdf') && all.bytes.includes(source)).toBe(true);

  await page.goto('/songs/fixture-song?mixer=1');
  const daw = await save(() => page.getByRole('link', { name: 'Download the lyrics (PDF)' }).click());
  expect(daw.bytes.equals(source)).toBe(true);
  await page.goto('/songs/partial-song?mixer=1');
  await expect(page.getByRole('button', { name: 'No lyrics yet' })).toBeDisabled();
});
