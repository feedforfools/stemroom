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
    <main className="workspace admin-page">
      <div className="flex flex-col gap-3">
        <Link href="/admin/songs" className="btn-ghost -ml-2 self-start">
          {t.song.back}
        </Link>
        <h1 className="page-title">{song.title}</h1>
      </div>
      <SongMeta id={song.id} meta={song} />
      <TracksTable tracks={tracks} />
      <TempoPanel id={song.id} tempoMap={tempoMap} offsetSec={tempoOffsetSec} durationSec={song.durationSec} firstTrack={firstTrack} />
      <section aria-labelledby="mixes-h" className="admin-section">
        <h2 id="mixes-h" className="section-title">
          {t.mixes.title}
        </h2>
        {mixes.length === 0 && <p className="text-[13px] text-fg-muted">{t.mixes.empty}</p>}
        {mixes.map((m) => (
          <details key={m.memberName + m.updatedAt} className="border-b border-line py-1">
            <summary className="cursor-pointer py-3 text-sm hover:text-accent">
              {m.memberName} <span className="ml-2 font-mono text-xs text-fg-muted">{formatDate(m.updatedAt)}</span>
            </summary>
            <pre className="overflow-x-auto p-2 font-mono text-[11px]">{JSON.stringify(m.state, null, 2)}</pre>
          </details>
        ))}
      </section>
    </main>
  );
}
