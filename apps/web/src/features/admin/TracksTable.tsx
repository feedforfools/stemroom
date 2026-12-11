'use client';

import { InstrumentRole, TrackPatch } from '@stemroom/shared';
import { useState } from 'react';
import { en } from '@/i18n/en';
import type { AdminTrack } from '@/server/admin';
import { formatBytes, formatDate, formatTrackDuration, moveItem, toNumber, zodMessage } from './logic.ts';
import Icon from '../ui/Icon.tsx';
import { btn, colorInput, errorText, field, type Note, NoteView, primary } from './ui.tsx';
import { useWrite } from './useWrite.ts';

const t = en.admin.tracks;
const panText = (pan: number) => String(+(pan * 100).toFixed(2)); // schema -1..1 -> UI -100..100

function TrackRow({
  track,
  position,
  count,
  onMove,
  busy: moving,
}: {
  track: AdminTrack;
  position: number;
  count: number;
  onMove: (dir: -1 | 1) => void;
  busy: boolean;
}) {
  const write = useWrite();
  const [saved, setSaved] = useState(track);
  const [name, setName] = useState(track.displayName);
  const [role, setRole] = useState(track.role);
  const [color, setColor] = useState(track.color);
  const [gain, setGain] = useState(String(track.defaultGainDb));
  const [pan, setPan] = useState(panText(track.defaultPan));
  const [note, setNote] = useState<Note>({});
  const [busy, setBusy] = useState(false);
  const clear = <T,>(set: (v: T) => void) => (v: T) => {
    set(v);
    setNote({});
  };

  const patch: TrackPatch = {};
  if (name !== saved.displayName) patch.displayName = name;
  if (role !== saved.role) patch.role = role;
  if (color !== saved.color) patch.color = color;
  if (toNumber(gain) !== saved.defaultGainDb) patch.defaultGainDb = toNumber(gain);
  if (!(Math.abs(toNumber(pan) / 100 - saved.defaultPan) <= 1e-4)) patch.defaultPan = toNumber(pan) / 100;
  const dirty = Object.keys(patch).length > 0;

  async function save() {
    const parsed = TrackPatch.safeParse(patch);
    if (!parsed.success) return setNote({ error: zodMessage(parsed.error) });
    setBusy(true);
    const r = await write('PATCH', `/api/admin/tracks/${track.id}`, parsed.data);
    setBusy(false);
    if (!r.ok) return setNote({ error: r.error });
    const next = r.data as AdminTrack;
    setSaved({ ...saved, ...next });
    setNote({ saved: true });
  }

  const who = saved.displayName;
  return (
    <tr className="border-t border-line">
      <td className="p-2">
        <div className="flex gap-1">
          <button type="button" className="btn-icon" aria-label={t.moveUp(who)} disabled={moving || position === 0} onClick={() => onMove(-1)}>
            <Icon name="chevronRight" className="-rotate-90" />
          </button>
          <button type="button" className="btn-icon" aria-label={t.moveDown(who)} disabled={moving || position === count - 1} onClick={() => onMove(1)}>
            <Icon name="chevronRight" className="rotate-90" />
          </button>
        </div>
      </td>
      <td className="p-2">
        <input aria-label={t.nameLabel(who)} value={name} onChange={(e) => clear(setName)(e.target.value)} className={`${field} w-40`} />
      </td>
      <td className="p-2">
        <select aria-label={t.roleLabel(who)} value={role} onChange={(e) => clear(setRole)(e.target.value as InstrumentRole)} className={`${field} capitalize`}>
          {InstrumentRole.options.map((r) => (
            <option key={r} value={r}>
              {r}
            </option>
          ))}
        </select>
      </td>
      <td className="p-2">
        <input
          type="color"
          aria-label={t.colorLabel(who)}
          value={color}
          onChange={(e) => clear(setColor)(e.target.value)}
          className={colorInput}
        />
      </td>
      <td className="p-2">
        <input
          type="number"
          step={0.5}
          min={-60}
          max={6}
          aria-label={t.gainLabel(who)}
          value={gain}
          onChange={(e) => clear(setGain)(e.target.value)}
          className={`${field} w-24`}
        />
      </td>
      <td className="p-2">
        <input
          type="number"
          step={1}
          min={-100}
          max={100}
          aria-label={t.panLabel(who)}
          value={pan}
          onChange={(e) => clear(setPan)(e.target.value)}
          className={`${field} w-24`}
        />
      </td>
      <td className="p-2 font-mono text-[11px] whitespace-nowrap text-fg-muted tabular-nums">{formatBytes(saved.bytes)}</td>
      <td className="p-2 font-mono text-[11px] text-fg-muted tabular-nums">{saved.channels}</td>
      <td className="p-2 font-mono text-[11px] whitespace-nowrap text-fg-muted tabular-nums">{formatTrackDuration(saved.durationSec)}</td>
      <td className="p-2 font-mono text-[11px] whitespace-nowrap text-fg-muted tabular-nums">{formatDate(saved.importedAt)}</td>
      <td className="p-2 font-mono text-[11px] text-fg-muted">
        <span title={saved.contentHash}>{saved.contentHash.slice(0, 12)}</span>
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

export default function TracksTable({ tracks }: { tracks: AdminTrack[] }) {
  const write = useWrite();
  const [list, setList] = useState(tracks);
  const [error, setError] = useState<string | null>(null);
  const [moving, setMoving] = useState(false);

  // AD-3: swap the `position` of two neighbours, optimistic, rolled back on failure.
  async function move(i: number, dir: -1 | 1) {
    const a = list[i];
    const b = list[i + dir];
    if (!a || !b) return;
    const prev = list;
    setList(
      moveItem(list, i, i + dir).map((x) => (x.id === a.id ? { ...x, position: b.position } : x.id === b.id ? { ...x, position: a.position } : x)),
    );
    setError(null);
    setMoving(true);
    const rs = await Promise.all([
      write('PATCH', `/api/admin/tracks/${a.id}`, { position: b.position }),
      write('PATCH', `/api/admin/tracks/${b.id}`, { position: a.position }),
    ]);
    setMoving(false);
    const failed = rs.find((r) => !r.ok);
    if (failed && !failed.ok) {
      setList(prev);
      setError(failed.error);
    }
  }

  return (
    <section aria-labelledby="tracks-h" className="panel flex flex-col gap-2 p-4">
      <h2 id="tracks-h" className="text-[15px] font-semibold">
        {t.title}
      </h2>
      {error && (
        <p role="alert" className={errorText}>
          {error}
        </p>
      )}
      {list.length === 0 ? (
        <p className="text-[13px] text-fg-muted">{t.empty}</p>
      ) : (
        <div className="overflow-x-auto">
          <table className="w-full text-left text-[13px]">
            <thead>
              <tr>
                {[t.order, t.name, t.role, t.color, t.gain, t.pan, t.size, t.channels, t.duration, t.imported, t.hash].map((h) => (
                  <th key={h} className="label px-2 py-2 text-left">
                    {h}
                  </th>
                ))}
                <th className="px-2 py-2">
                  <span className="sr-only">{en.admin.save}</span>
                </th>
              </tr>
            </thead>
            <tbody>
              {list.map((x, i) => (
                <TrackRow key={x.id} track={x} position={i} count={list.length} busy={moving} onMove={(dir) => move(i, dir)} />
              ))}
            </tbody>
          </table>
        </div>
      )}
    </section>
  );
}
