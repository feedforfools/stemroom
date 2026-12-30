import { createHash } from 'node:crypto';
import { SLOT_DEFAULT_NAMES, type TempoMap, TrackSlot } from '@stemroom/shared';
import { createTimeline } from '@stemroom/tempo';
import { z } from 'zod';

// ST-7: song.yaml. The folder name gives the title.
export const SongYaml = z
  .object({
    online: z.boolean().default(false), // SL-4
    stems: z
      .array(z.string().trim().regex(/^[^/\\:*?"<>|]+$/, 'not usable as a file name'))
      .min(1)
      .refine((s) => new Set(s.map(nameKey)).size === s.length, { message: 'a stem is listed twice' }),
    title: z.string().min(1).optional(),
    artist: z.string().optional(),
    key: z.string().optional(),
    transposeSemitones: z.int32().optional(),
  })
  .strict();
export type SongYaml = z.infer<typeof SongYaml>;

export const SETLIST_FILE = 'setlist.txt';

/** Names match without case; macOS may store accents in decomposed form. */
export function nameKey(name: string): string {
  return name.trim().normalize('NFC').toLowerCase();
}

/** 'Dream Big' -> 'dream-big', the song's address and its folder in R2. */
export function songSlug(folderName: string): string {
  const slug = folderName.normalize('NFD').replace(/[\u0300-\u036f'’]/g, '').toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '');
  if (!slug) throw new Error(`folder "${folderName}": the name needs at least one letter or digit (a-z, 0-9)`);
  return slug;
}

/** setlist.txt: one song folder name per line, in order. Empty lines and lines that start with # do not count. */
export function parseSetlist(text: string): string[] {
  const names = text.split(/\r?\n/).map((l) => l.trim()).filter((l) => l && !l.startsWith('#'));
  const twice = names.find((n, i) => names.findIndex((m) => nameKey(m) === nameKey(n)) !== i);
  if (twice) throw new Error(`${SETLIST_FILE}: "${twice}" is listed twice`);
  return names;
}

// ST-7: the standard file names. The player shows the longer SLOT_DEFAULT_NAMES.
const FILE_NAMES: Partial<Record<TrackSlot, string>> = {
  DRUMS: 'drums', BASS: 'bass', GTR: 'guitar', KEYS: 'keys', LV: 'lv', BV1: 'bv1', BV2: 'bv2', BACKING: 'bt',
};

/**
 * Standard names get their own slot; up to two other names use the spare slots, in the order of the list.
 * The list may also use the player's names ("Lead vocal"); `name` is always the file name ("lv").
 */
export function assignSlots(stems: string[]): { name: string; displayName: string; slot: TrackSlot }[] {
  const standard = new Map(TrackSlot.options.flatMap((s) => [SLOT_DEFAULT_NAMES[s], FILE_NAMES[s] ?? SLOT_DEFAULT_NAMES[s]].map((n) => [nameKey(n), s] as const)));
  const used = new Set(stems.map((n) => standard.get(nameKey(n))));
  const spare = (['SPARE1', 'SPARE2'] as const).filter((s) => !used.has(s));
  const taken = new Set<TrackSlot>();
  return stems.map((name) => {
    const known = standard.get(nameKey(name));
    const slot = known ?? spare.shift();
    if (!slot) {
      throw new Error(`stems: "${name}" is one custom name too many (2 at most). Standard names: ${Object.values(FILE_NAMES).join(', ')}`);
    }
    if (taken.has(slot)) throw new Error(`stems: "${name}" is listed twice, under two names`);
    taken.add(slot);
    return { name: FILE_NAMES[slot] ?? name, displayName: known ? SLOT_DEFAULT_NAMES[slot] : name, slot };
  });
}

// ST-9: what a cue means follows from its note number.
const isCount = (note: number) => note >= 29 && note <= 36;
const INTRO = 47;
const isPart = (note: number) => note >= 47 && note <= 59;

/**
 * ST-9: a part cue comes before its part, so the part starts on the first bar line after the cue and the count that
 * follows it. A count follows when each note is in the same bar as the one before it, or in the next bar.
 * What comes before the first part is the intro, unless the first part cue is INTRO itself.
 */
// ponytail: a cue two bars ahead with no count gives a part that starts one bar early; needs a per-song setting if the band cues that way.
export function sectionsFromCues(notes: { tick: number; note: number }[], map: TempoMap, nameOf: (note: number) => string): TempoMap['markers'] {
  const timeline = createTimeline(map);
  // A note up to a 16th before a bar line was meant for that bar line.
  const barOf = (tick: number) => timeline.barBeatAt(timeline.secondsAt(tick + map.ppq / 4)).bar;
  const cues = notes.filter((n) => isPart(n.note) || isCount(n.note));
  const first = cues.find((n) => isPart(n.note));
  const starts = new Map<number, string>(first && first.note !== INTRO ? [[0, 'INTRO']] : []); // two cues for one bar line: the last one counts
  cues.forEach((cue, i) => {
    if (!isPart(cue.note)) return;
    let bar = barOf(cue.tick);
    for (const next of cues.slice(i + 1)) {
      if (isPart(next.note) || barOf(next.tick) > bar + 1) break;
      bar = barOf(next.tick);
    }
    starts.set(Math.round(timeline.tickAt(timeline.barStartSec(bar + 1))), nameOf(cue.note));
  });
  return [...starts].map(([tick, name]) => ({ tick, name })).sort((a, b) => a.tick - b.tick);
}

/** Adds each sample at its start; samples may overlap. The result is clipped to the -1..1 range. */
export function mixCues(cues: { sec: number; sample: Float32Array }[], durationSec: number, sampleRate: number): Float32Array {
  const out = new Float32Array(Math.round(durationSec * sampleRate));
  for (const { sec, sample } of cues) {
    const at = Math.round(sec * sampleRate);
    for (let i = 0; i < sample.length && at + i < out.length; i++) out[at + i]! += sample[i]!;
  }
  return out.map((v) => Math.max(-1, Math.min(1, v)));
}

export function formatIssues(error: z.ZodError): string {
  return error.issues.map((i) => `  ${i.path.join('.') || '(root)'}: ${i.message}`).join('\n');
}

export const sha256 = (data: Uint8Array): string => createHash('sha256').update(data).digest('hex');

// ST-2: the bucket mirrors the song folder, with the slug as the folder name.
export const objectKeys = {
  yaml: (slug: string) => `${slug}/song.yaml`,
  midi: (slug: string) => `${slug}/midi/tempo.mid`, // one fixed name, so a renamed file leaves nothing behind
  lyrics: (slug: string) => `${slug}/lyrics.pdf`,
  aac: (slug: string, name: string) => `${slug}/aac/${name}.m4a`,
  flac: (slug: string, name: string) => `${slug}/flac/${name}.flac`,
  practice: (slug: string, name: string) => `${slug}/practice/${name}.m4a`,
  peaks: (slug: string, name: string) => `${slug}/peaks/${name}.peaks`,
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
