import { cookies } from 'next/headers';
import Link from 'next/link';
import { redirect } from 'next/navigation';
import AppBar from '@/features/ui/AppBar';
import { en } from '@/i18n/en';
import { activeMemberFromToken } from '@/server/auth';

export default async function BandLayout({ children }: { children: React.ReactNode }) {
  const member = await activeMemberFromToken((await cookies()).get('member')?.value);
  if (!member) redirect('/who');

  return (
    <div className="flex h-dvh flex-col">
      <AppBar>
        <Link href="/who" aria-label={en.header.switchLabel} className="btn-ghost gap-2">
          <span className="size-2 shrink-0 rounded-full" style={{ background: member.color }} />
          <span className="truncate font-semibold text-fg">{member.short_name}</span>
          <span>{en.header.switch}</span>
        </Link>
      </AppBar>
      <div className="flex min-h-0 flex-1 flex-col overflow-y-auto">{children}</div>
    </div>
  );
}
