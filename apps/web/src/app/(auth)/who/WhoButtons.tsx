'use client';

import { useRouter } from 'next/navigation';
import { useState } from 'react';
import { en } from '@/i18n/en';

export function WhoButtons({ members }: { members: { id: string; name: string; color: string }[] }) {
  const router = useRouter();
  const [error, setError] = useState<string | null>(null);

  async function pick(memberId: string) {
    setError(null);
    try {
      const res = await fetch('/api/auth/member', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ memberId }),
      });
      if (res.status === 204) router.push('/');
      else setError(en.who.failed);
    } catch {
      setError(en.who.failed);
    }
  }

  return (
    <div className="flex w-full max-w-sm flex-col gap-3">
      {members.map((m) => (
        <button
          key={m.id}
          type="button"
          onClick={() => pick(m.id)}
          style={{ backgroundColor: m.color }}
          className="min-h-14 rounded-lg px-4 text-lg font-semibold text-zinc-950"
        >
          {m.name}
        </button>
      ))}
      {error && (
        <p role="alert" className="text-sm text-red-400">
          {error}
        </p>
      )}
    </div>
  );
}
