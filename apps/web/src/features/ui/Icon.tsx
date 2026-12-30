import type { SVGProps } from 'react';

// Small inline icon set (24 x 24 grid, drawn for Stemroom). Decorative: the button carries the accessible name.
const PATHS = {
  play: <path d="M8 5.5v13l10.5-6.5z" fill="currentColor" stroke="none" />,
  pause: (
    <g fill="currentColor" stroke="none">
      <rect x="6.5" y="5.5" width="4" height="13" rx="1" />
      <rect x="13.5" y="5.5" width="4" height="13" rx="1" />
    </g>
  ),
  stop: <rect x="6.5" y="6.5" width="11" height="11" rx="1.5" fill="currentColor" stroke="none" />,
  toStart: (
    <g fill="currentColor" stroke="none">
      <rect x="5.5" y="6" width="2.5" height="12" rx="1" />
      <path d="M19 6v12l-9.5-6z" />
    </g>
  ),
  skip: (
    <g fill="currentColor" stroke="none">
      <path d="M5 6v12l10-6z" />
      <rect x="16.9" y="6" width="2.6" height="12" rx="1" />
    </g>
  ),
  cycle: <path d="M4 12a6 6 0 0 1 6-6h8m-3-3 3 3-3 3M20 12a6 6 0 0 1-6 6H6m3 3-3-3 3-3" />,
  metronome: (
    <g>
      <path d="M9.5 3.5h5l3.5 17h-12z" />
      <path d="M12 15.5 17.5 7" />
      <path d="M7.2 16.5h9.6" />
    </g>
  ),
  mixer: (
    <g>
      <path d="M6 4v16M12 4v16M18 4v16" />
      <rect x="4" y="13" width="4" height="3" rx="1" fill="currentColor" />
      <rect x="10" y="7" width="4" height="3" rx="1" fill="currentColor" />
      <rect x="16" y="11" width="4" height="3" rx="1" fill="currentColor" />
    </g>
  ),
  comment: <path d="M5 5.5h14a1.5 1.5 0 0 1 1.5 1.5v9a1.5 1.5 0 0 1-1.5 1.5h-7l-4.5 3.5v-3.5H5A1.5 1.5 0 0 1 3.5 16V7A1.5 1.5 0 0 1 5 5.5z" />,
  lyrics: <path d="M6.5 3.5h7.5l4 4v13h-11.5zM14 3.5v4h4M9.5 12h5.5m-5.5 4h5.5" />,
  download: <path d="M12 4v11m-4.5-4.5L12 15l4.5-4.5M5 19.5h14" />,
  arrow: <path d="M4 12h16m-7-7 7 7-7 7" />,
  back: <path d="m14.5 6-6 6 6 6" />,
  close: <path d="m6.5 6.5 11 11m0-11-11 11" />,
  plus: <path d="M12 5.5v13M5.5 12h13" />,
  minus: <path d="M5.5 12h13" />,
  magnet: <path d="M6 4.5v7a6 6 0 0 0 12 0v-7h-3.5v7a2.5 2.5 0 0 1-5 0v-7zM6 8h3.5m5 0H18" />,
  sun: (
    <g>
      <circle cx="12" cy="12" r="3.5" />
      <path d="M12 3v2m0 14v2M3 12h2m14 0h2M5.6 5.6 7 7m10 10 1.4 1.4M5.6 18.4 7 17M17 7l1.4-1.4" />
    </g>
  ),
  moon: <path d="M19.5 14.5A8 8 0 0 1 9.5 4.5a8 8 0 1 0 10 10z" />,
  reset: <path d="M4.5 12a7.5 7.5 0 1 0 2.2-5.3M4.5 4.5v4h4" />,
  more: (
    <g fill="currentColor" stroke="none">
      <circle cx="6" cy="12" r="1.6" />
      <circle cx="12" cy="12" r="1.6" />
      <circle cx="18" cy="12" r="1.6" />
    </g>
  ),
  chevronRight: <path d="m9.5 6 6 6-6 6" />,
  check: <path d="m5 12.5 4.5 4.5L19 7.5" />,
  heart: <path d="M12 19.5s-7.5-4.4-7.5-9.7A4.3 4.3 0 0 1 12 7.2a4.3 4.3 0 0 1 7.5 2.6c0 5.3-7.5 9.7-7.5 9.7z" />,
  logo: (
    <g fill="currentColor" stroke="none">
      <rect x="3" y="9" width="3" height="6" rx="1.5" />
      <rect x="8" y="5" width="3" height="14" rx="1.5" />
      <rect x="13" y="7.5" width="3" height="9" rx="1.5" />
      <rect x="18" y="10" width="3" height="4" rx="1.5" />
    </g>
  ),
} as const;

export type IconName = keyof typeof PATHS;

export default function Icon({ name, size = 16, ...rest }: { name: IconName; size?: number } & SVGProps<SVGSVGElement>) {
  return (
    <svg
      aria-hidden
      width={size}
      height={size}
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth={1.8}
      strokeLinecap="round"
      strokeLinejoin="round"
      {...rest}
    >
      {PATHS[name]}
    </svg>
  );
}
