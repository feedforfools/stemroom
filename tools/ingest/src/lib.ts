import { createHash } from 'node:crypto';
import { InstrumentRole, TrackSlot } from '@stemroom/shared';
import { z } from 'zod';

export const SongYaml = z
  .object({
    slug: z.string().regex(/^[a-z0-9]+(-[a-z0-9]+)*$/),
    title: z.string().min(1),
    artist: z.string().optional(),
    key: z.string().optional(),
    transposeSemitones: z.int32().optional(),
    setlistPosition: z.number().int().min(1).optional(),
    tempoMidi: z.string().min(1),
    tracks: z
      .partialRecord(
        TrackSlot,
        z
          .object({
            file: z.string().min(1),
            name: z.string().min(1),
            role: InstrumentRole,
            channels: z.enum(['mono', 'stereo', 'auto']).default('auto'),
          })
          .strict(),
      )
      .refine((t) => Object.keys(t).length > 0, { message: 'at least one track is required' }),
  })
  .strict();
export type SongYaml = z.infer<typeof SongYaml>;

export function formatIssues(error: z.ZodError): string {
  return error.issues.map((i) => `  ${i.path.join('.') || '(root)'}: ${i.message}`).join('\n');
}

export const sha256 = (data: Uint8Array): string => createHash('sha256').update(data).digest('hex');

export const objectKeys = {
  track: (slug: string, slot: TrackSlot, hash: string) => `songs/${slug}/tracks/${slot}-${hash.slice(0, 16)}.m4a`,
  wav: (slug: string, slot: TrackSlot, hash: string) => `songs/${slug}/wav/${slot}-${hash.slice(0, 16)}.wav`,
  peaks: (slug: string, slot: TrackSlot, hash: string) => `songs/${slug}/peaks/${slot}-${hash.slice(0, 16)}.peaks`,
  tempo: (slug: string, hash: string) => `songs/${slug}/tempo-${hash.slice(0, 16)}.mid`,
};

/** Interleaved samples to interleaved [min, max] Int8 pairs, 100 windows per second. */
export function computePeaks(interleaved: Float32Array, channels: number, sampleRate: number): Int8Array {
  const win = Math.round(sampleRate / 100);
  const frames = Math.floor(interleaved.length / channels);
  const windows = Math.ceil(frames / win);
  const out = new Int8Array(windows * 2);
  const q = (v: number) => Math.max(-128, Math.min(127, Math.round(v * 127)));
  for (let w = 0; w < windows; w++) {
    let min = Infinity;
    let max = -Infinity;
    const end = Math.min(frames, (w + 1) * win) * channels;
    for (let i = w * win * channels; i < end; i++) {
      const v = interleaved[i]!;
      if (v < min) min = v;
      if (v > max) max = v;
    }
    out[w * 2] = q(min);
    out[w * 2 + 1] = q(max);
  }
  return out;
}

/** Last "Peak level dB" value in ffmpeg astats stderr; -inf gives -Infinity. */
export function parsePeakLevelDb(stderr: string): number {
  const matches = [...stderr.matchAll(/Peak level dB:\s*(-?inf|-?\d+(?:\.\d+)?)/gi)];
  const last = matches.at(-1)?.[1];
  if (last === undefined) throw new Error('could not find "Peak level dB" in ffmpeg astats output');
  return last.toLowerCase().endsWith('inf') ? -Infinity : Number(last);
}

export function parseOnly(value: string, available: TrackSlot[]): TrackSlot[] {
  const slots: TrackSlot[] = [];
  for (const raw of value.split(',').map((s) => s.trim())) {
    const parsed = TrackSlot.safeParse(raw);
    if (!parsed.success) throw new Error(`--only: unknown slot "${raw}"`);
    if (!available.includes(parsed.data)) throw new Error(`--only: slot ${parsed.data} is not in song.yaml`);
    if (!slots.includes(parsed.data)) slots.push(parsed.data);
  }
  return slots;
}
