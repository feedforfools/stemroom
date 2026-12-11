'use client';

import { useEffect, useRef, useState } from 'react';
import type { Engine } from '@stemroom/engine';
import { en } from '@/i18n/en';
import { saveBlob } from './download.ts';
import { btn } from './Transport.tsx';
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
      className="flex flex-col gap-3"
      onSubmit={(e) => {
        e.preventDefault();
        void render();
      }}
    >
      <h2 className="text-lg font-semibold">{t.mixDialogTitle}</h2>
      <label className="flex min-h-11 items-center gap-2">
        <input type="checkbox" className="h-5 w-5" checked={includeClick} disabled={busy} onChange={(e) => setIncludeClick(e.target.checked)} />
        {t.includeClick}
      </label>
      <fieldset className="flex flex-col" disabled={busy}>
        <legend className="text-sm text-fg-muted">{t.range}</legend>
        <label className="flex min-h-11 items-center gap-2">
          <input type="radio" name="range" className="h-5 w-5" checked={range === 'song'} onChange={() => setRange('song')} />
          {t.wholeSong}
        </label>
        <label className="flex min-h-11 items-center gap-2">
          <input type="radio" name="range" className="h-5 w-5" checked={range === 'loop'} disabled={!loop} onChange={() => setRange('loop')} />
          {t.loopRegion}
        </label>
      </fieldset>
      {busy && <progress aria-label={t.rendering} className="w-full" max={1} value={pct ?? undefined} />}
      {failed && (
        <p role="alert" className="text-sm text-red-400">
          {t.renderFailed}
        </p>
      )}
      <div className="flex justify-end gap-2">
        <button type="button" className={btn} onClick={onClose}>
          {t.cancel}
        </button>
        <button type="submit" className={btn} disabled={!canRender || busy}>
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
    <dialog ref={ref} aria-label={t.mixDialogTitle} onClose={onClose} className="m-auto w-[min(26rem,calc(100%-2rem))] rounded-lg border border-line bg-surface p-4 text-fg backdrop:bg-black/60">
      {open && <MixForm {...rest} onClose={onClose} />}
    </dialog>
  );
}
