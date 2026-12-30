'use client';

import { useId, useRef, useState } from 'react';
import type { ToggleEvent } from 'react';
import { en } from '@/i18n/en';
import Icon from '../ui/Icon.tsx';
import { fileSize, STEM_FORMATS } from './download.ts';
import type { StemFormat, StemSizes } from './download.ts';
import { formatBytes } from './format.ts';

const t = en.player;
export const item = 'flex min-h-9 w-full items-center justify-between gap-3 rounded-[3px] px-2 text-left text-[13px] enabled:hover:bg-surface-2 disabled:opacity-40 pointer-coarse:min-h-11';

export const menuBox = 'panel fixed inset-auto m-0 w-[min(320px,calc(100vw-16px))] overflow-y-auto p-1.5 text-fg shadow-2xl';

/** Opens the menu under its button, or above it when there is more room, with the right edges in line where the screen has room for that. */
export function placeMenu(e: ToggleEvent<HTMLElement>, button: HTMLElement | null) {
  const r = button?.getBoundingClientRect();
  if (e.newState !== 'open' || !r) return;
  const page = document.documentElement.clientWidth;
  const below = window.innerHeight - r.bottom;
  const up = below < 320 && r.top > below;
  Object.assign(e.currentTarget.style, {
    top: up ? 'auto' : `${r.bottom + 6}px`,
    bottom: up ? `${below + r.height + 6}px` : 'auto',
    right: `${Math.max(8, Math.min(page - r.right, page - 8 - Math.min(320, page - 16)))}px`,
    maxHeight: `${(up ? r.top : below) - 14}px`,
  });
}

export type DownloadMenuProps<Id extends string> = {
  items: ({ id: Id; name: string } & StemSizes)[]; // the stems of a song, or the songs of the setlist
  text: { button: string; heading: string; all: string; noLossless: string; someLossless: string };
  busy: boolean; // one download at a time
  onMix?: () => void; // DL-2
  onPick: (format: StemFormat, id: Id | null) => void; // null = all (DL-5, DL-7)
};

// A native popover: Escape and a click outside close it.
export default function DownloadMenu<Id extends string>({ items, text, busy, onMix, onPick }: DownloadMenuProps<Id>) {
  const id = useId();
  const button = useRef<HTMLButtonElement>(null);
  const menu = useRef<HTMLDivElement>(null);
  const [format, setFormat] = useState<StemFormat>('m4a');
  const sizes = items.map((x) => fileSize(x, format));
  const total = sizes.reduce<number | null>((n, s) => (n === null || s === null ? null : n + s), 0);
  const withFlac = items.filter((x) => x.flacBytes !== null).length;
  const hint = { m4a: t.m4aHint, wav: t.wavHint, flac: t.flacHint }[format];
  const run = (fn: () => void) => {
    menu.current?.hidePopover();
    fn();
  };

  return (
    <>
      <button ref={button} type="button" className="btn px-2" popoverTarget={id} aria-label={text.button} title={text.button}>
        <Icon name="download" size={18} />
        <span className={onMix ? 'hidden xl:inline' : ''}>{text.button}</span>
        <Icon name="chevronRight" size={12} className="rotate-90" />
      </button>
      <div
        ref={menu}
        id={id}
        popover="auto"
        role="group"
        aria-label={text.button}
        className={menuBox}
        onBeforeToggle={(e) => placeMenu(e, button.current)}
      >
        {onMix && <button type="button" className={`${item} py-1.5`} onClick={() => run(onMix)}>
          <div>
            <div className="font-semibold">{t.myMix}</div>
            <div className="text-xs text-fg-muted">{t.myMixHint}</div>
          </div>
          <span className="font-mono text-xs text-fg-muted">WAV</span>
        </button>}
        <fieldset className={onMix ? 'mt-1.5 border-t border-line pt-2' : 'pt-1'}>
          <legend className="sr-only">{t.stemFormat}</legend>
          <div className="flex items-center justify-between gap-2 px-2">
            <div className="label">{text.heading}</div>
            <div className="flex rounded-[3px] border border-line-strong p-0.5">
              {STEM_FORMATS.map((f) => (
                <label key={f} className="flex h-6 cursor-pointer items-center rounded-[2px] px-2.5 font-mono text-xs text-fg-muted has-checked:bg-surface-3 has-checked:text-fg has-disabled:cursor-default has-disabled:opacity-40 has-focus-visible:outline-2 has-focus-visible:outline-accent pointer-coarse:h-10 pointer-coarse:px-4">
                  <input type="radio" name={id} className="sr-only" checked={format === f} disabled={f !== 'm4a' && withFlac === 0} onChange={() => setFormat(f)} />
                  {f.toUpperCase()}
                </label>
              ))}
            </div>
          </div>
          <p className="px-2 pt-1 pb-1.5 text-xs text-fg-muted">
            {withFlac === 0 ? text.noLossless : format !== 'm4a' && withFlac < items.length ? text.someLossless : hint}
          </p>
        </fieldset>
        <button type="button" className={`${item} font-semibold`} disabled={busy || total === null} onClick={() => run(() => onPick(format, null))}>
          {text.all}
          <span className="font-mono text-xs font-normal text-fg-muted">{total === null ? '–' : formatBytes(total)}</span>
        </button>
        {items.map((x, i) => {
          const size = sizes[i] ?? null;
          return (
            <button key={x.id} type="button" className={item} disabled={busy || size === null} onClick={() => run(() => onPick(format, x.id))}>
              <div className="min-w-0 truncate">{x.name}</div>
              <span className="shrink-0 font-mono text-xs text-fg-muted">{size === null ? '–' : formatBytes(size)}</span>
            </button>
          );
        })}
      </div>
    </>
  );
}
