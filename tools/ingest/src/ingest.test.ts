import { execFileSync } from 'node:child_process';
import { readFileSync, rmSync } from 'node:fs';
import { ImportManifest } from '@stemroom/shared';
import { midiToTempoMap } from '@stemroom/tempo';
import { describe, expect, it } from 'vitest';
import { runIngest } from './cli.ts';

const folder = new URL('../../../fixtures/out/fixture-song', import.meta.url).pathname;

const ffmpegAvailable = (() => {
  try {
    execFileSync('ffmpeg', ['-version'], { stdio: 'ignore' });
    execFileSync('ffprobe', ['-version'], { stdio: 'ignore' });
    return true;
  } catch {
    return false;
  }
})();

describe.skipIf(!ffmpegAvailable)('ingest dry run on the fixture song', () => {
  it('produces a valid manifest', { timeout: 60_000 }, async () => {
    const { manifest } = await runIngest(folder, { dryRun: true });
    const ch = Object.fromEntries(manifest.tracks.map((t) => [t.slot, t.channels]));
    // fixture DRUMS.wav is dual-mono, so auto detects mono
    expect(ch).toEqual({ LV: 1, BASS: 1, KEYS: 2, DRUMS: 1 });
    expect(Math.abs(manifest.durationSec - 30)).toBeLessThan(0.01);
    expect(manifest.tempoMap).toEqual(midiToTempoMap(readFileSync(`${folder}/tempo.mid`), manifest.durationSec));
    expect(ImportManifest.safeParse(manifest).success).toBe(true);
    expect(manifest.tempoMidiKey).toMatch(/^songs\/fixture-song\/tempo-[0-9a-f]{16}\.mid$/);
    for (const t of manifest.tracks) {
      expect(t.objectKey).toMatch(new RegExp(`^songs/fixture-song/tracks/${t.slot}-[0-9a-f]{16}\\.m4a$`));
      expect(t.peaksKey).toMatch(new RegExp(`^songs/fixture-song/peaks/${t.slot}-[0-9a-f]{16}\\.peaks$`));
      expect(t.wavKey).toMatch(new RegExp(`^songs/fixture-song/wav/${t.slot}-[0-9a-f]{16}\\.wav$`));
      expect(t.wavBytes).toBe(readFileSync(`${folder}/${t.slot}.wav`).byteLength);
    }
  });

  it('writes 3000 peak pairs per track', { timeout: 60_000 }, async () => {
    const { summary } = await runIngest(folder, { dryRun: true, keepTemp: true });
    const dir = /temp dir kept: (.+)$/m.exec(summary)![1]!;
    for (const slot of ['LV', 'BASS', 'KEYS', 'DRUMS']) {
      expect(readFileSync(`${dir}/${slot}.peaks`).byteLength).toBe(6000);
    }
    rmSync(dir, { recursive: true, force: true });
  });
});
