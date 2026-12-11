'use client';

import { type FormEvent, useState } from 'react';
import { SongPatch } from '@stemroom/shared';
import { en } from '@/i18n/en';
import { zodMessage } from './logic.ts';
import { btn, field, type Note, NoteView, primary } from './ui.tsx';
import { useWrite } from './useWrite.ts';

const t = en.admin.song;
type Meta = { title: string; artist: string | null; key: string | null; notes: string | null };

export default function SongMeta({ id, meta }: { id: string; meta: Meta }) {
  const write = useWrite();
  const [saved, setSaved] = useState(meta);
  const [title, setTitle] = useState(meta.title);
  const [artist, setArtist] = useState(meta.artist ?? '');
  const [key, setKey] = useState(meta.key ?? '');
  const [notes, setNotes] = useState(meta.notes ?? '');
  const [note, setNote] = useState<Note>({});
  const [busy, setBusy] = useState(false);

  const orNull = (s: string) => (s.trim() === '' ? null : s);
  const patch: SongPatch = {};
  if (title !== saved.title) patch.title = title;
  if (orNull(artist) !== saved.artist) patch.artist = orNull(artist);
  if (orNull(key) !== saved.key) patch.key = orNull(key);
  if (orNull(notes) !== saved.notes) patch.notes = orNull(notes);
  const dirty = Object.keys(patch).length > 0;
  const edit = (set: (v: string) => void) => (e: { target: { value: string } }) => {
    set(e.target.value);
    setNote({});
  };

  async function submit(e: FormEvent) {
    e.preventDefault();
    const parsed = SongPatch.safeParse(patch);
    if (!parsed.success) return setNote({ error: zodMessage(parsed.error) });
    setBusy(true);
    const r = await write('PATCH', `/api/admin/songs/${id}`, parsed.data);
    setBusy(false);
    if (!r.ok) return setNote({ error: r.error });
    const s = r.data as Meta;
    setSaved({ title: s.title, artist: s.artist, key: s.key, notes: s.notes });
    setNote({ saved: true });
  }

  return (
    <form onSubmit={submit} className="panel flex flex-col gap-3 p-4">
      <h2 className="text-[15px] font-semibold">{t.metadata}</h2>
      <label className="flex flex-col gap-1 text-[13px] text-fg-muted">
        {t.title}
        <input required value={title} onChange={edit(setTitle)} className={`${field} max-w-xl`} />
      </label>
      <label className="flex flex-col gap-1 text-[13px] text-fg-muted">
        {t.artist}
        <input value={artist} onChange={edit(setArtist)} className={`${field} max-w-xl`} />
      </label>
      <label className="flex flex-col gap-1 text-[13px] text-fg-muted">
        {t.key}
        <input value={key} onChange={edit(setKey)} className={`${field} w-32`} />
      </label>
      <label className="flex flex-col gap-1 text-[13px] text-fg-muted">
        {t.notes}
        <textarea
          rows={4}
          value={notes}
          onChange={edit(setNotes)}
          className={`${field} h-auto max-w-xl py-2 leading-snug`}
        />
      </label>
      <div className="flex items-center gap-3">
        <button type="submit" disabled={!dirty || busy} className={dirty ? primary : btn}>
          {en.admin.save}
        </button>
        <NoteView note={note} />
      </div>
    </form>
  );
}
