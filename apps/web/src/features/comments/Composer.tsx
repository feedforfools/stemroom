'use client';

import { useState } from 'react';
import type { CommentTrackSlot } from '@stemroom/shared';
import type { TempoTimeline } from '@stemroom/tempo';
import { en } from '@/i18n/en';
import { btn } from '../player/Transport.tsx';
import CommentTextarea from './CommentTextarea.tsx';
import { rangeText } from './logic.ts';
import type { Region } from './logic.ts';

const t = en.comments;

export type Draft = { lane: CommentTrackSlot | null; region: Region };

// CM-3: lane, range (as text) and body of a new thread.
export default function Composer({
  draft,
  timeline,
  tracks,
  onLane,
  onCancel,
  onPost,
}: {
  draft: Draft;
  timeline: TempoTimeline;
  tracks: { slot: CommentTrackSlot; name: string }[];
  onLane: (lane: CommentTrackSlot | null) => void;
  onCancel: () => void;
  onPost: (body: string) => Promise<string | null>; // error message, or null when posted
}) {
  const [body, setBody] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const canPost = body.trim().length > 0 && !busy;
  const post = async () => {
    if (!canPost) return;
    setBusy(true);
    setError(null);
    const err = await onPost(body);
    setBusy(false);
    if (err) setError(err);
  };
  return (
    <form
      aria-label={t.composerTitle}
      className="flex flex-col gap-2 border-b border-line p-3"
      onSubmit={(e) => {
        e.preventDefault();
        void post();
      }}
    >
      <label className="flex items-center gap-2 text-sm">
        <span className="text-fg-muted">{t.laneLabel}</span>
        <select
          className="h-11 min-w-0 flex-1 rounded-md border border-line-strong bg-bg px-2"
          value={draft.lane ?? ''}
          onChange={(e) => onLane((e.target.value || null) as CommentTrackSlot | null)}
        >
          <option value="">{en.player.global}</option>
          {tracks.map((x) => (
            <option key={x.slot} value={x.slot}>
              {x.name}
            </option>
          ))}
          <option value="CLICK">{en.player.clickName}</option>
        </select>
      </label>
      <p className="text-sm tabular-nums">
        <span className="text-fg-muted">{t.rangeLabel}</span> {rangeText(timeline, draft.region)}
      </p>
      <CommentTextarea value={body} onChange={setBody} onSubmit={() => void post()} label={t.bodyLabel} disabled={busy} />
      {error && <p role="alert" className="text-sm text-red-400">{error}</p>}
      <div className="flex gap-2">
        <button type="submit" className={btn} disabled={!canPost}>
          {t.post}
        </button>
        <button type="button" className={btn} onClick={onCancel}>
          {t.cancel}
        </button>
      </div>
    </form>
  );
}
