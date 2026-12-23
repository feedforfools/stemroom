import path from 'node:path';
import type { ImportManifest, TrackSlot } from '@stemroom/shared';
import { PGlite } from '@electric-sql/pglite';
import { sql } from 'drizzle-orm';
import { drizzle } from 'drizzle-orm/pglite';
import { migrate } from 'drizzle-orm/pglite/migrator';
import { setFailDelayMs } from './auth.ts';
import { type Db, setDbForTests } from './db/index.ts';
import * as schema from './db/schema.ts';
import { hashPassword } from './password.ts';

export const BAND_PASSWORD = 'band-pw';
export const ADMIN_PASSWORD = 'admin-pw';
export const API_TOKEN = 'test-api-token';

export async function setupTestDb(): Promise<Db> {
  const pg = drizzle(new PGlite(), { schema });
  await migrate(pg, { migrationsFolder: path.join(import.meta.dirname, '../../drizzle') });
  const db = pg as unknown as Db;
  setDbForTests(db);
  return db;
}

export async function resetTestDb(db: Db): Promise<void> {
  await db.execute(sql`truncate members, songs cascade`);
}

export async function setTestEnv(): Promise<void> {
  Object.assign(process.env, {
    SESSION_SECRET: 'test-session-secret-test-session-secret',
    BAND_PASSWORD_HASH: await hashPassword(BAND_PASSWORD),
    ADMIN_PASSWORD_HASH: await hashPassword(ADMIN_PASSWORD),
    ADMIN_API_TOKEN: API_TOKEN,
    R2_ACCOUNT_ID: 'acc123',
    R2_ACCESS_KEY_ID: 'AKIATEST',
    R2_SECRET_ACCESS_KEY: 'secret',
    R2_BUCKET: 'stemroom-test',
  });
  setFailDelayMs(0);
}

export function testManifest(slug: string, slots: TrackSlot[] = ['LV', 'BASS'], extra: Partial<ImportManifest> = {}): ImportManifest {
  return {
    slug,
    title: `Song ${slug}`,
    durationSec: 30,
    tempoMap: {
      v: 1,
      ppq: 480,
      tempos: [{ tick: 0, bpm: 120 }],
      timeSignatures: [{ tick: 0, num: 4, den: 4 }],
      markers: [],
      endTick: 28800,
    },
    tempoMidiKey: `${slug}/midi/tempo.mid`,
    online: true,
    missing: [],
    tracks: slots.map((slot) => ({
      slot,
      displayName: slot,
      role: 'other',
      objectKey: `songs/${slug}/tracks/${slot}-a.m4a`,
      peaksKey: `songs/${slug}/peaks/${slot}-a.peaks`,
      contentHash: 'a'.repeat(64),
      bytes: 1000,
      channels: 2,
      sampleRate: 44100,
      durationSec: 30,
    })),
    ...extra,
  };
}
