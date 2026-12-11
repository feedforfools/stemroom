import { expect, test } from '@playwright/test';
import {
  BAR_SEC,
  closeComments,
  commentItem,
  createMember,
  dragLane,
  dragRuler,
  nudgePoll,
  openAs,
  openComments,
  openSong,
  postDraft,
  signInAs,
  SONG_SLUG,
  threadButton,
  unique,
  waitReady,
} from './helpers.ts';

test('flow 7: global range comment and track comment; reply; like; a second member sees them; resolve hides the marker', async ({ page, browser }, testInfo) => {
  const [ann, ben] = [await createMember('Ann'), await createMember('Ben')];
  const globalBody = unique('global range');
  const trackBody = unique('track lane');
  const replyBody = unique('reply');

  // Ben opens the song first, so that what Ann writes reaches him through the poll.
  const benPage = await openAs(browser, ben);
  await openSong(benPage);
  await waitReady(benPage);

  await signInAs(page, ann);
  await openSong(page);
  await waitReady(page);
  const markers = page.getByRole('button', { name: new RegExp(`^Comment by ${ann.name} at`) });

  // Global range comment: a loop region is set, "+ New comment" takes it as the range.
  await dragRuler(page, 1.5 * BAR_SEC, 3.5 * BAR_SEC);
  let panel = await openComments(page);
  await panel.getByRole('button', { name: '+ New comment' }).click();
  await expect(panel.getByRole('form', { name: 'New comment' }).getByLabel('Lane')).toHaveValue('');
  await postDraft(panel, globalBody);
  await closeComments(page);

  // Track comment: a drag on the Lead vocal lane (canvas 0).
  await dragLane(page, 0, 10, 14);
  panel = await openComments(page);
  await expect(panel.getByRole('form', { name: 'New comment' }).getByLabel('Lane')).toHaveValue('LV');
  await postDraft(panel, trackBody);
  await expect(markers).toHaveCount(2);

  // Reply and like on the track thread (selected after posting).
  await panel.getByLabel('Reply', { exact: true }).fill(replyBody);
  await panel.getByRole('button', { name: 'Send', exact: true }).click();
  await expect(commentItem(panel, replyBody)).toBeVisible();
  await commentItem(panel, trackBody).getByRole('button', { name: /^Like \(0\)$/ }).click();
  await expect(commentItem(panel, trackBody).getByRole('button', { name: /^Like \(1\)$/ })).toHaveAttribute('aria-pressed', 'true');
  await closeComments(page);

  // Ben sees both threads. Chromium waits for the real 30 s poll (CM-10); WebKit projects trigger the same
  // refresh through the focus listener (bringToFront + a focus event), as the background page has no focus there.
  if (testInfo.project.name !== 'chromium') await nudgePoll(benPage);
  const benMarkers = benPage.getByRole('button', { name: new RegExp(`^Comment by ${ann.name} at`) });
  await expect(benMarkers).toHaveCount(2, { timeout: 40_000 });
  const benPanel = await openComments(benPage);
  await expect(threadButton(benPanel, globalBody)).toBeVisible();
  await expect(threadButton(benPanel, trackBody)).toContainText('1 reply');
  await expect(threadButton(benPanel, trackBody)).toContainText('1 like');
  await benPage.context().close();

  // Resolve the track thread: its marker goes away.
  panel = await openComments(page);
  await threadButton(panel, trackBody).click(); // already selected, so this collapses it
  await threadButton(panel, trackBody).click();
  await panel.getByRole('button', { name: 'Resolve', exact: true }).click();
  await expect(threadButton(panel, trackBody)).toBeHidden();
  await closeComments(page);
  await expect(markers).toHaveCount(1);
});

test('flow 8: edit and delete own comment; no delete button on another member\'s comment', async ({ page }) => {
  const [mine, theirs] = [await createMember('Mine'), await createMember('Theirs')];
  const ownBody = unique('own comment');
  const otherBody = unique('other comment');
  const editedBody = unique('edited');

  // Seed one comment per member through the API, each with its own cookies.
  const post = async (m: typeof mine, body: string, startSec: number) => {
    const ctx = await (await page.context().browser()!.newContext()).newPage();
    await signInAs(ctx, m);
    const res = await ctx.request.post(`/api/songs/${SONG_SLUG}/comments`, { data: { trackSlot: null, startSec, endSec: startSec, body } });
    expect(res.status()).toBe(201);
    await ctx.context().close();
  };
  await post(mine, ownBody, 5);
  await post(theirs, otherBody, 6);

  await signInAs(page, mine);
  await openSong(page);
  const panel = await openComments(page);

  // Another member's comment: no Edit, no Delete.
  await threadButton(panel, otherBody).click();
  const other = commentItem(panel, otherBody);
  await expect(other.getByRole('button', { name: /^Like/ })).toBeVisible();
  await expect(other.getByRole('button', { name: 'Delete', exact: true })).toHaveCount(0);
  await expect(other.getByRole('button', { name: 'Edit', exact: true })).toHaveCount(0);

  // Own comment: edit...
  await threadButton(panel, ownBody).click();
  const own = commentItem(panel, ownBody);
  await own.getByRole('button', { name: 'Edit', exact: true }).click();
  await own.getByLabel('Edit comment').fill(editedBody);
  await own.getByRole('button', { name: 'Save', exact: true }).click();
  await expect(commentItem(panel, editedBody)).toContainText('(edited)');
  await expect(panel.getByText(ownBody)).toHaveCount(0);

  // ...and delete (the app asks with window.confirm).
  page.once('dialog', (d) => void d.accept());
  await commentItem(panel, editedBody).getByRole('button', { name: 'Delete', exact: true }).click();
  await expect(panel.getByText(editedBody)).toHaveCount(0);
  await expect(threadButton(panel, editedBody)).toHaveCount(0); // a thread with nothing left disappears
});
