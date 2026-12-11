'use client';

import { InstrumentRole, MemberInput, MemberPatch } from '@stemroom/shared';
import type { Member } from '@stemroom/shared';
import { useRouter } from 'next/navigation';
import { type FormEvent, useState } from 'react';
import { en } from '@/i18n/en';
import { zodMessage } from './logic.ts';
import { btn, checkLabel, colorInput, errorText, field, type Note, NoteView, primary } from './ui.tsx';
import { useWrite } from './useWrite.ts';

const t = en.admin.membersPage;
const ROLES = InstrumentRole.options;
const canonical = (roles: readonly InstrumentRole[]) => ROLES.filter((r) => roles.includes(r));

function RoleBoxes({ roles, label, onChange }: { roles: InstrumentRole[]; label: string; onChange: (r: InstrumentRole[]) => void }) {
  return (
    <div role="group" aria-label={label} className="flex min-w-72 flex-wrap">
      {ROLES.map((r) => (
        <label key={r} className={checkLabel}>
          <input
            type="checkbox"
            className="accent-[var(--accent)]"
            checked={roles.includes(r)}
            onChange={(e) => onChange(canonical(e.target.checked ? [...roles, r] : roles.filter((x) => x !== r)))}
          />
          {r}
        </label>
      ))}
    </div>
  );
}

function MemberRow({ member }: { member: Member }) {
  const write = useWrite();
  const [saved, setSaved] = useState<Member>({ ...member, roles: canonical(member.roles) });
  const [draft, setDraft] = useState<Member>(saved);
  const [note, setNote] = useState<Note>({});
  const [busy, setBusy] = useState(false);
  const edit = (p: Partial<Member>) => {
    setDraft((d) => ({ ...d, ...p }));
    setNote({});
  };

  const patch: MemberPatch = {};
  if (draft.name !== saved.name) patch.name = draft.name;
  if (draft.shortName !== saved.shortName) patch.shortName = draft.shortName;
  if (draft.color !== saved.color) patch.color = draft.color;
  if (draft.roles.join() !== saved.roles.join()) patch.roles = draft.roles;
  if (draft.isActive !== saved.isActive) patch.isActive = draft.isActive;
  const dirty = Object.keys(patch).length > 0;

  async function save() {
    const parsed = MemberPatch.safeParse(patch);
    if (!parsed.success) return setNote({ error: zodMessage(parsed.error) });
    setBusy(true);
    const r = await write('PATCH', `/api/admin/members/${member.id}`, parsed.data);
    setBusy(false);
    if (!r.ok) return setNote({ error: r.error });
    const m = r.data as Member;
    const next = { ...m, roles: canonical(m.roles) };
    setSaved(next);
    setDraft(next);
    setNote({ saved: true });
  }

  const who = saved.name;
  return (
    <tr className={`border-t border-line ${saved.isActive ? '' : 'opacity-60'}`}>
      <td className="p-2">
        <input aria-label={t.nameLabel(who)} value={draft.name} onChange={(e) => edit({ name: e.target.value })} className={`${field} w-40`} />
        {!saved.isActive && <span className="ml-2 text-[11px] text-fg-muted">{t.inactive}</span>}
      </td>
      <td className="p-2">
        <input
          aria-label={t.shortNameLabel(who)}
          value={draft.shortName}
          maxLength={12}
          onChange={(e) => edit({ shortName: e.target.value })}
          className={`${field} w-28`}
        />
      </td>
      <td className="p-2">
        <input
          type="color"
          aria-label={t.colorLabel(who)}
          value={draft.color}
          onChange={(e) => edit({ color: e.target.value })}
          className={colorInput}
        />
      </td>
      <td className="p-2">
        <RoleBoxes roles={draft.roles} label={t.rolesLabel(who)} onChange={(roles) => edit({ roles })} />
      </td>
      <td className="p-2">
        <label className={checkLabel}>
          <input
            type="checkbox"
            className="accent-[var(--accent)]"
            aria-label={t.activeLabel(who)}
            checked={draft.isActive}
            onChange={(e) => edit({ isActive: e.target.checked })}
          />
          {t.active}
        </label>
      </td>
      <td className="p-2">
        <div className="flex items-center gap-2">
          <button type="button" aria-label={t.saveLabel(who)} disabled={!dirty || busy} onClick={save} className={dirty ? primary : btn}>
            {en.admin.save}
          </button>
          <NoteView note={note} />
        </div>
      </td>
    </tr>
  );
}

function AddMember() {
  const router = useRouter();
  const write = useWrite();
  const [name, setName] = useState('');
  const [shortName, setShortName] = useState('');
  const [color, setColor] = useState('#38bdf8');
  const [roles, setRoles] = useState<InstrumentRole[]>([]);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  async function submit(e: FormEvent) {
    e.preventDefault();
    const parsed = MemberInput.safeParse({ name, shortName, color, roles });
    if (!parsed.success) return setError(zodMessage(parsed.error));
    setBusy(true);
    setError(null);
    const r = await write('POST', '/api/admin/members', parsed.data);
    setBusy(false);
    if (!r.ok) return setError(r.error);
    setName('');
    setShortName('');
    setRoles([]);
    router.refresh();
  }

  return (
    <form onSubmit={submit} className="panel flex flex-col gap-3 p-4">
      <h2 className="text-[15px] font-semibold">{t.addTitle}</h2>
      <div className="flex flex-wrap items-end gap-3">
        <label className="flex flex-col gap-1 text-[13px] text-fg-muted">
          {t.name}
          <input value={name} onChange={(e) => setName(e.target.value)} className={`${field} w-40`} />
        </label>
        <label className="flex flex-col gap-1 text-[13px] text-fg-muted">
          {t.shortName}
          <input value={shortName} maxLength={12} onChange={(e) => setShortName(e.target.value)} className={`${field} w-28`} />
        </label>
        <label className="flex flex-col gap-1 text-[13px] text-fg-muted">
          {t.color}
          <input
            type="color"
            value={color}
            onChange={(e) => setColor(e.target.value)}
            className={colorInput}
          />
        </label>
        <RoleBoxes roles={roles} label={t.roles} onChange={setRoles} />
        <button type="submit" disabled={busy} className={btn}>
          {t.add}
        </button>
      </div>
      {error && (
        <p role="alert" className={errorText}>
          {error}
        </p>
      )}
    </form>
  );
}

export default function MembersTable({ members }: { members: Member[] }) {
  return (
    <div className="flex flex-col gap-4">
      <div className="panel overflow-x-auto p-4">
        <table className="w-full text-left text-[13px]">
          <thead>
            <tr>
              <th className="label px-2 py-2 text-left">{t.name}</th>
              <th className="label px-2 py-2 text-left">{t.shortName}</th>
              <th className="label px-2 py-2 text-left">{t.color}</th>
              <th className="label px-2 py-2 text-left">{t.roles}</th>
              <th className="label px-2 py-2 text-left">{t.active}</th>
              <th className="px-2 py-2">
                <span className="sr-only">{en.admin.save}</span>
              </th>
            </tr>
          </thead>
          <tbody>
            {members.map((m) => (
              <MemberRow key={m.id} member={m} />
            ))}
          </tbody>
        </table>
      </div>
      <AddMember />
    </div>
  );
}
