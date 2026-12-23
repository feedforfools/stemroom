'use client';

import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { en } from '@/i18n/en';

export default function AdminNav() {
  const path = usePathname();
  return (
    <nav className="admin-nav">
      {(['members', 'songs'] as const).map((page) => {
        const href = `/admin/${page}`;
        return (
          <Link key={page} href={href} aria-current={path.startsWith(href) ? 'location' : undefined}>
            {en.admin[page]}
          </Link>
        );
      })}
    </nav>
  );
}
