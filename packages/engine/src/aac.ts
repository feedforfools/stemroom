// Reads the .m4a files of our ingest (AAC-LC, 44.1 kHz, one track, index before the audio), so that a part of a
// song can be decoded before the rest has arrived. Anything else gives null, and the caller decodes the whole file.

export const FRAME = 1024; // samples in one AAC frame
export type AacIndex = {
  offsets: number[]; // byte offset of each frame, and the end of the last one
  channels: number;
  skip: number; // samples before the song starts (encoder delay)
};

const PATH = new Set(['moov', 'trak', 'edts', 'mdia', 'minf', 'stbl']);

/** `undefined` = the index has not arrived yet; `null` = not a file that we can cut. */
export function readIndex(data: Uint8Array, loaded: number): AacIndex | null | undefined {
  const v = new DataView(data.buffer, data.byteOffset, loaded);
  const found = new Map<string, number>(); // box name -> start of its content
  const walk = (from: number, to: number): boolean => {
    for (let at = from; at + 8 <= to; ) {
      const size = v.getUint32(at);
      const name = String.fromCharCode(v.getUint8(at + 4), v.getUint8(at + 5), v.getUint8(at + 6), v.getUint8(at + 7));
      if (name === 'mdat') {
        found.set('mdatEnd', at + size);
        return true;
      }
      if (size < 8) return true;
      if (at + size > to) return false;
      if (found.has(name)) found.set('twice', at); // more than one track
      found.set(name, at + 8);
      if (PATH.has(name)) walk(at + 8, at + size);
      at += size;
    }
    return false;
  };
  if (!walk(0, loaded)) return undefined;

  const [stsz, stco, stsd, elst, mdatEnd] = ['stsz', 'stco', 'stsd', 'elst', 'mdatEnd'].map((n) => found.get(n));
  if (!stsz || !stco || !stsd || !mdatEnd || found.has('twice')) return null;
  const channels = v.getUint16(stsd + 32);
  const rate = v.getUint16(stsd + 40);
  if (v.getUint32(stsd + 12) !== 0x6d703461 /* mp4a */ || rate !== 44100 || channels < 1 || channels > 2) return null;
  if (v.getUint32(stsz + 4) !== 0) return null; // frames of one size: not AAC
  const count = v.getUint32(stsz + 8);
  const offsets = [v.getUint32(stco + 8)];
  for (let i = 0; i < count; i++) offsets.push(offsets[i]! + v.getUint32(stsz + 12 + i * 4));
  if (offsets[count] !== mdatEnd) return null; // the frames do not follow each other
  const skip = elst ? v.getInt32(elst + 12) : 0;
  return skip < 0 ? null : { offsets, channels, skip };
}

/** Frames [from, to) as an ADTS stream, which decodeAudioData reads without the rest of the file. Outside the song the first or last frame repeats. */
export function cutFrames(data: Uint8Array, { offsets, channels }: AacIndex, from: number, to: number): ArrayBuffer {
  const frames = Array.from({ length: to - from }, (_, i) => Math.min(offsets.length - 2, Math.max(0, from + i)));
  const out = new Uint8Array(frames.reduce((sum, i) => sum + offsets[i + 1]! - offsets[i]! + 7, 0));
  let at = 0;
  for (const i of frames) {
    const n = offsets[i + 1]! - offsets[i]! + 7;
    // sync, MPEG-4, no CRC; AAC-LC, 44.1 kHz; channels; length; one frame
    out.set([0xff, 0xf1, 0x50, (channels << 6) | (n >> 11), (n >> 3) & 0xff, ((n & 7) << 5) | 0x1f, 0xfc], at);
    out.set(data.subarray(offsets[i]!, offsets[i + 1]!), at + 7);
    at += n;
  }
  return out.buffer;
}

// 23 frames of silence with one click, as an ADTS stream.
const CLICK_AT = 12800;
const CLICK =
  '//FQQAF//AEYIAf/8VBAAX/8ARggB//xUEABf/wBGCAH//FQQAF//AEYIAf/8VBAAX/8ARggB//xUEABf/wBGCAH//FQQAF//AEYIAf/8VBAAX/8ARggB//xUEABf/wBGCAH//FQQAF//AEYIAf/8VBAAX/8ARhAB//xUEAYX/wBApmwPQ9D2/UZf3ABPCYQnhMITxuNJ43Gk8bjSeNxpO3bJ27ZPGYwnjMYT8K+FCfhPwmT8JeESfhDweT8H+Difg3wYT8F+CifgnwOT8DeBSfgTwGT8A+ACff++k++d7J957wT7t3Un3PuJPuHbifbO1k+09nJ9l7GT7D2An17rhPrXWCfVepk+o9PJ9N6WT6R0Yn0ToJPn/PSfOucE+a8zJ8w5aT5XygnyXkZPkHHSfGuLk+KcRJ8O4Xw//FQQB0f/AC8mNr9D0PQ9fo/T9VKPsCXDvIhL238YyXG+aEumdjJd58HkvEnjklhsUSx2SJemfVZL177OJe4PeJL4BfBIl8I/hmS+IfxSJfBf4Skvhl8PyXxM+LJL4y/HIl8fvkUS+S3yiJfK75dEvmL80CXyC+RhL5K/J8l8qPliS+XXzDJfMz5qkvm985iXzu+e5L5//Qcl9D/ouS+j30mJfS36akvp59QyX1K+qJL6sfV4l9ZfrWS+uP14JfX77CEvsV9jyXeu9ku+9+JeAPAJLwF4EJeBfAxLwR4JJeCvBZLwZ4N4P/xUEABf/wBGOAH//FQQAF//AEYIAf/8VBAAX/8ARggB//xUEABf/wBGCAH//FQQAF//AEYIAf/8VBAAX/8ARggB//xUEABf/wBGCAH//FQQAF//AEYIAf/8VBAAX/8ARggB//xUEABf/wBGCAH';

/** How many samples this browser leaves out at the start of an ADTS stream (an iPhone does, a Mac does not). `null` = unclear. */
export async function decoderShift(ctx: BaseAudioContext): Promise<number | null> {
  const bytes = Uint8Array.from(atob(CLICK), (c) => c.charCodeAt(0));
  const heard = (await ctx.decodeAudioData(bytes.buffer)).getChannelData(0);
  let peak = 0;
  for (let i = 0; i < heard.length; i++) if (Math.abs(heard[i]!) > Math.abs(heard[peak]!)) peak = i;
  return Math.abs(heard[peak] ?? 0) > 0.3 ? CLICK_AT - peak : null;
}
