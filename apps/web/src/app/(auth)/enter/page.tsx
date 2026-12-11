'use client';

import { useRouter } from 'next/navigation';
import { type FormEvent, useState } from 'react';
import Icon from '@/features/ui/Icon';
import { en } from '@/i18n/en';

export default function EnterPage() {
  const router = useRouter();
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  async function submit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const password = String(new FormData(e.currentTarget).get('password') ?? '');
    setBusy(true);
    setError(null);
    try {
      const res = await fetch('/api/auth/enter', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ password }),
      });
      if (res.status === 204) router.push('/who');
      else setError(res.status === 401 ? en.enter.wrongPassword : en.enter.failed);
    } catch {
      setError(en.enter.failed);
    } finally {
      setBusy(false);
    }
  }

  return (
    <main className="flex min-h-dvh flex-col items-center justify-center gap-6 p-6">
      <div className="flex items-center gap-3">
        <Icon name="logo" size={36} className="text-accent" />
        <span className="text-[22px] font-semibold tracking-tight">{en.appName}</span>
      </div>
      {/* method="post": without JS the browser must never put the password in the URL */}
      <form method="post" onSubmit={submit} className="panel flex w-full max-w-sm flex-col gap-4 p-6">
        <h1 className="text-[15px] font-semibold">{en.enter.title}</h1>
        <label className="flex flex-col gap-1.5 text-[13px] text-fg-muted">
          {en.enter.passwordLabel}
          <input name="password" type="password" required autoFocus autoComplete="current-password" className="field w-full" />
        </label>
        {error && (
          <p role="alert" className="text-[13px] text-danger">
            {error}
          </p>
        )}
        <button type="submit" disabled={busy} className="btn-primary w-full">
          {en.enter.submit}
        </button>
      </form>
    </main>
  );
}
