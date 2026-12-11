'use client';

import { useEffect, useRef, useState } from 'react';
import type { Engine } from '@stemroom/engine';
import { en } from '@/i18n/en';
import Icon from '../ui/Icon.tsx';
import { saveBlob } from './download.ts';
import { useModal } from './Sheet.tsx';
import type { Region } from './timeline.ts';

const t = en.player;

function MixForm({
  engine,
  canRender,
  defaultClick,
  loop,
  fileName,
  onClose,
}: {
  engine: Engine;
  canRender: boolean;
  defaultClick: boolean;
  loop: Region | null;
  fileName: string;
  onClose: () => void;
}) {
  const [includeClick, setIncludeClick] = useState(defaultClick);
  const [range, setRange] = useState<'song' | 'loop'>('song');
  const [busy, setBusy] = useState(false);
  const [pct, setPct] = useState<number | null>(null); // null until the first progress callback
  const [failed, setFailed] = useState(false);
  const abort = useRef<AbortController | null>(null);
  useEffect(() => () => abort.current?.abort(), []); // closing (also with Escape) cancels a running render

  const render = async () => {
    const ac = new AbortController();
    abort.current = ac;
    setBusy(true);
    setFailed(false);
    setPct(null);
    try {
      const blob = await engine.renderMix({
        includeClick,
        range: range === 'loop' && loop ? loop : undefined,
        signal: ac.signal,
        onProgress: setPct,
      });
      saveBlob(blob, fileName);
      onClose();
    } catch {
      if (!ac.signal.aborted) setFailed(true);
    } finally {
      setBusy(false);
    }
  };

  return (
    <form
      className="flex flex-col gap-4"
      onSubmit={(e) => {
        e.preventDefault();
        void render();
      }}
    >
      <h2 className="text-[15px] font-semibold">{t.mixDialogTitle}</h2>
      <label className="flex min-h-9 items-center gap-2 text-[13px] pointer-coarse:min-h-11">
        <input type="checkbox" className="h-4 w-4 accent-[var(--accent)]" checked={includeClick} disabled={busy} onChange={(e) => setIncludeClick(e.target.checked)} />
        {t.includeClick}
      </label>
      <fieldset className="flex flex-col" disabled={busy}>
        <legend className="label mb-1">{t.range}</legend>
        <label className="flex min-h-9 items-center gap-2 text-[13px] pointer-coarse:min-h-11">
          <input type="radio" name="range" className="h-4 w-4 accent-[var(--accent)]" checked={range === 'song'} onChange={() => setRange('song')} />
          {t.wholeSong}
        </label>
        <label className="flex min-h-9 items-center gap-2 text-[13px] pointer-coarse:min-h-11">
          <input type="radio" name="range" className="h-4 w-4 accent-[var(--accent)]" checked={range === 'loop'} disabled={!loop} onChange={() => setRange('loop')} />
          {t.loopRegion}
        </label>
      </fieldset>
      {busy && <progress aria-label={t.rendering} className="h-1.5 w-full appearance-none overflow-hidden rounded-full [&::-webkit-progress-bar]:bg-surface-3 [&::-webkit-progress-value]:bg-accent [&::-moz-progress-bar]:bg-accent" max={1} value={pct ?? undefined} />}
      {failed && (
        <p role="alert" className="text-[13px] text-danger">
          {t.renderFailed}
        </p>
      )}
      <div className="flex justify-end gap-2">
        <button type="button" className="btn-ghost" onClick={onClose}>
          {t.cancel}
        </button>
        <button type="submit" className="btn-primary" disabled={!canRender || busy}>
          <Icon name="download" size={14} />
          {t.render}
        </button>
      </div>
    </form>
  );
}

// DL-2..DL-4. The form is mounted only while open, so every open starts from the defaults.
export default function MixDialog({ open, onClose, ...rest }: { open: boolean; onClose: () => void } & Omit<Parameters<typeof MixForm>[0], 'onClose'>) {
  const ref = useModal(open);
  return (
    <dialog ref={ref} aria-label={t.mixDialogTitle} onClose={onClose} className="panel m-auto w-[min(92vw,420px)] p-5 text-fg shadow-2xl backdrop:bg-black/60 backdrop:backdrop-blur-sm">
      {open && <MixForm {...rest} onClose={onClose} />}
    </dialog>
  );
}
