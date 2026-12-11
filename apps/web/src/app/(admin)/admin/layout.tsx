import Link from 'next/link';
import ThemeToggle from '@/features/theme/ThemeToggle';
import { btn } from '@/features/admin/ui';
import { en } from '@/i18n/en';
import { isAdmin } from '@/server/admin';

const t = en.admin;

// The layout cannot see the path, so each page that needs the admin cookie checks it itself (requireAdminPage).
export default async function AdminLayout({ children }: { children: React.ReactNode }) {
  const admin = await isAdmin();
  return (
    <>
      <header className="flex flex-wrap items-center justify-between gap-2 border-b border-line px-4 py-3">
        <Link href="/admin" className="font-semibold">
          {t.title}
        </Link>
        <nav className="flex flex-wrap items-center gap-2 text-sm">
          {admin && (
            <>
              <Link href="/admin/members" className={btn}>
                {t.members}
              </Link>
              <Link href="/admin/songs" className={btn}>
                {t.songs}
              </Link>
            </>
          )}
          <Link href="/" className={btn}>
            {t.backToBand}
          </Link>
          <ThemeToggle />
        </nav>
      </header>
      {children}
    </>
  );
}
