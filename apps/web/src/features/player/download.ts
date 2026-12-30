import { Zip, ZipPassThrough } from 'fflate';
import { flacToWav } from './flac.ts';

export const STEM_FORMATS = ['m4a', 'wav', 'flac'] as const;
export type StemFormat = (typeof STEM_FORMATS)[number];
export const MIME: Record<StemFormat, string> = { m4a: 'audio/mp4', wav: 'audio/wav', flac: 'audio/flac' };
export type StemSizes = { bytes: number; flacBytes: number | null; wavBytes: number | null };

/** The size of the file that the person gets; null = not uploaded. */
export const fileSize = (x: StemSizes, format: StemFormat): number | null =>
  format === 'm4a' ? x.bytes : x.flacBytes && (format === 'wav' ? x.wavBytes : x.flacBytes);

/** The bytes that come over the network: a WAV comes as FLAC. */
export const networkSize = (x: StemSizes, format: StemFormat): number => (format === 'm4a' ? x.bytes : x.flacBytes) ?? 0;

export type Chunks = AsyncIterable<Uint8Array<ArrayBuffer>>;

// ST-6: the browser holds the bytes; a Blob URL plus <a download> sets the file name.
export function saveBlob(blob: Blob, fileName: string) {
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = fileName;
  document.body.append(a);
  a.click();
  a.remove();
  window.setTimeout(() => URL.revokeObjectURL(url), 10_000);
}

// DL-6: lossless files are streamed and never enter the audio cache of the player.
export async function* fetchChunks(url: string, signal: AbortSignal, onBytes: (n: number) => void): Chunks {
  // no-store: Chrome may answer from the copy that a plain link to the same URL left behind, which has no CORS headers
  const res = await fetch(url, { signal, cache: 'no-store' });
  if (!res.ok || !res.body) throw new Error(`download failed: ${res.status}`);
  const reader = res.body.getReader();
  for (;;) {
    const { done, value } = await reader.read();
    if (done) return;
    onBytes(value.length);
    yield value;
  }
}

/** DL-6: the FLAC as it is, or the WAV made from it. */
export async function* lossless(flac: Chunks, format: 'wav' | 'flac'): Chunks {
  if (format === 'flac') yield* flac;
  else yield await flacToWav(await toBlob(flac, MIME.flac));
}

export async function toBlob(chunks: Chunks, type: string): Promise<Blob> {
  const parts: BlobPart[] = [];
  for await (const c of chunks) parts.push(c);
  return new Blob(parts, { type });
}

// DL-5: audio does not shrink, so the files are stored, not compressed.
// ponytail: fflate has no ZIP64, so a set over 4 GB would break; ten 6-minute stereo WAVs are about 1 GB.
export async function zipBlob(files: { name: string; chunks: Chunks }[]): Promise<Blob> {
  let parts: BlobPart[] = [];
  let failed: Error | null = null;
  const zip = new Zip((err, chunk) => {
    if (err) failed = err;
    else parts.push(chunk as Uint8Array<ArrayBuffer>);
  });
  for (const f of files) {
    const entry = new ZipPassThrough(f.name);
    zip.add(entry);
    for await (const c of f.chunks) entry.push(c);
    entry.push(new Uint8Array(0), true);
    parts = [new Blob(parts)]; // lets the browser move finished files out of the JS heap
  }
  zip.end();
  if (failed) throw failed;
  return new Blob(parts, { type: 'application/zip' });
}
