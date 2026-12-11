'use client';

import { useRouter } from 'next/navigation';
import { useCallback } from 'react';
import { en } from '@/i18n/en';

export type WriteResult = { ok: true; data: unknown } | { ok: false; error: string };

// Admin writes: 401/403 sends the admin back to /admin, other errors come back as text.
export function useWrite() {
  const router = useRouter();
  return useCallback(
    async (method: 'POST' | 'PATCH' | 'PUT', url: string, body: unknown): Promise<WriteResult> => {
      try {
        const res = await fetch(url, {
          method,
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify(body),
        });
        if (res.status === 401 || res.status === 403) {
          router.push('/admin');
          return { ok: false, error: en.admin.unauthorized };
        }
        if (!res.ok) {
          const j = (await res.json().catch(() => null)) as { error?: { message?: string } } | null;
          return { ok: false, error: j?.error?.message ?? en.admin.failed };
        }
        return { ok: true, data: res.status === 204 ? null : await res.json() };
      } catch {
        return { ok: false, error: en.admin.failed };
      }
    },
    [router],
  );
}
