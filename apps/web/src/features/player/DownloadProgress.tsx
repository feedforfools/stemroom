import { en } from '@/i18n/en';

const t = en.player;

// Progress with Cancel while a download runs, or the message of the last one that failed.
export default function DownloadProgress({ text, pct, failed, onCancel }: { text: string; pct: number | null; failed: boolean; onCancel: () => void }) {
  if (pct === null) return failed && <p role="alert" className="rounded-md bg-danger/15 px-3 py-1.5 text-[13px]">{t.downloadFailed}</p>;
  return (
    <div className="flex items-center gap-3 rounded-md bg-surface-2 px-3 py-1.5 text-[13px]">
      <span className="min-w-0 truncate tabular-nums">{text}</span>
      <progress aria-label={t.downloadMenu} className="h-1.5 min-w-0 flex-1 appearance-none overflow-hidden rounded-full [&::-webkit-progress-bar]:bg-surface-3 [&::-webkit-progress-value]:bg-accent [&::-moz-progress-bar]:bg-accent" max={100} value={pct} />
      <button type="button" className="btn" onClick={onCancel}>
        {t.cancel}
      </button>
    </div>
  );
}
