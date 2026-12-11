'use client';

import type { ChannelId, ChannelParams } from '@stemroom/engine';
import { en } from '@/i18n/en';
import { formatDb, formatPan } from './format.ts';
import { useResetGesture } from './useResetGesture.ts';

const t = en.player;
const toggle =
  'h-11 w-11 shrink-0 rounded-md border border-line-strong text-sm font-semibold aria-pressed:border-transparent aria-pressed:bg-fg aria-pressed:text-bg';

// Volume fader, -60..+6 dB. With `allowInfinity` the bottom stop (-60.5) means -infinity (null).
export function Fader({
  label,
  db,
  allowInfinity,
  defaultDb,
  color,
  onChange,
}: {
  label: string;
  db: number | null;
  allowInfinity: boolean;
  defaultDb: number;
  color?: string;
  onChange: (db: number | null) => void;
}) {
  const floor = allowInfinity ? -60.5 : -60;
  const reset = useResetGesture(() => onChange(defaultDb));
  return (
    <div className="flex min-w-0 flex-1 items-center gap-1">
      <input
        type="range"
        min={floor}
        max={6}
        step={0.5}
        value={db ?? floor}
        aria-label={label}
        aria-valuetext={`${formatDb(db)} dB`}
        className="h-11 min-w-0 flex-1"
        style={{ accentColor: color }}
        onChange={(e) => {
          const v = Number(e.target.value);
          onChange(allowInfinity && v <= floor ? null : v);
        }}
        {...reset}
      />
      <span className="w-10 shrink-0 text-right text-xs tabular-nums text-fg-muted">{formatDb(db)}</span>
    </div>
  );
}

function Pan({ label, pan, defaultPan, color, onChange }: { label: string; pan: number; defaultPan: number; color: string; onChange: (pan: number) => void }) {
  const reset = useResetGesture(() => onChange(defaultPan));
  return (
    <div className="flex min-w-0 flex-1 items-center gap-1">
      <input
        type="range"
        min={-1}
        max={1}
        step={0.01}
        value={pan}
        aria-label={label}
        aria-valuetext={formatPan(pan)}
        className="h-11 min-w-0 flex-1"
        style={{ accentColor: color }}
        onChange={(e) => onChange(Number(e.target.value))}
        {...reset}
      />
      <span className="w-8 shrink-0 text-xs tabular-nums text-fg-muted">{formatPan(pan)}</span>
    </div>
  );
}

export type ChannelStripProps = {
  id: ChannelId;
  name: string;
  color: string;
  gainDb: number | null;
  pan: number;
  mute: boolean;
  solo: boolean;
  hasSolo: boolean; // MIX-3: CLICK and COUNT have none
  allowInfinity: boolean; // audio tracks only
  defaultGainDb: number;
  defaultPan: number;
  loadPct: number | null; // null = not loading
  setMeter: (id: ChannelId, el: HTMLDivElement) => () => void; // returns the cleanup
  variant: 'row' | 'sheet'; // row: in the timeline (compact on phones); sheet: complete, for the phone sheets
  onOpen?: () => void; // phones: tap on the name opens the strip in a sheet
  onDownload?: () => void; // DL-1, audio tracks only
  onChange: (p: Partial<ChannelParams>) => void;
};

// MIX-1, MIX-9, MIX-10
export default function ChannelStrip(p: ChannelStripProps) {
  const sheet = p.variant === 'sheet';
  const name = <span className={`min-w-0 truncate text-sm font-medium ${sheet ? 'w-[calc(100%-1.25rem)]' : 'hidden flex-1 md:block'}`}>{p.name}</span>;
  return (
    <div className={sheet ? 'flex flex-col gap-1 border-b border-line p-2' : 'flex h-14 flex-col justify-center border-b border-line px-1 md:h-28 md:px-2'}>
      <div className={`flex min-h-11 items-center gap-1 md:gap-2 ${sheet ? 'flex-wrap' : ''}`}>
        <span aria-hidden className={`h-3 w-3 shrink-0 rounded-full ${sheet ? '' : 'hidden md:block'}`} style={{ background: p.color }} />
        {!sheet && (
          <button type="button" className="min-w-0 flex-1 truncate text-left text-sm font-medium md:hidden" onClick={p.onOpen}>
            {p.name}
          </button>
        )}
        {name}
        <button type="button" className={toggle} aria-pressed={p.mute} aria-label={t.muteLabel(p.name)} onClick={() => p.onChange({ mute: !p.mute })}>
          {t.mute}
        </button>
        {p.hasSolo && (
          <button type="button" className={toggle} aria-pressed={p.solo} aria-label={t.soloLabel(p.name)} onClick={() => p.onChange({ solo: !p.solo })}>
            {t.solo}
          </button>
        )}
        {p.onDownload && (
          <button type="button" className={`${toggle} ${sheet ? '' : 'hidden md:block'}`} aria-label={t.downloadLabel(p.name)} onClick={p.onDownload}>
            {t.download}
          </button>
        )}
      </div>
      <div className={sheet ? 'flex flex-col' : 'hidden h-11 items-center gap-2 md:flex'}>
        <Fader label={t.volumeLabel(p.name)} db={p.gainDb} allowInfinity={p.allowInfinity} defaultDb={p.defaultGainDb} color={p.color} onChange={(gainDb) => p.onChange({ gainDb })} />
        <Pan label={t.panLabel(p.name)} pan={p.pan} defaultPan={p.defaultPan} color={p.color} onChange={(pan) => p.onChange({ pan })} />
      </div>
      <div className={`relative h-1.5 overflow-hidden rounded-full bg-surface-2 ${sheet ? '' : 'hidden md:block'}`}>
        <div ref={(el) => (el ? p.setMeter(p.id, el) : undefined)} aria-hidden className="h-full origin-left scale-x-0 bg-emerald-400" />
        {p.loadPct !== null && (
          <div role="progressbar" aria-label={t.trackLoading(p.name)} aria-valuenow={p.loadPct} aria-valuemin={0} aria-valuemax={100} className="absolute inset-0 bg-surface-2">
            <div className="h-full bg-sky-400" style={{ width: `${p.loadPct}%` }} />
          </div>
        )}
      </div>
    </div>
  );
}
