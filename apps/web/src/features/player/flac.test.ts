import { describe, expect, it } from 'vitest';
import { flacInfo, pcmWav } from './flac.ts';

describe('flac', () => {
  it('DL-6: reads rate, channels, bits and the hash', () => {
    const hash = 'ab'.repeat(32);
    const file = (...info: number[]) => new Uint8Array([...Buffer.from('fLaC'), ...Array(14).fill(0), ...info, ...Buffer.from(`..PCM_SHA256=${hash}`)]);
    expect(flacInfo(file(0x0b, 0xb8, 0x03, 0x70))).toEqual({ sampleRate: 48000, channels: 2, bits: 24, pcmSha256: hash });
    expect(flacInfo(file(0x0a, 0xc4, 0x40, 0xf0))).toEqual({ sampleRate: 44100, channels: 1, bits: 16, pcmSha256: hash });
    expect(() => flacInfo(new Uint8Array(100))).toThrow('not a FLAC');
  });

  it('DL-6: 24-bit samples come back exactly, full scale included', () => {
    const ints = [0, 1, -1, 8388607, -8388608, 1234567, -7654321];
    const wav = pcmWav([Float32Array.from(ints, (n) => n / 2 ** 23), new Float32Array(ints.length)], 48000, 24);
    const b = Buffer.from(wav.buffer);
    expect(ints.map((_, i) => b.readIntLE(44 + i * 6, 3))).toEqual(ints);
    expect([b.toString('latin1', 0, 4), b.readUInt32LE(4), b.readUInt16LE(22), b.readUInt32LE(24), b.readUInt16LE(34), b.readUInt32LE(40)]).toEqual(['RIFF', b.length - 8, 2, 48000, 24, 42]);
  });

  it('DL-6: undoes the scale of Chromium for 16-bit samples', () => {
    const ints = [32767, 24795, 1, 0, -1, -32768];
    const wav = pcmWav([Float32Array.from(ints, (n) => n / (n < 0 ? 32768 : 32767))], 44100, 16, 32767);
    expect([...new Int16Array(wav.buffer, 44)]).toEqual(ints);
  });
});
