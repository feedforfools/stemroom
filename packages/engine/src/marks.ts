// ponytail: times of the last song load, to find why an iPhone needs 30 s; delete with its button once that is known
const lines: string[] = [];
export const loadTimes = (): string[] => lines;
export function mark(text: string, restart = false): void {
  if (restart) lines.length = 0;
  if (lines.length < 60) lines.push(`${(performance.now() / 1000).toFixed(2)} ${text}`);
}
