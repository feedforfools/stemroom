import { createHash } from 'node:crypto';
import type { Comment, CommentCreate, CommentTrackSlot, Thread } from '@stemroom/shared';
import { and, asc, eq, inArray, isNull, or, sql } from 'drizzle-orm';
import { getDb } from './db/index.ts';
import { comment_likes, comments, tracks } from './db/schema.ts';
import { HttpError } from './http.ts';

type Row = typeof comments.$inferSelect;

const commentDto = (r: Row, likedBy: string[] = []): Comment => ({
  id: r.id,
  authorId: r.author_id,
  body: r.deleted_at ? null : r.body,
  deleted: r.deleted_at !== null,
  createdAt: r.created_at.toISOString(),
  editedAt: r.edited_at?.toISOString() ?? null,
  likedBy,
});

// Threads of a song (or just the thread `rootId`): first comment, then replies by created_at.
async function loadThreads(songId: string, rootId?: string): Promise<Thread[]> {
  const db = getDb();
  const rows = await db
    .select()
    .from(comments)
    .where(and(eq(comments.song_id, songId), rootId ? or(eq(comments.id, rootId), eq(comments.parent_id, rootId)) : undefined))
    .orderBy(asc(comments.created_at), asc(comments.id));
  if (rows.length === 0) return [];
  const likes = await db
    .select()
    .from(comment_likes)
    .where(inArray(comment_likes.comment_id, rows.map((r) => r.id)))
    .orderBy(asc(comment_likes.created_at));
  const likedBy = new Map<string, string[]>();
  for (const l of likes) likedBy.set(l.comment_id, [...(likedBy.get(l.comment_id) ?? []), l.member_id]);

  const replies = new Map<string, Row[]>();
  for (const r of rows) if (r.parent_id) replies.set(r.parent_id, [...(replies.get(r.parent_id) ?? []), r]);

  const threads: Thread[] = [];
  for (const first of rows) {
    if (first.parent_id) continue;
    const rs = replies.get(first.id) ?? [];
    if (first.deleted_at && rs.every((r) => r.deleted_at)) continue; // nothing left to show
    threads.push({
      id: first.id,
      trackSlot: first.track_slot as CommentTrackSlot | null,
      startSec: first.start_sec!,
      endSec: first.end_sec!,
      resolvedAt: first.resolved_at?.toISOString() ?? null,
      resolvedBy: first.resolved_by,
      comments: [first, ...rs].map((r) => commentDto(r, likedBy.get(r.id) ?? [])),
    });
  }
  return threads.sort((a, b) => a.startSec - b.startSec || a.comments[0]!.createdAt.localeCompare(b.comments[0]!.createdAt));
}

export const listThreads = (songId: string) => loadThreads(songId);

// API-2
export async function commentsEtag(songId: string): Promise<string> {
  const db = getDb();
  const [c] = await db
    .select({
      created: sql<string | null>`max(${comments.created_at})::text`,
      edited: sql<string | null>`max(${comments.edited_at})::text`,
      deleted: sql<string | null>`max(${comments.deleted_at})::text`,
      resolved: sql<string | null>`max(${comments.resolved_at})::text`,
      count: sql<number>`count(*)::int`,
      resolvedCount: sql<number>`(count(*) filter (where ${comments.resolved_at} is not null))::int`,
    })
    .from(comments)
    .where(eq(comments.song_id, songId));
  const [l] = await db
    .select({ count: sql<number>`count(*)::int`, last: sql<string | null>`max(${comment_likes.created_at})::text` })
    .from(comment_likes)
    .innerJoin(comments, eq(comments.id, comment_likes.comment_id))
    .where(eq(comments.song_id, songId));
  const parts = [c?.created, c?.edited, c?.deleted, c?.resolved, c?.count, c?.resolvedCount, l?.count, l?.last].map((v) => v ?? '');
  return `"${createHash('sha1').update(JSON.stringify(parts)).digest('hex')}"`;
}

export async function createThread(song: { id: string; duration_sec: number }, authorId: string, input: CommentCreate): Promise<Thread> {
  const db = getDb();
  if (input.trackSlot !== null && input.trackSlot !== 'CLICK') {
    const [t] = await db.select({ id: tracks.id }).from(tracks).where(and(eq(tracks.song_id, song.id), eq(tracks.slot, input.trackSlot)));
    if (!t) throw new HttpError(400, 'validation', 'trackSlot: no such track in this song');
  }
  if (input.startSec > song.duration_sec) throw new HttpError(400, 'validation', 'startSec: after the end of the song');
  const [row] = await db
    .insert(comments)
    .values({
      song_id: song.id,
      author_id: authorId,
      track_slot: input.trackSlot,
      body: input.body,
      start_sec: input.startSec,
      end_sec: Math.min(input.endSec, song.duration_sec),
    })
    .returning();
  return (await loadThreads(song.id, row!.id))[0]!;
}

export async function getComment(id: string): Promise<Row> {
  const [row] = await getDb().select().from(comments).where(eq(comments.id, id));
  if (!row) throw new HttpError(404, 'not_found', 'Comment not found');
  return row;
}

export async function createReply(parentId: string, authorId: string, body: string): Promise<Comment> {
  const parent = await getComment(parentId);
  if (parent.parent_id) throw new HttpError(400, 'validation', 'Replies to replies are not allowed');
  const [row] = await getDb().insert(comments).values({ song_id: parent.song_id, parent_id: parent.id, author_id: authorId, body }).returning();
  return commentDto(row!);
}

export async function editComment(id: string, memberId: string, body: string): Promise<Comment> {
  const c = await getComment(id);
  if (c.author_id !== memberId) throw new HttpError(403, 'forbidden', 'Only the author can edit');
  if (c.deleted_at) throw new HttpError(409, 'conflict', 'Comment is deleted');
  const [row] = await getDb().update(comments).set({ body, edited_at: sql`now()` }).where(eq(comments.id, id)).returning();
  const likes = await getDb().select().from(comment_likes).where(eq(comment_likes.comment_id, id)).orderBy(asc(comment_likes.created_at));
  return commentDto(row!, likes.map((l) => l.member_id));
}

export async function deleteComment(id: string, memberId: string, isAdmin: boolean): Promise<void> {
  const c = await getComment(id);
  if (c.author_id !== memberId && !isAdmin) throw new HttpError(403, 'forbidden', 'Only the author or the admin can delete');
  await getDb().update(comments).set({ deleted_at: sql`now()` }).where(and(eq(comments.id, id), isNull(comments.deleted_at)));
}

export async function setLike(id: string, memberId: string, on: boolean): Promise<void> {
  const db = getDb();
  if (on) {
    if ((await getComment(id)).deleted_at) throw new HttpError(409, 'conflict', 'Comment is deleted');
    await db.insert(comment_likes).values({ comment_id: id, member_id: memberId }).onConflictDoNothing();
  } else {
    await getComment(id);
    await db.delete(comment_likes).where(and(eq(comment_likes.comment_id, id), eq(comment_likes.member_id, memberId)));
  }
}

export async function setResolved(id: string, memberId: string, on: boolean): Promise<void> {
  const c = await getComment(id);
  if (c.parent_id) throw new HttpError(400, 'validation', 'Only a first comment can be resolved');
  await getDb()
    .update(comments)
    .set(on ? { resolved_at: sql`now()`, resolved_by: memberId } : { resolved_at: null, resolved_by: null })
    .where(eq(comments.id, id));
}
