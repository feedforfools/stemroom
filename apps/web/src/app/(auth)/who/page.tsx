import { asc, eq } from 'drizzle-orm';
import Link from 'next/link';
import { en } from '@/i18n/en';
import { getDb } from '@/server/db';
import { members } from '@/server/db/schema';
import { WhoButtons } from './WhoButtons';

export const dynamic = 'force-dynamic';

export default async function WhoPage() {
  const rows = await getDb().select().from(members).where(eq(members.is_active, true)).orderBy(asc(members.name));
  return (
    <main className="flex flex-1 flex-col items-center justify-center gap-6 p-6">
      <h1 className="text-2xl font-semibold">{en.who.title}</h1>
      <WhoButtons members={rows.map((m) => ({ id: m.id, name: m.name, color: m.color }))} />
      <Link href="/admin" className="text-sm text-fg-muted underline">
        {en.who.admin}
      </Link>
    </main>
  );
}
