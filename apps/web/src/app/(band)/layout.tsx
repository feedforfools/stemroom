import { cookies } from 'next/headers';
import Link from 'next/link';
import { redirect } from 'next/navigation';
import Icon from '@/features/ui/Icon';
import ThemeToggle from '@/features/theme/ThemeToggle';
import { en } from '@/i18n/en';
import { activeMemberFromToken } from '@/server/auth';

export default async function BandLayout({ children }: { children: React.ReactNode }) {
  const member = await activeMemberFromToken((await cookies()).get('member')?.value);
  if (!member) redirect('/who');

  return (
    <div className="flex h-dvh flex-col">
      <header className="flex h-11 shrink-0 items-center gap-2 border-b border-line bg-surface px-3">
        <Link href="/" className="flex items-center gap-2 text-[13px] font-semibold tracking-tight">
          <Icon name="logo" size={18} className="text-accent" />
          {en.appName}
        </Link>
        <div className="ml-auto flex items-center gap-1">
          <span className="mr-1 flex items-center gap-1.5 rounded-full bg-surface-2 py-0.5 pr-2.5 pl-1 text-[12px] font-medium">
            <span aria-hidden className="flex h-5 w-5 items-center justify-center rounded-full text-[10px] font-bold text-black" style={{ background: member.color }}>
              {member.short_name.slice(0, 1)}
            </span>
            {member.short_name}
          </span>
          <ThemeToggle />
          <Link href="/who" aria-label={en.header.switchLabel} className="btn-ghost">
            {en.header.switch}
          </Link>
        </div>
      </header>
      <div className="flex min-h-0 flex-1 flex-col overflow-y-auto">{children}</div>
    </div>
  );
}
