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
    <div className="flex flex-col gap-3">
      <div className="grid grid-cols-2 gap-2">
        {members.map((m) => (
          <button
            key={m.id}
            type="button"
            onClick={() => pick(m.id)}
            className="flex h-20 flex-col items-center justify-center gap-2 rounded-xl border border-line bg-surface-2 hover:border-line-strong hover:bg-surface-3"
          >
            <span aria-hidden className="flex h-9 w-9 items-center justify-center rounded-full text-[14px] font-bold text-black" style={{ background: m.color }}>
              {m.name.slice(0, 1)}
            </span>
            <span className="text-[13px] font-medium">{m.name}</span>
          </button>
        ))}
      </div>
      {error && (
        <p role="alert" className="text-[13px] text-danger">
          {error}
        </p>
      )}
    </div>
  );
}
