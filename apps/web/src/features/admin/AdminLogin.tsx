'use client';

import { useRouter } from 'next/navigation';
import { type FormEvent, useState } from 'react';
import { en } from '@/i18n/en';
import { errorText } from './ui.tsx';

const t = en.admin;

export default function AdminLogin() {
  const router = useRouter();
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  async function submit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const password = String(new FormData(e.currentTarget).get('password') ?? '');
    setBusy(true);
    setError(null);
    try {
      const res = await fetch('/api/auth/admin', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ password }),
      });
      if (res.status === 204) router.refresh();
      else setError(res.status === 401 ? t.wrongPassword : t.failed);
    } catch {
      setError(t.failed);
    } finally {
      setBusy(false);
    }
  }

  return (
    // method="post": without JS the browser must never put the password in the URL
    <form method="post" onSubmit={submit} className="panel flex w-full max-w-sm flex-col gap-4 p-6">
      <h1 className="text-[15px] font-semibold">{t.menu}</h1>
      <label className="flex flex-col gap-1.5 text-[13px] text-fg-muted">
        {t.passwordLabel}
        <input name="password" type="password" required autoFocus autoComplete="current-password" className="field w-full" />
      </label>
      {error && (
        <p role="alert" className={errorText}>
          {error}
        </p>
      )}
      <button type="submit" disabled={busy} className="btn-primary w-full">
        {t.logIn}
      </button>
    </form>
  );
}
