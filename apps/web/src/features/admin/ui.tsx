import { en } from '@/i18n/en';

// Thin aliases of the shared utilities in globals.css.
export const btn = 'btn';
export const ghost = 'btn-ghost';
export const primary = 'btn-primary';
export const field = 'field';
export const checkLabel = 'inline-flex min-h-8 items-center gap-1.5 pr-2 text-[13px] capitalize pointer-coarse:min-h-11';
export const errorText = 'text-[13px] text-danger';
export const colorInput = 'h-9 w-12 rounded-[3px] border border-line-strong bg-surface p-1 pointer-coarse:h-11 pointer-coarse:w-14';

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
    <span role="status" className="text-[13px] text-play">
      {note.saved ? en.admin.saved : ''}
    </span>
  );
}
