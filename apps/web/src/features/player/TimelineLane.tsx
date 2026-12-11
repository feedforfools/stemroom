import type { HTMLAttributes, ReactNode } from 'react';

// One lane of the timeline. `overlay` is drawn on top (comment markers, M7); extra props go to the lane div.
export default function TimelineLane({
  className = 'h-14 md:h-28',
  overlay,
  children,
  ...rest
}: {
  className?: string;
  overlay?: ReactNode;
  children?: ReactNode;
} & HTMLAttributes<HTMLDivElement>) {
  return (
    <div {...rest} className={`relative overflow-hidden border-b border-line ${className}`}>
      {children}
      {overlay && <div className="pointer-events-none absolute inset-0">{overlay}</div>}
    </div>
  );
}
