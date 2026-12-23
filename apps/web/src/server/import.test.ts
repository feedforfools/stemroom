import { eq } from 'drizzle-orm';
import { beforeAll, beforeEach, describe, expect, it } from 'vitest';
import type { Db } from './db/index.ts';
import { songs, tracks } from './db/schema.ts';
import { importSong } from './import.ts';
import { resetTestDb, setupTestDb, testManifest } from './test-db.ts';

let db: Db;
beforeAll(async () => {
  db = await setupTestDb();
});
beforeEach(() => resetTestDb(db));

const strip = <T extends object>(row: T, ...keys: string[]) =>
  Object.fromEntries(Object.entries(row).filter(([k]) => !keys.includes(k)));

const trackRows = async (songId: string) =>
  (await db.select().from(tracks).where(eq(tracks.song_id, songId))).sort((a, b) => a.position - b.position);

describe('API-4 import', () => {
  it('API-4: importing the same manifest twice gives identical rows except revision 1 -> 2', async () => {
    const m = testManifest('dream', ['LV', 'KEYS', 'BASS']);
    const first = await importSong(db, m);
    const [song1] = await db.select().from(songs);
    const tracks1 = await trackRows(first.songId);

    const second = await importSong(db, m);
    const [song2] = await db.select().from(songs);
    const tracks2 = await trackRows(second.songId);

    expect([first.revision, second.revision]).toEqual([1, 2]);
    expect(second.songId).toBe(first.songId);
    expect(strip(song2!, 'revision', 'updated_at')).toEqual(strip(song1!, 'revision', 'updated_at'));
    expect(tracks2.map((t) => strip(t, 'imported_at'))).toEqual(tracks1.map((t) => strip(t, 'imported_at')));
    expect(tracks1.map((t) => [t.slot, t.position])).toEqual([['LV', 0], ['KEYS', 3], ['BASS', 6]]);
  });

  it('API-4: new songs get the next setlist position, or the manifest value', async () => {
    await importSong(db, testManifest('a'));
    await importSong(db, testManifest('b'));
    await importSong(db, testManifest('c', ['LV'], { setlistPosition: 9 }));
    const rows = await db.select().from(songs);
    expect(Object.fromEntries(rows.map((s) => [s.slug, s.setlist_position]))).toEqual({ a: 1, b: 2, c: 9 });
  });

  it('API-4: an admin displayName edit survives a re-import', async () => {
    const m = testManifest('dream');
    const { songId } = await importSong(db, m);
    await db.update(tracks).set({ display_name: 'Edited', color: '#123456', default_gain_db: -3 }).where(eq(tracks.slot, 'BASS'));
    const changed = testManifest('dream');
    changed.tracks[1]!.contentHash = 'b'.repeat(64);
    changed.tracks[1]!.displayName = 'From manifest';
    await importSong(db, changed);
    const bass = (await trackRows(songId)).find((t) => t.slot === 'BASS')!;
    expect(bass).toMatchObject({ display_name: 'Edited', color: '#123456', default_gain_db: -3, content_hash: 'b'.repeat(64) });
  });

  it('API-4: a re-import without a slot deletes that track', async () => {
    const { songId } = await importSong(db, testManifest('dream', ['LV', 'BASS']));
    await importSong(db, testManifest('dream', ['LV']));
    expect((await trackRows(songId)).map((t) => t.slot)).toEqual(['LV']);
  });

  it('DL-6: a re-import adds the WAV, and one without a WAV removes it', async () => {
    const { songId } = await importSong(db, testManifest('dream', ['LV']));
    expect((await trackRows(songId))[0]).toMatchObject({ wav_key: null, wav_bytes: null });
    const m = testManifest('dream', ['LV']);
    Object.assign(m.tracks[0]!, { wavKey: 'songs/dream/wav/LV-a.wav', wavBytes: 5000 });
    await importSong(db, m);
    expect((await trackRows(songId))[0]).toMatchObject({ wav_key: 'songs/dream/wav/LV-a.wav', wav_bytes: 5000 });
    await importSong(db, testManifest('dream', ['LV']));
    expect((await trackRows(songId))[0]).toMatchObject({ wav_key: null, wav_bytes: null });
  });

  it("API-4: replaceOnly ['BASS'] touches only BASS", async () => {
    const { songId } = await importSong(db, testManifest('dream', ['LV', 'KEYS', 'BASS']));
    const m = testManifest('dream', ['LV', 'BASS'], { replaceOnly: ['BASS'] });
    for (const t of m.tracks) t.contentHash = 'c'.repeat(64);
    await importSong(db, m);
    const hashes = Object.fromEntries((await trackRows(songId)).map((t) => [t.slot, t.content_hash[0]]));
    expect(hashes).toEqual({ LV: 'a', KEYS: 'a', BASS: 'c' });
  });
});
