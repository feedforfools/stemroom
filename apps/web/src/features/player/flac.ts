// DL-6: R2 holds FLAC only; the browser of the person who downloads makes the WAV.

export type FlacInfo = { sampleRate: number; channels: number; bits: number; pcmSha256: string };

/** Reads the stream info and the PCM_SHA256 tag that the ingest CLI writes. */
export function flacInfo(bytes: Uint8Array): FlacInfo {
  const head = new TextDecoder('latin1').decode(bytes.subarray(0, 65536));
  const pcmSha256 = /PCM_SHA256=([0-9a-f]{64})/.exec(head)?.[1];
  if (!head.startsWith('fLaC') || !pcmSha256) throw new Error('not a FLAC file of the ingest CLI');
  const [a, b, c, d] = bytes.subarray(18, 22) as unknown as [number, number, number, number];
  return { sampleRate: (a << 12) | (b << 4) | (c >> 4), channels: ((c >> 1) & 7) + 1, bits: (((c & 1) << 4) | (d >> 4)) + 1, pcmSha256 };
}

/**
 * Float samples back to the integers they came from, as a PCM WAV. 32-bit floats hold 16-bit and 24-bit samples exactly.
 * `positive` is what the decoder divided the samples above 0 by.
 */
export function pcmWav(channels: Float32Array[], sampleRate: number, bits: number, positive = 2 ** (bits - 1)): Uint8Array<ArrayBuffer> {
  const width = bits / 8;
  const frame = channels.length * width;
  const size = channels[0]!.length * frame;
  const out = new Uint8Array(44 + size + (size % 2)); // RIFF chunks have an even length
  const v = new DataView(out.buffer);
  const tag = (at: number, s: string) => out.set(new TextEncoder().encode(s), at);
  tag(0, 'RIFF');
  v.setUint32(4, out.length - 8, true);
  tag(8, 'WAVEfmt ');
  v.setUint32(16, 16, true);
  v.setUint16(20, 1, true); // integer PCM
  v.setUint16(22, channels.length, true);
  v.setUint32(24, sampleRate, true);
  v.setUint32(28, sampleRate * frame, true);
  v.setUint16(32, frame, true);
  v.setUint16(34, bits, true);
  tag(36, 'data');
  v.setUint32(40, size, true);
  const scale = 2 ** (bits - 1);
  channels.forEach((samples, c) => {
    for (let i = 0, at = 44 + c * width; i < samples.length; i++, at += frame) {
      const x = samples[i]!;
      const n = Math.round(x * (x < 0 ? scale : positive));
      for (let k = 0; k < width; k++) out[at + k] = n >> (8 * k);
    }
  });
  return out;
}

/** Fails when the samples are not exactly the ones of the source file, so nobody gets a damaged WAV without knowing. */
// ponytail: packs on the main thread, about 0.1 s for a 5-minute stem; move it to a worker if that shows.
export async function flacToWav(flac: Blob): Promise<Uint8Array<ArrayBuffer>> {
  const data = await flac.arrayBuffer();
  const { sampleRate, channels, bits, pcmSha256 } = flacInfo(new Uint8Array(data));
  // A context at the rate of the file, so nothing is resampled.
  const audio = await new OfflineAudioContext(channels, 1, sampleRate).decodeAudioData(data);
  const samples = Array.from({ length: audio.numberOfChannels }, (_, i) => audio.getChannelData(i));
  // Chromium divides 16-bit samples above 0 by 32767, Safari by 32768. The hash tells which one it was.
  for (const positive of [2 ** (bits - 1), 2 ** (bits - 1) - 1]) {
    const wav = pcmWav(samples, sampleRate, bits, positive);
    const pcm = wav.subarray(44, 44 + (audio.length * samples.length * bits) / 8);
    const hash = Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256', pcm)), (x) => x.toString(16).padStart(2, '0')).join('');
    if (hash === pcmSha256) return wav;
  }
  throw new Error('the WAV is not identical to the source');
}
