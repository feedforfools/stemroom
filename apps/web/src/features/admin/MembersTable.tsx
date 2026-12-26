'use client';

import { MemberInput, MemberPatch, MemberRole } from '@stemroom/shared';
import type { InstrumentRole, Member } from '@stemroom/shared';
import { useRouter } from 'next/navigation';
import { type FormEvent, useState } from 'react';
import { en } from '@/i18n/en';
import { zodMessage } from './logic.ts';
import { btn, checkLabel, colorInput, errorText, field, type Note, NoteView, primary } from './ui.tsx';
import { useWrite } from './useWrite.ts';

const t = en.admin.membersPage;
const ROLES = MemberRole.options;
const canonical = (roles: readonly InstrumentRole[]) => ROLES.filter((r) => roles.includes(r));

function RoleBoxes({ roles, label, onChange }: { roles: InstrumentRole[]; label: string; onChange: (r: MemberRole[]) => void }) {
  return (
    <div role="group" aria-label={label} className="roles">
      {ROLES.map((r) => (
        <label key={r} className={checkLabel}>
          <input
            type="checkbox"
            className="accent-[var(--accent)]"
            checked={roles.includes(r)}
            onChange={(e) => onChange(canonical(e.target.checked ? [...roles, r] : roles.filter((x) => x !== r)))}
          />
          {en.roles[r]}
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
  if (draft.roles.join() !== saved.roles.join()) patch.roles = canonical(draft.roles);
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
    <li className="member-row" data-inactive={!saved.isActive || undefined}>
      <label>
        <span className="label">{t.name}</span>
        <input aria-label={t.nameLabel(who)} value={draft.name} onChange={(e) => edit({ name: e.target.value })} className={field} />
      </label>
      <label>
        <span className="label">{t.shortName}</span>
        <input aria-label={t.shortNameLabel(who)} value={draft.shortName} maxLength={12} onChange={(e) => edit({ shortName: e.target.value })} className={field} />
      </label>
      <label>
        <span className="label">{t.color}</span>
        <input type="color" aria-label={t.colorLabel(who)} value={draft.color} onChange={(e) => edit({ color: e.target.value })} className={colorInput} />
      </label>
      <RoleBoxes roles={draft.roles} label={t.rolesLabel(who)} onChange={(roles) => edit({ roles })} />
      <label className={checkLabel}>
        <input
          type="checkbox"
          className="accent-[var(--accent)]"
          aria-label={t.activeLabel(who)}
          checked={draft.isActive}
          onChange={(e) => edit({ isActive: e.target.checked })}
        />
        {draft.isActive ? t.active : t.inactive}
      </label>
      <div className="row-save">
        <NoteView note={note} />
        <button type="button" aria-label={t.saveLabel(who)} disabled={!dirty || busy} onClick={save} className={dirty ? primary : btn}>
          {en.admin.save}
        </button>
      </div>
    </li>
  );
}

function AddMember() {
  const router = useRouter();
  const write = useWrite();
  const [name, setName] = useState('');
  const [shortName, setShortName] = useState('');
  const [color, setColor] = useState('#38bdf8');
  const [roles, setRoles] = useState<MemberRole[]>([]);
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
    <form onSubmit={submit} className="admin-section">
      <h2 className="section-title">{t.addTitle}</h2>
      <div className="member-row add-member">
        <label>
          {t.name}
          <input value={name} onChange={(e) => setName(e.target.value)} className={field} />
        </label>
        <label>
          {t.shortName}
          <input value={shortName} maxLength={12} onChange={(e) => setShortName(e.target.value)} className={field} />
        </label>
        <label>
          {t.color}
          <input
            type="color"
            value={color}
            onChange={(e) => setColor(e.target.value)}
            className={colorInput}
          />
        </label>
        <RoleBoxes roles={roles} label={t.roles} onChange={setRoles} />
        <button type="submit" disabled={busy} className={primary}>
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
    <>
      {members.length > 0 && (
        <section className="admin-section">
          <div className="member-row member-head label" aria-hidden>
            <span>{t.name}</span><span>{t.shortName}</span><span>{t.color}</span><span>{t.roles}</span>
          </div>
          <ul>
            {members.map((m) => <MemberRow key={m.id} member={m} />)}
          </ul>
        </section>
      )}
      <AddMember />
    </>
  );
}
