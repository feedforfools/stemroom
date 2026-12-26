'use client';

import { useState } from 'react';
import type { Comment, Thread } from '@stemroom/shared';
import { en } from '@/i18n/en';
import Icon from '../ui/Icon.tsx';
import * as api from './api.ts';
import CommentText from './CommentText.tsx';
import CommentTextarea from './CommentTextarea.tsx';
import { relativeTime } from './logic.ts';
import type { Region } from './logic.ts';
import type { BandMember } from './types.ts';

const t = en.comments;

export type WriteResult = { error: string | null; data?: unknown };
export type Write = (fn: () => Promise<Response>) => Promise<WriteResult>;

// CM-4..CM-7: the whole conversation of the selected thread. The panel's thread header already names the first author.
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
  onLoop?: (region: Region) => void;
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
    const when = (
      <>
        <span>{relativeTime(c.createdAt, now, t.locale)}</span>
        {c.editedAt && <span>({t.edited})</span>}
      </>
    );
    return (
      <li key={c.id} className={`flex flex-col gap-1.5 ${first ? '' : 'ml-3 border-l border-line pl-3'}`}>
        {!first && <div className="flex flex-wrap items-center gap-x-2 gap-y-1 text-[11px] text-fg-muted">
          <span
            aria-hidden
            className="flex h-5 w-5 shrink-0 items-center justify-center rounded-full text-[10px] font-bold text-black"
            style={{ background: author?.color ?? 'var(--fg-muted)' }}
          >
            {(author?.shortName ?? t.unknownMember).slice(0, 1)}
          </span>
          <span className="text-[12px] font-semibold text-fg">{author?.name ?? t.unknownMember}</span>
          {when}
        </div>}
        {c.deleted ? (
          <p className="text-[13px] text-fg-muted italic">{t.deleted}</p>
        ) : editing?.id === c.id ? (
          <>
            <CommentTextarea value={editing.text} onChange={(text) => setEditing({ id: c.id, text })} onSubmit={() => void saveEdit()} label={t.editLabel} disabled={busy} />
            <div className="flex gap-2">
              <button type="button" className="btn-primary h-7 text-[12px]" disabled={busy || !editing.text.trim()} onClick={() => void saveEdit()}>
                {t.save}
              </button>
              <button type="button" className="btn-ghost h-7 px-2 text-[12px]" onClick={() => setEditing(null)}>
                {t.cancel}
              </button>
            </div>
          </>
        ) : (
          <>
            <CommentText text={c.body ?? ''} />
            {first && <div className="flex gap-2 text-[11px] text-fg-muted">{when}</div>}
            <div className="flex flex-wrap gap-1">
              <button
                type="button"
                className="btn-ghost on-accent h-7 px-2 text-[12px]"
                aria-pressed={liked}
                aria-label={t.like(c.likedBy.length)}
                title={likers ? t.likedBy(likers) : t.noLikes}
                disabled={busy}
                onClick={() => void run(() => api.setLike(c.id, !liked))}
              >
                <Icon name="heart" size={13} />
                <span aria-hidden className="tabular-nums">{c.likedBy.length}</span>
              </button>
              {c.authorId === memberId && (
                <button type="button" className="btn-ghost h-7 px-2 text-[12px]" onClick={() => setEditing({ id: c.id, text: c.body ?? '' })}>
                  {t.edit}
                </button>
              )}
              {(c.authorId === memberId || isAdmin) && (
                <button
                  type="button"
                  className="btn-ghost h-7 px-2 text-[12px] text-danger"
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
            <button type="button" className="btn h-7 text-[12px]" disabled={busy} onClick={() => void run(() => api.setResolved(thread.id, !thread.resolvedAt))}>
              {thread.resolvedAt ? t.reopen : t.resolve}
            </button>
            {onLoop && thread.endSec > thread.startSec && (
              <button type="button" className="btn h-7 text-[12px]" onClick={() => onLoop({ startSec: thread.startSec, endSec: thread.endSec })}>
                <Icon name="cycle" size={13} />
                {t.loopThis}
              </button>
            )}
          </div>
        )}
      </li>
    );
  };

  return (
    <div className="mt-1.5 flex flex-col gap-3">
      <ul className="flex flex-col gap-3">{thread.comments.map((c, i) => renderComment(c, i === 0))}</ul>
      <CommentTextarea value={reply} onChange={setReply} onSubmit={() => void sendReply()} label={t.replyLabel} placeholder={t.replyPlaceholder} disabled={busy} />
      {error && <p role="alert" className="text-[13px] text-danger">{error}</p>}
      {reply.trim() && (
        <button type="button" className="btn-primary self-start" disabled={busy} onClick={() => void sendReply()}>
          {t.send}
        </button>
      )}
    </div>
  );
}
