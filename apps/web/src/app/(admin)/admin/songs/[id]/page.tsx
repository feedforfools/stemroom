import Link from 'next/link';
import SongMeta from '@/features/admin/SongMeta';
import TempoPanel from '@/features/admin/TempoPanel';
import TracksTable from '@/features/admin/TracksTable';
import { formatDate } from '@/features/admin/logic';
import { en } from '@/i18n/en';
import { getAdminSong, requireAdminPage } from '@/server/admin';

export const dynamic = 'force-dynamic';

export default async function AdminSongPage({ params }: { params: Promise<{ id: string }> }) {
  await requireAdminPage();
  const { id } = await params;
  const { song, tempoMap, tempoOffsetSec, tracks, firstTrack, mixes } = await getAdminSong(id);
  const t = en.admin;
  return (
    <main className="mx-auto flex w-full max-w-6xl flex-col gap-4 px-4 py-6">
      <div className="flex flex-col gap-1">
        <Link href="/admin/songs" className="btn-ghost -ml-2 self-start">
          {t.song.back}
        </Link>
        <h1 className="text-[20px] font-semibold tracking-tight">{song.title}</h1>
      </div>
      <SongMeta id={song.id} meta={{ title: song.title, artist: song.artist, key: song.key, notes: song.notes }} />
      <TracksTable tracks={tracks} />
      <TempoPanel id={song.id} tempoMap={tempoMap} offsetSec={tempoOffsetSec} durationSec={song.durationSec} firstTrack={firstTrack} />
      <section aria-labelledby="mixes-h" className="panel flex flex-col gap-2 p-4">
        <h2 id="mixes-h" className="text-[15px] font-semibold">
          {t.mixes.title}
        </h2>
        {mixes.length === 0 && <p className="text-[13px] text-fg-muted">{t.mixes.empty}</p>}
        {mixes.map((m) => (
          <details key={m.memberName + m.updatedAt} className="rounded-lg border border-line bg-bg p-2">
            <summary className="flex min-h-8 cursor-pointer items-center text-[13px] pointer-coarse:min-h-11">
              {m.memberName} · {formatDate(m.updatedAt)}
            </summary>
            <pre className="overflow-x-auto p-2 font-mono text-[11px]">{JSON.stringify(m.state, null, 2)}</pre>
          </details>
        ))}
      </section>
    </main>
  );
}
