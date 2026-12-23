import { Zip, ZipPassThrough } from 'fflate';

export type StemFormat = 'm4a' | 'wav';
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

// DL-6: WAV files are streamed and never enter the audio cache of the player.
export async function* fetchChunks(url: string, signal: AbortSignal): Chunks {
  const res = await fetch(url, { signal });
  if (!res.ok || !res.body) throw new Error(`download failed: ${res.status}`);
  const reader = res.body.getReader();
  for (;;) {
    const { done, value } = await reader.read();
    if (done) return;
    yield value;
  }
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
