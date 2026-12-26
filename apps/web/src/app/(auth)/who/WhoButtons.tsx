'use client';

import type { InstrumentRole } from '@stemroom/shared';
import { useRouter } from 'next/navigation';
import { useState } from 'react';
import Icon from '@/features/ui/Icon';
import { en } from '@/i18n/en';

export function WhoButtons({ members }: { members: { id: string; name: string; color: string; roles: InstrumentRole[] }[] }) {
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
      <div className="border-t border-line">
        {members.map((m) => (
          <button
            key={m.id}
            type="button"
            onClick={() => pick(m.id)}
            className="selection-row"
            aria-label={m.name}
          >
            <span className="size-3 shrink-0 rounded-full" style={{ background: m.color }} />
            <span className="min-w-0 flex-1 break-words">{m.name}</span>
            <span className="label max-w-[42%] text-right">{m.roles.map((r) => en.roles[r]).join(' / ')}</span>
            <Icon name="arrow" size={19} />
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
