import SongsList from '@/features/admin/SongsList';
import { en } from '@/i18n/en';
import { listAdminSongs, requireAdminPage } from '@/server/admin';

export const dynamic = 'force-dynamic';

export default async function SongsPage() {
  await requireAdminPage();
  const { active, archived } = await listAdminSongs();
  // Re-keyed on the server order and archive flags, so router.refresh() after (un)archiving resets the list.
  const key = [...active, ...archived].map((s) => `${s.id}:${s.isArchived}`).join();
  return (
    <main className="mx-auto flex w-full max-w-6xl flex-col gap-4 px-4 py-6">
      <h1 className="text-[20px] font-semibold tracking-tight">{en.admin.songsPage.title}</h1>
      <SongsList key={key} active={active} archived={archived} />
    </main>
  );
}
