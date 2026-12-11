import { asc } from 'drizzle-orm';
import { cookies } from 'next/headers';
import { notFound, redirect } from 'next/navigation';
import SongPlayer from '@/features/player/SongPlayer';
import { activeMemberFromToken, verifyCookie } from '@/server/auth';
import { getDb } from '@/server/db';
import { members } from '@/server/db/schema';
import { getManifest } from '@/server/songs';

export const dynamic = 'force-dynamic';

export default async function SongPage({ params }: { params: Promise<{ slug: string }> }) {
  const { slug } = await params;
  const jar = await cookies();
  const [manifest, member, all, admin] = await Promise.all([
    getManifest(slug),
    activeMemberFromToken(jar.get('member')?.value),
    getDb().select().from(members).orderBy(asc(members.name)), // all members, inactive too (AUTH-6)
    verifyCookie(jar.get('admin')?.value, 'admin'),
  ]);
  if (!manifest) notFound();
  if (!member) redirect('/who');
  return (
    <SongPlayer
      manifest={manifest}
      memberRoles={member.roles}
      memberShortName={member.short_name}
      members={all.map((m) => ({ id: m.id, name: m.name, shortName: m.short_name, color: m.color, isActive: m.is_active }))}
      memberId={member.id}
      isAdmin={!!admin}
    />
  );
}
