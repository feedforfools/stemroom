'use client';

import type { Thread } from '@stemroom/shared';
import type { TempoTimeline } from '@stemroom/tempo';
import { en } from '@/i18n/en';
import { timeToX } from '../player/timeline.ts';
import { barBeat, formatClock } from './logic.ts';
import type { BandMember } from './types.ts';

const t = en.comments;

// CM-1, CM-7, CM-8: the markers of one lane. Rendered in the lane's overlay; the visible threads are chosen by the caller.
export default function CommentMarkers({
  threads,
  width,
  durationSec,
  timeline,
  members,
  selectedId,
  onSelect,
}: {
  threads: Thread[];
  width: number;
  durationSec: number;
  timeline: TempoTimeline;
  members: Record<string, BandMember>;
  selectedId: string | null;
  onSelect: (thread: Thread) => void;
}) {
  return threads.map((th) => {
    const author = members[th.comments[0]!.authorId];
    const x = timeToX(th.startSec, width, durationSec);
    const w = timeToX(th.endSec, width, durationSec) - x;
    const range = th.endSec > th.startSec;
    const ring = th.id === selectedId ? 'ring-2 ring-accent' : range ? '' : 'ring-2 ring-bg';
    return (
      <button
        key={th.id}
        type="button"
        aria-label={t.markerLabel(author?.name ?? t.unknownMember, formatClock(th.startSec), barBeat(timeline, th.startSec))}
        aria-pressed={th.id === selectedId}
        className={`pointer-events-auto absolute top-0 flex h-6 items-center ${range ? 'justify-start' : 'justify-center'}`}
        style={range ? { left: x, width: Math.max(24, w) } : { left: x - 12, width: 24 }}
        onPointerDown={(e) => e.stopPropagation()}
        onClick={(e) => {
          e.stopPropagation();
          onSelect(th);
        }}
      >
        <span
          aria-hidden
          className={`block rounded-full shadow-[0_1px_2px_rgb(0_0_0/0.4)] ${range ? 'h-1.5' : 'h-3.5 w-3.5'} ${ring} ${th.resolvedAt ? 'opacity-45' : range ? 'opacity-85' : ''}`}
          style={{ background: author?.color ?? 'var(--fg-muted)', ...(range && { width: Math.max(3, w) }) }}
        />
      </button>
    );
  });
}
