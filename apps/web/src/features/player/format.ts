import { en } from '../../i18n/en.ts';

const pad = (n: number) => String(n).padStart(2, '0');

// m:ss
export function formatDuration(sec: number): string {
  const s = Math.round(sec);
  return `${Math.floor(s / 60)}:${pad(s % 60)}`;
}

// SL-4: what a song that is not complete still needs.
export function songProblem(s: { status: string; missing: string[] }): string {
  const names = s.missing.join(', ');
  if (s.status === 'error') return names ? en.setlist.missing(names) : en.setlist.noStems;
  return names ? en.setlist.waitingFor(names) : en.setlist.notReady;
}

// mm:ss.ss, truncated so the hundredths never run ahead of the audio
export function formatPosition(sec: number): string {
  const t = Math.floor(Math.max(0, sec) * 100) / 100;
  return `${pad(Math.floor(t / 60))}:${(t % 60).toFixed(2).padStart(5, '0')}`;
}

// TR-3: a whole tempo as it is, any other with 3 decimals. MIDI stores whole microseconds per beat, so 98 BPM arrives as 97.99996.
export function formatBpm(bpm: number): string {
  const s = bpm.toFixed(3);
  return s.endsWith('.000') ? s.slice(0, -4) : s;
}

export const formatDb = (db: number | null): string =>
  db === null ? '−∞' : `${db > 0 ? '+' : ''}${db.toFixed(1)}`;

export function formatPan(pan: number): string {
  const pct = Math.round(Math.abs(pan) * 100);
  return pct === 0 ? 'C' : `${pan < 0 ? 'L' : 'R'}${pct}`;
}

export const formatBytes = (n: number): string => (n >= 1e9 ? `${(n / 1e9).toFixed(1)} GB` : `${(n / 1e6).toFixed(n < 1e7 ? 1 : 0)} MB`);

// DL-1, DL-4: a file name from parts joined with " - "; characters that are not allowed in file names become "-".
export const downloadName = (...parts: string[]): string =>
  parts.map((p) => p.replace(/[/\\:*?"<>|\u0000-\u001f\u007f]/g, '-').trim()).join(' - ').trim();

// The name of a stem inside a ZIP: "01 Lead vocal.wav".
export const stemFileName = (index: number, name: string, format: string): string => `${downloadName(`${pad(index + 1)} ${name}`)}.${format}`;
