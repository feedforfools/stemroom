'use client';

import { useState } from 'react';
import type { Comment, Thread } from '@stemroom/shared';
import { en } from '@/i18n/en';
import { btn } from '../player/Transport.tsx';
import * as api from './api.ts';
import CommentText from './CommentText.tsx';
import CommentTextarea from './CommentTextarea.tsx';
import { relativeTime } from './logic.ts';
import type { Region } from './logic.ts';
import type { BandMember } from './types.ts';

const t = en.comments;

export type WriteResult = { error: string | null; data?: unknown };
export type Write = (fn: () => Promise<Response>) => Promise<WriteResult>;

// CM-4..CM-7: the whole conversation of the selected thread.
export default function ThreadView({
  thread,
  members,
  memberId,
  isAdmin,
  now,
  write,
  onLoop,
}: {
  thread: Thread;
  members: Record<string, BandMember>;
  memberId: string;
  isAdmin: boolean;
  now: number;
  write: Write;
  onLoop: (region: Region) => void;
}) {
  const [editing, setEditing] = useState<{ id: string; text: string } | null>(null);
  const [reply, setReply] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const run = async (fn: () => Promise<Response>) => {
    setBusy(true);
    setError(null);
    const r = await write(fn);
    setBusy(false);
    setError(r.error);
    return r;
  };
  const sendReply = async () => {
    if (!reply.trim() || busy) return;
    if (!(await run(() => api.postReply(thread.id, reply))).error) setReply('');
  };
  const saveEdit = async () => {
    if (!editing || !editing.text.trim() || busy) return;
    if (!(await run(() => api.patchComment(editing.id, editing.text))).error) setEditing(null);
  };

  const renderComment = (c: Comment, first: boolean) => {
    const author = members[c.authorId];
    const liked = c.likedBy.includes(memberId);
    const likers = c.likedBy.map((id) => members[id]?.name ?? t.unknownMember).join(', ');
    return (
      <li key={c.id} className="flex flex-col gap-1">
        <div className="flex flex-wrap items-baseline gap-x-2 text-xs text-fg-muted">
          <span className="text-sm font-medium" style={{ color: author?.color }}>
            {author?.name ?? t.unknownMember}
          </span>
          <span>{relativeTime(c.createdAt, now, t.locale)}</span>
          {c.editedAt && <span>({t.edited})</span>}
        </div>
        {c.deleted ? (
          <p className="text-sm italic text-fg-muted">{t.deleted}</p>
        ) : editing?.id === c.id ? (
          <>
            <CommentTextarea value={editing.text} onChange={(text) => setEditing({ id: c.id, text })} onSubmit={() => void saveEdit()} label={t.editLabel} disabled={busy} />
            <div className="flex gap-2">
              <button type="button" className={btn} disabled={busy || !editing.text.trim()} onClick={() => void saveEdit()}>
                {t.save}
              </button>
              <button type="button" className={btn} onClick={() => setEditing(null)}>
                {t.cancel}
              </button>
            </div>
          </>
        ) : (
          <>
            <CommentText text={c.body ?? ''} />
            <div className="flex flex-wrap gap-1">
              <button
                type="button"
                className={btn}
                aria-pressed={liked}
                title={likers ? t.likedBy(likers) : t.noLikes}
                disabled={busy}
                onClick={() => void run(() => api.setLike(c.id, !liked))}
              >
                {t.like(c.likedBy.length)}
              </button>
              {c.authorId === memberId && (
                <button type="button" className={btn} onClick={() => setEditing({ id: c.id, text: c.body ?? '' })}>
                  {t.edit}
                </button>
              )}
              {(c.authorId === memberId || isAdmin) && (
                <button
                  type="button"
                  className={btn}
                  disabled={busy}
                  onClick={() => {
                    if (window.confirm(t.confirmDelete)) void run(() => api.deleteComment(c.id));
                  }}
                >
                  {t.delete}
                </button>
              )}
            </div>
          </>
        )}
        {first && (
          <div className="flex flex-wrap gap-1">
            <button type="button" className={btn} disabled={busy} onClick={() => void run(() => api.setResolved(thread.id, !thread.resolvedAt))}>
              {thread.resolvedAt ? t.reopen : t.resolve}
            </button>
            {thread.endSec > thread.startSec && (
              <button type="button" className={btn} onClick={() => onLoop({ startSec: thread.startSec, endSec: thread.endSec })}>
                {t.loopThis}
              </button>
            )}
          </div>
        )}
      </li>
    );
  };

  return (
    <div className="flex flex-col gap-3 border-t border-line px-3 py-3">
      <ul className="flex flex-col gap-3">{thread.comments.map((c, i) => renderComment(c, i === 0))}</ul>
      <CommentTextarea value={reply} onChange={setReply} onSubmit={() => void sendReply()} label={t.replyLabel} disabled={busy} />
      {error && <p role="alert" className="text-sm text-red-400">{error}</p>}
      <button type="button" className={`${btn} self-start`} disabled={busy || !reply.trim()} onClick={() => void sendReply()}>
        {t.send}
      </button>
    </div>
  );
}
