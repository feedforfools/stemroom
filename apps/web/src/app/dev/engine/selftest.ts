// Developer tool: in-browser checks driven through the public Engine API only.
import { bestLag } from '@stemroom/engine';
import type { ChannelId, Engine } from '@stemroom/engine';

export type Check = { id: string; pass: boolean; detail: string };
type Wav = Awaited<ReturnType<typeof parseWav>>;

const SR = 44100;
const TONES = { LV: [440], KEYS: [261.63, 329.63], BASS: [110] } as const;
type Stem = keyof typeof TONES;
const STEMS = Object.keys(TONES) as Stem[];

// Power of a single frequency (Goertzel).
function goertzel(x: Float32Array, freq: number, sampleRate: number): number {
  const c = 2 * Math.cos((2 * Math.PI * freq) / sampleRate);
  let s1 = 0;
  let s2 = 0;
  for (const v of x) {
    const s = v + c * s1 - s2;
    s2 = s1;
    s1 = s;
  }
  return s1 * s1 + s2 * s2 - c * s1 * s2;
}

const rms = (x: Float32Array) => Math.sqrt(x.reduce((s, v) => s + v * v, 0) / (x.length || 1));

async function parseWav(blob: Blob) {
  const buf = await blob.arrayBuffer();
  const v = new DataView(buf);
  const header = {
    channels: v.getUint16(22, true),
    sampleRate: v.getUint32(24, true),
    bits: v.getUint16(34, true),
    dataBytes: v.getUint32(40, true),
  };
  const pcm = new Int16Array(buf, 44, header.dataBytes / 2);
  const frames = pcm.length / header.channels;
  const channels = Array.from({ length: header.channels }, (_, c) =>
    Float32Array.from({ length: frames }, (_, i) => (pcm[i * header.channels + c] as number) / 32768),
  );
  return { header, channels, size: buf.byteLength };
}

export async function runSelfTest(eng: Engine, slots: ChannelId[]): Promise<Check[]> {
  const results: Check[] = [];
  const reset = () => {
    for (const id of slots) eng.setChannel(id, { gainDb: 0, pan: 0, mute: false, solo: false });
    eng.setMaster(0);
  };
  const render = async (includeClick: boolean, endSec = 3, onProgress?: (f: number) => void) =>
    parseWav(await eng.renderMix({ includeClick, range: { startSec: 0, endSec }, onProgress }));
  const sum = (r: Wav) => Float32Array.from(r.channels[0] as Float32Array, (v, i) => v + (r.channels[1] as Float32Array)[i]!);
  const powers = (r: Wav, s: Stem) => TONES[s].map((f) => goertzel(sum(r).subarray(SR, 2 * SR), f, SR)); // 1 s window
  const check = async (id: string, fn: () => Promise<string | true>) => {
    reset();
    try {
      const r = await fn();
      results.push({ id, pass: r === true, detail: r === true ? 'ok' : r });
    } catch (err) {
      results.push({ id, pass: false, detail: `threw: ${String(err)}` });
    }
    reset();
  };

  reset();
  const base = Object.fromEntries(STEMS.map((s) => [s, [] as number[]])) as Record<Stem, number[]>;
  try {
    const full = await render(false);
    for (const s of STEMS) base[s] = powers(full, s);
  } catch (err) {
    results.push({ id: 'baseline render', pass: false, detail: String(err) });
  }
  const level = (r: Wav, s: Stem) => powers(r, s).map((p, i) => p / (base[s][i] ?? NaN));
  const present = (r: Wav, s: Stem) => level(r, s).every((x) => x > 0.01);
  const absent = (r: Wav, s: Stem) => level(r, s).every((x) => x < 0.001);
  const levels = (r: Wav) => STEMS.map((s) => `${s}=${level(r, s).map((x) => x.toExponential(1)).join('/')}`).join(' ');

  await check('T-AUD-1 (TR-6, NFR-9)', async () => {
    eng.setChannel('LV', { solo: true });
    const r = await render(false, 5);
    const res = await fetch('/dev/fixture/LV.m4a');
    const ref = (await new OfflineAudioContext(1, 1, SR).decodeAudioData(await res.arrayBuffer())).getChannelData(0);
    const lag = bestLag(ref.subarray(0, 5 * SR), r.channels[0] as Float32Array, 64);
    return lag === 0 ? true : `lag ${lag} samples`;
  });

  await check('T-AUD-4 (MIX-2) no solo', async () => {
    const r = await render(false);
    return STEMS.every((s) => present(r, s)) ? true : levels(r);
  });
  await check('T-AUD-4 (MIX-2) solo LV', async () => {
    eng.setChannel('LV', { solo: true });
    const r = await render(false);
    return present(r, 'LV') && absent(r, 'KEYS') && absent(r, 'BASS') ? true : levels(r);
  });
  await check('T-AUD-4 (MIX-2) solo LV + mute LV', async () => {
    eng.setChannel('LV', { solo: true, mute: true });
    const r = await render(false);
    return STEMS.every((s) => absent(r, s)) ? true : levels(r);
  });
  await check('T-AUD-4 (MIX-3) solo does not silence click', async () => {
    eng.setChannel('LV', { solo: true });
    eng.setChannel('CLICK', { mute: false });
    const r = await render(true, 1);
    const peak = (r.channels[0] as Float32Array).subarray(0, Math.round(0.025 * SR)).reduce((m, v) => Math.max(m, Math.abs(v)), 0);
    return peak > 0.1 ? true : `peak ${peak}`;
  });

  await check('T-AUD-5 (EN-3) pan -1', async () => {
    eng.setChannel('LV', { solo: true, pan: -1 });
    const r = await render(false);
    const [l, rt] = [rms(r.channels[0] as Float32Array), rms(r.channels[1] as Float32Array)];
    return l > 0 && rt < 1e-4 * l ? true : `L ${l} R ${rt}`;
  });
  await check('T-AUD-5 (MIX-1) gainDb null', async () => {
    eng.setChannel('LV', { solo: true, gainDb: null });
    const r = await render(false);
    const v = Math.max(...r.channels.map(rms));
    return v < 1e-6 ? true : `rms ${v}`;
  });
  await check('T-AUD-5 (MIX-1) +6 dB', async () => {
    eng.setChannel('LV', { solo: true });
    const a = await render(false);
    eng.setChannel('LV', { gainDb: 6 });
    const b = await render(false);
    const ratio = rms(b.channels[0] as Float32Array) / rms(a.channels[0] as Float32Array);
    return Math.abs(ratio / 1.995 - 1) <= 0.02 ? true : `ratio ${ratio}`;
  });

  await check('T-AUD-7 (DL-2)', async () => {
    const r = await render(true, 2);
    const h = r.header;
    return h.channels === 2 && h.sampleRate === SR && h.bits === 16 && h.dataBytes === 2 * SR * 4 && r.size === 44 + h.dataBytes
      ? true
      : JSON.stringify(h);
  });

  await check('EN-20 progress ends at 1', async () => {
    const seen: number[] = [];
    await render(false, 30, (f) => seen.push(f));
    return seen.at(-1) === 1 ? true : `progress ${JSON.stringify(seen)}`;
  });

  return results;
}
