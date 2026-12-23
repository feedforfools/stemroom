import { existsSync } from 'node:fs';
import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { parseArgs } from 'node:util';
import { ImportManifest, type TrackSlot } from '@stemroom/shared';
import { midiToTempoMap } from '@stemroom/tempo';
import { parse as parseYaml } from 'yaml';
import { checkTools, decodeF32, isStereoActuallyMono, probe, transcode } from './ffmpeg.ts';
import { computePeaks, formatIssues, objectKeys, parseOnly, sha256, SongYaml } from './lib.ts';
import { exists, makeClient, put } from './r2.ts';

export type Options = { dryRun?: boolean; only?: string; keepTemp?: boolean };

const ENV_VARS = ['R2_ACCOUNT_ID', 'R2_ACCESS_KEY_ID', 'R2_SECRET_ACCESS_KEY', 'R2_BUCKET', 'ADMIN_API_TOKEN', 'APP_URL'];
const USAGE = `Usage: pnpm ingest <folder> [--dry-run] [--only BASS,LV] [--keep-temp] [--help]`;

type Upload = { key: string; file: string; contentType: string };

export async function runIngest(folder: string, opts: Options = {}): Promise<{ manifest: ImportManifest; summary: string }> {
  // 1. validate
  const yamlPath = path.join(folder, 'song.yaml');
  if (!existsSync(yamlPath)) throw new Error(`${yamlPath} not found`);
  const parsed = SongYaml.safeParse(parseYaml(await fs.readFile(yamlPath, 'utf8')));
  if (!parsed.success) throw new Error(`song.yaml is invalid:\n${formatIssues(parsed.error)}`);
  const song = parsed.data;
  const entries = Object.entries(song.tracks) as [TrackSlot, NonNullable<SongYaml['tracks'][TrackSlot]>][];
  const only = opts.only ? parseOnly(opts.only, entries.map(([s]) => s)) : undefined;

  const files = [song.tempoMidi, ...entries.map(([, t]) => t.file)];
  const missing = files.filter((f) => !existsSync(path.join(folder, f)));
  if (missing.length) throw new Error(`files not found in ${folder}: ${missing.join(', ')}`);
  await checkTools();
  if (!opts.dryRun) {
    const unset = ENV_VARS.filter((v) => !process.env[v]);
    if (unset.length) throw new Error(`missing environment variables: ${unset.join(', ')}`);
  }

  // 2. probe
  const probes = new Map<TrackSlot, Awaited<ReturnType<typeof probe>>>();
  for (const [slot, t] of entries) probes.set(slot, await probe(path.join(folder, t.file)));
  const [longestSlot, longest] = [...probes].reduce((a, b) => (b[1].durationSec > a[1].durationSec ? b : a));
  const longestSec = longest.durationSec;
  for (const [slot, t] of entries) {
    const d = probes.get(slot)!.durationSec;
    if (longestSec - d > 0.05) {
      console.warn(
        `warning: ${t.file} (${d.toFixed(3)} s) is shorter than ${song.tracks[longestSlot]!.file} (${longestSec.toFixed(3)} s) by more than 50 ms`,
      );
    }
  }

  const tmp = await fs.mkdtemp(`${os.tmpdir()}/stemroom-ingest-`);
  try {
    const selected = entries.filter(([s]) => !only || only.includes(s));
    const rows: string[][] = [['slot', 'name', 'channels', 'size', 'wav', 'duration']];
    const uploads: Upload[] = [];
    const tracks: ImportManifest['tracks'] = [];

    for (const [slot, t] of selected) {
      const src = path.join(folder, t.file);
      const p = probes.get(slot)!;
      // 3. channels
      let channels: 1 | 2;
      let note = '';
      if (p.channels > 2) throw new Error(`${t.file}: ${p.channels} channels, only mono and stereo are supported`);
      if (t.channels === 'mono') channels = 1;
      else if (t.channels === 'stereo') {
        if (p.channels === 1) throw new Error(`${t.file}: channels is stereo but the source is mono`);
        channels = 2;
      } else if (p.channels === 1) channels = 1;
      else {
        channels = (await isStereoActuallyMono(src)) ? 1 : 2;
        if (channels === 1) note = ' (auto: mono detected)';
      }
      // 4. transcode, 5. peaks
      const m4a = path.join(tmp, `${slot}.m4a`);
      await transcode(src, m4a, longestSec, channels);
      // AAC decodes a few frames past the padded length; trim to the target duration.
      const decoded = (await decodeF32(m4a, channels)).subarray(0, Math.round(longestSec * 44100) * channels);
      const peaks = computePeaks(decoded, channels, 44100);
      const peaksFile = path.join(tmp, `${slot}.peaks`);
      await fs.writeFile(peaksFile, peaks);
      // 7. hashes
      const m4aBytes = await fs.readFile(m4a);
      const hash = sha256(m4aBytes);
      const peaksHash = sha256(new Uint8Array(peaks.buffer, peaks.byteOffset, peaks.byteLength));
      const objectKey = objectKeys.track(song.slug, slot, hash);
      const peaksKey = objectKeys.peaks(song.slug, slot, peaksHash);
      uploads.push(
        { key: objectKey, file: m4a, contentType: 'audio/mp4' },
        { key: peaksKey, file: peaksFile, contentType: 'application/octet-stream' },
      );
      // DL-6: the source file as it is, for downloads only. A source in another format has no WAV download.
      let wav: { wavKey: string; wavBytes: number } | undefined;
      if (/\.wav$/i.test(t.file)) {
        const wavBytes = await fs.readFile(src);
        wav = { wavKey: objectKeys.wav(song.slug, slot, sha256(wavBytes)), wavBytes: wavBytes.byteLength };
        uploads.push({ key: wav.wavKey, file: src, contentType: 'audio/wav' });
      }
      tracks.push({
        ...wav, slot, displayName: t.name, role: t.role, objectKey, peaksKey, contentHash: hash,
        bytes: m4aBytes.byteLength, channels, sampleRate: 44100, durationSec: longestSec,
      });
      rows.push([
        slot, t.name, `${p.channels} -> ${channels}${note}`,
        `${(m4aBytes.byteLength / 1024).toFixed(0)} KB`, wav ? `${(wav.wavBytes / 1e6).toFixed(1)} MB` : '-', `${longestSec.toFixed(2)} s`,
      ]);
    }

    // 6. tempo map
    const midi = await fs.readFile(path.join(folder, song.tempoMidi));
    const tempoMap = midiToTempoMap(midi, longestSec);
    const tempoMidiKey = objectKeys.tempo(song.slug, sha256(midi));
    uploads.push({ key: tempoMidiKey, file: path.join(folder, song.tempoMidi), contentType: 'audio/midi' });

    const manifestInput = {
      slug: song.slug,
      title: song.title,
      artist: song.artist,
      key: song.key,
      transposeSemitones: song.transposeSemitones,
      setlistPosition: song.setlistPosition,
      durationSec: longestSec,
      tempoMap,
      tempoMidiKey,
      tracks,
      replaceOnly: only,
    };
    const manifest = ImportManifest.parse(manifestInput);

    const appUrl = process.env.APP_URL?.replace(/\/+$/, '');
    const sizes = await Promise.all(uploads.map(async (u) => (await fs.stat(u.file)).size));
    const lines = [
      ...table(rows),
      '',
      `tempo events: ${tempoMap.tempos.length}, time signatures: ${tempoMap.timeSignatures.length}, markers: ${
        tempoMap.markers.length ? tempoMap.markers.map((m) => m.name).join(', ') : 'none'
      }`,
      `total upload size: ${(sizes.reduce((a, b) => a + b, 0) / 1024).toFixed(0)} KB`,
    ];
    if (appUrl) lines.push(`song URL: ${appUrl}/songs/${song.slug}`);

    if (!opts.dryRun) {
      // 8. upload
      const env = process.env;
      const client = makeClient(env);
      for (const u of uploads) {
        if (await exists(client, env.R2_BUCKET!, u.key)) {
          console.log(`exists  ${u.key}`);
          continue;
        }
        await put(client, env.R2_BUCKET!, u.key, await fs.readFile(u.file), u.contentType);
        console.log(`put     ${u.key}`);
      }
      // 9. register
      const res = await fetch(`${appUrl}/api/admin/import`, {
        method: 'POST',
        headers: { Authorization: `Bearer ${env.ADMIN_API_TOKEN}`, 'Content-Type': 'application/json' },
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
      only: { type: 'string' },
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
  const { manifest, summary } = await runIngest(positionals[0]!, { dryRun, only: values.only, keepTemp: values['keep-temp'] });
  console.log(summary);
  if (dryRun) console.log(`\n${JSON.stringify(manifest, null, 2)}`);
}

if (import.meta.main) {
  main().catch((e: unknown) => {
    if (process.env.DEBUG === '1') console.error(e);
    else console.error(`error: ${e instanceof Error ? e.message : String(e)}`);
    process.exit(1);
  });
}
