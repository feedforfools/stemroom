import { readFileSync } from 'node:fs';
import { expect, test } from '@playwright/test';
import { createMember, openSong, signInAs, SONG_TITLE, waitReady } from './helpers.ts';

test('flow 9: a track download and a mix download are named as DL-1 and DL-4 say', async ({ page }, testInfo) => {
  test.skip(testInfo.project.name === 'mobile', 'The download buttons live in the phone sheets; one desktop check covers the file names.');
  const member = await createMember('Download');
  await signInAs(page, member);
  await openSong(page);
  await waitReady(page);

  // Track (DL-1): "<song> - <track>.m4a"
  const trackDownload = page.waitForEvent('download', { timeout: 60_000 });
  await page.getByRole('button', { name: 'Download Lead vocal' }).click();
  expect((await trackDownload).suggestedFilename()).toBe(`${SONG_TITLE} - Lead vocal.m4a`);

  // Mix (DL-4): "<song> - <short name> mix.wav", a rendered WAV file.
  await page.getByRole('button', { name: 'Download my mix', exact: true }).click();
  const dialog = page.getByRole('dialog', { name: 'Download my mix' });
  const mixDownload = page.waitForEvent('download', { timeout: 90_000 });
  await dialog.getByRole('button', { name: 'Render', exact: true }).click();
  const mix = await mixDownload;
  expect(mix.suggestedFilename()).toBe(`${SONG_TITLE} - ${member.shortName} mix.wav`);
  const bytes = readFileSync(await mix.path());
  expect(bytes.subarray(0, 4).toString('ascii')).toBe('RIFF');
  expect(bytes.subarray(8, 12).toString('ascii')).toBe('WAVE');
  expect(bytes.length).toBeGreaterThan(1_000_000);
});
