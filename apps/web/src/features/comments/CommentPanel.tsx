'use client';

import { useEffect, useRef, useState } from 'react';
import type { CommentTrackSlot, Thread } from '@stemroom/shared';
import type { TempoTimeline } from '@stemroom/tempo';
import { en } from '@/i18n/en';
import { btn } from '../player/Transport.tsx';
import Composer from './Composer.tsx';
import type { Draft } from './Composer.tsx';
import { rangeText } from './logic.ts';
import type { Filter, Region } from './logic.ts';
import ThreadView from './ThreadView.tsx';
import type { Write } from './ThreadView.tsx';
import type { BandMember } from './types.ts';

const t = en.comments;

export type PanelProps = {
  variant: 'side' | 'sheet';
  threads: Thread[]; // visible threads (already filtered), sorted by startSec
  openCount: number;
  filter: Filter;
  onFilter: (f: Filter) => void;
  members: Record<string, BandMember>;
  memberId: string;
  isAdmin: boolean;
  timeline: TempoTimeline;
  durationSec: number;
  tracks: { slot: CommentTrackSlot; name: string }[];
  selectedId: string | null;
  onSelect: (thread: Thread | null) => void;
  draft: Draft | null;
  onNew: () => void;
  onDraftLane: (lane: CommentTrackSlot | null) => void;
  onCancelDraft: () => void;
  onPost: (body: string) => Promise<string | null>;
  write: Write;
  onLoop: (region: Region) => void;
  collapsed: boolean;
  onCollapsed: (v: boolean) => void;
};

function useNow(): number {
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    const id = window.setInterval(() => setNow(Date.now()), 60_000);
    return () => window.clearInterval(id);
  }, []);
  return now;
}

// CM-9: filter, thread list, composer. The selected thread expands in place.
export default function CommentPanel(p: PanelProps) {
  const { collapsed, onCollapsed: setCollapsed } = p;
  const now = useNow();
  const listRef = useRef<HTMLUListElement>(null);

  // CM-8: a marker click selects a thread; bring it into view
  const { selectedId } = p;
  useEffect(() => {
    if (selectedId) listRef.current?.querySelector(`[data-thread="${selectedId}"]`)?.scrollIntoView({ block: 'nearest' });
  }, [selectedId, collapsed]);

  const body = (
    <>
      <div className="flex items-center gap-2 border-b border-line p-3">
        <select aria-label={t.filterLabel} className="h-11 min-w-0 flex-1 rounded-md border border-line-strong bg-bg px-2 text-sm" value={p.filter} onChange={(e) => p.onFilter(e.target.value as Filter)}>
          <option value="all">{t.filterAll}</option>
          <option value="open">{t.filterOpen}</option>
          <option value="resolved">{t.filterResolved}</option>
          <option value="mine">{t.filterMine}</option>
          <option value="global">{t.filterGlobal}</option>
          {p.tracks.map((x) => (
            <option key={x.slot} value={x.slot}>
              {x.name}
            </option>
          ))}
          <option value="CLICK">{t.filterClick}</option>
        </select>
        <button type="button" className={btn} onClick={p.onNew}>
          {t.newComment}
        </button>
      </div>
      {p.draft && <Composer draft={p.draft} timeline={p.timeline} tracks={p.tracks} onLane={p.onDraftLane} onCancel={p.onCancelDraft} onPost={p.onPost} />}
      {p.threads.length === 0 && !p.draft && <p className="p-3 text-sm text-fg-muted">{t.empty}</p>}
      <ul ref={listRef} className="flex flex-col">
        {p.threads.map((th) => {
          const first = th.comments[0]!;
          const author = p.members[first.authorId];
          const selected = th.id === p.selectedId;
          const replies = th.comments.length - 1;
          const likes = th.comments.reduce((n, c) => n + c.likedBy.length, 0);
          return (
            <li key={th.id} data-thread={th.id} className={`border-b border-line ${selected ? 'bg-surface-2' : ''}`}>
              <button type="button" aria-expanded={selected} className="flex min-h-11 w-full flex-col gap-0.5 px-3 py-2 text-left" onClick={() => p.onSelect(selected ? null : th)}>
                <span className="flex items-center gap-2 text-sm">
                  <span aria-hidden className="h-2.5 w-2.5 shrink-0 rounded-full" style={{ background: author?.color ?? 'var(--fg-muted)' }} />
                  <span className="font-medium">{author?.shortName ?? t.unknownMember}</span>
                  <span className="min-w-0 truncate text-xs tabular-nums text-fg-muted">{rangeText(p.timeline, th)}</span>
                </span>
                <span className={`truncate text-sm ${first.deleted ? 'italic text-fg-muted' : ''}`}>{first.deleted ? t.deleted : (first.body ?? '').split('\n')[0]}</span>
                <span className="flex flex-wrap gap-x-3 text-xs text-fg-muted">
                  {replies > 0 && <span>{t.replyCount(replies)}</span>}
                  {likes > 0 && <span>{t.likeCount(likes)}</span>}
                  {th.resolvedAt && <span>{t.resolvedBadge}</span>}
                  {th.endSec > p.durationSec && <span className="text-amber-300">{t.beyondEnd}</span>}
                </span>
              </button>
              {selected && <ThreadView thread={th} members={p.members} memberId={p.memberId} isAdmin={p.isAdmin} now={now} write={p.write} onLoop={p.onLoop} />}
            </li>
          );
        })}
      </ul>
    </>
  );

  if (p.variant === 'sheet') return body;
  return (
    <aside aria-label={t.title} className={`flex shrink-0 flex-col overflow-y-auto border-l border-line bg-surface ${collapsed ? 'w-14' : 'w-[340px]'}`}>
      {collapsed ? (
        <button type="button" aria-label={t.openPanel(p.openCount)} className="flex min-h-11 flex-col items-center gap-1 py-2 text-sm" onClick={() => setCollapsed(false)}>
          <span aria-hidden>{'«'}</span>
          <span aria-hidden className="tabular-nums">{p.openCount}</span>
        </button>
      ) : (
        <>
          <div className="flex items-center justify-between border-b border-line px-3">
            <h2 className="font-semibold">{t.title}</h2>
            <button type="button" aria-label={t.closePanel} className="h-11 min-w-11 rounded-md text-lg" onClick={() => setCollapsed(true)}>
              {'»'}
            </button>
          </div>
          {body}
        </>
      )}
    </aside>
  );
}
