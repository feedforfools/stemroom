'use client';

import { createEngine } from '@stemroom/engine';
import type { Engine } from '@stemroom/engine';
import type { TempoMap } from '@stemroom/shared';
import { createTimeline } from '@stemroom/tempo';
import { useEffect, useMemo, useRef, useState } from 'react';
import { en } from '@/i18n/en';
import type { AdminSong } from '@/server/admin';
import { type Note, btn, errorText, field, NoteView, primary } from './ui.tsx';
import { useWrite } from './useWrite.ts';

const t = en.admin.tempo;
const DEBOUNCE_MS = 300;

function Table({ title, heads, rows }: { title: string; heads: string[]; rows: string[][] }) {
  return (
    <div className="overflow-x-auto">
      <table className="text-left text-[13px]">
        <caption className="pb-1 text-left text-[13px] font-medium">{title}</caption>
        <thead>
          <tr>
            {heads.map((h) => (
              <th key={h} className="label px-2 py-1 text-left">
                {h}
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {rows.length === 0 && (
            <tr>
              <td colSpan={heads.length} className="px-2 py-1 text-fg-muted">
                {t.none}
              </td>
            </tr>
          )}
          {rows.map((r, i) => (
            <tr key={i} className="border-t border-line">
              {r.map((c, j) => (
                <td key={j} className="px-2 py-1 font-mono text-[12px] tabular-nums">
                  {c}
                </td>
              ))}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

const toMs = (sec: number) => Math.round(sec * 1000);

export default function TempoPanel({
  id,
  tempoMap,
  offsetSec,
  durationSec,
  firstTrack,
}: {
  id: string;
  tempoMap: TempoMap;
  offsetSec: number;
  durationSec: number;
  firstTrack: AdminSong['firstTrack'];
}) {
  const write = useWrite();
  const [savedMs, setSavedMs] = useState(toMs(offsetSec));
  const [ms, setMs] = useState(String(toMs(offsetSec)));
  const [note, setNote] = useState<Note>({});
  const [busy, setBusy] = useState(false);
  const [test, setTest] = useState<'idle' | 'loading' | 'playing'>('idle');
  const [testError, setTestError] = useState(false);
  const engineRef = useRef<Engine | null>(null);

  // Bars and beats of the map itself: the offset does not change them.
  const { tempos, sigs, markers } = useMemo(() => {
    const tl = createTimeline(tempoMap, 0);
    const bb = (tick: number) => tl.barBeatAt(tl.secondsAt(tick));
    const pos = (tick: number) => {
      const x = bb(tick);
      return `${x.bar}.${x.beat}`;
    };
    return {
      tempos: tempoMap.tempos.map((x) => [pos(x.tick), String(+x.bpm.toFixed(2))]),
      sigs: tempoMap.timeSignatures.map((x) => [String(bb(x.tick).bar), `${x.num}/${x.den}`]),
      markers: tempoMap.markers.map((x) => [pos(x.tick), x.name]),
    };
  }, [tempoMap]);

  const msNumber = ms.trim() === '' ? Number.NaN : Number(ms);
  const valid = Number.isInteger(msNumber);

  function stopTest() {
    const e = engineRef.current;
    engineRef.current = null;
    if (e) {
      e.stop();
      e.unload();
    }
    setTest('idle');
  }

  async function startTest() {
    if (!firstTrack) return;
    setTestError(false);
    setTest('loading');
    const engine = createEngine();
    engineRef.current = engine;
    engine.on('ended', () => engineRef.current === engine && stopTest());
    try {
      await engine.load({
        durationSec,
        tempoMap,
        tempoOffsetSec: valid ? msNumber / 1000 : offsetSec,
        tracks: [firstTrack],
      });
      if (engineRef.current !== engine) return; // stopped while loading
      engine.setCountIn({ enabled: false });
      await engine.play();
      if (engineRef.current === engine) setTest('playing');
    } catch {
      if (engineRef.current === engine) {
        setTestError(true);
        stopTest();
      }
    }
  }

  // AD-4: a changed offset reaches the running click within a second (debounced).
  useEffect(() => {
    if (!valid) return;
    const h = window.setTimeout(() => engineRef.current?.setClickOptions({ tempoOffsetSec: msNumber / 1000 }), DEBOUNCE_MS);
    return () => window.clearTimeout(h);
  }, [msNumber, valid]);

  useEffect(
    () => () => {
      engineRef.current?.unload();
      engineRef.current = null;
    },
    [],
  );

  async function save() {
    setBusy(true);
    const r = await write('PATCH', `/api/admin/songs/${id}`, { tempoOffsetSec: msNumber / 1000 });
    setBusy(false);
    if (!r.ok) return setNote({ error: r.error });
    setSavedMs(msNumber);
    setNote({ saved: true });
  }

  return (
    <section aria-labelledby="tempo-h" className="panel flex flex-col gap-4 p-4">
      <h2 id="tempo-h" className="text-[15px] font-semibold">
        {t.title}
      </h2>
      <div className="flex flex-wrap items-start gap-6">
        <Table title={t.tempos} heads={[t.position, t.bpm]} rows={tempos} />
        <Table title={t.signatures} heads={[t.bar, t.signature]} rows={sigs} />
        <Table title={t.markers} heads={[t.position, t.markerName]} rows={markers} />
      </div>
      <div className="flex flex-wrap items-end gap-3">
        <label className="flex flex-col gap-1 text-[13px] text-fg-muted">
          {t.offsetLabel}
          <input
            type="number"
            step={1}
            value={ms}
            onChange={(e) => {
              setMs(e.target.value);
              setNote({});
            }}
            className={`${field} w-36`}
          />
        </label>
        <button
          type="button"
          className={btn}
          disabled={!firstTrack || test === 'loading'}
          onClick={test === 'idle' ? startTest : stopTest}
        >
          {test === 'idle' ? t.testClick : test === 'loading' ? t.loading : t.stop}
        </button>
        <button type="button" className={valid && msNumber !== savedMs ? primary : btn} disabled={!valid || msNumber === savedMs || busy} onClick={save}>
          {en.admin.save}
        </button>
        <NoteView note={note} />
      </div>
      {!firstTrack && <p className="text-[13px] text-fg-muted">{t.noTracks}</p>}
      {testError && (
        <p role="alert" className={errorText}>
          {t.testFailed}
        </p>
      )}
    </section>
  );
}
