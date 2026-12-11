import { cookies } from 'next/headers';
import Link from 'next/link';
import { en } from '@/i18n/en';
import { formatDuration } from '@/features/player/format';
import { activeMemberFromToken } from '@/server/auth';
import { listSongs } from '@/server/songs';

export const dynamic = 'force-dynamic';

export default async function Home() {
  const member = await activeMemberFromToken((await cookies()).get('member')?.value);
  const songs = await listSongs(member?.id ?? null);
  return (
    <main className="flex flex-1 flex-col gap-4 p-4">
      <h1 className="text-2xl font-semibold">{en.setlist.title}</h1>
      {songs.length === 0 && <p className="text-zinc-400">{en.setlist.empty}</p>}
      <ul className="flex flex-col gap-2">
        {songs.map((s) => (
          <li key={s.id}>
            <Link href={`/songs/${s.slug}`} className="flex min-h-14 items-center gap-3 rounded-md border border-zinc-800 px-3 py-2">
              <span className="w-6 shrink-0 text-right text-zinc-500 tabular-nums">{s.setlistPosition}</span>
              <span className="min-w-0 flex-1">
                <span className="block truncate font-medium">{s.title}</span>
                {s.artist && <span className="block truncate text-sm text-zinc-400">{s.artist}</span>}
              </span>
              {s.key && <span className="text-sm text-zinc-400">{s.key}</span>}
              <span className="text-sm tabular-nums text-zinc-400">{formatDuration(s.durationSec)}</span>
              {s.openThreads > 0 && (
                <span aria-label={en.setlist.openComments(s.openThreads)} className="rounded-full bg-zinc-800 px-2 text-sm tabular-nums">
                  {s.openThreads}
                </span>
              )}
              {s.hasUnseen && <span role="img" aria-label={en.setlist.unseen} className="h-2.5 w-2.5 rounded-full bg-sky-400" />}
            </Link>
          </li>
        ))}
      </ul>
    </main>
  );
}
