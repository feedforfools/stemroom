'use client';

import { useEffect, useRef, useState } from 'react';
import type { CommentTrackSlot, Thread } from '@stemroom/shared';
import type { TempoTimeline } from '@stemroom/tempo';
import { en } from '@/i18n/en';
import Icon from '../ui/Icon.tsx';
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
  onLoop?: (region: Region) => void; // absent: the player has no loop
  collapsed?: boolean; // side panel only
  onCollapsed?: (v: boolean) => void;
};

function useNow(): number {
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    const id = window.setInterval(() => setNow(Date.now()), 60_000);
    return () => window.clearInterval(id);
  }, []);
  return now;
}

// CM-9: filter, thread list, composer. The selected thread expands in place: its header stays, the preview becomes the full comment.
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
      <div className="flex items-center gap-2 border-b border-line p-2">
        <select aria-label={t.filterLabel} className="field min-w-0 flex-1" value={p.filter} onChange={(e) => p.onFilter(e.target.value as Filter)}>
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
        <button type="button" className="btn-primary" aria-label={t.newComment} onClick={p.onNew}>
          <Icon name="plus" size={14} />
          {t.newComment.replace(/^\+\s*/, '')}
        </button>
      </div>
      {p.draft && <Composer draft={p.draft} timeline={p.timeline} tracks={p.tracks} onLane={p.onDraftLane} onCancel={p.onCancelDraft} onPost={p.onPost} />}
      {p.threads.length === 0 && !p.draft && <p className="p-3 text-[13px] text-fg-muted">{t.empty}</p>}
      <ul ref={listRef} className="flex flex-col py-1">
        {p.threads.map((th) => {
          const first = th.comments[0]!;
          const author = p.members[first.authorId];
          const selected = th.id === p.selectedId;
          const replies = th.comments.length - 1;
          const likes = th.comments.reduce((n, c) => n + c.likedBy.length, 0);
          return (
            <li
              key={th.id}
              data-thread={th.id}
              className={`mx-2 my-1.5 rounded-lg border p-2.5 ${selected ? 'border-accent/60 bg-accent/5' : 'border-line bg-bg/40 hover:border-line-strong'}`}
            >
              <button type="button" aria-expanded={selected} className="flex w-full flex-col justify-center gap-1 text-left pointer-coarse:min-h-11" onClick={() => p.onSelect(selected ? null : th)}>
                <span className="flex items-center gap-2">
                  <span
                    aria-hidden
                    className="flex h-5 w-5 shrink-0 items-center justify-center rounded-full text-[10px] font-bold text-black"
                    style={{ background: author?.color ?? 'var(--fg-muted)' }}
                  >
                    {(author?.shortName ?? t.unknownMember).slice(0, 1)}
                  </span>
                  <span className="min-w-0 truncate text-[12px] font-semibold">{author?.name ?? t.unknownMember}</span>
                  <span className="shrink-0 font-mono text-[11px] text-fg-muted tabular-nums">{rangeText(p.timeline, th)}</span>
                  {th.resolvedAt && <span className="rounded bg-surface-2 px-1.5 text-[10px] font-semibold uppercase">{t.resolvedBadge}</span>}
                  {th.endSec > p.durationSec && (
                    <span className="rounded bg-amber-500/15 px-1.5 text-[10px] font-semibold text-fg uppercase">{t.beyondEnd}</span>
                  )}
                  <Icon name="chevronRight" size={14} className={`ml-auto shrink-0 text-fg-subtle ${selected ? 'rotate-90' : ''}`} />
                </span>
                {!selected && <span className={`line-clamp-2 text-[13px] ${first.deleted ? 'text-fg-muted italic' : ''}`}>{first.deleted ? t.deleted : (first.body ?? '').split('\n')[0]}</span>}
                {!selected && (replies > 0 || likes > 0) && (
                  <span className="flex flex-wrap gap-x-3 text-[11px] text-fg-subtle">
                    {replies > 0 && (
                      <span className="flex items-center gap-1">
                        <Icon name="comment" size={12} />
                        {t.replyCount(replies)}
                      </span>
                    )}
                    {likes > 0 && (
                      <span className="flex items-center gap-1">
                        <Icon name="heart" size={12} />
                        {t.likeCount(likes)}
                      </span>
                    )}
                  </span>
                )}
              </button>
              {selected && <ThreadView thread={th} members={p.members} memberId={p.memberId} isAdmin={p.isAdmin} now={now} write={p.write} onLoop={p.onLoop} />}
            </li>
          );
        })}
      </ul>
    </>
  );

  if (p.variant === 'sheet') return body;
  if (collapsed) return null;
  return (
    <aside aria-label={t.title} className="flex w-[min(340px,40vw)] shrink-0 flex-col overflow-y-auto border-l border-line bg-surface">
      <div className="flex h-12 shrink-0 items-center gap-2 border-b border-line px-3">
        <h2 className="text-[13px] font-semibold">{t.title}</h2>
        <span className="rounded-full bg-surface-2 px-2 text-[11px] tabular-nums">{p.openCount}</span>
        <button type="button" aria-label={t.closePanel} className="btn-ghost ml-auto" onClick={() => setCollapsed?.(true)}>
          <Icon name="chevronRight" />
        </button>
      </div>
      {body}
    </aside>
  );
}
