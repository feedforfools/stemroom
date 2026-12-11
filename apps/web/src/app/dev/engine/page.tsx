import { readFileSync, statSync } from 'node:fs';
import path from 'node:path';
import { notFound } from 'next/navigation';
import { midiToTempoMap } from '@stemroom/tempo';
import type { LoadInput } from '@stemroom/engine';
import EngineLab from './EngineLab';

export const dynamic = 'force-dynamic';

const DIR = path.join(process.cwd(), '../../fixtures/out/fixture-song');
const TRACKS = [
  { slot: 'LV', channels: 1 },
  { slot: 'KEYS', channels: 2 },
  { slot: 'BASS', channels: 2 },
  { slot: 'DRUMS', channels: 2 },
] as const;

export default function Page() {
  if (process.env.NODE_ENV === 'production') notFound();
  const input: LoadInput = {
    durationSec: 30,
    tempoMap: midiToTempoMap(new Uint8Array(readFileSync(path.join(DIR, 'tempo.mid'))), 30),
    tempoOffsetSec: 0,
    tracks: TRACKS.map(({ slot, channels }) => ({
      slot,
      objectKey: slot,
      url: `/dev/fixture/${slot}.m4a`,
      channels,
      durationSec: 30,
      bytes: statSync(path.join(DIR, `${slot}.m4a`)).size,
    })),
  };
  return <EngineLab input={input} />;
}
