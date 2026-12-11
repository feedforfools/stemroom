'use client';

import { useRouter } from 'next/navigation';
import { type FormEvent, useState } from 'react';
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
    <main className="flex flex-1 items-center justify-center p-6">
      {/* method="post": without JS the browser must never put the password in the URL */}
      <form method="post" onSubmit={submit} className="flex w-full max-w-sm flex-col gap-4">
        <h1 className="text-2xl font-semibold">{en.enter.title}</h1>
        <label className="flex flex-col gap-1 text-sm text-zinc-300">
          {en.enter.passwordLabel}
          <input
            name="password"
            type="password"
            required
            autoFocus
            autoComplete="current-password"
            className="h-11 rounded-md border border-zinc-700 bg-zinc-900 px-3 text-base text-zinc-100"
          />
        </label>
        {error && (
          <p role="alert" className="text-sm text-red-400">
            {error}
          </p>
        )}
        <button
          type="submit"
          disabled={busy}
          className="h-11 rounded-md bg-zinc-100 font-medium text-zinc-900 disabled:opacity-50"
        >
          {en.enter.submit}
        </button>
      </form>
    </main>
  );
}
