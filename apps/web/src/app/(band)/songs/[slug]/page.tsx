import { cookies } from 'next/headers';
import { notFound, redirect } from 'next/navigation';
import SongPlayer from '@/features/player/SongPlayer';
import { activeMemberFromToken } from '@/server/auth';
import { getManifest } from '@/server/songs';

export const dynamic = 'force-dynamic';

export default async function SongPage({ params }: { params: Promise<{ slug: string }> }) {
  const { slug } = await params;
  const [manifest, member] = await Promise.all([
    getManifest(slug),
    activeMemberFromToken((await cookies()).get('member')?.value),
  ]);
  if (!manifest) notFound();
  if (!member) redirect('/who');
  return <SongPlayer manifest={manifest} memberRoles={member.roles} memberShortName={member.short_name} />;
}
