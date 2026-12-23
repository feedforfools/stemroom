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
    <div className="w-full max-w-lg">
      <h1 className="page-title mb-7">{en.who.title}</h1>
      <WhoButtons members={rows.map(({ id, name, color, roles }) => ({ id, name, color, roles }))} />
      <Link href="/admin" className="btn-ghost mt-5 -ml-2">
        {en.who.admin}
        <Icon name="arrow" />
      </Link>
    </div>
  );
}
