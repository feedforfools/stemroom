import { cookies } from 'next/headers';
import Link from 'next/link';
import Icon from '@/features/ui/Icon';
import { en } from '@/i18n/en';
import { formatDuration } from '@/features/player/format';
import { activeMemberFromToken } from '@/server/auth';
import { listSongs } from '@/server/songs';

export const dynamic = 'force-dynamic';

export default async function Home() {
  const member = await activeMemberFromToken((await cookies()).get('member')?.value);
  const songs = await listSongs(member?.id ?? null);
  return (
    <main className="mx-auto w-full max-w-3xl px-4 py-6">
      <div className="mb-4 flex items-baseline gap-3">
        <h1 className="text-[20px] font-semibold tracking-tight">{en.setlist.title}</h1>
        {songs.length > 0 && <span className="text-[13px] text-fg-muted tabular-nums">{songs.length}</span>}
      </div>
      <div className="panel divide-y divide-line overflow-hidden">
        {songs.length === 0 && <p className="p-8 text-center text-fg-muted">{en.setlist.empty}</p>}
        {songs.map((s) => (
          <Link key={s.id} href={`/songs/${s.slug}`} className="flex h-14 items-center gap-3 px-4 transition-colors hover:bg-surface-2">
            <span className="w-6 shrink-0 text-right font-mono text-[12px] text-fg-subtle">{s.setlistPosition}</span>
            <span className="min-w-0 flex-1">
              <span className="block truncate text-[14px] font-medium">{s.title}</span>
              {s.artist && <span className="block truncate text-[12px] text-fg-muted">{s.artist}</span>}
            </span>
            {s.key && <span className="rounded bg-surface-2 px-1.5 font-mono text-[11px]">{s.key}</span>}
            <span className="font-mono text-[12px] text-fg-muted tabular-nums">{formatDuration(s.durationSec)}</span>
            {s.openThreads > 0 && (
              <span aria-label={en.setlist.openComments(s.openThreads)} className="flex items-center gap-1 rounded-full bg-accent/15 px-2 text-[11px] text-accent">
                <Icon name="comment" size={12} />
                {s.openThreads}
              </span>
            )}
            {s.hasUnseen && <span role="img" aria-label={en.setlist.unseen} className="h-2 w-2 rounded-full bg-accent" />}
            <Icon name="chevronRight" className="text-fg-subtle" />
          </Link>
        ))}
      </div>
    </main>
  );
}
