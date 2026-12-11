import type { Comment, Thread } from '@stemroom/shared';
import { eq } from 'drizzle-orm';
import { beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { PATCH as patchComment, DELETE as deleteComment } from '../app/api/comments/[id]/route.ts';
import { DELETE as unlike, PUT as like } from '../app/api/comments/[id]/like/route.ts';
import { POST as reply } from '../app/api/comments/[id]/replies/route.ts';
import { DELETE as reopen, PUT as resolve } from '../app/api/comments/[id]/resolved/route.ts';
import { GET as listComments, POST as postComment } from '../app/api/songs/[slug]/comments/route.ts';
import { signCookie } from './auth.ts';
import type { Db } from './db/index.ts';
import { comments, members as membersTable } from './db/schema.ts';
import { importSong } from './import.ts';
import { resetTestDb, setTestEnv, setupTestDb, testManifest } from './test-db.ts';

let db: Db;
let gate: string;
let admin: string;
let alice: typeof membersTable.$inferSelect;
let bob: typeof membersTable.$inferSelect;

type Handler = (req: Request, ctx: never) => Promise<Response>;
type CallOpts = { method?: string; body?: unknown; cookies?: Record<string, string>; headers?: Record<string, string>; params?: Record<string, string> };

function call(handler: Handler, path: string, { method = 'GET', body, cookies = {}, headers = {}, params = {} }: CallOpts = {}) {
  const cookie = Object.entries(cookies).map(([k, v]) => `${k}=${v}`).join('; ');
  const req = new Request(`http://localhost${path}`, {
    method,
    headers: { ...(cookie && { cookie }), ...(body !== undefined && { 'content-type': 'application/json' }), ...headers },
    body: body === undefined ? undefined : JSON.stringify(body),
  });
  return (handler as (r: Request, c?: unknown) => Promise<Response>)(req, { params: Promise.resolve(params) });
}

const as = async (m: { id: string }) => ({ gate, member: await signCookie({ t: 'member', mid: m.id }) });
const SLUG = 'dream';
const create = async (m: { id: string }, body: unknown) => call(postComment, `/api/songs/${SLUG}/comments`, { method: 'POST', body, cookies: await as(m), params: { slug: SLUG } });
const mk = async (m: { id: string }, extra: Record<string, unknown> = {}): Promise<Thread> => {
  const res = await create(m, { trackSlot: null, startSec: 1, endSec: 1, body: 'hello', ...extra });
  expect(res.status).toBe(201);
  return res.json();
};
const list = async (headers: Record<string, string> = {}) => call(listComments, `/api/songs/${SLUG}/comments`, { cookies: { gate }, headers, params: { slug: SLUG } });
const threads = async (): Promise<Thread[]> => (await (await list()).json()).threads;
const onId = async (h: Handler, id: string, method: string, m: { id: string }, body?: unknown, extra: Record<string, string> = {}) =>
  call(h, `/api/comments/${id}`, { method, body, cookies: { ...(await as(m)), ...extra }, params: { id } });

beforeAll(async () => {
  await setTestEnv();
  db = await setupTestDb();
  gate = await signCookie({ t: 'gate' });
  admin = await signCookie({ t: 'admin' });
});

beforeEach(async () => {
  await resetTestDb(db);
  [alice, bob] = (await db
    .insert(membersTable)
    .values([
      { name: 'Alice', short_name: 'Ali', color: '#e879f9' },
      { name: 'Bruno', short_name: 'Bru', color: '#60a5fa' },
    ])
    .returning()) as [typeof alice, typeof bob];
  await importSong(db, testManifest(SLUG)); // tracks LV, BASS; duration 30
});

describe('CM-1', () => {
  it('CM-1: global, track and CLICK threads; unknown slot is 400', async () => {
    const g = await mk(alice, { trackSlot: null });
    const t = await mk(alice, { trackSlot: 'LV' });
    const c = await mk(alice, { trackSlot: 'CLICK' });
    expect([g.trackSlot, t.trackSlot, c.trackSlot]).toEqual([null, 'LV', 'CLICK']);
    expect((await create(alice, { trackSlot: 'DRUMS', startSec: 1, endSec: 1, body: 'x' })).status).toBe(400);
  });
});

describe('CM-2', () => {
  it('CM-2: point and range; end < start is 400; start after the end is 400; end is clamped', async () => {
    const p = await mk(alice, { startSec: 2, endSec: 2 });
    const r = await mk(alice, { startSec: 3, endSec: 40 });
    expect([p.startSec, p.endSec]).toEqual([2, 2]);
    expect([r.startSec, r.endSec]).toEqual([3, 30]);
    expect((await create(alice, { trackSlot: null, startSec: 5, endSec: 4, body: 'x' })).status).toBe(400);
    expect((await create(alice, { trackSlot: null, startSec: 31, endSec: 31, body: 'x' })).status).toBe(400);
  });

  it('CM-2: threads are sorted by startSec', async () => {
    await mk(alice, { startSec: 9, endSec: 9 });
    await mk(alice, { startSec: 2, endSec: 2 });
    expect((await threads()).map((t) => t.startSec)).toEqual([2, 9]);
  });
});

describe('CM-4', () => {
  it('CM-4: a reply is listed under its thread; a reply to a reply is 400; unknown id is 404', async () => {
    const t = await mk(alice);
    const res = await onId(reply, t.id, 'POST', bob, { body: 'answer' });
    expect(res.status).toBe(201);
    const r: Comment = await res.json();
    expect((await threads())[0]!.comments.map((c) => c.id)).toEqual([t.id, r.id]);
    const rr = await onId(reply, r.id, 'POST', bob, { body: 'x' });
    expect(rr.status).toBe(400);
    expect((await rr.json()).error.message).toBe('Replies to replies are not allowed');
    expect((await onId(reply, 'nope', 'POST', bob, { body: 'x' })).status).toBe(404);
  });
});

describe('CM-5', () => {
  it('CM-5: like twice is one like; unlike removes it; liking a deleted comment is 409', async () => {
    const t = await mk(alice);
    expect((await onId(like, t.id, 'PUT', bob)).status).toBe(204);
    expect((await onId(like, t.id, 'PUT', bob)).status).toBe(204);
    expect((await threads())[0]!.comments[0]!.likedBy).toEqual([bob.id]);
    expect((await onId(unlike, t.id, 'DELETE', bob)).status).toBe(204);
    expect((await threads())[0]!.comments[0]!.likedBy).toEqual([]);
    await onId(deleteComment, t.id, 'DELETE', alice);
    expect((await onId(like, t.id, 'PUT', bob)).status).toBe(409);
  });
});

describe('CM-6', () => {
  it('CM-6: the author edit sets editedAt; a non-author edit is 403; a deleted comment cannot be edited (409)', async () => {
    const t = await mk(alice);
    expect((await onId(patchComment, t.id, 'PATCH', bob, { body: 'hax' })).status).toBe(403);
    const res = await onId(patchComment, t.id, 'PATCH', alice, { body: '  changed ' });
    expect(res.status).toBe(200);
    const c: Comment = await res.json();
    expect(c.body).toBe('changed');
    expect(c.editedAt).not.toBeNull();
    await onId(deleteComment, t.id, 'DELETE', alice);
    expect((await onId(patchComment, t.id, 'PATCH', alice, { body: 'again' })).status).toBe(409);
  });

  it('CM-6: a non-author delete is 403; the admin can delete another member comment; deleting twice is 204', async () => {
    const t = await mk(alice);
    expect((await onId(deleteComment, t.id, 'DELETE', bob)).status).toBe(403);
    expect((await onId(deleteComment, t.id, 'DELETE', bob, undefined, { admin })).status).toBe(204);
    expect((await onId(deleteComment, t.id, 'DELETE', alice)).status).toBe(204);
  });

  it('CM-6: a deleted first comment with a reply keeps the thread with body null; without replies it is omitted', async () => {
    const t = await mk(alice);
    const lone = await mk(alice, { startSec: 5, endSec: 5 });
    await onId(reply, t.id, 'POST', bob, { body: 'still here' });
    await onId(deleteComment, t.id, 'DELETE', alice);
    await onId(deleteComment, lone.id, 'DELETE', alice);
    const ts = await threads();
    expect(ts).toHaveLength(1);
    expect(ts[0]!.comments[0]).toMatchObject({ body: null, deleted: true });
    expect(ts[0]!.comments[1]!.body).toBe('still here');
  });
});

describe('CM-7', () => {
  it('CM-7: resolve and reopen; resolving a reply is 400', async () => {
    const t = await mk(alice);
    const r: Comment = await (await onId(reply, t.id, 'POST', bob, { body: 'x' })).json();
    expect((await call(resolve, '', { method: 'PUT', cookies: await as(bob), params: { id: 'nope' } })).status).toBe(404);
    expect((await call(resolve, '', { method: 'PUT', cookies: await as(bob), params: { id: r.id } })).status).toBe(400);
    expect((await call(resolve, '', { method: 'PUT', cookies: await as(bob), params: { id: t.id } })).status).toBe(204);
    expect((await threads())[0]).toMatchObject({ resolvedBy: bob.id });
    expect((await threads())[0]!.resolvedAt).not.toBeNull();
    expect((await call(reopen, '', { method: 'DELETE', cookies: await as(bob), params: { id: t.id } })).status).toBe(204);
    expect((await threads())[0]).toMatchObject({ resolvedAt: null, resolvedBy: null });
  });
});

describe('API-2', () => {
  it('API-2: a second GET with the ETag is 304; after a like it is 200 with a new ETag', async () => {
    const t = await mk(alice);
    const first = await list();
    const etag = first.headers.get('etag')!;
    expect(etag).toMatch(/^"[0-9a-f]{40}"$/);
    expect(first.headers.get('cache-control')).toBe('no-store');
    const again = await list({ 'if-none-match': etag });
    expect(again.status).toBe(304);
    expect(await again.text()).toBe('');
    await onId(like, t.id, 'PUT', bob);
    const after = await list({ 'if-none-match': etag });
    expect(after.status).toBe(200);
    expect(after.headers.get('etag')).not.toBe(etag);
  });
});

describe('AUTH-2', () => {
  it('AUTH-2: every comment write without a member cookie, or with a deactivated member, is 403', async () => {
    const t = await mk(alice);
    const writes: [Handler, string, string, unknown][] = [
      [postComment, `/api/songs/${SLUG}/comments`, 'POST', { trackSlot: null, startSec: 1, endSec: 1, body: 'x' }],
      [reply, '', 'POST', { body: 'x' }],
      [patchComment, '', 'PATCH', { body: 'x' }],
      [deleteComment, '', 'DELETE', undefined],
      [like, '', 'PUT', undefined],
      [unlike, '', 'DELETE', undefined],
      [resolve, '', 'PUT', undefined],
      [reopen, '', 'DELETE', undefined],
    ];
    const params = { slug: SLUG, id: t.id };
    for (const [h, path, method, body] of writes) {
      expect((await call(h, path, { method, body, cookies: { gate }, params })).status, `${method} no member`).toBe(403);
    }
    const cookies = await as(alice);
    await db.update(membersTable).set({ is_active: false }).where(eq(membersTable.id, alice.id));
    for (const [h, path, method, body] of writes) {
      expect((await call(h, path, { method, body, cookies, params })).status, `${method} inactive`).toBe(403);
    }
  });

  it('AUTH-6: comments of a deactivated member stay listed', async () => {
    await mk(alice);
    await db.update(membersTable).set({ is_active: false }).where(eq(membersTable.id, alice.id));
    expect((await threads())[0]!.comments[0]!.authorId).toBe(alice.id);
  });
});

describe('CM-11', () => {
  it('CM-11: 4001 characters is 400; 4000 is accepted; the stored text is trimmed', async () => {
    expect((await create(alice, { trackSlot: null, startSec: 1, endSec: 1, body: 'a'.repeat(4001) })).status).toBe(400);
    expect((await create(alice, { trackSlot: null, startSec: 1, endSec: 1, body: 'a'.repeat(4000) })).status).toBe(201);
    expect((await mk(alice, { body: '  hi  ' })).comments[0]!.body).toBe('hi');
    expect(await db.select().from(comments)).toHaveLength(2);
  });
});
