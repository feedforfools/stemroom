import { linkify } from './logic.ts';

// CM-11: plain text with line breaks and links. Never HTML.
export default function CommentText({ text }: { text: string }) {
  return (
    <p className="whitespace-pre-wrap break-words text-[13px]">
      {linkify(text).map((p, i) =>
        'href' in p ? (
          <a key={i} href={p.href} target="_blank" rel="noopener noreferrer" className="break-all text-accent underline-offset-2 hover:underline">
            {p.href}
          </a>
        ) : (
          p.text
        ),
      )}
    </p>
  );
}
