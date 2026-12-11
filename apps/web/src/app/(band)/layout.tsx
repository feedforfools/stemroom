import { cookies } from 'next/headers';
import Link from 'next/link';
import { redirect } from 'next/navigation';
import ThemeToggle from '@/features/theme/ThemeToggle';
import { en } from '@/i18n/en';
import { activeMemberFromToken } from '@/server/auth';

export default async function BandLayout({ children }: { children: React.ReactNode }) {
  const member = await activeMemberFromToken((await cookies()).get('member')?.value);
  if (!member) redirect('/who');

  return (
    <>
      <header className="flex items-center justify-between border-b border-line px-4 py-3">
        <Link href="/" className="font-semibold">
          {en.appName}
        </Link>
        <div className="flex items-center gap-3 text-sm">
          <span style={{ color: member.color }}>{member.short_name}</span>
          <ThemeToggle />
          <Link href="/who" aria-label={en.header.switchLabel} className="rounded-md border border-line-strong px-3 py-2">
            {en.header.switch}
          </Link>
        </div>
      </header>
      {children}
    </>
  );
}
