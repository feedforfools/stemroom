import { readFileSync, statSync } from 'node:fs';
import { join } from 'node:path';
import type { ImportManifest, TrackSlot } from '@stemroom/shared';
import { midiToTempoMap } from '@stemroom/tempo';
import { getDb } from '../src/server/db/index.ts';
import { members } from '../src/server/db/schema.ts';
import { importSong } from '../src/server/import.ts';

process.loadEnvFile('.env.local');

const dir = join(import.meta.dirname, '../../../fixtures/out/fixture-song');
const db = getDb();

if ((await db.select({ id: members.id }).from(members).limit(1)).length === 0) {
  await db.insert(members).values([
    { name: 'Alice', short_name: 'Ali', color: '#e879f9', roles: ['vocals'] },
    { name: 'Bruno', short_name: 'Bru', color: '#60a5fa', roles: ['bass'] },
    { name: 'Carla', short_name: 'Car', color: '#34d399', roles: ['drums'] },
  ]);
}

const track = (slot: TrackSlot, displayName: string, role: ImportManifest['tracks'][number]['role'], channels: 1 | 2) => ({
  slot,
  displayName,
  role,
  objectKey: `songs/fixture/tracks/${slot}.m4a`,
  peaksKey: `songs/fixture/peaks/${slot}.peaks`,
  contentHash: '0'.repeat(64),
  bytes: statSync(join(dir, `${slot}.m4a`)).size,
  channels,
  sampleRate: 44100,
  durationSec: 30,
});

const result = await importSong(db, {
  slug: 'fixture-song',
  title: 'Fixture Song',
  artist: 'Stemroom',
  key: 'C',
  durationSec: 30,
  tempoMap: midiToTempoMap(new Uint8Array(readFileSync(join(dir, 'tempo.mid'))), 30),
  tempoMidiKey: 'songs/fixture/tempo.mid',
  online: true,
  missing: [],
  tracks: [
    track('LV', 'Lead vocal', 'vocals', 1),
    track('KEYS', 'Keys', 'keys', 2),
    track('BASS', 'Bass', 'bass', 2),
    track('DRUMS', 'Drums', 'drums', 2),
  ],
});
console.log(result);
process.exit(0); // the pg pool would otherwise keep the process alive
