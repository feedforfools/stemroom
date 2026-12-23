import { useLayoutEffect, useRef } from 'react';
import type { RefObject } from 'react';
import type { MasterAnalysis } from '@stemroom/engine';
import { en } from '@/i18n/en';

export type DisplayRef = RefObject<((frame: MasterAnalysis | null) => void) | null>;

const BANDS = 52;
const LOW = 30;
const HIGH = 16000;
const edge = (i: number) => LOW * Math.pow(HIGH / LOW, i / BANDS);

// Log-spaced peak bins using the transport's frame clock.
export default function MasterDisplay({ displayRef }: { displayRef: DisplayRef }) {
  const bass = useRef<SVGPathElement>(null);
  const highs = useRef<SVGPathElement>(null);

  useLayoutEffect(() => {
    const draw = (frame: MasterAnalysis | null) => {
      let low = '';
      let high = '';
      for (let i = 0; i < BANDS; i++) {
        let peak = 0;
        if (frame) {
          const start = Math.round(edge(i) / frame.binHz);
          const end = Math.max(start + 1, Math.round(edge(i + 1) / frame.binHz));
          for (let k = start; k < end; k++) peak = Math.max(peak, frame.spectrum[k] ?? 0);
        }
        const bar = `M${i * 5 + 2} 60v-${Math.max(1, Math.round(peak * 60 / 255))}`;
        if (i < 12) low += bar;
        else high += bar;
      }
      bass.current?.setAttribute('d', low);
      highs.current?.setAttribute('d', high);
    };
    displayRef.current = draw;
    draw(null);
    return () => { displayRef.current = null; };
  }, [displayRef]);

  return (
    <div className="daw-cell daw-spectrum">
      <div className="daw-label">{en.player.master} <span className="ml-3">/ &nbsp; 30 Hz – 16 kHz</span></div>
      <svg aria-hidden viewBox="0 0 260 60" preserveAspectRatio="none" strokeWidth="3.6">
        <path ref={bass} stroke="var(--accent)" />
        <path ref={highs} stroke="currentColor" />
      </svg>
    </div>
  );
}
