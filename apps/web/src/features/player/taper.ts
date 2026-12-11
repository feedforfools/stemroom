// DAW fader law: fader position 0..1 <-> dB. More travel around 0 dB, less in the quiet end.
// Piecewise linear between these anchors; position 0 is -infinity when the fader allows it.
const ANCHORS: [db: number, pos: number][] = [
  [-60, 0.02],
  [-40, 0.12],
  [-24, 0.3],
  [-12, 0.5],
  [-6, 0.64],
  [0, 0.8],
  [6, 1],
];

export const FADER_MARKS = [6, 0, -6, -12, -24, -40, -60] as const;

export function posFromDb(db: number | null): number {
  if (db === null) return 0;
  if (db <= ANCHORS[0]![0]) return ANCHORS[0]![1];
  for (let i = 1; i < ANCHORS.length; i++) {
    const [d1, p1] = ANCHORS[i]!;
    const [d0, p0] = ANCHORS[i - 1]!;
    if (db <= d1) return p0 + ((db - d0) / (d1 - d0)) * (p1 - p0);
  }
  return 1;
}

// Rounded to 0.5 dB. Below the -60 anchor: -infinity (null) when allowed, else -60.
export function dbFromPos(pos: number, allowInfinity: boolean): number | null {
  const p = Math.min(1, Math.max(0, pos));
  if (p < ANCHORS[0]![1]) return allowInfinity ? null : -60;
  for (let i = 1; i < ANCHORS.length; i++) {
    const [d1, p1] = ANCHORS[i]!;
    const [d0, p0] = ANCHORS[i - 1]!;
    if (p <= p1) return Math.round((d0 + ((p - p0) / (p1 - p0)) * (d1 - d0)) * 2) / 2;
  }
  return 6;
}
