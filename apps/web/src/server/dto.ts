import type { Member, SongStatus } from '@stemroom/shared';
import { and, eq } from 'drizzle-orm';
import { z } from 'zod';
import { getDb } from './db/index.ts';
import { type members, songs, type tracks } from './db/schema.ts';
import { HttpError } from './http.ts';

export const memberDto = (m: typeof members.$inferSelect): Member => ({
  id: m.id,
  name: m.name,
  shortName: m.short_name,
  color: m.color,
  roles: m.roles,
  isActive: m.is_active,
});

// R2 names are fixed, so the hash marks the version (LD-6)
export const cacheKey = (key: string, hash: string) => `${key}@${hash.slice(0, 16)}`;

export const trackDto = (t: typeof tracks.$inferSelect) => ({
  id: t.id,
  slot: t.slot,
  displayName: t.display_name,
  role: t.role,
  color: t.color,
  position: t.position,
  defaultGainDb: t.default_gain_db,
  defaultPan: t.default_pan,
  channels: t.channels as 1 | 2,
  sampleRate: t.sample_rate,
  durationSec: t.duration_sec,
  bytes: t.bytes,
  contentHash: t.content_hash,
  objectKey: cacheKey(t.object_key, t.content_hash),
});

// SL-4
export function songStatus(s: Pick<typeof songs.$inferSelect, 'is_online' | 'missing'>, trackCount: number): SongStatus {
  if (!s.is_online) return 'offline';
  return s.missing.length > 0 || trackCount === 0 ? 'error' : 'online';
}

export function uuidParam(id: string): string {
  if (!z.uuid().safeParse(id).success) throw new HttpError(404, 'not_found', 'Not found');
  return id;
}

export async function activeSongBySlug(slug: string) {
  const [song] = await getDb()
    .select()
    .from(songs)
    .where(and(eq(songs.slug, slug), eq(songs.is_archived, false)));
  if (!song) throw new HttpError(404, 'not_found', 'Song not found');
  return song;
}
