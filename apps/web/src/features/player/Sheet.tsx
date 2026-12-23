'use client';

import { useEffect, useRef } from 'react';
import type { ReactNode } from 'react';
import { en } from '@/i18n/en';
import Icon from '../ui/Icon.tsx';

const t = en.player;

// A native modal <dialog>: Escape closes it and focus moves inside on open.
export function useModal(open: boolean) {
  const ref = useRef<HTMLDialogElement>(null);
  useEffect(() => {
    const d = ref.current;
    if (!d) return;
    if (open && !d.open) d.showModal();
    else if (!open && d.open) d.close();
  }, [open]);
  return ref;
}

const BOX = {
  bottom: 'fixed inset-x-0 bottom-0 top-auto m-0 max-h-[80vh] w-full max-w-none rounded-t-2xl md:inset-0 md:m-auto md:w-60 md:rounded-md md:border border-t border-line-strong bg-surface shadow-[0_-8px_32px_rgb(0_0_0/0.5)]',
  full: 'fixed inset-0 m-0 h-full max-h-none w-full max-w-none border-0 bg-bg',
} as const;

// Phone sheets (plan section 10). Children are mounted only while open.
export default function Sheet({
  open,
  onClose,
  label,
  variant,
  children,
}: {
  open: boolean;
  onClose: () => void;
  label: string;
  variant: 'bottom' | 'full';
  children: ReactNode;
}) {
  const ref = useModal(open);
  return (
    <dialog
      ref={ref}
      aria-label={label}
      onClose={onClose}
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose(); // backdrop
      }}
      className={`${BOX[variant]} overflow-y-auto p-0 text-fg backdrop:bg-black/60 backdrop:backdrop-blur-sm`}
    >
      {open && (
        <div className="flex min-h-full flex-col">
          {variant === 'bottom' && <div aria-hidden className="mx-auto mt-2 h-1 w-9 shrink-0 rounded-full bg-line-strong" />}
          <div className="flex h-12 shrink-0 items-center justify-between gap-2 px-3">
            <h2 className="min-w-0 truncate text-[13px] font-semibold">{label}</h2>
            <button type="button" aria-label={t.close} className="btn-icon" onClick={onClose}>
              <Icon name="close" />
            </button>
          </div>
          {children}
        </div>
      )}
    </dialog>
  );
}
