import { execFile } from 'node:child_process';
import { promisify } from 'node:util';
import { parsePeakLevelDb } from './lib.ts';

const run = promisify(execFile);

export type Probe = { channels: number; sampleRate: number; durationSec: number; comment: string };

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
    streams: { codec_type: string; channels?: number; sample_rate?: string; duration?: string }[];
    format: { duration?: string; tags?: { comment?: string } };
  };
  const s = json.streams.find((x) => x.codec_type === 'audio');
  if (!s?.channels) throw new Error(`${file}: no audio stream`);
  const durationSec = Number(json.format.duration ?? s.duration);
  if (!Number.isFinite(durationSec)) throw new Error(`${file}: unknown duration`);
  return { channels: s.channels, sampleRate: Number(s.sample_rate), durationSec, comment: json.format.tags?.comment ?? '' };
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
