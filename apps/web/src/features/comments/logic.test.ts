import type { Comment, Thread } from '@stemroom/shared';
import { describe, expect, it } from 'vitest';
import { filterThreads, linkify } from './logic.ts';

describe('CM-11 linkify', () => {
  it('CM-11: plain text stays one text part', () => {
    expect(linkify('hello\nworld')).toEqual([{ text: 'hello\nworld' }]);
    expect(linkify('')).toEqual([]);
  });
  it('CM-11: one URL in the middle', () => {
    expect(linkify('see https://a.com/x?y=1 now')).toEqual([{ text: 'see ' }, { href: 'https://a.com/x?y=1' }, { text: ' now' }]);
  });
  it('CM-11: trailing . and ) are not part of the link', () => {
    expect(linkify('go to http://a.com.')).toEqual([{ text: 'go to ' }, { href: 'http://a.com' }, { text: '.' }]);
    expect(linkify('(see https://a.com/b)')).toEqual([{ text: '(see ' }, { href: 'https://a.com/b' }, { text: ')' }]);
  });
  it('CM-11: two URLs', () => {
    expect(linkify('http://a.com https://b.org')).toEqual([{ href: 'http://a.com' }, { text: ' ' }, { href: 'https://b.org' }]);
  });
  it('CM-11: no javascript: links, and HTML stays text', () => {
    expect(linkify('javascript:alert(1)')).toEqual([{ text: 'javascript:alert(1)' }]);
    expect(linkify('<a href="javascript:x">y</a>')).toEqual([{ text: '<a href="javascript:x">y</a>' }]);
    expect(linkify('http://')).toEqual([{ text: 'http://' }]);
  });
});

const comment = (authorId: string): Comment => ({ id: crypto.randomUUID(), authorId, body: 'x', deleted: false, createdAt: '2026-01-01T00:00:00.000Z', editedAt: null, likedBy: [] });
const thread = (id: string, startSec: number, p: Partial<Thread> = {}, authors: string[] = ['a']): Thread => ({
  id,
  trackSlot: null,
  startSec,
  endSec: startSec,
  resolvedAt: null,
  resolvedBy: null,
  comments: authors.map(comment),
  ...p,
});

describe('CM-9 filterThreads', () => {
  const ts = [
    thread('t3', 30, { trackSlot: 'LV' }),
    thread('t1', 10),
    thread('t2', 20, { resolvedAt: '2026-01-02T00:00:00.000Z' }),
    thread('t4', 40, { trackSlot: 'CLICK' }, ['b', 'me']),
  ];
  const ids = (f: Parameters<typeof filterThreads>[1]) => filterThreads(ts, f, 'me').map((t) => t.id);

  it('CM-9: all includes resolved, sorted by startSec', () => expect(ids('all')).toEqual(['t1', 't2', 't3', 't4']));
  it('CM-9: open hides resolved', () => expect(ids('open')).toEqual(['t1', 't3', 't4']));
  it('CM-9: resolved', () => expect(ids('resolved')).toEqual(['t2']));
  it('CM-9: mine = started or replied to', () => expect(ids('mine')).toEqual(['t4']));
  it('CM-9: global', () => expect(ids('global')).toEqual(['t1']));
  it('CM-9: per track and click', () => {
    expect(ids('LV')).toEqual(['t3']);
    expect(ids('CLICK')).toEqual(['t4']);
    expect(ids('BASS')).toEqual([]);
  });
});
