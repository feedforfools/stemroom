import { type ImportManifest, SLOT_COLORS, TrackSlot } from '@stemroom/shared';
import { and, eq, max, notInArray, sql } from 'drizzle-orm';
import type { Db } from './db/index.ts';
import { songs, tracks } from './db/schema.ts';

// API-4: one transaction; same manifest twice gives the same state, revision + 1.
export function importSong(db: Db, manifest: ImportManifest): Promise<{ songId: string; slug: string; revision: number }> {
  return db.transaction(async (tx) => {
    const fields = {
      title: manifest.title,
      artist: manifest.artist ?? null,
      music_key: manifest.key ?? null,
      transpose_semitones: manifest.transposeSemitones,
      duration_sec: manifest.durationSec,
      tempo_map: manifest.tempoMap,
      tempo_midi_key: manifest.tempoMidiKey ?? null,
      lyrics_key: manifest.lyricsKey ?? null,
      is_online: manifest.online,
      missing: manifest.missing,
      practice: manifest.practice ?? [],
    };

    const [existing] = await tx.select().from(songs).where(eq(songs.slug, manifest.slug));
    let song: { id: string; revision: number } | undefined;
    if (existing) {
      [song] = await tx
        .update(songs)
        .set({
          ...fields,
          ...(manifest.setlistPosition !== undefined && { setlist_position: manifest.setlistPosition }),
          updated_at: sql`now()`,
          revision: sql`${songs.revision} + 1`,
        })
        .where(eq(songs.id, existing.id))
        .returning({ id: songs.id, revision: songs.revision });
    } else {
      let position = manifest.setlistPosition;
      if (position === undefined) {
        const [row] = await tx.select({ m: max(songs.setlist_position) }).from(songs);
        position = (row?.m ?? 0) + 1;
      }
      [song] = await tx
        .insert(songs)
        .values({ ...fields, slug: manifest.slug, setlist_position: position })
        .returning({ id: songs.id, revision: songs.revision });
    }
    if (!song) throw new Error('import: song write returned no row');

    for (const t of manifest.tracks) {
      const file = {
        display_name: t.displayName, // the ingest CLI names the tracks (ST-7)
        object_key: t.objectKey,
        peaks_key: t.peaksKey,
        content_hash: t.contentHash,
        bytes: t.bytes,
        flac_key: t.flacKey ?? null,
        flac_bytes: t.flacBytes ?? null,
        wav_key: null,
        wav_bytes: t.wavBytes ?? null,
        channels: t.channels,
        sample_rate: t.sampleRate,
        duration_sec: t.durationSec,
        imported_at: sql`now()`,
      };
      await tx
        .insert(tracks)
        .values({
          ...file,
          song_id: song.id,
          slot: t.slot,
          role: t.role,
          color: SLOT_COLORS[t.slot],
          position: TrackSlot.options.indexOf(t.slot),
        })
        .onConflictDoUpdate({ target: [tracks.song_id, tracks.slot], set: file });
    }

    const kept = manifest.tracks.map((t) => t.slot);
    await tx
      .delete(tracks)
      .where(kept.length ? and(eq(tracks.song_id, song.id), notInArray(tracks.slot, kept)) : eq(tracks.song_id, song.id));

    return { songId: song.id, slug: manifest.slug, revision: song.revision };
  });
}
