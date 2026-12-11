'use client';

import { useCallback, useEffect, useRef, useState } from 'react';
import type { Thread } from '@stemroom/shared';

const POLL_MS = 30_000;

// CM-10: poll while visible, on visibility and on focus; ETag keeps unchanged polls cheap (API-2).
// This hook never touches the engine, so new data cannot move the playhead or stop playback.
export function useThreads(slug: string) {
  const [threads, setThreads] = useState<Thread[]>([]);
  const etag = useRef<string | null>(null);
  const seq = useRef(0);

  const refresh = useCallback(async () => {
    const mine = ++seq.current;
    try {
      const res = await fetch(`/api/songs/${slug}/comments`, {
        cache: 'no-store',
        headers: etag.current ? { 'If-None-Match': etag.current } : {},
      });
      if (res.status === 304 || !res.ok || mine !== seq.current) return;
      const data = (await res.json()) as { threads: Thread[] };
      if (mine !== seq.current) return;
      etag.current = res.headers.get('ETag');
      setThreads(data.threads);
    } catch {
      // offline: keep the old data (the page shows the offline banner)
    }
  }, [slug]);

  useEffect(() => {
    const visible = () => document.visibilityState === 'visible';
    const tick = () => visible() && void refresh();
    tick();
    const timer = window.setInterval(tick, POLL_MS);
    document.addEventListener('visibilitychange', tick);
    window.addEventListener('focus', tick);
    return () => {
      window.clearInterval(timer);
      document.removeEventListener('visibilitychange', tick);
      window.removeEventListener('focus', tick);
    };
  }, [refresh]);

  // Run a write, then refresh so the list shows the result.
  const mutate = useCallback(
    async (fn: () => Promise<Response>) => {
      const res = await fn();
      await refresh();
      return res;
    },
    [refresh],
  );

  return { threads, refresh, mutate };
}
