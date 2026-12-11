import { asc, eq } from 'drizzle-orm';
import Link from 'next/link';
import { en } from '@/i18n/en';
import { getDb } from '@/server/db';
import { songs } from '@/server/db/schema';

export const dynamic = 'force-dynamic';

// Placeholder list until the setlist UI (M6).
export default async function Home() {
  const rows = await getDb().select().from(songs).where(eq(songs.is_archived, false)).orderBy(asc(songs.setlist_position));
  return (
    <main className="flex flex-1 flex-col gap-4 p-4">
      <h1 className="text-2xl font-semibold">{en.setlist.title}</h1>
      {rows.length === 0 && <p className="text-zinc-400">{en.setlist.empty}</p>}
      <ul className="flex flex-col gap-2">
        {rows.map((s) => (
          <li key={s.id}>
            <Link href={`/songs/${s.slug}`} className="block rounded-md border border-zinc-800 px-3 py-3">
              {s.title}
              {s.artist && <span className="text-zinc-400"> — {s.artist}</span>}
            </Link>
          </li>
        ))}
      </ul>
    </main>
  );
}
