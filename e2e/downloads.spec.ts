import { readFileSync } from 'node:fs';
import { expect, test } from '@playwright/test';
import type { Page } from '@playwright/test';
import { createMember, openSong, signInAs, SONG_TITLE, waitReady } from './helpers.ts';

const openMenu = async (page: Page) => {
  await page.getByRole('button', { name: 'Download', exact: true }).click();
  return page.getByRole('group', { name: 'Download', exact: true });
};

test('flow 9b: stems download as M4A, WAV or FLAC, one or all', async ({ page }) => {
  await signInAs(page, await createMember('Stems'));
  await openSong(page);
  await waitReady(page);
  const save = async (name: RegExp, format: 'M4A' | 'WAV' | 'FLAC') => {
    const menu = await openMenu(page);
    await menu.getByText(format, { exact: true }).last().click();
    const download = page.waitForEvent('download', { timeout: 60_000 });
    await menu.getByRole('button', { name }).click();
    await expect(menu).toBeHidden();
    const file = await download;
    return { name: file.suggestedFilename(), bytes: readFileSync(await file.path()) };
  };
  const source = (slot: string) => readFileSync(new URL(`../fixtures/out/fixture-song/${slot}.wav`, import.meta.url));

  const one = await save(/^Lead vocal/, 'WAV');
  expect(one.name).toBe(`${SONG_TITLE} - Lead vocal.wav`);
  expect(one.bytes.equals(source('LV'))).toBe(true); // made from the FLAC, and still the source file byte for byte

  const wavs = await save(/^All stems/, 'WAV');
  expect(wavs.name).toBe(`${SONG_TITLE} - stems (WAV).zip`);
  for (const slot of ['LV', 'KEYS', 'BASS', 'DRUMS']) expect(wavs.bytes.includes(source(slot))).toBe(true); // stored, not compressed

  const flac = await save(/^Lead vocal/, 'FLAC');
  expect(flac.name).toBe(`${SONG_TITLE} - Lead vocal.flac`);
  expect(flac.bytes.toString('latin1', 0, 4)).toBe('fLaC');
  expect(flac.bytes.length).toBeLessThan(one.bytes.length);

  const m4as = await save(/^All stems/, 'M4A');
  expect(m4as.name).toBe(`${SONG_TITLE} - stems (M4A).zip`);
  expect(m4as.bytes.length).toBeLessThan(wavs.bytes.length / 3);
});

test('flow 9: a track download and a mix download are named as DL-1 and DL-4 say', async ({ page }, testInfo) => {
  test.skip(testInfo.project.name === 'mobile', 'One desktop check covers the file names.');
  const member = await createMember('Download');
  await signInAs(page, member);
  await openSong(page);
  await waitReady(page);

  // Track (DL-1): "<song> - <track>.m4a"
  const trackDownload = page.waitForEvent('download', { timeout: 60_000 });
  await page.getByRole('button', { name: 'Download Lead vocal' }).click();
  expect((await trackDownload).suggestedFilename()).toBe(`${SONG_TITLE} - Lead vocal.m4a`);

  // Mix (DL-4): "<song> - <short name> mix.wav", a rendered WAV file.
  await (await openMenu(page)).getByRole('button', { name: /^My mix/ }).click();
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
