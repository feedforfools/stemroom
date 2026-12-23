import Link from 'next/link';
import { en } from '@/i18n/en';
import ThemeToggle from '../theme/ThemeToggle';
import Icon from './Icon';

export default function AppBar({ admin = false, children }: { admin?: boolean; children?: React.ReactNode }) {
  return (
    <header className="app-bar">
      {/* No prefetch: before sign-in "/" answers with a redirect, and the router would keep that answer after it. */}
      <Link href={admin ? '/admin' : '/'} prefetch={false} className="flex items-center gap-1.5 font-bold tracking-tight">
        <Icon name="logo" size={22} className="text-accent" />
        {en.appName}
        {admin && <span className="label ml-1 border-l border-line-strong pl-3">{en.admin.menu}</span>}
      </Link>
      {children}
      <ThemeToggle />
    </header>
  );
}
