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

/** Frames [from, to) as an ADTS stream, which decodeAudioData reads without the rest of the file. */
export function cutFrames(data: Uint8Array, { offsets, channels }: AacIndex, from: number, to: number): ArrayBuffer {
  const out = new Uint8Array(offsets[to]! - offsets[from]! + (to - from) * 7);
  let at = 0;
  for (let i = from; i < to; i++) {
    const n = offsets[i + 1]! - offsets[i]! + 7;
    // sync, MPEG-4, no CRC; AAC-LC, 44.1 kHz; channels; length; one frame
    out.set([0xff, 0xf1, 0x50, (channels << 6) | (n >> 11), (n >> 3) & 0xff, ((n & 7) << 5) | 0x1f, 0xfc], at);
    out.set(data.subarray(offsets[i]!, offsets[i + 1]!), at + 7);
    at += n;
  }
  return out.buffer;
}
