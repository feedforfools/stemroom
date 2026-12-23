import type { Member, MixStateV1, TempoMap } from '@stemroom/shared';
import { asc, desc, eq } from 'drizzle-orm';
import { cookies } from 'next/headers';
import { notFound, redirect } from 'next/navigation';
import { z } from 'zod';
import { verifyCookie } from './auth';
import { getDb } from './db';
import { members, mixes, songs, tracks } from './db/schema';
import { memberDto, trackDto } from './dto';
import { signGet } from './r2';

export type AdminSongRow = { id: string; title: string; artist: string | null; isArchived: boolean };
export type AdminTrack = ReturnType<typeof trackDto> & { importedAt: string };
export type AdminMix = { memberName: string; updatedAt: string; state: MixStateV1 };
export type AdminSong = {
  song: { id: string; title: string; artist: string | null; key: string | null; transposeSemitones: number | null; notes: string | null; durationSec: number };
  tempoMap: TempoMap;
  tempoOffsetSec: number;
  tracks: AdminTrack[];
  // The first track by position, with a signed URL, for "Test with click" (AD-4).
  firstTrack: { slot: AdminTrack['slot']; objectKey: string; url: string; channels: 1 | 2; durationSec: number; bytes: number } | null;
  mixes: AdminMix[];
};

export async function isAdmin(): Promise<boolean> {
  return !!(await verifyCookie((await cookies()).get('admin')?.value, 'admin'));
}

// Layouts do not see the path, so every admin page except /admin calls this itself (AUTH-3).
export async function requireAdminPage(): Promise<void> {
  if (!(await isAdmin())) redirect('/admin');
}

export async function listAllMembers(): Promise<Member[]> {
  return (await getDb().select().from(members).orderBy(asc(members.name))).map(memberDto);
}

export async function listAdminSongs(): Promise<{ active: AdminSongRow[]; archived: AdminSongRow[] }> {
  const rows = await getDb().select().from(songs).orderBy(asc(songs.setlist_position), asc(songs.title));
  const all = rows.map((s) => ({ id: s.id, title: s.title, artist: s.artist, isArchived: s.is_archived }));
  return { active: all.filter((s) => !s.isArchived), archived: all.filter((s) => s.isArchived) };
}

export async function getAdminSong(id: string): Promise<AdminSong> {
  if (!z.uuid().safeParse(id).success) notFound();
  const db = getDb();
  const [s] = await db.select().from(songs).where(eq(songs.id, id));
  if (!s) notFound();
  const rows = await db.select().from(tracks).where(eq(tracks.song_id, id)).orderBy(asc(tracks.position));
  const saved = await db
    .select({ memberName: members.name, updatedAt: mixes.updated_at, state: mixes.state })
    .from(mixes)
    .innerJoin(members, eq(members.id, mixes.member_id))
    .where(eq(mixes.song_id, id))
    .orderBy(desc(mixes.updated_at));
  const first = rows[0] && { ...rows[0], cacheKey: trackDto(rows[0]).objectKey };
  return {
    song: { id: s.id, title: s.title, artist: s.artist, key: s.music_key, transposeSemitones: s.transpose_semitones, notes: s.notes, durationSec: s.duration_sec },
    tempoMap: s.tempo_map,
    tempoOffsetSec: s.tempo_offset_sec,
    tracks: rows.map((t) => ({ ...trackDto(t), importedAt: t.imported_at.toISOString() })),
    firstTrack: first
      ? {
          slot: first.slot,
          objectKey: first.cacheKey,
          url: await signGet(first.object_key),
          channels: first.channels as 1 | 2,
          durationSec: first.duration_sec,
          bytes: first.bytes,
        }
      : null,
    mixes: saved.map((m) => ({ memberName: m.memberName, updatedAt: m.updatedAt.toISOString(), state: m.state })),
  };
}
