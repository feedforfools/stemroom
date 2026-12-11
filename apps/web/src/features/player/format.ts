const pad = (n: number) => String(n).padStart(2, '0');

// m:ss
export function formatDuration(sec: number): string {
  const s = Math.round(sec);
  return `${Math.floor(s / 60)}:${pad(s % 60)}`;
}

// mm:ss.s (TR-3), truncated so the tenths never run ahead of the audio
export function formatPosition(sec: number): string {
  const t = Math.floor(Math.max(0, sec) * 10) / 10;
  return `${pad(Math.floor(t / 60))}:${(t % 60).toFixed(1).padStart(4, '0')}`;
}

export const formatDb = (db: number | null): string =>
  db === null ? '−∞' : `${db > 0 ? '+' : ''}${db.toFixed(1)}`;

export function formatPan(pan: number): string {
  const pct = Math.round(Math.abs(pan) * 100);
  return pct === 0 ? 'C' : `${pan < 0 ? 'L' : 'R'}${pct}`;
}

// DL-1, DL-4: a file name from parts joined with " - "; characters that are not allowed in file names become "-".
export const downloadName = (...parts: string[]): string =>
  parts.map((p) => p.replace(/[/\\:*?"<>|\u0000-\u001f\u007f]/g, '-').trim()).join(' - ').trim();
