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
  const duration = songs.reduce((sum, s) => sum + s.durationSec, 0);
  const t = en.setlist;
  return (
    <main className="workspace">
      <div className="page-heading">
        <h1 className="page-title">{t.title}</h1>
        <dl className="set-stats">
          <div><dt className="label">{en.admin.songs}</dt><dd>{String(songs.length).padStart(2, '0')}</dd></div>
          <div><dt className="label">{t.total}</dt><dd className="text-accent">{formatDuration(duration)}</dd></div>
        </dl>
      </div>
      {songs.length === 0 ? <p className="empty">{t.empty}</p> : (
        <>
          <div className="set-row label" aria-hidden>
            <span>#</span><span>{t.song}</span><span className="max-sm:hidden">{en.admin.song.artist}</span>
            <span>{en.player.key}</span><span>{en.player.time}</span><Icon name="comment" />
          </div>
          <ol>
            {songs.map((s) => (
              <li key={s.id}>
                <Link href={`/songs/${s.slug}`} className="set-row">
                  <span className="font-mono text-xs text-fg-subtle">{String(s.setlistPosition).padStart(2, '0')}</span>
                  <span className="min-w-0">
                    <strong className="block break-words">{s.title}</strong>
                    {s.artist && <span className="block break-words text-sm text-fg-muted sm:hidden">{s.artist}</span>}
                  </span>
                  <span className="min-w-0 break-words text-fg-muted max-sm:hidden">{s.artist}</span>
                  <span className="break-words font-mono text-cycle">{s.key || '—'}</span>
                  <span className="font-mono">{formatDuration(s.durationSec)}</span>
                  <span className="flex items-center gap-1 font-mono text-sm text-fg-muted">
                    {s.openThreads > 0 && (
                      <span role="img" aria-label={t.openComments(s.openThreads)} className="flex items-center gap-1">
                        <Icon name="comment" size={15} className="max-sm:hidden" />{s.openThreads}
                      </span>
                    )}
                    {s.hasUnseen && <span role="img" aria-label={t.unseen} className="size-1.5 shrink-0 rounded-full bg-accent" />}
                  </span>
                  <Icon name="arrow" size={20} className="text-fg-subtle max-sm:hidden" />
                </Link>
              </li>
            ))}
          </ol>
        </>
      )}
    </main>
  );
}
