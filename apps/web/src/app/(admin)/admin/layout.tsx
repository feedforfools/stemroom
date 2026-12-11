import Link from 'next/link';
import ThemeToggle from '@/features/theme/ThemeToggle';
import Icon from '@/features/ui/Icon';
import { ghost } from '@/features/admin/ui';
import { en } from '@/i18n/en';
import { isAdmin } from '@/server/admin';

const t = en.admin;

// The layout cannot see the path, so each page that needs the admin cookie checks it itself (requireAdminPage).
export default async function AdminLayout({ children }: { children: React.ReactNode }) {
  const admin = await isAdmin();
  return (
    <>
      <header className="flex min-h-11 shrink-0 flex-wrap items-center justify-between gap-2 border-b border-line bg-surface px-3">
        <Link href="/admin" className="flex items-center gap-2 text-[13px] font-semibold tracking-tight">
          <Icon name="logo" size={18} className="text-accent" />
          {t.title}
        </Link>
        <nav className="flex flex-wrap items-center gap-1">
          {admin && (
            <>
              <Link href="/admin/members" className={ghost}>
                {t.members}
              </Link>
              <Link href="/admin/songs" className={ghost}>
                {t.songs}
              </Link>
            </>
          )}
          <Link href="/" className={ghost}>
            {t.backToBand}
          </Link>
          <ThemeToggle />
        </nav>
      </header>
      {children}
    </>
  );
}
