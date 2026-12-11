import { encodeWav } from './wav.ts';

onmessage = (e: MessageEvent<{ channels: Float32Array[]; sampleRate: number }>) => {
  const buf = encodeWav(e.data.channels, e.data.sampleRate);
  postMessage(buf, { transfer: [buf] });
};
