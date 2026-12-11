'use client';

import { useEffect, useRef } from 'react';
import type { ReactNode } from 'react';
import { en } from '@/i18n/en';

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
  bottom: 'fixed inset-x-0 bottom-0 top-auto m-0 max-h-[80vh] w-full max-w-none rounded-t-xl border-t',
  full: 'fixed inset-0 m-0 h-full max-h-none w-full max-w-none border-0',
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
      className={`${BOX[variant]} overflow-y-auto border-line bg-surface p-0 text-fg backdrop:bg-black/60`}
    >
      {open && (
        <div className="flex min-h-full flex-col">
          <div className="flex items-center justify-between gap-2 px-3">
            <h2 className="min-w-0 truncate font-semibold">{label}</h2>
            <button type="button" className="h-11 min-w-11 rounded-md border border-line-strong px-3 text-sm" onClick={onClose}>
              {t.close}
            </button>
          </div>
          {children}
        </div>
      )}
    </dialog>
  );
}
