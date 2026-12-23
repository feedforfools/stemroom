import MembersTable from '@/features/admin/MembersTable';
import { en } from '@/i18n/en';
import { listAllMembers, requireAdminPage } from '@/server/admin';

export const dynamic = 'force-dynamic';

export default async function MembersPage() {
  await requireAdminPage();
  const members = await listAllMembers();
  return (
    <main className="workspace admin-page">
      <h1 className="page-title">{en.admin.membersPage.title}</h1>
      <MembersTable members={members} />
    </main>
  );
}
