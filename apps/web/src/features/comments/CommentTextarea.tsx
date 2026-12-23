import { en } from '@/i18n/en';

const t = en.comments;
const MAX = 4000;
const COUNTER_FROM = 3500;

// CM-11: max 4000 characters; Cmd/Ctrl+Enter sends.
export default function CommentTextarea({
  value,
  onChange,
  onSubmit,
  label,
  placeholder,
  disabled,
}: {
  value: string;
  onChange: (v: string) => void;
  onSubmit: () => void;
  label: string;
  placeholder?: string; // set = a compact box that grows with the text
  disabled?: boolean;
}) {
  return (
    <div className="flex flex-col gap-1">
      <textarea
        aria-label={label}
        rows={placeholder ? 1 : 3}
        placeholder={placeholder}
        maxLength={MAX}
        value={value}
        disabled={disabled}
        className={`field h-auto w-full py-2 leading-snug ${placeholder ? '[field-sizing:content]' : ''}`}
        onChange={(e) => onChange(e.target.value)}
        onKeyDown={(e) => {
          if ((e.metaKey || e.ctrlKey) && e.key === 'Enter') {
            e.preventDefault();
            onSubmit();
          }
        }}
      />
      {value.length > COUNTER_FROM && <span className="self-end font-mono text-[11px] text-fg-muted tabular-nums">{t.counter(value.length)}</span>}
    </div>
  );
}
