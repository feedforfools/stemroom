import Link from 'next/link';
import AdminLogin from '@/features/admin/AdminLogin';
import { btn } from '@/features/admin/ui';
import { en } from '@/i18n/en';
import { isAdmin } from '@/server/admin';

export const dynamic = 'force-dynamic';

export default async function AdminPage() {
  if (!(await isAdmin())) {
    return (
      <main className="flex flex-1 items-center justify-center p-6">
        <AdminLogin />
      </main>
    );
  }
  return (
    <main className="mx-auto flex w-full max-w-5xl flex-col gap-4 p-4">
      <h1 className="text-2xl font-semibold">{en.admin.menu}</h1>
      <nav className="flex flex-wrap gap-3">
        <Link href="/admin/members" className={btn}>
          {en.admin.members}
        </Link>
        <Link href="/admin/songs" className={btn}>
          {en.admin.songs}
        </Link>
      </nav>
    </main>
  );
}
