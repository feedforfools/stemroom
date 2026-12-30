import type { MixStateV1, SongListItem, SongManifest } from '@stemroom/shared';
import { eq } from 'drizzle-orm';
import { beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { POST as adminLogin } from '../app/api/auth/admin/route.ts';
import { POST as enter } from '../app/api/auth/enter/route.ts';
import { POST as logout } from '../app/api/auth/logout/route.ts';
import { POST as pickMember } from '../app/api/auth/member/route.ts';
import { GET as adminMembers, POST as createMember } from '../app/api/admin/members/route.ts';
import { PATCH as patchMember } from '../app/api/admin/members/[id]/route.ts';
import { POST as importRoute } from '../app/api/admin/import/route.ts';
import { PUT as putSetlist } from '../app/api/admin/setlist/route.ts';
import { GET as adminMixes } from '../app/api/admin/songs/[id]/mixes/route.ts';
import { PATCH as patchSong } from '../app/api/admin/songs/[id]/route.ts';
import { PATCH as patchTrack } from '../app/api/admin/tracks/[id]/route.ts';
import { GET as members } from '../app/api/members/route.ts';
import { GET as songList } from '../app/api/songs/route.ts';
import { GET as songGet } from '../app/api/songs/[slug]/route.ts';
import { GET as lyricsGet } from '../app/api/songs/[slug]/lyrics/route.ts';
import { GET as mixGet, PUT as mixPut } from '../app/api/songs/[slug]/mix/route.ts';
import { POST as urls } from '../app/api/songs/[slug]/urls/route.ts';
import { POST as visit } from '../app/api/songs/[slug]/visit/route.ts';
import { setFailDelayMs, signCookie, verifyCookie } from './auth.ts';
import type { Db } from './db/index.ts';
import { comments, members as membersTable, songs, tracks } from './db/schema.ts';
import { isPublicPath } from './paths.ts';
import {
  ADMIN_PASSWORD,
  API_TOKEN,
  BAND_PASSWORD,
  resetTestDb,
  setTestEnv,
  setupTestDb,
  testManifest,
} from './test-db.ts';
import { importSong } from './import.ts';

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

const asMember = async (m: { id: string }) => ({ gate, member: await signCookie({ t: 'member', mid: m.id }) });

const mixState = (): MixStateV1 => ({
  v: 1,
  masterGainDb: -3,
  tracks: { LV: { gainDb: null, pan: -0.5, mute: false, solo: true } },
  click: { gainDb: -6, pan: 0, mute: false, accentsOnly: true },
  count: { enabled: true, bars: 2, gainDb: -6, pan: 0, mute: false },
});

beforeAll(async () => {
  await setTestEnv();
  db = await setupTestDb();
  gate = await signCookie({ t: 'gate' });
  admin = await signCookie({ t: 'admin' });
});

beforeEach(async () => {
  await resetTestDb(db);
  [alice, bob] = await db
    .insert(membersTable)
    .values([
      { name: 'Alice', short_name: 'Ali', color: '#e879f9' },
      { name: 'Bruno', short_name: 'Bru', color: '#60a5fa' },
    ])
    .returning() as [typeof alice, typeof bob];
});

describe('AUTH-1', () => {
  it('AUTH-1: isPublicPath', () => {
    for (const p of ['/enter', '/api/auth/enter', '/api/auth/logout', '/api/admin/import', '/robots.txt', '/favicon.ico', '/_next/static/a.js', '/count/x']) {
      expect(isPublicPath(p), p).toBe(true);
    }
    for (const p of ['/', '/who', '/songs/x', '/admin', '/api/songs', '/api/auth/member', '/api/auth/admin', '/api/members', '/entering', '/api/admin/members', '/_nextx', '/count']) {
      expect(isPublicPath(p), p).toBe(false);
    }
  });

  it('AUTH-1: every /api route handler except enter/logout/import returns 401 without a gate cookie', async () => {
    const cases: [Handler, string, string][] = [
      [members, 'GET', '/api/members'],
      [pickMember, 'POST', '/api/auth/member'],
      [adminLogin, 'POST', '/api/auth/admin'],
      [songList, 'GET', '/api/songs'],
      [songGet, 'GET', '/api/songs/x'],
      [urls, 'POST', '/api/songs/x/urls'],
      [mixGet, 'GET', '/api/songs/x/mix'],
      [mixPut, 'PUT', '/api/songs/x/mix'],
      [visit, 'POST', '/api/songs/x/visit'],
      [adminMembers, 'GET', '/api/admin/members'],
      [createMember, 'POST', '/api/admin/members'],
      [patchMember, 'PATCH', '/api/admin/members/x'],
      [patchSong, 'PATCH', '/api/admin/songs/x'],
      [adminMixes, 'GET', '/api/admin/songs/x/mixes'],
      [putSetlist, 'PUT', '/api/admin/setlist'],
      [patchTrack, 'PATCH', '/api/admin/tracks/x'],
    ];
    for (const [h, method, path] of cases) {
      const res = await call(h, path, { method, params: { slug: 'x', id: 'x' }, cookies: { admin } });
      expect(res.status, `${method} ${path}`).toBe(401);
    }
  });
});

describe('AUTH-2 / AUTH-6', () => {
  beforeEach(async () => {
    await importSong(db, testManifest('dream'));
  });

  it('AUTH-2: mix PUT with no member cookie is 403', async () => {
    const res = await call(mixPut, '/api/songs/dream/mix', { method: 'PUT', body: mixState(), cookies: { gate }, params: { slug: 'dream' } });
    expect(res.status).toBe(403);
    expect((await res.json()).error.code).toBe('forbidden');
  });

  it('AUTH-6: mix PUT with the cookie of a deactivated member is 403', async () => {
    const cookies = await asMember(bob);
    await db.update(membersTable).set({ is_active: false }).where(eq(membersTable.id, bob.id));
    const res = await call(mixPut, '/api/songs/dream/mix', { method: 'PUT', body: mixState(), cookies, params: { slug: 'dream' } });
    expect(res.status).toBe(403);
  });

  it('AUTH-6: picking an inactive member is 403', async () => {
    await db.update(membersTable).set({ is_active: false }).where(eq(membersTable.id, bob.id));
    const res = await call(pickMember, '/api/auth/member', { method: 'POST', body: { memberId: bob.id }, cookies: { gate } });
    expect(res.status).toBe(403);
  });

  it('AUTH-2: picking an active member sets the member cookie', async () => {
    const res = await call(pickMember, '/api/auth/member', { method: 'POST', body: { memberId: alice.id }, cookies: { gate } });
    expect(res.status).toBe(204);
    const token = /member=([^;]+)/.exec(res.headers.get('set-cookie') ?? '')?.[1];
    expect(await verifyCookie(token, 'member')).toMatchObject({ t: 'member', mid: alice.id });
  });
});

describe('AUTH-3', () => {
  it('AUTH-3: an admin route with gate but no admin cookie is 403', async () => {
    const res = await call(adminMembers, '/api/admin/members', { cookies: { gate } });
    expect(res.status).toBe(403);
  });

  it('AUTH-3: admin login with the right password sets an admin cookie that opens admin routes', async () => {
    const res = await call(adminLogin, '/api/auth/admin', { method: 'POST', body: { password: ADMIN_PASSWORD }, cookies: { gate } });
    expect(res.status).toBe(204);
    const set = res.headers.get('set-cookie')!;
    expect(set).toContain('Max-Age=2592000');
    const token = /admin=([^;]+)/.exec(set)![1];
    expect((await call(adminMembers, '/api/admin/members', { cookies: { gate, admin: token! } })).status).toBe(200);
  });

  it('AUTH-3: import without or with a wrong bearer is 401, the right bearer is 200', async () => {
    const body = testManifest('dream');
    const go = (headers: Record<string, string>) => call(importRoute, '/api/admin/import', { method: 'POST', body, headers });
    expect((await go({})).status).toBe(401);
    expect((await go({ authorization: 'Bearer nope' })).status).toBe(401);
    const ok = await go({ authorization: `Bearer ${API_TOKEN}` });
    expect(ok.status).toBe(200);
    expect(await ok.json()).toMatchObject({ slug: 'dream', revision: 1 });
  });
});

describe('AUTH-4 / AUTH-5', () => {
  it('AUTH-4: enter sets an HttpOnly, SameSite=Lax, Path=/ cookie with Max-Age 90 days', async () => {
    const res = await call(enter, '/api/auth/enter', { method: 'POST', body: { password: BAND_PASSWORD } });
    expect(res.status).toBe(204);
    const set = res.headers.get('set-cookie')!;
    expect(set).toMatch(/^gate=[^;]+; HttpOnly; SameSite=Lax; Path=\/; Max-Age=7776000$/);
  });

  it('AUTH-4: the cookie is Secure over https (URL or x-forwarded-proto) and not over plain http', async () => {
    const enterAt = (url: string, headers: Record<string, string> = {}) =>
      enter(new Request(url, { method: 'POST', headers: { 'content-type': 'application/json', ...headers }, body: JSON.stringify({ password: BAND_PASSWORD }) }));
    const secure = async (res: Response) => res.headers.get('set-cookie')!.endsWith('; Secure');
    expect(await secure(await enterAt('http://localhost/api/auth/enter'))).toBe(false);
    expect(await secure(await enterAt('https://stemroom.example/api/auth/enter'))).toBe(true);
    expect(await secure(await enterAt('http://localhost/api/auth/enter', { 'x-forwarded-proto': 'https' }))).toBe(true);
    expect(await secure(await enterAt('https://stemroom.example/api/auth/enter', { 'x-forwarded-proto': 'http' }))).toBe(false);
  });

  it('AUTH-4: a tampered token is rejected', async () => {
    const [h, p, s] = gate.split('.');
    const tampered = `${h}.${p}.${s!.slice(0, -2)}${s!.endsWith('AA') ? 'BB' : 'AA'}`;
    expect(await verifyCookie(gate, 'gate')).not.toBeNull();
    expect(await verifyCookie(tampered, 'gate')).toBeNull();
    expect(await verifyCookie(gate, 'admin')).toBeNull();
    expect((await call(songList, '/api/songs', { cookies: { gate: tampered } })).status).toBe(401);
  });

  it('AUTH-4: logout clears gate, member and admin', async () => {
    const res = await call(logout, '/api/auth/logout', { method: 'POST' });
    expect(res.status).toBe(204);
    const set = res.headers.getSetCookie();
    expect(set.map((c) => c.split('=')[0])).toEqual(['gate', 'member', 'admin']);
    for (const c of set) expect(c).toContain('Max-Age=0');
  });

  it('AUTH-5: a wrong password is 401 after at least 1000 ms', async () => {
    setFailDelayMs(1000);
    try {
      const t0 = performance.now();
      const res = await call(enter, '/api/auth/enter', { method: 'POST', body: { password: 'wrong' } });
      expect(res.status).toBe(401);
      expect(performance.now() - t0).toBeGreaterThanOrEqual(995);
    } finally {
      setFailDelayMs(0);
    }
  });
});

describe('API-1', () => {
  it('API-1: validation failure has the error shape and status 400', async () => {
    const res = await call(enter, '/api/auth/enter', { method: 'POST', body: {} });
    expect(res.status).toBe(400);
    const body = await res.json();
    expect(body).toEqual({ error: { code: 'validation', message: expect.any(String) } });
  });

  it('API-1: invalid JSON is a 400 validation error', async () => {
    const req = new Request('http://localhost/api/auth/enter', { method: 'POST', body: '{nope' });
    const res = await (enter as unknown as (r: Request) => Promise<Response>)(req);
    expect(res.status).toBe(400);
    expect((await res.json()).error.code).toBe('validation');
  });

  it('API-1: not found has the error shape and status 404', async () => {
    const res = await call(songGet, '/api/songs/nope', { cookies: { gate }, params: { slug: 'nope' } });
    expect(res.status).toBe(404);
    expect(await res.json()).toEqual({ error: { code: 'not_found', message: expect.any(String) } });
  });
});

describe('SL-1 / SL-3', () => {
  it('SL-1: archived songs are excluded and order follows setlist_position', async () => {
    const a = await importSong(db, testManifest('a'));
    await importSong(db, testManifest('b'));
    await importSong(db, testManifest('c'));
    await db.update(songs).set({ is_archived: true }).where(eq(songs.id, a.songId));
    const res = await call(songList, '/api/songs', { cookies: { gate } });
    const list = (await res.json()) as SongListItem[];
    expect(list.map((s) => s.slug)).toEqual(['b', 'c']);
  });

  it('SL-1: PUT /api/admin/setlist reorders; unknown ids are 400', async () => {
    const ids = [(await importSong(db, testManifest('a'))).songId, (await importSong(db, testManifest('b'))).songId, (await importSong(db, testManifest('c'))).songId];
    const put = (songIds: string[]) => call(putSetlist, '/api/admin/setlist', { method: 'PUT', body: { songIds }, cookies: { gate, admin } });
    expect((await put([ids[2]!, ids[0]!, ids[1]!])).status).toBe(204);
    const list = (await (await call(songList, '/api/songs', { cookies: { gate } })).json()) as SongListItem[];
    expect(list.map((s) => [s.slug, s.setlistPosition])).toEqual([['c', 1], ['a', 2], ['b', 3]]);
    expect((await put([ids[0]!, '3f2b8a0e-8c1d-4e5b-9a7f-1c2d3e4f5a6b'])).status).toBe(400);
  });

  it('SL-1: openThreads counts open, non-deleted first comments', async () => {
    const { songId } = await importSong(db, testManifest('a'));
    const base = { song_id: songId, author_id: alice.id, body: 'x', start_sec: 1, end_sec: 2 };
    await db.insert(comments).values([base, base, { ...base, resolved_at: new Date() }, { ...base, deleted_at: new Date() }]);
    const [item] = (await (await call(songList, '/api/songs', { cookies: { gate } })).json()) as SongListItem[];
    expect(item!.openThreads).toBe(2);
  });

  it('SL-3: hasUnseen is false without a member cookie, true for another author until the visit', async () => {
    const { songId } = await importSong(db, testManifest('a'));
    await db.insert(comments).values({ song_id: songId, author_id: alice.id, body: 'x', start_sec: 1, end_sec: 2 });
    const list = async (cookies: Record<string, string>) =>
      ((await (await call(songList, '/api/songs', { cookies })).json()) as SongListItem[])[0]!.hasUnseen;

    expect(await list({ gate })).toBe(false);
    expect(await list(await asMember(alice))).toBe(false); // own comment
    const bobCookies = await asMember(bob);
    expect(await list(bobCookies)).toBe(true);
    expect((await call(visit, '/api/songs/a/visit', { method: 'POST', cookies: bobCookies, params: { slug: 'a' } })).status).toBe(204);
    expect(await list(bobCookies)).toBe(false);
  });
});

describe('MIX-6', () => {
  beforeEach(async () => {
    await importSong(db, testManifest('dream'));
  });

  it('MIX-6: GET is 404 before a save; PUT then GET returns the same state; PUT again overwrites', async () => {
    const cookies = await asMember(alice);
    const opts = { cookies, params: { slug: 'dream' } };
    expect((await call(mixGet, '/api/songs/dream/mix', opts)).status).toBe(404);
    expect((await call(mixPut, '/api/songs/dream/mix', { ...opts, method: 'PUT', body: mixState() })).status).toBe(204);
    expect(await (await call(mixGet, '/api/songs/dream/mix', opts)).json()).toEqual(mixState());
    const next = { ...mixState(), masterGainDb: 0 };
    expect((await call(mixPut, '/api/songs/dream/mix', { ...opts, method: 'PUT', body: next })).status).toBe(204);
    expect(await (await call(mixGet, '/api/songs/dream/mix', opts)).json()).toEqual(next);
  });

  it('MIX-6: an invalid state is 400', async () => {
    const res = await call(mixPut, '/api/songs/dream/mix', {
      method: 'PUT',
      body: { ...mixState(), masterGainDb: 99 },
      cookies: await asMember(alice),
      params: { slug: 'dream' },
    });
    expect(res.status).toBe(400);
    expect((await res.json()).error.code).toBe('validation');
  });

  it('MIX-6: the admin sees saved mixes per member (AD-6)', async () => {
    const cookies = await asMember(alice);
    await call(mixPut, '/api/songs/dream/mix', { cookies, params: { slug: 'dream' }, method: 'PUT', body: mixState() });
    const [song] = await db.select().from(songs);
    const res = await call(adminMixes, '/x', { cookies: { gate, admin }, params: { id: song!.id } });
    expect(await res.json()).toEqual([{ memberId: alice.id, state: mixState(), updatedAt: expect.any(String) }]);
  });
});

describe('DL-8', () => {
  it('DL-8: the lyrics need the band password, redirect to a signed download, and go with a re-import without them', async () => {
    const get = (cookies: Record<string, string>) => call(lyricsGet, '/api/songs/dream/lyrics', { cookies, params: { slug: 'dream' } });
    await importSong(db, testManifest('dream', ['LV'], { title: "Perch\u00e9 / Don't", lyricsKey: 'dream/lyrics.pdf' }));
    expect((await get({})).status).toBe(401);
    const res = await get({ gate });
    expect(res.status).toBe(302);
    const url = new URL(res.headers.get('location')!);
    expect(url.pathname).toMatch(/dream\/lyrics\.pdf$/);
    expect(url.searchParams.get('response-content-disposition')).toBe(
      `attachment; filename="Perch_ - Don't - Lyrics.pdf"; filename*=UTF-8''Perch%C3%A9%20-%20Don%27t%20-%20Lyrics.pdf`,
    );
    const hasLyrics = async () => ((await (await call(songGet, '/api/songs/dream', { cookies: { gate }, params: { slug: 'dream' } })).json()) as SongManifest).hasLyrics;
    expect(await hasLyrics()).toBe(true);
    await importSong(db, testManifest('dream', ['LV']));
    expect(await hasLyrics()).toBe(false);
    expect((await get({ gate })).status).toBe(404);
  });
});

describe('ST-4', () => {
  it('ST-4: manifest URLs are presigned on the R2 S3 domain and expire after 6 hours', async () => {
    const input = testManifest('dream', ['LV', 'BASS']);
    Object.assign(input.tracks[0]!, { flacKey: 'dream/flac/lv.flac', flacBytes: 2000, wavBytes: 5000 });
    await importSong(db, input);
    const res = await call(songGet, '/api/songs/dream', { cookies: { gate }, params: { slug: 'dream' } });
    expect(res.status).toBe(200);
    const manifest = (await res.json()) as SongManifest;
    expect(manifest.tracks.map((t) => t.slot)).toEqual(['LV', 'BASS']);
    for (const t of manifest.tracks) {
      for (const u of [t.audioUrl, t.peaksUrl]) {
        const url = new URL(u);
        expect(url.host).toBe('acc123.r2.cloudflarestorage.com');
        expect(url.searchParams.get('X-Amz-Expires')).toBe('21600');
      }
    }
    expect(Date.parse(manifest.urlsExpireAt) - Date.now()).toBeGreaterThan(6 * 3600 * 1000 - 5000);

    const signed = await call(urls, '/api/songs/dream/urls', { method: 'POST', cookies: { gate }, params: { slug: 'dream' } });
    const body = await signed.json();
    // DL-6: a signed FLAC URL only for the track that has a FLAC
    for (const list of [manifest.tracks, body.tracks]) {
      expect(new URL(list[0].flacUrl).pathname).toMatch(/dream\/flac\/lv\.flac$/);
      expect(list[1].flacUrl).toBeNull();
    }
    expect(manifest.tracks.map((t) => [t.flacBytes, t.wavBytes])).toEqual([[2000, 5000], [null, null]]);
    expect(body.tracks).toHaveLength(2);
    expect(new URL(body.tracks[0].audioUrl).searchParams.get('X-Amz-Expires')).toBe('21600');
  });

  it('ST-4: archived songs are 404', async () => {
    await importSong(db, testManifest('dream'));
    await db.update(songs).set({ is_archived: true });
    const res = await call(songGet, '/api/songs/dream', { cookies: { gate }, params: { slug: 'dream' } });
    expect(res.status).toBe(404);
  });
});

describe('admin edits', () => {
  it('distinguishes an unknown shift, a transposed track and an explicitly original key', async () => {
    const m = testManifest('shifted', ['LV'], { key: 'Dm' });
    const { songId } = await importSong(db, m);
    const read = async () => (await call(songGet, '/api/songs/shifted', { cookies: { gate }, params: { slug: m.slug } })).json();
    const patch = (transposeSemitones: number | null) =>
      call(patchSong, '/x', { method: 'PATCH', cookies: { gate, admin }, params: { id: songId }, body: { transposeSemitones } });

    expect(await read()).toMatchObject({ key: 'Dm', transposeSemitones: null });
    expect((await patch(-1.5)).ok).toBe(false);
    expect((await patch(-2)).ok).toBe(true);
    await importSong(db, m);
    expect(await read()).toMatchObject({ key: 'Dm', transposeSemitones: -2 });
    await importSong(db, { ...m, transposeSemitones: 2 });
    expect(await read()).toMatchObject({ transposeSemitones: 2 });
    await patch(0);
    expect(await read()).toMatchObject({ transposeSemitones: 0 });
    await patch(null);
    expect(await read()).toMatchObject({ transposeSemitones: null });
  });

  it('AUTH-3: members and songs and tracks can be created and patched by the admin', async () => {
    const cookies = { gate, admin };
    const created = await call(createMember, '/api/admin/members', {
      method: 'POST',
      cookies,
      body: { name: 'Dana', shortName: 'Dan', color: '#ffffff', roles: ['keys'] },
    });
    expect(created.status).toBe(201);
    const dana = await created.json();
    const patched = await call(patchMember, '/x', { method: 'PATCH', cookies, params: { id: dana.id }, body: { isActive: false } });
    expect(await patched.json()).toMatchObject({ name: 'Dana', isActive: false });
    expect((await call(patchMember, '/x', { method: 'PATCH', cookies, params: { id: '00000000-0000-4000-8000-000000000000' }, body: {} })).status).toBe(404);

    const { songId } = await importSong(db, testManifest('dream'));
    const song = await call(patchSong, '/x', { method: 'PATCH', cookies, params: { id: songId }, body: { title: 'New', key: 'Am', isArchived: true } });
    expect(await song.json()).toMatchObject({ id: songId, title: 'New', key: 'Am', isArchived: true, revision: 1 });

    const [track] = await db.select().from(tracks).where(eq(tracks.song_id, songId));
    const tr = await call(patchTrack, '/x', { method: 'PATCH', cookies, params: { id: track!.id }, body: { displayName: 'Renamed', defaultPan: 0.5 } });
    expect(await tr.json()).toMatchObject({ id: track!.id, displayName: 'Renamed', defaultPan: 0.5 });
  });
});
