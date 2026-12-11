import type { CommentTrackSlot, Thread } from '@stemroom/shared';
import type { TempoTimeline } from '@stemroom/tempo';

export type Filter = 'all' | 'open' | 'resolved' | 'mine' | 'global' | CommentTrackSlot;
export type Region = { startSec: number; endSec: number };
export type Part = { text: string } | { href: string };

// CM-9, CM-7: resolved threads show only with "all" or "resolved"; every other filter shows open threads.
export function filterThreads(threads: Thread[], filter: Filter, memberId: string): Thread[] {
  const keep = (t: Thread): boolean => {
    switch (filter) {
      case 'all':
        return true;
      case 'resolved':
        return t.resolvedAt !== null;
      case 'open':
        return t.resolvedAt === null;
      case 'mine':
        return t.resolvedAt === null && t.comments.some((c) => c.authorId === memberId);
      case 'global':
        return t.resolvedAt === null && t.trackSlot === null;
      default:
        return t.resolvedAt === null && t.trackSlot === filter;
    }
  };
  return threads.filter(keep).sort((a, b) => a.startSec - b.startSec);
}

// CM-11: split plain text into text and http(s) links. Trailing punctuation stays out of the link.
export function linkify(text: string): Part[] {
  const parts: Part[] = [];
  let last = 0;
  const push = (t: string) => t && parts.push({ text: t });
  for (const m of text.matchAll(/https?:\/\/[^\s<>"']+/g)) {
    const href = m[0].replace(/[.,;:!?)\]}]+$/, '');
    if (!URL.canParse(href) || href.length <= m[0].indexOf('//') + 2) continue;
    push(text.slice(last, m.index));
    parts.push({ href });
    last = m.index + href.length;
  }
  push(text.slice(last));
  return parts;
}

// m:ss.s, truncated to the tenth
export function formatClock(sec: number): string {
  const t = Math.floor(Math.max(0, sec) * 10) / 10;
  return `${Math.floor(t / 60)}:${(t % 60).toFixed(1).padStart(4, '0')}`;
}

export function barBeat(tl: TempoTimeline, sec: number): string {
  const b = tl.barBeatAt(sec);
  return `${b.bar}.${b.beat}`;
}

// CM-2: "1:23.4 · 17.3" for a point, "1:23.4–1:31.0 · 17.3–19.1" for a range
export function rangeText(tl: TempoTimeline, r: Region): string {
  if (r.endSec <= r.startSec) return `${formatClock(r.startSec)} · ${barBeat(tl, r.startSec)}`;
  return `${formatClock(r.startSec)}–${formatClock(r.endSec)} · ${barBeat(tl, r.startSec)}–${barBeat(tl, r.endSec)}`;
}

const UNITS: [Intl.RelativeTimeFormatUnit, number][] = [
  ['year', 31536000],
  ['month', 2592000],
  ['week', 604800],
  ['day', 86400],
  ['hour', 3600],
  ['minute', 60],
];

export function relativeTime(iso: string, now: number, locale: string): string {
  const diff = Math.round((Date.parse(iso) - now) / 1000);
  const rtf = new Intl.RelativeTimeFormat(locale, { numeric: 'auto' });
  for (const [unit, secs] of UNITS) if (Math.abs(diff) >= secs) return rtf.format(Math.round(diff / secs), unit);
  return rtf.format(0, 'second');
}
