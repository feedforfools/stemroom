import { execFile } from 'node:child_process';
import fs from 'node:fs/promises';
import { promisify } from 'node:util';
import { parsePeakLevelDb, sha256 } from './lib.ts';

const run = promisify(execFile);

export type Probe = { channels: number; sampleRate: number; durationSec: number; comment: string; bits: 16 | 24 };

export async function checkTools(): Promise<void> {
  for (const tool of ['ffmpeg', 'ffprobe']) {
    try {
      await run(tool, ['-version']);
    } catch {
      throw new Error(`${tool} not found on PATH`);
    }
  }
}

export async function probe(file: string): Promise<Probe> {
  const { stdout } = await run('ffprobe', [
    '-v', 'error', '-print_format', 'json', '-show_streams', '-show_format', file,
  ]);
  const json = JSON.parse(stdout) as {
    streams: { codec_type: string; channels?: number; sample_rate?: string; duration?: string; codec_name?: string }[];
    format: { duration?: string; tags?: { comment?: string } };
  };
  const s = json.streams.find((x) => x.codec_type === 'audio');
  if (!s?.channels) throw new Error(`${file}: no audio stream`);
  const durationSec = Number(json.format.duration ?? s.duration);
  if (!Number.isFinite(durationSec)) throw new Error(`${file}: unknown duration`);
  return { channels: s.channels, sampleRate: Number(s.sample_rate), durationSec, comment: json.format.tags?.comment ?? '', bits: /^pcm_(s16|u8)/.test(s.codec_name ?? '') ? 16 : 24 };
}

/** True when L-R of a stereo file peaks at or below -90 dB. */
export async function isStereoActuallyMono(file: string): Promise<boolean> {
  const { stderr } = await run('ffmpeg', [
    '-v', 'info', '-i', file,
    '-af', 'pan=mono|c0=c0-c1,astats=measure_overall=Peak_level:measure_perchannel=none',
    '-f', 'null', '-',
  ]);
  return parsePeakLevelDb(stderr) <= -90;
}

/** 256k stereo / 128k mono: transparent to the ear, and about half the size of 320k MP3. */
export const BITRATE = { 1: '128k', 2: '256k' } as const;

/** 32-bit float mono samples to a 16-bit WAV. */
export async function writeMonoWav(raw: string, out: string): Promise<void> {
  await run('ffmpeg', ['-y', '-v', 'error', '-f', 'f32le', '-ar', '44100', '-ac', '1', '-i', raw, '-bitexact', '-c:a', 'pcm_s16le', out]);
}

export async function transcode(src: string, out: string, durationSec: number, channels: 1 | 2, comment: string): Promise<void> {
  await run('ffmpeg', [
    '-y', '-v', 'error', '-i', src,
    '-af', `apad=whole_dur=${durationSec}`, '-t', String(durationSec),
    '-ar', '44100', '-ac', String(channels),
    '-c:a', 'aac', '-b:a', BITRATE[channels], '-metadata', `comment=${comment}`,
    '-movflags', '+faststart', out,
  ]);
}

/**
 * PH-2: the sum of the stems, as loud as in Logic, in one stereo AAC file. The sum can pass full scale, so a limiter catches the peaks.
 * A mono file goes to both sides at -3 dB, like a centred channel in the mixer.
 */
export async function mixDown(srcs: { file: string; channels: number }[], out: string, durationSec: number, comment: string): Promise<void> {
  const inputs = srcs.map(({ channels }, i) => `[${i}:a]aresample=44100,aformat=fltp,${channels === 1 ? 'pan=stereo|c0=0.7071*c0|c1=0.7071*c0' : 'anull'}[s${i}]`);
  await run('ffmpeg', [
    '-y', '-v', 'error', ...srcs.flatMap((s) => ['-i', s.file]),
    '-filter_complex',
    `${inputs.join(';')};${srcs.map((_, i) => `[s${i}]`).join('')}amix=inputs=${srcs.length}:normalize=0,alimiter=limit=0.89:level=disabled:latency=1,apad=whole_dur=${durationSec}`,
    '-t', String(durationSec), '-ar', '44100', '-c:a', 'aac', '-b:a', BITRATE[2], '-metadata', `comment=${comment}`,
    '-movflags', '+faststart', out,
  ]);
}

async function pcm(file: string, bits: 16 | 24): Promise<Buffer> {
  const { stdout } = await run('ffmpeg', ['-v', 'error', '-i', file, '-f', `s${bits}le`, '-'], { encoding: 'buffer', maxBuffer: 2 ** 30 });
  return stdout;
}

/**
 * DL-6: the source as FLAC, with the hash of its samples as a tag: the browser checks the WAV that it makes with it.
 * Returns the size of that WAV. FLAC has no float samples, so a 32-bit float source becomes 24-bit.
 */
export async function toFlac(src: string, out: string, p: Probe): Promise<number> {
  const samples = await pcm(src, p.bits);
  const hash = sha256(samples);
  const raw = `${out}.pcm`;
  await fs.writeFile(raw, samples);
  await run('ffmpeg', [
    '-y', '-v', 'error', '-f', `s${p.bits}le`, '-ar', String(p.sampleRate), '-ac', String(p.channels), '-i', raw,
    '-c:a', 'flac', '-bitexact', '-metadata', `PCM_SHA256=${hash}`, out,
  ]);
  await fs.rm(raw);
  if (sha256(await pcm(out, p.bits)) !== hash) throw new Error(`${src}: the FLAC is not identical to the source`);
  return 44 + samples.byteLength;
}

/** Decode to interleaved 44.1 kHz float32. */
export async function decodeF32(file: string, channels: 1 | 2): Promise<Float32Array> {
  const { stdout } = await run(
    'ffmpeg',
    ['-v', 'error', '-i', file, '-f', 'f32le', '-ac', String(channels), '-ar', '44100', '-'],
    { encoding: 'buffer', maxBuffer: 10 * 60 * 44100 * 2 * 4 + 64 * 1024 * 1024 },
  );
  const bytes = stdout.byteLength - (stdout.byteLength % 4);
  return new Float32Array(stdout.buffer.slice(stdout.byteOffset, stdout.byteOffset + bytes));
}
