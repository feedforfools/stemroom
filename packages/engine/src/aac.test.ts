import { describe, expect, it } from 'vitest';
import { cutFrames, readIndex } from './aac.ts';

const u32 = (n: number) => [n >>> 24, (n >> 16) & 255, (n >> 8) & 255, n & 255];
const box = (name: string, ...content: number[][]) => {
  const body = content.flat();
  return [...u32(body.length + 8), ...[...name].map((c) => c.charCodeAt(0)), ...body];
};

// The boxes that ffmpeg writes with +faststart, with three frames of 2, 3 and 1 bytes.
function file(rate = 44100) {
  const entry = box('mp4a', Array(16).fill(0), [0, 2, 0, 16, 0, 0, 0, 0], [rate >> 8, rate & 255, 0, 0]);
  const moov = (at: number) =>
    box('moov', box('trak',
      box('edts', box('elst', u32(0), u32(1), u32(999), u32(1024), u32(65536))),
      box('mdia', box('minf', box('stbl',
        box('stsd', u32(0), u32(1), entry),
        box('stsz', u32(0), u32(0), u32(3), u32(2), u32(3), u32(1)),
        box('stco', u32(0), u32(1), u32(at)),
      ))),
    ));
  const size = moov(0).length;
  return { bytes: new Uint8Array([...moov(size + 8), ...box('mdat', [1, 2, 3, 4, 5, 6])]), at: size + 8 };
}

describe('pieces of an .m4a (EN-21)', () => {
  const { bytes, at } = file();
  it('waits for the index, and then needs no audio', () => {
    expect(readIndex(bytes, 0)).toBeUndefined();
    expect(readIndex(bytes, at - 20)).toBeUndefined();
    expect(readIndex(bytes, at)).toEqual({ offsets: [at, at + 2, at + 5, at + 6], channels: 2, skip: 1024 });
  });
  it('refuses what it cannot cut', () => {
    expect(readIndex(file(48000).bytes, bytes.length)).toBeNull();
    expect(readIndex(new Uint8Array(box('mdat', [1, 2])), 10)).toBeNull();
  });
  it('repeats the first and last frame outside the song', () => {
    const index = readIndex(bytes, bytes.length)!;
    const data = (from: number, to: number) => new Uint8Array(cutFrames(bytes, index, from, to)).length;
    expect(data(-2, 5)).toBe(7 * 7 + 3 * 2 + 3 + 3 * 1);
  });
  it('gives each frame a header with its length', () => {
    const out = new Uint8Array(cutFrames(bytes, readIndex(bytes, bytes.length)!, 1, 3));
    expect([...out]).toEqual([0xff, 0xf1, 0x50, 0x80, 1, 0x5f, 0xfc, 3, 4, 5, 0xff, 0xf1, 0x50, 0x80, 1, 0x1f, 0xfc, 6]);
  });
});
