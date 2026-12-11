import { describe, expect, it } from 'vitest';
import { encodeWav } from './wav.ts';

const tag = (v: DataView, at: number) => String.fromCharCode(...[0, 1, 2, 3].map((i) => v.getUint8(at + i)));

describe('wav', () => {
  it('T-AUD-7 (DL-2) header and frame count', () => {
    const frames = 100;
    const buf = encodeWav([new Float32Array(frames), new Float32Array(frames)], 44100);
    const v = new DataView(buf);
    expect(buf.byteLength).toBe(44 + frames * 4);
    expect(tag(v, 0)).toBe('RIFF');
    expect(v.getUint32(4, true)).toBe(36 + frames * 4);
    expect(tag(v, 8)).toBe('WAVE');
    expect(tag(v, 12)).toBe('fmt ');
    expect(v.getUint32(16, true)).toBe(16);
    expect(v.getUint16(20, true)).toBe(1);
    expect(v.getUint16(22, true)).toBe(2);
    expect(v.getUint32(24, true)).toBe(44100);
    expect(v.getUint32(28, true)).toBe(44100 * 4);
    expect(v.getUint16(32, true)).toBe(4);
    expect(v.getUint16(34, true)).toBe(16);
    expect(tag(v, 36)).toBe('data');
    expect(v.getUint32(40, true)).toBe(frames * 4);
  });

  it('EN-19 clipping', () => {
    const v = new DataView(encodeWav([Float32Array.of(1.5, -1.5, 0)], 44100));
    expect(v.getInt16(44, true)).toBe(32767);
    expect(v.getInt16(46, true)).toBe(-32768);
    expect(v.getInt16(48, true)).toBe(0);
  });
});
