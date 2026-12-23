import { execFileSync } from 'node:child_process';
import { cpSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { midiToTempoMap } from '@stemroom/tempo';
import { writeMidi } from 'midi-file';
import { afterAll, describe, expect, it } from 'vitest';
import { runIngest, songFolders } from './cli.ts';
import { decodeF32 } from './ffmpeg.ts';

const setlist = new URL('../../../fixtures/out/setlist', import.meta.url).pathname;
const song = (name: string) => path.join(setlist, name);

const ffmpegAvailable = (() => {
  try {
    execFileSync('ffmpeg', ['-version'], { stdio: 'ignore' });
    execFileSync('ffprobe', ['-version'], { stdio: 'ignore' });
    return true;
  } catch {
    return false;
  }
})();

describe.skipIf(!ffmpegAvailable)('ingest dry run on the fixture setlist', { timeout: 60_000 }, () => {
  const tmp = mkdtempSync(path.join(tmpdir(), 'stemroom-test-'));
  afterAll(() => rmSync(tmp, { recursive: true, force: true }));

  it('finds the song folders in order', async () => {
    expect((await songFolders(setlist)).map((f) => path.basename(f))).toEqual(['Fixture Song', 'Half Done', 'Broken Song']);
  });

  it('ST-7: setlist.txt gives the order; a song not in it goes last, a line without a folder is an error', async () => {
    const dir = path.join(tmp, 'order');
    for (const n of ['A', 'B', '7 Rings']) {
      mkdirSync(path.join(dir, n), { recursive: true });
      writeFileSync(path.join(dir, n, 'song.yaml'), 'stems: [Bass]\n');
    }
    await expect(songFolders(dir)).rejects.toThrow('setlist.txt not found');
    writeFileSync(path.join(dir, 'setlist.txt'), '# covers\nb\n\n7 Rings\n');
    const folders = await songFolders(dir);
    expect(folders.map((f) => path.basename(f))).toEqual(['B', '7 Rings', 'A']);
    const got = [];
    for (const f of folders) got.push((await runIngest(f, { dryRun: true })).manifest);
    expect(got.map((m) => [m.title, m.slug, m.setlistPosition])).toEqual([['B', 'b', 1], ['7 Rings', '7-rings', 2], ['A', 'a', 3]]);
    writeFileSync(path.join(dir, 'setlist.txt'), 'B\nC\n');
    await expect(songFolders(dir)).rejects.toThrow('no folder: C');
  });

  it('ST-2, ST-7: a complete song', async () => {
    const { manifest } = await runIngest(song('Fixture Song'), { dryRun: true });
    expect(manifest).toMatchObject({ slug: 'fixture-song', title: 'Fixture Song', setlistPosition: 1, online: true, missing: [], tempoMidiKey: 'fixture-song/midi/tempo.mid' });
    // Bass.wav and Drums.wav are dual-mono, so they become mono
    expect(Object.fromEntries(manifest.tracks.map((t) => [t.slot, t.channels]))).toEqual({ LV: 1, BASS: 1, KEYS: 2, DRUMS: 1 });
    expect(Math.abs(manifest.durationSec - 30)).toBeLessThan(0.01);
    expect(manifest.tempoMap).toEqual(midiToTempoMap(readFileSync(path.join(song('Fixture Song'), 'midi/tempo.mid')), manifest.durationSec));
    for (const t of manifest.tracks) {
      expect([t.objectKey, t.wavKey, t.peaksKey]).toEqual([`fixture-song/aac/${t.displayName}.m4a`, `fixture-song/wav/${t.displayName}.wav`, `fixture-song/peaks/${t.displayName}.peaks`]);
      expect(t.wavBytes).toBe(readFileSync(path.join(song('Fixture Song'), 'wav', `${t.displayName}.wav`)).byteLength);
    }
  });

  it('SL-4: lists what is missing', async () => {
    const half = (await runIngest(song('Half Done'), { dryRun: true })).manifest;
    expect(half).toMatchObject({ online: false, missing: ['Lead vocal', 'Percussion', 'tempo.mid'] });
    expect(half.tempoMidiKey).toBeUndefined();
    expect((await runIngest(song('Broken Song'), { dryRun: true })).manifest).toMatchObject({ online: true, missing: ['Drums'] });
  });

  it('accepts a song with no files yet, and rejects a WAV that is not in the list', async () => {
    const dir = path.join(tmp, 'New Song');
    mkdirSync(path.join(dir, 'wav'), { recursive: true });
    writeFileSync(path.join(dir, 'song.yaml'), 'stems: [Bass]\n');
    expect((await runIngest(dir, { dryRun: true })).manifest).toMatchObject({ tracks: [], durationSec: 0, missing: ['Bass', 'tempo.mid'] });
    writeFileSync(path.join(dir, 'wav', 'Bas.wav'), '');
    await expect(runIngest(dir, { dryRun: true })).rejects.toThrow('Bas.wav');
  });

  it('ST-8: renders cues.mid with the samples, through the tempo change, and names notes without a sample', async () => {
    const dir = path.join(tmp, 'Cued');
    cpSync(song('Broken Song'), dir, { recursive: true });
    writeFileSync(path.join(dir, 'song.yaml'), 'stems: [Bass]\n');
    mkdirSync(path.join(tmp, '_cues'));
    execFileSync('ffmpeg', ['-v', 'error', '-f', 'lavfi', '-i', 'sine=1000:duration=0.2', path.join(tmp, '_cues', '36 Verse.wav')]);
    // PPQ 96, not the 480 of tempo.mid. Quarter 16 = bar 5 = 9.6 s; quarter 18 = 10.6 s at 120 BPM.
    const note = (deltaTime: number, noteNumber: number) => [
      { deltaTime, type: 'noteOn', channel: 0, noteNumber, velocity: 20 },
      { deltaTime: 10, type: 'noteOff', channel: 0, noteNumber, velocity: 0 },
    ];
    const track = [...note(16 * 96, 36), ...note(2 * 96 - 10, 36), ...note(96, 40), { deltaTime: 0, meta: true, type: 'endOfTrack' }];
    writeFileSync(path.join(dir, 'midi', 'cues.mid'), Buffer.from(writeMidi({ header: { format: 0, numTracks: 1, ticksPerBeat: 96 }, tracks: [track] } as never)));

    const { manifest, summary } = await runIngest(dir, { dryRun: true, keepTemp: true });
    const kept = /temp dir kept: (.+)$/m.exec(summary)![1]!;
    const audio = await decodeF32(path.join(kept, 'cues.wav'), 1);
    expect(readFileSync(path.join(kept, 'CUES.peaks')).byteLength).toBe(6000); // 100 pairs per second
    rmSync(kept, { recursive: true, force: true });
    expect(manifest.missing).toEqual(['cue sample 40']);
    expect(manifest.tracks.map((t) => [t.slot, t.displayName])).toEqual([['BASS', 'Bass'], ['CUES', 'Cues']]);
    const loud = (sec: number) => audio.subarray(Math.round(sec * 44100), Math.round((sec + 0.1) * 44100)).some((v) => Math.abs(v) > 0.05);
    expect([9.45, 9.6, 9.9, 10.45, 10.6, 11].map(loud)).toEqual([false, true, false, false, true, false]);
  });
});
