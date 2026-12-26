import { useMemo, useState } from 'react';
import { useRouter } from 'next/navigation';
import type { CommentTrackSlot, SongManifest, Thread } from '@stemroom/shared';
import type { TempoTimeline } from '@stemroom/tempo';
import { en } from '@/i18n/en';
import * as api from './api.ts';
import type { PanelProps } from './CommentPanel.tsx';
import type { Draft } from './Composer.tsx';
import { filterThreads } from './logic.ts';
import type { Filter, Region } from './logic.ts';
import type { Write } from './ThreadView.tsx';
import type { BandMember } from './types.ts';
import { useThreads } from './useThreads.ts';

// The state behind CommentPanel, for the mixer and the phone player.
export function useCommentPanel({
  manifest,
  members,
  memberId,
  isAdmin,
  timeline,
  onSeek,
  newRegion,
  onOpen,
}: {
  manifest: SongManifest;
  members: BandMember[];
  memberId: string;
  isAdmin: boolean;
  timeline: TempoTimeline;
  onSeek: (sec: number) => void;
  newRegion: () => Region; // CM-3: the range of a new comment
  onOpen?: () => void; // shows the panel
}) {
  const router = useRouter();
  const { slug } = manifest;
  const { threads, mutate } = useThreads(slug);
  const [filter, setFilter] = useState<Filter>('open'); // CM-7: resolved threads are hidden by default
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [draft, setDraft] = useState<Draft | null>(null);
  const membersById = useMemo(() => Object.fromEntries(members.map((m) => [m.id, m])), [members]);
  const visibleThreads = useMemo(() => filterThreads(threads, filter, memberId), [threads, filter, memberId]);
  const openCount = useMemo(() => threads.filter((th) => !th.resolvedAt).length, [threads]);

  const selectThread = (th: Thread | null) => {
    setSelectedId(th?.id ?? null);
    if (!th) return;
    onSeek(th.startSec); // CM-8
    onOpen?.();
  };
  const write: Write = async (fn) => {
    try {
      const res = await mutate(fn);
      if (res.status === 403) router.push('/who'); // AUTH-2
      if (!res.ok) return { error: en.comments.writeFailed };
      return { error: null, data: res.status === 204 ? undefined : await res.json() };
    } catch {
      return { error: en.comments.writeFailed };
    }
  };
  const openDraft = (next: Draft) => {
    setDraft(next);
    onOpen?.();
  };
  const postThread = async (body: string) => {
    if (!draft) return null;
    const r = await write(() => api.postThread(slug, { trackSlot: draft.lane, startSec: draft.region.startSec, endSec: draft.region.endSec, body }));
    if (r.error) return r.error;
    const th = r.data as Thread;
    setDraft(null);
    if (filterThreads([th], filter, memberId).length === 0) setFilter('all');
    setSelectedId(th.id);
    return null;
  };
  const panelProps: Omit<PanelProps, 'variant'> = {
    threads: visibleThreads,
    openCount,
    filter,
    onFilter: setFilter,
    members: membersById,
    memberId,
    isAdmin,
    timeline,
    durationSec: manifest.durationSec,
    tracks: manifest.tracks.map((x): { slot: CommentTrackSlot; name: string } => ({ slot: x.slot, name: x.displayName })),
    selectedId,
    onSelect: selectThread,
    draft,
    onNew: () => openDraft({ lane: null, region: newRegion() }),
    onDraftLane: (lane) => setDraft((d) => d && { ...d, lane }),
    onCancelDraft: () => setDraft(null),
    onPost: postThread,
    write,
  };
  return { visibleThreads, openCount, membersById, selectedId, selectThread, draft, openDraft, panelProps };
}
