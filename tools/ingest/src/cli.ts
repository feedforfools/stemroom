import { existsSync } from 'node:fs';
import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { parseArgs } from 'node:util';
import { ImportManifest, MISSING_MIDI, MISSING_TEMPO, missingCueSample, SLOT_DEFAULT_NAMES, SLOT_ROLES, songOpens, songStatus, type TempoMap, type TrackSlot } from '@stemroom/shared';
import { createTimeline, midiInfo, midiToTempoMap } from '@stemroom/tempo';
import { parse as parseYaml } from 'yaml';
import { BITRATE, checkTools, decodeF32, isStereoActuallyMono, mixDown, probe, toFlac, transcode, writeMonoWav } from './ffmpeg.ts';
import { assignSlots, computePeaks, formatIssues, mixCues, nameKey, objectKeys, parseSetlist, sectionsFromCues, SETLIST_FILE, sha256, songSlug, SongYaml } from './lib.ts';
import { makeClient, put, remoteHash } from './r2.ts';

export type Options = { dryRun?: boolean; keepTemp?: boolean };

const ENV_VARS = ['R2_ACCOUNT_ID', 'R2_ACCESS_KEY_ID', 'R2_SECRET_ACCESS_KEY', 'R2_BUCKET', 'ADMIN_API_TOKEN', 'APP_URL'];
const USAGE = `Usage: pnpm ingest <setlist folder or song folder> [--dry-run] [--keep-temp] [--help]`;
const CUES = SLOT_DEFAULT_NAMES.CUES;
const CUES_DIR = '_cues';
const SONG_CUES_DIR = 'cues';
const NOT_A_PART: TrackSlot[] = ['BACKING', 'CUES']; // nobody practises without these
const CUE_FILES = /\.(wav|aiff?|mp3|m4a)$/i;

function checkEnv(): void {
  const unset = ENV_VARS.filter((v) => !process.env[v]);
  if (unset.length) throw new Error(`missing environment variables: ${unset.join(', ')}`);
}

/** The song folder names in setlist order, or null when the folder has no setlist.txt. */
async function readSetlist(dir: string): Promise<string[] | null> {
  const file = path.join(dir, SETLIST_FILE);
  return existsSync(file) ? parseSetlist(await fs.readFile(file, 'utf8')) : null;
}

type Upload = { key: string; file: string; contentType: string };

async function uploadChanged(uploads: Upload[]): Promise<void> {
  const client = makeClient(process.env);
  const bucket = process.env.R2_BUCKET!;
  for (const u of uploads) {
    const body = await fs.readFile(u.file);
    const hash = sha256(body);
    if ((await remoteHash(client, bucket, u.key)) === hash) continue;
    await put(client, bucket, u.key, body, u.contentType, hash);
    console.log(`put  ${u.key}`);
  }
}

/** File name without extension (see nameKey) -> path, for the files that match. */
async function filesIn(dir: string, ext: RegExp): Promise<Map<string, string>> {
  if (!existsSync(dir)) return new Map();
  const names = (await fs.readdir(dir)).filter((f) => !f.startsWith('.') && ext.test(f));
  return new Map(names.map((f) => [nameKey(f.replace(ext, '')), path.join(dir, f)]));
}

type CueSample = { name: string; file: string };

/** ST-8: the samples in _cues by MIDI note: "48 VERSE.wav" is the cue VERSE on note 48. */
async function cueSamples(dir: string): Promise<Map<number, CueSample>> {
  const files = [...(await filesIn(dir, CUE_FILES)).values()];
  return new Map(files.flatMap((file) => {
    const m = /^(\d+)\s*(.*)$/.exec(path.basename(file).replace(CUE_FILES, ''));
    return m ? [[Number(m[1]), { name: m[2] || `Cue ${m[1]}`, file }] as const] : [];
  }));
}

/** ST-8: one mono WAV with a sample at each note, and the song's own recordings from the start. Notes without a sample stay silent. */
// ponytail: velocity and note length are ignored, and a tempo offset set in the admin does not move the cues.
async function renderCues(notes: { tick: number; note: number }[], samples: Map<number, CueSample>, recordings: string[], map: TempoMap, durationSec: number, raw: string, out: string): Promise<void> {
  const timeline = createTimeline(map);
  const audio = new Map<number, Float32Array>();
  for (const note of new Set(notes.map((n) => n.note))) {
    const sample = samples.get(note);
    if (sample) audio.set(note, await decodeF32(sample.file, 1));
  }
  const cues = notes.flatMap(({ tick, note }) => {
    const sample = audio.get(note);
    return sample ? [{ sec: timeline.secondsAt(tick), sample }] : [];
  });
  for (const file of recordings) cues.push({ sec: 0, sample: await decodeF32(file, 1) });
  await fs.writeFile(raw, mixCues(cues, durationSec, 44100));
  await writeMonoWav(raw, out);
}

export async function runIngest(folder: string, opts: Options = {}): Promise<{ manifest: ImportManifest; summary: string }> {
  // 1. validate
  const yamlPath = path.join(folder, 'song.yaml');
  if (!existsSync(yamlPath)) throw new Error(`${yamlPath} not found`);
  const parsed = SongYaml.safeParse(parseYaml(await fs.readFile(yamlPath, 'utf8')));
  if (!parsed.success) throw new Error(`song.yaml is invalid:\n${formatIssues(parsed.error)}`);
  const song = parsed.data;
  const title = path.basename(path.resolve(folder)).normalize('NFC');
  const slug = songSlug(title);
  // A song that is not in setlist.txt goes last.
  const order = await readSetlist(path.dirname(path.resolve(folder)));
  const at = order?.findIndex((n) => nameKey(n) === nameKey(title));
  const position = at === -1 ? order!.length + 1 : at !== undefined ? at + 1 : undefined;
  const stems = assignSlots(song.stems);
  const wavs = await filesIn(path.join(folder, 'wav'), /\.wav$/i);
  const midis = [...(await filesIn(path.join(folder, 'midi'), /\.midi?$/i)).values()];
  if (midis.length > 1) throw new Error(`midi/ takes one file with tempo and cues, found: ${midis.map((f) => path.basename(f)).join(', ')}`);
  const midiFile = midis[0];
  const lyricsFile = (await filesIn(folder, /\.pdf$/i)).get('lyrics'); // DL-8
  const midi = midiFile ? await fs.readFile(midiFile) : undefined;
  const { notes, hasTempo, hasMeter } = midi ? midiInfo(midi) : { notes: [], hasTempo: false, hasMeter: false };
  const recordings = [...(await filesIn(path.join(folder, SONG_CUES_DIR), CUE_FILES)).values()];
  const cueStem = stems.find((s) => s.slot === 'CUES');
  if (!cueStem && (notes.length || recordings.length || wavs.has(nameKey(CUES)))) stems.push({ name: CUES, displayName: CUES, slot: 'CUES' });
  const unknown = [...wavs].filter(([k]) => !stems.some((s) => nameKey(s.name) === k)).map(([, f]) => path.basename(f));
  if (unknown.length) throw new Error(`not in the stems list of song.yaml: ${unknown.join(', ')}`);
  await checkTools();
  if (!opts.dryRun) checkEnv();

  // 2. probe
  const probes = new Map<string, Awaited<ReturnType<typeof probe>>>();
  for (const [k, file] of wavs) probes.set(k, await probe(file));
  const longestSec = Math.max(0, ...[...probes.values()].map((p) => p.durationSec));
  for (const [k, p] of probes) {
    if (longestSec - p.durationSec > 0.05) {
      console.warn(`warning: ${path.basename(wavs.get(k)!)} (${p.durationSec.toFixed(3)} s) is more than 50 ms shorter than the longest stem (${longestSec.toFixed(3)} s)`);
    }
  }

  const tmp = await fs.mkdtemp(`${os.tmpdir()}/stemroom-ingest-`);
  try {
    // 3. tempo map and cues
    const tempoMap: TempoMap = midi
      ? midiToTempoMap(midi, longestSec)
      : { v: 1, ppq: 480, tempos: [{ tick: 0, bpm: 120 }], timeSignatures: [{ tick: 0, num: 4, den: 4 }], markers: [], endTick: Math.round(longestSec * 960) };
    const missing = !midi ? [MISSING_MIDI] : hasTempo ? [] : [MISSING_TEMPO];
    if (midi && !hasMeter) console.warn(`warning: ${title}: no time signature in the MIDI file, 4/4 is used`);
    const samples = await cueSamples(path.join(path.dirname(path.resolve(folder)), CUES_DIR));
    const sections = sectionsFromCues(notes, tempoMap, (n) => samples.get(n)?.name ?? `Cue ${n}`);
    if (sections.length) tempoMap.markers = sections; // without part cues, the markers of the file stay
    const timed = hasTempo ? notes : []; // without a tempo, nobody knows when a note plays
    if ((timed.length || recordings.length) && longestSec > 0 && !wavs.has(nameKey(CUES))) {
      const out = path.join(tmp, 'cues.wav');
      await renderCues(timed, samples, recordings, tempoMap, longestSec, path.join(tmp, 'cues.f32'), out);
      const noSample = [...new Set(timed.map((n) => n.note))].filter((n) => !samples.has(n)).sort((a, b) => a - b);
      missing.push(...noSample.map(missingCueSample));
      wavs.set(nameKey(CUES), out);
      probes.set(nameKey(CUES), await probe(out));
    }
    missing.unshift(...stems.filter((s) => !wavs.has(nameKey(s.name))).map((s) => s.displayName)); // SL-4

    const rows: string[][] = [['stem', 'channels', 'aac', 'flac', 'duration']];
    const uploads: Upload[] = [];
    const tracks: ImportManifest['tracks'] = [];
    const mixed: { slot: TrackSlot; name: string; file: string; channels: number; hash: string }[] = [];
    const aacDir = opts.dryRun ? path.join(tmp, 'aac') : path.join(folder, 'aac');
    await fs.mkdir(aacDir, { recursive: true });

    for (const { name, displayName, slot } of stems) {
      const src = wavs.get(nameKey(name));
      if (!src) {
        rows.push([name, 'missing', '-', '-', '-']);
        continue;
      }
      const p = probes.get(nameKey(name))!;
      if (p.channels > 2) throw new Error(`${name}.wav: ${p.channels} channels, only mono and stereo are supported`);
      // 4. transcode, unless aac/ already holds this exact WAV at this length and quality
      const m4a = path.join(aacDir, `${name}.m4a`);
      const hash = sha256(await fs.readFile(src));
      mixed.push({ slot, name, file: src, channels: p.channels, hash });
      const stamp = `${hash} ${longestSec} ${BITRATE[1]} ${BITRATE[2]}`;
      const made = existsSync(m4a) ? await probe(m4a).catch(() => null) : null; // null: a half-written file
      let channels: 1 | 2;
      if (made?.comment === stamp) channels = made.channels as 1 | 2;
      else {
        channels = p.channels === 1 || (await isStereoActuallyMono(src)) ? 1 : 2;
        await transcode(src, m4a, longestSec, channels, stamp);
      }
      // 5. peaks. AAC decodes a few frames past the padded length; trim to the target duration.
      const decoded = (await decodeF32(m4a, channels)).subarray(0, Math.round(longestSec * 44100) * channels);
      const peaksFile = path.join(tmp, `${slot}.peaks`);
      await fs.writeFile(peaksFile, computePeaks(decoded, channels, 44100));
      const m4aBytes = await fs.readFile(m4a);
      const objectKey = objectKeys.aac(slug, name);
      const peaksKey = objectKeys.peaks(slug, name);
      // DL-6: the source without loss, for downloads only
      const flac = path.join(tmp, `${slot}.flac`);
      const wavBytes = await toFlac(src, flac, p);
      const flacBytes = (await fs.stat(flac)).size;
      const flacKey = objectKeys.flac(slug, name);
      uploads.push(
        { key: objectKey, file: m4a, contentType: 'audio/mp4' },
        { key: peaksKey, file: peaksFile, contentType: 'application/octet-stream' },
        { key: flacKey, file: flac, contentType: 'audio/flac' },
      );
      tracks.push({
        slot, displayName, role: SLOT_ROLES[slot], objectKey, peaksKey, flacKey, flacBytes, wavBytes,
        contentHash: sha256(m4aBytes), bytes: m4aBytes.byteLength, channels, sampleRate: 44100, durationSec: longestSec,
      });
      rows.push([
        name, `${p.channels} -> ${channels}`, `${(m4aBytes.byteLength / 1e6).toFixed(1)} MB`,
        `${(flacBytes / 1e6).toFixed(1)} MB`, `${longestSec.toFixed(2)} s`,
      ]);
    }

    // PH-2: the phone mixes, unless practice/ already holds the mix of these exact WAVs
    const practice: ImportManifest['practice'] = [];
    const practiceDir = opts.dryRun ? path.join(tmp, 'practice') : path.join(folder, 'practice');
    const band = mixed.filter((s) => s.slot !== 'CUES');
    const mixBand = async (name: string, srcs: typeof band) => {
      await fs.mkdir(practiceDir, { recursive: true });
      const file = path.join(practiceDir, `${name}.m4a`);
      const stamp = sha256(Buffer.from(`1 ${longestSec} ${BITRATE[2]} ${srcs.map((s) => s.hash).join(' ')}`));
      const made = existsSync(file) ? await probe(file).catch(() => null) : null;
      if (made?.comment !== stamp) await mixDown(srcs, file, longestSec, stamp);
      const bytes = await fs.readFile(file);
      const objectKey = objectKeys.practice(slug, name);
      uploads.push({ key: objectKey, file, contentType: 'audio/mp4' });
      return { objectKey, contentHash: sha256(bytes), bytes: bytes.byteLength };
    };
    const isPart = (s: { slot: TrackSlot }) => !NOT_A_PART.includes(s.slot);
    if (band.length > 1) {
      for (const part of band.filter(isPart)) practice.push({ without: part.slot, ...(await mixBand(`no-${part.name}`, band.filter((s) => s !== part))) });
      // the parts that are not there yet share one mix, of all that is
      const later = stems.filter((s) => isPart(s) && !wavs.has(nameKey(s.name)));
      if (later.length) {
        const full = await mixBand('full', band);
        practice.push(...later.map((s) => ({ without: s.slot, ...full })));
      }
    }

    uploads.push({ key: objectKeys.yaml(slug), file: yamlPath, contentType: 'application/yaml' });
    if (midiFile) uploads.push({ key: objectKeys.midi(slug), file: midiFile, contentType: 'audio/midi' });
    if (lyricsFile) uploads.push({ key: objectKeys.lyrics(slug), file: lyricsFile, contentType: 'application/pdf' });

    const manifest = ImportManifest.parse({
      slug,
      title: song.title ?? title,
      artist: song.artist,
      key: song.key,
      transposeSemitones: song.transposeSemitones,
      setlistPosition: position,
      durationSec: longestSec,
      tempoMap,
      tempoMidiKey: midiFile && objectKeys.midi(slug),
      lyricsKey: lyricsFile && objectKeys.lyrics(slug),
      online: song.online,
      missing,
      tracks,
      practice,
    });

    const timeline = createTimeline(tempoMap);
    const appUrl = process.env.APP_URL?.replace(/\/+$/, '');
    const status = songStatus(song.online, missing, tracks.map((t) => t.slot));
    const lines = [
      `${title}: ${status === 'error' ? 'ERROR' : status}${missing.length ? `, missing: ${missing.join(', ')}` : ''}`,
      ...table(rows),
      `tempo events: ${tempoMap.tempos.length}, time signatures: ${tempoMap.timeSignatures.length}, sections: ${
        tempoMap.markers.map((m) => `${m.name} (bar ${timeline.barBeatAt(timeline.secondsAt(m.tick)).bar})`).join(', ') || 'none'
      }`,
      `lyrics: ${lyricsFile ? 'yes' : 'none (no lyrics.pdf)'}`,
    ];
    if (appUrl && songOpens(status)) lines.push(`song URL: ${appUrl}/songs/${slug}`);

    if (!opts.dryRun) {
      // 6. upload what changed
      // ponytail: files of a renamed or removed stem stay in the bucket; delete them by hand if space matters.
      await uploadChanged(uploads);
      // 7. register
      const res = await fetch(`${appUrl}/api/admin/import`, {
        method: 'POST',
        headers: { Authorization: `Bearer ${process.env.ADMIN_API_TOKEN}`, 'Content-Type': 'application/json' },
        body: JSON.stringify(manifest),
      });
      if (!res.ok) throw new Error(`import failed: HTTP ${res.status}\n${await res.text()}`);
    }

    if (opts.keepTemp) lines.push(`temp dir kept: ${tmp}`);
    return { manifest, summary: lines.join('\n') };
  } finally {
    if (!opts.keepTemp) await fs.rm(tmp, { recursive: true, force: true });
  }
}

/** The folder itself when it is a song, else its song folders in the order of setlist.txt, then the ones not listed. "_" and "." folders are not songs. */
export async function songFolders(folder: string): Promise<string[]> {
  if (existsSync(path.join(folder, 'song.yaml'))) return [folder];
  const dirs = (await fs.readdir(folder, { withFileTypes: true })).filter((d) => d.isDirectory() && !/^[_.]/.test(d.name));
  if (dirs.length === 0) throw new Error(`${folder}: no song.yaml and no song folders`);
  const order = await readSetlist(folder);
  if (!order) throw new Error(`${path.join(folder, SETLIST_FILE)} not found: it gives the song order, one folder name per line`);
  const byKey = new Map(dirs.map((d) => [nameKey(d.name), d.name]));
  const noFolder = order.filter((n) => !byKey.has(nameKey(n)));
  if (noFolder.length) throw new Error(`${SETLIST_FILE} names songs that have no folder: ${noFolder.join(', ')}`);
  const listed = order.map((n) => byKey.get(nameKey(n))!);
  const rest = dirs.map((d) => d.name).filter((n) => !listed.includes(n)).sort((a, b) => a.localeCompare(b, 'en', { numeric: true }));
  if (rest.length) console.warn(`warning: not in ${SETLIST_FILE}, so they go last: ${rest.join(', ')}`);
  const names = [...listed, ...rest];
  const seen = new Map<string, string>();
  for (const n of names) {
    const slug = songSlug(n);
    if (seen.has(slug)) throw new Error(`"${seen.get(slug)}" and "${n}" are the same song (${slug})`);
    seen.set(slug, n);
  }
  return names.map((n) => path.join(folder, n));
}

function table(rows: string[][]): string[] {
  const widths = rows[0]!.map((_, i) => Math.max(...rows.map((r) => r[i]!.length)));
  return rows.map((r) => r.map((c, i) => c.padEnd(widths[i]!)).join('  ').trimEnd());
}

async function main(): Promise<void> {
  const envFile = path.join(import.meta.dirname, '..', '.env');
  if (existsSync(envFile)) process.loadEnvFile(envFile);
  const { values, positionals } = parseArgs({
    allowPositionals: true,
    options: {
      'dry-run': { type: 'boolean' },
      'keep-temp': { type: 'boolean' },
      help: { type: 'boolean' },
    },
  });
  if (values.help) {
    console.log(USAGE);
    return;
  }
  if (positionals.length !== 1) throw new Error(USAGE);
  const dryRun = values['dry-run'];
  if (!dryRun) checkEnv();
  const failed: string[] = [];
  const root = positionals[0]!;
  const folders = await songFolders(root);
  for (const folder of folders) {
    // One bad song does not stop the others.
    try {
      const { manifest, summary } = await runIngest(folder, { dryRun, keepTemp: values['keep-temp'] });
      console.log(`${summary}\n`);
      if (dryRun && process.env.DEBUG === '1') console.log(JSON.stringify(manifest, null, 2));
    } catch (e) {
      failed.push(path.basename(folder));
      console.error(`error: ${path.basename(folder)}: ${e instanceof Error ? e.message : String(e)}\n`);
    }
  }
  if (!dryRun && folders[0] !== root) {
    // ST-2: copies next to the songs. The app itself does not read them: order and cues are part of each song's import.
    const samples = await filesIn(path.join(root, CUES_DIR), CUE_FILES);
    await uploadChanged([
      { key: SETLIST_FILE, file: path.join(root, SETLIST_FILE), contentType: 'text/plain; charset=utf-8' },
      ...[...samples.values()].map((file) => ({ key: `${CUES_DIR}/${path.basename(file)}`, file, contentType: file.endsWith('.m4a') ? 'audio/mp4' : 'application/octet-stream' })),
    ]);
  }
  if (failed.length) throw new Error(`not imported: ${failed.join(', ')}`);
}

if (import.meta.main) {
  main().catch((e: unknown) => {
    if (process.env.DEBUG === '1') console.error(e);
    else console.error(`error: ${e instanceof Error ? e.message : String(e)}`);
    process.exit(1);
  });
}
