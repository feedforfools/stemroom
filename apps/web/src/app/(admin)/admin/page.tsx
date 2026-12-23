import Link from 'next/link';
import PasswordForm from '@/features/ui/PasswordForm';
import Icon from '@/features/ui/Icon';
import { en } from '@/i18n/en';
import { isAdmin, listAdminSongs, listAllMembers } from '@/server/admin';

export const dynamic = 'force-dynamic';

export default async function AdminPage() {
  if (!(await isAdmin())) {
    return (
      <main className="access">
        <PasswordForm admin />
      </main>
    );
  }
  const [members, songs] = await Promise.all([listAllMembers(), listAdminSongs()]);
  const active = members.filter((m) => m.isActive).length;
  const t = en.admin;
  return (
    <main className="workspace max-w-4xl">
      <div className="page-heading"><h1 className="page-title">{t.menu}</h1></div>
      <nav className="border-t border-line">
        <Link href="/admin/members" className="selection-row">
          <strong className="flex-1">{t.members}</strong>
          <span className="label"><b className="text-play">{active}</b> {t.membersPage.active} / {members.length - active} {t.membersPage.inactive}</span>
          <Icon name="arrow" size={22} />
        </Link>
        <Link href="/admin/songs" className="selection-row">
          <strong className="flex-1">{t.songs}</strong>
          <span className="label"><b className="text-cycle">{songs.active.length}</b> {t.inSetlist} / {songs.archived.length} {t.songsPage.archivedTitle}</span>
          <Icon name="arrow" size={22} />
        </Link>
      </nav>
    </main>
  );
}
