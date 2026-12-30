// Generates the synthetic fixture song into fixtures/out/fixture-song/.
// Run: pnpm fixtures (plain node, types are stripped natively).
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { copyFileSync, mkdirSync, rmSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { writeMidi } from 'midi-file';

const PPQ = 480;
const SR = 44100;
const DURATION = 30;
const AMP = 0.25;
const FADE_SEC = 0.01;
const outDir = join(dirname(fileURLToPath(import.meta.url)), 'out', 'fixture-song');

// Ground truth: one entry per bar (all denominators are 4).
const barSpecs: { num: number; bpm: number }[] = [];
for (let bar = 1; bar <= 15; bar++) {
  barSpecs.push({ num: bar === 7 ? 3 : 4, bpm: bar <= 4 ? 100 : 120 });
}

const round9 = (x: number) => Math.round(x * 1e9) / 1e9;
const bars: { bar: number; startSec: number; startTick: number; num: number; den: number; bpm: number }[] = [];
let sec = 0;
let tick = 0;
for (const [i, spec] of barSpecs.entries()) {
  bars.push({ bar: i + 1, startSec: round9(sec), startTick: tick, num: spec.num, den: 4, bpm: spec.bpm });
  sec += (spec.num * 60) / spec.bpm;
  tick += spec.num * PPQ;
}
const barAt = (n: number) => bars[n - 1]!;
assert.equal(barAt(5).startTick, 7680);
assert.equal(barAt(7).startTick, 11520);
assert.equal(barAt(8).startTick, 12960);
assert.equal(barAt(5).startSec, 9.6);
assert.equal(barAt(7).startSec, 13.6);
assert.equal(barAt(8).startSec, 15.1);
// 30 s lies in bar 15 (starts 29.1 s, 120 BPM): tick = start + (30 - 29.1) * 2 beats/s * PPQ
const endTick = Math.round(barAt(15).startTick + (DURATION - barAt(15).startSec) * 2 * PPQ);
assert.equal(endTick, 27264);

const beats: { sec: number; sample: number; bar: number; beat: number; isDownbeat: boolean }[] = [];
for (const b of bars) {
  for (let beat = 1; beat <= b.num; beat++) {
    const t = round9(b.startSec + ((beat - 1) * 60) / b.bpm);
    if (t >= DURATION) continue;
    beats.push({ sec: t, sample: Math.round(t * SR), bar: b.bar, beat, isDownbeat: beat === 1 });
  }
}

// --- audio ---
const N = DURATION * SR;
const fadeN = Math.round(FADE_SEC * SR);
const envelope = (i: number) => Math.min(1, i / fadeN, (N - 1 - i) / fadeN);
const sine = (hz: number) => {
  const out = new Float64Array(N);
  for (let i = 0; i < N; i++) out[i] = AMP * envelope(i) * Math.sin((2 * Math.PI * hz * i) / SR);
  return out;
};

function mulberry32(seed: number) {
  let a = seed;
  return () => {
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function drums() {
  const out = new Float64Array(N);
  const rand = mulberry32(1);
  const burstN = Math.round(0.02 * SR);
  for (const b of beats) {
    const peak = b.isDownbeat ? 0.8 : 0.4;
    for (let i = 0; i < burstN && b.sample + i < N; i++) {
      out[b.sample + i] = peak * (rand() * 2 - 1) * Math.exp((-5 * i) / burstN);
    }
  }
  return out;
}

function wav(channels: Float64Array[]) {
  const n = channels.length;
  const data = Buffer.alloc(N * n * 2);
  for (let i = 0; i < N; i++) {
    for (let c = 0; c < n; c++) {
      const v = Math.max(-1, Math.min(1, channels[c]![i]!));
      data.writeInt16LE(Math.round(v * 32767), (i * n + c) * 2);
    }
  }
  const h = Buffer.alloc(44);
  h.write('RIFF', 0);
  h.writeUInt32LE(36 + data.length, 4);
  h.write('WAVEfmt ', 8);
  h.writeUInt32LE(16, 16);
  h.writeUInt16LE(1, 20); // PCM
  h.writeUInt16LE(n, 22);
  h.writeUInt32LE(SR, 24);
  h.writeUInt32LE(SR * n * 2, 28);
  h.writeUInt16LE(n * 2, 32);
  h.writeUInt16LE(16, 34);
  h.write('data', 36);
  h.writeUInt32LE(data.length, 40);
  return Buffer.concat([h, data]);
}

mkdirSync(outDir, { recursive: true });
const bass = sine(110);
const stems: Record<string, Float64Array[]> = {
  LV: [sine(440)],
  KEYS: [sine(261.63), sine(329.63)],
  BASS: [bass, bass],
  DRUMS: (() => {
    const d = drums();
    return [d, d];
  })(),
};
for (const [name, channels] of Object.entries(stems)) {
  const wavPath = join(outDir, `${name}.wav`);
  writeFileSync(wavPath, wav(channels));
  execFileSync(
    'ffmpeg',
    ['-y', '-loglevel', 'error', '-i', wavPath, '-ar', '44100', '-c:a', 'aac', '-b:a', channels.length === 1 ? '96k' : '128k', '-movflags', '+faststart', join(outDir, `${name}.m4a`)],
    { stdio: 'inherit' },
  );
}

// --- tempo.mid ---
const events = [
  { tick: 0, e: { type: 'setTempo', microsecondsPerBeat: 600000 } },
  { tick: 7680, e: { type: 'setTempo', microsecondsPerBeat: 500000 } },
  { tick: 0, e: { type: 'timeSignature', numerator: 4, denominator: 4, metronome: 24, thirtyseconds: 8 } },
  { tick: 11520, e: { type: 'timeSignature', numerator: 3, denominator: 4, metronome: 24, thirtyseconds: 8 } },
  { tick: 12960, e: { type: 'timeSignature', numerator: 4, denominator: 4, metronome: 24, thirtyseconds: 8 } },
  { tick: 0, e: { type: 'marker', text: 'Intro' } },
  { tick: 7680, e: { type: 'marker', text: 'Verse' } },
  { tick: endTick, e: { type: 'endOfTrack' } },
].sort((a, b) => a.tick - b.tick); // stable: endOfTrack stays last
let prev = 0;
const track = events.map(({ tick, e }) => {
  const ev = { deltaTime: tick - prev, meta: true, ...e };
  prev = tick;
  return ev;
});
writeFileSync(
  join(outDir, 'tempo.mid'),
  Buffer.from(writeMidi({ header: { format: 0, numTracks: 1, ticksPerBeat: PPQ }, tracks: [track] } as never)),
);

// --- a setlist folder for the ingest CLI: ready, not finished, partial (switched on with two stems missing), and broken (switched on without a tempo) ---
const setlist = join(outDir, '..', 'setlist');
rmSync(setlist, { recursive: true, force: true });
const NAMES: Record<string, string> = { LV: 'lv', KEYS: 'keys', BASS: 'bass', DRUMS: 'drums' };
const song = (folder: string, yaml: string, slots: string[], tempo = true) => {
  const dir = join(setlist, folder);
  mkdirSync(join(dir, 'wav'), { recursive: true });
  mkdirSync(join(dir, 'midi'));
  writeFileSync(join(dir, 'song.yaml'), yaml);
  for (const s of slots) copyFileSync(join(outDir, `${s}.wav`), join(dir, 'wav', `${NAMES[s]}.wav`));
  if (tempo) copyFileSync(join(outDir, 'tempo.mid'), join(dir, 'midi', 'tempo.mid'));
};
song('Fixture Song', 'online: true\nartist: Stemroom\nkey: C\nstems: [lv, keys, bass, drums]\n', ['LV', 'KEYS', 'BASS', 'DRUMS']);
// ponytail: no xref table; readers repair that, and the tests only compare bytes
const lyrics = `%PDF-1.4
1 0 obj<</Type/Catalog/Pages 2 0 R>>endobj
2 0 obj<</Type/Pages/Kids[3 0 R]/Count 1>>endobj
3 0 obj<</Type/Page/Parent 2 0 R/MediaBox[0 0 300 200]>>endobj
trailer<</Root 1 0 R>>
%%EOF
`;
song('Half Done', 'artist: Stemroom\nstems: [lv, bass, Percussion]\n', ['BASS'], false);
for (const s of ['Fixture Song', 'Half Done']) writeFileSync(join(setlist, s, 'lyrics.pdf'), lyrics);
song('Partial Song', 'online: true\nartist: Stemroom\nstems: [keys, guitar, drums, bass]\n', ['KEYS', 'BASS']);
song('Broken Song', 'online: true\nartist: Stemroom\nstems: [bass, drums]\n', ['BASS'], false);
writeFileSync(join(setlist, 'setlist.txt'), 'Fixture Song\nHalf Done\nPartial Song\nBroken Song\n'); // not in name order

// --- expected.json ---
writeFileSync(
  join(outDir, 'expected.json'),
  `${JSON.stringify({ durationSec: DURATION, ppq: PPQ, endTick, bars, beats }, null, 2)}\n`,
);

console.log(`fixture written to ${outDir}`);
