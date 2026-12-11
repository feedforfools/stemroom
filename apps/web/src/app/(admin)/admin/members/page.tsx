import MembersTable from '@/features/admin/MembersTable';
import { en } from '@/i18n/en';
import { listAllMembers, requireAdminPage } from '@/server/admin';

export const dynamic = 'force-dynamic';

export default async function MembersPage() {
  await requireAdminPage();
  const members = await listAllMembers();
  return (
    <main className="mx-auto flex w-full max-w-6xl flex-col gap-4 px-4 py-6">
      <h1 className="text-[20px] font-semibold tracking-tight">{en.admin.membersPage.title}</h1>
      <MembersTable members={members} />
    </main>
  );
}
