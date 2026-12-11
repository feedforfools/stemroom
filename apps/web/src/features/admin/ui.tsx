import { en } from '@/i18n/en';

export const btn =
  'inline-flex h-11 min-w-11 items-center justify-center rounded-md border border-line-strong px-3 text-sm font-medium disabled:opacity-40';
export const primary = 'h-11 min-w-11 rounded-md bg-fg px-4 text-sm font-medium text-bg disabled:opacity-40';
export const field = 'h-11 rounded-md border border-line-strong bg-surface px-3 text-base text-fg';
export const checkLabel = 'inline-flex h-11 min-w-11 items-center gap-1.5 pr-2 text-sm capitalize';
export const errorText = 'text-sm text-red-400';

export type Note = { saved?: boolean; error?: string };

export function NoteView({ note }: { note: Note }) {
  if (note.error) {
    return (
      <span role="alert" className={errorText}>
        {note.error}
      </span>
    );
  }
  return (
    <span role="status" className="text-sm text-fg-muted">
      {note.saved ? en.admin.saved : ''}
    </span>
  );
}
