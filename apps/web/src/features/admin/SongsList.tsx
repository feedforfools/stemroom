'use client';

import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useRef, useState } from 'react';
import { en } from '@/i18n/en';
import type { AdminSongRow } from '@/server/admin';
import { moveItem } from './logic.ts';
import { btn, errorText } from './ui.tsx';
import { useWrite } from './useWrite.ts';

const t = en.admin.songsPage;

export default function SongsList({ active: initial, archived }: { active: AdminSongRow[]; archived: AdminSongRow[] }) {
  const router = useRouter();
  const write = useWrite();
  const [active, setActive] = useState(initial);
  const [error, setError] = useState<string | null>(null);
  const [busyId, setBusyId] = useState<string | null>(null);
  const [over, setOver] = useState<number | null>(null);
  const dragFrom = useRef<number | null>(null);

  async function move(from: number, to: number) {
    if (from === to || to < 0 || to >= active.length) return;
    const prev = active;
    const next = moveItem(prev, from, to);
    setActive(next);
    setError(null);
    const r = await write('PUT', '/api/admin/setlist', { songIds: next.map((s) => s.id) });
    if (!r.ok) {
      setActive(prev);
      setError(r.error);
    }
  }

  async function setArchived(s: AdminSongRow, isArchived: boolean) {
    setBusyId(s.id);
    setError(null);
    const r = await write('PATCH', `/api/admin/songs/${s.id}`, { isArchived });
    setBusyId(null);
    if (r.ok) router.refresh(); // the page re-keys this list from the server order
    else setError(r.error);
  }

  const title = (s: AdminSongRow) => (
    <div className="min-w-0 flex-1">
      <Link href={`/admin/songs/${s.id}`} className="font-medium underline-offset-2 hover:underline">
        {s.title}
      </Link>
      <div className="truncate text-sm text-fg-muted">{s.artist ?? t.noArtist}</div>
    </div>
  );

  return (
    <div className="flex flex-col gap-8">
      {error && (
        <p role="alert" className={errorText}>
          {error}
        </p>
      )}
      <section aria-labelledby="setlist-h" className="flex flex-col gap-2">
        <h2 id="setlist-h" className="text-lg font-semibold">
          {t.setlist}
        </h2>
        {active.length === 0 && <p className="text-fg-muted">{t.emptySetlist}</p>}
        <ol className="flex flex-col gap-2">
          {active.map((s, i) => (
            <li
              key={s.id}
              draggable
              onDragStart={(e) => {
                dragFrom.current = i;
                e.dataTransfer.effectAllowed = 'move';
                e.dataTransfer.setData('text/plain', s.id); // Firefox needs data to start a drag
              }}
              onDragOver={(e) => e.preventDefault()}
              onDragEnter={() => setOver(i)}
              onDragEnd={() => {
                dragFrom.current = null;
                setOver(null);
              }}
              onDrop={(e) => {
                e.preventDefault();
                const from = dragFrom.current;
                dragFrom.current = null;
                setOver(null);
                if (from !== null) void move(from, i);
              }}
              className={`flex cursor-grab flex-wrap items-center gap-2 rounded-md border bg-surface p-2 ${over === i ? 'border-fg' : 'border-line'}`}
            >
              <span className="w-8 text-center text-sm text-fg-muted">{i + 1}</span>
              {title(s)}
              <button type="button" className={btn} aria-label={t.moveUp(s.title)} disabled={i === 0} onClick={() => move(i, i - 1)}>
                {'↑'}
              </button>
              <button
                type="button"
                className={btn}
                aria-label={t.moveDown(s.title)}
                disabled={i === active.length - 1}
                onClick={() => move(i, i + 1)}
              >
                {'↓'}
              </button>
              <button type="button" className={btn} aria-label={t.archiveLabel(s.title)} disabled={busyId === s.id} onClick={() => setArchived(s, true)}>
                {t.archive}
              </button>
            </li>
          ))}
        </ol>
      </section>
      <section aria-labelledby="archived-h" className="flex flex-col gap-2">
        <h2 id="archived-h" className="text-lg font-semibold">
          {t.archivedTitle}
        </h2>
        {archived.length === 0 && <p className="text-fg-muted">{t.emptyArchived}</p>}
        <ul className="flex flex-col gap-2">
          {archived.map((s) => (
            <li key={s.id} className="flex flex-wrap items-center gap-2 rounded-md border border-line p-2 opacity-70">
              {title(s)}
              <button type="button" className={btn} aria-label={t.unarchiveLabel(s.title)} disabled={busyId === s.id} onClick={() => setArchived(s, false)}>
                {t.unarchive}
              </button>
            </li>
          ))}
        </ul>
      </section>
    </div>
  );
}
