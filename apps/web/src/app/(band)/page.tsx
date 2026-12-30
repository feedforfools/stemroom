import { cookies } from 'next/headers';
import Link from 'next/link';
import { songOpens } from '@stemroom/shared';
import Icon from '@/features/ui/Icon';
import { en } from '@/i18n/en';
import SetlistDownload from '@/features/setlist/SetlistDownload';
import { formatDuration, songProblem } from '@/features/player/format';
import { activeMemberFromToken } from '@/server/auth';
import { listSongs } from '@/server/songs';

export const dynamic = 'force-dynamic';

export default async function Home() {
  const member = await activeMemberFromToken((await cookies()).get('member')?.value);
  const songs = await listSongs(member?.id ?? null);
  const duration = songs.reduce((sum, s) => sum + s.durationSec, 0);
  const ready = songs.filter((s) => songOpens(s.status));
  const complete = songs.filter((s) => s.status === 'online');
  const t = en.setlist;
  const later = songs.filter((s) => !songOpens(s.status));
  return (
    <main className="workspace setlist">
      <div className="page-heading">
        <h1 className="page-title">{t.title}</h1>
        {songs.length > 0 && <p className="ml-auto text-right text-[13px] text-fg-muted sm:hidden">{t.readyCount(ready.length, songs.length)}</p>}
        <dl className="set-stats">
          <div><dt className="label">{en.admin.songs}</dt><dd>{String(songs.length).padStart(2, '0')}</dd></div>
          <div><dt className="label">{t.total}</dt><dd className="text-accent">{formatDuration(duration)}</dd></div>
        </dl>
      </div>
      {songs.length === 0 ? <p className="empty">{t.empty}</p> : (
        <>
          <SetlistDownload
            // offline songs too: the words can be learned before the stems are there
            lyrics={songs.filter((s) => s.hasLyrics).map(({ slug, title, setlistPosition }) => ({ slug, title, setlistPosition }))}
            songs={complete.map(({ slug, title, setlistPosition, bytes, flacBytes, wavBytes }) => ({ slug, title, setlistPosition, bytes, flacBytes, wavBytes }))}
          />
          {/* SL-5: on a phone, the songs that open come first. Each width shows one of the two layouts. */}
          <div className="flex flex-col gap-9 sm:hidden">
            {ready.length > 0 && (
              <section>
                <h2 className="phone-group">{t.ready}</h2>
                <ol>
                  {ready.map((s) => (
                    <li key={s.id}>
                      <Link href={`/songs/${s.slug}`} className="phone-song">
                        <span className="min-w-0 flex-1">
                          <strong>{s.title}</strong>
                          <span className="block truncate text-[14px] text-fg-muted">{[s.artist, s.key].filter(Boolean).join(' · ')}</span>
                          {s.status === 'partial' ? (
                            <span className="song-status mt-1 max-w-full" data-status="partial">
                              <span className="sr-only">{t.statusName.partial}</span>
                              <span className="truncate">{songProblem(s)}</span>
                            </span>
                          ) : (
                            <span className="sr-only">{t.statusName[s.status]}</span>
                          )}
                        </span>
                        {s.openThreads > 0 && (
                          <span role="img" aria-label={t.openComments(s.openThreads)} className={`flex items-center gap-1 text-[13px] ${s.hasUnseen ? 'font-semibold text-accent' : 'text-fg-muted'}`}>
                            <Icon name="comment" size={16} />{s.openThreads}
                          </span>
                        )}
                        {s.hasUnseen && <span className="sr-only">{t.unseen}</span>}
                        <span className="w-9 text-right text-[14px] text-fg-muted tabular-nums">{formatDuration(s.durationSec)}</span>
                        <Icon name="chevronRight" size={18} className="-mr-1 text-fg-subtle" />
                      </Link>
                    </li>
                  ))}
                </ol>
              </section>
            )}
            {later.length > 0 && (
              <section>
                <h2 className="phone-group" data-closed>{t.notReadyYet}</h2>
                <ul>
                  {later.map((s) => (
                    <li key={s.id} className="phone-later">
                      <span className="block truncate">{s.title}</span>
                      <span className="sr-only">{t.statusName[s.status]}</span>
                      {/* a song without any stem waits for everything: no need to list it */}
                      {(s.status === 'error' || s.bytes > 0) && (
                        <span className={`line-clamp-2 text-[12px] ${s.status === 'error' ? 'text-danger' : 'text-fg-subtle'}`}>{songProblem(s)}</span>
                      )}
                    </li>
                  ))}
                </ul>
              </section>
            )}
          </div>
          <div className="set-row label" aria-hidden>
            <span>#</span><span>{t.song}</span><span>{en.admin.song.artist}</span>
            <span>{t.status}</span><span>{en.player.key}</span><span>{en.player.time}</span><Icon name="comment" />
          </div>
          <ol className="max-sm:hidden">
            {songs.map((s) => {
              const opens = songOpens(s.status);
              const cells = (
                <>
                  <span className="font-mono text-xs text-fg-subtle">{String(s.setlistPosition).padStart(2, '0')}</span>
                  <span className="min-w-0">
                    <strong className="block break-words">{s.title}</strong>
                    {s.status !== 'online' && <span className={`block break-words text-[13px] ${s.status === 'error' ? 'text-danger' : 'text-fg-muted'}`}>{songProblem(s)}</span>}
                  </span>
                  <span className="min-w-0 break-words text-fg-muted">{s.artist}</span>
                  <span className="song-status" data-status={s.status}>{t.statusName[s.status]}</span>
                  <span className="break-words font-mono text-cycle">{s.key || '—'}</span>
                  <span className="font-mono">{s.durationSec > 0 ? formatDuration(s.durationSec) : '—'}</span>
                  <span className="flex items-center gap-1 font-mono text-sm text-fg-muted">
                    {s.openThreads > 0 && (
                      <span role="img" aria-label={t.openComments(s.openThreads)} className="flex items-center gap-1">
                        <Icon name="comment" size={15} />{s.openThreads}
                      </span>
                    )}
                    {s.hasUnseen && <span role="img" aria-label={t.unseen} className="size-1.5 shrink-0 rounded-full bg-accent" />}
                  </span>
                </>
              );
              return (
                <li key={s.id}>
                  {opens ? (
                    <Link href={`/songs/${s.slug}`} className="set-row">
                      {cells}
                      <Icon name="arrow" size={20} className="text-fg-subtle" />
                    </Link>
                  ) : (
                    <div className="set-row" data-closed>{cells}</div>
                  )}
                </li>
              );
            })}
          </ol>
        </>
      )}
    </main>
  );
}
