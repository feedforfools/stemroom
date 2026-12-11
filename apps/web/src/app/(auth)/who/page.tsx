import { asc, eq } from 'drizzle-orm';
import Link from 'next/link';
import Icon from '@/features/ui/Icon';
import { en } from '@/i18n/en';
import { getDb } from '@/server/db';
import { members } from '@/server/db/schema';
import { WhoButtons } from './WhoButtons';

export const dynamic = 'force-dynamic';

export default async function WhoPage() {
  const rows = await getDb().select().from(members).where(eq(members.is_active, true)).orderBy(asc(members.name));
  return (
    <main className="flex min-h-dvh flex-col items-center justify-center gap-6 p-6">
      <div className="flex items-center gap-3">
        <Icon name="logo" size={36} className="text-accent" />
        <span className="text-[22px] font-semibold tracking-tight">{en.appName}</span>
      </div>
      <div className="panel flex w-full max-w-sm flex-col gap-4 p-6">
        <h1 className="text-[15px] font-semibold">{en.who.title}</h1>
        <WhoButtons members={rows.map((m) => ({ id: m.id, name: m.name, color: m.color }))} />
      </div>
      <Link href="/admin" className="btn-ghost">
        {en.who.admin}
      </Link>
    </main>
  );
}
