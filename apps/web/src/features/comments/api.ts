import type { CommentTrackSlot } from '@stemroom/shared';

const send = (method: string, url: string, body?: unknown) =>
  fetch(url, { method, ...(body !== undefined && { headers: { 'content-type': 'application/json' }, body: JSON.stringify(body) }) });

export const postThread = (slug: string, input: { trackSlot: CommentTrackSlot | null; startSec: number; endSec: number; body: string }) =>
  send('POST', `/api/songs/${slug}/comments`, input);
export const postReply = (id: string, body: string) => send('POST', `/api/comments/${id}/replies`, { body });
export const patchComment = (id: string, body: string) => send('PATCH', `/api/comments/${id}`, { body });
export const deleteComment = (id: string) => send('DELETE', `/api/comments/${id}`);
export const setLike = (id: string, on: boolean) => send(on ? 'PUT' : 'DELETE', `/api/comments/${id}/like`);
export const setResolved = (id: string, on: boolean) => send(on ? 'PUT' : 'DELETE', `/api/comments/${id}/resolved`);
