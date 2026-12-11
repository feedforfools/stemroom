import type { ReactNode } from 'react';

// One lane of the timeline. `overlay` is drawn on top (comment markers, M7).
export default function TimelineLane({
  className = 'h-14 md:h-28',
  overlay,
  children,
}: {
  className?: string;
  overlay?: ReactNode;
  children?: ReactNode;
}) {
  return (
    <div className={`relative overflow-hidden border-b border-line ${className}`}>
      {children}
      {overlay && <div className="absolute inset-0">{overlay}</div>}
    </div>
  );
}
