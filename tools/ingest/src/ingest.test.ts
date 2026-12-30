import { execFileSync } from 'node:child_process';
import { cpSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { midiToTempoMap } from '@stemroom/tempo';
import { writeMidi } from 'midi-file';
import { afterAll, describe, expect, it } from 'vitest';
import { runIngest, songFolders } from './cli.ts';
import { decodeF32, probe, toFlac } from './ffmpeg.ts';
import { sha256 } from './lib.ts';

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
    expect((await songFolders(setlist)).map((f) => path.basename(f))).toEqual(['Fixture Song', 'Half Done', 'Partial Song', 'Broken Song']);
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
    // bass.wav and drums.wav are dual-mono, so they become mono
    expect(Object.fromEntries(manifest.tracks.map((t) => [t.slot, t.channels]))).toEqual({ LV: 1, BASS: 1, KEYS: 2, DRUMS: 1 });
    expect(Math.abs(manifest.durationSec - 30)).toBeLessThan(0.01);
    expect(manifest.tempoMap).toEqual(midiToTempoMap(readFileSync(path.join(song('Fixture Song'), 'midi/tempo.mid')), manifest.durationSec));
    expect(manifest.tracks.map((t) => t.displayName)).toEqual(['Lead vocal', 'Keys', 'Bass', 'Drums']);
    const files: Record<string, string> = { LV: 'lv', KEYS: 'keys', BASS: 'bass', DRUMS: 'drums' };
    for (const t of manifest.tracks) {
      const file = files[t.slot];
      expect([t.objectKey, t.flacKey, t.peaksKey]).toEqual([`fixture-song/aac/${file}.m4a`, `fixture-song/flac/${file}.flac`, `fixture-song/peaks/${file}.peaks`]);
      expect(t.wavBytes).toBe(readFileSync(path.join(song('Fixture Song'), 'wav', `${file}.wav`)).byteLength);
    }
  });

  it('DL-8: lyrics.pdf is optional and never counts as missing', async () => {
    const [full, partial] = [await runIngest(song('Fixture Song'), { dryRun: true }), await runIngest(song('Partial Song'), { dryRun: true })];
    expect([full.manifest.lyricsKey, partial.manifest.lyricsKey]).toEqual(['fixture-song/lyrics.pdf', undefined]);
    expect(full.summary).toContain('lyrics: yes');
    expect(partial.summary).toContain('lyrics: none');
    expect(partial.manifest.missing).toEqual(['Guitar', 'Drums']);
  });

  it('PH-2: one mix of the band without each part', async () => {
    const { manifest, summary } = await runIngest(song('Fixture Song'), { dryRun: true, keepTemp: true });
    const kept = /temp dir kept: (.+)$/m.exec(summary)![1]!;
    expect(manifest.practice!.map((m) => [m.without, m.objectKey])).toEqual(
      [['LV', 'lv'], ['KEYS', 'keys'], ['BASS', 'bass'], ['DRUMS', 'drums']].map(([slot, name]) => [slot, `fixture-song/practice/no-${name}.m4a`]),
    );
    const wav = (name: string) => decodeF32(path.join(song('Fixture Song'), 'wav', `${name}.wav`), 2);
    const [mix, keys, bass, drums, lv] = await Promise.all([decodeF32(path.join(kept, 'practice/no-keys.m4a'), 2), wav('keys'), wav('bass'), wav('drums'), decodeF32(path.join(song('Fixture Song'), 'wav/lv.wav'), 1)]);
    rmSync(kept, { recursive: true, force: true });
    const rms = (at: (i: number) => number) => Math.sqrt(Array.from({ length: 44100 * 20 }, (_, i) => at(i) ** 2).reduce((a, b) => a + b, 0) / (44100 * 20));
    // the other three, the mono one as a centred channel; the rest is what AAC loses
    expect(rms((i) => mix![i]! - bass![i]! - drums![i]! - 0.7071 * lv![i >> 1]!)).toBeLessThan(0.2 * rms((i) => keys![i]!));
  });

  it('DL-6: the FLAC holds the samples of the source, 24-bit included, and is the same on every run', async () => {
    const [src, a, b] = ['deep.wav', 'a.flac', 'b.flac'].map((f) => path.join(tmp, f)) as [string, string, string];
    execFileSync('ffmpeg', ['-v', 'error', '-f', 'lavfi', '-i', 'anoisesrc=d=0.5:r=48000:seed=1', '-ac', '2', '-c:a', 'pcm_s24le', src]);
    const size = await toFlac(src, a, await probe(src));
    await toFlac(src, b, await probe(src));
    const samples = (f: string) => execFileSync('ffmpeg', ['-v', 'error', '-i', f, '-f', 's24le', '-']);
    expect(samples(a).equals(samples(src))).toBe(true);
    expect(size).toBe(44 + 24000 * 6);
    expect(readFileSync(a).equals(readFileSync(b))).toBe(true); // so an unchanged file is not uploaded again
    expect(readFileSync(a).includes(`PCM_SHA256=${sha256(samples(src))}`)).toBe(true);
  });

  it('SL-4: lists what is missing', async () => {
    const half = (await runIngest(song('Half Done'), { dryRun: true })).manifest;
    expect(half).toMatchObject({ online: false, missing: ['Lead vocal', 'Percussion', 'tempo.mid'] });
    expect(half.tempoMidiKey).toBeUndefined();
    expect((await runIngest(song('Broken Song'), { dryRun: true })).manifest).toMatchObject({ online: true, missing: ['Drums', 'tempo.mid'] });
  });

  it('PH-5: parts that are not there yet share one mix, of all the stems so far', async () => {
    const { manifest, summary } = await runIngest(song('Partial Song'), { dryRun: true });
    expect(summary).toContain('Partial Song: partial, missing: Guitar, Drums');
    expect(Object.fromEntries(manifest.practice!.map((m) => [m.without, path.basename(m.objectKey)]))).toEqual({ KEYS: 'no-keys.m4a', BASS: 'no-bass.m4a', GTR: 'full.m4a', DRUMS: 'full.m4a' });
    expect((await runIngest(song('Broken Song'), { dryRun: true })).manifest.practice).toEqual([]); // one stem is no band
  });

  it('accepts a song with no files yet, and rejects a WAV that is not in the list', async () => {
    const dir = path.join(tmp, 'New Song');
    mkdirSync(path.join(dir, 'wav'), { recursive: true });
    writeFileSync(path.join(dir, 'song.yaml'), 'stems: [Bass]\n');
    expect((await runIngest(dir, { dryRun: true })).manifest).toMatchObject({ tracks: [], durationSec: 0, missing: ['Bass', 'tempo.mid'] });
    writeFileSync(path.join(dir, 'wav', 'Bas.wav'), '');
    await expect(runIngest(dir, { dryRun: true })).rejects.toThrow('Bas.wav');
  });

  it('ST-8, ST-9: one MIDI file gives the tempo, the Cues stem and the sections, and names notes without a sample', async () => {
    const dir = path.join(tmp, 'Cued');
    cpSync(song('Broken Song'), dir, { recursive: true });
    cpSync(path.join(song('Fixture Song'), 'midi/tempo.mid'), path.join(dir, 'midi/tempo.mid'));
    writeFileSync(path.join(dir, 'song.yaml'), 'stems: [Bass]\n');
    mkdirSync(path.join(tmp, '_cues'));
    execFileSync('ffmpeg', ['-v', 'error', '-f', 'lavfi', '-i', 'sine=1000:duration=0.2', path.join(tmp, '_cues', '48 VERSE.wav')]);
    // 100 BPM, then 120 from bar 5. Quarter 16 = bar 5 = 9.6 s; quarter 18 = 10.6 s.
    const note = (deltaTime: number, noteNumber: number) => [
      { deltaTime, type: 'noteOn', channel: 0, noteNumber, velocity: 20 },
      { deltaTime: 10, type: 'noteOff', channel: 0, noteNumber, velocity: 0 },
    ];
    const tempo = (deltaTime: number, bpm: number) => ({ deltaTime, meta: true, type: 'setTempo', microsecondsPerBeat: 60e6 / bpm });
    const cueNotes = (first: number) => [...note(first, 48), ...note(2 * 96 - 10, 48), ...note(96, 40), { deltaTime: 0, meta: true, type: 'endOfTrack' }];
    const write = (name: string, track: unknown[]) =>
      writeFileSync(path.join(dir, 'midi', name), Buffer.from(writeMidi({ header: { format: 0, numTracks: 1, ticksPerBeat: 96 }, tracks: [track] } as never)));
    write('Any name.mid', [tempo(0, 100), tempo(16 * 96, 120), ...cueNotes(0)]);
    await expect(runIngest(dir, { dryRun: true })).rejects.toThrow('midi/ takes one file');
    rmSync(path.join(dir, 'midi', 'tempo.mid'));

    const { manifest, summary } = await runIngest(dir, { dryRun: true, keepTemp: true });
    const kept = /temp dir kept: (.+)$/m.exec(summary)![1]!;
    const audio = await decodeF32(path.join(kept, 'cues.wav'), 1);
    expect(readFileSync(path.join(kept, 'CUES.peaks')).byteLength).toBe(6000); // 100 pairs per second
    rmSync(kept, { recursive: true, force: true });
    expect(manifest.missing).toEqual(['cue sample 40']);
    expect(manifest.tempoMap.markers).toEqual([{ tick: 0, name: 'INTRO' }, { tick: 20 * 96, name: 'VERSE' }]);
    expect(manifest.tracks.map((t) => [t.slot, t.displayName])).toEqual([['BASS', 'Bass'], ['CUES', 'Cues']]);
    expect(manifest.practice).toEqual([]); // the cues alone are no band
    const loud = (sec: number) => audio.subarray(Math.round(sec * 44100), Math.round((sec + 0.1) * 44100)).some((v) => Math.abs(v) > 0.05);
    expect([9.45, 9.6, 9.9, 10.45, 10.6, 11].map(loud)).toEqual([false, true, false, false, true, false]);

    // a recording of the song itself plays from the start, next to the MIDI cues; also without a tempo
    mkdirSync(path.join(dir, 'cues'));
    execFileSync('ffmpeg', ['-v', 'error', '-f', 'lavfi', '-i', 'sine=440:duration=0.2,adelay=2000', '-ac', '2', path.join(dir, 'cues', 'choir.wav')]);
    const recorded = async () => {
      const run = await runIngest(dir, { dryRun: true, keepTemp: true });
      const at = /temp dir kept: (.+)$/m.exec(run.summary)![1]!;
      const got = await decodeF32(path.join(at, 'cues.wav'), 1);
      rmSync(at, { recursive: true, force: true });
      const heard = [1.8, 2.05, 9.6].map((sec) => got.subarray(Math.round(sec * 44100), Math.round((sec + 0.1) * 44100)).some((v) => Math.abs(v) > 0.05));
      return { heard, missing: run.manifest.missing };
    };
    expect(await recorded()).toEqual({ heard: [false, true, true], missing: ['cue sample 40'] });
    write('Any name.mid', cueNotes(0));
    expect(await recorded()).toEqual({ heard: [false, true, false], missing: ['tempo in tempo.mid'] });
    rmSync(path.join(dir, 'cues'), { recursive: true });

    write('Any name.mid', cueNotes(0)); // exported without the tempo track: say so, do not guess
    expect((await runIngest(dir, { dryRun: true })).manifest).toMatchObject({ missing: ['Cues', 'tempo in tempo.mid'] });
  });
});
