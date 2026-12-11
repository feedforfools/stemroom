'use client';

import type { ChannelId, ChannelParams } from '@stemroom/engine';
import { en } from '@/i18n/en';
import Icon from '../ui/Icon.tsx';
import { HFader, Knob, Meter, VFader } from './Controls.tsx';
import { formatDb } from './format.ts';

const t = en.player;
const small = 'btn h-6 w-6 px-0 text-[11px] font-bold pointer-coarse:h-11 pointer-coarse:w-11';

export type ChannelStripProps = {
  id: ChannelId;
  index: number | null; // track number in the header; null for Click / Count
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
  variant: 'header' | 'strip'; // header: arrange track header (compact on phones); strip: vertical mixer strip
  onOpen?: () => void; // phones: tap on the name opens the strip in a sheet
  onDownload?: () => void; // DL-1, audio tracks only
  onChange: (p: Partial<ChannelParams>) => void;
};

function MuteSolo(p: ChannelStripProps) {
  return (
    <>
      <button type="button" className={`${small} on-mute`} aria-pressed={p.mute} aria-label={t.muteLabel(p.name)} title={t.muteLabel(p.name)} onClick={() => p.onChange({ mute: !p.mute })}>
        {t.mute}
      </button>
      {p.hasSolo ? (
        <button type="button" className={`${small} on-solo`} aria-pressed={p.solo} aria-label={t.soloLabel(p.name)} title={t.soloLabel(p.name)} onClick={() => p.onChange({ solo: !p.solo })}>
          {t.solo}
        </button>
      ) : (
        <span className="w-6 shrink-0 pointer-coarse:w-11" />
      )}
    </>
  );
}

// MIX-1, MIX-9, MIX-10
export default function ChannelStrip(p: ChannelStripProps) {
  const download = p.onDownload && (
    <button type="button" className="btn-ghost h-6 w-6 px-0 pointer-coarse:h-11 pointer-coarse:w-11" aria-label={t.downloadLabel(p.name)} title={t.downloadLabel(p.name)} onClick={p.onDownload}>
      <Icon name="download" size={14} />
    </button>
  );

  if (p.variant === 'strip') {
    return (
      <div className="flex h-full w-[92px] shrink-0 flex-col items-center gap-2 border-r border-line bg-surface pb-2">
        <div className="h-1 w-full" style={{ background: p.color }} />
        <div className="w-full truncate px-1.5 text-center text-xs font-medium" title={p.name}>
          {p.name}
        </div>
        <Knob label={t.panLabel(p.name)} pan={p.pan} defaultPan={p.defaultPan} color={p.color} size={30} onChange={(pan) => p.onChange({ pan })} />
        <div className="flex gap-1">
          <MuteSolo {...p} />
        </div>
        <div className="flex min-h-24 flex-1 gap-1">
          <VFader label={t.volumeLabel(p.name)} db={p.gainDb} allowInfinity={p.allowInfinity} defaultDb={p.defaultGainDb} onChange={(gainDb) => p.onChange({ gainDb })} />
          <Meter id={p.id} setMeter={p.setMeter} className="my-2.5 w-1.5" />
        </div>
        <div className="lcd w-16 py-0.5 text-center text-[11px]">{formatDb(p.gainDb)}</div>
        <div className="h-6 pointer-coarse:h-11">{download}</div>
      </div>
    );
  }

  return (
    <div className="group relative flex h-[72px] border-b border-line bg-surface">
      <div aria-hidden className="w-1 shrink-0" style={{ background: p.color }} />
      <div className="flex min-w-0 flex-1 flex-col justify-center gap-1 pr-1 pl-2">
        <div className="flex items-center gap-1">
          <span className="hidden w-4 shrink-0 font-mono text-[10px] text-fg-subtle md:block">{p.index ?? ''}</span>
          <button type="button" className="min-h-6 min-w-0 flex-1 truncate text-left text-[12px] font-medium md:hidden" onClick={p.onOpen}>
            {p.name}
          </button>
          <span className="hidden min-w-0 flex-1 truncate text-[13px] font-medium md:block" title={p.name}>
            {p.name}
          </span>
          <span className="hidden opacity-0 transition-opacity group-hover:opacity-100 focus-within:opacity-100 md:block">{download}</span>
          <span className="hidden gap-1 md:flex">
            <MuteSolo {...p} />
          </span>
        </div>
        {/* phones: M and S under the name, 44 px targets */}
        <div className="flex gap-1 md:hidden">
          <MuteSolo {...p} />
        </div>
        <div className="hidden items-center gap-1.5 md:flex">
          <span className="w-4 shrink-0" />
          <HFader label={t.volumeLabel(p.name)} db={p.gainDb} allowInfinity={p.allowInfinity} defaultDb={p.defaultGainDb} color={p.color} onChange={(gainDb) => p.onChange({ gainDb })} />
          <span className="w-8 shrink-0 text-right font-mono text-[10px] text-fg-muted tabular-nums">{formatDb(p.gainDb)}</span>
          <Knob label={t.panLabel(p.name)} pan={p.pan} defaultPan={p.defaultPan} color={p.color} size={24} onChange={(pan) => p.onChange({ pan })} />
        </div>
      </div>
      <Meter id={p.id} setMeter={p.setMeter} className="my-2 mr-1.5 hidden w-1 md:block" />
      {p.loadPct !== null && (
        <div role="progressbar" aria-label={t.trackLoading(p.name)} aria-valuenow={p.loadPct} aria-valuemin={0} aria-valuemax={100} className="absolute inset-x-1 bottom-0 h-0.5 bg-surface-3">
          <div className="h-full bg-accent transition-[width]" style={{ width: `${p.loadPct}%` }} />
        </div>
      )}
    </div>
  );
}
