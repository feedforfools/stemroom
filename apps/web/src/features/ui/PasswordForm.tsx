'use client';

import { useRouter } from 'next/navigation';
import { type FormEvent, useState } from 'react';
import { en } from '@/i18n/en';
import Icon from './Icon';

// A static spectrum motif for the two password screens.
const bars = [5, 9, 8, 14, 21, 28, 37, 39, 44, 43, 42, 40, 35, 36, 34, 30, 31, 26, 22, 21, 19, 16, 17, 15, 18, 19, 21, 24, 21, 25, 30, 29, 26, 24, 26, 21, 19, 23, 24, 19, 17, 16, 18, 14, 12, 8, 10, 7, 5, 6, 4, 2, 1, 1];

export default function PasswordForm({ admin = false }: { admin?: boolean }) {
  const router = useRouter();
  const t = admin ? en.admin : en.enter;
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  async function submit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const password = String(new FormData(e.currentTarget).get('password') ?? '');
    setBusy(true);
    setError(null);
    try {
      const res = await fetch(admin ? '/api/auth/admin' : '/api/auth/enter', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ password }),
      });
      if (res.status === 204) {
        if (admin) router.refresh();
        else router.push('/who');
      } else setError(res.status === 401 ? t.wrongPassword : t.failed);
    } catch {
      setError(t.failed);
    } finally {
      setBusy(false);
    }
  }

  return (
    // Without JS the browser must never put the password in the URL.
    <form method="post" onSubmit={submit} className="password-form">
      <svg viewBox="0 0 322 44" aria-hidden className="w-full">
        {bars.map((height, i) => (
          <rect key={i} x={i * 6} y={44 - height} width={4.5} height={height} fill={i < 12 ? 'var(--accent)' : 'var(--fg)'} />
        ))}
      </svg>
      <h1 className="page-title">{admin ? en.admin.menu : en.enter.title}</h1>
      <label className="flex flex-col gap-2">
        <span className="label">{t.passwordLabel}</span>
        <input name="password" type="password" required autoFocus autoComplete="current-password" className="field" />
      </label>
      {error && <p role="alert" className="text-danger">{error}</p>}
      <button type="submit" disabled={busy} className="btn-primary">
        {admin ? en.admin.logIn : en.enter.submit}
        <Icon name="arrow" size={19} />
      </button>
    </form>
  );
}
