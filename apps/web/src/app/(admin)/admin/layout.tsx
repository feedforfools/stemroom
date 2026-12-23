import Link from 'next/link';
import AdminNav from '@/features/admin/AdminNav';
import AppBar from '@/features/ui/AppBar';
import Icon from '@/features/ui/Icon';
import { en } from '@/i18n/en';
import { isAdmin } from '@/server/admin';

// Each protected page also checks its own admin cookie.
export default async function AdminLayout({ children }: { children: React.ReactNode }) {
  return (
    <>
      <AppBar admin>
        {(await isAdmin()) && <AdminNav />}
        <Link href="/" className="btn-ghost" aria-label={en.admin.backToBand} title={en.admin.backToBand}>
          <Icon name="back" />
          <span className="max-sm:hidden">{en.admin.backToBand}</span>
          <span className="sm:hidden">{en.setlist.title}</span>
        </Link>
      </AppBar>
      {children}
    </>
  );
}
