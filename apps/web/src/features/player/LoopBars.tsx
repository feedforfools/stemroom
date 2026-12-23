'use client';

import { useState } from 'react';
import type { TempoTimeline } from '@stemroom/tempo';
import { en } from '@/i18n/en';
import { barsOfRegion, regionFromBars } from './timeline.ts';
import type { Region } from './timeline.ts';

const t = en.player;
const toNumber = (s: string) => (s.trim() === '' ? NaN : Number(s));

// LP-2: "Bars [17] to [25]". Applies on Enter or when focus leaves both fields; invalid input is dropped.
export default function LoopBars({
  timeline,
  durationSec,
  region,
  onApply,
  className = '',
}: {
  timeline: TempoTimeline;
  durationSec: number;
  region: Region | null;
  onApply: (r: Region) => void;
  className?: string;
}) {
  const bars = region ? barsOfRegion(timeline, region) : null;
  const [edit, setEdit] = useState<{ from: string; to: string } | null>(null);
  const from = edit?.from ?? String(bars?.from ?? '');
  const to = edit?.to ?? String(bars?.to ?? '');

  const commit = () => {
    if (!edit) return;
    const r = regionFromBars(timeline, toNumber(from), toNumber(to), durationSec);
    if (r) onApply(r);
    setEdit(null);
  };
  const input = (key: 'from' | 'to', value: string, label: string) => (
    <input
      type="number"
      min={1}
      step={1}
      inputMode="numeric"
      aria-label={label}
      value={value}
      placeholder="–"
      className="field w-14 text-center tabular-nums"
      onChange={(e) => setEdit({ from, to, [key]: e.target.value })}
      onKeyDown={(e) => {
        if (e.key === 'Enter') commit();
      }}
    />
  );
  return (
    <div
      className={`items-center gap-1 ${className}`}
      onBlur={(e) => {
        if (!e.currentTarget.contains(e.relatedTarget)) commit();
      }}
    >
      <span className="mr-1 text-[13px] text-fg-muted">{t.loopBars}</span>
      {input('from', from, t.barsFromLabel)}
      <span className="text-[13px] text-fg-muted">{t.barsTo}</span>
      {input('to', to, t.barsToLabel)}
    </div>
  );
}
