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
    <li className="track-editor">
      <div className="track-order">
        <span className="font-mono text-xs text-fg-muted">{String(position + 1).padStart(2, '0')}</span>
        <button type="button" className="btn-icon" aria-label={t.moveUp(who)} disabled={moving || position === 0} onClick={() => onMove(-1)}>
          <Icon name="chevronRight" className="-rotate-90" />
        </button>
        <button type="button" className="btn-icon" aria-label={t.moveDown(who)} disabled={moving || position === count - 1} onClick={() => onMove(1)}>
          <Icon name="chevronRight" className="rotate-90" />
        </button>
      </div>
      <label>
        <span className="label">{t.name}</span>
        <input aria-label={t.nameLabel(who)} value={name} onChange={(e) => clear(setName)(e.target.value)} className={field} />
      </label>
      <label>
        <span className="label">{t.role}</span>
        <select aria-label={t.roleLabel(who)} value={role} onChange={(e) => clear(setRole)(e.target.value as InstrumentRole)} className={`${field} capitalize`}>
          {InstrumentRole.options.map((r) => (
            <option key={r} value={r}>
              {r}
            </option>
          ))}
        </select>
      </label>
      <label>
        <span className="label">{t.color}</span>
        <input
          type="color"
          aria-label={t.colorLabel(who)}
          value={color}
          onChange={(e) => clear(setColor)(e.target.value)}
          className={colorInput}
        />
      </label>
      <label>
        <span className="label">{t.gain}</span>
        <input
          type="number"
          step={0.5}
          min={-60}
          max={6}
          aria-label={t.gainLabel(who)}
          value={gain}
          onChange={(e) => clear(setGain)(e.target.value)}
          className={`${field} font-mono`}
        />
      </label>
      <label>
        <span className="label">{t.pan}</span>
        <input
          type="number"
          step={1}
          min={-100}
          max={100}
          aria-label={t.panLabel(who)}
          value={pan}
          onChange={(e) => clear(setPan)(e.target.value)}
          className={`${field} font-mono`}
        />
      </label>
      <div className="row-save">
        <NoteView note={note} />
        <button type="button" aria-label={t.saveLabel(who)} disabled={!dirty || busy} onClick={save} className={dirty ? primary : btn}>
          {en.admin.save}
        </button>
      </div>
      <dl className="file-info">
        <div><dt>{t.size}</dt><dd>{formatBytes(saved.bytes)}</dd></div>
        <div><dt>{t.channels}</dt><dd>{saved.channels}</dd></div>
        <div><dt>{t.duration}</dt><dd>{formatTrackDuration(saved.durationSec)}</dd></div>
        <div><dt>{t.imported}</dt><dd>{formatDate(saved.importedAt)}</dd></div>
        <div><dt>{t.hash}</dt><dd title={saved.contentHash}>{saved.contentHash.slice(0, 12)}</dd></div>
      </dl>
    </li>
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
    <section aria-labelledby="tracks-h" className="admin-section">
      <h2 id="tracks-h" className="section-title">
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
        <div>
          <div className="track-editor track-head label" aria-hidden>
            {[t.order, t.name, t.role, t.color, t.gain, t.pan].map((h) => <span key={h}>{h}</span>)}
          </div>
          <ol>
            {list.map((x, i) => (
              <TrackRow key={x.id} track={x} position={i} count={list.length} busy={moving} onMove={(dir) => move(i, dir)} />
            ))}
          </ol>
        </div>
      )}
    </section>
  );
}
