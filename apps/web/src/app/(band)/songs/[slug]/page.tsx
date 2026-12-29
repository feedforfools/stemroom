import { asc } from 'drizzle-orm';
import { cookies, headers } from 'next/headers';
import Link from 'next/link';
import { notFound, redirect } from 'next/navigation';
import { songOpens } from '@stemroom/shared';
import { songProblem } from '@/features/player/format';
import PhonePlayer from '@/features/player/PhonePlayer';
import SongPlayer from '@/features/player/SongPlayer';
import { en } from '@/i18n/en';
import { activeMemberFromToken, verifyCookie } from '@/server/auth';
import { getDb } from '@/server/db';
import { members } from '@/server/db/schema';
import { getManifest } from '@/server/songs';

export const dynamic = 'force-dynamic';

export default async function SongPage({ params, searchParams }: { params: Promise<{ slug: string }>; searchParams: Promise<{ mixer?: string }> }) {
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
  if (!songOpens(manifest.status)) {
    const t = en.setlist;
    const error = manifest.status === 'error';
    return (
      <main className="workspace flex flex-col items-start gap-4">
        <span className="song-status" data-status={manifest.status}>{t.statusName[manifest.status]}</span>
        <h1 className="page-title">{manifest.title}</h1>
        <div role={error ? 'alert' : undefined} className="flex flex-col gap-1">
          <h2 className="section-title">{error ? t.errorTitle : t.offlineTitle}</h2>
          <p className="text-fg-muted">{error ? t.errorText : t.offlineText}</p>
          <p className={error ? 'text-danger' : ''}>{songProblem(manifest)}</p>
        </div>
        <Link href="/" className="btn">{t.back}</Link>
      </main>
    );
  }
  const band = all.map((m) => ({ id: m.id, name: m.name, shortName: m.short_name, color: m.color, isActive: m.is_active }));
  // PH-1: phones, not tablets. From the user agent, so the server sends the right page and a rotation does not change it.
  const phone = /iPhone|Android.+Mobile/.test((await headers()).get('user-agent') ?? '');
  const playable = manifest.practice.some((m) => manifest.tracks.some((x) => x.slot === m.without));
  const practice = phone && playable;
  if (practice && !(await searchParams).mixer) {
    return <PhonePlayer manifest={manifest} memberRoles={member.roles} members={band} memberId={member.id} isAdmin={!!admin} />;
  }
  return (
    <SongPlayer
      manifest={manifest}
      memberRoles={member.roles}
      memberShortName={member.short_name}
      members={band}
      memberId={member.id}
      isAdmin={!!admin}
      practiceView={practice}
    />
  );
}
